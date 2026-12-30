import {
  Bell,
  Bookmark,
  CheckCircle2,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import { useSchemeCardTranslations } from "../hooks/useSchemeCardTranslations";
import { formatNumber, t } from "../i18n";
import type { DashboardNotification, Lang, Reminder, Scheme, User } from "../types";

interface RemindersViewProps {
  user: User | null;
  lang: Lang;
  schemes: Scheme[];
  onRequireAuth: () => void;
  onSelectScheme: (slug: string) => void;
  onToggleSave: (slug: string, currentlySaved: boolean) => void;
}

export function RemindersView({
  user,
  lang,
  schemes,
  onRequireAuth,
  onSelectScheme,
  onToggleSave,
}: RemindersViewProps) {
  const [saved, setSaved] = useState<Scheme[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [notifications, setNotifications] = useState<DashboardNotification[]>([]);
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [schemeSlug, setSchemeSlug] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const { getLocalizedScheme: getLocalizedSaved } = useSchemeCardTranslations(saved, lang);
  const { getLocalizedScheme: getLocalizedOption } = useSchemeCardTranslations(schemes, lang);

  const loadAll = async () => {
    if (!user) return;
    setLoading(true);
    setLoadError("");
    try {
      const [sRes, rRes, nRes] = await Promise.all([
        apiFetch<{ saved: Scheme[] }>(`/api/saved?lang=${lang}`),
        apiFetch<{ reminders: Reminder[] }>("/api/reminders"),
        apiFetch<{ notifications: DashboardNotification[] }>(`/api/notifications?lang=${lang}`),
      ]);
      setSaved(sRes.saved || []);
      setReminders(rRes.reminders || []);
      setNotifications(nRes.notifications || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t(lang, "common.error_generic"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadAll();
  }, [user, lang]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setError("");
    setActionError("");
    try {
      await apiFetch("/api/reminders", {
        method: "POST",
        body: JSON.stringify({
          title,
          due_date: dueDate,
          scheme_slug: schemeSlug || undefined,
          notes,
        }),
      });
      setTitle("");
      setDueDate("");
      setSchemeSlug("");
      setNotes("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "reminders.add_error"));
    }
  };

  const toggleDone = async (r: Reminder) => {
    setActionError("");
    try {
      await apiFetch(`/api/reminders/${encodeURIComponent(r.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: !r.completed }),
      });
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(lang, "reminders.add_error"));
    }
  };

  const removeReminder = async (id: string) => {
    setActionError("");
    try {
      await apiFetch(`/api/reminders/${encodeURIComponent(id)}`, { method: "DELETE" });
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(lang, "reminders.add_error"));
    }
  };

  const handleUnsave = async (slug: string) => {
    setActionError("");
    try {
      await onToggleSave(slug, true);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(lang, "reminders.add_error"));
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-hairline pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {t(lang, "reminders.title")}
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          {t(lang, "reminders.subtitle")}
        </p>
      </div>

      {!user ? (
        <div className="mt-8 flex flex-col gap-4 rounded-xl border border-hairline bg-surface p-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-lg font-semibold text-ink">
              {t(lang, "reminders.signin_title")}
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              {t(lang, "reminders.signin_sub")}
            </p>
          </div>
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer whitespace-nowrap"
          >
            {t(lang, "nav.sign_in")}
          </button>
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {loadError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="rounded-lg border border-danger/30 bg-surface px-3 py-1 text-xs font-semibold text-danger hover:bg-danger/10 cursor-pointer"
              >
                {t(lang, "common.retry")}
              </button>
            </div>
          )}
          {actionError && (
            <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-xs font-medium text-danger">
              {actionError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Notifications + Saved */}
          <div className="space-y-8 lg:col-span-6">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <Bell className="h-4 w-4 text-accent" aria-hidden="true" />
                {t(lang, "reminders.notifications_title")}
              </h2>
              <div className="mt-3 divide-y divide-hairline border-y border-hairline bg-surface">
                {loading && notifications.length === 0 ? (
                  <p className="p-5 text-sm text-ink-muted animate-pulse">{t(lang, "common.loading")}</p>
                ) : notifications.length === 0 ? (
                  <p className="p-5 text-sm text-ink-secondary">{t(lang, "reminders.all_caught_up")}</p>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} className="p-4">
                      <p
                        className={`text-sm font-semibold ${
                          n.level === "urgent"
                            ? "text-danger"
                            : n.level === "upcoming"
                              ? "text-warn"
                              : "text-ink"
                        }`}
                      >
                        {n.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">{n.detail}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <Bookmark className="h-4 w-4 text-accent" aria-hidden="true" />
                {t(lang, "reminders.saved_title", { count: formatNumber(lang, saved.length) })}
              </h2>
              <div className="mt-3 divide-y divide-hairline border-y border-hairline bg-surface">
                {saved.length === 0 ? (
                  <p className="p-5 text-sm text-ink-secondary">
                    {t(lang, "reminders.empty_saved")}
                  </p>
                ) : (
                  saved.map((raw) => {
                    const s = getLocalizedSaved(raw);
                    return (
                    <div key={s.slug} className="flex items-center justify-between gap-4 p-4">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectScheme(s.slug)}
                          className="truncate font-display text-sm font-semibold text-ink hover:text-accent cursor-pointer"
                        >
                          {s.display_title}
                        </button>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {t(lang, "reminders.checklist_progress")}{" "}
                          <span className="font-mono-num">
                            {formatNumber(lang, s.checklist_completed ?? 0)}/{formatNumber(lang, s.checklist_total ?? s.documents_required.length)}
                          </span>{" "}
                          {t(lang, "reminders.ready_suffix")} · {s.display_benefit_amount || s.benefit_amount}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUnsave(s.slug)}
                        className="text-xs text-ink-muted hover:text-danger cursor-pointer shrink-0"
                      >
                        {t(lang, "common.remove")}
                      </button>
                    </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right: Add + List Reminders */}
          <div className="space-y-6 lg:col-span-6">
            <form onSubmit={handleAdd} className="space-y-4 rounded-xl border border-hairline bg-surface p-6">
              <h2 className="font-display text-lg font-semibold text-ink">{t(lang, "reminders.add_title")}</h2>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">{t(lang, "reminders.task_label")}</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t(lang, "reminders.task_placeholder")}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">{t(lang, "reminders.due_date")}</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">{t(lang, "reminders.scheme_optional")}</label>
                  <select
                    value={schemeSlug}
                    onChange={(e) => setSchemeSlug(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                  >
                    <option value="">{t(lang, "reminders.none")}</option>
                    {schemes.map((raw) => {
                      const s = getLocalizedOption(raw);
                      return (
                        <option key={s.slug} value={s.slug}>
                          {s.display_title}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t(lang, "reminders.notes_placeholder")}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
              />
              {error && <p className="text-xs font-medium text-danger">{error}</p>}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t(lang, "reminders.save_btn")}
              </button>
            </form>

            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                {t(lang, "reminders.list_title", { count: formatNumber(lang, reminders.length) })}
              </h2>
              <div className="mt-3 divide-y divide-hairline border-y border-hairline bg-surface">
                {reminders.length === 0 ? (
                  <p className="p-5 text-sm text-ink-secondary">{t(lang, "reminders.empty_reminders")}</p>
                ) : (
                  reminders.map((r) => (
                    <div key={r.id} className="flex items-start justify-between gap-4 p-4">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => toggleDone(r)}
                          aria-label={r.completed ? t(lang, "reminders.mark_incomplete") : t(lang, "reminders.mark_complete")}
                          className={`mt-0.5 cursor-pointer ${r.completed ? "text-ok" : "text-ink-muted hover:text-ink"}`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                        <div>
                          <p
                            className={`text-sm font-medium ${
                              r.completed ? "text-ink-muted line-through" : "text-ink"
                            }`}
                          >
                            {r.title}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {t(lang, "reminders.due_label")} <span className="font-mono-num">{r.due_date}</span>
                            {r.notes && ` · ${r.notes}`}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeReminder(r.id)}
                        aria-label={t(lang, "reminders.delete_reminder")}
                        className="text-ink-muted hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
