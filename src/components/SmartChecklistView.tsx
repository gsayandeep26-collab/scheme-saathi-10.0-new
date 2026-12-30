import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  Layers,
  Loader2,
  MinusCircle,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api";
import { t } from "../i18n";
import type {
  Category,
  CommonDocumentGroup,
  DocumentStatus,
  Lang,
  SavedSmartChecklist,
  SchemeFilterOptions,
  SmartChecklistDocument,
  SmartChecklistPayload,
  User,
} from "../types";
import { exportSmartChecklistsToPdf } from "../utils/checklistPdf";
import { formatVerifiedDate, getSchemeLinkLabel, isSafeExternalHref } from "../utils/urls";
import { DocumentAiDrawer } from "./checklist/DocumentAiDrawer";
import { DocumentIcon } from "./checklist/DocumentIcon";
import { DocumentInfoModal } from "./checklist/DocumentInfoModal";
import { SchemeSelectorPanel } from "./checklist/SchemeSelectorPanel";

interface SmartChecklistViewProps {
  user: User | null;
  lang: Lang;
  categories: Category[];
  filterOptions: SchemeFilterOptions | null;
  onRequireAuth: () => void;
  onNavigateProfile: () => void;
  initialSchemeSlug?: string | null;
  onClearInitialSlug?: () => void;
}

const GUEST_STORAGE_KEY = "schemesaathi-guest-checklists-v1";

function loadGuestSaved(): SavedSmartChecklist[] {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGuestSaved(lists: SavedSmartChecklist[]) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(lists.slice(0, 15)));
  } catch {
    // ignore storage quota errors
  }
}

function computeStats(
  checklist: SmartChecklistPayload,
  statusMap: Record<string, DocumentStatus>
) {
  const total = checklist.documents.length;
  let available = 0;
  let pending = 0;
  let na = 0;
  let verify = 0;
  let mandatoryTotal = 0;
  let mandatoryAvailable = 0;
  let mandatoryPending = 0;

  for (const d of checklist.documents) {
    const st = statusMap[d.id] || d.status;
    if (st === "available") available += 1;
    else if (st === "pending") pending += 1;
    else if (st === "not_applicable") na += 1;
    else verify += 1;

    if (d.requirement_level === "mandatory") {
      mandatoryTotal += 1;
      if (st === "available") mandatoryAvailable += 1;
      else if (st === "pending") mandatoryPending += 1;
    }
  }

  // Only applicable, confirmed documents (Available + Pending) enter the progress denominator.
  // Not Applicable and Needs Verification are never counted as completed.
  const denominator = available + pending;
  const progress = denominator > 0 ? Math.max(0, Math.min(100, Math.round((available / denominator) * 100))) : 0;
  const listIncomplete =
    Boolean(checklist.has_unresolved_requirements) ||
    checklist.list_completeness === "missing_source" ||
    checklist.list_completeness === "partial_unverified" ||
    !checklist.has_raw_documents ||
    verify > 0 ||
    denominator === 0;
  return {
    total,
    available,
    pending,
    na,
    verify,
    progress,
    denominator,
    listIncomplete,
    mandatoryTotal,
    mandatoryAvailable,
    mandatoryPending,
  };
}

const REQ_BADGE_MAP: Record<string, { label: string; className: string }> = {
  mandatory: {
    label: "Mandatory",
    className: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300",
  },
  optional: {
    label: "Optional",
    className: "border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300",
  },
  conditional: {
    label: "Conditional",
    className: "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300",
  },
  needs_verification: {
    label: "Needs Verification",
    className: "border-yellow-500/35 bg-yellow-500/15 text-yellow-800 dark:text-yellow-300",
  },
};

