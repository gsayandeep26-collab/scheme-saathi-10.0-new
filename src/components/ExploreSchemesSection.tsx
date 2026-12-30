import {
  Atom,
  Award,
  Baby,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Compass,
  Cpu,
  Droplets,
  Factory,
  Feather,
  Flame,
  FlaskConical,
  Globe2,
  GraduationCap,
  Handshake,
  HeartPulse,
  Home,
  Landmark,
  MapPin,
  Mountain,
  Plane,
  Radio,
  Scale,
  Shield,
  Ship,
  Sprout,
  Stethoscope,
  Sun,
  Theater,
  Tractor,
  TrainFront,
  TrendingUp,
  Trophy,
  Users,
  Utensils,
  Wallet,
  Wheat,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { formatNumber, t, tCategory, tState } from "../i18n";
import type { BrowseTarget, ExploreCategoryOption, Lang, RegionOption, SchemeFilterOptions } from "../types";

interface ExploreSchemesSectionProps {
  filterOptions: SchemeFilterOptions | null;
  lang: Lang;
  onSelectBrowse: (target: BrowseTarget) => void;
}

type ExploreTab = "categories" | "states" | "ministries";

const CATEGORY_VISUALS: Record<
  string,
  { icon: typeof Sprout; color: string; glow: string }
> = {
  agriculture_rural_environment: { icon: Sprout, color: "#9ee637", glow: "rgba(158,230,55,0.16)" },
  banking_finance_insurance: { icon: Landmark, color: "#f59e0b", glow: "rgba(245,158,11,0.16)" },
  business_entrepreneurship: { icon: Handshake, color: "#93c5fd", glow: "rgba(147,197,253,0.16)" },
  education_learning: { icon: GraduationCap, color: "#fb5d5d", glow: "rgba(251,93,93,0.16)" },
  health_wellness: { icon: HeartPulse, color: "#4de8dc", glow: "rgba(77,232,220,0.16)" },
  housing_shelter: { icon: Home, color: "#38bdf8", glow: "rgba(56,189,248,0.16)" },
  public_safety_law_justice: { icon: Scale, color: "#f97352", glow: "rgba(249,115,82,0.16)" },
  science_it_communications: { icon: Atom, color: "#22d3ee", glow: "rgba(34,211,238,0.16)" },
  skills_employment: { icon: TrendingUp, color: "#facc15", glow: "rgba(250,204,21,0.16)" },
  social_welfare_empowerment: { icon: Users, color: "#fda481", glow: "rgba(253,164,129,0.16)" },
  sports_culture: { icon: Trophy, color: "#84cc16", glow: "rgba(132,204,22,0.16)" },
  transport_infrastructure: { icon: Bus, color: "#fde047", glow: "rgba(253,224,71,0.16)" },
  travel_tourism: { icon: Plane, color: "#f43f8e", glow: "rgba(244,63,142,0.16)" },
  utility_sanitation: { icon: Wrench, color: "#d946ef", glow: "rgba(217,70,239,0.16)" },
  women_and_child: { icon: Baby, color: "#60c5fa", glow: "rgba(96,197,250,0.16)" },
};

export function getCategoryVisual(id: string) {
  return CATEGORY_VISUALS[id] || { icon: Globe2, color: "#60a5fa", glow: "rgba(96,165,250,0.16)" };
}

export function getMinistryVisual(name: string): { icon: typeof Landmark; color: string } {
  const n = name.toLowerCase();
  if (n.includes("agriculture") || n.includes("fisheries")) return { icon: Tractor, color: "#10b981" };
  if (n.includes("education")) return { icon: BookOpen, color: "#38bdf8" };
  if (n.includes("health") || n.includes("ayush")) return { icon: Stethoscope, color: "#2dd4bf" };
  if (n.includes("defence") || n.includes("home affairs")) return { icon: Shield, color: "#fb923c" };
  if (n.includes("culture") || n.includes("tourism")) return { icon: Theater, color: "#c084fc" };
  if (n.includes("finance") || n.includes("corporate") || n.includes("auditor")) return { icon: Wallet, color: "#facc15" };
  if (n.includes("rural") || n.includes("panchayati")) return { icon: Wheat, color: "#a3e635" };
  if (n.includes("women") || n.includes("child")) return { icon: Baby, color: "#f472b6" };
  if (n.includes("commerce") || n.includes("heavy industries") || n.includes("msme") || n.includes("micro")) return { icon: Factory, color: "#60a5fa" };
  if (n.includes("chemical") || n.includes("science") || n.includes("earth")) return { icon: FlaskConical, color: "#22d3ee" };
  if (n.includes("communication") || n.includes("broadcasting")) return { icon: Radio, color: "#a78bfa" };
  if (n.includes("electronics") || n.includes("information")) return { icon: Cpu, color: "#38bdf8" };
  if (n.includes("food") || n.includes("consumer")) return { icon: Utensils, color: "#fb923c" };
  if (n.includes("environment") || n.includes("forest")) return { icon: Sprout, color: "#4ade80" };
  if (n.includes("jal shakti")) return { icon: Droplets, color: "#38bdf8" };
  if (n.includes("energy") || n.includes("petroleum")) return { icon: Sun, color: "#fbbf24" };
  if (n.includes("railways")) return { icon: TrainFront, color: "#f87171" };
  if (n.includes("road transport")) return { icon: Bus, color: "#facc15" };
  if (n.includes("ports") || n.includes("shipping")) return { icon: Ship, color: "#38bdf8" };
  if (n.includes("housing")) return { icon: Home, color: "#60a5fa" };
  if (n.includes("law") || n.includes("justice")) return { icon: Scale, color: "#f97316" };
  if (n.includes("labour") || n.includes("skill")) return { icon: Briefcase, color: "#fde047" };
  if (n.includes("sports") || n.includes("youth")) return { icon: Trophy, color: "#84cc16" };
  if (n.includes("textiles")) return { icon: Feather, color: "#e879f9" };
  if (n.includes("tribal") || n.includes("north eastern")) return { icon: Mountain, color: "#34d399" };
  if (n.includes("external affairs")) return { icon: Globe2, color: "#60a5fa" };
  if (n.includes("social justice") || n.includes("minority")) return { icon: Users, color: "#fb7185" };
  if (n.includes("personnel") || n.includes("statistics") || n.includes("niti")) return { icon: Award, color: "#93c5fd" };
  return { icon: Building2, color: "#94a3b8" };
}

function getRegionAccent(name: string, type: "state" | "ut"): { color: string; icon: typeof MapPin } {
  const palette = ["#34d399", "#38bdf8", "#fbbf24", "#fb7185", "#a78bfa", "#2dd4bf", "#fb923c", "#60a5fa"];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const color = palette[hash % palette.length];
  if (type === "ut") return { color, icon: Compass };
  if (/himachal|uttarakhand|sikkim|arunachal|meghalaya|nagaland|manipur|mizoram/.test(name.toLowerCase())) {
    return { color, icon: Mountain };
  }
  if (/goa|kerala|tamil nadu|andhra|odisha|gujarat|maharashtra|karnataka/.test(name.toLowerCase())) {
    return { color, icon: Flame };
  }
  return { color, icon: Landmark };
}

export function ExploreSchemesSection({
  filterOptions,
  lang,
  onSelectBrowse,
}: ExploreSchemesSectionProps) {
  const [tab, setTab] = useState<ExploreTab>("categories");
  const [regionFilter, setRegionFilter] = useState<"all" | "state" | "ut">("all");
  const [ministrySearch, setMinistrySearch] = useState("");

  const categories: ExploreCategoryOption[] = filterOptions?.explore_categories || [];
  const regions: RegionOption[] = filterOptions?.regions || [];
  const ministries = filterOptions?.ministries || [];

  const filteredRegions = regions.filter((r) =>
    regionFilter === "all" ? true : r.type === regionFilter
  );

  const filteredMinistries = ministrySearch.trim()
    ? ministries.filter((m) =>
        m.name.toLowerCase().includes(ministrySearch.trim().toLowerCase())
      )
    : ministries;

  const headingText =
    tab === "categories"
      ? t(lang, "explore.heading_categories")
      : tab === "states"
        ? t(lang, "explore.heading_states")
        : t(lang, "explore.heading_ministries");

  return (
    <section
      id="explore-schemes"
      aria-labelledby="explore-schemes-heading"
      className="mt-14 scroll-mt-24 overflow-hidden rounded-2xl border border-hairline bg-surface/88 px-5 py-12 text-ink backdrop-blur-md dark:border-white/10 dark:bg-[#131a26]/88 dark:text-white sm:px-8 lg:px-10"
    >
      <div className="mx-auto max-w-6xl">
        <p className="text-center text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          {t(lang, "explore.section_kicker")}
        </p>

        {/* Three interactive tabs matching the reference layout */}
        <div
          role="tablist"
          aria-label={t(lang, "explore.tablist_aria")}
          className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:gap-4"
        >
          {(
            [
              { id: "categories", label: t(lang, "explore.tab_categories") },
              { id: "states", label: t(lang, "explore.tab_states") },
              { id: "ministries", label: t(lang, "explore.tab_ministries") },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`rounded-md px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-solid text-solid-ink dark:bg-white dark:text-[#101826]"
                    : "bg-transparent text-ink-secondary hover:bg-surface-muted hover:text-ink dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <h2
          id="explore-schemes-heading"
          className="mt-7 text-center font-display text-2xl font-bold tracking-tight text-ink dark:text-white sm:text-3xl"
          style={{ textWrap: "balance" }}
        >
          {headingText}
        </h2>

        {!filterOptions ? (
          <div className="mt-10 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="h-32 animate-pulse rounded-xl bg-surface-muted dark:bg-white/5" />
            ))}
          </div>
        ) : tab === "categories" ? (
          /* TAB A: 15 CATEGORIES */
          <div className="mt-10 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-5">
            {categories.map((cat) => {
              const vis = getCategoryVisual(cat.id);
              const Icon = vis.icon;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    onSelectBrowse({ type: "category", value: cat.id, label: cat.label })
                  }
                  className="group flex flex-col items-center rounded-xl px-2 py-3 text-center transition-transform duration-150 hover:-translate-y-1 hover:bg-surface-muted/60 focus-visible:outline-2 focus-visible:outline-accent dark:hover:bg-white/5 dark:focus-visible:outline-white cursor-pointer"
                >
                  <div className="relative flex h-16 w-20 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 h-5 w-16 -rotate-6 rounded-full bg-slate-900/12 transition-transform duration-150 group-hover:scale-105 dark:bg-[#1e293b]/90"
                      style={{ boxShadow: `0 0 24px ${vis.glow}` }}
                    />
                    <div className="relative flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900/85 shadow-sm transition-transform duration-150 group-hover:scale-110 dark:bg-transparent dark:shadow-none">
                      <Icon
                        className="h-7 w-7 dark:h-10 dark:w-10"
                        style={{ color: vis.color }}
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                  <p className="mt-3 font-mono-num text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {t(lang, "common.schemes_count", { count: formatNumber(lang, cat.count) })}
                  </p>
                  <p className="mt-1.5 text-sm font-medium leading-snug text-ink group-hover:text-accent dark:text-slate-100 dark:group-hover:text-white">
                    {tCategory(lang, cat.id, cat.label)}
                  </p>
                </button>
              );
            })}
          </div>
        ) : tab === "states" ? (
          /* TAB B: ALL 28 STATES & 8 UNION TERRITORIES */
          <div className="mt-8">
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              {(
                [
                  { id: "all", label: t(lang, "explore.all_regions", { count: formatNumber(lang, regions.length) }) },
                  { id: "state", label: t(lang, "explore.states_only", { count: formatNumber(lang, regions.filter((r) => r.type === "state").length) }) },
                  { id: "ut", label: t(lang, "explore.uts_only", { count: formatNumber(lang, regions.filter((r) => r.type === "ut").length) }) },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRegionFilter(f.id)}
                  className={`rounded-md px-3.5 py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    regionFilter === f.id
                      ? "bg-accent-soft text-accent dark:bg-white/15 dark:text-white"
                      : "text-ink-secondary hover:bg-surface-muted hover:text-ink dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <p className="mt-3 text-center text-xs text-ink-muted dark:text-slate-400">
              {t(lang, "explore.central_note", { count: formatNumber(lang, filterOptions.central_count ?? 0) })}
            </p>

            <div className="mt-7 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredRegions.map((reg) => {
                const accent = getRegionAccent(reg.name, reg.type);
                const RegIcon = accent.icon;
                return (
                  <button
                    key={reg.name}
                    type="button"
                    onClick={() =>
                      onSelectBrowse({
                        type: "region",
                        value: reg.query_name,
                        label: reg.name,
                        regionType: reg.type,
                      })
                    }
                    className="group flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface p-4 text-left transition-transform duration-150 hover:-translate-y-0.5 hover:border-hairline-strong dark:border-white/10 dark:bg-[#0d131d]/90 dark:hover:border-white/25 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-semibold text-ink dark:text-white">
                        {tState(lang, reg.name)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted dark:text-slate-400">
                        {reg.type === "ut" ? t(lang, "common.ut_label") : t(lang, "common.state_label")}
                      </p>
                      <p className="mt-2 font-mono-num text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {reg.type === "ut"
                          ? t(lang, "explore.regional_count_ut", { count: formatNumber(lang, reg.regional_count) })
                          : t(lang, "explore.regional_count_state", { count: formatNumber(lang, reg.regional_count) })}
                        <span className="text-ink-muted dark:text-slate-400">
                          {" "}{t(lang, "explore.central_count_inline", { count: formatNumber(lang, reg.central_count) })}
                        </span>
                      </p>
                    </div>
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-900/90 transition-transform duration-150 group-hover:scale-105 dark:bg-white/5"
                      aria-hidden="true"
                    >
                      <RegIcon className="h-5 w-5 dark:h-6 dark:w-6" style={{ color: accent.color }} strokeWidth={1.8} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* TAB C: CENTRAL MINISTRIES */
          <div className="mt-8">
            <div className="mx-auto max-w-md">
              <label htmlFor="ministry-quick-filter" className="sr-only">
                {t(lang, "explore.ministry_filter_label")}
              </label>
              <input
                id="ministry-quick-filter"
                type="search"
                value={ministrySearch}
                onChange={(e) => setMinistrySearch(e.target.value)}
                placeholder={t(lang, "explore.ministry_filter_placeholder")}
                className="w-full rounded-lg border border-hairline bg-surface px-4 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none dark:border-white/15 dark:bg-[#0d131d]/90 dark:text-white dark:placeholder:text-slate-400 dark:focus:border-emerald-400"
              />
            </div>

            {filteredMinistries.length === 0 ? (
              <p className="mt-8 text-center text-sm text-ink-secondary dark:text-slate-300">
                {t(lang, "explore.no_ministries", { query: ministrySearch })}
              </p>
            ) : (
              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
                {filteredMinistries.map((m) => {
                  const vis = getMinistryVisual(m.name);
                  const MinIcon = vis.icon;
                  return (
                    <button
                      key={m.name}
                      type="button"
                      onClick={() =>
                        onSelectBrowse({ type: "ministry", value: m.name, label: m.name })
                      }
                      className="group flex min-h-[112px] items-center justify-between gap-3 rounded-xl border border-hairline bg-surface p-4 text-left transition-transform duration-150 hover:-translate-y-0.5 hover:border-hairline-strong dark:border-white/10 dark:bg-[#0d131d]/90 dark:hover:border-white/25 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-3 font-display text-xs font-semibold leading-snug text-ink dark:text-white">
                          {m.name}
                        </p>
                        <p className="mt-2 font-mono-num text-xs text-ink-muted dark:text-slate-300">
                          {t(lang, "common.schemes_count", { count: formatNumber(lang, m.count) })}
                        </p>
                      </div>
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-900/90 transition-transform duration-150 group-hover:scale-105 dark:bg-transparent">
                        <MinIcon
                          className="h-6 w-6 dark:h-9 dark:w-9"
                          style={{ color: vis.color }}
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
