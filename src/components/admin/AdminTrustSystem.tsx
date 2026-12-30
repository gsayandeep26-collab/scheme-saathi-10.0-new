import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  Flag,
  HelpCircle,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { SchemeTrustMetadata, User, VerificationLabel } from "../../types";
import { isSafeExternalHref } from "../TrustBadge";
import { type AdminSectionId, formatDateTime, hasRole, SectionHeader } from "./adminShared";

interface TrustSummary {
  total_schemes: number;
  with_official_sources: number;
  recently_verified: number;
  requiring_verification: number;
  information_unavailable: number;
  application_status_unknown: number;
  broken_links: number;
  checked_links: number;
  outdated_schemes: number;
  conflicting_schemes: number;
  missing_info_schemes: number;
  open_issue_reports: number;
  recently_updated_schemes: {
    slug: string;
    title: string;
    responsible_body: string;
    verification_status: VerificationLabel;
    last_verified_date: string | null;
    updated_at: string | null;
    updated_by?: string;
  }[];
}

interface TrustSchemeItem {
  slug: string;
  title: string;
  ministry: string;
  department?: string;
  state_or_ministry?: string;
  is_state_scheme?: boolean;
  state?: string;
  category: string;
  source_url: string;
  apply_url: string;
  official_website?: string;
  source_publication_date?: string | null;
  last_verified_date?: string | null;
  verification_note?: string;
  application_status?: "open" | "closed" | "unknown";
  conflict_flagged?: boolean;
  conflict_note?: string;
  updated_at?: string | null;
  updated_by?: string;
  trust: SchemeTrustMetadata;
}

type FilterId =
  | "all"
  | "official"
  | "needs_verification"
  | "recently_verified"
  | "broken"
  | "outdated"
  | "conflict"
  | "missing_info"
  | "unavailable"
  | "app_unknown"
  | "reported"
  | "updated";

const FILTER_OPTIONS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "official", label: "Official Source" },
  { id: "needs_verification", label: "Verification Required" },
  { id: "recently_verified", label: "Recently Verified" },
  { id: "broken", label: "Broken Links" },
  { id: "outdated", label: "Outdated" },
  { id: "conflict", label: "Conflicting" },
  { id: "missing_info", label: "Missing Info" },
  { id: "unavailable", label: "Unavailable" },
  { id: "app_unknown", label: "App Status Unknown" },
  { id: "reported", label: "Open Reports" },
  { id: "updated", label: "Recently Updated" },
];

