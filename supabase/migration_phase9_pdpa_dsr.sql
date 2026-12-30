-- ============================================================================
-- ZervyVet Phase 9: PDPA Data Subject Request (DSR) Registry
-- Stores owner requests submitted via /dsr (access, rectify, erase, restrict,
-- withdraw_consent, portability). Public inserts go ONLY through
-- POST /api/public/dsr (rate limit + honeypot + optional Turnstile).
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.dsr_requests (
  id uuid primary key default gen_random_uuid(),
  ref_code text not null unique,
  request_type text not null check (
    request_type in (
      'access',
      'rectify',
      'erase',
      'restrict',
      'withdraw_consent',
      'portability'
    )
  ),
  full_name text not null,
  phone text not null,
  email text,
  pet_hn_code text,
  details text not null,
  status text not null default 'pending' check (
    status in ('pending', 'verifying', 'in_progress', 'completed', 'rejected')
  ),
  handled_by text,
  response_note text,
  due_date date not null default (current_date + 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dsr_requests_status_created
  on public.dsr_requests (status, created_at desc);

alter table public.dsr_requests enable row level security;

drop policy if exists "dsr_requests_staff_read" on public.dsr_requests;
create policy "dsr_requests_staff_read"
  on public.dsr_requests
  for select
  to authenticated
  using (public.current_staff_role() in ('admin', 'reception'));

drop policy if exists "dsr_requests_admin_write" on public.dsr_requests;
create policy "dsr_requests_admin_write"
  on public.dsr_requests
  for update
  to authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin');
