import { NextRequest, NextResponse } from "next/server";

/**
 * Optional Neural TTS endpoint for /queue-tv.
 * Automatically uses official ElevenLabs (ELEVENLABS_API_KEY) or OpenAI (OPENAI_API_KEY)
 * when configured on the server; otherwise returns 204 so the TV cleanly uses
 * the best ranked browser neural voice (e.g., Microsoft Premwadee / Aria Natural).
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      text?: string;
      lang?: "th" | "en";
    } | null;

    const text = (body?.text ?? "").trim();
    const lang = body?.lang === "en" ? "en" : "th";
    if (!text || text.length > 360) {
      return NextResponse.json({ error: "Invalid text" }, { status: 400 });
    }

    // 1. Official ElevenLabs Multilingual v2 (ultra-natural Thai & English)
    const elevenKey = process.env.ELEVENLABS_API_KEY;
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
            "Cache-Control": "public, max-age=3600",
            "X-TTS-Provider": "elevenlabs",
          },
        });
      }
    }

    // 2. Official OpenAI Neural TTS (warm natural Thai & English)
    const openaiKey = process.env.OPENAI_API_KEY;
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
            "Cache-Control": "public, max-age=3600",
            "X-TTS-Provider": "openai",
          },
        });
      }
    }

    // 3. No server TTS key configured -> tell client to use best local neural voice
    return new NextResponse(null, { status: 204 });
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
