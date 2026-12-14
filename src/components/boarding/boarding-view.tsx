"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BedDouble,
  CheckCircle2,
  Database,
  LogIn,
  LogOut,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { formatCurrencyTHB, formatThaiDate } from "@/lib/utils";
import type { BoardingStay, Cage, CageZone, Owner, Pet } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PetSearchPicker } from "@/components/ui/pet-search-picker";

interface StayWithRel extends BoardingStay {
  pets?: Pick<Pet, "id" | "name" | "hn_code"> | null;
  owners?: Pick<Owner, "id" | "full_name" | "phone"> | null;
}

interface PetOption extends Pet {
  owners?: Pick<Owner, "id" | "full_name"> | null;
}

const ZONE_LABEL: Record<CageZone, string> = {
  dog_s: "โซนสุนัขเล็ก",
  dog_l: "โซนสุนัขใหญ่",
  cat: "โซนคอนโดแมว",
  isolation: "โซนแยกโรค",
  ipd: "โซนสัตว์ป่วยใน (IPD)",
};

const CAGE_STATUS_LABEL: Record<string, string> = {
  available: "ว่าง",
  occupied: "ไม่ว่าง",
  cleaning: "รอทำความสะอาด",
};

function calcNights(checkInIso: string, checkOutDate: Date): number {
  const start = new Date(checkInIso).getTime();
  const diffMs = Math.max(0, checkOutDate.getTime() - start);
  const nights = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(1, nights);
}