export function SmartChecklistView({
  user,
  lang,
  categories,
  filterOptions,
  onNavigateProfile,
  initialSchemeSlug,
  onClearInitialSlug,
}: SmartChecklistViewProps) {
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [useProfile, setUseProfile] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const [checklists, setChecklists] = useState<SmartChecklistPayload[]>([]);
  const [commonDocuments, setCommonDocuments] = useState<CommonDocumentGroup[]>([]);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [statusesBySlug, setStatusesBySlug] = useState<Record<string, Record<string, DocumentStatus>>>({});
  const [savedChecklists, setSavedChecklists] = useState<SavedSmartChecklist[]>([]);
  const [savingSlug, setSavingSlug] = useState<string | null>(null);
  const [profileAvailable, setProfileAvailable] = useState(false);
  const [confirmResetSlug, setConfirmResetSlug] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | DocumentStatus>("all");

  // Modal & AI drawer states
  const [modalDoc, setModalDoc] = useState<{
    doc: SmartChecklistDocument;
    mode: "info" | "howto";
  } | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInitialQuestion, setAiInitialQuestion] = useState<string | undefined>(undefined);
  const [aiFocusDoc, setAiFocusDoc] = useState<string | undefined>(undefined);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 3200);
  }, []);

  // Load saved checklists (backend if signed in, localStorage for guests)
  useEffect(() => {
    if (user) {
      apiFetch<{ checklists: SavedSmartChecklist[] }>("/api/smart-checklists/saved")
        .then((res) => setSavedChecklists(res.checklists || []))
        .catch(() => {});
      apiFetch<{ completion?: { filled_count: number } }>("/api/profile")
        .then((res) => setProfileAvailable((res.completion?.filled_count || 0) > 0))
        .catch(() => {});
    } else {
      setSavedChecklists(loadGuestSaved());
      setProfileAvailable(false);
    }
  }, [user]);

  const generateChecklistsForSlugs = useCallback(
    async (slugs: string[], opts?: { mergeExisting?: boolean; keepSelectorClosed?: boolean }) => {
      if (slugs.length === 0) return;
      setGenerating(true);
      setError("");
      try {
        const res = await apiFetch<{
          checklists: SmartChecklistPayload[];
          common_documents: CommonDocumentGroup[];
          profile_available: boolean;
        }>("/api/smart-checklists/generate", {
          method: "POST",
          body: JSON.stringify({
            slugs,
            use_profile: Boolean(user && useProfile),
            lang,
          }),
        });

        setProfileAvailable(res.profile_available);
        setChecklists(res.checklists || []);
        setCommonDocuments(res.common_documents || []);

        const guestSaved = !user ? loadGuestSaved() : savedChecklists;
        setStatusesBySlug((prev) => {
          const next = opts?.mergeExisting ? { ...prev } : {};
          for (const cl of res.checklists || []) {
            const existingSaved = guestSaved.find((s) => s.scheme_slug === cl.scheme_slug);
            const map: Record<string, DocumentStatus> = {};
            for (const d of cl.documents) {
              map[d.id] =
                prev[cl.scheme_slug]?.[d.id] ||
                existingSaved?.statuses?.[d.id] ||
                d.status;
            }
            next[cl.scheme_slug] = map;
          }
          return next;
        });

        if ((res.checklists || []).length > 0) {
          setActiveSlug((cur) =>
            cur && res.checklists.some((c) => c.scheme_slug === cur)
              ? cur
              : res.checklists[0].scheme_slug
          );
          if (opts?.keepSelectorClosed !== false) {
            setSelectorOpen(false);
          }
          setTimeout(() => {
            document.getElementById("active-checklist")?.scrollIntoView({ behavior: "smooth" });
          }, 80);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not generate document checklist.");
      } finally {
        setGenerating(false);
      }
    },
    [user, useProfile, lang, savedChecklists]
  );

  // Allow direct handoff from SchemeDetailModal or other views
  useEffect(() => {
    if (initialSchemeSlug) {
      setSelectedSlugs([initialSchemeSlug]);
      void generateChecklistsForSlugs([initialSchemeSlug], { keepSelectorClosed: true });
      onClearInitialSlug?.();
    }
  }, [initialSchemeSlug]);

  const activeChecklist = useMemo(
    () => checklists.find((c) => c.scheme_slug === activeSlug) || checklists[0] || null,
    [checklists, activeSlug]
  );

  const activeStatuses = activeChecklist ? statusesBySlug[activeChecklist.scheme_slug] || {} : {};

  const activeStats = useMemo(
    () =>
      activeChecklist
        ? computeStats(activeChecklist, activeStatuses)
        : {
            total: 0,
            available: 0,
            pending: 0,
            na: 0,
            verify: 0,
            progress: 0,
            denominator: 0,
            listIncomplete: false,
            mandatoryTotal: 0,
            mandatoryAvailable: 0,
            mandatoryPending: 0,
          },
    [activeChecklist, activeStatuses]
  );

  const filteredDocuments = useMemo(() => {
    if (!activeChecklist) return [];
    if (statusFilter === "all") return activeChecklist.documents;
    return activeChecklist.documents.filter(
      (d) => (activeStatuses[d.id] || d.status) === statusFilter
    );
  }, [activeChecklist, activeStatuses, statusFilter]);

  const handleToggleSchemeSlug = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : prev.length < 6 ? [...prev, slug] : prev
    );
  };

  const handleUpdateStatus = (schemeSlug: string, docId: string, status: DocumentStatus) => {
    if (status === "not_applicable") {
      const targetDoc = checklists
        .find((c) => c.scheme_slug === schemeSlug)
        ?.documents.find((d) => d.id === docId);
      if (targetDoc && targetDoc.requirement_level === "mandatory") {
        flashToast(t(lang, "checklist.mandatory_na_warning"));
      }
    }
    setStatusesBySlug((prev) => ({
      ...prev,
      [schemeSlug]: {
        ...(prev[schemeSlug] || {}),
        [docId]: status,
      },
    }));
  };

  const handleSaveChecklist = async (target: SmartChecklistPayload) => {
    const statusMap = statusesBySlug[target.scheme_slug] || {};
    const stats = computeStats(target, statusMap);
    setSavingSlug(target.scheme_slug);

    if (user) {
      try {
        const res = await apiFetch<{ checklists: SavedSmartChecklist[] }>(
          "/api/smart-checklists/saved",
          {
            method: "PUT",
            body: JSON.stringify({
              scheme_slug: target.scheme_slug,
              statuses: statusMap,
              total_count: stats.total,
              available_count: stats.available,
              pending_count: stats.pending,
              na_count: stats.na,
              verify_count: stats.verify,
              list_incomplete: stats.listIncomplete,
            }),
          }
        );
        setSavedChecklists(res.checklists || []);
        flashToast("Checklist progress saved to your account.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save checklist.");
      } finally {
        setSavingSlug(null);
      }
      return;
    }

    // Guest localStorage persistence (strictly non-sensitive status map)
    const now = new Date().toISOString();
    const record: SavedSmartChecklist = {
      scheme_slug: target.scheme_slug,
      scheme_title: target.scheme_title,
      ministry: target.ministry,
      category: target.category,
      is_state_scheme: target.is_state_scheme,
      state: target.state,
      source_url: target.source_url,
      apply_url: target.apply_url,
      statuses: statusMap,
      total_count: stats.total,
      available_count: stats.available,
      pending_count: stats.pending,
      na_count: stats.na,
      verify_count: stats.verify,
      progress_percent: stats.progress,
      list_incomplete: stats.listIncomplete,
      saved_at: now,
      updated_at: now,
    };
    const next = [record, ...loadGuestSaved().filter((s) => s.scheme_slug !== target.scheme_slug)];
    saveGuestSaved(next);
    setSavedChecklists(next);
    setSavingSlug(null);
    flashToast("Checklist saved locally on this browser.");
  };

  const handleDeleteSaved = async (slug: string) => {
    if (user) {
      try {
        await apiFetch(`/api/smart-checklists/saved/${encodeURIComponent(slug)}`, {
          method: "DELETE",
        });
        setSavedChecklists((prev) => prev.filter((s) => s.scheme_slug !== slug));
        flashToast("Saved checklist removed.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not delete saved checklist.");
      }
    } else {
      const next = loadGuestSaved().filter((s) => s.scheme_slug !== slug);
      saveGuestSaved(next);
      setSavedChecklists(next);
      flashToast("Saved checklist removed.");
    }
  };

  const handleResetChecklist = (target: SmartChecklistPayload) => {
    const resetMap: Record<string, DocumentStatus> = {};
    for (const d of target.documents) {
      resetMap[d.id] = d.requirement_level === "needs_verification" ? "needs_verification" : "pending";
    }
    setStatusesBySlug((prev) => ({
      ...prev,
      [target.scheme_slug]: resetMap,
    }));
    setConfirmResetSlug(null);
    flashToast("Checklist reset to initial pending states.");
  };

  const openAiAssistant = (question?: string, focusName?: string) => {
    setAiFocusDoc(focusName);
    setAiInitialQuestion(question);
    setAiOpen(true);
  };

  const handleResumeSaved = (slug: string) => {
    const nextSlugs = Array.from(new Set([...checklists.map((c) => c.scheme_slug), slug])).slice(0, 6);
    setSelectedSlugs(nextSlugs);
    setActiveSlug(slug);
    void generateChecklistsForSlugs(nextSlugs, { mergeExisting: true, keepSelectorClosed: true });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 print-container">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-[#102A43] px-4 py-3 text-sm font-medium text-white shadow-xl no-print"
        >
          <CheckCircle2 className="h-4 w-4 text-[#059669]" aria-hidden="true" />
          {toast}
        </div>
      )}

      {/* 1. INTRODUCTION HERO SECTION */}
      <section className="relative overflow-hidden rounded-2xl border border-hairline bg-[#102A43] text-white shadow-md no-print">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-[#2563EB]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#F59E0B]/15 blur-3xl"
        />

        <div className="relative grid gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-[#F59E0B]">
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Smart Document Checklist
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
              Be Application Ready with Smart Document Checklist
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
              Applying for a government scheme can be confusing when you don&apos;t know which documents are required.
              SchemeSaathi&apos;s Smart Document Checklist helps you identify, organize and track the documents needed
              for your selected government scheme. Get a personalized checklist, understand why each document is
              required, and prepare everything before starting your application.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectorOpen(true);
                  setTimeout(() => {
                    document.getElementById("scheme-selector")?.scrollIntoView({ behavior: "smooth" });
                  }, 50);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-600 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                Generate My Checklist
              </button>

              {user && (
                <label className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs font-medium text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useProfile}
                    onChange={(e) => setUseProfile(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#F59E0B]"
                  />
                  Personalize with my profile
                </label>
              )}
            </div>

            {user && !profileAvailable && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-300">
                <UserCheck className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                <button
                  type="button"
                  onClick={onNavigateProfile}
                  className="underline underline-offset-2 hover:text-white cursor-pointer"
                >
                  Complete your profile
                </button>{" "}
                for tailored conditional document guidance.
              </p>
            )}
          </div>

          {/* Vector Civic Verification Illustration */}
          <div className="hidden lg:col-span-4 lg:flex lg:justify-end">
            <div className="relative w-full max-w-[280px] rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-xs">
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <span className="flex items-center gap-2 text-xs font-semibold text-white">
                  <FileCheck2 className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                  Readiness Check
                </span>
                <span className="rounded bg-[#059669] px-2 py-0.5 text-[10px] font-bold text-white">
                  VERIFIED
                </span>
              </div>
              <div className="mt-4 space-y-2.5">
                {[
                  { label: "Identity Proof", color: "bg-[#059669]", status: "Ready" },
                  { label: "Income Certificate", color: "bg-[#F59E0B]", status: "Pending" },
                  { label: "Bank Passbook", color: "bg-[#059669]", status: "Ready" },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between rounded-lg bg-white/10 px-3 py-2 text-xs"
                  >
                    <span className="text-slate-100">{row.label}</span>
                    <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white ${row.color}`}>
                      {row.status}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-[11px] text-slate-300">
                  <span>{t(lang, "checklist.preview_progress")}</span>
                  <span className="font-semibold text-white tabular-nums">67%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full w-2/3 rounded-full bg-[#059669]" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Information Cards */}
      <section className="grid gap-4 md:grid-cols-3 no-print">
        {[
          {
            icon: UserCheck,
            title: "Personalized Documents",
            desc: "Get a document list based on your selected scheme and eligibility profile.",
            accent: "text-[#2563EB] bg-blue-500/10",
          },
          {
            icon: ClipboardCheck,
            title: "Track Your Preparation",
            desc: "Mark documents as Available, Pending or Not Applicable.",
            accent: "text-[#F59E0B] bg-amber-500/12",
          },
          {
            icon: ShieldCheck,
            title: "Apply with Confidence",
            desc: "Understand why each document is needed and prepare before visiting the official application portal.",
            accent: "text-[#059669] bg-emerald-500/10",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-2xl border border-hairline bg-surface p-5 shadow-xs transition-shadow hover:shadow-sm"
            >
              <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${card.accent}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3.5 font-display text-base font-bold text-ink">{card.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{card.desc}</p>
            </div>
          );
        })}
      </section>

      {/* Short What / How / Why strip */}
      <section className="grid gap-4 rounded-2xl border border-hairline bg-surface-muted/50 p-5 sm:grid-cols-3 no-print">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#102A43] dark:text-blue-400">
            What is it?
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            An interactive preparation guide built from official scheme documentation records — no fake requirements or document uploads needed.
          </p>
        </div>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
            How does it work?
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            Pick one or multiple schemes from our catalog, optionally apply your consented profile, inspect each requirement, and track your status.
          </p>
        </div>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#059669] dark:text-emerald-400">
            Why is it useful?
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            Avoid missing certificates, spot shared documents across schemes, export a print-ready PDF, and reach the official portal fully prepared.
          </p>
        </div>
      </section>

      {/* Error banner */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300 no-print">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      {/* Saved Checklists Resume Bar */}
      {savedChecklists.length > 0 && (
        <section className="rounded-2xl border border-hairline bg-surface p-5 shadow-xs no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <BookmarkCheck className="h-4 w-4 text-[#059669]" aria-hidden="true" />
              Saved Checklists ({savedChecklists.length})
              {!user && (
                <span className="rounded bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                  Stored locally in browser
                </span>
              )}
            </h2>
            <button
              type="button"
              onClick={() => setSelectorOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add another scheme
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedChecklists.map((saved) => (
              <div
                key={saved.scheme_slug}
                className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface-muted/40 p-3"
              >
                <button
                  type="button"
                  onClick={() => handleResumeSaved(saved.scheme_slug)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="truncate text-sm font-semibold text-ink hover:text-[#2563EB]">
                    {saved.scheme_title}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-muted">
                    <span className="font-semibold text-[#059669] tabular-nums">
                      {saved.progress_percent}% ready
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {saved.available_count}/{saved.total_count} docs
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSaved(saved.scheme_slug)}
                  aria-label={`Delete saved checklist for ${saved.scheme_title}`}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-red-500/10 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. SCHEME SELECTOR PANEL */}
      <div id="scheme-selector">
        {selectorOpen && (
          <SchemeSelectorPanel
            lang={lang}
            user={user}
            categories={categories}
            filterOptions={filterOptions}
            selectedSlugs={selectedSlugs}
            onToggleSlug={handleToggleSchemeSlug}
            onClearSelection={() => setSelectedSlugs([])}
            onGenerate={() => void generateChecklistsForSlugs(selectedSlugs)}
            onClose={() => setSelectorOpen(false)}
            generating={generating}
          />
        )}
      </div>

      {/* Empty state CTA before any checklist is generated */}
      {!selectorOpen && !activeChecklist && (
        <section className="rounded-2xl border border-dashed border-hairline-strong bg-surface/70 px-6 py-12 text-center no-print">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563EB]/10 text-[#2563EB]">
            <ClipboardCheck className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-ink">
            Ready to build your personalized document checklist?
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Select one or more schemes from our verified catalog of {filterOptions?.total || "2,000+"} central and state government schemes.
          </p>
          <button
            type="button"
            onClick={() => setSelectorOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#102A43] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1a3e61] dark:bg-[#2563EB] dark:hover:bg-blue-700 cursor-pointer"
          >
            Browse Schemes
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      )}

      {/* ACTIVE CHECKLIST WORKSPACE */}
      {activeChecklist && (
        <div id="active-checklist" className="space-y-6">
          {/* Multiple Scheme Switcher */}
          {checklists.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-hairline bg-surface p-3 no-print">
              <span className="inline-flex items-center gap-1.5 px-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Active Schemes:
              </span>
              {checklists.map((cl) => {
                const st = computeStats(cl, statusesBySlug[cl.scheme_slug] || {});
                const isActive = cl.scheme_slug === activeChecklist.scheme_slug;
                return (
                  <button
                    key={cl.scheme_slug}
                    type="button"
                    onClick={() => {
                      setActiveSlug(cl.scheme_slug);
                      setStatusFilter("all");
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#102A43] text-white"
                        : "border border-hairline bg-surface-muted text-ink hover:border-hairline-strong"
                    }`}
                  >
                    <span className="max-w-[180px] truncate">{cl.scheme_title}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                        isActive ? "bg-white/20 text-white" : "bg-surface text-ink-secondary"
                      }`}
                    >
                      {st.progress}%
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setSelectorOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-dashed border-hairline-strong px-3 py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-500/5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add / Compare
              </button>
            </div>
          )}

          {/* 9. COMMON DOCUMENTS COMPARISON (when 2+ schemes active) */}
          {checklists.length > 1 && commonDocuments.length > 0 && (
            <section className="rounded-2xl border border-blue-500/25 bg-blue-500/5 p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#102A43] dark:text-blue-200">
                    <Layers className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                    Common Documents ({commonDocuments.length})
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    Shared across multiple selected schemes. Separate validity or format conditions are preserved side by side.
                  </p>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {commonDocuments.map((group) => (
                  <div
                    key={group.canonical_key}
                    className="rounded-xl border border-hairline bg-surface p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563EB]/10 text-[#2563EB]">
                          <DocumentIcon icon={group.icon} className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-ink">{group.display_name}</h3>
                          <p className="text-[11px] text-ink-muted">
                            Needed by {group.scheme_count} selected schemes
                          </p>
                        </div>
                      </div>
                      {group.has_different_conditions && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-yellow-500/35 bg-yellow-500/15 px-2 py-0.5 text-[10px] font-semibold text-yellow-800 dark:text-yellow-300">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Differs
                        </span>
                      )}
                    </div>
                    {group.condition_warning && (
                      <p className="mt-2 rounded-lg bg-yellow-500/10 px-2.5 py-1.5 text-[11px] text-yellow-900 dark:text-yellow-200">
                        {group.condition_warning}
                      </p>
                    )}
                    <ul className="mt-2.5 space-y-1.5 border-t border-hairline pt-2.5 text-xs">
                      {group.entries.map((entry) => (
                        <li key={entry.doc_id} className="flex flex-col gap-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink truncate">{entry.scheme_title}</span>
                            <span className="shrink-0 capitalize text-[10px] font-medium text-ink-muted">
                              {entry.requirement_level.replace("_", " ")}
                            </span>
                          </div>
                          {entry.validity_or_format && (
                            <span className="text-[11px] text-[#2563EB] dark:text-blue-300">
                              Condition: {entry.validity_or_format}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 6. SMART PROGRESS TRACKER & HEADER */}
          <section className="rounded-2xl border border-hairline bg-surface p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-5">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      activeChecklist.is_state_scheme
                        ? "bg-amber-500/12 text-amber-800 dark:text-amber-300"
                        : "bg-[#102A43]/10 text-[#102A43] dark:bg-blue-500/15 dark:text-blue-300"
                    }`}
                  >
                    {activeChecklist.is_state_scheme
                      ? `State Scheme · ${activeChecklist.state}`
                      : "Central Government Scheme"}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {activeChecklist.ministry}
                  </span>
                  <span className="text-xs text-ink-muted">
                    · {(() => {
                      const d = formatVerifiedDate(activeChecklist.checked_at, lang);
                      return d
                        ? t(lang, "checklist.checked_date", { date: d })
                        : t(lang, "checklist.verification_pending");
                    })()}
                  </span>
                </div>
                <h2 className="mt-2 font-display text-xl font-bold text-ink sm:text-2xl">
                  {activeChecklist.scheme_title}
                </h2>
                {activeChecklist.profile_used && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-[#059669] dark:text-emerald-300">
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Personalized using your consented profile (no sensitive document numbers used)
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => openAiAssistant()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                  Ask AI About Documents
                </button>
                <button
                  type="button"
                  onClick={() => setSelectorOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink hover:border-hairline-strong cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Change / Compare Schemes
                </button>
              </div>
            </div>

            {/* Progress Metrics Grid */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "Total Documents", value: activeStats.total, color: "text-[#102A43] dark:text-white", filter: "all" as const },
                { label: "Available", value: activeStats.available, color: "text-[#059669]", filter: "available" as const },
                { label: "Pending", value: activeStats.pending, color: "text-amber-600 dark:text-amber-400", filter: "pending" as const },
                { label: "Not Applicable", value: activeStats.na, color: "text-slate-500 dark:text-slate-400", filter: "not_applicable" as const },
                { label: "Needs Verification", value: activeStats.verify, color: "text-yellow-700 dark:text-yellow-400", filter: "needs_verification" as const },
                { label: "Progress", value: `${activeStats.progress}%`, color: "text-[#2563EB] dark:text-blue-400", filter: "all" as const },
              ].map((stat) => (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => setStatusFilter(stat.filter)}
                  className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    statusFilter === stat.filter && stat.filter !== "all"
                      ? "border-[#2563EB] bg-blue-500/5"
                      : "border-hairline bg-surface-muted/40 hover:border-hairline-strong"
                  }`}
                >
                  <p className={`font-display text-2xl font-bold tabular-nums ${stat.color}`}>
                    {stat.value}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-ink-muted">{stat.label}</p>
                </button>
              ))}
            </div>

            {/* Animated Progress Bar */}
            <div className="mt-4">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">
                  Overall Preparation Progress
                </span>
                <span className="text-ink-muted tabular-nums">
                  {activeStats.listIncomplete
                    ? t(lang, "checklist.incomplete_summary", {
                        ready: String(activeStats.available),
                        total: String(activeStats.denominator),
                      })
                    : t(lang, "checklist.complete_summary", {
                        ready: String(activeStats.available),
                        total: String(activeStats.denominator),
                      })}
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={`h-full rounded-full transition-all duration-500 ease-out ${
                    activeStats.listIncomplete
                      ? "bg-gradient-to-r from-[#2563EB] to-amber-500"
                      : "bg-gradient-to-r from-[#2563EB] to-[#059669]"
                  }`}
                  style={{ width: `${activeStats.progress}%` }}
                />
              </div>
              {activeStats.listIncomplete && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-semibold">{t(lang, "checklist.incomplete_warning_title")}</p>
                    <p>{t(lang, "checklist.incomplete_warning_body")}</p>
                    {activeChecklist.extraction_warnings && activeChecklist.extraction_warnings.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] opacity-90">
                        {activeChecklist.extraction_warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 10. Action Toolbar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4 no-print">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingSlug === activeChecklist.scheme_slug}
                  onClick={() => void handleSaveChecklist(activeChecklist)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {savingSlug === activeChecklist.scheme_slug ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Save Checklist
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exportSmartChecklistsToPdf({
                      checklists,
                      statusesBySlug,
                      commonDocuments,
                      activeSlug: activeChecklist.scheme_slug,
                      exportAll: checklists.length > 1,
                    });
                    flashToast("PDF checklist downloaded.");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-[#2563EB] hover:text-[#2563EB] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download as PDF
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-hairline-strong cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  {lang === "hi" ? "चेकलिस्ट प्रिंट करें" : lang === "bn" ? "চেকলিস্ট প্রিন্ট করুন" : "Print Checklist"}
                </button>

                {confirmResetSlug === activeChecklist.scheme_slug ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs">
                    <span className="font-semibold text-red-700 dark:text-red-300">
                      {lang === "hi" ? "सभी रीसेट करें?" : lang === "bn" ? "সব রিসেট করবেন?" : "Reset all?"}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleResetChecklist(activeChecklist)}
                      className="rounded bg-red-600 px-2 py-0.5 font-semibold text-white cursor-pointer"
                    >
                      {lang === "hi" ? "हाँ" : lang === "bn" ? "হ্যাঁ" : "Yes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetSlug(null)}
                      className="font-medium text-ink-secondary cursor-pointer"
                    >
                      {lang === "hi" ? "रद्द करें" : lang === "bn" ? "বাতিল" : "Cancel"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetSlug(activeChecklist.scheme_slug)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset Checklist
                  </button>
                )}
              </div>

              {statusFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  Show all documents ({activeStats.total})
                </button>
              )}
            </div>
          </section>

          {/* Privacy note */}
          <div className="flex items-start gap-2.5 rounded-xl border border-hairline bg-surface-muted/50 px-4 py-3 text-xs text-ink-secondary no-print">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
            <p>
              Privacy first: This checklist never asks you to upload Aadhaar cards or store sensitive document numbers.
              Click any document card to view its verified guidance, issuing office, and official source link.
            </p>
          </div>

          {/* 4. INTERACTIVE DOCUMENT CHECKLIST CARDS */}
          <section className="grid gap-4 md:grid-cols-2">
            {filteredDocuments.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-dashed border-hairline-strong p-8 text-center text-sm text-ink-secondary">
                No documents match this status filter.
              </div>
            ) : (
              filteredDocuments.map((doc) => {
                const status: DocumentStatus = activeStatuses[doc.id] || doc.status;
                const reqBadge = REQ_BADGE_MAP[doc.requirement_level] || REQ_BADGE_MAP.mandatory;
                const borderAccent =
                  status === "available"
                    ? "border-l-4 border-l-[#059669]"
                    : status === "pending"
                      ? "border-l-4 border-l-[#F59E0B]"
                      : status === "needs_verification"
                        ? "border-l-4 border-l-yellow-500"
                        : "border-l-4 border-l-slate-400";

                return (
                  <article
                    key={doc.id}
                    className={`flex flex-col justify-between rounded-2xl border border-hairline bg-surface p-5 shadow-xs transition-all hover:shadow-sm ${borderAccent}`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setModalDoc({ doc, mode: "info" })}
                          className="group flex flex-1 items-start gap-3 text-left cursor-pointer"
                        >
                          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-[#102A43] transition-colors group-hover:bg-[#2563EB]/10 group-hover:text-[#2563EB] dark:text-blue-300">
                            <DocumentIcon icon={doc.icon} className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-display text-sm font-bold leading-snug text-ink group-hover:text-[#2563EB]">
                              {doc.name}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                              {doc.short_explanation}
                            </p>
                          </div>
                        </button>
                      </div>

                      {/* Metadata badges */}
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${reqBadge.className}`}>
                          {reqBadge.label}
                        </span>
                        {doc.document_category === "contact_info" && (
                          <span className="inline-flex items-center rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                            {t(lang, "checklist.contact_info_badge")}
                          </span>
                        )}
                        {doc.application_stage && (
                          <span className="inline-flex items-center rounded-md border border-slate-500/20 bg-slate-500/10 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                            {doc.application_stage === "fresh"
                              ? t(lang, "checklist.stage_fresh")
                              : doc.application_stage === "renewal"
                                ? t(lang, "checklist.stage_renewal")
                                : doc.application_stage === "post_approval"
                                  ? t(lang, "checklist.stage_post_approval")
                                  : t(lang, "checklist.stage_both")}
                          </span>
                        )}
                        {doc.profile_matched && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/20 bg-blue-500/8 px-2 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:text-blue-300">
                            <UserCheck className="h-3 w-3" aria-hidden="true" />
                            Profile note
                          </span>
                        )}
                        {doc.in_vault && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-[#059669] dark:text-emerald-300">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            In Vault
                          </span>
                        )}
                        {doc.validity_or_format && (
                          <span className="inline-flex items-center rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-secondary">
                            {doc.validity_or_format}
                          </span>
                        )}
                      </div>

                      <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
                        <span className="font-semibold text-ink-secondary">Why required:</span>{" "}
                        {doc.why_required}
                      </p>
                    </div>

                    {/* Status Controls & Missing Doc Help */}
                    <div className="mt-4 space-y-2.5 border-t border-hairline pt-3.5 no-print">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            {
                              id: "available" as const,
                              label: "Available",
                              icon: CheckCircle2,
                              activeClass: "bg-[#059669] text-white border-[#059669]",
                            },
                            {
                              id: "pending" as const,
                              label: "Pending",
                              icon: Clock,
                              activeClass: "bg-[#F59E0B] text-white border-[#F59E0B]",
                            },
                            {
                              id: "not_applicable" as const,
                              label: "Not Applicable",
                              icon: MinusCircle,
                              activeClass: "bg-slate-600 text-white border-slate-600",
                            },
                          ] as const
                        ).map((opt) => {
                          const Icon = opt.icon;
                          const isSelected = status === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleUpdateStatus(activeChecklist.scheme_slug, doc.id, opt.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? opt.activeClass
                                  : "border-hairline bg-surface-muted/60 text-ink-secondary hover:border-hairline-strong hover:text-ink"
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                              {opt.label}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => setModalDoc({ doc, mode: "info" })}
                          className="ml-auto text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          Details
                        </button>
                      </div>

                      {/* 8. Missing Document Assistance */}
                      {status === "pending" && (
                        <button
                          type="button"
                          onClick={() => setModalDoc({ doc, mode: "howto" })}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
                        >
                          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          How can I get this document?
                        </button>
                      )}
                    </div>

                    {/* Print-only status line */}
                    <p className="mt-2 hidden text-xs font-bold uppercase print:block">
                      Status: {status.replace("_", " ")}
                    </p>
                  </article>
                );
              })
            )}
          </section>

          {/* 12. FINAL APPLICATION GUIDANCE ("Ready to Apply?") */}
          <section className="rounded-2xl border border-hairline bg-[#102A43] p-6 text-white shadow-md sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[#F59E0B]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(lang, "checklist.final_check")}
                </span>
                <h2 className="mt-3 font-display text-2xl font-bold">{t(lang, "checklist.ready_title")}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                  {t(lang, "checklist.ready_desc")}
                </p>

                <div className="mt-5 grid grid-cols-3 gap-3 max-w-md">
                  <div className="rounded-xl bg-white/10 p-3">
                    <p className="font-display text-xl font-bold tabular-nums">{activeStats.mandatoryTotal}</p>
                    <p className="text-[11px] text-slate-300">{t(lang, "checklist.stat_required")}</p>
                  </div>
                  <div className="rounded-xl bg-[#059669]/25 p-3">
                    <p className="font-display text-xl font-bold tabular-nums text-emerald-300">
                      {activeStats.available}
                    </p>
                    <p className="text-[11px] text-slate-200">{t(lang, "checklist.stat_available")}</p>
                  </div>
                  <div className="rounded-xl bg-[#F59E0B]/20 p-3">
                    <p className="font-display text-xl font-bold tabular-nums text-amber-300">
                      {activeStats.pending}
                    </p>
                    <p className="text-[11px] text-slate-200">{t(lang, "checklist.stat_pending")}</p>
                  </div>
                </div>

                {(activeStats.verify > 0 || activeStats.pending > 0) && (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/15 p-3 text-xs text-amber-100">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                    <p>
                      {activeStats.pending > 0 && `${t(lang, "checklist.pending_warning", { count: activeStats.pending })} `}
                      {activeStats.verify > 0 && `${t(lang, "checklist.verify_warning", { count: activeStats.verify })} `}
                      {t(lang, "checklist.confirm_warning")}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2.5 sm:items-end">
                {isSafeExternalHref(activeChecklist.apply_url || activeChecklist.source_url) && (
                  <a
                    href={activeChecklist.apply_url || activeChecklist.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#059669] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-600"
                  >
                    {getSchemeLinkLabel(activeChecklist.apply_url || activeChecklist.source_url, lang)}
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </a>
                )}
                {isSafeExternalHref(activeChecklist.source_url) && (
                  <a
                    href={activeChecklist.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-200 underline underline-offset-2 hover:text-white"
                  >
                    {(() => {
                      const d = formatVerifiedDate(activeChecklist.checked_at, lang);
                      return d
                        ? t(lang, "checklist.view_source", { date: d })
                        : getSchemeLinkLabel(activeChecklist.source_url, lang);
                    })()}
                  </a>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Expanded Document Information & Missing-Doc Guidance Modal */}
      {modalDoc && activeChecklist && (
        <DocumentInfoModal
          doc={modalDoc.doc}
          schemeTitle={activeChecklist.scheme_title}
          currentStatus={activeStatuses[modalDoc.doc.id] || modalDoc.doc.status}
          mode={modalDoc.mode}
          onClose={() => setModalDoc(null)}
          onStatusChange={(nextStatus) =>
            handleUpdateStatus(activeChecklist.scheme_slug, modalDoc.doc.id, nextStatus)
          }
          onAskAi={(q) => openAiAssistant(q, modalDoc.doc.name)}
        />
      )}

      {/* Smart AI Document Assistant Drawer */}
      {activeChecklist && (
        <DocumentAiDrawer
          open={aiOpen}
          onClose={() => {
            setAiOpen(false);
            setAiInitialQuestion(undefined);
          }}
          checklist={activeChecklist}
          statuses={activeStatuses}
          lang={lang}
          useProfile={Boolean(user && useProfile)}
          initialQuestion={aiInitialQuestion}
          focusDocName={aiFocusDoc}
        />
      )}
    </div>
  );
}
