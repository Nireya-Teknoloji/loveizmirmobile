import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, View } from "react-native";

import { useLanguage } from "@/contexts/LanguageContext";
import { useColors } from "@/hooks/useColors";
import type { useModeration } from "@/hooks/useServiceCatalog";
import { useAuth } from "@/lib/auth";

export function PublisherActions({ contentId, publisher, record }: {
  contentId: string;
  publisher: string;
  record: ReturnType<typeof useModeration>["record"];
}) {
  const { t } = useLanguage();
  const { isAuthenticated, login } = useAuth();
  const colors = useColors();
  const [pending, setPending] = useState(false);
  if (!publisher) return null;

  async function act(action: "report" | "block") {
    if (!isAuthenticated) return login();
    setPending(true);
    try {
      await record(contentId, publisher, action);
      Alert.alert(t(action === "report" ? "listing.reported" : "news.blocked"));
    } catch {
      Alert.alert(t("listing.failed"));
    } finally {
      setPending(false);
    }
  }

  // Kartı kalabalıklaştırmadan tek düğme; seçenekler dokununca açılır.
  const menu = () => Alert.alert(t("news.options"), undefined, [
    { text: t("news.report"), onPress: () => void act("report") },
    { text: t("news.block"), style: "destructive", onPress: () => void act("block") },
    { text: t("common.cancel"), style: "cancel" },
  ]);

  return (
    <View style={{ alignItems: "flex-end" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("news.options")}
        disabled={pending}
        onPress={menu}
        style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
      >
        {pending ? <ActivityIndicator color={colors.accent} /> : <Feather name="more-horizontal" size={20} color={colors.mutedForeground} />}
      </Pressable>
    </View>
  );
}
