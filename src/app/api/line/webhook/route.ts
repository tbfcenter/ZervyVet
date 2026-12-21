import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { buildClinicFlexBubble } from "@/lib/line-flex";

interface LineWebhookEvent {
  type: string;
  replyToken?: string;
  source?: {
    userId?: string;
  };
  message?: {
    type?: string;
    text?: string;
  };
}

async function verifyLineSignature(
  rawBody: string,
  signature: string,
  channelSecret: string
): Promise<boolean> {
  if (!signature || !channelSecret) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(rawBody));
  const expectedBase64 = btoa(
    String.fromCharCode(...new Uint8Array(sigBuf))
  );
  if (expectedBase64.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedBase64.length; i++) {
    diff |= expectedBase64.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return diff === 0;
}

async function replyLine(
  token: string,
  replyToken: string,
  messages: Array<Record<string, unknown>>
) {
  await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ replyToken, messages }),
  });
}

function normalizeDigits(input: string): string {
  return input.replace(/[^\d]/g, "");
}

/**
 * LINE OA Webhook สำหรับให้เจ้าของสัตว์เลี้ยงพิมพ์ "เบอร์โทร" หรือ "HN-xxxx"
 * เพื่อผูก line_user_id เข้ากับทะเบียนเจ้าของอัตโนมัติ พร้อมส่งลิงก์สมุดวัคซีนดิจิทัล (/portal/[hn]?k=...)
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const channelSecret = process.env.LINE_CHANNEL_SECRET || "";
    const channelToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!channelSecret || !channelToken || !supabaseUrl || !serviceKey) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "ต้องตั้งค่า LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN และ SUPABASE_SERVICE_ROLE_KEY บนเซิร์ฟเวอร์",
        },
        { status: 503 }
      );
    }

    const signature = req.headers.get("x-line-signature") || "";
    const valid = await verifyLineSignature(rawBody, signature, channelSecret);
    if (!valid) {
      return NextResponse.json({ error: "Invalid LINE signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as { events?: LineWebhookEvent[] };
    const events = payload.events ?? [];
    const adminDb = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: settingsRow } = await adminDb
      .from("clinic_settings")
      .select("clinic_name")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const clinicName =
      (settingsRow as { clinic_name?: string } | null)?.clinic_name || "Zervy Vet";
    const appOrigin =
      process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "";

    for (const ev of events) {
      if (ev.type !== "message" || ev.message?.type !== "text" || !ev.replyToken) {
        continue;
      }
      const lineUserId = ev.source?.userId;
      const text = (ev.message.text ?? "").trim();
      if (!lineUserId || !text) continue;

      const hnMatch = text.match(/HN-\d+/i);
      const digits = normalizeDigits(text);

      type OwnerLookup = {
        id: string;
        full_name: string;
        phone: string;
        member_code: string;
      };
      type PetLookup = {
        hn_code: string;
        name: string;
        passport_token?: string | null;
      };

      let ownerRow: OwnerLookup | null = null;
      let primaryPet: PetLookup | null = null;

      if (hnMatch) {
        const hn = hnMatch[0].toUpperCase();
        const { data: petFound } = await adminDb
          .from("pets")
          .select("hn_code, name, passport_token, owner_id")
          .eq("hn_code", hn)
          .maybeSingle();
        if (petFound) {
          const p = petFound as PetLookup & { owner_id: string };
          primaryPet = p;
          const { data: own } = await adminDb
            .from("owners")
            .select("id, full_name, phone, member_code")
            .eq("id", p.owner_id)
            .maybeSingle();
          if (own) ownerRow = own as OwnerLookup;
        }
      } else if (digits.length >= 9 && digits.length <= 12) {
        const last4 = digits.slice(-4);
        const dashed =
          digits.length === 10
            ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
            : digits;
        const { data: candidates } = await adminDb
          .from("owners")
          .select("id, full_name, phone, member_code")
          .neq("member_code", "MEM-WALKIN")
          .or(`phone.eq.${digits},phone.eq.${dashed},phone.ilike.%${last4}%`)
          .limit(50);
        ownerRow =
          ((candidates ?? []) as OwnerLookup[]).find(
            (o) => normalizeDigits(o.phone) === digits
          ) ?? null;

        if (ownerRow) {
          const { data: pets } = await adminDb
            .from("pets")
            .select("hn_code, name, passport_token")
            .eq("owner_id", ownerRow.id)
            .eq("status", "active")
            .limit(1);
          if (Array.isArray(pets) && pets[0]) {
            primaryPet = pets[0] as PetLookup;
          }
        }
      } else {
        continue;
      }

      if (!ownerRow) {
        await replyLine(channelToken, ev.replyToken, [
          {
            type: "text",
            text: `ไม่พบข้อมูลสมาชิกที่ตรงกับ "${text}"\nกรุณาพิมพ์เบอร์โทรที่ลงทะเบียนไว้ (เช่น 0812345678) หรือรหัส HN (เช่น HN-0001) อีกครั้งค่ะ`,
          },
        ]);
        continue;
      }

      const { error: bindErr } = await adminDb
        .from("owners")
        .update({ line_user_id: lineUserId, updated_at: new Date().toISOString() })
        .eq("id", ownerRow.id);
      if (bindErr) {
        await replyLine(channelToken, ev.replyToken, [
          {
            type: "text",
            text: "ขออภัย ระบบไม่สามารถบันทึกการเชื่อมต่อบัญชีได้ในขณะนี้ กรุณาลองใหม่อีกครั้งค่ะ",
          },
        ]);
        continue;
      }

      const portalUrl =
        primaryPet && appOrigin
          ? `${appOrigin.replace(/\/$/, "")}/portal/${encodeURIComponent(primaryPet.hn_code)}${
              primaryPet.passport_token
                ? `?k=${encodeURIComponent(primaryPet.passport_token)}`
                : ""
            }`
          : undefined;

      const flex = buildClinicFlexBubble({
        badge: "เชื่อมต่อบัญชีสำเร็จ",
        title: `ยินดีต้อนรับคุณ${ownerRow.full_name}`,
        subtitle: `${clinicName} ผูก LINE กับบัญชีสมาชิกของคุณเรียบร้อยแล้ว`,
        rows: [
          { label: "รหัสสมาชิก", value: ownerRow.member_code },
          { label: "เบอร์โทร", value: ownerRow.phone },
          ...(primaryPet
            ? [{ label: "สัตว์เลี้ยง", value: `${primaryPet.name} (${primaryPet.hn_code})` }]
            : []),
        ],
        ctaLabel: portalUrl ? "เปิดสมุดวัคซีนดิจิทัล" : undefined,
        ctaUrl: portalUrl,
        footerNote:
          "ระบบจะแจ้งเตือนนัดหมายและกำหนดวัคซีนล่วงหน้าอัตโนมัติผ่านช่องทางนี้ค่ะ",
      });

      await replyLine(channelToken, ev.replyToken, [
        {
          type: "flex",
          altText: `เชื่อมต่อบัญชี ${clinicName} สำเร็จแล้ว`,
          contents: flex,
        },
      ]);
    }

    return NextResponse.json({ ok: true, processed: events.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "LINE Webhook Error" },
      { status: 500 }
    );
  }
}
