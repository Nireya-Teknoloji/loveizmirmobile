import React from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { HeartLogo } from "@/components/HeartLogo";
import { useColors } from "@/hooks/useColors";

type Props = {
  visible: boolean;
  title: string;
  body: string;
  allow: string;
  deny: string;
  onAllow: () => void;
  onLater: () => void;
  onDismiss?: () => void;
};

export function PermissionPrompt({
  visible,
  title,
  body,
  allow,
  deny,
  onAllow,
  onLater,
  onDismiss,
}: Props) {
  const colors = useColors();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onLater}
      onDismiss={onDismiss}
    >
      <View style={styles.backdrop}>
        <ScrollView
          style={{ width: "100%", maxWidth: 360, flexGrow: 0 }}
          contentContainerStyle={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          accessibilityViewIsModal
        >
          <View
            style={[styles.iconWrap, { backgroundColor: colors.secondary }]}
          >
            <HeartLogo size={30} />
          </View>
          <Text style={[styles.title, { color: colors.foreground }]}>
            {title}
          </Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            {body}
          </Text>
          <Pressable
            onPress={onAllow}
            style={[styles.primaryBtn, { backgroundColor: colors.accent }]}
            accessibilityRole="button"
          >
            <Text style={styles.primaryBtnText}>{allow}</Text>
          </Pressable>
          <Pressable
            onPress={onLater}
            style={styles.secondaryBtn}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text
              style={[
                styles.secondaryBtnText,
                { color: colors.mutedForeground },
              ]}
            >
              {deny}
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10, 22, 38, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: 19,
    textAlign: "center",
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  primaryBtn: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    borderRadius: 99,
    marginTop: 8,
  },
  primaryBtnText: {
    color: "#fff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
  },
  secondaryBtn: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  secondaryBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },
});
