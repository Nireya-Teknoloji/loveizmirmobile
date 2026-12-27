const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { DatabaseSync } = require("node:sqlite");
const ts = require("typescript");
const { createModerationHandler } = require("../server/moderation");

// Load the actual mobile modules without Metro, native SDKs, credentials or network.
const read = (file) =>
  fs.readFileSync(path.join(__dirname, "..", file), "utf8");
function load(file, mocks = {}, globals = {}) {
  const { outputText } = ts.transpileModule(read(file), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const exports = {};
  const dependency = (id) =>
    id === "react/jsx-runtime" ? require(id) : (mocks[id] ?? {});
  new Function("exports", "require", ...Object.keys(globals), outputText)(exports, dependency, ...Object.values(globals));
  return exports;
}
const i18n = load("lib/i18n.ts");
const services = load("lib/serviceAvailability.ts");
const queue = load("lib/accountQueue.ts");
const { createAiPermission } = load("lib/aiPermission.ts");
const envelope = (data) => ({ data, error: null, meta: {} });
const ok = envelope({ queued: true });
const empty = envelope({ items: [] });

function screen(
  file,
  {
    language = "tr",
    component = "default",
    props = {},
    modules = {},
    api = {},
    params = {},
    visible = [],
    catalog,
    blog = { posts: [] },
    useListings = () => ({ items: [] }),
    native = false,
    platform = "ios",
    openURL,
    moderation = { blocked: [] },
    user = { id: "member" },
    login,
  } = {},
) {
  const slots = [];
  let index = 0;
  const alerts = [];
  const router = { push: () => {} };
  const mocks = {
    react: {
      createContext: () => ({ Provider: "Provider" }),
      useLayoutEffect: () => {},
      useEffect: () => {},
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
      useRef: (initial) => (slots[index++] ??= { current: initial }),
      useState: (initial) => {
        const slot = index++;
        if (!(slot in slots)) slots[slot] = initial;
        return [
          slots[slot],
          (value) => {
            slots[slot] = typeof value === "function" ? value(slots[slot]) : value;
          },
        ];
      },
    },
    "react-native": {
      View: "View",
      Text: "Text",
      Pressable: "Pressable",
      ScrollView: "ScrollView",
      FlatList: "FlatList",
      ActivityIndicator: "Spinner",
      Platform: { OS: platform },
      Linking: { openURL },
      TextInput: "TextInput",
      Dimensions: { get: () => ({ width: 440 }) },
      StyleSheet: { create: (x) => x },
      Alert: { alert: (...args) => alerts.push(args) },
    },
    "react-native-safe-area-context": {
      useSafeAreaInsets: () => ({ top: 50, bottom: 30 }),
    },
    "expo-router": {
      useRouter: () => router,
      usePathname: () => "/",
      useLocalSearchParams: () => params,
      Redirect: "Redirect",
      Tabs: { Screen: "Screen" },
      Stack: { Screen: "Screen" },
    },
    "expo-router/unstable-native-tabs": { NativeTabs: { Trigger: "Trigger" } },
    "expo-glass-effect": { isLiquidGlassAvailable: () => native },
    "@/hooks/useColors": { useColors: () => ({}) },
    "@/hooks/useServiceCatalog": {
      useModeration: () => moderation,
      useServiceCatalog: () => catalog ?? {
        visible,
        hiddenListingFailures: [],
        placeFailures: [],
        items: () => [],
        places: { boat: { items: [] } },
      },
    },
    "@/contexts/LanguageContext": {
      useLanguage: () => ({ language, t: (k) => i18n.translate(language, k) }),
    },
    "@/contexts/BlogContext": { useBlog: () => blog },
    "@/contexts/ListingsContext": { useListings },
    "@/lib/services": { LISTING_CATEGORIES: [] },
    "@/hooks/useAiSuggestions": {
      useAiSuggestions: () => ({ available: false }),
    },
    "@/contexts/ThemeContext": { useTheme: () => ({}) },
    "@/contexts/NewsContext": { useNews: () => ({ available: false, items: [] }) },
    "@/contexts/MasterAiContext": { useMasterAi: () => ({ canSend: false }) },
    "@/lib/i18n": i18n,
    "@/lib/serviceAvailability": services,
    "@/lib/accountQueue": queue,
    "@/lib/auth": { useAuth: () => ({ user, login, isAuthenticated: !!user }) },
    "@tanstack/react-query": {
      useQueryClient: () => ({ invalidateQueries: () => {} }),
    },
    "@workspace/api-client-react": new Proxy(api, {
      get: (o, k) => o[k] ?? (() => (String(k).endsWith("QueryKey") ? [] : {})),
    }),
    "expo-crypto": { randomUUID: () => "request-key" },
    ...modules,
  };
  mocks["@/components/AccountLink"] = load("components/AccountLink.tsx", mocks);
  mocks["@/components/PublisherActions"] = load("components/PublisherActions.tsx", mocks);
  const Component = load(file, mocks)[component];
  function render() {
    index = 0;
    const nodes = [];
    function walk(n) {
      if (Array.isArray(n)) return n.forEach(walk);
      if (n == null || typeof n === "boolean") return;
      nodes.push(n);
      if (typeof n.type === "function") walk(n.type(n.props));
      else if (n.props) walk(n.props.children);
    }
    walk(Component(props));
    return {
      nodes,
      text: nodes.filter((n) => typeof n === "string").join(" "),
      button: (label) => nodes.find((n) =>
        n.props?.accessibilityRole === "button" && n.props.accessibilityLabel === label
      )?.props,
      byId: (id) => nodes.find((n) => n.props?.testID === id)?.props,
    };
  }
  return { render, alerts, router };
}

test("profile excludes the five unfinished destinations in both locales", () => {
  for (const language of ["tr", "en"]) {
    const { text } = screen("app/profile.tsx", { language }).render();
    for (const id of ["orders", "events", "membership", "messages", "reviews"])
      assert.ok(!text.includes(i18n.translate(language, "menu." + id)));
    for (const id of ["favorites", "requests", "settings"])
      assert.ok(text.includes(i18n.translate(language, "menu." + id)));
  }
});

test("account deletion waits for confirmation, prevents double submit and retries errors", async () => {
  let finish,
    calls = 0;
  const submit = () => {
    calls++;
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  const page = screen("app/profile.tsx", {
    language: "en",
    api: { useQueueMeAccountDeletion: () => ({ mutateAsync: submit }) },
  });
  page.render().byId("profile-settings").onPress();
  page.render().byId("delete-account-btn").onPress();
  const confirm = page.alerts[0][2][1];
  assert.equal(calls, 0);
  confirm.onPress();
  confirm.onPress();
  assert.equal(calls, 1);
  assert.doesNotMatch(page.render().text, /queued/);
  finish({ error: "failed" });
  await new Promise(setImmediate);
  assert.match(page.render().text, /could not confirm/i);
  page.render().byId("delete-account-btn").onPress();
  page.alerts[1][2][1].onPress();
  finish(ok);
  await new Promise(setImmediate);
  assert.match(page.render().text, /deletion request is queued/);
});

test("account deletion sends the confirmation text, then signs the person out", async () => {
  let options,
    signedOut = 0;
  const page = screen("app/profile.tsx", {
    language: "en",
    api: {
      useQueueMeAccountDeletion: (o) => {
        options = o;
        return { mutateAsync: async () => envelope({ deleted: true, mode: "deleted" }) };
      },
    },
    modules: {
      "@/lib/auth": {
        useAuth: () => ({
          user: { id: "u1" },
          login() {},
          logout: async () => void signedOut++,
          isAuthenticated: true,
        }),
      },
    },
  });
  page.render().byId("profile-settings").onPress();
  page.render().byId("delete-account-btn").onPress();
  assert.deepEqual(JSON.parse(options.request.body), { onay: "HESABIMI SIL" });
  assert.equal(signedOut, 0);
  page.alerts[0][2][1].onPress();
  await new Promise(setImmediate);
  assert.equal(signedOut, 1);
  assert.match(page.alerts[1][0], /have been deleted/);
});

for (const { hook, button, success, failure } of [
  {
    hook: "useQueueMeAccountDeletion",
    button: "delete-account-btn",
    success: "Hesap silme talebiniz sıraya alındı.",
    failure: "Hesap silme talebi doğrulanamadı.",
  },
  {
    hook: "useQueueMeDataExport",
    button: "data-export-btn",
    success: "Veri dışa aktarma talebiniz sıraya alındı.",
    failure: "Veri dışa aktarma talebi doğrulanamadı.",
  },
]) {
  test(`${button} shows errors for failed and empty responses, then confirms QUEUED`, async () => {
    let response;
    const page = screen("app/profile.tsx", {
      api: { [hook]: () => ({ mutateAsync: async () => response }) },
    });
    page.render().byId("profile-settings").onPress();
    for (const [result, expected] of [
      [envelope({ request: { state: "FAILED" } }), failure],
      [envelope({}), failure],
      [null, failure],
      [envelope({ request: { state: "QUEUED" } }), success],
    ]) {
      response = result;
      page.render().byId(button).onPress();
      if (button === "delete-account-btn") page.alerts.at(-1)[2][1].onPress();
      await new Promise(setImmediate);
      const { text } = page.render();
      assert.ok(text.includes(expected), expected);
      assert.ok(!text.includes(expected === success ? failure : success));
    }
  });
}

test("account request state recognizes processing and completion", async () => {
  for (const state of ["PROCESSING", "COMPLETED"]) {
    assert.equal(
      await queue.submitAccountRequest(async () => envelope({ request: { state } })),
      "accepted",
    );
  }
});

test("export failures and invalid member responses cannot signal success", async () => {
  for (const result of [
    null,
    {},
    envelope({}),
    envelope({ message: "unknown" }),
    envelope({ accepted: false }),
    envelope({ queued: false }),
    envelope({ status: "REJECTED" }),
    envelope({ success: true, request: { state: "UNKNOWN" } }),
    envelope({ queued: true, request: { state: "FAILED" } }),
    envelope({ request: { state: "QUEUED", error: "failed" } }),
    { ...ok, error: "no" },
  ])
    assert.equal(
      await queue.submitAccountRequest(async () => result),
      "failed",
    );
  assert.equal(
    await queue.submitAccountRequest(async () => {
      throw Error();
    }),
    "failed",
  );
  assert.equal(await queue.submitAccountRequest(async () => ok), "accepted");
  assert.equal(
    await queue.submitAccountRequest(async () =>
      envelope({ request: { status: "QUEUED" } }),
    ),
    "accepted",
  );
});

test("incomplete locales are hidden and both release dictionaries have the same keys", () => {
  assert.deepEqual(
    i18n.SUPPORTED_LANGUAGES.map((x) => x.code),
    ["tr"],
  );
  assert.deepEqual(
    Object.keys(i18n.TRANSLATIONS.tr).sort(),
    Object.keys(i18n.TRANSLATIONS.en).sort(),
  );
  for (const k of [
    "mood.tonight",
    "guide.header",
    "services.header",
    "news.all",
    "account.warning",
    "ai.info",
    "listing.block",
  ])
    assert.notEqual(i18n.translate("tr", k), i18n.translate("en", k));
});

for (const native of [true, false])
  test("news stays accessible in " + (native ? "native" : "classic") + " tabs", () => {
    const { nodes } = screen("app/(tabs)/_layout.tsx", { native }).render();
    const news = nodes.find((n) => n.props?.name === "news").props;
    if (native) assert.ok(!news.hidden);
    else assert.notEqual(news.options.href, null);
  });
test("news deep links load API articles and English categories even without a Discover preview", () => {
  const article = { id: "1", title: "Festival", sourceUrl: "https://example.org/news" };
  const { text, nodes } = screen("app/(tabs)/news.tsx", {
    language: "en",
    api: {
      useListNews: () => ({ data: envelope({ items: [article] }) }),
      useListNewsCategories: () => ({
        data: envelope({
          items: [{ slug: "internal", nameTr: "Kültür", nameEn: "Culture" }],
        }),
      }),
    },
  }).render();
  assert.deepEqual(nodes.find((n) => n.type === "FlatList")?.props.data, [article]);
  assert.match(text, /All Culture/);
  assert.doesNotMatch(text, /internal|Kültür|Tümü/);
});
test("publisher applications remain reachable with empty or failed news", () => {
  const routes = [];
  for (const result of [{ data: empty }, { error: Error("offline") }]) {
    const news = screen("app/(tabs)/news.tsx", { api: { useListNews: () => result } });
    news.router.push = (route) => routes.push(route);
    news.render().button("Yayıncı Dizini").onPress();
  }
  const directory = screen("app/publisher/index.tsx");
  directory.router.push = (route) => routes.push(route);
  directory.render().nodes.find((n) => n.type === "Pressable" &&
    n.props.children?.props?.children === "Yayıncı Başvurusu").props.onPress();
  assert.deepEqual(routes, ["/publisher", "/publisher", "/publisher/apply"]);
});
test("Discover wraps header controls and keeps the news shortcut without empty previews", () => {
  const page = screen("app/(tabs)/index.tsx");
  const { nodes, text, button } = page.render();
  assert.ok(
    nodes.some(
      (n) =>
        n.props?.style?.flexWrap === "wrap" &&
        n.props.style.paddingHorizontal === 20,
    ),
  );
  assert.match(text, /Love İzmir/);
  assert.doesNotMatch(text, /Welcome|Highlights|Tekne|Haber|Book/);
  let route;
  page.router.push = (target) => { route = target; };
  button("Haberler").onPress();
  assert.equal(route, "/news");
});

test("chat keeps news and publisher actions and cards without a Discover preview", async () => {
  const news = { type: "OPEN_PAGE", target: "/news", label: "Haberler" };
  const card = { action: { type: "OPEN_PAGE", target: "/publisher/apply", label: "Başvur" } };
  const page = screen("contexts/MasterAiContext.tsx", {
    component: "MasterAiProvider",
    api: {
      useGetIzmirAiWidgetStatus: () => ({ data: {
        available: true, providerStatus: 200, masterAiId: "cmpc4e2bs008do801m8ced3bd",
        registryState: "CONNECTED", canonicalVerified: true, blockerCode: null,
      } }),
    },
    modules: {
      "@/contexts/AiBrainContext": {
        useAiBrain: () => ({ aiSignal: new AbortController().signal, recordInteraction: async () => {} }),
      },
      "@/lib/loveizmirApi": {
        askLoveizmir: async () => ({
          reply: "İzmir [GO:/haberler|Gündem]", actions: [news], cards: [card], orchestration: {},
        }),
      },
    },
  });
  const chat = () => page.render().nodes[0].props.value;
  await chat().send("Gündem");
  const reply = chat().messages.at(-1);
  assert.deepEqual(reply.actions.map((a) => a.target), ["/news", "/haberler"]);
  assert.deepEqual(reply.cards, [card]);
});
test("a failed first daily read can be retried from Discover", () => {
  let calls = 0;
  const blog = { posts: [], error: "offline", refresh: () => calls++ };
  const page = screen("app/(tabs)/index.tsx", { blog });
  const label = "Günün yazısı. Tekrar Dene";
  page.render().button(label).onPress();
  assert.equal(calls, 1);
  blog.error = null;
  assert.equal(page.render().button(label), undefined);
});

for (const [seg, type, label] of [
  ["marketplace", undefined, "Pazar"],
  ["medical", "DENTAL", "Sağlık"],
  ["estate", "PROPERTY", "Emlak"],
]) {
  test(`${seg} keeps its tab and refresh action after a first load error`, () => {
    const calls = [];
    const failed = { isError: true, isFetched: true };
    const page = screen("app/(tabs)/life.tsx", {
      params: { seg },
      api: {
        useListMarketplaceProducts: (params) => ({
          ...(params?.productType === type ? failed : { data: empty }),
          refetch: () => calls.push(params?.productType),
        }),
      },
    });
    const tab = () => page.render().nodes.find((n) =>
      n.props?.accessibilityRole === "tab" && n.props.accessibilityLabel === label
    );
    assert.ok(tab()?.props.accessibilityState.selected);
    const refresh = page.render().button("Yenile");
    assert.ok(refresh && !refresh.disabled);
    refresh.onPress();
    assert.deepEqual(calls, [type]);
    Object.assign(failed, { isError: false, isLoading: true });
    assert.ok(page.render().button("Yenile").disabled);
    Object.assign(failed, { isLoading: false, data: empty });
    assert.equal(tab(), undefined);
  });
}

test("one retry covers both failed and malformed queries in the same tab", () => {
  const calls = [];
  const page = screen("app/(tabs)/life.tsx", {
    params: { seg: "medical" },
    api: {
      useListMarketplaceProducts: ({ productType } = {}) => ({
        isError: productType === "DENTAL",
        data: productType === "HEALTH_SERVICE" ? { error: "offline" } : empty,
        refetch: () => calls.push(productType),
      }),
    },
  });
  page.render().button("Yenile").onPress();
  assert.deepEqual(calls, ["HEALTH_SERVICE", "DENTAL"]);
});

test("malformed product responses can be retried without opening empty tabs", () => {
  let calls = 0;
  const query = { data: { error: "offline" }, refetch: () => calls++ };
  const page = screen("app/(tabs)/life.tsx", {
    api: { useListMarketplaceProducts: (p) => p ? { data: empty } : query },
  });
  const label = "Ürünler yüklenemedi. Yeniden dene";
  page.render().button(label).onPress();
  assert.equal(calls, 1);
  query.data = envelope({ items: [{ id: "1", titleTr: "Tur", productType: "BOAT" }] });
  assert.match(page.render().text, /Pazar.*Tur/);
  assert.equal(page.render().button(label), undefined);
});

test("empty or malformed product data never exposes an empty market", () => {
  for (const data of [
    undefined,
    empty,
    { error: "offline" },
    envelope({ items: [{ id: "1" }] }),
  ]) {
    const { text } = screen("app/(tabs)/life.tsx", {
      params: { seg: "marketplace" },
      visible: ["boat"],
      api: { useListMarketplaceProducts: () => ({ data }) },
    }).render();
    assert.match(text, /Tekne/);
    assert.doesNotMatch(text, /Pazar|Sağlık|Emlak|Araç/);
  }
});
test("valid market opens and renders product cards without raw codes or unverifiable prices", () => {
  const product = {
    id: "opaque",
    productType: "BOAT",
    titleTr: "Tur",
    amountMinor: 12300,
    priceMode: "FIXED",
  };
  const { text } = screen("app/(tabs)/life.tsx", {
    api: {
      useListMarketplaceProducts: (p) => ({
        data: p ? empty : envelope({ items: [product] }),
      }),
    },
  }).render();
  assert.match(text, /Pazar.*Tur/);
  assert.doesNotMatch(text, /FIXED|opaque|BOAT|123/);
});
test("only available service segments can be selected", () => {
  assert.equal(services.selectSegment("marketplace", ["stay", "list"]), "stay");
  assert.equal(
    services.selectSegment("estate", ["boat", "estate", "list"]),
    "estate",
  );
  assert.equal(services.selectSegment("car", ["list"]), "list");
});

function productPage(status, { user, login, save, request, cancellationPolicy } = {}) {
  const product = {
    id: "private-id",
    titleTr: "Urla",
    media: [],
    productType: "BOAT",
    amountMinor: 12300,
    currency: "TRY",
    cancellationPolicy,
    cta: { enabled: true, status, reservationMode: "BUY_REQUEST" },
  };
  return screen("app/product/[productId].tsx", {
    user,
    login,
    params: { productId: product.id },
    api: {
      useGetMarketplaceProduct: () => ({ data: envelope({ product }) }),
      useSaveMeFavorite: () => ({ mutate: save }),
      useRequestMarketplaceProduct: () => ({ mutate: request }),
    },
  }).render();
}
test("product details show readable cancellation terms when custom text is missing or blank", () => {
  const render = (policy) =>
    productPage("AVAILABLE", { cancellationPolicy: policy }).text;
  for (const [mode, customTr, label] of [
    ["FLEXIBLE", undefined, "Esnek"],
    ["MODERATE", null, "Orta"],
    ["STRICT", "", "Katı"],
    ["NON_REFUNDABLE", "  ", "ücret iadesi yapılmaz"],
    ["CUSTOM", null, "özel koşullar"],
    ["UNKNOWN_MODE", null, "İptal koşullarını işletmeden"],
  ]) {
    const text = render({ mode, customTr });
    assert.ok(text.includes(label), text);
    assert.ok(!text.includes(mode));
  }
  const customTr = "Kalkıştan 24 saat öncesine kadar ücretsiz iptal.";
  const text = render({ mode: "FLEXIBLE", customTr });
  assert.ok(text.includes(customTr));
  assert.doesNotMatch(text, /Esnek|FLEXIBLE/);
  assert.doesNotMatch(render(null), /İptal/);
});
test("unavailable product has no purchase action, price or internal identifier", () => {
  const page = productPage("NOT_CONFIGURED");
  assert.ok(page.byId("favorite-btn"));
  assert.equal(page.byId("product-cta-btn"), undefined);
  assert.doesNotMatch(page.text, /private-id|123.00/);
  assert.equal(
    services.canRequest({
      status: "AVAILABLE",
      enabled: true,
      reservationMode: "EXTERNAL_BOOKING",
    }),
    false,
  );
});
test("guest is routed to login and signed-in favorite and request actions use the selected product", () => {
  let logins = 0,
    favorite,
    request;
  const guest = productPage("AVAILABLE", { user: null, login: () => logins++ });
  guest.byId("favorite-btn").onPress();
  guest.byId("product-cta-btn").onPress();
  assert.equal(logins, 2);
  const member = productPage("AVAILABLE", {
    user: { id: "member" },
    save: (x) => (favorite = x),
    request: (x) => (request = x),
  });
  member.byId("favorite-btn").onPress();
  member.byId("product-cta-btn").onPress();
  assert.deepEqual(favorite.data, {
    entityType: "PRODUCT",
    entityId: "private-id",
  });
  assert.equal(request.productId, "private-id");
  assert.ok(request.headers["Idempotency-Key"]);
});
test("place requests use a public name instead of the internal ID", () => {
  const { text } = screen("app/transactions/request.tsx", {
    params: { placeId: "internal123", title: "Urla" },
  }).render();
  assert.match(text, /Urla/);
  assert.doesNotMatch(text, /internal/);
});
test("declining AI sends nothing and a subsequent opt-in is revocable", async () => {
  const permission = createAiPermission();
  assert.equal(await permission.request(async () => false), false);
  assert.equal(permission.signal(), undefined);
  assert.equal(await permission.request(async () => true), true);
  const signal = permission.signal();
  permission.revoke();
  assert.equal(signal.aborted, true);
  assert.equal(permission.signal(), undefined);
});
test("pending consent cannot survive account changes or revocation", async () => {
  const p = createAiPermission();
  const decision = p.request(async () => true);
  p.revoke();
  assert.equal(await decision, false);
  assert.equal(p.signal(), undefined);
});
test("chat sends only bounded history, locale and current screen with an abort signal", async () => {
  let sent;
  const { askLoveizmir } = load("lib/loveizmirApi.ts", {
    "./apiClient": {
      apiFetch: async (url, init) => {
        sent = init;
        return { ok: true, json: () => ({}) };
      },
    },
  });
  const signal = new AbortController().signal;
  await askLoveizmir(
    signal,
    "en",
    "hello",
    Array(15).fill({ role: "user", content: "hi" }),
    "/guide",
  );
  const data = JSON.parse(sent.body);
  assert.equal(data.history.length, 10);
  assert.equal(data.locale, "en");
  assert.equal(data.currentScreen, "/guide");
  assert.equal(sent.signal, signal);
});
test("voice availability requires HTTP success and boolean switches", async () => {
  for (const [ok, value, expected] of [
    [false, true, false],
    [true, "false", false],
    [true, true, true],
  ]) {
    const { sesDurumuGetir } = load("lib/nireyaSes.ts", {
      "expo-audio": { RecordingPresets: {} },
      "@/lib/apiClient": {
        apiFetch: async () => ({
          ok,
          json: () => ({ dokum: value, seslendirme: value }),
        }),
      },
    });
    assert.deepEqual(await sesDurumuGetir(), {
      dokum: expected,
      seslendirme: expected,
    });
  }
});
function rentalCatalog(user, { isLoading = false, blocked, moderation, useListings, usePlaces } = {}) {
  const listing = { id: "1", title: "Urla turu", provider: "Deniz", features: [] };
  const { ServiceCatalogProvider } = load("hooks/useServiceCatalog.tsx", {
    react: { createContext: () => ({ Provider: "Provider" }) },
    "@/lib/auth": { useAuth: () => ({ user, isLoading }) },
    "@/lib/serviceAvailability": services,
    "@/contexts/ListingsContext": {
      useListings: useListings ?? ((cat) => ({ items: cat === "boat" ? [listing] : [] })),
    },
    "@/hooks/usePlaces": { usePlaces: usePlaces ?? (() => ({ items: [] })) },
    "@tanstack/react-query": {
      useQueryClient: () => ({}),
      useQuery: ({ enabled }) => {
        assert.equal(enabled, !!user);
        return { data: blocked, ...moderation };
      },
    },
  });
  return ServiceCatalogProvider({}).props.value;
}

test("a moderation failure has one retry and never reveals unfiltered member listings", () => {
  let calls = 0;
  const member = { id: "member" };
  const moderation = { isError: true, refetch: () => calls++ };
  const label = "Engellenen ilan verenler yüklenemedi. Yeniden dene";
  function render(user, blocked, usePlaces) {
    const catalog = rentalCatalog(user, { moderation, blocked, usePlaces });
    return screen("app/(tabs)/life.tsx", { user, catalog }).render();
  }
  for (const places of [undefined, () => ({ items: [{ id: "marina" }] })]) {
    const page = render(member, undefined, places);
    assert.doesNotMatch(page.text, /Urla turu/);
    assert.equal(page.nodes.filter((n) => n.props?.accessibilityLabel === label).length, 1);
    page.button(label).onPress();
  }
  assert.equal(calls, 2);
  assert.equal(render(null).button(label), undefined);
  moderation.isFetching = true;
  assert.equal(render(member).button(label), undefined);
  Object.assign(moderation, { isError: false, isFetching: false });
  assert.doesNotMatch(render(member, ["name:deniz"]).text, /Urla turu/);
  assert.match(render(member, []).text, /Urla turu/);
  assert.equal(render(member, []).button(label), undefined);
});

test("failed places can be retried in visible and hidden rental categories", () => {
  const calls = [];
  const usePlaces = (cat) => ({
    items: [], error: cat === "car" ? null : "offline", refresh: () => calls.push(cat),
  });
  const catalog = rentalCatalog(null, { usePlaces });
  assert.deepEqual(catalog.visible, ["boat"]);
  const page = screen("app/(tabs)/life.tsx", { catalog, user: null }).render();
  page.button("Tekne, Konaklama. İşletmeler yüklenemedi. Yeniden dene").onPress();
  assert.deepEqual(calls, ["boat", "hotel"]);
});

for (const hasPlaces of [true, false]) {
  test(`failed first listing load can be retried ${hasPlaces ? "with" : "without"} places`, () => {
    const calls = [];
    const boat = { items: [], loading: false, error: "offline" };
    const useListings = (cat) => ({
      ...(cat === "boat" ? boat : { items: [], loading: false, error: null }),
      refresh: () => calls.push(cat),
    });
    const usePlaces = (cat) => ({
      items: hasPlaces && cat === "boat" ? [{ id: "marina" }] : [],
      refresh: () => calls.push("places"),
    });
    function render() {
      const catalog = rentalCatalog(null, { useListings, usePlaces });
      assert.deepEqual(catalog.visible, hasPlaces ? ["boat"] : []);
      return screen("app/(tabs)/life.tsx", { catalog, useListings, user: null }).render();
    }
    const retry = () => render().nodes.find((n) =>
      n.type === "Pressable" && n.props.accessibilityLabel === "Tekne. İlanlar yüklenemedi. Yeniden dene"
    )?.props;
    const button = retry();
    assert.ok(button && !button.disabled);
    button.onPress();
    assert.deepEqual(calls, ["boat"]);

    boat.error = null;
    boat.loading = true;
    const pending = retry();
    assert.ok(!pending || pending.disabled);
    boat.loading = false;
    assert.equal(retry(), undefined);
  });
}

test("visible and hidden listing failures have distinct retry actions", () => {
  const calls = [];
  const useListings = (cat) => ({
    items: [], error: "offline", loading: false, refresh: () => calls.push(cat),
  });
  const usePlaces = (cat) => ({ items: cat === "boat" ? [{ id: "marina" }] : [] });
  const catalog = rentalCatalog(null, { useListings, usePlaces });
  const { nodes } = screen("app/(tabs)/life.tsx", {
    catalog, useListings, user: null, language: "en",
  }).render();
  const retry = (categories) => nodes.find((n) =>
    n.type === "Pressable" &&
    n.props.accessibilityLabel === `${categories}. ${i18n.translate("en", "listing.retry")}`
  ).props.onPress();
  retry("Boat");
  assert.deepEqual(calls, ["boat"]);
  retry("Car, Stay");
  assert.deepEqual(calls, ["boat", "car", "stay"]);
});

test("rental prices and external links are independent in all three categories", () => {
  for (const seg of services.rentalKeys) {
    const listing = { id: "1", title: "Urla", provider: "Deniz", features: [], priceFrom: "950 TL" };
    const useListings = (cat) => ({ items: cat === seg ? [listing] : [] });
    const catalog = rentalCatalog(null, { useListings });
    const page = screen("app/(tabs)/life.tsx", { params: { seg }, catalog, useListings, user: null });
    const priced = page.render().text;
    assert.match(priced, /Başlangıç.*950 TL/);
    assert.doesNotMatch(priced, /Siteyi aç/);
    listing.priceFrom = "  ";
    listing.url = "https://example.org";
    const linked = page.render().text;
    assert.doesNotMatch(linked, /Başlangıç/);
    assert.match(linked, /Siteyi aç/);
  }
});

test("guests see rental listings without a moderation query and sign in to report or block", () => {
  const catalog = rentalCatalog(null);
  assert.deepEqual(catalog.visible, ["boat"]);
  let logins = 0;
  const page = screen("app/(tabs)/life.tsx", {
    catalog, user: null, login: () => logins++,
  }).render();
  assert.match(page.text, /Urla turu/);
  for (const key of ["listing.report", "listing.block"]) {
    const action = page.nodes.find((n) => n.type === "Pressable" &&
      n.props.children?.props?.children === i18n.translate("tr", key));
    action.props.onPress();
  }
  assert.equal(logins, 2);
});

test("rentals wait for session resolution and the signed-in member's block list", () => {
  const member = { id: "member" };
  assert.deepEqual(rentalCatalog(null, { isLoading: true }).visible, []);
  assert.deepEqual(rentalCatalog(member).visible, []);
  assert.deepEqual(rentalCatalog(member, { blocked: ["name:deniz"] }).visible, []);
  assert.deepEqual(rentalCatalog(member, { blocked: [] }).visible, ["boat"]);
});

test("listings fail closed and blocking covers other listings from the same publisher", () => {
  const rows = [
    { publisherId: "1" },
    { publisherId: "1", provider: "other" },
    { provider: "İZMİR " },
    {},
  ];
  assert.deepEqual(services.visibleListings(rows), []);
  assert.deepEqual(services.visibleListings(rows, ["id:1"]), [rows[2]]);
  assert.deepEqual(
    services.visibleListings(rows, ["name:izmir"]),
    rows.slice(0, 2),
  );
});
test("report and block are authenticated, idempotent and isolated per member", async () => {
  const db = new DatabaseSync(":memory:");
  const migration = read("server/migrations/001_listing_moderation.sql");
  db.exec(migration);
  db.exec(migration);
  const handler = createModerationHandler(db, async (auth) => auth.slice(7));
  async function call(user, body) {
    const req = Readable.from(body ? [JSON.stringify(body)] : []);
    req.method = body ? "POST" : "GET";
    req.headers = user ? { authorization: "Bearer " + user } : {};
    let status, result;
    await handler(req, {
      writeHead: (n) => (status = n),
      end: (s) => (result = JSON.parse(s)),
    });
    return { status, result };
  }
  const row = { listingId: "abc", publisher: "id:123", member: "spoof" };
  assert.equal((await call(null, row)).status, 401);
  assert.equal((await call("one", row)).status, 400);
  for (const action of ["report", "block", "block"])
    assert.equal((await call("one", { ...row, action })).result.accepted, true);
  assert.deepEqual((await call("one")).result.blocked, ["id:123"]);
  assert.deepEqual((await call("two")).result.blocked, []);
  assert.equal(
    db.prepare("SELECT count(*) n FROM listing_moderation").get().n,
    2,
  );
  db.close();
});

test("no chat, transcription or playback request can start with revoked consent", async () => {
  const controller = new AbortController();
  const { signal } = controller;
  controller.abort();
  let calls = 0,
    removed = false;
  const api = {
    apiFetch: async () => {
      calls++;
      throw Error();
    },
  };
  const chat = load("lib/loveizmirApi.ts", { "./apiClient": api });
  const voice = load("lib/nireyaSes.ts", {
    "@/lib/apiClient": api,
    "expo-audio": { RecordingPresets: {}, setAudioModeAsync: async () => {} },
    "expo-file-system": {
      File: class {
        async base64() {
          return "sample";
        }
        delete() {
          removed = true;
        }
      },
    },
  });
  await assert.rejects(chat.askLoveizmir(signal, "tr", "question"));
  await voice.yanitiSeslendir(signal, "answer", "kadin");
  assert.equal(
    await voice.kaydiYaziyaDok(
      { stop: async () => {}, uri: "recording" },
      signal,
    ),
    "",
  );
  assert.equal(calls, 0);
  assert.ok(removed);
});

test("the iOS release advances beyond build 2 with consistent microphone purpose strings", () => {
  const { expo } = JSON.parse(read("app.json"));
  assert.ok(Number(expo.ios.buildNumber) > 2);
  const audio = expo.plugins.find((p) => p[0] === "expo-audio")[1];
  assert.equal(
    audio.microphonePermission,
    expo.ios.infoPlist.NSMicrophoneUsageDescription,
  );
});

test("inactive priced products do not make a market category visible", () => {
  const item = {
    id: "id",
    productType: "BOAT",
    titleTr: "Tour",
    amountMinor: 12000,
    cta: {
      status: "UNAVAILABLE",
      enabled: false,
      reservationMode: "BUY_REQUEST",
    },
  };
  const page = screen("app/(tabs)/life.tsx", {
    visible: ["boat"],
    api: {
      useListMarketplaceProducts: () => ({ data: envelope({ items: [item] }) }),
    },
  });
  assert.doesNotMatch(page.render().text, /Tour|Pazar|12000/);
});

test("favorite names never fall back to database IDs and selected product still opens", () => {
  const favorite = {
    id: "row",
    userId: "member",
    entityId: "private-id",
    entityType: "PRODUCT",
    placeId: null,
    createdAt: "2026-12-27",
  };
  const page = screen("app/profile.tsx", {
    api: {
      useGetMeFavorites: () => ({ data: envelope({ items: [favorite] }) }),
    },
  });
  let route;
  page.router.push = (value) => {
    route = value;
  };
  page.render().byId("profile-favorites").onPress();
  const favorites = page.render();
  assert.doesNotMatch(favorites.text, /private-id|PRODUCT/);
  favorites.nodes
    .find((n) => n.type === "Text" && n.props.onPress)
    .props.onPress();
  assert.equal(route.params.productId, "private-id");
});

test("both permission choices are actionable and dismissal declines", () => {
  let choice;
  const { PermissionPrompt } = load("components/PermissionPrompt.tsx", {
    "react-native": {
      StyleSheet: { create: (x) => x },
      Pressable: "Pressable",
      Modal: "Modal",
    },
    "@/hooks/useColors": { useColors: () => ({}) },
  });
  const dialog = PermissionPrompt({
    visible: true,
    onAllow: () => {
      choice = true;
    },
    onLater: () => {
      choice = false;
    },
  });
  const actions = dialog.props.children.props.children.props.children.filter(
    (c) => c.type === "Pressable",
  );
  actions[0].props.onPress();
  assert.equal(choice, true);
  actions[1].props.onPress();
  assert.equal(choice, false);
  choice = null;
  dialog.props.onRequestClose();
  assert.equal(choice, false);
});

function pressText(view, text) {
  const node = view.nodes.find((n) =>
    n.type === "Pressable" && n.props.children?.props?.children === text
  );
  assert.ok(node, text);
  return node.props.onPress();
}

for (const platform of ["ios", "android", "web"]) {
  test(platform + " keeps publishing and limits external payment prompts to non-iOS", async () => {
    const links = [];
    const panel = screen("app/publisher/panel.tsx", {
      platform,
      openURL: url => links.push(url),
      api: { useGetNewsPublisherPanel: () => ({ data: envelope({ publisher: { id: "p" } }) }) },
    }).render();
    const posts = [];
    const form = screen("app/(tabs)/life.tsx", {
      platform, params: { seg: "list" },
      useListings: () => ({ refresh() {} }),
      modules: { "@/lib/apiClient": { apiFetch: async (url, init) => {
        posts.push([url, init.method]);
        return { ok: true };
      } } },
    });
    for (const n of form.render().nodes)
      if (n.type === "TextInput") n.props.onChangeText("test@example.org");
    const listing = form.render();
    await listing.button("İlanı gönder").onPress();
    assert.deepEqual(posts, [["/api/listings", "POST"]]);
    assert.match(panel.text, /onaylandı/);
    assert.match(listing.text, /İlanı Gönder/);
    assert.match(listing.text, /editör onayından/);
    if (platform === "ios") {
      assert.doesNotMatch(panel.text, /Teklif|Paketler|premium|ödeme|loveizmir.com/);
      assert.doesNotMatch(listing.text, /Yayın ücreti|iletişime geçer/);
      assert.match(listing.text, /Fiyat aralığı sunduğunuz hizmet içindir/);
    } else {
      assert.match(listing.text, /Yayın ücreti için ekibimiz sizinle iletişime geçer/);
      pressText(panel, "Web'den Teklif Alın");
      assert.deepEqual(links, ["https://loveizmir.com/yayinci-paneli"]);
    }
  });
}

test("panel separates invalid and failed reads from explicit empty state and refreshes feed status", () => {
  let calls = 0, result;
  const page = screen("app/publisher/panel.tsx", {
    language: "en",
    api: { useGetNewsPublisherPanel: () => ({ ...result, refetch: () => calls++ }) },
  });
  for (result of [
    { error: Error("offline"), data: { application: null } },
    { isError: true },
    { data: { error: "unauthorized", data: { publisher: null } } },
    { data: envelope({}) },
    { data: envelope({ application: "bad" }) },
    { data: envelope(null) },
  ]) {
    const view = page.render();
    assert.match(view.text, /Could not load the publisher panel/);
    assert.doesNotMatch(view.text, /Başvurunuz Bulunmuyor/);
    view.button("Try Again").onPress();
  }
  assert.equal(calls, 6);
  result = { data: envelope({ application: null, publisher: null }) };
  assert.match(page.render().text, /Başvurunuz Bulunmuyor/);
  result = { data: { application: { status: "REJECTED" } } };
  assert.match(page.render().text, /rejected.*No sync status reported/);
  result = { data: envelope({ application: { status: "APPROVED" }, feed: { syncEnabled: true } }) };
  assert.match(page.render().text, /approved.*Automatic syncing is on/);
  page.render().button("Refresh status").onPress();
  assert.equal(calls, 7);
  result.data.data.feed.syncEnabled = false;
  assert.match(page.render().text, /Automatic syncing is off/);
});

for (const language of ["tr", "en"]) {
  const t = key => i18n.translate(language, key);
  test(language + " guest and member privacy links, separate Nirpax action and scoped confirmation", async () => {
    const opened = [];
    const modules = {
      "expo-web-browser": { openBrowserAsync: async url => opened.push(url) },
    };
    const guest = screen("app/profile.tsx", { user: null, language, modules }).render();
    const member = screen("app/profile.tsx", { language, modules });
    member.render().byId("profile-settings").onPress();
    const settings = member.render();
    for (const view of [guest, settings]) {
      assert.ok(view.text.includes(t("account.privacy")));
      await view.nodes.find(n => n.props?.accessibilityLabel === t("account.privacy")).props.onPress();
    }
    assert.ok(!guest.text.includes(t("account.nirpax")));
    assert.ok(settings.text.includes(t("account.nirpaxWarning")));
    await settings.nodes.find(n => n.props?.accessibilityLabel === t("account.nirpax")).props.onPress();
    assert.equal(member.alerts.length, 0);
    assert.deepEqual(opened, ["https://loveizmir.com/gizlilik", "https://loveizmir.com/gizlilik", "https://nirpax.io/hesap-silme"]);
    settings.byId("delete-account-btn").onPress();
    assert.match(member.alerts[0][1], /Loveİzmir.*Nirpax/);
    assert.match(member.alerts[0][1], /etkilenmeyecek|will remain/);
  });

  test(language + " publisher consent starts unchecked, can be withdrawn and gates the actual payload", () => {
    const sent = [];
    const page = screen("app/publisher/apply.tsx", {
      language,
      api: { useCreateNewsPublisherApplication: () => ({
        isPending: false,
        mutate: ({ data }) => sent.push(data),
      }) },
    });
    const values = ["Firma", "Gazete", "Ad Soyad", "test@example.org", "https://example.org", "Telif beyanım"];
    page.render().nodes.filter(n => n.type === "TextInput").forEach((n, i) => n.props.onChangeText(values[i]));
    const checkbox = () => page.render().nodes.find(n => n.props?.accessibilityRole === "checkbox").props;
    const submit = () => page.render().button(t("publisher.submit"));
    for (const key of ["publisher.terms", "publisher.dataUse", "publisher.declaration", "account.privacy"])
      assert.ok(page.render().text.includes(t(key)));
    assert.equal(checkbox().accessibilityState.checked, false);
    assert.equal(submit().disabled, true);
    submit().onPress();
    checkbox().onPress();
    assert.equal(submit().disabled, false);
    checkbox().onPress();
    submit().onPress();
    assert.equal(sent.length, 0);
    checkbox().onPress();
    submit().onPress();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].termsAccepted, true);
    assert.equal(sent[0].termsVersion, "1.0");
    assert.equal(sent[0].rightsDeclaration, values[5]);
  });
}

