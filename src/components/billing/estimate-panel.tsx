"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { ESTIMATE_STATUS_TH } from "@/lib/labels";
import { formatCurrencyTHB, formatThaiDate } from "@/lib/utils";
import type {
  EstimateLineItem,
  Owner,
  Pet,
  TreatmentEstimate,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface EstimateWithRel extends TreatmentEstimate {
  pets?: Pick<Pet, "name" | "hn_code"> | null;
  owners?: Pick<Owner, "full_name"> | null;
}

interface PetOption extends Pet {
  owners?: Pick<Owner, "id" | "full_name"> | null;
}

interface EstimatePanelProps {
  onConvertedToBilling: () => Promise<void>;
}

export function EstimatePanel({ onConvertedToBilling }: EstimatePanelProps) {
  const configured = isSupabaseConfigured();
  const [estimates, setEstimates] = useState<EstimateWithRel[]>([]);
  const [pets, setPets] = useState<PetOption[]>([]);

  const [petId, setPetId] = useState("");
  const [title, setTitle] = useState("ประเมินค่าผ่าตัดและพักฟื้น");
  const [lines, setLines] = useState<EstimateLineItem[]>([
    { item_name: "ค่าตรวจและประเมินก่อนผ่าตัด", quantity: 1, unit: "ครั้ง", unit_price: 300, total_price: 300 },
  ]);
  const [newItemName, setNewItemName] = useState("");
  const [newQty, setNewQty] = useState("1");
  const [newPrice, setNewPrice] = useState("0");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const [estRes, petRes] = await Promise.all([
      supabase
        .from("treatment_estimates")
        .select("*, pets:pet_id (name, hn_code), owners:owner_id (full_name)")
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("pets")
        .select("*, owners:owner_id (id, full_name)")
        .eq("status", "active")
        .order("name", { ascending: true }),
    ]);
    if (!estRes.error) setEstimates((estRes.data ?? []) as EstimateWithRel[]);
    if (!petRes.error) setPets((petRes.data ?? []) as PetOption[]);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleAddLine() {
    const qty = Number(newQty) || 1;
    const price = Number(newPrice) || 0;
    if (!newItemName.trim()) return;
    setLines((prev) => [
      ...prev,
      {
        item_name: newItemName.trim(),
        quantity: qty,
        unit: "รายการ",
        unit_price: price,
        total_price: Number((qty * price).toFixed(2)),
      },
    ]);
    setNewItemName("");
    setNewQty("1");
    setNewPrice("0");
  }

  const totalEstimate = lines.reduce((s, l) => s + l.total_price, 0);

  async function handleCreateEstimate(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const pet = pets.find((p) => p.id === petId);
    if (!supabase || !pet || lines.length === 0) {
      toast.error("กรุณาเลือกสัตว์เลี้ยงและเพิ่มรายการอย่างน้อย 1 รายการ");
      return;
    }

    setSaving(true);
    try {
      const estNo = `EST-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${String(
        estimates.length + 1
      ).padStart(3, "0")}`;

      const { error } = await supabase.from("treatment_estimates").insert({
        estimate_no: estNo,
        pet_id: pet.id,
        owner_id: pet.owner_id,
        title: title.trim() || "ใบประเมินค่ารักษา",
        items_json: lines,
        total_amount: totalEstimate,
        status: "draft",
      });
      if (error) throw new Error(error.message);
      toast.success(`สร้างใบประเมิน ${estNo} เรียบร้อย`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "สร้างใบประเมินไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove(est: EstimateWithRel) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase
      .from("treatment_estimates")
      .update({
        status: "approved",
        approved_by_name: est.owners?.full_name ?? "เจ้าของสัตว์",
        approved_at: new Date().toISOString(),
      })
      .eq("id", est.id);
    toast.success(`อนุมัติใบประเมิน ${est.estimate_no} แล้ว`);
    await loadData();
  }

  async function handleConvertToBill(est: EstimateWithRel) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const today = new Date();
      const yyyymmdd = today.toISOString().slice(0, 10).replace(/-/g, "");
      const startOfDay = `${today.toISOString().slice(0, 10)}T00:00:00.000Z`;
      const { count } = await supabase
        .from("visits")
        .select("id", { count: "exact", head: true })
        .gte("created_at", startOfDay);

      const visitNo = `VN-${yyyymmdd}-${String((count ?? 0) + 1).padStart(3, "0")}`;
      const { data: visit, error: vErr } = await supabase
        .from("visits")
        .insert({
          visit_no: visitNo,
          pet_id: est.pet_id,
          owner_id: est.owner_id,
          visit_type: "opd",
          chief_complaint: `จากใบประเมิน ${est.estimate_no}: ${est.title}`,
          status: "ready_for_payment",
        })
        .select()
        .single();
      if (vErr) throw new Error(vErr.message);

      const itemsToInsert = (est.items_json ?? []).map((it) => ({
        visit_id: visit.id,
        item_name: it.item_name,
        category: "service",
        quantity: it.quantity,
        unit: it.unit,
        unit_price: it.unit_price,
        discount_amount: 0,
        total_price: it.total_price,
      }));

      if (itemsToInsert.length > 0) {
        await supabase.from("visit_items").insert(itemsToInsert);
      }

      await supabase
        .from("treatment_estimates")
        .update({ status: "converted", visit_id: visit.id })
        .eq("id", est.id);

      toast.success(`แปลง ${est.estimate_no} เป็นบิลรอชำระเงินแล้ว`);
      await loadData();
      await onConvertedToBilling();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "แปลงเป็นบิลไม่สำเร็จ");
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#0D9488]" />
            <h3 className="text-sm font-bold text-[#042130]">
              สร้างใบประเมินค่ารักษา
            </h3>
          </div>
          <span className="text-sm font-bold text-[#0F766E]">
            รวมประเมิน {formatCurrencyTHB(totalEstimate)}
          </span>
        </CardHeader>
        <CardBody>
          <form onSubmit={handleCreateEstimate} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select
                required
                value={petId}
                onChange={(e) => setPetId(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
              >
                <option value="">เลือกสัตว์เลี้ยง...</option>
                {pets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.hn_code}) · {p.owners?.full_name ?? ""}
                  </option>
                ))}
              </select>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="หัวข้อใบประเมิน"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-xl bg-[#F6F9FA] p-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <Input
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="ชื่อรายการประเมิน..."
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  type="number"
                  min="1"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  placeholder="จำนวน"
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  type="number"
                  min="0"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  placeholder="ราคา"
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddLine}
                  className="w-full"
                >
                  <Plus className="h-4 w-4" />
                  เพิ่ม
                </Button>
              </div>
            </div>

            <ul className="divide-y divide-[#E5E5E5] text-sm">
              {lines.map((line, idx) => (
                <li
                  key={`${line.item_name}-${idx}`}
                  className="flex items-center justify-between py-2"
                >
                  <span>
                    {line.item_name} ({line.quantity} {line.unit})
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold">
                      {formatCurrencyTHB(line.total_price)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-red-600 hover:text-red-800"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex justify-end">
              <Button type="submit" disabled={saving || !configured}>
                {saving ? "กำลังบันทึก..." : "บันทึกใบประเมินราคา"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-sm font-bold text-[#042130]">
            รายการใบประเมินราคา ({estimates.length})
          </h3>
        </CardHeader>
        <CardBody>
          {estimates.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#666666]">
              ยังไม่มีใบประเมินค่ารักษา
            </p>
          ) : (
            <div className="divide-y divide-[#E5E5E5]">
              {estimates.map((est) => (
                <div
                  key={est.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#042130]">
                        {est.estimate_no}
                      </span>
                      <Badge tone={est.status === "approved" ? "brand" : "neutral"}>
                        {ESTIMATE_STATUS_TH[est.status] ?? est.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-[#535862]">
                      {est.title} · {est.pets?.name ?? "-"} ·{" "}
                      {formatThaiDate(est.created_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#0F766E]">
                      {formatCurrencyTHB(Number(est.total_amount))}
                    </span>
                    {est.status === "draft" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleApprove(est)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        เจ้าของอนุมัติ
                      </Button>
                    )}
                    {est.status === "approved" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleConvertToBill(est)}
                      >
                        <Send className="h-3.5 w-3.5" />
                        แปลงเป็นบิล
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
