-- ============================================================================
-- Production Migration: Clinic Logo, Pet Deceased Date, Secure Passport RPC & RLS
-- รันใน Supabase SQL Editor (Project: BML Clinic / eozgfqkkqlomjcftyyrv)
-- ============================================================================

-- 1. เพิ่มคอลัมน์โลโก้คลินิก บัญชีธนาคาร และวันที่เสียชีวิตของสัตว์เลี้ยง
alter table public.clinic_settings
  add column if not exists logo_url text,
  add column if not exists bank_name text,
  add column if not exists bank_account_name text,
  add column if not exists bank_account_no text;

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

alter table public.pets
  add column if not exists deceased_at date;

-- 2. RPC ปลอดภัยสำหรับหน้าสมุดวัคซีนดิจิทัล (/portal/[hn]) โดยไม่ต้องเปิด SELECT ตาราง owners/pets ให้สาธารณะ
create or replace function public.get_pet_passport(p_hn_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pet record;
  v_vaccines jsonb;
  v_appointments jsonb;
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

  select coalesce(jsonb_agg(to_jsonb(v) order by v.administered_date desc), '[]'::jsonb)
  into v_vaccines
  from public.vaccine_records v
  where v.pet_id = v_pet.id;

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
    'pet', to_jsonb(v_pet),
    'vaccines', v_vaccines,
    'appointments', v_appointments
  );
end;
$$;

grant execute on function public.get_pet_passport(text) to anon, authenticated;

-- 3. เปิด Row Level Security (RLS) และสิทธิ์พนักงาน (authenticated) ครบทั้ง 34 ตาราง
do $$
declare
  tbl text;
  all_tables text[] := array[
    'branches',
    'clinic_settings',
    'staff_profiles',
    'staff_commission_rules',
    'owners',
    'pets',
    'products',
    'product_batches',
    'stock_movements',
    'visits',
    'visit_attachments',
    'visit_items',
    'invoices',
    'owner_deposits',
    'daily_expenses',
    'appointments',
    'cages',
    'boarding_stays',
    'grooming_orders',
    'ipd_admissions',
    'ipd_care_logs',
    'lab_results',
    'treatment_bundles',
    'consent_forms',
    'vaccine_records',
    'online_bookings',
    'notification_logs',
    'treatment_estimates',
    'shift_closings',
    'purchase_orders',
    'purchase_order_items',
    'audit_logs',
    'tax_credit_notes',
    'purchase_tax_records',
    'wht_certificates'
  ];
begin
  foreach tbl in array all_tables loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('drop policy if exists "auth_full_access" on public.%I;', tbl);
    execute format(
      'create policy "auth_full_access" on public.%I for all to authenticated using (true) with check (true);',
      tbl
    );
  end loop;
end $$;

-- 4. สิทธิ์สาธารณะ (anon) เฉพาะข้อมูลที่จำเป็นสำหรับหน้า Login, จองคิวออนไลน์ (/book) และสมุดวัคซีน (/portal)
drop policy if exists "anon_read_clinic_brand" on public.clinic_settings;
create policy "anon_read_clinic_brand"
  on public.clinic_settings
  for select
  to anon
  using (true);

drop policy if exists "anon_read_active_branches" on public.branches;
create policy "anon_read_active_branches"
  on public.branches
  for select
  to anon
  using (is_active = true);

drop policy if exists "anon_create_online_booking" on public.online_bookings;
create policy "anon_create_online_booking"
  on public.online_bookings
  for insert
  to anon
  with check (status = 'pending');

-- 5. สิทธิ์ Storage Bucket (clinic-media): อ่านรูปสาธารณะได้, อัปโหลด/แก้/ลบได้เฉพาะพนักงานที่ล็อกอินแล้ว
drop policy if exists "clinic_media_public_read" on storage.objects;
create policy "clinic_media_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'clinic-media');

drop policy if exists "clinic_media_auth_insert" on storage.objects;
create policy "clinic_media_auth_insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'clinic-media');

drop policy if exists "clinic_media_auth_update" on storage.objects;
create policy "clinic_media_auth_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'clinic-media');

drop policy if exists "clinic_media_auth_delete" on storage.objects;
create policy "clinic_media_auth_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'clinic-media');
