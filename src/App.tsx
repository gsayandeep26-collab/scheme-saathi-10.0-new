import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, clearAuthTokens, setAuthTokens } from "./api";
import { AdminPasswordModal } from "./components/AdminPasswordModal";
import { AuthModal } from "./components/AuthModal";
import { DiscoverView } from "./components/DiscoverView";
import { GlobalBackground } from "./components/GlobalBackground";
import { GlobalFooter } from "./components/GlobalFooter";
import { SchemeDetailModal } from "./components/SchemeDetailModal";
import { TopBar } from "./components/TopBar";
import { useLanguage } from "./context/LanguageContext";
import { useTheme } from "./context/ThemeContext";
import type { BrowseTarget, Category, Lang, PublicSitePayload, Scheme, SchemeFilterOptions, User, ViewId } from "./types";
import { isSafeExternalHref } from "./utils/urls";

const AdminView = lazy(() => import("./components/AdminView").then((m) => ({ default: m.AdminView })));
const BenefitGapDashboard = lazy(() => import("./components/BenefitGapDashboard").then((m) => ({ default: m.BenefitGapDashboard })));
const ChatView = lazy(() => import("./components/ChatView").then((m) => ({ default: m.ChatView })));
const ExploreListingView = lazy(() => import("./components/ExploreListingView").then((m) => ({ default: m.ExploreListingView })));
const ProfileView = lazy(() => import("./components/ProfileView").then((m) => ({ default: m.ProfileView })));
const RemindersView = lazy(() => import("./components/RemindersView").then((m) => ({ default: m.RemindersView })));
const SmartChecklistView = lazy(() => import("./components/SmartChecklistView").then((m) => ({ default: m.SmartChecklistView })));
const SmartComparatorView = lazy(() => import("./components/SmartComparatorView").then((m) => ({ default: m.SmartComparatorView })));
const VaultView = lazy(() => import("./components/VaultView").then((m) => ({ default: m.VaultView })));

const SCHEMES_PER_PAGE = 20;

function ViewLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex min-h-[420px] max-w-6xl items-center justify-center px-4 py-12 text-sm text-ink-secondary"
    >
      Loading…
    </div>
  );
}

