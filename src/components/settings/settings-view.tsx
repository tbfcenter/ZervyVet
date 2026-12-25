"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Coins,
  Database,
  Image as ImageIcon,
  KeyRound,
  Landmark,
  Lock,
  Pencil,
  Plus,
  Save,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { usernameToAuthEmail } from "@/lib/auth-username";
import {
  COMPACT_HIDDEN_MODULES,
  FULL_HIDDEN_MODULES,
  getHiddenModules,
  normalizeHiddenModules,
  OPTIONAL_MODULES,
  setHiddenModules,
} from "@/lib/module-prefs";
import { ROLE_LABEL, useClinic } from "@/contexts/clinic-context";
import { formatThaiDate } from "@/lib/utils";
import type {
  AuditLog,
  Branch,
  ClinicMode,
  StaffProfile,
  StaffRole,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DataImportPanel } from "./data-import-panel";
import { StaffCommissionModal } from "./staff-commission-modal";

const THAI_BANKS = [
  "ธนาคารกสิกรไทย (KBANK)",
  "ธนาคารไทยพาณิชย์ (SCB)",
  "ธนาคารกรุงเทพ (BBL)",
  "ธนาคารกรุงไทย (KTB)",
  "ธนาคารกรุงศรีอยุธยา (BAY)",
  "ธนาคารทีเอ็มบีธนชาต (TTB)",
  "ธนาคารออมสิน (GSB)",
  "ธนาคารเกียรตินาคินภัทร (KKP)",
];

