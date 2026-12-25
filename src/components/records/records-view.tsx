"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Database,
  ExternalLink,
  PawPrint,
  Pencil,
  Phone,
  Plus,
  QrCode,
  Search,
  Stethoscope,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { toast } from "sonner";
import {
  getSupabaseClient,
  isRealSupabaseConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase";
import { nextDocNo } from "@/lib/enterprise-tx";
import { useClinic } from "@/contexts/clinic-context";
import { GENDER_SYMBOL, MEMBER_TIER_TH } from "@/lib/labels";
import {
  formatCurrencyTHB,
  formatThaiDate,
  getBangkokStartOfDayIso,
  getBangkokTodayIso,
} from "@/lib/utils";
import type { Owner, Pet } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { OwnerModal, type OwnerFormValues } from "./owner-modal";
import { PetModal, type PetFormValues } from "./pet-modal";

const SPECIES_LABEL: Record<string, string> = {
  dog: "สุนัข",
  cat: "แมว",
  exotic: "สัตว์พิเศษ",
  other: "อื่นๆ",
};

function generateNextCode(prefix: string, existingCodes: string[]): string {
  let maxNum = 0;
  for (const code of existingCodes) {
    const match = code.match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}

export function RecordsView() {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const { logAudit, refreshQueueCounts, activeBranchId, currentStaff } = useClinic();
  const [owners, setOwners] = useState<Owner[]>([]);
  const [pets, setPets] = useState<Pet[]>([]);
  const [loading, setLoading] = useState<boolean>(configured);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [selectedOwnerId, setSelectedOwnerId] = useState<string | null>(null);

  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [editingOwner, setEditingOwner] = useState<Owner | null>(null);
  const [savingOwner, setSavingOwner] = useState(false);

  const [petModalOpen, setPetModalOpen] = useState(false);
  const [editingPet, setEditingPet] = useState<Pet | null>(null);
  const [savingPet, setSavingPet] = useState(false);

  const [sendingOpdPetId, setSendingOpdPetId] = useState<string | null>(null);
  const [portalPet, setPortalPet] = useState<{ pet: Pet; qrDataUrl: string; url: string } | null>(null);

  // Deposit Top-up / Refund modal
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositType, setDepositType] = useState<"deposit_in" | "refund">("deposit_in");
  const [depositAmount, setDepositAmount] = useState("");
  const [depositNote, setDepositNote] = useState("");
  const [savingDeposit, setSavingDeposit] = useState(false);

  async function handleSaveDeposit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const amt = Number(depositAmount);
    if (!supabase || !selectedOwner || !amt || amt <= 0) {
      toast.error("กรุณาระบุจำนวนเงินที่ถูกต้อง");
      return;
    }

    const currentBal = Number(selectedOwner.deposit_balance ?? 0);
    if (depositType === "refund" && amt > currentBal) {
      toast.error("ยอดคืนมัดจำมากกว่ายอดคงเหลือ");
      return;
    }

    setSavingDeposit(true);
    try {
      const signedAmt = depositType === "deposit_in" ? amt : -amt;
      const nextBal = Number((currentBal + signedAmt).toFixed(2));

      const { error: depErr } = await supabase.from("owner_deposits").insert({
        owner_id: selectedOwner.id,
        amount: signedAmt,
        transaction_type: depositType,
        payment_method: "cash",
        note:
          depositNote.trim() ||
          (depositType === "deposit_in" ? "เติมเงินมัดจำ" : "คืนเงินมัดจำ"),
      });
      if (depErr) throw new Error(depErr.message);

      await supabase
        .from("owners")
        .update({ deposit_balance: nextBal, updated_at: new Date().toISOString() })
        .eq("id", selectedOwner.id);

      toast.success(
        depositType === "deposit_in"
          ? `เติมเงินมัดจำ +${formatCurrencyTHB(amt)} แล้ว`
          : `คืนเงินมัดจำ ${formatCurrencyTHB(amt)} แล้ว`
      );
      setDepositOpen(false);
      setDepositAmount("");
      setDepositNote("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกเงินมัดจำไม่สำเร็จ");
    } finally {
      setSavingDeposit(false);
    }
  }

  async function handleOpenPortalQr(pet: Pet) {
    let token = pet.passport_token?.trim() || "";
    const supabase = getSupabaseClient();
    if (!token && supabase) {
      const generated =
        typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
          ? Array.from(crypto.getRandomValues(new Uint8Array(8)))
              .map((b) => b.toString(16).padStart(2, "0"))
              .join("")
          : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 8)}`;
      const { error } = await supabase
        .from("pets")
        .update({ passport_token: generated })
        .eq("id", pet.id);
      if (!error) {
        token = generated;
        setPets((prev) =>
          prev.map((p) => (p.id === pet.id ? { ...p, passport_token: generated } : p))
        );
      }
    }
    const base = `${window.location.origin}/portal/${encodeURIComponent(pet.hn_code)}`;
    const url = token ? `${base}?k=${encodeURIComponent(token)}` : base;
    const qrDataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
    setPortalPet({ pet: token ? { ...pet, passport_token: token } : pet, qrDataUrl, url });
  }

  const [totalOwnersCount, setTotalOwnersCount] = useState(0);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const isRealDb = isRealSupabaseConfigured() && typeof window !== "undefined";

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  const loadData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const q = debouncedQuery;
      // Check if we can use Supabase server-side search/pagination cleanly (works on real Supabase & falls back smoothly on Demo)
      const qSafe = q.replace(/[%_,()]/g, " ").trim();

      let matchedOwnerIdsFromPets: string[] = [];
      if (qSafe && isRealDb) {
        const petSearch = await supabase
          .from("pets")
          .select("owner_id")
          .or(`name.ilike.%${qSafe}%,hn_code.ilike.%${qSafe}%`)
          .limit(100);
        if (!petSearch.error && Array.isArray(petSearch.data)) {
          matchedOwnerIdsFromPets = Array.from(
            new Set(
              (petSearch.data as Array<{ owner_id: string }>).map(
                (r) => r.owner_id
              )
            )
          );
        }
      }

      let ownersQuery = supabase
        .from("owners")
        .select("*", { count: "exact" })
        .neq("member_code", "MEM-WALKIN")
        .order("created_at", { ascending: false });

      if (qSafe && typeof ownersQuery.or === "function") {
        const orClauses = [
          `full_name.ilike.%${qSafe}%`,
          `phone.ilike.%${qSafe}%`,
          `member_code.ilike.%${qSafe}%`,
          ...(matchedOwnerIdsFromPets.length > 0
            ? [`id.in.(${matchedOwnerIdsFromPets.join(",")})`]
            : []),
        ];
        ownersQuery = ownersQuery.or(orClauses.join(","));
      }

      if (typeof ownersQuery.range === "function") {
        ownersQuery = ownersQuery.range(0, Math.max(29, visibleLimit - 1));
      }

      const ownersRes = await ownersQuery;
      if (ownersRes.error) throw new Error(ownersRes.error.message);

      const loadedOwners = ((ownersRes.data ?? []) as Owner[]).filter(
        (o) => o.member_code !== "MEM-WALKIN"
      );
      setTotalOwnersCount(
        typeof ownersRes.count === "number" ? ownersRes.count : loadedOwners.length
      );

      let loadedPets: Pet[] = [];
      if (loadedOwners.length > 0) {
        const ownerIds = loadedOwners.map((o) => o.id);
        const petsBase = supabase
          .from("pets")
          .select("*")
          .order("created_at", { ascending: false });
        const petsRes =
          typeof petsBase.in === "function"
            ? await petsBase.in("owner_id", ownerIds)
            : await petsBase;
        if (petsRes.error) throw new Error(petsRes.error.message);
        loadedPets = (petsRes.data ?? []) as Pet[];
      }

      setOwners(loadedOwners);
      setPets(loadedPets);
      setSelectedOwnerId((prev) =>
        prev && loadedOwners.some((o) => o.id === prev)
          ? prev
          : (loadedOwners[0]?.id ?? null)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดเวชระเบียนไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, visibleLimit, isRealDb]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const petsByOwner = useMemo(() => {
    const map = new Map<string, Pet[]>();
    for (const pet of pets) {
      const list = map.get(pet.owner_id) ?? [];
      list.push(pet);
      map.set(pet.owner_id, list);
    }
    return map;
  }, [pets]);

  const filteredOwners = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return owners;
    return owners.filter((owner) => {
      const ownerPets = petsByOwner.get(owner.id) ?? [];
      const ownerMatch =
        owner.full_name.toLowerCase().includes(q) ||
        owner.phone.toLowerCase().includes(q) ||
        owner.member_code.toLowerCase().includes(q);
      const petMatch = ownerPets.some(
        (pet) =>
          pet.name.toLowerCase().includes(q) ||
          pet.hn_code.toLowerCase().includes(q)
      );
      return ownerMatch || petMatch;
    });
  }, [owners, petsByOwner, query]);

  const visibleOwners = useMemo(
    () => filteredOwners.slice(0, visibleLimit),
    [filteredOwners, visibleLimit]
  );

  const selectedOwner =
    owners.find((o) => o.id === selectedOwnerId) ?? filteredOwners[0] ?? null;

  const selectedOwnerPets = selectedOwner
    ? (petsByOwner.get(selectedOwner.id) ?? [])
    : [];

  async function handleSaveOwner(values: OwnerFormValues) {
    const supabase = getSupabaseClient();
    if (!supabase) {
      toast.error("กรุณาเชื่อมต่อ Supabase ก่อนบันทึกข้อมูล");
      return;
    }

    setSavingOwner(true);
    try {
      if (editingOwner) {
        const updatePayload: Record<string, unknown> = {
          full_name: values.full_name,
          phone: values.phone,
          line_id: values.line_id || null,
          tax_id: values.tax_id || null,
          address: values.address || null,
          member_tier: values.member_tier,
          discount_percent: values.discount_percent,
          deposit_balance: values.deposit_balance,
          updated_at: new Date().toISOString(),
        };
        let { error: err } = await supabase
          .from("owners")
          .update(updatePayload)
          .eq("id", editingOwner.id);

        if (err && err.message.includes("tax_id")) {
          delete updatePayload.tax_id;
          const retry = await supabase
            .from("owners")
            .update(updatePayload)
            .eq("id", editingOwner.id);
          err = retry.error;
        }

        if (err) throw new Error(err.message);
        toast.success("อัปเดตข้อมูลเจ้าของแล้ว");
      } else {
        const memberCode = await nextDocNo(supabase, {
          prefix: "MEM",
          pad: 4,
          fallback: () =>
            generateNextCode(
              "MEM",
              owners.map((o) => o.member_code)
            ),
        });
        const insertPayload: Record<string, unknown> = {
          member_code: memberCode,
          full_name: values.full_name,
          phone: values.phone,
          line_id: values.line_id || null,
          tax_id: values.tax_id || null,
          address: values.address || null,
          member_tier: values.member_tier,
          discount_percent: values.discount_percent,
          deposit_balance: values.deposit_balance,
        };
        let { data, error: err } = await supabase
          .from("owners")
          .insert(insertPayload)
          .select()
          .single();

        if (err && err.message.includes("tax_id")) {
          delete insertPayload.tax_id;
          const retry = await supabase
            .from("owners")
            .insert(insertPayload)
            .select()
            .single();
          data = retry.data;
          err = retry.error;
        }

        if (err) throw new Error(err.message);
        toast.success(`เพิ่มเจ้าของ ${memberCode} เรียบร้อย`);
        if (data?.id) setSelectedOwnerId(data.id);
      }

      setOwnerModalOpen(false);
      setEditingOwner(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกเจ้าของไม่สำเร็จ");
    } finally {
      setSavingOwner(false);
    }
  }

  async function handleSavePet(values: PetFormValues) {
    const supabase = getSupabaseClient();
    if (!supabase || !selectedOwner) {
      toast.error("กรุณาเชื่อมต่อ Supabase และเลือกเจ้าของก่อน");
      return;
    }

    setSavingPet(true);
    try {
      let photoUrl = editingPet?.photo_url ?? null;

      if (values.photoFile) {
        const ext = values.photoFile.name.split(".").pop() || "jpg";
        const filePath = `pets/${selectedOwner.id}/${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("clinic-media")
          .upload(filePath, values.photoFile, { upsert: true });

        if (uploadErr) {
          throw new Error(`อัปโหลดรูปไม่สำเร็จ: ${uploadErr.message}`);
        }
        const { data: pub } = supabase.storage
          .from("clinic-media")
          .getPublicUrl(filePath);
        photoUrl = pub.publicUrl;
      }

      const payload: Record<string, unknown> = {
        name: values.name,
        species: values.species,
        breed: values.breed || null,
        gender: values.gender,
        is_neutered: values.is_neutered,
        dob: values.dob || null,
        weight_kg: values.weight_kg ? Number(values.weight_kg) : null,
        allergies: values.allergies || null,
        photo_url: photoUrl,
      };

      if (editingPet) {
        payload.status = values.status;
        if (values.status === "deceased") {
          payload.deceased_at = values.deceased_at || new Date().toISOString().slice(0, 10);
        } else {
          payload.deceased_at = null;
        }

        let { error: err } = await supabase
          .from("pets")
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq("id", editingPet.id);

        // Graceful fallback if deceased_at column not yet migrated
        if (err && err.message.includes("deceased_at")) {
          delete payload.deceased_at;
          const retry = await supabase
            .from("pets")
            .update({ ...payload, updated_at: new Date().toISOString() })
            .eq("id", editingPet.id);
          err = retry.error;
        }

        if (err) throw new Error(err.message);

        if (values.status === "deceased" && editingPet.status !== "deceased") {
          const todayIso = new Date().toISOString().slice(0, 10);
          await supabase
            .from("appointments")
            .update({ status: "cancelled" })
            .eq("pet_id", editingPet.id)
            .gte("appointment_date", todayIso)
            .neq("status", "completed");

          await logAudit({
            action: "mark_pet_deceased",
            entityType: "pets",
            entityId: editingPet.hn_code,
            details: `ปรับสถานะ ${values.name} (${editingPet.hn_code}) เป็นเสียชีวิต และยกเลิกนัดหมาย/เตือนวัคซีนอัตโนมัติ`,
          });

          toast.success(
            `อัปเดตสถานะ ${values.name} เป็นเสียชีวิต และยกเลิกนัดหมายที่ค้างอยู่แล้ว`
          );
        } else {
          toast.success("อัปเดตข้อมูลสัตว์เลี้ยงแล้ว");
        }
      } else {
        const hnCode = await nextDocNo(supabase, {
          prefix: "HN",
          pad: 4,
          fallback: () =>
            generateNextCode(
              "HN",
              pets.map((p) => p.hn_code)
            ),
        });
        const { error: err } = await supabase.from("pets").insert({
          ...payload,
          owner_id: selectedOwner.id,
          hn_code: hnCode,
          status: "active",
        });

        if (err) throw new Error(err.message);
        toast.success(`ลงทะเบียนสัตว์เลี้ยง ${hnCode} เรียบร้อย`);
      }

      setPetModalOpen(false);
      setEditingPet(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกสัตว์เลี้ยงไม่สำเร็จ");
    } finally {
      setSavingPet(false);
    }
  }

  async function handleSendToOpd(pet: Pet) {
    const supabase = getSupabaseClient();
    if (!supabase) {
      toast.error("กรุณาเชื่อมต่อ Supabase ก่อนส่งคิว OPD");
      return;
    }

    setSendingOpdPetId(pet.id);
    try {
      const yyyymmdd = getBangkokTodayIso().replace(/-/g, "");
      const visitNo = await nextDocNo(supabase, {
        prefix: "VN",
        dateKey: yyyymmdd,
        pad: 3,
      });
      const targetBranchId =
        activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId;

      const { error: insertErr } = await supabase.from("visits").insert({
        branch_id: targetBranchId,
        visit_no: visitNo,
        pet_id: pet.id,
        owner_id: pet.owner_id,
        visit_type: "opd",
        status: "waiting",
        weight_kg: pet.weight_kg,
      });

      if (insertErr) throw new Error(insertErr.message);
      void refreshQueueCounts();
      toast.success(`ส่ง ${pet.name} เข้าคิว OPD (${visitNo}) แล้ว`, {
        action: {
          label: "เปิดห้องตรวจ OPD",
          onClick: () => router.push("/opd"),
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งเข้าคิว OPD ไม่สำเร็จ");
    } finally {
      setSendingOpdPetId(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      {/* Top toolbar: Quick Search + Add Owner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleLimit(50);
            }}
            placeholder="ค้นหาชื่อ, เบอร์โทร, MEM-, ชื่อสัตว์, HN-"
            className="pl-10"
            aria-label="ค้นหาเวชระเบียน"
          />
        </div>

        <Button
          type="button"
          onClick={() => {
            setEditingOwner(null);
            setOwnerModalOpen(true);
          }}
          disabled={!configured}
        >
          <UserPlus className="h-4 w-4" />
          เพิ่มเจ้าของ
        </Button>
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

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Master-Detail Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Owner List */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <h2 className="text-sm font-bold text-[#042130]">
              รายชื่อเจ้าของ ({filteredOwners.length})
            </h2>
          </CardHeader>
          <div className="max-h-[65vh] divide-y divide-[#E5E5E5] overflow-y-auto">
            {loading ? (
              <p className="p-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : filteredOwners.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#666666]">
                ไม่พบข้อมูลเจ้าของ
              </p>
            ) : (
              <>
                {visibleOwners.map((owner) => {
                  const count = (petsByOwner.get(owner.id) ?? []).length;
                  const active = selectedOwner?.id === owner.id;
                  return (
                    <button
                      key={owner.id}
                      type="button"
                      onClick={() => setSelectedOwnerId(owner.id)}
                      className={`flex min-h-[64px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors ${
                        active
                          ? "bg-[#ECF1F5] border-l-4 border-[#0D9488]"
                          : "hover:bg-[#F6F9FA]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#042130]">
                          {owner.full_name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#535862]">
                          {owner.member_code} · {owner.phone}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge tone={owner.member_tier === "vip" ? "brand" : "neutral"}>
                          {MEMBER_TIER_TH[owner.member_tier] ?? owner.member_tier}
                        </Badge>
                        <span className="text-[11px] text-[#666666]">
                          {count} ตัว
                        </span>
                      </div>
                    </button>
                  );
                })}
                {(totalOwnersCount > owners.length ||
                  filteredOwners.length > visibleLimit) && (
                  <div className="bg-[#F6F9FA] p-3 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + 50)}
                      className="inline-flex min-h-[34px] items-center justify-center rounded-full border border-[#0F766E] bg-white px-4 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA]"
                    >
                      แสดงเพิ่มอีก 50 รายชื่อ ({visibleOwners.length} /{" "}
                      {Math.max(totalOwnersCount, filteredOwners.length)})
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>

        {/* Right: Owner Detail + Pets */}
        <div className="space-y-5 lg:col-span-8">
          {!selectedOwner ? (
            <Card>
              <CardBody className="py-12 text-center text-sm text-[#666666]">
                เลือกเจ้าของจากรายการด้านซ้าย หรือกด &ldquo;เพิ่มเจ้าของ&rdquo;
              </CardBody>
            </Card>
          ) : (
            <>
              {/* Owner Summary Card */}
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-[#042130]">
                      {selectedOwner.full_name}
                    </h2>
                    <Badge tone="brand">{selectedOwner.member_code}</Badge>
                    <Badge tone="neutral">
                      {MEMBER_TIER_TH[selectedOwner.member_tier] ?? selectedOwner.member_tier} ({selectedOwner.discount_percent}%)
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDepositType("deposit_in");
                        setDepositOpen(true);
                      }}
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      เติม/คืนมัดจำ
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingOwner(selectedOwner);
                        setOwnerModalOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      แก้ไข
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setEditingPet(null);
                        setPetModalOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      เพิ่มสัตว์เลี้ยง
                    </Button>
                  </div>
                </CardHeader>

                <CardBody className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                  <div className="flex items-center gap-2 text-[#535862]">
                    <Phone className="h-4 w-4 shrink-0 text-[#0D9488]" />
                    <span>{selectedOwner.phone}</span>
                  </div>
                  <div className="text-[#535862]">
                    <span className="text-xs text-[#666666]">Line: </span>
                    <span className="font-medium text-[#101314]">
                      {selectedOwner.line_id || "-"}
                    </span>
                  </div>
                  <div className="text-[#535862]">
                    <span className="text-xs text-[#666666]">เงินมัดจำ: </span>
                    <span className="font-bold text-[#0F766E]">
                      {formatCurrencyTHB(Number(selectedOwner.deposit_balance ?? 0))}
                    </span>
                  </div>
                </CardBody>
              </Card>

              {/* Pets Grid */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#042130]">
                  สัตว์เลี้ยง ({selectedOwnerPets.length})
                </h3>

                {selectedOwnerPets.length === 0 ? (
                  <Card>
                    <CardBody className="py-10 text-center text-sm text-[#666666]">
                      ยังไม่มีสัตว์เลี้ยงในทะเบียน
                    </CardBody>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {selectedOwnerPets.map((pet) => {
                      const isDeceased = pet.status === "deceased";
                      return (
                      <Card
                        key={pet.id}
                        className={`overflow-hidden ${isDeceased ? "bg-[#F8F9FA] opacity-85" : ""}`}
                      >
                        <CardBody className="space-y-4">
                          <div className="flex items-start gap-3.5">
                            <div
                              className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#ECF1F5] text-[#0F766E] ${
                                isDeceased ? "grayscale" : ""
                              }`}
                            >
                              {pet.photo_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={pet.photo_url}
                                  alt={pet.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <PawPrint className="h-7 w-7" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <p className="truncate text-base font-bold text-[#042130]">
                                  {pet.name}
                                </p>
                                <div className="flex items-center gap-1">
                                  {isDeceased && (
                                    <Badge tone="neutral">เสียชีวิต</Badge>
                                  )}
                                  <Badge tone="neutral">{pet.hn_code}</Badge>
                                </div>
                              </div>
                              <p className="mt-0.5 text-xs text-[#535862]">
                                {SPECIES_LABEL[pet.species] ?? pet.species}
                                {pet.breed ? ` · ${pet.breed}` : ""} ·{" "}
                                {GENDER_SYMBOL[pet.gender ?? "unknown"]}
                                {pet.is_neutered ? " · ทำหมัน" : ""}
                              </p>
                              <p className="mt-0.5 text-xs text-[#666666]">
                                น้ำหนัก: {pet.weight_kg != null ? `${pet.weight_kg} กก.` : "-"}
                                {isDeceased && pet.deceased_at
                                  ? ` · เสียชีวิต ${formatThaiDate(pet.deceased_at)}`
                                  : ""}
                              </p>
                            </div>
                          </div>

                          {isDeceased && (
                            <div className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#535862]">
                              หยุดการแจ้งเตือนวัคซีนและนัดหมายอัตโนมัติแล้ว
                            </div>
                          )}

                          {pet.allergies && (
                            <div className="flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              <span>แพ้ยา: {pet.allergies}</span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] pt-3">
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setEditingPet(pet);
                                  setPetModalOpen(true);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                แก้ไข
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleOpenPortalQr(pet)}
                                title="สมุดวัคซีนดิจิทัลสำหรับเจ้าของ"
                              >
                                <QrCode className="h-3.5 w-3.5" />
                                สมุดวัคซีน
                              </Button>
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              disabled={isDeceased || sendingOpdPetId === pet.id}
                              onClick={() => void handleSendToOpd(pet)}
                            >
                              <Stethoscope className="h-3.5 w-3.5" />
                              {isDeceased
                                ? "หยุดรับคิว"
                                : sendingOpdPetId === pet.id
                                  ? "กำลังส่ง..."
                                  : "ส่งคิว OPD"}
                            </Button>
                          </div>
                        </CardBody>
                      </Card>
                    );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modals */}
      <OwnerModal
        open={ownerModalOpen}
        owner={editingOwner}
        saving={savingOwner}
        onClose={() => {
          setOwnerModalOpen(false);
          setEditingOwner(null);
        }}
        onSubmit={handleSaveOwner}
      />

      <PetModal
        open={petModalOpen}
        pet={editingPet}
        ownerName={selectedOwner?.full_name ?? ""}
        saving={savingPet}
        onClose={() => {
          setPetModalOpen(false);
          setEditingPet(null);
        }}
        onSubmit={handleSavePet}
      />

      {/* Deposit Top-up / Refund Modal */}
      {depositOpen && selectedOwner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#042130]">
                  เติม / คืนเงินมัดจำ
                </h3>
                <p className="text-xs text-[#666666]">
                  {selectedOwner.full_name} · คงเหลือ{" "}
                  {formatCurrencyTHB(Number(selectedOwner.deposit_balance ?? 0))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDepositOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDeposit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDepositType("deposit_in")}
                  className={`min-h-[40px] rounded-[45px] border text-xs font-semibold ${
                    depositType === "deposit_in"
                      ? "border-[#0F766E] bg-[#0F766E] text-white"
                      : "border-[#CCCCCC] text-[#535862]"
                  }`}
                >
                  เติมเงินมัดจำ (+)
                </button>
                <button
                  type="button"
                  onClick={() => setDepositType("refund")}
                  className={`min-h-[40px] rounded-[45px] border text-xs font-semibold ${
                    depositType === "refund"
                      ? "border-red-600 bg-red-600 text-white"
                      : "border-[#CCCCCC] text-[#535862]"
                  }`}
                >
                  คืนเงินมัดจำ (-)
                </button>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">จำนวนเงิน (บาท) *</label>
                <Input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder="เช่น 1000"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">หมายเหตุ</label>
                <Input
                  value={depositNote}
                  onChange={(e) => setDepositNote(e.target.value)}
                  placeholder="เช่น มัดจำค่าผ่าตัด / ฝากเลี้ยง"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDepositOpen(false)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingDeposit}>
                  {savingDeposit ? "กำลังบันทึก..." : "ยืนยันรายการ"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Digital Pet Passport QR Modal */}
      {portalPet && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-sm rounded-2xl bg-white p-6 text-center">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h3 className="text-sm font-bold text-[#042130]">
                สมุดวัคซีนดิจิทัล · {portalPet.pet.name}
              </h3>
              <button
                type="button"
                onClick={() => setPortalPet(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="my-4 flex flex-col items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={portalPet.qrDataUrl}
                alt="QR สมุดวัคซีนดิจิทัล"
                className="h-48 w-48 rounded-lg border border-[#E5E5E5]"
              />
              <p className="mt-2 text-xs text-[#535862]">
                ให้เจ้าของสแกนดูประวัติวัคซีนและนัดหมาย ({portalPet.pet.hn_code})
              </p>
            </div>
            <div className="flex justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(portalPet.url);
                  toast.success("คัดลอกลิงก์แล้ว");
                }}
              >
                คัดลอกลิงก์
              </Button>
              <Link
                href={portalPet.url}
                target="_blank"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[45px] bg-[#0F766E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                เปิดดูหน้าจริง
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
