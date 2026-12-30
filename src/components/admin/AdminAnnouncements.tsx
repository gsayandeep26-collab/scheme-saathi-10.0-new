import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { SiteAnnouncement, User } from "../../types";
import { formatDateTime, hasRole, SectionHeader } from "./adminShared";

export function AdminAnnouncements({
  user,
  onToast,
  onSiteChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onSiteChanged: () => void;
}) {
  const canEdit = hasRole(user, "content_manager");
  const [items, setItems] = useState<SiteAnnouncement[]>([]);
  const [form, setForm] = useState({
    title: "",
    body: "",
    level: "info" as "info" | "important" | "maintenance",
    placement: "banner" as "banner" | "homepage" | "both",
    link_label: "",
    link_url: "",
    starts_at: "",
    expires_at: "",
    active: true,
  });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ announcements: SiteAnnouncement[] }>("/api/admin/announcements");
      setItems(res.announcements || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load announcements.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!form.title.trim() || !form.body.trim()) {
      onToast("error", "Title and message body are required.");
      return;
    }
    try {
      await apiFetch("/api/admin/announcements", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setForm({ title: "", body: "", level: "info", placement: "banner", link_label: "", link_url: "", starts_at: "", expires_at: "", active: true });
      onToast("success", "Announcement created.");
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to create announcement.");
    }
  };

  const toggleActive = async (item: SiteAnnouncement) => {
    try {
      await apiFetch(`/api/admin/announcements/${encodeURIComponent(item.id)}`, {
        method: "PUT",
        body: JSON.stringify({ active: !item.active }),
      });
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to toggle announcement.");
    }
  };

  const remove = async (id: string) => {
    try {
      await apiFetch(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: "DELETE" });
      onToast("info", "Announcement deleted.");
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to delete announcement.");
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Announcements & Notifications"
        subtitle="Publish scheduled top banners, important deadline notices, or maintenance alerts across the public site."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-[#102A43]">New Announcement</h3>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title *" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <textarea rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Message body *" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <div className="grid grid-cols-2 gap-2">
            <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as "info" | "important" | "maintenance" })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="info">Info</option>
              <option value="important">Important</option>
              <option value="maintenance">Maintenance</option>
            </select>
            <select value={form.placement} onChange={(e) => setForm({ ...form, placement: e.target.value as "banner" | "homepage" | "both" })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="banner">Top Banner</option>
              <option value="homepage">Homepage</option>
              <option value="both">Both</option>
            </select>
          </div>
          <input value={form.link_label} onChange={(e) => setForm({ ...form, link_label: e.target.value })} placeholder="Action link label (optional)" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
          <input value={form.link_url} onChange={(e) => setForm({ ...form, link_url: e.target.value })} placeholder="Action link URL (https://...)" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <label className="text-slate-600">
              Start date
              <input type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" />
            </label>
            <label className="text-slate-600">
              Expiry date
              <input type="datetime-local" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" />
            </label>
          </div>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => void create()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Publish Announcement
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold text-[#102A43]">Scheduled & Active Notices ({items.length})</h3>
          {items.length === 0 ? (
            <p className="text-xs text-slate-500">No announcements published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {items.map((item) => (
                <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#102A43]">{item.title}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${item.level === "maintenance" ? "bg-red-50 text-red-700" : item.level === "important" ? "bg-amber-50 text-amber-800" : "bg-blue-50 text-blue-700"}`}>
                        {item.level}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{item.placement}</span>
                    </div>
                    <p className="mt-1 text-slate-600">{item.body}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {item.starts_at ? `From ${formatDateTime(item.starts_at)}` : "Immediate"} ·{" "}
                      {item.expires_at ? `Until ${formatDateTime(item.expires_at)}` : "No expiry"}
                    </p>
                  </div>
                  {canEdit ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void toggleActive(item)}
                        className={`rounded px-2.5 py-1 text-[11px] font-semibold ${item.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                      >
                        {item.active ? "Active" : "Paused"}
                      </button>
                      <button type="button" onClick={() => void remove(item.id)} className="rounded p-1 text-red-600 hover:bg-red-50">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
