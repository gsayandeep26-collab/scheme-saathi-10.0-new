import { ExternalLink, X } from "lucide-react";
import { useState } from "react";
import { t, tPortalSubtitle } from "../i18n";
import type { Lang, ViewId } from "../types";

interface GlobalFooterProps {
  lang: Lang;
  onNavigate: (view: ViewId, scrollToId?: string) => void;
  footerNote?: string;
  onOpenAdminLogin?: () => void;
}

interface PortalLink {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  renderLogo: (lang: Lang) => React.ReactNode;
}

const OFFICIAL_PORTALS: PortalLink[] = [
  {
    id: "digital-india",
    name: "Digital India",
    subtitle: "Power To Empower",
    url: "https://www.digitalindia.gov.in",
    renderLogo: (lang) => (
      <div className="flex items-center gap-2.5">
        <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden="true">
          <path d="M12 10c7-4 17-1 19 8" fill="none" stroke="#f97316" strokeWidth="4" strokeLinecap="round" />
          <path d="M8 22c2 9 11 14 21 9" fill="none" stroke="#16a34a" strokeWidth="4" strokeLinecap="round" />
          <path d="M18 14v13" fill="none" stroke="#0284c7" strokeWidth="3.5" strokeLinecap="round" className="dark:stroke-[#38bdf8]" />
          <circle cx="18" cy="9" r="2.2" className="fill-slate-800 dark:fill-white" />
        </svg>
        <div className="text-left leading-tight">
          <span className="block text-sm font-bold tracking-tight text-ink dark:text-white">Digital India</span>
          <span className="block text-[10px] text-ink-muted dark:text-slate-400">{tPortalSubtitle(lang, "digital_india", "Power To Empower")}</span>
        </div>
      </div>
    ),
  },
  {
    id: "digilocker",
    name: "DigiLocker",
    subtitle: "Document Wallet",
    url: "https://www.digilocker.gov.in",
    renderLogo: (lang) => (
      <div className="flex items-center gap-2">
        <svg viewBox="0 0 36 32" className="h-8 w-9 shrink-0" aria-hidden="true">
          <path
            d="M11 26h15a6 6 0 0 0 .8-11.9A8.5 8.5 0 0 0 10.6 11 5.5 5.5 0 0 0 11 26Z"
            className="fill-[#1e3a8a] dark:fill-[#e2e8f0]"
          />
          <rect x="14" y="15" width="9" height="7" rx="1.5" className="fill-white dark:fill-[#1e293b]" />
          <path d="M16 15v-2a2.5 2.5 0 0 1 5 0v2" fill="none" strokeWidth="1.8" className="stroke-white dark:stroke-[#1e293b]" />
        </svg>
        <div className="text-left leading-tight">
          <span className="block text-sm font-bold tracking-tight text-ink dark:text-white">DigiLocker</span>
          <span className="block text-[10px] text-ink-muted dark:text-slate-400">{tPortalSubtitle(lang, "digilocker", "Citizen Document Wallet")}</span>
        </div>
      </div>
    ),
  },
  {
    id: "umang",
    name: "UMANG",
    subtitle: "Unified Mobile App",
    url: "https://web.umang.gov.in",
    renderLogo: () => (
      <div className="flex items-center gap-2.5">
        <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
          <rect x="7" y="4" width="16" height="22" rx="3" fill="none" strokeWidth="2.2" className="stroke-slate-700 dark:stroke-[#e2e8f0]" />
          <circle cx="15" cy="18" r="3" fill="#f97316" />
          <path d="M15 18v7" stroke="#f97316" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
        <span className="text-base font-extrabold tracking-wide text-ink dark:text-white">UMANG</span>
      </div>
    ),
  },
  {
    id: "india-gov",
    name: "india.gov.in",
    subtitle: "National Portal of India",
    url: "https://www.india.gov.in",
    renderLogo: (lang) => (
      <div className="text-center leading-none">
        <span className="block text-base font-extrabold tracking-tight">
          <span className="text-emerald-600 dark:text-emerald-400">in</span>
          <span className="text-sky-600 dark:text-sky-300">di</span>
          <span className="text-rose-600 dark:text-pink-300">a</span>
        </span>
        <span className="block text-sm font-bold text-ink dark:text-white">.gov.in</span>
        <span className="mt-1 block text-[9px] text-ink-muted dark:text-slate-400">{tPortalSubtitle(lang, "india_gov", "National Portal of India")}</span>
      </div>
    ),
  },
  {
    id: "mygov",
    name: "MyGov",
    subtitle: "Citizen Engagement",
    url: "https://www.mygov.in",
    renderLogo: (lang) => (
      <div className="text-center leading-none">
        <span className="block text-sm font-bold text-emerald-600 dark:text-emerald-400">my</span>
        <span className="block text-lg font-extrabold tracking-tight text-orange-600 dark:text-orange-400">GOV</span>
        <span className="mt-0.5 block text-[10px] text-sky-700 dark:text-sky-300">{tPortalSubtitle(lang, "mygov", "Citizen Engagement")}</span>
      </div>
    ),
  },
  {
    id: "data-gov",
    name: "data.gov.in",
    subtitle: "Open Government Data",
    url: "https://data.gov.in",
    renderLogo: (lang) => (
      <div className="text-center leading-tight">
        <span className="inline-flex items-center gap-0.5 text-sm font-bold text-ink dark:text-white">
          data.gov
          <span className="rounded bg-amber-400 px-1 py-0.5 text-xs font-extrabold text-[#101826]">
            in
          </span>
        </span>
        <span className="mt-1 block text-[9px] text-ink-muted dark:text-slate-400">{tPortalSubtitle(lang, "data_gov", "Open Government Data")}</span>
      </div>
    ),
  },
  {
    id: "igod",
    name: "IGOD",
    subtitle: "Govt. Online Directory",
    url: "https://igod.gov.in",
    renderLogo: (lang) => (
      <div className="flex items-center gap-2">
        <span className="text-base font-extrabold tracking-tight text-sky-600 dark:text-sky-400">iG</span>
        <span className="h-4 w-4 rounded-full border-2 border-amber-500 dark:border-amber-400" aria-hidden="true" />
        <span className="text-base font-extrabold tracking-tight text-sky-600 dark:text-sky-400">D</span>
        <span className="hidden text-left text-[9px] leading-tight text-ink-muted dark:text-slate-400 sm:inline">
          {tPortalSubtitle(lang, "igod", "Online Directory")}
        </span>
      </div>
    ),
  },
  {
    id: "myscheme",
    name: "myScheme",
    subtitle: "Official Scheme Portal",
    url: "https://www.myscheme.gov.in",
    renderLogo: () => (
      <div className="flex items-center gap-2">
        <svg viewBox="0 0 28 28" className="h-7 w-7 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="24" height="24" rx="6" fill="#059669" />
          <path d="M9 14.5l3.2 3.2L19 10.5" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="text-left leading-tight">
          <span className="block text-sm font-bold text-ink dark:text-white">myScheme</span>
          <span className="block text-[10px] text-ink-muted dark:text-slate-400">myscheme.gov.in</span>
        </div>
      </div>
    ),
  },
];

