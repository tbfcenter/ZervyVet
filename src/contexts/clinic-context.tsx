"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getSupabaseClient,
  isRealSupabaseConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase";
import { formatDisplayUsername } from "@/lib/auth-username";
import { getBangkokStartOfDayIso, getBangkokTodayIso } from "@/lib/utils";
import type {
  Branch,
  ClinicSettings,
  StaffCommissionRule,
  StaffProfile,
  StaffRole,
} from "@/types/database";

const DEFAULT_STAFF: StaffProfile[] = [
  {
    id: "local-admin",
    branch_id: null,
    full_name: "ผู้บริหารคลินิก (Admin)",
    role: "admin",
    pin_code: "0000",
    commission_percent: 0,
    is_active: true,
    created_at: "",
  },
  {
    id: "local-vet",
    branch_id: null,
    full_name: "สัตวแพทย์ (Vet)",
    role: "vet",
    pin_code: "1111",
    commission_percent: 10,
    is_active: true,
    created_at: "",
  },
  {
    id: "local-reception",
    branch_id: null,
    full_name: "เคาน์เตอร์ (Reception)",
    role: "reception",
    pin_code: "2222",
    commission_percent: 0,
    is_active: true,
    created_at: "",
  },
  {
    id: "local-groomer",
    branch_id: null,
    full_name: "ช่างอาบน้ำ-ตัดขน (Groomer)",
    role: "groomer",
    pin_code: "3333",
    commission_percent: 20,
    is_active: true,
    created_at: "",
  },
];

const DEFAULT_SETTINGS: ClinicSettings = {
  id: "local-settings",
  clinic_name: "Zervy Vet คลินิกรักษาสัตว์",
  tax_id: "",
  promptpay_id: "0812345678",
  bank_name: "",
  bank_account_name: "",
  bank_account_no: "",
  phone: "",
  address: "",
  line_oa_id: "",
  logo_url: null,
  updated_at: "",
};

export const ROLE_LABEL: Record<StaffRole, string> = {
  admin: "ผู้บริหาร",
  vet: "สัตวแพทย์",
  reception: "เคาน์เตอร์",
  groomer: "ช่างอาบน้ำ",
};

export interface AuthSessionUser {
  id: string;
  email?: string | null;
}

export interface QueueCounts {
  opd: number;
  billing: number;
  appointments: number;
  grooming: number;
  ipd: number;
  lowStock: number;
}

const EMPTY_COUNTS: QueueCounts = {
  opd: 0,
  billing: 0,
  appointments: 0,
  grooming: 0,
  ipd: 0,
  lowStock: 0,
};

interface ClinicContextValue {
  authUser: AuthSessionUser | null;
  authLoading: boolean;
  signOut: () => Promise<void>;
  staffList: StaffProfile[];
  commissionRules: StaffCommissionRule[];
  currentStaff: StaffProfile;
  branches: Branch[];
  activeBranchId: string; // "all" or branch uuid
  settings: ClinicSettings;
  queueCounts: QueueCounts;
  switchStaffByPin: (pin: string) => { ok: boolean; staff?: StaffProfile };
  setActiveBranchId: (id: string) => void;
  refreshClinicMeta: () => Promise<void>;
  refreshQueueCounts: () => Promise<void>;
  logAudit: (params: {
    action: string;
    entityType: string;
    entityId?: string;
    details?: string;
  }) => Promise<void>;
  canSeeCostAndProfit: boolean;
  canVoidInvoice: boolean;
  canManageSettings: boolean;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const realDb = isRealSupabaseConfigured();
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(
    realDb ? null : { id: "demo-user", email: "demo@vetclinic.local" }
  );
  const [authLoading, setAuthLoading] = useState<boolean>(realDb);
  const [staffList, setStaffList] = useState<StaffProfile[]>(DEFAULT_STAFF);
  const [commissionRules, setCommissionRules] = useState<StaffCommissionRule[]>([]);
  const [currentStaff, setCurrentStaff] = useState<StaffProfile>(DEFAULT_STAFF[0]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchIdState] = useState<string>("all");
  const [settings, setSettings] = useState<ClinicSettings>(DEFAULT_SETTINGS);
  const [queueCounts, setQueueCounts] = useState<QueueCounts>(EMPTY_COUNTS);

