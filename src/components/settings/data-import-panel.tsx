"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import { nextDocNo } from "@/lib/enterprise-tx";
import {
  buildImportTemplateCsv,
  mapOwnerPetRows,
  mapProductRows,
  parseCsvText,
  type ImportKind,
  type ParsedOwnerPetRow,
  type ParsedProductRow,
} from "@/lib/data-import";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

function downloadTemplate(kind: ImportKind) {
  const csv = buildImportTemplateCsv(kind);
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    kind === "owners_pets"
      ? "zervy-import-owners-pets-template.csv"
      : "zervy-import-products-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function DataImportPanel() {
  const { activeBranchId, currentStaff, logAudit, refreshQueueCounts } = useClinic();
  const [kind, setKind] = useState<ImportKind>("owners_pets");
  const [fileName, setFileName] = useState("");
  const [ownerPetRows, setOwnerPetRows] = useState<ParsedOwnerPetRow[]>([]);
  const [productRows, setProductRows] = useState<ParsedProductRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [summary, setSummary] = useState<{
    imported: number;
    skipped: number;
    warnings: string[];
  } | null>(null);

  function resetParsed() {
    setFileName("");
    setOwnerPetRows([]);
    setProductRows([]);
    setSummary(null);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setSummary(null);
    setFileName(file.name);
    try {
      let rawRows: Array<Record<string, unknown>> = [];
      if (/\.xlsx$/i.test(file.name)) {
        // Dynamically load ExcelJS (safer than legacy SheetJS) only when user selects an .xlsx file
        const { default: ExcelJS } = await import("exceljs");
        const wb = new ExcelJS.Workbook();
        const buffer = await file.arrayBuffer();
        await wb.xlsx.load(buffer);
        const ws = wb.worksheets[0];
        if (ws) {
          const headers: string[] = [];
          ws.getRow(1).eachCell({ includeEmpty: true }, (cell, colNumber) => {
            headers[colNumber] = String(cell.text ?? cell.value ?? "").trim();
          });
          ws.eachRow((row, rowNumber) => {
            if (rowNumber === 1) return;
            const obj: Record<string, unknown> = {};
            let hasVal = false;
            row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
              const key = headers[colNumber];
              if (!key) return;
              const rawVal = cell.value;
              const strVal =
                rawVal && typeof rawVal === "object" && "text" in rawVal
                  ? String((rawVal as { text?: unknown }).text ?? "").trim()
                  : String(cell.text ?? rawVal ?? "").trim();
              if (strVal) hasVal = true;
              obj[key] = strVal;
            });
            if (hasVal) rawRows.push(obj);
          });
        }
      } else if (/\.xls$/i.test(file.name)) {
        toast.error(
          "ไฟล์ .xls รุ่นเก่าไม่ได้รับการรองรับเพื่อความปลอดภัย กรุณาบันทึกเป็น .xlsx หรือ .csv แล้วนำเข้าใหม่"
        );
        return;
      } else {
        const text = await file.text();
        rawRows = parseCsvText(text);
      }

      if (rawRows.length === 0) {
        toast.error("ไม่พบข้อมูลในไฟล์ (ตรวจสอบหัวตารางแถวแรกและข้อมูลอย่างน้อย 1 แถว)");
        setOwnerPetRows([]);
        setProductRows([]);
        return;
      }

      if (kind === "owners_pets") {
        setOwnerPetRows(mapOwnerPetRows(rawRows));
        setProductRows([]);
      } else {
        setProductRows(mapProductRows(rawRows));
        setOwnerPetRows([]);
      }
      toast.success(`อ่านไฟล์สำเร็จ ${rawRows.length} แถว — ตรวจสอบตัวอย่างก่อนกดนำเข้า`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อ่านไฟล์ไม่สำเร็จ");
    } finally {
      setParsing(false);
      e.target.value = "";
    }
  }

  async function handleImportOwnersPets() {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const validRows = ownerPetRows.filter((r) => !r.error);
    if (validRows.length === 0) {
      toast.error("ไม่มีแถวที่ถูกต้องสำหรับนำเข้า");
      return;
    }

    setImporting(true);
    const warnings: string[] = [];
    let imported = 0;
    let skipped = ownerPetRows.length - validRows.length;
    const branchIdVal =
      activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId;

    try {
      // Load existing owners once to avoid duplicates by normalized phone
      const { data: existingOwners } = await supabase
        .from("owners")
        .select("id, phone, member_code");
      const ownerByPhone = new Map<string, string>();
      const existingCodes: string[] = [];
      for (const o of (existingOwners ?? []) as Array<{
        id: string;
        phone: string;
        member_code: string;
      }>) {
        const key = normalizePhone(o.phone);
        if (key) ownerByPhone.set(key, o.id);
        if (o.member_code) existingCodes.push(o.member_code);
      }

      let supportsTaxId = true;
      for (let i = 0; i < validRows.length; i++) {
        const r = validRows[i];
        const phoneKey = normalizePhone(r.phone);
        let ownerId = phoneKey ? ownerByPhone.get(phoneKey) : undefined;

        if (!ownerId) {
          const memberCode = await nextDocNo(supabase, {
            prefix: "MEM",
            pad: 4,
            fallback: () => `MEM-${String(existingCodes.length + i + 1).padStart(4, "0")}`,
          });
          existingCodes.push(memberCode);
          const ownerPayload: Record<string, unknown> = {
            branch_id: branchIdVal,
            member_code: memberCode,
            full_name: r.ownerName,
            phone: r.phone,
            line_id: r.lineId || null,
            address: r.address || null,
            member_tier: r.memberTier,
            discount_percent: r.memberTier === "vip" ? 10 : r.memberTier === "silver" ? 5 : 0,
            deposit_balance: 0,
          };
          if (supportsTaxId && r.taxId) ownerPayload.tax_id = r.taxId;

          let { data: insertedOwner, error: oErr } = await supabase
            .from("owners")
            .insert(ownerPayload)
            .select("id")
            .single();

          if (oErr && oErr.message.includes("tax_id")) {
            supportsTaxId = false;
            delete ownerPayload.tax_id;
            const retry = await supabase
              .from("owners")
              .insert(ownerPayload)
              .select("id")
              .single();
            insertedOwner = retry.data;
            oErr = retry.error;
          }

          if (oErr || !insertedOwner?.id) {
            warnings.push(`แถว ${r.rowNo}: สร้างเจ้าของไม่สำเร็จ (${oErr?.message ?? "-"})`);
            skipped++;
            continue;
          }
          ownerId = String(insertedOwner.id);
          if (phoneKey) ownerByPhone.set(phoneKey, ownerId);
        }

        if (r.petName) {
          const hnCode = await nextDocNo(supabase, {
            prefix: "HN",
            pad: 4,
            fallback: () => `HN-${Date.now().toString().slice(-4)}-${i + 1}`,
          });
          const { error: pErr } = await supabase.from("pets").insert({
            owner_id: ownerId,
            hn_code: hnCode,
            name: r.petName,
            species: r.species,
            breed: r.breed || null,
            gender: r.gender,
            weight_kg: r.weightKg,
            allergies: r.allergies || null,
            dob: r.dob || null,
            status: "active",
            is_neutered: false,
          });
          if (pErr) {
            warnings.push(`แถว ${r.rowNo}: เพิ่มสัตว์ "${r.petName}" ไม่สำเร็จ (${pErr.message})`);
            skipped++;
            continue;
          }
        }
        imported++;
      }

      await logAudit({
        action: "import_owners_pets",
        entityType: "owners",
        details: `นำเข้าข้อมูลจากไฟล์ ${fileName}: สำเร็จ ${imported} แถว, ข้าม ${skipped} แถว`,
      });
      setSummary({ imported, skipped, warnings });
      toast.success(`นำเข้าเจ้าของ/สัตว์เลี้ยงสำเร็จ ${imported} รายการ`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "นำเข้าข้อมูลไม่สำเร็จ");
    } finally {
      setImporting(false);
    }
  }

  async function handleImportProducts() {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const validRows = productRows.filter((r) => !r.error);
    if (validRows.length === 0) {
      toast.error("ไม่มีแถวที่ถูกต้องสำหรับนำเข้า");
      return;
    }

    setImporting(true);
    const warnings: string[] = [];
    let imported = 0;
    let skipped = productRows.length - validRows.length;
    const branchIdVal =
      activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId;

    try {
      const { data: existingProds } = await supabase.from("products").select("id, sku");
      const skuMap = new Map<string, string>();
      for (const p of (existingProds ?? []) as Array<{ id: string; sku: string }>) {
        skuMap.set(p.sku.toLowerCase(), p.id);
      }

      let supportsFdaCols = true;
      for (const r of validRows) {
        const payload: Record<string, unknown> = {
          branch_id: branchIdVal,
          sku: r.sku.toUpperCase(),
          barcode: r.barcode || null,
          name: r.name,
          category: r.category,
          base_unit: r.baseUnit,
          pack_unit: r.packUnit || null,
          conversion_rate: r.conversionRate,
          cost_price: r.costPrice,
          sell_price: r.sellPrice,
          stock_qty: r.stockQty,
          reorder_point: r.reorderPoint,
          is_track_stock: r.isTrackStock,
          default_usage_instruction: r.defaultUsageInstruction || null,
        };
        if (supportsFdaCols) {
          payload.drug_control_class = r.drugControlClass;
          payload.fda_reg_no = r.fdaRegNo || null;
        }

        const existingId = skuMap.get(r.sku.toLowerCase());
        const runWrite = (data: Record<string, unknown>) =>
          existingId
            ? supabase.from("products").update(data).eq("id", existingId)
            : supabase.from("products").insert(data).select("id").single();

        let res = await runWrite(payload);
        if (
          res.error &&
          (res.error.message.includes("drug_control_class") ||
            res.error.message.includes("fda_reg_no"))
        ) {
          supportsFdaCols = false;
          delete payload.drug_control_class;
          delete payload.fda_reg_no;
          res = await runWrite(payload);
        }

        if (res.error) {
          warnings.push(`แถว ${r.rowNo} (${r.sku}): ${res.error.message}`);
          skipped++;
          continue;
        }
        if (!existingId && res.data && "id" in res.data) {
          skuMap.set(r.sku.toLowerCase(), String(res.data.id));
        }
        imported++;
      }

      await logAudit({
        action: "import_products",
        entityType: "products",
        details: `นำเข้ารายการยา/สินค้าจาก ${fileName}: สำเร็จ ${imported} รายการ, ข้าม ${skipped} รายการ`,
      });
      await refreshQueueCounts();
      setSummary({ imported, skipped, warnings });
      toast.success(`นำเข้ารายการยา/สินค้าสำเร็จ ${imported} รายการ`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "นำเข้าสินค้าไม่สำเร็จ");
    } finally {
      setImporting(false);
    }
  }

  const activeRows = kind === "owners_pets" ? ownerPetRows : productRows;
  const validCount = activeRows.filter((r) => !r.error).length;
  const errorCount = activeRows.length - validCount;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#0D9488]" />
            <div>
              <h2 className="text-sm font-bold text-[#042130]">
                นำเข้าข้อมูลเดิมจากโปรแกรมเก่า (CSV / Excel)
              </h2>
              <p className="text-xs text-[#535862]">
                รองรับไฟล์ `.csv` และ `.xlsx` จับคู่หัวตารางไทย/อังกฤษอัตโนมัติ และตรวจสอบตัวอย่างก่อนนำเข้าจริง
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => downloadTemplate(kind)}
          >
            <Download className="h-3.5 w-3.5" />
            ดาวน์โหลดไฟล์ตัวอย่าง CSV
          </Button>
        </div>
      </CardHeader>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["owners_pets", "เจ้าของ & สัตว์เลี้ยง"],
              ["products", "รายการยา / สินค้า / บริการ"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                resetParsed();
              }}
              className={`min-h-[38px] rounded-[45px] border px-4 text-xs font-semibold transition-colors ${
                kind === k
                  ? "border-[#0F766E] bg-[#0F766E] text-white"
                  : "border-[#E5E5E5] bg-white text-[#535862] hover:border-[#0D9488]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#99F6E4] bg-[#F0FDFA] px-6 py-7 text-center transition-colors hover:border-[#0D9488]">
          <Upload className="h-6 w-6 text-[#0F766E]" />
          <p className="text-sm font-semibold text-[#042130]">
            {parsing
              ? "กำลังอ่านไฟล์..."
              : fileName
                ? `ไฟล์ที่เลือก: ${fileName}`
                : "คลิกเลือกไฟล์ .csv หรือ .xlsx เพื่อดูตัวอย่าง"}
          </p>
          <p className="text-[11px] text-[#535862]">
            {kind === "owners_pets"
              ? "คอลัมน์ที่แนะนำ: owner_name, phone, pet_name, species, breed, weight_kg, allergies, tax_id"
              : "คอลัมน์ที่แนะนำ: sku, name, category, base_unit, cost_price, sell_price, stock_qty, drug_control_class, fda_reg_no"}
          </p>
          <input
            type="file"
            accept=".csv,.xlsx"
            className="hidden"
            onChange={(e) => void handleFileSelect(e)}
            disabled={parsing || importing}
          />
        </label>

        {activeRows.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="brand">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  พร้อมนำเข้า {validCount} แถว
                </Badge>
                {errorCount > 0 && (
                  <Badge tone="danger">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    ข้ามแถวไม่สมบูรณ์ {errorCount} แถว
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={resetParsed}>
                  ล้างไฟล์
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={importing || validCount === 0}
                  onClick={() =>
                    void (kind === "owners_pets"
                      ? handleImportOwnersPets()
                      : handleImportProducts())
                  }
                >
                  {importing
                    ? "กำลังนำเข้า..."
                    : `ยืนยันนำเข้า ${validCount} รายการ`}
                </Button>
              </div>
            </div>

            <div className="max-h-72 overflow-auto rounded-lg border border-[#E5E5E5]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#F6F9FA] text-[#535862]">
                  {kind === "owners_pets" ? (
                    <tr className="border-b border-[#E5E5E5]">
                      <th className="px-3 py-2">แถว</th>
                      <th className="px-3 py-2">เจ้าของ</th>
                      <th className="px-3 py-2">เบอร์โทร</th>
                      <th className="px-3 py-2">สัตว์เลี้ยง</th>
                      <th className="px-3 py-2">ชนิด</th>
                      <th className="px-3 py-2">สถานะ</th>
                    </tr>
                  ) : (
                    <tr className="border-b border-[#E5E5E5]">
                      <th className="px-3 py-2">แถว</th>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2">ชื่อรายการ</th>
                      <th className="px-3 py-2">หมวด</th>
                      <th className="px-3 py-2 text-right">ราคาขาย</th>
                      <th className="px-3 py-2 text-right">สต็อก</th>
                      <th className="px-3 py-2">สถานะ</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] bg-white">
                  {kind === "owners_pets"
                    ? ownerPetRows.slice(0, 50).map((r) => (
                        <tr key={r.rowNo}>
                          <td className="px-3 py-2 text-[#666666]">{r.rowNo}</td>
                          <td className="px-3 py-2 font-semibold text-[#042130]">
                            {r.ownerName || "-"}
                          </td>
                          <td className="px-3 py-2">{r.phone || "-"}</td>
                          <td className="px-3 py-2">{r.petName || "-"}</td>
                          <td className="px-3 py-2">{r.species}</td>
                          <td className="px-3 py-2">
                            {r.error ? (
                              <span className="font-semibold text-red-600">{r.error}</span>
                            ) : (
                              <span className="font-semibold text-emerald-700">พร้อม</span>
                            )}
                          </td>
                        </tr>
                      ))
                    : productRows.slice(0, 50).map((r) => (
                        <tr key={r.rowNo}>
                          <td className="px-3 py-2 text-[#666666]">{r.rowNo}</td>
                          <td className="px-3 py-2 font-mono">{r.sku}</td>
                          <td className="px-3 py-2 font-semibold text-[#042130]">
                            {r.name || "-"}
                          </td>
                          <td className="px-3 py-2">{r.category}</td>
                          <td className="px-3 py-2 text-right">{r.sellPrice}</td>
                          <td className="px-3 py-2 text-right">{r.stockQty}</td>
                          <td className="px-3 py-2">
                            {r.error ? (
                              <span className="font-semibold text-red-600">{r.error}</span>
                            ) : (
                              <span className="font-semibold text-emerald-700">พร้อม</span>
                            )}
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
            {activeRows.length > 50 && (
              <p className="text-[11px] text-[#666666]">
                แสดงตัวอย่าง 50 แถวแรกจากทั้งหมด {activeRows.length} แถว
              </p>
            )}
          </div>
        )}

        {summary && (
          <div className="space-y-1.5 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-3.5 text-xs">
            <p className="font-bold text-[#0F766E]">
              สรุปการนำเข้า: สำเร็จ {summary.imported} รายการ · ข้าม {summary.skipped} รายการ
            </p>
            {summary.warnings.length > 0 && (
              <ul className="max-h-28 list-disc overflow-auto pl-5 text-red-700">
                {summary.warnings.slice(0, 10).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
