"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ClipboardList, PackageCheck, Printer } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { nextDocNo } from "@/lib/enterprise-tx";
import { useClinic } from "@/contexts/clinic-context";
import { PO_STATUS_TH } from "@/lib/labels";
import { formatCurrencyTHB, formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type { Product, PurchaseOrder, PurchaseOrderItem } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface PoWithItems extends PurchaseOrder {
  purchase_order_items?: PurchaseOrderItem[];
}

interface PoPanelProps {
  lowStockProducts: Product[];
  onStockUpdated: () => Promise<void>;
}

export function PoPanel({ lowStockProducts, onStockUpdated }: PoPanelProps) {
  const configured = isSupabaseConfigured();
  const { currentStaff, activeBranchId, logAudit, canSeeCostAndProfit } = useClinic();
  const [orders, setOrders] = useState<PoWithItems[]>([]);
  const [supplierName, setSupplierName] = useState("บริษัท เวชภัณฑ์สัตว์ จำกัด");
  const [creating, setCreating] = useState(false);
  const [printPo, setPrintPo] = useState<PoWithItems | null>(null);

  const loadOrders = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase
      .from("purchase_orders")
      .select("*, purchase_order_items (*)")
      .order("created_at", { ascending: false })
      .limit(20);
    setOrders((data ?? []) as PoWithItems[]);
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function handleCreateAutoPo() {
    const supabase = getSupabaseClient();
    if (!supabase || lowStockProducts.length === 0) {
      toast.info("ไม่มีรายการสินค้าที่ต่ำกว่าจุดสั่งซื้อ");
      return;
    }

    setCreating(true);
    try {
      const yyyymmdd = getBangkokTodayIso().replace(/-/g, "");
      const poNo = await nextDocNo(supabase, {
        prefix: "PO",
        dateKey: yyyymmdd,
        pad: 3,
        fallback: () =>
          `PO-${yyyymmdd}-${String(orders.length + 1).padStart(3, "0")}`,
      });

      const itemRows = lowStockProducts.map((p) => {
        const targetQty = Math.max(
          Number(p.reorder_point) * 2 - Number(p.stock_qty),
          Number(p.conversion_rate || 10)
        );
        const unitCost = Number(p.cost_price || 0);
        return {
          product_id: p.id,
          item_name: p.name,
          qty_ordered: targetQty,
          unit: p.base_unit,
          unit_cost: unitCost,
          total_cost: Number((targetQty * unitCost).toFixed(2)),
        };
      });

      const totalCost = itemRows.reduce((s, i) => s + i.total_cost, 0);

      const { data: po, error: poErr } = await supabase
        .from("purchase_orders")
        .insert({
          branch_id: activeBranchId === "all" ? null : activeBranchId,
          po_no: poNo,
          supplier_name: supplierName.trim() || "Supplier",
          status: "ordered",
          total_cost: totalCost,
          created_by: currentStaff.full_name,
        })
        .select()
        .single();

      if (poErr) throw new Error(poErr.message);

      await supabase.from("purchase_order_items").insert(
        itemRows.map((it) => ({ ...it, po_id: po.id }))
      );

      await logAudit({
        action: "create_po",
        entityType: "purchase_orders",
        entityId: poNo,
        details: `สร้างใบสั่งซื้ออัตโนมัติ ${itemRows.length} รายการ`,
      });

      toast.success(`สร้างใบสั่งซื้อ ${poNo} (${itemRows.length} รายการ) เรียบร้อย`);
      await loadOrders();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "สร้างใบสั่งซื้อไม่สำเร็จ");
    } finally {
      setCreating(false);
    }
  }

  async function handleReceivePo(po: PoWithItems) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const items = po.purchase_order_items ?? [];
      const defaultExpiry = new Date();
      defaultExpiry.setFullYear(defaultExpiry.getFullYear() + 1);
      const expIso = defaultExpiry.toISOString().slice(0, 10);

      for (const it of items) {
        if (!it.product_id) continue;

        const { data: prod } = await supabase
          .from("products")
          .select("stock_qty")
          .eq("id", it.product_id)
          .single();

        const { data: batch } = await supabase
          .from("product_batches")
          .insert({
            product_id: it.product_id,
            lot_no: `LOT-${po.po_no}`,
            expiry_date: expIso,
            qty_remaining: it.qty_ordered,
            cost_price: it.unit_cost,
          })
          .select()
          .single();

        await supabase.from("stock_movements").insert({
          product_id: it.product_id,
          batch_id: batch?.id ?? null,
          movement_type: "in",
          qty_change: it.qty_ordered,
          ref_type: "po",
          ref_id: po.id,
          note: `รับสินค้าตามใบสั่งซื้อ ${po.po_no}`,
        });

        await supabase
          .from("products")
          .update({
            stock_qty: Number(prod?.stock_qty ?? 0) + Number(it.qty_ordered),
            updated_at: new Date().toISOString(),
          })
          .eq("id", it.product_id);
      }

      await supabase
        .from("purchase_orders")
        .update({ status: "received", received_at: new Date().toISOString() })
        .eq("id", po.id);

      toast.success(`รับสินค้าตาม ${po.po_no} เข้าคลังเรียบร้อย`);
      await loadOrders();
      await onStockUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "รับสินค้าตาม PO ไม่สำเร็จ");
    }
  }

  return (
    <div className="space-y-5">
      <Card className="no-print">
        <CardHeader>
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#0D9488]" />
            <h3 className="text-sm font-bold text-[#042130]">
              สร้างใบสั่งซื้อจากสต็อกต่ำ ({lowStockProducts.length} รายการ)
            </h3>
          </div>
        </CardHeader>
        <CardBody className="flex flex-wrap items-center gap-3">
          <Input
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            placeholder="ชื่อซัพพลายเออร์ / บริษัทยา"
            className="max-w-sm"
          />
          <Button
            type="button"
            disabled={creating || !configured || lowStockProducts.length === 0}
            onClick={() => void handleCreateAutoPo()}
          >
            <CheckCircle2 className="h-4 w-4" />
            {creating
              ? "กำลังสร้าง PO..."
              : `สร้าง PO (${lowStockProducts.length} รายการ)`}
          </Button>
        </CardBody>
      </Card>

      <Card className="no-print">
        <CardHeader>
          <h3 className="text-sm font-bold text-[#042130]">
            ประวัติใบสั่งซื้อ ({orders.length})
          </h3>
        </CardHeader>
        <CardBody>
          {orders.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#666666]">
              ยังไม่มีใบสั่งซื้อสินค้า
            </p>
          ) : (
            <div className="divide-y divide-[#E5E5E5]">
              {orders.map((po) => (
                <div
                  key={po.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#042130]">
                        {po.po_no}
                      </span>
                      <Badge tone={po.status === "received" ? "brand" : "neutral"}>
                        {PO_STATUS_TH[po.status] ?? po.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-[#535862]">
                      {po.supplier_name} · {(po.purchase_order_items ?? []).length}{" "}
                      รายการ · {formatThaiDate(po.created_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {canSeeCostAndProfit && (
                      <span className="text-sm font-bold text-[#0F766E]">
                        {formatCurrencyTHB(Number(po.total_cost))}
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPrintPo(po);
                        setTimeout(() => window.print(), 60);
                      }}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      พิมพ์ PO
                    </Button>
                    {po.status !== "received" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleReceivePo(po)}
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        รับของเข้าคลัง
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Printable PO */}
      {printPo && (
        <div className="hidden print:block">
          <div className="mx-auto max-w-[148mm] bg-white p-4 text-xs text-black">
            <h2 className="text-center text-base font-bold">
              ใบสั่งซื้อสินค้า (Purchase Order) · {printPo.po_no}
            </h2>
            <p className="mt-1">ผู้จำหน่าย: {printPo.supplier_name}</p>
            <p>วันที่: {formatThaiDate(printPo.created_at)}</p>
            <table className="mt-3 w-full border-y border-black">
              <thead>
                <tr className="border-b border-black text-left">
                  <th className="py-1">รายการ</th>
                  <th className="py-1 text-right">จำนวน</th>
                </tr>
              </thead>
              <tbody>
                {(printPo.purchase_order_items ?? []).map((it) => (
                  <tr key={it.id}>
                    <td className="py-1">{it.item_name}</td>
                    <td className="py-1 text-right">
                      {it.qty_ordered} {it.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
