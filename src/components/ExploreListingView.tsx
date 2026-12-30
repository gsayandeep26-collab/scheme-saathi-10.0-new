import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  RotateCcw,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import { useSchemeCardTranslations } from "../hooks/useSchemeCardTranslations";
import { formatNumber, langLabel, t, tCategory, tCategoryDesc, tEligibilityGroup, tState } from "../i18n";
import type {
  BrowseTarget,
  Lang,
  Scheme,
  SchemeFilterOptions,
} from "../types";
import { getCategoryVisual, getMinistryVisual } from "./ExploreSchemesSection";
import { isSafeExternalHref, TrustBadge } from "./TrustBadge";
import { getSafeHostname } from "../utils/urls";

const PAGE_SIZE = 20;

interface ExploreListingViewProps {
  target: BrowseTarget;
  filterOptions: SchemeFilterOptions | null;
  lang: Lang;
  onBack: () => void;
  onSelectScheme: (slug: string) => void;
  onToggleSave: (slug: string, currentlySaved: boolean) => void;
  savedRevision?: number;
}

export function ExploreListingView({
  target,
  filterOptions,
  lang,
  onBack,
  onSelectScheme,
  onToggleSave,
  savedRevision = 0,
}: ExploreListingViewProps) {
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [eligibilityFilter, setEligibilityFilter] = useState("all");
  const [regionScope, setRegionScope] = useState<"all" | "regional" | "central">("all");
  const [sort, setSort] = useState<"relevance" | "name_asc" | "name_desc" | "benefit_desc">("relevance");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [regionalCount, setRegionalCount] = useState<number | null>(null);
  const [centralCount, setCentralCount] = useState<number | null>(null);

  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const {
    getLocalizedScheme,
    translatingAny,
    hasUntranslated,
    aiUnavailable,
    retryTranslations,
  } = useSchemeCardTranslations(schemes, lang);

  // Reset local filters whenever user picks a different Category / State / Ministry
  useEffect(() => {
    setQuery("");
    setCategoryFilter("all");
    setEligibilityFilter("all");
    setRegionScope("all");
    setSort("relevance");
    setPage(1);
    setRegionalCount(null);
    setCentralCount(null);
  }, [target.type, target.value]);

  const fetchList = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++reqIdRef.current;

    setLoading(true);
    setError("");
    setSchemes([]);
    setTotal(0);
    setTotalPages(1);

    try {
      const params = new URLSearchParams({
        lang,
        page: String(page),
        limit: String(PAGE_SIZE),
        sort,
      });
      if (query.trim()) params.set("q", query.trim());
      if (eligibilityFilter !== "all") params.set("eligibility", eligibilityFilter);

      if (target.type === "category") {
        params.set("category", target.value);
      } else if (target.type === "ministry") {
        params.set("ministry", target.value);
        if (categoryFilter !== "all") params.set("category", categoryFilter);
      } else if (target.type === "region") {
        params.set("state", target.value);
        params.set("include_central", "true");
        params.set("region_scope", regionScope);
        if (categoryFilter !== "all") params.set("category", categoryFilter);
      }

      const res = await apiFetch<{
        schemes: Scheme[];
        total: number;
        page: number;
        total_pages: number;
        regional_count?: number;
        central_count?: number;
      }>(`/api/schemes?${params.toString()}`, { signal: controller.signal });

      if (reqId !== reqIdRef.current) return;
      setSchemes(res.schemes || []);
      setTotal(res.total ?? 0);
      setTotalPages(Math.max(1, res.total_pages || 1));
      if (typeof res.regional_count === "number") setRegionalCount(res.regional_count);
      if (typeof res.central_count === "number") setCentralCount(res.central_count);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (reqId !== reqIdRef.current) return;
      setError(err instanceof Error ? err.message : t(lang, "common.load_error"));
      setSchemes([]);
      setTotal(0);
      setTotalPages(1);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [lang, page, sort, query, categoryFilter, eligibilityFilter, regionScope, target.type, target.value, savedRevision]);

  useEffect(() => {
    const trimmed = query.trim();
    abortRef.current?.abort();
    if (trimmed) {
      setLoading(true);
      setSchemes([]);
      setTotal(0);
      setTotalPages(1);
    }
    const timer = setTimeout(fetchList, trimmed ? 180 : 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [fetchList, query]);

  const handleReset = () => {
    setQuery("");
    setCategoryFilter("all");
    setEligibilityFilter("all");
    setRegionScope("all");
    setSort("relevance");
    setPage(1);
  };

  const categoryInfo =
    target.type === "category"
      ? filterOptions?.explore_categories?.find((c) => c.id === target.value)
      : undefined;

  const regionInfo =
    target.type === "region"
      ? filterOptions?.regions?.find(
          (r) => r.query_name === target.value || r.name === target.label
        )
      : undefined;

  const effectiveRegionalCount = regionalCount ?? regionInfo?.regional_count ?? 0;
  const effectiveCentralCount = centralCount ?? regionInfo?.central_count ?? 0;

  const HeaderIcon =
    target.type === "category"
      ? getCategoryVisual(target.value).icon
      : target.type === "ministry"
        ? getMinistryVisual(target.value).icon
        : MapPin;

  const headerColor =
    target.type === "category"
      ? getCategoryVisual(target.value).color
      : target.type === "ministry"
        ? getMinistryVisual(target.value).color
        : "#34d399";

  const hasFilters =
    Boolean(query.trim()) ||
    categoryFilter !== "all" ||
    eligibilityFilter !== "all" ||
    sort !== "relevance" ||
    (target.type === "region" && regionScope !== "all");

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline dark:text-blue-400 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t(lang, "listing.back")}
      </button>

      {/* Dedicated header banner */}
      <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-hairline bg-surface/90 p-6 text-ink backdrop-blur-md dark:border-white/10 dark:bg-[#131a26]/88 dark:text-white sm:flex-row sm:items-center sm:p-8">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-900/90 dark:bg-white/10">
          <HeaderIcon className="h-7 w-7" style={{ color: headerColor }} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {target.type === "category"
              ? t(lang, "listing.kicker_category")
              : target.type === "ministry"
                ? t(lang, "listing.kicker_ministry")
                : target.regionType === "ut"
                  ? t(lang, "listing.kicker_ut")
                  : t(lang, "listing.kicker_state")}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink dark:text-white sm:text-3xl">
            {target.type === "category"
              ? tCategory(lang, target.value, target.label)
              : target.type === "region"
                ? tState(lang, target.label)
                : target.label}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary dark:text-slate-300">
            {target.type === "category"
              ? tCategoryDesc(lang, target.value, categoryInfo?.description || t(lang, "listing.desc_category_fallback"))
              : target.type === "region"
                ? t(lang, "listing.desc_region", {
                    regionType: target.regionType === "ut" ? t(lang, "common.ut_label") : t(lang, "common.state_label"),
                    name: tState(lang, target.label),
                  })
                : t(lang, "listing.desc_ministry", { name: target.label })}
          </p>
        </div>
      </div>

      {/* State/UT vs Central scheme distinction tabs */}
      {target.type === "region" && (
        <div
          role="tablist"
          aria-label={t(lang, "listing.scope_aria")}
          className="mt-6 flex flex-wrap items-center gap-2 border-b border-hairline pb-4"
        >
          {(
            [
              {
                id: "all",
                label: t(lang, "listing.scope_all", {
                  count: formatNumber(lang, effectiveRegionalCount + effectiveCentralCount),
                }),
              },
              {
                id: "regional",
                label:
                  target.regionType === "ut"
                    ? t(lang, "listing.scope_ut", { count: formatNumber(lang, effectiveRegionalCount) })
                    : t(lang, "listing.scope_state", { count: formatNumber(lang, effectiveRegionalCount) }),
              },
              {
                id: "central",
                label: t(lang, "listing.scope_central", { count: formatNumber(lang, effectiveCentralCount) }),
              },
            ] as const
          ).map((scope) => (
            <button
              key={scope.id}
              type="button"
              role="tab"
              aria-selected={regionScope === scope.id}
              onClick={() => {
                setRegionScope(scope.id);
                setPage(1);
              }}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                regionScope === scope.id
                  ? "bg-solid text-solid-ink"
                  : "border border-hairline bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              {scope.label}
            </button>
          ))}
        </div>
      )}

      {/* Search, filter & sort controls */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-center">
        <div className={`relative ${target.type === "category" ? "lg:col-span-5" : "lg:col-span-4"}`}>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={t(lang, "listing.search_placeholder")}
            className="w-full rounded-lg border border-hairline bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        </div>

        {target.type !== "category" && (
          <div className="lg:col-span-3">
            <label htmlFor="browse-category" className="sr-only">{t(lang, "listing.category_aria")}</label>
            <select
              id="browse-category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">{t(lang, "listing.all_categories")}</option>
              {(filterOptions?.explore_categories || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {tCategory(lang, c.id, c.label)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className={target.type === "category" ? "lg:col-span-3" : "lg:col-span-2"}>
          <label htmlFor="browse-eligibility" className="sr-only">{t(lang, "listing.eligibility_aria")}</label>
          <select
            id="browse-eligibility"
            value={eligibilityFilter}
            onChange={(e) => {
              setEligibilityFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
          >
            <option value="all">{t(lang, "listing.all_eligibility")}</option>
            {(filterOptions?.eligibility_groups || []).map((g) => (
              <option key={g.id} value={g.id}>
                {tEligibilityGroup(lang, g.id, g.label)}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="browse-sort" className="sr-only">{t(lang, "listing.sort_aria")}</label>
          <select
            id="browse-sort"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort);
              setPage(1);
            }}
            className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
          >
            <option value="relevance">{t(lang, "listing.sort_relevance")}</option>
            <option value="name_asc">{t(lang, "listing.sort_name_asc")}</option>
            <option value="name_desc">{t(lang, "listing.sort_name_desc")}</option>
            <option value="benefit_desc">{t(lang, "listing.sort_benefit_desc")}</option>
          </select>
        </div>

        {hasFilters && (
          <div className="lg:col-span-1 lg:text-right">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t(lang, "common.reset")}
            </button>
          </div>
        )}
      </div>

      {/* Count bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <p>
          {loading
            ? t(lang, "common.loading_schemes")
            : total === 0
              ? t(lang, "common.zero_schemes")
              : t(lang, "common.showing_range", {
                  from: formatNumber(lang, (page - 1) * PAGE_SIZE + 1),
                  to: formatNumber(lang, Math.min(page * PAGE_SIZE, total)),
                  total: formatNumber(lang, total),
                })}
        </p>
        {totalPages > 1 && (
          <p className="font-mono-num">
            {t(lang, "common.page_of", {
              page: formatNumber(lang, page),
              total: formatNumber(lang, totalPages),
            })}
          </p>
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      {lang !== "en" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className={hasUntranslated ? "text-warn" : "text-ink-muted"}>
            {translatingAny
              ? t(lang, "common.translating_cards", { lang: langLabel(lang) })
              : hasUntranslated
                ? aiUnavailable
                  ? t(lang, "common.translation_ai_off", { lang: langLabel(lang) })
                  : t(lang, "common.translation_unavailable", { lang: langLabel(lang) })
                : t(lang, "common.translation_notice")}
          </p>
          {!translatingAny && hasUntranslated && (
            <button
              type="button"
              onClick={retryTranslations}
              className="font-semibold text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, "common.retry_translation")}
            </button>
          )}
        </div>
      )}

      {/* Results list */}
      <div className="mt-3 divide-y divide-hairline border-y border-hairline bg-surface">
        {loading ? (
          <div className="space-y-4 p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg bg-surface-muted" />
            ))}
          </div>
        ) : schemes.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-ink">
              {error
                ? t(lang, "common.load_error")
                : target.type === "region" && regionScope === "regional" && effectiveRegionalCount === 0
                  ? t(lang, "listing.empty_region", {
                      regionType: target.regionType === "ut" ? t(lang, "common.ut_label") : t(lang, "common.state_label"),
                      name: tState(lang, target.label),
                      count: formatNumber(lang, effectiveCentralCount),
                    })
                  : t(lang, "common.no_schemes_found")}
            </p>
            {target.type === "region" && regionScope === "regional" && effectiveRegionalCount === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setRegionScope("central");
                  setPage(1);
                }}
                className="mt-3 text-sm font-semibold text-accent underline underline-offset-4 cursor-pointer"
              >
                {t(lang, "listing.view_central", { count: formatNumber(lang, effectiveCentralCount) })}
              </button>
            ) : hasFilters ? (
              <button
                type="button"
                onClick={handleReset}
                className="mt-3 text-sm font-semibold text-accent underline underline-offset-4 cursor-pointer"
              >
                {t(lang, "common.reset_filters")}
              </button>
            ) : null}
          </div>
        ) : (
          schemes.map((rawScheme) => {
            const scheme = getLocalizedScheme(rawScheme);
            const host = getSafeHostname(scheme.source_url, "myscheme.gov.in");
            const isOriginalEnglish = lang !== "en" && !scheme.is_translated;
            const scopeLabel = scheme.is_state_scheme
              ? target.type === "region" && target.regionType === "ut"
                ? t(lang, "common.ut_scheme")
                : t(lang, "common.state_scheme")
              : t(lang, "common.central_scheme");
            const ministryLabel =
              scheme.display_ministry ||
              (scheme.is_state_scheme
                ? tState(lang, scheme.state_or_ministry || scheme.ministry)
                : scheme.state_or_ministry || scheme.ministry);
            return (
              <article
                key={scheme.slug}
                className="grid grid-cols-1 gap-4 p-5 transition-colors hover:bg-canvas sm:grid-cols-12 sm:items-center sm:p-6"
              >
                <div className="sm:col-span-8">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                    <span className={scheme.is_state_scheme ? "font-semibold text-accent" : "font-semibold text-ok"}>
                      {scopeLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-ink-secondary">
                      {ministryLabel}
                    </span>
                    {isOriginalEnglish && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-warn font-medium">
                          {t(lang, "common.original_english_badge")}
                        </span>
                      </>
                    )}
                    {scheme.trust && (
                      <TrustBadge
                        label={scheme.trust.verification_status}
                        lang={lang}
                        compact
                        hasConflict={scheme.trust.has_conflict}
                        linkBroken={scheme.trust.link_check?.status === "broken"}
                      />
                    )}
                  </div>
                  <h2 className="mt-1.5 font-display text-lg font-semibold text-ink">
                    <button
                      type="button"
                      onClick={() => onSelectScheme(scheme.slug)}
                      className="text-left transition-colors hover:text-accent cursor-pointer"
                    >
                      {scheme.display_title}
                    </button>
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                    {scheme.display_summary}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">
                    {t(lang, "common.benefit")}: <span className="font-medium text-ink">{scheme.display_benefit_amount || scheme.benefit_amount}</span>
                    {isSafeExternalHref(scheme.source_url) && (
                      <>
                        <span className="mx-2" aria-hidden="true">·</span>
                        <a
                          href={scheme.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent hover:underline"
                        >
                          {host}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-3 sm:col-span-4 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => onToggleSave(scheme.slug, Boolean(scheme.is_saved))}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      scheme.is_saved
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-hairline bg-surface text-ink-secondary hover:border-hairline-strong hover:text-ink"
                    }`}
                  >
                    {scheme.is_saved ? (
                      <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {scheme.is_saved ? t(lang, "common.saved") : t(lang, "common.save")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectScheme(scheme.slug)}
                    className="rounded-lg bg-solid px-4 py-2 text-xs font-semibold text-solid-ink transition-colors hover:bg-solid-hover whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t(lang, "common.view_details")}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && !loading && (
        <nav aria-label={t(lang, "listing.pagination_aria")} className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => {
              setPage(Math.max(1, page - 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-hairline-strong disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {t(lang, "common.previous")}
          </button>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
              .reduce<(number | "ellipsis")[]>((acc, p, idx, arr) => {
                if (idx > 0 && p - arr[idx - 1] > 1) acc.push("ellipsis");
                acc.push(p);
                return acc;
              }, [])
              .map((item, idx) =>
                item === "ellipsis" ? (
                  <span key={`e-${idx}`} className="px-1.5 text-xs text-ink-muted">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setPage(item);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    aria-current={item === page ? "page" : undefined}
                    className={`h-8 min-w-8 rounded-lg px-2.5 font-mono-num text-xs font-semibold transition-colors cursor-pointer ${
                      item === page
                        ? "bg-solid text-solid-ink"
                        : "border border-hairline bg-surface text-ink-secondary hover:border-hairline-strong hover:text-ink"
                    }`}
                  >
                    {formatNumber(lang, item)}
                  </button>
                )
              )}
          </div>

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => {
              setPage(Math.min(totalPages, page + 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-hairline-strong disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {t(lang, "common.next")}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
