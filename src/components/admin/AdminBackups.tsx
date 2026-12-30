import { Download, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, getAuthHeaders } from "../../api";
import type { User } from "../../types";
import {
  ConfirmDialog,
  formatBytes,
  formatDateTime,
  hasRole,
  SectionHeader,
} from "./adminShared";

interface BackupRecord {
  id: string;
  kind: string;
  filename: string;
  size_bytes: number;
  summary: string;
  created_by: string;
  created_at: string;
}

export function AdminBackups({
  user,
  onToast,
  onCatalogChanged,
  onSiteChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onCatalogChanged: () => void;
  onSiteChanged: () => void;
}) {
  const isSuperAdmin = hasRole(user);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [creating, setCreating] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ backups: BackupRecord[] }>("/api/admin/backups");
      setBackups(res.backups || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load backups.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const downloadWithAuth = async (url: string, fallbackName: string) => {
    try {
      const res = await fetch(url, { credentials: "include", headers: getAuthHeaders() });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      onToast("success", `Downloaded ${fallbackName}`);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Download failed.");
    }
  };

  const createSnapshot = async () => {
    setCreating(true);
    try {
      await apiFetch("/api/admin/backups/create", { method: "POST" });
      onToast("success", "Full secret-free snapshot created.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to create snapshot.");
    } finally {
      setCreating(false);
    }
  };

  const restoreSnapshot = async () => {
    if (!restoreTarget) return;
    const id = restoreTarget.id;
    setRestoreTarget(null);
    try {
      await apiFetch(`/api/admin/backups/${encodeURIComponent(id)}/restore`, { method: "POST" });
      onToast("success", "Snapshot restored. Live site and scheme catalog refreshed.");
      onCatalogChanged();
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Restore failed.");
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Security & Backup Management"
        subtitle="Create restore points and download secret-free JSON exports. API keys and passwords are never included in backups."
        actions={
          isSuperAdmin ? (
            <button
              type="button"
              disabled={creating}
              onClick={() => void createSnapshot()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> {creating ? "Creating..." : "Create Snapshot"}
            </button>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { kind: "schemes", title: "Export Schemes JSON", desc: "Complete unified catalog (base + custom + overrides)." },
          { kind: "cms", title: "Export CMS Content", desc: "Homepage text, FAQs, banners, policies & announcements." },
          { kind: "config", title: "Export Config (Secret-free)", desc: "Settings, comparator rules, KB notes & AI config (no keys)." },
        ].map((exp) => (
          <div key={exp.kind} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <h3 className="text-sm font-bold text-[#102A43]">{exp.title}</h3>
              <p className="mt-1 text-xs text-slate-500">{exp.desc}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                void downloadWithAuth(
                  `/api/admin/export/${exp.kind}`,
                  `schemesaathi-${exp.kind}-${new Date().toISOString().slice(0, 10)}.json`
                )
              }
              className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#102A43] hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" /> Download JSON
            </button>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[#102A43]">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Snapshot History ({backups.length})
        </div>
        {backups.length === 0 ? (
          <p className="text-xs text-slate-500">No snapshots created yet. Click "Create Snapshot" to save a restore point.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {backups.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <p className="font-mono font-semibold text-[#102A43]">{b.filename}</p>
                  <p className="text-slate-500">
                    {b.summary} · {formatBytes(b.size_bytes)} · by {b.created_by} · {formatDateTime(b.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadWithAuth(`/api/admin/backups/${encodeURIComponent(b.id)}/download`, b.filename)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" /> Download
                  </button>
                  {isSuperAdmin ? (
                    <button
                      type="button"
                      onClick={() => setRestoreTarget(b)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      <RotateCcw className="h-3 w-3" /> Restore
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title="Restore Backup Snapshot"
        message={
          restoreTarget
            ? `Restore platform schemes, overrides, CMS content, knowledge base, and settings from ${restoreTarget.filename}? Current API credentials remain untouched.`
            : ""
        }
        confirmLabel="Restore Snapshot"
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => void restoreSnapshot()}
      />
    </div>
  );
}
