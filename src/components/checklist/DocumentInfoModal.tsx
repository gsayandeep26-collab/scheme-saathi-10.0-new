import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Info,
  ListChecks,
  MapPin,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { DocumentStatus, SmartChecklistDocument } from "../../types";
import { DocumentIcon } from "./DocumentIcon";

interface DocumentInfoModalProps {
  doc: SmartChecklistDocument;
  schemeTitle: string;
  currentStatus: DocumentStatus;
  mode: "info" | "howto";
  onClose: () => void;
  onStatusChange: (status: DocumentStatus) => void;
  onAskAi: (question: string) => void;
}

const REQ_BADGE: Record<string, { label: string; className: string }> = {
  mandatory: {
    label: "Mandatory",
    className: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20",
  },
  optional: {
    label: "Optional",
    className: "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20",
  },
  conditional: {
    label: "Conditional",
    className: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25",
  },
  needs_verification: {
    label: "Needs Verification",
    className: "bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-500/30",
  },
};

export function DocumentInfoModal({
  doc,
  schemeTitle,
  currentStatus,
  mode,
  onClose,
  onStatusChange,
  onAskAi,
}: DocumentInfoModalProps) {
  const badge = REQ_BADGE[doc.requirement_level] || REQ_BADGE.mandatory;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#071124]/60 p-4 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-hairline bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar accent */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-hairline bg-[#102A43] px-6 py-5 text-white">
          <div className="flex items-start gap-3.5">
            <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#F59E0B]">
              <DocumentIcon icon={doc.icon} className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                {mode === "howto" ? "How to Obtain This Document" : "Document Information & Guidance"}
              </p>
              <h2 id="doc-modal-title" className="mt-0.5 font-display text-lg font-bold leading-snug text-white">
                {doc.name}
              </h2>
              <p className="mt-1 text-xs text-slate-300 line-clamp-1">{schemeTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close document guidance"
            className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Badges & Quick Status Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface-muted/60 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
                {badge.label}
              </span>
              {doc.is_verified_metadata ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Standard Govt Guidance
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-yellow-500/30 bg-yellow-500/12 px-2.5 py-1 text-xs font-medium text-yellow-800 dark:text-yellow-300">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  State-specific / Verify locally
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "available", label: "Available", active: "bg-[#059669] text-white" },
                  { id: "pending", label: "Pending", active: "bg-[#F59E0B] text-white" },
                  { id: "not_applicable", label: "N/A", active: "bg-slate-600 text-white" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onStatusChange(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    currentStatus === opt.id
                      ? opt.active
                      : "border border-hairline bg-surface text-ink-secondary hover:bg-surface-muted"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Official exact text quote */}
          <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#2563EB] dark:text-blue-400">
              <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              Official Scheme Requirement Entry
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink">{doc.official_requirement_text}</p>
            {doc.validity_or_format && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary border border-hairline">
                <Info className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                Validity / Format: {doc.validity_or_format}
              </p>
            )}
          </div>

          {/* Core explanation sections */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <Info className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                What is this document?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{doc.short_explanation}</p>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
                Why might the scheme require it?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{doc.why_required}</p>
            </div>
          </div>

          {/* Issuing authority & Where to obtain */}
          <div className="space-y-3 rounded-xl border border-hairline bg-surface p-4">
            <div className="flex items-start gap-2.5">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#102A43] dark:text-blue-400" aria-hidden="true" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">Who issues this document?</h3>
                <p className="mt-1 text-sm text-ink">{doc.issuing_authority}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 border-t border-hairline pt-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" aria-hidden="true" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">Where can you obtain it?</h3>
                <p className="mt-1 text-sm text-ink">{doc.where_to_obtain}</p>
              </div>
            </div>
            <div className="border-t border-hairline pt-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">Application Procedure</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{doc.application_procedure}</p>
            </div>
          </div>

          {/* Prerequisites */}
          {doc.prerequisites.length > 0 && (
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <ListChecks className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                Known Prerequisites
              </h3>
              <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary">
                {doc.prerequisites.map((pre, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB]" />
                    <span>{pre}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Preparation tips */}
          {doc.preparation_tips.length > 0 && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                Important Preparation Instructions
              </h3>
              <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary">
                {doc.preparation_tips.map((tip, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!doc.is_verified_metadata && (
            <div className="flex items-start gap-2.5 rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3.5 text-xs text-yellow-900 dark:text-yellow-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                Issuing offices, formats, and validity rules for this document vary by State/UT or scheme notification.
                Always confirm final requirements on the official government source before paying fees or submitting an application.
              </p>
            </div>
          )}

          {/* Action links */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {doc.doc_official_url && (
                <a
                  href={doc.doc_official_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                >
                  {doc.doc_official_label || "Official Document Portal"}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              {doc.official_source_url && doc.official_source_url !== doc.doc_official_url && (
                <a
                  href={doc.official_source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink hover:border-hairline-strong"
                >
                  {doc.official_source_label}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onAskAi(
                  mode === "howto"
                    ? `Where and how can I get ${doc.name} for ${schemeTitle}?`
                    : `Why do I need ${doc.name} for ${schemeTitle}, and what format or precautions should I follow?`
                );
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#102A43]/20 bg-[#102A43]/5 px-3.5 py-2 text-xs font-semibold text-[#102A43] transition-colors hover:bg-[#102A43]/10 dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-300 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
              Ask AI About This Document
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
