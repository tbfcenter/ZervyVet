import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { buildClinicFlexBubble } from "@/lib/line-flex";
import { formatThaiDate } from "@/lib/utils";

function addDaysBangkokIso(days: number): string {
  const now = new Date();
  now.setTime(now.getTime() + 7 * 60 * 60 * 1000 + days * 24 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Cron Endpoint ส่งแจ้งเตือนนัดหมายล่วงหน้า (1 และ 3 วัน) + วัคซีนครบกำหนด (3 และ 7 วัน)
 * ด้วย LINE Flex Message อัตโนมัติ พร้อมแนบลิงก์สมุดวัคซีนดิจิทัลแบบมี Token
 * ป้องกันด้วย Header: Authorization: Bearer <CRON_SECRET>
 */
export async function POST(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      return NextResponse.json(
        { error: "ยังไม่ได้ตั้งค่า CRON_SECRET บนเซิร์ฟเวอร์" },
        { status: 503 }
      );
    }
    const auth = req.headers.get("authorization") || "";
    if (!constantTimeEqual(auth, `Bearer ${cronSecret}`)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const lineToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;

    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json(
        { error: "ยังไม่ได้ตั้งค่า Supabase Service Role บนเซิร์ฟเวอร์" },
        { status: 500 }
      );
    }

    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const appOrigin = (
      process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || ""
    ).replace(/\/$/, "");

    const { data: settingsRow } = await db
      .from("clinic_settings")
      .select("clinic_name")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const clinicName =
      (settingsRow as { clinic_name?: string } | null)?.clinic_name || "Zervy Vet";

    const todayBangkokIso = addDaysBangkokIso(0);
    const todayStartUtc = `${todayBangkokIso}T00:00:00+07:00`;
    const d1 = addDaysBangkokIso(1);
    const d3 = addDaysBangkokIso(3);
    const d7 = addDaysBangkokIso(7);

    // 1) Upcoming Appointments (1 & 3 days ahead, reminder_sent = false)
    const { data: appts } = await db
      .from("appointments")
      .select(
        "id, appointment_date, appointment_time, queue_type, reason, pets:pet_id (hn_code, name, status, passport_token), owners:owner_id (full_name, line_user_id)"
      )
      .in("appointment_date", [d1, d3])
      .eq("reminder_sent", false)
      .in("status", ["scheduled", "confirmed"]);

    // 2) Upcoming Vaccine Recall (3 & 7 days ahead)
    const { data: vaccines } = await db
      .from("vaccine_records")
      .select(
        "id, vaccine_name, next_due_date, pets:pet_id (hn_code, name, status, passport_token, owners:owner_id (full_name, line_user_id))"
      )
      .in("next_due_date", [d3, d7]);

    // Deduplicate vaccine reminders already sent today
    const { data: sentTodayLogs } = await db
      .from("notification_logs")
      .select("ref_id")
      .eq("ref_type", "vaccine_auto")
      .gte("created_at", todayStartUtc);
    const alreadySentVaccineIds = new Set(
      (sentTodayLogs ?? [])
        .map((r) => String((r as { ref_id?: string | null }).ref_id ?? ""))
        .filter(Boolean)
    );

    let sentCount = 0;
    let simulatedCount = 0;
    let failedCount = 0;

    async function pushFlex(params: {
      lineUserId?: string | null;
      recipientLabel: string;
      altText: string;
      flex: Record<string, unknown>;
      refType: string;
      refId: string;
    }) {
      if (!lineToken || !params.lineUserId) {
        simulatedCount++;
        await db.from("notification_logs").insert({
          channel: "line",
          recipient: params.recipientLabel,
          message: params.altText,
          ref_type: params.refType,
          ref_id: params.refId,
          status: "simulated",
          error_message: !lineToken
            ? "Missing LINE_CHANNEL_ACCESS_TOKEN"
            : "Owner has no line_user_id",
        });
        return true;
      }

      const res = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${lineToken}`,
        },
        body: JSON.stringify({
          to: params.lineUserId,
          messages: [
            {
              type: "flex",
              altText: params.altText,
              contents: params.flex,
            },
          ],
        }),
      });

      if (res.ok) {
        sentCount++;
        await db.from("notification_logs").insert({
          channel: "line",
          recipient: params.recipientLabel,
          message: params.altText,
          ref_type: params.refType,
          ref_id: params.refId,
          status: "sent",
        });
        return true;
      } else {
        failedCount++;
        const errText = await res.text();
        await db.from("notification_logs").insert({
          channel: "line",
          recipient: params.recipientLabel,
          message: params.altText,
          ref_type: params.refType,
          ref_id: params.refId,
          status: "failed",
          error_message: errText.slice(0, 500),
        });
        return false;
      }
    }

    const unwrapOne = <T,>(val: T | T[] | null | undefined): T | null =>
      Array.isArray(val) ? (val[0] ?? null) : (val ?? null);

    for (const row of appts ?? []) {
      const a = row as unknown as {
        id: string;
        appointment_date: string;
        appointment_time?: string | null;
        queue_type: string;
        reason?: string | null;
        pets?:
          | {
              hn_code: string;
              name: string;
              status: string;
              passport_token?: string | null;
            }
          | Array<{
              hn_code: string;
              name: string;
              status: string;
              passport_token?: string | null;
            }>
          | null;
        owners?:
          | { full_name: string; line_user_id?: string | null }
          | Array<{ full_name: string; line_user_id?: string | null }>
          | null;
      };
      const pet = unwrapOne(a.pets);
      const owner = unwrapOne(a.owners);
      if (!pet || pet.status === "deceased") continue;
      const daysLeft = a.appointment_date === d1 ? "พรุ่งนี้" : "อีก 3 วัน";
      const portalUrl = appOrigin
        ? `${appOrigin}/portal/${encodeURIComponent(pet.hn_code)}${
            pet.passport_token ? `?k=${encodeURIComponent(pet.passport_token)}` : ""
          }`
        : undefined;

      const flex = buildClinicFlexBubble({
        badge: `แจ้งเตือนนัดหมาย (${daysLeft})`,
        title: `นัดหมายน้อง${pet.name}`,
        subtitle: `${clinicName} ขออนุญาตแจ้งเตือนนัดหมายของคุณ`,
        rows: [
          { label: "วันที่นัด", value: formatThaiDate(a.appointment_date) },
          {
            label: "เวลา",
            value: a.appointment_time?.slice(0, 5)
              ? `${a.appointment_time.slice(0, 5)} น.`
              : "ตามเวลาทำการคลินิก",
          },
          { label: "รายการ", value: a.reason || a.queue_type },
        ],
        ctaLabel: portalUrl ? "เปิดสมุดสุขภาพ / นัดหมาย" : undefined,
        ctaUrl: portalUrl,
      });

      const ok = await pushFlex({
        lineUserId: owner?.line_user_id,
        recipientLabel: owner?.full_name ?? pet.name,
        altText: `แจ้งเตือนนัดหมายน้อง${pet.name} วันที่ ${formatThaiDate(a.appointment_date)}`,
        flex,
        refType: "appointment_auto",
        refId: a.id,
      });

      if (ok) {
        const { error: updErr } = await db
          .from("appointments")
          .update({ reminder_sent: true })
          .eq("id", a.id);
        if (updErr) failedCount++;
      }
    }

    for (const row of vaccines ?? []) {
      const v = row as unknown as {
        id: string;
        vaccine_name: string;
        next_due_date: string;
        pets?:
          | {
              hn_code: string;
              name: string;
              status: string;
              passport_token?: string | null;
              owners?:
                | { full_name: string; line_user_id?: string | null }
                | Array<{ full_name: string; line_user_id?: string | null }>
                | null;
            }
          | Array<{
              hn_code: string;
              name: string;
              status: string;
              passport_token?: string | null;
              owners?:
                | { full_name: string; line_user_id?: string | null }
                | Array<{ full_name: string; line_user_id?: string | null }>
                | null;
            }>
          | null;
      };
      if (alreadySentVaccineIds.has(v.id)) continue;
      const pet = unwrapOne(v.pets);
      const owner = unwrapOne(pet?.owners);
      if (!pet || pet.status === "deceased") continue;
      const daysLeft = v.next_due_date === d3 ? "อีก 3 วัน" : "อีก 7 วัน";
      const portalUrl = appOrigin
        ? `${appOrigin}/portal/${encodeURIComponent(pet.hn_code)}${
            pet.passport_token ? `?k=${encodeURIComponent(pet.passport_token)}` : ""
          }`
        : undefined;

      const flex = buildClinicFlexBubble({
        badge: `ใกล้ครบกำหนดวัคซีน (${daysLeft})`,
        badgeColor: "#D97706",
        title: `ถึงเวลากระตุ้นวัคซีน น้อง${pet.name}`,
        subtitle: `${clinicName} ห่วงใยสุขภาพสัตว์เลี้ยงของคุณ`,
        rows: [
          { label: "วัคซีน", value: v.vaccine_name },
          { label: "ครบกำหนด", value: formatThaiDate(v.next_due_date) },
          { label: "รหัสสัตว์เลี้ยง", value: pet.hn_code },
        ],
        ctaLabel: portalUrl ? "ดูสมุดวัคซีนดิจิทัล" : undefined,
        ctaUrl: portalUrl,
      });

      await pushFlex({
        lineUserId: owner?.line_user_id,
        recipientLabel: owner?.full_name ?? pet.name,
        altText: `วัคซีน ${v.vaccine_name} ของน้อง${pet.name} ครบกำหนด ${formatThaiDate(v.next_due_date)}`,
        flex,
        refType: "vaccine_auto",
        refId: v.id,
      });
    }

    return NextResponse.json({
      ok: true,
      summary: { sentCount, simulatedCount, failedCount },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cron Reminder Error" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