export function SettingsView() {
  const configured = isSupabaseConfigured();
  const {
    settings,
    branches,
    staffList,
    commissionRules,
    currentStaff,
    activeBranchId,
    setActiveBranchId,
    canManageSettings,
    refreshClinicMeta,
    logAudit,
  } = useClinic();

  const [tab, setTab] = useState<
    "clinic" | "branches" | "staff" | "import" | "audit"
  >("clinic");

  // Clinic settings form
  const [clinicName, setClinicName] = useState(settings.clinic_name);
  const [taxId, setTaxId] = useState(settings.tax_id ?? "");
  const [promptpayId, setPromptpayId] = useState(settings.promptpay_id ?? "");
  const [bankName, setBankName] = useState(settings.bank_name ?? "");
  const [bankAccountName, setBankAccountName] = useState(
    settings.bank_account_name ?? ""
  );
  const [bankAccountNo, setBankAccountNo] = useState(settings.bank_account_no ?? "");
  const [phone, setPhone] = useState(settings.phone ?? "");
  const [address, setAddress] = useState(settings.address ?? "");
  const [lineOaId, setLineOaId] = useState(settings.line_oa_id ?? "");
  const [logoUrl, setLogoUrl] = useState(settings.logo_url ?? "");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingClinic, setSavingClinic] = useState(false);

  // New branch form & edit/delete state
  const [brCode, setBrCode] = useState("");
  const [brName, setBrName] = useState("");
  const [brPhone, setBrPhone] = useState("");
  const [brAddress, setBrAddress] = useState("");
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [editBrCode, setEditBrCode] = useState("");
  const [editBrName, setEditBrName] = useState("");
  const [editBrPhone, setEditBrPhone] = useState("");
  const [editBrAddress, setEditBrAddress] = useState("");
  const [savingBranch, setSavingBranch] = useState(false);

  // New staff form & edit/delete state
  const [stName, setStName] = useState("");
  const [stRole, setStRole] = useState<StaffRole>("vet");
  const [stBranchId, setStBranchId] = useState("");
  const [stPin, setStPin] = useState("");
  const [stPassword, setStPassword] = useState("");
  const [stComm, setStComm] = useState("10");

  // Module visibility preferences
  const [hiddenModules, setHiddenModulesState] = useState<string[]>([]);

  // Staff password management modal
  const [pwdStaff, setPwdStaff] = useState<StaffProfile | null>(null);
  const [newStaffPwd, setNewStaffPwd] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  useEffect(() => {
    if (Array.isArray(settings.hidden_modules)) {
      const normalized = normalizeHiddenModules(settings.hidden_modules);
      setHiddenModulesState(normalized);
      setHiddenModules(normalized);
    } else {
      setHiddenModulesState(getHiddenModules());
    }
  }, [settings.hidden_modules]);

  async function applyClinicModePreset(mode: ClinicMode) {
    const nextHidden =
      mode === "compact" ? [...COMPACT_HIDDEN_MODULES] : [...FULL_HIDDEN_MODULES];
    setHiddenModulesState(nextHidden);
    setHiddenModules(nextHidden);

    const supabase = getSupabaseClient();
    if (!supabase) {
      toast.success(
        mode === "compact"
          ? "เปิดโหมดคลินิกกะทัดรัดแล้ว"
          : "เปิดโหมดโรงพยาบาลครบวงจรแล้ว"
      );
      return;
    }

    try {
      let targetId =
        settings.id && !settings.id.startsWith("local-") ? settings.id : null;
      if (!targetId) {
        const { data: existing } = await supabase
          .from("clinic_settings")
          .select("id")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (existing?.id) targetId = existing.id;
      }
      if (!targetId) return;

      const patch: Record<string, unknown> = {
        clinic_mode: mode,
        hidden_modules: nextHidden,
        updated_at: new Date().toISOString(),
      };
      let { error } = await supabase
        .from("clinic_settings")
        .update(patch)
        .eq("id", targetId);

      if (error && error.message.includes("clinic_mode")) {
        delete patch.clinic_mode;
        const retry = await supabase
          .from("clinic_settings")
          .update(patch)
          .eq("id", targetId);
        error = retry.error;
      }
      if (error && error.message.includes("hidden_modules")) {
        toast.warning(
          "สลับโหมดไว้ในเครื่องนี้แล้ว (รัน migration_phase5/6 เพื่อซิงก์ข้ามเครื่อง)"
        );
        return;
      }
      if (error) throw new Error(error.message);

      toast.success(
        mode === "compact"
          ? "เปิดโหมดคลินิกกะทัดรัด (1–2 หมอ) และซิงก์ทุกเครื่องแล้ว"
          : "เปิดโหมดโรงพยาบาลครบวงจร และซิงก์ทุกเครื่องแล้ว"
      );
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "สลับโหมดไม่สำเร็จ");
    }
  }

  async function toggleModuleVisibility(href: string) {
    const next = hiddenModules.includes(href)
      ? hiddenModules.filter((x) => x !== href)
      : [...hiddenModules, href];

    setHiddenModulesState(next);
    setHiddenModules(next);

    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      let targetId =
        settings.id && !settings.id.startsWith("local-") ? settings.id : null;
      if (!targetId) {
        const { data: existing } = await supabase
          .from("clinic_settings")
          .select("id")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (existing?.id) targetId = existing.id;
      }
      if (!targetId) return;

      const { error } = await supabase
        .from("clinic_settings")
        .update({
          hidden_modules: next,
          updated_at: new Date().toISOString(),
        })
        .eq("id", targetId);

      if (error) {
        if (error.message.includes("hidden_modules")) {
          toast.warning(
            "บันทึกไว้ในเครื่องนี้แล้ว (ต้องรัน migration_phase5_sync_and_hardening.sql เพื่อซิงก์ข้ามเครื่อง)"
          );
          return;
        }
        toast.error(`บันทึกการแสดงเมนูไม่สำเร็จ: ${error.message}`);
        return;
      }
      await refreshClinicMeta();
    } catch {
      // Keep local fallback state
    }
  }

  async function handleStaffAuthAction(action: "set_password" | "disable") {
    if (!pwdStaff) return;
    if (action === "set_password" && newStaffPwd.trim().length < 6) {
      toast.error("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร");
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingPwd(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("กรุณาเข้าสู่ระบบผู้บริหารก่อนดำเนินการ");

      const res = await fetch("/api/admin/staff-auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          staffId: pwdStaff.id,
          username: pwdStaff.pin_code,
          password: newStaffPwd.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        code?: string;
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        if (json.code === "NO_SERVICE_ROLE" && action === "set_password") {
          const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
          const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
          const authEmail = usernameToAuthEmail(pwdStaff.pin_code);
          if (url && anon && authEmail) {
            const tempClient = createClient(url, anon, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
            const { error: signUpErr } = await tempClient.auth.signUp({
              email: authEmail,
              password: newStaffPwd.trim(),
            });
            if (!signUpErr) {
              toast.success(`สร้างบัญชีล็อกอิน (${pwdStaff.pin_code}) พร้อมรหัสผ่านแล้ว`);
              setPwdStaff(null);
              setNewStaffPwd("");
              return;
            }
          }
        }
        throw new Error(json.error || "ดำเนินการไม่สำเร็จ");
      }

      toast.success(json.message || "อัปเดตสิทธิ์เข้าสู่ระบบแล้ว");
      setPwdStaff(null);
      setNewStaffPwd("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
    } finally {
      setSavingPwd(false);
    }
  }
  const [editingStaff, setEditingStaff] = useState<StaffProfile | null>(null);
  const [editStName, setEditStName] = useState("");
  const [editStRole, setEditStRole] = useState<StaffRole>("vet");
  const [editStBranchId, setEditStBranchId] = useState("");
  const [editStPin, setEditStPin] = useState("");
  const [editStComm, setEditStComm] = useState("0");
  const [savingStaff, setSavingStaff] = useState(false);
  const [commissionStaff, setCommissionStaff] = useState<StaffProfile | null>(null);

  // Shared delete confirmation modal (branch or staff)
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "branch" | "staff";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  const lastSyncedKeyRef = useRef<string>("");

  useEffect(() => {
    const syncKey = `${settings.id}:${settings.updated_at ?? ""}`;
    if (lastSyncedKeyRef.current === syncKey) return;
    lastSyncedKeyRef.current = syncKey;

    setClinicName(settings.clinic_name);
    setTaxId(settings.tax_id ?? "");
    setPromptpayId(settings.promptpay_id ?? "");
    setBankName(settings.bank_name ?? "");
    setBankAccountName(settings.bank_account_name ?? "");
    setBankAccountNo(settings.bank_account_no ?? "");
    setPhone(settings.phone ?? "");
    setAddress(settings.address ?? "");
    setLineOaId(settings.line_oa_id ?? "");
    setLogoUrl(settings.logo_url ?? "");
  }, [settings]);

  const loadAudits = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(80);
    setAuditLogs((data ?? []) as AuditLog[]);
  }, []);

  useEffect(() => {
    if (tab === "audit") void loadAudits();
  }, [tab, loadAudits]);

  if (!canManageSettings) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardBody className="space-y-2 py-10 text-center">
          <Lock className="mx-auto h-8 w-8 text-[#0F766E]" />
          <h2 className="text-base font-bold text-[#042130]">
            เฉพาะผู้บริหารคลินิก
          </h2>
          <p className="text-xs text-[#535862]">
            กรุณาเข้าสู่ระบบด้วยบัญชีผู้บริหาร (Admin) เพื่อเข้าตั้งค่าระบบ
          </p>
        </CardBody>
      </Card>
    );
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const supabase = getSupabaseClient();
    if (!file || !supabase) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error("ขนาดไฟล์โลโก้ต้องไม่เกิน 2 MB");
      return;
    }

    setUploadingLogo(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const filePath = `clinic/logo-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("clinic-media")
        .upload(filePath, file, { upsert: true });

      if (uploadErr) throw new Error(uploadErr.message);

      const { data: pub } = supabase.storage
        .from("clinic-media")
        .getPublicUrl(filePath);
      setLogoUrl(pub.publicUrl);
      toast.success("อัปโหลดโลโก้แล้ว กด 'บันทึกการตั้งค่า' เพื่อยืนยัน");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อัปโหลดโลโก้ไม่สำเร็จ");
    } finally {
      setUploadingLogo(false);
      e.target.value = "";
    }
  }

  async function handleSaveClinic(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingClinic(true);
    try {
      const payload: Record<string, unknown> = {
        clinic_name: clinicName.trim() || "Zervy Vet คลินิกรักษาสัตว์",
        tax_id: taxId.trim() || null,
        promptpay_id: promptpayId.trim() || null,
        bank_name: bankName.trim() || null,
        bank_account_name: bankAccountName.trim() || null,
        bank_account_no: bankAccountNo.trim() || null,
        phone: phone.trim() || null,
        address: address.trim() || null,
        line_oa_id: lineOaId.trim() || null,
        logo_url: logoUrl.trim() || null,
        updated_at: new Date().toISOString(),
      };

      let targetId =
        settings.id && !settings.id.startsWith("local-") ? settings.id : null;

      if (!targetId) {
        const { data: existing } = await supabase
          .from("clinic_settings")
          .select("id")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (existing?.id) targetId = existing.id;
      }

      if (targetId) {
        let { error } = await supabase
          .from("clinic_settings")
          .update(payload)
          .eq("id", targetId);

        if (
          error &&
          (error.message.includes("bank_name") ||
            error.message.includes("bank_account"))
        ) {
          delete payload.bank_name;
          delete payload.bank_account_name;
          delete payload.bank_account_no;
          const retry = await supabase
            .from("clinic_settings")
            .update(payload)
            .eq("id", targetId);
          error = retry.error;
          if (!error) {
            toast.warning(
              "บันทึกข้อมูลคลินิกและโลโก้แล้ว (ส่วนเลขบัญชีบริษัทต้องรัน migration ใน Supabase ก่อน)"
            );
            await refreshClinicMeta();
            return;
          }
        }
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("clinic_settings").insert(payload);
        if (error) throw new Error(error.message);
      }

      toast.success("บันทึกข้อมูลคลินิก โลโก้ และเลขบัญชีบริษัทเรียบร้อย");
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSavingClinic(false);
    }
  }

  async function handleAddBranch(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !brCode.trim() || !brName.trim()) return;

    setSavingBranch(true);
    try {
      const { error } = await supabase.from("branches").insert({
        code: brCode.trim().toUpperCase(),
        name: brName.trim(),
        phone: brPhone.trim() || null,
        address: brAddress.trim() || null,
        is_active: true,
      });
      if (error) throw new Error(error.message);

      await logAudit({
        action: "add_branch",
        entityType: "branches",
        entityId: brCode.trim().toUpperCase(),
        details: `เพิ่มสาขา ${brCode.trim().toUpperCase()} · ${brName.trim()}`,
      });

      setBrCode("");
      setBrName("");
      setBrPhone("");
      setBrAddress("");
      toast.success("เพิ่มสาขาใหม่แล้ว");
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เพิ่มสาขาไม่สำเร็จ");
    } finally {
      setSavingBranch(false);
    }
  }

  function openEditBranch(b: Branch) {
    setEditingBranch(b);
    setEditBrCode(b.code);
    setEditBrName(b.name);
    setEditBrPhone(b.phone ?? "");
    setEditBrAddress(b.address ?? "");
  }

  async function handleUpdateBranch(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !editingBranch || !editBrCode.trim() || !editBrName.trim()) return;

    setSavingBranch(true);
    try {
      const { error } = await supabase
        .from("branches")
        .update({
          code: editBrCode.trim().toUpperCase(),
          name: editBrName.trim(),
          phone: editBrPhone.trim() || null,
          address: editBrAddress.trim() || null,
        })
        .eq("id", editingBranch.id);

      if (error) throw new Error(error.message);

      await logAudit({
        action: "edit_branch",
        entityType: "branches",
        entityId: editingBranch.id,
        details: `แก้ไขสาขา ${editBrCode.trim().toUpperCase()} · ${editBrName.trim()}`,
      });

      toast.success("อัปเดตข้อมูลสาขาแล้ว");
      setEditingBranch(null);
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "แก้ไขสาขาไม่สำเร็จ");
    } finally {
      setSavingBranch(false);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !stName.trim() || stPin.trim().length < 3) {
      toast.error("กรุณากรอกชื่อและชื่อผู้ใช้งาน (Username) อย่างน้อย 3 ตัวอักษร");
      return;
    }

    setSavingStaff(true);
    try {
      const { error } = await supabase.from("staff_profiles").insert({
        full_name: stName.trim(),
        role: stRole,
        branch_id: stBranchId || null,
        pin_code: stPin.trim(),
        commission_percent: Number(stComm) || 0,
        is_active: true,
      });
      if (error) throw new Error(error.message);

      // If Admin provided a password (>= 6 chars), also create the real login account without signing Admin out
      let authCreatedMsg = "";
      if (stPassword.trim().length >= 6) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        const authEmail = usernameToAuthEmail(stPin.trim());
        if (url && anon && authEmail) {
          const tempClient = createClient(url, anon, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { error: signUpErr } = await tempClient.auth.signUp({
            email: authEmail,
            password: stPassword.trim(),
          });
          if (signUpErr) {
            if (signUpErr.message.toLowerCase().includes("already registered")) {
              authCreatedMsg = " (บัญชีล็อกอินนี้มีอยู่แล้ว)";
            } else {
              toast.warning(`เพิ่มบุคลากรแล้ว แต่สร้างบัญชีล็อกอินไม่สำเร็จ: ${signUpErr.message}`);
            }
          } else {
            authCreatedMsg = ` พร้อมบัญชีล็อกอิน (${stPin.trim()})`;
          }
        }
      }

      await logAudit({
        action: "add_staff",
        entityType: "staff_profiles",
        details: `เพิ่มบุคลากร ${stName.trim()} (${ROLE_LABEL[stRole]})`,
      });

      setStName("");
      setStPin("");
      setStPassword("");
      setStBranchId("");
      toast.success(`เพิ่มบุคลากรและสิทธิ์ใช้งานแล้ว${authCreatedMsg}`);
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เพิ่มบุคลากรไม่สำเร็จ");
    } finally {
      setSavingStaff(false);
    }
  }

  function openEditStaff(s: StaffProfile) {
    setEditingStaff(s);
    setEditStName(s.full_name);
    setEditStRole(s.role);
    setEditStBranchId(s.branch_id ?? "");
    setEditStPin(s.pin_code);
    setEditStComm(String(s.commission_percent ?? 0));
  }

  async function handleUpdateStaff(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !editingStaff || !editStName.trim() || editStPin.trim().length < 3) {
      toast.error("กรุณากรอกชื่อและชื่อผู้ใช้งาน (Username) อย่างน้อย 3 ตัวอักษร");
      return;
    }

    setSavingStaff(true);
    try {
      const { error } = await supabase
        .from("staff_profiles")
        .update({
          full_name: editStName.trim(),
          role: editStRole,
          branch_id: editStBranchId || null,
          pin_code: editStPin.trim(),
          commission_percent: Number(editStComm) || 0,
        })
        .eq("id", editingStaff.id);

      if (error) throw new Error(error.message);

      await logAudit({
        action: "edit_staff",
        entityType: "staff_profiles",
        entityId: editingStaff.id,
        details: `แก้ไขบุคลากร ${editStName.trim()} (${ROLE_LABEL[editStRole]})`,
      });

      toast.success("อัปเดตข้อมูลบุคลากรแล้ว");
      setEditingStaff(null);
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "แก้ไขบุคลากรไม่สำเร็จ");
    } finally {
      setSavingStaff(false);
    }
  }

  async function handleConfirmDelete() {
    const supabase = getSupabaseClient();
    if (!supabase || !deleteTarget) return;

    if (deleteTarget.kind === "staff" && deleteTarget.id === currentStaff.id) {
      toast.error("ไม่สามารถลบบัญชีบุคลากรที่กำลังใช้งานอยู่ได้ กรุณาสลับผู้ใช้ก่อน");
      setDeleteTarget(null);
      return;
    }

    setDeleting(true);
    try {
      const table = deleteTarget.kind === "branch" ? "branches" : "staff_profiles";
      const { error } = await supabase.from(table).delete().eq("id", deleteTarget.id);
      if (error) throw new Error(error.message);

      if (deleteTarget.kind === "branch" && activeBranchId === deleteTarget.id) {
        setActiveBranchId("all");
      }

      await logAudit({
        action: deleteTarget.kind === "branch" ? "delete_branch" : "delete_staff",
        entityType: table,
        entityId: deleteTarget.id,
        details: `ลบ${deleteTarget.kind === "branch" ? "สาขา" : "บุคลากร"}: ${deleteTarget.label}`,
      });

      toast.success(`ลบ "${deleteTarget.label}" เรียบร้อย`);
      setDeleteTarget(null);
      await refreshClinicMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ลบรายการไม่สำเร็จ");
    } finally {
      setDeleting(false);
    }
  }

  const branchNameById = new Map(branches.map((b) => [b.id, b.name]));

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      <div className="inline-flex flex-wrap rounded-[45px] border border-[#E5E5E5] bg-white p-1">
        {(
          [
            ["clinic", "ข้อมูลคลินิก"],
            ["branches", `สาขา (${branches.length})`],
            ["staff", `บุคลากร & ค่ามือ (${staffList.length})`],
            ["import", "นำเข้าข้อมูล (CSV/Excel)"],
            ["audit", "ประวัติการใช้งาน"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === k ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            {label}
          </button>
        ))}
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

      {/* TAB 1: Clinic Info, Logo, PromptPay & Company Bank Account */}
      {tab === "clinic" && (
        <Card>
          <CardHeader>
            <h2 className="text-sm font-bold text-[#042130]">
              ข้อมูลคลินิก โลโก้ และบัญชีรับชำระเงิน
            </h2>
          </CardHeader>
          <CardBody>
            <form onSubmit={handleSaveClinic} className="space-y-5">
              {/* Clinic Logo Upload */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-4">
                <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#CCCCCC] bg-white p-1.5">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoUrl}
                      alt="โลโก้คลินิก"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-[#94A3B8]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-bold text-[#042130]">
                    โลโก้คลินิก (แสดงบนหัวใบกำกับภาษี A4, ใบเสร็จ และแถบเมนู)
                  </p>
                  <p className="text-[11px] text-[#666666]">
                    แนะนำ PNG พื้นหลังโปร่งใส หรือ JPG ขนาดไม่เกิน 2 MB
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[45px] border border-[#0F766E] bg-white px-3.5 text-xs font-semibold text-[#0F766E] hover:bg-[#ECF1F5]">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingLogo ? "กำลังอัปโหลด..." : "อัปโหลดโลโก้"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        disabled={uploadingLogo || !configured}
                        onChange={handleLogoUpload}
                        className="sr-only"
                      />
                    </label>
                    {logoUrl && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setLogoUrl("")}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        ลบโลโก้
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ชื่อคลินิก / ชื่อบริษัท
                  </label>
                  <Input
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    เลขประจำตัวผู้เสียภาษี (สำหรับใบกำกับภาษี)
                  </label>
                  <Input
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    placeholder="0105566001234"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">เบอร์โทรคลินิก</label>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">LINE OA ID</label>
                  <Input
                    value={lineOaId}
                    onChange={(e) => setLineOaId(e.target.value)}
                    placeholder="@zervyvet"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">ที่อยู่คลินิก</label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              </div>

              {/* Company Bank Account & PromptPay */}
              <div className="space-y-3 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-4">
                <div className="flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-[#0D9488]" />
                  <h3 className="text-xs font-bold text-[#042130]">
                    บัญชีธนาคารบริษัท & พร้อมเพย์รับชำระเงิน
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      เบอร์มือถือ / เลขพร้อมเพย์ (สำหรับ QR PromptPay)
                    </label>
                    <Input
                      value={promptpayId}
                      onChange={(e) => setPromptpayId(e.target.value)}
                      placeholder="0812345678 หรือ เลขนิติบุคคล 13 หลัก"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      ธนาคารบริษัท
                    </label>
                    <input
                      list="thai-bank-options"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="เลือกหรือพิมพ์ชื่อธนาคาร"
                      className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3.5 text-sm text-[#101314] placeholder:text-[#666666] focus:border-[#0D9488] focus:outline-none"
                    />
                    <datalist id="thai-bank-options">
                      {THAI_BANKS.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      ชื่อบัญชีบริษัท
                    </label>
                    <Input
                      value={bankAccountName}
                      onChange={(e) => setBankAccountName(e.target.value)}
                      placeholder="เช่น บจก. คลินิกรักษาสัตว์ (ชื่อบัญชีบริษัท)"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      เลขที่บัญชีบริษัท
                    </label>
                    <Input
                      value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      placeholder="เช่น 123-4-56789-0"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={savingClinic || !configured}>
                  <Save className="h-4 w-4" />
                  {savingClinic ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Optional Modules Visibility Control (shown inside Clinic tab) */}
      {tab === "clinic" && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#0D9488]" />
              <div>
                <h2 className="text-sm font-bold text-[#042130]">
                  เปิด/ปิดแผนกบนแถบเมนูด้านซ้าย
                </h2>
                <p className="text-xs text-[#535862]">
                  ซ่อนแผนกที่คลินิกไม่ได้ใช้งาน เพื่อให้พนักงานหน้าเคาน์เตอร์และคุณหมอใช้งานได้เรียบง่ายขึ้น
                </p>
              </div>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            {/* Compact vs Full Onboarding Preset */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void applyClinicModePreset("compact")}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  settings.clinic_mode === "compact"
                    ? "border-[#0F766E] bg-[#F0FDFA] ring-1 ring-[#0F766E]"
                    : "border-[#E5E5E5] bg-white hover:border-[#0D9488]"
                }`}
              >
                <p className="text-sm font-bold text-[#042130]">
                  โหมดคลินิกกะทัดรัด (1–2 หมอ)
                </p>
                <p className="mt-1 text-xs text-[#535862]">
                  ซ่อนแผนกที่ไม่จำเป็น (IPD, อาบน้ำ-ตัดขน, ฝากเลี้ยง) และซ่อนตัวเลือกหลายสาขา เพื่อให้หน้าจอโล่ง ใช้งานง่ายตั้งแต่วันแรก
                </p>
              </button>
              <button
                type="button"
                onClick={() => void applyClinicModePreset("full")}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  settings.clinic_mode !== "compact"
                    ? "border-[#0F766E] bg-[#F0FDFA] ring-1 ring-[#0F766E]"
                    : "border-[#E5E5E5] bg-white hover:border-[#0D9488]"
                }`}
              >
                <p className="text-sm font-bold text-[#042130]">
                  โหมดโรงพยาบาลครบวงจร
                </p>
                <p className="mt-1 text-xs text-[#535862]">
                  แสดงครบทุกแผนก (OPD, IPD, แล็บ/X-Ray, อาบน้ำ-ตัดขน, ฝากเลี้ยง, บัญชีภาษี, และสลับหลายสาขา)
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {OPTIONAL_MODULES.map((mod) => {
                const enabled = !hiddenModules.includes(mod.href);
                return (
                  <label
                    key={mod.href}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                      enabled
                        ? "border-[#99F6E4] bg-[#F0FDFA]"
                        : "border-[#E5E5E5] bg-[#F8FAFC] opacity-75"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={() => toggleModuleVisibility(mod.href)}
                      className="mt-0.5 h-4 w-4 accent-[#0F766E]"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#042130]">{mod.label}</p>
                      <p className="mt-0.5 text-[11px] text-[#535862]">{mod.desc}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      {/* TAB: CSV / Excel Data Import */}
      {tab === "import" && <DataImportPanel />}

      {/* TAB 2: Branches (Add, Edit, Delete) */}
      {tab === "branches" && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#0D9488]" />
              <h2 className="text-sm font-bold text-[#042130]">จัดการสาขา</h2>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <form
              onSubmit={handleAddBranch}
              className="grid grid-cols-1 gap-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-2">
                <Input
                  required
                  value={brCode}
                  onChange={(e) => setBrCode(e.target.value)}
                  placeholder="รหัส (BR3) *"
                />
              </div>
              <div className="sm:col-span-3">
                <Input
                  required
                  value={brName}
                  onChange={(e) => setBrName(e.target.value)}
                  placeholder="ชื่อสาขา *"
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  value={brPhone}
                  onChange={(e) => setBrPhone(e.target.value)}
                  placeholder="เบอร์โทร"
                />
              </div>
              <div className="sm:col-span-3">
                <Input
                  value={brAddress}
                  onChange={(e) => setBrAddress(e.target.value)}
                  placeholder="ที่อยู่สาขา"
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  disabled={!configured || savingBranch}
                  className="w-full"
                >
                  <Plus className="h-4 w-4" />
                  เพิ่มสาขา
                </Button>
              </div>
            </form>

            {branches.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">ยังไม่มีข้อมูลสาขา</p>
            ) : (
              <div className="divide-y divide-[#E5E5E5] text-sm">
                {branches.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="brand">{b.code}</Badge>
                        <span className="font-bold text-[#042130]">{b.name}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#666666]">
                        โทร: {b.phone || "-"}
                        {b.address ? ` · ${b.address}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditBranch(b)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        แก้ไข
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setDeleteTarget({
                            kind: "branch",
                            id: b.id,
                            label: `${b.code} · ${b.name}`,
                          })
                        }
                        aria-label={`ลบสาขา ${b.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* TAB 3: Staff, Permissions, Multi-Item Commissions, Edit & Delete */}
      {tab === "staff" && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#0D9488]" />
              <h2 className="text-sm font-bold text-[#042130]">
                บุคลากร ชื่อผู้ใช้งาน และรายการค่ามือ / คอมมิชชัน
              </h2>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <form
              onSubmit={handleAddStaff}
              className="grid grid-cols-1 gap-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-3">
                <Input
                  required
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  placeholder="ชื่อบุคลากร *"
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  value={stRole}
                  onChange={(e) => setStRole(e.target.value as StaffRole)}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2 text-sm"
                >
                  <option value="admin">ผู้บริหาร</option>
                  <option value="vet">สัตวแพทย์</option>
                  <option value="reception">เคาน์เตอร์</option>
                  <option value="groomer">ช่างอาบน้ำ</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <select
                  value={stBranchId}
                  onChange={(e) => setStBranchId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2 text-sm"
                >
                  <option value="">ทุกสาขา</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <Input
                  required
                  value={stPin}
                  onChange={(e) => setStPin(e.target.value)}
                  placeholder="ชื่อผู้ใช้งาน เช่น vet1 *"
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  type="password"
                  minLength={6}
                  value={stPassword}
                  onChange={(e) => setStPassword(e.target.value)}
                  placeholder="รหัสผ่าน 6+ ตัว (สร้างล็อกอิน)"
                />
              </div>
              <div className="sm:col-span-1">
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={stComm}
                  onChange={(e) => setStComm(e.target.value)}
                  placeholder="%"
                  title="อัตราค่ามือพื้นฐาน (%)"
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  disabled={!configured || savingStaff}
                  className="w-full"
                >
                  <Plus className="h-4 w-4" />
                  เพิ่มบุคลากร
                </Button>
              </div>
            </form>

            <div className="divide-y divide-[#E5E5E5] text-sm">
              {staffList.map((s) => {
                const ruleCount = commissionRules.filter((r) => r.staff_id === s.id).length;
                const isSelf = s.id === currentStaff.id;
                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#042130]">{s.full_name}</span>
                        <Badge tone="brand">{ROLE_LABEL[s.role]}</Badge>
                        {isSelf && <Badge tone="neutral">ใช้งานอยู่</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-[#535862]">
                        สาขา: {s.branch_id ? (branchNameById.get(s.branch_id) ?? "-") : "ทุกสาขา"} ·
                        ชื่อผู้ใช้งาน: {s.pin_code} · ค่ามือพื้นฐาน: {s.commission_percent}%
                        {ruleCount > 0 ? ` · เฉพาะรายการ: ${ruleCount} ข้อ` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setCommissionStaff(s)}
                      >
                        <Coins className="h-3.5 w-3.5 text-[#0F766E]" />
                        ค่ามือ / คอมมิชชัน ({ruleCount})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPwdStaff(s);
                          setNewStaffPwd("");
                        }}
                      >
                        <KeyRound className="h-3.5 w-3.5 text-[#042130]" />
                        รหัสผ่าน
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditStaff(s)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        แก้ไข
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSelf}
                        title={
                          isSelf
                            ? "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้"
                            : `ลบ ${s.full_name}`
                        }
                        onClick={() =>
                          setDeleteTarget({
                            kind: "staff",
                            id: s.id,
                            label: s.full_name,
                          })
                        }
                        aria-label={`ลบบุคลากร ${s.full_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      {/* TAB 4: Audit Log */}
      {tab === "audit" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-4 py-3 text-xs text-[#042130]">
            <p className="font-bold text-[#0F766E]">
              เกราะตรวจสอบและป้องกันทุจริตระดับฐานข้อมูล (Immutable Anti-Fraud Audit)
            </p>
            <p className="mt-0.5 text-[#535862]">
              ทุกรายการออกบิล ยกเลิกบิล ปิดกะ แก้ไขราคาทุน/ราคาขาย ปรับสต็อก และแก้ส่วนลดสมาชิก จะถูกบันทึกอัตโนมัติพร้อมล็อกห้ามลบหรือแก้ไขย้อนหลัง (รันไฟล์{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#0F766E]">
                supabase/migration_phase1_enterprise_security.sql
              </code>{" "}
              ใน Supabase SQL Editor เพื่อเปิดใช้งานเต็มรูปแบบ)
            </p>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#0D9488]" />
                  <h2 className="text-sm font-bold text-[#042130]">
                    ประวัติการใช้งานและตรวจสอบย้อนหลัง ({auditLogs.length})
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadAudits()}
                >
                  รีเฟรช
                </Button>
              </div>
            </CardHeader>
            <CardBody>
              {auditLogs.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#666666]">
                  ยังไม่มีประวัติการใช้งาน
                </p>
              ) : (
                <div className="divide-y divide-[#E5E5E5] text-xs">
                  {auditLogs.map((log) => {
                    const isDbTrigger =
                      log.source === "db_trigger" || log.action.startsWith("db_");
                    const hasDiff = Boolean(log.old_data || log.new_data);
                    const isExpanded = expandedAuditId === log.id;

                    // Compute changed fields when both old_data and new_data exist
                    const changedKeys =
                      log.old_data && log.new_data
                        ? Array.from(
                            new Set([
                              ...Object.keys(log.old_data),
                              ...Object.keys(log.new_data),
                            ])
                          ).filter(
                            (k) =>
                              k !== "updated_at" &&
                              JSON.stringify(log.old_data?.[k]) !==
                                JSON.stringify(log.new_data?.[k])
                          )
                        : [];

                    return (
                      <div key={log.id} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={isDbTrigger ? "brand" : "neutral"}>
                              {isDbTrigger ? "DB Trigger · ล็อกห้ามลบ" : "App Log"}
                            </Badge>
                            <Badge
                              tone={
                                log.action.includes("void") ||
                                log.action.includes("delete")
                                  ? "danger"
                                  : "neutral"
                              }
                            >
                              {log.action}
                            </Badge>
                            <span className="font-semibold text-[#042130]">
                              {log.details || log.entity_type}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[#666666]">
                            <span>
                              <strong className="text-[#042130]">
                                {log.performed_by}
                              </strong>
                              {log.role
                                ? ` (${ROLE_LABEL[log.role as StaffRole] ?? log.role})`
                                : ""}{" "}
                              · {formatThaiDate(log.created_at)}
                            </span>
                            {hasDiff && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAuditId(isExpanded ? null : log.id)
                                }
                                className="rounded-full border border-[#CCCCCC] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E] hover:border-[#0D9488]"
                              >
                                {isExpanded ? "ซ่อนข้อมูล" : "ดูค่าเดิม-ใหม่"}
                              </button>
                            )}
                          </div>
                        </div>

                        {isExpanded && hasDiff && (
                          <div className="mt-2.5 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-3">
                            {changedKeys.length > 0 ? (
                              <div className="space-y-1.5">
                                <p className="text-[11px] font-bold text-[#042130]">
                                  ฟิลด์ที่มีการเปลี่ยนแปลง ({changedKeys.length} รายการ):
                                </p>
                                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                  {changedKeys.map((k) => (
                                    <div
                                      key={k}
                                      className="rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1.5"
                                    >
                                      <span className="font-mono text-[11px] font-bold text-[#042130]">
                                        {k}
                                      </span>
                                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700 line-through">
                                          {JSON.stringify(log.old_data?.[k] ?? null)}
                                        </span>
                                        <span className="text-[#666666]">→</span>
                                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-[#0F766E]">
                                          {JSON.stringify(log.new_data?.[k] ?? null)}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <pre className="max-h-48 overflow-auto font-mono text-[11px] text-[#042130]">
                                {JSON.stringify(
                                  log.new_data ?? log.old_data,
                                  null,
                                  2
                                )}
                              </pre>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* Modal: Edit Branch */}
      {editingBranch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขสาขา"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h3 className="text-base font-bold text-[#042130]">แก้ไขข้อมูลสาขา</h3>
              <button
                type="button"
                onClick={() => setEditingBranch(null)}
                aria-label="ปิด"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateBranch} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">รหัสสาขา *</label>
                  <Input
                    required
                    value={editBrCode}
                    onChange={(e) => setEditBrCode(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">เบอร์โทร</label>
                  <Input
                    value={editBrPhone}
                    onChange={(e) => setEditBrPhone(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ชื่อสาขา *</label>
                <Input
                  required
                  value={editBrName}
                  onChange={(e) => setEditBrName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ที่อยู่สาขา</label>
                <Input
                  value={editBrAddress}
                  onChange={(e) => setEditBrAddress(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingBranch(null)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingBranch}>
                  {savingBranch ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Staff */}
      {editingStaff && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขบุคลากร"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h3 className="text-base font-bold text-[#042130]">แก้ไขข้อมูลบุคลากร</h3>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                aria-label="ปิด"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateStaff} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">ชื่อ-นามสกุล *</label>
                <Input
                  required
                  value={editStName}
                  onChange={(e) => setEditStName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ตำแหน่ง</label>
                  <select
                    value={editStRole}
                    onChange={(e) => setEditStRole(e.target.value as StaffRole)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-sm"
                  >
                    <option value="admin">ผู้บริหาร</option>
                    <option value="vet">สัตวแพทย์</option>
                    <option value="reception">เคาน์เตอร์</option>
                    <option value="groomer">ช่างอาบน้ำ</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">สาขาประจำ</label>
                  <select
                    value={editStBranchId}
                    onChange={(e) => setEditStBranchId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-sm"
                  >
                    <option value="">ทุกสาขา</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} · {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ชื่อผู้ใช้งาน (Username) *</label>
                  <Input
                    required
                    value={editStPin}
                    onChange={(e) => setEditStPin(e.target.value)}
                    placeholder="เช่น vet1, counter1"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ค่ามือพื้นฐาน (%)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={editStComm}
                    onChange={(e) => setEditStComm(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingStaff(null)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingStaff}>
                  {savingStaff ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Multi-Item Staff Commission Rules */}
      <StaffCommissionModal
        staff={commissionStaff}
        rules={commissionRules}
        configured={configured}
        onClose={() => setCommissionStaff(null)}
      />

      {/* Modal: Delete Confirmation (Branch / Staff) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการลบ"
        >
          <div className="sf-card w-full max-w-sm rounded-2xl bg-white p-6">
            <h4 className="text-base font-bold text-red-700">
              ยืนยันการลบ{deleteTarget.kind === "branch" ? "สาขา" : "บุคลากร"}
            </h4>
            <p className="mt-2 text-xs text-[#535862]">
              ต้องการลบ <strong>{deleteTarget.label}</strong> ออกจากระบบใช่หรือไม่?
              {deleteTarget.kind === "branch"
                ? " ประวัติบิลและเวชระเบียนเดิมจะยังคงอยู่ครบถ้วน"
                : " ประวัติการตรวจเดิมจะยังคงอยู่ครบถ้วน"}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                variant="navy"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
              >
                {deleting ? "กำลังลบ..." : "ยืนยันลบ"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Staff Password & Access Management */}
      {pwdStaff && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#042130]">
                  จัดการบัญชีล็อกอินพนักงาน
                </h3>
                <p className="text-xs text-[#535862]">
                  {pwdStaff.full_name} · ชื่อผู้ใช้งาน:{" "}
                  <span className="font-semibold text-[#042130]">{pwdStaff.pin_code}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPwdStaff(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#042130]">
                  ตั้งรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)
                </label>
                <Input
                  type="password"
                  minLength={6}
                  value={newStaffPwd}
                  onChange={(e) => setNewStaffPwd(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่ให้พนักงาน"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingPwd || pwdStaff.id === currentStaff.id}
                  onClick={() => void handleStaffAuthAction("disable")}
                  className="border-red-300 text-red-700 hover:bg-red-50"
                >
                  ระงับสิทธิ์เข้าสู่ระบบ
                </Button>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPwdStaff(null)}
                  >
                    ยกเลิก
                  </Button>
                  <Button
                    type="button"
                    disabled={savingPwd}
                    onClick={() => void handleStaffAuthAction("set_password")}
                  >
                    {savingPwd ? "กำลังบันทึก..." : "บันทึกรหัสผ่าน"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
