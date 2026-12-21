-- ============================================================================
-- ZervyVet Phase 1 Upgrade: Enterprise Financial Integrity, True RBAC & Anti-Fraud
-- วิธีใช้งาน: นำไฟล์นี้ไปรันใน Supabase SQL Editor (รันซ้ำได้อย่างปลอดภัย Idempotent)
-- ============================================================================
-- สิ่งที่ยกระดับในไฟล์นี้:
-- 1) ตาราง doc_sequences + RPC next_doc_no() ออกเลข VN/INV/POS/MEM/HN/EST/PO/CN/WHT แบบ Atomic ไม่ชนกัน 100%
-- 2) Split Payment Breakdown บน invoices เพื่อให้ปิดกะลิ้นชักเงินสด (Shift Closing) แม่นยำทุกบาท
-- 3) Atomic RPC checkout_visit_invoice_tx(), checkout_pos_invoice_tx(), void_invoice_tx()
--    ล็อกแถว FOR UPDATE ป้องกันตัดสต็อกครึ่งเดียว ป้องกันคิดเงินซ้ำ และคืนสต็อก/มัดจำครบใน Transaction เดียว
-- 4) True Role-Based Access Control (RBAC) ผูก Supabase Auth กับ staff_profiles (admin / vet / reception / groomer)
-- 5) Immutable Audit Logs (ห้ามลบ/ห้ามแก้แม้แต่ฝั่ง Client) + Automatic DB Triggers เก็บค่าเก่า -> ค่าใหม่ (old_data / new_data)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Schema Enhancements (Split Payment Breakdown, Staff Auth Link, Audit Diff)
-- ----------------------------------------------------------------------------
alter table public.staff_profiles
  add column if not exists auth_user_id uuid unique,
  add column if not exists login_username text;

alter table public.invoices
  add column if not exists payment_breakdown jsonb,
  add column if not exists slip_url text;

alter table public.audit_logs
  add column if not exists auth_uid uuid,
  add column if not exists source text not null default 'app',
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb;

create table if not exists public.doc_sequences (
  seq_key text primary key,
  last_val bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Helper Functions: Identify Logged-in Staff Profile & Role from Supabase Auth
-- ----------------------------------------------------------------------------
create or replace function public.current_login_username()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(
    regexp_replace(
      coalesce(auth.jwt() ->> 'email', ''),
      '@clinic\.local$',
      '',
      'i'
    )
  );
$$;

create or replace function public.current_staff_profile()
returns public.staff_profiles
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_uname text := public.current_login_username();
  v_staff public.staff_profiles;
  v_total_active int;
begin
  if v_uid is null then
    return null;
  end if;

  -- 1) Exact match by auth_user_id
  select *
  into v_staff
  from public.staff_profiles
  where is_active = true
    and auth_user_id = v_uid
  limit 1;

  if found then
    return v_staff;
  end if;

  -- 2) Match by login_username or pin_code or full_name matching auth username
  if v_uname <> '' then
    select *
    into v_staff
    from public.staff_profiles
    where is_active = true
      and (
        lower(coalesce(login_username, '')) = v_uname
        or lower(coalesce(pin_code, '')) = v_uname
        or lower(coalesce(full_name, '')) = v_uname
      )
    order by created_at asc
    limit 1;

    if found then
      return v_staff;
    end if;

    -- 3) Match well-known username prefix convention (admin/owner, vet/doc, counter/recep/cashier, groom)
    select *
    into v_staff
    from public.staff_profiles
    where is_active = true
      and (
        ((v_uname = 'admin' or v_uname like 'owner%') and role = 'admin')
        or ((v_uname like 'vet%' or v_uname like 'doc%') and role = 'vet')
        or ((v_uname like 'counter%' or v_uname like 'recep%' or v_uname like 'cashier%') and role = 'reception')
        or (v_uname like 'groom%' and role = 'groomer')
      )
    order by created_at asc
    limit 1;

    if found then
      return v_staff;
    end if;
  end if;

  -- 4) Bootstrap safety: if no staff_profiles exist yet, treat initial owner login as admin
  select count(*) into v_total_active from public.staff_profiles where is_active = true;
  if v_total_active = 0 then
    v_staff.id := v_uid;
    v_staff.full_name := coalesce(nullif(v_uname, ''), 'ผู้บริหารคลินิก (Bootstrap)');
    v_staff.role := 'admin';
    v_staff.is_active := true;
    return v_staff;
  end if;

  -- 5) Fail-closed: unmatched authenticated users MUST NOT be escalated to admin
  return null;
end;
$$;

create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((public.current_staff_profile()).role, 'unauthorized');
$$;

create or replace function public.current_staff_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (public.current_staff_profile()).full_name,
    nullif(public.current_login_username(), ''),
    'system'
  );
