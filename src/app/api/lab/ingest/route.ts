import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  detectAndParseLabPayload,
  evaluateLabMetrics,
  parseJsonLabPayload,
  type ParsedLabPayload,
} from "@/lib/lab-parsers";
import type { PetSpecies } from "@/types/database";

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function readWebhookToken(req: NextRequest): string {
  const apiKey = req.headers.get("x-lab-api-key")?.trim();
  if (apiKey) return apiKey;
  const auth = req.headers.get("authorization")?.trim() ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

/**
 * GET /api/lab/ingest
 * Integration status & schema spec (no secrets exposed).
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "/api/lab/ingest",
    auth_configured: Boolean(process.env.LAB_WEBHOOK_SECRET),
    auth_headers: ["x-lab-api-key: <LAB_WEBHOOK_SECRET>", "Authorization: Bearer <LAB_WEBHOOK_SECRET>"],
    supported_formats: ["application/json", "application/hl7-v2", "text/csv", "text/plain (ASTM E1394 / HL7 v2 / OCR text)"],
    sample_json: {
      hn_code: "HN-0001",
      visit_no: "VN-DEMO-001",
      lab_type: "chemistry",
      source: "IDEXX Bridge / Mindray",
      metrics: { BUN: 24.5, CREA: 1.6, ALT: 78, GLU: 105 },
    },
    sample_hl7:
      "MSH|^~\\&|IVLS|ZERVY|PIMS|CLINIC|20261223120000||ORU^R01|1|P|2.3.1\nPID|1||HN-0001\nOBR|1|VN-DEMO-001||CHEM^Chemistry\nOBX|1|NM|BUN^BUN||24.5|mg/dL|7-27|N\nOBX|2|NM|CREA^Creatinine||2.8|mg/dL|0.5-1.8|H",
    sample_astm:
      "H|\\^&|||IDEXX_BRIDGE\nP|1|HN-0001\nO|1|VN-DEMO-001||^^^CBC\nR|1|^^^WBC|18.4|10^3/uL\nR|2|^^^HCT|42|%|\nL|1|N",
  });
}

/**
 * POST /api/lab/ingest
 * Receives lab results from a Local Bridge Agent, standalone analyzer (HL7 v2 / ASTM E1394),
 * or authorized IDEXX/reference lab partner (JSON).
 */
export async function POST(req: NextRequest) {
  try {
    const secret = process.env.LAB_WEBHOOK_SECRET;
    if (!secret) {
      return NextResponse.json(
        { error: "ยังไม่ได้ตั้งค่า LAB_WEBHOOK_SECRET บนเซิร์ฟเวอร์" },
        { status: 503 }
      );
    }

    const provided = readWebhookToken(req);
    if (!provided || !constantTimeEqual(provided, secret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
    const rawBody = await req.text();
    if (!rawBody.trim()) {
      return NextResponse.json({ error: "Empty request body" }, { status: 400 });
    }

    let parsed: ParsedLabPayload;
    if (contentType.includes("application/json")) {
      try {
        parsed = parseJsonLabPayload(JSON.parse(rawBody));
      } catch {
        return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
      }
    } else {
      parsed = detectAndParseLabPayload(rawBody);
    }

    if (Object.keys(parsed.metrics).length === 0) {
      return NextResponse.json(
        {
          error: "ไม่พบค่าผลแล็บที่รองรับในข้อความที่ส่งมา",
          format: parsed.format,
          unmapped: parsed.unmapped,
        },
        { status: 422 }
      );
    }

    if (!parsed.hnCode) {
      return NextResponse.json(
        {
          error: "ไม่พบรหัสสัตว์เลี้ยง (hn_code / PID-3 / P-2)",
          format: parsed.format,
          metrics: parsed.metrics,
        },
        { status: 422 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json(
        { error: "ยังไม่ได้ตั้งค่า Supabase Service Role บนเซิร์ฟเวอร์" },
        { status: 500 }
      );
    }

    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Lookup pet by HN code
    const { data: pet, error: petErr } = await db
      .from("pets")
      .select("id, hn_code, name, species")
      .ilike("hn_code", parsed.hnCode)
      .maybeSingle();

    if (petErr) {
      return NextResponse.json({ error: petErr.message }, { status: 500 });
    }
    if (!pet) {
      return NextResponse.json(
        { error: `ไม่พบสัตว์เลี้ยงรหัส ${parsed.hnCode}` },
        { status: 404 }
      );
    }

    // Match explicit visit_no if provided, else pick the latest visit for that pet
    let matchedVisit: { id: string; visit_no: string } | null = null;
    if (parsed.visitNo) {
      const { data: v } = await db
        .from("visits")
        .select("id, visit_no")
        .eq("pet_id", pet.id)
        .ilike("visit_no", parsed.visitNo)
        .maybeSingle();
      if (v) matchedVisit = v as { id: string; visit_no: string };
    }
    if (!matchedVisit) {
      const { data: latest } = await db
        .from("visits")
        .select("id, visit_no")
        .eq("pet_id", pet.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latest) matchedVisit = latest as { id: string; visit_no: string };
    }

    if (!matchedVisit) {
      return NextResponse.json(
        { error: `ไม่พบเคสตรวจ (visit) สำหรับ ${pet.name} (${pet.hn_code})` },
        { status: 404 }
      );
    }

    const species = ((pet as { species?: string }).species ?? "dog") as PetSpecies;
    const evaluated = evaluateLabMetrics(parsed.metrics, species);
    const abnormalCount = evaluated.filter((e) => e.flag !== "normal").length;

    const { data: inserted, error: insErr } = await db
      .from("lab_results")
      .insert({
        visit_id: matchedVisit.id,
        pet_id: pet.id,
        lab_type: parsed.labType,
        results_json: parsed.metrics,
        summary:
          parsed.summary ||
          `รับผลอัตโนมัติ (${parsed.format.toUpperCase()}) · ผิดปกติ ${abnormalCount} ค่า`,
        attachment_url: null,
      })
      .select("id, lab_type, performed_at")
      .single();

    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        ok: true,
        id: inserted.id,
        format: parsed.format,
        source: parsed.source,
        hn_code: pet.hn_code,
        pet_name: pet.name,
        visit_no: matchedVisit.visit_no,
        lab_type: inserted.lab_type,
        metrics: parsed.metrics,
        evaluated,
        abnormal_count: abnormalCount,
        unmapped: parsed.unmapped,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 }
    );
  }
}
