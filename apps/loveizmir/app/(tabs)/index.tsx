import { useLanguage } from "@/contexts/LanguageContext";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AuthBadge } from "@/components/AuthBadge";
import { DailyLoop } from "@/components/DailyLoop";
import { DistrictPulse } from "@/components/DistrictPulse";
import { FomoTicker } from "@/components/FomoTicker";
import { HeartLogo } from "@/components/HeartLogo";
import { useServiceCatalog } from "@/hooks/useServiceCatalog";
import { LoveScoreBadge } from "@/components/LoveScoreBadge";
import { MoodHero } from "@/components/MoodHero";
import { SponsoredPlacement } from "@/components/SponsoredPlacement";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useBlog } from "@/contexts/BlogContext";
import { useNews } from "@/contexts/NewsContext";
import { useColors } from "@/hooks/useColors";

const QUICK = [
  {
    key: "arrival",
    icon: "navigation" as const,
    route: "/guide" as const,
  },
  {
    key: "tours",
    icon: "map" as const,
    route: "/guide" as const,
  },
  {
    key: "boat",
    icon: "anchor" as const,
    route: "/life" as const,
    seg: "boat" as const,
  },
  {
    key: "car",
    icon: "truck" as const,
    route: "/life" as const,
    seg: "car" as const,
  },
  {
    key: "stay",
    icon: "home" as const,
    route: "/life" as const,
    seg: "stay" as const,
  },
] as const;

const HIGHLIGHTS = [
  {
    key: "kordon",
    title: "Kordon",
    image: require("../../assets/images/izmir-kordon.png"),
  },
  {
    key: "konak",
    title: "Konak & Saat Kulesi",
    image: require("../../assets/images/konak.png"),
  },
  {
    key: "asansor",
    title: "Tarihi Asansör",
    image: require("../../assets/images/asansor.png"),
  },
  {
    key: "cesme",
    title: "Alaçatı",
    image: require("../../assets/images/cesme-alacati.png"),
  },
  {
    key: "urla",
    title: "Urla Marina",
    image: require("../../assets/images/urla-marina.png"),
  },
  {
    key: "ephesus",
    title: "Efes",
    image: require("../../assets/images/ephesus.png"),
  },
] as const;

function BlogTeaser() {
  const colors = useColors();
  const { t } = useLanguage();
  const router = useRouter();
  const { posts, error, refresh } = useBlog();
  const today = posts[0];
  if (!today && !error) return null;

  return (
    <Pressable
      onPress={() => today ? router.push("/blog") : void refresh()}
      style={[
        styles.blogTeaser,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
      accessibilityRole="button"
      accessibilityLabel={today ? t("home.blog") : `${t("home.blog")}. ${t("common.tryAgain")}`}
    >
      <View style={[styles.blogIcon, { backgroundColor: colors.aegeanDeep }]}>
        <Feather name="book-open" size={18} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.blogKicker, { color: colors.accent }]}>
          {t("home.blog")}
        </Text>
        <Text
          style={[styles.blogTitle, { color: colors.foreground }]}
          numberOfLines={2}
        >
          {today?.title ?? t("common.tryAgain")}
        </Text>
        {!!today?.subtitle && (
          <Text
            style={[styles.blogSub, { color: colors.mutedForeground }]}
            numberOfLines={1}
          >
            {today.subtitle}
          </Text>
        )}
      </View>
      <Feather name="arrow-right" size={18} color={colors.accent} />
    </Pressable>
  );
}

