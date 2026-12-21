"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Database,
  Plus,
  Scissors,
  Send,
  Tv,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useRealtimeTable } from "@/lib/use-realtime-table";
import { nextDocNo } from "@/lib/enterprise-tx";
import { sendLineNotification } from "@/lib/line-client";
import { useClinic } from "@/contexts/clinic-context";
import { formatCurrencyTHB, getBangkokStartOfDayIso, getBangkokTodayIso } from "@/lib/utils";
import type { GroomingOrder, GroomingStatus, Owner, Pet } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PetSearchPicker } from "@/components/ui/pet-search-picker";

interface GroomingWithRel extends GroomingOrder {
  pets?: Pick<Pet, "id" | "name" | "hn_code"> | null;
  owners?: Pick<Owner, "id" | "full_name" | "phone" | "line_user_id"> | null;
}

interface PetOption extends Pet {
  owners?: Pick<Owner, "id" | "full_name"> | null;
}

const ACTIVE_COLUMNS: Array<{ status: GroomingStatus; label: string; next?: GroomingStatus }> = [
  { status: "waiting", label: "รอคิว", next: "bathing" },
  { status: "bathing", label: "อาบน้ำ", next: "drying" },
  { status: "drying", label: "เป่าขน/ตัดแต่ง", next: "ready" },
  { status: "ready", label: "เสร็จพร้อมรับ" },
];

