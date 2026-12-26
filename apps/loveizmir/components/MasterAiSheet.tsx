import { useAiBrain } from "@/contexts/AiBrainContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AiResultCard } from "@/components/AiResultCard";
import { HeartLogo } from "@/components/HeartLogo";
import { NireyaAiIkon } from "@/components/NireyaAiIkon";
import { useAudioRecorder } from "expo-audio";
import {
  KAYIT_AYARI,
  kaydiYaziyaDok,
  kayitIcinHazirla,
  mikrofonIzni,
  sesDurumuGetir,
  sesTercihi,
  sesTercihiYaz,
  seslendirmeyiDurdur,
  yanitiSeslendir,
  type NireyaSesi,
} from "@/lib/nireyaSes";
import { useMasterAi, type MasterMsg } from "@/contexts/MasterAiContext";
import { type LoveIzmirAction } from "@/lib/loveizmirApi";
import { useColors } from "@/hooks/useColors";

/** `**kalın**` işaretlerini göstermeden kalın yazar. */
function renderInline(content: string): React.ReactNode {
  const parts = content.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, i) =>
    /^\*\*[^*\n]+\*\*$/.test(part) ? (
      <Text key={i} style={{ fontFamily: "Inter_600SemiBold" }}>
        {part.slice(2, -2)}
      </Text>
    ) : (
      part
    ),
  );
}

type QuickAction = {
  key: string;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  prompt: string;
};

const QUICK_ACTIONS: QuickAction[] = [
  {
    key: "q1",
    label: "Bugün İzmir’de ne yapabilirim?",
    icon: "compass",
    prompt: "Bugün İzmir’de ne yapabilirim?",
  },
  {
    key: "q2",
    label: "Urla’da güzel bir rota hazırla",
    icon: "map",
    prompt: "Urla’da güzel bir rota hazırla",
  },
  {
    key: "q3",
    label: "Çeşme’de nereleri gezmeliyim?",
    icon: "navigation",
    prompt: "Çeşme’de nereleri gezmeliyim?",
  },
  {
    key: "q4",
    label: "Bu hafta hangi etkinlikler var?",
    icon: "calendar",
    prompt: "Bu hafta hangi etkinlikler var?",
  },
  {
    key: "q5",
    label: "Yakınımdaki restoranları göster",
    icon: "coffee",
    prompt: "Yakınımdaki restoranları göster",
  }
];

