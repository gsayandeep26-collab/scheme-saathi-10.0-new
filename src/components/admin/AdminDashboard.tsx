import {
  Activity,
  BarChart3,
  Bot,
  CheckSquare,
  Database,
  FileText,
  GitCompare,
  History,
  Layers,
  Megaphone,
  PlugZap,
  RefreshCw,
  Scale,
  Settings,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { AdminSectionId } from "./adminShared";
import { formatBytes, formatDateTime, StatusDot } from "./adminShared";

interface OverviewData {
  stats: {
    total_schemes: number;
    total_catalog_records: number;
    central_schemes: number;
    state_schemes: number;
    draft_schemes: number;
    archived_schemes: number;
    registered_users: number;
    saved_schemes: number;
    active_integrations: number;
    total_integrations: number;
    checklist_records: number;
    scheme_comparisons: number;
    open_reports: number;
    pending_reviews: number;
    new_contact_messages: number;
    knowledge_entries: number;
    active_announcements: number;
  };
  ai_status: {
    connected: boolean;
    source: string;
    model: string;
    enabled: boolean;
    last_tested_at: string | null;
    last_test_ok: boolean | null;
    last_test_message: string;
  };
  database_health: {
    status: string;
    base_catalog_loaded: boolean;
    custom_schemes_count: number;
    overrides_count: number;
    persistent_encryption_key: boolean;
    backups_count: number;
    catalog_loaded_at: string;
  };
  integrations_summary: {
    id: string;
    name: string;
    category: string;
    enabled: boolean;
    last_test_ok: boolean | null;
    last_tested_at: string | null;
  }[];
  recent_audit: {
    id: string;
    actor_email: string;
    action: string;
    target: string;
    module?: string;
    created_at: string;
  }[];
  content_history: {
    id: string;
    type: string;
    label: string;
    actor: string;
    at: string;
  }[];
  intro_video: {
    filename: string;
    size_bytes: number;
    visible: boolean;
    uploaded_at: string;
  } | null;
  site_maintenance: boolean;
  trust_summary?: {
    total_schemes: number;
    with_official_sources: number;
    recently_verified: number;
    requiring_verification: number;
    broken_links: number;
    outdated_schemes: number;
    conflicting_schemes: number;
    recently_updated_count: number;
    open_issue_reports: number;
  };
}

const MODULE_CARDS: {
  id: AdminSectionId;
  title: string;
  desc: string;
  icon: typeof Layers;
  accent: string;
}[] = [
  { id: "schemes", title: "Scheme Management", desc: "Add, edit, archive, version control & bulk JSON import.", icon: Layers, accent: "text-blue-600 bg-blue-50" },
  { id: "trust", title: "Scheme Trust System", desc: "Official sources, verification dates, broken links & reports.", icon: ShieldCheck, accent: "text-emerald-700 bg-emerald-50" },
  { id: "benefit_gap", title: "Benefit Gap Intelligence", desc: "Anonymized public-welfare gaps, friction & awareness trends.", icon: BarChart3, accent: "text-sky-700 bg-sky-50" },
  { id: "cms", title: "Website Content Management", desc: "Edit homepage copy, FAQs, banners, policies & images.", icon: FileText, accent: "text-indigo-600 bg-indigo-50" },
  { id: "video", title: "Homepage and Media Management", desc: "Upload intro videos up to 5 GB with resume & playback controls.", icon: Video, accent: "text-amber-600 bg-amber-50" },
  { id: "ai", title: "AI Assistant Management", desc: "Model, system prompt, knowledge base & live test console.", icon: Bot, accent: "text-emerald-600 bg-emerald-50" },
  { id: "integrations", title: "API and Integration Management", desc: "Encrypted API keys, connection tests & adapter logs.", icon: PlugZap, accent: "text-violet-600 bg-violet-50" },
  { id: "eligibility", title: "Eligibility Engine Management", desc: "Structured rule editor & live citizen profile tester.", icon: Scale, accent: "text-sky-600 bg-sky-50" },
  { id: "documents", title: "Document Checklist Management", desc: "Manage required, optional & conditional doc overrides.", icon: CheckSquare, accent: "text-teal-600 bg-teal-50" },
  { id: "comparator", title: "Scheme Comparator Management", desc: "Configure max schemes, sections & AI guidance rules.", icon: GitCompare, accent: "text-cyan-600 bg-cyan-50" },
  { id: "users", title: "User Management", desc: "Manage citizen accounts, admin RBAC roles & account status.", icon: Users, accent: "text-rose-600 bg-rose-50" },
  { id: "settings", title: "Website Settings", desc: "Site branding, languages, maintenance mode & section toggles.", icon: Settings, accent: "text-slate-700 bg-slate-100" },
  { id: "analytics", title: "Analytics and Reports", desc: "Feature usage, top schemes, language trends & error logs.", icon: BarChart3, accent: "text-orange-600 bg-orange-50" },
  { id: "backups", title: "Security and Backup Management", desc: "Secret-free JSON exports, snapshots & restore points.", icon: ShieldCheck, accent: "text-emerald-700 bg-emerald-50" },
];

export function AdminDashboard({
  onNavigate,
  onToast,
}: {
  onNavigate: (section: AdminSectionId) => void;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<OverviewData>("/api/admin/overview");
      setData(res);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load dashboard overview.");
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
    );
  }

  if (!data) return null;
  const s = data.stats;

  const kpis = [
    { label: "Total Active Schemes", value: s.total_schemes.toLocaleString(), sub: `${s.draft_schemes} drafts · ${s.archived_schemes} archived` },
    { label: "Central Govt Schemes", value: s.central_schemes.toLocaleString(), sub: "Nationwide eligibility" },
    { label: "State Govt Schemes", value: s.state_schemes.toLocaleString(), sub: "State & UT catalogs" },
    { label: "Registered Users", value: s.registered_users.toLocaleString(), sub: `${s.saved_schemes.toLocaleString()} saved schemes` },
    { label: "Document Checklists", value: s.checklist_records.toLocaleString(), sub: "Saved & overridden records" },
    { label: "Scheme Comparisons", value: s.scheme_comparisons.toLocaleString(), sub: "Saved user comparisons" },
    { label: "Active AI Integrations", value: `${s.active_integrations} / ${s.total_integrations}`, sub: `${s.knowledge_entries} knowledge notes` },
    { label: "Pending Moderation", value: (s.open_reports + s.pending_reviews + s.new_contact_messages).toLocaleString(), sub: `${s.open_reports} reports · ${s.new_contact_messages} inbox` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#102A43] p-6 text-white shadow-sm">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">SCHEME SATHI – SUPER ADMIN</h1>
          <p className="mt-1 text-sm text-slate-300">Your Centralized Platform Management System</p>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${data.database_health.status === "healthy" ? "bg-emerald-400" : "bg-amber-400"}`} />
              Database {data.database_health.status}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${data.ai_status.connected ? "bg-emerald-400" : "bg-amber-400"}`} />
              AI {data.ai_status.connected ? `Connected (${data.ai_status.model})` : "Not configured"}
            </span>
            {data.site_maintenance ? (
              <span className="rounded bg-[#F59E0B] px-2 py-0.5 font-semibold text-[#102A43]">
                Maintenance Mode Active
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("announcements")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/20"
          >
            <Megaphone className="h-3.5 w-3.5" />
            Announcements ({s.active_announcements})
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-[#102A43] tabular-nums">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {data.trust_summary ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Scheme Trust System Overview
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("trust")}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Manage verification &amp; links →
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <button type="button" onClick={() => onNavigate("trust")} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-left hover:border-[#2563EB]">
              <p className="text-[11px] font-medium text-slate-500">Total schemes</p>
              <p className="mt-1 text-xl font-bold text-[#102A43] tabular-nums">{data.trust_summary.total_schemes.toLocaleString()}</p>
            </button>
            <button type="button" onClick={() => onNavigate("trust")} className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-left hover:border-blue-400">
              <p className="text-[11px] font-medium text-blue-700">With official sources</p>
              <p className="mt-1 text-xl font-bold text-[#102A43] tabular-nums">{data.trust_summary.with_official_sources.toLocaleString()}</p>
            </button>
            <button type="button" onClick={() => onNavigate("trust")} className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-left hover:border-amber-400">
              <p className="text-[11px] font-medium text-amber-800">Requiring verification</p>
              <p className="mt-1 text-xl font-bold text-[#102A43] tabular-nums">{data.trust_summary.requiring_verification.toLocaleString()}</p>
            </button>
            <button type="button" onClick={() => onNavigate("trust")} className="rounded-lg border border-red-200 bg-red-50/60 p-3 text-left hover:border-red-400">
              <p className="text-[11px] font-medium text-red-700">Broken links</p>
              <p className="mt-1 text-xl font-bold text-[#102A43] tabular-nums">{data.trust_summary.broken_links.toLocaleString()}</p>
            </button>
            <button type="button" onClick={() => onNavigate("trust")} className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-left hover:border-emerald-400">
              <p className="text-[11px] font-medium text-emerald-700">Recently updated</p>
              <p className="mt-1 text-xl font-bold text-[#102A43] tabular-nums">{data.trust_summary.recently_updated_count.toLocaleString()}</p>
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
            <Database className="h-4 w-4 text-[#2563EB]" />
            Database Health
          </div>
          <div className="mt-3 space-y-2 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span>Status</span>
              <StatusDot ok={data.database_health.status === "healthy"} label={data.database_health.status} />
            </div>
            <div className="flex items-center justify-between">
              <span>Base catalog loaded</span>
              <span className="font-medium text-slate-800">{data.database_health.base_catalog_loaded ? "Yes" : "No"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Custom schemes / overrides</span>
              <span className="font-medium text-slate-800">
                {data.database_health.custom_schemes_count} / {data.database_health.overrides_count}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Persistent encryption key</span>
              <span className={data.database_health.persistent_encryption_key ? "font-medium text-emerald-700" : "font-medium text-amber-700"}>
                {data.database_health.persistent_encryption_key ? "Configured" : "Ephemeral"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Saved snapshots</span>
              <span className="font-medium text-slate-800">{data.database_health.backups_count}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
            <Bot className="h-4 w-4 text-[#2563EB]" />
            AI Service Status
          </div>
          <div className="mt-3 space-y-2 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span>Connection</span>
              <StatusDot ok={data.ai_status.connected} label={data.ai_status.connected ? "Active" : "Needs key"} />
            </div>
            <div className="flex items-center justify-between">
              <span>Model</span>
              <span className="font-mono text-[11px] font-medium text-slate-800">{data.ai_status.model}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Key source</span>
              <span className="font-medium text-slate-800">{data.ai_status.source}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Last tested</span>
              <span className="font-medium text-slate-800">{formatDateTime(data.ai_status.last_tested_at)}</span>
            </div>
            {data.ai_status.last_test_message ? (
              <p className="truncate rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
                {data.ai_status.last_test_message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
            <PlugZap className="h-4 w-4 text-[#2563EB]" />
            API Integration Status
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {data.integrations_summary.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2">
                <span className="truncate text-slate-700">{item.name}</span>
                <StatusDot
                  ok={item.enabled && item.last_test_ok !== false}
                  label={item.enabled ? (item.last_test_ok === false ? "Error" : "Enabled") : "Off"}
                />
              </div>
            ))}
            <div className="border-t border-slate-100 pt-2 text-slate-500">
              {data.intro_video ? (
                <span>
                  Intro video: <strong className="text-slate-700">{data.intro_video.filename}</strong> ({formatBytes(data.intro_video.size_bytes)})
                </span>
              ) : (
                <span>Intro video: Not uploaded</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Platform Management Modules
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {MODULE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="group flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-[#2563EB] hover:shadow-sm"
              >
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[#102A43] group-hover:text-[#2563EB]">
                  {card.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{card.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
              <Activity className="h-4 w-4 text-[#2563EB]" />
              Recent Administrative Activities
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              View audit log
            </button>
          </div>
          {data.recent_audit.length === 0 ? (
            <p className="text-xs text-slate-500">No administrative actions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recent_audit.slice(0, 8).map((entry) => (
                <div key={entry.id} className="flex items-start justify-between gap-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#102A43]">{entry.action}</p>
                    <p className="truncate text-slate-500">
                      {entry.target} · {entry.actor_email}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {formatDateTime(entry.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
              <History className="h-4 w-4 text-[#F59E0B]" />
              Website Content Update History
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("cms")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Open CMS
            </button>
          </div>
          {data.content_history.length === 0 ? (
            <p className="text-xs text-slate-500">No CMS or scheme revisions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.content_history.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#102A43]">
                      <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                        {item.type}
                      </span>
                      {item.label}
                    </p>
                    <p className="truncate text-slate-500">{item.actor}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {formatDateTime(item.at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
