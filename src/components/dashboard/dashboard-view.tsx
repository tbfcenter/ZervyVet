"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  Database,
  Package,
  Receipt,
  RefreshCw,
  Stethoscope,
  UserPlus,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import { VISIT_STATUS_TH } from "@/lib/labels";
import { formatCurrencyTHB, getBangkokStartOfDayIso, getBangkokTodayIso } from "@/lib/utils";
import type { Product, Visit } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";

interface DashboardSummary {
  opdTodayCount: number;
  ipdActiveCount: number;
  appointmentsTodayCount: number;
  pendingPaymentCount: number;
  revenueToday: number;
  recentVisits: Array<
    Pick<
      Visit,
      "id" | "visit_no" | "visit_type" | "status" | "chief_complaint" | "created_at"
    >
  >;
  lowStockProducts: Array<
    Pick<Product, "id" | "sku" | "name" | "stock_qty" | "reorder_point" | "base_unit">
  >;
}

const EMPTY_SUMMARY: DashboardSummary = {
  opdTodayCount: 0,
  ipdActiveCount: 0,
  appointmentsTodayCount: 0,
  pendingPaymentCount: 0,
  revenueToday: 0,
  recentVisits: [],
  lowStockProducts: [],
};

const QUICK_ACTIONS = [
  { href: "/records", label: "รับเคส / เวชระเบียน", icon: UserPlus },
  { href: "/opd", label: "ห้องตรวจ OPD", icon: Stethoscope },
  { href: "/billing", label: "เก็บเงิน / พร้อมเพย์", icon: Receipt },
  { href: "/appointments", label: "ตารางนัดหมาย", icon: CalendarClock },
];

