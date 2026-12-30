import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  RotateCcw,
  Search,
  ShieldCheck,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import { speakTextMultilingual, stopSpeaking } from "../audio";
import { useSchemeCardTranslations } from "../hooks/useSchemeCardTranslations";
import { formatNumber, langLabel, t, tEligibilityGroup, tState } from "../i18n";
import type {
  BrowseTarget,
  Category,
  DashboardSummary,
  IntroMediaInfo,
  Lang,
  Scheme,
  SchemeFilterOptions,
  User,
  ViewId,
} from "../types";
import heroImg from "../assets/images/hero_civic_india_1798400097027.jpg";
import agriImg from "../assets/images/cat_agriculture_1798400097696.jpg";
import housingImg from "../assets/images/cat_housing_health_1798400096608.jpg";
import financeImg from "../assets/images/cat_finance_pension_1798400095898.jpg";
import { getSafeHostname, isSafeExternalHref } from "../utils/urls";
import { ExploreSchemesSection } from "./ExploreSchemesSection";
import { QuickSearchWizard } from "./QuickSearchWizard";

const HERO_IMG = heroImg;
const AGRI_IMG = agriImg;
const HOUSING_IMG = housingImg;
const FINANCE_IMG = financeImg;

interface DiscoverViewProps {
  schemes: Scheme[];
  categories: Category[];
  filterOptions: SchemeFilterOptions | null;
  loading: boolean;
  error?: string;
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  stateFilter: string;
  onStateChange: (state: string) => void;
  ministryFilter: string;
  onMinistryChange: (ministry: string) => void;
  eligibilityFilter: string;
  onEligibilityChange: (elig: string) => void;
  onResetFilters: () => void;
  page: number;
  totalPages: number;
  totalSchemes: number;
  catalogTotal: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onSelectScheme: (slug: string) => void;
  onSelectBrowse: (target: BrowseTarget) => void;
  onToggleSave: (slug: string, currentlySaved: boolean) => void;
  onNavigate: (view: ViewId) => void;
  introRefreshKey?: number;
  initialIntroMedia?: IntroMediaInfo | null;
  user?: User | null;
  dashboardRevision?: number;
}

