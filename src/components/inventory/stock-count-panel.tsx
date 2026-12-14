"use client";

import { useState } from "react";
import { Barcode, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import type { Product } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface StockCountPanelProps {
  products: Product[];
  onAdjusted: () => Promise<void>;
}

export function StockCountPanel({ products, onAdjusted }: StockCountPanelProps) {
  const { logAudit } = useClinic();
  const [scanCode, setScanCode] = useState("");
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const trackable = products.filter((p) => p.is_track_stock);
  const filtered = scanCode.trim()
    ? trackable.filter(
        (p) =>
          p.sku.toLowerCase().includes(scanCode.trim().toLowerCase()) ||
          (p.barcode ?? "").toLowerCase().includes(scanCode.trim().toLowerCase()) ||
          p.name.toLowerCase().includes(scanCode.trim().toLowerCase())
      )
    : trackable;

  async function handleApplyAdjust(product: Product) {
    const raw = countedMap[product.id];
    if (raw === undefined || raw.trim() === "" || Number.isNaN(Number(raw))) {
      toast.error("กรุณากรอกจำนวนที่นับได้จริง");
      return;
    }

    const actual = Number(raw);
    const diff = Number((actual - Number(product.stock_qty)).toFixed(2));
    if (diff === 0) {
      toast.info("ยอดตรงกับระบบแล้ว");
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingId(product.id);
    try {
      await supabase
        .from("products")
        .update({ stock_qty: actual, updated_at: new Date().toISOString() })
        .eq("id", product.id);

      await supabase.from("stock_movements").insert({
        product_id: product.id,
        movement_type: "adjust",
        qty_change: diff,
        ref_type: "stock_count",
        note: `ตรวจนับสต็อกจริง (${product.stock_qty} -> ${actual})`,
      });

      await logAudit({
        action: "stock_adjust",
        entityType: "products",
        entityId: product.sku,
        details: `ปรับสต็อก ${product.name} จาก ${product.stock_qty} เป็น ${actual} (ต่าง ${diff})`,
      });

      toast.success(`ปรับยอด ${product.name} เป็น ${actual} ${product.base_unit} แล้ว`);
      setCountedMap((prev) => {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      });
      await onAdjusted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ปรับสต็อกไม่สำเร็จ");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <Card className="no-print">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Barcode className="h-4 w-4 text-[#0D9488]" />
          <h3 className="text-sm font-bold text-[#042130]">
            ตรวจนับสต็อก
          </h3>
        </div>
      </CardHeader>
      <CardBody className="space-y-4">
        <Input
          value={scanCode}
          onChange={(e) => setScanCode(e.target.value)}
          placeholder="สแกนบาร์โค้ด หรือพิมพ์ SKU / ชื่อยา..."
          className="max-w-md"
        />

        {filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#666666]">
            ไม่พบรายการสินค้า
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                  <th className="pb-2 pr-3">สินค้า / บาร์โค้ด</th>
                  <th className="pb-2 pr-3 text-right">ในระบบ</th>
                  <th className="pb-2 pr-3">นับจริง</th>
                  <th className="pb-2 pr-3 text-right">ส่วนต่าง</th>
                  <th className="pb-2 text-right">ปรับยอด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5]">
                {filtered.map((p) => {
                  const valStr = countedMap[p.id] ?? "";
                  const hasVal = valStr.trim() !== "" && !Number.isNaN(Number(valStr));
                  const diff = hasVal
                    ? Number((Number(valStr) - Number(p.stock_qty)).toFixed(2))
                    : 0;
                  return (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-[#042130]">{p.name}</p>
                        <p className="text-xs text-[#666666]">
                          {p.sku} {p.barcode ? `· ${p.barcode}` : ""}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-medium">
                        {p.stock_qty} {p.base_unit}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Input
                          type="number"
                          step="0.1"
                          value={valStr}
                          onChange={(e) =>
                            setCountedMap((prev) => ({
                              ...prev,
                              [p.id]: e.target.value,
                            }))
                          }
                          placeholder={String(p.stock_qty)}
                          className="w-28"
                        />
                      </td>
                      <td className="py-2.5 pr-3 text-right">
                        {hasVal ? (
                          <Badge tone={diff === 0 ? "neutral" : "danger"}>
                            {diff > 0 ? `+${diff}` : diff}
                          </Badge>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!hasVal || savingId === p.id}
                          onClick={() => void handleApplyAdjust(p)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          ปรับยอด
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
