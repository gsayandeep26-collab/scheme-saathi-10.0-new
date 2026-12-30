import { Save } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { PublicComparatorSettings, User } from "../../types";
import { hasRole, SectionHeader } from "./adminShared";

const SECTION_LABELS: Record<keyof PublicComparatorSettings["enabled_sections"], string> = {
  purpose: "Purpose & Objective",
  eligibility: "Eligibility Matrix",
  financial: "Financial & Benefit Details",
  documents: "Document Overlap",
  application: "Application Process",
  deadlines: "Deadlines & Renewal",
  compatibility: "Simultaneous Eligibility Check",
  ai_analysis: "AI Comparison Analysis",
  voice_explanation: "Listen to Comparison (Voice)",
};

export function AdminComparator({
  user,
  onToast,
  onSiteChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onSiteChanged: () => void;
}) {
  const canEdit = hasRole(user, "scheme_manager", "content_manager");
  const [settings, setSettings] = useState<PublicComparatorSettings | null>(null);
  const [categoriesText, setCategoriesText] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ settings: PublicComparatorSettings }>("/api/admin/comparator");
      setSettings(res.settings);
      setCategoriesText((res.settings.comparison_categories || []).join(", "));
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load comparator settings.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await apiFetch("/api/admin/comparator", {
        method: "PUT",
        body: JSON.stringify({
          ...settings,
          comparison_categories: categoriesText.split(",").map((x) => x.trim()).filter(Boolean),
        }),
      });
      onToast("success", "Comparator settings saved and synced live.");
      onSiteChanged();
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save comparator settings.");
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Scheme Comparator Management"
        subtitle="Control maximum comparable schemes, default language simplicity, visible comparison sections, and guidance notes."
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

      <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Max Schemes Compared at Once</label>
            <select
              value={settings.max_schemes}
              onChange={(e) => setSettings({ ...settings, max_schemes: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value={2}>2 Schemes</option>
              <option value={3}>3 Schemes</option>
            </select>
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={settings.simple_language_default}
                onChange={(e) => setSettings({ ...settings, simple_language_default: e.target.checked })}
              />
              Enable simple citizen-friendly language by default
            </label>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Enabled Comparison Sections</p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {(Object.keys(SECTION_LABELS) as (keyof PublicComparatorSettings["enabled_sections"])[]).map((key) => (
              <label key={key} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.enabled_sections[key] !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      enabled_sections: { ...settings.enabled_sections, [key]: e.target.checked },
                    })
                  }
                />
                {SECTION_LABELS[key]}
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Comparison Categories (comma-separated)</label>
          <input
            value={categoriesText}
            onChange={(e) => setCategoriesText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Guided Recommendation Instructions</label>
          <textarea
            rows={3}
            value={settings.recommendation_instructions}
            onChange={(e) => setSettings({ ...settings, recommendation_instructions: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Simultaneous Compatibility Instructions</label>
          <textarea
            rows={3}
            value={settings.compatibility_instructions}
            onChange={(e) => setSettings({ ...settings, compatibility_instructions: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
