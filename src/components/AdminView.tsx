import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bot,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  GitCompare,
  Layers,
  LayoutDashboard,
  Lock,
  Megaphone,
  Menu,
  MessageSquareWarning,
  PlugZap,
  Scale,
  Settings,
  ShieldCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../api";
import type { Lang, User } from "../types";
import { AdminAiControl } from "./admin/AdminAiControl";
import { AdminAnalytics } from "./admin/AdminAnalytics";
import { AdminAnnouncements } from "./admin/AdminAnnouncements";
import { AdminAudit } from "./admin/AdminAudit";
import { AdminBackups } from "./admin/AdminBackups";
import { AdminBenefitGap } from "./admin/AdminBenefitGap";
import { AdminCms } from "./admin/AdminCms";
import { AdminComparator } from "./admin/AdminComparator";
import { AdminDashboard } from "./admin/AdminDashboard";
import { AdminDocuments } from "./admin/AdminDocuments";
import { AdminEligibility } from "./admin/AdminEligibility";
import { AdminIntegrations } from "./admin/AdminIntegrations";
import { AdminModeration } from "./admin/AdminModeration";
import { AdminSchemes } from "./admin/AdminSchemes";
import { AdminTrustSystem } from "./admin/AdminTrustSystem";
import {
  ADMIN_ROLE_LABELS,
  type AdminSectionId,
  getEffectiveAdminRole,
  type ToastMessage,
  ToastStack,
} from "./admin/adminShared";
import { AdminSettings } from "./admin/AdminSettings";
import { AdminUsers } from "./admin/AdminUsers";
import { AdminVideo } from "./admin/AdminVideo";

interface AdminViewProps {
  user: User | null;
  lang: Lang;
  onUserUpdated: (user: User) => void;
  onRequireAuth: () => void;
  onCatalogChanged: () => void;
  onIntroVideoChanged: () => void;
  onSiteChanged?: () => void;
  onExitAdmin?: () => void;
}

const NAV_GROUPS: {
  label: string;
  items: { id: AdminSectionId; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    label: "Overview",
    items: [
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
      { id: "benefit_gap", label: "Benefit Gap Intelligence", icon: BarChart3 },
      { id: "analytics", label: "Analytics & Reports", icon: Activity },
    ],
  },
  {
    label: "Catalog & Logic",
    items: [
      { id: "schemes", label: "Scheme Management", icon: Layers },
      { id: "trust", label: "Scheme Trust System", icon: ShieldCheck },
      { id: "eligibility", label: "Eligibility Engine", icon: Scale },
      { id: "documents", label: "Document Checklists", icon: CheckSquare },
      { id: "comparator", label: "Scheme Comparator", icon: GitCompare },
    ],
  },
  {
    label: "Content & Media",
    items: [
      { id: "cms", label: "Website Content (CMS)", icon: FileText },
      { id: "video", label: "Homepage Video", icon: Video },
      { id: "announcements", label: "Announcements", icon: Megaphone },
    ],
  },
  {
    label: "AI & Integrations",
    items: [
      { id: "ai", label: "AI Control Center", icon: Bot },
      { id: "integrations", label: "API & Integrations", icon: PlugZap },
    ],
  },
  {
    label: "Governance & System",
    items: [
      { id: "users", label: "Users & Roles (RBAC)", icon: Users },
      { id: "moderation", label: "Reports & Inbox", icon: MessageSquareWarning },
      { id: "settings", label: "Website Settings", icon: Settings },
      { id: "backups", label: "Security & Backups", icon: ShieldCheck },
      { id: "audit", label: "Audit Log", icon: Activity },
    ],
  },
];

