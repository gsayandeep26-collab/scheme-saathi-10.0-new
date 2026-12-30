import { Archive, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { DocumentRequirementLevel, User } from "../../types";
import { formatDateTime, hasRole, SectionHeader } from "./adminShared";

interface DocOverride {
  id: string;
  scheme_slug: string;
  name: string;
  description: string;
  requirement_level: DocumentRequirementLevel;
  issuing_authority: string;
  preparation_instructions: string;
  official_url?: string;
  validity_or_format?: string;
  archived: boolean;
  updated_at: string;
  updated_by: string;
}

interface DocHistory {
  id: string;
  scheme_slug: string;
  doc_name: string;
  action: string;
  admin_email: string;
  summary: string;
  created_at: string;
}

export function AdminDocuments({
  user,
  onToast,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const canEdit = hasRole(user, "scheme_manager");
  const [docs, setDocs] = useState<DocOverride[]>([]);
  const [history, setHistory] = useState<DocHistory[]>([]);
  const [filterSlug, setFilterSlug] = useState("");
  const [form, setForm] = useState({
    scheme_slug: "",
    name: "",
    requirement_level: "mandatory" as DocumentRequirementLevel,
    issuing_authority: "",
    validity_or_format: "",
    preparation_instructions: "",
    official_url: "",
    description: "",
  });

  const load = useCallback(async () => {
    try {
      const q = filterSlug.trim() ? `?slug=${encodeURIComponent(filterSlug.trim())}` : "";
      const res = await apiFetch<{ documents: DocOverride[]; history: DocHistory[] }>(`/api/admin/documents${q}`);
      setDocs(res.documents || []);
      setHistory(res.history || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load document overrides.");
    }
  }, [filterSlug, onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const addDoc = async () => {
    if (!form.scheme_slug.trim() || !form.name.trim()) {
      onToast("error", "Scheme slug and document name are required.");
      return;
    }
    try {
      await apiFetch("/api/admin/documents", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setForm({
        scheme_slug: form.scheme_slug,
        name: "",
        requirement_level: "mandatory",
        issuing_authority: "",
        validity_or_format: "",
        preparation_instructions: "",
        official_url: "",
        description: "",
      });
      onToast("success", "Document requirement override added to live Smart Checklist.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to add document requirement.");
    }
  };

  const toggleArchive = async (doc: DocOverride) => {
    try {
      await apiFetch(`/api/admin/documents/${encodeURIComponent(doc.id)}`, {
        method: "PUT",
        body: JSON.stringify({ archived: !doc.archived }),
      });
      onToast("success", doc.archived ? "Document restored." : "Document archived.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to update document.");
    }
  };

  const removeDoc = async (id: string) => {
    try {
      await apiFetch(`/api/admin/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
      onToast("info", "Document override deleted.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to delete document.");
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Document Checklist Management"
        subtitle="Add, update, or archive scheme-specific document requirements. Overrides automatically merge into the live Smart Checklist."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-[#102A43]">Add Document Requirement</h3>
          <input value={form.scheme_slug} onChange={(e) => setForm({ ...form, scheme_slug: e.target.value })} placeholder="Target scheme slug (e.g. pm-kisan)" className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs" />
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Document name *" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select value={form.requirement_level} onChange={(e) => setForm({ ...form, requirement_level: e.target.value as DocumentRequirementLevel })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="mandatory">Mandatory</option>
            <option value="optional">Optional</option>
            <option value="conditional">Conditional</option>
            <option value="needs_verification">Needs Verification</option>
          </select>
          <input value={form.issuing_authority} onChange={(e) => setForm({ ...form, issuing_authority: e.target.value })} placeholder="Issuing authority" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input value={form.validity_or_format} onChange={(e) => setForm({ ...form, validity_or_format: e.target.value })} placeholder="Validity / format (e.g. PDF, <200KB)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input value={form.official_url} onChange={(e) => setForm({ ...form, official_url: e.target.value })} placeholder="Official link (https://...)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <textarea rows={2} value={form.preparation_instructions} onChange={(e) => setForm({ ...form, preparation_instructions: e.target.value })} placeholder="Preparation instructions" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => void addDoc()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Save Override
          </button>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#102A43]">Active Overrides ({docs.length})</h3>
              <input value={filterSlug} onChange={(e) => setFilterSlug(e.target.value)} placeholder="Filter by scheme slug..." className="w-56 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            </div>
            {docs.length === 0 ? (
              <p className="text-xs text-slate-500">No document requirement overrides configured yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {docs.map((doc) => (
                  <div key={doc.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#102A43]">
                        {doc.name}
                        <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] uppercase text-[#2563EB]">
                          {doc.requirement_level}
                        </span>
                        {doc.archived ? (
                          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-600">
                            archived
                          </span>
                        ) : null}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">{doc.scheme_slug} · {doc.issuing_authority}</p>
                      {doc.preparation_instructions ? <p className="mt-1 text-slate-600">{doc.preparation_instructions}</p> : null}
                    </div>
                    {canEdit ? (
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => void toggleArchive(doc)} className="rounded p-1.5 text-amber-600 hover:bg-amber-50" title={doc.archived ? "Restore" : "Archive"}>
                          {doc.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                        </button>
                        <button type="button" onClick={() => void removeDoc(doc.id)} className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-[#102A43]">Checklist Update History</h3>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">No history entries yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {history.slice(0, 12).map((h) => (
                  <div key={h.id} className="flex justify-between gap-2 py-2">
                    <span className="text-slate-700">
                      <strong className="uppercase text-[10px] text-slate-500 mr-1.5">{h.action}</strong>
                      {h.doc_name} ({h.scheme_slug}) — {h.summary}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400">{formatDateTime(h.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