test("native release preflight rejects missing or unsafe origins and preserves development and web", () => {
  const base = require("../lib/apiBase");
  const env = {};
  const stub = { transformer: { getTransformOptions: () => "passed" }, resolver: {} };
  load("metro.config.js", {
    "expo/metro-config": { getDefaultConfig: () => stub },
    "./lib/apiBase": base,
  }, { process: { env }, module: stub, __dirname });
  const check = (platform, dev = false) => stub.transformer.getTransformOptions([], { platform, dev });
  assert.equal(check("web"), "passed");
  assert.equal(check("ios", true), "passed");
  for (const value of [undefined, "", " ", "/api", "bad", "http://localhost", "https:///bad", "https://a:b@example.org", "https://example.org?bad", "https://example.org#x"]) {
    env.EXPO_PUBLIC_API_BASE_URL = value;
    for (const platform of ["ios", "android"])
      assert.throws(() => check(platform), /EXPO_PUBLIC_API_BASE_URL/);
  }
  env.EXPO_PUBLIC_API_BASE_URL = "https://loveizmir.com/";
  assert.equal(check("ios"), "passed");
  assert.equal(check("android"), "passed");
  env.EXPO_NO_CLIENT_ENV = "1";
  assert.throws(() => check("ios"), /inlining/);
});

