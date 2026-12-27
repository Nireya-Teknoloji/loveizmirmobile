import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AccountLink } from "@/components/AccountLink";
import { HeartLogo } from "@/components/HeartLogo";
import {
  AiBrainControls,
  AiSharingControl,
} from "@/components/AiBrainControls";
import { submitAccountRequest } from "@/lib/accountQueue";
import { PassportGrid } from "@/components/PassportGrid";
import { useLanguage } from "@/contexts/LanguageContext";
import { useColors } from "@/hooks/useColors";
import { SUPPORTED_LANGUAGES, type TranslationKey } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import {
  capturePushSession,
  getPushPermission,
  hasPushRegistration,
  pushSupported,
  registerPushDevice,
  requestPushPermissionAndRegister,
  type PushPermissionState,
} from "@/lib/pushNotifications";

import {
  useGetMe,
  getGetMeQueryKey,
  useGetMeDashboard,
  getGetMeDashboardQueryKey,
  useGetMeFavorites,
  getGetMeFavoritesQueryKey,
  useGetMeCollections,
  getGetMeCollectionsQueryKey,
  useGetMeReservations,
  getGetMeReservationsQueryKey,
  useGetMeRequests,
  getGetMeRequestsQueryKey,
  useGetMeNotificationPreferences,
  getGetMeNotificationPreferencesQueryKey,
  useGetMeSupport,
  getGetMeSupportQueryKey,
  useGetMeSessions,
  getGetMeSessionsQueryKey,
  useUpdateMeProfile,
  useRemoveMeFavorite,
  useQueueMeAccountDeletion,
  useQueueMeDataExport,
  type MemberFavoriteInputEntityType,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

type SectionId =
  | "menu"
  | "partner"
  | "dashboard"
  | "edit_profile"
  | "favorites"
  | "collections"
  | "reservations"
  | "requests"
  | "orders"
  | "messages"
  | "events"
  | "membership"
  | "reviews"
  | "notifications"
  | "support"
  | "ai_preferences"
  | "settings"
  | "sessions";

type ProfileFavorite = {
  id: string;
  userId: string;
  placeId: string | null;
  entityType: MemberFavoriteInputEntityType;
  entityId: string;
  title?: unknown;
  createdAt: string;
};

function isProfileRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFavoriteEntityType(
  value: unknown,
): value is MemberFavoriteInputEntityType {
  return (
    value === "PLACE" ||
    value === "PRODUCT" ||
    value === "EVENT" ||
    value === "ARTICLE" ||
    value === "VIDEO" ||
    value === "ROUTE"
  );
}

function isProfileFavorite(value: unknown): value is ProfileFavorite {
  return (
    isProfileRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.userId === "string" &&
    value.userId.length > 0 &&
    (value.placeId === null || typeof value.placeId === "string") &&
    isFavoriteEntityType(value.entityType) &&
    typeof value.entityId === "string" &&
    !!value.entityId.trim() &&
    typeof value.createdAt === "string"
  );
}

function parseProfileFavorites(value: unknown): ProfileFavorite[] | null {
  if (
    !isProfileRecord(value) ||
    !isProfileRecord(value.data) ||
    !isProfileRecord(value.meta) ||
    value.error !== null ||
    !Array.isArray(value.data.items)
  )
    return null;
  return value.data.items.every(isProfileFavorite) ? value.data.items : null;
}

const SECTIONS: {
  id: SectionId;
  icon: React.ComponentProps<typeof Feather>["name"];
  title: TranslationKey;
  ready?: boolean;
}[] = [
  { id: "partner", icon: "briefcase", title: "menu.partner" },
  { id: "dashboard", icon: "activity", title: "menu.dashboard" },
  { id: "edit_profile", icon: "user", title: "menu.edit_profile" },
  { id: "favorites", icon: "heart", title: "menu.favorites" },
  { id: "collections", icon: "grid", title: "menu.collections" },
  { id: "reservations", icon: "calendar", title: "menu.reservations" },
  { id: "requests", icon: "file-text", title: "menu.requests" },
  { id: "orders", icon: "shopping-bag", title: "menu.orders", ready: false },
  {
    id: "messages",
    icon: "message-square",
    title: "menu.messages",
    ready: false,
  },
  { id: "events", icon: "star", title: "menu.events", ready: false },
  { id: "membership", icon: "award", title: "menu.membership", ready: false },
  { id: "reviews", icon: "edit-3", title: "menu.reviews", ready: false },
  { id: "notifications", icon: "bell", title: "menu.notifications" },
  { id: "support", icon: "help-circle", title: "menu.support" },
  { id: "ai_preferences", icon: "cpu", title: "menu.ai_preferences" },
  { id: "sessions", icon: "smartphone", title: "menu.sessions" },
  {
    id: "settings",
    icon: "settings",
    title: "menu.settings",
  },
];

const visibleSections = SECTIONS.filter((s) => s.ready !== false);

export default function ProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, login, logout } = useAuth();
  const { t, isRTL } = useLanguage();

  const [activeSection, setActiveSection] = useState<SectionId>("menu");

  const topInset =
    Platform.OS === "web" ? Math.max(insets.top, 67) : insets.top;
  const bottomInset = Platform.OS === "web" ? 24 : (insets.bottom || 0) + 16;

  const handleLogout = async () => {
    await logout();
    router.back();
  };

  const renderSectionHeader = (title: string, onBack: () => void) => (
    <View style={styles.sectionHeader}>
      <Pressable onPress={onBack} hitSlop={10} style={styles.backBtnInside}>
        <Feather
          name={isRTL ? "arrow-right" : "arrow-left"}
          size={20}
          color={colors.foreground}
        />
      </Pressable>
      <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
        {title}
      </Text>
    </View>
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        direction: isRTL ? "rtl" : "ltr",
      }}
    >
      <View style={[styles.header, { paddingTop: topInset + 8 }]}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: colors.secondary }]}
          accessibilityLabel={t("common.close")}
        >
          <Feather
            name={isRTL ? "arrow-right" : "arrow-left"}
            size={18}
            color={colors.accent}
          />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.aegeanDeep }]}>
            {t("profile.title")}
          </Text>
          <Text style={[styles.sub, { color: colors.mutedForeground }]}>
            {user ? user.firstName || user.email : t("profile.subtitle")}
          </Text>
        </View>
        <HeartLogo size={32} />
      </View>

      {!user ? (
        <ScrollView
          contentContainerStyle={[
            styles.guestContainer,
            { flex: undefined, flexGrow: 1, paddingBottom: bottomInset },
          ]}
        >
          <View
            style={[
              styles.guestIconWrap,
              { backgroundColor: colors.secondary },
            ]}
          >
            <Feather name="user" size={40} color={colors.accent} />
          </View>
          <Text style={[styles.guestTitle, { color: colors.foreground }]}>
            {t("common.signIn")}
          </Text>
          <Text style={[styles.guestSub, { color: colors.mutedForeground }]}>
            {t("profile.guestHint")}
          </Text>
          <Pressable
            onPress={login}
            style={[styles.loginBtn, { backgroundColor: colors.accent }]}
          >
            <Text style={styles.loginBtnText}>{t("common.signIn")}</Text>
          </Pressable>
          <LanguagePicker colors={colors} />
          <AccountLink to="privacy" />
          <AiSharingControl />
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingBottom: bottomInset,
            gap: 20,
          }}
          showsVerticalScrollIndicator={false}
        >
          {activeSection === "menu" ? (
            <View style={{ gap: 8 }}>
              <View
                style={[
                  styles.passportWrap,
                  { borderColor: colors.border, backgroundColor: colors.card },
                ]}
              >
                <PassportGrid />
              </View>

              <View
                style={[
                  styles.menuList,
                  { borderColor: colors.border, backgroundColor: colors.card },
                ]}
              >
                {visibleSections.map((sec, idx) => (
                  <Pressable
                    key={sec.id}
                    testID={`profile-${sec.id}`}
                    onPress={() =>
                      sec.id === "partner"
                        ? router.push("/partner")
                        : setActiveSection(sec.id)
                    }
                    style={[
                      styles.menuItem,
                      idx !== visibleSections.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.menuIcon,
                        { backgroundColor: colors.secondary },
                      ]}
                    >
                      <Feather
                        name={sec.icon}
                        size={16}
                        color={colors.accent}
                      />
                    </View>
                    <Text
                      style={[styles.menuText, { color: colors.foreground }]}
                    >
                      {t(sec.title)}
                    </Text>
                    <Feather
                      name={isRTL ? "chevron-left" : "chevron-right"}
                      size={16}
                      color={colors.mutedForeground}
                    />
                  </Pressable>
                ))}
              </View>

              <Pressable
                onPress={handleLogout}
                style={[
                  styles.logoutBtn,
                  { borderColor: colors.destructive + "40" },
                ]}
              >
                <Feather name="log-out" size={16} color={colors.destructive} />
                <Text
                  style={[styles.logoutText, { color: colors.destructive }]}
                >
                  {t("common.signOut")}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              {renderSectionHeader(
                t(
                  visibleSections.find((s) => s.id === activeSection)?.title ??
                    "profile.title",
                ),
                () => setActiveSection("menu"),
              )}

              {activeSection === "dashboard" && (
                <DashboardSection colors={colors} />
              )}
              {activeSection === "edit_profile" && (
                <ProfileEditSection colors={colors} />
              )}
              {activeSection === "favorites" && (
                <FavoritesSection colors={colors} />
              )}
              {activeSection === "collections" && (
                <CollectionsSection colors={colors} />
              )}
              {activeSection === "reservations" && (
                <ReservationsSection colors={colors} />
              )}
              {activeSection === "requests" && (
                <RequestsSection colors={colors} />
              )}

              {activeSection === "notifications" && (
                <NotificationsSection colors={colors} />
              )}
              {activeSection === "support" && (
                <SupportSection colors={colors} />
              )}
              {activeSection === "ai_preferences" && <AiPreferencesSection />}
              {activeSection === "sessions" && (
                <SessionsSection colors={colors} />
              )}
              {activeSection === "settings" && (
                <SettingsSection colors={colors} />
              )}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

// --- Sections ---

function DashboardSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { data, isLoading, isError } = useGetMeDashboard({
    query: { queryKey: [...getGetMeDashboardQueryKey(), user?.id] },
  });
  if (isLoading) return <LoadingState colors={colors} />;
  if (isError) return <ErrorState colors={colors} />;

  // Sunucu: { counts: { favorites, transactionRequests, bookingIntents, placeInquiries, ... } }
  const counts = (data?.data?.counts as any) || {};
  const talepSayisi =
    (counts.transactionRequests ?? 0) + (counts.placeInquiries ?? 0);

  return (
    <View style={styles.sectionContainer}>
      <View style={styles.statsRow}>
        <StatBox
          label={t("menu.favorites")}
          value={counts.favorites ?? "-"}
          icon="heart"
          color={colors.coral}
          colors={colors}
        />
        <StatBox
          label={t("menu.reservations")}
          value={counts.bookingIntents ?? "-"}
          icon="calendar"
          color={colors.aegean}
          colors={colors}
        />
        <StatBox
          label={t("menu.requests")}
          value={data?.data?.counts ? talepSayisi : "-"}
          icon="message-square"
          color={colors.olive}
          colors={colors}
        />
      </View>
    </View>
  );
}

function ProfileEditSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading } = useGetMe({
    query: { queryKey: [...getGetMeQueryKey(), user?.id] },
  });

  const update = useUpdateMeProfile({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...getGetMeQueryKey(), user?.id],
        });
        Alert.alert(t("profile.success"), t("profile.updated"));
      },
      onError: () =>
        Alert.alert(t("profile.failure"), t("profile.updateError")),
    },
  });

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [bio, setBio] = useState("");

  useEffect(() => {
    if (data?.data) {
      const profile = (data?.data?.profile as any) || {};
      setFirstName(profile.firstName || "");
      setLastName(profile.lastName || "");
      setBio(profile.bio || "");
    }
  }, [data]);

  if (isLoading) return <LoadingState colors={colors} />;

  const handleSave = () => {
    update.mutate({ data: { firstName, lastName, bio } });
  };

  return (
    <View style={styles.sectionContainer}>
      <Text style={[styles.label, { color: colors.foreground }]}>
        {t("profile.firstName")}
      </Text>
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            color: colors.foreground,
          },
        ]}
        value={firstName}
        onChangeText={setFirstName}
      />

      <Text style={[styles.label, { color: colors.foreground }]}>
        {t("profile.lastName")}
      </Text>
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            color: colors.foreground,
          },
        ]}
        value={lastName}
        onChangeText={setLastName}
      />

      <Text style={[styles.label, { color: colors.foreground }]}>
        {t("profile.bio")}
      </Text>
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            color: colors.foreground,
            minHeight: 80,
            textAlignVertical: "top",
          },
        ]}
        value={bio}
        onChangeText={setBio}
        multiline
      />

      <Pressable
        onPress={handleSave}
        disabled={update.isPending}
        style={[
          styles.primaryBtn,
          {
            backgroundColor: colors.accent,
            opacity: update.isPending ? 0.7 : 1,
          },
        ]}
      >
        <Text style={styles.primaryBtnText}>
          {update.isPending ? t("profile.saving") : t("common.save")}
        </Text>
      </Pressable>
    </View>
  );
}

function FavoritesSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useGetMeFavorites({
    query: { queryKey: [...getGetMeFavoritesQueryKey(), user?.id] },
  });
  const remove = useRemoveMeFavorite({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...getGetMeFavoritesQueryKey(), user?.id],
        });
      },
    },
  });
  const parsedFavorites =
    data === undefined ? undefined : parseProfileFavorites(data);
  const favorites = parsedFavorites ?? [];
  const malformed = data !== undefined && parsedFavorites === null;

  if (isLoading) return <LoadingState colors={colors} />;
  if (isError || malformed)
    return (
      <EmptyState colors={colors} message={t("profile.invalidFavorites")} />
    );
  if (favorites.length === 0)
    return <EmptyState colors={colors} message={t("profile.noFavorites")} />;

  return (
    <View style={[styles.sectionContainer, { gap: 10 }]}>
      {favorites.map((fav) => (
        <View
          key={fav.id}
          style={[
            styles.itemCard,
            { borderColor: colors.border, backgroundColor: colors.card },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={[styles.itemTitle, { color: colors.foreground }]}
              onPress={
                fav.entityType === "PRODUCT"
                  ? () =>
                      router.push({
                        pathname: "/product/[productId]",
                        params: { productId: fav.entityId },
                      })
                  : undefined
              }
            >
              {typeof fav.title === "string" && fav.title.trim()
                ? fav.title
                : t(`favorite.${fav.entityType}`)}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              if (fav.entityId.trim().length > 0) {
                remove.mutate({
                  data: { entityId: fav.entityId, entityType: fav.entityType },
                });
              }
            }}
            style={styles.iconBtn}
            hitSlop={8}
          >
            <Feather name="trash-2" size={16} color={colors.destructive} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function CollectionsSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { data, isLoading } = useGetMeCollections({
    query: { queryKey: [...getGetMeCollectionsQueryKey(), user?.id] },
  });
  const collections = (data?.data?.items as any[]) || [];

  if (isLoading) return <LoadingState colors={colors} />;
  if (collections.length === 0)
    return <EmptyState colors={colors} message={t("profile.noCollections")} />;

  return (
    <View style={[styles.sectionContainer, { gap: 10 }]}>
      {collections.map((c, i) => (
        <View
          key={i}
          style={[
            styles.itemCard,
            { borderColor: colors.border, backgroundColor: colors.card },
          ]}
        >
          <Text style={[styles.itemTitle, { color: colors.foreground }]}>
            {c.name}
          </Text>
        </View>
      ))}
    </View>
  );
}

function ReservationsSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { data, isLoading } = useGetMeReservations({
    query: { queryKey: [...getGetMeReservationsQueryKey(), user?.id] },
  });
  const list = (data?.data?.items as any[]) || [];
  if (isLoading) return <LoadingState colors={colors} />;
  if (list.length === 0)
    return <EmptyState colors={colors} message={t("profile.noBookings")} />;
  return (
    <View style={styles.sectionContainer}>
      <Text style={{ color: colors.foreground }}>
        {t("profile.total")} {list.length}
      </Text>
    </View>
  );
}

function RequestsSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const router = useRouter();
  const { user } = useAuth();
  const { data, isLoading } = useGetMeRequests({
    query: { queryKey: [...getGetMeRequestsQueryKey(), user?.id] },
  });
  const list = (data?.data?.items as any[]) || [];
  if (isLoading) return <LoadingState colors={colors} />;
  return (
    <View style={styles.sectionContainer}>
      <Text style={{ color: colors.foreground }}>
        {list.length
          ? t("profile.total") + " " + list.length
          : t("profile.noRequests")}
      </Text>
      <Pressable
        onPress={() => router.push("/transactions")}
        style={[styles.outlineBtn, { borderColor: colors.border }]}
      >
        <Text style={[styles.outlineBtnText, { color: colors.foreground }]}>
          {t("request.history")}
        </Text>
      </Pressable>
    </View>
  );
}

function NotificationsSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { data, isLoading } = useGetMeNotificationPreferences({
    query: {
      queryKey: [...getGetMeNotificationPreferencesQueryKey(), user?.id],
    },
  });
  // Sunucu: deliveryProviders = { inApp: "AVAILABLE", push: "NOT_CONFIGURED", ... }
  const providers =
    (data?.data?.deliveryProviders as Record<string, string> | undefined) || {};
  const kanalAdi: Record<string, string> = {
    inApp: t("profile.inApp"),
    push: t("profile.push"),
    email: t("profile.email"),
    whatsapp: "WhatsApp",
    sms: "SMS",
  };
  const preferences = ((data?.data?.items as any[]) || []).filter(
    (p) =>
      providers[p.channel] === "AVAILABLE" &&
      kanalAdi[p.channel] &&
      (pushSupported() || p.channel !== "push"),
  );

  if (isLoading)
    return (
      <View style={[styles.sectionContainer, { gap: 10 }]}>
        <DevicePushCard colors={colors} />
        <LoadingState colors={colors} />
      </View>
    );
  if (preferences.length === 0)
    return (
      <View style={[styles.sectionContainer, { gap: 10 }]}>
        <DevicePushCard colors={colors} />
        <EmptyState colors={colors} message={t("profile.noNotifications")} />
      </View>
    );

  return (
    <View style={[styles.sectionContainer, { gap: 10 }]}>
      <DevicePushCard colors={colors} />
      {preferences.map((p, i) => {
        return (
          <View
            key={i}
            style={[
              styles.itemCard,
              {
                borderColor: colors.border,
                backgroundColor: colors.card,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: colors.foreground }]}>
                {kanalAdi[p.channel]}
              </Text>
              <Text
                style={[styles.itemMeta, { color: colors.mutedForeground }]}
              >
                {t(p.enabled ? "profile.on" : "profile.off")}
              </Text>
            </View>
            <Feather
              name={p.enabled ? "check-circle" : "circle"}
              size={20}
              color={p.enabled ? colors.accent : colors.mutedForeground}
            />
          </View>
        );
      })}
    </View>
  );
}

