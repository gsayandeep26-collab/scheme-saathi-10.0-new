import {
  ArrowLeft,
  Download,
  Lock,
  Printer,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api";
import { formatNumber, t } from "../i18n";
import type { Lang } from "../types";

type DataOrigin = "actual_catalog" | "actual_usage" | "demonstration";
type GapSeverity = "high" | "medium" | "watch";

interface RankedMetric {
  key: string;
  label: string;
  count: number;
  share_pct: number;
  origin: DataOrigin;
  secondary_count?: number;
  note?: string;
}

interface RegionalIndicator {
  region: string;
  region_key: string;
  catalog_schemes: number;
  activity_signals: number | null;
  status: "sufficient_data" | "insufficient_data" | "demonstration";
  origin: DataOrigin;
  awareness_note: string;
}

interface BenefitGapItem {
  id: string;
  title: string;
  category: string;
  severity: GapSeverity;
  origin: DataOrigin;
  affected_count: number;
  affected_unit: string;
  evidence_summary: string;
  recommended_action: string;
  audience: string;
}

interface BenefitGapPayload {
  generated_at: string;
  requested_mode: "auto" | "actual" | "demo";
  effective_view: "actual" | "demonstration";
  has_sufficient_usage_data: boolean;
  is_demonstration_usage: boolean;
  k_anonymity_threshold: number;
  summary: {
    total_active_schemes: number;
    central_schemes: number;
    state_ut_schemes: number;
    schemes_with_metadata_gaps: number;
    unverified_schemes: number;
    broken_links_detected: number;
    total_recorded_signals: number;
    open_citizen_reports: number;
    regions_cataloged: number;
    regions_above_privacy_threshold: number;
  };
  popular_categories: RankedMetric[];
  frequently_searched_benefits: RankedMetric[];
  eligibility_misunderstandings: RankedMetric[];
  application_difficulties: RankedMetric[];
  frequently_missing_documents: RankedMetric[];
  catalog_missing_info_patterns: RankedMetric[];
  regional_awareness: RegionalIndicator[];
  potential_benefit_gaps: BenefitGapItem[];
  language_distribution: {
    lang: string;
    label: string;
    count: number;
    share_pct: number;
    origin: DataOrigin;
  }[];
  methodology_note: string;
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function originLabel(lang: Lang, origin: DataOrigin): string {
  if (origin === "actual_catalog") return t(lang, "benefit_gap.origin_actual_catalog");
  if (origin === "actual_usage") return t(lang, "benefit_gap.origin_actual_usage");
  return t(lang, "benefit_gap.origin_demo");
}

function severityLabel(lang: Lang, sev: GapSeverity): string {
  if (sev === "high") return t(lang, "benefit_gap.sev_high");
  if (sev === "medium") return t(lang, "benefit_gap.sev_medium");
  return t(lang, "benefit_gap.sev_watch");
}

function HorizontalBarList({
  items,
  lang,
  tone = "accent",
  valueUnit,
  showSecondaryCatalog = false,
  emptyText,
}: {
  items: RankedMetric[];
  lang: Lang;
  tone?: "accent" | "warn" | "ok" | "danger" | "slate";
  valueUnit?: string;
  showSecondaryCatalog?: boolean;
  emptyText: string;
}) {
  const maxVal = useMemo(
    () => Math.max(1, ...items.map((i) => i.count)),
    [items]
  );

  if (items.length === 0) {
    return (
      <p className="py-6 text-sm text-ink-muted">
        {emptyText}
      </p>
    );
  }

  const barClass =
    tone === "warn"
      ? "bg-amber-600 dark:bg-amber-500"
      : tone === "ok"
        ? "bg-emerald-600 dark:bg-emerald-500"
        : tone === "danger"
          ? "bg-red-600 dark:bg-red-500"
          : tone === "slate"
            ? "bg-slate-600 dark:bg-slate-400"
            : "bg-accent dark:bg-blue-500";

  return (
    <div className="space-y-3.5">
      {items.map((item) => {
        const widthPct = Math.max(2, Math.round((item.count / maxVal) * 100));
        return (
          <div key={item.key} className="group">
            <div className="flex items-baseline justify-between gap-4 text-xs">
              <span className="truncate font-medium text-ink" title={item.label}>
                {item.label}
              </span>
              <span className="shrink-0 font-mono-num text-ink-secondary">
                {formatNumber(lang, item.count)}
                {valueUnit ? ` ${valueUnit}` : ""}
                <span className="ml-2 text-ink-muted">{item.share_pct}%</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-sm bg-surface-muted">
              <div
                className={`h-full rounded-sm transition-opacity duration-150 group-hover:opacity-85 ${barClass}`}
                style={{ width: `${widthPct}%` }}
                aria-hidden="true"
              />
            </div>
            {(showSecondaryCatalog && typeof item.secondary_count === "number") || item.note ? (
              <p className="mt-1 text-[11px] text-ink-muted">
                {showSecondaryCatalog && typeof item.secondary_count === "number"
                  ? t(lang, "benefit_gap.catalog_supply_note", {
                      count: formatNumber(lang, item.secondary_count),
                    })
                  : item.note}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function LanguageBar({
  items,
  lang,
}: {
  items: BenefitGapPayload["language_distribution"];
  lang: Lang;
}) {
  const total = items.reduce((s, i) => s + i.count, 0);
  const colors = [
    "bg-accent dark:bg-blue-500",
    "bg-emerald-600 dark:bg-emerald-500",
    "bg-amber-600 dark:bg-amber-500",
  ];

  if (total === 0) {
    return (
      <p className="py-4 text-sm text-ink-muted">
        {t(lang, "benefit_gap.empty_actual_usage")}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div
        className="flex h-3 w-full overflow-hidden rounded-sm bg-surface-muted"
        role="img"
        aria-label={t(lang, "benefit_gap.language_title")}
      >
        {items.map((item, idx) => (
          <div
            key={item.lang}
            className={colors[idx % colors.length]}
            style={{ width: `${Math.max(item.share_pct, item.count > 0 ? 2 : 0)}%` }}
            title={`${item.label}: ${item.share_pct}%`}
          />
        ))}
      </div>
      <div className="divide-y divide-hairline">
        {items.map((item, idx) => (
          <div
            key={item.lang}
            className="flex items-center justify-between py-2 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-xs ${colors[idx % colors.length]}`}
                aria-hidden="true"
              />
              <span className="font-medium text-ink">{item.label}</span>
            </div>
            <span className="font-mono-num text-ink-secondary">
              {formatNumber(lang, item.count)}{" "}
              <span className="ml-2 text-ink-muted">{item.share_pct}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BenefitGapDashboard({
  lang,
  endpoint = "/api/intelligence/benefit-gaps",
  embeddedAdmin = false,
  onBack,
  onExploreCategory,
}: {
  lang: Lang;
  endpoint?: string;
  embeddedAdmin?: boolean;
  onBack?: () => void;
  onExploreCategory?: (categoryKey: string) => void;
}) {
  const [mode, setMode] = useState<"auto" | "actual" | "demo">("auto");
  const [data, setData] = useState<BenefitGapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"all" | GapSeverity>("all");
  const [originFilter, setOriginFilter] = useState<"all" | DataOrigin>("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<BenefitGapPayload>(`${endpoint}?mode=${mode}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "benefit_gap.load_error"));
    } finally {
      setLoading(false);
    }
  }, [endpoint, mode, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredGaps = useMemo(() => {
    if (!data) return [];
    return data.potential_benefit_gaps.filter((g) => {
      if (severityFilter !== "all" && g.severity !== severityFilter) return false;
      if (originFilter !== "all" && g.origin !== originFilter) return false;
      return true;
    });
  }, [data, severityFilter, originFilter]);

  const handleExportCsv = () => {
    if (!data) return;
    const rows: string[] = [
      ["Section", "Label", "Count", "Share %", "Data Origin", "Note"].map(escapeCsvCell).join(","),
    ];
    for (const c of data.popular_categories) {
      rows.push(["Popular Category", c.label, c.count, c.share_pct, originLabel(lang, c.origin), c.note || ""].map(escapeCsvCell).join(","));
    }
    for (const b of data.frequently_searched_benefits) {
      rows.push(["Searched Benefit", b.label, b.count, b.share_pct, originLabel(lang, b.origin), b.note || ""].map(escapeCsvCell).join(","));
    }
    for (const e of data.eligibility_misunderstandings) {
      rows.push(["Eligibility Misunderstanding", e.label, e.count, e.share_pct, originLabel(lang, e.origin), e.note || ""].map(escapeCsvCell).join(","));
    }
    for (const d of data.application_difficulties) {
      rows.push(["Application Difficulty", d.label, d.count, d.share_pct, originLabel(lang, d.origin), d.note || ""].map(escapeCsvCell).join(","));
    }
    for (const m of data.frequently_missing_documents) {
      rows.push(["Missing Document", m.label, m.count, m.share_pct, originLabel(lang, m.origin), m.note || ""].map(escapeCsvCell).join(","));
    }
    for (const r of data.regional_awareness) {
      rows.push(
        [
          "Regional Awareness",
          r.region,
          r.activity_signals === null ? "SUPPRESSED (<25)" : r.activity_signals,
          "",
          originLabel(lang, r.origin),
          `${r.catalog_schemes} catalog schemes; ${r.awareness_note}`,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
    for (const g of data.potential_benefit_gaps) {
      rows.push(["Potential Benefit Gap", g.title, g.affected_count, "", originLabel(lang, g.origin), g.recommended_action].map(escapeCsvCell).join(","));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `schemesaathi-benefit-gaps-${data.effective_view}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={embeddedAdmin ? "space-y-8" : "print-container mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-10"}>
      {/* Header */}
      <header className="border-b border-hairline pb-6">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer no-print"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t(lang, "benefit_gap.back_home")}
          </button>
        )}

        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-ink-muted">
              {t(lang, "benefit_gap.kicker")}
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl [text-wrap:balance]">
              {t(lang, "benefit_gap.title")}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary sm:text-base">
              {t(lang, "benefit_gap.subtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {/* Segmented Mode Control */}
            <div
              role="group"
              aria-label={t(lang, "benefit_gap.view_mode_aria")}
              className="flex items-center gap-1 rounded-lg bg-surface-muted p-1"
            >
              <button
                type="button"
                onClick={() => setMode("actual")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  (mode === "actual" || (mode === "auto" && data?.effective_view === "actual"))
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {t(lang, "benefit_gap.mode_actual")}
              </button>
              <button
                type="button"
                onClick={() => setMode("demo")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  (mode === "demo" || (mode === "auto" && data?.effective_view === "demonstration"))
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {t(lang, "benefit_gap.mode_demo")}
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-hairline-strong disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t(lang, "benefit_gap.export_csv")}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-hairline-strong whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              {t(lang, "benefit_gap.print_brief")}
            </button>

            <button
              type="button"
              onClick={() => void load()}
              aria-label={t(lang, "benefit_gap.refresh")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-secondary hover:border-hairline-strong hover:text-ink shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg border border-hairline bg-surface" />
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-lg border border-hairline bg-surface" />
            <div className="h-64 animate-pulse rounded-lg border border-hairline bg-surface" />
          </div>
        </div>
      ) : data ? (
        <>
          {/* Transparent Data-Origin Banner */}
          <div
            className={`rounded-lg border px-5 py-3.5 text-xs leading-relaxed sm:text-sm ${
              data.is_demonstration_usage
                ? "border-warn/35 bg-warn-soft/70 text-ink"
                : "border-ok/30 bg-ok-soft/60 text-ink"
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong className={data.is_demonstration_usage ? "text-warn" : "text-ok"}>
                {data.is_demonstration_usage
                  ? t(lang, "benefit_gap.banner_demo_title")
                  : t(lang, "benefit_gap.banner_actual_title")}
              </strong>
              <span className="font-mono-num text-[11px] text-ink-muted">
                {t(lang, "benefit_gap.updated_label", {
                  date: data.generated_at.slice(0, 10),
                })}
              </span>
            </div>
            <p className="mt-1 text-ink-secondary">{data.methodology_note}</p>
          </div>

          {/* 4-Column KPI Strip (STRICTLY ACTUAL COUNTS) */}
          <section aria-label={t(lang, "benefit_gap.kpi_aria")} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-hairline bg-surface p-5">
              <p className="text-xs font-medium text-ink-muted">
                {t(lang, "benefit_gap.kpi_schemes")}
              </p>
              <p className="mt-2 font-mono-num text-3xl font-bold tracking-tight text-ink">
                {formatNumber(lang, data.summary.total_active_schemes)}
              </p>
              <p className="mt-1.5 text-xs text-ink-muted">
                {t(lang, "benefit_gap.kpi_schemes_sub", {
                  central: formatNumber(lang, data.summary.central_schemes),
                  state: formatNumber(lang, data.summary.state_ut_schemes),
                })}
              </p>
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-5">
              <p className="text-xs font-medium text-ink-muted">
                {t(lang, "benefit_gap.kpi_metadata_gaps")}
              </p>
              <p className="mt-2 font-mono-num text-3xl font-bold tracking-tight text-ink">
                {formatNumber(lang, data.summary.schemes_with_metadata_gaps)}
              </p>
              <p className="mt-1.5 text-xs text-ink-muted">
                {t(lang, "benefit_gap.kpi_metadata_gaps_sub", {
                  unverified: formatNumber(lang, data.summary.unverified_schemes),
                })}
              </p>
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-5">
              <p className="text-xs font-medium text-ink-muted">
                {t(lang, "benefit_gap.kpi_signals")}
              </p>
              <p className="mt-2 font-mono-num text-3xl font-bold tracking-tight text-ink">
                {formatNumber(lang, data.summary.total_recorded_signals)}
              </p>
              <p className="mt-1.5 text-xs text-ink-muted">
                {t(lang, "benefit_gap.kpi_signals_sub", {
                  reports: formatNumber(lang, data.summary.open_citizen_reports),
                })}
              </p>
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-5">
              <p className="text-xs font-medium text-ink-muted">
                {t(lang, "benefit_gap.kpi_regions")}
              </p>
              <p className="mt-2 font-mono-num text-3xl font-bold tracking-tight text-ink">
                {formatNumber(lang, data.summary.regions_above_privacy_threshold)}
                <span className="text-lg font-medium text-ink-muted">
                  {" / "}
                  {formatNumber(lang, data.summary.regions_cataloged)}
                </span>
              </p>
              <p className="mt-1.5 text-xs text-ink-muted">
                {t(lang, "benefit_gap.kpi_regions_sub", {
                  min: formatNumber(lang, data.k_anonymity_threshold),
                })}
              </p>
            </div>
          </section>

          {/* Primary Analytics Row: Categories + Frequently Searched Benefits */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-hairline bg-surface p-6">
              <div className="mb-5 border-b border-hairline pb-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.categories_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t(lang, "benefit_gap.categories_sub")} ·{" "}
                  <span>
                    {data.is_demonstration_usage
                      ? t(lang, "benefit_gap.origin_demo")
                      : t(lang, "benefit_gap.origin_actual_usage")}
                  </span>
                </p>
              </div>
              <HorizontalBarList
                items={data.popular_categories}
                lang={lang}
                tone="accent"
                showSecondaryCatalog
                emptyText={t(lang, "benefit_gap.empty_actual_usage")}
              />
              {onExploreCategory && data.popular_categories.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2 border-t border-hairline pt-4 no-print">
                  {data.popular_categories.slice(0, 3).map((cat) => (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => onExploreCategory(cat.key)}
                      className="text-xs font-medium text-accent hover:underline cursor-pointer"
                    >
                      {t(lang, "benefit_gap.browse_category", { name: cat.label })}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-6">
              <div className="mb-5 border-b border-hairline pb-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.benefits_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t(lang, "benefit_gap.benefits_sub")} ·{" "}
                  <span>
                    {data.is_demonstration_usage
                      ? t(lang, "benefit_gap.origin_demo")
                      : t(lang, "benefit_gap.origin_actual_usage")}
                  </span>
                </p>
              </div>
              <HorizontalBarList
                items={data.frequently_searched_benefits}
                lang={lang}
                tone="ok"
                emptyText={t(lang, "benefit_gap.empty_actual_benefits")}
              />
            </div>
          </section>

          {/* User Difficulties Row: Eligibility Misunderstandings + Application Difficulties */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-hairline bg-surface p-6">
              <div className="mb-5 border-b border-hairline pb-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.eligibility_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t(lang, "benefit_gap.eligibility_sub")} ·{" "}
                  <span>
                    {data.is_demonstration_usage
                      ? t(lang, "benefit_gap.origin_demo")
                      : t(lang, "benefit_gap.origin_actual_usage")}
                  </span>
                </p>
              </div>
              <HorizontalBarList
                items={data.eligibility_misunderstandings}
                lang={lang}
                tone="warn"
                emptyText={t(lang, "benefit_gap.empty_actual_eligibility")}
              />
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-6">
              <div className="mb-5 border-b border-hairline pb-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.difficulties_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t(lang, "benefit_gap.difficulties_sub")} ·{" "}
                  <span>
                    {data.is_demonstration_usage
                      ? t(lang, "benefit_gap.origin_demo")
                      : t(lang, "benefit_gap.origin_actual_usage")}
                  </span>
                </p>
              </div>
              <HorizontalBarList
                items={data.application_difficulties}
                lang={lang}
                tone="danger"
                emptyText={t(lang, "benefit_gap.empty_actual_difficulties")}
              />
            </div>
          </section>

          {/* Documents & Actual Catalog Missing Info Patterns */}
          <section className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-lg border border-hairline bg-surface p-6 lg:col-span-5">
              <div className="mb-5 border-b border-hairline pb-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.docs_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t(lang, "benefit_gap.docs_sub")} ·{" "}
                  <span>
                    {data.is_demonstration_usage
                      ? t(lang, "benefit_gap.origin_demo")
                      : t(lang, "benefit_gap.origin_actual_usage")}
                  </span>
                </p>
              </div>
              <HorizontalBarList
                items={data.frequently_missing_documents}
                lang={lang}
                tone="slate"
                emptyText={t(lang, "benefit_gap.empty_actual_usage")}
              />
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-6 lg:col-span-4">
              <div className="mb-5 border-b border-hairline pb-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.missing_info_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t(lang, "benefit_gap.missing_info_sub")} ·{" "}
                  <span>{t(lang, "benefit_gap.origin_actual_catalog")}</span>
                </p>
              </div>
              <HorizontalBarList
                items={data.catalog_missing_info_patterns.slice(0, 7)}
                lang={lang}
                tone="warn"
                emptyText={t(lang, "benefit_gap.empty_catalog_gaps")}
              />
            </div>

            <div className="rounded-lg border border-hairline bg-surface p-6 lg:col-span-3">
              <div className="mb-5 border-b border-hairline pb-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.language_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {data.is_demonstration_usage
                    ? t(lang, "benefit_gap.origin_demo")
                    : t(lang, "benefit_gap.origin_actual_usage")}
                </p>
              </div>
              <LanguageBar items={data.language_distribution} lang={lang} />
            </div>
          </section>

          {/* Regional Awareness Indicators (Privacy-Gated) */}
          <section className="rounded-lg border border-hairline bg-surface">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline p-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t(lang, "benefit_gap.regional_title")}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t(lang, "benefit_gap.regional_sub", {
                    min: formatNumber(lang, data.k_anonymity_threshold),
                  })}
                </p>
              </div>
              <p className="text-xs font-medium text-ink-secondary">
                {t(lang, "benefit_gap.regional_privacy_line", {
                  min: formatNumber(lang, data.k_anonymity_threshold),
                })}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-hairline bg-surface-muted/60 text-ink-muted">
                  <tr>
                    <th className="px-6 py-3 font-semibold">{t(lang, "benefit_gap.col_region")}</th>
                    <th className="px-4 py-3 text-right font-semibold">{t(lang, "benefit_gap.col_catalog_schemes")}</th>
                    <th className="px-4 py-3 text-right font-semibold">{t(lang, "benefit_gap.col_signals")}</th>
                    <th className="px-4 py-3 font-semibold">{t(lang, "benefit_gap.col_status")}</th>
                    <th className="px-6 py-3 font-semibold">{t(lang, "benefit_gap.col_basis")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {data.regional_awareness.map((r) => (
                    <tr key={r.region_key} className="hover:bg-surface-muted/40">
                      <td className="px-6 py-3 font-medium text-ink">{r.region}</td>
                      <td className="px-4 py-3 text-right font-mono-num text-ink-secondary">
                        {formatNumber(lang, r.catalog_schemes)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-ink">
                        {r.activity_signals === null
                          ? "—"
                          : formatNumber(lang, r.activity_signals)}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {r.status === "insufficient_data" ? (
                          <span className="text-ink-muted">
                            {t(lang, "benefit_gap.regional_insufficient")}
                          </span>
                        ) : r.status === "demonstration" ? (
                          <span className="font-medium text-warn">
                            {t(lang, "benefit_gap.origin_demo")}
                          </span>
                        ) : (
                          <span className="font-medium text-ok">
                            {t(lang, "benefit_gap.regional_sufficient")}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-ink-muted">
                        {r.awareness_note}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* POTENTIAL BENEFIT GAPS (Core Policymaker & NGO Action Section) */}
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
                  {t(lang, "benefit_gap.gaps_section_title")}
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  {t(lang, "benefit_gap.gaps_section_sub")}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <div className="flex items-center gap-1 rounded-lg bg-surface-muted p-1">
                  {(["all", "high", "medium", "watch"] as const).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        severityFilter === sev
                          ? "bg-surface text-ink shadow-xs"
                          : "text-ink-secondary hover:text-ink"
                      }`}
                    >
                      {sev === "all"
                        ? t(lang, "benefit_gap.filter_all")
                        : severityLabel(lang, sev)}
                    </button>
                  ))}
                </div>

                <select
                  aria-label={t(lang, "benefit_gap.origin_filter_aria")}
                  value={originFilter}
                  onChange={(e) => setOriginFilter(e.target.value as "all" | DataOrigin)}
                  className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink focus:outline-none"
                >
                  <option value="all">{t(lang, "benefit_gap.origin_all")}</option>
                  <option value="actual_catalog">{t(lang, "benefit_gap.origin_actual_catalog")}</option>
                  <option value="actual_usage">{t(lang, "benefit_gap.origin_actual_usage")}</option>
                  <option value="demonstration">{t(lang, "benefit_gap.origin_demo")}</option>
                </select>
              </div>
            </div>

            {filteredGaps.length === 0 ? (
              <p className="rounded-lg border border-hairline bg-surface p-6 text-sm text-ink-muted">
                {t(lang, "benefit_gap.gaps_empty")}
              </p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {filteredGaps.map((gap) => (
                  <article
                    key={gap.id}
                    className="flex flex-col justify-between rounded-lg border border-hairline bg-surface p-6"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <span
                          className={
                            gap.severity === "high"
                              ? "font-semibold text-danger"
                              : gap.severity === "medium"
                                ? "font-semibold text-warn"
                                : "font-semibold text-ink-secondary"
                          }
                        >
                          {severityLabel(lang, gap.severity)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{gap.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className={gap.origin === "demonstration" ? "font-medium text-warn" : "font-medium text-ok"}>
                          {originLabel(lang, gap.origin)}
                        </span>
                      </div>

                      <h3 className="mt-2 font-display text-lg font-semibold leading-snug text-ink">
                        {gap.title}
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                        {gap.evidence_summary}
                      </p>
                    </div>

                    <div className="mt-5 space-y-2 border-t border-hairline pt-4 text-xs">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-medium text-ink-muted">
                          {t(lang, "benefit_gap.gap_scope_label")}
                        </span>
                        <span className="font-mono-num font-semibold text-ink">
                          {formatNumber(lang, gap.affected_count)} {gap.affected_unit}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-ink">
                          {t(lang, "benefit_gap.gap_action_label")}:{" "}
                        </span>
                        <span className="text-ink-secondary">{gap.recommended_action}</span>
                      </div>
                      <p className="text-ink-muted">
                        {t(lang, "benefit_gap.gap_audience_label")}: {gap.audience}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Privacy & Methodology Commitment */}
          <section className="border-t border-hairline pt-8">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{t(lang, "benefit_gap.privacy_title")}</span>
            </div>
            <div className="mt-4 grid gap-6 text-xs leading-relaxed text-ink-secondary sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="font-semibold text-ink">{t(lang, "benefit_gap.priv_1_title")}</p>
                <p className="mt-1">{t(lang, "benefit_gap.priv_1_desc")}</p>
              </div>
              <div>
                <p className="font-semibold text-ink">{t(lang, "benefit_gap.priv_2_title")}</p>
                <p className="mt-1">{t(lang, "benefit_gap.priv_2_desc")}</p>
              </div>
              <div>
                <p className="font-semibold text-ink">{t(lang, "benefit_gap.priv_3_title")}</p>
                <p className="mt-1">
                  {t(lang, "benefit_gap.priv_3_desc", {
                    min: formatNumber(lang, data.k_anonymity_threshold),
                  })}
                </p>
              </div>
              <div>
                <p className="font-semibold text-ink">{t(lang, "benefit_gap.priv_4_title")}</p>
                <p className="mt-1">{t(lang, "benefit_gap.priv_4_desc")}</p>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
