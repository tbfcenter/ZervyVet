-- ============================================================================
-- ZervyVet Phase 3 Upgrade:
-- 1) Prepaid Course / Package Quota Wallet (service_packages, pet_package_wallets, package_usage_logs)
-- 2) Atomic Redemption RPC redeem_pet_package_tx() with row-locking FOR UPDATE
-- 3) RLS Policies + Realtime Publication
-- รันซ้ำได้อย่างปลอดภัย (Idempotent) ใน Supabase SQL Editor
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. แม่แบบคอร์ส / แพ็กเกจ (service_packages)
create table if not exists public.service_packages (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  name text not null,
  category text not null default 'grooming' check (category in ('vaccine', 'grooming', 'boarding', 'therapy', 'checkup', 'other')),
  total_credits integer not null check (total_credits > 0),
  price numeric(12,2) not null default 0,
  validity_days integer not null default 365,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. กระเป๋าโควตาคอร์สที่ลูกค้าซื้อไว้ (pet_package_wallets)
create table if not exists public.pet_package_wallets (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  package_id uuid references public.service_packages(id) on delete set null,
  owner_id uuid not null references public.owners(id) on delete cascade,
  pet_id uuid references public.pets(id) on delete set null,
  package_name text not null,
  category text not null default 'grooming' check (category in ('vaccine', 'grooming', 'boarding', 'therapy', 'checkup', 'other')),
  total_credits integer not null check (total_credits > 0),
  remaining_credits integer not null check (remaining_credits >= 0),
  price_paid numeric(12,2) not null default 0,
  payment_method text not null default 'cash',
  purchased_at timestamptz not null default now(),
  expires_at date,
  status text not null default 'active' check (status in ('active', 'exhausted', 'expired', 'cancelled')),
  note text,
  sold_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. ประวัติการตัดสิทธิ์คอร์ส (package_usage_logs)
create table if not exists public.package_usage_logs (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.pet_package_wallets(id) on delete cascade,
  pet_id uuid references public.pets(id) on delete set null,
  visit_id uuid references public.visits(id) on delete set null,
  credits_used integer not null check (credits_used > 0),
  balance_after integer not null,
  note text,
  used_by text,
  used_at timestamptz not null default now()
);

-- 4. Atomic RPC: ตัดสิทธิ์คอร์สแบบล็อกแถว FOR UPDATE (กันกดตัดซ้ำพร้อมกัน 2 เครื่อง)
create or replace function public.redeem_pet_package_tx(
  p_wallet_id uuid,
  p_credits_to_use integer default 1,
  p_pet_id uuid default null,
  p_visit_id uuid default null,
  p_note text default null,
  p_used_by text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.pet_package_wallets;
  v_use integer := greatest(1, coalesce(p_credits_to_use, 1));
  v_next integer;
  v_next_status text;
  v_log public.package_usage_logs;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนตัดสิทธิ์คอร์ส';
  end if;

  select *
  into v_wallet
  from public.pet_package_wallets
  where id = p_wallet_id
  for update;

  if not found then
    raise exception 'ไม่พบข้อมูลคอร์ส/แพ็กเกจนี้';
  end if;

  if v_wallet.status <> 'active' then
    raise exception 'คอร์สนี้ไม่อยู่ในสถานะใช้งานได้ (% )', v_wallet.status;
  end if;

  if v_wallet.expires_at is not null and v_wallet.expires_at < current_date then
    update public.pet_package_wallets
    set status = 'expired', updated_at = now()
    where id = v_wallet.id;
    raise exception 'คอร์ส "% " หมดอายุเมื่อ % แล้ว', v_wallet.package_name, v_wallet.expires_at;
  end if;

  if v_wallet.remaining_credits < v_use then
    raise exception 'สิทธิ์คงเหลือไม่เพียงพอ (คงเหลือ % ครั้ง)', v_wallet.remaining_credits;
  end if;

  v_next := v_wallet.remaining_credits - v_use;
  v_next_status := case when v_next = 0 then 'exhausted' else 'active' end;

  update public.pet_package_wallets
  set remaining_credits = v_next,
      status = v_next_status,
      updated_at = now()
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.package_usage_logs (
    wallet_id,
    pet_id,
    visit_id,
    credits_used,
    balance_after,
    note,
    used_by
  ) values (
    v_wallet.id,
    coalesce(p_pet_id, v_wallet.pet_id),
    p_visit_id,
    v_use,
    v_next,
    nullif(trim(coalesce(p_note, '')), ''),
    coalesce(nullif(trim(coalesce(p_used_by, '')), ''), public.current_staff_name())
  )
  returning * into v_log;

  return jsonb_build_object(
    'wallet', to_jsonb(v_wallet),
    'usage', to_jsonb(v_log)
  );
end;
$$;

grant execute on function public.redeem_pet_package_tx(uuid, integer, uuid, uuid, text, text) to authenticated;

-- 5. Enable RLS & Role-Aware Access
alter table public.service_packages enable row level security;
drop policy if exists "rbac_pkg_read" on public.service_packages;
drop policy if exists "rbac_pkg_write" on public.service_packages;
create policy "rbac_pkg_read"
  on public.service_packages for select to authenticated using (true);
create policy "rbac_pkg_write"
  on public.service_packages for all to authenticated
  using (public.current_staff_role() in ('admin', 'reception'))
  with check (public.current_staff_role() in ('admin', 'reception'));

alter table public.pet_package_wallets enable row level security;
drop policy if exists "rbac_wallet_read" on public.pet_package_wallets;
drop policy if exists "rbac_wallet_write" on public.pet_package_wallets;
create policy "rbac_wallet_read"
  on public.pet_package_wallets for select to authenticated using (true);
create policy "rbac_wallet_write"
  on public.pet_package_wallets for all to authenticated
  using (public.current_staff_role() in ('admin', 'reception', 'vet'))
  with check (public.current_staff_role() in ('admin', 'reception', 'vet'));

alter table public.package_usage_logs enable row level security;
drop policy if exists "rbac_usage_read" on public.package_usage_logs;
drop policy if exists "rbac_usage_insert" on public.package_usage_logs;
create policy "rbac_usage_read"
  on public.package_usage_logs for select to authenticated using (true);
create policy "rbac_usage_insert"
  on public.package_usage_logs for insert to authenticated with check (true);

-- 6. Realtime Publication
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.pet_package_wallets;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.package_usage_logs;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