function DevicePushCard({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<PushPermissionState | null>(null);
  const [canAskAgain, setCanAskAgain] = useState(false);
  const [registered, setRegistered] = useState(false);

  const refresh = React.useCallback(async () => {
    const session = userId ? capturePushSession(userId) : null;
    const res = await getPushPermission();
    let reg = userId ? await hasPushRegistration(userId) : false;
    // İzin var ama kayıt yoksa (ör. ayarlardan yeni açıldı) kaydı dene.
    if (res.state === "granted" && !reg && session) {
      reg = await registerPushDevice(session);
    }
    setState(res.state);
    setCanAskAgain(res.canAskAgain);
    setRegistered(reg);
  }, [userId]);

  useEffect(() => {
    if (!pushSupported()) return;
    refresh();
    // Ayarlardan dönünce durumu yenile.
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  if (!pushSupported() || state === null) return null;

  // "Açık" yalnız izin VE sunucuda gerçek cihaz kaydı varsa.
  const isOn = state === "granted" && registered;
  const canAskHere = state === "undetermined" && canAskAgain;
  const canRetryHere = state === "granted" && !registered;

  const onPress = async () => {
    if (canAskHere) {
      if (userId) {
        await requestPushPermissionAndRegister(capturePushSession(userId));
      }
      refresh();
    } else if (canRetryHere) {
      refresh();
    } else {
      Linking.openSettings().catch(() => {});
    }
  };

  return (
    <View
      style={[
        styles.itemCard,
        {
          borderColor: colors.border,
          backgroundColor: colors.card,
        },
      ]}
    >
      <View style={[styles.menuIcon, { backgroundColor: colors.secondary }]}>
        <Feather
          name={isOn ? "bell" : "bell-off"}
          size={18}
          color={colors.accent}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.itemTitle, { color: colors.foreground }]}>
          {t("menu.notifications")}
        </Text>
        <Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>
          {isOn ? t("profile.pushOn") : t("profile.pushOff")}
        </Text>
      </View>
      {!isOn && (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={[styles.pushBtn, { backgroundColor: colors.accent }]}
        >
          <Text style={styles.pushBtnText}>
            {canAskHere || canRetryHere
              ? t("profile.enable")
              : t("profile.openSettings")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function SupportSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { data, isLoading } = useGetMeSupport({
    query: { queryKey: [...getGetMeSupportQueryKey(), user?.id] },
  });
  const list = (data?.data?.items as any[]) || [];
  if (isLoading) return <LoadingState colors={colors} />;
  if (list.length === 0)
    return <EmptyState colors={colors} message={t("profile.noTickets")} />;
  return (
    <View style={[styles.sectionContainer, { gap: 10 }]}>
      {list.map((c, i) => (
        <View
          key={c.id ?? i}
          style={[
            styles.itemCard,
            { borderColor: colors.border, backgroundColor: colors.card },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.itemTitle, { color: colors.foreground }]}>
              {c.subject || c.title || t("profile.ticket")}
            </Text>
            <Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>
              {c.createdAt
                ? new Date(c.createdAt).toLocaleDateString("tr-TR")
                : ""}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function AiPreferencesSection() {
  return (
    <View style={[styles.sectionContainer, { gap: 16 }]}>
      <AiBrainControls />
    </View>
  );
}

function SessionsSection({ colors }: { colors: any }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { data, isLoading } = useGetMeSessions({
    query: { queryKey: [...getGetMeSessionsQueryKey(), user?.id] },
  });
  const list = (data?.data?.sessions as any[]) || [];

  if (isLoading) return <LoadingState colors={colors} />;
  if (list.length === 0)
    return <EmptyState colors={colors} message={t("profile.noSessions")} />;

  return (
    <View style={[styles.sectionContainer, { gap: 10 }]}>
      {list.map((s, i) => (
        <View
          key={i}
          style={[
            styles.itemCard,
            { borderColor: colors.border, backgroundColor: colors.card },
          ]}
          testID="session-card"
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.itemTitle, { color: colors.foreground }]}>
              {s.current ? t("profile.current") : t("profile.other")}
            </Text>
            <Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>
              {s.authenticated
                ? t("profile.verified")
                : t("profile.unverified")}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function LanguagePicker({ colors }: { colors: ReturnType<typeof useColors> }) {
  const { language, setLanguage, t } = useLanguage();
  if (SUPPORTED_LANGUAGES.length < 2) return null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
        {t("common.language")}
      </Text>
      <View style={styles.langGrid}>
        {SUPPORTED_LANGUAGES.map((l) => {
          const active = l.code === language;
          return (
            <Pressable
              key={l.code}
              onPress={() => setLanguage(l.code)}
              style={[
                styles.langChip,
                {
                  backgroundColor: active ? colors.accent : colors.secondary,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text style={styles.flag}>{l.flag}</Text>
              <Text
                style={[
                  styles.langLabel,
                  { color: active ? "#fff" : colors.foreground },
                ]}
              >
                {l.nativeName}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function AccountAction({
  deletion = false,
  submit,
  onDeleted,
}: {
  deletion?: boolean;
  submit: () => Promise<unknown>;
  onDeleted?: () => Promise<void>;
}) {
  const colors = useColors();
  const { t } = useLanguage();
  const [status, setStatus] = useState<
    "idle" | "pending" | "failed" | "accepted"
  >("idle");
  const busy = React.useRef(false);
  const color = deletion ? colors.destructive : colors.foreground;
  const label = t(deletion ? "account.delete" : "account.export");

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setStatus("pending");
    const result = await submitAccountRequest(submit);
    if (result === "deleted") {
      // Hesap artık yok: cihazdaki oturum da kapanır, ekran girişe döner.
      Alert.alert(t("account.deletedNow"));
      await onDeleted?.();
      return;
    }
    busy.current = result === "accepted";
    setStatus(result);
  };
  const confirm = () => {
    if (!deletion) return void run();
    const warning = t("account.warning");
    if (Platform.OS === "web") {
      if (window.confirm(warning)) void run();
      return;
    }
    Alert.alert(label, warning, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => void run(),
      },
    ]);
  };

  if (status === "pending")
    return (
      <ActivityIndicator
        color={color}
        accessibilityLabel={t("common.loading")}
      />
    );
  if (status === "accepted")
    return (
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: colors.foreground }}
      >
        {t(deletion ? "account.deletedQueued" : "account.exportQueued")}
      </Text>
    );
  return (
    <View style={{ gap: 8 }}>
      {status === "failed" && (
        <Text accessibilityRole="alert" style={{ color: colors.destructive }}>
          {t(deletion ? "account.deleteError" : "account.exportError")}
        </Text>
      )}
      <Pressable
        testID={deletion ? "delete-account-btn" : "data-export-btn"}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={confirm}
        style={[
          styles.outlineBtn,
          { borderColor: deletion ? color : colors.border },
        ]}
      >
        <Feather
          name={deletion ? "trash-2" : "download"}
          size={16}
          color={color}
        />
        <Text style={[styles.outlineBtnText, { color }]}>
          {status === "failed" ? t("common.tryAgain") : label}
        </Text>
      </Pressable>
    </View>
  );
}

function SettingsSection({ colors }: { colors: ReturnType<typeof useColors> }) {
  const exportData = useQueueMeDataExport();
  const deleteAcc = useQueueMeAccountDeletion({
    request: { body: JSON.stringify({ onay: "HESABIMI SIL" }) },
  });
  const { logout } = useAuth();
  const { t } = useLanguage();
  return (
    <View style={[styles.sectionContainer, { gap: 24 }]}>
      <LanguagePicker colors={colors} />
      <AccountLink to="privacy" />
      <AiSharingControl />
      <View style={{ gap: 12 }}>
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
          {t("account.data")}
        </Text>
        <AccountAction submit={() => exportData.mutateAsync()} />
        <AccountAction
          deletion
          submit={() => deleteAcc.mutateAsync()}
          onDeleted={logout}
        />
        <AccountLink to="nirpax" />
      </View>
    </View>
  );
}

function LoadingState({ colors }: { colors: any }) {
  return (
    <View style={{ padding: 40, alignItems: "center" }}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

function ErrorState({ colors }: { colors: any }) {
  const { t } = useLanguage();
  return (
    <View style={{ padding: 40, alignItems: "center" }}>
      <Text
        style={{ color: colors.destructive, fontFamily: "Inter_500Medium" }}
      >
        {t("profile.error")}
      </Text>
    </View>
  );
}

function EmptyState({ colors, message }: { colors: any; message: string }) {
  return (
    <View style={{ padding: 40, alignItems: "center" }}>
      <Text
        style={{
          color: colors.mutedForeground,
          fontFamily: "Inter_400Regular",
          textAlign: "center",
        }}
      >
        {message}
      </Text>
    </View>
  );
}

function StatBox({ label, value, icon, color, colors }: any) {
  return (
    <View
      style={[
        styles.stat,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <View style={[styles.statIcon, { backgroundColor: color + "22" }]}>
        <Feather name={icon} size={14} color={color} />
      </View>
      <Text style={[styles.statValue, { color: colors.foreground }]}>
        {value}
      </Text>
      <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "Poppins_700Bold", fontSize: 22 },
  sub: { fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 },

  guestContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 16,
  },
  guestIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  guestTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: 20,
    textAlign: "center",
  },
  guestSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  loginBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 99,
    marginTop: 8,
  },
  loginBtnText: {
    color: "#fff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
  },

  passportWrap: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 2,
    overflow: "hidden",
  },

  menuList: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    gap: 12,
  },
  menuIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  menuText: { flex: 1, fontFamily: "Inter_500Medium", fontSize: 15 },

  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  logoutText: { fontFamily: "Inter_600SemiBold", fontSize: 15 },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 20,
  },
  backBtnInside: { padding: 8, marginLeft: -8 },
  sectionTitle: {
    flexShrink: 1,
    fontFamily: "Poppins_600SemiBold",
    fontSize: 18,
  },
  sectionContainer: { gap: 16 },

  statsRow: { flexDirection: "row", gap: 10 },
  stat: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    gap: 6,
  },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: { fontFamily: "Poppins_700Bold", fontSize: 18 },
  statLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    textTransform: "uppercase",
  },

  label: { fontFamily: "Inter_500Medium", fontSize: 13, marginBottom: -8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
  },

  primaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 12,
    marginTop: 8,
  },
  primaryBtnText: {
    color: "#fff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },

  itemCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  itemTitle: { fontFamily: "Poppins_600SemiBold", fontSize: 15 },
  itemMeta: { fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 2 },
  iconBtn: { padding: 8 },

  outlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  outlineBtnText: { fontFamily: "Inter_600SemiBold", fontSize: 15 },

  pushBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 99,
    alignItems: "center",
    justifyContent: "center",
  },
  pushBtnText: {
    color: "#fff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },

  notConfigured: {
    padding: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    borderStyle: "dashed",
    gap: 12,
  },
  notConfTitle: { fontFamily: "Poppins_600SemiBold", fontSize: 16 },
  notConfSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    textAlign: "center",
    lineHeight: 18,
  },

  langGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  langChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 99,
    borderWidth: 1,
  },
  flag: { fontSize: 16 },
  langLabel: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
});
