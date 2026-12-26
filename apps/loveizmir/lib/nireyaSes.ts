/**
 * Master AI sesi (NKOS-AI-017, kurallar/master-ai-arayuz.md §5).
 *
 * Yalnız Nireya kadın ve erkek sesi (eleven_v4) vardır; ses sunucuda NirAIHub'da
 * üretilir, cihaz TTS'i kullanılmaz. Sesli istek aynı sunucu kapısından yazıya
 * dökülür ve yazılı istekle aynı Master AI akışına girer.
 *
 * Ses tercihi Nirpax hesabında tutulacak; hesap alanı gelene kadar cihazda saklanır
 * (varsayılan kadın).
 */
import {
  AudioModule,
  RecordingPresets,
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioRecorder,
} from "expo-audio";
import { File, Paths } from "expo-file-system";
import { apiFetch } from "@/lib/apiClient";
import { getString, setString } from "@/lib/storage";

export type NireyaSesi = "kadin" | "erkek";
export const VARSAYILAN_SES: NireyaSesi = "kadin";
const TERCIH_ANAHTARI = "loveizmir.nireyaSes";

export async function sesTercihi(): Promise<NireyaSesi> {
  const v = await getString(TERCIH_ANAHTARI);
  return v === "erkek" ? "erkek" : VARSAYILAN_SES;
}

export async function sesTercihiYaz(ses: NireyaSesi): Promise<void> {
  await setString(TERCIH_ANAHTARI, ses);
}

export type SesDurumu = { seslendirme: boolean; dokum: boolean };
let durumOnbellek: { deger: SesDurumu; zaman: number } | null = null;

export async function sesDurumuGetir(): Promise<SesDurumu> {
  if (durumOnbellek && Date.now() - durumOnbellek.zaman < 60_000) {
    return durumOnbellek.deger;
  }
  try {
    const r = await apiFetch("/api/izmir-ai/ses/durum");
    if (!r.ok) throw new Error("ses_durum");
    const j = (await r.json()) as Partial<SesDurumu>;
    const deger = {
      seslendirme: j.seslendirme === true,
      dokum: j.dokum === true,
    };
    durumOnbellek = { deger, zaman: Date.now() };
    return deger;
  } catch {
    return { seslendirme: false, dokum: false };
  }
}

/** Mikrofon iznini ister; verilmezse false. */
export async function mikrofonIzni(): Promise<boolean> {
  const izin = await AudioModule.requestRecordingPermissionsAsync();
  return izin.granted;
}

export async function kayitIcinHazirla(): Promise<void> {
  await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
}

export async function dinlemeIcinHazirla(): Promise<void> {
  await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
}

export const KAYIT_AYARI = RecordingPresets.HIGH_QUALITY;

/** Kaydı durdurur, m4a dosyasını sunucuda yazıya döker. */
export async function kaydiYaziyaDok(
  recorder: AudioRecorder,
  signal: AbortSignal,
): Promise<string> {
  await recorder.stop();
  await dinlemeIcinHazirla();
  const uri = recorder.uri;
  if (!uri) throw new Error("kayit_yok");
  const dosya = new File(uri);
  try {
    const ses = await dosya.base64();
    if (signal.aborted) return "";
    const r = await apiFetch("/api/izmir-ai/ses/dokum", {
      signal,
      method: "POST",
      body: JSON.stringify({ ses, bicim: "m4a" }),
    });
    if (!r.ok) throw new Error("dokum");
    const j = (await r.json()) as { metin?: string };
    return signal.aborted ? "" : (j.metin ?? "").trim();
  } finally {
    try {
      dosya.delete();
    } catch {
      /* temporary file */
    }
  }
}

let calan: AudioPlayer | null = null;

export function seslendirmeyiDurdur() {
  try {
    calan?.remove();
  } catch {
    /* zaten kapalı */
  }
  calan = null;
}

/** AI yanıtını seçili Nireya sesiyle okur. */
export async function yanitiSeslendir(
  signal: AbortSignal,
  metin: string,
  ses?: NireyaSesi,
): Promise<void> {
  seslendirmeyiDurdur();
  const secili = ses ?? (await sesTercihi());
  if (signal.aborted) return;
  const r = await apiFetch("/api/izmir-ai/ses/seslendir", {
    signal,
    method: "POST",
    body: JSON.stringify({ metin, ses: secili }),
  });
  if (!r.ok) throw new Error(`seslendir_${r.status}`);
  const veri = await r.arrayBuffer();
  const dosya = new File(Paths.cache, `nireya-yanit-${Date.now()}.mp3`);
  dosya.create({ overwrite: true });
  dosya.write(new Uint8Array(veri));
  await dinlemeIcinHazirla();
  if (signal.aborted) return;
  calan = createAudioPlayer({ uri: dosya.uri });
  calan.play();
}
