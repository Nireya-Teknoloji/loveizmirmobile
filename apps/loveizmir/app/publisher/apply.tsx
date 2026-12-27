import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator, Alert, Platform } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";

import { useQueryClient } from "@tanstack/react-query";
import { AccountLink } from "@/components/AccountLink";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/hooks/useColors";
import { getGetNewsPublisherPanelQueryKey, useCreateNewsPublisherApplication, type NewsPublisherApplicationInput } from "@workspace/api-client-react";

const TERMS_VERSION = "1.0";

export default function PublisherApplyScreen() {
  const { isAuthenticated, isLoading: authLoading, login } = useAuth();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { t } = useLanguage();
  const client = useQueryClient();
  const [termsAccepted, setTermsAccepted] = useState(false);
  const createMutation = useCreateNewsPublisherApplication();

  const [form, setForm] = useState({
    legalName: "",
    publicationName: "",
    representativeName: "",
    officialEmail: "",
    officialWebsite: "https://",
    rightsDeclaration: "",
  });

  const [error, setError] = useState<string | null>(null);

  if (authLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, paddingHorizontal: 40 }]}>
        <Feather name="shield" size={48} color={colors.mutedForeground} style={{ marginBottom: 16 }} />
        <Text style={[styles.title, { color: colors.foreground, textAlign: "center" }]}>Yayıncı Başvurusu</Text>
        <Text style={[styles.desc, { color: colors.mutedForeground, textAlign: "center", marginBottom: 24 }]}>
          Başvuru yapabilmek için lütfen giriş yapın.
        </Text>
        <Pressable onPress={() => void login()} style={[styles.primaryBtn, { backgroundColor: colors.accent }]}>
          <Text style={styles.btnText}>Giriş Yap</Text>
        </Pressable>
      </View>
    );
  }

  const handleApply = () => {
    if (!termsAccepted || createMutation.isPending) return;
    setError(null);
    if (!form.legalName || !form.publicationName || !form.representativeName || !form.officialEmail) {
      setError("Lütfen tüm zorunlu alanları doldurun.");
      return;
    }

    if (form.rightsDeclaration.length < 10) {
      setError("Telif hakları beyanı en az 10 karakter olmalıdır.");
      return;
    }

    const payload: NewsPublisherApplicationInput = {
      ...form,
      termsVersion: TERMS_VERSION,
      termsAccepted,
      submit: true,
    };

    createMutation.mutate({ data: payload }, {
      onSuccess: () => {
        void client.invalidateQueries({ queryKey: getGetNewsPublisherPanelQueryKey() });
        if (Platform.OS !== "web") {
          Alert.alert("Başarılı", "Başvurunuz alınmıştır. Yayıncı panelinden durumunu takip edebilirsiniz.");
        }
        router.replace("/publisher/panel");
      },
      onError: (err: any) => {
        console.warn("[yayıncı başvurusu] hata", err);
        setError("Başvurun şu an gönderilemedi. Birazdan yeniden dene.");
      }
    });
  };

  const isSubmitting = createMutation.isPending;
  const disabled = !termsAccepted || isSubmitting;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 40, paddingHorizontal: 20 }}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable onPress={() => router.back()} style={styles.backBtn}>
        <Feather name="arrow-left" size={20} color={colors.foreground} />
      </Pressable>

      <Text style={[styles.header, { color: colors.foreground }]}>Yayıncı Başvurusu</Text>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        İzmir Haber ağına resmi yayıncı olarak katılmak için bilgilerinizi girin.
      </Text>

      {error && (
        <View style={[styles.errorBox, { backgroundColor: colors.destructive + "20" }]}>
          <Text style={[styles.errorText, { color: colors.destructive }]}>{error}</Text>
        </View>
      )}

      <View style={styles.formGroup}>
        <Text style={[styles.label, { color: colors.foreground }]}>Yasal Ünvan *</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
          value={form.legalName}
          onChangeText={(val) => setForm(prev => ({ ...prev, legalName: val }))}
          placeholder="Şirket veya Şahıs Ünvanı"
          placeholderTextColor={colors.mutedForeground}
        />
      </View>

      <View style={styles.formGroup}>
        <Text style={[styles.label, { color: colors.foreground }]}>Yayın Adı *</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
          value={form.publicationName}
          onChangeText={(val) => setForm(prev => ({ ...prev, publicationName: val }))}
          placeholder="İzmir Haber Gazetesi"
          placeholderTextColor={colors.mutedForeground}
        />
      </View>

      <View style={styles.formGroup}>
        <Text style={[styles.label, { color: colors.foreground }]}>Temsilci Adı Soyadı *</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
          value={form.representativeName}
          onChangeText={(val) => setForm(prev => ({ ...prev, representativeName: val }))}
          placeholder="Ad Soyad"
          placeholderTextColor={colors.mutedForeground}
        />
      </View>

      <View style={styles.formGroup}>
        <Text style={[styles.label, { color: colors.foreground }]}>Resmi E-posta *</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
          value={form.officialEmail}
          onChangeText={(val) => setForm(prev => ({ ...prev, officialEmail: val }))}
          placeholder="iletisim@gazete.com"
          keyboardType="email-address"
          autoCapitalize="none"
          placeholderTextColor={colors.mutedForeground}
        />
      </View>

      <View style={styles.formGroup}>
        <Text style={[styles.label, { color: colors.foreground }]}>Resmi Web Sitesi *</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
          value={form.officialWebsite}
          onChangeText={(val) => setForm(prev => ({ ...prev, officialWebsite: val }))}
          placeholder="https://..."
          keyboardType="url"
          autoCapitalize="none"
          placeholderTextColor={colors.mutedForeground}
        />
      </View>

      <View style={styles.formGroup}>
        <Text style={[styles.label, { color: colors.foreground }]}>Telif Hakları Beyanı *</Text>
        <TextInput
          style={[styles.input, styles.textArea, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
          value={form.rightsDeclaration}
          onChangeText={(val) => setForm(prev => ({ ...prev, rightsDeclaration: val }))}
          placeholder="İçeriklerin telif haklarına sahip olduğumuzu ve Loveİzmir platformunda listelenmesine izin verdiğimizi beyan ederiz."
          multiline
          numberOfLines={4}
          placeholderTextColor={colors.mutedForeground}
        />
      </View>

      <View style={{ gap: 8 }}>
        <Text style={[styles.label, { color: colors.foreground }]}>
          {t("publisher.terms")} ({TERMS_VERSION})
        </Text>
        <Text style={[styles.desc, { color: colors.foreground }]}>{t("publisher.declaration")}</Text>
        <Text style={[styles.desc, { color: colors.mutedForeground }]}>{t("publisher.dataUse")}</Text>
        <AccountLink to="privacy" />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t("publisher.accept")}
          accessibilityState={{ checked: termsAccepted, disabled: isSubmitting }}
          disabled={isSubmitting}
          onPress={() => setTermsAccepted(!termsAccepted)}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
        >
          <Feather name={termsAccepted ? "check-square" : "square"} size={22} color={colors.accent} />
          <Text style={[styles.desc, { flex: 1, color: colors.foreground }]}>{t("publisher.accept")}</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("publisher.submit")}
        onPress={handleApply}
        disabled={disabled}
        style={[
          styles.submitBtn,
          { backgroundColor: disabled ? colors.muted : colors.accent, marginTop: 24 }
        ]}
      >
        {isSubmitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.btnText}>{t("publisher.submit")}</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  backBtn: { marginBottom: 16, width: 40, height: 40, justifyContent: "center" },
  header: { fontFamily: "Poppins_700Bold", fontSize: 28, letterSpacing: -0.5 },
  subtitle: { fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 24 },
  title: { fontFamily: "Poppins_600SemiBold", fontSize: 22, marginBottom: 8 },
  desc: { fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 22 },
  primaryBtn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  btnText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 15, textAlign: "center" },
  formGroup: { marginBottom: 16 },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 13, marginBottom: 8, marginLeft: 4 },
  input: {
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  textArea: { minHeight: 100, textAlignVertical: "top" },
  submitBtn: { paddingVertical: 16, borderRadius: 12, alignItems: "center" },
  errorBox: { padding: 12, borderRadius: 8, marginBottom: 16 },
  errorText: { fontFamily: "Inter_500Medium", fontSize: 13 },
});
