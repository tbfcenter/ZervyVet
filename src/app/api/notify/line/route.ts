import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

interface LineNotifyRequest {
  lineUserId?: string;
  recipientLabel?: string;
  message: string;
  flexAltText?: string;
  flexContents?: Record<string, unknown>;
}

export async function POST(request: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    const isRealDb = Boolean(
      supabaseUrl &&
        supabaseAnonKey &&
        !supabaseUrl.includes("your-project-id") &&
        !supabaseAnonKey.includes("your-anon-public-key")
    );

    if (isRealDb) {
      const authHeader = request.headers.get("authorization") || "";
      const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (!jwt) {
        return NextResponse.json(
          { ok: false, status: "failed", error: "กรุณาเข้าสู่ระบบก่อนส่งแจ้งเตือน LINE" },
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
          { ok: false, status: "failed", error: "สิทธิ์ผู้ใช้งานไม่ถูกต้องหรือหมดอายุ" },
          { status: 401 }
        );
      }
    }

    const body = (await request.json()) as LineNotifyRequest;
    if (!body.message?.trim() && !body.flexContents) {
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุข้อความแจ้งเตือน" },
        { status: 400 }
      );
    }

    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;

    if (!isRealDb || !token || !body.lineUserId) {
      return NextResponse.json({
        ok: true,
        status: "simulated",
        note: !isRealDb
          ? "โหมดสาธิต (Demo) — บันทึกจำลองการส่ง LINE แล้ว"
          : !token
            ? "ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน .env.local (บันทึกประวัติแจ้งเตือนแล้ว)"
            : "เจ้าของยังไม่ได้ผูก LINE User ID (บันทึกประวัติแจ้งเตือนแล้ว)",
      });
    }

    const messages = body.flexContents
      ? [
          {
            type: "flex",
            altText: body.flexAltText || body.message || "แจ้งเตือนจากคลินิก",
            contents: body.flexContents,
          },
        ]
      : [{ type: "text", text: body.message }];

    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: body.lineUserId,
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { ok: false, status: "failed", error: errText },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, status: "sent" });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        status: "failed",
        error: err instanceof Error ? err.message : "ส่งแจ้งเตือน LINE ไม่สำเร็จ",
      },
      { status: 500 }
    );
  }
}
