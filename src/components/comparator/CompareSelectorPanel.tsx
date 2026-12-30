import {
  Check,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { Category, Lang, Scheme, SchemeFilterOptions, User } from "../../types";

interface CompareSelectorPanelProps {
  lang: Lang;
  user: User | null;
  categories: Category[];
  filterOptions: SchemeFilterOptions | null;
  selectedSlugs: string[];
  onToggleSlug: (scheme: { slug: string; title: string }) => void;
  onClearSelection: () => void;
  onCompare: () => void;
  onRequireAuth: () => void;
  comparing?: boolean;
  selectionWarning?: string;
}

const PAGE_LIMIT = 12;

export function CompareSelectorPanel({
  lang,
  user,
  categories,
  filterOptions,
  selectedSlugs,
  onToggleSlug,
  onClearSelection,
  onCompare,
  onRequireAuth,
  comparing,
  selectionWarning,
}: CompareSelectorPanelProps) {
  const [tab, setTab] = useState<"all" | "recommended">("all");
  const [query, setQuery] = useState("");
  const [govType, setGovType] = useState<"all" | "central" | "state">("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [beneficiaryFilter, setBeneficiaryFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [recommended, setRecommended] = useState<Scheme[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (tab !== "recommended" || !user) return;
    setLoading(true);
    setError("");
    apiFetch<{ schemes: Scheme[] }>(`/api/recommendations?lang=${lang}&limit=24`)
      .then((res) => {
        setRecommended(res.schemes || []);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load recommendations.");
      })
      .finally(() => setLoading(false));
  }, [tab, user, lang]);

  useEffect(() => {
    if (tab !== "all") return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          lang,
          page: String(page),
          limit: String(PAGE_LIMIT),
        });
        if (query.trim()) params.set("q", query.trim());
        if (categoryFilter !== "all") params.set("category", categoryFilter);
        if (beneficiaryFilter !== "all") params.set("eligibility", beneficiaryFilter);
        if (govType === "central") {
          params.set("state", "central");
        } else if (govType === "state") {
          if (stateFilter !== "all") params.set("state", stateFilter);
          params.set("region_scope", "regional");
        } else if (stateFilter !== "all") {
          params.set("state", stateFilter);
        }

        const res = await apiFetch<{
          schemes: Scheme[];
          total: number;
          total_pages: number;
        }>(`/api/schemes?${params.toString()}`, { signal: controller.signal });
        setSchemes(res.schemes || []);
        setTotal(res.total || 0);
        setTotalPages(Math.max(1, res.total_pages || 1));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Could not load schemes.");
      } finally {
        setLoading(false);
      }
    }, query.trim() ? 200 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [tab, lang, page, query, govType, stateFilter, categoryFilter, beneficiaryFilter]);

  const list = tab === "recommended" ? recommended : schemes;
  const countText =
    lang === "hi"
      ? `3 में से ${selectedSlugs.length} योजनाएँ चुनी गईं।`
      : lang === "bn"
        ? `৩টির মধ্যে ${selectedSlugs.length}টি প্রকল্প নির্বাচিত হয়েছে।`
        : `${selectedSlugs.length} of 3 schemes selected.`;

  const oneSentence = (s: Scheme) => {
    const raw = (s.display_summary || s.summary?.en || "").trim();
    if (!raw) return "Official government welfare scheme. Open comparison for verified details.";
    const match = raw.match(/^[^.!?]+[.!?]/);
    return match ? match[0].slice(0, 150) : raw.slice(0, 150);
  };

  return (
    <section className="space-y-5">
      {/* Sticky selection counter bar */}
      <div className="sticky top-16 z-20 flex flex-col gap-3 rounded-2xl border border-[#2563EB]/25 bg-surface/95 p-4 shadow-md backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-bold text-[#102A43] dark:text-white">
            <GitCompare className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <span>{countText}</span>
          </p>
          <p className="text-xs text-ink-secondary">
            {selectedSlugs.length < 2
              ? lang === "hi"
                ? "तुलना शुरू करने के लिए कम से कम 2 अलग योजनाएँ चुनें (अधिकतम 3)।"
                : lang === "bn"
                  ? "তুলনা শুরু করতে অন্তত ২টি ভিন্ন প্রকল্প নির্বাচন করুন (সর্বোচ্চ ৩টি)।"
                  : "Pick at least 2 different schemes to compare side by side (maximum 3)."
              : lang === "hi"
                ? "तुलना के लिए तैयार! नीचे 'चुनी गई योजनाओं की तुलना करें' पर क्लिक करें।"
                : lang === "bn"
                  ? "তুলনার জন্য প্রস্তুত! 'নির্বাচিত প্রকল্পগুলির তুলনা করুন' বোতামে ক্লিক করুন।"
                  : "Ready! Click Compare Selected Schemes to see the full breakdown."}
          </p>
          {selectionWarning && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              {selectionWarning}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedSlugs.length > 0 && (
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {lang === "hi" ? "साफ़ करें" : lang === "bn" ? "মুছুন" : "Clear"}
            </button>
          )}
          <button
            type="button"
            disabled={selectedSlugs.length < 2 || comparing}
            onClick={onCompare}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {comparing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <GitCompare className="h-4 w-4" aria-hidden="true" />
            )}
            {lang === "hi"
              ? "चुनी गई योजनाओं की तुलना करें"
              : lang === "bn"
                ? "নির্বাচিত প্রকল্পগুলির তুলনা করুন"
                : "Compare Selected Schemes"}
          </button>
        </div>
      </div>

      {/* Tabs: All schemes vs Recommended */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("all")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            tab === "all"
              ? "bg-[#102A43] text-white dark:bg-[#2563EB]"
              : "border border-hairline bg-surface text-ink-secondary hover:text-ink"
          }`}
        >
          {lang === "hi" ? "सभी योजनाएँ देखें" : lang === "bn" ? "সব প্রকল্প দেখুন" : "All Schemes"}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!user) {
              onRequireAuth();
              return;
            }
            setTab("recommended");
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            tab === "recommended"
              ? "bg-[#102A43] text-white dark:bg-[#2563EB]"
              : "border border-hairline bg-surface text-ink-secondary hover:text-ink"
          }`}
        >
          <Sparkles className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
          {lang === "hi"
            ? "मेरे लिए अनुशंसित"
            : lang === "bn"
              ? "আমার জন্য সুপারিশকৃত"
              : "Recommended For Me"}
        </button>
      </div>

      {/* Search and filters */}
      {tab === "all" && (
        <div className="grid gap-3 rounded-2xl border border-hairline bg-surface p-4 shadow-xs md:grid-cols-2 lg:grid-cols-5">
          <label className="relative md:col-span-2 lg:col-span-1">
            <span className="sr-only">Search schemes by name</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={
                lang === "hi"
                  ? "योजना का नाम खोजें…"
                  : lang === "bn"
                    ? "প্রকল্পের নাম খুঁজুন…"
                    : "Search scheme name…"
              }
              className="w-full rounded-xl border border-hairline bg-surface-muted py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-[#2563EB] focus:outline-none"
            />
          </label>

          <select
            aria-label="Government type"
            value={govType}
            onChange={(e) => {
              const val = e.target.value as "all" | "central" | "state";
              setGovType(val);
              if (val === "central") setStateFilter("all");
              setPage(1);
            }}
            className="rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-sm text-ink focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">Central &amp; State</option>
            <option value="central">Central Government</option>
            <option value="state">State / UT Government</option>
          </select>

          <select
            aria-label="Filter by state"
            value={stateFilter}
            disabled={govType === "central"}
            onChange={(e) => {
              setStateFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-sm text-ink focus:border-[#2563EB] focus:outline-none disabled:opacity-50"
          >
            <option value="all">All States &amp; UTs</option>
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
            className="rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-sm text-ink focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name[lang] || cat.name.en}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by beneficiary type"
            value={beneficiaryFilter}
            onChange={(e) => {
              setBeneficiaryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-sm text-ink focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All Beneficiaries</option>
            {(filterOptions?.eligibility_groups || []).map((g) => (
              <option key={g.id} value={g.id}>
                {g.label} ({g.count})
              </option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface py-16 text-sm text-ink-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" aria-hidden="true" />
          Loading official schemes…
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-surface p-10 text-center text-sm text-ink-secondary">
          {tab === "recommended"
            ? "No personalized recommendations found yet. Save your profile in Eligibility first, or browse All Schemes."
            : "No schemes matched those filters. Try clearing one filter or searching another name."}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => {
            const isSelected = selectedSlugs.includes(s.slug);
            const atLimit = !isSelected && selectedSlugs.length >= 3;
            const title = s.display_title || s.title?.en || s.slug;
            return (
              <article
                key={s.slug}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                  isSelected
                    ? "border-[#2563EB] bg-blue-500/5 shadow-sm ring-1 ring-[#2563EB]/30"
                    : "border-hairline bg-surface hover:border-[#2563EB]/40"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                      {s.is_state_scheme
                        ? `State · ${s.state || "Regional"}`
                        : "Central Government"}
                    </span>
                    <span className="inline-flex items-center rounded-md border border-hairline px-2 py-0.5 text-[11px] font-medium text-ink-muted capitalize">
                      {s.category.replace(/_/g, " ")}
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-bold leading-snug text-[#102A43] dark:text-white line-clamp-2">
                    {title}
                  </h3>
                  <p className="text-[11px] font-medium text-ink-muted line-clamp-1">
                    {s.display_ministry || s.state_or_ministry || s.ministry}
                  </p>
                  <p className="text-xs leading-relaxed text-ink-secondary line-clamp-2">
                    {oneSentence(s)}
                  </p>
                </div>

                <label
                  className={`mt-4 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    isSelected
                      ? "border-[#2563EB] bg-[#2563EB] text-white cursor-pointer"
                      : atLimit
                        ? "border-hairline bg-surface-muted text-ink-muted cursor-not-allowed opacity-70"
                        : "border-hairline bg-surface-muted text-ink hover:border-[#2563EB]/50 cursor-pointer"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={atLimit}
                      onChange={() => onToggleSlug({ slug: s.slug, title })}
                      className="sr-only"
                    />
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        isSelected
                          ? "border-white bg-white/20 text-white"
                          : "border-hairline-strong bg-surface"
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                    </span>
                    {isSelected ? "Selected for comparison" : atLimit ? "Max 3 selected" : "Select to compare"}
                  </span>
                </label>
              </article>
            );
          })}
        </div>
      )}

      {tab === "all" && totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-4 py-3 text-xs text-ink-secondary">
          <span>
            Page {page} of {totalPages} ({total.toLocaleString()} schemes)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-hairline px-3 py-1.5 font-semibold hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-hairline px-3 py-1.5 font-semibold hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
