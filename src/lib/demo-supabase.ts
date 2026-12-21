import type { SupabaseClient } from "@supabase/supabase-js";
import { createInitialDemoDb } from "./demo-seed";

const STORAGE_KEY = "vetclinic_demo_db_v4";
const MODE_KEY = "vetclinic_demo_mode_enabled";

let memoryDb: Record<string, Record<string, unknown>[]> | null = null;

export function isDemoModeEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const saved = window.localStorage.getItem(MODE_KEY);
  return saved === null ? true : saved === "true";
}

export function setDemoModeEnabled(enabled: boolean): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(MODE_KEY, enabled ? "true" : "false");
  }
}

export function resetDemoDatabase(): void {
  memoryDb = createInitialDemoDb();
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryDb));
  }
}

function getDb(): Record<string, Record<string, unknown>[]> {
  if (memoryDb) return memoryDb;
  if (typeof window !== "undefined") {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        memoryDb = JSON.parse(raw) as Record<string, Record<string, unknown>[]>;
        return memoryDb;
      } catch {
        // fall through to fresh seed
      }
    }
  }
  memoryDb = createInitialDemoDb();
  saveDb();
  return memoryDb;
}

function saveDb(): void {
  if (typeof window !== "undefined" && memoryDb) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryDb));
    } catch {
      // ignore quota errors
    }
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function enrichRow(
  db: Record<string, Record<string, unknown>[]>,
  table: string,
  row: Record<string, unknown>,
  selectStr: string
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };

  // Handle "alias:fk_col (...)" many-to-one relations
  const relRegex = /(\w+)\s*:\s*(\w+)\s*\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = relRegex.exec(selectStr)) !== null) {
    const [, alias, fkCol] = match;
    const fkVal = row[fkCol];
    const targetTable = alias;
    const targetRows = db[targetTable] ?? [];
    out[alias] = fkVal ? (targetRows.find((r) => r.id === fkVal) ?? null) : null;
  }

  // Handle one-to-many child table "purchase_order_items (*)"
  if (table === "purchase_orders" && selectStr.includes("purchase_order_items")) {
    out.purchase_order_items = (db.purchase_order_items ?? []).filter(
      (it) => it.po_id === row.id
    );
  }

  return out;
}

type FilterFn = (row: Record<string, unknown>) => boolean;

class DemoQueryBuilder {
  private table: string;
  private mode: "select" | "insert" | "update" | "delete" = "select";
  private selectCols = "*";
  private selectOpts?: { count?: "exact"; head?: boolean };
  private payload: unknown = null;
  private filters: FilterFn[] = [];
  private orders: Array<{ col: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private rangeBounds: [number, number] | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(table: string) {
    this.table = table;
  }

  select(cols = "*", opts?: { count?: "exact"; head?: boolean }) {
    this.selectCols = cols;
    this.selectOpts = opts;
    return this;
  }

  insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
    this.mode = "insert";
    this.payload = payload;
    return this;
  }

  update(payload: Record<string, unknown>) {
    this.mode = "update";
    this.payload = payload;
    return this;
  }

  delete() {
    this.mode = "delete";
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  neq(col: string, val: unknown) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }

  in(col: string, vals: unknown[]) {
    const set = new Set(vals);
    this.filters.push((r) => set.has(r[col]));
    return this;
  }

  or(expr: string) {
    const clauses = expr.split(",").map((c) => c.trim()).filter(Boolean);
    this.filters.push((r) =>
      clauses.some((clause) => {
        const ilikeMatch = clause.match(/^([^.]+)\.ilike\.(.+)$/i);
        if (ilikeMatch) {
          const [, col, rawPat] = ilikeMatch;
          const needle = rawPat.replace(/%/g, "").toLowerCase();
          return String(r[col] ?? "").toLowerCase().includes(needle);
        }
        const eqMatch = clause.match(/^([^.]+)\.eq\.(.+)$/i);
        if (eqMatch) {
          const [, col, val] = eqMatch;
          return String(r[col] ?? "") === val;
        }
        const inMatch = clause.match(/^([^.]+)\.in\.\((.+)\)$/i);
        if (inMatch) {
          const [, col, listStr] = inMatch;
          const allowed = new Set(listStr.split(",").map((s) => s.trim()));
          return allowed.has(String(r[col] ?? ""));
        }
        return false;
      })
    );
    return this;
  }

