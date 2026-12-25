import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createInitialDemoDb } from "@/lib/demo-seed";

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Safety-guarded reset endpoint for a DEDICATED Supabase Demo project (e.g. 03:00 AM cron).
 * NEVER enable ALLOW_DEMO_DB_RESET=true on a production clinic database.
 * Requires:
 *  - ALLOW_DEMO_DB_RESET=true
 *  - Authorization: Bearer <DEMO_RESET_SECRET or CRON_SECRET>
 *  - SUPABASE_SERVICE_ROLE_KEY + NEXT_PUBLIC_SUPABASE_URL
 */
const RESET_DELETE_ORDER = [
  "pos_parked_bills",
  "notification_logs",
  "consent_forms",
  "lab_results",
  "ipd_care_logs",
  "ipd_admissions",
  "grooming_orders",
  "boarding_stays",
  "online_bookings",
  "appointments",
  "vaccine_records",
  "wht_certificates",
  "tax_credit_notes",
  "purchase_tax_records",
  "daily_expenses",
  "invoices",
  "visit_items",
  "visit_attachments",
  "visits",
  "stock_movements",
  "product_batches",
  "purchase_order_items",
  "purchase_orders",
  "pets",
  "owners",
];

export async function POST(req: NextRequest) {
  if (process.env.ALLOW_DEMO_DB_RESET !== "true") {
    return NextResponse.json(
      { error: "Demo DB reset is disabled on this environment." },
      { status: 403 }
    );
  }

  const secret = process.env.DEMO_RESET_SECRET || process.env.CRON_SECRET || "";
  const provided = (req.headers.get("authorization") || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (!secret || !provided || !constantTimeEqual(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !serviceKey || url.includes("your-project-id")) {
    return NextResponse.json(
      { error: "Missing Supabase server credentials." },
      { status: 500 }
    );
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const cleared: string[] = [];
  const errors: string[] = [];

  for (const table of RESET_DELETE_ORDER) {
    const { error } = await admin
      .from(table)
      .delete()
      .not("id", "is", null);
    if (error) {
      // Ignore missing optional tables on older demo DBs
      if (!error.message.includes("does not exist")) {
        errors.push(`${table}: ${error.message}`);
      }
    } else {
      cleared.push(table);
    }
  }

  const seed = createInitialDemoDb();
  return NextResponse.json({
    ok: errors.length === 0,
    clearedTables: cleared.length,
    seedTablesAvailable: Object.keys(seed).length,
    note: "รัน supabase/demo_full_seed.sql ต่อจากขั้นตอนล้างข้อมูลเพื่อเติมข้อมูลสาธิตชุดมาตรฐานใน Supabase Demo Project",
    errors,
  });
}
