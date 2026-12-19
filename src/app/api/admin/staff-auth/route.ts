import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { usernameToAuthEmail } from "@/lib/auth-username";

export async function POST(req: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !anonKey) {
      return NextResponse.json(
        { error: "ยังไม่ได้ตั้งค่าฐานข้อมูล Supabase" },
        { status: 500 }
      );
    }

    // Verify caller has a valid logged-in session
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return NextResponse.json(
        { error: "กรุณาเข้าสู่ระบบผู้บริหารก่อนดำเนินการ" },
        { status: 401 }
      );
    }

    const anonClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerData, error: callerErr } = await anonClient.auth.getUser(token);
    if (callerErr || !callerData.user) {
      return NextResponse.json(
        { error: "สิทธิ์ผู้ใช้งานไม่ถูกต้องหรือหมดอายุ" },
        { status: 401 }
      );
    }

    const body = (await req.json()) as {
      action?: "set_password" | "disable";
      username?: string;
      password?: string;
    };

    const action = body.action;
    const authEmail = usernameToAuthEmail(body.username || "");
    if (!action || !authEmail) {
      return NextResponse.json(
        { error: "กรุณาระบุชื่อผู้ใช้งานให้ถูกต้อง" },
        { status: 400 }
      );
    }

    if (!serviceRoleKey) {
      return NextResponse.json(
        {
          code: "NO_SERVICE_ROLE",
          error:
            "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY บน Cloudflare Workers (จึงรีเซ็ตรหัสผ่านเดิมหรือระงับบัญชีจากหน้าเว็บไม่ได้ — สามารถตั้ง Secret เพิ่มเพื่อเปิดใช้งานได้ทันที)",
        },
        { status: 501 }
      );
    }

    const adminClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: listRes, error: listErr } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (listErr) {
      return NextResponse.json({ error: listErr.message }, { status: 500 });
    }

    const existing = listRes.users.find(
      (u) => (u.email || "").toLowerCase() === authEmail.toLowerCase()
    );

    if (action === "disable") {
      if (!existing) {
        return NextResponse.json({ ok: true, message: "ไม่พบบัญชีล็อกอินนี้ในระบบ" });
      }
      const { error: banErr } = await adminClient.auth.admin.updateUserById(existing.id, {
        ban_duration: "876000h",
      });
      if (banErr) {
        return NextResponse.json({ error: banErr.message }, { status: 500 });
      }
      return NextResponse.json({
        ok: true,
        message: `ระงับสิทธิ์เข้าสู่ระบบของ ${body.username} เรียบร้อยแล้ว`,
      });
    }

    // action === "set_password"
    const pwd = (body.password || "").trim();
    if (pwd.length < 6) {
      return NextResponse.json(
        { error: "รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร" },
        { status: 400 }
      );
    }

    if (existing) {
      const { error: updErr } = await adminClient.auth.admin.updateUserById(existing.id, {
        password: pwd,
        email_confirm: true,
        ban_duration: "none",
      });
      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }
      return NextResponse.json({
        ok: true,
        message: `อัปเดตรหัสผ่านใหม่ของ ${body.username} เรียบร้อยแล้ว`,
      });
    }

    const { error: createErr } = await adminClient.auth.admin.createUser({
      email: authEmail,
      password: pwd,
      email_confirm: true,
    });
    if (createErr) {
      return NextResponse.json({ error: createErr.message }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      message: `สร้างบัญชีล็อกอิน ${body.username} พร้อมรหัสผ่านเรียบร้อยแล้ว`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดที่เซิร์ฟเวอร์" },
      { status: 500 }
    );
  }
}
