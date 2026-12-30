"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  BedDouble,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Download,
  FileCheck2,
  FileText,
  FlaskConical,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Receipt,
  RotateCcw,
  Scissors,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { NAV_GROUPS, NAV_ITEMS, type NavGroup, type NavItem } from "@/lib/navigation";
import { getHiddenModules, normalizeHiddenModules } from "@/lib/module-prefs";
import { ROLE_LABEL, useClinic } from "@/contexts/clinic-context";
import { cn, formatThaiDate } from "@/lib/utils";
import { isDemoModeActive, isRealSupabaseConfigured } from "@/lib/supabase";
import { formatDisplayUsername } from "@/lib/auth-username";
import { resetDemoDatabase, setDemoModeEnabled } from "@/lib/demo-supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ZervySplashLoader } from "@/components/ui/zervy-splash-loader";
import { GlobalSearchModal } from "./global-search-modal";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  "/": Home,
  "/records": FileText,
  "/opd": Stethoscope,
  "/ipd": Activity,
  "/lab": FlaskConical,
  "/appointments": CalendarClock,
  "/grooming": Scissors,
  "/boarding": BedDouble,
  "/inventory": Package,
  "/billing": Receipt,
  "/accounting": FileCheck2,
  "/reports": BarChart3,
  "/settings": Settings,
};

