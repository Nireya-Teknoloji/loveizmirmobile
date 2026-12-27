import React from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable, Platform, Linking } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";

import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/hooks/useColors";
import { getGetNewsPublisherPanelQueryKey, useGetNewsPublisherPanel } from "@workspace/api-client-react";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// NewsObjectEnvelope has an open schema. Only explicit nulls mean no application.
function readPanel(response: unknown) {
  if (!isRecord(response) || response.error) return null;
  const body = "data" in response ? response.data : response;
  if (!isRecord(body) || body.error) return null;
  const { application, publisher, feed } = body;
  if (
    (application === undefined && publisher === undefined) ||
    (application != null && !isRecord(application)) ||
    (publisher != null && !isRecord(publisher))
  ) return null;

  const status = application?.status;
  const syncEnabled = isRecord(feed) ? feed.syncEnabled : undefined;
  return {
    applied: !!(application || publisher),
    status: publisher?.status === "SUSPENDED" ? "SUSPENDED" : status,
    publisher: !!publisher,
    syncEnabled,
  };
}

export default function PublisherPanelScreen() {
  const { isAuthenticated, isLoading: authLoading, login } = useAuth();
  const colors = useColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { data, isLoading, error, isError, isFetching, refetch } = useGetNewsPublisherPanel({
    query: {
      enabled: isAuthenticated,
      queryKey: getGetNewsPublisherPanelQueryKey(),
      retry: false,
    },
  });

  if (authLoading || (isAuthenticated && isLoading)) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, paddingHorizontal: 40 }]}>
        <Feather name="lock" size={48} color={colors.mutedForeground} style={{ marginBottom: 16 }} />
        <Text style={[styles.title, { color: colors.foreground, textAlign: "center" }]}>Yayıncı Paneli</Text>
        <Text style={[styles.desc, { color: colors.mutedForeground, textAlign: "center", marginBottom: 24 }]}>
          Yayıncı paneline erişmek için giriş yapmalısınız.
        </Text>
        <Pressable
          onPress={() => void login()}
          style={[styles.btn, { backgroundColor: colors.accent }]}
        >
          <Text style={styles.btnText}>Giriş Yap</Text>
        </Pressable>
      </View>
    );
  }

  const panel = error || isError ? null : readPanel(data);
  const statusLabel = () => {
    switch (panel?.status) {
      case "REJECTED": return t("publisher.rejected");
      case "SUSPENDED": return t("publisher.suspended");
      case "DRAFT": return t("publisher.draft");
      case "APPROVED": return t("publisher.approved");
      default: return t(panel?.publisher ? "publisher.approved" : "publisher.pending");
    }
  };
  const refresh = (label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={isFetching}
      onPress={() => void refetch()}
      style={[styles.primaryBtn, { backgroundColor: colors.accent, marginTop: 16 }]}
    >
      {isFetching ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{label}</Text>}
    </Pressable>
  );

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 40, paddingHorizontal: 20 }}
    >
      <Pressable onPress={() => router.back()} style={styles.backBtn}>
        <Feather name="arrow-left" size={20} color={colors.foreground} />
      </Pressable>

      <Text style={[styles.header, { color: colors.foreground }]}>Yayıncı Paneli</Text>

      {!panel ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text accessibilityRole="alert" style={[styles.cardDesc, { color: colors.destructive }]}>
            {t("publisher.error")}
          </Text>
          {refresh(t("common.tryAgain"))}
        </View>
      ) : !panel.applied ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Feather name="file-text" size={32} color={colors.accent} style={{ marginBottom: 12 }} />
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>Başvurunuz Bulunmuyor</Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            İzmir Haber ekosistemine katılmak ve içeriklerinizi İzmirlilerle buluşturmak için yayıncı başvurusu yapabilirsiniz.
          </Text>
          <Pressable
            onPress={() => router.push("/publisher/apply")}
            style={[styles.primaryBtn, { backgroundColor: colors.accent, marginTop: 16 }]}
          >
            <Text style={styles.btnText}>Başvuru Yap</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>Başvuru Durumu</Text>
            <Text style={[styles.cardDesc, { color: colors.mutedForeground, marginTop: 8 }]}>
              {statusLabel()}
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 16 }]}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>{t("publisher.integration")}</Text>
            <Text style={[styles.cardDesc, { color: colors.mutedForeground, marginTop: 8 }]}>
              {t(panel.syncEnabled === true ? "publisher.feedActive"
                : panel.syncEnabled === false ? "publisher.feedInactive" : "publisher.feedUnknown")}
            </Text>
            {refresh(t("publisher.check"))}
          </View>

          {Platform.OS !== "ios" && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 16 }]}>
              <Text style={[styles.cardTitle, { color: colors.foreground }]}>Teklif Al & Paketler</Text>
              <Text style={[styles.cardDesc, { color: colors.mutedForeground, marginTop: 8 }]}>
                Görünürlüğünüzü artırmak için premium paket tekliflerimiz mevcuttur. Paket ve ödeme işlemleri loveizmir.com yayıncı panelinden yapılır.
              </Text>
              <Pressable
                style={[styles.secondaryBtn, { backgroundColor: colors.muted, marginTop: 16 }]}
                onPress={() => void Linking.openURL("https://loveizmir.com/yayinci-paneli")}
              >
                <Text style={[styles.btnText, { color: colors.foreground }]}>Web'den Teklif Alın</Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  backBtn: { marginBottom: 16, width: 40, height: 40, justifyContent: "center" },
  header: { fontFamily: "Poppins_700Bold", fontSize: 28, marginBottom: 24, letterSpacing: -0.5 },
  title: { fontFamily: "Poppins_600SemiBold", fontSize: 22, marginBottom: 8 },
  desc: { fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 22 },
  btn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  btnText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 15, textAlign: "center" },
  card: { padding: 20, borderRadius: 16, borderWidth: 1 },
  cardTitle: { fontFamily: "Poppins_600SemiBold", fontSize: 18 },
  cardDesc: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 22 },
  primaryBtn: { paddingVertical: 12, borderRadius: 8, alignItems: "center" },
  secondaryBtn: { paddingVertical: 12, borderRadius: 8, alignItems: "center" },
});
