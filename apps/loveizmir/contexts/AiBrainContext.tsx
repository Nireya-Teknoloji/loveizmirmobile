import { PermissionPrompt } from "@/components/PermissionPrompt";
import { Platform } from "react-native";
import { createAiPermission } from "@/lib/aiPermission";
import { useLanguage } from "@/contexts/LanguageContext";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  createAiMemory,
  deleteAiData,
  deleteAiMemory,
  getAiMemories,
  getAiProfile,
  putAiProfile,
  recordAiInteraction,
  type AiMemory,
  type AiProfile,
} from "@/lib/aiBrainApi";
import { useAuth } from "@/lib/auth";

type AiBrainValue = {
  aiSignal?: AbortSignal;
  requestAi: () => Promise<boolean>;
  revokeAi: () => void;
  isSignedIn: boolean;
  profile: AiProfile | null;
  memories: AiMemory[];
  loading: boolean;
  error: string | null;
  saveProfile: (
    input: Pick<AiProfile, "memoryConsent" | "preferenceFacets">,
  ) => Promise<void>;
  addMemory: (input: {
    category: string;
    title: string;
    content: string;
  }) => Promise<void>;
  removeMemory: (id: string) => Promise<void>;
  recordInteraction: (input: {
    type: string;
    entityType?: string;
    entityId?: string;
    metadata?: Record<string, string | number | boolean | null>;
  }) => Promise<void>;
  forgetAll: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AiBrainContext = createContext<AiBrainValue | null>(null);
const emptyProfile: AiProfile = { memoryConsent: false, preferenceFacets: {} };

export function AiBrainProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const subject = user?.id;
  const permission = useMemo(() => createAiPermission(), [subject]);
  const [grant, setGrant] = useState<AbortSignal>();
  const aiSignal =
    grant && !grant.aborted && permission.signal() === grant
      ? grant
      : undefined;
  const userId = aiSignal ? (subject ?? null) : null;

  const [promptOpen, setPromptOpen] = useState(false);
  const decision = useRef(false);
  const resolvePrompt = useRef<((ok: boolean) => void) | null>(null);
  const finishPrompt = useCallback(() => {
    resolvePrompt.current?.(decision.current);
    resolvePrompt.current = null;
  }, []);
  const decide = (accepted: boolean) => {
    decision.current = accepted;
    setPromptOpen(false);
    // iOS can present the chat sheet only after the prompt has closed.
    if (Platform.OS !== "ios") finishPrompt();
  };
  React.useLayoutEffect(() => {
    setPromptOpen(false);
    return () => {
      permission.revoke();
      resolvePrompt.current?.(false);
      resolvePrompt.current = null;
    };
  }, [permission]);
  const revokeAi = useCallback(() => {
    permission.revoke();
    setGrant(undefined);
  }, [permission]);
  const requestAi = useCallback(async () => {
    const allowed = await permission.request(
      () =>
        new Promise<boolean>((resolve) => {
          decision.current = false;
          resolvePrompt.current = resolve;
          setPromptOpen(true);
        }),
    );
    if (!allowed || !permission.signal()) return false;
    setGrant(permission.signal());
    return true;
  }, [permission]);
  const activeUser = useRef<string | null>(null);
  const [profile, setProfile] = useState<AiProfile | null>(null);
  const [memories, setMemories] = useState<AiMemory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clear = useCallback(() => {
    setProfile(null);
    setMemories([]);
    setError(null);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const [nextProfile, nextMemories] = await Promise.all([
        getAiProfile(),
        getAiMemories(),
      ]);
      if (activeUser.current === userId) {
        setProfile(nextProfile);
        setMemories(nextMemories);
      }
    } catch {
      if (activeUser.current === userId) {
        setError("AI memory settings could not load. Please try again.");
      }
    } finally {
      if (activeUser.current === userId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    activeUser.current = userId;
    clear();
    if (userId) void refresh();
  }, [userId, clear, refresh]);

  const saveProfile = useCallback(
    async (input: Pick<AiProfile, "memoryConsent" | "preferenceFacets">) => {
      if (!userId || !aiSignal || aiSignal.aborted)
        throw new Error("Please sign in to save AI memory settings.");
      setError(null);
      try {
        const saved = await putAiProfile(
          { ...emptyProfile, ...input },
          aiSignal,
        );
        if (activeUser.current === userId) setProfile(saved);
      } catch {
        setError(
          "Your AI memory settings could not be saved. Please try again.",
        );
        throw new Error("AI profile save failed");
      }
    },
    [userId, aiSignal],
  );

  const addMemory = useCallback(
    async (input: { category: string; title: string; content: string }) => {
      if (!userId || !aiSignal || aiSignal.aborted || !profile?.memoryConsent)
        throw new Error("Please sign in to save a memory.");
      setError(null);
      try {
        const memory = await createAiMemory(input, aiSignal);
        if (activeUser.current === userId)
          setMemories((current) => [memory, ...current]);
      } catch {
        setError(
          "That memory could not be saved. Check consent and try again.",
        );
        throw new Error("AI memory save failed");
      }
    },
    [userId, aiSignal, profile?.memoryConsent],
  );

  const removeMemory = useCallback(
    async (id: string) => {
      if (!userId) return;
      setError(null);
      try {
        await deleteAiMemory(id);
        if (activeUser.current === userId)
          setMemories((current) =>
            current.filter((memory) => memory.id !== id),
          );
      } catch {
        setError("That memory could not be deleted. Please try again.");
      }
    },
    [userId],
  );

  const recordInteraction = useCallback(
    async (input: {
      type: string;
      entityType?: string;
      entityId?: string;
      metadata?: Record<string, string | number | boolean | null>;
    }) => {
      if (!userId || !aiSignal || aiSignal.aborted || !profile?.memoryConsent)
        return;
      await recordAiInteraction(input, aiSignal);
    },
    [profile?.memoryConsent, userId, aiSignal],
  );

  const forgetAll = useCallback(async () => {
    if (!userId) return;
    setError(null);
    try {
      await deleteAiData();
      if (activeUser.current === userId) {
        setProfile(emptyProfile);
        setMemories([]);
      }
    } catch {
      setError("Your AI data could not be deleted. Please try again.");
      throw new Error("AI data deletion failed");
    }
  }, [userId]);

  const value = useMemo<AiBrainValue>(
    () => ({
      aiSignal,
      requestAi,
      revokeAi,
      isSignedIn: Boolean(subject),
      profile: activeUser.current === userId ? profile : null,
      memories: activeUser.current === userId ? memories : [],
      loading,
      error,
      saveProfile,
      addMemory,
      removeMemory,
      recordInteraction,
      forgetAll,
      refresh,
    }),
    [
      aiSignal,
      requestAi,
      revokeAi,
      subject,
      userId,
      profile,
      memories,
      loading,
      error,
      saveProfile,
      addMemory,
      removeMemory,
      recordInteraction,
      forgetAll,
      refresh,
    ],
  );
  return (
    <AiBrainContext.Provider value={value}>
      {children}
      <PermissionPrompt
        visible={promptOpen}
        title={t("ai.share")}
        body={t("ai.info")}
        allow={t("ai.allow")}
        deny={t("ai.deny")}
        onAllow={() => decide(true)}
        onLater={() => decide(false)}
        onDismiss={finishPrompt}
      />
    </AiBrainContext.Provider>
  );
}

export function useAiBrain(): AiBrainValue {
  const value = useContext(AiBrainContext);
  if (!value) throw new Error("useAiBrain must be used inside AiBrainProvider");
  return value;
}
