-- ============================================================================
-- ZervyVet Phase 5: Cross-Device Sync & Audit Hardening
-- 1) Add owners.tax_id (13-digit Tax ID synced across all PCs)
-- 2) Add clinic_settings.hidden_modules (sidebar visibility synced across PCs)
-- 3) Add pos_parked_bills (parked Retail POS bills synced across counters)
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. เลขประจำตัวผู้เสียภาษี 13 หลักบนตารางลูกค้า (owners)
alter table public.owners
  add column if not exists tax_id text;

-- 2. ตั้งค่าการซ่อน/แสดงเมนู Sidebar ข้ามเครื่อง (clinic_settings)
alter table public.clinic_settings
  add column if not exists hidden_modules jsonb not null default '[]'::jsonb;

-- 3. ตารางบิลพักหน้าขายหน้าร้าน POS (ซิงก์ข้ามเคาน์เตอร์เรียลไทม์)
create table if not exists public.pos_parked_bills (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  label text not null,
  owner_id uuid references public.owners(id) on delete set null,
  price_tier text not null default 'retail',
  custom_discount_pct text not null default '20',
  extra_discount text not null default '0',
  items_json jsonb not null default '[]'::jsonb,
  parked_by text,
  parked_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_pos_parked_bills_branch_parked_at
  on public.pos_parked_bills (branch_id, parked_at desc);

-- RLS Policies (match Phase 1 authenticated clinic staff pattern)
alter table public.pos_parked_bills enable row level security;

drop policy if exists "pos_parked_bills_select_auth" on public.pos_parked_bills;
create policy "pos_parked_bills_select_auth"
  on public.pos_parked_bills
  for select
  to authenticated
  using (true);

drop policy if exists "pos_parked_bills_insert_auth" on public.pos_parked_bills;
create policy "pos_parked_bills_insert_auth"
  on public.pos_parked_bills
  for insert
  to authenticated
  with check (true);

drop policy if exists "pos_parked_bills_update_auth" on public.pos_parked_bills;
create policy "pos_parked_bills_update_auth"
  on public.pos_parked_bills
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "pos_parked_bills_delete_auth" on public.pos_parked_bills;
create policy "pos_parked_bills_delete_auth"
  on public.pos_parked_bills
  for delete
  to authenticated
  using (true);

-- Enable Realtime updates for multi-counter POS parked bills
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'pos_parked_bills'
  ) then
    alter publication supabase_realtime add table public.pos_parked_bills;
  end if;
end $$;