export default function App() {
  const { theme, setTheme, toggleTheme } = useTheme();
  const { lang, setLang, hasExplicitChoice } = useLanguage();
  const [activeView, setActiveView] = useState<ViewId>("discover");
  const [user, setUser] = useState<User | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [filterOptions, setFilterOptions] = useState<SchemeFilterOptions | null>(null);
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [loadingSchemes, setLoadingSchemes] = useState(true);
  const [schemeError, setSchemeError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [ministryFilter, setMinistryFilter] = useState("all");
  const [eligibilityFilter, setEligibilityFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalSchemes, setTotalSchemes] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [browseTarget, setBrowseTarget] = useState<BrowseTarget | null>(null);
  const [savedRevision, setSavedRevision] = useState(0);
  const [dashboardRevision, setDashboardRevision] = useState(0);
  const [modalMode, setModalMode] = useState<"auth" | "settings" | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [introRefreshKey, setIntroRefreshKey] = useState(0);
  const [siteData, setSiteData] = useState<PublicSitePayload | null>(null);
  const [checklistInitialSlug, setChecklistInitialSlug] = useState<string | null>(null);
  const [comparatorInitialSlugs, setComparatorInitialSlugs] = useState<string[] | null>(null);
  const fetchReqIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadPublicSite = useCallback(() => {
    apiFetch<PublicSitePayload>("/api/public/site")
      .then((res) => setSiteData(res))
      .catch(() => {});
  }, []);

  // Hydrate shared comparator link (?view=comparator&compare=slug1,slug2) on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const view = params.get("view");
      const compareParam = params.get("compare");
      if (view === "admin") {
        setActiveView("admin");
      } else if (view === "intelligence") {
        setActiveView("intelligence");
      } else if (view === "comparator" && compareParam) {
        const slugs = Array.from(
          new Set(
            compareParam
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          )
        ).slice(0, 3);
        if (slugs.length >= 2) {
          setComparatorInitialSlugs(slugs);
          setActiveView("comparator");
        }
      }
    } catch {
      // ignore invalid URL
    }
  }, []);

  // Sync high-contrast accessibility class on root element
  useEffect(() => {
    const enabled = Boolean(user?.settings.high_contrast);
    document.documentElement.classList.toggle("high-contrast", enabled);
  }, [user?.settings.high_contrast]);

  // Hydrate authenticated session and filter metadata on mount
  useEffect(() => {
    apiFetch<{ user: User | null; csrf: string | null }>("/api/auth/me")
      .then((res) => {
        if (res.user) {
          setUser(res.user);
          setAuthTokens(res.csrf);
          if (res.user.settings?.lang && !hasExplicitChoice()) setLang(res.user.settings.lang);
          if (res.user.settings?.theme === "light" || res.user.settings?.theme === "dark") {
            setTheme(res.user.settings.theme);
          }
        }
      })
      .catch(() => {});

    apiFetch<{ categories: Category[] }>("/api/categories")
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});

    apiFetch<SchemeFilterOptions>("/api/schemes/filters")
      .then((res) => {
        setFilterOptions(res);
        setCatalogTotal(res.total || 0);
      })
      .catch((err) => {
        setSchemeError(err instanceof Error ? err.message : "Could not load scheme filters.");
      });

    loadPublicSite();
  }, [loadPublicSite]);

  const fetchSchemes = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++fetchReqIdRef.current;

    setLoadingSchemes(true);
    setSchemeError("");
    setSchemes([]);
    setTotalSchemes(0);
    setTotalPages(1);

    try {
      const params = new URLSearchParams({
        lang,
        page: String(page),
        limit: String(SCHEMES_PER_PAGE),
      });
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (activeCategory !== "all") params.set("category", activeCategory);
      if (stateFilter !== "all") params.set("state", stateFilter);
      if (ministryFilter !== "all") params.set("ministry", ministryFilter);
      if (eligibilityFilter !== "all") params.set("eligibility", eligibilityFilter);

      const res = await apiFetch<{
        schemes: Scheme[];
        total: number;
        catalog_total?: number;
        page: number;
        total_pages: number;
      }>(`/api/schemes?${params.toString()}`, { signal: controller.signal });

      if (reqId !== fetchReqIdRef.current) return;

      setSchemes(res.schemes || []);
      setTotalSchemes(res.total ?? 0);
      if (typeof res.catalog_total === "number") setCatalogTotal(res.catalog_total);
      setTotalPages(Math.max(1, res.total_pages || 1));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (reqId !== fetchReqIdRef.current) return;
      setSchemes([]);
      setTotalSchemes(0);
      setTotalPages(1);
      setSchemeError(err instanceof Error ? err.message : "Could not load schemes database.");
    } finally {
      if (reqId === fetchReqIdRef.current) {
        setLoadingSchemes(false);
      }
    }
  }, [lang, page, searchQuery, activeCategory, stateFilter, ministryFilter, eligibilityFilter]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    // Immediately clear stale results while waiting for debounced live search
    abortControllerRef.current?.abort();
    if (trimmed) {
      setLoadingSchemes(true);
      setSchemes([]);
      setTotalSchemes(0);
      setTotalPages(1);
    }
    const timer = setTimeout(fetchSchemes, trimmed ? 180 : 0);
    return () => {
      clearTimeout(timer);
      abortControllerRef.current?.abort();
    };
  }, [fetchSchemes, searchQuery]);

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    setPage(1);
  };

  const handleCategoryChange = (cat: string) => {
    setActiveCategory(cat);
    setPage(1);
  };

  const handleStateChange = (state: string) => {
    setStateFilter(state);
    if (state !== "all" && state !== "central") setMinistryFilter("all");
    setPage(1);
  };

  const handleMinistryChange = (ministry: string) => {
    setMinistryFilter(ministry);
    if (ministry !== "all" && stateFilter !== "central") setStateFilter("all");
    setPage(1);
  };

  const handleEligibilityChange = (elig: string) => {
    setEligibilityFilter(elig);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setActiveCategory("all");
    setStateFilter("all");
    setMinistryFilter("all");
    setEligibilityFilter("all");
    setPage(1);
  };

  const handleToggleSave = async (slug: string, currentlySaved: boolean) => {
    if (!user) {
      setModalMode("auth");
      return;
    }
    try {
      await apiFetch(`/api/saved/${encodeURIComponent(slug)}`, {
        method: currentlySaved ? "DELETE" : "PUT",
      });
      setSchemes((prev) =>
        prev.map((s) => (s.slug === slug ? { ...s, is_saved: !currentlySaved } : s))
      );
      setSavedRevision((r) => r + 1);
      setDashboardRevision((r) => r + 1);
    } catch {
      // ignore
    }
  };

  const handleSelectScheme = (slug: string) => {
    setSelectedSlug(slug);
    if (user) {
      setTimeout(() => setDashboardRevision((r) => r + 1), 600);
    }
  };

  const handleSelectBrowse = (target: BrowseTarget) => {
    setBrowseTarget(target);
    setActiveView("browse");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleFooterNavigate = (view: ViewId, scrollToId?: string) => {
    setActiveView(view);
    if (scrollToId) {
      setTimeout(() => {
        document.getElementById(scrollToId)?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleLangChange = (nextLang: Lang) => {
    setLang(nextLang);
    if (user) {
      apiFetch<{ user: User }>("/api/auth/settings", {
        method: "PATCH",
        body: JSON.stringify({ lang: nextLang }),
      })
        .then((res) => setUser(res.user))
        .catch(() => {});
    }
  };

  const handleLoggedOut = () => {
    clearAuthTokens();
    setUser(null);
    if (activeView === "admin") setActiveView("discover");
    fetchSchemes();
  };

  const handleToggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    toggleTheme();
    if (user) {
      apiFetch<{ user: User }>("/api/auth/settings", {
        method: "PATCH",
        body: JSON.stringify({ theme: nextTheme }),
      })
        .then((res) => setUser(res.user))
        .catch(() => {});
    }
  };

  const bannerAnnouncements = (siteData?.announcements || []).filter(
    (a) => a.active && (a.placement === "banner" || a.placement === "both")
  );
  const maintenanceOn = Boolean(siteData?.settings?.maintenance_mode);

  // Render the Super Admin Portal as a dedicated full-screen workspace
  if (activeView === "admin") {
    return (
      <>
      <Suspense fallback={<ViewLoadingFallback />}>
        <AdminView
          user={user}
          lang={lang}
          onUserUpdated={setUser}
          onRequireAuth={() => setModalMode("auth")}
          onCatalogChanged={() => {
            fetchSchemes();
            loadPublicSite();
          }}
          onIntroVideoChanged={() => {
            setIntroRefreshKey((k) => k + 1);
            loadPublicSite();
          }}
          onSiteChanged={loadPublicSite}
          onExitAdmin={() => setActiveView("discover")}
        />
      </Suspense>
        {modalMode && (
          <AuthModal
            mode={modalMode}
            user={user}
            lang={lang}
            onClose={() => setModalMode(null)}
            onAuthenticated={(u) => {
              setUser(u);
              if (u.settings?.lang) setLang(u.settings.lang);
              if (u.settings?.theme === "light" || u.settings?.theme === "dark") {
                setTheme(u.settings.theme);
              }
              fetchSchemes();
            }}
            onUpdatedUser={(u) => {
              setUser(u);
              if (u.settings?.lang) setLang(u.settings.lang);
              if (u.settings?.theme === "light" || u.settings?.theme === "dark") {
                setTheme(u.settings.theme);
              }
            }}
            onLoggedOut={handleLoggedOut}
            onNavigate={setActiveView}
          />
        )}
      </>
    );
  }

  return (
    <div className="relative z-0 flex min-h-screen flex-col overflow-x-clip bg-transparent text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <GlobalBackground theme={theme} />
      {maintenanceOn && (
        <div className="bg-amber-500 px-4 py-2 text-center text-xs font-semibold text-slate-950">
          {siteData?.settings?.maintenance_message ||
            "Scheduled maintenance is underway. Some features may be temporarily unavailable."}
        </div>
      )}
      {bannerAnnouncements.slice(0, 2).map((ann) => (
        <div
          key={ann.id}
          className={`px-4 py-2 text-center text-xs font-medium ${
            ann.level === "maintenance"
              ? "bg-red-600 text-white"
              : ann.level === "important"
                ? "bg-amber-100 text-amber-950"
                : "bg-[#102A43] text-white"
          }`}
        >
          <span className="font-semibold">{ann.title}:</span> {ann.body}
          {isSafeExternalHref(ann.link_url) ? (
            <a
              href={ann.link_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-2 underline font-semibold"
            >
              {ann.link_label || "Learn more"}
            </a>
          ) : null}
        </div>
      ))}
      <TopBar
        activeView={activeView}
        onNavigate={setActiveView}
        user={user}
        lang={lang}
        onLangChange={handleLangChange}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenAuth={() => setModalMode("auth")}
        onOpenSettings={() => setModalMode("settings")}
        onOpenAdminLogin={() => {
          if (user?.role === "admin") {
            setActiveView("admin");
          } else {
            setAdminModalOpen(true);
          }
        }}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <Suspense fallback={<ViewLoadingFallback />}>
        {activeView === "discover" && (
          <DiscoverView
            schemes={schemes}
            categories={categories}
            filterOptions={filterOptions}
            loading={loadingSchemes}
            error={schemeError}
            lang={lang}
            onLangChange={handleLangChange}
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            activeCategory={activeCategory}
            onCategoryChange={handleCategoryChange}
            stateFilter={stateFilter}
            onStateChange={handleStateChange}
            ministryFilter={ministryFilter}
            onMinistryChange={handleMinistryChange}
            eligibilityFilter={eligibilityFilter}
            onEligibilityChange={handleEligibilityChange}
            onResetFilters={handleResetFilters}
            page={page}
            totalPages={totalPages}
            totalSchemes={totalSchemes}
            catalogTotal={catalogTotal}
            pageSize={SCHEMES_PER_PAGE}
            onPageChange={(nextPage) => {
              setPage(nextPage);
              document.getElementById("directory")?.scrollIntoView({ behavior: "smooth" });
            }}
            onSelectScheme={handleSelectScheme}
            onSelectBrowse={handleSelectBrowse}
            onToggleSave={handleToggleSave}
            onNavigate={setActiveView}
            introRefreshKey={introRefreshKey}
            initialIntroMedia={siteData ? (siteData.intro_media ?? null) : undefined}
            user={user}
            dashboardRevision={dashboardRevision}
          />
        )}

        {activeView === "browse" && browseTarget && (
          <ExploreListingView
            target={browseTarget}
            filterOptions={filterOptions}
            lang={lang}
            onBack={() => {
              setActiveView("discover");
              setTimeout(() => {
                document.getElementById("explore-schemes")?.scrollIntoView({ behavior: "smooth" });
              }, 60);
            }}
            onSelectScheme={setSelectedSlug}
            onToggleSave={handleToggleSave}
            savedRevision={savedRevision}
          />
        )}

        {activeView === "assistant" && (
          <ChatView
            lang={lang}
            onLangChange={handleLangChange}
            user={user}
            onSelectScheme={handleSelectScheme}
            onNavigateProfile={() => setActiveView("profile")}
          />
        )}

        {activeView === "profile" && (
          <ProfileView
            user={user}
            lang={lang}
            onRequireAuth={() => setModalMode("auth")}
            onSelectScheme={handleSelectScheme}
            onProfileUpdated={() => {
              fetchSchemes();
              setDashboardRevision((r) => r + 1);
            }}
          />
        )}

        {activeView === "checklist" && (
          <SmartChecklistView
            user={user}
            lang={lang}
            categories={categories}
            filterOptions={filterOptions}
            onRequireAuth={() => setModalMode("auth")}
            onNavigateProfile={() => setActiveView("profile")}
            initialSchemeSlug={checklistInitialSlug}
            onClearInitialSlug={() => setChecklistInitialSlug(null)}
          />
        )}

        {activeView === "comparator" && (
          <SmartComparatorView
            user={user}
            lang={lang}
            categories={categories}
            filterOptions={filterOptions}
            onRequireAuth={() => setModalMode("auth")}
            onNavigateProfile={() => setActiveView("profile")}
            onOpenChecklist={(slug) => {
              setChecklistInitialSlug(slug);
              setActiveView("checklist");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            initialCompareSlugs={comparatorInitialSlugs}
            onClearInitialSlugs={() => setComparatorInitialSlugs(null)}
          />
        )}

        {activeView === "vault" && (
          <VaultView
            user={user}
            lang={lang}
            schemes={schemes}
            onRequireAuth={() => setModalMode("auth")}
          />
        )}

        {activeView === "reminders" && (
          <RemindersView
            user={user}
            lang={lang}
            schemes={schemes}
            onRequireAuth={() => setModalMode("auth")}
            onSelectScheme={setSelectedSlug}
            onToggleSave={handleToggleSave}
          />
        )}

        {activeView === "intelligence" && (
          <BenefitGapDashboard
            lang={lang}
            onBack={() => {
              setActiveView("discover");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onExploreCategory={(catKey) => {
              handleCategoryChange(catKey);
              setActiveView("discover");
              window.setTimeout(() => {
                document.getElementById("directory")?.scrollIntoView({ behavior: "smooth" });
              }, 80);
            }}
          />
        )}
        </Suspense>
      </main>

      {/* Global Useful Government Links Footer */}
      <GlobalFooter
        lang={lang}
        onNavigate={handleFooterNavigate}
        footerNote={siteData?.settings?.footer_note || siteData?.cms?.footer_text}
        onOpenAdminLogin={() => {
          if (user?.role === "admin") {
            setActiveView("admin");
          } else {
            setAdminModalOpen(true);
          }
        }}
      />

      {selectedSlug && (
        <SchemeDetailModal
          slug={selectedSlug}
          lang={lang}
          user={user}
          onClose={() => setSelectedSlug(null)}
          onToggleSave={handleToggleSave}
          onRequireAuth={() => setModalMode("auth")}
          onOpenVault={() => {
            setSelectedSlug(null);
            setActiveView("vault");
          }}
          onOpenSmartChecklist={(slug) => {
            setSelectedSlug(null);
            setChecklistInitialSlug(slug);
            setActiveView("checklist");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}

      {modalMode && (
        <AuthModal
          mode={modalMode}
          user={user}
          lang={lang}
          onClose={() => setModalMode(null)}
          onAuthenticated={(u) => {
            setUser(u);
            if (u.settings?.lang) setLang(u.settings.lang);
            if (u.settings?.theme === "light" || u.settings?.theme === "dark") {
              setTheme(u.settings.theme);
            }
            fetchSchemes();
          }}
          onUpdatedUser={(u) => {
            setUser(u);
            if (u.settings?.lang) setLang(u.settings.lang);
            if (u.settings?.theme === "light" || u.settings?.theme === "dark") {
              setTheme(u.settings.theme);
            }
          }}
          onLoggedOut={handleLoggedOut}
          onNavigate={setActiveView}
        />
      )}

      {adminModalOpen && (
        <AdminPasswordModal
          lang={lang}
          onClose={() => setAdminModalOpen(false)}
          onAuthenticated={(adminUser) => {
            setUser(adminUser);
            setAdminModalOpen(false);
            setActiveView("admin");
            fetchSchemes();
            loadPublicSite();
          }}
        />
      )}
    </div>
  );
}
