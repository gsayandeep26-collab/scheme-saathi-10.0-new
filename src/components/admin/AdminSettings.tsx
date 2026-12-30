import { Plus, Save, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { Lang, PublicSiteSettings, User } from "../../types";
import { hasRole, SectionHeader } from "./adminShared";

const SECTION_KEYS: (keyof PublicSiteSettings["homepage_sections"])[] = [
  "hero",
  "dashboard",
  "quick_search",
  "metrics",
  "explore",
  "spotlights",
  "directory",
  "contact",
];

export function AdminSettings({
  user,
  onToast,
  onSiteChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onSiteChanged: () => void;
}) {
  const canEdit = hasRole(user, "content_manager");
  const [settings, setSettings] = useState<PublicSiteSettings | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ settings: PublicSiteSettings }>("/api/admin/settings");
      setSettings(res.settings);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load settings.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await apiFetch("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      onToast("success", "Website settings saved and applied live.");
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  const toggleLang = (l: Lang) => {
    const exists = settings.supported_langs.includes(l);
    if (exists && settings.supported_langs.length === 1) return;
    const next = exists
      ? settings.supported_langs.filter((x) => x !== l)
      : [...settings.supported_langs, l];
    setSettings({ ...settings, supported_langs: next });
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Website Settings"
        subtitle="Manage site identity, branding, language options, contact links, maintenance mode, and homepage visibility."
        actions={
          <button
            type="button"
            disabled={!canEdit || saving}
            onClick={() => void save()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save Settings"}
          </button>
        }
      />

      <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Website Name</label>
            <input value={settings.site_name} onChange={(e) => setSettings({ ...settings, site_name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Tagline</label>
            <input value={settings.tagline} onChange={(e) => setSettings({ ...settings, tagline: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Logo URL (optional)</label>
            <input value={settings.logo_url} onChange={(e) => setSettings({ ...settings, logo_url: e.target.value })} placeholder="https:// or /api/cms/media/..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Accent Color</label>
            <div className="flex items-center gap-2">
              <input type="color" value={settings.accent_color || "#2563EB"} onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-slate-300" />
              <input value={settings.accent_color} onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Contact Email</label>
            <input value={settings.contact_email} onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Contact Phone</label>
            <input value={settings.contact_phone} onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Default Language</label>
            <select value={settings.default_lang} onChange={(e) => setSettings({ ...settings, default_lang: e.target.value as Lang })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="bn">Bengali</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Supported Languages</label>
            <div className="flex flex-wrap gap-3 pt-2 text-xs">
              {(["en", "hi", "bn"] as Lang[]).map((l) => (
                <label key={l} className="flex items-center gap-1.5 text-slate-700">
                  <input type="checkbox" checked={settings.supported_langs.includes(l)} onChange={() => toggleLang(l)} />
                  {l.toUpperCase()}
                </label>
              ))}
            </div>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Footer Note</label>
            <input value={settings.footer_note} onChange={(e) => setSettings({ ...settings, footer_note: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Homepage Section Visibility</p>
          <div className="grid gap-2 sm:grid-cols-4">
            {SECTION_KEYS.map((key) => (
              <label key={key} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs capitalize text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.homepage_sections[key] !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      homepage_sections: { ...settings.homepage_sections, [key]: e.target.checked },
                    })
                  }
                />
                {key.replace(/_/g, " ")}
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-200 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Social Links</p>
          {settings.social_links.map((s, idx) => (
            <div key={idx} className="flex gap-2">
              <input value={s.label} onChange={(e) => { const n = [...settings.social_links]; n[idx] = { ...s, label: e.target.value }; setSettings({ ...settings, social_links: n }); }} placeholder="Label" className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input value={s.url} onChange={(e) => { const n = [...settings.social_links]; n[idx] = { ...s, url: e.target.value }; setSettings({ ...settings, social_links: n }); }} placeholder="https://..." className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <button type="button" onClick={() => setSettings({ ...settings, social_links: settings.social_links.filter((_, i) => i !== idx) })} className="rounded p-1.5 text-red-600 hover:bg-red-50">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setSettings({ ...settings, social_links: [...settings.social_links, { label: "", url: "https://" }] })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <Plus className="h-3.5 w-3.5" /> Add Social Link
          </button>
        </div>

        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-[#102A43]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.maintenance_mode}
                onChange={(e) => setSettings({ ...settings, maintenance_mode: e.target.checked })}
              />
              Enable Maintenance Mode Banner
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.public_visible}
                onChange={(e) => setSettings({ ...settings, public_visible: e.target.checked })}
              />
              Website Publicly Visible
            </label>
          </div>
          <input
            value={settings.maintenance_message}
            onChange={(e) => setSettings({ ...settings, maintenance_message: e.target.value })}
            placeholder="Maintenance notice shown to visitors..."
            className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