  gt(col: string, val: unknown) {
    this.filters.push((r) => Number(r[col] ?? 0) > Number(val));
    return this;
  }

  gte(col: string, val: unknown) {
    this.filters.push((r) => String(r[col] ?? "") >= String(val));
    return this;
  }

  lt(col: string, val: unknown) {
    this.filters.push((r) => String(r[col] ?? "") < String(val));
    return this;
  }

  lte(col: string, val: unknown) {
    this.filters.push((r) => String(r[col] ?? "") <= String(val));
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, ascending: opts?.ascending ?? true });
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeBounds = [from, to];
    return this;
  }

  single() {
    this.singleMode = "single";
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybeSingle";
    return this;
  }

  private execute() {
    const db = getDb();
    if (!db[this.table]) db[this.table] = [];
    const rows = db[this.table];
    const now = new Date().toISOString();

    if (this.mode === "insert") {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = items.map((item) => {
        const rec: Record<string, unknown> = {
          id: makeId(this.table.slice(0, 3)),
          created_at: now,
          updated_at: now,
          ...(this.table === "pets"
            ? {
                passport_token: (() => {
                  const arr = new Uint8Array(8);
                  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
                    crypto.getRandomValues(arr);
                  } else {
                    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
                  }
                  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
                })(),
              }
            : {}),
          ...(this.table === "invoices" ? { issued_at: now } : {}),
          ...(this.table === "ipd_admissions" ? { admitted_at: now } : {}),
          ...(this.table === "ipd_care_logs" ? { log_time: now } : {}),
          ...(this.table === "lab_results" ? { performed_at: now } : {}),
          ...(this.table === "consent_forms" ? { signed_at: now } : {}),
          ...(this.table === "boarding_stays" ? { check_in_at: now } : {}),
          ...(item as Record<string, unknown>),
        };
        rows.push(rec);
        return enrichRow(db, this.table, rec, this.selectCols);
      });
      saveDb();

      if (this.singleMode !== "none") {
        return { data: inserted[0] ?? null, error: null, count: inserted.length };
      }
      return { data: inserted, error: null, count: inserted.length };
    }

    if (this.mode === "update") {
      if (this.table === "audit_logs") {
        return {
          data: null,
          error: { message: "ไม่อนุญาตให้แก้ไขประวัติตรวจสอบ (Audit Logs)" },
          count: 0,
        };
      }
      const patch = this.payload as Record<string, unknown>;
      const updated: Record<string, unknown>[] = [];
      for (let i = 0; i < rows.length; i++) {
        if (this.filters.every((fn) => fn(rows[i]))) {
          const oldCopy = { ...rows[i] };
          rows[i] = { ...rows[i], ...patch };
          updated.push(enrichRow(db, this.table, rows[i], this.selectCols));
          if (
            this.table === "invoices" &&
            oldCopy.payment_status !== rows[i].payment_status
          ) {
            if (!db.audit_logs) db.audit_logs = [];
            db.audit_logs.push({
              id: makeId("aud"),
              branch_id: rows[i].branch_id ?? null,
              action: "db_void_invoice",
              entity_type: "invoices",
              entity_id: String(rows[i].invoice_no ?? rows[i].id),
              performed_by: "ระบบฐานข้อมูลอัตโนมัติ (Trigger)",
              role: "admin",
              details: `เปลี่ยนสถานะบิล ${rows[i].invoice_no}: ${oldCopy.payment_status} -> ${rows[i].payment_status} (เหตุผล: ${rows[i].void_reason ?? "-"})`,
              source: "db_trigger",
              old_data: oldCopy,
              new_data: { ...rows[i] },
              created_at: now,
            });
          }
        }
      }
      saveDb();
      if (this.singleMode !== "none") {
        return { data: updated[0] ?? null, error: null, count: updated.length };
      }
      return { data: updated, error: null, count: updated.length };
    }

    if (this.mode === "delete") {
      if (this.table === "audit_logs" || this.table === "invoices") {
        return {
          data: null,
          error: {
            message:
              this.table === "audit_logs"
                ? "ไม่อนุญาตให้ลบประวัติตรวจสอบ (Audit Logs)"
                : "ไม่อนุญาตให้ลบประวัติใบเสร็จออกจากระบบ (กรุณาใช้คำสั่งยกเลิกบิล Void แทน)",
          },
          count: 0,
        };
      }
      const kept: Record<string, unknown>[] = [];
      let removed = 0;
      for (const r of rows) {
        if (this.filters.every((fn) => fn(r))) {
          removed++;
        } else {
          kept.push(r);
        }
      }
      db[this.table] = kept;
      saveDb();
      return { data: null, error: null, count: removed };
    }

    // SELECT
    let matched = rows.filter((r) => this.filters.every((fn) => fn(r)));
    const totalCount = matched.length;

    if (this.orders.length > 0) {
      matched = [...matched].sort((a, b) => {
        for (const o of this.orders) {
          const av = a[o.col];
          const bv = b[o.col];
          if (av === bv) continue;
          const cmp =
            typeof av === "number" && typeof bv === "number"
              ? av - bv
              : String(av ?? "").localeCompare(String(bv ?? ""));
          return o.ascending ? cmp : -cmp;
        }
        return 0;
      });
    }

    if (this.rangeBounds !== null) {
      matched = matched.slice(this.rangeBounds[0], this.rangeBounds[1] + 1);
    } else if (this.limitCount !== null) {
      matched = matched.slice(0, this.limitCount);
    }

    if (this.selectOpts?.head) {
      return { data: null, error: null, count: totalCount };
    }

    const enriched = matched.map((r) =>
      enrichRow(db, this.table, r, this.selectCols)
    );

    if (this.singleMode === "single" || this.singleMode === "maybeSingle") {
      return { data: enriched[0] ?? null, error: null, count: totalCount };
    }

    return { data: enriched, error: null, count: totalCount };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ) {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

const uploadedBlobUrls = new Map<string, string>();

function computeDemoNextDocNo(
  db: Record<string, Record<string, unknown>[]>,
  prefix: string,
  dateKey: string | null,
  pad: number
): string {
  const cleanPrefix = prefix.trim().toUpperCase();
  const cleanDate = dateKey ? dateKey.trim() : "";
  const seqKey = cleanDate ? `${cleanPrefix}-${cleanDate}` : cleanPrefix;
  if (!db.doc_sequences) db.doc_sequences = [];

  let seqRow = db.doc_sequences.find((r) => r.seq_key === seqKey);
  if (!seqRow) {
    const regex = cleanDate
      ? new RegExp(`^${cleanPrefix}-${cleanDate}-(\\d+)$`)
      : new RegExp(`^${cleanPrefix}-(\\d+)$`);

    const scanMax = (table: string, col: string) => {
      let max = 0;
      for (const r of db[table] ?? []) {
        const m = String(r[col] ?? "").match(regex);
        if (m) {
          const n = Number(m[1]);
          if (n > max) max = n;
        }
      }
      return max;
    };

    let seed = 0;
    if (cleanPrefix === "VN") seed = scanMax("visits", "visit_no");
    else if (cleanPrefix === "INV" || cleanPrefix === "POS")
      seed = scanMax("invoices", "invoice_no");
    else if (cleanPrefix === "MEM") seed = scanMax("owners", "member_code");
    else if (cleanPrefix === "HN") seed = scanMax("pets", "hn_code");
    else if (cleanPrefix === "EST")
      seed = scanMax("treatment_estimates", "estimate_no");
    else if (cleanPrefix === "PO") seed = scanMax("purchase_orders", "po_no");
    else if (cleanPrefix === "CN") seed = scanMax("tax_credit_notes", "cn_no");
    else if (cleanPrefix === "WHT")
      seed = scanMax("wht_certificates", "cert_no");

    seqRow = {
      seq_key: seqKey,
      last_val: seed,
      updated_at: new Date().toISOString(),
    };
    db.doc_sequences.push(seqRow);
  }

  const nextVal = Number(seqRow.last_val ?? 0) + 1;
  seqRow.last_val = nextVal;
  seqRow.updated_at = new Date().toISOString();
  saveDb();

  const numStr = String(nextVal).padStart(Math.max(1, pad), "0");
  return cleanDate ? `${cleanPrefix}-${cleanDate}-${numStr}` : `${cleanPrefix}-${numStr}`;
}

export function createDemoSupabaseClient(): SupabaseClient {
  const client = {
    from(table: string) {
      return new DemoQueryBuilder(table);
    },
    async rpc(fnName: string, args?: Record<string, unknown>) {
      const db = getDb();
      if (fnName === "next_doc_no") {
        const prefix = String(args?.p_prefix ?? "DOC");
        const dateKey = args?.p_date_key ? String(args.p_date_key) : null;
        const pad = Number(args?.p_pad ?? 3);
        return {
          data: computeDemoNextDocNo(db, prefix, dateKey, pad),
          error: null,
        };
      }
      if (fnName === "get_pet_passport") {
        const hn = String(args?.p_hn_code ?? "");
        const token = args?.p_token ? String(args.p_token).trim() : "";
        const pet = (db.pets ?? []).find((p) => p.hn_code === hn);
        if (!pet) return { data: null, error: null };
        if (pet.passport_token && token && token !== String(pet.passport_token)) {
          return { data: { error: "invalid_token" }, error: null };
        }
        const owner = (db.owners ?? []).find((o) => o.id === pet.owner_id);
        const vaccines = (db.vaccine_records ?? []).filter(
          (v) => v.pet_id === pet.id
        );
        const visitIds = new Set(
          vaccines.map((v) => v.visit_id).filter(Boolean).map(String)
        );
        const attachments = (db.visit_attachments ?? []).filter((att) => {
          const cap = String(att.caption ?? "");
          return (
            visitIds.has(String(att.visit_id ?? "")) &&
            (cap.startsWith("สติ๊กเกอร์วัคซีน") || cap.startsWith("ลายเซ็นสัตวแพทย์"))
          );
        });
        const todayIso = new Date().toISOString().slice(0, 10);
        const appointments =
          pet.status === "deceased"
            ? []
            : (db.appointments ?? []).filter(
                (a) =>
                  a.pet_id === pet.id &&
                  String(a.appointment_date ?? "") >= todayIso &&
                  a.status !== "cancelled"
              );
        const weights = (db.visits ?? [])
          .filter((v) => v.pet_id === pet.id && v.weight_kg != null && Number(v.weight_kg) > 0)
          .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
          .slice(0, 12)
          .map((v) => ({
            weight_kg: Number(v.weight_kg),
            recorded_at: String(v.created_at ?? ""),
          }));
        return {
          data: {
            pet: {
              ...pet,
              owners: { full_name: owner?.full_name ?? "-", phone: "" },
            },
            vaccines,
            appointments,
            attachments,
            weights,
          },
          error: null,
        };
      }
      if (fnName === "get_queue_tv_board") {
        const branchId = args?.p_branch_id ? String(args.p_branch_id) : null;
        const clinicRow = (db.clinic_settings ?? [])[0] ?? {};
        const petsById = new Map((db.pets ?? []).map((p) => [String(p.id), p]));
        const ownersById = new Map(
          (db.owners ?? []).map((o) => [String(o.id), o])
        );
        const firstNameLabel = (ownerId: unknown) => {
          const raw = String(ownersById.get(String(ownerId))?.full_name ?? "").trim();
          if (!raw) return "";
          const first = raw.split(/\s+/)[0];
          return first.startsWith("คุณ") ? first : `คุณ${first}`;
        };

        const opd = (db.visits ?? [])
          .filter((v) => {
            if (branchId && v.branch_id !== branchId) return false;
            return ["waiting", "in_progress", "ready_for_payment"].includes(
              String(v.status ?? "")
            );
          })
          .map((v) => {
            const p = petsById.get(String(v.pet_id));
            return {
              id: v.id,
              queue_no: v.visit_no,
              pet_name: p?.name ?? "-",
              species: p?.species ?? "dog",
              owner_label: firstNameLabel(v.owner_id),
              visit_type: v.visit_type,
              status: v.status,
              vet_name: v.vet_name ?? null,
              updated_at: v.updated_at ?? v.created_at,
            };
          });

        const grooming = (db.grooming_orders ?? [])
          .filter((g) => {
            if (branchId && g.branch_id !== branchId) return false;
            return ["waiting", "bathing", "drying", "ready"].includes(
              String(g.status ?? "")
            );
          })
          .map((g) => {
            const p = petsById.get(String(g.pet_id));
            return {
              id: g.id,
              queue_no: g.queue_no,
              pet_name: p?.name ?? "-",
              species: p?.species ?? "dog",
              owner_label: firstNameLabel(g.owner_id),
              status: g.status,
              groomer_name: g.groomer_name ?? null,
              created_at: g.created_at,
            };
          });

        return {
          data: {
            clinic: {
              clinic_name: clinicRow.clinic_name ?? "Zervy Vet",
              logo_url: clinicRow.logo_url ?? null,
              phone: clinicRow.phone ?? null,
            },
            opd,
            grooming,
            server_time: new Date().toISOString(),
          },
          error: null,
        };
      }
      if (fnName === "redeem_pet_package_tx") {
        const walletId = String(args?.p_wallet_id ?? "");
        const useQty = Math.max(1, Number(args?.p_credits_to_use ?? 1));
        const wallets = db.pet_package_wallets ?? [];
        const wallet = wallets.find((w) => String(w.id) === walletId);
        if (!wallet) {
          return { data: null, error: { message: "ไม่พบข้อมูลคอร์ส/แพ็กเกจนี้" } };
        }
        const rem = Number(wallet.remaining_credits ?? 0);
        if (rem < useQty) {
          return {
            data: null,
            error: { message: `สิทธิ์คงเหลือไม่เพียงพอ (คงเหลือ ${rem} ครั้ง)` },
          };
        }
        const next = rem - useQty;
        wallet.remaining_credits = next;
        wallet.status = next === 0 ? "exhausted" : "active";
        wallet.updated_at = new Date().toISOString();
        if (!db.package_usage_logs) db.package_usage_logs = [];
        const usage = {
          id: makeId("pkguse"),
          wallet_id: wallet.id,
          pet_id: args?.p_pet_id ?? wallet.pet_id ?? null,
          visit_id: args?.p_visit_id ?? null,
          credits_used: useQty,
          balance_after: next,
          note: args?.p_note ?? null,
          used_by: args?.p_used_by ?? "พนักงานคลินิก",
          used_at: new Date().toISOString(),
        };
        db.package_usage_logs.push(usage);
        saveDb();
        return { data: { wallet, usage }, error: null };
      }
      return {
        data: null,
        error: { message: `could not find the function public.${fnName}` },
      };
    },
    auth: {
      async getSession() {
        return {
          data: {
            session: {
              user: { id: "demo-user", email: "demo@vetclinic.local" },
            },
          },
          error: null,
        };
      },
      onAuthStateChange() {
        return {
          data: {
            subscription: {
              unsubscribe() {
                // noop
              },
            },
          },
        };
      },
      async signInWithPassword() {
        return { data: { user: { id: "demo-user" } }, error: null };
      },
      async resetPasswordForEmail() {
        return { data: {}, error: null };
      },
      async signOut() {
        return { error: null };
      },
    },
    channel() {
      const ch = {
        on() {
          return ch;
        },
        subscribe() {
          return ch;
        },
      };
      return ch;
    },
    async removeChannel() {
      return "ok";
    },
    storage: {
      from() {
        return {
          async upload(path: string, file: File) {
            if (typeof window !== "undefined") {
              uploadedBlobUrls.set(path, URL.createObjectURL(file));
            }
            return { data: { path }, error: null };
          },
          getPublicUrl(path: string) {
            return {
              data: {
                publicUrl: uploadedBlobUrls.get(path) ?? "",
              },
            };
          },
        };
      },
    },
  };

  return client as unknown as SupabaseClient;
}
