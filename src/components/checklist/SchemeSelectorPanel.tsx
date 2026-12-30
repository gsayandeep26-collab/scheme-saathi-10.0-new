import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { Category, Lang, Scheme, SchemeFilterOptions, User } from "../../types";

interface SchemeSelectorPanelProps {
  lang: Lang;
  user: User | null;
  categories: Category[];
  filterOptions: SchemeFilterOptions | null;
  selectedSlugs: string[];
  onToggleSlug: (slug: string, title: string) => void;
  onClearSelection: () => void;
  onGenerate: () => void;
  onClose: () => void;
  generating: boolean;
}

export function SchemeSelectorPanel({
  lang,
  user,
  categories,
  filterOptions,
  selectedSlugs,
  onToggleSlug,
  onClearSelection,
  onGenerate,
  onClose,
  generating,
}: SchemeSelectorPanelProps) {
  const [tab, setTab] = useState<"browse" | "recommended">("browse");
  const [query, setQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<"all" | "central" | "state">("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [recommended, setRecommended] = useState<Scheme[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Load recommended schemes for signed-in users
  useEffect(() => {
    if (!user || tab !== "recommended") return;
    setLoading(true);
    setError("");
    apiFetch<{ eligible: Scheme[]; possibly_eligible: Scheme[] }>(`/api/recommendations?lang=${lang}`)
      .then((res) => {
        const merged = [...(res.eligible || []), ...(res.possibly_eligible || [])].slice(0, 30);
        setRecommended(merged);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load recommendations."))
      .finally(() => setLoading(false));
  }, [user, tab, lang]);

  // Live search from existing schemes.json catalog API
  useEffect(() => {
    if (tab !== "browse") return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({
        lang,
        page: String(page),
        limit: "12",
      });
      if (query.trim()) params.set("q", query.trim());
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      if (levelFilter === "central") {
        params.set("state", "central");
      } else if (stateFilter !== "all") {
        params.set("state", stateFilter);
      } else if (levelFilter === "state") {
        params.set("region_scope", "regional");
      }

      apiFetch<{ schemes: Scheme[]; total: number; total_pages: number }>(
        `/api/schemes?${params.toString()}`,
        { signal: controller.signal }
      )
        .then((res) => {
          setSchemes(res.schemes || []);
          setTotal(res.total || 0);
          setTotalPages(Math.max(1, res.total_pages || 1));
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setError(err instanceof Error ? err.message : "Could not load schemes.");
        })
        .finally(() => setLoading(false));
    }, query.trim() ? 180 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [tab, lang, page, query, levelFilter, stateFilter, categoryFilter]);

  const displayedSchemes = tab === "recommended" ? recommended : schemes;

  return (
    <section className="rounded-2xl border border-hairline bg-surface shadow-sm no-print">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4 sm:px-6">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Select Government Scheme(s)
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Browse verified records from schemes.json. Select up to 6 schemes to compare common documents.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close scheme selector"
          className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Tabs & Filters */}
      <div className="space-y-3 border-b border-hairline bg-surface-muted/40 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-hairline bg-surface p-1">
            <button
              type="button"
              onClick={() => setTab("browse")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === "browse"
                  ? "bg-[#102A43] text-white"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              All Schemes ({filterOptions?.total || 0})
            </button>
            <button
              type="button"
              onClick={() => setTab("recommended")}
              disabled={!user}
              title={!user ? "Sign in and complete your profile to see recommended schemes" : undefined}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                tab === "recommended"
                  ? "bg-[#102A43] text-white"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
              Recommended For Me
            </button>
          </div>

          {selectedSlugs.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB]/10 px-2.5 py-1 text-xs font-semibold text-[#2563EB] dark:text-blue-300">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {selectedSlugs.length} selected
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {tab === "browse" && (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="relative flex items-center sm:col-span-2 lg:col-span-1">
              <Search className="absolute left-3 h-4 w-4 text-ink-muted" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search scheme name…"
                className="w-full rounded-xl border border-hairline bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-[#2563EB] focus:outline-none"
              />
            </label>

            <select
              aria-label="Filter by government level"
              value={levelFilter}
              onChange={(e) => {
                const next = e.target.value as "all" | "central" | "state";
                setLevelFilter(next);
                if (next === "central") setStateFilter("all");
                setPage(1);
              }}
              className="rounded-xl border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">Central &amp; State</option>
              <option value="central">Central Government</option>
              <option value="state">State / UT Government</option>
            </select>

            <select
              aria-label="Filter by state"
              value={stateFilter}
              disabled={levelFilter === "central"}
              onChange={(e) => {
                setStateFilter(e.target.value);
                if (e.target.value !== "all") setLevelFilter("state");
                setPage(1);
              }}
              className="rounded-xl border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-[#2563EB] focus:outline-none disabled:opacity-50"
            >
              <option value="all">All States / UTs</option>
              {(filterOptions?.states || []).map((st) => (
                <option key={st.name} value={st.name}>
                  {st.name} ({st.count})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name[lang] || cat.name.en}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Results Grid */}
      <div className="p-5 sm:p-6">
        {error && (
          <div className="mb-4 rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-secondary">
            <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" aria-hidden="true" />
            Loading schemes from database…
          </div>
        ) : displayedSchemes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hairline-strong py-12 text-center text-sm text-ink-secondary">
            {tab === "recommended"
              ? "No matched recommendations yet. Save your eligibility profile first or switch to All Schemes."
              : "No schemes matched your search. Try removing a filter or using a shorter name."}
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {displayedSchemes.map((s) => {
              const isSelected = selectedSlugs.includes(s.slug);
              const isState = Boolean(s.is_state_scheme);
              return (
                <article
                  key={s.slug}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition-all ${
                    isSelected
                      ? "border-[#2563EB] bg-blue-500/5 ring-1 ring-[#2563EB]/30"
                      : "border-hairline bg-surface hover:border-hairline-strong hover:shadow-sm"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          isState
                            ? "bg-amber-500/12 text-amber-800 dark:text-amber-300"
                            : "bg-[#102A43]/10 text-[#102A43] dark:bg-blue-500/15 dark:text-blue-300"
                        }`}
                      >
                        {isState ? `State · ${s.state || "UT"}` : "Central Govt"}
                      </span>
                      <span className="truncate text-[11px] font-medium capitalize text-ink-muted">
                        {s.category.replace(/_/g, " ")}
                      </span>
                    </div>

                    <h3 className="mt-2.5 font-display text-sm font-bold leading-snug text-ink line-clamp-2">
                      {s.display_title || s.title.en}
                    </h3>

                    <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-muted line-clamp-1">
                      <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {s.display_ministry || s.state_or_ministry || s.ministry}
                    </p>

                    <p className="mt-2 text-xs leading-relaxed text-ink-secondary line-clamp-3">
                      {s.display_summary || s.summary.en}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleSlug(s.slug, s.display_title || s.title.en)}
                    disabled={!isSelected && selectedSlugs.length >= 6}
                    className={`mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      isSelected
                        ? "bg-[#059669] text-white hover:bg-emerald-700"
                        : "bg-[#102A43] text-white hover:bg-[#1a3e61] dark:bg-[#2563EB] dark:hover:bg-blue-700"
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Selected
                      </>
                    ) : (
                      "Select Scheme"
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination & Sticky Generate Action */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          {tab === "browse" && total > 0 ? (
            <div className="flex items-center gap-2 text-xs text-ink-secondary">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="tabular-nums font-medium">
                Page {page} of {totalPages} ({total})
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div />
          )}

          <button
            type="button"
            disabled={selectedSlugs.length === 0 || generating}
            onClick={onGenerate}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Generating Checklist…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                Generate Checklist{selectedSlugs.length > 1 ? ` (${selectedSlugs.length} Schemes)` : ""}
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
