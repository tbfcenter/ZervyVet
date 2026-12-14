"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import type {
  CommissionCalcType,
  CommissionCategory,
  StaffCommissionRule,
  StaffProfile,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export const COMMISSION_CATEGORY_LABEL: Record<CommissionCategory, string> = {
  all: "ทุกรายการ",
  service: "บริการตรวจ / ผ่าตัด / แล็บ",
  medicine: "ยา",
  vaccine: "วัคซีน",
  supply: "เวชภัณฑ์",
  food: "อาหาร / เพ็ทช็อป",
  grooming: "อาบน้ำ-ตัดขน",
  boarding: "ฝากเลี้ยง / IPD",
};

export const CALC_TYPE_LABEL: Record<CommissionCalcType, string> = {
  percent: "เปอร์เซ็นต์ (%)",
  fixed_per_unit: "เหมาต่อหน่วย (บาท/ครั้ง)",
  fixed_per_case: "เหมาต่อเคส (บาท/เคส)",
};

const QUICK_PRESETS: Array<{
  item_label: string;
  category: CommissionCategory;
  keyword: string;
  calc_type: CommissionCalcType;
  rate_value: number;
}> = [
  {
    item_label: "ค่าตรวจรักษา OPD",
    category: "service",
    keyword: "ตรวจ",
    calc_type: "percent",
    rate_value: 30,
  },
  {
    item_label: "ค่าผ่าตัด / ทำหมัน",
    category: "service",
    keyword: "ผ่าตัด",
    calc_type: "percent",
    rate_value: 25,
  },
  {
    item_label: "ค่าฉีดวัคซีน",
    category: "vaccine",
    keyword: "",
    calc_type: "fixed_per_unit",
    rate_value: 50,
  },
  {
    item_label: "ตรวจแล็บ / เอกซเรย์",
    category: "service",
    keyword: "แล็บ",
    calc_type: "percent",
    rate_value: 10,
  },
  {
    item_label: "จ่ายยาและเวชภัณฑ์",
    category: "medicine",
    keyword: "",
    calc_type: "percent",
    rate_value: 5,
  },
  {
    item_label: "ขายอาหาร / สินค้า",
    category: "food",
    keyword: "",
    calc_type: "percent",
    rate_value: 3,
  },
  {
    item_label: "อาบน้ำ-ตัดขน",
    category: "grooming",
    keyword: "",
    calc_type: "percent",
    rate_value: 30,
  },
  {
    item_label: "ดูแลสัตว์ป่วยใน IPD",
    category: "boarding",
    keyword: "",
    calc_type: "percent",
    rate_value: 10,
  },
];

export function formatRuleRate(rule: Pick<StaffCommissionRule, "calc_type" | "rate_value">) {
  const val = Number(rule.rate_value ?? 0);
  if (rule.calc_type === "percent") return `${val}%`;
  if (rule.calc_type === "fixed_per_unit") return `${val.toLocaleString("th-TH")} บ./หน่วย`;
  return `${val.toLocaleString("th-TH")} บ./เคส`;
}

