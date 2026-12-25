-- ============================================================================
-- ZervyVet Phase 6: FDA Khor Yor 9/10/11/13, Compact Clinic Mode & Safety
-- 1) Add products.drug_control_class (general | dangerous | special_control)
-- 2) Add products.fda_reg_no (เลขทะเบียนตำรับยา อย./ปศุสัตว์)
-- 3) Add clinic_settings.clinic_mode (compact | full) synced across devices
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 1. ระดับการควบคุมยาตามกฎหมาย อย. (ใช้แยกรายงาน ข.ย. 9 / 10 / 11 / 13)
alter table public.products
  add column if not exists drug_control_class text not null default 'general';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_products_drug_control_class'
  ) then
    alter table public.products
      add constraint chk_products_drug_control_class
      check (drug_control_class in ('general', 'dangerous', 'special_control'));
  end if;
end $$;

-- 2. เลขทะเบียนตำรับยา (เช่น 1D 123/65)
alter table public.products
  add column if not exists fda_reg_no text;

-- 3. โหมดการแสดงผลหน้าจอ (compact = คลินิกกะทัดรัด 1-2 หมอ / full = โรงพยาบาลครบวงจร)
alter table public.clinic_settings
  add column if not exists clinic_mode text not null default 'full';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_clinic_settings_mode'
  ) then
    alter table public.clinic_settings
      add constraint chk_clinic_settings_mode
      check (clinic_mode in ('compact', 'full'));
  end if;
end $$;

create index if not exists idx_products_drug_control_class
  on public.products (drug_control_class)
  where is_track_stock = true;
