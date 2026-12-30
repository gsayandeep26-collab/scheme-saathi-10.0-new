import {
  Bot,
  BookOpen,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { Lang, User } from "../../types";
import { formatDateTime, hasRole, SectionHeader } from "./adminShared";

interface AiConfigPayload {
  config: {
    provider: string;
    model: string;
    system_prompt: string;
    personality: string;
    default_language: Lang;
    max_response_length: "concise" | "balanced" | "detailed";
    thinking_level: "minimal" | "low" | "medium" | "high";
    rate_limit_per_min: number;
    response_behavior: "strict_grounded" | "helpful_explained";
    active: boolean;
    api_key_masked: string;
    api_key_source: string;
    last_tested_at: string | null;
    last_test_ok: boolean | null;
    last_test_message: string;
  };
  available_models: { id: string; label: string }[];
  prompt_versions: {
    id: string;
    prompt: string;
    model: string;
    admin_email: string;
    note: string;
    created_at: string;
  }[];
}

interface KnowledgeEntry {
  id: string;
  topic: string;
  content: string;
  category?: string;
  kind?: string;
  source_url?: string;
  published?: boolean;
  updated_at: string;
}

export function AdminAiControl({
  user,
  onToast,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const canEditAi = hasRole(user, "ai_manager");
  const canEditKb = hasRole(user, "ai_manager", "content_manager");
  const [subTab, setSubTab] = useState<"config" | "knowledge" | "console">("config");
  const [data, setData] = useState<AiConfigPayload | null>(null);
  const [promptNote, setPromptNote] = useState("");
  const [saving, setSaving] = useState(false);

  // Knowledge base
  const [kb, setKb] = useState<KnowledgeEntry[]>([]);
  const [kbTopic, setKbTopic] = useState("");
  const [kbCategory, setKbCategory] = useState("General");
  const [kbContent, setKbContent] = useState("");
  const [kbUrl, setKbUrl] = useState("");
  const [kbPublished, setKbPublished] = useState(true);

  // Live testing console
  const [testQuestion, setTestQuestion] = useState("Which schemes help small farmers with annual income support?");
  const [testLang, setTestLang] = useState<Lang>("en");
  const [testing, setTesting] = useState(false);
  const [testOutput, setTestOutput] = useState<{
    ok: boolean;
    latency_ms: number;
    mode?: string;
    model?: string;
    answer?: string;
    cited_slugs?: string[];
    error?: string;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const [cfgRes, kbRes] = await Promise.all([
        apiFetch<AiConfigPayload>("/api/admin/ai/config"),
        apiFetch<{ knowledge: KnowledgeEntry[] }>("/api/admin/knowledge"),
      ]);
      setData(cfgRes);
      setKb(kbRes.knowledge || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load AI settings.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveConfig = async () => {
    if (!data) return;
    setSaving(true);
    try {
      await apiFetch("/api/admin/ai/config", {
        method: "PUT",
        body: JSON.stringify({
          ...data.config,
          note: promptNote.trim() || "Updated via AI Control Center",
        }),
      });
      setPromptNote("");
      onToast("success", "AI Assistant settings saved and applied live.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save AI config.");
    } finally {
      setSaving(false);
    }
  };

  const restorePrompt = async (id: string) => {
    try {
      await apiFetch(`/api/admin/ai/prompt-versions/${encodeURIComponent(id)}/restore`, {
        method: "POST",
      });
      onToast("success", "System prompt version restored.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to restore prompt.");
    }
  };

  const addKnowledge = async () => {
    if (!kbTopic.trim() || !kbContent.trim()) {
      onToast("error", "Topic and content are required.");
      return;
    }
    try {
      await apiFetch("/api/admin/knowledge", {
        method: "POST",
        body: JSON.stringify({
          topic: kbTopic.trim(),
          category: kbCategory.trim() || "General",
          content: kbContent.trim(),
          source_url: kbUrl.trim(),
          published: kbPublished,
        }),
      });
      setKbTopic("");
      setKbContent("");
      setKbUrl("");
      onToast("success", "Knowledge entry added.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to add entry.");
    }
  };

  const toggleKnowledgePublish = async (entry: KnowledgeEntry) => {
    try {
      await apiFetch(`/api/admin/knowledge/${encodeURIComponent(entry.id)}`, {
        method: "PUT",
        body: JSON.stringify({ published: entry.published === false }),
      });
      onToast("success", entry.published === false ? "Entry published." : "Entry unpublished.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to update entry.");
    }
  };

  const deleteKnowledge = async (id: string) => {
    try {
      await apiFetch(`/api/admin/knowledge/${encodeURIComponent(id)}`, { method: "DELETE" });
      onToast("info", "Knowledge entry deleted.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to delete entry.");
    }
  };

  const loadKnowledgeFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setKbTopic(file.name.replace(/\.(txt|md|json)$/i, ""));
    setKbContent(text.slice(0, 7500));
  };

  const runLiveTest = async () => {
    if (!testQuestion.trim()) return;
    setTesting(true);
    setTestOutput(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        latency_ms: number;
        mode: string;
        model: string;
        answer: string;
        cited_slugs: string[];
      }>("/api/admin/ai/test-chat", {
        method: "POST",
        body: JSON.stringify({ message: testQuestion.trim(), lang: testLang }),
      });
      setTestOutput(res);
    } catch (err) {
      setTestOutput({
        ok: false,
        latency_ms: 0,
        error: err instanceof Error ? err.message : "Test query failed.",
      });
    } finally {
      setTesting(false);
    }
  };

  if (!data) {
    return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  const cfg = data.config;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Assistant Control Center"
        subtitle="Configure the Gemini model, system prompt, knowledge base, and test live grounded responses."
        actions={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSubTab("config")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${subTab === "config" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
              <Bot className="mr-1 inline h-3.5 w-3.5" /> Model & Prompt
            </button>
            <button type="button" onClick={() => setSubTab("knowledge")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${subTab === "knowledge" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
              <BookOpen className="mr-1 inline h-3.5 w-3.5" /> Knowledge Base ({kb.length})
            </button>
            <button type="button" onClick={() => setSubTab("console")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${subTab === "console" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
              <Play className="mr-1 inline h-3.5 w-3.5" /> Test Console
            </button>
          </div>
        }
      />

      {subTab === "config" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">AI Model</label>
                <select
                  value={cfg.model}
                  onChange={(e) => setData({ ...data, config: { ...cfg, model: e.target.value } })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {data.available_models.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Default Language</label>
                <select
                  value={cfg.default_language}
                  onChange={(e) => setData({ ...data, config: { ...cfg, default_language: e.target.value as Lang } })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                  <option value="bn">Bengali (বাংলা)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Response Length</label>
                <select
                  value={cfg.max_response_length}
                  onChange={(e) => setData({ ...data, config: { ...cfg, max_response_length: e.target.value as "concise" | "balanced" | "detailed" } })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="concise">Concise</option>
                  <option value="balanced">Balanced</option>
                  <option value="detailed">Detailed</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Thinking Level</label>
                <select
                  value={cfg.thinking_level}
                  onChange={(e) => setData({ ...data, config: { ...cfg, thinking_level: e.target.value as "minimal" | "low" | "medium" | "high" } })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="minimal">Minimal (Fastest)</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High (Deepest)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Response Behavior</label>
                <select
                  value={cfg.response_behavior}
                  onChange={(e) => setData({ ...data, config: { ...cfg, response_behavior: e.target.value as "strict_grounded" | "helpful_explained" } })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="strict_grounded">Strict grounded (catalog only)</option>
                  <option value="helpful_explained">Helpful explained (plain language)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Rate Limit (requests / min)</label>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={cfg.rate_limit_per_min}
                  onChange={(e) => setData({ ...data, config: { ...cfg, rate_limit_per_min: Number(e.target.value) || 20 } })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Personality & Tone</label>
              <input
                value={cfg.personality}
                onChange={(e) => setData({ ...data, config: { ...cfg, personality: e.target.value } })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">System Prompt</label>
              <textarea
                rows={7}
                value={cfg.system_prompt}
                onChange={(e) => setData({ ...data, config: { ...cfg, system_prompt: e.target.value } })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={cfg.active}
                  onChange={(e) => setData({ ...data, config: { ...cfg, active: e.target.checked } })}
                />
                AI Assistant enabled site-wide
              </label>
              <div className="flex items-center gap-2">
                <input
                  value={promptNote}
                  onChange={(e) => setPromptNote(e.target.value)}
                  placeholder="Revision note..."
                  className="w-44 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={!canEditAi || saving}
                  onClick={() => void handleSaveConfig()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save Configuration"}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-[#102A43]">Prompt Version History</h3>
            {data.prompt_versions.length === 0 ? (
              <p className="text-xs text-slate-500">No saved prompt revisions yet.</p>
            ) : (
              <div className="space-y-3">
                {data.prompt_versions.slice(0, 10).map((pv) => (
                  <div key={pv.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                    <p className="font-semibold text-[#102A43]">{pv.note}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {pv.model} · {pv.admin_email} · {formatDateTime(pv.created_at)}
                    </p>
                    {canEditAi ? (
                      <button
                        type="button"
                        onClick={() => void restorePrompt(pv.id)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore this prompt
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {subTab === "knowledge" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-[#102A43]">Add Knowledge Base Note</h3>
            <input value={kbTopic} onChange={(e) => setKbTopic(e.target.value)} placeholder="Topic / Title" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input value={kbCategory} onChange={(e) => setKbCategory(e.target.value)} placeholder="Category (e.g. Agriculture, Docs)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input value={kbUrl} onChange={(e) => setKbUrl(e.target.value)} placeholder="Official source URL (optional)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <textarea rows={5} value={kbContent} onChange={(e) => setKbContent(e.target.value)} placeholder="Verified explanation, FAQ, or circular text..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-1.5 text-slate-700">
                <input type="checkbox" checked={kbPublished} onChange={(e) => setKbPublished(e.target.checked)} />
                Published to AI
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 text-[#2563EB] hover:underline">
                <Upload className="h-3 w-3" /> Load file
                <input type="file" accept=".txt,.md,.json" className="hidden" onChange={(e) => void loadKnowledgeFile(e.target.files?.[0] || null)} />
              </label>
            </div>
            <button
              type="button"
              disabled={!canEditKb}
              onClick={() => void addKnowledge()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Add to Knowledge Base
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h3 className="mb-3 text-sm font-bold text-[#102A43]">Stored Knowledge Entries</h3>
            {kb.length === 0 ? (
              <p className="text-xs text-slate-500">No knowledge base notes added yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {kb.map((item) => (
                  <div key={item.id} className="py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#102A43]">{item.topic}</span>
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                          {item.category || "General"}
                        </span>
                      </div>
                      {canEditKb ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void toggleKnowledgePublish(item)}
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold ${item.published === false ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}
                          >
                            {item.published === false ? "Draft" : "Published"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteKnowledge(item.id)}
                            className="rounded p-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <p className="mt-1 line-clamp-2 text-slate-600">{item.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {subTab === "console" ? (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[260px]">
              <label className="mb-1 block text-xs font-medium text-slate-700">Test Citizen Question</label>
              <input
                value={testQuestion}
                onChange={(e) => setTestQuestion(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Language</label>
              <select value={testLang} onChange={(e) => setTestLang(e.target.value as Lang)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="bn">Bengali</option>
              </select>
            </div>
            <button
              type="button"
              disabled={!canEditAi || testing}
              onClick={() => void runLiveTest()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              <Play className="h-4 w-4" /> {testing ? "Running..." : "Run Test"}
            </button>
          </div>

          {testOutput ? (
            <div className={`rounded-xl border p-4 text-xs ${testOutput.ok ? "border-emerald-200 bg-emerald-50/40" : "border-red-200 bg-red-50"}`}>
              <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                <span className={testOutput.ok ? "text-emerald-700" : "text-red-700"}>
                  {testOutput.ok ? "Response succeeded" : "Test failed"}
                </span>
                <span>Latency: {testOutput.latency_ms} ms</span>
                {testOutput.model ? <span>Model: {testOutput.model}</span> : null}
                {testOutput.mode ? <span>Mode: {testOutput.mode}</span> : null}
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#102A43]">
                {testOutput.answer || testOutput.error}
              </p>
              {testOutput.cited_slugs && testOutput.cited_slugs.length > 0 ? (
                <p className="mt-2 font-mono text-[11px] text-slate-500">
                  Cited schemes: {testOutput.cited_slugs.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
