import { Feather } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { Alert, Pressable, Text, View } from "react-native";

import { useLanguage } from "@/contexts/LanguageContext";
import { useColors } from "@/hooks/useColors";

const destinations = {
  privacy: "https://loveizmir.com/gizlilik",
  nirpax: "https://nirpax.io/hesap-silme",
};

export function AccountLink({ to }: { to: keyof typeof destinations }) {
  const { t } = useLanguage();
  const colors = useColors();
  const label = t(to === "privacy" ? "account.privacy" : "account.nirpax");
  const warning = to === "nirpax" ? t("account.nirpaxWarning") : undefined;
  const open = async () => {
    try {
      await WebBrowser.openBrowserAsync(destinations[to]);
    } catch {
      Alert.alert(t("account.linkError"));
    }
  };

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={warning}
      onPress={open}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
    >
      <View style={{ flexShrink: 1, gap: 4 }}>
        <Text style={{ color: colors.accent, fontFamily: "Inter_600SemiBold" }}>{label}</Text>
        {warning && <Text style={{ color: colors.mutedForeground }}>{warning}</Text>}
      </View>
      <Feather name="external-link" size={16} color={colors.accent} />
    </Pressable>
  );
}
