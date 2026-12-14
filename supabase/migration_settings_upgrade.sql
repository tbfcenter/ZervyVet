-- ============================================================================
-- Migration: Company Bank Account + Multi-Item Staff Commission Rules + RLS
-- ============================================================================

-- 1. เพิ่มคอลัมน์บัญชีธนาคารบริษัทใน clinic_settings
alter table public.clinic_settings
  add column if not exists bank_name text,
  add column if not exists bank_account_name text,
  add column if not exists bank_account_no text;

-- 2. สร้างตารางรายการค่ามือ / คอมมิชชันแบบหลายรายการต่อบุคลากร
create table if not exists public.staff_commission_rules (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff_profiles(id) on delete cascade,
  item_label text not null,
  category text not null default 'all' check (category in ('all', 'medicine', 'vaccine', 'supply', 'service', 'food', 'grooming', 'boarding')),
  keyword text,
  calc_type text not null default 'percent' check (calc_type in ('percent', 'fixed_per_unit', 'fixed_per_case')),
  rate_value numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);

-- 3. เปิด RLS และสิทธิ์พนักงานที่ล็อกอินแล้ว
alter table public.staff_commission_rules enable row level security;
drop policy if exists "auth_full_access" on public.staff_commission_rules;
create policy "auth_full_access"
  on public.staff_commission_rules
  for all
  to authenticated
  using (true)
  with check (true);
