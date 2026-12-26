// Girişten sonra bildirim izni ön açıklaması + bildirime dokununca rota.
// Girişsiz kullanıcıya hiçbir şey sorulmaz. Yalnız iOS/Android'de çizilir.
import * as Notifications from "expo-notifications";
import { useRootNavigationState, useRouter, type Href } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { PermissionPrompt } from "@/components/PermissionPrompt";
import { useT } from "@/contexts/LanguageContext";
import { useAuth } from "@/lib/auth";
import {
  capturePushSession,
  flushPendingPushDeletes,
  isPushSessionAlive,
  onPushLogoutStart,
  type PushSession,
  getPushPermission,
  internalRouteFromNotification,
  registerPushDevice,
  requestPushPermissionAndRegister,
  shouldShowPushPrePrompt,
  snoozePushPrompt,
} from "@/lib/pushNotifications";

export function PushNotificationGate() {
  const t = useT();
  const router = useRouter();
  const navState = useRootNavigationState();
  const { user, isLoading } = useAuth();
  const [visible, setVisible] = useState(false);
  const checkedFor = useRef<string | null>(null);
  // Güncel oturum; await sonrası sonucun eski oturuma yazılmaması için.
  const userIdRef = useRef<string | null>(null);
  userIdRef.current = user?.id ?? null;
  const handledResponse = useRef<string | null>(null);
  const lastResponse = Notifications.useLastNotificationResponse();

  // Kaydı yürüyen kullanıcı (aynı kullanıcı için ikinci deneme başlamasın).
  const runningFor = useRef<string | null>(null);
  const visibleRef = useRef(false);
  visibleRef.current = visible;
  // Ön sorunun açıldığı oturum; "İzin ver" yalnız bu oturum adına kaydeder.
  const promptSession = useRef<PushSession | null>(null);

  // İzin varsa sessizce kaydol, yoksa uygunsa sor. "Kontrol edildi" yalnız
  // sunucu kaydı başarılı olunca işaretlenir; olmazsa uygulama öne gelince
  // (ayarlardan izin açılınca dahil) yeniden denenir.
  const syncPush = useCallback(async (userId: string) => {
    if (checkedFor.current === userId || runningFor.current === userId) return;
    if (visibleRef.current) return;
    if (!isPushSessionAlive(capturePushSession(userId))) return; // çıkış sürüyor
    runningFor.current = userId;
    // Oturum akışın en başında yakalanır; her await sonrası denetlenir.
    const session = capturePushSession(userId);
    try {
      const stale = () =>
        userIdRef.current !== userId || !isPushSessionAlive(session);
      if (stale()) return;
      // Önceki çıkışta sunucudan silinemeyen kayıt varsa önce onu sil.
      await flushPendingPushDeletes();
      if (stale()) return;
      const { state } = await getPushPermission();
      if (stale()) return;
      if (state === "granted") {
        const ok = await registerPushDevice(session);
        if (ok && !stale()) checkedFor.current = userId;
        return;
      }
      const show = await shouldShowPushPrePrompt();
      // Beklerken çıkış yapıldıysa ya da oturum değiştiyse gösterme.
      if (show && !stale()) {
        promptSession.current = session;
        setVisible(true);
      }
    } finally {
      if (runningFor.current === userId) runningFor.current = null;
    }
  }, []);

  // Çıkış BAŞLADIĞI an açık ön soru kapanır (oturum silinmesini beklemeden).
  useEffect(
    () =>
      onPushLogoutStart(() => {
        promptSession.current = null;
        setVisible(false);
      }),
    [],
  );

  // Oturum açılınca / değişince.
  useEffect(() => {
    if (!user?.id) {
      // Çıkış: açık ön açıklama kapanır.
      checkedFor.current = null;
      setVisible(false);
      return;
    }
    if (isLoading) return;
    void syncPush(user.id);
  }, [user?.id, isLoading, syncPush]);

  // Uygulama öne gelince kayıt henüz başarılı değilse yeniden dene.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      const userId = userIdRef.current;
      if (next === "active" && userId) void syncPush(userId);
    });
    return () => sub.remove();
  }, [syncPush]);

  // Bildirime dokunma (uygulama kapalıyken açılış dahil).
  useEffect(() => {
    if (!lastResponse || isLoading || !navState?.key) return;
    if (
      lastResponse.actionIdentifier !==
      Notifications.DEFAULT_ACTION_IDENTIFIER
    )
      return;
    const id = lastResponse.notification.request.identifier;
    if (handledResponse.current === id) return;
    handledResponse.current = id;
    const route = internalRouteFromNotification(lastResponse.notification);
    if (!route) return;
    const t = setTimeout(() => {
      try {
        router.push(route as Href);
      } catch (err) {
        console.warn("[bildirim] rota açılamadı", route, err);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [lastResponse, isLoading, navState?.key, router]);

  const onAllow = async () => {
    setVisible(false);
    const session = promptSession.current;
    promptSession.current = null;
    if (!session || userIdRef.current !== session.userId) return;
    if (!isPushSessionAlive(session)) return;
    const ok = await requestPushPermissionAndRegister(session);
    if (ok && userIdRef.current === session.userId) {
      checkedFor.current = session.userId;
    }
  };

  const onLater = async () => {
    setVisible(false);
    promptSession.current = null;
    await snoozePushPrompt();
  };

  return (
    <PermissionPrompt
      visible={visible}
      title={t("push.title")}
      body={t("push.info")}
      allow={t("ai.allow")}
      deny={t("push.later")}
      onAllow={onAllow}
      onLater={onLater}
    />
  );
}