export default function DiscoverScreen() {
  const colors = useColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { items, available: newsAvailable } = useNews();
  const { visible } = useServiceCatalog();
  const topNews = useMemo(() => items.slice(0, 3), [items]);

  const topInset =
    Platform.OS === "web" ? Math.max(insets.top, 67) : insets.top;
  const bottomInset = Platform.OS === "web" ? 110 : (insets.bottom || 0) + 90;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: topInset + 12,
          paddingBottom: bottomInset,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <View style={{ flexGrow: 1, flexShrink: 0 }}>
            <Text style={[styles.kicker, { color: colors.mutedForeground }]}>
              {t("home.welcome")}
            </Text>
            <View style={styles.brandRow}>
              <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[styles.brand, { color: colors.aegeanDeep }]}>
                Love
              </Text>
              <HeartLogo size={28} />
              <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[styles.brand, { color: colors.aegeanDeep }]}>
                İzmir
              </Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <ThemeToggle />
            <LoveScoreBadge />
            <AuthBadge />
          </View>
        </View>

        <MoodHero />

        <FomoTicker />

        <DailyLoop />

        <DistrictPulse />

        <View style={styles.quickGrid}>
          {QUICK.filter((q) => !("seg" in q) || visible.includes(q.seg)).map((q) => (
            <Pressable
              key={q.key}
              onPress={() =>
                "seg" in q && q.seg
                  ? router.push({ pathname: q.route, params: { seg: q.seg } })
                  : router.push({ pathname: q.route, params: { tab: q.key } })
              }
              style={[
                styles.quickItem,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t(`category.${q.key}`)}
            >
              <View
                style={[
                  styles.quickIcon,
                  { backgroundColor: colors.secondary },
                ]}
              >
                <Feather name={q.icon} size={20} color={colors.accent} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.foreground }]}>
                {t(`category.${q.key}`)}
              </Text>
            </Pressable>
          ))}
        </View>

        <SponsoredPlacement placementKey="A2" />

        <View style={styles.sectionTitleRow}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
            {t("home.highlights")}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cardRow}
          decelerationRate="fast"
          snapToInterval={228}
        >
          {HIGHLIGHTS.map((h) => (
            <Pressable
              key={h.key}
              style={[styles.bigCard, { backgroundColor: colors.card }]}
              onPress={() => router.push("/guide")}
              accessibilityRole="button"
              accessibilityLabel={`${h.title} için rehberi aç`}
            >
              <Image
                source={h.image}
                style={styles.bigCardImg}
                contentFit="cover"
              />
              <LinearGradient
                colors={["transparent", "rgba(0,0,0,0.7)"]}
                style={styles.bigCardOverlay}
              />
              <View style={styles.bigCardText}>
                <Text style={styles.bigCardTitle}>{h.title}</Text>
                <Text style={styles.bigCardSubtitle}>{t(`home.${h.key}`)}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>

        <Pressable
          style={[
            styles.servicesBanner,
            { backgroundColor: colors.aegeanDeep },
          ]}
          onPress={() => router.push("/life")}
          accessibilityRole="button"
          accessibilityLabel={t("home.services")}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.servicesTitle}>{t("home.services")}</Text>
          </View>
          <View style={styles.servicesArrow}>
            <Feather name="arrow-right" size={20} color="#fff" />
          </View>
        </Pressable>

        <BlogTeaser />

        <Pressable
          style={[styles.sectionTitleRow, { alignItems: "center", minHeight: 44 }]}
          onPress={() => router.push("/news")}
          accessibilityRole="button"
          accessibilityLabel={t("tab.news")}
        >
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
            {t("news.title")}
          </Text>
          <Feather name="arrow-right" size={20} color={colors.accent} />
        </Pressable>
        {newsAvailable && topNews.length > 0 && (
          <View style={{ paddingHorizontal: 20, gap: 10 }}>
            {topNews.map((n) => (
              <Pressable
                key={n.id}
                onPress={() => router.push("/news")}
                style={[
                  styles.newsRow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${n.title} haberini haberler ekranında aç`}
              >
                <View style={styles.newsTopRow}>
                  <View
                    style={[
                      styles.newsBadge,
                      { backgroundColor: colors.secondary },
                    ]}
                  >
                    <Text
                      style={[styles.newsBadgeText, { color: colors.accent }]}
                    >
                      {n.category}
                    </Text>
                  </View>
                  {n.publishedAt ? (
                    <Text
                      style={[
                        styles.newsTime,
                        { color: colors.mutedForeground },
                      ]}
                    >
                      {n.publishedAt}
                    </Text>
                  ) : null}
                </View>
                <Text
                  style={[styles.newsTitle, { color: colors.foreground }]}
                  numberOfLines={2}
                >
                  {n.title}
                </Text>
                <Text
                  style={[
                    styles.newsSummary,
                    { color: colors.mutedForeground },
                  ]}
                  numberOfLines={2}
                >
                  {n.summary}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    flexGrow: 1,
    maxWidth: "100%",
    gap: 8,
  },
  headerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  kicker: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  brand: {
    fontFamily: "Poppins_700Bold",
    fontSize: 26,
    letterSpacing: -0.5,
  },

  hero: {
    height: 220,
    marginHorizontal: 20,
    borderRadius: 24,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  heroContent: { padding: 20, gap: 6 },
  heroKicker: {
    color: "#fff",
    opacity: 0.9,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  heroTitle: {
    color: "#fff",
    fontFamily: "Poppins_700Bold",
    fontSize: 26,
    lineHeight: 32,
  },
  heroCta: {
    marginTop: 10,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  heroCtaText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 14 },

  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 14,
    marginTop: 20,
    gap: 8,
  },
  quickItem: {
    width: "31%",
    marginHorizontal: "1.16%",
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    gap: 6,
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  quickEn: {
    fontFamily: "Inter_500Medium",
    fontSize: 10,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },

  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 20,
    marginTop: 28,
    marginBottom: 12,
    gap: 8,
  },
  sectionTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: 20,
    letterSpacing: -0.3,
  },
  sectionTitleEn: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    paddingBottom: 3,
  },
  linkText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },

  cardRow: { paddingHorizontal: 20, gap: 12 },
  bigCard: {
    width: 216,
    height: 280,
    borderRadius: 22,
    overflow: "hidden",
  },
  bigCardImg: { width: "100%", height: "100%" },
  bigCardOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "65%",
  },
  bigCardText: { position: "absolute", left: 16, right: 16, bottom: 16 },
  bigCardTitle: { color: "#fff", fontFamily: "Poppins_700Bold", fontSize: 19 },
  bigCardSubtitle: {
    color: "rgba(255,255,255,0.85)",
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    marginTop: 3,
  },

  servicesBanner: {
    marginHorizontal: 20,
    marginTop: 24,
    padding: 18,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  servicesKicker: {
    color: "rgba(255,255,255,0.85)",
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  servicesTitle: {
    color: "#fff",
    fontFamily: "Poppins_700Bold",
    fontSize: 18,
  },
  servicesSub: {
    color: "rgba(255,255,255,0.85)",
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  servicesArrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },

  newsRow: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
  },
  newsTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  newsBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  newsBadgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  newsTime: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
  },
  newsTitle: { fontFamily: "Poppins_600SemiBold", fontSize: 15 },
  newsSummary: { fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18 },
  blogTeaser: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginHorizontal: 20,
    marginTop: 14,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  blogIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  blogKicker: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    letterSpacing: 1.3,
  },
  blogTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 14,
    lineHeight: 19,
    marginTop: 2,
  },
  blogSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    marginTop: 2,
  },
});