$$;

create or replace function public.is_clinic_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and public.current_staff_role() = 'admin';
$$;

-- ----------------------------------------------------------------------------
-- 3. Atomic Document Sequence Generator (next_doc_no)
-- ----------------------------------------------------------------------------
create or replace function public.next_doc_no(
  p_prefix text,
  p_date_key text default null,
  p_pad integer default 3
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_prefix text := upper(trim(p_prefix));
  v_clean_date text := nullif(trim(coalesce(p_date_key, '')), '');
  v_seq_key text;
  v_seed bigint := 0;
  v_next bigint;
  v_pattern text;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนออกเลขเอกสาร';
  end if;

  if v_clean_prefix = '' then
    raise exception 'กรุณาระบุ Prefix เอกสาร';
  end if;

  if v_clean_date is not null then
    v_seq_key := v_clean_prefix || '-' || v_clean_date;
    v_pattern := '^' || v_clean_prefix || '-' || v_clean_date || '-([0-9]+)$';
  else
    v_seq_key := v_clean_prefix;
    v_pattern := '^' || v_clean_prefix || '-([0-9]+)$';
  end if;

  -- Auto-seed from existing max number on first use so sequences never collide with legacy rows
  if not exists (select 1 from public.doc_sequences where seq_key = v_seq_key) then
    if v_clean_prefix = 'VN' then
      select coalesce(max((substring(visit_no from v_pattern))::bigint), 0)
      into v_seed
      from public.visits
      where visit_no ~ v_pattern;
    elsif v_clean_prefix in ('INV', 'POS') then
      select coalesce(max((substring(invoice_no from v_pattern))::bigint), 0)
      into v_seed
      from public.invoices
      where invoice_no ~ v_pattern;
    elsif v_clean_prefix = 'MEM' then
      select coalesce(max((substring(member_code from v_pattern))::bigint), 0)
      into v_seed
      from public.owners
      where member_code ~ v_pattern;
    elsif v_clean_prefix = 'HN' then
      select coalesce(max((substring(hn_code from v_pattern))::bigint), 0)
      into v_seed
      from public.pets
      where hn_code ~ v_pattern;
    elsif v_clean_prefix = 'EST' then
      select coalesce(max((substring(estimate_no from v_pattern))::bigint), 0)
      into v_seed
      from public.treatment_estimates
      where estimate_no ~ v_pattern;
    elsif v_clean_prefix = 'PO' then
      select coalesce(max((substring(po_no from v_pattern))::bigint), 0)
      into v_seed
      from public.purchase_orders
      where po_no ~ v_pattern;
    elsif v_clean_prefix = 'CN' then
      select coalesce(max((substring(cn_no from v_pattern))::bigint), 0)
      into v_seed
      from public.tax_credit_notes
      where cn_no ~ v_pattern;
    elsif v_clean_prefix = 'WHT' then
      select coalesce(max((substring(cert_no from v_pattern))::bigint), 0)
      into v_seed
      from public.wht_certificates
      where cert_no ~ v_pattern;
    end if;

    insert into public.doc_sequences (seq_key, last_val, updated_at)
    values (v_seq_key, coalesce(v_seed, 0), now())
    on conflict (seq_key) do nothing;
  end if;

  update public.doc_sequences
  set last_val = last_val + 1,
      updated_at = now()
  where seq_key = v_seq_key
  returning last_val into v_next;

  if v_clean_date is not null then
    return v_clean_prefix || '-' || v_clean_date || '-' || lpad(v_next::text, greatest(p_pad, 1), '0');
  else
    return v_clean_prefix || '-' || lpad(v_next::text, greatest(p_pad, 1), '0');
  end if;
end;
$$;

grant execute on function public.next_doc_no(text, text, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Internal Helper: Atomic FEFO Stock Deduction (Row-Locked)
-- ----------------------------------------------------------------------------
create or replace function public._deduct_stock_fefo_internal(
  p_ref_type text,
  p_ref_id uuid,
  p_items jsonb
)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_product_id uuid;
  v_qty numeric(12,2);
  v_prod record;
  v_batch record;
  v_remaining numeric(12,2);
  v_take numeric(12,2);
  v_warnings text[] := array[]::text[];
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    if coalesce(v_item ->> 'product_id', '') = '' then
      continue;
    end if;

    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
    exception when others then
      continue;
    end;

    v_qty := round(coalesce((v_item ->> 'quantity')::numeric, 0), 2);
    if v_qty <= 0 then
      continue;
    end if;

    -- Lock product row to prevent race conditions across concurrent checkouts
    select id, name, stock_qty, is_track_stock, base_unit
    into v_prod
    from public.products
    where id = v_product_id
    for update;

    if not found or not coalesce(v_prod.is_track_stock, false) then
      continue;
    end if;

    v_remaining := v_qty;

    for v_batch in
      select id, lot_no, qty_remaining
      from public.product_batches
      where product_id = v_prod.id
        and qty_remaining > 0
      order by expiry_date asc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(round(v_batch.qty_remaining, 2), v_remaining);

      update public.product_batches
      set qty_remaining = round(v_batch.qty_remaining - v_take, 2)
      where id = v_batch.id;

      insert into public.stock_movements (
        product_id,
        batch_id,
        movement_type,
        qty_change,
        ref_type,
        ref_id,
        note
      ) values (
        v_prod.id,
        v_batch.id,
        'out_visit',
        -v_take,
        p_ref_type,
        p_ref_id,
        'ตัดสต็อก FEFO Lot ' || v_batch.lot_no
      );

      v_remaining := round(v_remaining - v_take, 2);
    end loop;

    if v_remaining > 0 then
      v_warnings := array_append(
        v_warnings,
        format('%s สต็อกใน Lot ไม่พออีก %s %s', v_prod.name, trim(to_char(v_remaining, 'FM999999990.##')), v_prod.base_unit)
      );

      insert into public.stock_movements (
        product_id,
        batch_id,
        movement_type,
        qty_change,
        ref_type,
        ref_id,
        note
      ) values (
        v_prod.id,
        null,
        'out_visit',
        -v_remaining,
        p_ref_type,
        p_ref_id,
        'ตัดสต็อกเกินยอด Lot (ปิดบิลหน้าเคาน์เตอร์)'
      );
    end if;

    update public.products
    set stock_qty = round(coalesce(v_prod.stock_qty, 0) - v_qty, 2),
        updated_at = now()
    where id = v_prod.id;
  end loop;

  return v_warnings;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Atomic RPC: Checkout Visit Invoice (OPD / IPD / Grooming / Boarding)
-- ----------------------------------------------------------------------------
create or replace function public.checkout_visit_invoice_tx(
  p_visit_id uuid,
  p_branch_id uuid default null,
  p_date_key text default null,
  p_subtotal numeric default 0,
  p_member_discount numeric default 0,
  p_extra_discount numeric default 0,
  p_vat_amount numeric default 0,
  p_grand_total numeric default 0,
  p_deposit_used numeric default 0,
  p_paid_amount numeric default 0,
  p_payment_method text default 'cash',
  p_receipt_type text default 'receipt',
  p_issued_by text default null,
  p_payment_breakdown jsonb default null,
  p_slip_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_staff_role();
  v_visit public.visits;
  v_owner public.owners;
  v_date_key text := coalesce(nullif(trim(p_date_key), ''), to_char(now() at time zone 'Asia/Bangkok', 'YYYYMMDD'));
  v_inv_no text;
  v_invoice public.invoices;
  v_items_json jsonb;
  v_warnings text[];
  v_deposit_to_use numeric(12,2);
  v_items_subtotal numeric(12,2);
  v_subtotal numeric(12,2);
  v_member_disc numeric(12,2);
  v_extra_disc numeric(12,2);
  v_after_disc numeric(12,2);
  v_vat numeric(12,2);
  v_grand_total numeric(12,2);
  v_paid numeric(12,2);
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนรับชำระเงิน';
  end if;

  if v_role not in ('admin', 'reception') then
    raise exception 'สิทธิ์ไม่เพียงพอ: เฉพาะผู้บริหารหรือเคาน์เตอร์การเงินเท่านั้นที่ปิดบิลได้';
  end if;

  -- Lock visit row to prevent double-billing from 2 counters
  select *
  into v_visit
  from public.visits
  where id = p_visit_id
  for update;

  if not found then
    raise exception 'ไม่พบเคสตรวจที่ต้องการชำระเงิน';
  end if;

  if v_visit.status = 'billed' then
    raise exception 'เคสนี้ (% ) ถูกรับชำระเงินไปแล้ว ไม่สามารถออกบิลซ้ำได้', v_visit.visit_no;
  end if;

  -- Lock owner row to safely deduct deposit
  select *
  into v_owner
  from public.owners
  where id = v_visit.owner_id
  for update;

  if not found then
    raise exception 'ไม่พบข้อมูลเจ้าของสัตว์เลี้ยงของเคสนี้';
  end if;

  -- Recompute authoritative subtotal from visit_items on server side (anti-tampering)
  select coalesce(round(sum(coalesce(total_price, 0)), 2), 0)
  into v_items_subtotal
  from public.visit_items
  where visit_id = v_visit.id;

  v_subtotal := case
    when v_items_subtotal > 0 then v_items_subtotal
    else greatest(0, round(coalesce(p_subtotal, 0), 2))
  end;
  v_member_disc := least(
    v_subtotal,
    greatest(0, round(v_subtotal * coalesce(v_owner.discount_percent, 0) / 100.0, 2))
  );
  v_extra_disc := least(
    greatest(0, v_subtotal - v_member_disc),
    greatest(0, round(coalesce(p_extra_discount, 0), 2))
  );
  v_after_disc := greatest(0, round(v_subtotal - v_member_disc - v_extra_disc, 2));
  v_vat := greatest(0, round(coalesce(p_vat_amount, 0), 2));
  v_grand_total := greatest(v_after_disc, round(coalesce(p_grand_total, v_after_disc), 2));
  v_deposit_to_use := least(v_grand_total, greatest(0, round(coalesce(p_deposit_used, 0), 2)));
  if v_deposit_to_use > coalesce(v_owner.deposit_balance, 0) then
    raise exception 'ยอดเงินมัดจำคงเหลือไม่เพียงพอ (คงเหลือ % บาท)', v_owner.deposit_balance;
  end if;
  v_paid := greatest(0, round(coalesce(p_paid_amount, 0), 2));
  if v_paid + v_deposit_to_use < (v_grand_total - 0.05) then
    raise exception 'ยอดชำระรวมไม่ตรงกับยอดสุทธิของบิล (% บาท)', v_grand_total;
  end if;

  v_inv_no := public.next_doc_no('INV', v_date_key, 3);

  insert into public.invoices (
    branch_id,
    invoice_no,
    visit_id,
    owner_id,
    subtotal,
    member_discount,
    extra_discount,
    vat_amount,
    grand_total,
    deposit_used,
    paid_amount,
    payment_method,
    payment_status,
    receipt_type,
    issued_by,
    payment_breakdown,
    slip_url
  ) values (
    coalesce(p_branch_id, v_visit.branch_id),
    v_inv_no,
    v_visit.id,
    v_visit.owner_id,
    v_subtotal,
    v_member_disc,
    v_extra_disc,
    v_vat,
    v_grand_total,
    v_deposit_to_use,
    v_paid,
    p_payment_method,
    'paid',
    p_receipt_type,
    coalesce(nullif(trim(p_issued_by), ''), public.current_staff_name()),
    p_payment_breakdown,
    nullif(trim(coalesce(p_slip_url, '')), '')
  )
  returning * into v_invoice;

  update public.visits
  set status = 'billed',
      updated_at = now()
  where id = v_visit.id;

  if v_deposit_to_use > 0 then
    update public.owners
    set deposit_balance = greatest(0, round(coalesce(v_owner.deposit_balance, 0) - v_deposit_to_use, 2)),
        updated_at = now()
    where id = v_owner.id;

    insert into public.owner_deposits (
      owner_id,
      amount,
      transaction_type,
      ref_invoice_id,
      payment_method,
      note
    ) values (
      v_owner.id,
      -v_deposit_to_use,
      'deposit_use',
      v_invoice.id,
      p_payment_method,
      'หักมัดจำใบเสร็จ ' || v_inv_no
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', vi.product_id,
        'quantity', vi.quantity
      )
    ),
    '[]'::jsonb
  )
  into v_items_json
  from public.visit_items vi
  where vi.visit_id = v_visit.id
    and vi.product_id is not null;

  v_warnings := public._deduct_stock_fefo_internal('visit', v_visit.id, v_items_json);

  return jsonb_build_object(
    'invoice', to_jsonb(v_invoice),
    'warnings', to_jsonb(v_warnings)
  );
end;
$$;

grant execute on function public.checkout_visit_invoice_tx(
  uuid, uuid, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text, text, text, jsonb, text
) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Atomic RPC: Checkout Retail / Wholesale POS Invoice
-- ----------------------------------------------------------------------------
create or replace function public.checkout_pos_invoice_tx(
  p_owner_id uuid default null,
  p_branch_id uuid default null,
  p_date_key text default null,
  p_subtotal numeric default 0,
  p_member_discount numeric default 0,
  p_extra_discount numeric default 0,
  p_vat_amount numeric default 0,
  p_grand_total numeric default 0,
  p_payment_method text default 'cash',
  p_receipt_type text default 'receipt',
  p_issued_by text default null,
  p_items jsonb default '[]'::jsonb,
  p_payment_breakdown jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_staff_role();
  v_owner_id uuid := p_owner_id;
  v_customer_name text := 'ลูกค้าทั่วไป (หน้าร้าน)';
  v_date_key text := coalesce(nullif(trim(p_date_key), ''), to_char(now() at time zone 'Asia/Bangkok', 'YYYYMMDD'));
  v_inv_no text;
  v_invoice public.invoices;
  v_warnings text[];
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนขายสินค้าหน้าร้าน';
  end if;

  if v_role not in ('admin', 'reception') then
    raise exception 'สิทธิ์ไม่เพียงพอ: เฉพาะผู้บริหารหรือเคาน์เตอร์การเงินเท่านั้นที่ขายหน้าร้านได้';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'ไม่มีรายการสินค้าในตะกร้า';
  end if;

  if v_owner_id is not null then
    select full_name into v_customer_name from public.owners where id = v_owner_id;
  else
    select id, full_name
    into v_owner_id, v_customer_name
    from public.owners
    where member_code = 'MEM-WALKIN'
    limit 1;

    if v_owner_id is null then
      insert into public.owners (
        member_code,
        full_name,
        phone,
        member_tier,
        discount_percent,
        deposit_balance
      ) values (
        'MEM-WALKIN',
        'ลูกค้าทั่วไป (หน้าร้าน)',
        '000-000-0000',
        'standard',
        0,
        0
      )
      on conflict (member_code) do update
        set full_name = excluded.full_name
      returning id, full_name into v_owner_id, v_customer_name;
    end if;
  end if;

  v_inv_no := public.next_doc_no('POS', v_date_key, 3);

  insert into public.invoices (
    branch_id,
    invoice_no,
    visit_id,
    owner_id,
    subtotal,
    member_discount,
    extra_discount,
    vat_amount,
    grand_total,
    deposit_used,
    paid_amount,
    payment_method,
    payment_status,
    receipt_type,
    issued_by,
    payment_breakdown
  ) values (
    p_branch_id,
    v_inv_no,
    null,
    v_owner_id,
    round(coalesce(p_subtotal, 0), 2),
    round(coalesce(p_member_discount, 0), 2),
    round(coalesce(p_extra_discount, 0), 2),
    round(coalesce(p_vat_amount, 0), 2),
    round(coalesce(p_grand_total, 0), 2),
    0,
    round(coalesce(p_grand_total, 0), 2),
    p_payment_method,
    'paid',
    p_receipt_type,
    coalesce(nullif(trim(p_issued_by), ''), public.current_staff_name()),
    p_payment_breakdown
  )
  returning * into v_invoice;

  v_warnings := public._deduct_stock_fefo_internal('pos_invoice', v_invoice.id, p_items);

  return jsonb_build_object(
    'invoice', to_jsonb(v_invoice),
    'customer_name', v_customer_name,
    'warnings', to_jsonb(v_warnings)
  );
end;
$$;

grant execute on function public.checkout_pos_invoice_tx(
  uuid, uuid, text, numeric, numeric, numeric, numeric, numeric, text, text, text, jsonb, jsonb
) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. Atomic RPC: Void Invoice + Restore FEFO Stock & Deposit (Admin Only)
-- ----------------------------------------------------------------------------
create or replace function public.void_invoice_tx(
  p_invoice_id uuid,
  p_void_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invoices;
  v_reason text := trim(coalesce(p_void_reason, ''));
  v_ref_id uuid;
  v_already_returned int := 0;
  v_mv record;
  v_restore_qty numeric(12,2);
  v_restored_products int := 0;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนยกเลิกใบเสร็จ';
  end if;

  if not public.is_clinic_admin() then
    raise exception 'จำกัดสิทธิ์เฉพาะผู้บริหารคลินิก (Admin) เท่านั้นที่ยกเลิกใบเสร็จได้';
  end if;

  if v_reason = '' then
    raise exception 'กรุณาระบุเหตุผลการยกเลิกใบเสร็จทุกครั้งเพื่อใช้ตรวจสอบย้อนหลัง';
  end if;

  select *
  into v_inv
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'ไม่พบใบเสร็จที่ต้องการยกเลิก';
  end if;

  if v_inv.payment_status = 'void' then
    raise exception 'ใบเสร็จ % ถูกยกเลิกไปแล้ว', v_inv.invoice_no;
  end if;

  update public.invoices
  set payment_status = 'void',
      void_reason = v_reason
  where id = v_inv.id
  returning * into v_inv;

  v_ref_id := coalesce(v_inv.visit_id, v_inv.id);

  -- Restore FEFO stock movements atomically (idempotent check)
  select count(*)
  into v_already_returned
  from public.stock_movements
  where ref_id = v_ref_id
    and movement_type = 'return';

  if v_already_returned = 0 then
    for v_mv in
      select id, product_id, batch_id, qty_change
      from public.stock_movements
      where ref_id = v_ref_id
        and movement_type = 'out_visit'
    loop
      v_restore_qty := round(abs(coalesce(v_mv.qty_change, 0)), 2);
      if v_restore_qty <= 0 then
        continue;
      end if;

      if v_mv.batch_id is not null then
        update public.product_batches
        set qty_remaining = round(coalesce(qty_remaining, 0) + v_restore_qty, 2)
        where id = v_mv.batch_id;
      end if;

      insert into public.stock_movements (
        product_id,
        batch_id,
        movement_type,
        qty_change,
        ref_type,
        ref_id,
        note
      ) values (
        v_mv.product_id,
        v_mv.batch_id,
        'return',
        v_restore_qty,
        'void_invoice',
        v_ref_id,
        'คืนสต็อกอัตโนมัติจากการยกเลิกบิล ' || v_inv.invoice_no
      );

      update public.products
      set stock_qty = round(coalesce(stock_qty, 0) + v_restore_qty, 2),
          updated_at = now()
      where id = v_mv.product_id
        and is_track_stock = true;

      v_restored_products := v_restored_products + 1;
    end loop;
  end if;

  -- Refund customer deposit if used
  if coalesce(v_inv.deposit_used, 0) > 0 and v_inv.owner_id is not null then
    update public.owners
    set deposit_balance = round(coalesce(deposit_balance, 0) + v_inv.deposit_used, 2),
        updated_at = now()
    where id = v_inv.owner_id;

    insert into public.owner_deposits (
      owner_id,
      amount,
      transaction_type,
      ref_invoice_id,
      payment_method,
      note
    ) values (
      v_inv.owner_id,
      v_inv.deposit_used,
      'deposit_in',
      v_inv.id,
      v_inv.payment_method,
      'คืนเงินมัดจำจากการยกเลิกบิล ' || v_inv.invoice_no
    );
  end if;

  return jsonb_build_object(
    'invoice', to_jsonb(v_inv),
    'restored_count', v_restored_products
  );
end;
$$;

grant execute on function public.void_invoice_tx(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 8. Anti-Fraud Database Triggers (Immutable Audit Trail & Column Guards)
-- ----------------------------------------------------------------------------
create or replace function public.trg_protect_product_cost_and_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow server/service_role operations when auth.uid() is null in SQL editor
  if auth.uid() is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    if not public.is_clinic_admin() then
      raise exception 'เฉพาะผู้บริหารคลินิก (Admin) เท่านั้นที่ลบรายการสินค้า/ยาในคลังได้';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.cost_price is distinct from old.cost_price and not public.is_clinic_admin() then
      raise exception 'เฉพาะผู้บริหารคลินิก (Admin) เท่านั้นที่แก้ไขราคาทุนสินค้าได้';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_products_admin_guard on public.products;
create trigger trg_products_admin_guard
  before update or delete on public.products
  for each row
  execute function public.trg_protect_product_cost_and_delete();

create or replace function public.trg_protect_invoices()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'ไม่อนุญาตให้ลบประวัติใบเสร็จออกจากระบบ (กรุณาใช้คำสั่งยกเลิกบิล Void แทนเพื่อความโปร่งใสทางบัญชี)';
  end if;

  if tg_op = 'UPDATE' and auth.uid() is not null then
    if not public.is_clinic_admin() then
      raise exception 'เฉพาะผู้บริหารคลินิก (Admin) เท่านั้นที่แก้ไขหรือยกเลิกใบเสร็จได้';
    end if;
    if new.payment_status = 'void' and coalesce(trim(new.void_reason), '') = '' then
      raise exception 'กรุณาระบุเหตุผลการยกเลิกใบเสร็จทุกครั้ง';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_invoices_anti_fraud on public.invoices;
create trigger trg_invoices_anti_fraud
  before update or delete on public.invoices
  for each row
  execute function public.trg_protect_invoices();

create or replace function public.trg_record_immutable_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_action text;
  v_entity_id text;
  v_branch_id uuid := null;
  v_details text := null;
  v_old jsonb := null;
  v_new jsonb := null;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old);
  end if;

  -- Extract branch_id if present
  if coalesce(v_new ->> 'branch_id', v_old ->> 'branch_id', '') <> '' then
    begin
      v_branch_id := coalesce(v_new ->> 'branch_id', v_old ->> 'branch_id')::uuid;
    exception when others then
      v_branch_id := null;
    end;
  end if;

  -- Filter only high-value anti-fraud events so audit_logs stays crisp and actionable
  if tg_table_name = 'invoices' then
    v_entity_id := coalesce(v_new ->> 'invoice_no', v_old ->> 'invoice_no', v_new ->> 'id');
    if tg_op = 'INSERT' then
      v_action := 'db_issue_invoice';
      v_details := format('ออกใบเสร็จ %s ยอดรับชำระ %s บาท (%s)', v_entity_id, coalesce(v_new ->> 'paid_amount', '0'), coalesce(v_new ->> 'payment_method', '-'));
    elsif tg_op = 'UPDATE' and (v_old ->> 'payment_status') is distinct from (v_new ->> 'payment_status') then
      v_action := 'db_void_invoice';
      v_details := format('เปลี่ยนสถานะบิล %s: %s -> %s (เหตุผล: %s)', v_entity_id, coalesce(v_old ->> 'payment_status', '-'), coalesce(v_new ->> 'payment_status', '-'), coalesce(v_new ->> 'void_reason', '-'));
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'products' then
    v_entity_id := coalesce(v_new ->> 'sku', v_old ->> 'sku', v_new ->> 'id');
    if tg_op = 'DELETE' then
      v_action := 'db_delete_product';
      v_details := format('ลบสินค้า %s (%s)', coalesce(v_old ->> 'name', '-'), v_entity_id);
    elsif tg_op = 'UPDATE' and (
      (v_old ->> 'cost_price') is distinct from (v_new ->> 'cost_price')
      or (v_old ->> 'sell_price') is distinct from (v_new ->> 'sell_price')
    ) then
      v_action := 'db_change_price';
      v_details := format(
        'ปรับราคา %s: ทุน %s->%s | ขาย %s->%s',
        coalesce(v_new ->> 'name', '-'),
        coalesce(v_old ->> 'cost_price', '0'),
        coalesce(v_new ->> 'cost_price', '0'),
        coalesce(v_old ->> 'sell_price', '0'),
        coalesce(v_new ->> 'sell_price', '0')
      );
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'stock_movements' then
    if tg_op = 'INSERT' and (v_new ->> 'movement_type') in ('adjust', 'expired') then
      v_action := 'db_stock_' || (v_new ->> 'movement_type');
      v_entity_id := coalesce(v_new ->> 'product_id', '-');
      v_details := format('ปรับยอดสต็อก (%s) จำนวน %s หมายเหตุ: %s', v_new ->> 'movement_type', coalesce(v_new ->> 'qty_change', '0'), coalesce(v_new ->> 'note', '-'));
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'owners' then
    if tg_op = 'UPDATE' and (v_old ->> 'discount_percent') is distinct from (v_new ->> 'discount_percent') then
      v_action := 'db_owner_discount_change';
      v_entity_id := coalesce(v_new ->> 'member_code', v_new ->> 'id');
      v_details := format('แก้ส่วนลดสมาชิก %s (%s): %s%% -> %s%%', coalesce(v_new ->> 'full_name', '-'), v_entity_id, coalesce(v_old ->> 'discount_percent', '0'), coalesce(v_new ->> 'discount_percent', '0'));
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'shift_closings' then
    if tg_op = 'INSERT' then
      v_action := 'db_shift_close';
      v_entity_id := coalesce(v_new ->> 'closing_date', '-');
      v_details := format('ปิดกะ %s เงินสดระบบ %s นับจริง %s ส่วนต่าง %s', coalesce(v_new ->> 'shift_name', '-'), coalesce(v_new ->> 'system_cash', '0'), coalesce(v_new ->> 'actual_cash', '0'), coalesce(v_new ->> 'cash_variance', '0'));
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'staff_profiles' then
    v_entity_id := coalesce(v_new ->> 'full_name', v_old ->> 'full_name');
    v_action := 'db_staff_' || lower(tg_op);
    v_details := format('%s บุคลากร %s (สิทธิ์: %s)', tg_op, coalesce(v_entity_id, '-'), coalesce(v_new ->> 'role', v_old ->> 'role', '-'));
  else
    return coalesce(new, old);
  end if;

  insert into public.audit_logs (
    branch_id,
    action,
    entity_type,
    entity_id,
    performed_by,
    role,
    details,
    auth_uid,
    source,
    old_data,
    new_data
  ) values (
    v_branch_id,
    v_action,
    tg_table_name,
    v_entity_id,
    public.current_staff_name(),
    public.current_staff_role(),
    v_details,
    auth.uid(),
    'db_trigger',
    v_old,
    v_new
  );

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_invoices on public.invoices;
create trigger trg_audit_invoices
  after insert or update on public.invoices
  for each row execute function public.trg_record_immutable_audit();

drop trigger if exists trg_audit_products on public.products;
create trigger trg_audit_products
  after update or delete on public.products
  for each row execute function public.trg_record_immutable_audit();

drop trigger if exists trg_audit_stock_movements on public.stock_movements;
create trigger trg_audit_stock_movements
  after insert on public.stock_movements
  for each row execute function public.trg_record_immutable_audit();

drop trigger if exists trg_audit_owners on public.owners;
create trigger trg_audit_owners
  after update on public.owners
  for each row execute function public.trg_record_immutable_audit();

drop trigger if exists trg_audit_shift_closings on public.shift_closings;
create trigger trg_audit_shift_closings
  after insert on public.shift_closings
  for each row execute function public.trg_record_immutable_audit();

drop trigger if exists trg_audit_staff_profiles on public.staff_profiles;
create trigger trg_audit_staff_profiles
  after insert or update or delete on public.staff_profiles
  for each row execute function public.trg_record_immutable_audit();

create or replace function public.trg_immutable_audit_logs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'ไม่อนุญาตให้แก้ไขหรือลบประวัติตรวจสอบ (Audit Logs) เพื่อป้องกันการทุจริต';
end;
$$;

drop trigger if exists trg_lock_audit_logs on public.audit_logs;
create trigger trg_lock_audit_logs
  before update or delete on public.audit_logs
  for each row execute function public.trg_immutable_audit_logs();

-- ----------------------------------------------------------------------------
-- 9. Fine-Grained Row Level Security (RBAC Policies replacing blind auth_full_access)
-- ----------------------------------------------------------------------------
-- 9.1 Admin-only configuration tables (Read: all staff, Write: Admin only)
do $$
declare
  admin_tbl text;
  admin_tables text[] := array[
    'branches',
    'clinic_settings',
    'staff_profiles',
    'staff_commission_rules'
  ];
begin
  foreach admin_tbl in array admin_tables loop
    execute format('alter table public.%I enable row level security;', admin_tbl);
    execute format('drop policy if exists "auth_full_access" on public.%I;', admin_tbl);
    execute format('drop policy if exists "rbac_staff_read" on public.%I;', admin_tbl);
    execute format('drop policy if exists "rbac_admin_write" on public.%I;', admin_tbl);

    execute format(
      'create policy "rbac_staff_read" on public.%I for select to authenticated using (true);',
      admin_tbl
    );
    execute format(
      'create policy "rbac_admin_write" on public.%I for all to authenticated using (public.is_clinic_admin()) with check (public.is_clinic_admin());',
      admin_tbl
    );
  end loop;
end $$;

-- 9.2 Audit Logs: Admin can SELECT, Authenticated can INSERT app notes, NOBODY can UPDATE/DELETE
alter table public.audit_logs enable row level security;
drop policy if exists "auth_full_access" on public.audit_logs;
drop policy if exists "rbac_audit_admin_read" on public.audit_logs;
drop policy if exists "rbac_audit_insert_only" on public.audit_logs;

create policy "rbac_audit_admin_read"
  on public.audit_logs
  for select
  to authenticated
  using (public.is_clinic_admin());

create policy "rbac_audit_insert_only"
  on public.audit_logs
  for insert
  to authenticated
  with check (
    coalesce(source, 'app') = 'app'
    and public.current_staff_role() in ('admin', 'vet', 'reception', 'groomer')
  );

-- 9.3 Invoices & Financial Tables: Groomer blocked from issuing/editing finance; Void/Update Admin-only
alter table public.invoices enable row level security;
drop policy if exists "auth_full_access" on public.invoices;
drop policy if exists "rbac_invoices_read" on public.invoices;
drop policy if exists "rbac_invoices_insert" on public.invoices;
drop policy if exists "rbac_invoices_admin_update" on public.invoices;

create policy "rbac_invoices_read"
  on public.invoices
  for select
  to authenticated
  using (public.current_staff_role() in ('admin', 'reception', 'vet'));

create policy "rbac_invoices_insert"
  on public.invoices
  for insert
  to authenticated
  with check (public.current_staff_role() in ('admin', 'reception'));

create policy "rbac_invoices_admin_update"
  on public.invoices
  for update
  to authenticated
  using (public.is_clinic_admin())
  with check (public.is_clinic_admin());

-- 9.4 Shift Closings & Accounting Tax Tables (Admin & Reception only)
do $$
declare
  fin_tbl text;
  fin_tables text[] := array[
    'shift_closings',
    'daily_expenses',
    'owner_deposits',
    'tax_credit_notes',
    'purchase_tax_records',
    'wht_certificates'
  ];
begin
  foreach fin_tbl in array fin_tables loop
    execute format('alter table public.%I enable row level security;', fin_tbl);
    execute format('drop policy if exists "auth_full_access" on public.%I;', fin_tbl);
    execute format('drop policy if exists "rbac_finance_access" on public.%I;', fin_tbl);

    execute format(
      'create policy "rbac_finance_access" on public.%I for all to authenticated using (public.current_staff_role() in (''admin'', ''reception'')) with check (public.current_staff_role() in (''admin'', ''reception''));',
      fin_tbl
    );
  end loop;
end $$;

-- 9.5 Doc Sequences (locked to RPC / security definer only)
alter table public.doc_sequences enable row level security;
drop policy if exists "rbac_doc_seq_read" on public.doc_sequences;
create policy "rbac_doc_seq_read"
  on public.doc_sequences
  for select
  to authenticated
  using (public.is_clinic_admin());
