"use client";

import { useCallback, useEffect, useState } from "react";

export interface StoredDraft<T> {
  data: T;
  savedAt: string;
}

/**
 * Monitor browser online/offline state safely during SSR & hydration.
 */
export function useNetworkStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(window.navigator.onLine);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}

export function readLocalDraft<T>(storageKey: string): StoredDraft<T> | null {
  if (typeof window === "undefined" || !storageKey) return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    if (!parsed || typeof parsed !== "object" || !("data" in parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeLocalDraft<T>(storageKey: string, data: T): string | null {
  if (typeof window === "undefined" || !storageKey) return null;
  const savedAt = new Date().toISOString();
  try {
    const payload: StoredDraft<T> = { data, savedAt };
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
    return savedAt;
  } catch {
    return null;
  }
}

export function clearLocalDraft(storageKey: string): void {
  if (typeof window === "undefined" || !storageKey) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // ignore storage errors
  }
}

export function formatDraftTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/**
 * Convenience hook that debounces saving a form draft object to localStorage
 * whenever `enabled` is true and `isDirty` is true.
 */
export function useAutoSaveDraft<T>({
  storageKey,
  data,
  enabled,
  isDirty,
  delayMs = 500,
}: {
  storageKey: string;
  data: T;
  enabled: boolean;
  isDirty: boolean;
  delayMs?: number;
}) {
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const clear = useCallback(() => {
    clearLocalDraft(storageKey);
    setLastSavedAt(null);
  }, [storageKey]);

  useEffect(() => {
    setLastSavedAt(readLocalDraft<T>(storageKey)?.savedAt ?? null);
  }, [storageKey]);

  useEffect(() => {
    if (!enabled || !storageKey || !isDirty) return;
    const timer = window.setTimeout(() => {
      const saved = writeLocalDraft(storageKey, data);
      if (saved) setLastSavedAt(saved);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [enabled, storageKey, isDirty, data, delayMs]);

  return { lastSavedAt, clearDraft: clear, setLastSavedAt };
}