type PolicyModal = "privacy" | "terms" | "accessibility" | null;

export function GlobalFooter({ lang, onNavigate, footerNote, onOpenAdminLogin }: GlobalFooterProps) {
  const [policyModal, setPolicyModal] = useState<PolicyModal>(null);

  return (
    <footer className="mt-auto border-t border-hairline bg-surface/90 text-ink-secondary backdrop-blur-md dark:border-white/10 dark:bg-[#0b1019]/92 dark:text-slate-200 no-print">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        {/* Useful Government Links grid */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink dark:text-white">
              {t(lang, "footer.useful_links")}
            </h2>
            <p className="mt-1.5 text-xs text-ink-muted dark:text-slate-400">
              {t(lang, "footer.useful_links_sub")}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {OFFICIAL_PORTALS.map((portal) => (
                <a
                  key={portal.id}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t(lang, "footer.open_portal_aria", { name: portal.name, url: portal.url })}
                  className="group relative flex min-h-[88px] flex-col items-center justify-center rounded-xl border border-hairline bg-surface px-3 py-4 transition-transform duration-150 hover:-translate-y-0.5 hover:border-hairline-strong hover:bg-surface-muted dark:border-white/10 dark:bg-[#171e2b]/90 dark:hover:border-white/25 dark:hover:bg-[#1e2738]"
                >
                  {portal.renderLogo(lang)}
                  <ExternalLink
                    className="absolute right-2.5 top-2.5 h-3 w-3 text-ink-muted opacity-70 transition-opacity group-hover:text-emerald-600 group-hover:opacity-100 dark:text-slate-500 dark:group-hover:text-emerald-400"
                    aria-hidden="true"
                  />
                </a>
              ))}
            </div>
          </div>

          {/* SchemeSaathi Brand & Site Links */}
          <div className="flex flex-col justify-between gap-8 lg:col-span-5 lg:border-l lg:border-hairline dark:lg:border-white/10 lg:pl-10">
            <div>
              <p className="font-display text-xl font-bold text-ink dark:text-white">SchemeSaathi</p>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-muted dark:text-slate-400">
                {t(lang, "footer.brand_desc")}
              </p>

              <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs font-medium text-ink-secondary dark:text-slate-300">
                <button
                  type="button"
                  onClick={() => onNavigate("discover", "explore-schemes")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_explore")}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("discover", "about")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_about")}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("assistant")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_assistant")}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("discover", "contact")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_contact")}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("vault")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_vault")}
                </button>
                <button
                  type="button"
                  onClick={() => setPolicyModal("privacy")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_privacy")}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("profile")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_eligibility")}
                </button>
                <button
                  type="button"
                  onClick={() => setPolicyModal("terms")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_terms")}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("reminders")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_reminders")}
                </button>
                <button
                  type="button"
                  onClick={() => setPolicyModal("accessibility")}
                  className="text-left hover:text-ink dark:hover:text-white cursor-pointer"
                >
                  {t(lang, "footer.link_accessibility")}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("intelligence")}
                  className="col-span-2 mt-1 text-left font-semibold text-accent hover:underline dark:text-blue-400 cursor-pointer"
                >
                  {t(lang, "benefit_gap.title")} →
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-hairline pt-6 text-xs text-ink-muted dark:border-white/10 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>{t(lang, "footer.copyright", { year: new Date().getFullYear() })}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p>{footerNote?.trim() || t(lang, "footer.disclaimer")}</p>
            {onOpenAdminLogin && (
              <button
                type="button"
                onClick={onOpenAdminLogin}
                className="text-[11px] text-ink-muted/75 underline-offset-2 hover:text-ink hover:underline cursor-pointer"
              >
                {t(lang, "admin.title")}
              </button>
            )}
          </div>
        </div>
      </div>

      {policyModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="policy-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPolicyModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-hairline bg-surface p-6 text-ink shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-hairline pb-3">
              <h3 id="policy-modal-title" className="font-display text-lg font-bold text-ink">
                {policyModal === "privacy"
                  ? t(lang, "footer.privacy_title")
                  : policyModal === "terms"
                    ? t(lang, "footer.terms_title")
                    : t(lang, "footer.accessibility_title")}
              </h3>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                aria-label={t(lang, "common.close")}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink-secondary">
              {policyModal === "privacy" ? (
                <>
                  <p>{t(lang, "footer.privacy_p1")}</p>
                  <p>{t(lang, "footer.privacy_p2")}</p>
                </>
              ) : policyModal === "terms" ? (
                <>
                  <p>{t(lang, "footer.terms_p1")}</p>
                  <p>{t(lang, "footer.terms_p2")}</p>
                </>
              ) : (
                <>
                  <p>{t(lang, "footer.access_p1")}</p>
                  <p>{t(lang, "footer.access_p2")}</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </footer>
  );
}