test("API initialization never crashes on invalid release config or silently uses a development domain", () => {
  for (const [platform, dev, value, expected] of [
    ["ios", false, undefined, null],
    ["ios", false, "invalid", null],
    ["ios", false, "http://example.org", null],
    ["ios", false, "https://loveizmir.com/", "https://loveizmir.com"],
    ["ios", true, undefined, "https://dev.example.org"],
    ["android", true, "http://localhost:8000/", "http://localhost:8000"],
    ["web", false, undefined, ""],
  ]) {
    let url, getter;
    const api = load("lib/apiClient.ts", {
      "./apiBase": require("../lib/apiBase"),
      "react-native": { Platform: { OS: platform } },
      "@workspace/api-client-react": {
        setBaseUrl: v => url = v,
        setAuthTokenGetter: v => getter = v,
      },
    }, { __DEV__: dev, process: { env: { EXPO_PUBLIC_DOMAIN: "dev.example.org", EXPO_PUBLIC_API_BASE_URL: value } } });
    assert.equal(api.apiConfigured, expected !== null);
    assert.equal(url, expected || null);
    if (expected === null) {
      assert.equal(getter, null);
      assert.throws(() => api.getApiBase(), /EXPO_PUBLIC_API_BASE_URL/);
    } else assert.equal(api.getApiBase(), expected);
  }
});

