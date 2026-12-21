"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Layers,
  Minus,
  Plus,
  Search,
  Sparkles,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useRealtimeTable } from "@/lib/use-realtime-table";
import { sendLineNotification } from "@/lib/line-client";
import { useClinic } from "@/contexts/clinic-context";
import { formatCurrencyTHB, formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type {
  Owner,
  PackageCategory,
  PackageUsageLog,
  Pet,
  PetPackageWallet,
  ServicePackage,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface WalletWithRel extends PetPackageWallet {
  owners?: Pick<Owner, "id" | "member_code" | "full_name" | "phone" | "line_user_id"> | null;
  pets?: Pick<Pet, "id" | "name" | "hn_code"> | null;
}

const PKG_CAT_LABEL: Record<PackageCategory, string> = {
  vaccine: "วัคซีนเหมาปี",
  grooming: "อาบน้ำ-ตัดขน",
  boarding: "ฝากเลี้ยง",
  therapy: "กายภาพ/เลเซอร์",
  checkup: "ตรวจสุขภาพ",
  other: "คอร์สอื่นๆ",
};

function isMissingPackageTable(message?: string | null): boolean {
  const m = (message ?? "").toLowerCase();
  return (
    m.includes("does not exist") ||
    m.includes("schema cache") ||
    m.includes("could not find the table") ||
    m.includes("could not find the function")
  );
}

export function PackagesPanel() {
  const configured = isSupabaseConfigured();
  const { currentStaff, activeBranchId, settings } = useClinic();

  const [packages, setPackages] = useState<ServicePackage[]>([]);
  const [wallets, setWallets] = useState<WalletWithRel[]>([]);
  const [owners, setOwners] = useState<Array<Pick<Owner, "id" | "member_code" | "full_name" | "phone">>>([]);
  const [pets, setPets] = useState<Array<Pick<Pet, "id" | "owner_id" | "name" | "hn_code">>>([]);
  const [loading, setLoading] = useState(configured);
  const [needsMigration, setNeedsMigration] = useState(false);

  const [subTab, setSubTab] = useState<"wallets" | "catalog">("wallets");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "all">("active");

  // Create Package Template modal
  const [pkgOpen, setPkgOpen] = useState(false);
  const [pkgName, setPkgName] = useState("");
  const [pkgCategory, setPkgCategory] = useState<PackageCategory>("grooming");
  const [pkgCredits, setPkgCredits] = useState("10");
  const [pkgPrice, setPkgPrice] = useState("3500");
  const [pkgValidity, setPkgValidity] = useState("365");
  const [pkgDesc, setPkgDesc] = useState("");
  const [savingPkg, setSavingPkg] = useState(false);

  // Sell Course modal
  const [sellOpen, setSellOpen] = useState(false);
  const [sellPkgId, setSellPkgId] = useState("");
  const [sellOwnerId, setSellOwnerId] = useState("");
  const [sellPetId, setSellPetId] = useState("");
  const [sellPrice, setSellPrice] = useState("");
  const [sellMethod, setSellMethod] = useState<"cash" | "transfer" | "credit_card">("transfer");
  const [sellNote, setSellNote] = useState("");
  const [selling, setSelling] = useState(false);

  // Redeem modal
  const [redeemTarget, setRedeemTarget] = useState<WalletWithRel | null>(null);
  const [redeemQty, setRedeemQty] = useState("1");
  const [redeemNote, setRedeemNote] = useState("");
  const [notifyLine, setNotifyLine] = useState(true);
  const [redeeming, setRedeeming] = useState(false);

  // Usage History modal
  const [historyWallet, setHistoryWallet] = useState<WalletWithRel | null>(null);
  const [usageLogs, setUsageLogs] = useState<PackageUsageLog[]>([]);

  const loadData = useCallback(async (silent = false) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);
    const [pkgRes, walRes, ownRes, petRes] = await Promise.all([
      supabase.from("service_packages").select("*").order("created_at", { ascending: false }),
      supabase
        .from("pet_package_wallets")
        .select(
          "*, owners:owner_id (id, member_code, full_name, phone, line_user_id), pets:pet_id (id, name, hn_code)"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("owners")
        .select("id, member_code, full_name, phone")
        .neq("member_code", "MEM-WALKIN")
        .order("full_name", { ascending: true })
        .limit(300),
      supabase
        .from("pets")
        .select("id, owner_id, name, hn_code")
        .eq("status", "active")
        .order("name", { ascending: true })
        .limit(500),
    ]);

    if (
      (pkgRes.error && isMissingPackageTable(pkgRes.error.message)) ||
      (walRes.error && isMissingPackageTable(walRes.error.message))
    ) {
      setNeedsMigration(true);
    } else {
      setNeedsMigration(false);
      if (!pkgRes.error) setPackages((pkgRes.data ?? []) as ServicePackage[]);
      if (!walRes.error) setWallets((walRes.data ?? []) as WalletWithRel[]);
    }
    if (!ownRes.error) {
      setOwners(
        (ownRes.data ?? []) as Array<
          Pick<Owner, "id" | "member_code" | "full_name" | "phone">
        >
      );
    }
    if (!petRes.error) {
      setPets(
        (petRes.data ?? []) as Array<
          Pick<Pet, "id" | "owner_id" | "name" | "hn_code">
        >
      );
    }
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useRealtimeTable({
    channelName: "zervy-packages-live",
    tables: ["pet_package_wallets", "package_usage_logs"],
    onChange: () => loadData(true),
    pollIntervalMs: 15000,
    enabled: configured && !needsMigration,
  });

  const filteredWallets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return wallets.filter((w) => {
      if (statusFilter === "active" && w.status !== "active") return false;
      if (!q) return true;
      return [
        w.package_name,
        w.owners?.full_name ?? "",
        w.owners?.phone ?? "",
        w.pets?.name ?? "",
        w.pets?.hn_code ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [wallets, query, statusFilter]);

  const ownerPets = useMemo(
    () => pets.filter((p) => p.owner_id === sellOwnerId),
    [pets, sellOwnerId]
  );

  async function handleCreatePackage(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !pkgName.trim()) return;
    setSavingPkg(true);
    try {
      const { error } = await supabase.from("service_packages").insert({
        branch_id:
          activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId,
        name: pkgName.trim(),
        category: pkgCategory,
        total_credits: Math.max(1, parseInt(pkgCredits, 10) || 1),
        price: Math.max(0, Number(pkgPrice) || 0),
        validity_days: Math.max(1, parseInt(pkgValidity, 10) || 365),
        description: pkgDesc.trim() || null,
        is_active: true,
      });
      if (error) throw new Error(error.message);
      toast.success(`สร้างแม่แบบคอร์ส "${pkgName.trim()}" แล้ว`);
      setPkgOpen(false);
      setPkgName("");
      setPkgDesc("");
      await loadData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "สร้างคอร์สไม่สำเร็จ");
    } finally {
      setSavingPkg(false);
    }
  }

  async function handleDeletePackage(pkg: ServicePackage) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from("service_packages")
      .delete()
      .eq("id", pkg.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`ลบแม่แบบ "${pkg.name}" แล้ว`);
    await loadData(true);
  }

  function openSellModal(pkg?: ServicePackage) {
    const target = pkg ?? packages[0] ?? null;
    setSellPkgId(target?.id ?? "");
    setSellPrice(target ? String(target.price) : "");
    setSellOwnerId("");
    setSellPetId("");
    setSellNote("");
    setSellOpen(true);
  }

  async function handleSellPackage(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const chosen = packages.find((p) => p.id === sellPkgId);
    if (!supabase || !chosen || !sellOwnerId) {
      toast.error("กรุณาเลือกคอร์สและเจ้าของสัตว์เลี้ยง");
      return;
    }

    setSelling(true);
    try {
      const exp = new Date();
      exp.setDate(exp.getDate() + (Number(chosen.validity_days) || 365));
      const expiresAt = exp.toISOString().slice(0, 10);

      const { error } = await supabase.from("pet_package_wallets").insert({
        branch_id:
          activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId,
        package_id: chosen.id,
        owner_id: sellOwnerId,
        pet_id: sellPetId || null,
        package_name: chosen.name,
        category: chosen.category,
        total_credits: chosen.total_credits,
        remaining_credits: chosen.total_credits,
        price_paid: Math.max(0, Number(sellPrice) || chosen.price),
        payment_method: sellMethod,
        expires_at: expiresAt,
        status: "active",
        note: sellNote.trim() || null,
        sold_by: currentStaff.full_name,
      });

      if (error) throw new Error(error.message);
      toast.success(`เปิดคอร์ส "${chosen.name}" (${chosen.total_credits} ครั้ง) สำเร็จ`);
      setSellOpen(false);
      setSubTab("wallets");
      await loadData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ขายคอร์สไม่สำเร็จ");
    } finally {
      setSelling(false);
    }
  }

  async function handleConfirmRedeem(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !redeemTarget) return;

    const qty = Math.max(1, parseInt(redeemQty, 10) || 1);
    if (qty > redeemTarget.remaining_credits) {
      toast.error(`สิทธิ์คงเหลือมีเพียง ${redeemTarget.remaining_credits} ครั้ง`);
      return;
    }

    setRedeeming(true);
    try {
      let nextRemaining = redeemTarget.remaining_credits - qty;

      const rpcRes =
        typeof supabase.rpc === "function"
          ? await supabase.rpc("redeem_pet_package_tx", {
              p_wallet_id: redeemTarget.id,
              p_credits_to_use: qty,
              p_pet_id: redeemTarget.pet_id ?? null,
              p_visit_id: null,
              p_note: redeemNote.trim() || null,
              p_used_by: currentStaff.full_name,
            })
          : { data: null, error: new Error("could not find the function") };

      if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
        const w = (rpcRes.data as { wallet?: PetPackageWallet }).wallet;
        if (w) nextRemaining = w.remaining_credits;
      } else if (rpcRes.error && !isMissingPackageTable(rpcRes.error.message)) {
        throw new Error(rpcRes.error.message);
      } else {
        // Fallback for Demo mode / pre-RPC DB
        const nextStatus = nextRemaining === 0 ? "exhausted" : "active";
        const { error: uErr } = await supabase
          .from("pet_package_wallets")
          .update({
            remaining_credits: nextRemaining,
            status: nextStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", redeemTarget.id);
        if (uErr) throw new Error(uErr.message);

        const { error: logErr } = await supabase.from("package_usage_logs").insert({
          wallet_id: redeemTarget.id,
          pet_id: redeemTarget.pet_id ?? null,
          credits_used: qty,
          balance_after: nextRemaining,
          note: redeemNote.trim() || null,
          used_by: currentStaff.full_name,
        });
        if (logErr) throw new Error(logErr.message);
      }

      if (notifyLine && redeemTarget.owners?.full_name) {
        const msg = `[${settings.clinic_name || "Zervy Vet"}] ตัดสิทธิ์คอร์ส "${redeemTarget.package_name}" จำนวน ${qty} ครั้งเรียบร้อยแล้ว\nน้อง: ${redeemTarget.pets?.name ?? "-"}\nสิทธิ์คงเหลือ: ${nextRemaining}/${redeemTarget.total_credits} ครั้ง`;
        void sendLineNotification({
          lineUserId: redeemTarget.owners.line_user_id ?? undefined,
          recipientLabel: redeemTarget.owners.full_name,
          message: msg,
          refType: "package_wallet",
          refId: redeemTarget.id,
        });
      }

      toast.success(
        `ตัดสิทธิ์ "${redeemTarget.package_name}" -${qty} ครั้ง (คงเหลือ ${nextRemaining}/${redeemTarget.total_credits})`
      );
      setRedeemTarget(null);
      setRedeemQty("1");
      setRedeemNote("");
      await loadData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ตัดสิทธิ์คอร์สไม่สำเร็จ");
    } finally {
      setRedeeming(false);
    }
  }

  async function openHistory(wallet: WalletWithRel) {
    setHistoryWallet(wallet);
    setUsageLogs([]);
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase
      .from("package_usage_logs")
      .select("*")
      .eq("wallet_id", wallet.id)
      .order("used_at", { ascending: false });
    setUsageLogs((data ?? []) as PackageUsageLog[]);
  }

  const totalActiveValue = wallets
    .filter((w) => w.status === "active")
    .reduce(
      (s, w) =>
        s +
        (w.total_credits > 0
          ? (Number(w.price_paid) / w.total_credits) * w.remaining_credits
          : 0),
      0
    );

  return (
    <div className="no-print space-y-5">
      {needsMigration && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <p className="font-bold">ยังไม่ได้ติดตั้งตารางคอร์ส/แพ็กเกจใน Supabase</p>
          <p className="mt-0.5">
            กรุณานำไฟล์{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-semibold">
              supabase/migration_phase3_growth_and_compliance.sql
            </code>{" "}
            ไปวางรันใน Supabase SQL Editor เพื่อเปิดใช้งานกระเป๋าคอร์สตัดโควตา
          </p>
        </div>
      )}

      {/* Top KPI & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[45px] border border-[#E5E5E5] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab("wallets")}
            className={`min-h-[36px] rounded-[45px] px-4 text-xs font-semibold ${
              subTab === "wallets" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            คอร์สของลูกค้า ({wallets.filter((w) => w.status === "active").length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("catalog")}
            className={`min-h-[36px] rounded-[45px] px-4 text-xs font-semibold ${
              subTab === "catalog" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            แม่แบบแพ็กเกจ ({packages.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden rounded-full border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-1.5 text-xs font-semibold text-[#0F766E] sm:block">
            มูลค่าสิทธิ์คงค้าง: {formatCurrencyTHB(totalActiveValue)}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPkgOpen(true)}
            disabled={!configured || needsMigration}
          >
            <Plus className="h-3.5 w-3.5" />
            สร้างแพ็กเกจ
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => openSellModal()}
            disabled={!configured || needsMigration || packages.length === 0}
          >
            <Ticket className="h-3.5 w-3.5" />
            ขายคอร์สให้ลูกค้า
          </Button>
        </div>
      </div>

      {/* Subtab 1: Customer Wallets */}
      {subTab === "wallets" && (
        <Card>
          <CardHeader>
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-0 flex-1 basis-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ค้นหาชื่อลูกค้า, เบอร์โทร, ชื่อสัตว์, HN หรือชื่อคอร์ส..."
                  className="pl-9"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "active" | "all")}
                className="min-h-[44px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold text-[#042130]"
              >
                <option value="active">เฉพาะคอร์สที่ยังมีสิทธิ์</option>
                <option value="all">แสดงทั้งหมด (รวมที่ใช้ครบ/หมดอายุ)</option>
              </select>
            </div>
          </CardHeader>
          <CardBody>
            {loading ? (
              <p className="py-8 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : filteredWallets.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#666666]">
                <Layers className="mx-auto mb-2 h-8 w-8 text-[#0D9488]/40" />
                ยังไม่มีกระเป๋าคอร์สที่ตรงเงื่อนไข
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredWallets.map((w) => {
                  const pct =
                    w.total_credits > 0
                      ? Math.round((w.remaining_credits / w.total_credits) * 100)
                      : 0;
                  const todayIso = getBangkokTodayIso();
                  const expired = Boolean(w.expires_at && w.expires_at < todayIso);
                  return (
                    <div
                      key={w.id}
                      className="flex flex-col justify-between rounded-2xl border border-[#E5E5E5] bg-[#FBFBFB] p-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#042130]">
                              {w.package_name}
                            </p>
                            <p className="text-xs text-[#535862]">
                              {w.owners?.full_name ?? "-"}
                              {w.pets ? ` · น้อง${w.pets.name} (${w.pets.hn_code})` : ""}
                            </p>
                          </div>
                          <Badge
                            tone={
                              w.status === "active" && !expired
                                ? "brand"
                                : w.status === "exhausted"
                                  ? "neutral"
                                  : "danger"
                            }
                          >
                            {expired
                              ? "หมดอายุ"
                              : w.status === "active"
                                ? "ใช้งานได้"
                                : w.status === "exhausted"
                                  ? "ใช้ครบแล้ว"
                                  : w.status}
                          </Badge>
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="text-[#535862]">
                              {PKG_CAT_LABEL[w.category] ?? w.category}
                            </span>
                            <span className="font-bold text-[#0F766E]">
                              คงเหลือ {w.remaining_credits} / {w.total_credits} ครั้ง
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                            <div
                              className="h-full rounded-full bg-[#0D9488] transition-all"
                              style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#666666]">
                          <span>ชำระ {formatCurrencyTHB(Number(w.price_paid))}</span>
                          {w.expires_at && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              หมดอายุ {formatThaiDate(w.expires_at)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[#E5E5E5] pt-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void openHistory(w)}
                        >
                          ประวัติใช้สิทธิ์
                        </Button>
                        {w.status === "active" && !expired && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setRedeemTarget(w);
                              setRedeemQty("1");
                              setRedeemNote("");
                            }}
                          >
                            <Minus className="h-3.5 w-3.5" />
                            ตัดสิทธิ์ 1 ครั้ง
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Subtab 2: Package Catalog */}
      {subTab === "catalog" && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#0D9488]" />
              <h3 className="text-sm font-bold text-[#042130]">
                แม่แบบคอร์ส / แพ็กเกจเหมาจ่าย
              </h3>
            </div>
          </CardHeader>
          <CardBody>
            {packages.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#666666]">
                ยังไม่มีแม่แบบแพ็กเกจ กด &ldquo;สร้างแพ็กเกจ&rdquo; เช่น คอร์สอาบน้ำ 10 แถม 2 หรือ แพ็กเกจวัคซีนลูกสุนัขครบปี
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {packages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#E5E5E5] bg-white p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Badge tone="brand">{PKG_CAT_LABEL[pkg.category]}</Badge>
                        <button
                          type="button"
                          onClick={() => void handleDeletePackage(pkg)}
                          className="text-red-500 hover:text-red-700"
                          aria-label={`ลบ ${pkg.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <h4 className="mt-2 text-base font-bold text-[#042130]">
                        {pkg.name}
                      </h4>
                      {pkg.description && (
                        <p className="mt-1 text-xs text-[#535862]">{pkg.description}</p>
                      )}
                      <div className="mt-3 flex items-baseline justify-between">
                        <span className="text-lg font-extrabold text-[#0F766E]">
                          {formatCurrencyTHB(Number(pkg.price))}
                        </span>
                        <span className="text-xs font-semibold text-[#535862]">
                          {pkg.total_credits} ครั้ง · อายุ {pkg.validity_days} วัน
                        </span>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="mt-4 w-full"
                      onClick={() => openSellModal(pkg)}
                    >
                      <Ticket className="h-3.5 w-3.5" />
                      ขายแพ็กเกจนี้
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Modal: Create Package Template */}
      {pkgOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h3 className="text-base font-bold text-[#042130]">สร้างแม่แบบคอร์ส / แพ็กเกจ</h3>
              <button
                type="button"
                onClick={() => setPkgOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreatePackage} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">ชื่อคอร์ส *</label>
                <Input
                  required
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  placeholder="เช่น คอร์สอาบน้ำสุนัขเล็ก 10 แถม 2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">หมวดหมู่</label>
                  <select
                    value={pkgCategory}
                    onChange={(e) => setPkgCategory(e.target.value as PackageCategory)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-xs font-semibold"
                  >
                    {Object.entries(PKG_CAT_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">จำนวนสิทธิ์ (ครั้ง) *</label>
                  <Input
                    required
                    type="number"
                    min="1"
                    value={pkgCredits}
                    onChange={(e) => setPkgCredits(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ราคาขาย (บาท) *</label>
                  <Input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={pkgPrice}
                    onChange={(e) => setPkgPrice(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">อายุใช้งาน (วัน)</label>
                  <Input
                    type="number"
                    min="1"
                    value={pkgValidity}
                    onChange={(e) => setPkgValidity(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">รายละเอียดเงื่อนไข</label>
                <Input
                  value={pkgDesc}
                  onChange={(e) => setPkgDesc(e.target.value)}
                  placeholder="เช่น ใช้ได้ทุกสาขา รวมตัดเล็บเช็ดหู"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setPkgOpen(false)}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingPkg}>
                  {savingPkg ? "กำลังบันทึก..." : "บันทึกแพ็กเกจ"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Sell Package to Owner */}
      {sellOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h3 className="text-base font-bold text-[#042130]">ขายคอร์ส / แพ็กเกจให้ลูกค้า</h3>
              <button
                type="button"
                onClick={() => setSellOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSellPackage} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">เลือกแพ็กเกจ *</label>
                <select
                  required
                  value={sellPkgId}
                  onChange={(e) => {
                    setSellPkgId(e.target.value);
                    const found = packages.find((p) => p.id === e.target.value);
                    if (found) setSellPrice(String(found.price));
                  }}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold"
                >
                  {packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.total_credits} ครั้ง · {formatCurrencyTHB(Number(p.price))})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">เจ้าของสัตว์เลี้ยง *</label>
                <select
                  required
                  value={sellOwnerId}
                  onChange={(e) => {
                    setSellOwnerId(e.target.value);
                    setSellPetId("");
                  }}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs"
                >
                  <option value="">เลือกลูกค้า...</option>
                  {owners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.full_name} ({o.phone})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ผูกกับสัตว์เลี้ยง (ถ้ามี)</label>
                <select
                  value={sellPetId}
                  onChange={(e) => setSellPetId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs"
                >
                  <option value="">ใช้ร่วมกันได้ทุกตัวของเจ้าของนี้</option>
                  {ownerPets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.hn_code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ยอดชำระจริง (บาท)</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">วิธีชำระเงิน</label>
                  <select
                    value={sellMethod}
                    onChange={(e) =>
                      setSellMethod(e.target.value as "cash" | "transfer" | "credit_card")
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="transfer">โอน / PromptPay</option>
                    <option value="cash">เงินสด</option>
                    <option value="credit_card">บัตรเครดิต</option>
                  </select>
                </div>
              </div>
              <Input
                value={sellNote}
                onChange={(e) => setSellNote(e.target.value)}
                placeholder="หมายเหตุ (เช่น โปรโมชั่น/เลขสลิปโอน)"
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSellOpen(false)}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={selling}>
                  <CheckCircle2 className="h-4 w-4" />
                  {selling ? "กำลังเปิดคอร์ส..." : "ยืนยันขายคอร์ส"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Redeem Quota */}
      {redeemTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-sm rounded-2xl bg-white p-6">
            <h3 className="text-base font-bold text-[#042130]">ยืนยันตัดสิทธิ์คอร์ส</h3>
            <p className="mt-1 text-xs text-[#535862]">
              {redeemTarget.package_name} · คงเหลือ{" "}
              <strong className="text-[#0F766E]">
                {redeemTarget.remaining_credits}/{redeemTarget.total_credits} ครั้ง
              </strong>
            </p>
            <form onSubmit={handleConfirmRedeem} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">จำนวนครั้งที่ตัด</label>
                <Input
                  type="number"
                  min="1"
                  max={redeemTarget.remaining_credits}
                  value={redeemQty}
                  onChange={(e) => setRedeemQty(e.target.value)}
                />
              </div>
              <Input
                value={redeemNote}
                onChange={(e) => setRedeemNote(e.target.value)}
                placeholder="หมายเหตุ (เช่น อาบน้ำตัดขนครั้งที่ 3)"
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#042130]">
                <input
                  type="checkbox"
                  checked={notifyLine}
                  onChange={(e) => setNotifyLine(e.target.checked)}
                  className="h-4 w-4 accent-[#0F766E]"
                />
                ส่งแจ้งเตือนสิทธิ์คงเหลือเข้า LINE ลูกค้าอัตโนมัติ
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setRedeemTarget(null)}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={redeeming}>
                  {redeeming ? "กำลังตัดสิทธิ์..." : "ยืนยันตัดสิทธิ์"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Usage History */}
      {historyWallet && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#042130]">
                  ประวัติการตัดสิทธิ์ · {historyWallet.package_name}
                </h3>
                <p className="text-xs text-[#535862]">
                  {historyWallet.owners?.full_name ?? "-"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryWallet(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {usageLogs.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#666666]">
                ยังไม่เคยตัดสิทธิ์ในคอร์สนี้
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E5E5E5] text-xs">
                {usageLogs.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-bold text-[#042130]">
                        ตัด -{u.credits_used} ครั้ง (เหลือ {u.balance_after})
                      </p>
                      <p className="text-[#535862]">
                        {u.note || "ใช้บริการ"} · โดย {u.used_by || "-"}
                      </p>
                    </div>
                    <span className="shrink-0 text-[#666666]">
                      {formatThaiDate(u.used_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