export function DiscoverView({
  schemes,
  categories,
  filterOptions,
  loading,
  error,
  lang,
  onLangChange,
  searchQuery,
  onSearchChange,
  activeCategory,
  onCategoryChange,
  stateFilter,
  onStateChange,
  ministryFilter,
  onMinistryChange,
  eligibilityFilter,
  onEligibilityChange,
  onResetFilters,
  page,
  totalPages,
  totalSchemes,
  catalogTotal,
  pageSize,
  onPageChange,
  onSelectScheme,
  onSelectBrowse,
  onToggleSave,
  onNavigate,
  introRefreshKey = 0,
  initialIntroMedia,
  user = null,
  dashboardRevision = 0,
}: DiscoverViewProps) {
  const [heroErr, setHeroErr] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [catImgErr, setCatImgErr] = useState<Record<string, boolean>>({});
  const [captionsText, setCaptionsText] = useState<string[]>([]);
  const [introVideo, setIntroVideo] = useState<IntroMediaInfo | null>(initialIntroMedia ?? null);
  const [audioState, setAudioState] = useState<"idle" | "loading" | "playing">("idle");
  const [audioErr, setAudioErr] = useState("");
  const {
    getLocalizedScheme,
    translatingAny,
    hasUntranslated,
    aiUnavailable,
    retryTranslations,
  } = useSchemeCardTranslations(schemes, lang);

  useEffect(() => {
    if (!user) {
      setDashboard(null);
      return;
    }
    let active = true;
    apiFetch<DashboardSummary>(`/api/dashboard?lang=${lang}`)
      .then((res) => {
        if (active) setDashboard(res);
      })
      .catch(() => {
        if (active) setDashboard(null);
      });
    return () => {
      active = false;
    };
  }, [user, lang, dashboardRevision]);

  // Contact form state
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cTopic, setCTopic] = useState("help");
  const [cMessage, setCMessage] = useState("");
  const [cBusy, setCBusy] = useState(false);
  const [cFeedback, setCFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (initialIntroMedia !== undefined && introRefreshKey === 0) {
      setIntroVideo(initialIntroMedia);
      return;
    }
    let active = true;
    fetch("/api/media/intro/info")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { available?: boolean; media?: IntroMediaInfo | null } | null) => {
        if (!active) return;
        setIntroVideo(data?.available && data.media ? data.media : null);
      })
      .catch(() => {
        if (active) setIntroVideo(null);
      });
    return () => {
      active = false;
    };
  }, [introRefreshKey, initialIntroMedia]);

  useEffect(() => {
    let active = true;
    fetch(`/api/media/captions-${lang}`)
      .then((r) => (r.ok ? r.text() : ""))
      .then((vtt) => {
        if (!active || !vtt) return;
        const lines = vtt
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith("WEBVTT") && !l.includes("-->"));
        setCaptionsText(lines);
      })
      .catch(() => {
        if (active) setCaptionsText([]);
      });
    return () => {
      active = false;
    };
  }, [lang]);

  useEffect(() => {
    stopSpeaking();
    setAudioState("idle");
    setAudioErr("");
  }, [lang]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const toggleReadIntro = async () => {
    setAudioErr("");
    if (audioState === "playing" || audioState === "loading") {
      stopSpeaking();
      setAudioState("idle");
      return;
    }
    const text = captionsText.join(" ");
    if (!text) return;
    setAudioState("loading");
    await speakTextMultilingual({
      text,
      lang,
      sourceLang: lang,
      allowTranslate: false,
      onStart: () => setAudioState("playing"),
      onEnd: () => setAudioState("idle"),
      onError: (msg) => setAudioErr(msg),
    });
  };

  const submitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setCBusy(true);
    setCFeedback(null);
    const topicLabels: Record<string, string> = {
      help: "Help finding a scheme",
      suggest: "Suggest a new scheme",
      translation: "Translation correction (Hindi / Bengali)",
      bug: "Report a technical issue",
    };
    try {
      await apiFetch("/api/contact", {
        method: "POST",
        body: JSON.stringify({
          name: cName,
          email: cEmail,
          topic: topicLabels[cTopic] || cTopic,
          message: cMessage,
        }),
      });
      setCName("");
      setCEmail("");
      setCMessage("");
      setCFeedback({ ok: true, text: t(lang, "home.contact_success") });
    } catch (err) {
      setCFeedback({
        ok: false,
        text: err instanceof Error ? err.message : t(lang, "home.contact_error"),
      });
    } finally {
      setCBusy(false);
    }
  };

  const statusMeta = (scheme: Scheme) => {
    if (!scheme.eligibility) return null;
    if (scheme.eligibility.status === "eligible") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ok">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t(lang, "common.eligible")}
        </span>
      );
    }
    if (scheme.eligibility.status === "needs_info") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-warn">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {t(lang, "common.needs_info")}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-danger">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        {t(lang, "common.ineligible")}
      </span>
    );
  };

  const spotlights = [
    {
      key: "agri",
      cat: "agriculture",
      img: AGRI_IMG,
      title: t(lang, "home.spotlight_agri_title"),
      desc: t(lang, "home.spotlight_agri_desc"),
    },
    {
      key: "housing",
      cat: "health",
      img: HOUSING_IMG,
      title: t(lang, "home.spotlight_housing_title"),
      desc: t(lang, "home.spotlight_housing_desc"),
    },
    {
      key: "finance",
      cat: "business",
      img: FINANCE_IMG,
      title: t(lang, "home.spotlight_finance_title"),
      desc: t(lang, "home.spotlight_finance_desc"),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      {/* Hero Split */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        <div className="flex flex-col justify-between gap-6 lg:col-span-6">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold text-accent">
                {t(lang, "home.hero_kicker")}
              </p>
              <div
                role="group"
                aria-label={t(lang, "nav.language_selector")}
                className="inline-flex items-center rounded-lg bg-surface-muted p-0.5"
              >
                {(
                  [
                    { id: "en", label: t(lang, "common.lang_en") },
                    { id: "hi", label: t(lang, "common.lang_hi") },
                    { id: "bn", label: t(lang, "common.lang_bn") },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onLangChange(item.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      lang === item.id
                        ? "bg-surface text-ink shadow-xs"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <h1
              className="font-display font-bold tracking-tight text-ink leading-[1.12]"
              style={{
                fontSize: "clamp(2.1rem, 3.8vw, 3.2rem)",
                textWrap: "balance",
              }}
            >
              {t(lang, "home.hero_title_line1")}{" "}
              <span className="text-accent">{t(lang, "home.hero_title_line2")}</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-ink-secondary">
              {t(lang, "home.hero_subtitle")}
            </p>
          </div>

          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  document.getElementById("quick-search")?.scrollIntoView({ behavior: "smooth" })
                }
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t(lang, "home.hero_cta_primary")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  document.getElementById("directory")?.scrollIntoView({ behavior: "smooth" })
                }
                className="rounded-lg border border-hairline-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t(lang, "home.hero_cta_secondary")}
              </button>
            </div>
            <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
              <span>{t(lang, "home.hero_trust")}</span>
            </p>
          </div>
        </div>

        {/* Hero Right Column: Admin-uploaded Tutorial Video OR Editorial Photo */}
        <div className="flex flex-col lg:col-span-6">
          <div className="relative h-64 w-full overflow-hidden rounded-xl border border-hairline bg-[#0a101d] sm:h-80 lg:h-full lg:min-h-[340px]">
            {introVideo ? (
              <video
                key={introVideo.url}
                src={introVideo.url}
                poster={introVideo.thumbnail_url || HERO_IMG}
                controls
                autoPlay={Boolean(introVideo.autoplay)}
                loop={Boolean(introVideo.loop)}
                muted={introVideo.muted !== false}
                playsInline
                preload="metadata"
                className="h-full w-full object-contain bg-[#0a101d]"
              >
                <track
                  kind="captions"
                  src="/api/media/captions-en"
                  srcLang="en"
                  label="English"
                  default={lang === "en"}
                />
                <track
                  kind="captions"
                  src="/api/media/captions-hi"
                  srcLang="hi"
                  label="हिन्दी"
                  default={lang === "hi"}
                />
                <track
                  kind="captions"
                  src="/api/media/captions-bn"
                  srcLang="bn"
                  label="বাংলা"
                  default={lang === "bn"}
                />
              </video>
            ) : !heroErr ? (
              <img
                src={HERO_IMG}
                alt={t(lang, "home.hero_img_alt")}
                referrerPolicy="no-referrer"
                onError={() => setHeroErr(true)}
                className="h-full w-full object-cover object-center"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent-soft to-surface-muted p-8 text-center">
                <p className="font-display text-xl font-semibold text-ink">
                  {t(lang, "home.hero_fallback")}
                </p>
              </div>
            )}
          </div>
          {introVideo && (
            <p className="mt-2 text-xs text-ink-muted">
              <span className="font-semibold text-ink">{introVideo.title}</span>
              {introVideo.description ? ` · ${introVideo.description}` : ""}
            </p>
          )}
        </div>
      </section>

      {/* Authenticated Citizen Dashboard */}
      {user && dashboard && (
        <section
          aria-label={t(lang, "dashboard.title")}
          className="mt-10 rounded-xl border border-hairline bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                {t(lang, "dashboard.title")}
              </h2>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {t(lang, "dashboard.subtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("profile")}
              className="rounded-lg border border-hairline bg-canvas px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent hover:text-accent whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, "dashboard.edit_profile")}
            </button>
          </div>

          {/* Metrics Row */}
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="col-span-2 sm:col-span-1 rounded-lg border border-hairline bg-canvas p-3">
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span>{t(lang, "dashboard.profile_completion")}</span>
                <span className="font-mono-num font-semibold text-accent">
                  {formatNumber(lang, dashboard.profile_completion.percentage)}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-300"
                  style={{ width: `${dashboard.profile_completion.percentage}%` }}
                />
              </div>
            </div>
            <div className="rounded-lg border border-hairline bg-canvas p-3">
              <p className="font-mono-num text-xl font-semibold text-ink">
                {formatNumber(lang, dashboard.counts.total_matching)}
              </p>
              <p className="text-[11px] text-ink-muted">{t(lang, "dashboard.total_matching")}</p>
            </div>
            <div className="rounded-lg border border-hairline bg-canvas p-3">
              <p className="font-mono-num text-xl font-semibold text-ok">
                {formatNumber(lang, dashboard.counts.eligible)}
              </p>
              <p className="text-[11px] text-ink-muted">{t(lang, "dashboard.eligible")}</p>
            </div>
            <div className="rounded-lg border border-hairline bg-canvas p-3">
              <p className="font-mono-num text-xl font-semibold text-warn">
                {formatNumber(lang, dashboard.counts.possibly_eligible)}
              </p>
              <p className="text-[11px] text-ink-muted">{t(lang, "dashboard.possibly_eligible")}</p>
            </div>
            <div className="rounded-lg border border-hairline bg-canvas p-3">
              <p className="font-mono-num text-xl font-semibold text-accent">
                {formatNumber(lang, dashboard.counts.saved)}
              </p>
              <p className="text-[11px] text-ink-muted">{t(lang, "dashboard.saved_schemes")}</p>
            </div>
            <div className="rounded-lg border border-hairline bg-canvas p-3">
              <p className="font-mono-num text-xl font-semibold text-ink">
                {formatNumber(lang, dashboard.counts.recently_viewed)}
              </p>
              <p className="text-[11px] text-ink-muted">{t(lang, "dashboard.recently_viewed")}</p>
            </div>
          </div>

          {/* 3-column lists: Recommended, Saved, Recently Viewed */}
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div>
              <div className="flex items-center justify-between border-b border-hairline pb-2">
                <h3 className="text-xs font-semibold text-ink">
                  {t(lang, "dashboard.recommended_title")}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate("profile")}
                  className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                >
                  {t(lang, "dashboard.view_all_matches")}
                </button>
              </div>
              {dashboard.recommended_schemes.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  {t(lang, "dashboard.empty_recommended")}
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {dashboard.recommended_schemes.slice(0, 3).map((item) => (
                    <li key={item.slug} className="text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectScheme(item.slug)}
                        className="font-medium text-ink hover:text-accent text-left cursor-pointer"
                      >
                        {item.display_title}
                      </button>
                      <p className="text-[11px] text-ink-muted">
                        {item.display_benefit_amount || item.benefit_amount}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between border-b border-hairline pb-2">
                <h3 className="text-xs font-semibold text-ink">
                  {t(lang, "dashboard.saved_title")}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate("reminders")}
                  className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                >
                  {formatNumber(lang, dashboard.counts.saved)}
                </button>
              </div>
              {dashboard.saved_schemes.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  {t(lang, "dashboard.empty_saved")}
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {dashboard.saved_schemes.slice(0, 3).map((item) => (
                    <li key={item.slug} className="text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectScheme(item.slug)}
                        className="font-medium text-ink hover:text-accent text-left cursor-pointer"
                      >
                        {item.display_title}
                      </button>
                      <p className="text-[11px] text-ink-muted">
                        {item.display_benefit_amount || item.benefit_amount}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between border-b border-hairline pb-2">
                <h3 className="text-xs font-semibold text-ink">
                  {t(lang, "dashboard.recent_title")}
                </h3>
                <span className="text-[11px] font-mono-num text-ink-muted">
                  {formatNumber(lang, dashboard.counts.recently_viewed)}
                </span>
              </div>
              {dashboard.recently_viewed.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  {t(lang, "dashboard.empty_recent")}
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {dashboard.recently_viewed.slice(0, 3).map((item) => (
                    <li key={item.slug} className="text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectScheme(item.slug)}
                        className="font-medium text-ink hover:text-accent text-left cursor-pointer"
                      >
                        {item.display_title}
                      </button>
                      <p className="text-[11px] text-ink-muted">
                        {item.display_benefit_amount || item.benefit_amount}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Quick Scheme Search 3-Step Wizard (No account required!) */}
      <QuickSearchWizard
        lang={lang}
        onSelectScheme={onSelectScheme}
        onSaveProfileFlow={() => onNavigate("profile")}
      />

      {/* Full-width 4-column summary strip */}
      <section className="mt-12 grid grid-cols-2 gap-6 border-y border-hairline py-6 lg:grid-cols-4">
        <div>
          <p className="font-mono-num text-2xl font-semibold text-ink">
            {catalogTotal > 0 ? formatNumber(lang, catalogTotal) : "—"}
          </p>
          <p className="mt-1 text-sm font-medium text-ink">{t(lang, "home.metric_schemes")}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{t(lang, "home.metric_schemes_sub")}</p>
        </div>
        <div>
          <p className="font-mono-num text-2xl font-semibold text-ink">{formatNumber(lang, 3)}</p>
          <p className="mt-1 text-sm font-medium text-ink">{t(lang, "home.metric_langs")}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{t(lang, "home.metric_langs_sub")}</p>
        </div>
        <div>
          <p className="font-mono-num text-2xl font-semibold text-ink">AES-256</p>
          <p className="mt-1 text-sm font-medium text-ink">{t(lang, "home.metric_vault")}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{t(lang, "home.metric_vault_sub")}</p>
        </div>
        <div>
          <p className="font-display text-2xl font-semibold text-ink">AI</p>
          <p className="mt-1 text-sm font-medium text-ink">{t(lang, "home.metric_reject")}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{t(lang, "home.metric_reject_sub")}</p>
        </div>
      </section>

      {/* Explore Government Schemes — 3 Interactive Tabs */}
      <ExploreSchemesSection
        filterOptions={filterOptions}
        lang={lang}
        onSelectBrowse={onSelectBrowse}
      />

      {/* Scheme Directory */}
      <section id="directory" className="mt-14 scroll-mt-24">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
              {t(lang, "home.directory_title")}
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              {t(lang, "home.directory_subtitle", {
                total: formatNumber(lang, catalogTotal || totalSchemes),
              })}
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t(lang, "home.directory_search_placeholder")}
              className="w-full rounded-lg border border-hairline bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {/* Interactive category filter tabs */}
        <div className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => onCategoryChange("all")}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeCategory === "all"
                ? "bg-solid text-solid-ink"
                : "bg-surface text-ink-secondary border border-hairline hover:text-ink"
            }`}
          >
            {t(lang, "common.all")}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeCategory === cat.id
                  ? "bg-solid text-solid-ink"
                  : "bg-surface text-ink-secondary border border-hairline hover:text-ink"
              }`}
            >
              {cat.name[lang] || cat.name.en}
            </button>
          ))}
        </div>

        {/* State / Ministry / Eligibility Filters */}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-4">
            <label htmlFor="filter-state" className="sr-only">{t(lang, "home.filter_state_label")}</label>
            <select
              id="filter-state"
              value={stateFilter}
              onChange={(e) => onStateChange(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">{t(lang, "home.filter_state_all")}</option>
              <option value="central">{t(lang, "home.filter_state_central")}</option>
              {(filterOptions?.states || []).map((st) => (
                <option key={st.name} value={st.name}>
                  {tState(lang, st.name)} ({formatNumber(lang, st.count)})
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-4">
            <label htmlFor="filter-ministry" className="sr-only">{t(lang, "home.filter_ministry_label")}</label>
            <select
              id="filter-ministry"
              value={ministryFilter}
              onChange={(e) => onMinistryChange(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">{t(lang, "home.filter_ministry_all")}</option>
              {(filterOptions?.ministries || []).map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} ({formatNumber(lang, m.count)})
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="filter-eligibility" className="sr-only">{t(lang, "home.filter_eligibility_label")}</label>
            <select
              id="filter-eligibility"
              value={eligibilityFilter}
              onChange={(e) => onEligibilityChange(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">{t(lang, "home.filter_eligibility_all")}</option>
              {(filterOptions?.eligibility_groups || []).map((g) => (
                <option key={g.id} value={g.id}>
                  {tEligibilityGroup(lang, g.id, g.label)} ({formatNumber(lang, g.count)})
                </option>
              ))}
            </select>
          </div>
          {(searchQuery || activeCategory !== "all" || stateFilter !== "all" || ministryFilter !== "all" || eligibilityFilter !== "all") && (
            <div className="lg:col-span-1 lg:text-right">
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t(lang, "common.reset")}
              </button>
            </div>
          )}
        </div>

        {/* Result count bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <p>
            {loading
              ? t(lang, "common.loading_schemes")
              : totalSchemes === 0
                ? t(lang, "common.zero_schemes")
                : t(lang, "common.showing_range", {
                    from: formatNumber(lang, (page - 1) * pageSize + 1),
                    to: formatNumber(lang, Math.min(page * pageSize, totalSchemes)),
                    total: formatNumber(lang, totalSchemes),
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
                {error ? t(lang, "common.load_error") : t(lang, "common.no_schemes_found")}
              </p>
              {!error && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="mt-3 text-sm font-semibold text-accent underline underline-offset-4 cursor-pointer"
                >
                  {t(lang, "common.reset_filters")}
                </button>
              )}
            </div>
          ) : (
            schemes.map((rawScheme) => {
              const scheme = getLocalizedScheme(rawScheme);
              const catObj = categories.find((c) => c.id === scheme.category);
              const host = getSafeHostname(scheme.source_url);
              const isOriginalEnglish = lang !== "en" && !scheme.is_translated;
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
                      <span>{catObj ? catObj.name[lang] || catObj.name.en : scheme.category}</span>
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
                      {scheme.eligibility && (
                        <>
                          <span aria-hidden="true">·</span>
                          {statusMeta(scheme)}
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-semibold text-ink">
                      <button
                        type="button"
                        onClick={() => onSelectScheme(scheme.slug)}
                        className="text-left hover:text-accent transition-colors cursor-pointer"
                      >
                        {scheme.display_title}
                      </button>
                    </h3>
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
                            {host || "myscheme.gov.in"}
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
                      aria-label={scheme.is_saved ? t(lang, "common.saved") : t(lang, "common.save")}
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

        {/* Pagination Controls */}
        {totalPages > 1 && !loading && (
          <nav
            aria-label={t(lang, "home.pagination_aria")}
            className="mt-6 flex flex-wrap items-center justify-between gap-4"
          >
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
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
                      onClick={() => onPageChange(item)}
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
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-hairline-strong disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {t(lang, "common.next")}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </nav>
        )}
      </section>

      {/* Categories / Household Need Spotlights */}
      <section id="categories" className="mt-16 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
          {t(lang, "home.spotlights_title")}
        </h2>
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          {spotlights.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onCategoryChange(item.cat);
                document.getElementById("directory")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="group flex flex-col overflow-hidden rounded-xl border border-hairline bg-surface text-left transition-colors hover:border-hairline-strong cursor-pointer"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-surface-muted">
                {!catImgErr[item.key] ? (
                  <img
                    src={item.img}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    onError={() => setCatImgErr((prev) => ({ ...prev, [item.key]: true }))}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-surface-muted p-4 text-sm font-medium text-ink-secondary">
                    {item.title}
                  </div>
                )}
              </div>
              <div className="p-5">
                <h3 className="font-display text-base font-semibold text-ink group-hover:text-accent transition-colors">
                  {item.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                  {item.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* How It Works + Multilingual Audio Guide */}
      <section
        id="how-it-works"
        className="mt-16 grid grid-cols-1 gap-10 border-t border-hairline pt-12 scroll-mt-24 lg:grid-cols-12"
      >
        <div className="lg:col-span-5">
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
            {t(lang, "home.how_title")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            {t(lang, "home.how_subtitle")}
          </p>
          <button
            type="button"
            onClick={toggleReadIntro}
            className="mt-5 inline-flex items-center gap-2 rounded-lg border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-hairline-strong cursor-pointer"
          >
            {audioState === "loading" ? (
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
            ) : audioState === "playing" ? (
              <VolumeX className="h-4 w-4 text-accent" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-accent" aria-hidden="true" />
            )}
            {audioState === "loading"
              ? t(lang, "common.loading_audio")
              : audioState === "playing"
                ? t(lang, "common.stop_reading")
                : `${t(lang, "common.read_aloud")} (${langLabel(lang)})`}
          </button>
          {audioErr && <p className="mt-2 text-xs text-danger">{audioErr}</p>}
        </div>
        <div className="space-y-4 lg:col-span-7">
          {(captionsText.length > 0
            ? captionsText
            : [
                t(lang, "home.how_step_1"),
                t(lang, "home.how_step_2"),
                t(lang, "home.how_step_3"),
                t(lang, "home.how_step_4"),
              ]
          ).map((line, idx) => (
            <div
              key={idx}
              className="flex gap-4 border-b border-hairline pb-4 last:border-b-0"
            >
              <span className="font-mono-num text-sm font-medium text-accent">
                0{idx + 1}.
              </span>
              <p className="text-sm leading-relaxed text-ink">{line}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Public-Welfare Benefit Gap Intelligence CTA Band */}
      <section className="mt-16 rounded-xl border border-hairline bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-ink-muted">
              {t(lang, "benefit_gap.kicker")}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
              {t(lang, "benefit_gap.title")}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              {t(lang, "benefit_gap.cta_desc")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onNavigate("intelligence");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-solid px-5 py-2.5 text-xs font-semibold text-solid-ink transition-colors hover:bg-solid-hover whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t(lang, "benefit_gap.cta_button")}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* About & Contact Section */}
      <section
        id="about"
        className="mt-16 grid grid-cols-1 gap-10 border-t border-hairline pt-12 scroll-mt-24 lg:grid-cols-12"
      >
        <div className="lg:col-span-5">
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
            {t(lang, "home.about_title")}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            {t(lang, "home.about_desc")}
          </p>
          <dl className="mt-6 space-y-3 text-xs text-ink-secondary">
            <div className="border-b border-hairline pb-2.5">
              <dt className="font-semibold text-ink">{t(lang, "home.about_policy_title")}</dt>
              <dd className="mt-0.5">{t(lang, "home.about_policy_desc")}</dd>
            </div>
            <div className="border-b border-hairline pb-2.5">
              <dt className="font-semibold text-ink">{t(lang, "home.about_privacy_title")}</dt>
              <dd className="mt-0.5">{t(lang, "home.about_privacy_desc")}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">{t(lang, "home.about_lang_title")}</dt>
              <dd className="mt-0.5">{t(lang, "home.about_lang_desc")}</dd>
            </div>
          </dl>
        </div>

        <div id="contact" className="scroll-mt-24 lg:col-span-7">
          <form
            onSubmit={submitContact}
            className="space-y-4 rounded-xl border border-hairline bg-surface p-6"
          >
            <div>
              <h3 className="font-display text-lg font-semibold text-ink">
                {t(lang, "home.contact_title")}
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t(lang, "home.contact_subtitle")}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">{t(lang, "home.contact_name")}</label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">{t(lang, "home.contact_email")}</label>
                <input
                  type="email"
                  required
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary">{t(lang, "home.contact_topic")}</label>
              <select
                value={cTopic}
                onChange={(e) => setCTopic(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
              >
                <option value="help">{t(lang, "home.contact_topic_help")}</option>
                <option value="suggest">{t(lang, "home.contact_topic_suggest")}</option>
                <option value="translation">{t(lang, "home.contact_topic_translation")}</option>
                <option value="bug">{t(lang, "home.contact_topic_bug")}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary">{t(lang, "home.contact_message")}</label>
              <textarea
                rows={3}
                required
                minLength={10}
                value={cMessage}
                onChange={(e) => setCMessage(e.target.value)}
                placeholder={t(lang, "home.contact_message_placeholder")}
                className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            {cFeedback && (
              <p className={`text-xs font-medium ${cFeedback.ok ? "text-ok" : "text-danger"}`}>
                {cFeedback.text}
              </p>
            )}
            <button
              type="submit"
              disabled={cBusy}
              className="rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {cBusy ? t(lang, "home.contact_sending") : t(lang, "home.contact_send")}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
