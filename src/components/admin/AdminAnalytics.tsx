import { RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { User } from "../../types";
import { formatDateTime, hasRole, SectionHeader } from "./adminShared";

interface AnalyticsData {
  totals: {
    searches: number;
    eligibility_checks: number;
    checklists: number;
    comparisons: number;
    ai_queries: number;
    errors: number;
  };
  top_schemes: { slug: string; title: string; category: string; views: number }[];
  top_categories: { category: string; count: number }[];
  feature_usage: { feature: string; count: number }[];
  language_prefs: Record<string, number>;
  top_questions: { query: string; count: number; last_at: string }[];
  recent_errors: { id: string; source: string; message: string; at: string }[];
}

function BarList({ items, color = "bg-[#2563EB]" }: { items: { label: string; value: number }[]; color?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.length === 0) return <p className="text-xs text-slate-400">No data recorded yet.</p>;
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.label} className="space-y-1 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium text-slate-700">{item.label}</span>
            <span className="shrink-0 font-semibold text-[#102A43] tabular-nums">{item.value.toLocaleString()}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(4, Math.round((item.value / max) * 100))}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminAnalytics({
  user,
  onToast,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const isSuperAdmin = hasRole(user);
  const [data, setData] = useState<AnalyticsData | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<AnalyticsData>("/api/admin/analytics");
      setData(res);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load analytics.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const clearErrors = async () => {
    try {
      await apiFetch("/api/admin/analytics/clear-errors", { method: "POST" });
      onToast("success", "Error log cleared.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to clear error log.");
    }
  };

  if (!data) {
    return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Analytics & Reports"
        subtitle="Real-time citizen usage insights recorded by the live SchemeSaathi backend."
        actions={
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {[
          ["Searches", data.totals.searches],
          ["Eligibility Checks", data.totals.eligibility_checks],
          ["Checklists", data.totals.checklists],
          ["Comparisons", data.totals.comparisons],
          ["AI Queries", data.totals.ai_queries],
          ["Errors", data.totals.errors],
        ].map(([label, val]) => (
          <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-[#102A43] tabular-nums">{Number(val).toLocaleString()}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-[#102A43]">Top Viewed Schemes</h3>
          <BarList items={data.top_schemes.map((s) => ({ label: s.title, value: s.views }))} />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-[#102A43]">Feature Usage</h3>
          <BarList items={data.feature_usage.map((f) => ({ label: f.feature, value: f.count }))} color="bg-[#102A43]" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-[#102A43]">Top Searched Categories</h3>
          <BarList items={data.top_categories.map((c) => ({ label: c.category, value: c.count }))} color="bg-emerald-600" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-[#102A43]">Language Preferences</h3>
          <BarList
            items={Object.entries(data.language_prefs || {}).map(([lang, count]) => ({
              label: lang === "hi" ? "Hindi" : lang === "bn" ? "Bengali" : "English",
              value: count,
            }))}
            color="bg-[#F59E0B]"
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-[#102A43]">Frequent Citizen Questions</h3>
          {data.top_questions.length === 0 ? (
            <p className="text-xs text-slate-400">No questions logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.top_questions.map((q, i) => (
                <div key={i} className="flex items-center justify-between gap-3 py-2">
                  <span className="truncate text-slate-700">{q.query}</span>
                  <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 font-semibold text-[#102A43]">{q.count}×</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#102A43]">Error Log</h3>
            {isSuperAdmin && data.recent_errors.length > 0 ? (
              <button type="button" onClick={() => void clearErrors()} className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
                <Trash2 className="h-3 w-3" /> Clear
              </button>
            ) : null}
          </div>
          {data.recent_errors.length === 0 ? (
            <p className="text-xs text-emerald-700">No errors recorded.</p>
          ) : (
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto text-xs">
              {data.recent_errors.map((err) => (
                <div key={err.id} className="py-2">
                  <p className="font-semibold text-red-700">{err.source}</p>
                  <p className="text-slate-600">{err.message}</p>
                  <p className="text-[10px] text-slate-400">{formatDateTime(err.at)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
