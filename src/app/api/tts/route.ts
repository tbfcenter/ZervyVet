import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 25;
const rateBuckets = new Map<string, number[]>();

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function checkRateLimit(bucketKey: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(bucketKey) ?? [];
  const fresh = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(bucketKey, fresh);
    return false;
  }
  fresh.push(now);
  rateBuckets.set(bucketKey, fresh);

  // Prevent unbounded growth on long-lived worker isolates
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      const kept = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (kept.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, kept);
    }
  }
  return true;
}

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

/**
 * Optional Neural TTS endpoint for /queue-tv.
 * Protected against unauthenticated credit abuse:
 * - On real Supabase deployments, requires either a valid logged-in Supabase JWT
 *   (`Authorization: Bearer <jwt>`) OR a matching `QUEUE_TV_TTS_SECRET` (`x-tv-tts-key`).
 * - Enforces a per-caller sliding-window rate limit (25 req/min).
 * - If no server TTS key (ELEVENLABS_API_KEY / OPENAI_API_KEY) is set, returns 204
 *   so /queue-tv seamlessly falls back to browser Neural voices.
 */
export async function POST(req: NextRequest) {
  try {
    const elevenKey = process.env.ELEVENLABS_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    // Fast path: if no paid TTS provider is configured, avoid auth roundtrips & return 204
    if (!elevenKey && !openaiKey) {
      return new NextResponse(null, { status: 204 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    const isRealDb = Boolean(
      supabaseUrl &&
        supabaseAnonKey &&
        !supabaseUrl.includes("your-project-id") &&
        !supabaseAnonKey.includes("your-anon-public-key")
    );

    let callerKey = `ip:${getClientIp(req)}`;

    if (isRealDb) {
      const tvSecret = process.env.QUEUE_TV_TTS_SECRET;
      const providedTvKey = req.headers.get("x-tv-tts-key")?.trim() ?? "";
      const tvKeyValid = Boolean(
        tvSecret && providedTvKey && constantTimeEqual(providedTvKey, tvSecret)
      );

      if (tvKeyValid) {
        callerKey = `tv:${getClientIp(req)}`;
      } else {
        const authHeader = req.headers.get("authorization") || "";
        const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
        if (!jwt) {
          return NextResponse.json(
            { error: "Unauthorized: login or valid TV TTS key required" },
            { status: 401 }
          );
        }
        const authClient = createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${jwt}` } },
        });
        const { data: userData, error: userErr } = await authClient.auth.getUser(jwt);
        if (userErr || !userData.user) {
          return NextResponse.json(
            { error: "Unauthorized: invalid or expired session" },
            { status: 401 }
          );
        }
        callerKey = `user:${userData.user.id}`;
      }
    }

    if (!checkRateLimit(callerKey)) {
      return NextResponse.json(
        { error: "Too many TTS requests. Please try again shortly." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      text?: string;
      lang?: "th" | "en";
    } | null;

    const text = (body?.text ?? "").trim();
    const lang = body?.lang === "en" ? "en" : "th";
    if (!text || text.length > 280) {
      return NextResponse.json({ error: "Invalid text (1-280 chars)" }, { status: 400 });
    }

    // 1. Official ElevenLabs Multilingual v2
    if (elevenKey) {
      const voiceId =
        lang === "th"
          ? process.env.ELEVENLABS_VOICE_TH || "21m00Tcm4TlvDq8ikWAM"
          : process.env.ELEVENLABS_VOICE_EN || "EXAVITQu4vr4xnSDxMaL";

      const res = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
        {
          method: "POST",
          headers: {
            "xi-api-key": elevenKey,
            "Content-Type": "application/json",
            Accept: "audio/mpeg",
          },
          body: JSON.stringify({
            text,
            model_id: "eleven_multilingual_v2",
            voice_settings: {
              stability: 0.52,
              similarity_boost: 0.78,
              style: 0.15,
              use_speaker_boost: true,
            },
          }),
        }
      );

      if (res.ok) {
        const audio = await res.arrayBuffer();
        return new NextResponse(audio, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Cache-Control": "private, max-age=3600",
            "X-TTS-Provider": "elevenlabs",
          },
        });
      }
    }

    // 2. Official OpenAI Neural TTS
    if (openaiKey) {
      const res = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "tts-1",
          voice: lang === "th" ? "nova" : "shimmer",
          input: text,
          speed: lang === "th" ? 0.94 : 0.96,
        }),
      });

      if (res.ok) {
        const audio = await res.arrayBuffer();
        return new NextResponse(audio, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Cache-Control": "private, max-age=3600",
            "X-TTS-Provider": "openai",
          },
        });
      }
    }

    return new NextResponse(null, { status: 204 });
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
