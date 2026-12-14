"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Package,
  PawPrint,
  Search,
  Stethoscope,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import type { Owner, Pet, Product } from "@/types/database";
import { Badge } from "@/components/ui/badge";

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ open, onClose }: GlobalSearchModalProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [owners, setOwners] = useState<Owner[]>([]);
  const [pets, setPets] = useState<Pet[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sendingPetId, setSendingPetId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const supabase = getSupabaseClient();
    if (!supabase) return;

    void (async () => {
      const [oRes, pRes, prRes] = await Promise.all([
        supabase.from("owners").select("*").limit(50),
        supabase.from("pets").select("*").limit(80),
        supabase.from("products").select("*").limit(80),
      ]);
      if (!oRes.error) setOwners((oRes.data ?? []) as Owner[]);
      if (!pRes.error) setPets((pRes.data ?? []) as Pet[]);
      if (!prRes.error) setProducts((prRes.data ?? []) as Product[]);
    })();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchedPets = pets
    .filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.hn_code.toLowerCase().includes(q)
    )
    .slice(0, 5);

  const matchedOwners = owners
    .filter(
      (o) =>
        !q ||
        o.full_name.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        o.member_code.toLowerCase().includes(q)
    )
    .slice(0, 4);

  const matchedProducts = products
    .filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    )
    .slice(0, 4);

  async function quickSendOpd(pet: Pet) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSendingPetId(pet.id);
    try {
      const today = new Date();
      const yyyymmdd = today.toISOString().slice(0, 10).replace(/-/g, "");
      const startOfDay = `${today.toISOString().slice(0, 10)}T00:00:00.000Z`;
      const { count } = await supabase
        .from("visits")
        .select("id", { count: "exact", head: true })
        .gte("created_at", startOfDay);

      const visitNo = `VN-${yyyymmdd}-${String((count ?? 0) + 1).padStart(3, "0")}`;
      const { error } = await supabase.from("visits").insert({
        visit_no: visitNo,
        pet_id: pet.id,
        owner_id: pet.owner_id,
        visit_type: "opd",
        status: "waiting",
        weight_kg: pet.weight_kg,
      });
      if (error) throw new Error(error.message);

      toast.success(`ส่ง ${pet.name} เข้าคิว OPD (${visitNo}) แล้ว`);
      onClose();
      router.push("/opd");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งคิวไม่สำเร็จ");
    } finally {
      setSendingPetId(null);
    }
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-[#042130]/60 p-4 pt-16"
      role="dialog"
      aria-modal="true"
      aria-label="ค้นหาด่วน"
      onClick={onClose}
    >
      <div
        className="sf-card w-full max-w-xl overflow-hidden rounded-2xl bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#E5E5E5] px-4 py-3">
          <Search className="h-5 w-5 text-[#0D9488]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="พิมพ์ชื่อสัตว์, HN-, ชื่อเจ้าของ, เบอร์โทร, ชื่อยา..."
            className="w-full bg-transparent text-sm text-[#042130] placeholder:text-[#666666] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดค้นหา"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto p-4">
          {/* Pets */}
          <div>
            <p className="mb-1.5 text-[11px] font-bold text-[#666666]">
              สัตว์เลี้ยง ({matchedPets.length})
            </p>
            {matchedPets.length === 0 ? (
              <p className="text-xs text-[#666666]">ไม่พบสัตว์เลี้ยง</p>
            ) : (
              <div className="space-y-1">
                {matchedPets.map((pet) => (
                  <div
                    key={pet.id}
                    className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 hover:bg-[#F6F9FA]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        router.push("/records");
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <PawPrint className="h-4 w-4 shrink-0 text-[#0D9488]" />
                      <span className="truncate text-sm font-semibold text-[#042130]">
                        {pet.name}
                      </span>
                      <Badge tone="neutral">{pet.hn_code}</Badge>
                    </button>
                    <button
                      type="button"
                      disabled={sendingPetId === pet.id}
                      onClick={() => void quickSendOpd(pet)}
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-[45px] bg-[#0F766E] px-3 text-xs font-semibold text-white hover:bg-[#115E59]"
                    >
                      <Stethoscope className="h-3.5 w-3.5" />
                      ส่ง OPD เลย
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Owners */}
          <div>
            <p className="mb-1.5 text-[11px] font-bold text-[#666666]">
              เจ้าของ ({matchedOwners.length})
            </p>
            <div className="space-y-1">
              {matchedOwners.map((owner) => (
                <button
                  key={owner.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push("/records");
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-[#F6F9FA]"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-[#042130]">
                    <User className="h-4 w-4 text-[#0F766E]" />
                    {owner.full_name}
                  </span>
                  <span className="text-xs text-[#666666]">
                    {owner.phone} · {owner.member_code}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Products */}
          {matchedProducts.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-bold text-[#666666]">
                คลังยาและสินค้า ({matchedProducts.length})
              </p>
              <div className="space-y-1">
                {matchedProducts.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      router.push("/inventory");
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-[#F6F9FA]"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-[#042130]">
                      <Package className="h-4 w-4 text-[#0D9488]" />
                      {prod.name}
                    </span>
                    <span className="text-xs text-[#666666]">
                      เหลือ {prod.stock_qty} {prod.base_unit}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
