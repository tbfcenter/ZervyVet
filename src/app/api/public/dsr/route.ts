import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const RATE_WINDOW_MS = 15 * 60_000;
const RATE_MAX_REQUESTS = 5;
const rateBuckets = new Map<string, number[]>();

const ALLOWED_TYPES = new Set([
  "access",
  "rectify",
  "erase",
  "restrict",
  "withdraw_consent",
  "portability",
]);

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(ip) ?? [];
  const fresh = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  rateBuckets.set(ip, fresh);
  if (rateBuckets.size > 1000) {
    for (const [k, list] of rateBuckets.entries()) {
      const kept = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (kept.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, kept);
    }
  }
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: "ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง" },
        { status: 429, headers: { "Retry-After": "900" } }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      request_type?: string;
      full_name?: string;
      phone?: string;
      email?: string | null;
      pet_hn_code?: string | null;
      details?: string;
      website?: string; // honeypot
      turnstile_token?: string;
    } | null;

    if (!body) {
      return NextResponse.json({ error: "ข้อมูลคำขอไม่ถูกต้อง" }, { status: 400 });
    }

    if (body.website && body.website.trim().length > 0) {
      return NextResponse.json({ ok: true, refCode: "DSR-000000" });
    }

    const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
    if (turnstileSecret) {
      const token = (body.turnstile_token ?? "").trim();
      if (!token) {
        return NextResponse.json(
          { error: "กรุณายืนยันตัวตนก่อนส่งคำขอ" },
          { status: 400 }
        );
      }
      const verifyRes = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            secret: turnstileSecret,
            response: token,
            remoteip: ip,
          }),
        }
      );
      const verifyJson = (await verifyRes.json().catch(() => null)) as {
        success?: boolean;
      } | null;
      if (!verifyJson?.success) {
        return NextResponse.json(
          { error: "การยืนยันตัวตนไม่ผ่าน กรุณาลองใหม่" },
          { status: 403 }
        );
      }
    }

    const requestType = (body.request_type ?? "").trim();
    const fullName = (body.full_name ?? "").trim();
    const phone = (body.phone ?? "").trim();
    const phoneDigits = phone.replace(/\D/g, "");
    const details = (body.details ?? "").trim();

    if (!ALLOWED_TYPES.has(requestType)) {
      return NextResponse.json({ error: "ประเภทคำขอไม่ถูกต้อง" }, { status: 400 });
    }
    if (!fullName || fullName.length > 150) {
      return NextResponse.json({ error: "กรุณากรอกชื่อ-นามสกุล" }, { status: 400 });
    }
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      return NextResponse.json(
        { error: "กรุณากรอกเบอร์โทรศัพท์ที่ติดต่อได้ (8-15 หลัก)" },
        { status: 400 }
      );
    }
    if (!details || details.length > 1500) {
      return NextResponse.json(
        { error: "กรุณาระบุรายละเอียดคำขอ (ไม่เกิน 1,500 ตัวอักษร)" },
        { status: 400 }
      );
    }

    const refCode = `DSR-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
    if (!supabaseUrl || !serviceKey || supabaseUrl.includes("your-project-id")) {
      return NextResponse.json({
        ok: true,
        refCode,
        mode: "demo",
      });
    }

    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error } = await db.from("dsr_requests").insert({
      ref_code: refCode,
      request_type: requestType,
      full_name: fullName,
      phone,
      email: (body.email ?? "").trim().slice(0, 150) || null,
      pet_hn_code: (body.pet_hn_code ?? "").trim().slice(0, 40) || null,
      details,
      status: "pending",
    });

    if (error) {
      return NextResponse.json(
        { error: error.message.includes("dsr_requests")
            ? "ระบบยังไม่ได้ติดตั้งตาราง dsr_requests กรุณารัน migration_phase9_pdpa_dsr.sql"
            : error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, refCode });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ส่งคำขอไม่สำเร็จ" },
      { status: 500 }
    );
  }
}
