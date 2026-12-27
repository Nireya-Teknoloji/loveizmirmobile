import { useAiBrain } from "@/contexts/AiBrainContext";
import { useLanguage } from "@/contexts/LanguageContext";
/**
 * Master AI baloncuğu (NKOS-AI-016, kurallar/master-ai-arayuz.md §3).
 *
 * Sağ altta 56 pt; Nireya AI ikonu, etiket "Nireya AI".
 * Sohbet açıkken ve klavye açıkken gizlidir. Ana ekranda merkezde bir AI girişi
 * olmadığı için baloncuk orada da görünür; o giriş gelince ana ekranda gizlenir.
 * Dokun: sohbet. Basılı tut: sesli istek (bırakınca yazıya dökülür ve gönderilir,
 * yanıt seçili Nireya sesiyle okunur).
 */
import * as Haptics from "expo-haptics";
import { useAudioRecorder } from "expo-audio";
import { usePathname } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NireyaAiIkon } from "@/components/NireyaAiIkon";
import { useMasterAi } from "@/contexts/MasterAiContext";
import { useColors } from "@/hooks/useColors";
import {
  KAYIT_AYARI,
  kaydiYaziyaDok,
  kayitIcinHazirla,
  mikrofonIzni,
  sesDurumuGetir,
} from "@/lib/nireyaSes";

const BOYUT = 56;
const KENAR = 2;
const SEKME_YOLLARI = ["/", "/guide", "/news", "/life", "/chat"];

type Durum = "bos" | "dinliyor" | "dokuyor" | "hata";

function useKlavyeAcik() {
  const [acik, setAcik] = useState(false);
  useEffect(() => {
    const goster = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setAcik(true),
    );
    const gizle = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setAcik(false),
    );
    return () => {
      goster.remove();
      gizle.remove();
    };
  }, []);
  return acik;
}

export function MasterAiFab() {
  const { aiSignal } = useAiBrain();
  const { t } = useLanguage();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { open, openAndSend, isOpen, canSend } = useMasterAi();
  const klavyeAcik = useKlavyeAcik();
  const recorder = useAudioRecorder(KAYIT_AYARI);
  const [durum, setDurum] = useState<Durum>("bos");
  const [sesAcik, setSesAcik] = useState(false);
  const kayitta = useRef(false);
  const basili = useRef(false);

  useEffect(() => {
    let active = true;
    if (canSend && aiSignal) {
      void sesDurumuGetir().then((d) => {
        if (active) setSesAcik(d.dokum && d.seslendirme);
      });
    } else {
      setSesAcik(false);
      setDurum("bos");
      basili.current = false;
      kayitta.current = false;
      if (recorder.isRecording) void recorder.stop().catch(() => undefined);
    }
    return () => { active = false; };
  }, [canSend, aiSignal, recorder]);

  useEffect(() => {
    if (durum !== "hata") return;
    const t = setTimeout(() => setDurum("bos"), 2500);
    return () => clearTimeout(t);
  }, [durum]);

  const gizli =
    !canSend ||
    !pathname ||
    isOpen ||
    klavyeAcik ||
    pathname.startsWith("/master-ai-widget");
  if (gizli) return null;

  const sekmede = SEKME_YOLLARI.some(
    (p) => pathname === p || pathname.startsWith(p + "/"),
  );
  const alt = (insets.bottom || 0) + (sekmede ? 80 : 20);

  async function kayitBaslat() {
    if (!sesAcik || kayitta.current) return;
    if (!aiSignal) { open(); return; }
    basili.current = true;
    try {
      if (!(await mikrofonIzni())) {
        setDurum("hata");
        return;
      }
      await kayitIcinHazirla();
      await recorder.prepareToRecordAsync();
    } catch {
      setDurum("hata");
      return;
    }
    // İzin penceresi ya da hazırlık sırasında parmak kalktıysa kayıt hiç başlamaz.
    if (!basili.current || aiSignal.aborted) return;
    kayitta.current = true;
    recorder.record();
    setDurum("dinliyor");
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  }

  async function kayitBitir() {
    basili.current = false;
    if (!kayitta.current || !aiSignal) return;
    kayitta.current = false;
    setDurum("dokuyor");
    try {
      const metin = await kaydiYaziyaDok(recorder, aiSignal);
      setDurum("bos");
      if (metin) openAndSend(metin, { sesli: true });
      else setDurum("hata");
    } catch {
      setDurum("hata");
    }
  }

  const durumMetni =
    durum === "dinliyor"
      ? t("voice.listen")
      : durum === "dokuyor"
        ? t("voice.processing")
        : durum === "hata"
          ? t("voice.failure")
          : null;

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      {durumMetni ? (
        <View
          pointerEvents="none"
          style={[
            styles.ipucu,
            {
              right: 16,
              bottom: alt + BOYUT + 10,
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.ipucuMetni, { color: colors.foreground }]}>{durumMetni}</Text>
        </View>
      ) : null}
      <Pressable
        testID="master-ai-baloncuk"
        accessibilityRole="button"
        accessibilityLabel="Nireya AI"
        accessibilityHint={
          sesAcik ? t("voice.hold") : t("voice.open")
        }
        delayLongPress={450}
        onPress={() => {
          if (kayitta.current) return;
          if (Platform.OS !== "web") {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }
          open();
        }}
        onLongPress={sesAcik ? () => void kayitBaslat() : undefined}
        onPressOut={() => void kayitBitir()}
        style={({ pressed }) => [
          styles.fab,
          {
            right: 16,
            bottom: alt,
            transform: [{ scale: durum === "dinliyor" ? 1.12 : pressed ? 0.94 : 1 }],
            borderColor: durum === "dinliyor" ? "#ff5b04" : "#05070d",
          },
        ]}
      >
        <NireyaAiIkon size={BOYUT - 2 * KENAR} />
        {durum === "dokuyor" ? (
          <View style={styles.yukleniyor}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    width: BOYUT,
    height: BOYUT,
    borderRadius: BOYUT / 2,
    overflow: "hidden",
    borderWidth: KENAR,
    backgroundColor: "#05070d",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  yukleniyor: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(5,7,13,0.55)",
  },
  ipucu: {
    position: "absolute",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ipucuMetni: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
});