test("news moderation records reports and blocks, including sponsored stories and directory entries", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(read("server/migrations/001_listing_moderation.sql"));
  const handler = createModerationHandler(db, async () => "member");
  let readBlocked, blocked = [];
  const { useModeration } = load("hooks/useServiceCatalog.tsx", {
    react: { createContext: () => ({}) },
    "@/lib/auth": { useAuth: () => ({ user: { id: "member" } }) },
    "@tanstack/react-query": {
      useQuery: ({ queryFn }) => { readBlocked = queryFn; return { data: blocked }; },
      useQueryClient: () => ({
        cancelQueries() {},
        setQueryData: (key, update) => { blocked = update(blocked); },
      }),
    },
    "@/lib/apiClient": { apiFetch: async (url, init) => {
      assert.equal(url, "/api/listings/moderation");
      const req = Readable.from(init ? [init.body] : []);
      req.method = init?.method || "GET";
      req.headers = { authorization: "Bearer member" };
      let ok, body;
      await handler(req, {
        writeHead: code => ok = code === 200,
        end: s => body = JSON.parse(s),
      });
      return { ok, json: async () => body };
    } },
  });
  const publisher = { id: "p", publicationName: "İzmir Gazete" };
  const article = { id: "a", publisherName: "izmir gazete" };
  const api = {
    useListNewsPublishers: () => ({ data: envelope({ items: [publisher] }) }),
    useListNews: () => ({ data: envelope({
      items: [article, { id: "b", publisherName: "Other" }],
      sponsored: [{ ...article, id: "ad" }],
    }) }),
  };
  const directory = () => screen("app/publisher/index.tsx", { api, moderation: useModeration() }).render();
  const news = () => screen("app/(tabs)/news.tsx", { api, moderation: useModeration() })
    .render().nodes.find(n => n.type === "FlatList").props;
  assert.equal(news().data.length, 3);
  const actions = news().renderItem({ item: article }).props.children[1];
  const controls = screen("components/PublisherActions.tsx", {
    component: "PublisherActions", props: actions.props,
  });
  controls.render().nodes.find((n) => n.type === "Pressable").props.onPress();
  const options = controls.alerts[0][2];
  assert.deepEqual(options.map((o) => o.text), ["Bildir", "Yayıncıyı engelle", "İptal"]);
  options[0].onPress();
  await new Promise(setImmediate);
  assert.equal(db.prepare("SELECT listing_id FROM listing_moderation WHERE action='report'").get().listing_id, "article:a");
  options[1].onPress();
  await new Promise(setImmediate);
  assert.deepEqual(blocked, ["news:name:izmir gazete"]);
  assert.deepEqual(await readBlocked(), blocked);
  assert.deepEqual(news().data.map(item => item.id), ["b"]);
  assert.doesNotMatch(directory().text, /İzmir Gazete/);
});