export function MasterAiSheet() {
  const { aiSignal } = useAiBrain();
  const { t } = useLanguage();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    isOpen,
    close,
    messages,
    loading,
    send,
    clear,
    responseState,
    canSend,
    widgetStatusLoading: isStatusLoading,
    widgetStatusError: isStatusError,
  } = useMasterAi();
  const [input, setInput] = useState("");
  // Nireya sesi (NKOS-AI-017): sesli istek, yanıtı dinleme, kadın/erkek seçimi.
  const [sesAcik, setSesAcik] = useState({ seslendirme: false, dokum: false });
  const [ses, setSes] = useState<NireyaSesi>("kadin");
  const [mikDurum, setMikDurum] = useState<"bos" | "dinliyor" | "dokuyor" | "hata">("bos");
  const recorder = useAudioRecorder(KAYIT_AYARI);
  const sesliGonderRef = useRef(false);
  const session = useRef(0);
  useEffect(() => {
    const current = ++session.current;
    if (!isOpen || !aiSignal || !canSend) {
      if (recorder.isRecording) void recorder.stop().catch(() => undefined);
      setMikDurum("bos");
      setSesAcik({ seslendirme: false, dokum: false });
      setInput("");
      sesliGonderRef.current = false;
      seslendirmeyiDurdur();
      return;
    }
    void sesDurumuGetir().then((status) => {
      if (session.current === current && !aiSignal.aborted) setSesAcik(status);
    });
    void sesTercihi().then(setSes);
  }, [isOpen, aiSignal, canSend, recorder]);
  const sesSec = useCallback((yeni: NireyaSesi) => {
    setSes(yeni);
    void sesTercihiYaz(yeni);
  }, []);
  const listRef = useRef<FlatList<MasterMsg>>(null);

  const showLoading = isOpen && isStatusLoading;
  const showUnavailable =
    isOpen && !showLoading &&
    (!canSend || isStatusError || responseState === "unavailable");

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 80);
    }
  }, [messages.length, loading]);

  const onSend = useCallback(
    async (text: string) => {
      if (!canSend) return;
      const t = text.trim();
      if (!t) return;
      setInput("");
      if (Platform.OS !== "web") {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
      await send(t);
    },
    [send, canSend],
  );

  const mikrofon = useCallback(async () => {
    if (!aiSignal || aiSignal.aborted) return;
    const current = session.current;
    if (mikDurum === "dinliyor") {
      setMikDurum("dokuyor");
      try {
        const metin = await kaydiYaziyaDok(recorder, aiSignal);
        if (session.current !== current) return;
        setMikDurum("bos");
        if (metin) {
          sesliGonderRef.current = true;
          await onSend(metin);
        } else setMikDurum("hata");
      } catch {
        setMikDurum("hata");
      }
      return;
    }
    if (mikDurum !== "bos" && mikDurum !== "hata") return;
    try {
    if (!(await mikrofonIzni())) {
      setMikDurum("hata");
      return;
    }
    await kayitIcinHazirla();
    await recorder.prepareToRecordAsync();
    if (aiSignal.aborted || session.current !== current) return;
    recorder.record();
    setMikDurum("dinliyor");
    } catch {
      setMikDurum("hata");
    }
  }, [mikDurum, recorder, onSend, aiSignal]);

  // Mikrofonla sorulan sorunun yanıtını seçili sesle oku.
  useEffect(() => {
    if (!aiSignal || !sesAcik.seslendirme || loading || !sesliGonderRef.current) return;
    const son = messages[messages.length - 1];
    if (son?.role !== "assistant") return;
    sesliGonderRef.current = false;
    void yanitiSeslendir(aiSignal, son.content, ses).catch(() => undefined);
  }, [loading, messages, ses, aiSignal, sesAcik.seslendirme]);

  const onNavigate = useCallback(
    async (action: LoveIzmirAction) => {
      try {
        if (action.type === "OPEN_PAGE") {
          const hedef = action.target.startsWith("/")
            ? action.target
            : "/" + action.target;
          // Sunucunun izinli sayfa listesi web adlarını kullanır; mobildeki karşılıkları.
          const MOBIL_KARSILIK: Record<string, string> = {
            "/services": "/life",
            "/ilanlar": "/life",
            "/haberler": "/news",
            "/rehber": "/guide",
            "/sohbet": "/chat",
            "/profil": "/profile",
          };
          const urun = /^\/marketplace\/([0-9a-f-]{36})$/i.exec(hedef);
          const safePath = urun
            ? `/product/${urun[1]}`
            : (MOBIL_KARSILIK[hedef] ?? hedef);
          close();
          router.push(safePath as never);
        } else if (action.type === "OPEN_MAP") {
          const q = encodeURIComponent(action.target);
          await Linking.openURL(
            `https://www.google.com/maps/search/?api=1&query=${q}`,
          );
        } else if (action.type === "PREPARE_WHATSAPP") {
          const num = action.target.replace(/\D/g, "");
          if (num) await Linking.openURL(`https://wa.me/${num}`);
        }
      } catch (e) {
        console.warn("[master-ai] eylem açılamadı", action, e);
      }
    },
    [close, router],
  );

  const renderItem = useCallback(
    ({ item }: { item: MasterMsg }) => {
      const isUser = item.role === "user";
      return (
        <View
          style={[
            styles.bubbleWrap,
            { alignItems: isUser ? "flex-end" : "flex-start" },
          ]}
        >
          {!isUser && (
            <View style={styles.aiHeader}>
              <View
                style={[
                  styles.aiAvatar,
                  { backgroundColor: colors.aegeanDeep },
                ]}
              >
                <NireyaAiIkon size={20} />
              </View>
              <Text style={[styles.aiName, { color: colors.mutedForeground }]}>
                Nireya AI
              </Text>
              {sesAcik.seslendirme ? (
                <Pressable
                  onPress={() => aiSignal && void yanitiSeslendir(aiSignal, item.content, ses).catch(() => undefined)}
                  accessibilityRole="button"
                  accessibilityLabel={t("chat.listen")}
                  hitSlop={10}
                  style={styles.dinleBtn}
                >
                  <Feather name="volume-2" size={14} color={colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>
          )}
          <View
            style={[
              styles.bubble,
              isUser
                ? { backgroundColor: colors.accent }
                : {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth: 1,
                  },
            ]}
          >
            <Text
              style={[
                styles.bubbleText,
                { color: isUser ? "#fff" : colors.foreground },
              ]}
            >
              {renderInline(item.content)}
            </Text>
          </View>
          {!isUser && item.actions && item.actions.length > 0 && (
            <View style={styles.actionsRow}>
              {item.actions.map((a, i) => (
                <Pressable
                  key={`${a.type}-${i}`}
                  onPress={() => onNavigate(a)}
                  style={[
                    styles.actionChip,
                    {
                      backgroundColor: colors.aegeanDeep,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={a.label}
                >
                  <Feather name="arrow-up-right" size={13} color={"#fff"} />
                  <Text style={styles.actionChipText}>{a.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {!isUser && item.cards && item.cards.length > 0 && (
            <View style={styles.cardsCol}>
              {item.cards.map((c) => (
                <AiResultCard
                  key={c.id}
                  card={c}
                  onAction={(card) => onNavigate(card.action)}
                  onAsk={(card) =>
                    void send(`${card.title} hakkında daha fazla bilgi ver`)
                  }
                />
              ))}
            </View>
          )}
        </View>
      );
    },
    [colors, onNavigate, send, sesAcik.seslendirme, ses, aiSignal, t],
  );

  const topInset =
    Platform.OS === "web" ? Math.max(insets.top, 12) : insets.top;

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      transparent
      onRequestClose={close}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.background,
              paddingTop: topInset + 8,
            },
          ]}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={{ flex: 1 }}
          >
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.headerAvatar,
                    { backgroundColor: colors.aegeanDeep },
                  ]}
                >
                  <NireyaAiIkon size={36} />
                </View>
                <View>
                  <Text
                    style={[styles.headerTitle, { color: colors.foreground }]}
                  >
                    Nireya AI
                  </Text>
                  <Text
                    style={[
                      styles.headerSub,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    İzmir’i keşfetmek için bana sor.
                  </Text>
                </View>
              </View>
              {sesAcik.seslendirme ? (
                <View style={[styles.sesSecim, { borderColor: colors.border }]}>
                  {(["kadin", "erkek"] as const).map((k) => (
                    <Pressable
                      key={k}
                      onPress={() => sesSec(k)}
                      accessibilityRole="button"
                      accessibilityLabel={k === "kadin" ? "Kadın sesi" : "Erkek sesi"}
                      accessibilityState={{ selected: ses === k }}
                      style={[
                        styles.sesSecimBtn,
                        ses === k && { backgroundColor: colors.card },
                      ]}
                    >
                      <Text
                        style={[
                          styles.sesSecimMetin,
                          { color: ses === k ? colors.foreground : colors.mutedForeground },
                        ]}
                      >
                        {k === "kadin" ? "Kadın" : "Erkek"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Kapat"
                style={[
                  styles.iconBtn,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Feather name="x" size={18} color={colors.foreground} />
              </Pressable>
            </View>

            {showLoading ? (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
                <ActivityIndicator size="large" color={colors.accent} />
                <Text style={{ fontFamily: "Inter_500Medium", fontSize: 14, color: colors.mutedForeground }}>
                  Loveİzmir AI bağlanıyor…
                </Text>
              </View>
            ) : showUnavailable ? (
              <View style={{ flex: 1, padding: 20 }}>
                <View style={[styles.welcomeCard, { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }]}>
                  <HeartLogo size={28} />
                  <Text style={[styles.welcomeTitle, { color: colors.foreground }]}>
                    {t("ai.unavailable")}
                  </Text>
                  <Text style={[styles.welcomeText, { color: colors.mutedForeground }]}>
                    {t("tab.discover")} · {t("tab.guide")}
                  </Text>
                </View>
              </View>
            ) : messages.length === 0 ? (
              <ScrollView
                contentContainerStyle={{ padding: 20, gap: 14 }}
                showsVerticalScrollIndicator={false}
              >
                <View
                  style={[
                    styles.welcomeCard,
                    { backgroundColor: colors.aegeanDeep },
                  ]}
                >
                  <HeartLogo size={28} />
                  <Text style={styles.welcomeTitle}>
                    Loveİzmir AI
                  </Text>
                  <Text style={styles.welcomeText}>
                    İzmir'i keşfetmek için bana sor.
                  </Text>
                </View>

                <Text
                  style={[
                    styles.suggestionsTitle,
                    { color: colors.mutedForeground },
                  ]}
                >
                  {t("ai.quick")}
                </Text>
                <View style={styles.quickGrid}>
                  {QUICK_ACTIONS.map((q) => (
                    <Pressable
                      key={q.key}
                      onPress={() => void onSend(q.prompt)}
                      style={[
                        styles.quickItem,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.border,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={q.label}
                    >
                      <View
                        style={[
                          styles.quickIconWrap,
                          { backgroundColor: colors.secondary },
                        ]}
                      >
                        <Feather
                          name={q.icon}
                          size={16}
                          color={colors.accent}
                        />
                      </View>
                      <Text
                        style={[
                          styles.quickLabel,
                          { color: colors.foreground },
                        ]}
                        numberOfLines={2}
                      >
                        {q.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            ) : (
              <View style={{ flex: 1 }}>
                {responseState === "degraded" && (
                  <View style={[styles.degradedBanner, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
                    <Feather name="alert-circle" size={16} color={colors.accent} />
                    <Text style={[styles.degradedText, { color: colors.foreground }]}>
                      Sınırlı yanıt modu: Birincil AI şu anda kullanılamıyor; bu yanıt yedek hizmetten sağlandı.
                    </Text>
                  </View>
                )}
                <FlatList
                  ref={listRef}
                  data={messages}
                  keyExtractor={(m) => m.id}
                  renderItem={renderItem}
                  contentContainerStyle={{ padding: 16, gap: 12 }}
                  ListFooterComponent={
                    loading ? (
                      <View style={styles.typingRow}>
                        <ActivityIndicator size="small" color={colors.accent} />
                        <Text style={[styles.typingText, { color: colors.mutedForeground }]}>
                          Loveİzmir AI düşünüyor…
                        </Text>
                      </View>
                    ) : null
                  }
                />
              </View>
            )}

            {canSend && aiSignal && <View
              style={[
                styles.composer,
                {
                  backgroundColor: colors.background,
                  borderTopColor: colors.border,
                  paddingBottom:
                    (Platform.OS === "web" ? 14 : insets.bottom || 14) + 6,
                },
              ]}
            >
              {messages.length > 0 && (
                <Pressable
                  onPress={clear}
                  style={[styles.clearBtn, { borderColor: colors.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Sohbeti temizle"
                >
                  <Feather
                    name="rotate-ccw"
                    size={14}
                    color={colors.mutedForeground}
                  />
                </Pressable>
              )}
              <TextInput
                value={input}
                accessibilityLabel="Loveİzmir AI’a mesaj yaz"
                onChangeText={setInput}
                editable={canSend && mikDurum !== "dinliyor" && mikDurum !== "dokuyor"}
                maxLength={4000}
                placeholder={mikDurum === "dinliyor" ? t("voice.listen") : mikDurum === "hata" ? t("voice.failure") : t("chat.placeholder")}
                placeholderTextColor={colors.mutedForeground}
                style={[
                  styles.input,
                  {
                    color: colors.foreground,
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    opacity: canSend ? 1 : 0.6,
                  },
                ]}
                onSubmitEditing={() => void onSend(input)}
                returnKeyType="send"
                multiline
              />
              {sesAcik.dokum && !loading ? (
                <Pressable
                  onPress={() => void mikrofon()}
                  disabled={!canSend || loading || mikDurum === "dokuyor"}
                  style={[
                    styles.sendBtn,
                    {
                      backgroundColor:
                        mikDurum === "dinliyor" ? "#ff5b04" : colors.card,
                      borderWidth: 1,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={
                    mikDurum === "dinliyor" ? t("voice.send") : t("voice.ask")
                  }
                >
                  {mikDurum === "dokuyor" ? (
                    <ActivityIndicator size="small" color={colors.foreground} />
                  ) : (
                    <Feather
                      name={mikDurum === "dinliyor" ? "square" : "mic"}
                      size={18}
                      color={mikDurum === "dinliyor" ? "#fff" : colors.foreground}
                    />
                  )}
                </Pressable>
              ) : null}
              {!!input.trim() && !loading && mikDurum !== "dinliyor" && <Pressable
                onPress={() => void onSend(input)}
                style={[
                  styles.sendBtn,
                  {
                    backgroundColor:
                      !canSend || !input.trim() || loading
                        ? colors.mutedForeground
                        : colors.accent,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={t("ai.send")}
              >
                <Feather name="arrow-up" size={18} color={"#fff"} />
              </Pressable>}
            </View>}
          </KeyboardAvoidingView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  degradedBanner: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  degradedText: {
    flex: 1,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    lineHeight: 17,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "flex-end",
  },
  sheet: {
    height: "92%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 14,
    gap: 12,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  headerAvatar: {
    overflow: "hidden",
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontFamily: "Poppins_700Bold", fontSize: 18 },
  headerSub: { fontFamily: "Inter_400Regular", fontSize: 11, marginTop: 1 },
  personalizationText: {
    fontFamily: "Inter_400Regular",
    fontSize: 10,
    marginTop: 2,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  welcomeCard: { borderRadius: 22, padding: 22, gap: 8 },
  welcomeTitle: {
    color: "#fff",
    fontFamily: "Poppins_700Bold",
    fontSize: 20,
    marginTop: 6,
  },
  welcomeText: {
    color: "rgba(255,255,255,0.9)",
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 19,
  },

  suggestionsTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.4,
    marginTop: 8,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  suggestionText: { flex: 1, fontFamily: "Inter_500Medium", fontSize: 13 },

  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  quickItem: {
    width: "48%",
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  quickIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: {
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 15,
  },

  bubbleWrap: { gap: 4 },
  aiHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  dinleBtn: { marginLeft: 2, padding: 2 },
  sesSecim: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 999,
    padding: 2,
    marginLeft: "auto",
    marginRight: 8,
  },
  sesSecimBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  sesSecimMetin: { fontFamily: "Inter_600SemiBold", fontSize: 12 },
  aiAvatar: {
    overflow: "hidden",
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  aiName: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    letterSpacing: 0.5,
  },
  bubble: {
    maxWidth: "88%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  bubbleText: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 },

  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 4,
    maxWidth: "88%",
  },
  cardsCol: { gap: 10, marginTop: 8, width: "88%" },
  actionChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  actionChipText: {
    color: "#fff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },

  typingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  typingText: { fontFamily: "Inter_500Medium", fontSize: 12 },

  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  clearBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderWidth: 1,
    borderRadius: 19,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
