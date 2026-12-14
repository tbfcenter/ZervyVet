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
      const patch = this.payload as Record<string, unknown>;
      const updated: Record<string, unknown>[] = [];
      for (let i = 0; i < rows.length; i++) {
        if (this.filters.every((fn) => fn(rows[i]))) {
          rows[i] = { ...rows[i], ...patch };
          updated.push(enrichRow(db, this.table, rows[i], this.selectCols));
        }
      }
      saveDb();
      if (this.singleMode !== "none") {
        return { data: updated[0] ?? null, error: null, count: updated.length };
      }
      return { data: updated, error: null, count: updated.length };
    }

    if (this.mode === "delete") {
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

    if (this.limitCount !== null) {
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

export function createDemoSupabaseClient(): SupabaseClient {
  const client = {
    from(table: string) {
      return new DemoQueryBuilder(table);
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
