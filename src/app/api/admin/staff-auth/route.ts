import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatDisplayUsername, usernameToAuthEmail } from "@/lib/auth-username";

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
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: callerData, error: callerErr } = await anonClient.auth.getUser(token);
    if (callerErr || !callerData.user) {
      return NextResponse.json(
        { error: "สิทธิ์ผู้ใช้งานไม่ถูกต้องหรือหมดอายุ" },
        { status: 401 }
      );
    }

    // Server-side RBAC check (fail-closed): ensure caller maps to an active Admin staff profile
    const callerUid = callerData.user.id;
    const callerUsername = formatDisplayUsername(callerData.user.email).toLowerCase();
    const { data: activeStaffRows, error: staffErr } = await anonClient
      .from("staff_profiles")
      .select("id, full_name, role, pin_code, auth_user_id, login_username")
      .eq("is_active", true);

    if (staffErr) {
      return NextResponse.json(
        { error: "ไม่สามารถตรวจสอบสิทธิ์ผู้บริหารจากฐานข้อมูลได้" },
        { status: 500 }
      );
    }

    if (!Array.isArray(activeStaffRows) || activeStaffRows.length === 0) {
      return NextResponse.json(
        {
          error:
            "ไม่พบข้อมูลโปรไฟล์ผู้บริหารคลินิกที่ใช้งานอยู่ (Fail-Closed RBAC)",
        },
        { status: 403 }
      );
    }

    const callerProfile =
      activeStaffRows.find(
        (s) =>
          (s as { auth_user_id?: string | null }).auth_user_id === callerUid
      ) ??
      activeStaffRows.find((s) => {
        const linkedId = (s as { auth_user_id?: string | null }).auth_user_id;
        if (linkedId) return false;
        const uname = (
          (s as { login_username?: string | null }).login_username ?? ""
        ).toLowerCase();
        const pin = String(s.pin_code ?? "").toLowerCase();
        return (
          callerUsername !== "" &&
          (uname === callerUsername || pin === callerUsername)
        );
      }) ??
      (callerUsername === "admin"
        ? activeStaffRows.find(
            (s) =>
              s.role === "admin" &&
              !(s as { auth_user_id?: string | null }).auth_user_id
          )
        : undefined);

    if (!callerProfile || callerProfile.role !== "admin") {
      return NextResponse.json(
        {
          error:
            "จำกัดสิทธิ์เฉพาะผู้บริหารคลินิก (Admin) เท่านั้นที่จัดการรหัสผ่านหรือระงับบัญชีบุคลากรได้",
        },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      action?: "set_password" | "disable";
      staffId?: string;
      username?: string;
      password?: string;
    };

    const action = body.action;
    const cleanUsername = (body.username || "").trim().toLowerCase();
    const authEmail = usernameToAuthEmail(cleanUsername);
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

    let existing: { id: string; email?: string | null } | undefined;
    for (let page = 1; page <= 10; page++) {
      const { data: listRes, error: listErr } = await adminClient.auth.admin.listUsers({
        page,
        perPage: 1000,
      });
      if (listErr) {
        return NextResponse.json({ error: listErr.message }, { status: 500 });
      }
      const found = listRes.users.find(
        (u) => (u.email || "").toLowerCase() === authEmail.toLowerCase()
      );
      if (found) {
        existing = found;
        break;
      }
      if (listRes.users.length < 1000) break;
    }

    if (action === "disable") {
      if (!existing) {
        return NextResponse.json({ ok: true, message: "ไม่พบบัญชีล็อกอินนี้ในระบบ" });
      }
      if (existing.id === callerUid) {
        return NextResponse.json(
          { error: "ไม่สามารถระงับบัญชีผู้บริหารที่คุณกำลังใช้งานอยู่ได้" },
          { status: 400 }
        );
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

    let linkedUserId: string | null = null;

    if (existing) {
      const { error: updErr } = await adminClient.auth.admin.updateUserById(existing.id, {
        password: pwd,
        email_confirm: true,
        ban_duration: "none",
      });
      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }
      linkedUserId = existing.id;
    } else {
      const { data: createdData, error: createErr } =
        await adminClient.auth.admin.createUser({
          email: authEmail,
          password: pwd,
          email_confirm: true,
        });
      if (createErr) {
        return NextResponse.json({ error: createErr.message }, { status: 500 });
      }
      linkedUserId = createdData.user?.id ?? null;
    }

    // Auto-link Supabase Auth User ID to staff_profiles for 1:1 RLS enforcement
    if (linkedUserId) {
      const matchQuery = body.staffId
        ? adminClient
            .from("staff_profiles")
            .update({
              auth_user_id: linkedUserId,
              login_username: cleanUsername,
            })
            .eq("id", body.staffId)
        : adminClient
            .from("staff_profiles")
            .update({
              auth_user_id: linkedUserId,
              login_username: cleanUsername,
            })
            .eq("pin_code", body.username || "");
      // Ignore error gracefully if migration columns haven't been added yet
      await matchQuery;
    }

    return NextResponse.json({
      ok: true,
      message: existing
        ? `อัปเดตรหัสผ่านใหม่ของ ${body.username} และผูกสิทธิ์เรียบร้อยแล้ว`
        : `สร้างบัญชีล็อกอิน ${body.username} พร้อมผูกสิทธิ์เรียบร้อยแล้ว`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดที่เซิร์ฟเวอร์" },
      { status: 500 }
    );
  }
}