export function GroomingView() {
  const configured = isSupabaseConfigured();
  const { settings, staffList, currentStaff, activeBranchId, refreshQueueCounts } = useClinic();
  const groomers = staffList.filter((s) => s.role === "groomer" || s.role === "admin");

  const [orders, setOrders] = useState<GroomingWithRel[]>([]);
  const [boardTab, setBoardTab] = useState<"active" | "completed">("active");
  const [pets, setPets] = useState<PetOption[]>([]);
  const [loading, setLoading] = useState<boolean>(configured);

  const [addOpen, setAddOpen] = useState(false);
  const [petId, setPetId] = useState("");
  const [groomerId, setGroomerId] = useState("");
  const [details, setDetails] = useState("อาบน้ำ-เป่าขน");
  const [specialNote, setSpecialNote] = useState("");
  const [estPrice, setEstPrice] = useState("350");
  const [saving, setSaving] = useState(false);

  // Auto-select logged-in staff as groomer if eligible
  useEffect(() => {
    if (!groomerId && groomers.some((g) => g.id === currentStaff.id)) {
      setGroomerId(currentStaff.id);
    }
  }, [currentStaff.id, groomerId, groomers]);

  const loadData = useCallback(async (silent = false) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);
    const startOfDay = getBangkokStartOfDayIso();

    let ordQ = supabase
      .from("grooming_orders")
      .select(
        "*, pets:pet_id (id, name, hn_code), owners:owner_id (id, full_name, phone, line_user_id)"
      )
      .gte("created_at", startOfDay)
      .neq("status", "cancelled")
      .order("created_at", { ascending: true });

    if (activeBranchId !== "all") {
      ordQ = ordQ.eq("branch_id", activeBranchId);
    }

    const [ordRes, petRes] = await Promise.all([
      ordQ,
      supabase
        .from("pets")
        .select("*, owners:owner_id (id, full_name)")
        .eq("status", "active")
        .order("name", { ascending: true }),
    ]);

    if (!ordRes.error) setOrders((ordRes.data ?? []) as GroomingWithRel[]);
    if (!petRes.error) setPets((petRes.data ?? []) as PetOption[]);
    if (!silent) setLoading(false);
  }, [activeBranchId]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useRealtimeTable({
    channelName: "zervy-grooming-live",
    tables: ["grooming_orders"],
    onChange: () => loadData(true),
    pollIntervalMs: 12000,
    enabled: configured,
  });

  async function handleAddOrder(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const pet = pets.find((p) => p.id === petId);
    if (!supabase || !pet) return;

    setSaving(true);
    try {
      const queueNo = `G-${String(orders.length + 1).padStart(3, "0")}`;
      const chosenGroomer = groomers.find((g) => g.id === groomerId);
      const targetBranchId =
        activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId;
      const { error } = await supabase.from("grooming_orders").insert({
        branch_id: targetBranchId,
        queue_no: queueNo,
        pet_id: pet.id,
        owner_id: pet.owner_id,
        groomer_staff_id:
          chosenGroomer && !chosenGroomer.id.startsWith("local-")
            ? chosenGroomer.id
            : null,
        groomer_name: chosenGroomer?.full_name ?? null,
        service_details: details.trim() || "อาบน้ำ-ตัดขน",
        special_note: specialNote.trim() || null,
        estimated_price: Number(estPrice) || 0,
        status: "waiting",
      });
      if (error) throw new Error(error.message);
      toast.success(`เปิดคิว ${queueNo} แล้ว`);
      setAddOpen(false);
      setSpecialNote("");
      await Promise.all([loadData(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เปิดคิวไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function handleNotifyReady(order: GroomingWithRel) {
    const supabase = getSupabaseClient();
    const res = await sendLineNotification({
      lineUserId: order.owners?.line_user_id,
      recipientLabel: `${order.owners?.full_name ?? ""} (${order.owners?.phone ?? ""})`,
      message: `แจ้งเตือน ${settings.clinic_name || "Zervy Vet"}: น้อง ${order.pets?.name ?? ""} อาบน้ำ-ตัดขนเสร็จเรียบร้อยแล้ว พร้อมรับกลับได้เลยครับ (คิว ${order.queue_no})`,
      refType: "grooming",
      refId: order.id,
    });
    if (res.ok) {
      if (supabase) {
        await supabase
          .from("grooming_orders")
          .update({ notified_ready: true })
          .eq("id", order.id);
      }
      toast.success(
        res.status === "sent"
          ? "แจ้งเจ้าของผ่าน LINE แล้ว"
          : res.note || "บันทึกการแจ้งเจ้าของแล้ว"
      );
      await loadData();
    } else {
      toast.error(res.note || "ส่งแจ้งเตือนไม่สำเร็จ");
    }
  }

  async function handleAdvance(order: GroomingWithRel, nextStatus: GroomingStatus) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase
      .from("grooming_orders")
      .update({ status: nextStatus })
      .eq("id", order.id);
    await Promise.all([loadData(), refreshQueueCounts()]);
  }

  async function handleSendToBilling(order: GroomingWithRel) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const yyyymmdd = getBangkokTodayIso().replace(/-/g, "");
      const visitNo = await nextDocNo(supabase, {
        prefix: "VN",
        dateKey: yyyymmdd,
        pad: 3,
      });

      const { data: visit, error: vErr } = await supabase
        .from("visits")
        .insert({
          branch_id:
            order.branch_id ??
            (activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId),
          visit_no: visitNo,
          pet_id: order.pet_id,
          owner_id: order.owner_id,
          visit_type: "grooming",
          chief_complaint: order.service_details,
          status: "ready_for_payment",
        })
        .select()
        .single();

      if (vErr) throw new Error(vErr.message);

      const price = Number(order.estimated_price || 0);
      await supabase.from("visit_items").insert({
        visit_id: visit.id,
        item_name: `อาบน้ำ-ตัดขน (${order.service_details})`,
        category: "grooming",
        quantity: 1,
        unit: "ครั้ง",
        unit_price: price,
        discount_amount: 0,
        total_price: price,
      });

      await supabase
        .from("grooming_orders")
        .update({ visit_id: visit.id, status: "completed" })
        .eq("id", order.id);

      toast.success(`ส่งคิว ${order.queue_no} ไปหน้าการเงินและย้ายเข้าเสร็จสิ้นแล้ว`);
      await Promise.all([loadData(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งคิดเงินไม่สำเร็จ");
    }
  }

  const activeOrders = orders.filter((o) => o.status !== "completed");
  const completedOrders = orders.filter((o) => o.status === "completed");

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Scissors className="h-5 w-5 text-[#0D9488]" />
            <h2 className="text-lg font-bold text-[#042130]">
              บอร์ดคิวอาบน้ำ-ตัดขน ({activeOrders.length})
            </h2>
          </div>

          <div className="inline-flex rounded-[45px] border border-[#E5E5E5] bg-white p-1">
            <button
              type="button"
              onClick={() => setBoardTab("active")}
              className={`min-h-[36px] rounded-[45px] px-4 text-xs font-semibold ${
                boardTab === "active" ? "bg-[#0F766E] text-white" : "text-[#535862]"
              }`}
            >
              กำลังดำเนินการ ({activeOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setBoardTab("completed")}
              className={`min-h-[36px] rounded-[45px] px-4 text-xs font-semibold ${
                boardTab === "completed" ? "bg-[#0F766E] text-white" : "text-[#535862]"
              }`}
            >
              เสร็จสิ้นวันนี้ ({completedOrders.length})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={
              activeBranchId !== "all"
                ? `/queue-tv?branch=${encodeURIComponent(activeBranchId)}`
                : "/queue-tv"
            }
            target="_blank"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[45px] border border-[#CCCCCC] bg-white px-3.5 text-xs font-semibold text-[#042130] transition-colors hover:border-[#0D9488] hover:text-[#0F766E]"
            title="เปิดหน้าจอทีวีเรียกคิว"
          >
            <Tv className="h-4 w-4 text-[#0D9488]" />
            <span className="hidden sm:inline">จอ TV เรียกคิว</span>
          </Link>
          <Button type="button" onClick={() => setAddOpen(true)} disabled={!configured}>
            <Plus className="h-4 w-4" />
            เปิดคิวใหม่
          </Button>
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

      {/* 4-Column Active Kanban Board (completed orders move cleanly to Completed Today tab) */}
      {boardTab === "active" ? (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {ACTIVE_COLUMNS.map((col) => {
          const colOrders = activeOrders.filter((o) => o.status === col.status);
          return (
            <Card key={col.status} className="flex flex-col">
              <CardHeader className="py-3">
                <span className="text-xs font-bold text-[#042130]">
                  {col.label}
                </span>
                <Badge tone="neutral">{colOrders.length}</Badge>
              </CardHeader>
              <CardBody className="flex-1 space-y-3 p-3">
                {loading ? (
                  <p className="py-4 text-center text-xs text-[#666666]">...</p>
                ) : colOrders.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#666666]">ว่าง</p>
                ) : (
                  colOrders.map((order) => (
                    <div
                      key={order.id}
                      className="space-y-2 rounded-lg border border-[#E5E5E5] bg-[#F6F9FA] p-3"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <Badge tone="brand">{order.queue_no}</Badge>
                        <span className="text-xs font-bold text-[#0F766E]">
                          {formatCurrencyTHB(Number(order.estimated_price))}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#042130]">
                        {order.pets?.name ?? "-"}
                      </p>
                      <p className="text-xs text-[#535862]">
                        {order.service_details}
                      </p>
                      {order.groomer_name && (
                        <p className="text-[11px] text-[#666666]">
                          ช่าง: {order.groomer_name}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {col.status === "ready" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleNotifyReady(order)}
                            className="w-full"
                          >
                            <Bell className="h-3 w-3" />
                            {order.notified_ready ? "แจ้ง LINE แล้ว" : "แจ้ง LINE พร้อมรับ"}
                          </Button>
                        )}
                        {col.next && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleAdvance(order, col.next!)}
                            className="flex-1"
                          >
                            ถัดไป
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                        )}
                        {col.status === "ready" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleSendToBilling(order)}
                            className="w-full"
                          >
                            <Send className="h-3 w-3" />
                            ส่งคิดเงิน & จบงาน
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
      ) : (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-bold text-[#042130]">
              คิวอาบน้ำ-ตัดขนที่เสร็จสิ้นและส่งคิดเงินแล้ววันนี้ ({completedOrders.length})
            </h3>
          </CardHeader>
          <CardBody>
            {completedOrders.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">
                ยังไม่มีคิวที่เสร็จสิ้นวันนี้
              </p>
            ) : (
              <div className="divide-y divide-[#E5E5E5]">
                {completedOrders.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone="neutral">{order.queue_no}</Badge>
                        <span className="text-sm font-bold text-[#042130]">
                          {order.pets?.name ?? "-"}
                        </span>
                        <span className="text-xs text-[#535862]">
                          · เจ้าของ {order.owners?.full_name ?? "-"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#666666]">
                        {order.service_details}
                        {order.groomer_name ? ` · ช่าง ${order.groomer_name}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#0F766E]">
                        {formatCurrencyTHB(Number(order.estimated_price))}
                      </span>
                      <Badge tone="brand">ส่งการเงินแล้ว</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Add Grooming Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <h3 className="text-base font-bold text-[#042130]">
                เปิดคิวอาบน้ำ-ตัดขน
              </h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddOrder} className="space-y-4 p-6">
              <PetSearchPicker
                pets={pets}
                value={petId}
                onChange={setPetId}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold">ช่างผู้ดูแล (คำนวณค่ามือ)</label>
                <select
                  value={groomerId}
                  onChange={(e) => setGroomerId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                >
                  <option value="">ไม่ระบุช่าง</option>
                  {groomers.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.full_name} ({g.commission_percent}%)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">บริการ *</label>
                <Input
                  required
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ราคาประเมิน (บาท)</label>
                <Input
                  type="number"
                  min="0"
                  value={estPrice}
                  onChange={(e) => setEstPrice(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">หมายเหตุ</label>
                <Input
                  value={specialNote}
                  onChange={(e) => setSpecialNote(e.target.value)}
                  placeholder="เช่น ขนพันกัน, แพ้แชมพูสูตรปกติ"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddOpen(false)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "กำลังบันทึก..." : "เปิดคิว"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