export function StaffCommissionModal({
  staff,
  rules,
  configured,
  onClose,
}: {
  staff: StaffProfile | null;
  rules: StaffCommissionRule[];
  configured: boolean;
  onClose: () => void;
}) {
  const { refreshClinicMeta, logAudit } = useClinic();

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [itemLabel, setItemLabel] = useState("");
  const [category, setCategory] = useState<CommissionCategory>("service");
  const [keyword, setKeyword] = useState("");
  const [calcType, setCalcType] = useState<CommissionCalcType>("percent");
  const [rateValue, setRateValue] = useState("10");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEditingRuleId(null);
    setItemLabel("");
    setCategory(staff?.role === "groomer" ? "grooming" : "service");
    setKeyword("");
    setCalcType("percent");
    setRateValue(String(staff?.commission_percent ?? 10));
  }, [staff]);

  useEffect(() => {
    if (!staff) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [staff, onClose]);

  if (!staff) return null;

  const staffRules = rules.filter((r) => r.staff_id === staff.id);

  function startEdit(rule: StaffCommissionRule) {
    setEditingRuleId(rule.id);
    setItemLabel(rule.item_label);
    setCategory(rule.category);
    setKeyword(rule.keyword ?? "");
    setCalcType(rule.calc_type);
    setRateValue(String(rule.rate_value));
  }

  function resetForm() {
    setEditingRuleId(null);
    setItemLabel("");
    setCategory(staff?.role === "groomer" ? "grooming" : "service");
    setKeyword("");
    setCalcType("percent");
    setRateValue("10");
  }

  async function handleAddPreset(preset: (typeof QUICK_PRESETS)[number]) {
    const supabase = getSupabaseClient();
    if (!supabase || !staff) return;

    setSaving(true);
    try {
      const { error } = await supabase.from("staff_commission_rules").insert({
        staff_id: staff.id,
        item_label: preset.item_label,
        category: preset.category,
        keyword: preset.keyword || null,
        calc_type: preset.calc_type,
        rate_value: preset.rate_value,
      });
      if (error) throw new Error(error.message);
      toast.success(`เพิ่มรายการ "${preset.item_label}" แล้ว`);
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เพิ่มรายการค่ามือไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitRule(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const rateNum = Number(rateValue);
    if (!supabase || !staff || !itemLabel.trim() || Number.isNaN(rateNum) || rateNum < 0) {
      toast.error("กรุณากรอกชื่อรายการและอัตราค่ามือให้ถูกต้อง");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        staff_id: staff.id,
        item_label: itemLabel.trim(),
        category,
        keyword: keyword.trim() || null,
        calc_type: calcType,
        rate_value: rateNum,
      };

      if (editingRuleId) {
        const { error } = await supabase
          .from("staff_commission_rules")
          .update(payload)
          .eq("id", editingRuleId);
        if (error) throw new Error(error.message);
        await logAudit({
          action: "edit_commission_rule",
          entityType: "staff_commission_rules",
          entityId: editingRuleId,
          details: `แก้ไขค่ามือ ${staff.full_name}: ${payload.item_label} (${formatRuleRate({ calc_type: calcType, rate_value: rateNum })})`,
        });
        toast.success("อัปเดตรายการค่ามือแล้ว");
      } else {
        const { error } = await supabase
          .from("staff_commission_rules")
          .insert(payload);
        if (error) throw new Error(error.message);
        await logAudit({
          action: "add_commission_rule",
          entityType: "staff_commission_rules",
          entityId: staff.id,
          details: `เพิ่มค่ามือ ${staff.full_name}: ${payload.item_label} (${formatRuleRate({ calc_type: calcType, rate_value: rateNum })})`,
        });
        toast.success("เพิ่มรายการค่ามือแล้ว");
      }

      resetForm();
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกรายการค่ามือไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRule(rule: StaffCommissionRule) {
    const supabase = getSupabaseClient();
    if (!supabase || !staff) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from("staff_commission_rules")
        .delete()
        .eq("id", rule.id);
      if (error) throw new Error(error.message);
      await logAudit({
        action: "delete_commission_rule",
        entityType: "staff_commission_rules",
        entityId: rule.id,
        details: `ลบค่ามือ ${staff.full_name}: ${rule.item_label}`,
      });
      if (editingRuleId === rule.id) resetForm();
      toast.success(`ลบรายการ "${rule.item_label}" แล้ว`);
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ลบรายการค่ามือไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ตั้งค่ามือและคอมมิชชัน"
    >
      <div className="sf-card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-[#042130]">
              ตั้งค่ารายการค่ามือ / คอมมิชชัน · {staff.full_name}
            </h3>
            <p className="text-xs text-[#535862]">
              อัตราพื้นฐาน {staff.commission_percent}% (ใช้เมื่อไม่ตรงกับเงื่อนไขเฉพาะด้านล่าง)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Quick Presets */}
          <div className="space-y-2 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[#042130]">
              <Sparkles className="h-3.5 w-3.5 text-[#0D9488]" />
              เพิ่มด่วนตามรายการมาตรฐานคลินิก (กดเพื่อเพิ่มทันที)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PRESETS.map((p) => (
                <button
                  key={p.item_label}
                  type="button"
                  disabled={saving || !configured}
                  onClick={() => void handleAddPreset(p)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-[45px] border border-[#CCCCCC] bg-white px-3 text-xs font-semibold text-[#042130] transition-colors hover:border-[#0D9488] hover:bg-[#ECF5FA]"
                >
                  <Plus className="h-3 w-3 text-[#0F766E]" />
                  <span>{p.item_label}</span>
                  <span className="text-[#0F766E]">
                    ({formatRuleRate({ calc_type: p.calc_type, rate_value: p.rate_value })})
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Add / Edit Rule Form */}
          <form
            onSubmit={handleSubmitRule}
            className="space-y-3 rounded-xl border border-[#E5E5E5] bg-white p-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#042130]">
                {editingRuleId ? "แก้ไขรายการค่ามือ" : "เพิ่มรายการค่ามือ / คอมมิชชันใหม่"}
              </p>
              {editingRuleId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  ยกเลิกการแก้ไข
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-semibold">
                  ชื่อรายการค่ามือ *
                </label>
                <Input
                  required
                  value={itemLabel}
                  onChange={(e) => setItemLabel(e.target.value)}
                  placeholder="เช่น ค่าผ่าตัดทำหมัน, ค่าขูดหินปูน"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-semibold">หมวดบริการ/สินค้า</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CommissionCategory)}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-xs sm:text-sm"
                >
                  {(Object.keys(COMMISSION_CATEGORY_LABEL) as CommissionCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {COMMISSION_CATEGORY_LABEL[cat]}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold">
                  ระบุคำในชื่อรายการ (ถ้ามี)
                </label>
                <Input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="เช่น ทำหมัน, สปา"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-semibold">วิธีคำนวณ</label>
                <select
                  value={calcType}
                  onChange={(e) => setCalcType(e.target.value as CommissionCalcType)}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-xs sm:text-sm"
                >
                  {(Object.keys(CALC_TYPE_LABEL) as CommissionCalcType[]).map((ct) => (
                    <option key={ct} value={ct}>
                      {CALC_TYPE_LABEL[ct]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-semibold">
                  {calcType === "percent" ? "อัตรา (%) *" : "จำนวนเงิน (บาท) *"}
                </label>
                <Input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={rateValue}
                  onChange={(e) => setRateValue(e.target.value)}
                />
              </div>
              <div className="flex items-end sm:col-span-3">
                <Button
                  type="submit"
                  disabled={saving || !configured}
                  className="w-full"
                >
                  <Plus className="h-4 w-4" />
                  {editingRuleId ? "บันทึกแก้ไข" : "เพิ่มรายการ"}
                </Button>
              </div>
            </div>
          </form>

          {/* Existing Rules List */}
          <div>
            <h4 className="mb-2 text-xs font-bold text-[#042130]">
              รายการค่ามือที่ตั้งไว้ ({staffRules.length} รายการ)
            </h4>
            {staffRules.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#CCCCCC] py-6 text-center text-xs text-[#666666]">
                ยังไม่มีรายการเฉพาะ ระบบจะใช้อัตราพื้นฐาน {staff.commission_percent}% ของบุคลากรนี้
              </p>
            ) : (
              <div className="divide-y divide-[#E5E5E5] rounded-xl border border-[#E5E5E5]">
                {staffRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#042130]">{rule.item_label}</span>
                        <Badge tone="neutral">
                          {COMMISSION_CATEGORY_LABEL[rule.category] ?? rule.category}
                        </Badge>
                        {rule.keyword && (
                          <Badge tone="brand">คำค้น: {rule.keyword}</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#535862]">
                        {CALC_TYPE_LABEL[rule.calc_type]}:{" "}
                        <strong className="text-[#0F766E]">{formatRuleRate(rule)}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => startEdit(rule)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        แก้ไข
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={saving}
                        onClick={() => void handleDeleteRule(rule)}
                        aria-label={`ลบ ${rule.item_label}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-[#E5E5E5] bg-[#F6F9FA] px-6 py-3">
          <Button type="button" variant="outline" onClick={onClose}>
            เสร็จสิ้น
          </Button>
        </div>
      </div>
    </div>
  );
}
