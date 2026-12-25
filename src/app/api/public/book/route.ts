import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX_REQUESTS = 6;
const rateBuckets = new Map<string, number[]>();

const ALLOWED_SPECIES = new Set(["dog", "cat", "exotic", "other"]);
const ALLOWED_SERVICES = new Set(["medical", "vaccine", "grooming", "boarding"]);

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
        {
          error:
            "มีการส่งคำขอจองคิวถี่เกินไป กรุณารอสักครู่หรือโทรติดต่อคลินิกโดยตรง",
        },
        { status: 429, headers: { "Retry-After": "600" } }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      branch_id?: string | null;
      owner_name?: string;
      phone?: string;
      line_id?: string | null;
      pet_name?: string;
      species?: string;
      preferred_date?: string;
      preferred_time?: string | null;
      service_type?: string;
      symptoms?: string | null;
      website?: string; // Honeypot field
      turnstile_token?: string;
    } | null;

    if (!body) {
      return NextResponse.json({ error: "ข้อมูลคำขอไม่ถูกต้อง" }, { status: 400 });
    }

    // Honeypot: silently succeed without touching database if a bot filled the hidden field
    if (body.website && body.website.trim().length > 0) {
      return NextResponse.json({
        ok: true,
        id: "bot-filtered",
        refCode: "BK-000000",
      });
    }

    // Optional Cloudflare Turnstile verification when configured
    const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
    if (turnstileSecret) {
      const token = (body.turnstile_token ?? "").trim();
      if (!token) {
        return NextResponse.json(
          { error: "กรุณายืนยันตัวตนก่อนส่งคำขอจองคิว" },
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
          { error: "การยืนยันตัวตนไม่ผ่าน กรุณาลองใหม่อีกครั้ง" },
          { status: 403 }
        );
      }
    }

    const ownerName = (body.owner_name ?? "").trim();
    const phone = (body.phone ?? "").trim();
    const phoneDigits = phone.replace(/\D/g, "");
    const petName = (body.pet_name ?? "").trim();
    const preferredDate = (body.preferred_date ?? "").trim();
    const species = ALLOWED_SPECIES.has(body.species ?? "") ? body.species! : "dog";
    const serviceType = ALLOWED_SERVICES.has(body.service_type ?? "")
      ? body.service_type!
      : "medical";

    if (!ownerName || ownerName.length > 120) {
      return NextResponse.json({ error: "กรุณากรอกชื่อเจ้าของให้ถูกต้อง" }, { status: 400 });
    }
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      return NextResponse.json(
        { error: "กรุณากรอกเบอร์โทรศัพท์ที่ติดต่อได้ (8-15 หลัก)" },
        { status: 400 }
      );
    }
    if (!petName || petName.length > 100) {
      return NextResponse.json({ error: "กรุณากรอกชื่อสัตว์เลี้ยง" }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
      return NextResponse.json({ error: "รูปแบบวันที่นัดไม่ถูกต้อง" }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const dbKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "";
    if (!supabaseUrl || !dbKey || supabaseUrl.includes("your-project-id")) {
      return NextResponse.json(
        { error: "ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลคลินิก" },
        { status: 503 }
      );
    }

    const db = createClient(supabaseUrl, dbKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await db
      .from("online_bookings")
      .insert({
        branch_id: body.branch_id || null,
        owner_name: ownerName,
        phone,
        line_id: (body.line_id ?? "").trim().slice(0, 80) || null,
        pet_name: petName,
        species,
        preferred_date: preferredDate,
        preferred_time: (body.preferred_time ?? "").trim().slice(0, 20) || null,
        service_type: serviceType,
        symptoms: (body.symptoms ?? "").trim().slice(0, 600) || null,
        status: "pending",
      })
      .select("id")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const refCode = `BK-${String(data?.id ?? Date.now())
      .replace(/-/g, "")
      .slice(0, 6)
      .toUpperCase()}`;

    return NextResponse.json({ ok: true, id: data?.id, refCode });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ส่งคำขอจองคิวไม่สำเร็จ" },
      { status: 500 }
    );
  }
}
