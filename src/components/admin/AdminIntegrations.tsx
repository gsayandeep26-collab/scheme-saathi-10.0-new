import {
  KeyRound,
  PlugZap,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { User } from "../../types";
import {
  ConfirmDialog,
  formatDateTime,
  hasRole,
  SectionHeader,
  StatusDot,
} from "./adminShared";

interface IntegrationItem {
  id: string;
  name: string;
  category: string;
  description: string;
  enabled: boolean;
  adapter_type: string;
  instructions: string;
  permissions: string[];
  configured: boolean;
  key_source: string;
  config_masked: string;
  last_tested_at?: string;
  last_test_ok?: boolean;
  last_test_message?: string;
  error_log: { at: string; message: string }[];
}

export function AdminIntegrations({
  user,
  onToast,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const isSuperAdmin = hasRole(user);
  const canManageIntegrations = hasRole(user, "ai_manager");
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [keyMasked, setKeyMasked] = useState("");
  const [keySource, setKeySource] = useState("none");
  const [newKey, setNewKey] = useState("");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [confirmRemoveKey, setConfirmRemoveKey] = useState(false);

  const load = useCallback(async () => {
    try {
      const [intRes, aiRes] = await Promise.all([
        apiFetch<{ integrations: IntegrationItem[] }>("/api/admin/integrations"),
        apiFetch<{ config: { api_key_masked: string; api_key_source: string } }>("/api/admin/ai/config"),
      ]);
      setIntegrations(intRes.integrations || []);
      setKeyMasked(aiRes.config.api_key_masked || "");
      setKeySource(aiRes.config.api_key_source || "none");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load integrations.");
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveApiKey = async () => {
    if (!newKey.trim() || newKey.trim().length < 16) {
      onToast("error", "Enter a valid Gemini API key.");
      return;
    }
    try {
      const res = await apiFetch<{ api_key_masked: string }>("/api/admin/ai/key", {
        method: "POST",
        body: JSON.stringify({ api_key: newKey.trim() }),
      });
      setNewKey("");
      setKeyMasked(res.api_key_masked);
      setKeySource("admin");
      onToast("success", "API key encrypted server-side with AES-256-GCM and saved.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save API key.");
    }
  };

  const removeApiKey = async () => {
    setConfirmRemoveKey(false);
    try {
      await apiFetch("/api/admin/ai/key", { method: "DELETE" });
      setNewKey("");
      onToast("info", "Stored admin API key removed.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to remove API key.");
    }
  };

  const testGeminiKey = async () => {
    setTestingId("gemini_key");
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/admin/ai/test-connection", {
        method: "POST",
        body: JSON.stringify(newKey.trim() ? { api_key: newKey.trim() } : {}),
      });
      onToast(res.ok ? "success" : "error", res.message);
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Connection test failed.");
    } finally {
      setTestingId(null);
    }
  };

  const toggleIntegration = async (item: IntegrationItem) => {
    try {
      await apiFetch(`/api/admin/integrations/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      onToast("success", `${item.name} ${!item.enabled ? "enabled" : "disabled"}.`);
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to update integration.");
    }
  };

  const testIntegration = async (item: IntegrationItem) => {
    setTestingId(item.id);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/admin/integrations/${encodeURIComponent(item.id)}/test`,
        { method: "POST" }
      );
      onToast(res.ok ? "success" : "error", res.message);
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Test failed.");
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="API & Integration Management"
        subtitle="Manage encrypted server-side credentials, test live backend adapters, and inspect integration error logs."
      />

      {/* Dedicated Gemini API Key Vault */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#102A43] text-[#F59E0B]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#102A43]">Gemini API Key Vault</h3>
              <p className="text-xs text-slate-500">
                Keys are encrypted server-side with AES-256-GCM, masked on screen, never sent to the browser, and excluded from backups.
              </p>
            </div>
          </div>
          <div className="text-right text-xs">
            <StatusDot ok={Boolean(keyMasked)} label={keyMasked ? `Active (${keySource})` : "Not configured"} />
            {keyMasked ? (
              <p className="mt-1 font-mono text-[11px] text-slate-600">{keyMasked}</p>
            ) : null}
          </div>
        </div>

        {isSuperAdmin ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              type="password"
              autoComplete="off"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="Paste new Gemini API key to save securely..."
              className="min-w-[280px] flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              onClick={() => void saveApiKey()}
              disabled={!newKey.trim()}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              Save Encrypted Key
            </button>
            <button
              type="button"
              onClick={() => void testGeminiKey()}
              disabled={testingId === "gemini_key"}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingId === "gemini_key" ? "animate-spin" : ""}`} />
              Test Connection
            </button>
            {keySource === "admin" ? (
              <button
                type="button"
                onClick={() => setConfirmRemoveKey(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove Key
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            Only a Super Admin can add, replace, or remove API credentials.
          </div>
        )}
      </div>

      {/* Integration adapter cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {integrations.map((item) => (
          <div key={item.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <PlugZap className="h-4 w-4 text-[#2563EB]" />
                  <h4 className="text-sm font-bold text-[#102A43]">{item.name}</h4>
                </div>
                <p className="mt-1 text-xs text-slate-500">{item.description}</p>
              </div>
              <StatusDot
                ok={item.enabled && item.configured && item.last_test_ok !== false}
                label={item.enabled ? (item.configured ? "Active" : "Needs key") : "Disabled"}
              />
            </div>

            <div className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
              <p><strong>Credentials:</strong> {item.config_masked || "Not configured"}</p>
              <p><strong>Permissions:</strong> {item.permissions.join(", ")}</p>
              <p><strong>Last test:</strong> {formatDateTime(item.last_tested_at)} {item.last_test_message ? `— ${item.last_test_message}` : ""}</p>
            </div>

            {item.error_log && item.error_log.length > 0 ? (
              <div className="mt-3 rounded-lg border border-red-100 bg-red-50/50 p-2.5 text-[11px] text-red-800">
                <p className="font-semibold">Recent Errors ({item.error_log.length})</p>
                <p className="mt-0.5 truncate">{item.error_log[0].message}</p>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2 pt-2">
              {canManageIntegrations ? (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleIntegration(item)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${item.enabled ? "border border-slate-300 bg-white text-slate-700" : "bg-emerald-600 text-white"}`}
                  >
                    {item.enabled ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    disabled={testingId === item.id}
                    onClick={() => void testIntegration(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
                  >
                    <RefreshCw className={`h-3 w-3 ${testingId === item.id ? "animate-spin" : ""}`} />
                    Test Connection
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={confirmRemoveKey}
        title="Remove Admin API Key"
        message="Remove the encrypted admin Gemini API key from the database? If GEMINI_API_KEY is set in environment secrets, the server will fall back to it."
        confirmLabel="Remove Key"
        danger
        onCancel={() => setConfirmRemoveKey(false)}
        onConfirm={() => void removeApiKey()}
      />
    </div>
  );
}
