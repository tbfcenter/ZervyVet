"use client";

export interface ClientErrorPayload {
  message: string;
  stack?: string;
  digest?: string;
  url?: string;
  source?: string;
}

export function reportClientError(payload: ClientErrorPayload): void {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify({
      message: payload.message.slice(0, 500),
      stack: payload.stack?.slice(0, 1500),
      digest: payload.digest,
      url: payload.url ?? window.location.href,
      source: payload.source ?? "error-boundary",
      timestamp: new Date().toISOString(),
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        "/api/monitoring/error",
        new Blob([body], { type: "application/json" })
      );
    } else {
      void fetch("/api/monitoring/error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      });
    }
  } catch {
    // Never throw inside error reporting
  }
}