export function BoardingView() {
  const configured = isSupabaseConfigured();
  const [cages, setCages] = useState<Cage[]>([]);
  const [activeStays, setActiveStays] = useState<StayWithRel[]>([]);
  const [pets, setPets] = useState<PetOption[]>([]);
  const [loading, setLoading] = useState<boolean>(configured);

  // Check-in modal
  const [checkInCage, setCheckInCage] = useState<Cage | null>(null);
  const [petId, setPetId] = useState("");
  const [expectedOut, setExpectedOut] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [feedingNote, setFeedingNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const [cageRes, stayRes, petRes] = await Promise.all([
      supabase
        .from("cages")
        .select("*")
        .neq("zone", "ipd")
        .order("cage_code", { ascending: true }),
      supabase
        .from("boarding_stays")
        .select(
          "*, pets:pet_id (id, name, hn_code), owners:owner_id (id, full_name, phone)"
        )
        .eq("status", "active"),
      supabase
        .from("pets")
        .select("*, owners:owner_id (id, full_name)")
        .eq("status", "active")
        .order("name", { ascending: true }),
    ]);

    if (!cageRes.error) setCages((cageRes.data ?? []) as Cage[]);
    if (!stayRes.error) setActiveStays((stayRes.data ?? []) as StayWithRel[]);
    if (!petRes.error) setPets((petRes.data ?? []) as PetOption[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCheckIn(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const pet = pets.find((p) => p.id === petId);
    if (!supabase || !checkInCage || !pet) return;

    setSaving(true);
    try {
      const { error: stayErr } = await supabase.from("boarding_stays").insert({
        pet_id: pet.id,
        owner_id: pet.owner_id,
        cage_id: checkInCage.id,
        expected_check_out_at: new Date(`${expectedOut}T12:00:00`).toISOString(),
        daily_rate: Number(checkInCage.daily_rate),
        feeding_note: feedingNote.trim() || null,
        status: "active",
      });

      if (stayErr) throw new Error(stayErr.message);

      await supabase
        .from("cages")
        .update({ status: "occupied" })
        .eq("id", checkInCage.id);

      toast.success(`Check-in ${pet.name} เข้ากรง ${checkInCage.cage_code} แล้ว`);
      setCheckInCage(null);
      setFeedingNote("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Check-in ไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function handleCheckOut(stay: StayWithRel, cage: Cage) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const now = new Date();
      const nights = calcNights(stay.check_in_at, now);
      const total = Number((nights * Number(stay.daily_rate)).toFixed(2));

      const yyyymmdd = now.toISOString().slice(0, 10).replace(/-/g, "");
      const startOfDay = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
      const { count } = await supabase
        .from("visits")
        .select("id", { count: "exact", head: true })
        .gte("created_at", startOfDay);

      const visitNo = `VN-${yyyymmdd}-${String((count ?? 0) + 1).padStart(3, "0")}`;

      const { data: visit, error: vErr } = await supabase
        .from("visits")
        .insert({
          visit_no: visitNo,
          pet_id: stay.pet_id,
          owner_id: stay.owner_id,
          visit_type: "boarding",
          chief_complaint: `ฝากเลี้ยงกรง ${cage.cage_code} (${nights} คืน)`,
          status: "ready_for_payment",
        })
        .select()
        .single();

      if (vErr) throw new Error(vErr.message);

      await supabase.from("visit_items").insert({
        visit_id: visit.id,
        item_name: `ค่าฝากเลี้ยงกรง ${cage.cage_code}`,
        category: "boarding",
        quantity: nights,
        unit: "คืน",
        unit_price: Number(stay.daily_rate),
        discount_amount: 0,
        total_price: total,
      });

      await supabase
        .from("boarding_stays")
        .update({
          visit_id: visit.id,
          actual_check_out_at: now.toISOString(),
          status: "checked_out",
        })
        .eq("id", stay.id);

      await supabase
        .from("cages")
        .update({ status: "cleaning" })
        .eq("id", cage.id);

      toast.success(
        `Check-out สำเร็จ (${nights} คืน · ${formatCurrencyTHB(total)}) ส่งหน้าการเงินแล้ว`
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Check-out ไม่สำเร็จ");
    }
  }

  async function handleMarkClean(cageId: string) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.from("cages").update({ status: "available" }).eq("id", cageId);
    toast.success("ปรับสถานะกรงเป็นว่างแล้ว");
    await loadData();
  }

  const zones = Array.from(new Set(cages.map((c) => c.zone)));

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BedDouble className="h-5 w-5 text-[#0D9488]" />
          <h2 className="text-lg font-bold text-[#042130]">
            ผังกรงฝากเลี้ยง ({activeStays.length}/{cages.length} กรง)
          </h2>
        </div>
      </div>

      {!configured && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>ยังไม่ได้เชื่อมต่อฐานข้อมูล</span>
        </div>
      )}

      {loading ? (
        <p className="py-8 text-center text-xs text-[#666666]">กำลังโหลด...</p>
      ) : zones.length === 0 ? (
        <Card>
          <CardBody className="py-10 text-center text-sm text-[#666666]">
            ยังไม่มีข้อมูลกรงในระบบ (รัน supabase/seed.sql เพื่อสร้างกรงตัวอย่าง)
          </CardBody>
        </Card>
      ) : (
        zones.map((zone) => {
          const zoneCages = cages.filter((c) => c.zone === zone);
          return (
            <Card key={zone}>
              <CardHeader>
                <h3 className="text-sm font-bold text-[#042130]">
                  {ZONE_LABEL[zone] ?? zone}
                </h3>
              </CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {zoneCages.map((cage) => {
                    const stay = activeStays.find((s) => s.cage_id === cage.id);
                    return (
                      <div
                        key={cage.id}
                        className="flex flex-col justify-between space-y-3 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-4"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-base font-bold text-[#042130]">
                              {cage.cage_code}
                            </span>
                            <Badge
                              tone={
                                cage.status === "occupied"
                                  ? "brand"
                                  : cage.status === "cleaning"
                                    ? "danger"
                                    : "neutral"
                              }
                            >
                              {CAGE_STATUS_LABEL[cage.status]}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-[#666666]">
                            {formatCurrencyTHB(Number(cage.daily_rate))} / คืน
                          </p>

                          {stay && (
                            <div className="mt-3 rounded-lg bg-white p-2.5 text-xs">
                              <p className="font-bold text-[#042130]">
                                {stay.pets?.name} ({stay.pets?.hn_code})
                              </p>
                              <p className="text-[#535862]">
                                เข้า {formatThaiDate(stay.check_in_at)}
                              </p>
                              {stay.feeding_note && (
                                <p className="mt-1 text-[#0F766E]">
                                  {stay.feeding_note}
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        <div>
                          {cage.status === "available" && (
                            <Button
                              type="button"
                              size="sm"
                              className="w-full"
                              onClick={() => setCheckInCage(cage)}
                            >
                              <LogIn className="h-3.5 w-3.5" />
                              Check-in
                            </Button>
                          )}
                          {cage.status === "occupied" && stay && (
                            <Button
                              type="button"
                              variant="navy"
                              size="sm"
                              className="w-full"
                              onClick={() => void handleCheckOut(stay, cage)}
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              Check-out & คิดเงิน
                            </Button>
                          )}
                          {cage.status === "cleaning" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="w-full"
                              onClick={() => void handleMarkClean(cage.id)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              ทำความสะอาดเสร็จ
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardBody>
            </Card>
          );
        })
      )}

      {/* Check-in Modal */}
      {checkInCage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#042130]">
                  Check-in กรง {checkInCage.cage_code}
                </h3>
                <p className="text-xs text-[#666666]">
                  {formatCurrencyTHB(Number(checkInCage.daily_rate))} / คืน
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckInCage(null)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCheckIn} className="space-y-4 p-6">
              <PetSearchPicker
                pets={pets}
                value={petId}
                onChange={setPetId}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold">วันรับกลับโดยประมาณ *</label>
                <Input
                  required
                  type="date"
                  value={expectedOut}
                  onChange={(e) => setExpectedOut(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  หมายเหตุอาหาร / การดูแล
                </label>
                <Input
                  value={feedingNote}
                  onChange={(e) => setFeedingNote(e.target.value)}
                  placeholder="เช่น อาหารเม็ด 2 มื้อ เช้า-เย็น"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCheckInCage(null)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={saving}>
                  <Sparkles className="h-4 w-4" />
                  {saving ? "กำลังบันทึก..." : "ยืนยัน Check-in"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
