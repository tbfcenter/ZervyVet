"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Database,
  Download,
  Filter,
  Lock,
  Package,
  Printer,
  RefreshCw,
  Search,
  Stethoscope,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { buildKhorYorSummary, exportKhorYorExcel } from "@/lib/khoryor-export";
import { ROLE_LABEL, useClinic } from "@/contexts/clinic-context";
import { MEMBER_TIER_TH } from "@/lib/labels";
import { formatCurrencyTHB, formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type {
  Appointment,
  DailyExpense,
  GroomingOrder,
  Invoice,
  LabResult,
  Owner,
  Pet,
  Product,
  ProductBatch,
  PurchaseOrder,
  StaffCommissionRule,
  StockMovement,
  VaccineRecord,
  Visit,
  VisitItem,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type CategoryKey = "finance" | "clinical" | "inventory" | "clients";

type ReportId =
  | "pnl"
  | "daily_trend"
  | "branch_compare"
  | "rev_category"
  | "payment_recon"
  | "discount_void"
  | "commission"
  | "top_diag"
  | "visit_appt"
  | "vaccine_recall"
  | "dispense_lab"
  | "inv_valuation"
  | "inv_expiring"
  | "inv_movements"
  | "inv_khoryor"
  | "client_ltv"
  | "client_deposit";

interface ReportDef {
  id: ReportId;
  category: CategoryKey;
  title: string;
  adminOnly?: boolean;
}

const CATEGORIES: Array<{
  key: CategoryKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "finance", label: "การเงิน", icon: BarChart3 },
  { key: "clinical", label: "คลินิก", icon: Stethoscope },
  { key: "inventory", label: "คลังยา", icon: Package },
  { key: "clients", label: "ลูกค้า", icon: Users },
];

const REPORT_CATALOG: ReportDef[] = [
  { id: "pnl", category: "finance", title: "กำไร-ขาดทุน", adminOnly: true },
  { id: "daily_trend", category: "finance", title: "แนวโน้มรายวัน & เติบโต", adminOnly: true },
  { id: "branch_compare", category: "finance", title: "เปรียบเทียบรายสาขา", adminOnly: true },
  { id: "rev_category", category: "finance", title: "แยกหมวดรายได้", adminOnly: true },
  { id: "payment_recon", category: "finance", title: "แยกวิธีชำระเงิน" },
  { id: "discount_void", category: "finance", title: "ส่วนลด / ภาษี / ยกเลิกบิล", adminOnly: true },
  { id: "commission", category: "finance", title: "ค่ามือแพทย์-ช่าง" },

  { id: "top_diag", category: "clinical", title: "โรคยอดฮิต Top 10" },
  { id: "visit_appt", category: "clinical", title: "เคส & นัดหมาย" },
  { id: "vaccine_recall", category: "clinical", title: "วัคซีนครบกำหนด" },
  { id: "dispense_lab", category: "clinical", title: "จ่ายยา & ผล Lab" },

  { id: "inv_movements", category: "inventory", title: "เคลื่อนไหวสต็อก / ของติดลบ" },
  { id: "inv_khoryor", category: "inventory", title: "บัญชี ข.ย. (อย./ปศุสัตว์)" },
  { id: "inv_valuation", category: "inventory", title: "มูลค่าสต็อก (ทุน-ขาย)", adminOnly: true },
  { id: "inv_expiring", category: "inventory", title: "ใกล้หมดอายุ" },

  { id: "client_ltv", category: "clients", title: "ลูกค้าใช้จ่ายสูงสุด" },
  { id: "client_deposit", category: "clients", title: "สมาชิก & เงินมัดจำ" },
];

const CATEGORY_LABEL: Record<string, string> = {
  medicine: "ยา",
  vaccine: "วัคซีน",
  supply: "เวชภัณฑ์",
  service: "บริการตรวจ/ผ่าตัด",
  food: "อาหาร",
  grooming: "อาบน้ำ-ตัดขน",
  boarding: "ฝากเลี้ยง",
};

const PAY_LABEL: Record<string, string> = {
  cash: "เงินสด",
  transfer: "โอน / PromptPay",
  credit_card: "บัตรเครดิต",
  mixed: "ชำระผสม",
};

const MOVEMENT_LABEL: Record<string, string> = {
  in: "รับเข้า",
  out_visit: "จ่ายออกเคส",
  adjust: "ปรับยอดนับสต็อก",
  return: "คืนสินค้า",
  expired: "ตัดหมดอายุ",
};

function downloadCsvUtf8Bom(filename: string, headers: string[], rows: string[][]) {
  const escape = (cell: string) => `"${String(cell ?? "").replace(/"/g, '""')}"`;
  const csv = [
    headers.map(escape).join(","),
    ...rows.map((r) => r.map(escape).join(",")),
  ].join("\r\n");

  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsView() {
  const configured = isSupabaseConfigured();
  const { settings, canSeeCostAndProfit, staffList, commissionRules, branches, activeBranchId } = useClinic();

  const [activeCategory, setActiveCategory] = useState<CategoryKey>(
    canSeeCostAndProfit ? "finance" : "clinical"
  );
  const [activeReport, setActiveReport] = useState<ReportId>(
    canSeeCostAndProfit ? "pnl" : "top_diag"
  );

  const [preset, setPreset] = useState<"today" | "7d" | "month" | "year" | "custom">("month");
  const [startDate, setStartDate] = useState(() => {
    const today = getBangkokTodayIso();
    return `${today.slice(0, 7)}-01`;
  });
  const [endDate, setEndDate] = useState(() => getBangkokTodayIso());
  const [loading, setLoading] = useState<boolean>(configured);

  // Filters
  const [searchText, setSearchText] = useState("");
  const [movProductFilter, setMovProductFilter] = useState("all");
  const [movTypeFilter, setMovTypeFilter] = useState("all");
  const [onlyNegativeOrOverdraw, setOnlyNegativeOrOverdraw] = useState(false);

  // Loaded datasets
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [prevPeriodInvoices, setPrevPeriodInvoices] = useState<Invoice[]>([]);
  const [allBranchInvoices, setAllBranchInvoices] = useState<Invoice[]>([]);
  const [allBranchExpenses, setAllBranchExpenses] = useState<DailyExpense[]>([]);
  const [expenses, setExpenses] = useState<DailyExpense[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<
    Array<ProductBatch & { products?: Pick<Product, "name" | "sku" | "base_unit"> | null }>
  >([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [visitItems, setVisitItems] = useState<VisitItem[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [groomingOrders, setGroomingOrders] = useState<GroomingOrder[]>([]);
  const [vaccines, setVaccines] = useState<
    Array<VaccineRecord & { pets?: Pick<Pet, "name" | "hn_code" | "status"> | null }>
  >([]);
  const [labResults, setLabResults] = useState<LabResult[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);

  function handleSelectCategory(cat: CategoryKey) {
    setActiveCategory(cat);
    const first = REPORT_CATALOG.find((r) => r.category === cat);
    if (first) setActiveReport(first.id);
    setSearchText("");
  }

  function applyDatePreset(next: "today" | "7d" | "month" | "year") {
    setPreset(next);
    const end = new Date();
    const start = new Date();
    if (next === "7d") start.setDate(end.getDate() - 6);
    else if (next === "month") start.setDate(1);
    else if (next === "year") {
      start.setMonth(0);
      start.setDate(1);
    }
    setStartDate(start.toISOString().slice(0, 10));
    setEndDate(end.toISOString().slice(0, 10));
  }

  const loadAll = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const startIso = `${startDate}T00:00:00+07:00`;
    const endIso = `${endDate}T23:59:59+07:00`;

    // Previous equal-length period for Growth % comparison
    const sDateObj = new Date(`${startDate}T00:00:00.000Z`);
    const eDateObj = new Date(`${endDate}T00:00:00.000Z`);
    const spanDays = Math.max(
      1,
      Math.round((eDateObj.getTime() - sDateObj.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );
    const prevEndObj = new Date(sDateObj.getTime() - 24 * 60 * 60 * 1000);
    const prevStartObj = new Date(prevEndObj.getTime() - (spanDays - 1) * 24 * 60 * 60 * 1000);
    const prevStartIso = `${prevStartObj.toISOString().slice(0, 10)}T00:00:00.000Z`;
    const prevEndIso = `${prevEndObj.toISOString().slice(0, 10)}T23:59:59.999Z`;

    let invQ = supabase
      .from("invoices")
      .select("*")
      .gte("issued_at", startIso)
      .lte("issued_at", endIso);
    let prevInvQ = supabase
      .from("invoices")
      .select("*")
      .gte("issued_at", prevStartIso)
      .lte("issued_at", prevEndIso);
    const allBrInvQ = supabase
      .from("invoices")
      .select("*")
      .gte("issued_at", startIso)
      .lte("issued_at", endIso);
    const allBrExpQ = supabase
      .from("daily_expenses")
      .select("*")
      .gte("expense_date", startDate)
      .lte("expense_date", endDate);
    let expQ = supabase
      .from("daily_expenses")
      .select("*")
      .gte("expense_date", startDate)
      .lte("expense_date", endDate);
    let visQ = supabase
      .from("visits")
      .select("*")
      .gte("created_at", startIso)
      .lte("created_at", endIso);
    let apptQ = supabase
      .from("appointments")
      .select("*")
      .gte("appointment_date", startDate)
      .lte("appointment_date", endDate);
    let grQ = supabase
      .from("grooming_orders")
      .select("*")
      .gte("created_at", startIso)
      .lte("created_at", endIso);

    if (activeBranchId !== "all") {
      invQ = invQ.eq("branch_id", activeBranchId);
      prevInvQ = prevInvQ.eq("branch_id", activeBranchId);
      expQ = expQ.eq("branch_id", activeBranchId);
      visQ = visQ.eq("branch_id", activeBranchId);
      apptQ = apptQ.eq("branch_id", activeBranchId);
      grQ = grQ.eq("branch_id", activeBranchId);
    }

    const [
      invRes,
      prevInvRes,
      allBrInvRes,
      allBrExpRes,
      expRes,
      prodRes,
      batRes,
      movRes,
      poRes,
      visRes,
      viRes,
      apptRes,
      grRes,
      vacRes,
      labRes,
      ownRes,
    ] = await Promise.all([
      invQ,
      prevInvQ,
      allBrInvQ,
      allBrExpQ,
      expQ,
      supabase.from("products").select("*").order("name", { ascending: true }),
      supabase
        .from("product_batches")
        .select("*, products:product_id (name, sku, base_unit)")
        .gt("qty_remaining", 0)
        .order("expiry_date", { ascending: true }),
      supabase
        .from("stock_movements")
        .select("*")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("purchase_orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30),
      visQ,
      supabase
        .from("visit_items")
        .select("*")
        .gte("created_at", startIso)
        .lte("created_at", endIso),
      apptQ,
      grQ,
      supabase
        .from("vaccine_records")
        .select("*, pets:pet_id (name, hn_code, status)")
        .order("next_due_date", { ascending: true }),
      supabase
        .from("lab_results")
        .select("*")
        .gte("performed_at", startIso)
        .lte("performed_at", endIso),
      supabase.from("owners").select("*").order("full_name", { ascending: true }),
    ]);

    if (!invRes.error) setInvoices((invRes.data ?? []) as Invoice[]);
    if (!prevInvRes.error) setPrevPeriodInvoices((prevInvRes.data ?? []) as Invoice[]);
    if (!allBrInvRes.error) setAllBranchInvoices((allBrInvRes.data ?? []) as Invoice[]);
    if (!allBrExpRes.error) setAllBranchExpenses((allBrExpRes.data ?? []) as DailyExpense[]);
    if (!expRes.error) setExpenses((expRes.data ?? []) as DailyExpense[]);
    if (!prodRes.error) setProducts((prodRes.data ?? []) as Product[]);
    if (!batRes.error) {
      setBatches(
        (batRes.data ?? []) as Array<
          ProductBatch & { products?: Pick<Product, "name" | "sku" | "base_unit"> | null }
        >
      );
    }
    if (!movRes.error) setMovements((movRes.data ?? []) as StockMovement[]);
    if (!poRes.error) setPurchaseOrders((poRes.data ?? []) as PurchaseOrder[]);
    if (!visRes.error) setVisits((visRes.data ?? []) as Visit[]);
    if (!viRes.error) setVisitItems((viRes.data ?? []) as VisitItem[]);
    if (!apptRes.error) setAppointments((apptRes.data ?? []) as Appointment[]);
    if (!grRes.error) setGroomingOrders((grRes.data ?? []) as GroomingOrder[]);
    if (!vacRes.error) {
      setVaccines(
        (vacRes.data ?? []) as Array<
          VaccineRecord & { pets?: Pick<Pet, "name" | "hn_code" | "status"> | null }
        >
      );
    }
    if (!labRes.error) setLabResults((labRes.data ?? []) as LabResult[]);
    if (!ownRes.error) setOwners((ownRes.data ?? []) as Owner[]);
    setLoading(false);
  }, [startDate, endDate, activeBranchId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Derived analytics
  const paidInvoices = useMemo(
    () => invoices.filter((i) => i.payment_status === "paid"),
    [invoices]
  );
  const voidInvoices = useMemo(
    () =>
      invoices.filter(
        (i) => i.payment_status === "void" || i.payment_status === "refunded"
      ),
    [invoices]
  );
  const totalRevenue = paidInvoices.reduce((s, i) => s + Number(i.paid_amount ?? 0), 0);
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount ?? 0), 0);
  const netProfit = totalRevenue - totalExpenses;
  const totalDiscounts = paidInvoices.reduce(
    (s, i) => s + Number(i.member_discount ?? 0) + Number(i.extra_discount ?? 0),
    0
  );
  const totalVat = paidInvoices.reduce((s, i) => s + Number(i.vat_amount ?? 0), 0);

  const revByCategory = useMemo(() => {
    const map = new Map<string, { qty: number; total: number }>();
    for (const it of visitItems) {
      const prev = map.get(it.category) ?? { qty: 0, total: 0 };
      map.set(it.category, {
        qty: prev.qty + Number(it.quantity ?? 0),
        total: prev.total + Number(it.total_price ?? 0),
      });
    }
    return Array.from(map.entries()).sort((a, b) => b[1].total - a[1].total);
  }, [visitItems]);

  const payRecon = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const inv of paidInvoices) {
      const prev = map.get(inv.payment_method) ?? { count: 0, total: 0 };
      map.set(inv.payment_method, {
        count: prev.count + 1,
        total: prev.total + Number(inv.paid_amount ?? 0),
      });
    }
    return Array.from(map.entries()).sort((a, b) => b[1].total - a[1].total);
  }, [paidInvoices]);

  const commissionRows = useMemo(() => {
    const invByVisit = new Map<string, number>();
    for (const inv of paidInvoices) {
      if (inv.visit_id) invByVisit.set(inv.visit_id, Number(inv.paid_amount ?? 0));
    }

    const itemsByVisit = new Map<string, VisitItem[]>();
    for (const it of visitItems) {
      const list = itemsByVisit.get(it.visit_id) ?? [];
      list.push(it);
      itemsByVisit.set(it.visit_id, list);
    }

    function pickBestRule(
      rules: StaffCommissionRule[],
      itemName: string,
      category: string
    ): StaffCommissionRule | null {
      const lower = itemName.toLowerCase();
      // 1. Keyword + matching category (or 'all')
      const kwExact = rules.find(
        (r) =>
          r.keyword &&
          lower.includes(r.keyword.toLowerCase()) &&
          (r.category === category || r.category === "all")
      );
      if (kwExact) return kwExact;

      // 2. Category match without keyword
      const catMatch = rules.find(
        (r) => !r.keyword && r.category === category
      );
      if (catMatch) return catMatch;

      // 3. Catch-all rule
      const allMatch = rules.find((r) => !r.keyword && r.category === "all");
      return allMatch ?? null;
    }

    return staffList
      .filter((s) => s.role === "vet" || s.role === "groomer" || commissionRules.some((r) => r.staff_id === s.id))
      .map((staff) => {
        const baseRate = Number(staff.commission_percent ?? 0);
        const myRules = commissionRules.filter((r) => r.staff_id === staff.id);
        const breakdownMap = new Map<string, { amount: number; count: number }>();

        if (staff.role === "groomer") {
          const myGr = groomingOrders.filter(
            (g) =>
              g.status === "completed" &&
              (g.groomer_staff_id === staff.id ||
                (g.groomer_name && g.groomer_name === staff.full_name))
          );
          let totalRev = 0;
          let totalComm = 0;

          for (const g of myGr) {
            const price = Number(g.estimated_price ?? 0);
            totalRev += price;
            const rule = pickBestRule(myRules, g.service_details, "grooming");
            let earned = 0;
            let label = `อัตราพื้นฐาน (${baseRate}%)`;
            if (rule) {
              label = rule.item_label;
              earned =
                rule.calc_type === "percent"
                  ? (price * Number(rule.rate_value)) / 100
                  : Number(rule.rate_value);
            } else {
              earned = (price * baseRate) / 100;
            }
            totalComm += earned;
            const prev = breakdownMap.get(label) ?? { amount: 0, count: 0 };
            breakdownMap.set(label, {
              amount: prev.amount + earned,
              count: prev.count + 1,
            });
          }

          const breakdown = Array.from(breakdownMap.entries())
            .map(([label, v]) => `${label}: ${formatCurrencyTHB(Number(v.amount.toFixed(2)))}`)
            .join(", ");

          return {
            name: staff.full_name,
            role: ROLE_LABEL[staff.role],
            cases: myGr.length,
            base: totalRev,
            rateLabel: myRules.length > 0 ? `${myRules.length} เงื่อนไข` : `${baseRate}%`,
            comm: Number(totalComm.toFixed(2)),
            breakdown: breakdown || "-",
          };
        }

        // Vet / Admin / Reception with visits or rules
        const myVisits = visits.filter(
          (v) =>
            v.vet_staff_id === staff.id ||
            (v.vet_name && v.vet_name === staff.full_name)
        );
        let totalRev = 0;
        let totalComm = 0;

        for (const v of myVisits) {
          const paidTotal = invByVisit.get(v.id);
          if (paidTotal === undefined) continue; // Only paid visits earn commission
          totalRev += paidTotal;

          const items = itemsByVisit.get(v.id) ?? [];
          if (items.length === 0 || myRules.length === 0) {
            const earned = (paidTotal * baseRate) / 100;
            totalComm += earned;
            const label = `อัตราพื้นฐาน (${baseRate}%)`;
            const prev = breakdownMap.get(label) ?? { amount: 0, count: 0 };
            breakdownMap.set(label, { amount: prev.amount + earned, count: prev.count + 1 });
            continue;
          }

          const fixedPerCaseApplied = new Set<string>();
          for (const it of items) {
            const rule = pickBestRule(myRules, it.item_name, it.category);
            let earned = 0;
            let label = `อัตราพื้นฐาน (${baseRate}%)`;
            if (rule) {
              label = rule.item_label;
              if (rule.calc_type === "percent") {
                earned = (Number(it.total_price ?? 0) * Number(rule.rate_value)) / 100;
              } else if (rule.calc_type === "fixed_per_unit") {
                earned = Number(it.quantity ?? 1) * Number(rule.rate_value);
              } else if (!fixedPerCaseApplied.has(rule.id)) {
                earned = Number(rule.rate_value);
                fixedPerCaseApplied.add(rule.id);
              }
            } else {
              earned = (Number(it.total_price ?? 0) * baseRate) / 100;
            }
            totalComm += earned;
            const prev = breakdownMap.get(label) ?? { amount: 0, count: 0 };
            breakdownMap.set(label, { amount: prev.amount + earned, count: prev.count + 1 });
          }
        }

        const breakdown = Array.from(breakdownMap.entries())
          .map(([label, v]) => `${label}: ${formatCurrencyTHB(Number(v.amount.toFixed(2)))}`)
          .join(", ");

        return {
          name: staff.full_name,
          role: ROLE_LABEL[staff.role],
          cases: myVisits.length,
          base: totalRev,
          rateLabel: myRules.length > 0 ? `${myRules.length} เงื่อนไข` : `${baseRate}%`,
          comm: Number(totalComm.toFixed(2)),
          breakdown: breakdown || "-",
        };
      });
  }, [paidInvoices, staffList, commissionRules, visits, visitItems, groomingOrders]);

  const top10Diag = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of visits) {
      const k = v.diagnosis?.trim() || v.chief_complaint?.trim() || "ไม่ระบุวินิจฉัย";
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [visits]);

  const clientLtv = useMemo(() => {
    const map = new Map<string, { visits: number; spend: number }>();
    for (const inv of paidInvoices) {
      const prev = map.get(inv.owner_id) ?? { visits: 0, spend: 0 };
      map.set(inv.owner_id, {
        visits: prev.visits + 1,
        spend: prev.spend + Number(inv.paid_amount ?? 0),
      });
    }
    return owners
      .map((o) => ({
        owner: o,
        bills: map.get(o.id)?.visits ?? 0,
        spend: map.get(o.id)?.spend ?? 0,
      }))
      .sort((a, b) => b.spend - a.spend);
  }, [owners, paidInvoices]);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const visitById = useMemo(() => {
    const map = new Map<string, Visit>();
    for (const v of visits) map.set(v.id, v);
    return map;
  }, [visits]);

  const negativeStockProducts = useMemo(
    () => products.filter((p) => p.is_track_stock && Number(p.stock_qty) < 0),
    [products]
  );

  const qLower = searchText.trim().toLowerCase();

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const prod = productById.get(m.product_id);
      const visit = m.ref_id ? visitById.get(m.ref_id) : undefined;
      if (movProductFilter !== "all" && m.product_id !== movProductFilter) return false;
      if (movTypeFilter !== "all" && m.movement_type !== movTypeFilter) return false;
      if (onlyNegativeOrOverdraw) {
        const isNegProduct = prod ? Number(prod.stock_qty) < 0 : false;
        const isOverdraw =
          m.batch_id === null &&
          m.movement_type === "out_visit" &&
          Number(m.qty_change) < 0;
        const mentionsNegative =
          (m.note ?? "").includes("เกินยอด") || (m.note ?? "").includes("ติดลบ");
        if (!isNegProduct && !isOverdraw && !mentionsNegative) return false;
      }
      if (qLower) {
        const hay = [
          prod?.name ?? "",
          prod?.sku ?? "",
          m.note ?? "",
          m.movement_type,
          visit?.visit_no ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [
    movements,
    productById,
    visitById,
    movProductFilter,
    movTypeFilter,
    onlyNegativeOrOverdraw,
    qLower,
  ]);

  const filteredTop10Diag = useMemo(
    () => (qLower ? top10Diag.filter(([d]) => d.toLowerCase().includes(qLower)) : top10Diag),
    [top10Diag, qLower]
  );
  const filteredProductsVal = useMemo(
    () =>
      products.filter(
        (p) =>
          p.is_track_stock &&
          (!qLower ||
            p.name.toLowerCase().includes(qLower) ||
            p.sku.toLowerCase().includes(qLower))
      ),
    [products, qLower]
  );
  const filteredBatches = useMemo(
    () =>
      batches.filter(
        (b) =>
          !qLower ||
          (b.products?.name ?? "").toLowerCase().includes(qLower) ||
          b.lot_no.toLowerCase().includes(qLower)
      ),
    [batches, qLower]
  );
  const filteredClientLtv = useMemo(
    () =>
      clientLtv.filter(
        (c) =>
          !qLower ||
          c.owner.full_name.toLowerCase().includes(qLower) ||
          c.owner.member_code.toLowerCase().includes(qLower) ||
          c.owner.phone.toLowerCase().includes(qLower)
      ),
    [clientLtv, qLower]
  );
  const filteredVaccines = useMemo(
    () =>
      vaccines.filter(
        (v) =>
          v.pets?.status !== "deceased" &&
          (!qLower ||
            (v.pets?.name ?? "").toLowerCase().includes(qLower) ||
            (v.pets?.hn_code ?? "").toLowerCase().includes(qLower) ||
            v.vaccine_name.toLowerCase().includes(qLower))
      ),
    [vaccines, qLower]
  );

  const currentDef =
    REPORT_CATALOG.find((r) => r.id === activeReport) ?? REPORT_CATALOG[0];
  const subReports = REPORT_CATALOG.filter((r) => r.category === activeCategory);

  const totalCostValuation = products
    .filter((p) => p.is_track_stock)
    .reduce((s, p) => s + Number(p.stock_qty) * Number(p.cost_price), 0);
  const totalSellValuation = products
    .filter((p) => p.is_track_stock)
    .reduce((s, p) => s + Number(p.stock_qty) * Number(p.sell_price), 0);
  const totalDepositLiability = owners.reduce(
    (s, o) => s + Number(o.deposit_balance ?? 0),
    0
  );

  // Executive Analytics 1: Daily Revenue Trend & Period-over-Period Growth %
  const prevPeriodRevenue = useMemo(
    () =>
      prevPeriodInvoices
        .filter((i) => i.payment_status === "paid")
        .reduce((s, i) => s + Number(i.paid_amount ?? 0), 0),
    [prevPeriodInvoices]
  );

  const revenueGrowthPct = useMemo(() => {
    if (prevPeriodRevenue <= 0) return totalRevenue > 0 ? 100 : 0;
    return Number((((totalRevenue - prevPeriodRevenue) / prevPeriodRevenue) * 100).toFixed(1));
  }, [totalRevenue, prevPeriodRevenue]);

  const dailyTrendRows = useMemo(() => {
    const map = new Map<string, { date: string; revenue: number; bills: number }>();
    for (const inv of paidInvoices) {
      const d = (inv.issued_at || "").slice(0, 10);
      if (!d) continue;
      const cur = map.get(d) ?? { date: d, revenue: 0, bills: 0 };
      cur.revenue = Number((cur.revenue + Number(inv.paid_amount ?? 0)).toFixed(2));
      cur.bills += 1;
      map.set(d, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [paidInvoices]);

  const weekdaySummary = useMemo(() => {
    const labels = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
    const buckets = labels.map((label, idx) => ({ idx, label, revenue: 0, bills: 0 }));
    for (const inv of paidInvoices) {
      const d = new Date(inv.issued_at);
      if (Number.isNaN(d.getTime())) continue;
      const dow = d.getDay();
      buckets[dow].revenue = Number(
        (buckets[dow].revenue + Number(inv.paid_amount ?? 0)).toFixed(2)
      );
      buckets[dow].bills += 1;
    }
    return buckets;
  }, [paidInvoices]);

  // Executive Analytics 2: All-Branch Comparison
  const branchCompareRows = useMemo(() => {
    const branchNameMap = new Map<string, string>();
    for (const b of branches) {
      branchNameMap.set(b.id, `${b.code} · ${b.name}`);
    }
    const stats = new Map<
      string,
      { id: string; label: string; bills: number; revenue: number; expense: number }
    >();

    for (const b of branches) {
      stats.set(b.id, {
        id: b.id,
        label: `${b.code} · ${b.name}`,
        bills: 0,
        revenue: 0,
        expense: 0,
      });
    }

    for (const inv of allBranchInvoices) {
      if (inv.payment_status !== "paid") continue;
      const key = inv.branch_id || "unassigned";
      const cur = stats.get(key) ?? {
        id: key,
        label: branchNameMap.get(key) ?? "ไม่ระบุสาขา / สาขาหลัก",
        bills: 0,
        revenue: 0,
        expense: 0,
      };
      cur.bills += 1;
      cur.revenue = Number((cur.revenue + Number(inv.paid_amount ?? 0)).toFixed(2));
      stats.set(key, cur);
    }

    for (const exp of allBranchExpenses) {
      const key = exp.branch_id || "unassigned";
      const cur = stats.get(key) ?? {
        id: key,
        label: branchNameMap.get(key) ?? "ไม่ระบุสาขา / สาขาหลัก",
        bills: 0,
        revenue: 0,
        expense: 0,
      };
      cur.expense = Number((cur.expense + Number(exp.amount ?? 0)).toFixed(2));
      stats.set(key, cur);
    }

    const list = Array.from(stats.values()).sort((a, b) => b.revenue - a.revenue);
    const grandRev = list.reduce((s, r) => s + r.revenue, 0);
    return list.map((r) => ({
      ...r,
      profit: Number((r.revenue - r.expense).toFixed(2)),
      avgBill: r.bills > 0 ? Number((r.revenue / r.bills).toFixed(2)) : 0,
      sharePct: grandRev > 0 ? Number(((r.revenue / grandRev) * 100).toFixed(1)) : 0,
    }));
  }, [branches, allBranchInvoices, allBranchExpenses]);

  function handleExportCsv() {
    const suffix = `${startDate}_${endDate}.csv`;
    switch (activeReport) {
      case "pnl":
        downloadCsvUtf8Bom(
          `pnl_${suffix}`,
          ["รายการ", "จำนวนเงิน (บาท)"],
          [
            ["รายรับรวม", String(totalRevenue)],
            ["รายจ่ายรวม", String(totalExpenses)],
            ["กำไรสุทธิ", String(netProfit)],
          ]
        );
        break;
      case "daily_trend":
        downloadCsvUtf8Bom(
          `daily_revenue_trend_${suffix}`,
          ["วันที่", "จำนวนบิล", "รายได้รวม (บาท)", "เฉลี่ยต่อบิล (บาท)"],
          dailyTrendRows.map((r) => [
            r.date,
            String(r.bills),
            String(r.revenue),
            r.bills > 0 ? (r.revenue / r.bills).toFixed(2) : "0",
          ])
        );
        break;
      case "branch_compare":
        downloadCsvUtf8Bom(
          `branch_comparison_${suffix}`,
          ["สาขา", "จำนวนบิล", "รายได้รวม", "ค่าใช้จ่าย", "กำไรเบื้องต้น", "เฉลี่ย/บิล", "สัดส่วน (%)"],
          branchCompareRows.map((b) => [
            b.label,
            String(b.bills),
            String(b.revenue),
            String(b.expense),
            String(b.profit),
            String(b.avgBill),
            `${b.sharePct}%`,
          ])
        );
        break;
      case "rev_category":
        downloadCsvUtf8Bom(
          `revenue_category_${suffix}`,
          ["หมวดหมู่", "จำนวน", "รายได้รวม"],
          revByCategory.map(([cat, v]) => [
            CATEGORY_LABEL[cat] ?? cat,
            String(v.qty),
            String(v.total),
          ])
        );
        break;
      case "payment_recon":
        downloadCsvUtf8Bom(
          `payment_reconciliation_${suffix}`,
          ["วิธีชำระ", "จำนวนบิล", "ยอดรวม"],
          payRecon.map(([m, v]) => [PAY_LABEL[m] ?? m, String(v.count), String(v.total)])
        );
        break;
      case "discount_void":
        downloadCsvUtf8Bom(
          `discounts_void_${suffix}`,
          ["เลขที่บิล", "สถานะ", "ส่วนลดสมาชิก", "ส่วนลดพิเศษ", "VAT", "เหตุผลยกเลิก"],
          invoices.map((i) => [
            i.invoice_no,
            i.payment_status,
            String(i.member_discount),
            String(i.extra_discount),
            String(i.vat_amount),
            i.void_reason ?? "",
          ])
        );
        break;
      case "commission":
        downloadCsvUtf8Bom(
          `commission_${suffix}`,
          ["บุคลากร", "ตำแหน่ง", "เคส", "ยอดฐาน", "เกณฑ์คำนวณ", "ค่ามือสุทธิ", "รายละเอียด"],
          commissionRows.map((c) => [
            c.name,
            c.role,
            String(c.cases),
            String(c.base),
            c.rateLabel,
            String(c.comm),
            c.breakdown,
          ])
        );
        break;
      case "top_diag":
        downloadCsvUtf8Bom(
          `top10_diagnoses_${suffix}`,
          ["อันดับ", "โรค/อาการ", "จำนวนเคส"],
          filteredTop10Diag.map(([d, c], idx) => [String(idx + 1), d, String(c)])
        );
        break;
      case "visit_appt":
        downloadCsvUtf8Bom(
          `appointments_${suffix}`,
          ["วันที่", "ประเภท", "สถานะ", "เหตุผล"],
          appointments.map((a) => [
            a.appointment_date,
            a.queue_type,
            a.status,
            a.reason ?? "",
          ])
        );
        break;
      case "vaccine_recall":
        downloadCsvUtf8Bom(
          `vaccine_recall_${suffix}`,
          ["HN", "สัตว์เลี้ยง", "วัคซีน", "วันฉีดล่าสุด", "กำหนดนัดถัดไป"],
          filteredVaccines.map((v) => [
            v.pets?.hn_code ?? "",
            v.pets?.name ?? "",
            v.vaccine_name,
            v.administered_date,
            v.next_due_date ?? "",
          ])
        );
        break;
      case "dispense_lab":
        downloadCsvUtf8Bom(
          `dispense_items_${suffix}`,
          ["รายการยา/บริการ", "หมวด", "จำนวน", "หน่วย", "ยอดรวม"],
          visitItems.map((it) => [
            it.item_name,
            it.category,
            String(it.quantity),
            it.unit,
            String(it.total_price),
          ])
        );
        break;
      case "inv_valuation":
        downloadCsvUtf8Bom(
          `inventory_valuation_${endDate}.csv`,
          ["SKU", "สินค้า", "คงเหลือ", "หน่วย", "มูลค่าทุน", "มูลค่าขาย"],
          filteredProductsVal.map((p) => [
            p.sku,
            p.name,
            String(p.stock_qty),
            p.base_unit,
            String(Number(p.stock_qty) * Number(p.cost_price)),
            String(Number(p.stock_qty) * Number(p.sell_price)),
          ])
        );
        break;
      case "inv_khoryor": {
        const kyRows = buildKhorYorSummary(products, movements);
        downloadCsvUtf8Bom(
          `KhorYor_${suffix}`,
          ["SKU", "ชื่อยา/วัคซีน", "ประเภท", "หน่วย", "รับเข้า", "จ่ายออก/หมดอายุ", "รับคืน", "ปรับยอด", "คงเหลือ"],
          kyRows.map((r) => [
            r.sku,
            r.name,
            r.category,
            r.unit,
            String(r.totalIn),
            String(r.totalOut),
            String(r.totalReturn),
            String(r.totalAdjust),
            String(r.currentStock),
          ])
        );
        break;
      }
      case "inv_expiring":
        downloadCsvUtf8Bom(
          `expiring_batches_${endDate}.csv`,
          ["สินค้า", "Lot", "วันหมดอายุ", "คงเหลือ"],
          filteredBatches.map((b) => [
            b.products?.name ?? "",
            b.lot_no,
            b.expiry_date,
            String(b.qty_remaining),
          ])
        );
        break;
      case "inv_movements":
        downloadCsvUtf8Bom(
          `stock_movements_${suffix}`,
          ["วันที่-เวลา", "SKU", "ชื่อสินค้า", "ประเภท", "จำนวนเปลี่ยน", "คงเหลือปัจจุบัน", "อ้างอิงเคส", "หมายเหตุ"],
          filteredMovements.map((m) => {
            const prod = productById.get(m.product_id);
            const vis = m.ref_id ? visitById.get(m.ref_id) : undefined;
            return [
              m.created_at.slice(0, 16).replace("T", " "),
              prod?.sku ?? "",
              prod?.name ?? "",
              MOVEMENT_LABEL[m.movement_type] ?? m.movement_type,
              String(m.qty_change),
              prod ? `${prod.stock_qty} ${prod.base_unit}` : "",
              vis?.visit_no ?? m.ref_type ?? "",
              m.note ?? "",
            ];
          })
        );
        break;
      case "client_ltv":
        downloadCsvUtf8Bom(
          `client_ltv_${suffix}`,
          ["รหัสสมาชิก", "ชื่อเจ้าของ", "ระดับ", "จำนวนบิล", "ยอดใช้จ่ายรวม"],
          filteredClientLtv.map((c) => [
            c.owner.member_code,
            c.owner.full_name,
            c.owner.member_tier,
            String(c.bills),
            String(c.spend),
          ])
        );
        break;
      case "client_deposit":
        downloadCsvUtf8Bom(
          `client_deposits_${endDate}.csv`,
          ["รหัสสมาชิก", "ชื่อเจ้าของ", "เบอร์โทร", "ระดับ", "มัดจำคงเหลือ"],
          owners.map((o) => [
            o.member_code,
            o.full_name,
            o.phone,
            o.member_tier,
            String(o.deposit_balance),
          ])
        );
        break;
    }
    toast.success(`ส่งออก CSV "${currentDef.title}" แล้ว`);
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      {/* Level 1: 4 Clean Category Tabs + Print/Export */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-[45px] border border-[#E5E5E5] bg-white p-1">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = activeCategory === cat.key;
            const showNegDot =
              cat.key === "inventory" && negativeStockProducts.length > 0;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleSelectCategory(cat.key)}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-[45px] px-5 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-[#042130] text-white"
                    : "text-[#535862] hover:text-[#042130]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{cat.label}</span>
                {showNegDot && (
                  <span
                    className="h-2 w-2 rounded-full bg-red-500"
                    title="มีสินค้าสต็อกติดลบ"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            พิมพ์
          </Button>
          <Button type="button" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Level 2: Sub-Reports (only 2-5 visible at a time) + Compact Date Filter */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E5E5] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {subReports.map((rep) => {
            const active = activeReport === rep.id;
            return (
              <button
                key={rep.id}
                type="button"
                onClick={() => setActiveReport(rep.id)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-[45px] px-4 text-xs font-semibold transition-colors sm:text-sm ${
                  active
                    ? "bg-[#0F766E] text-white"
                    : "bg-[#F6F9FA] text-[#042130] hover:bg-[#ECF1F5]"
                }`}
              >
                <span>{rep.title}</span>
                {rep.adminOnly && !canSeeCostAndProfit && (
                  <Lock className="h-3 w-3 opacity-75" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar className="h-4 w-4 text-[#0D9488]" />
          {(
            [
              ["today", "วันนี้"],
              ["7d", "7 วัน"],
              ["month", "เดือนนี้"],
              ["year", "ปีนี้"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => applyDatePreset(k)}
              className={`min-h-[34px] rounded-[45px] px-3 text-xs font-semibold ${
                preset === k
                  ? "bg-[#ECF1F5] text-[#0F766E]"
                  : "text-[#535862] hover:bg-[#F6F9FA]"
              }`}
            >
              {label}
            </button>
          ))}
          <input
            type="date"
            aria-label="วันที่เริ่มต้น"
            value={startDate}
            onChange={(e) => {
              setPreset("custom");
              setStartDate(e.target.value);
            }}
            className="min-h-[34px] rounded-lg border border-[#CCCCCC] px-2 text-xs text-[#042130]"
          />
          <span className="text-xs text-[#666666]">-</span>
          <input
            type="date"
            aria-label="วันที่สิ้นสุด"
            value={endDate}
            onChange={(e) => {
              setPreset("custom");
              setEndDate(e.target.value);
            }}
            className="min-h-[34px] rounded-lg border border-[#CCCCCC] px-2 text-xs text-[#042130]"
          />
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading || !configured}
            aria-label="รีเฟรชรายงาน"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#CCCCCC] text-[#0F766E] hover:bg-[#F6F9FA]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {!configured && (
        <div
          role="status"
          className="no-print flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>รอเชื่อมต่อฐานข้อมูลหรือเปิดโหมดทดลองเพื่อเรียกดูรายงาน</span>
        </div>
      )}

      {/* Full-Width Report Workspace (100% width!) */}
      {currentDef.adminOnly && !canSeeCostAndProfit ? (
        <Card>
          <CardBody className="space-y-2 py-12 text-center">
            <Lock className="mx-auto h-7 w-7 text-[#0F766E]" />
            <p className="text-sm font-bold text-[#042130]">
              รายงาน &ldquo;{currentDef.title}&rdquo; เฉพาะสิทธิ์ผู้บริหาร (Admin)
            </p>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex-wrap">
            <div>
              <h2 className="text-base font-bold text-[#042130]">
                {currentDef.title}
              </h2>
              <p className="text-xs text-[#666666]">
                {formatThaiDate(startDate)} ถึง {formatThaiDate(endDate)}
              </p>
            </div>

            <div className="no-print relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#666666]" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ค้นหาในรายงานนี้..."
                className="min-h-[38px] pl-8 text-xs"
              />
            </div>
          </CardHeader>

          <CardBody className="space-y-5">
            {/* 1. P&L */}
            {activeReport === "pnl" && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">
                      รายรับรวม ({paidInvoices.length} บิล)
                    </p>
                    <p className="mt-1 text-2xl font-bold text-[#0F766E]">
                      {formatCurrencyTHB(totalRevenue)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">
                      รายจ่ายรวม ({expenses.length} รายการ)
                    </p>
                    <p className="mt-1 text-2xl font-bold text-red-700">
                      {formatCurrencyTHB(totalExpenses)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">กำไรสุทธิ</p>
                    <p className="mt-1 text-2xl font-bold text-[#042130]">
                      {formatCurrencyTHB(netProfit)}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-semibold">
                      <span>รายรับ</span>
                      <span>{formatCurrencyTHB(totalRevenue)}</span>
                    </div>
                    <div className="h-4 overflow-hidden rounded-full bg-[#ECF1F5]">
                      <div
                        className="h-full rounded-full bg-[#0F766E]"
                        style={{
                          width: `${Math.round(
                            (totalRevenue / Math.max(totalRevenue, totalExpenses, 1)) * 100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-semibold">
                      <span>รายจ่าย</span>
                      <span>{formatCurrencyTHB(totalExpenses)}</span>
                    </div>
                    <div className="h-4 overflow-hidden rounded-full bg-[#ECF1F5]">
                      <div
                        className="h-full rounded-full bg-[#0D9488]"
                        style={{
                          width: `${Math.round(
                            (totalExpenses / Math.max(totalRevenue, totalExpenses, 1)) * 100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* 2. Revenue by Category */}
            {activeReport === "rev_category" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2 pr-3">หมวดบริการ / ยา</th>
                      <th className="pb-2 pr-3 text-right">จำนวนหน่วย</th>
                      <th className="pb-2 text-right">ยอดขายรวม</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {revByCategory.map(([cat, v]) => (
                      <tr key={cat}>
                        <td className="py-2.5 pr-3 font-semibold text-[#042130]">
                          {CATEGORY_LABEL[cat] ?? cat}
                        </td>
                        <td className="py-2.5 pr-3 text-right">{v.qty}</td>
                        <td className="py-2.5 text-right font-bold text-[#0F766E]">
                          {formatCurrencyTHB(v.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 3. Payment Reconciliation */}
            {activeReport === "payment_recon" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2 pr-3">ช่องทางชำระเงิน</th>
                      <th className="pb-2 pr-3 text-right">จำนวนบิล</th>
                      <th className="pb-2 text-right">ยอดรับเงินสุทธิ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {payRecon.map(([method, v]) => (
                      <tr key={method}>
                        <td className="py-2.5 pr-3 font-semibold text-[#042130]">
                          {PAY_LABEL[method] ?? method}
                        </td>
                        <td className="py-2.5 pr-3 text-right">{v.count}</td>
                        <td className="py-2.5 text-right font-bold text-[#0F766E]">
                          {formatCurrencyTHB(v.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 4. Discounts, Tax & Void Audit */}
            {activeReport === "discount_void" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">ส่วนลดที่ให้ทั้งหมด</p>
                    <p className="mt-1 text-xl font-bold text-[#0F766E]">
                      {formatCurrencyTHB(totalDiscounts)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">ภาษีมูลค่าเพิ่ม (VAT)</p>
                    <p className="mt-1 text-xl font-bold text-[#042130]">
                      {formatCurrencyTHB(totalVat)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">บิลยกเลิก / คืนเงิน</p>
                    <p className="mt-1 text-xl font-bold text-red-700">
                      {voidInvoices.length} บิล
                    </p>
                  </div>
                </div>
                <div className="divide-y divide-[#E5E5E5] text-xs">
                  {voidInvoices.length === 0 ? (
                    <p className="py-4 text-center text-[#666666]">
                      ไม่มีบิลที่ถูกยกเลิกในช่วงเวลานี้
                    </p>
                  ) : (
                    voidInvoices.map((v) => (
                      <div key={v.id} className="flex justify-between py-2">
                        <span>
                          <strong>{v.invoice_no}</strong> · {v.void_reason || "ไม่ระบุเหตุผล"}
                        </span>
                        <span className="font-bold text-red-700">
                          {formatCurrencyTHB(Number(v.grand_total))}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 5. Commission */}
            {activeReport === "commission" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2 pr-3">บุคลากร</th>
                      <th className="pb-2 pr-3">ตำแหน่ง</th>
                      <th className="pb-2 pr-3 text-right">เคส</th>
                      <th className="pb-2 pr-3 text-right">ยอดฐาน</th>
                      <th className="pb-2 pr-3 text-right">เกณฑ์ค่ามือ</th>
                      <th className="pb-2 pr-3">รายละเอียดค่ามือ</th>
                      <th className="pb-2 text-right">ค่ามือสุทธิ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {commissionRows.map((c) => (
                      <tr key={c.name}>
                        <td className="py-2.5 pr-3 font-semibold text-[#042130]">
                          {c.name}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge tone="neutral">{c.role}</Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-right">{c.cases}</td>
                        <td className="py-2.5 pr-3 text-right">
                          {formatCurrencyTHB(c.base)}
                        </td>
                        <td className="py-2.5 pr-3 text-right">{c.rateLabel}</td>
                        <td className="py-2.5 pr-3 text-xs text-[#535862]">
                          {c.breakdown}
                        </td>
                        <td className="py-2.5 text-right font-bold text-[#0F766E]">
                          {formatCurrencyTHB(c.comm)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 5B. Daily Revenue Trend & Growth % */}
            {activeReport === "daily_trend" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">ยอดขายช่วงที่เลือก</p>
                    <p className="mt-1 text-xl font-bold text-[#0F766E]">
                      {formatCurrencyTHB(totalRevenue)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">ยอดขายช่วงก่อนหน้า</p>
                    <p className="mt-1 text-xl font-bold text-[#042130]">
                      {formatCurrencyTHB(prevPeriodRevenue)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">อัตราเติบโต (Growth)</p>
                    <p
                      className={`mt-1 text-xl font-bold ${
                        revenueGrowthPct >= 0 ? "text-emerald-700" : "text-red-600"
                      }`}
                    >
                      {revenueGrowthPct >= 0 ? `+${revenueGrowthPct}%` : `${revenueGrowthPct}%`}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#535862]">วันที่ขายดีที่สุด</p>
                    <p className="mt-1 text-base font-bold text-[#042130]">
                      {(() => {
                        const best = [...dailyTrendRows].sort((a, b) => b.revenue - a.revenue)[0];
                        return best
                          ? `${formatThaiDate(best.date)} (${formatCurrencyTHB(best.revenue)})`
                          : "-";
                      })()}
                    </p>
                  </div>
                </div>

                {/* Daily Bar Chart */}
                <div className="rounded-xl border border-[#E5E5E5] bg-white p-4">
                  <h4 className="mb-3 text-xs font-bold text-[#042130]">
                    กราฟรายได้รายวัน ({dailyTrendRows.length} วันที่มีรายการ)
                  </h4>
                  {dailyTrendRows.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#666666]">
                      ยังไม่มีข้อมูลบิลรับชำระในช่วงวันที่เลือก
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(() => {
                        const maxRev = Math.max(...dailyTrendRows.map((r) => r.revenue), 1);
                        return dailyTrendRows.map((row) => {
                          const pct = Math.max(4, Math.round((row.revenue / maxRev) * 100));
                          return (
                            <div
                              key={row.date}
                              className="grid grid-cols-12 items-center gap-2 text-xs"
                            >
                              <span className="col-span-3 font-medium text-[#535862] sm:col-span-2">
                                {formatThaiDate(row.date)}
                              </span>
                              <div className="col-span-6 sm:col-span-7">
                                <div className="h-5 w-full overflow-hidden rounded-full bg-[#F0FDFA]">
                                  <div
                                    className="h-full rounded-full bg-[#0D9488]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                              <span className="col-span-3 text-right font-bold text-[#042130]">
                                {formatCurrencyTHB(row.revenue)}{" "}
                                <span className="font-normal text-[#666666]">({row.bills})</span>
                              </span>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>

                {/* Day of Week Busyness */}
                <div className="rounded-xl border border-[#E5E5E5] bg-white p-4">
                  <h4 className="mb-3 text-xs font-bold text-[#042130]">
                    ยอดขายแยกตามวันในสัปดาห์ (ดูวันลูกค้าแน่น)
                  </h4>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                    {weekdaySummary.map((w) => (
                      <div
                        key={w.label}
                        className="rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-3 text-center"
                      >
                        <p className="text-xs font-bold text-[#042130]">{w.label}</p>
                        <p className="mt-1 text-sm font-extrabold text-[#0F766E]">
                          {formatCurrencyTHB(w.revenue)}
                        </p>
                        <p className="text-[11px] text-[#666666]">{w.bills} บิล</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5C. All-Branch Comparison */}
            {activeReport === "branch_compare" && (
              <div className="space-y-4">
                <p className="text-xs text-[#535862]">
                  เปรียบเทียบผลงานทุกสาขาในช่วงวันที่ {formatThaiDate(startDate)} –{" "}
                  {formatThaiDate(endDate)}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                        <th className="pb-2 pr-3">สาขา</th>
                        <th className="pb-2 pr-3 text-right">จำนวนบิล</th>
                        <th className="pb-2 pr-3 text-right">รายได้รวม</th>
                        <th className="pb-2 pr-3 text-right">ค่าใช้จ่าย</th>
                        <th className="pb-2 pr-3 text-right">กำไรเบื้องต้น</th>
                        <th className="pb-2 pr-3 text-right">เฉลี่ย / บิล</th>
                        <th className="pb-2 text-right">สัดส่วนรายได้</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {branchCompareRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-xs text-[#666666]">
                            ยังไม่มีข้อมูลยอดขายในช่วงเวลานี้
                          </td>
                        </tr>
                      ) : (
                        branchCompareRows.map((b) => (
                          <tr key={b.id}>
                            <td className="py-3 pr-3 font-bold text-[#042130]">{b.label}</td>
                            <td className="py-3 pr-3 text-right">{b.bills}</td>
                            <td className="py-3 pr-3 text-right font-bold text-[#0F766E]">
                              {formatCurrencyTHB(b.revenue)}
                            </td>
                            <td className="py-3 pr-3 text-right text-[#535862]">
                              {formatCurrencyTHB(b.expense)}
                            </td>
                            <td
                              className={`py-3 pr-3 text-right font-bold ${
                                b.profit >= 0 ? "text-emerald-700" : "text-red-600"
                              }`}
                            >
                              {formatCurrencyTHB(b.profit)}
                            </td>
                            <td className="py-3 pr-3 text-right">
                              {formatCurrencyTHB(b.avgBill)}
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <div className="h-2 w-16 overflow-hidden rounded-full bg-[#ECF1F5]">
                                  <div
                                    className="h-full rounded-full bg-[#0D9488]"
                                    style={{ width: `${b.sharePct}%` }}
                                  />
                                </div>
                                <span className="w-10 text-xs font-bold text-[#042130]">
                                  {b.sharePct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. Top 10 Diagnoses */}
            {activeReport === "top_diag" && (
              <ol className="divide-y divide-[#E5E5E5] text-sm">
                {filteredTop10Diag.length === 0 ? (
                  <p className="py-6 text-center text-[#666666]">ไม่พบข้อมูลตามตัวกรอง</p>
                ) : (
                  filteredTop10Diag.map(([d, c], idx) => (
                    <li key={d} className="flex items-center justify-between py-2.5">
                      <span className="font-medium text-[#042130]">
                        {idx + 1}. {d}
                      </span>
                      <Badge tone="brand">{c} เคส</Badge>
                    </li>
                  ))
                )}
              </ol>
            )}

            {/* 7. Visits & Appointments */}
            {activeReport === "visit_appt" && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-[#F6F9FA] p-4">
                  <p className="text-xs text-[#666666]">เคสตรวจทั้งหมด</p>
                  <p className="mt-1 text-2xl font-bold text-[#042130]">{visits.length}</p>
                </div>
                <div className="rounded-xl bg-[#F6F9FA] p-4">
                  <p className="text-xs text-[#666666]">นัดหมายทั้งหมด</p>
                  <p className="mt-1 text-2xl font-bold text-[#0F766E]">{appointments.length}</p>
                </div>
                <div className="rounded-xl bg-[#F6F9FA] p-4">
                  <p className="text-xs text-[#666666]">มาตามนัด</p>
                  <p className="mt-1 text-2xl font-bold text-[#0F766E]">
                    {appointments.filter((a) => a.status === "arrived" || a.status === "completed").length}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F6F9FA] p-4">
                  <p className="text-xs text-[#666666]">ไม่มา / ยกเลิก</p>
                  <p className="mt-1 text-2xl font-bold text-red-700">
                    {appointments.filter((a) => a.status === "no_show" || a.status === "cancelled").length}
                  </p>
                </div>
              </div>
            )}

            {/* 8. Vaccine Recall */}
            {activeReport === "vaccine_recall" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2 pr-3">สัตว์เลี้ยง</th>
                      <th className="pb-2 pr-3">วัคซีน / โปรแกรม</th>
                      <th className="pb-2 pr-3">ฉีดล่าสุด</th>
                      <th className="pb-2 text-right">นัดกระตุ้นถัดไป</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {filteredVaccines.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2.5 pr-3 font-semibold text-[#042130]">
                          {v.pets?.name ?? "-"} ({v.pets?.hn_code ?? "-"})
                        </td>
                        <td className="py-2.5 pr-3 text-[#535862]">{v.vaccine_name}</td>
                        <td className="py-2.5 pr-3 text-xs text-[#666666]">
                          {formatThaiDate(v.administered_date)}
                        </td>
                        <td className="py-2.5 text-right">
                          {v.next_due_date ? (
                            <Badge tone="brand">{formatThaiDate(v.next_due_date)}</Badge>
                          ) : (
                            "-"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 9. Dispensing & Lab */}
            {activeReport === "dispense_lab" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#666666]">รายการสั่งจ่ายยา/บริการ</p>
                    <p className="mt-1 text-2xl font-bold text-[#042130]">{visitItems.length}</p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#666666]">ผลตรวจ Lab / X-Ray</p>
                    <p className="mt-1 text-2xl font-bold text-[#0F766E]">{labResults.length}</p>
                  </div>
                </div>
                <div className="divide-y divide-[#E5E5E5] text-sm">
                  {visitItems.slice(0, 20).map((it) => (
                    <div key={it.id} className="flex justify-between py-2.5">
                      <span>
                        {it.item_name} ({it.quantity} {it.unit})
                      </span>
                      <span className="font-semibold">
                        {formatCurrencyTHB(Number(it.total_price))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 10. Stock Movements & Negative Stock Trace */}
            {activeReport === "inv_movements" && (
              <div className="space-y-4">
                {negativeStockProducts.length > 0 && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-red-800">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        พบสินค้าสต็อกติดลบ ({negativeStockProducts.length} รายการ) กดที่ชื่อเพื่อดูประวัติการตัดสต็อก
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {negativeStockProducts.map((np) => (
                        <button
                          key={np.id}
                          type="button"
                          onClick={() => {
                            setMovProductFilter(np.id);
                            setOnlyNegativeOrOverdraw(false);
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[45px] border border-red-300 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          <span>
                            {np.name} ({np.sku})
                          </span>
                          <Badge tone="danger">
                            {np.stock_qty} {np.base_unit}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="no-print flex flex-wrap items-center gap-2.5 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-3">
                  <Filter className="h-4 w-4 text-[#0F766E]" />
                  <select
                    aria-label="กรองตามสินค้า"
                    value={movProductFilter}
                    onChange={(e) => setMovProductFilter(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-medium text-[#042130]"
                  >
                    <option value="all">
                      สินค้าทั้งหมด ({products.filter((p) => p.is_track_stock).length})
                    </option>
                    {products
                      .filter((p) => p.is_track_stock)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} · {p.name} (คงเหลือ {p.stock_qty})
                        </option>
                      ))}
                  </select>

                  <select
                    aria-label="กรองประเภทความเคลื่อนไหว"
                    value={movTypeFilter}
                    onChange={(e) => setMovTypeFilter(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-medium text-[#042130]"
                  >
                    <option value="all">ทุกประเภทเคลื่อนไหว</option>
                    <option value="in">รับเข้าคลัง</option>
                    <option value="out_visit">จ่ายออกเคส</option>
                    <option value="adjust">ปรับยอดนับสต็อก</option>
                    <option value="return">คืนสินค้า</option>
                    <option value="expired">ตัดหมดอายุ</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setOnlyNegativeOrOverdraw((v) => !v)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-[45px] border px-3.5 text-xs font-semibold transition-colors ${
                      onlyNegativeOrOverdraw
                        ? "border-red-600 bg-red-600 text-white"
                        : "border-red-300 bg-white text-red-700 hover:bg-red-50"
                    }`}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    เฉพาะของติดลบ / ตัดเกิน Lot
                  </button>

                  {(movProductFilter !== "all" ||
                    movTypeFilter !== "all" ||
                    onlyNegativeOrOverdraw ||
                    searchText) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMovProductFilter("all");
                        setMovTypeFilter("all");
                        setOnlyNegativeOrOverdraw(false);
                        setSearchText("");
                      }}
                      className="text-xs font-semibold text-[#0F766E] hover:underline"
                    >
                      ล้างตัวกรอง
                    </button>
                  )}
                </div>

                {filteredMovements.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[#666666]">
                    ไม่พบความเคลื่อนไหวสต็อกตามเงื่อนไขที่กรอง
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                          <th className="pb-2 pr-3">วันที่</th>
                          <th className="pb-2 pr-3">สินค้า / SKU</th>
                          <th className="pb-2 pr-3">ประเภท</th>
                          <th className="pb-2 pr-3 text-right">เปลี่ยน</th>
                          <th className="pb-2 pr-3 text-right">คงเหลือตอนนี้</th>
                          <th className="pb-2">อ้างอิง / สาเหตุ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E5]">
                        {filteredMovements.map((m) => {
                          const prod = productById.get(m.product_id);
                          const vis = m.ref_id ? visitById.get(m.ref_id) : undefined;
                          const isNegNow = prod ? Number(prod.stock_qty) < 0 : false;
                          return (
                            <tr key={m.id} className={isNegNow ? "bg-red-50/40" : undefined}>
                              <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-[#666666]">
                                {formatThaiDate(m.created_at)}
                              </td>
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-[#042130]">
                                  {prod?.name ?? "-"}
                                </p>
                                <p className="text-[11px] text-[#666666]">
                                  {prod?.sku ?? ""}
                                </p>
                              </td>
                              <td className="py-2.5 pr-3 whitespace-nowrap">
                                <Badge
                                  tone={
                                    m.movement_type === "in"
                                      ? "brand"
                                      : m.movement_type === "adjust" ||
                                          m.movement_type === "expired"
                                        ? "danger"
                                        : "neutral"
                                  }
                                >
                                  {MOVEMENT_LABEL[m.movement_type] ?? m.movement_type}
                                </Badge>
                              </td>
                              <td
                                className={`py-2.5 pr-3 whitespace-nowrap text-right font-bold ${
                                  Number(m.qty_change) < 0
                                    ? "text-red-700"
                                    : "text-[#0F766E]"
                                }`}
                              >
                                {Number(m.qty_change) > 0
                                  ? `+${m.qty_change}`
                                  : m.qty_change}{" "}
                                {prod?.base_unit ?? ""}
                              </td>
                              <td className="py-2.5 pr-3 whitespace-nowrap text-right">
                                {prod ? (
                                  <Badge tone={isNegNow ? "danger" : "neutral"}>
                                    {prod.stock_qty} {prod.base_unit}
                                  </Badge>
                                ) : (
                                  "-"
                                )}
                              </td>
                              <td className="py-2.5 text-xs text-[#535862]">
                                {vis?.visit_no && (
                                  <span className="mr-1.5 font-bold text-[#0F766E]">
                                    [{vis.visit_no}]
                                  </span>
                                )}
                                {m.note || "-"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 11. Inventory Valuation */}
            {activeReport === "inv_valuation" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#666666]">มูลค่าสต็อกราคาทุน</p>
                    <p className="mt-1 text-xl font-bold text-[#042130]">
                      {formatCurrencyTHB(totalCostValuation)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#666666]">มูลค่าสต็อกราคาขาย</p>
                    <p className="mt-1 text-xl font-bold text-[#0F766E]">
                      {formatCurrencyTHB(totalSellValuation)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#666666]">ใบสั่งซื้อ (PO) ทั้งหมด</p>
                    <p className="mt-1 text-xl font-bold text-[#042130]">
                      {purchaseOrders.length} ใบ
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                        <th className="pb-2 pr-3">สินค้า</th>
                        <th className="pb-2 pr-3 text-right">คงเหลือ</th>
                        <th className="pb-2 pr-3 text-right">มูลค่าทุน</th>
                        <th className="pb-2 text-right">มูลค่าขาย</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {filteredProductsVal.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3 font-semibold">{p.name}</td>
                          <td className="py-2.5 pr-3 text-right">
                            <Badge tone={Number(p.stock_qty) < 0 ? "danger" : "neutral"}>
                              {p.stock_qty} {p.base_unit}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-[#666666]">
                            {formatCurrencyTHB(Number(p.stock_qty) * Number(p.cost_price))}
                          </td>
                          <td className="py-2.5 text-right font-semibold text-[#0F766E]">
                            {formatCurrencyTHB(Number(p.stock_qty) * Number(p.sell_price))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 11.5 Regulatory Khor Yor Controlled-Drug Register */}
            {activeReport === "inv_khoryor" && (() => {
              const kyRows = buildKhorYorSummary(products, movements);
              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
                    <div>
                      <p className="text-sm font-bold text-[#0F766E]">
                        บัญชีรับ-จ่ายยาควบคุม / วัคซีนและเวชภัณฑ์ (แบบ ข.ย.)
                      </p>
                      <p className="text-xs text-[#535862]">
                        สรุปยอดรับเข้า จ่ายออก รับคืน ปรับยอด และคงเหลือ พร้อมชีตรายละเอียดเคลื่อนไหวรายวันสำหรับส่งตรวจ อย./ปศุสัตว์
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={async () => {
                        try {
                          await exportKhorYorExcel({
                            settings,
                            startDate,
                            endDate,
                            products,
                            movements,
                          });
                          toast.success("ดาวน์โหลดไฟล์ Excel บัญชี ข.ย. เรียบร้อยแล้ว");
                        } catch (err) {
                          toast.error(
                            err instanceof Error
                              ? err.message
                              : "ส่งออกไฟล์ Excel ข.ย. ไม่สำเร็จ"
                          );
                        }
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      ส่งออก Excel (.xlsx)
                    </Button>
                  </div>

                  {kyRows.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#666666]">
                      ยังไม่มีรายการยา/วัคซีนที่ติดตามสต็อก
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                            <th className="pb-2 pr-3">รหัส</th>
                            <th className="pb-2 pr-3">ชื่อยา / วัคซีน</th>
                            <th className="pb-2 pr-3">ประเภท</th>
                            <th className="pb-2 pr-3 text-right">รับเข้า</th>
                            <th className="pb-2 pr-3 text-right">จ่ายออก</th>
                            <th className="pb-2 pr-3 text-right">รับคืน</th>
                            <th className="pb-2 pr-3 text-right">ปรับยอด</th>
                            <th className="pb-2 text-right">คงเหลือ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5]">
                          {kyRows.map((r) => (
                            <tr key={r.productId}>
                              <td className="py-2.5 pr-3 font-mono text-xs text-[#535862]">
                                {r.sku}
                              </td>
                              <td className="py-2.5 pr-3 font-semibold text-[#042130]">
                                {r.name}
                              </td>
                              <td className="py-2.5 pr-3 text-xs text-[#535862]">
                                {r.category}
                              </td>
                              <td className="py-2.5 pr-3 text-right text-emerald-700 font-semibold">
                                +{r.totalIn}
                              </td>
                              <td className="py-2.5 pr-3 text-right text-red-700 font-semibold">
                                -{r.totalOut}
                              </td>
                              <td className="py-2.5 pr-3 text-right text-[#0F766E]">
                                {r.totalReturn}
                              </td>
                              <td className="py-2.5 pr-3 text-right text-[#535862]">
                                {r.totalAdjust}
                              </td>
                              <td className="py-2.5 text-right font-bold text-[#042130]">
                                {r.currentStock} {r.unit}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 12. Expiring Stock */}
            {activeReport === "inv_expiring" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2 pr-3">สินค้า</th>
                      <th className="pb-2 pr-3">Lot</th>
                      <th className="pb-2 pr-3">วันหมดอายุ</th>
                      <th className="pb-2 text-right">คงเหลือ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {filteredBatches.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2.5 pr-3 font-semibold">
                          {b.products?.name ?? "-"}
                        </td>
                        <td className="py-2.5 pr-3 text-[#535862]">{b.lot_no}</td>
                        <td className="py-2.5 pr-3">
                          <Badge tone="danger">{formatThaiDate(b.expiry_date)}</Badge>
                        </td>
                        <td className="py-2.5 text-right">
                          {b.qty_remaining} {b.products?.base_unit ?? ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 13. Client LTV */}
            {activeReport === "client_ltv" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2 pr-3">เจ้าของ</th>
                      <th className="pb-2 pr-3">ระดับ</th>
                      <th className="pb-2 pr-3 text-right">จำนวนบิล</th>
                      <th className="pb-2 text-right">ยอดใช้จ่ายรวม (LTV)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {filteredClientLtv.map((c) => (
                      <tr key={c.owner.id}>
                        <td className="py-2.5 pr-3 font-semibold text-[#042130]">
                          {c.owner.full_name} ({c.owner.member_code})
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge tone="brand">
                            {MEMBER_TIER_TH[c.owner.member_tier] ?? c.owner.member_tier}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-right">{c.bills}</td>
                        <td className="py-2.5 text-right font-bold text-[#0F766E]">
                          {formatCurrencyTHB(c.spend)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 14. Client Deposit Liability */}
            {activeReport === "client_deposit" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#666666]">สมาชิกทั้งหมด</p>
                    <p className="mt-1 text-xl font-bold text-[#042130]">
                      {owners.length} คน
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F6F9FA] p-4">
                    <p className="text-xs text-[#666666]">ยอดเงินมัดจำคงเหลือรวม</p>
                    <p className="mt-1 text-xl font-bold text-[#0F766E]">
                      {formatCurrencyTHB(totalDepositLiability)}
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                        <th className="pb-2 pr-3">เจ้าของ</th>
                        <th className="pb-2 pr-3">เบอร์โทร</th>
                        <th className="pb-2 pr-3">ระดับ / ส่วนลด</th>
                        <th className="pb-2 text-right">เงินมัดจำคงเหลือ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {owners.map((o) => (
                        <tr key={o.id}>
                          <td className="py-2.5 pr-3 font-semibold">{o.full_name}</td>
                          <td className="py-2.5 pr-3 text-[#535862]">{o.phone}</td>
                          <td className="py-2.5 pr-3">
                            <Badge tone="neutral">
                              {MEMBER_TIER_TH[o.member_tier] ?? o.member_tier} ({o.discount_percent}%)
                            </Badge>
                          </td>
                          <td className="py-2.5 text-right font-bold text-[#0F766E]">
                            {formatCurrencyTHB(Number(o.deposit_balance))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
