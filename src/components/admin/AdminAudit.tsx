import { RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import { formatDateTime, SectionHeader } from "./adminShared";

interface AuditRow {
  id: string;
  actor_email: string;
  action: string;
  target: string;
  module?: string;
  previous_value?: string;
  updated_value?: string;
  status?: string;
  created_at: string;
}

export function AdminAudit({
  onToast,
}: {
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const [q, setQ] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ module: moduleFilter });
      if (q.trim()) params.set("q", q.trim());
      const res = await apiFetch<{ audit: AuditRow[]; total: number }>(`/api/admin/audit?${params.toString()}`);
      setRows(res.audit || []);
      setTotal(res.total || 0);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load audit log.");
    }
  }, [q, moduleFilter, onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Activity & Audit Log"
        subtitle={`Traceable history of administrative actions (${total.toLocaleString()} entries).`}
        actions={
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search action, target, or admin email..." className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-xs" />
        </div>
        <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
          <option value="all">All Modules</option>
          <option value="schemes">Schemes</option>
          <option value="cms">CMS & Announcements</option>
          <option value="video">Video</option>
          <option value="ai">AI</option>
          <option value="integrations">Integrations</option>
          <option value="eligibility">Eligibility</option>
          <option value="checklist">Checklist</option>
          <option value="comparator">Comparator</option>
          <option value="users">Users</option>
          <option value="settings">Settings</option>
          <option value="backup">Backups</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">Changes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No audit records match your filter.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-500">{formatDateTime(r.created_at)}</td>
                  <td className="px-4 py-2.5 text-slate-700">{r.actor_email}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[#102A43]">{r.action}</td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-slate-600">{r.target}</td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-[11px] text-slate-500">{r.updated_value || r.previous_value || "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
