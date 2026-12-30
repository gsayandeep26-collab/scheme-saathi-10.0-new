import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { ContactMessageItem, SchemeReview, User } from "../../types";
import { formatDateTime, hasRole, SectionHeader } from "./adminShared";

import { isSafeExternalHref } from "../TrustBadge";

interface ReportItem {
  id: string;
  scheme_slug: string;
  scheme_title?: string;
  report_type?: string;
  reported_url?: string;
  reason: string;
  details: string;
  status: string;
  created_at: string;
  resolution_note?: string;
}

const REPORT_TYPE_LABELS: Record<string, string> = {
  incorrect_eligibility: "Incorrect Eligibility",
  outdated_info: "Outdated Info",
  broken_link: "Broken Link",
  incorrect_benefit: "Incorrect Benefit",
  translation: "Translation",
  other: "Other",
};

export function AdminModeration({
  user,
  onToast,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const canEdit = hasRole(user, "scheme_manager", "content_manager");
  const [tab, setTab] = useState<"reports" | "reviews" | "messages">("reports");
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [reviews, setReviews] = useState<SchemeReview[]>([]);
  const [messages, setMessages] = useState<ContactMessageItem[]>([]);

  const load = useCallback(async () => {
    try {
      const [rp, rv, ms] = await Promise.all([
        apiFetch<{ reports: ReportItem[] }>("/api/admin/reports"),
        apiFetch<{ reviews: SchemeReview[] }>("/api/admin/reviews"),
        apiFetch<{ messages: ContactMessageItem[] }>("/api/admin/contact"),
      ]);
      setReports(rp.reports || []);
      setReviews(rv.reviews || []);
      setMessages(ms.messages || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load moderation queue.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const setReportStatus = async (id: string, status: "open" | "resolved" | "dismissed") => {
    try {
      await apiFetch(`/api/admin/reports/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onToast("success", `Report marked ${status}.`);
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to update report.");
    }
  };

  const setReviewStatus = async (id: string, status: "approved" | "rejected") => {
    try {
      await apiFetch(`/api/admin/reviews/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onToast("success", `Review ${status}.`);
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to update review.");
    }
  };

  const setMessageStatus = async (id: string, status: "new" | "replied" | "closed") => {
    try {
      await apiFetch(`/api/admin/contact/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onToast("success", `Message marked ${status}.`);
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to update message.");
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Reports, Reviews & Contact Inbox"
        subtitle="Review citizen issue reports, moderate scheme feedback, and respond to contact inquiries."
        actions={
          <div className="flex gap-2">
            <button type="button" onClick={() => setTab("reports")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${tab === "reports" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
              Reports ({reports.length})
            </button>
            <button type="button" onClick={() => setTab("reviews")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${tab === "reviews" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
              Reviews ({reviews.length})
            </button>
            <button type="button" onClick={() => setTab("messages")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${tab === "messages" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
              Contact Inbox ({messages.length})
            </button>
          </div>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        {tab === "reports" ? (
          reports.length === 0 ? (
            <p className="text-xs text-slate-500">No scheme issue reports yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {reports.map((r) => (
                <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.report_type && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          {REPORT_TYPE_LABELS[r.report_type] || r.report_type}
                        </span>
                      )}
                      <p className="font-semibold text-[#102A43]">
                        {r.scheme_title || r.reason}{" "}
                        <span className="font-mono font-normal text-slate-400">({r.scheme_slug})</span>
                      </p>
                    </div>
                    <p className="mt-1 text-slate-600">{r.details}</p>
                    {isSafeExternalHref(r.reported_url) && (
                      <a
                        href={r.reported_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-block text-[11px] text-[#2563EB] hover:underline break-all"
                      >
                        Reported URL: {r.reported_url}
                      </a>
                    )}
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatDateTime(r.created_at)} · Status: <strong className="capitalize">{r.status}</strong>
                    </p>
                  </div>
                  {canEdit ? (
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => void setReportStatus(r.id, "resolved")} className="rounded bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">Resolve</button>
                      <button type="button" onClick={() => void setReportStatus(r.id, "dismissed")} className="rounded bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">Dismiss</button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )
        ) : null}

        {tab === "reviews" ? (
          reviews.length === 0 ? (
            <p className="text-xs text-slate-500">No citizen reviews yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {reviews.map((rv) => (
                <div key={rv.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#102A43]">{rv.author_name} · {rv.rating}/5 <span className="font-mono text-slate-400">({rv.scheme_slug})</span></p>
                    <p className="mt-1 text-slate-600">{rv.comment}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(rv.created_at)} · Status: {rv.status}</p>
                  </div>
                  {canEdit ? (
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => void setReviewStatus(rv.id, "approved")} className="rounded bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">Approve</button>
                      <button type="button" onClick={() => void setReviewStatus(rv.id, "rejected")} className="rounded bg-red-50 px-2.5 py-1 font-semibold text-red-700">Reject</button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )
        ) : null}

        {tab === "messages" ? (
          messages.length === 0 ? (
            <p className="text-xs text-slate-500">No contact messages received yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {messages.map((m) => (
                <div key={m.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#102A43]">{m.name} ({m.email}) — {m.topic}</p>
                    <p className="mt-1 text-slate-600">{m.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(m.created_at)} · Status: {m.status}</p>
                  </div>
                  {canEdit ? (
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => void setMessageStatus(m.id, "replied")} className="rounded bg-blue-50 px-2.5 py-1 font-semibold text-[#2563EB]">Mark Replied</button>
                      <button type="button" onClick={() => void setMessageStatus(m.id, "closed")} className="rounded bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">Close</button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
