import { NextRequest, NextResponse } from "next/server";

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 15;
const buckets = new Map<string, number[]>();

function allow(ip: string): boolean {
  const now = Date.now();
  const prev = buckets.get(ip) ?? [];
  const fresh = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX) {
    buckets.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  buckets.set(ip, fresh);
  return true;
}

/**
 * Lightweight error telemetry endpoint for client Error Boundaries.
 * Logs structured error details to Cloudflare Workers logs and optionally
 * forwards alerts to ERROR_WEBHOOK_URL (Slack / Discord / Line Notify gateway).
 */
export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("cf-connecting-ip")?.trim() ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    if (!allow(ip)) {
      return new NextResponse(null, { status: 429 });
    }

    const body = (await req.json().catch(() => null)) as {
      message?: string;
      stack?: string;
      digest?: string;
      url?: string;
      source?: string;
      timestamp?: string;
    } | null;

    if (!body?.message) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const entry = {
      source: body.source ?? "client",
      message: String(body.message).slice(0, 500),
      digest: body.digest ? String(body.digest).slice(0, 100) : undefined,
      url: body.url ? String(body.url).slice(0, 300) : undefined,
      timestamp: body.timestamp ?? new Date().toISOString(),
    };

    console.error("[ZervyVet ErrorMonitor]", JSON.stringify(entry));

    const webhook = process.env.ERROR_WEBHOOK_URL;
    if (webhook) {
      void fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `[Zervy Vet Alert] ${entry.message}\nURL: ${entry.url ?? "-"}\nDigest: ${entry.digest ?? "-"}`,
          ...entry,
        }),
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
