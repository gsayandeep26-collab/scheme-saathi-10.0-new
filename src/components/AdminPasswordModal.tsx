import { Eye, EyeOff, Lock, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { apiFetch, setAuthTokens } from "../api";
import { t } from "../i18n";
import type { Lang, User } from "../types";

interface AdminPasswordModalProps {
  lang: Lang;
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

export function AdminPasswordModal({
  lang,
  onClose,
  onAuthenticated,
}: AdminPasswordModalProps) {
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) {
      setError(t(lang, "admin_modal.empty_error"));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await apiFetch<{
        user: User;
        csrf: string;
        session_token: string;
      }>("/api/auth/admin-passcode-login", {
        method: "POST",
        body: JSON.stringify({ passcode, lang }),
      });
      setAuthTokens(res.csrf, res.session_token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(lang, "admin_modal.incorrect_error")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-passcode-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#102A43]/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#111827]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between bg-[#102A43] px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB]">
              <ShieldCheck className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <h2 id="admin-passcode-title" className="text-base font-bold tracking-tight">
                {t(lang, "admin_modal.title")}
              </h2>
              <p className="text-xs text-slate-300">
                {t(lang, "admin_modal.subtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, "admin_modal.close")}
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          <div>
            <label
              htmlFor="admin-console-password"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {t(lang, "admin_modal.password_label")}
            </label>
            <div className="relative">
              <input
                id="admin-console-password"
                type={showPasscode ? "text" : "password"}
                autoFocus
                autoComplete="current-password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (error) setError("");
                }}
                placeholder={t(lang, "admin_modal.password_placeholder")}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 dark:border-white/15 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                aria-label={showPasscode ? t(lang, "admin_modal.hide_password") : t(lang, "admin_modal.show_password")}
                className="absolute right-2.5 top-2.5 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/5 cursor-pointer"
            >
              {t(lang, "admin_modal.cancel")}
            </button>
            <button
              type="submit"
              disabled={submitting || !passcode}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? t(lang, "admin_modal.verifying") : t(lang, "admin_modal.submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
