import {
  Accessibility,
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileBadge2,
  FileCheck2,
  FileSearch,
  FileText,
  FolderOpen,
  GraduationCap,
  Home,
  IdCard,
  Lock,
  ScanText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch, getAuthHeaders } from "../api";
import { useSchemeCardTranslations } from "../hooks/useSchemeCardTranslations";
import { formatNumber, t, tDocType } from "../i18n";
import { safeHttpUrl } from "../utils/urls";
import type {
  DiagnosisResult,
  DocumentType,
  Lang,
  Scheme,
  User,
  VaultDocument,
} from "../types";

interface VaultViewProps {
  user: User | null;
  lang: Lang;
  schemes: Scheme[];
  onRequireAuth: () => void;
}

const VAULT_FEATURES = [
  { icon: Lock, color: "text-accent", bg: "bg-accent-soft", titleKey: "vault.feat_1_title", descKey: "vault.feat_1_desc" },
  { icon: ScanText, color: "text-ok", bg: "bg-ok-soft", titleKey: "vault.feat_2_title", descKey: "vault.feat_2_desc" },
  { icon: ClipboardCheck, color: "text-warn", bg: "bg-warn-soft", titleKey: "vault.feat_3_title", descKey: "vault.feat_3_desc" },
  { icon: FolderOpen, color: "text-ink", bg: "bg-surface-muted", titleKey: "vault.feat_4_title", descKey: "vault.feat_4_desc" },
];

const STORABLE_DOC_CATEGORIES = [
  { icon: IdCard, labelKey: "vault.cat_id", hintKey: "vault.cat_id_hint" },
  { icon: Banknote, labelKey: "vault.cat_income", hintKey: "vault.cat_income_hint" },
  { icon: Users, labelKey: "vault.cat_caste", hintKey: "vault.cat_caste_hint" },
  { icon: Home, labelKey: "vault.cat_res", hintKey: "vault.cat_res_hint" },
  { icon: GraduationCap, labelKey: "vault.cat_edu", hintKey: "vault.cat_edu_hint" },
  { icon: FileBadge2, labelKey: "vault.cat_ration", hintKey: "vault.cat_ration_hint" },
  { icon: Accessibility, labelKey: "vault.cat_disability", hintKey: "vault.cat_disability_hint" },
  { icon: FileCheck2, labelKey: "vault.cat_other", hintKey: "vault.cat_other_hint" },
];

const VAULT_STEPS = [
  { numKey: "vault.step_1_num", titleKey: "vault.step_1_title", descKey: "vault.step_1_desc", icon: Upload },
  { numKey: "vault.step_2_num", titleKey: "vault.step_2_title", descKey: "vault.step_2_desc", icon: ScanText },
  { numKey: "vault.step_3_num", titleKey: "vault.step_3_title", descKey: "vault.step_3_desc", icon: ClipboardCheck },
];

const SECURITY_POINT_KEYS = [
  "vault.sec_1",
  "vault.sec_2",
  "vault.sec_3",
  "vault.sec_4",
  "vault.sec_5",
  "vault.sec_6",
];