  const refreshClinicMeta = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const [staffRes, branchRes, setRes, commRes] = await Promise.all([
      supabase
        .from("staff_profiles")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: true }),
      supabase
        .from("branches")
        .select("*")
        .eq("is_active", true)
        .order("code", { ascending: true }),
      supabase
        .from("clinic_settings")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("staff_commission_rules")
        .select("*")
        .order("created_at", { ascending: true }),
    ]);

    if (!staffRes.error && staffRes.data) {
      const list = staffRes.data as StaffProfile[];
      setStaffList(list.length > 0 ? list : DEFAULT_STAFF);
      if (list.length > 0) {
        const savedStaffId =
          typeof window !== "undefined"
            ? window.localStorage.getItem("vetclinic_staff_id")
            : null;
        const { data: sessionData } = await supabase.auth.getSession();
        const sessionUid = sessionData.session?.user?.id ?? null;
        const loginEmail = sessionData.session?.user?.email ?? "";
        const loginUser = formatDisplayUsername(loginEmail).toLowerCase();

        // Priority on real auth: 0) linked auth_user_id, 1) logged-in username/role match, 2) saved staff selection (Demo only), 3) least-privileged fallback
        const uidMatch = sessionUid
          ? list.find((s) => s.auth_user_id && s.auth_user_id === sessionUid)
          : undefined;
        const exactMatch =
          !uidMatch && loginUser
            ? list.find((s) => {
                const uname = (s.login_username ?? "").toLowerCase();
                const name = (s.full_name ?? "").toLowerCase();
                const pin = (s.pin_code ?? "").toLowerCase();
                return (
                  uname === loginUser ||
                  name === loginUser ||
                  name.includes(loginUser) ||
                  pin === loginUser
                );
              })
            : undefined;
        const rolePrefixMatch =
          !uidMatch && !exactMatch && loginUser
            ? list.find((s) => {
                if (loginUser === "admin" || loginUser.startsWith("owner")) {
                  return s.role === "admin";
                }
                if (loginUser.startsWith("vet") || loginUser.startsWith("doc")) {
                  return s.role === "vet";
                }
                if (
                  loginUser.startsWith("counter") ||
                  loginUser.startsWith("recep") ||
                  loginUser.startsWith("cashier")
                ) {
                  return s.role === "reception";
                }
                if (loginUser.startsWith("groom")) {
                  return s.role === "groomer";
                }
                return false;
              })
            : undefined;
        const authMatch = uidMatch ?? exactMatch ?? rolePrefixMatch;
        const savedCandidate = !realDb
          ? list.find((s) => s.id === savedStaffId)
          : undefined;
        const found = authMatch ?? savedCandidate ?? list[0];
        setCurrentStaff(found);
      }
    }

    if (!branchRes.error && branchRes.data) {
      const bList = branchRes.data as Branch[];
      setBranches(bList);
      setActiveBranchIdState((prev) => {
        if (prev !== "all" && !bList.some((b) => b.id === prev)) {
          if (typeof window !== "undefined") {
            window.localStorage.setItem("vetclinic_branch_id", "all");
          }
          return "all";
        }
        return prev;
      });
    }

    if (!setRes.error && setRes.data) {
      setSettings(setRes.data as ClinicSettings);
    }

    if (!commRes.error && commRes.data) {
      setCommissionRules(commRes.data as StaffCommissionRule[]);
    }
  }, []);

  const refreshQueueCounts = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const todayIso = getBangkokTodayIso();
    const startOfDay = getBangkokStartOfDayIso();
    const branchFilter = activeBranchId !== "all" ? activeBranchId : null;

    let visitsTodayQ = supabase
      .from("visits")
      .select("status")
      .gte("created_at", startOfDay);
    let billingQ = supabase
      .from("visits")
      .select("id", { count: "exact", head: true })
      .eq("status", "ready_for_payment");
    let apptQ = supabase
      .from("appointments")
      .select("status")
      .eq("appointment_date", todayIso);
    let onlineQ = supabase
      .from("online_bookings")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    let groomQ = supabase
      .from("grooming_orders")
      .select("status")
      .gte("created_at", startOfDay);
    let ipdQ = supabase
      .from("ipd_admissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "admitted");
    const prodQ = supabase
      .from("products")
      .select("stock_qty, reorder_point, is_track_stock")
      .eq("is_track_stock", true);

    if (branchFilter) {
      visitsTodayQ = visitsTodayQ.eq("branch_id", branchFilter);
      billingQ = billingQ.eq("branch_id", branchFilter);
      apptQ = apptQ.eq("branch_id", branchFilter);
      onlineQ = onlineQ.eq("branch_id", branchFilter);
      groomQ = groomQ.eq("branch_id", branchFilter);
      ipdQ = ipdQ.eq("branch_id", branchFilter);
    }

    const [visRes, billRes, apptRes, onlRes, grRes, ipdRes, prodRes] =
      await Promise.all([
        visitsTodayQ,
        billingQ,
        apptQ,
        onlineQ,
        groomQ,
        ipdQ,
        prodQ,
      ]);

    const visRows = (visRes.data ?? []) as Array<{ status: string }>;
    const opdCount = visRows.filter(
      (v) => v.status === "waiting" || v.status === "in_progress"
    ).length;
    const billingCount = billRes.count ?? 0;

    const apptRows = (apptRes.data ?? []) as Array<{ status: string }>;
    const todayApptCount = apptRows.filter(
      (a) => a.status === "scheduled" || a.status === "confirmed"
    ).length;
    const pendingOnline = onlRes.count ?? 0;

    const groomRows = (grRes.data ?? []) as Array<{ status: string }>;
    const groomCount = groomRows.filter(
      (g) =>
        g.status === "waiting" ||
        g.status === "bathing" ||
        g.status === "drying" ||
        g.status === "ready"
    ).length;

    const prodRows = (prodRes.data ?? []) as Array<{
      stock_qty: number;
      reorder_point: number;
    }>;
    const lowStockCount = prodRows.filter(
      (p) => Number(p.stock_qty ?? 0) <= Number(p.reorder_point ?? 0)
    ).length;

    setQueueCounts({
      opd: opdCount,
      billing: billingCount,
      appointments: todayApptCount + pendingOnline,
      grooming: groomCount,
      ipd: ipdRes.count ?? 0,
      lowStock: lowStockCount,
    });
  }, [activeBranchId]);

  useEffect(() => {
    if (realDb && !authUser) return;
    void refreshQueueCounts();

    // Realtime-first: keep a gentle 45s safety poll when Realtime is live (15s on demo/local)
    const fallbackMs = realDb ? 45000 : 15000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshQueueCounts();
      }
    }, fallbackMs);

    const onVisibleOrFocus = () => {
      if (document.visibilityState === "visible") {
        void refreshQueueCounts();
      }
    };
    window.addEventListener("focus", onVisibleOrFocus);
    document.addEventListener("visibilitychange", onVisibleOrFocus);

    // Supabase Realtime subscription for instant badge updates across all counters
    const supabase = getSupabaseClient();
    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer != null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshQueueCounts();
      }, 250);
    };

    const channel =
      realDb && supabase
        ? supabase
            .channel("zervy-live-badges")
            .on("postgres_changes", { event: "*", schema: "public", table: "visits" }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "online_bookings" }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "grooming_orders" }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "ipd_admissions" }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "products" }, scheduleRefresh)
            .subscribe()
        : null;

    return () => {
      window.clearInterval(timer);
      if (debounceTimer != null) window.clearTimeout(debounceTimer);
      window.removeEventListener("focus", onVisibleOrFocus);
      document.removeEventListener("visibilitychange", onVisibleOrFocus);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [realDb, authUser, refreshQueueCounts]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedBranch = window.localStorage.getItem("vetclinic_branch_id");
      if (savedBranch) setActiveBranchIdState(savedBranch);

      const savedStaffId = window.localStorage.getItem("vetclinic_staff_id");
      if (savedStaffId && !isSupabaseConfigured()) {
        const localMatch = DEFAULT_STAFF.find((s) => s.id === savedStaffId);
        if (localMatch) setCurrentStaff(localMatch);
      }
    }

    const supabase = getSupabaseClient();
    if (!realDb || !supabase) {
      setAuthLoading(false);
      void refreshClinicMeta();
      return;
    }

    let mounted = true;
    let lastUserId: string | null = null;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const user = data.session?.user ?? null;
      lastUserId = user?.id ?? null;
      setAuthUser(user ? { id: user.id, email: user.email } : null);
      setAuthLoading(false);
      if (user) void refreshClinicMeta();
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const user = session?.user ?? null;
      const nextId = user?.id ?? null;

      // Avoid replacing authUser or wiping unsaved forms on tab-focus TOKEN_REFRESHED / same-user SIGNED_IN
      setAuthUser((prev) => {
        if (prev?.id === nextId && prev?.email === user?.email) return prev;
        return user ? { id: user.id, email: user.email } : null;
      });
      setAuthLoading(false);

      if (user && (nextId !== lastUserId || event === "USER_UPDATED")) {
        lastUserId = nextId;
        void refreshClinicMeta();
      } else if (!user) {
        lastUserId = null;
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [realDb, refreshClinicMeta]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (realDb && supabase) {
      await supabase.auth.signOut();
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("vetclinic_staff_id");
    }
    setAuthUser(null);
  }, [realDb]);

  const switchStaffByPin = useCallback(
    (pin: string) => {
      const match = staffList.find((s) => s.pin_code === pin.trim());
      if (!match) return { ok: false };
      setCurrentStaff(match);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("vetclinic_staff_id", match.id);
      }
      return { ok: true, staff: match };
    },
    [staffList]
  );

  const setActiveBranchId = useCallback((id: string) => {
    setActiveBranchIdState(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("vetclinic_branch_id", id);
    }
  }, []);

  const logAudit = useCallback(
    async ({
      action,
      entityType,
      entityId,
      details,
    }: {
      action: string;
      entityType: string;
      entityId?: string;
      details?: string;
    }) => {
      const supabase = getSupabaseClient();
      if (!supabase) return;

      await supabase.from("audit_logs").insert({
        branch_id: activeBranchId === "all" ? null : activeBranchId,
        action,
        entity_type: entityType,
        entity_id: entityId ?? null,
        performed_by: currentStaff.full_name,
        role: currentStaff.role,
        details: details ?? null,
      });
    },
    [activeBranchId, currentStaff]
  );

  const canSeeCostAndProfit = currentStaff.role === "admin";
  const canVoidInvoice = currentStaff.role === "admin";
  const canManageSettings = currentStaff.role === "admin";

  const contextValue = useMemo<ClinicContextValue>(
    () => ({
      authUser,
      authLoading,
      signOut,
      staffList,
      commissionRules,
      currentStaff,
      branches,
      activeBranchId,
      settings,
      queueCounts,
      switchStaffByPin,
      setActiveBranchId,
      refreshClinicMeta,
      refreshQueueCounts,
      logAudit,
      canSeeCostAndProfit,
      canVoidInvoice,
      canManageSettings,
    }),
    [
      authUser,
      authLoading,
      signOut,
      staffList,
      commissionRules,
      currentStaff,
      branches,
      activeBranchId,
      settings,
      queueCounts,
      switchStaffByPin,
      setActiveBranchId,
      refreshClinicMeta,
      refreshQueueCounts,
      logAudit,
      canSeeCostAndProfit,
      canVoidInvoice,
      canManageSettings,
    ]
  );

  return (
    <ClinicContext.Provider value={contextValue}>
      {children}
    </ClinicContext.Provider>
  );
}

export function useClinic() {
  const ctx = useContext(ClinicContext);
  if (!ctx) {
    throw new Error("useClinic must be used within ClinicProvider");
  }
  return ctx;
}