test("a failed block list does not hide the news", () => {
  let retried = 0;
  const page = screen("app/(tabs)/news.tsx", {
    api: {
      useListNewsPublishers: () => ({ data: envelope({ items: [] }) }),
      useListNews: () => ({ data: envelope({ items: [{ id: "a", publisherName: "One" }] }) }),
    },
    moderation: { blocked: undefined, retryModeration: () => { retried++; }, record() {} },
  }).render();
  assert.equal(page.nodes.find((n) => n.type === "FlatList").props.data.length, 1);
  pressText(page, "Engellenen yayıncılar yüklenemedi. Tekrar dene");
  assert.equal(retried, 1);
});

test("only unambiguous deletion results confirm account removal", async () => {
  assert.equal(await queue.submitAccountRequest(async () =>
    envelope({ deleted: true, queued: false }),
  ), "deleted");
  for (const data of [
    { deleted: true, queued: true },
    { deleted: true, request: { state: "PROCESSING" } },
    { deleted: true, request: { state: "FAILED" } },
    { deleted: true, status: "REJECTED", request: { status: "COMPLETED" } },
  ]) {
    assert.equal(await queue.submitAccountRequest(async () => envelope(data)), "failed");
  }
});

test("missing release configuration renders an explanation without starting auth", () => {
  const page = screen("app/_layout.tsx", {
    language: "en",
    modules: {
      "@expo-google-fonts/poppins": { useFonts: () => [true] },
      "@tanstack/react-query": { QueryClient: class {} },
      "expo-splash-screen": { preventAutoHideAsync() {} },
      "@/lib/apiClient": { apiConfigured: false },
      "@/lib/auth": { AuthProvider: () => assert.fail("auth started") },
    },
  });
  assert.match(page.render().text, /Loveİzmir could not start/);
});
