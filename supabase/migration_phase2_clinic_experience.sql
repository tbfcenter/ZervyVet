-- ============================================================================
-- ZervyVet Phase 2 Upgrade:
-- 1) Secure Pet Passport RPC (รวมสติกเกอร์วัคซีน & ลายเซ็นหมอ + โทเคนกันเดา HN)
-- 2) Public Anonymized Queue TV Board RPC (/queue-tv ไม่เปิดข้อมูลส่วนตัว/เบอร์โทร)
-- 3) Enable Supabase Realtime Publication on all operational queue tables
-- รันซ้ำได้อย่างปลอดภัย (Idempotent) ใน Supabase SQL Editor
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Anti-Enumeration Share Token for Digital Pet Passport (/portal/[hn]?k=...)
-- ----------------------------------------------------------------------------
alter table public.pets
  add column if not exists passport_token text;

update public.pets
set passport_token = encode(gen_random_bytes(8), 'hex')
where passport_token is null or trim(passport_token) = '';

alter table public.pets
  alter column passport_token set default encode(gen_random_bytes(8), 'hex');

create unique index if not exists pets_passport_token_idx
  on public.pets (passport_token)
  where passport_token is not null;

-- ----------------------------------------------------------------------------
-- 2. Upgrade get_pet_passport(p_hn_code, p_token)
--    - ป้องกันคนนอกเดาเปลี่ยนเลข HN-0001 -> HN-0002 เพื่อดูข้อมูลลูกค้าคนอื่น
--    - ส่งรูปสติ๊กเกอร์วัคซีน & ลายเซ็นสัตวแพทย์จาก visit_attachments อย่างปลอดภัย
--      โดยไม่ต้องเปิดสิทธิ์ SELECT ตาราง visit_attachments ให้สาธารณะ (แก้บั๊ก RLS)
-- ----------------------------------------------------------------------------
drop function if exists public.get_pet_passport(text);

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

  -- Enforce share token verification for unauthenticated public access
  -- (Logged-in clinic staff can always preview even without ?k= query param)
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
    'attachments', v_attachments
  );
end;
$$;

grant execute on function public.get_pet_passport(text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Public Anonymized Queue TV Board RPC (/queue-tv)
--    - เปิดแสดงบนจอ Smart TV หน้าห้องตรวจได้โดยไม่ต้องล็อกอินพนักงานค้างไว้
--    - ซ่อนข้อมูลส่วนตัวทั้งหมด (ไม่ส่งเบอร์โทร, นามสกุล, อาการ, ยอดเงิน)
-- ----------------------------------------------------------------------------
create or replace function public.get_queue_tv_board(
  p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start_of_day timestamptz := (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok');
  v_clinic jsonb;
  v_opd jsonb;
  v_grooming jsonb;
begin
  select jsonb_build_object(
    'clinic_name', coalesce(cs.clinic_name, 'Zervy Vet'),
    'logo_url', cs.logo_url,
    'phone', cs.phone
  )
  into v_clinic
  from public.clinic_settings cs
  order by cs.updated_at desc
  limit 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', v.id,
        'queue_no', v.visit_no,
        'pet_name', p.name,
        'species', p.species,
        'owner_label', 'คุณ' || regexp_replace(split_part(trim(coalesce(o.full_name, '')), ' ', 1), '^คุณ', ''),
        'visit_type', v.visit_type,
        'status', v.status,
        'vet_name', v.vet_name,
        'updated_at', v.updated_at
      )
      order by v.created_at asc
    ),
    '[]'::jsonb
  )
  into v_opd
  from public.visits v
  join public.pets p on p.id = v.pet_id
  join public.owners o on o.id = v.owner_id
  where v.created_at >= v_start_of_day
    and v.status in ('waiting', 'in_progress', 'ready_for_payment')
    and (p_branch_id is null or v.branch_id = p_branch_id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'queue_no', g.queue_no,
        'pet_name', p.name,
        'species', p.species,
        'owner_label', 'คุณ' || regexp_replace(split_part(trim(coalesce(o.full_name, '')), ' ', 1), '^คุณ', ''),
        'status', g.status,
        'groomer_name', g.groomer_name,
        'created_at', g.created_at
      )
      order by g.created_at asc
    ),
    '[]'::jsonb
  )
  into v_grooming
  from public.grooming_orders g
  join public.pets p on p.id = g.pet_id
  join public.owners o on o.id = g.owner_id
  where g.created_at >= v_start_of_day
    and g.status in ('waiting', 'bathing', 'drying', 'ready')
    and (p_branch_id is null or g.branch_id = p_branch_id);

  return jsonb_build_object(
    'clinic', coalesce(v_clinic, jsonb_build_object('clinic_name', 'Zervy Vet')),
    'opd', v_opd,
    'grooming', v_grooming,
    'server_time', now()
  );
end;
$$;

grant execute on function public.get_queue_tv_board(uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Enable Supabase Realtime Publication on Operational Tables
-- ----------------------------------------------------------------------------
do $$
declare
  rt_tbl text;
  rt_tables text[] := array[
    'visits',
    'grooming_orders',
    'appointments',
    'online_bookings',
    'ipd_admissions',
    'ipd_care_logs',
    'invoices',
    'daily_expenses',
    'products'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach rt_tbl in array rt_tables loop
      begin
        execute format('alter publication supabase_realtime add table public.%I;', rt_tbl);
      exception when duplicate_object then
        null;
      end;
    end loop;
  end if;
end $$;