const LABEL_DISPLAY: Record<VerificationLabel, { text: string; cls: string }> = {
  official_source_linked: {
    text: "Official source linked",
    cls: "border-blue-200 bg-blue-50 text-blue-700",
  },
  recently_verified: {
    text: "Information recently verified",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  verification_required: {
    text: "Verification required",
    cls: "border-amber-200 bg-amber-50 text-amber-800",
  },
  information_unavailable: {
    text: "Information unavailable",
    cls: "border-red-200 bg-red-50 text-red-700",
  },
  application_status_unknown: {
    text: "Application status unknown",
    cls: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

function StatusPill({ status }: { status: VerificationLabel }) {
  const cfg = LABEL_DISPLAY[status] || LABEL_DISPLAY.verification_required;
  const Icon =
    status === "recently_verified"
      ? CheckCircle2
      : status === "official_source_linked"
        ? Link2
        : status === "information_unavailable"
          ? ShieldAlert
          : status === "application_status_unknown"
            ? HelpCircle
            : AlertTriangle;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${cfg.cls}`}>
      <Icon className="h-3 w-3 shrink-0" />
      {cfg.text}
    </span>
  );
}

function LinkStatusChip({ lc }: { lc: SchemeTrustMetadata["link_check"] }) {
  if (!lc) {
    return <span className="text-[11px] text-slate-400">Not checked</span>;
  }
  const map: Record<string, { label: string; cls: string }> = {
    ok: { label: lc.status_code ? `OK (${lc.status_code})` : "OK", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    redirect: { label: lc.status_code ? `Redirect (${lc.status_code})` : "Redirect", cls: "bg-blue-50 text-blue-700 border-blue-200" },
    broken: { label: lc.status_code ? `Broken (${lc.status_code})` : "Broken", cls: "bg-red-50 text-red-700 border-red-200" },
    blocked: { label: "Blocked", cls: "bg-amber-50 text-amber-800 border-amber-200" },
    timeout: { label: "Timeout", cls: "bg-amber-50 text-amber-800 border-amber-200" },
    unreachable: { label: "Unreachable", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  };
  const cfg = map[lc.status] || { label: lc.status, cls: "bg-slate-100 text-slate-600 border-slate-200" };
  return (
    <span
      title={lc.error || lc.final_url || lc.url || ""}
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export function AdminTrustSystem({
  user,
  onToast,
  onNavigate,
  onCatalogChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onNavigate: (section: AdminSectionId) => void;
  onCatalogChanged?: () => void;
}) {
  const canEdit = hasRole(user, "scheme_manager");

  const [summary, setSummary] = useState<TrustSummary | null>(null);
  const [items, setItems] = useState<TrustSchemeItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<FilterId>("all");
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [checkingSlug, setCheckingSlug] = useState<string | null>(null);
  const [batchChecking, setBatchChecking] = useState(false);

  const [editing, setEditing] = useState<TrustSchemeItem | null>(null);
  const [form, setForm] = useState({
    official_website: "",
    source_url: "",
    apply_url: "",
    ministry: "",
    department: "",
    source_publication_date: "",
    last_verified_date: "",
    mark_verified_now: false,
    application_status: "unknown" as "open" | "closed" | "unknown",
    verification_note: "",
    conflict_flagged: false,
    conflict_note: "",
  });
  const [saving, setSaving] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const res = await apiFetch<TrustSummary>("/api/admin/trust/summary");
      setSummary(res);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load trust summary.");
    }
  }, [onToast]);

  const loadSchemes = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        filter,
        page: String(page),
        limit: "15",
      });
      if (query.trim()) params.set("q", query.trim());
      const res = await apiFetch<{
        items: TrustSchemeItem[];
        total: number;
        page: number;
        limit: number;
        total_pages: number;
      }>(`/api/admin/trust/schemes?${params.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.total_pages || 1);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load schemes.");
    } finally {
      setLoading(false);
    }
  }, [filter, page, query, onToast]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadSchemes();
  }, [loadSchemes]);

  const openEditor = (item: TrustSchemeItem) => {
    setEditing(item);
    setForm({
      official_website: item.official_website || item.trust.official_website || "",
      source_url: item.source_url || "",
      apply_url: item.apply_url || item.trust.official_application_url || "",
      ministry: item.ministry || "",
      department: item.department || "",
      source_publication_date: item.source_publication_date || item.trust.source_publication_date || "",
      last_verified_date: item.last_verified_date || item.trust.last_verified_date || "",
      mark_verified_now: false,
      application_status: item.application_status || item.trust.application_status || "unknown",
      verification_note: item.verification_note || item.trust.verification_note || "",
      conflict_flagged: Boolean(item.conflict_flagged),
      conflict_note: item.conflict_note || "",
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiFetch(`/api/admin/trust/schemes/${encodeURIComponent(editing.slug)}`, {
        method: "PATCH",
        body: JSON.stringify({
          official_website: form.official_website.trim(),
          source_url: form.source_url.trim(),
          apply_url: form.apply_url.trim(),
          ministry: form.ministry.trim(),
          department: form.department.trim(),
          source_publication_date: form.source_publication_date.trim() || null,
          last_verified_date: form.mark_verified_now ? undefined : form.last_verified_date.trim() || null,
          mark_verified_now: form.mark_verified_now,
          application_status: form.application_status,
          verification_note: form.verification_note.trim(),
          conflict_flagged: form.conflict_flagged,
          conflict_note: form.conflict_note.trim(),
        }),
      });
      onToast(
        "success",
        form.mark_verified_now
          ? `Verified and updated "${editing.title}".`
          : `Trust record updated for "${editing.title}".`
      );
      setEditing(null);
      await Promise.all([loadSummary(), loadSchemes()]);
      if (onCatalogChanged) onCatalogChanged();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save trust metadata.");
    } finally {
      setSaving(false);
    }
  };

  const handleCheckLink = async (slug: string) => {
    setCheckingSlug(slug);
    try {
      const res = await apiFetch<{ link_check: { status: string; status_code?: number; error?: string } }>(
        `/api/admin/trust/schemes/${encodeURIComponent(slug)}/check-link`,
        { method: "POST" }
      );
      onToast(
        res.link_check.status === "broken" ? "error" : "info",
        `Link check result: ${res.link_check.status}${res.link_check.status_code ? ` (${res.link_check.status_code})` : ""}`
      );
      await Promise.all([loadSummary(), loadSchemes()]);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to check link.");
    } finally {
      setCheckingSlug(null);
    }
  };

  const handleBatchCheck = async () => {
    setBatchChecking(true);
    try {
      const res = await apiFetch<{
        checked: { slug: string; status: string }[];
        summary: TrustSummary;
      }>("/api/admin/trust/check-links-batch", {
        method: "POST",
        body: JSON.stringify({ limit: 6 }),
      });
      setSummary(res.summary);
      const broken = res.checked.filter((c) => c.status === "broken").length;
      onToast(
        broken > 0 ? "info" : "success",
        `Checked ${res.checked.length} official link${res.checked.length === 1 ? "" : "s"}${broken > 0 ? ` — ${broken} broken found.` : "."}`
      );
      await loadSchemes();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Batch link check failed.");
    } finally {
      setBatchChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Scheme Trust System"
        subtitle="Track official government sources, real verification dates, conflicting details, and link health. Dates are never fabricated."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("moderation")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Flag className="h-3.5 w-3.5 text-amber-600" />
              Issue Reports ({summary?.open_issue_reports ?? 0})
            </button>
            {canEdit && (
              <button
                type="button"
                disabled={batchChecking}
                onClick={() => void handleBatchCheck()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {batchChecking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                Check Links (Next 6)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void loadSummary();
                void loadSchemes();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* 5 Primary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => {
            setFilter("all");
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-[#2563EB]"
        >
          <p className="text-xs font-medium text-slate-500">Total Schemes</p>
          <p className="mt-1.5 text-2xl font-bold text-[#102A43] tabular-nums">
            {(summary?.total_schemes ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Active catalog records</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter("official");
            setPage(1);
          }}
          className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 text-left shadow-xs transition hover:border-blue-400"
        >
          <p className="text-xs font-medium text-blue-700">Official Sources</p>
          <p className="mt-1.5 text-2xl font-bold text-[#102A43] tabular-nums">
            {(summary?.with_official_sources ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-blue-600/80">Linked to gov portals</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter("needs_verification");
            setPage(1);
          }}
          className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-left shadow-xs transition hover:border-amber-400"
        >
          <p className="text-xs font-medium text-amber-800">Requiring Verification</p>
          <p className="mt-1.5 text-2xl font-bold text-[#102A43] tabular-nums">
            {(summary?.requiring_verification ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-amber-700/80">Flagged, outdated, or reported</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter("broken");
            setPage(1);
          }}
          className="rounded-xl border border-red-200 bg-red-50/40 p-4 text-left shadow-xs transition hover:border-red-400"
        >
          <p className="text-xs font-medium text-red-700">Broken Links</p>
          <p className="mt-1.5 text-2xl font-bold text-[#102A43] tabular-nums">
            {(summary?.broken_links ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-red-600/80">
            {summary?.checked_links ?? 0} checked so far
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter("updated");
            setPage(1);
          }}
          className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-left shadow-xs transition hover:border-emerald-400"
        >
          <p className="text-xs font-medium text-emerald-700">Recently Updated</p>
          <p className="mt-1.5 text-2xl font-bold text-[#102A43] tabular-nums">
            {(summary?.recently_updated_schemes.length ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-emerald-700/80">
            {summary?.recently_verified ?? 0} verified &lt;180d
          </p>
        </button>
      </div>

      {/* Secondary health pills */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span className="font-semibold text-[#102A43]">Data Quality Signals:</span>
        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
          Outdated: <strong>{summary?.outdated_schemes ?? 0}</strong>
        </span>
        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
          Conflicting: <strong>{summary?.conflicting_schemes ?? 0}</strong>
        </span>
        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
          Missing Info: <strong>{summary?.missing_info_schemes ?? 0}</strong>
        </span>
        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
          App Status Unknown: <strong>{summary?.application_status_unknown ?? 0}</strong>
        </span>
        <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
          Open Reports: <strong>{summary?.open_issue_reports ?? 0}</strong>
        </span>
      </div>

      {/* Search + Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(searchInput);
            setPage(1);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by scheme name, ministry, slug, or official URL..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#2563EB]"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Search
          </button>
          {(query || filter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setQuery("");
                setFilter("all");
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
          )}
        </form>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setFilter(opt.id);
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                filter === opt.id
                  ? "bg-[#102A43] text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scheme Trust Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Official Scheme & Body</th>
                <th className="px-4 py-3">Verification Status</th>
                <th className="px-4 py-3">Source & Link Health</th>
                <th className="px-4 py-3">Last Verified</th>
                <th className="px-4 py-3">Signals</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Loading scheme trust records...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No schemes match the selected filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.slug} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-top max-w-[260px]">
                      <p className="font-semibold text-[#102A43] line-clamp-2">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                        {item.trust.responsible_body || "Unspecified"}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400 truncate">
                        {item.slug}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <StatusPill status={item.trust.verification_status} />
                      <p className="mt-1 text-[10px] text-slate-500">
                        App status:{" "}
                        <strong className="capitalize">{item.trust.application_status}</strong>
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top max-w-[220px]">
                      <div className="flex flex-col gap-1">
                        {isSafeExternalHref(item.trust.official_website) ? (
                          <a
                            href={item.trust.official_website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline truncate"
                          >
                            <span className="truncate">
                              {item.trust.official_website.replace(/^https?:\/\//, "")}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-red-600 font-medium">No official URL</span>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <LinkStatusChip lc={item.trust.link_check} />
                          {item.trust.is_official_gov_domain && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                              .gov
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {item.trust.last_verified_date ? (
                        <div>
                          <p className="font-mono text-[11px] font-semibold text-emerald-700">
                            {item.trust.last_verified_date}
                          </p>
                          {item.trust.verified_by && (
                            <p className="text-[10px] text-slate-400 truncate max-w-[140px]">
                              {item.trust.verified_by}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] font-medium text-amber-700">
                          Not yet verified
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap gap-1">
                        {item.trust.has_conflict && (
                          <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                            Conflict
                          </span>
                        )}
                        {item.trust.is_outdated && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Outdated
                          </span>
                        )}
                        {item.trust.open_reports_count > 0 && (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">
                            {item.trust.open_reports_count} report{item.trust.open_reports_count === 1 ? "" : "s"}
                          </span>
                        )}
                        {item.trust.missing_fields.length > 0 && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {item.trust.missing_fields.length} missing
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canEdit && (
                          <button
                            type="button"
                            disabled={checkingSlug === item.slug}
                            onClick={() => void handleCheckLink(item.slug)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            title="Check official URL"
                          >
                            {checkingSlug === item.slug ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Link2 className="h-3 w-3" />
                            )}
                            Check
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditor(item)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#102A43] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                        >
                          <Edit3 className="h-3 w-3" />
                          {canEdit ? "Edit / Verify" : "View"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span>
            Showing <strong>{items.length}</strong> of <strong>{total.toLocaleString()}</strong> schemes (Page {page} of {totalPages})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Recently Updated Schemes Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
            <Clock className="h-4 w-4 text-[#2563EB]" />
            Recently Updated Schemes
          </h3>
          <button
            type="button"
            onClick={() => {
              setFilter("updated");
              setPage(1);
            }}
            className="text-xs font-medium text-[#2563EB] hover:underline"
          >
            Filter table
          </button>
        </div>
        {!summary || summary.recently_updated_schemes.length === 0 ? (
          <p className="text-xs text-slate-500">
            No schemes have been manually verified or updated yet. Select any scheme above to verify its official source and record an actual verification date.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {summary.recently_updated_schemes.map((u) => (
              <div key={u.slug} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#102A43] truncate">{u.title}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {u.responsible_body} · Verified:{" "}
                    <strong>{u.last_verified_date || "Not yet verified"}</strong>
                    {u.updated_by ? ` · by ${u.updated_by}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={u.verification_status} />
                  <span className="text-[11px] text-slate-400">
                    {formatDateTime(u.updated_at)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit & Verify Modal */}
      {editing && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-[#102A43]/60 p-4 backdrop-blur-xs">
          <div className="my-8 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#2563EB]" />
                  <h3 className="text-base font-bold text-[#102A43]">Verify & Edit Trust Record</h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{editing.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="space-y-4 p-6 text-xs">
              {editing.trust.conflict_notes.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                  <p className="font-semibold">Active Conflict / Issue Notes</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {editing.trust.conflict_notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Official Government Website</label>
                  <input
                    type="url"
                    disabled={!canEdit}
                    value={form.official_website}
                    onChange={(e) => setForm((f) => ({ ...f, official_website: e.target.value }))}
                    placeholder="https://example.gov.in"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Official Application URL</label>
                  <input
                    type="url"
                    disabled={!canEdit}
                    value={form.apply_url}
                    onChange={(e) => setForm((f) => ({ ...f, apply_url: e.target.value }))}
                    placeholder="https://apply.example.gov.in"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Ministry / State Authority</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={form.ministry}
                    onChange={(e) => setForm((f) => ({ ...f, ministry: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Department (Optional)</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={form.department}
                    onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Source Publication Date (if known)</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={form.source_publication_date}
                    onChange={(e) => setForm((f) => ({ ...f, source_publication_date: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Application Status</label>
                  <select
                    disabled={!canEdit}
                    value={form.application_status}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        application_status: e.target.value as "open" | "closed" | "unknown",
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                  >
                    <option value="unknown">Application status unknown</option>
                    <option value="open">Applications open</option>
                    <option value="closed">Applications closed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Primary Source Reference URL</label>
                <input
                  type="url"
                  disabled={!canEdit}
                  value={form.source_url}
                  onChange={(e) => setForm((f) => ({ ...f, source_url: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Verification Note (Visible to citizens)</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={form.verification_note}
                  onChange={(e) => setForm((f) => ({ ...f, verification_note: e.target.value }))}
                  placeholder="Optional note explaining what was checked against the official portal..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#2563EB] disabled:bg-slate-50"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.mark_verified_now}
                    onChange={(e) => setForm((f) => ({ ...f, mark_verified_now: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                  />
                  <span>
                    <strong className="text-[#102A43]">Mark verified today</strong>
                    <span className="block text-[11px] text-slate-500">
                      Only check this after reviewing the official government source. Records today&apos;s actual date and your administrator account.
                    </span>
                  </span>
                </label>

                {!form.mark_verified_now && (
                  <div className="pl-6">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Recorded Last Verified Date (leave blank if unverified)
                    </label>
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={form.last_verified_date}
                      onChange={(e) => setForm((f) => ({ ...f, last_verified_date: e.target.value }))}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#2563EB]"
                    />
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.conflict_flagged}
                    onChange={(e) => setForm((f) => ({ ...f, conflict_flagged: e.target.checked }))}
                    className="h-4 w-4 rounded border-amber-300 accent-amber-600"
                  />
                  <span className="font-semibold text-amber-900">Flag conflicting information</span>
                </label>
                {form.conflict_flagged && (
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={form.conflict_note}
                    onChange={(e) => setForm((f) => ({ ...f, conflict_note: e.target.value }))}
                    placeholder="Briefly describe the discrepancy between official sources..."
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-amber-500"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                {canEdit && (
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {saving ? "Saving..." : "Save Trust Record"}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
