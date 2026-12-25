import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parseThaiVoiceToSoap, type ParsedSoapResult } from "@/lib/voice-soap";

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const rateBuckets = new Map<string, number[]>();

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
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      const kept = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (kept.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, kept);
    }
  }
  return true;
}

const SYSTEM_PROMPT = `คุณเป็นผู้ช่วยสัตวแพทย์สำหรับสรุปโน้ตตรวจรักษาเป็นแบบฟอร์ม SOAP ภาษาไทย (ศัพท์การแพทย์ใช้อังกฤษได้)
ตอบเป็น JSON Object เท่านั้น ห้ามใส่ markdown fence โดยมี key ดังนี้:
{
  "chief_complaint": "อาการสำคัญสั้นๆ",
  "subjective": "ประวัติจากเจ้าของ/อาการที่พบ",
  "objective": "ผลตรวจร่างกาย/สัญญาณชีพ",
  "assessment": "การประเมินและแยกโรค",
  "plan": "แผนการรักษา ยา และการนัดติดตาม",
  "diagnosis": "ชื่อโรคหลักที่วินิจฉัย",
  "weight_kg": "ตัวเลขเท่านั้น เช่น 4.2 หรือค่าว่าง",
  "temp_c": "ตัวเลขเท่านั้น เช่น 39.2 หรือค่าว่าง"
}
ห้ามเดาหรือแต่งตัวเลขสัญญาณชีพที่ไม่มีอยู่ในข้อความต้นฉบับ`;

function extractJsonObject(raw: string): ParsedSoapResult | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    const pick = (k: string) =>
      typeof obj[k] === "string" && (obj[k] as string).trim()
        ? (obj[k] as string).trim()
        : undefined;
    return {
      chief_complaint: pick("chief_complaint"),
      subjective: pick("subjective"),
      objective: pick("objective"),
      assessment: pick("assessment"),
      plan: pick("plan"),
      diagnosis: pick("diagnosis"),
      weight_kg: pick("weight_kg"),
      temp_c: pick("temp_c"),
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    const isRealDb = Boolean(
      supabaseUrl &&
        supabaseAnonKey &&
        !supabaseUrl.includes("your-project-id") &&
        !supabaseAnonKey.includes("your-anon-public-key")
    );

    let callerKey =
      req.headers.get("cf-connecting-ip")?.trim() ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local";

    if (isRealDb) {
      const authHeader = req.headers.get("authorization") || "";
      const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (!jwt) {
        return NextResponse.json(
          { error: "กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วย SOAP" },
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
          { error: "สิทธิ์ผู้ใช้งานไม่ถูกต้องหรือหมดอายุ" },
          { status: 401 }
        );
      }
      callerKey = `user:${userData.user.id}`;
    }

    if (!checkRateLimit(callerKey)) {
      return NextResponse.json(
        { error: "เรียกใช้งานถี่เกินไป กรุณารอสักครู่" },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      transcript?: string;
      species?: string;
      breed?: string;
      weightKg?: number | null;
    } | null;

    const transcript = (body?.transcript ?? "").trim();
    if (!transcript) {
      return NextResponse.json({ error: "กรุณาระบุข้อความบันทึกการตรวจ" }, { status: 400 });
    }
    if (transcript.length > 4000) {
      return NextResponse.json(
        { error: "ข้อความยาวเกิน 4,000 ตัวอักษร" },
        { status: 400 }
      );
    }

    const contextText = [
      body?.species ? `ชนิดสัตว์: ${body.species}` : "",
      body?.breed ? `สายพันธุ์: ${body.breed}` : "",
      body?.weightKg ? `น้ำหนักปัจจุบัน: ${body.weightKg} กก.` : "",
      `บันทึกของแพทย์: ${transcript}`,
    ]
      .filter(Boolean)
      .join("\n");

    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ role: "user", parts: [{ text: contextText }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
            },
          }),
        }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        const parsed = extractJsonObject(rawText);
        if (parsed) {
          return NextResponse.json({ mode: "gemini", soap: parsed });
        }
      }
    }

    const openaiKey = process.env.OPENAI_API_KEY;
    if (openaiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: contextText },
          ],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawText = json.choices?.[0]?.message?.content ?? "";
        const parsed = extractJsonObject(rawText);
        if (parsed) {
          return NextResponse.json({ mode: "openai", soap: parsed });
        }
      }
    }

    // Honest local rule-based fallback when no LLM key is configured
    return NextResponse.json({
      mode: "local_rules",
      soap: parseThaiVoiceToSoap(transcript),
      note: "ใช้ระบบคัดแยกคำในเครื่อง (ตั้งค่า GEMINI_API_KEY หรือ OPENAI_API_KEY เพื่อเปิดใช้ AI เต็มรูปแบบ)",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ประมวลผล SOAP ไม่สำเร็จ" },
      { status: 500 }
    );
  }
}
