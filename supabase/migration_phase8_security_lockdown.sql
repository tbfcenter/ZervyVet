-- ============================================================================
-- ZervyVet Phase 8: Production Security Lockdown
-- 1) Drop legacy 1-arg get_pet_passport(text) so passport_token cannot be bypassed
-- 2) Add get_public_clinic_brand() RPC exposing ONLY clinic_name, logo_url, phone, address
--    and revoke direct anon SELECT on clinic_settings (protects tax_id & bank details)
-- 3) Drop direct anon INSERT on online_bookings so all public bookings must go through
--    POST /api/public/book (rate limit + honeypot + optional Cloudflare Turnstile)
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 1. ลบ RPC เก่าแบบ 1 พารามิเตอร์ (บังคับใช้ get_pet_passport(p_hn_code, p_token) เท่านั้น)
drop function if exists public.get_pet_passport(text);

-- 2. RPC สาธารณะสำหรับดึงเฉพาะข้อมูลแบรนด์คลินิก (ไม่เปิดเผย tax_id / บัญชีธนาคาร / hidden_modules)
create or replace function public.get_public_clinic_brand()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  select clinic_name, logo_url, phone, address
  into v_row
  from public.clinic_settings
  order by updated_at desc
  limit 1;

  if not found then
    return jsonb_build_object(
      'clinic_name', 'Zervy Vet',
      'logo_url', null,
      'phone', null,
      'address', null
    );
  end if;

  return jsonb_build_object(
    'clinic_name', coalesce(v_row.clinic_name, 'Zervy Vet'),
    'logo_url', v_row.logo_url,
    'phone', v_row.phone,
    'address', v_row.address
  );
end;
$$;

grant execute on function public.get_public_clinic_brand() to anon, authenticated;

-- ปิดการอ่านตาราง clinic_settings โดยตรงจากผู้ใช้ที่ยังไม่ล็อกอิน
drop policy if exists "anon_read_clinic_brand" on public.clinic_settings;

-- 3. ปิดการยิง INSERT ตาราง online_bookings โดยตรงจาก anon (บังคับผ่าน /api/public/book ที่กันสแปม)
-- หมายเหตุ: ต้องตั้งค่า SUPABASE_SERVICE_ROLE_KEY บน Cloudflare Workers ให้เรียบร้อยก่อนรันบรรทัดนี้
drop policy if exists "anon_create_online_booking" on public.online_bookings;
