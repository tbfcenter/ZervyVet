"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import {
  buildKhorYorSummary,
  exportKhorYorExcel,
  filterKhorYorRows,
  KHOR_YOR_FORMS,
  type KhorYorFormCode,
} from "@/lib/khoryor-export";
import type { ClinicSettings, Product, StockMovement } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface KhorYorReportPanelProps {
  settings: ClinicSettings;
  startDate: string;
  endDate: string;
  products: Product[];
  movements: StockMovement[];
}

export function KhorYorReportPanel({
  settings,
  startDate,
  endDate,
  products,
  movements,
}: KhorYorReportPanelProps) {
  const [khorYorForm, setKhorYorForm] = useState<KhorYorFormCode>("all");
  const allKyRows = buildKhorYorSummary(products, movements);
  const kyRows = filterKhorYorRows(allKyRows, khorYorForm);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
        <div>
          <p className="text-sm font-bold text-[#0F766E]">
            บัญชีรับ-จ่ายยาควบคุม / วัคซีนและเวชภัณฑ์ (แบบ ข.ย. 9 / 10 / 11 / 13)
          </p>
          <p className="text-xs text-[#535862]">
            แยกตามระดับการควบคุมยาของ อย. พร้อมเลขทะเบียนตำรับยาและชีตรายละเอียดเคลื่อนไหวรายวัน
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
                formFilter: khorYorForm,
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

      <div className="flex flex-wrap items-center gap-1.5">
        {KHOR_YOR_FORMS.map((f) => (
          <button
            key={f.code}
            type="button"
            title={f.desc}
            onClick={() => setKhorYorForm(f.code)}
            className={`min-h-[34px] rounded-[45px] border px-3.5 text-xs font-semibold transition-colors ${
              khorYorForm === f.code
                ? "border-[#0F766E] bg-[#0F766E] text-white"
                : "border-[#E5E5E5] bg-white text-[#535862] hover:border-[#0D9488]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {kyRows.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#666666]">
          ยังไม่มีรายการยา/วัคซีนที่ตรงกับแบบฟอร์มนี้
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                <th className="pb-2 pr-3">รหัส</th>
                <th className="pb-2 pr-3">ชื่อยา / วัคซีน</th>
                <th className="pb-2 pr-3">เลขทะเบียนยา</th>
                <th className="pb-2 pr-3">ระดับควบคุม</th>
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
                  <td className="py-2.5 pr-3 font-mono text-xs text-[#535862]">
                    {r.fdaRegNo}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-[#535862]">
                    <Badge
                      tone={
                        r.drugControlClass === "special_control"
                          ? "danger"
                          : r.drugControlClass === "dangerous"
                            ? "brand"
                            : "neutral"
                      }
                    >
                      {r.drugControlLabel}
                    </Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-semibold text-emerald-700">
                    +{r.totalIn}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-semibold text-red-700">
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
}
