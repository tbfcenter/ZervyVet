"use client";

import { useEffect, useRef } from "react";
import { getSupabaseClient, isRealSupabaseConfigured } from "@/lib/supabase";

interface UseRealtimeTableOptions {
  /** Unique Supabase channel name per mounted view */
  channelName: string;
  /** Database table names to watch for INSERT/UPDATE/DELETE */
  tables: string[];
  /** Callback triggered silently when any watched table changes */
  onChange: () => void | Promise<void>;
  /** Silent polling fallback interval in ms (defaults to 15000ms) */
  pollIntervalMs?: number;
  /** Debounce delay in ms when bursts of DB events occur (defaults to 300ms) */
  debounceMs?: number;
  /** Disable subscription when view isn't ready */
  enabled?: boolean;
}

/**
 * Subscribe to Supabase Realtime changes across one or more tables
 * with visibility/focus refresh and a lightweight silent polling fallback.
 */
export function useRealtimeTable({
  channelName,
  tables,
  onChange,
  pollIntervalMs = 15000,
  debounceMs = 300,
  enabled = true,
}: UseRealtimeTableOptions) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const tablesKey = tables.join(",");

  useEffect(() => {
    if (!enabled) return;
    const watchedTables = tablesKey.split(",").filter(Boolean);
    if (watchedTables.length === 0) return;

    let debounceTimer: number | null = null;
    const triggerRefresh = () => {
      if (debounceTimer != null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void onChangeRef.current();
      }, debounceMs);
    };

    let subscribed = false;
    let pollTicks = 0;
    const timer =
      pollIntervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState !== "visible") return;
            pollTicks++;
            // When Supabase Realtime is subscribed, back off polling 4x to cut redundant DB load
            if (subscribed && pollTicks % 4 !== 0) return;
            void onChangeRef.current();
          }, pollIntervalMs)
        : null;

    const onVisibleOrFocus = () => {
      if (document.visibilityState === "visible") {
        void onChangeRef.current();
      }
    };
    window.addEventListener("focus", onVisibleOrFocus);
    document.addEventListener("visibilitychange", onVisibleOrFocus);

    const supabase = getSupabaseClient();
    const realDb = isRealSupabaseConfigured();
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null =
      null;

    if (realDb && supabase) {
      let ch = supabase.channel(channelName);
      for (const tbl of watchedTables) {
        ch = ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: tbl },
          triggerRefresh
        );
      }
      channel = ch.subscribe((status) => {
        subscribed = status === "SUBSCRIBED";
      });
    }

    return () => {
      if (timer != null) window.clearInterval(timer);
      if (debounceTimer != null) window.clearTimeout(debounceTimer);
      window.removeEventListener("focus", onVisibleOrFocus);
      document.removeEventListener("visibilitychange", onVisibleOrFocus);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [channelName, tablesKey, pollIntervalMs, debounceMs, enabled]);
}
