-- ============================================================================
-- ZervyVet Phase 4 Upgrade:
-- 1) Payment Transfer Slip URL (invoices.slip_url) for anti-fraud reconciliation
-- 2) Weight Trend History inside get_pet_passport(p_hn_code, p_token)
-- 3) Performance Indexes for Server-side Search & Pagination on owners / pets
-- รันซ้ำได้อย่างปลอดภัย (Idempotent) ใน Supabase SQL Editor
-- ============================================================================

-- 1. คอลัมน์แนบสลิปโอนเงินในใบเสร็จ
alter table public.invoices
  add column if not exists slip_url text;

-- 2. ดัชนีเพิ่มความเร็วค้นหาเวชระเบียนระดับหมื่น-แสนรายการ
create index if not exists idx_owners_full_name on public.owners (full_name);
create index if not exists idx_owners_phone on public.owners (phone);
create index if not exists idx_owners_created_at on public.owners (created_at desc);
create index if not exists idx_pets_name on public.pets (name);
create index if not exists idx_pets_hn_code on public.pets (hn_code);
create index if not exists idx_pets_owner_id on public.pets (owner_id);

-- 3. อัปเกรด get_pet_passport(p_hn_code, p_token) ให้ส่งประวัติน้ำหนัก (weights) เพิ่มเติม
create or replace function public.get_pet_passport(
  p_hn_code text,
  p_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet record;
  v_clean_token text := nullif(trim(coalesce(p_token, '')), '');
  v_vaccines jsonb;
  v_appointments jsonb;
  v_attachments jsonb;
  v_weights jsonb;
  v_visit_ids uuid[];
begin
  select
    p.id,
    p.owner_id,
    p.hn_code,
    p.name,
    p.species,
    p.breed,
    p.gender,
    p.is_neutered,
    p.dob,
    p.weight_kg,
    p.allergies,
    p.photo_url,
    p.status,
    p.deceased_at,
    p.passport_token,
    p.created_at,
    p.updated_at,
    jsonb_build_object('full_name', o.full_name, 'phone', '') as owners
  into v_pet
  from public.pets p
  join public.owners o on o.id = p.owner_id
  where p.hn_code = p_hn_code
  limit 1;

  if not found then
    return null;
  end if;

  if auth.uid() is null and v_pet.passport_token is not null and trim(v_pet.passport_token) <> '' then
    if v_clean_token is null then
      return jsonb_build_object('error', 'token_required');
    end if;
    if v_clean_token <> v_pet.passport_token then
      return jsonb_build_object('error', 'invalid_token');
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.administered_date desc), '[]'::jsonb)
  into v_vaccines
  from public.vaccine_records v
  where v.pet_id = v_pet.id;

  select coalesce(array_agg(distinct v.visit_id), array[]::uuid[])
  into v_visit_ids
  from public.vaccine_records v
  where v.pet_id = v_pet.id
    and v.visit_id is not null;

  if array_length(v_visit_ids, 1) > 0 then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', va.id,
          'visit_id', va.visit_id,
          'file_url', va.file_url,
          'caption', va.caption
        )
        order by va.created_at asc
      ),
      '[]'::jsonb
    )
    into v_attachments
    from public.visit_attachments va
    where va.visit_id = any(v_visit_ids)
      and (
        va.caption ilike 'สติ๊กเกอร์วัคซีน%'
        or va.caption ilike 'ลายเซ็นสัตวแพทย์%'
      );
  else
    v_attachments := '[]'::jsonb;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'recorded_at', vis.created_at,
        'weight_kg', vis.weight_kg
      )
      order by vis.created_at asc
    ),
    '[]'::jsonb
  )
  into v_weights
  from (
    select created_at, weight_kg
    from public.visits
    where pet_id = v_pet.id
      and weight_kg is not null
      and weight_kg > 0
    order by created_at desc
    limit 12
  ) vis;

  if v_pet.status = 'deceased' then
    v_appointments := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(to_jsonb(a) order by a.appointment_date asc), '[]'::jsonb)
    into v_appointments
    from public.appointments a
    where a.pet_id = v_pet.id
      and a.appointment_date >= current_date
      and a.status <> 'cancelled';
  end if;

  return jsonb_build_object(
    'pet', to_jsonb(v_pet) - 'passport_token',
    'vaccines', v_vaccines,
    'appointments', v_appointments,
    'attachments', v_attachments,
    'weights', v_weights
  );
end;
$$;

grant execute on function public.get_pet_passport(text, text) to anon, authenticated;

-- 4. Role-Aware RLS Policies สำหรับตารางคลินิกและคลังสินค้า (ปิดช่องว่าง M-1)
do $$
declare
  clin_tbl text;
  clinical_tables text[] := array[
    'owners',
    'pets',
    'visits',
    'visit_items',
    'visit_attachments',
    'vaccine_records',
    'lab_results',
    'ipd_admissions',
    'ipd_care_logs',
    'appointments',
    'grooming_orders',
    'boarding_stays'
  ];
  inv_tbl text;
  inventory_tables text[] := array[
    'products',
    'product_batches',
    'stock_movements',
    'purchase_orders',
    'purchase_order_items'
  ];
begin
  foreach clin_tbl in array clinical_tables loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = clin_tbl) then
      execute format('alter table public.%I enable row level security;', clin_tbl);
      execute format('drop policy if exists "auth_full_access" on public.%I;', clin_tbl);
      execute format('drop policy if exists "rbac_clinical_read" on public.%I;', clin_tbl);
      execute format('drop policy if exists "rbac_clinical_write" on public.%I;', clin_tbl);
      execute format(
        'create policy "rbac_clinical_read" on public.%I for select to authenticated using (public.current_staff_role() in (''admin'', ''vet'', ''reception'', ''groomer''));',
        clin_tbl
      );
      execute format(
        'create policy "rbac_clinical_write" on public.%I for all to authenticated using (public.current_staff_role() in (''admin'', ''vet'', ''reception'', ''groomer'')) with check (public.current_staff_role() in (''admin'', ''vet'', ''reception'', ''groomer''));',
        clin_tbl
      );
    end if;
  end loop;

  foreach inv_tbl in array inventory_tables loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = inv_tbl) then
      execute format('alter table public.%I enable row level security;', inv_tbl);
      execute format('drop policy if exists "auth_full_access" on public.%I;', inv_tbl);
      execute format('drop policy if exists "rbac_inventory_read" on public.%I;', inv_tbl);
      execute format('drop policy if exists "rbac_inventory_write" on public.%I;', inv_tbl);
      execute format(
        'create policy "rbac_inventory_read" on public.%I for select to authenticated using (public.current_staff_role() in (''admin'', ''vet'', ''reception'', ''groomer''));',
        inv_tbl
      );
      execute format(
        'create policy "rbac_inventory_write" on public.%I for all to authenticated using (public.current_staff_role() in (''admin'', ''vet'', ''reception'')) with check (public.current_staff_role() in (''admin'', ''vet'', ''reception''));',
        inv_tbl
      );
    end if;
  end loop;
end $$;