export function AdminView({
  user,
  lang,
  onUserUpdated,
  onRequireAuth,
  onCatalogChanged,
  onIntroVideoChanged,
  onSiteChanged,
  onExitAdmin,
}: AdminViewProps) {
  const [adminStatus, setAdminStatus] = useState<{
    has_admin: boolean;
    admin_claimed: boolean;
    passcode_configured: boolean;
  } | null>(null);
  const [claimPasscode, setClaimPasscode] = useState("");
  const [claimError, setClaimError] = useState("");
  const [claiming, setClaiming] = useState(false);

  const [section, setSection] = useState<AdminSectionId>("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((kind: ToastMessage["kind"], text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    apiFetch<{ has_admin: boolean; admin_claimed: boolean; passcode_configured: boolean }>(
      "/api/auth/admin-status"
    )
      .then(setAdminStatus)
      .catch(() => {});
  }, [user]);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError("");
    setClaiming(true);
    try {
      const res = await apiFetch<{ user: User }>("/api/auth/claim-admin", {
        method: "POST",
        body: JSON.stringify({ passcode: claimPasscode }),
      });
      onUserUpdated(res.user);
      setClaimPasscode("");
      notify("success", "Super Admin access activated.");
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : "Unable to activate Super Admin access.");
    } finally {
      setClaiming(false);
    }
  };

  const triggerSiteRefresh = useCallback(() => {
    if (onSiteChanged) onSiteChanged();
  }, [onSiteChanged]);

  // Secure Gate: unauthenticated or non-admin users see the dedicated Super Admin login/setup card
  if (!user || user.role !== "admin") {
    return (
      <div className="flex min-h-[75vh] items-center justify-center bg-[#F8FAFC] px-4 py-12">
        <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
          <div className="bg-[#102A43] p-6 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB]">
                <Lock className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight">SCHEME SATHI – SUPER ADMIN</h1>
                <p className="text-xs text-slate-300">Protected Platform Management Portal</p>
              </div>
            </div>
          </div>

          <div className="space-y-4 p-6">
            {!user ? (
              <>
                <p className="text-sm text-slate-600">
                  Sign in with an authorized administrator account to manage schemes, website content, AI settings, media, and security controls.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="w-full rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Sign In to Super Admin Portal
                </button>
              </>
            ) : adminStatus && !adminStatus.admin_claimed ? (
              <form onSubmit={(e) => void handleClaimAdmin(e)} className="space-y-3">
                <p className="text-sm text-slate-700">
                  No administrator has been claimed yet. Claim initial Super Admin ownership for{" "}
                  <strong className="text-[#102A43]">{user.email}</strong>.
                </p>
                {adminStatus.passcode_configured ? (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Admin Setup Passcode</label>
                    <input
                      type="password"
                      required
                      value={claimPasscode}
                      onChange={(e) => setClaimPasscode(e.target.value)}
                      placeholder="Enter ADMIN_PASSCODE"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#2563EB]"
                    />
                  </div>
                ) : (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    Initial setup mode is open because <code className="font-mono">ADMIN_PASSCODE</code> is not yet set in environment secrets. Set it before public deployment.
                  </p>
                )}
                {claimError ? (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{claimError}</p>
                ) : null}
                <button
                  type="submit"
                  disabled={claiming}
                  className="w-full rounded-lg bg-[#102A43] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {claiming ? "Activating..." : "Claim Super Admin Access"}
                </button>
              </form>
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                Your account (<strong>{user.email}</strong>) does not have administrator privileges. Contact the platform Super Admin for access.
              </div>
            )}

            {onExitAdmin ? (
              <button
                type="button"
                onClick={onExitAdmin}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Return to Public Website
              </button>
            ) : null}
          </div>
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  const adminRole = getEffectiveAdminRole(user);

  const renderSection = () => {
    switch (section) {
      case "dashboard":
        return <AdminDashboard onNavigate={setSection} onToast={notify} />;
      case "benefit_gap":
        return <AdminBenefitGap lang={lang} />;
      case "schemes":
        return <AdminSchemes user={user} onToast={notify} onCatalogChanged={onCatalogChanged} />;
      case "trust":
        return (
          <AdminTrustSystem
            user={user}
            onToast={notify}
            onNavigate={setSection}
            onCatalogChanged={onCatalogChanged}
          />
        );
      case "cms":
        return <AdminCms user={user} onToast={notify} onSiteChanged={triggerSiteRefresh} />;
      case "video":
        return <AdminVideo user={user} onToast={notify} onIntroVideoChanged={onIntroVideoChanged} />;
      case "ai":
        return <AdminAiControl user={user} onToast={notify} />;
      case "integrations":
        return <AdminIntegrations user={user} onToast={notify} />;
      case "eligibility":
        return <AdminEligibility user={user} onToast={notify} onCatalogChanged={onCatalogChanged} />;
      case "documents":
        return <AdminDocuments user={user} onToast={notify} />;
      case "comparator":
        return <AdminComparator user={user} onToast={notify} onSiteChanged={triggerSiteRefresh} />;
      case "announcements":
        return <AdminAnnouncements user={user} onToast={notify} onSiteChanged={triggerSiteRefresh} />;
      case "users":
        return <AdminUsers user={user} onToast={notify} />;
      case "settings":
        return <AdminSettings user={user} onToast={notify} onSiteChanged={triggerSiteRefresh} />;
      case "analytics":
        return <AdminAnalytics user={user} onToast={notify} />;
      case "backups":
        return (
          <AdminBackups
            user={user}
            onToast={notify}
            onCatalogChanged={onCatalogChanged}
            onSiteChanged={triggerSiteRefresh}
          />
        );
      case "audit":
        return <AdminAudit onToast={notify} />;
      case "moderation":
        return <AdminModeration user={user} onToast={notify} />;
      default:
        return <AdminDashboard onNavigate={setSection} onToast={notify} />;
    }
  };

  const sidebarNav = (
    <div className="flex h-full flex-col bg-[#102A43] text-slate-200">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
        {!collapsed ? (
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-white">SCHEME SATHI</p>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#F59E0B]">
              Super Admin
            </p>
          </div>
        ) : (
          <span className="mx-auto text-sm font-bold text-[#F59E0B]">SA</span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded p-1 text-slate-300 hover:bg-white/10 lg:block"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {!collapsed ? (
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </p>
            ) : null}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileOpen(false);
                    }}
                    title={collapsed ? item.label : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                      active
                        ? "bg-[#2563EB] text-white shadow-xs"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    } ${collapsed ? "justify-center" : ""}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        {onExitAdmin ? (
          <button
            type="button"
            onClick={onExitAdmin}
            className={`flex w-full items-center gap-2 rounded-lg bg-white/10 px-2.5 py-2 text-xs font-medium text-white hover:bg-white/20 ${collapsed ? "justify-center" : ""}`}
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            {!collapsed ? <span>Back to Website</span> : null}
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Desktop collapsible sidebar */}
      <aside className={`hidden shrink-0 transition-all duration-200 lg:block ${collapsed ? "w-16" : "w-64"}`}>
        <div className="sticky top-0 h-screen">{sidebarNav}</div>
      </aside>

      {/* Mobile drawer sidebar */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-[100] flex lg:hidden">
          <div className="w-64 max-w-[80vw] shadow-2xl">{sidebarNav}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#102A43]">SCHEME SATHI – SUPER ADMIN</p>
              <p className="hidden truncate text-[11px] text-slate-500 sm:block">
                Your Centralized Platform Management System
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-[#102A43]">{user.name}</p>
              <p className="text-[11px] text-slate-500">{ADMIN_ROLE_LABELS[adminRole]}</p>
            </div>
            <span className="rounded-md bg-[#F59E0B]/15 px-2.5 py-1 text-[11px] font-semibold text-[#102A43]">
              {ADMIN_ROLE_LABELS[adminRole]}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {renderSection()}
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
