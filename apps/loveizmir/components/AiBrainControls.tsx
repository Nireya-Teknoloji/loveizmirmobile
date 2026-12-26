import { useLanguage } from "@/contexts/LanguageContext";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAiBrain } from "@/contexts/AiBrainContext";
import { useColors } from "@/hooks/useColors";

const splitFacets = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((item) => item.slice(0, 80));

export function AiSharingControl() {
  const colors = useColors();
  const { t } = useLanguage();
  const { aiSignal, requestAi, revokeAi } = useAiBrain();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: !!aiSignal }}
      onPress={() => (aiSignal ? revokeAi() : void requestAi())}
      style={[
        styles.consent,
        { borderColor: aiSignal ? colors.accent : colors.border },
      ]}
    >
      <Feather
        name={aiSignal ? "check-circle" : "circle"}
        size={20}
        color={colors.accent}
      />
      <Text style={[styles.buttonText, { flex: 1, color: colors.foreground }]}>
        {t(aiSignal ? "ai.revoke" : "ai.share")}
      </Text>
    </Pressable>
  );
}

export function AiBrainControls() {
  const { t } = useLanguage();
  const colors = useColors();
  const {
    aiSignal,
    profile,
    memories,
    loading,
    error,
    saveProfile,
    addMemory,
    removeMemory,
    forgetAll,
  } = useAiBrain();
  const [interests, setInterests] = useState("");
  const [districts, setDistricts] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  useEffect(() => {
    if (profile) {
      setInterests((profile.preferenceFacets.interests ?? []).join(", "));
      setDistricts((profile.preferenceFacets.districts ?? []).join(", "));
    }
  }, [profile]);

  if (!aiSignal) return <AiSharingControl />;

  const consent = profile?.memoryConsent ?? false;
  const savePreferences = async () => {
    await saveProfile({
      memoryConsent: consent,
      preferenceFacets: {
        ...(profile?.preferenceFacets ?? {}),
        interests: splitFacets(interests),
        districts: splitFacets(districts),
      },
    });
  };
  const toggleConsent = async () => {
    await saveProfile({
      memoryConsent: !consent,
      preferenceFacets: profile?.preferenceFacets ?? {},
    });
  };
  const onAdd = async () => {
    if (!title.trim() || !content.trim()) return;
    await addMemory({
      category: "preference",
      title: title.trim().slice(0, 160),
      content: content.trim().slice(0, 2000),
    });
    setTitle("");
    setContent("");
  };
  const confirmForget = () =>
    Alert.alert(t("ai.forget"), t("ai.confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("ai.forget"),
        style: "destructive",
        onPress: () => void forgetAll().catch(() => undefined),
      },
    ]);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.title, { color: colors.foreground }]}>
        {t("ai.memory")}
      </Text>
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        {t("ai.memoryHint")}
      </Text>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.coral }]}
        >
          {t("ai.unavailable")}
        </Text>
      ) : null}
      <Pressable
        onPress={() => void toggleConsent().catch(() => undefined)}
        style={[
          styles.consent,
          {
            borderColor: consent ? colors.accent : colors.border,
            backgroundColor: consent ? colors.accent + "22" : colors.background,
          },
        ]}
        accessibilityRole="switch"
        accessibilityState={{ checked: consent }}
        accessibilityLabel={t("ai.memoryAllow")}
      >
        <Feather
          name={consent ? "check-circle" : "circle"}
          size={20}
          color={colors.accent}
        />
        <View style={{ flex: 1 }}>
          <Text style={[styles.buttonText, { color: colors.foreground }]}>
            {consent ? t("ai.memoryOn") : t("ai.memoryAllow")}
          </Text>
          <Text style={[styles.small, { color: colors.mutedForeground }]}>
            {consent ? t("ai.memoryHint") : t("ai.memoryOff")}
          </Text>
        </View>
      </Pressable>
      {consent && (
        <>
          <TextInput
            value={interests}
            onChangeText={setInterests}
            maxLength={1619}
            placeholder={t("ai.interests")}
            placeholderTextColor={colors.mutedForeground}
            style={[
              styles.input,
              {
                color: colors.foreground,
                borderColor: colors.border,
                backgroundColor: colors.background,
              },
            ]}
          />
          <TextInput
            value={districts}
            onChangeText={setDistricts}
            maxLength={1619}
            placeholder={t("ai.districts")}
            placeholderTextColor={colors.mutedForeground}
            style={[
              styles.input,
              {
                color: colors.foreground,
                borderColor: colors.border,
                backgroundColor: colors.background,
              },
            ]}
          />
          <Pressable
            onPress={() => void savePreferences().catch(() => undefined)}
            style={[styles.button, { backgroundColor: colors.aegeanDeep }]}
            accessibilityRole="button"
            accessibilityLabel={t("ai.save")}
          >
            <Text style={styles.buttonLight}>{t("ai.save")}</Text>
          </Pressable>
          <Text style={[styles.label, { color: colors.foreground }]}>
            {t("ai.add")}
          </Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={160}
            placeholder={t("ai.title")}
            placeholderTextColor={colors.mutedForeground}
            style={[
              styles.input,
              {
                color: colors.foreground,
                borderColor: colors.border,
                backgroundColor: colors.background,
              },
            ]}
          />
          <TextInput
            value={content}
            onChangeText={setContent}
            maxLength={2000}
            multiline
            placeholder={t("ai.detail")}
            placeholderTextColor={colors.mutedForeground}
            style={[
              styles.input,
              styles.multiline,
              {
                color: colors.foreground,
                borderColor: colors.border,
                backgroundColor: colors.background,
              },
            ]}
          />
          {!!title.trim() && !!content.trim() && (
            <Pressable
              onPress={() => void onAdd().catch(() => undefined)}
              style={[
                styles.button,
                {
                  backgroundColor:
                    consent && title.trim() && content.trim()
                      ? colors.accent
                      : colors.muted,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t("ai.add")}
              accessibilityState={{
                disabled: !consent || !title.trim() || !content.trim(),
              }}
            >
              <Text style={styles.buttonLight}>{t("ai.add")}</Text>
            </Pressable>
          )}
        </>
      )}
      <Text style={[styles.label, { color: colors.foreground }]}>
        {t("ai.saved")} ({memories.length})
      </Text>
      {loading ? (
        <Text style={[styles.small, { color: colors.mutedForeground }]}>
          {t("common.loading")}
        </Text>
      ) : (
        memories.map((memory) => (
          <View
            key={memory.id}
            style={[styles.memory, { borderColor: colors.border }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.buttonText, { color: colors.foreground }]}>
                {memory.title}
              </Text>
              <Text
                style={[styles.small, { color: colors.mutedForeground }]}
                numberOfLines={2}
              >
                {memory.content}
              </Text>
            </View>
            <Pressable
              onPress={() => void removeMemory(memory.id)}
              style={styles.delete}
              accessibilityRole="button"
              accessibilityLabel={t("common.delete") + " " + memory.title}
            >
              <Feather name="trash-2" size={18} color={colors.coral} />
            </Pressable>
          </View>
        ))
      )}
      <Pressable
        onPress={confirmForget}
        style={[styles.forget, { borderColor: colors.coral }]}
        accessibilityRole="button"
        accessibilityLabel={t("ai.forget")}
      >
        <Feather name="trash-2" size={16} color={colors.coral} />
        <Text style={[styles.forgetText, { color: colors.coral }]}>
          {t("ai.forget")}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 18, borderWidth: 1, gap: 10 },
  title: { fontFamily: "Poppins_600SemiBold", fontSize: 16 },
  hint: { fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18 },
  error: { fontFamily: "Inter_500Medium", fontSize: 12 },
  consent: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
  },
  multiline: { minHeight: 76, paddingTop: 10, textAlignVertical: "top" },
  button: {
    minHeight: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  buttonLight: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 13 },
  buttonText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  small: { fontFamily: "Inter_400Regular", fontSize: 11, lineHeight: 16 },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 13, marginTop: 4 },
  memory: {
    minHeight: 48,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  delete: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  forget: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  forgetText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
});
