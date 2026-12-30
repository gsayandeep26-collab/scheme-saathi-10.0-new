import { X } from "lucide-react";
import { useState } from "react";
import { apiFetch, setAuthTokens } from "../api";
import { t } from "../i18n";
import type { Lang, User, ViewId } from "../types";

interface AuthModalProps {
  mode: "auth" | "settings";
  user: User | null;
  lang: Lang;
  onClose: () => void;
  onAuthenticated: (user: User) => void;
  onUpdatedUser: (user: User) => void;
  onLoggedOut: () => void;
  onNavigate: (view: ViewId) => void;
}

export function AuthModal({
  mode,
  user,
  lang,
  onClose,
  onAuthenticated,
  onUpdatedUser,
  onLoggedOut,
  onNavigate,
}: AuthModalProps) {
  const [tab, setTab] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Settings state
  const [settingsName, setSettingsName] = useState(user?.name || "");
  const [settingsLang, setSettingsLang] = useState<Lang>(user?.settings.lang || lang);
  const [highContrast, setHighContrast] = useState(Boolean(user?.settings.high_contrast));
  const [readAloud, setReadAloud] = useState(Boolean(user?.settings.read_aloud));
  const [savedNotice, setSavedNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const path = tab === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = tab === "login" ? { email, password } : { name, email, password, lang };
      const res = await apiFetch<{ user: User; csrf: string; session_token?: string }>(path, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAuthTokens(res.csrf, res.session_token ?? null);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "auth.auth_failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice("");
    setError("");
    setBusy(true);
    try {
      const res = await apiFetch<{ user: User }>("/api/auth/settings", {
        method: "PATCH",
        body: JSON.stringify({
          name: settingsName,
          lang: settingsLang,
          high_contrast: highContrast,
          read_aloud: readAloud,
        }),
      });
      onUpdatedUser(res.user);
      setSavedNotice(t(settingsLang, "auth.prefs_saved"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "auth.prefs_error"));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Clear local session regardless
    } finally {
      setBusy(false);
      onLoggedOut();
      onClose();
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/auth/account", { method: "DELETE" });
      onLoggedOut();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "auth.delete_error"));
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "settings" ? t(lang, "auth.settings_aria") : t(lang, "auth.signin_aria")}
    >
      <div className="w-full max-w-md rounded-xl border border-hairline bg-surface p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <h2 className="font-display text-lg font-bold text-ink">
            {mode === "settings" ? t(lang, "auth.settings_title") : t(lang, "auth.account_title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, "auth.close_aria")}
            className="rounded-lg p-1 text-ink-secondary hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === "auth" ? (
          <div className="mt-5">
            <div className="flex rounded-lg bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => { setTab("register"); setError(""); }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold cursor-pointer ${
                  tab === "register" ? "bg-surface text-ink shadow-xs" : "text-ink-secondary"
                }`}
              >
                {t(lang, "auth.create_account")}
              </button>
              <button
                type="button"
                onClick={() => { setTab("login"); setError(""); }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold cursor-pointer ${
                  tab === "login" ? "bg-surface text-ink shadow-xs" : "text-ink-secondary"
                }`}
              >
                {t(lang, "auth.sign_in")}
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
              {tab === "register" && (
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">{t(lang, "auth.full_name")}</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t(lang, "auth.name_placeholder")}
                    className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-ink-secondary">{t(lang, "auth.email")}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t(lang, "auth.email_placeholder")}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {t(lang, "auth.password")} {tab === "register" && t(lang, "auth.password_hint")}
                </label>
                <input
                  type="password"
                  required
                  minLength={tab === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>

              {error && <p className="text-xs font-medium text-danger">{error}</p>}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {busy
                  ? t(lang, "common.please_wait")
                  : tab === "register"
                    ? t(lang, "auth.create_account")
                    : t(lang, "auth.sign_in")}
              </button>
              <p className="text-center text-xs text-ink-muted">
                {t(lang, "auth.privacy_note")}
              </p>
            </form>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="text-xs text-ink-muted">
              {t(lang, "auth.signed_in_as")} <span className="font-medium text-ink">{user?.email}</span>
              {user?.role === "admin" && <span> · {t(lang, "auth.role_admin")}</span>}
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">{t(lang, "auth.display_name")}</label>
                <input
                  type="text"
                  value={settingsName}
                  onChange={(e) => setSettingsName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">{t(lang, "auth.preferred_lang")}</label>
                <select
                  value={settingsLang}
                  onChange={(e) => setSettingsLang(e.target.value as Lang)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                >
                  <option value="en">{t(lang, "common.lang_en")}</option>
                  <option value="hi">{t(lang, "common.lang_hi")}</option>
                  <option value="bn">{t(lang, "common.lang_bn")}</option>
                </select>
              </div>
              <label className="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={highContrast}
                  onChange={(e) => setHighContrast(e.target.checked)}
                  className="h-4 w-4 accent-accent"
                />
                {t(lang, "auth.high_contrast")}
              </label>
              <label className="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={readAloud}
                  onChange={(e) => setReadAloud(e.target.checked)}
                  className="h-4 w-4 accent-accent"
                />
                {t(lang, "auth.read_aloud")}
              </label>

              {error && <p className="text-xs font-medium text-danger">{error}</p>}
              {savedNotice && <p className="text-xs font-medium text-ok">{savedNotice}</p>}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-accent py-2 text-sm font-semibold text-white hover:bg-accent-hover cursor-pointer"
              >
                {t(lang, "auth.save_prefs")}
              </button>
            </form>

            <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4">
              <button
                type="button"
                onClick={() => {
                  onNavigate("admin");
                  onClose();
                }}
                className="text-xs font-semibold text-accent hover:underline cursor-pointer"
              >
                {user?.role === "admin" ? t(lang, "auth.open_admin") : t(lang, "auth.admin_setup")}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-hairline px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
              >
                {t(lang, "auth.sign_out")}
              </button>
            </div>

            <div className="border-t border-hairline pt-4">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="text-xs font-medium text-danger hover:underline cursor-pointer"
                >
                  {t(lang, "auth.delete_account")}
                </button>
              ) : (
                <div className="space-y-2 rounded-lg bg-danger-soft p-3">
                  <p className="text-xs text-danger">
                    {t(lang, "auth.delete_warning")}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      disabled={busy}
                      className="rounded-md bg-danger px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t(lang, "auth.confirm_delete")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink cursor-pointer"
                    >
                      {t(lang, "common.cancel")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
