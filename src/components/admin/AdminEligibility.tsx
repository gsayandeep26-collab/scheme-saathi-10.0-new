import { Play, Plus, Save, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { apiFetch } from "../../api";
import type { EligibilityResult, User } from "../../types";
import { hasRole, SectionHeader } from "./adminShared";

interface RuleItem {
  field: string;
  label: string;
  op: "eq" | "in" | "gte" | "lte" | "bool";
  value: string | number | boolean | string[];
  required: boolean;
  note?: string;
}

const RULE_FIELDS = [
  "age",
  "annual_income",
  "gender",
  "state",
  "social_category",
  "occupation",
  "residence",
  "education",
  "disability",
  "bpl_card",
  "land_holding_acres",
];

export function AdminEligibility({
  user,
  onToast,
  onCatalogChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onCatalogChanged: () => void;
}) {
  const canEdit = hasRole(user, "scheme_manager");
  const [searchQ, setSearchQ] = useState("");
  const [matches, setMatches] = useState<{ slug: string; title: { en: string }; rules_count: number }[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [selectedTitle, setSelectedTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [saving, setSaving] = useState(false);

  // Sample profile test
  const [testProfile, setTestProfile] = useState({
    age: "32",
    annual_income: "150000",
    gender: "female",
    state: "West Bengal",
    social_category: "obc",
    occupation: "farmer",
    residence: "rural",
    disability: false,
    bpl_card: false,
  });
  const [testResult, setTestResult] = useState<EligibilityResult | null>(null);

  const searchSchemes = async () => {
    try {
      const res = await apiFetch<{ schemes: { slug: string; title: { en: string }; rules_count: number }[] }>(
        `/api/admin/schemes?limit=20&q=${encodeURIComponent(searchQ.trim())}`
      );
      setMatches(res.schemes || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Search failed.");
    }
  };

  const selectScheme = async (slug: string) => {
    try {
      const res = await apiFetch<{ scheme: { slug: string; title: { en: string }; eligibility_summary: string; eligibility_rules: RuleItem[] } }>(
        `/api/admin/schemes/${encodeURIComponent(slug)}`
      );
      setSelectedSlug(res.scheme.slug);
      setSelectedTitle(res.scheme.title.en);
      setSummary(res.scheme.eligibility_summary || "");
      setRules(res.scheme.eligibility_rules || []);
      setTestResult(null);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load scheme rules.");
    }
  };

  const saveRules = async () => {
    if (!selectedSlug) return;
    setSaving(true);
    try {
      const normalized = rules.map((r) => {
        let val: unknown = r.value;
        if (r.op === "gte" || r.op === "lte") val = Number(r.value);
        else if (r.op === "bool") val = Boolean(r.value);
        else if (r.op === "in" && typeof r.value === "string") {
          val = r.value.split(",").map((x) => x.trim()).filter(Boolean);
        }
        return { ...r, value: val };
      });
      await apiFetch(`/api/admin/schemes/${encodeURIComponent(selectedSlug)}/eligibility`, {
        method: "PUT",
        body: JSON.stringify({ eligibility_rules: normalized, eligibility_summary: summary }),
      });
      onToast("success", "Eligibility rules saved and live engine updated.");
      onCatalogChanged();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save rules.");
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    if (!selectedSlug) return;
    try {
      const res = await apiFetch<{ result: EligibilityResult }>("/api/admin/eligibility/test", {
        method: "POST",
        body: JSON.stringify({
          slug: selectedSlug,
          profile: {
            ...testProfile,
            age: Number(testProfile.age) || undefined,
            annual_income: Number(testProfile.annual_income) || undefined,
          },
        }),
      });
      setTestResult(res.result);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Test evaluation failed.");
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Eligibility Engine Management"
        subtitle="Edit structured eligibility rules per scheme and verify them immediately against a sample citizen profile."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <label className="text-xs font-semibold text-[#102A43]">Find Scheme to Edit</label>
          <div className="flex gap-2">
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void searchSchemes()}
              placeholder="e.g. pm-kisan, housing..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => void searchSchemes()}
              className="rounded-lg bg-[#102A43] px-3 py-1.5 text-xs font-medium text-white"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {matches.length === 0 ? (
              <p className="py-4 text-xs text-slate-400">Search above to pick a scheme.</p>
            ) : (
              matches.map((m) => (
                <button
                  key={m.slug}
                  type="button"
                  onClick={() => void selectScheme(m.slug)}
                  className={`w-full py-2.5 text-left text-xs transition hover:bg-blue-50 ${selectedSlug === m.slug ? "bg-blue-50 px-2 rounded" : ""}`}
                >
                  <p className="truncate font-semibold text-[#102A43]">{m.title.en}</p>
                  <p className="font-mono text-[10px] text-slate-400">{m.slug} · {m.rules_count} rules</p>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-2">
          {!selectedSlug ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Select a scheme from the left panel to configure its eligibility rules and run live tests.
            </div>
          ) : (
            <>
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#102A43]">{selectedTitle}</h3>
                    <p className="font-mono text-[11px] text-slate-400">{selectedSlug}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!canEdit || saving}
                    onClick={() => void saveRules()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save Rules"}
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Eligibility Summary</label>
                  <textarea
                    rows={2}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-2">
                  {rules.map((rule, idx) => (
                    <div key={idx} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12">
                      <select
                        value={rule.field}
                        onChange={(e) => { const n = [...rules]; n[idx] = { ...rule, field: e.target.value }; setRules(n); }}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-3"
                      >
                        {RULE_FIELDS.map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                      <select
                        value={rule.op}
                        onChange={(e) => { const n = [...rules]; n[idx] = { ...rule, op: e.target.value as RuleItem["op"] }; setRules(n); }}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-2"
                      >
                        <option value="eq">=</option>
                        <option value="in">in list</option>
                        <option value="gte">&gt;=</option>
                        <option value="lte">&lt;=</option>
                        <option value="bool">boolean</option>
                      </select>
                      <input
                        value={Array.isArray(rule.value) ? rule.value.join(", ") : String(rule.value ?? "")}
                        onChange={(e) => { const n = [...rules]; n[idx] = { ...rule, value: e.target.value }; setRules(n); }}
                        placeholder="Value"
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-3"
                      />
                      <input
                        value={rule.label}
                        onChange={(e) => { const n = [...rules]; n[idx] = { ...rule, label: e.target.value }; setRules(n); }}
                        placeholder="Rule label"
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-3"
                      />
                      <button
                        type="button"
                        onClick={() => setRules(rules.filter((_, i) => i !== idx))}
                        className="flex items-center justify-center rounded p-1 text-red-600 hover:bg-red-50 sm:col-span-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setRules([...rules, { field: "age", label: "Minimum age", op: "gte", value: 18, required: true }])}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Rule
                  </button>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[#102A43]">Live Profile Test Runner</h4>
                  <button
                    type="button"
                    onClick={() => void runTest()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Play className="h-3.5 w-3.5" /> Test Eligibility
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-4 text-xs">
                  <input value={testProfile.age} onChange={(e) => setTestProfile({ ...testProfile, age: e.target.value })} placeholder="Age" className="rounded border border-slate-300 px-2.5 py-1.5" />
                  <input value={testProfile.annual_income} onChange={(e) => setTestProfile({ ...testProfile, annual_income: e.target.value })} placeholder="Income" className="rounded border border-slate-300 px-2.5 py-1.5" />
                  <input value={testProfile.gender} onChange={(e) => setTestProfile({ ...testProfile, gender: e.target.value })} placeholder="Gender" className="rounded border border-slate-300 px-2.5 py-1.5" />
                  <input value={testProfile.state} onChange={(e) => setTestProfile({ ...testProfile, state: e.target.value })} placeholder="State" className="rounded border border-slate-300 px-2.5 py-1.5" />
                  <input value={testProfile.social_category} onChange={(e) => setTestProfile({ ...testProfile, social_category: e.target.value })} placeholder="Category" className="rounded border border-slate-300 px-2.5 py-1.5" />
                  <input value={testProfile.occupation} onChange={(e) => setTestProfile({ ...testProfile, occupation: e.target.value })} placeholder="Occupation" className="rounded border border-slate-300 px-2.5 py-1.5" />
                  <select value={testProfile.residence} onChange={(e) => setTestProfile({ ...testProfile, residence: e.target.value })} className="rounded border border-slate-300 px-2.5 py-1.5">
                    <option value="rural">rural</option>
                    <option value="urban">urban</option>
                  </select>
                  <label className="flex items-center gap-1.5 px-2 text-slate-700">
                    <input type="checkbox" checked={testProfile.bpl_card} onChange={(e) => setTestProfile({ ...testProfile, bpl_card: e.target.checked })} />
                    BPL Card
                  </label>
                </div>
                {testResult ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <p className="font-bold text-[#102A43]">
                      Status: <span className="uppercase text-[#2563EB]">{testResult.status}</span> · Score: {testResult.score}% ({testResult.met_count}/{testResult.total_rules})
                    </p>
                    <p className="mt-1 text-slate-600">{testResult.summary}</p>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