export function DashboardView() {
  const configured = isSupabaseConfigured();
  const { activeBranchId, canSeeCostAndProfit, currentStaff } = useClinic();
  const [summary, setSummary] = useState<DashboardSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState<boolean>(configured);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const todayIso = getBangkokTodayIso();
      const startOfDay = getBangkokStartOfDayIso();

      let visitsQ = supabase
        .from("visits")
        .select("id, visit_no, visit_type, status, chief_complaint, created_at")
        .gte("created_at", startOfDay)
        .order("created_at", { ascending: false });
      let ipdQ = supabase
        .from("ipd_admissions")
        .select("id", { count: "exact", head: true })
        .eq("status", "admitted");
      let apptQ = supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("appointment_date", todayIso)
        .neq("status", "cancelled");
      let pendingBillQ = supabase
        .from("visits")
        .select("id", { count: "exact", head: true })
        .eq("status", "ready_for_payment");
      let invQ = supabase
        .from("invoices")
        .select("paid_amount")
        .gte("issued_at", startOfDay)
        .eq("payment_status", "paid");

      if (activeBranchId !== "all") {
        visitsQ = visitsQ.eq("branch_id", activeBranchId);
        ipdQ = ipdQ.eq("branch_id", activeBranchId);
        apptQ = apptQ.eq("branch_id", activeBranchId);
        pendingBillQ = pendingBillQ.eq("branch_id", activeBranchId);
        invQ = invQ.eq("branch_id", activeBranchId);
      }

      const [visitsRes, ipdRes, apptRes, pendingRes, invRes, productsRes] = await Promise.all([
        visitsQ,
        ipdQ,
        apptQ,
        pendingBillQ,
        invQ,
        supabase
          .from("products")
          .select("id, sku, name, stock_qty, reorder_point, base_unit")
          .eq("is_track_stock", true)
          .order("stock_qty", { ascending: true })
          .limit(20),
      ]);

      const firstError =
        visitsRes.error ||
        ipdRes.error ||
        apptRes.error ||
        pendingRes.error ||
        invRes.error ||
        productsRes.error;

      if (firstError) {
        throw new Error(firstError.message);
      }

      const revenueToday = (invRes.data ?? []).reduce(
        (sum, row) => sum + Number(row.paid_amount ?? 0),
        0
      );

      const lowStockProducts = (productsRes.data ?? [])
        .filter((item) => Number(item.stock_qty) <= Number(item.reorder_point))
        .slice(0, 6);

      const todayVisits = visitsRes.data ?? [];

      setSummary({
        opdTodayCount: todayVisits.length,
        ipdActiveCount: ipdRes.count ?? 0,
        appointmentsTodayCount: apptRes.count ?? 0,
        pendingPaymentCount: pendingRes.count ?? 0,
        revenueToday,
        recentVisits: todayVisits.slice(0, 8),
        lowStockProducts,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      {/* Header + Quick Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-[#042130] sm:text-2xl">
          ภาพรวมวันนี้ <span className="text-[#0D9488]">OPD / IPD</span>
        </h2>

        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void loadSummary()}
          disabled={loading || !configured}
          aria-label="รีเฟรช"
          title="รีเฟรช"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {/* Quick Action Tiles (filtered by staff role so non-authorized tiles aren't shown) */}
      <section aria-label="ทางลัดงานประจำวัน" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {QUICK_ACTIONS.filter((act) => {
          if (act.href === "/opd") return currentStaff.role === "admin" || currentStaff.role === "vet";
          if (act.href === "/billing") return currentStaff.role === "admin" || currentStaff.role === "reception";
          if (act.href === "/records") return currentStaff.role !== "groomer";
          return true;
        }).map((act) => {
          const Icon = act.icon;
          return (
            <Link
              key={act.href}
              href={act.href}
              className="group flex min-h-[54px] items-center justify-between gap-3 rounded-xl border border-[#E5E5E5] bg-white px-4 py-3 text-sm font-semibold text-[#042130] transition-colors hover:border-[#0D9488] hover:bg-[#F6F9FA]"
            >
              <span className="flex items-center gap-2.5 truncate">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#ECF1F5] text-[#0F766E] transition-colors group-hover:bg-[#0F766E] group-hover:text-white">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{act.label}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#666666] group-hover:text-[#0F766E]" />
            </Link>
          );
        })}
      </section>

      {!configured && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-[#99F6E4] bg-white px-4 py-2.5 text-xs text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>รอเชื่อมต่อฐานข้อมูล Supabase</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4 KPI StatCards */}
      <section aria-label="สรุปประจำวัน" className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard
          label="คิวตรวจ OPD"
          value={loading ? "..." : configured ? String(summary.opdTodayCount) : "-"}
          unit={configured ? "เคส" : undefined}
          icon={Stethoscope}
        />
        <StatCard
          label="สัตว์ป่วยใน IPD"
          value={loading ? "..." : configured ? String(summary.ipdActiveCount) : "-"}
          unit={configured ? "ตัว" : undefined}
          icon={Activity}
        />
        <StatCard
          label="นัดวันนี้"
          value={loading ? "..." : configured ? String(summary.appointmentsTodayCount) : "-"}
          unit={configured ? "นัด" : undefined}
          icon={CalendarClock}
        />
        {canSeeCostAndProfit ? (
          <StatCard
            label="รายรับวันนี้"
            value={
              loading
                ? "..."
                : configured
                  ? formatCurrencyTHB(summary.revenueToday)
                  : "-"
            }
            icon={Receipt}
          />
        ) : (
          <StatCard
            label="รอชำระเงิน"
            value={
              loading
                ? "..."
                : configured
                  ? String(summary.pendingPaymentCount)
                  : "-"
            }
            unit={configured ? "เคส" : undefined}
            icon={Receipt}
          />
        )}
      </section>

      {/* Operational Panels */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-[#0D9488]" />
              <h3 className="text-sm font-bold text-[#042130]">คิวตรวจล่าสุด</h3>
            </div>
            <Link
              href="/opd"
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0F766E] hover:text-[#0D9488]"
            >
              ห้องตรวจ
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>

          <CardBody>
            {loading ? (
              <p className="py-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : summary.recentVisits.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">
                ยังไม่มีคิวตรวจวันนี้
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2.5 pr-4 font-semibold">เลขเคส</th>
                      <th className="pb-2.5 pr-4 font-semibold">อาการ</th>
                      <th className="pb-2.5 font-semibold">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {summary.recentVisits.map((visit) => (
                      <tr key={visit.id}>
                        <td className="py-3 pr-4 font-semibold text-[#042130]">
                          {visit.visit_no}
                        </td>
                        <td className="py-3 pr-4 text-[#535862]">
                          {visit.chief_complaint || "-"}
                        </td>
                        <td className="py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                visit.status === "ready_for_payment"
                                  ? "bg-[#0D9488]"
                                  : visit.status === "billed"
                                    ? "bg-emerald-500"
                                    : "bg-[#0F766E]"
                              }`}
                            />
                            {VISIT_STATUS_TH[visit.status] ?? visit.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[#0D9488]" />
              <h3 className="text-sm font-bold text-[#042130]">เวชภัณฑ์ใกล้หมด</h3>
            </div>
            <Link
              href="/inventory"
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0F766E] hover:text-[#0D9488]"
            >
              คลังยา
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>

          <CardBody>
            {loading ? (
              <p className="py-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : summary.lowStockProducts.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">
                สต็อกปกติทุกรายการ
              </p>
            ) : (
              <ul className="divide-y divide-[#E5E5E5]">
                {summary.lowStockProducts.map((product) => (
                  <li
                    key={product.id}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#042130]">
                        {product.name}
                      </p>
                      <p className="text-xs text-[#666666]">{product.sku}</p>
                    </div>
                    <Badge tone="danger">
                      {product.stock_qty} {product.base_unit}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
