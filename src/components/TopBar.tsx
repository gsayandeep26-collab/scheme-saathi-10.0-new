import { Globe, Menu, Moon, ShieldCheck, Sun, X } from "lucide-react";
import { useState } from "react";
import type { ThemeMode } from "../context/ThemeContext";
import { t } from "../i18n";
import type { Lang, User, ViewId } from "../types";

interface TopBarProps {
  activeView: ViewId;
  onNavigate: (view: ViewId) => void;
  user: User | null;
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onOpenSettings: () => void;
  onOpenAdminLogin: () => void;
}

const LANG_OPTIONS: { code: Lang; short: string; label: string }[] = [
  { code: "en", short: "EN", label: "English" },
  { code: "hi", short: "हिन्दी", label: "हिन्दी" },
  { code: "bn", short: "বাংলা", label: "বাংলা" },
];

export function TopBar({
  activeView,
  onNavigate,
  user,
  lang,
  onLangChange,
  theme,
  onToggleTheme,
  onOpenAuth,
  onOpenSettings,
  onOpenAdminLogin,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isDark = theme === "dark";

  const navItems: { id: ViewId; label: string }[] = [
    { id: "discover", label: t(lang, "nav.home") },
    { id: "assistant", label: t(lang, "nav.assistant") },
    { id: "profile", label: t(lang, "nav.eligibility") },
    { id: "checklist", label: t(lang, "nav.checklist") },
    { id: "comparator", label: t(lang, "nav.compare") },
    { id: "vault", label: t(lang, "nav.vault") },
    { id: "reminders", label: t(lang, "nav.reminders") },
  ];

  const handleNav = (id: ViewId) => {
    onNavigate(id);
    setMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-surface/90 backdrop-blur-md no-print">
      {/* Subtle 3px Indian civic hairline bar */}
      <div className="flex h-[3px] w-full" aria-hidden="true">
        <span className="flex-1 bg-[#f59e0b]" />
        <span className="flex-1 bg-[#ffffff] dark:bg-slate-200" />
        <span className="flex-1 bg-[#16a34a]" />
      </div>

      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-5 sm:px-6 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav("discover")}
          className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
        >
          SchemeSaathi
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav aria-label={t(lang, "nav.primary_nav")} className="hidden md:flex items-center gap-2.5 lg:gap-4">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative py-1 text-xs lg:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? "text-accent dark:text-blue-400"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[19px] h-0.5 bg-accent dark:bg-blue-400" />
                )}
              </button>
            );
          })}
          {user?.role === "admin" && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenAdminLogin();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[#102A43]/20 bg-[#102A43]/5 px-2.5 py-1 text-xs font-semibold text-[#102A43] transition-colors hover:border-[#2563EB] hover:bg-[#2563EB] hover:text-white dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300 dark:hover:bg-amber-400 dark:hover:text-[#102A43] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t(lang, "admin.title")}
            </button>
          )}
        </nav>

        {/* Zone 3: Global Language Switcher + Theme toggle + primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <label className="relative inline-flex h-9 items-center rounded-lg border border-hairline bg-surface-muted px-2 text-ink transition-colors hover:border-hairline-strong">
            <Globe className="h-3.5 w-3.5 shrink-0 text-ink-muted mr-1.5" aria-hidden="true" />
            <select
              aria-label={t(lang, "nav.language_selector")}
              value={lang}
              onChange={(e) => onLangChange(e.target.value as Lang)}
              className="bg-transparent text-xs font-semibold text-ink focus:outline-none cursor-pointer pr-0.5"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? t(lang, "nav.switch_to_light") : t(lang, "nav.switch_to_dark")}
            aria-pressed={isDark}
            title={isDark ? t(lang, "nav.switch_to_light") : t(lang, "nav.switch_to_dark")}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-surface-muted text-ink transition-colors hover:border-hairline-strong hover:text-accent dark:hover:text-blue-400 cursor-pointer shrink-0"
          >
            {isDark ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {user ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg bg-solid px-3.5 py-2 text-xs font-semibold text-solid-ink transition-colors hover:bg-solid-hover whitespace-nowrap shrink-0 max-w-[140px] truncate cursor-pointer"
            >
              {user.name.split(" ")[0]}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, "nav.get_started")}
            </button>
          )}
          <button
            type="button"
            aria-label={menuOpen ? t(lang, "nav.close_menu") : t(lang, "nav.open_menu")}
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex md:hidden items-center justify-center rounded-lg p-2 text-ink-secondary hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation sheet */}
      {menuOpen && (
        <nav aria-label={t(lang, "nav.primary_nav")} className="border-t border-hairline bg-surface/95 px-4 py-3 backdrop-blur-md md:hidden">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                  activeView === item.id
                    ? "bg-accent-soft text-accent dark:text-blue-300"
                    : "text-ink-secondary hover:bg-surface-muted"
                }`}
              >
                {item.label}
              </button>
            ))}
            {user?.role === "admin" && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAdminLogin();
                }}
                className="mt-1 inline-flex items-center gap-2 rounded-lg border border-[#102A43]/20 bg-[#102A43]/5 px-3 py-2.5 text-left text-sm font-semibold text-[#102A43] dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t(lang, "admin.title")}
              </button>
            )}
          </div>
          <div className="mt-3 flex items-center gap-1.5 border-t border-hairline pt-3">
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => onLangChange(opt.code)}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  lang === opt.code
                    ? "bg-accent text-white"
                    : "bg-surface-muted text-ink-secondary hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