export function VaultView({ user, lang, schemes, onRequireAuth }: VaultViewProps) {
  const { getLocalizedScheme } = useSchemeCardTranslations(schemes, lang);
  const [subTab, setSubTab] = useState<"vault" | "rejection">("vault");
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
  const [maxMb, setMaxMb] = useState(5);
  const [ocrEngine, setOcrEngine] = useState("multimodal-ai");
  const [persistentKey, setPersistentKey] = useState(true);

  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadType, setUploadType] = useState("auto");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadNote, setUploadNote] = useState("");
  const [docActionMsg, setDocActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Secure document viewer modal state
  const [viewingDoc, setViewingDoc] = useState<VaultDocument | null>(null);
  const [viewingUrl, setViewingUrl] = useState<string | null>(null);
  const [viewingError, setViewingError] = useState("");
  const [viewingLoading, setViewingLoading] = useState(false);

  // Rejection diagnosis state
  const [rejText, setRejText] = useState("");
  const [rejScheme, setRejScheme] = useState("");
  const [rejUploading, setRejUploading] = useState(false);
  const [rejUploadMsg, setRejUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagError, setDiagError] = useState("");
  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);
  const [copiedAppeal, setCopiedAppeal] = useState(false);

  const loadMeta = async () => {
    try {
      const meta = await apiFetch<{
        document_types: DocumentType[];
        max_upload_mb: number;
        ocr_engine: string;
        persistent_encryption: boolean;
      }>("/api/document-types");
      setDocTypes(meta.document_types || []);
      setMaxMb(meta.max_upload_mb || 5);
      setOcrEngine(meta.ocr_engine || "disabled");
      setPersistentKey(Boolean(meta.persistent_encryption));
    } catch {
      // ignore
    }
  };

  const loadDocs = async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ documents: VaultDocument[] }>("/api/documents");
      setDocuments(res.documents || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    if (user) {
      loadDocs();
    } else {
      setDocuments([]);
    }
  }, [user]);

  useEffect(() => {
    return () => {
      if (viewingUrl) URL.revokeObjectURL(viewingUrl);
    };
  }, [viewingUrl]);

  const fileToBase64 = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const idx = result.indexOf(",");
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(new Error(t(lang, "vault.err_read")));
      reader.readAsDataURL(file);
    });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) {
      onRequireAuth();
      e.target.value = "";
      return;
    }
    const allowed = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"]);
    if (!allowed.has(file.type)) {
      setUploadError(t(lang, "vault.err_format"));
      e.target.value = "";
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setUploadError(t(lang, "vault.err_size", { max: maxMb }));
      e.target.value = "";
      return;
    }
    setUploading(true);
    setUploadError("");
    setUploadNote("");
    setDocActionMsg(null);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch<{ document: VaultDocument }>("/api/documents", {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          title: uploadTitle.trim() || file.name,
          doc_type: uploadType,
          mime_type: file.type || "application/octet-stream",
          data_base64: dataBase64,
        }),
      });
      setDocuments((prev) => [res.document, ...prev]);
      setUploadTitle("");
      const rawLabel = docTypes.find((dt) => dt.id === res.document.doc_type)?.label || res.document.doc_type;
      const detectedLabel = tDocType(lang, res.document.doc_type, rawLabel);
      setUploadNote(t(lang, "vault.upload_ok", { label: detectedLabel }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t(lang, "vault.err_upload"));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDelete = async (doc: VaultDocument) => {
    setDocActionMsg(null);
    try {
      await apiFetch(`/api/documents/${encodeURIComponent(doc.id)}`, { method: "DELETE" });
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      if (viewingDoc?.id === doc.id) closeViewer();
      setDocActionMsg({ ok: true, text: t(lang, "vault.delete_ok", { title: doc.title }) });
    } catch (err) {
      setDocActionMsg({
        ok: false,
        text: err instanceof Error ? err.message : t(lang, "vault.delete_err"),
      });
    }
  };

  const handleViewDoc = async (doc: VaultDocument) => {
    if (viewingUrl) {
      URL.revokeObjectURL(viewingUrl);
      setViewingUrl(null);
    }
    setViewingDoc(doc);
    setViewingError("");
    setViewingLoading(true);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/file`, {
        credentials: "include",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || t(lang, "vault.preview_err"));
      }
      const blob = await res.blob();
      setViewingUrl(URL.createObjectURL(blob));
    } catch (err) {
      setViewingError(err instanceof Error ? err.message : t(lang, "vault.preview_unavailable"));
    } finally {
      setViewingLoading(false);
    }
  };

  const closeViewer = () => {
    if (viewingUrl) URL.revokeObjectURL(viewingUrl);
    setViewingUrl(null);
    setViewingDoc(null);
    setViewingError("");
  };

  const handleDownload = async (doc: VaultDocument) => {
    setDocActionMsg(null);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/file`, {
        credentials: "include",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error(t(lang, "vault.download_err"));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDocActionMsg({
        ok: false,
        text: err instanceof Error ? err.message : t(lang, "vault.download_err"),
      });
    }
  };

  const handleRejectionNoticeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"]);
    if (!allowed.has(file.type)) {
      setRejUploadMsg({ ok: false, text: t(lang, "vault.err_format") });
      e.target.value = "";
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setRejUploadMsg({ ok: false, text: t(lang, "vault.err_size", { max: maxMb }) });
      e.target.value = "";
      return;
    }
    setRejUploading(true);
    setRejUploadMsg(null);
    setDiagError("");
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch<{
        extracted_text: string;
        detected_language: string;
        notice?: string;
      }>("/api/rejection/extract", {
        method: "POST",
        body: JSON.stringify({
          mime_type: file.type || "application/octet-stream",
          data_base64: dataBase64,
        }),
      });
      if (res.extracted_text?.trim()) {
        setRejText(res.extracted_text.trim());
        setRejUploadMsg({
          ok: true,
          text: t(lang, "rejection.extract_ok", { name: file.name, lang: res.detected_language }),
        });
      } else {
        setRejUploadMsg({
          ok: false,
          text: res.notice || t(lang, "rejection.extract_empty"),
        });
      }
    } catch (err) {
      setRejUploadMsg({
        ok: false,
        text: err instanceof Error ? err.message : t(lang, "rejection.extract_err"),
      });
    } finally {
      setRejUploading(false);
      e.target.value = "";
    }
  };

  const runDiagnosisWithSlug = async (slugOverride?: string) => {
    if (!rejText.trim()) return;
    setDiagnosing(true);
    setDiagError("");
    setDiagnosis(null);
    const chosen = slugOverride !== undefined ? slugOverride : rejScheme;
    try {
      const res = await apiFetch<{ diagnosis: DiagnosisResult }>("/api/rejection/diagnose", {
        method: "POST",
        body: JSON.stringify({ text: rejText, scheme_slug: chosen || undefined, lang }),
      });
      setDiagnosis(res.diagnosis);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : t(lang, "rejection.diag_err"));
    } finally {
      setDiagnosing(false);
    }
  };

  const runDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    await runDiagnosisWithSlug();
  };

  const copyAppeal = () => {
    if (!diagnosis?.appeal_draft) return;
    navigator.clipboard.writeText(diagnosis.appeal_draft).then(() => {
      setCopiedAppeal(true);
      setTimeout(() => setCopiedAppeal(false), 2000);
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Main Header & Sub-tab switcher */}
      <div className="flex flex-col gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {t(lang, "vault.title")}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t(lang, "vault.subtitle")}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t(lang, "vault.tabs_aria")}
          className="inline-flex rounded-lg bg-surface-muted p-1 shrink-0"
        >
          <button
            role="tab"
            type="button"
            aria-selected={subTab === "vault"}
            onClick={() => setSubTab("vault")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subTab === "vault" ? "bg-surface text-ink shadow-xs" : "text-ink-secondary hover:text-ink"
            }`}
          >
            {t(lang, "vault.tab_vault")}
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={subTab === "rejection"}
            onClick={() => setSubTab("rejection")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subTab === "rejection" ? "bg-surface text-ink shadow-xs" : "text-ink-secondary hover:text-ink"
            }`}
          >
            {t(lang, "vault.tab_rejection")}
          </button>
        </div>
      </div>

      {subTab === "vault" ? (
        <div className="mt-8 space-y-12">
          {/* A. Introductory Section */}
          <section className="rounded-2xl border border-hairline bg-surface p-6 sm:p-8">
            <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {t(lang, "vault.intro_title")}
            </h2>
            <div className="mt-4 max-w-4xl space-y-3 text-sm leading-relaxed text-ink-secondary">
              <p>{t(lang, "vault.intro_p1")}</p>
              <p>{t(lang, "vault.intro_p2")}</p>
              <p>{t(lang, "vault.intro_p3")}</p>
              <p>{t(lang, "vault.intro_p4")}</p>
            </div>

            {/* B. Four Graphical Feature Cards */}
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {VAULT_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.titleKey}
                    className="rounded-xl border border-hairline bg-canvas p-5 transition-colors hover:border-hairline-strong"
                  >
                    <div className={`inline-flex h-10 w-10 items-center justify-center rounded-lg ${feat.bg}`}>
                      <Icon className={`h-5 w-5 ${feat.color}`} aria-hidden="true" />
                    </div>
                    <h3 className="mt-3.5 font-display text-sm font-semibold text-ink">
                      {t(lang, feat.titleKey)}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                      {t(lang, feat.descKey)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Upload & Management Interface (Functional Vault) */}
          <section className="space-y-6">
            {!persistentKey && (
              <div className="flex items-start gap-2.5 rounded-lg border border-warn/30 bg-warn-soft p-3.5 text-xs text-warn">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t(lang, "vault.session_key_warn")}</span>
              </div>
            )}

            {!user ? (
              <div className="flex flex-col gap-4 rounded-xl border border-hairline bg-surface p-8 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-lg font-semibold text-ink">
                    {t(lang, "vault.signin_title")}
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {t(lang, "vault.signin_sub")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer whitespace-nowrap"
                >
                  {t(lang, "auth.sign_in")}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                {/* Upload panel */}
                <div className="space-y-4 rounded-xl border border-hairline bg-surface p-6 lg:col-span-5">
                  <div className="flex items-center gap-2 text-xs font-medium text-ok">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t(lang, "vault.encrypted_meta", { max: maxMb })}</span>
                  </div>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    {t(lang, "vault.upload_title")}
                  </h2>
                  <div>
                    <label htmlFor="vault-doc-label" className="block text-xs font-medium text-ink-secondary">
                      {t(lang, "vault.label_optional")}
                    </label>
                    <input
                      id="vault-doc-label"
                      type="text"
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      placeholder={t(lang, "vault.label_placeholder")}
                      className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="vault-doc-type" className="block text-xs font-medium text-ink-secondary">
                      {t(lang, "vault.doc_type")}
                    </label>
                    <select
                      id="vault-doc-type"
                      value={uploadType}
                      onChange={(e) => setUploadType(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                    >
                      <option value="auto">{t(lang, "vault.auto_detect")}</option>
                      {docTypes.map((dt) => (
                        <option key={dt.id} value={dt.id}>
                          {tDocType(lang, dt.id, dt.label)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-hairline-strong bg-canvas px-4 py-8 text-center transition-colors hover:border-accent">
                    <Upload className="h-6 w-6 text-accent" aria-hidden="true" />
                    <span className="mt-2 text-sm font-semibold text-ink">
                      {uploading ? t(lang, "vault.uploading") : t(lang, "vault.choose_file")}
                    </span>
                    <span className="mt-1 text-xs text-ink-muted">
                      {ocrEngine === "multimodal-ai"
                        ? t(lang, "vault.ocr_multimodal")
                        : t(lang, "vault.ocr_plain")}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
                      disabled={uploading}
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>

                  {uploadError && (
                    <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                      {uploadError}
                    </p>
                  )}
                  {uploadNote && (
                    <p className="rounded-lg bg-ok-soft px-3 py-2 text-xs font-medium text-ok">
                      {uploadNote}
                    </p>
                  )}
                </div>

                {/* Stored files */}
                <div className="lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-ink">
                      {t(lang, "vault.stored_title")} (<span className="font-mono-num">{formatNumber(lang, documents.length)}</span>)
                    </h2>
                  </div>

                  {docActionMsg && (
                    <p
                      className={`mt-3 rounded-lg px-3 py-2 text-xs font-medium ${
                        docActionMsg.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"
                      }`}
                    >
                      {docActionMsg.text}
                    </p>
                  )}

                  <div className="mt-4 divide-y divide-hairline border-y border-hairline bg-surface">
                    {documents.length === 0 ? (
                      <div className="p-8 text-center text-sm text-ink-secondary">
                        {t(lang, "vault.empty_docs")}
                      </div>
                    ) : (
                      documents.map((doc) => {
                        const rawTypeLabel = docTypes.find((dt) => dt.id === doc.doc_type)?.label || doc.doc_type;
                        const typeLabel = tDocType(lang, doc.doc_type, rawTypeLabel);
                        const isExpanded = expandedId === doc.id;
                        return (
                          <div key={doc.id} className="p-5">
                            <div className="flex items-start justify-between gap-4">
                              <div className="min-w-0">
                                <p className="truncate font-display text-sm font-semibold text-ink">
                                  {doc.title}
                                </p>
                                <p className="mt-0.5 text-xs text-ink-muted">
                                  {typeLabel} · <span className="font-mono-num">{Math.max(1, Math.round(doc.size_bytes / 1024))} KB</span> · {doc.detected_language} · {doc.uploaded_at.slice(0, 10)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleViewDoc(doc)}
                                  aria-label={`${t(lang, "vault.view_doc")}: ${doc.title}`}
                                  title={t(lang, "vault.view_doc")}
                                  className="rounded-lg border border-hairline p-2 text-ink-secondary hover:border-accent hover:text-accent cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownload(doc)}
                                  aria-label={`${t(lang, "vault.download_doc")}: ${doc.title}`}
                                  title={t(lang, "vault.download_doc")}
                                  className="rounded-lg border border-hairline p-2 text-ink-secondary hover:text-ink cursor-pointer"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(doc)}
                                  aria-label={`${t(lang, "vault.delete_doc")}: ${doc.title}`}
                                  title={t(lang, "vault.delete_doc")}
                                  className="rounded-lg border border-hairline p-2 text-ink-secondary hover:border-danger hover:text-danger cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-4">
                              <button
                                type="button"
                                onClick={() => setExpandedId(isExpanded ? null : doc.id)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                {isExpanded ? t(lang, "vault.hide_preview") : t(lang, "vault.view_preview")}
                              </button>
                              {doc.extracted_text && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejText(doc.extracted_text);
                                    setSubTab("rejection");
                                  }}
                                  className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                                >
                                  {t(lang, "vault.send_to_rejection")}
                                </button>
                              )}
                            </div>

                            {isExpanded && (
                              <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-hairline bg-canvas p-3 font-mono text-xs text-ink-secondary">
                                {doc.extracted_text || t(lang, "vault.no_preview")}
                              </pre>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* C. What Documents Can You Store? */}
          <section className="border-t border-hairline pt-10">
            <h2 className="font-display text-xl font-bold tracking-tight text-ink">
              {t(lang, "vault.storable_title")}
            </h2>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {t(lang, "vault.storable_sub")}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {STORABLE_DOC_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                return (
                  <div
                    key={cat.labelKey}
                    className="flex items-start gap-3 rounded-xl border border-hairline bg-surface p-4"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{t(lang, cat.labelKey)}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">{t(lang, cat.hintKey)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* D. How It Works (3 Steps) */}
          <section className="border-t border-hairline pt-10">
            <h2 className="font-display text-xl font-bold tracking-tight text-ink">
              {t(lang, "vault.how_title")}
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
              {VAULT_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div key={step.numKey} className="rounded-xl border border-hairline bg-surface p-6">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-solid text-solid-ink">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <p className="text-xs font-semibold text-accent">{t(lang, step.numKey)}</p>
                    </div>
                    <h3 className="mt-4 font-display text-base font-semibold text-ink">
                      {t(lang, step.titleKey)}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                      {t(lang, step.descKey)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* E. Privacy and Security Information */}
          <section className="rounded-2xl border border-hairline bg-surface p-6 sm:p-8">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-ok" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-ink">
                {t(lang, "vault.security_title")}
              </h2>
            </div>
            <ul className="mt-4 grid grid-cols-1 gap-3 text-sm text-ink-secondary md:grid-cols-2">
              {SECURITY_POINT_KEYS.map((key) => (
                <li key={key} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
                  <span>{t(lang, key)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        /* Rejection Notice Helper */
        <div className="mt-8 space-y-8">
          {/* Rejection Helper Introductory Explanation */}
          <section className="rounded-2xl border border-hairline bg-surface p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-semibold text-accent">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>{t(lang, "rejection.kicker")}</span>
            </div>
            <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {t(lang, "rejection.title")}
            </h2>
            <p className="mt-3 max-w-4xl text-sm leading-relaxed text-ink-secondary">
              {t(lang, "rejection.p1")}
            </p>
            <p className="mt-2 max-w-4xl text-sm leading-relaxed text-ink-secondary">
              {t(lang, "rejection.p2")}
            </p>

            {/* 3-step graphical explanation */}
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                { num: "01.", icon: Upload, textKey: "rejection.step_1" },
                { num: "02.", icon: FileSearch, textKey: "rejection.step_2" },
                { num: "03.", icon: Sparkles, textKey: "rejection.step_3" },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.num} className="flex items-start gap-3 rounded-xl border border-hairline bg-canvas p-4">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                    <p className="text-sm leading-snug text-ink">
                      <span className="font-mono-num mr-1.5 text-xs font-semibold text-accent">{item.num}</span>
                      {t(lang, item.textKey)}
                    </p>
                  </div>
                );
              })}
            </div>

            <p className="mt-4 text-xs text-ink-muted">
              {t(lang, "rejection.note")}
            </p>
          </section>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <form onSubmit={runDiagnosis} className="space-y-4 rounded-xl border border-hairline bg-surface p-6 lg:col-span-5">
              <h3 className="font-display text-lg font-semibold text-ink">
                {t(lang, "rejection.form_title")}
              </h3>
              <p className="text-xs leading-relaxed text-ink-secondary">
                {t(lang, "rejection.form_sub")}
              </p>

              {/* Direct upload for rejection notice */}
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-hairline-strong bg-canvas px-4 py-5 text-center transition-colors hover:border-accent">
                <Upload className="h-5 w-5 text-accent" aria-hidden="true" />
                <span className="mt-1.5 text-xs font-semibold text-ink">
                  {rejUploading ? t(lang, "rejection.uploading_ocr") : t(lang, "rejection.upload_notice")}
                </span>
                <span className="mt-0.5 text-[11px] text-ink-muted">
                  {t(lang, "rejection.upload_meta", { max: maxMb })}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
                  disabled={rejUploading}
                  onChange={handleRejectionNoticeUpload}
                  className="sr-only"
                />
              </label>

              {rejUploadMsg && (
                <p
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    rejUploadMsg.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"
                  }`}
                >
                  {rejUploadMsg.text}
                </p>
              )}

              <div>
                <label htmlFor="rej-scheme" className="block text-xs font-medium text-ink-secondary">
                  {t(lang, "rejection.scheme_optional")}
                </label>
                <select
                  id="rej-scheme"
                  value={rejScheme}
                  onChange={(e) => setRejScheme(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "rejection.detect_from_notice")}</option>
                  {schemes.map((raw) => {
                    const s = getLocalizedScheme(raw);
                    return (
                      <option key={s.slug} value={s.slug}>
                        {s.display_title}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label htmlFor="rej-text" className="block text-xs font-medium text-ink-secondary">
                  {t(lang, "rejection.notice_label")}
                </label>
                <textarea
                  id="rej-text"
                  rows={6}
                  required
                  value={rejText}
                  onChange={(e) => setRejText(e.target.value)}
                  placeholder={t(lang, "rejection.notice_placeholder")}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              {documents.length > 0 && (
                <div>
                  <p className="text-xs text-ink-muted">{t(lang, "rejection.pull_from_vault")}</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {documents.slice(0, 3).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setRejText(d.extracted_text || "")}
                        className="rounded-md border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink hover:border-accent cursor-pointer"
                      >
                        {d.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {diagError && (
                <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                  {diagError}
                </p>
              )}

              <button
                type="submit"
                disabled={diagnosing || rejText.trim().length < 8}
                className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
              >
                {diagnosing ? t(lang, "rejection.analyzing") : t(lang, "rejection.diagnose_btn")}
              </button>
            </form>

            <div className="lg:col-span-7">
              {!diagnosis ? (
                <div className="flex h-full min-h-[300px] flex-col items-center justify-center rounded-xl border border-hairline bg-surface p-8 text-center">
                  <p className="font-display text-base font-semibold text-ink">
                    {t(lang, "rejection.empty_title")}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-ink-muted">
                    {t(lang, "rejection.empty_sub")}
                  </p>
                </div>
              ) : (
                <div className="space-y-6 rounded-xl border border-hairline bg-surface p-6">
                  <div className="border-b border-hairline pb-4">
                    <p
                      className={`text-xs font-semibold ${
                        diagnosis.severity === "fixable"
                          ? "text-ok"
                          : diagnosis.severity === "verification_needed"
                            ? "text-warn"
                            : "text-danger"
                      }`}
                    >
                      {diagnosis.severity === "fixable"
                        ? t(lang, "rejection.severity_fixable")
                        : diagnosis.severity === "verification_needed"
                          ? t(lang, "rejection.severity_verification")
                          : t(lang, "rejection.severity_ineligible")}
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold text-ink">
                      {diagnosis.probable_issue}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                      {diagnosis.plain_explanation}
                    </p>
                  </div>

                  {(diagnosis.scheme_identification_status === "unknown" ||
                    diagnosis.scheme_identification_status === "multiple_matches") && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                      <p className="font-semibold">
                        {diagnosis.scheme_identification_status === "multiple_matches"
                          ? t(lang, "rejection.id_multiple_title")
                          : t(lang, "rejection.id_unknown_title")}
                      </p>
                      <p>
                        {diagnosis.identification_note ||
                          (diagnosis.scheme_identification_status === "multiple_matches"
                            ? t(lang, "rejection.id_multiple_note")
                            : t(lang, "rejection.id_unknown_note"))}
                      </p>
                      {diagnosis.possible_matches && diagnosis.possible_matches.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {diagnosis.possible_matches.map((pm) => (
                            <button
                              key={pm.slug}
                              type="button"
                              onClick={() => {
                                setRejScheme(pm.slug);
                                void runDiagnosisWithSlug(pm.slug);
                              }}
                              className="rounded-md border border-amber-600/35 bg-white/80 dark:bg-black/20 px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent cursor-pointer"
                            >
                              {pm.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <h4 className="font-display text-sm font-semibold text-ink">
                      {t(lang, "rejection.next_steps")}
                    </h4>
                    <ol className="mt-2 space-y-2">
                      {diagnosis.next_steps.map((step, idx) => (
                        <li key={idx} className="flex gap-2.5 text-sm text-ink-secondary">
                          <span className="font-mono-num text-xs font-semibold text-accent pt-0.5">
                            0{idx + 1}.
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {diagnosis.documents_to_prepare.length > 0 && (
                    <div>
                      <h4 className="font-display text-sm font-semibold text-ink">
                        {t(lang, "rejection.docs_ready")}
                      </h4>
                      <p className="mt-1 text-sm text-ink-secondary">
                        {diagnosis.documents_to_prepare.join(" · ")}
                      </p>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <h4 className="font-display text-sm font-semibold text-ink">
                        {t(lang, "rejection.appeal_draft")}
                      </h4>
                      <button
                        type="button"
                        onClick={copyAppeal}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline cursor-pointer"
                      >
                        {copiedAppeal ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedAppeal ? t(lang, "rejection.copied") : t(lang, "rejection.copy_draft")}
                      </button>
                    </div>
                    <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-hairline bg-canvas p-4 font-mono text-xs leading-relaxed text-ink">
                      {diagnosis.appeal_draft}
                    </pre>
                  </div>

                  {(() => {
                    const safeOfficialUrl = safeHttpUrl(diagnosis.official_link);
                    if (!safeOfficialUrl) return null;
                    return (
                      <a
                        href={safeOfficialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                      >
                        {diagnosis.official_link_label === "scheme_info_page"
                          ? t(lang, "rejection.open_info_page", { url: safeOfficialUrl })
                          : diagnosis.official_link_label === "general_portal"
                            ? t(lang, "rejection.open_general_portal", { url: safeOfficialUrl })
                            : t(lang, "rejection.open_portal", { url: safeOfficialUrl })}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Document Viewer Modal */}
      {viewingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="vault-viewer-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={closeViewer}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-hairline px-6 py-4">
              <div className="min-w-0">
                <h3 id="vault-viewer-title" className="truncate font-display text-base font-bold text-ink">
                  {viewingDoc.title}
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {viewingDoc.filename} · {Math.max(1, Math.round(viewingDoc.size_bytes / 1024))} KB · {viewingDoc.detected_language}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(viewingDoc)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline px-3 py-1.5 text-xs font-semibold text-ink hover:border-hairline-strong cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t(lang, "common.download")}
                </button>
                <button
                  type="button"
                  onClick={closeViewer}
                  aria-label={t(lang, "vault.close_preview_aria")}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-6">
              {viewingLoading ? (
                <p className="py-12 text-center text-sm text-ink-secondary">
                  {t(lang, "vault.decrypting")}
                </p>
              ) : viewingError ? (
                <p className="rounded-lg bg-danger-soft p-4 text-sm text-danger">
                  {viewingError}
                </p>
              ) : viewingUrl && viewingDoc.mime_type.startsWith("image/") ? (
                <img
                  src={viewingUrl}
                  alt={viewingDoc.title}
                  className="mx-auto max-h-[55vh] rounded-lg border border-hairline object-contain"
                />
              ) : viewingUrl && viewingDoc.mime_type === "application/pdf" ? (
                <iframe
                  src={viewingUrl}
                  title={viewingDoc.title}
                  className="h-[55vh] w-full rounded-lg border border-hairline"
                />
              ) : null}

              <div className="mt-5">
                <p className="text-xs font-semibold text-ink">{t(lang, "vault.ocr_review_note")}</p>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-hairline bg-canvas p-3 font-mono text-xs text-ink-secondary">
                  {viewingDoc.extracted_text || t(lang, "vault.no_preview")}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
