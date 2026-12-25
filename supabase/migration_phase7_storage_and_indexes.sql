-- ============================================================================
-- ZervyVet Phase 7: Supabase Storage Bucket & Trigram Search Indexes
-- 1) Provision public-read, authenticated-write 'clinic-assets' Storage bucket
--    for compressed logos, vaccine stickers, signatures, and X-ray attachments.
-- 2) Enable pg_trgm + GIN indexes for fast server-side ILIKE '%...%' searches
--    on owners, pets, and products (scales cleanly to 10,000+ clinic records).
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

create extension if not exists pg_trgm;

-- 1. Storage bucket for clinic media assets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'clinic-assets',
  'clinic-assets',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "clinic_assets_public_read" on storage.objects;
create policy "clinic_assets_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'clinic-assets');

drop policy if exists "clinic_assets_auth_insert" on storage.objects;
create policy "clinic_assets_auth_insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'clinic-assets');

drop policy if exists "clinic_assets_auth_update" on storage.objects;
create policy "clinic_assets_auth_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'clinic-assets');

drop policy if exists "clinic_assets_auth_delete" on storage.objects;
create policy "clinic_assets_auth_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'clinic-assets');

-- 2. Trigram search indexes for fast server-side ILIKE '%query%'
create index if not exists idx_owners_full_name_trgm
  on public.owners using gin (full_name gin_trgm_ops);
create index if not exists idx_owners_phone_trgm
  on public.owners using gin (phone gin_trgm_ops);
create index if not exists idx_owners_member_code_trgm
  on public.owners using gin (member_code gin_trgm_ops);

create index if not exists idx_pets_name_trgm
  on public.pets using gin (name gin_trgm_ops);
create index if not exists idx_pets_hn_code_trgm
  on public.pets using gin (hn_code gin_trgm_ops);

create index if not exists idx_products_name_trgm
  on public.products using gin (name gin_trgm_ops);
create index if not exists idx_products_sku_trgm
  on public.products using gin (sku gin_trgm_ops);
create index if not exists idx_products_barcode_trgm
  on public.products using gin (barcode gin_trgm_ops);