function SidebarContent({
  pathname,
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  onSignOut,
}: {
  pathname: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  onSignOut: () => void;
}) {
  const realDb = isRealSupabaseConfigured();
  const demoActive = isDemoModeActive();
  const {
    settings,
    currentStaff,
    authUser,
    queueCounts,
    branches,
    activeBranchId,
    setActiveBranchId,
  } = useClinic();

  // Secondary groups can be folded to keep sidebar concise on smaller laptop screens
  const [foldedGroups, setFoldedGroups] = useState<Record<string, boolean>>({});
  const [hiddenModules, setHiddenModulesState] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => {
      if (Array.isArray(settings.hidden_modules)) {
        setHiddenModulesState(normalizeHiddenModules(settings.hidden_modules));
      } else {
        setHiddenModulesState(getHiddenModules());
      }
    };
    sync();
    window.addEventListener("zervy-modules-changed", sync);
    return () => window.removeEventListener("zervy-modules-changed", sync);
  }, [settings.hidden_modules]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") {
      setInstallPrompt(null);
      toast.success("ติดตั้งแอป Zervy Vet เรียบร้อยแล้ว");
    }
  }

  function toggleGroup(group: NavGroup) {
    if (group === "หน้างานหลัก") return;
    setFoldedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  }

  return (
    <div className="flex h-full flex-col bg-[#042130] text-white">
      {/* Brand + Desktop Collapse Toggle */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-[#68777F]/25",
          collapsed ? "justify-center px-2" : "justify-between gap-2 px-4"
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-[#042130]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/zervy-logo.jpg"
              alt="Zervy Vet"
              className="h-full w-full object-cover"
            />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                Zervy Vet
              </p>
              <p className="truncate text-[11px] text-[#5EEAD4]">
                {settings.clinic_name || "คลินิกรักษาสัตว์"}
              </p>
            </div>
          )}
        </div>

        {onToggleCollapse && !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="พับแถบเมนู (Ctrl+B)"
            aria-label="พับแถบเมนู"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#B4BCC1] transition-colors hover:bg-white/10 hover:text-white"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Mobile Branch Picker (hidden in single-branch or compact mode to reduce clutter) */}
      {!collapsed && branches.length > 1 && settings.clinic_mode !== "compact" && (
        <div className="border-b border-[#68777F]/20 px-4 py-2.5 sm:hidden">
          <label
            htmlFor="mobile-branch-picker"
            className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]"
          >
            <Building2 className="h-3 w-3 text-[#5EEAD4]" />
            สาขาที่แสดงผล
          </label>
          <select
            id="mobile-branch-picker"
            value={activeBranchId}
            onChange={(e) => setActiveBranchId(e.target.value)}
            className="h-9 w-full rounded-lg border border-white/15 bg-[#031D2A] pl-2.5 pr-8 text-xs font-semibold leading-none text-white"
          >
            <option value="all">ทุกสาขา</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} · {b.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Expand button when collapsed */}
      {onToggleCollapse && collapsed && (
        <div className="flex justify-center border-b border-[#68777F]/20 py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="ขยายแถบเมนู (Ctrl+B)"
            aria-label="ขยายแถบเมนู"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#B4BCC1] transition-colors hover:bg-white/10 hover:text-white"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Groups */}
      <nav
        aria-label="เมนูหลัก"
        className={cn(
          "sidebar-scroll flex-1 overflow-y-auto py-3",
          collapsed ? "space-y-2 px-2" : "space-y-3 px-3"
        )}
      >
        {NAV_GROUPS.map((group, groupIndex) => {
          const items = NAV_ITEMS.filter(
            (item) =>
              item.group === group &&
              item.roles.includes(currentStaff.role) &&
              !hiddenModules.includes(item.href)
          );
          if (items.length === 0) return null;

          const hasActiveItem = items.some((item) =>
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
          );
          const isFoldable = group !== "หน้างานหลัก" && !collapsed;
          const isFolded = isFoldable && Boolean(foldedGroups[group]) && !hasActiveItem;

          // Aggregate count shown on folded group header
          const groupBadgeTotal = items.reduce(
            (sum, it) => sum + (it.badgeKey ? queueCounts[it.badgeKey] : 0),
            0
          );

          return (
            <div
              key={group}
              className={cn(
                collapsed && groupIndex > 0 && "border-t border-white/10 pt-2"
              )}
            >
              {!collapsed &&
                (isFoldable ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group)}
                    className="mb-1 flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[11px] font-semibold text-[#B4BCC1] hover:bg-white/5 hover:text-white"
                    aria-expanded={!isFolded}
                  >
                    <span className="flex items-center gap-1.5">
                      {isFolded ? (
                        <ChevronRight className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      {group}
                    </span>
                    {isFolded && groupBadgeTotal > 0 && (
                      <span className="rounded-full bg-[#0D9488]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#5EEAD4]">
                        {groupBadgeTotal}
                      </span>
                    )}
                  </button>
                ) : (
                  <p className="mb-1 px-2.5 text-[11px] font-semibold text-[#B4BCC1]">
                    {group}
                  </p>
                ))}

              {!isFolded && (
                <ul className="space-y-0.5">
                  {items.map((item: NavItem) => {
                    const Icon = ICONS[item.href] ?? FileText;
                    const active =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname.startsWith(item.href);
                    const count = item.badgeKey ? queueCounts[item.badgeKey] : 0;

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          title={
                            collapsed
                              ? count > 0
                                ? `${item.label} (${count})`
                                : item.label
                              : undefined
                          }
                          aria-label={collapsed ? item.label : undefined}
                          className={cn(
                            "relative flex min-h-[40px] items-center rounded-lg text-[13px] font-medium transition-colors lg:min-h-[38px]",
                            collapsed
                              ? "justify-center px-0 py-2"
                              : "justify-between gap-2 px-3 py-1.5",
                            active
                              ? "bg-[#0F766E] text-white shadow-xs"
                              : "text-[#E2E8EC] hover:bg-[#031D2A] hover:text-white"
                          )}
                        >
                          <span
                            className={cn(
                              "flex items-center truncate",
                              collapsed ? "justify-center" : "gap-2.5"
                            )}
                          >
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                active ? "text-white" : "text-[#0D9488]"
                              )}
                            />
                            {!collapsed && (
                              <span className="truncate">{item.label}</span>
                            )}
                          </span>

                          {/* Live Queue / Alert Badge */}
                          {count > 0 &&
                            (collapsed ? (
                              <span
                                className={cn(
                                  "absolute right-1.5 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none",
                                  item.badgeTone === "danger"
                                    ? "bg-red-500 text-white"
                                    : "bg-[#0D9488] text-white"
                                )}
                              >
                                {count > 99 ? "99+" : count}
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold leading-none",
                                  item.badgeTone === "danger"
                                    ? "bg-red-500 text-white"
                                    : item.badgeTone === "brand"
                                      ? active
                                        ? "bg-white text-[#0F766E]"
                                        : "bg-[#0D9488] text-white"
                                      : "bg-white/15 text-[#E2E8EC]"
                                )}
                              >
                                {count > 99 ? "99+" : count}
                              </span>
                            ))}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* PWA Install Prompt (shows automatically on installable Android / Desktop browsers) */}
      {installPrompt && (
        <div
          className={cn(
            "border-t border-[#68777F]/20 py-2",
            collapsed ? "flex justify-center px-2" : "px-4"
          )}
        >
          <button
            type="button"
            onClick={() => void handleInstallApp()}
            title="ติดตั้งแอป Zervy Vet ลงเครื่อง"
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0D9488] text-xs font-semibold text-white transition-colors hover:bg-[#0F766E]",
              collapsed ? "h-8 w-8" : "h-8 w-full px-3"
            )}
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>ติดตั้งแอปลงเครื่อง</span>}
          </button>
        </div>
      )}

      {/* Support Contact (Zervy) */}
      <div
        className={cn(
          "border-t border-[#68777F]/20 py-2.5",
          collapsed ? "flex flex-col items-center gap-1.5 px-2" : "px-4"
        )}
      >
        {collapsed ? (
          <a
            href="https://line.me/R/ti/p/@454mnupe"
            target="_blank"
            rel="noopener noreferrer"
            title="ติดต่อทีมงาน Zervy (LINE @454mnupe · 092-409-6447)"
            aria-label="ติดต่อทีมงาน Zervy"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5EEAD4] hover:bg-white/10"
          >
            <MessageCircle className="h-4 w-4" />
          </a>
        ) : (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              ติดต่อผู้ดูแล Zervy
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <a
                href="https://line.me/R/ti/p/@454mnupe"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-[#0D9488]/40 bg-[#0D9488]/20 px-2 text-[11px] font-semibold text-[#5EEAD4] transition-colors hover:bg-[#0D9488]/30 hover:text-white"
              >
                <MessageCircle className="h-3 w-3 shrink-0" />
                แชท LINE
              </a>
              <a
                href="tel:0924096447"
                title="โทร 092-409-6447"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 text-[11px] font-semibold text-[#E2E8F0] transition-colors hover:bg-white/10 hover:text-white"
              >
                <Phone className="h-3 w-3 shrink-0" />
                โทรติดต่อ
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Footer: Online status + Logout */}
      <div
        className={cn(
          "border-t border-[#68777F]/25 bg-[#031D2A] py-3 text-xs",
          collapsed ? "flex flex-col items-center gap-2 px-2" : "px-4"
        )}
      >
        <div
          className={cn(
            "flex items-center",
            collapsed ? "flex-col gap-2" : "justify-between gap-2"
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                "h-2 w-2 shrink-0 rounded-full",
                realDb ? "bg-emerald-400" : demoActive ? "bg-[#0D9488]" : "bg-amber-400"
              )}
              aria-hidden="true"
              title={
                realDb
                  ? formatDisplayUsername(authUser?.email) || "ออนไลน์"
                  : demoActive
                    ? "โหมดทดลอง"
                    : "ยังไม่เชื่อมต่อฐานข้อมูล"
              }
            />
            {!collapsed && (
              <span className="truncate text-[#B4BCC1]">
                {realDb
                  ? formatDisplayUsername(authUser?.email) || "ออนไลน์"
                  : demoActive
                    ? "โหมดทดลอง"
                    : "ยังไม่เชื่อมต่อฐานข้อมูล"}
              </span>
            )}
          </div>
          {realDb && authUser && (
            <button
              type="button"
              onClick={onSignOut}
              title="ออกจากระบบ"
              aria-label="ออกจากระบบ"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#B4BCC1] hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ClinicShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const realDb = isRealSupabaseConfigured();
  const {
    authUser,
    authLoading,
    signOut,
    currentStaff,
    settings,
    branches,
    activeBranchId,
    setActiveBranchId,
    refreshQueueCounts,
  } = useClinic();

  const lastNavRefreshRef = useRef<number>(0);
  useEffect(() => {
    if (realDb && !authUser) return;
    const now = Date.now();
    if (now - lastNavRefreshRef.current < 4000) return;
    lastNavRefreshRef.current = now;
    void refreshQueueCounts();
  }, [pathname, realDb, authUser, refreshQueueCounts]);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [minSplashDone, setMinSplashDone] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMinSplashDone(true), 250);
    return () => window.clearTimeout(t);
  }, []);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("vetcore_sidebar_collapsed");
      if (saved === "true") setSidebarCollapsed(true);
    }
  }, []);

  useEffect(() => {
    if (realDb && !authLoading && !authUser) {
      router.replace("/login");
    }
  }, [realDb, authLoading, authUser, router]);

  function handleToggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("vetcore_sidebar_collapsed", String(next));
      }
      return next;
    });
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setSidebarCollapsed((prev) => {
          const next = !prev;
          window.localStorage.setItem("vetcore_sidebar_collapsed", String(next));
          return next;
        });
        return;
      }
      if (e.key === "Escape") {
        setMobileOpen(false);
        setSearchOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const currentItem =
    NAV_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? NAV_ITEMS[0];

  const todayLabel = formatThaiDate(new Date());

  async function handleSignOut() {
    await signOut();
    toast.success("ออกจากระบบแล้ว");
    router.replace("/login");
  }

  if ((realDb && (authLoading || !authUser)) || !minSplashDone) {
    return (
      <ZervySplashLoader
        message={
          authLoading
            ? "กำลังตรวจสอบสิทธิ์เข้าใช้งาน..."
            : !authUser && realDb
              ? "กำลังเข้าสู่หน้าลงชื่อใช้งาน..."
              : "กำลังเตรียมความพร้อมระบบ..."
        }
      />
    );
  }

  const hasRouteAccess = currentItem.roles.includes(currentStaff.role);

  return (
    <div className="flex min-h-screen bg-[#F6F9FA] print:block print:min-h-0 print:bg-white">
      <aside
        className={cn(
          "no-print hidden shrink-0 transition-[width] duration-200 lg:block",
          sidebarCollapsed ? "w-[72px]" : "w-60"
        )}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent
            pathname={pathname}
            collapsed={sidebarCollapsed}
            onToggleCollapse={handleToggleSidebar}
            onSignOut={() => void handleSignOut()}
          />
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="เมนูนำทาง"
        >
          <div
            className="fixed inset-0 bg-[#042130]/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex w-64 max-w-[85vw] flex-col">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="ปิดเมนู"
              className="absolute right-2.5 top-2.5 flex h-11 w-11 items-center justify-center rounded-full text-slate-200 hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
              onSignOut={() => {
                setMobileOpen(false);
                void handleSignOut();
              }}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <header className="no-print sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] bg-white px-4 py-2 lg:flex-nowrap lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="เปิดเมนูนำทาง"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-[#CCCCCC] text-[#101314] hover:bg-[#F6F9FA] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-bold text-[#042130] sm:text-lg">
              {currentItem.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-[45px] border border-[#CCCCCC] bg-[#F6F9FA] px-3.5 text-xs font-medium text-[#535862] hover:border-[#0D9488] hover:text-[#042130]"
              title="ค้นหาด่วน (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-[#0D9488]" />
              <span className="hidden sm:inline">ค้นหาด่วน...</span>
              <kbd className="hidden rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#666666] md:inline">
                Ctrl+K
              </kbd>
            </button>

            {branches.length > 1 && settings.clinic_mode !== "compact" && (
              <div className="hidden items-center gap-1.5 sm:flex">
                <Building2 className="h-4 w-4 text-[#0D9488]" />
                <select
                  aria-label="เลือกสาขา"
                  value={activeBranchId}
                  onChange={(e) => setActiveBranchId(e.target.value)}
                  className="h-9 rounded-full border border-[#CCCCCC] bg-white pl-3.5 pr-9 text-xs font-semibold leading-none text-[#042130] transition-colors hover:border-[#0D9488] focus:border-[#0D9488] focus:outline-none"
                >
                  <option value="all">ทุกสาขา</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[45px] border border-[#99F6E4] bg-[#F0FDFA] px-3 text-xs font-semibold text-[#0F766E]"
              title={`ผู้ใช้งาน: ${currentStaff.full_name}`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[110px] truncate">
                {ROLE_LABEL[currentStaff.role]}
              </span>
            </div>

            <span className="hidden text-xs font-medium text-[#535862] md:inline">
              {todayLabel}
            </span>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-x-hidden p-4 lg:p-7 print:p-0">
          {!isRealSupabaseConfigured() && (
            <div className="no-print mx-auto mb-4 flex max-w-[1253px] flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-2 text-xs text-[#535862]">
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
                {isDemoModeActive() ? (
                  <span>
                    <strong className="text-[#042130]">โหมดทดลอง</strong> · ข้อมูลจำลองในเครื่อง
                  </span>
                ) : (
                  <span>ยังไม่เชื่อมต่อฐานข้อมูล</span>
                )}
              </span>

              <div className="flex items-center gap-1.5">
                {isDemoModeActive() ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        resetDemoDatabase();
                        toast.success("รีเซ็ตข้อมูลทดลองแล้ว");
                        window.location.reload();
                      }}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-[45px] border border-[#CCCCCC] px-2.5 text-[11px] font-semibold text-[#042130] hover:bg-[#F6F9FA]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      รีเซ็ต
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDemoModeEnabled(false);
                        window.location.reload();
                      }}
                      className="inline-flex min-h-[30px] items-center rounded-[45px] px-2 text-[11px] text-[#666666] hover:bg-[#F6F9FA]"
                    >
                      ปิด
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDemoModeEnabled(true);
                      window.location.reload();
                    }}
                    className="inline-flex min-h-[30px] items-center rounded-[45px] bg-[#0F766E] px-3 text-[11px] font-semibold text-white hover:bg-[#115E59]"
                  >
                    เปิดโหมดทดลอง
                  </button>
                )}
              </div>
            </div>
          )}
          <div key={pathname} className="sf-tab-enter">
            {hasRouteAccess ? (
              children
            ) : (
              <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[#E5E5E5] bg-white p-8 text-center shadow-sm">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-base font-bold text-[#042130]">
                  จำกัดสิทธิ์การเข้าถึงหน้านี้
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#535862]">
                  บัญชีตำแหน่ง{" "}
                  <strong className="text-[#042130]">
                    {ROLE_LABEL[currentStaff.role]}
                  </strong>{" "}
                  ไม่มีสิทธิ์เปิดเมนู <strong>{currentItem.label}</strong>{" "}
                  กรุณาติดต่อผู้บริหารคลินิกหากต้องการปรับสิทธิ์
                </p>
                <div className="mt-5">
                  <Button type="button" size="sm" onClick={() => router.push("/")}>
                    กลับหน้าภาพรวม
                  </Button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
