import {
  Archive,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileJson,
  History,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { User } from "../../types";
import {
  ConfirmDialog,
  downloadJsonFile,
  formatDateTime,
  hasRole,
  SectionHeader,
} from "./adminShared";

interface SchemeSummary {
  slug: string;
  title: { en: string; hi: string; bn: string };
  category: string;
  ministry: string;
  department: string;
  state: string;
  is_state_scheme: boolean;
  benefit_amount: string;
  source_url: string;
  apply_url: string;
  status: "published" | "draft" | "archived";
  active: boolean;
  is_custom: boolean;
  checked_at: string;
  updated_at: string;
  updated_by: string;
  rules_count: number;
}

interface SchemeListResponse {
  schemes: SchemeSummary[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  filters: {
    states: string[];
    ministries: string[];
    categories: { id: string; label: string }[];
  };
}

interface SchemeVersion {
  id: string;
  slug: string;
  scheme_title: string;
  admin_email: string;
  reason: string;
  action: string;
  created_at: string;
}

interface BulkValidationResponse {
  mode: "add_only" | "update_existing" | "upsert";
  total_records: number;
  valid_count: number;
  add_count: number;
  update_count: number;
  skipped_count: number;
  invalid_count: number;
  preview: {
    index: number;
    slug: string;
    title: string;
    category: string;
    state_or_ministry: string;
    action: "add" | "update";
    warnings: string[];
  }[];
  skipped: { index: number; slug: string; title: string; reason: string }[];
  invalid: { index: number; raw_id: string; name: string; errors: string[] }[];
}

interface BulkReport {
  total_records: number;
  imported: number;
  updated: number;
  skipped: number;
  failed: number;
  completed_at: string;
  failed_records: { index: number; raw_id: string; name: string; errors: string[]; raw: unknown }[];
}

interface SchemeFormState {
  slug: string;
  title: string;
  details_full: string;
  objective: string;
  department: string;
  ministry: string;
  is_state_scheme: boolean;
  state: string;
  district: string;
  category: string;
  eligibility_groups: string;
  // Structured criteria shortcuts compiled into eligibility_rules & eligibility_summary
  age_min: string;
  age_max: string;
  income_max: string;
  gender_req: string;
  social_category_req: string;
  education_req: string;
  occupation_req: string;
  residence_req: string;
  disability_req: string;
  eligibility_summary: string;
  eligibility_full: string;
  benefit_amount: string;
  benefits_full: string;
  application_steps: string;
  how_to_apply_full: string;
  documents_required: string;
  optional_documents: string;
  conditions_full: string;
  application_start_date: string;
  application_deadline: string;
  renewal_info: string;
  official_website: string;
  apply_url: string;
  source_url: string;
  checked_at: string;
  status: "draft" | "published" | "archived";
}

function emptyForm(): SchemeFormState {
  return {
    slug: "",
    title: "",
    details_full: "",
    objective: "",
    department: "",
    ministry: "",
    is_state_scheme: false,
    state: "All India",
    district: "",
    category: "social_welfare",
    eligibility_groups: "",
    age_min: "",
    age_max: "",
    income_max: "",
    gender_req: "",
    social_category_req: "",
    education_req: "",
    occupation_req: "",
    residence_req: "",
    disability_req: "",
    eligibility_summary: "",
    eligibility_full: "",
    benefit_amount: "",
    benefits_full: "",
    application_steps: "",
    how_to_apply_full: "",
    documents_required: "",
    optional_documents: "",
    conditions_full: "",
    application_start_date: "",
    application_deadline: "",
    renewal_info: "",
    official_website: "",
    apply_url: "",
    source_url: "",
    checked_at: new Date().toISOString().slice(0, 10),
    status: "draft",
  };
}

export function AdminSchemes({
  user,
  onToast,
  onCatalogChanged,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
  onCatalogChanged: () => void;
}) {
  const canEdit = hasRole(user, "scheme_manager");
  const [subTab, setSubTab] = useState<"catalog" | "import" | "versions">("catalog");

  // Catalog state
  const [q, setQ] = useState("");
  const [govType, setGovType] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [listing, setListing] = useState<SchemeListResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Add/Edit modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [form, setForm] = useState<SchemeFormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Confirm delete/archive
  const [confirmTarget, setConfirmTarget] = useState<{ slug: string; title: string; mode: "delete" | "archive" | "restore" } | null>(null);

  // Versions
  const [versions, setVersions] = useState<SchemeVersion[]>([]);
  const [versionFilterSlug, setVersionFilterSlug] = useState("");

  // Bulk JSON import
  const [importMode, setImportMode] = useState<"upsert" | "add_only" | "update_existing">("upsert");
  const [rawImportText, setRawImportText] = useState("");
  const [parsedRecords, setParsedRecords] = useState<unknown[] | null>(null);
  const [parseError, setParseError] = useState("");
  const [validation, setValidation] = useState<BulkValidationResponse | null>(null);
  const [confirmImportOpen, setConfirmImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<BulkReport | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
        gov_type: govType,
        state: stateFilter,
        category: categoryFilter,
        status: statusFilter,
      });
      if (q.trim()) params.set("q", q.trim());
      if (deptFilter.trim()) params.set("department", deptFilter.trim());
      const res = await apiFetch<SchemeListResponse>(`/api/admin/schemes?${params.toString()}`);
      setListing(res);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load schemes.");
    } finally {
      setLoading(false);
    }
  }, [page, govType, stateFilter, categoryFilter, statusFilter, q, deptFilter, onToast]);

  const loadVersions = useCallback(async (slug?: string) => {
    try {
      const query = slug ? `?slug=${encodeURIComponent(slug)}` : "";
      const res = await apiFetch<{ versions: SchemeVersion[] }>(`/api/admin/schemes/versions${query}`);
      setVersions(res.versions);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load version history.");
    }
  }, [onToast]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (subTab === "versions") {
      void loadVersions(versionFilterSlug.trim() || undefined);
    }
  }, [subTab, versionFilterSlug, loadVersions]);

  const openAddModal = () => {
    setEditingSlug(null);
    setForm(emptyForm());
    setPreviewOpen(false);
    setEditorOpen(true);
  };

  const openEditModal = async (slug: string) => {
    try {
      const res = await apiFetch<{ scheme: Record<string, any> }>(`/api/admin/schemes/${encodeURIComponent(slug)}`);
      const sc = res.scheme;
      const rules: { field: string; op: string; value: unknown }[] = Array.isArray(sc.eligibility_rules)
        ? sc.eligibility_rules
        : [];
      const findRule = (field: string, op?: string) =>
        rules.find((r) => r.field === field && (!op || r.op === op));
      setEditingSlug(slug);
      setForm({
        slug: sc.slug || slug,
        title: typeof sc.title === "object" ? sc.title?.en || "" : String(sc.title || ""),
        details_full: sc.details_full || (typeof sc.summary === "object" ? sc.summary?.en || "" : ""),
        objective: sc.objective || "",
        department: sc.department || "",
        ministry: sc.ministry || "",
        is_state_scheme: Boolean(sc.is_state_scheme),
        state: sc.state || "All India",
        district: sc.district || "",
        category: sc.category || "social_welfare",
        eligibility_groups: Array.isArray(sc.eligibility_groups) ? sc.eligibility_groups.join(", ") : "",
        age_min: findRule("age", "gte") ? String(findRule("age", "gte")?.value ?? "") : "",
        age_max: findRule("age", "lte") ? String(findRule("age", "lte")?.value ?? "") : "",
        income_max: findRule("annual_income", "lte") ? String(findRule("annual_income", "lte")?.value ?? "") : "",
        gender_req: findRule("gender") ? String(findRule("gender")?.value ?? "") : "",
        social_category_req: findRule("social_category") ? (Array.isArray(findRule("social_category")?.value) ? (findRule("social_category")?.value as string[]).join(", ") : String(findRule("social_category")?.value ?? "")) : "",
        education_req: findRule("education") ? String(findRule("education")?.value ?? "") : "",
        occupation_req: findRule("occupation") ? (Array.isArray(findRule("occupation")?.value) ? (findRule("occupation")?.value as string[]).join(", ") : String(findRule("occupation")?.value ?? "")) : "",
        residence_req: findRule("residence") ? String(findRule("residence")?.value ?? "") : "",
        disability_req: findRule("disability", "bool") ? "true" : "",
        eligibility_summary: sc.eligibility_summary || "",
        eligibility_full: sc.eligibility_full || "",
        benefit_amount: sc.benefit_amount || "",
        benefits_full: sc.benefits_full || (typeof sc.benefit === "object" ? sc.benefit?.en || "" : ""),
        application_steps: Array.isArray(sc.application_steps) ? sc.application_steps.join("\n") : "",
        how_to_apply_full: sc.how_to_apply_full || "",
        documents_required: Array.isArray(sc.documents_required) ? sc.documents_required.join("\n") : "",
        optional_documents: Array.isArray(sc.optional_documents) ? sc.optional_documents.join("\n") : "",
        conditions_full: sc.conditions_full || "",
        application_start_date: sc.application_start_date || "",
        application_deadline: sc.application_deadline || "",
        renewal_info: sc.renewal_info || "",
        official_website: sc.official_website || "",
        apply_url: sc.apply_url || "",
        source_url: sc.source_url || "",
        checked_at: sc.checked_at || new Date().toISOString().slice(0, 10),
        status: sc.status || (sc.active ? "published" : "archived"),
      });
      setPreviewOpen(false);
      setEditorOpen(true);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load scheme details.");
    }
  };

  const buildPayload = (statusOverride: "draft" | "published" | "archived") => {
    const eligibility_rules: { field: string; label: string; op: string; value: unknown; required: boolean }[] = [];
    if (form.age_min.trim()) {
      eligibility_rules.push({ field: "age", label: "Minimum age", op: "gte", value: Number(form.age_min), required: true });
    }
    if (form.age_max.trim()) {
      eligibility_rules.push({ field: "age", label: "Maximum age", op: "lte", value: Number(form.age_max), required: true });
    }
    if (form.income_max.trim()) {
      eligibility_rules.push({ field: "annual_income", label: "Annual income limit", op: "lte", value: Number(form.income_max), required: true });
    }
    if (form.gender_req.trim()) {
      eligibility_rules.push({ field: "gender", label: "Gender", op: "eq", value: form.gender_req.trim().toLowerCase(), required: true });
    }
    if (form.social_category_req.trim()) {
      const vals = form.social_category_req.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
      eligibility_rules.push({
        field: "social_category",
        label: "Social category",
        op: vals.length > 1 ? "in" : "eq",
        value: vals.length > 1 ? vals : vals[0],
        required: true,
      });
    }
    if (form.education_req.trim()) {
      eligibility_rules.push({ field: "education", label: "Education requirement", op: "eq", value: form.education_req.trim().toLowerCase(), required: false });
    }
    if (form.occupation_req.trim()) {
      const vals = form.occupation_req.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
      eligibility_rules.push({
        field: "occupation",
        label: "Occupation",
        op: vals.length > 1 ? "in" : "eq",
        value: vals.length > 1 ? vals : vals[0],
        required: true,
      });
    }
    if (form.residence_req.trim()) {
      eligibility_rules.push({ field: "residence", label: "Rural or Urban", op: "eq", value: form.residence_req.trim().toLowerCase(), required: true });
    }
    if (form.disability_req === "true") {
      eligibility_rules.push({ field: "disability", label: "Person with disability", op: "bool", value: true, required: true });
    }

    return {
      slug: form.slug.trim(),
      title: form.title.trim(),
      details_full: form.details_full.trim(),
      objective: form.objective.trim(),
      department: form.department.trim(),
      ministry: form.ministry.trim() || (form.is_state_scheme ? form.state : "Government of India"),
      is_state_scheme: form.is_state_scheme,
      government_level: form.is_state_scheme ? "state" : "central",
      state: form.is_state_scheme ? form.state.trim() : "All India",
      district: form.district.trim(),
      category: form.category.trim(),
      eligibility_groups: form.eligibility_groups.split(",").map((x) => x.trim()).filter(Boolean),
      eligibility_rules: eligibility_rules.length > 0 ? eligibility_rules : undefined,
      eligibility_summary: form.eligibility_summary.trim(),
      eligibility_full: form.eligibility_full.trim(),
      benefit_amount: form.benefit_amount.trim(),
      benefits_full: form.benefits_full.trim(),
      application_steps: form.application_steps,
      how_to_apply_full: form.how_to_apply_full.trim(),
      documents_required: form.documents_required,
      optional_documents: form.optional_documents,
      conditions_full: form.conditions_full.trim(),
      application_start_date: form.application_start_date.trim(),
      application_deadline: form.application_deadline.trim(),
      renewal_info: form.renewal_info.trim(),
      official_website: form.official_website.trim(),
      apply_url: form.apply_url.trim(),
      source_url: form.source_url.trim(),
      checked_at: form.checked_at.trim(),
      status: statusOverride,
    };
  };

  const handleSaveScheme = async (targetStatus: "draft" | "published") => {
    if (!canEdit) return;
    if (!form.title.trim()) {
      onToast("error", "Scheme name is required.");
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload(targetStatus);
      if (editingSlug) {
        await apiFetch(`/api/admin/schemes/${encodeURIComponent(editingSlug)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        onToast("success", `Updated "${form.title}" (${targetStatus}).`);
      } else {
        await apiFetch("/api/admin/schemes", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        onToast("success", `Created "${form.title}" (${targetStatus}).`);
      }
      setEditorOpen(false);
      onCatalogChanged();
      void loadCatalog();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save scheme.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmTarget) return;
    try {
      if (confirmTarget.mode === "delete") {
        await apiFetch(`/api/admin/schemes/${encodeURIComponent(confirmTarget.slug)}`, { method: "DELETE" });
        onToast("success", `Removed/archived "${confirmTarget.title}".`);
      } else {
        const nextStatus = confirmTarget.mode === "archive" ? "archived" : "published";
        await apiFetch(`/api/admin/schemes/${encodeURIComponent(confirmTarget.slug)}/status`, {
          method: "POST",
          body: JSON.stringify({ status: nextStatus }),
        });
        onToast("success", `"${confirmTarget.title}" is now ${nextStatus}.`);
      }
      onCatalogChanged();
      void loadCatalog();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Action failed.");
    } finally {
      setConfirmTarget(null);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    try {
      await apiFetch(`/api/admin/schemes/versions/${encodeURIComponent(versionId)}/restore`, {
        method: "POST",
      });
      onToast("success", "Scheme version restored and live catalog updated.");
      onCatalogChanged();
      void loadCatalog();
      void loadVersions(versionFilterSlug.trim() || undefined);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to restore version.");
    }
  };

  const parseJsonPayload = (text: string): unknown[] | null => {
    setParseError("");
    setValidation(null);
    setImportReport(null);
    if (!text.trim()) {
      setParsedRecords(null);
      return null;
    }
    try {
      const parsed = JSON.parse(text);
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { schemes?: unknown[] }).schemes)
          ? (parsed as { schemes: unknown[] }).schemes
          : null;
      if (!arr) {
        setParseError('JSON must be an array of scheme objects (matching schemes.json) or an object with a "schemes" array.');
        setParsedRecords(null);
        return null;
      }
      setParsedRecords(arr);
      return arr;
    } catch (err) {
      setParseError(err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON syntax.");
      setParsedRecords(null);
      return null;
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setRawImportText(text);
    const records = parseJsonPayload(text);
    if (records) {
      await runBulkValidate(records, importMode);
    }
  };

  const runBulkValidate = async (records?: unknown[], modeOverride?: "upsert" | "add_only" | "update_existing") => {
    const arr = records || parsedRecords || parseJsonPayload(rawImportText);
    if (!arr) return;
    try {
      const res = await apiFetch<BulkValidationResponse>("/api/admin/schemes/import/validate", {
        method: "POST",
        body: JSON.stringify({ schemes: arr, mode: modeOverride || importMode }),
      });
      setValidation(res);
      onToast("info", `Validated ${res.total_records} records (${res.valid_count} valid, ${res.invalid_count} invalid).`);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Validation failed.");
    }
  };

  const runBulkCommit = async () => {
    if (!parsedRecords) return;
    setConfirmImportOpen(false);
    setImporting(true);
    try {
      const res = await apiFetch<{ report: BulkReport }>("/api/admin/schemes/import/commit", {
        method: "POST",
        body: JSON.stringify({ schemes: parsedRecords, mode: importMode }),
      });
      setImportReport(res.report);
      onCatalogChanged();
      void loadCatalog();
      onToast(
        "success",
        `Import complete: ${res.report.imported} added, ${res.report.updated} updated, ${res.report.failed} failed.`
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Bulk import failed.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <SectionHeader
        title="Scheme Management System"
        subtitle="Manage the live government schemes catalog with drafts, version control, and bulk JSON import."
        actions={
          <>
            <button
              type="button"
              onClick={() => setSubTab("catalog")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${subTab === "catalog" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              All Schemes ({listing?.total.toLocaleString() ?? "…"})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("import")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${subTab === "import" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              <FileJson className="h-3.5 w-3.5" />
              Bulk JSON Import
            </button>
            <button
              type="button"
              onClick={() => setSubTab("versions")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${subTab === "versions" ? "bg-[#102A43] text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              <History className="h-3.5 w-3.5" />
              Version History
            </button>
            {canEdit ? (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Scheme Manually
              </button>
            ) : null}
          </>
        }
      />

      {subTab === "catalog" ? (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-6">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1); }}
                placeholder="Search name, ID, ministry, state..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#2563EB]"
              />
            </div>
            <select
              value={govType}
              onChange={(e) => { setGovType(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#2563EB]"
            >
              <option value="all">Central & State</option>
              <option value="central">Central Govt</option>
              <option value="state">State Govt</option>
            </select>
            <select
              value={stateFilter}
              onChange={(e) => { setStateFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#2563EB]"
            >
              <option value="all">All States / UTs</option>
              {(listing?.filters.states || []).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#2563EB]"
            >
              <option value="all">All Categories</option>
              {(listing?.filters.categories || []).map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.label}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#2563EB]"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
            <input
              value={deptFilter}
              onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }}
              placeholder="Filter by department / ministry..."
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-[#2563EB] md:col-span-3"
            />
            <div className="flex items-center justify-end gap-2 text-xs text-slate-500 md:col-span-3">
              <span>Showing {listing?.schemes.length ?? 0} of {listing?.total.toLocaleString() ?? 0}</span>
              <button
                type="button"
                onClick={() => { setQ(""); setGovType("all"); setStateFilter("all"); setCategoryFilter("all"); setDeptFilter(""); setStatusFilter("all"); setPage(1); }}
                className="font-medium text-[#2563EB] hover:underline"
              >
                Reset filters
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Scheme</th>
                  <th className="px-4 py-3">Level / State</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && !listing ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading schemes...</td></tr>
                ) : (listing?.schemes || []).length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No schemes match the current filters.</td></tr>
                ) : (
                  (listing?.schemes || []).map((sc) => (
                    <tr key={sc.slug} className="hover:bg-slate-50/70">
                      <td className="max-w-xs px-4 py-3">
                        <p className="truncate font-semibold text-[#102A43]">{sc.title.en}</p>
                        <p className="truncate font-mono text-[11px] text-slate-400">{sc.slug}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <p>{sc.is_state_scheme ? "State Govt" : "Central Govt"}</p>
                        <p className="truncate text-[11px] text-slate-400">{sc.is_state_scheme ? sc.state : sc.ministry}</p>
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-600">{sc.category.replace(/_/g, " ")}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            sc.status === "published"
                              ? "bg-emerald-50 text-emerald-700"
                              : sc.status === "draft"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {sc.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-500">
                        {sc.updated_at ? formatDateTime(sc.updated_at) : sc.checked_at}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openEditModal(sc.slug)}
                            title="Edit scheme"
                            className="rounded p-1.5 text-slate-600 hover:bg-blue-50 hover:text-[#2563EB]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setVersionFilterSlug(sc.slug); setSubTab("versions"); }}
                            title="Version history"
                            className="rounded p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                          {canEdit ? (
                            sc.status === "archived" ? (
                              <button
                                type="button"
                                onClick={() => setConfirmTarget({ slug: sc.slug, title: sc.title.en, mode: "restore" })}
                                title="Restore scheme"
                                className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmTarget({ slug: sc.slug, title: sc.title.en, mode: "archive" })}
                                title="Archive scheme"
                                className="rounded p-1.5 text-amber-600 hover:bg-amber-50"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            )
                          ) : null}
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget({ slug: sc.slug, title: sc.title.en, mode: "delete" })}
                              title="Delete scheme"
                              className="rounded p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {listing && listing.total_pages > 1 ? (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Page {listing.page} of {listing.total_pages}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={listing.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={listing.page >= listing.total_pages}
                  onClick={() => setPage((p) => Math.min(listing.total_pages, p + 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {subTab === "import" ? (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-[#102A43]">Bulk Scheme Upload – JSON Import</h3>
              <p className="mt-1 text-xs text-slate-500">
                Upload a JSON file matching the <code className="rounded bg-slate-100 px-1">schemes.json</code> structure (array of scheme objects). Records are validated, checked for duplicates, previewed, and committed directly into the central catalog.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-slate-600">Import Mode</label>
              <select
                value={importMode}
                onChange={(e) => {
                  const next = e.target.value as "upsert" | "add_only" | "update_existing";
                  setImportMode(next);
                  setValidation(null);
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-[#2563EB]"
              >
                <option value="upsert">Add new & update existing</option>
                <option value="add_only">Add new schemes only</option>
                <option value="update_existing">Update existing schemes only</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-[#2563EB]">
              <Upload className="h-7 w-7 text-[#2563EB]" />
              <span className="mt-2 text-sm font-semibold text-[#102A43]">Upload JSON file from computer</span>
              <span className="mt-1 text-xs text-slate-500">Supports up to 5,000 scheme records (.json)</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="flex flex-col">
              <label className="mb-1 text-xs font-medium text-slate-600">Or paste JSON array directly</label>
              <textarea
                rows={5}
                value={rawImportText}
                onChange={(e) => {
                  setRawImportText(e.target.value);
                  setValidation(null);
                  setImportReport(null);
                }}
                placeholder='[{"slug":"my-scheme","title":"Example Scheme","category":"agriculture","source_url":"https://www.myscheme.gov.in","benefits_full":"..."}]'
                className="w-full rounded-lg border border-slate-300 p-3 font-mono text-[11px] outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          {parseError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {parseError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canEdit || !rawImportText.trim()}
              onClick={() => void runBulkValidate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Validate & Preview
            </button>
            {validation && validation.valid_count > 0 && canEdit ? (
              <button
                type="button"
                disabled={importing}
                onClick={() => setConfirmImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                {importing ? "Importing..." : `Import ${validation.valid_count} Valid Schemes`}
              </button>
            ) : null}
          </div>

          {validation ? (
            <div className="space-y-4 border-t border-slate-200 pt-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Total Records</p>
                  <p className="text-xl font-bold text-[#102A43]">{validation.total_records}</p>
                </div>
                <div className="rounded-lg bg-emerald-50 p-3">
                  <p className="text-[11px] text-emerald-700">Valid (New)</p>
                  <p className="text-xl font-bold text-emerald-800">{validation.add_count}</p>
                </div>
                <div className="rounded-lg bg-blue-50 p-3">
                  <p className="text-[11px] text-blue-700">Valid (Update)</p>
                  <p className="text-xl font-bold text-blue-800">{validation.update_count}</p>
                </div>
                <div className="rounded-lg bg-amber-50 p-3">
                  <p className="text-[11px] text-amber-700">Skipped</p>
                  <p className="text-xl font-bold text-amber-800">{validation.skipped_count}</p>
                </div>
                <div className="rounded-lg bg-red-50 p-3">
                  <p className="text-[11px] text-red-700">Invalid</p>
                  <p className="text-xl font-bold text-red-800">{validation.invalid_count}</p>
                </div>
              </div>

              {validation.preview.length > 0 ? (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Preview of Valid Schemes (first {validation.preview.length})
                  </h4>
                  <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-600">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Scheme</th>
                          <th className="px-3 py-2">Action</th>
                          <th className="px-3 py-2">Warnings</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {validation.preview.map((row) => (
                          <tr key={`${row.index}-${row.slug}`}>
                            <td className="px-3 py-2 text-slate-400">{row.index}</td>
                            <td className="px-3 py-2">
                              <p className="font-medium text-[#102A43]">{row.title}</p>
                              <p className="font-mono text-[10px] text-slate-400">{row.slug}</p>
                            </td>
                            <td className="px-3 py-2">
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${row.action === "add" ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700"}`}>
                                {row.action}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[11px] text-amber-700">
                              {row.warnings.join("; ") || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {validation.invalid.length > 0 ? (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-red-600">
                    Invalid Records ({validation.invalid.length})
                  </h4>
                  <div className="max-h-52 overflow-y-auto rounded-lg border border-red-200 bg-red-50/40 p-3 text-xs">
                    {validation.invalid.map((inv) => (
                      <div key={inv.index} className="border-b border-red-100 py-1.5 last:border-b-0">
                        <span className="font-semibold text-red-900">
                          Row #{inv.index} {inv.name || inv.raw_id || "(unnamed)"}:
                        </span>{" "}
                        <span className="text-red-700">{inv.errors.join(" · ")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {importReport ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-emerald-900">Import Report</h4>
                  <p className="mt-1 text-xs text-emerald-800">
                    Total records: <strong>{importReport.total_records}</strong> · Successfully imported:{" "}
                    <strong>{importReport.imported}</strong> · Updated: <strong>{importReport.updated}</strong> · Skipped:{" "}
                    <strong>{importReport.skipped}</strong> · Failed: <strong>{importReport.failed}</strong>
                  </p>
                </div>
                {importReport.failed_records.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      downloadJsonFile(
                        `failed-scheme-import-${new Date().toISOString().slice(0, 10)}.json`,
                        importReport.failed_records
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Failed Records ({importReport.failed_records.length})
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {subTab === "versions" ? (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={versionFilterSlug}
              onChange={(e) => setVersionFilterSlug(e.target.value)}
              placeholder="Filter by scheme slug (optional)..."
              className="w-72 rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              onClick={() => void loadVersions(versionFilterSlug.trim() || undefined)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
          {versions.length === 0 ? (
            <p className="text-xs text-slate-500">No version snapshots recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {versions.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#102A43]">
                      <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-600">
                        {v.action}
                      </span>
                      {v.scheme_title} <span className="font-mono text-slate-400">({v.slug})</span>
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      {v.reason} · by {v.admin_email} · {formatDateTime(v.created_at)}
                    </p>
                  </div>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => void handleRestoreVersion(v.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Add / Edit Modal */}
      {editorOpen ? (
        <div className="fixed inset-0 z-[105] flex items-center justify-center bg-[#102A43]/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#102A43]">
                  {editingSlug ? `Edit Scheme: ${form.title || editingSlug}` : "Add Government Scheme"}
                </h3>
                <p className="text-xs text-slate-500">Changes saved as Published sync immediately across discovery, search, comparator, and checklist.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {previewOpen ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
                      {form.is_state_scheme ? `State Scheme · ${form.state}` : "Central Scheme · All India"}
                    </span>
                    <span className="text-xs text-slate-500">Last verified: {form.checked_at || "—"}</span>
                  </div>
                  <h4 className="text-xl font-bold text-[#102A43]">{form.title || "Untitled Scheme"}</h4>
                  <p className="text-slate-700">{form.details_full || "No description entered."}</p>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-lg bg-white p-3">
                      <p className="text-xs font-semibold text-slate-500">Benefits</p>
                      <p className="mt-1 text-xs text-slate-800">{form.benefit_amount ? `${form.benefit_amount} — ` : ""}{form.benefits_full || "—"}</p>
                    </div>
                    <div className="rounded-lg bg-white p-3">
                      <p className="text-xs font-semibold text-slate-500">Eligibility Summary</p>
                      <p className="mt-1 text-xs text-slate-800">{form.eligibility_summary || form.eligibility_full || "—"}</p>
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-3">
                    <p className="text-xs font-semibold text-slate-500">Required Documents</p>
                    <p className="mt-1 whitespace-pre-line text-xs text-slate-800">{form.documents_required || "—"}</p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Scheme ID / Slug</label>
                    <input
                      value={form.slug}
                      disabled={Boolean(editingSlug)}
                      onChange={(e) => setForm({ ...form, slug: e.target.value })}
                      placeholder="auto-generated-from-name"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Scheme Name *</label>
                    <input
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Official Description</label>
                    <textarea
                      rows={3}
                      value={form.details_full}
                      onChange={(e) => setForm({ ...form, details_full: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Main Objective</label>
                    <input
                      value={form.objective}
                      onChange={(e) => setForm({ ...form, objective: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Government Department</label>
                    <input
                      value={form.department}
                      onChange={(e) => setForm({ ...form, department: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Ministry</label>
                    <input
                      value={form.ministry}
                      onChange={(e) => setForm({ ...form, ministry: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Government Level</label>
                    <select
                      value={form.is_state_scheme ? "state" : "central"}
                      onChange={(e) => setForm({ ...form, is_state_scheme: e.target.value === "state" })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="central">Central Government</option>
                      <option value="state">State Government</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Scheme Category</label>
                    <input
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      placeholder="agriculture, health, education..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Applicable State</label>
                    <input
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Applicable District (optional)</label>
                    <input
                      value={form.district}
                      onChange={(e) => setForm({ ...form, district: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Target Beneficiaries (comma-separated)</label>
                    <input
                      value={form.eligibility_groups}
                      onChange={(e) => setForm({ ...form, eligibility_groups: e.target.value })}
                      placeholder="farmers, women, students, senior_citizens"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Eligibility Criteria
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <input type="number" placeholder="Min age" value={form.age_min} onChange={(e) => setForm({ ...form, age_min: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      <input type="number" placeholder="Max age" value={form.age_max} onChange={(e) => setForm({ ...form, age_max: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      <input type="number" placeholder="Max annual income (₹)" value={form.income_max} onChange={(e) => setForm({ ...form, income_max: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      <input placeholder="Gender (e.g. female)" value={form.gender_req} onChange={(e) => setForm({ ...form, gender_req: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      <input placeholder="Social category (sc, st, obc)" value={form.social_category_req} onChange={(e) => setForm({ ...form, social_category_req: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      <input placeholder="Education requirement" value={form.education_req} onChange={(e) => setForm({ ...form, education_req: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      <input placeholder="Occupation (farmer, student)" value={form.occupation_req} onChange={(e) => setForm({ ...form, occupation_req: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                      <select value={form.residence_req} onChange={(e) => setForm({ ...form, residence_req: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                        <option value="">Rural or Urban (Any)</option>
                        <option value="rural">Rural only</option>
                        <option value="urban">Urban only</option>
                      </select>
                      <select value={form.disability_req} onChange={(e) => setForm({ ...form, disability_req: e.target.value })} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                        <option value="">Disability (Any)</option>
                        <option value="true">Persons with disability only</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Benefit Amount Summary</label>
                    <input value={form.benefit_amount} onChange={(e) => setForm({ ...form, benefit_amount: e.target.value })} placeholder="e.g. ₹6,000/year" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Last Verified Date</label>
                    <input type="date" value={form.checked_at} onChange={(e) => setForm({ ...form, checked_at: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Benefits and Financial Assistance</label>
                    <textarea rows={2} value={form.benefits_full} onChange={(e) => setForm({ ...form, benefits_full: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Application Procedure (one step per line)</label>
                    <textarea rows={3} value={form.application_steps} onChange={(e) => setForm({ ...form, application_steps: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Required Documents (one per line)</label>
                    <textarea rows={3} value={form.documents_required} onChange={(e) => setForm({ ...form, documents_required: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Optional Documents (one per line)</label>
                    <textarea rows={3} value={form.optional_documents} onChange={(e) => setForm({ ...form, optional_documents: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Scheme-Specific Conditions</label>
                    <textarea rows={2} value={form.conditions_full} onChange={(e) => setForm({ ...form, conditions_full: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Application Start Date</label>
                    <input value={form.application_start_date} onChange={(e) => setForm({ ...form, application_start_date: e.target.value })} placeholder="Open year-round / YYYY-MM-DD" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Application Deadline</label>
                    <input value={form.application_deadline} onChange={(e) => setForm({ ...form, application_deadline: e.target.value })} placeholder="YYYY-MM-DD or Rolling" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Renewal Information</label>
                    <input value={form.renewal_info} onChange={(e) => setForm({ ...form, renewal_info: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Official Website URL</label>
                    <input value={form.official_website} onChange={(e) => setForm({ ...form, official_website: e.target.value })} placeholder="https://..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Official Application URL</label>
                    <input value={form.apply_url} onChange={(e) => setForm({ ...form, apply_url: e.target.value })} placeholder="https://..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Official Reference / Source URL</label>
                    <input value={form.source_url} onChange={(e) => setForm({ ...form, source_url: e.target.value })} placeholder="https://www.myscheme.gov.in/..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setPreviewOpen((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Eye className="h-3.5 w-3.5" />
                {previewOpen ? "Back to Edit" : "Preview"}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canEdit || saving}
                  onClick={() => void handleSaveScheme("draft")}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={!canEdit || saving}
                  onClick={() => void handleSaveScheme("published")}
                  className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  {saving ? "Saving..." : "Publish Scheme"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.mode === "delete"
            ? "Delete / Archive Scheme"
            : confirmTarget?.mode === "archive"
              ? "Archive Scheme"
              : "Restore Scheme"
        }
        message={
          confirmTarget?.mode === "delete"
            ? `Remove "${confirmTarget.title}" from the live website? Custom schemes are permanently deleted; base catalog schemes are archived and can be restored.`
            : confirmTarget?.mode === "archive"
              ? `Hide "${confirmTarget?.title}" from the public SchemeSaathi site? You can restore it anytime.`
              : `Publish "${confirmTarget?.title}" back to the live public SchemeSaathi site?`
        }
        confirmLabel={
          confirmTarget?.mode === "delete" ? "Confirm Delete" : confirmTarget?.mode === "archive" ? "Archive" : "Restore"
        }
        danger={confirmTarget?.mode === "delete"}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleConfirmAction()}
      />

      <ConfirmDialog
        open={confirmImportOpen}
        title="Confirm Bulk Scheme Import"
        message={
          validation
            ? `Commit ${validation.valid_count} valid records (${validation.add_count} new, ${validation.update_count} updates) into the central SchemeSaathi database? ${validation.invalid_count} invalid and ${validation.skipped_count} skipped records will not be imported.`
            : ""
        }
        confirmLabel="Commit Import"
        onCancel={() => setConfirmImportOpen(false)}
        onConfirm={() => void runBulkCommit()}
      />
    </div>
  );
}
