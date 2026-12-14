import { NextResponse } from "next/server";

interface LineNotifyRequest {
  lineUserId?: string;
  recipientLabel?: string;
  message: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as LineNotifyRequest;
    if (!body.message?.trim()) {
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุข้อความแจ้งเตือน" },
        { status: 400 }
      );
    }

    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;

    if (!token || !body.lineUserId) {
      return NextResponse.json({
        ok: true,
        status: "simulated",
        note: !token
          ? "ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน .env.local (บันทึกประวัติแจ้งเตือนแล้ว)"
          : "เจ้าของยังไม่ได้ผูก LINE User ID (บันทึกประวัติแจ้งเตือนแล้ว)",
      });
    }

    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: body.lineUserId,
        messages: [{ type: "text", text: body.message }],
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
