import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { evaluateEligibility } from "./eligibility.ts";
import {
  GeminiApiError,
  generateSchemeChat,
  resolveActiveGeminiConfig,
  resolveThinkingLevel,
  synthesizeSpeechWithGemini,
  testGeminiConnection,
} from "./gemini.ts";
import {
  getAllSchemes,
  getBaseSchemesFromCache,
  getCatalogMeta,
  getSchemeBySlug,
  invalidateSchemeCatalog,
  searchRelevantSchemesForQuery,
} from "./schemeLoader.ts";
import { computeBenefitGapIntelligence } from "./benefitGap.ts";
import {
  checkSchemeOfficialUrl,
  computeSchemeTrust,
  computeTrustDashboardSummary,
} from "./trustSystem.ts";
import {
  DEFAULT_SYSTEM_PROMPT,
  addAudit,
  decryptSecret,
  defaultAnalytics,
  defaultCmsContent,
  defaultComparatorSettings,
  defaultIntegrations,
  defaultSiteSettings,
  encryptSecret,
  getBackupsDir,
  getCmsMediaDir,
  getDb,
  getMediaDir,
  getVideoTmpDir,
  hasPersistentDocumentKey,
  isAllowedOfficialUrl,
  isSafeHttpUrl,
  maskSecret,
  nowIso,
  saveDb,
  trackAnalytics,
  uid,
} from "./store.ts";
import type {
  AdminRole,
  AiPromptVersionEntry,
  AnnouncementItem,
  BackupRecord,
  CitizenProfile,
  CmsContent,
  DocumentRequirementLevel,
  DocumentRequirementOverride,
  EligibilityRule,
  IntroMediaMeta,
  Lang,
  SchemeRecord,
  UserRecord,
  VideoUploadSession,
} from "./types.ts";

export interface AdminRouteDeps {
  requireAdmin: (req: Request, res: Response, next: NextFunction) => void;
  requireCsrf: (req: Request, res: Response, next: NextFunction) => void;
  rateLimit: (maxPerMin: number) => (req: Request, res: Response, next: NextFunction) => void;
  safeUser: (u: UserRecord) => Record<string, unknown>;
}

interface AuthedAdminReq extends Request {
  user?: UserRecord;
}

const MAX_VIDEO_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const MAX_VIDEO_CHUNK_BYTES = 16 * 1024 * 1024; // 16 MB per HTTP chunk (client uploads 5 MB chunks)
const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
  "video/x-matroska",
]);
const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
]);

function effectiveAdminRole(user?: UserRecord): AdminRole {
  if (!user || user.role !== "admin") return "viewer";
  return user.admin_role || "super_admin";
}

function requireRole(...allowed: AdminRole[]) {
  return (req: AuthedAdminReq, res: Response, next: NextFunction) => {
    const role = effectiveAdminRole(req.user);
    if (role === "super_admin" || allowed.includes(role)) {
      return next();
    }
    return res.status(403).json({
      error: `Insufficient admin permissions. Required role: ${allowed.join(" or ")}.`,
    });
  };
}

function sanitizeSlug(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function safeResolveWithin(baseDir: string, fileName: string): string | null {
  const safeBase = path.basename(fileName);
  if (!safeBase || safeBase === "." || safeBase === "..") return null;
  const resolved = path.resolve(baseDir, safeBase);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function safeUrl(raw: unknown): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  return isSafeHttpUrl(s) ? s : "";
}

function splitLinesOrCsv(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 100);
  }
  return String(raw || "")
    .split(/[\n,]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 100);
}

function splitLines(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 100);
  }
  return String(raw || "")
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 100);
}

function pushSchemeVersion(opts: {
  slug: string;
  title: string;
  adminEmail: string;
  reason: string;
  action: "create" | "update" | "import" | "archive" | "restore" | "publish" | "eligibility";
  prev: SchemeRecord | null;
  next: SchemeRecord;
}) {
  const db = getDb();
  if (!db.scheme_versions) db.scheme_versions = [];
  db.scheme_versions.unshift({
    id: uid("sv"),
    slug: opts.slug,
    scheme_title: opts.title,
    admin_email: opts.adminEmail,
    reason: opts.reason.slice(0, 200),
    action: opts.action,
    previous_snapshot: opts.prev ? JSON.parse(JSON.stringify(opts.prev)) : null,
    updated_snapshot: JSON.parse(JSON.stringify(opts.next)),
    created_at: nowIso(),
  });
  if (db.scheme_versions.length > 300) {
    db.scheme_versions.length = 300;
  }
}

function normalizeSchemeInput(
  body: Record<string, unknown>,
  existing?: SchemeRecord | null,
  adminEmail = "admin"
): { record?: SchemeRecord; errors: string[] } {
  const errors: string[] = [];

  // Support both internal SchemeRecord and raw schemes.json field names
  const rawTitle =
    typeof body.title === "object" && body.title !== null
      ? (body.title as Record<string, unknown>).en
      : body.title ?? body.name;
  const titleEn = String(rawTitle ?? existing?.title.en ?? "").trim();
  if (!titleEn || titleEn.length < 2) {
    errors.push("Scheme name is required (at least 2 characters).");
  }

  const rawSlug = String(body.slug ?? body.id ?? existing?.slug ?? titleEn);
  const slug = sanitizeSlug(rawSlug);
  if (!slug) {
    errors.push("Valid scheme ID/slug is required.");
  }

  const rawSourceUrl = String(body.source_url ?? body.link ?? existing?.source_url ?? "").trim();
  const rawApplyUrl = String(body.apply_url ?? rawSourceUrl ?? existing?.apply_url ?? "").trim();
  const rawOfficialSite = String(body.official_website ?? rawSourceUrl ?? existing?.official_website ?? "").trim();

  if (rawSourceUrl && !isSafeHttpUrl(rawSourceUrl)) {
    errors.push("Official reference/source URL must start with http:// or https://.");
  }
  if (rawApplyUrl && !isSafeHttpUrl(rawApplyUrl)) {
    errors.push("Official application URL must start with http:// or https://.");
  }
  if (rawOfficialSite && !isSafeHttpUrl(rawOfficialSite)) {
    errors.push("Official website URL must start with http:// or https://.");
  }

  if (errors.length > 0) {
    return { errors };
  }

  const titleHi =
    typeof body.title === "object" && body.title !== null
      ? String((body.title as Record<string, unknown>).hi || existing?.title.hi || titleEn).trim()
      : existing?.title.hi || titleEn;
  const titleBn =
    typeof body.title === "object" && body.title !== null
      ? String((body.title as Record<string, unknown>).bn || existing?.title.bn || titleEn).trim()
      : existing?.title.bn || titleEn;

  const isStateRaw = body.is_state_scheme;
  const govLevel = String(body.government_level || "").toLowerCase();
  const stateOrMinistryRaw = String(
    body.state_or_ministry ??
      (govLevel === "state" ? body.state : body.ministry) ??
      existing?.state_or_ministry ??
      existing?.ministry ??
      "Government of India"
  ).trim();
  const isStateScheme =
    typeof isStateRaw === "boolean"
      ? isStateRaw
      : govLevel === "state"
        ? true
        : govLevel === "central"
          ? false
          : existing?.is_state_scheme ?? false;
  const stateVal = isStateScheme
    ? String(body.state || stateOrMinistryRaw || existing?.state || "All India").trim()
    : "All India";
  const ministryVal = String(body.ministry || stateOrMinistryRaw || existing?.ministry || "Government of India").trim();

  const detailsFull = String(body.details_full ?? body.details ?? body.description ?? existing?.details_full ?? existing?.summary.en ?? "").trim();
  const rawSummaryEn =
    typeof body.summary === "object" && body.summary !== null
      ? String((body.summary as Record<string, unknown>).en || "").trim()
      : String(body.summary || "").trim();
  const summaryEn = rawSummaryEn || detailsFull.slice(0, 240) || `Government scheme offered by ${ministryVal}.`;

  const benefitsFull = String(body.benefits_full ?? body.benefits ?? existing?.benefits_full ?? existing?.benefit.en ?? "").trim();
  const rawBenefitEn =
    typeof body.benefit === "object" && body.benefit !== null
      ? String((body.benefit as Record<string, unknown>).en || "").trim()
      : String(body.benefit || "").trim();
  const benefitEn = rawBenefitEn || benefitsFull.slice(0, 240) || "Check official portal for benefit details.";

  const eligibilityFull = String(body.eligibility_full ?? body.eligibility ?? existing?.eligibility_full ?? existing?.eligibility_summary ?? "").trim();
  const eligibilitySummary = String(body.eligibility_summary ?? (eligibilityFull ? eligibilityFull.slice(0, 280) : existing?.eligibility_summary ?? "")).trim();

  const documentsFull = String(body.documents_full ?? (typeof body.documents === "string" ? body.documents : "") ?? existing?.documents_full ?? "").trim();
  const docsRequired =
    Array.isArray(body.documents_required) || typeof body.documents_required === "string"
      ? splitLinesOrCsv(body.documents_required)
      : existing?.documents_required || (documentsFull ? splitLines(documentsFull).slice(0, 20) : []);

  const optionalDocs =
    body.optional_documents !== undefined
      ? splitLinesOrCsv(body.optional_documents)
      : existing?.optional_documents;

  const howToApplyFull = String(body.how_to_apply_full ?? body.how_to_apply ?? existing?.how_to_apply_full ?? "").trim();
  const applicationSteps =
    body.application_steps !== undefined
      ? splitLines(body.application_steps)
      : existing?.application_steps?.length
        ? existing.application_steps
        : howToApplyFull
          ? splitLines(howToApplyFull).slice(0, 12)
          : [];

  const statusRaw = String(body.status ?? existing?.status ?? (existing?.active === false ? "archived" : "published")).toLowerCase();
  const status: "published" | "draft" | "archived" =
    statusRaw === "draft" ? "draft" : statusRaw === "archived" ? "archived" : "published";

  const eligibilityRules: EligibilityRule[] = Array.isArray(body.eligibility_rules)
    ? (body.eligibility_rules as EligibilityRule[]).filter((r) => r && r.field && r.op)
    : existing?.eligibility_rules || [];

  const record: SchemeRecord = {
    slug,
    category: String(body.category ?? existing?.category ?? "social_welfare").trim() || "social_welfare",
    ministry: ministryVal,
    state_or_ministry: isStateScheme ? stateVal : ministryVal,
    state: stateVal,
    district: String(body.district ?? existing?.district ?? "").trim() || undefined,
    department: String(body.department ?? existing?.department ?? "").trim() || undefined,
    objective: String(body.objective ?? existing?.objective ?? "").trim() || undefined,
    is_state_scheme: isStateScheme,
    checked_at: String(body.checked_at ?? existing?.checked_at ?? nowIso().slice(0, 10)).slice(0, 30),
    source_url: rawSourceUrl || "https://www.myscheme.gov.in",
    apply_url: rawApplyUrl || rawSourceUrl || "https://www.myscheme.gov.in",
    official_website: rawOfficialSite || undefined,
    application_start_date: String(body.application_start_date ?? existing?.application_start_date ?? "").trim() || undefined,
    application_deadline: String(body.application_deadline ?? existing?.application_deadline ?? "").trim() || undefined,
    renewal_info: String(body.renewal_info ?? existing?.renewal_info ?? "").trim() || undefined,
    translation_reviewed: Boolean(body.translation_reviewed ?? existing?.translation_reviewed ?? false),
    active: status === "published",
    status,
    is_custom: existing ? Boolean(existing.is_custom) : true,
    updated_by: adminEmail,
    updated_at: nowIso(),
    title: { en: titleEn, hi: titleHi, bn: titleBn },
    summary: {
      en: summaryEn,
      hi:
        typeof body.summary === "object" && body.summary !== null
          ? String((body.summary as Record<string, unknown>).hi || existing?.summary.hi || summaryEn).trim()
          : existing?.summary.hi || summaryEn,
      bn:
        typeof body.summary === "object" && body.summary !== null
          ? String((body.summary as Record<string, unknown>).bn || existing?.summary.bn || summaryEn).trim()
          : existing?.summary.bn || summaryEn,
    },
    benefit: {
      en: benefitEn,
      hi:
        typeof body.benefit === "object" && body.benefit !== null
          ? String((body.benefit as Record<string, unknown>).hi || existing?.benefit.hi || benefitEn).trim()
          : existing?.benefit.hi || benefitEn,
      bn:
        typeof body.benefit === "object" && body.benefit !== null
          ? String((body.benefit as Record<string, unknown>).bn || existing?.benefit.bn || benefitEn).trim()
          : existing?.benefit.bn || benefitEn,
    },
    benefit_amount: String(body.benefit_amount ?? existing?.benefit_amount ?? "").trim(),
    eligibility_summary: eligibilitySummary,
    eligibility_rules: eligibilityRules,
    eligibility_groups:
      body.eligibility_groups !== undefined
        ? splitLinesOrCsv(body.eligibility_groups)
        : existing?.eligibility_groups || [],
    documents_required: docsRequired,
    optional_documents: optionalDocs,
    conditions_full: String(body.conditions_full ?? existing?.conditions_full ?? "").trim() || undefined,
    application_steps: applicationSteps,
    faqs: Array.isArray(body.faqs) ? (body.faqs as { q: string; a: string }[]) : existing?.faqs || [],
    tags: body.tags !== undefined ? splitLinesOrCsv(body.tags) : existing?.tags || [],
    details_full: detailsFull,
    benefits_full: benefitsFull,
    eligibility_full: eligibilityFull,
    exclusions_full: String(body.exclusions_full ?? body.exclusions ?? existing?.exclusions_full ?? "").trim(),
    documents_full: documentsFull,
    how_to_apply_full: howToApplyFull,
    important_instructions: String(body.important_instructions ?? existing?.important_instructions ?? "").trim() || undefined,
    explore_categories:
      body.explore_categories !== undefined
        ? splitLinesOrCsv(body.explore_categories)
        : existing?.explore_categories || [String(body.category ?? existing?.category ?? "social_welfare")],
  };

  return { record, errors: [] };
}

function buildConfigExportSecretFree() {
  const db = getDb();
  const ai = db.ai_config;
  return {
    exported_at: nowIso(),
    site_settings: db.site_settings || defaultSiteSettings(),
    comparator_settings: db.comparator_settings || defaultComparatorSettings(),
    announcements: db.announcements || [],
    document_overrides: db.document_overrides || [],
    knowledge: db.knowledge || [],
    categories: db.categories || [],
    ai_config: ai
      ? {
          provider: ai.provider,
          model: ai.model,
          system_prompt: ai.system_prompt,
          personality: ai.personality,
          default_language: ai.default_language,
          max_response_length: ai.max_response_length,
          thinking_level: ai.thinking_level,
          rate_limit_per_min: ai.rate_limit_per_min,
          response_behavior: ai.response_behavior,
          active: ai.active,
          // Never export raw/encrypted API keys
        }
      : null,
    integrations: (db.integrations || defaultIntegrations()).map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      enabled: i.enabled,
      adapter_type: i.adapter_type,
      permissions: i.permissions,
    })),
  };
}

export function registerAdminRoutes(app: Express, deps: AdminRouteDeps) {
  const { requireAdmin, requireCsrf, rateLimit, safeUser } = deps;

  // ---------- 1. OVERVIEW DASHBOARD ----------
  app.get("/api/admin/overview", requireAdmin, (_req: AuthedAdminReq, res) => {
    const db = getDb();
    const allSchemes = getAllSchemes();
    const centralCount = allSchemes.filter((s) => !s.is_state_scheme && s.active).length;
    const stateCount = allSchemes.filter((s) => s.is_state_scheme && s.active).length;
    const draftCount = allSchemes.filter((s) => s.status === "draft").length;
    const archivedCount = allSchemes.filter((s) => s.status === "archived" || !s.active).length;
    const savedTotal = Object.values(db.saved || {}).reduce((acc, arr) => acc + arr.length, 0);
    const checklistTotal =
      Object.values(db.smart_checklists || {}).reduce((acc, arr) => acc + arr.length, 0) +
      (db.document_overrides?.filter((d) => !d.archived).length || 0);
    const comparisonTotal = Object.values(db.saved_comparisons || {}).reduce(
      (acc, arr) => acc + arr.length,
      0
    );
    const activeIntegrations = (db.integrations || defaultIntegrations()).filter((i) => i.enabled).length;
    const aiCfg = resolveActiveGeminiConfig();
    const aiRecord = db.ai_config;
    const trustSummary = computeTrustDashboardSummary(
      allSchemes,
      db.scheme_link_checks || {},
      db.reports || []
    );

    res.json({
      stats: {
        total_schemes: allSchemes.filter((s) => s.active).length,
        total_catalog_records: allSchemes.length,
        central_schemes: centralCount,
        state_schemes: stateCount,
        draft_schemes: draftCount,
        archived_schemes: archivedCount,
        registered_users: db.users.length,
        saved_schemes: savedTotal,
        active_integrations: activeIntegrations,
        total_integrations: (db.integrations || defaultIntegrations()).length,
        checklist_records: checklistTotal,
        scheme_comparisons: comparisonTotal,
        open_reports: db.reports.filter((r) => r.status === "open").length,
        pending_reviews: db.reviews.filter((r) => r.status === "pending").length,
        new_contact_messages: db.contact_messages.filter((m) => m.status === "new").length,
        knowledge_entries: db.knowledge.length,
        active_announcements: (db.announcements || []).filter((a) => a.active).length,
      },
      trust_summary: {
        total_schemes: trustSummary.total_schemes,
        with_official_sources: trustSummary.with_official_sources,
        recently_verified: trustSummary.recently_verified,
        requiring_verification: trustSummary.requiring_verification,
        broken_links: trustSummary.broken_links,
        outdated_schemes: trustSummary.outdated_schemes,
        conflicting_schemes: trustSummary.conflicting_schemes,
        recently_updated_count: trustSummary.recently_updated_schemes.length,
        open_issue_reports: trustSummary.open_issue_reports,
      },
      ai_status: {
        connected: Boolean(aiCfg.api_key && aiCfg.enabled),
        source: aiCfg.api_key_source,
        model: aiCfg.model,
        enabled: aiCfg.enabled,
        last_tested_at: aiRecord?.last_tested_at || null,
        last_test_ok: aiRecord?.last_test_ok ?? null,
        last_test_message: aiRecord?.last_test_message || "",
      },
      database_health: {
        status: "healthy",
        base_catalog_loaded: getBaseSchemesFromCache().length > 0,
        custom_schemes_count: db.schemes.length,
        overrides_count: Object.keys(db.scheme_overrides || {}).length,
        persistent_encryption_key: hasPersistentDocumentKey(),
        backups_count: (db.backups || []).length,
        catalog_loaded_at: getCatalogMeta().loaded_at,
      },
      integrations_summary: (db.integrations || defaultIntegrations()).map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        enabled: i.enabled,
        last_test_ok: i.last_test_ok ?? null,
        last_tested_at: i.last_tested_at || null,
      })),
      recent_audit: db.audit_log.slice(0, 12),
      content_history: [
        ...(db.cms_versions || []).slice(0, 5).map((v) => ({
          id: v.id,
          type: "cms",
          label: v.note || "Website content updated",
          actor: v.admin_email,
          at: v.created_at,
        })),
        ...(db.scheme_versions || []).slice(0, 5).map((v) => ({
          id: v.id,
          type: "scheme",
          label: `${v.action}: ${v.scheme_title}`,
          actor: v.admin_email,
          at: v.created_at,
        })),
      ]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 8),
      intro_video: db.intro_media
        ? {
            filename: db.intro_media.filename,
            size_bytes: db.intro_media.size_bytes,
            visible: db.intro_media.visible !== false,
            uploaded_at: db.intro_media.uploaded_at,
          }
        : null,
      site_maintenance: Boolean(db.site_settings?.maintenance_mode),
    });
  });

  // Backwards-compatible summary endpoint
  app.get("/api/admin/stats", requireAdmin, (_req, res) => {
    const db = getDb();
    const all = getAllSchemes();
    res.json({
      total_schemes: all.filter((s) => s.active).length,
      total_catalog: all.length,
      total_users: db.users.length,
      total_documents: db.documents.length,
      open_reports: db.reports.filter((r) => r.status === "open").length,
      pending_reviews: db.reviews.filter((r) => r.status === "pending").length,
      new_messages: db.contact_messages.filter((m) => m.status === "new").length,
      knowledge_entries: db.knowledge.length,
      recent_audit: db.audit_log.slice(0, 12),
    });
  });

  // ---------- 2. AUDIT LOG ----------
  app.get("/api/admin/audit", requireAdmin, (req, res) => {
    const q = String(req.query.q || "").toLowerCase().trim();
    const moduleFilter = String(req.query.module || "all").toLowerCase();
    const statusFilter = String(req.query.status || "all").toLowerCase();
    let list = getDb().audit_log;
    if (moduleFilter !== "all") {
      list = list.filter((a) => (a.module || a.action.split(".")[0] || "").toLowerCase() === moduleFilter);
    }
    if (statusFilter !== "all") {
      list = list.filter((a) => (a.status || "success").toLowerCase() === statusFilter);
    }
    if (q) {
      list = list.filter(
        (a) =>
          a.action.toLowerCase().includes(q) ||
          a.target.toLowerCase().includes(q) ||
          a.actor_email.toLowerCase().includes(q) ||
          (a.module || "").toLowerCase().includes(q)
      );
    }
    res.json({ audit: list.slice(0, 250), total: list.length });
  });

  // ---------- 3. UNIFIED SCHEME MANAGEMENT ----------
  app.get("/api/admin/schemes", requireAdmin, (req, res) => {
    const q = String(req.query.q || "").toLowerCase().trim();
    const state = String(req.query.state || "all").trim();
    const category = String(req.query.category || "all").trim();
    const department = String(req.query.department || "all").trim();
    const status = String(req.query.status || "all").toLowerCase();
    const govType = String(req.query.gov_type || "all").toLowerCase();
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = Math.max(10, Math.min(100, Number(req.query.limit || 25) || 25));

    let items = getAllSchemes();
    if (govType === "central") items = items.filter((s) => !s.is_state_scheme);
    if (govType === "state") items = items.filter((s) => s.is_state_scheme);
    if (state !== "all") items = items.filter((s) => (s.state || "").toLowerCase() === state.toLowerCase());
    if (category !== "all") items = items.filter((s) => s.category === category);
    if (department !== "all") {
      const dl = department.toLowerCase();
      items = items.filter(
        (s) =>
          (s.ministry || "").toLowerCase().includes(dl) ||
          (s.department || "").toLowerCase().includes(dl)
      );
    }
    if (status !== "all") {
      items = items.filter((s) => {
        const st = s.status || (s.active ? "published" : "archived");
        return st === status;
      });
    }
    if (q) {
      items = items.filter(
        (s) =>
          s.slug.toLowerCase().includes(q) ||
          s.title.en.toLowerCase().includes(q) ||
          (s.ministry || "").toLowerCase().includes(q) ||
          (s.state || "").toLowerCase().includes(q) ||
          (s.category || "").toLowerCase().includes(q)
      );
    }

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const slice = items.slice((page - 1) * limit, page * limit).map((s) => ({
      slug: s.slug,
      title: s.title,
      category: s.category,
      ministry: s.ministry,
      department: s.department || "",
      state: s.state || "All India",
      is_state_scheme: Boolean(s.is_state_scheme),
      benefit_amount: s.benefit_amount,
      source_url: s.source_url,
      apply_url: s.apply_url,
      status: s.status || (s.active ? "published" : "archived"),
      active: s.active,
      is_custom: Boolean(s.is_custom),
      checked_at: s.checked_at,
      updated_at: s.updated_at || s.checked_at,
      updated_by: s.updated_by || "catalog",
      rules_count: s.eligibility_rules?.length || 0,
    }));

    const meta = getCatalogMeta();
    res.json({
      schemes: slice,
      total,
      page,
      limit,
      total_pages: totalPages,
      filters: {
        states: meta.states.map((s) => s.name),
        ministries: meta.ministries.map((m) => m.name).slice(0, 80),
        categories: getDb().categories.map((c) => ({ id: c.id, label: c.name.en })),
      },
    });
  });

  app.get("/api/admin/schemes/versions", requireAdmin, (req, res) => {
    const slug = String(req.query.slug || "").trim();
    const list = getDb().scheme_versions || [];
    const filtered = slug ? list.filter((v) => v.slug === slug) : list;
    res.json({ versions: filtered.slice(0, 100) });
  });

  app.get("/api/admin/schemes/:slug", requireAdmin, (req, res) => {
    const scheme = getSchemeBySlug(req.params.slug);
    if (!scheme) return res.status(404).json({ error: "Scheme not found." });
    res.json({ scheme });
  });

  app.post(
    "/api/admin/schemes",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const { record, errors } = normalizeSchemeInput(req.body || {}, null, req.user!.email);
      if (errors.length > 0 || !record) {
        return res.status(400).json({ error: errors.join(" "), errors });
      }
      if (getSchemeBySlug(record.slug)) {
        return res.status(409).json({ error: `A scheme with ID "${record.slug}" already exists.` });
      }
      db.schemes.unshift({ ...record, is_custom: true });
      pushSchemeVersion({
        slug: record.slug,
        title: record.title.en,
        adminEmail: req.user!.email,
        reason: String(req.body?.change_reason || "Created scheme manually"),
        action: "create",
        prev: null,
        next: record,
      });
      addAudit(req.user!.id, req.user!.email, "scheme.create", record.slug, {
        module: "schemes",
        updated_value: `${record.title.en} [${record.status}]`,
      });
      saveDb();
      invalidateSchemeCatalog();
      res.status(201).json({ scheme: record });
    }
  );

  app.put(
    "/api/admin/schemes/:slug",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const slug = req.params.slug;
      const existing = getSchemeBySlug(slug);
      if (!existing) return res.status(404).json({ error: "Scheme not found." });

      const { record, errors } = normalizeSchemeInput(
        { ...(req.body || {}), slug },
        existing,
        req.user!.email
      );
      if (errors.length > 0 || !record) {
        return res.status(400).json({ error: errors.join(" "), errors });
      }

      const customIdx = db.schemes.findIndex((s) => s.slug === slug);
      if (customIdx !== -1) {
        db.schemes[customIdx] = { ...record, is_custom: true };
      } else {
        if (!db.scheme_overrides) db.scheme_overrides = {};
        db.scheme_overrides[slug] = { ...record, slug };
      }

      pushSchemeVersion({
        slug,
        title: record.title.en,
        adminEmail: req.user!.email,
        reason: String(req.body?.change_reason || "Updated scheme details"),
        action: "update",
        prev: existing,
        next: record,
      });
      addAudit(req.user!.id, req.user!.email, "scheme.update", slug, {
        module: "schemes",
        previous_value: `${existing.title.en} [${existing.status || (existing.active ? "published" : "archived")}]`,
        updated_value: `${record.title.en} [${record.status}]`,
      });
      saveDb();
      invalidateSchemeCatalog();
      res.json({ scheme: record });
    }
  );

  app.post(
    "/api/admin/schemes/:slug/status",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const slug = req.params.slug;
      const existing = getSchemeBySlug(slug);
      if (!existing) return res.status(404).json({ error: "Scheme not found." });

      const status = String(req.body?.status || "").toLowerCase();
      if (!["published", "draft", "archived"].includes(status)) {
        return res.status(400).json({ error: "Status must be published, draft, or archived." });
      }
      const next: SchemeRecord = {
        ...existing,
        status: status as "published" | "draft" | "archived",
        active: status === "published",
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      const customIdx = db.schemes.findIndex((s) => s.slug === slug);
      if (customIdx !== -1) {
        db.schemes[customIdx] = { ...next, is_custom: true };
      } else {
        if (!db.scheme_overrides) db.scheme_overrides = {};
        db.scheme_overrides[slug] = {
          ...(db.scheme_overrides[slug] || {}),
          status: next.status,
          active: next.active,
          updated_at: next.updated_at,
          updated_by: next.updated_by,
        };
      }
      const actionMap = status === "archived" ? "archive" : status === "published" ? "publish" : "update";
      pushSchemeVersion({
        slug,
        title: next.title.en,
        adminEmail: req.user!.email,
        reason: `Status changed to ${status}`,
        action: actionMap,
        prev: existing,
        next,
      });
      addAudit(req.user!.id, req.user!.email, `scheme.${actionMap}`, slug, {
        module: "schemes",
        previous_value: existing.status || (existing.active ? "published" : "archived"),
        updated_value: status,
      });
      saveDb();
      invalidateSchemeCatalog();
      res.json({ scheme: next });
    }
  );

  app.delete(
    "/api/admin/schemes/:slug",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const slug = req.params.slug;
      const existing = getSchemeBySlug(slug);
      if (!existing) return res.status(404).json({ error: "Scheme not found." });

      const customIdx = db.schemes.findIndex((s) => s.slug === slug);
      if (customIdx !== -1) {
        db.schemes.splice(customIdx, 1);
      } else {
        // Base catalog entries from schemes.json are safely archived so they can be restored
        if (!db.scheme_overrides) db.scheme_overrides = {};
        db.scheme_overrides[slug] = {
          ...(db.scheme_overrides[slug] || {}),
          status: "archived",
          active: false,
          updated_at: nowIso(),
          updated_by: req.user!.email,
        };
      }
      addAudit(req.user!.id, req.user!.email, "scheme.delete", slug, {
        module: "schemes",
        previous_value: existing.title.en,
        updated_value: customIdx !== -1 ? "deleted" : "archived_base_catalog",
      });
      saveDb();
      invalidateSchemeCatalog();
      res.json({
        ok: true,
        mode: customIdx !== -1 ? "deleted" : "archived",
        message:
          customIdx !== -1
            ? "Custom scheme deleted."
            : "Base catalog scheme archived and hidden from the public site. You can restore it anytime.",
      });
    }
  );

  app.post(
    "/api/admin/schemes/versions/:versionId/restore",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const version = (db.scheme_versions || []).find((v) => v.id === req.params.versionId);
      if (!version) return res.status(404).json({ error: "Version not found." });
      const snapshot = version.updated_snapshot;
      const current = getSchemeBySlug(version.slug) || null;
      const customIdx = db.schemes.findIndex((s) => s.slug === version.slug);
      const restored: SchemeRecord = {
        ...snapshot,
        slug: version.slug,
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      if (customIdx !== -1) {
        db.schemes[customIdx] = { ...restored, is_custom: true };
      } else {
        if (!db.scheme_overrides) db.scheme_overrides = {};
        db.scheme_overrides[version.slug] = restored;
      }
      pushSchemeVersion({
        slug: version.slug,
        title: restored.title.en,
        adminEmail: req.user!.email,
        reason: `Restored from version ${version.id}`,
        action: "restore",
        prev: current,
        next: restored,
      });
      addAudit(req.user!.id, req.user!.email, "scheme.version_restore", version.slug, {
        module: "schemes",
        updated_value: `Restored ${version.id}`,
      });
      saveDb();
      invalidateSchemeCatalog();
      res.json({ ok: true, scheme: restored });
    }
  );

  // ---------- 4. BULK JSON SCHEME IMPORT ----------
  function evaluateBulkImport(rawItems: unknown[], mode: "add_only" | "update_existing" | "upsert") {
    const existingBySlug = new Map<string, SchemeRecord>();
    const existingTitles = new Map<string, string>();
    for (const s of getAllSchemes()) {
      existingBySlug.set(s.slug, s);
      existingTitles.set(s.title.en.toLowerCase().trim(), s.slug);
    }
    const batchSlugs = new Set<string>();
    const batchTitles = new Set<string>();

    const valid: { index: number; slug: string; title: string; action: "add" | "update"; record: SchemeRecord; warnings: string[] }[] = [];
    const invalid: { index: number; raw_id: string; name: string; errors: string[]; raw: unknown }[] = [];
    const skipped: { index: number; slug: string; title: string; reason: string }[] = [];

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        invalid.push({
          index: i + 1,
          raw_id: "",
          name: "",
          errors: ["Record must be a JSON object."],
          raw: item,
        });
        continue;
      }
      const obj = item as Record<string, unknown>;
      const rawId = String(obj.slug ?? obj.id ?? "");
      const rawName = String(
        typeof obj.title === "object" && obj.title !== null
          ? (obj.title as Record<string, unknown>).en || ""
          : obj.title ?? obj.name ?? ""
      ).trim();

      const { record, errors } = normalizeSchemeInput(obj, null, "bulk-import");
      if (errors.length > 0 || !record) {
        invalid.push({
          index: i + 1,
          raw_id: rawId,
          name: rawName,
          errors,
          raw: obj,
        });
        continue;
      }

      const warnings: string[] = [];
      if (!record.details_full && !record.summary.en) warnings.push("Missing description");
      if (!record.eligibility_full && !record.eligibility_summary) warnings.push("Missing eligibility info");
      if (!record.benefits_full && !record.benefit.en) warnings.push("Missing benefit info");
      if (!isAllowedOfficialUrl(record.source_url)) {
        warnings.push("Source URL is not a recognized .gov.in / .nic.in portal");
      }

      if (batchSlugs.has(record.slug)) {
        invalid.push({
          index: i + 1,
          raw_id: record.slug,
          name: record.title.en,
          errors: [`Duplicate scheme ID "${record.slug}" inside uploaded JSON file.`],
          raw: obj,
        });
        continue;
      }
      const normTitle = record.title.en.toLowerCase().trim();
      if (batchTitles.has(normTitle)) {
        warnings.push("Duplicate scheme name detected within uploaded batch");
      }

      const existsBySlug = existingBySlug.has(record.slug);
      const existingSlugByTitle = existingTitles.get(normTitle);
      if (!existsBySlug && existingSlugByTitle) {
        warnings.push(`Similar scheme name already exists (${existingSlugByTitle})`);
      }

      if (existsBySlug && mode === "add_only") {
        skipped.push({
          index: i + 1,
          slug: record.slug,
          title: record.title.en,
          reason: "Scheme ID already exists (Add-only mode)",
        });
        continue;
      }
      if (!existsBySlug && mode === "update_existing") {
        skipped.push({
          index: i + 1,
          slug: record.slug,
          title: record.title.en,
          reason: "Scheme ID not found (Update-only mode)",
        });
        continue;
      }

      batchSlugs.add(record.slug);
      batchTitles.add(normTitle);
      valid.push({
        index: i + 1,
        slug: record.slug,
        title: record.title.en,
        action: existsBySlug ? "update" : "add",
        record,
        warnings,
      });
    }

    return { valid, invalid, skipped };
  }

  app.post(
    "/api/admin/schemes/import/validate",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    express.json({ limit: "25mb" }),
    (req, res) => {
      const items = req.body?.schemes;
      const modeRaw = String(req.body?.mode || "upsert");
      const mode = modeRaw === "add_only" || modeRaw === "update_existing" ? modeRaw : "upsert";
      if (!Array.isArray(items)) {
        return res.status(400).json({ error: "Expected a JSON array of schemes." });
      }
      if (items.length > 5000) {
        return res.status(400).json({ error: "Maximum 5,000 scheme records per bulk upload." });
      }
      const result = evaluateBulkImport(items, mode);
      res.json({
        mode,
        total_records: items.length,
        valid_count: result.valid.length,
        add_count: result.valid.filter((v) => v.action === "add").length,
        update_count: result.valid.filter((v) => v.action === "update").length,
        skipped_count: result.skipped.length,
        invalid_count: result.invalid.length,
        preview: result.valid.slice(0, 25).map((v) => ({
          index: v.index,
          slug: v.slug,
          title: v.title,
          category: v.record.category,
          state_or_ministry: v.record.state_or_ministry,
          action: v.action,
          warnings: v.warnings,
        })),
        skipped: result.skipped.slice(0, 100),
        invalid: result.invalid.slice(0, 200).map((inv) => ({
          index: inv.index,
          raw_id: inv.raw_id,
          name: inv.name,
          errors: inv.errors,
        })),
      });
    }
  );

  app.post(
    "/api/admin/schemes/import/commit",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    express.json({ limit: "25mb" }),
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const items = req.body?.schemes;
      const modeRaw = String(req.body?.mode || "upsert");
      const mode = modeRaw === "add_only" || modeRaw === "update_existing" ? modeRaw : "upsert";
      if (!Array.isArray(items)) {
        return res.status(400).json({ error: "Expected a JSON array of schemes." });
      }
      if (items.length > 5000) {
        return res.status(400).json({ error: "Maximum 5,000 scheme records per bulk upload." });
      }

      const result = evaluateBulkImport(items, mode);
      let imported = 0;
      let updated = 0;

      for (const entry of result.valid) {
        const rec: SchemeRecord = {
          ...entry.record,
          updated_by: req.user!.email,
          updated_at: nowIso(),
        };
        const existing = getSchemeBySlug(rec.slug) || null;
        const customIdx = db.schemes.findIndex((s) => s.slug === rec.slug);
        if (entry.action === "update") {
          if (customIdx !== -1) {
            db.schemes[customIdx] = { ...rec, is_custom: true };
          } else {
            if (!db.scheme_overrides) db.scheme_overrides = {};
            db.scheme_overrides[rec.slug] = rec;
          }
          updated += 1;
        } else {
          db.schemes.unshift({ ...rec, is_custom: true });
          imported += 1;
        }
        // Only record version snapshots for small/medium batches to keep db.json lean
        if (result.valid.length <= 50) {
          pushSchemeVersion({
            slug: rec.slug,
            title: rec.title.en,
            adminEmail: req.user!.email,
            reason: `Bulk JSON import (${entry.action})`,
            action: "import",
            prev: existing,
            next: rec,
          });
        }
      }

      addAudit(req.user!.id, req.user!.email, "scheme.bulk_import", `${items.length} records`, {
        module: "schemes",
        updated_value: `imported=${imported}, updated=${updated}, skipped=${result.skipped.length}, failed=${result.invalid.length}`,
      });
      saveDb();
      invalidateSchemeCatalog();

      res.json({
        report: {
          total_records: items.length,
          imported,
          updated,
          skipped: result.skipped.length,
          failed: result.invalid.length,
          completed_at: nowIso(),
          failed_records: result.invalid.map((inv) => ({
            index: inv.index,
            raw_id: inv.raw_id,
            name: inv.name,
            errors: inv.errors,
            raw: inv.raw,
          })),
        },
      });
    }
  );

  // ---------- 5. ELIGIBILITY ENGINE MANAGER ----------
  app.put(
    "/api/admin/schemes/:slug/eligibility",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const slug = req.params.slug;
      const existing = getSchemeBySlug(slug);
      if (!existing) return res.status(404).json({ error: "Scheme not found." });

      const rulesRaw = req.body?.eligibility_rules;
      if (!Array.isArray(rulesRaw)) {
        return res.status(400).json({ error: "eligibility_rules must be an array." });
      }
      const allowedOps = new Set(["eq", "in", "gte", "lte", "bool"]);
      const rules: EligibilityRule[] = rulesRaw
        .filter((r) => r && typeof r.field === "string" && allowedOps.has(r.op))
        .map((r) => ({
          field: String(r.field).trim(),
          label: String(r.label || r.field).trim(),
          op: r.op,
          value: r.value,
          required: Boolean(r.required),
          ...(r.note ? { note: String(r.note).trim() } : {}),
        }));

      const eligibilitySummary = String(
        req.body?.eligibility_summary ?? existing.eligibility_summary
      ).trim();

      const next: SchemeRecord = {
        ...existing,
        eligibility_rules: rules,
        eligibility_summary: eligibilitySummary,
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      const customIdx = db.schemes.findIndex((s) => s.slug === slug);
      if (customIdx !== -1) {
        db.schemes[customIdx] = { ...next, is_custom: true };
      } else {
        if (!db.scheme_overrides) db.scheme_overrides = {};
        db.scheme_overrides[slug] = {
          ...(db.scheme_overrides[slug] || {}),
          eligibility_rules: rules,
          eligibility_summary: eligibilitySummary,
          updated_at: next.updated_at,
          updated_by: next.updated_by,
        };
      }
      pushSchemeVersion({
        slug,
        title: next.title.en,
        adminEmail: req.user!.email,
        reason: "Updated eligibility engine rules",
        action: "eligibility",
        prev: existing,
        next,
      });
      addAudit(req.user!.id, req.user!.email, "eligibility.update", slug, {
        module: "eligibility",
        previous_value: `${existing.eligibility_rules.length} rules`,
        updated_value: `${rules.length} rules`,
      });
      saveDb();
      invalidateSchemeCatalog();
      res.json({ ok: true, eligibility_rules: rules, eligibility_summary: eligibilitySummary });
    }
  );

  app.post("/api/admin/eligibility/test", requireAdmin, (req, res) => {
    const slug = String(req.body?.slug || "").trim();
    const scheme = getSchemeBySlug(slug);
    if (!scheme) return res.status(404).json({ error: "Scheme not found." });
    const profile = (req.body?.profile || {}) as CitizenProfile;
    const langRaw = String(req.body?.lang || "en");
    const lang: Lang = langRaw === "hi" || langRaw === "bn" ? langRaw : "en";
    const result = evaluateEligibility(scheme, profile, lang);
    res.json({ result });
  });

  // ---------- 6. DOCUMENT CHECKLIST MANAGER ----------
  app.get("/api/admin/documents", requireAdmin, (req, res) => {
    const db = getDb();
    const slug = String(req.query.slug || "").trim();
    const list = db.document_overrides || [];
    res.json({
      documents: slug ? list.filter((d) => d.scheme_slug === slug) : list,
      history: (db.document_history || []).slice(0, 80),
    });
  });

  app.post(
    "/api/admin/documents",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const schemeSlug = String(req.body?.scheme_slug || "").trim();
      const name = String(req.body?.name || "").trim();
      if (!schemeSlug || !name) {
        return res.status(400).json({ error: "Scheme slug and document name are required." });
      }
      if (!getSchemeBySlug(schemeSlug)) {
        return res.status(404).json({ error: "Target scheme not found." });
      }
      const reqLevelRaw = String(req.body?.requirement_level || "mandatory");
      const reqLevel: DocumentRequirementLevel = [
        "mandatory",
        "optional",
        "conditional",
        "needs_verification",
      ].includes(reqLevelRaw)
        ? (reqLevelRaw as DocumentRequirementLevel)
        : "mandatory";
      const docUrl = safeUrl(req.body?.official_url);

      const item: DocumentRequirementOverride = {
        id: uid("docov"),
        scheme_slug: schemeSlug,
        name,
        description: String(req.body?.description || "").trim(),
        requirement_level: reqLevel,
        issuing_authority: String(req.body?.issuing_authority || "Respective government office").trim(),
        preparation_instructions: String(req.body?.preparation_instructions || "").trim(),
        ...(docUrl ? { official_url: docUrl } : {}),
        ...(req.body?.validity_or_format
          ? { validity_or_format: String(req.body.validity_or_format).trim() }
          : {}),
        archived: false,
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      if (!db.document_overrides) db.document_overrides = [];
      db.document_overrides.unshift(item);
      if (!db.document_history) db.document_history = [];
      db.document_history.unshift({
        id: uid("dh"),
        scheme_slug: schemeSlug,
        doc_name: name,
        action: "add",
        admin_email: req.user!.email,
        summary: `Added ${reqLevel} requirement`,
        created_at: nowIso(),
      });
      addAudit(req.user!.id, req.user!.email, "checklist.add_doc", `${schemeSlug}:${name}`, {
        module: "checklist",
      });
      saveDb();
      res.status(201).json({ document: item });
    }
  );

  app.put(
    "/api/admin/documents/:id",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const item = (db.document_overrides || []).find((d) => d.id === req.params.id);
      if (!item) return res.status(404).json({ error: "Document override not found." });

      if (req.body?.name) item.name = String(req.body.name).trim();
      if (req.body?.description !== undefined) item.description = String(req.body.description).trim();
      if (
        ["mandatory", "optional", "conditional", "needs_verification"].includes(
          String(req.body?.requirement_level || "")
        )
      ) {
        item.requirement_level = req.body.requirement_level;
      }
      if (req.body?.issuing_authority !== undefined) {
        item.issuing_authority = String(req.body.issuing_authority).trim();
      }
      if (req.body?.preparation_instructions !== undefined) {
        item.preparation_instructions = String(req.body.preparation_instructions).trim();
      }
      if (req.body?.validity_or_format !== undefined) {
        item.validity_or_format = String(req.body.validity_or_format).trim();
      }
      if (req.body?.official_url !== undefined) {
        item.official_url = safeUrl(req.body.official_url) || undefined;
      }
      if (typeof req.body?.archived === "boolean") {
        item.archived = req.body.archived;
      }
      item.updated_at = nowIso();
      item.updated_by = req.user!.email;

      if (!db.document_history) db.document_history = [];
      db.document_history.unshift({
        id: uid("dh"),
        scheme_slug: item.scheme_slug,
        doc_name: item.name,
        action: item.archived ? "archive" : "update",
        admin_email: req.user!.email,
        summary: item.archived ? "Archived document requirement" : "Updated document details",
        created_at: nowIso(),
      });
      addAudit(req.user!.id, req.user!.email, "checklist.update_doc", `${item.scheme_slug}:${item.name}`, {
        module: "checklist",
      });
      saveDb();
      res.json({ document: item });
    }
  );

  app.delete(
    "/api/admin/documents/:id",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const idx = (db.document_overrides || []).findIndex((d) => d.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: "Document override not found." });
      const [removed] = db.document_overrides!.splice(idx, 1);
      addAudit(req.user!.id, req.user!.email, "checklist.delete_doc", `${removed.scheme_slug}:${removed.name}`, {
        module: "checklist",
      });
      saveDb();
      res.json({ ok: true });
    }
  );

  // ---------- 7. COMPARATOR SETTINGS ----------
  app.get("/api/admin/comparator", requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ settings: db.comparator_settings || defaultComparatorSettings() });
  });

  app.put(
    "/api/admin/comparator",
    requireAdmin,
    requireRole("scheme_manager", "content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const curr = db.comparator_settings || defaultComparatorSettings();
      const maxSchemes = Math.max(2, Math.min(3, Number(req.body?.max_schemes ?? curr.max_schemes) || 3));
      const nextSections = {
        ...curr.enabled_sections,
        ...(typeof req.body?.enabled_sections === "object" && req.body.enabled_sections
          ? req.body.enabled_sections
          : {}),
      };
      db.comparator_settings = {
        max_schemes: maxSchemes,
        simple_language_default:
          typeof req.body?.simple_language_default === "boolean"
            ? req.body.simple_language_default
            : curr.simple_language_default,
        enabled_sections: nextSections,
        comparison_categories: Array.isArray(req.body?.comparison_categories)
          ? req.body.comparison_categories.map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 20)
          : curr.comparison_categories,
        recommendation_instructions: String(
          req.body?.recommendation_instructions ?? curr.recommendation_instructions
        ).slice(0, 1200),
        compatibility_instructions: String(
          req.body?.compatibility_instructions ?? curr.compatibility_instructions
        ).slice(0, 1200),
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      addAudit(req.user!.id, req.user!.email, "comparator.update", `max=${maxSchemes}`, {
        module: "comparator",
      });
      saveDb();
      res.json({ settings: db.comparator_settings });
    }
  );

  // ---------- 8. RESUMABLE CHUNKED VIDEO UPLOAD MANAGER (UP TO 5 GB) ----------
  app.get("/api/admin/media/intro", requireAdmin, (_req, res) => {
    const db = getDb();
    const activeSessions = (db.video_uploads || []).filter((s) => s.status === "uploading");
    res.json({
      intro_media: db.intro_media,
      history: (db.intro_media_history || []).slice(0, 20),
      pending_uploads: activeSessions,
      max_size_bytes: MAX_VIDEO_BYTES,
      chunk_size_bytes: 5 * 1024 * 1024,
      storage_note:
        "Preview container disk is ephemeral. Resumable chunked uploads up to 5 GB are supported; for permanent multi-GB production hosting, attach Cloud Storage.",
    });
  });

  app.post(
    "/api/admin/media/intro/upload/init",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const filename = path.basename(String(req.body?.filename || "tutorial.mp4")).slice(0, 180);
      const mimeType = String(req.body?.mime_type || "video/mp4").toLowerCase();
      const totalSize = Number(req.body?.total_size || 0);

      if (!ALLOWED_VIDEO_MIMES.has(mimeType)) {
        return res.status(400).json({ error: "Unsupported video format. Upload MP4, WebM, MOV, OGG, or MKV." });
      }
      if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > MAX_VIDEO_BYTES) {
        return res.status(400).json({ error: "Video size must be between 1 byte and 5 GB." });
      }

      const id = uid("vup");
      const ext = path.extname(filename).toLowerCase() || ".mp4";
      const safeExt = [".mp4", ".webm", ".mov", ".ogg", ".mkv"].includes(ext) ? ext : ".mp4";
      const storedPartName = `${id}${safeExt}.part`;
      const partPath = safeResolveWithin(getVideoTmpDir(), storedPartName);
      if (!partPath) {
        return res.status(400).json({ error: "Invalid upload path." });
      }
      fs.writeFileSync(partPath, Buffer.alloc(0));

      const session: VideoUploadSession = {
        id,
        filename,
        stored_part_name: storedPartName,
        mime_type: mimeType,
        total_size: totalSize,
        received_bytes: 0,
        title: String(req.body?.title || "How to use SchemeSaathi").trim().slice(0, 120),
        description: String(req.body?.description || "").trim().slice(0, 320),
        autoplay: Boolean(req.body?.autoplay ?? false),
        loop: Boolean(req.body?.loop ?? false),
        muted: Boolean(req.body?.muted ?? true),
        visible: Boolean(req.body?.visible ?? true),
        status: "uploading",
        created_at: nowIso(),
        updated_at: nowIso(),
        created_by: req.user!.email,
      };
      if (!db.video_uploads) db.video_uploads = [];
      db.video_uploads.unshift(session);
      saveDb();
      res.status(201).json({ session });
    }
  );

  app.get(
    "/api/admin/media/intro/upload/:uploadId/status",
    requireAdmin,
    requireRole("content_manager"),
    (req, res) => {
      const db = getDb();
      const session = (db.video_uploads || []).find((s) => s.id === req.params.uploadId);
      if (!session) return res.status(404).json({ error: "Upload session not found." });
      const partPath = safeResolveWithin(getVideoTmpDir(), session.stored_part_name);
      if (partPath && fs.existsSync(partPath)) {
        session.received_bytes = fs.statSync(partPath).size;
      }
      res.json({ session });
    }
  );

  app.put(
    "/api/admin/media/intro/upload/:uploadId/chunk",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    express.raw({ type: "application/octet-stream", limit: MAX_VIDEO_CHUNK_BYTES }),
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const session = (db.video_uploads || []).find((s) => s.id === req.params.uploadId);
      if (!session) return res.status(404).json({ error: "Upload session not found." });
      if (session.status !== "uploading") {
        return res.status(409).json({ error: `Upload session is ${session.status}.` });
      }
      const partPath = safeResolveWithin(getVideoTmpDir(), session.stored_part_name);
      if (!partPath) return res.status(400).json({ error: "Invalid upload path." });

      const chunk = req.body as Buffer;
      if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
        return res.status(400).json({ error: "Empty video chunk received." });
      }

      const currentSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
      const offsetHeader = Number(req.headers["x-upload-offset"] ?? req.query.offset ?? currentSize);
      if (!Number.isFinite(offsetHeader) || offsetHeader < 0 || offsetHeader > currentSize) {
        return res.status(409).json({
          error: "Upload offset mismatch. Resume from server received_bytes.",
          received_bytes: currentSize,
        });
      }
      if (offsetHeader + chunk.length > session.total_size) {
        return res.status(400).json({ error: "Chunk exceeds declared file size." });
      }

      // If client retries a partially written offset, truncate back to offset before appending cleanly
      const fd = fs.openSync(partPath, fs.existsSync(partPath) ? "r+" : "w+");
      try {
        if (offsetHeader < currentSize) {
          fs.ftruncateSync(fd, offsetHeader);
        }
        fs.writeSync(fd, chunk, 0, chunk.length, offsetHeader);
      } finally {
        fs.closeSync(fd);
      }

      session.received_bytes = offsetHeader + chunk.length;
      session.updated_at = nowIso();
      saveDb();

      res.json({
        ok: true,
        received_bytes: session.received_bytes,
        total_size: session.total_size,
        percent: Math.round((session.received_bytes / session.total_size) * 1000) / 10,
      });
    }
  );

  app.post(
    "/api/admin/media/intro/upload/:uploadId/complete",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const session = (db.video_uploads || []).find((s) => s.id === req.params.uploadId);
      if (!session) return res.status(404).json({ error: "Upload session not found." });
      const partPath = safeResolveWithin(getVideoTmpDir(), session.stored_part_name);
      if (!partPath || !fs.existsSync(partPath)) {
        session.status = "failed";
        session.error = "Temporary upload file missing.";
        saveDb();
        return res.status(400).json({ error: "Temporary upload file missing." });
      }
      const actualSize = fs.statSync(partPath).size;
      if (actualSize !== session.total_size) {
        return res.status(400).json({
          error: `Upload incomplete (${actualSize} of ${session.total_size} bytes received). Resume uploading before publishing.`,
          received_bytes: actualSize,
          total_size: session.total_size,
        });
      }

      const ext = path.extname(session.filename).toLowerCase() || ".mp4";
      const safeExt = [".mp4", ".webm", ".mov", ".ogg", ".mkv"].includes(ext) ? ext : ".mp4";
      const finalName = `intro-${crypto.randomUUID()}${safeExt}`;
      const finalPath = safeResolveWithin(getMediaDir(), finalName);
      if (!finalPath) return res.status(400).json({ error: "Invalid destination path." });

      fs.renameSync(partPath, finalPath);

      if (db.intro_media) {
        if (!db.intro_media_history) db.intro_media_history = [];
        db.intro_media_history.unshift({ ...db.intro_media });
        if (db.intro_media_history.length > 15) db.intro_media_history.length = 15;
      }

      const meta: IntroMediaMeta = {
        id: uid("vid"),
        filename: session.filename,
        stored_name: finalName,
        mime_type: session.mime_type,
        size_bytes: actualSize,
        title: String(req.body?.title || session.title).trim().slice(0, 120),
        description: String(req.body?.description ?? session.description).trim().slice(0, 320),
        autoplay: Boolean(req.body?.autoplay ?? session.autoplay),
        loop: Boolean(req.body?.loop ?? session.loop),
        muted: Boolean(req.body?.muted ?? session.muted),
        visible: Boolean(req.body?.visible ?? session.visible),
        status: "published",
        storage_location: `storage/media/${finalName}`,
        uploaded_at: nowIso(),
        uploaded_by: req.user!.email,
      };
      db.intro_media = meta;
      session.status = "completed";
      session.received_bytes = actualSize;
      session.updated_at = nowIso();

      addAudit(req.user!.id, req.user!.email, "media.intro_upload", `${meta.filename} (${actualSize} bytes)`, {
        module: "video",
        updated_value: meta.title,
      });
      saveDb();
      res.json({ ok: true, intro_media: meta });
    }
  );

  app.delete(
    "/api/admin/media/intro/upload/:uploadId",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const idx = (db.video_uploads || []).findIndex((s) => s.id === req.params.uploadId);
      if (idx === -1) return res.status(404).json({ error: "Upload session not found." });
      const [session] = db.video_uploads!.splice(idx, 1);
      const partPath = safeResolveWithin(getVideoTmpDir(), session.stored_part_name);
      if (partPath && fs.existsSync(partPath)) fs.unlinkSync(partPath);
      saveDb();
      res.json({ ok: true });
    }
  );

  app.put(
    "/api/admin/media/intro/settings",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      if (!db.intro_media) return res.status(404).json({ error: "No intro video is uploaded yet." });
      if (req.body?.title !== undefined) db.intro_media.title = String(req.body.title).trim().slice(0, 120);
      if (req.body?.description !== undefined) db.intro_media.description = String(req.body.description).trim().slice(0, 320);
      if (typeof req.body?.autoplay === "boolean") db.intro_media.autoplay = req.body.autoplay;
      if (typeof req.body?.loop === "boolean") db.intro_media.loop = req.body.loop;
      if (typeof req.body?.muted === "boolean") db.intro_media.muted = req.body.muted;
      if (typeof req.body?.visible === "boolean") db.intro_media.visible = req.body.visible;
      addAudit(req.user!.id, req.user!.email, "media.intro_settings", db.intro_media.filename, {
        module: "video",
        updated_value: `visible=${db.intro_media.visible}, autoplay=${db.intro_media.autoplay}`,
      });
      saveDb();
      res.json({ intro_media: db.intro_media });
    }
  );

  app.post(
    "/api/admin/media/intro/thumbnail",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    express.json({ limit: "8mb" }),
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      if (!db.intro_media) return res.status(404).json({ error: "Upload a video before adding a thumbnail." });
      const dataUrl = String(req.body?.data_url || "");
      const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!m) {
        return res.status(400).json({ error: "Thumbnail must be a valid PNG, JPEG, or WebP image." });
      }
      const mime = m[1];
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 5 * 1024 * 1024) {
        return res.status(400).json({ error: "Thumbnail image must be under 5 MB." });
      }
      const ext = mime === "image/png" ? ".png" : mime === "image/webp" ? ".webp" : ".jpg";
      const fileName = `thumb-${crypto.randomUUID()}${ext}`;
      const target = safeResolveWithin(getMediaDir(), fileName);
      if (!target) return res.status(400).json({ error: "Invalid thumbnail path." });
      fs.writeFileSync(target, buf);
      db.intro_media.thumbnail_stored_name = fileName;
      db.intro_media.thumbnail_mime_type = mime;
      saveDb();
      res.json({ ok: true, thumbnail_url: `/api/media/intro/thumbnail?v=${Date.now()}` });
    }
  );

  app.post(
    "/api/admin/media/intro/restore/:id",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const hist = db.intro_media_history || [];
      const idx = hist.findIndex((h) => h.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: "Video version not found." });
      const targetMeta = hist[idx];
      const targetPath = safeResolveWithin(getMediaDir(), targetMeta.stored_name);
      if (!targetPath || !fs.existsSync(targetPath)) {
        return res.status(404).json({ error: "Archived video file is no longer available on disk." });
      }
      hist.splice(idx, 1);
      if (db.intro_media) hist.unshift({ ...db.intro_media });
      db.intro_media = { ...targetMeta };
      addAudit(req.user!.id, req.user!.email, "media.intro_restore", targetMeta.filename, {
        module: "video",
      });
      saveDb();
      res.json({ ok: true, intro_media: db.intro_media });
    }
  );

  app.delete(
    "/api/admin/media/intro",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      if (!db.intro_media) {
        return res.status(404).json({ error: "No intro video is currently active." });
      }
      const removed = db.intro_media;
      const archiveHistory = req.body?.keep_history === true;
      if (archiveHistory) {
        db.intro_media_history = db.intro_media_history || [];
        db.intro_media_history.unshift({ ...removed });
      } else {
        const videoPath = safeResolveWithin(getMediaDir(), removed.stored_name);
        if (videoPath && fs.existsSync(videoPath)) {
          fs.unlinkSync(videoPath);
        }
        if (removed.thumbnail_stored_name) {
          const thumbPath = safeResolveWithin(getMediaDir(), removed.thumbnail_stored_name);
          if (thumbPath && fs.existsSync(thumbPath)) {
            fs.unlinkSync(thumbPath);
          }
        }
      }
      db.intro_media = null;
      addAudit(req.user!.id, req.user!.email, "media.intro_delete", removed.filename, {
        module: "video",
        previous_value: removed.title || removed.filename,
        updated_value: archiveHistory ? "archived" : "deleted",
      });
      saveDb();
      res.json({ ok: true });
    }
  );

  // ---------- 9. AI ASSISTANT CONTROL CENTER ----------
  app.get("/api/admin/ai/config", requireAdmin, (_req, res) => {
    const db = getDb();
    const cfg = db.ai_config!;
    const resolved = resolveActiveGeminiConfig();
    res.json({
      config: {
        provider: cfg.provider,
        model: cfg.model || "gemini-4-hydrogen",
        system_prompt: cfg.system_prompt,
        personality: cfg.personality,
        default_language: cfg.default_language,
        max_response_length: cfg.max_response_length,
        thinking_level: resolveThinkingLevel(cfg.model || "gemini-4-hydrogen", cfg.thinking_level),
        rate_limit_per_min: cfg.rate_limit_per_min,
        response_behavior: cfg.response_behavior,
        active: cfg.active,
        api_key_masked: cfg.api_key_masked || (resolved.api_key_source === "env" ? maskSecret(resolved.api_key) : ""),
        api_key_source: resolved.api_key_source,
        has_admin_key: Boolean(cfg.api_key_encrypted),
        has_env_key: Boolean(process.env.GEMINI_API_KEY?.trim()),
        last_tested_at: cfg.last_tested_at || null,
        last_test_ok: cfg.last_test_ok ?? null,
        last_test_message: cfg.last_test_message || "",
        updated_at: cfg.updated_at,
        updated_by: cfg.updated_by,
      },
      available_models: [
        { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Configured Default)" },
        { id: "gemini-helium", label: "Gemini Helium (Fast Balanced)" },
        { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Fast & Lightweight)" },
        { id: "gemini-4-neon", label: "Gemini 4 Neon (High-Precision Analysis)" },
      ],
      prompt_versions: (db.ai_prompt_versions || []).slice(0, 30),
    });
  });

  app.put(
    "/api/admin/ai/config",
    requireAdmin,
    requireRole("ai_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const cfg = db.ai_config!;
      const prevPrompt = cfg.system_prompt;
      const allowedModels = new Set([
        "gemini-helium",
        "gemini-3.5-flash-lite",
        "gemini-4-hydrogen",
        "gemini-4-neon",
      ]);
      if (req.body?.model && allowedModels.has(String(req.body.model))) {
        cfg.model = String(req.body.model);
      }
      if (typeof req.body?.system_prompt === "string") {
        cfg.system_prompt = req.body.system_prompt.trim().slice(0, 4000) || DEFAULT_SYSTEM_PROMPT;
      }
      if (typeof req.body?.personality === "string") {
        cfg.personality = req.body.personality.trim().slice(0, 400);
      }
      if (["en", "hi", "bn"].includes(String(req.body?.default_language || ""))) {
        cfg.default_language = req.body.default_language;
      }
      if (["concise", "balanced", "detailed"].includes(String(req.body?.max_response_length || ""))) {
        cfg.max_response_length = req.body.max_response_length;
      }
      const requestedLevel = req.body?.thinking_level !== undefined ? String(req.body.thinking_level) : cfg.thinking_level;
      cfg.thinking_level = resolveThinkingLevel(cfg.model || "gemini-4-hydrogen", requestedLevel);
      if (req.body?.rate_limit_per_min !== undefined) {
        cfg.rate_limit_per_min = Math.max(5, Math.min(200, Number(req.body.rate_limit_per_min) || 30));
      }
      if (["strict_grounded", "helpful_explained"].includes(String(req.body?.response_behavior || ""))) {
        cfg.response_behavior = req.body.response_behavior;
      }
      if (typeof req.body?.active === "boolean") {
        cfg.active = req.body.active;
      }
      cfg.updated_at = nowIso();
      cfg.updated_by = req.user!.email;

      if (cfg.system_prompt !== prevPrompt) {
        if (!db.ai_prompt_versions) db.ai_prompt_versions = [];
        const entry: AiPromptVersionEntry = {
          id: uid("pv"),
          prompt: cfg.system_prompt,
          model: cfg.model,
          admin_email: req.user!.email,
          note: String(req.body?.version_note || req.body?.note || "Updated system prompt").slice(0, 140),
          created_at: nowIso(),
        };
        db.ai_prompt_versions.unshift(entry);
        if (db.ai_prompt_versions.length > 40) db.ai_prompt_versions.length = 40;
      }

      addAudit(req.user!.id, req.user!.email, "ai.config_update", cfg.model, {
        module: "ai",
        updated_value: `active=${cfg.active}, level=${cfg.thinking_level}, length=${cfg.max_response_length}`,
      });
      saveDb();
      res.json({ ok: true, model: cfg.model, thinking_level: cfg.thinking_level, active: cfg.active });
    }
  );

  app.post(
    "/api/admin/ai/key",
    requireAdmin,
    requireRole("super_admin"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const rawKey = String(req.body?.api_key || "").trim();
      if (!rawKey || rawKey.length < 16) {
        return res.status(400).json({ error: "Please provide a valid Gemini API key." });
      }
      const enc = encryptSecret(rawKey);
      const masked = maskSecret(rawKey);
      db.ai_config!.api_key_encrypted = enc.encrypted;
      db.ai_config!.api_key_iv = enc.iv;
      db.ai_config!.api_key_auth_tag = enc.authTag;
      db.ai_config!.api_key_masked = masked;
      db.ai_config!.updated_at = nowIso();
      db.ai_config!.updated_by = req.user!.email;

      const geminiInt = (db.integrations || []).find((i) => i.id === "gemini_api");
      if (geminiInt) {
        geminiInt.config_masked = masked;
      }

      addAudit(req.user!.id, req.user!.email, "ai.key_save", masked, {
        module: "integrations",
        updated_value: "Encrypted server-side with AES-256-GCM",
      });
      saveDb();
      res.json({ ok: true, api_key_masked: masked, api_key_source: "admin" });
    }
  );

  app.delete(
    "/api/admin/ai/key",
    requireAdmin,
    requireRole("super_admin"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      delete db.ai_config!.api_key_encrypted;
      delete db.ai_config!.api_key_iv;
      delete db.ai_config!.api_key_auth_tag;
      delete db.ai_config!.api_key_masked;
      db.ai_config!.updated_at = nowIso();
      db.ai_config!.updated_by = req.user!.email;
      const geminiInt = (db.integrations || []).find((i) => i.id === "gemini_api");
      if (geminiInt) delete geminiInt.config_masked;
      addAudit(req.user!.id, req.user!.email, "ai.key_remove", "gemini_api", {
        module: "integrations",
      });
      saveDb();
      const resolved = resolveActiveGeminiConfig();
      res.json({ ok: true, api_key_source: resolved.api_key_source });
    }
  );

  app.post(
    "/api/admin/ai/test-connection",
    requireAdmin,
    requireRole("ai_manager"),
    requireCsrf,
    rateLimit(15),
    async (req: AuthedAdminReq, res) => {
      const db = getDb();
      const overrideKey = typeof req.body?.api_key === "string" ? req.body.api_key.trim() : undefined;
      const model = typeof req.body?.model === "string" ? req.body.model.trim() : undefined;
      const result = await testGeminiConnection({ apiKey: overrideKey || undefined, model });
      if (!overrideKey) {
        db.ai_config!.last_tested_at = nowIso();
        db.ai_config!.last_test_ok = result.ok;
        db.ai_config!.last_test_message = result.message;
        const geminiInt = (db.integrations || []).find((i) => i.id === "gemini_api");
        if (geminiInt) {
          geminiInt.last_tested_at = nowIso();
          geminiInt.last_test_ok = result.ok;
          geminiInt.last_test_message = result.message;
          if (!result.ok) {
            geminiInt.error_log.unshift({ at: nowIso(), message: result.message });
            if (geminiInt.error_log.length > 20) geminiInt.error_log.length = 20;
          }
        }
        saveDb();
      }
      addAudit(req.user!.id, req.user!.email, "ai.test_connection", result.model, {
        module: "ai",
        status: result.ok ? "success" : "failure",
        updated_value: result.message.slice(0, 140),
      });
      res.json(result);
    }
  );

  app.post(
    "/api/admin/ai/test-chat",
    requireAdmin,
    requireRole("ai_manager"),
    requireCsrf,
    rateLimit(15),
    async (req, res) => {
      const question = String(req.body?.question || req.body?.message || "").trim();
      const langRaw = String(req.body?.lang || "en");
      const lang: Lang = langRaw === "hi" || langRaw === "bn" ? langRaw : "en";
      if (!question) return res.status(400).json({ error: "Enter a test question first." });

      const started = Date.now();
      try {
        const db = getDb();
        const topSchemes = searchRelevantSchemesForQuery({ query: question, history: [], limit: 5 });
        const publishedKb = db.knowledge.filter((k) => k.published !== false);
        const reply = await generateSchemeChat({
          question,
          lang,
          schemes: topSchemes,
          knowledge: publishedKb,
          history: [],
        });
        res.json({
          ok: true,
          latency_ms: Date.now() - started,
          mode: reply.mode,
          model: resolveActiveGeminiConfig().model,
          answer: reply.answer,
          cited_slugs: reply.cited_slugs,
          retrieved_count: topSchemes.length,
        });
      } catch (err) {
        const status = err instanceof GeminiApiError ? err.httpStatus : 502;
        res.status(status).json({
          ok: false,
          latency_ms: Date.now() - started,
          error: err instanceof Error ? err.message : "Test query failed.",
        });
      }
    }
  );

  app.post(
    "/api/admin/ai/prompt-versions/:id/restore",
    requireAdmin,
    requireRole("ai_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const pv = (db.ai_prompt_versions || []).find((v) => v.id === req.params.id);
      if (!pv) return res.status(404).json({ error: "Prompt version not found." });
      db.ai_config!.system_prompt = pv.prompt;
      db.ai_config!.updated_at = nowIso();
      db.ai_config!.updated_by = req.user!.email;
      addAudit(req.user!.id, req.user!.email, "ai.prompt_restore", pv.id, { module: "ai" });
      saveDb();
      res.json({ ok: true, system_prompt: pv.prompt });
    }
  );

  // ---------- 10. KNOWLEDGE MANAGEMENT ----------
  app.get("/api/admin/knowledge", requireAdmin, (_req, res) => {
    res.json({ knowledge: getDb().knowledge });
  });

  app.post(
    "/api/admin/knowledge",
    requireAdmin,
    requireRole("ai_manager", "content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const topic = String(req.body?.topic || "").trim().slice(0, 140);
      const content = String(req.body?.content || "").trim().slice(0, 8000);
      const sourceUrl = safeUrl(req.body?.source_url);
      if (!topic || !content) {
        return res.status(400).json({ error: "Topic and content are required." });
      }
      const kindRaw = String(req.body?.kind || "explanation");
      const kind = ["explanation", "faq", "notification", "file"].includes(kindRaw)
        ? (kindRaw as "explanation" | "faq" | "notification" | "file")
        : "explanation";
      const entry = {
        id: uid("kb"),
        topic,
        content,
        ...(sourceUrl ? { source_url: sourceUrl } : {}),
        category: String(req.body?.category || "General").trim().slice(0, 60),
        kind,
        published: req.body?.published !== false,
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      db.knowledge.unshift(entry);
      addAudit(req.user!.id, req.user!.email, "knowledge.add", topic, { module: "ai" });
      saveDb();
      res.status(201).json({ entry });
    }
  );

  app.put(
    "/api/admin/knowledge/:id",
    requireAdmin,
    requireRole("ai_manager", "content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const entry = db.knowledge.find((k) => k.id === req.params.id);
      if (!entry) return res.status(404).json({ error: "Knowledge entry not found." });
      if (req.body?.topic) entry.topic = String(req.body.topic).trim().slice(0, 140);
      if (req.body?.content !== undefined) entry.content = String(req.body.content).trim().slice(0, 8000);
      if (req.body?.category !== undefined) entry.category = String(req.body.category).trim().slice(0, 60);
      if (req.body?.source_url !== undefined) {
        entry.source_url = safeUrl(req.body.source_url) || undefined;
      }
      if (typeof req.body?.published === "boolean") entry.published = req.body.published;
      entry.updated_at = nowIso();
      entry.updated_by = req.user!.email;
      addAudit(req.user!.id, req.user!.email, "knowledge.update", entry.topic, { module: "ai" });
      saveDb();
      res.json({ entry });
    }
  );

  app.delete(
    "/api/admin/knowledge/:id",
    requireAdmin,
    requireRole("ai_manager", "content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const idx = db.knowledge.findIndex((k) => k.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: "Knowledge entry not found." });
      const [removed] = db.knowledge.splice(idx, 1);
      addAudit(req.user!.id, req.user!.email, "knowledge.delete", removed.topic, { module: "ai" });
      saveDb();
      res.json({ ok: true });
    }
  );

  // ---------- 11. INTEGRATIONS MANAGER ----------
  app.get("/api/admin/integrations", requireAdmin, (_req, res) => {
    const db = getDb();
    const resolved = resolveActiveGeminiConfig();
    const list = (db.integrations || defaultIntegrations()).map((item) => ({
      ...item,
      configured:
        item.adapter_type === "official_url_validator"
          ? true
          : Boolean(resolved.api_key),
      key_source:
        item.adapter_type === "official_url_validator" ? "built-in" : resolved.api_key_source,
      config_masked:
        item.adapter_type === "official_url_validator"
          ? "Allowlist active"
          : resolved.api_key
            ? maskSecret(resolved.api_key)
            : "",
    }));
    res.json({ integrations: list });
  });

  app.patch(
    "/api/admin/integrations/:id",
    requireAdmin,
    requireRole("ai_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const item = (db.integrations || []).find((i) => i.id === req.params.id);
      if (!item) return res.status(404).json({ error: "Integration not found." });
      if (typeof req.body?.enabled === "boolean") {
        item.enabled = req.body.enabled;
        if (item.id === "gemini_api") {
          db.ai_config!.active = req.body.enabled;
        }
      }
      addAudit(req.user!.id, req.user!.email, "integration.toggle", item.id, {
        module: "integrations",
        updated_value: `enabled=${item.enabled}`,
      });
      saveDb();
      res.json({ integration: item });
    }
  );

  app.post(
    "/api/admin/integrations/:id/test",
    requireAdmin,
    requireRole("ai_manager"),
    requireCsrf,
    rateLimit(15),
    async (req: AuthedAdminReq, res) => {
      const db = getDb();
      const item = (db.integrations || []).find((i) => i.id === req.params.id);
      if (!item) return res.status(404).json({ error: "Integration not found." });

      let ok = false;
      let message = "";
      if (item.adapter_type === "official_url_validator") {
        ok =
          isAllowedOfficialUrl("https://www.myscheme.gov.in") &&
          !isAllowedOfficialUrl("https://example.com");
        message = ok
          ? "Official portal allowlist validator passed (.gov.in / .nic.in check active)."
          : "Validator check failed.";
      } else if (item.adapter_type === "gemini_tts") {
        const started = Date.now();
        try {
          const audio = await synthesizeSpeechWithGemini({
            text: "Namaste, SchemeSaathi audio test.",
            lang: "en",
          });
          ok = Boolean(audio.audio_base64);
          message = `Connected successfully to gemini-3.8-flash-lite-tts in ${Date.now() - started} ms.`;
        } catch (err) {
          ok = false;
          message = err instanceof Error ? err.message : "Gemini TTS connection check failed.";
        }
      } else {
        const testRes = await testGeminiConnection();
        ok = testRes.ok;
        message = testRes.message;
      }

      item.last_tested_at = nowIso();
      item.last_test_ok = ok;
      item.last_test_message = message;
      if (!ok && (!item.error_log[0] || item.error_log[0].message !== message)) {
        item.error_log.unshift({ at: nowIso(), message });
        if (item.error_log.length > 20) item.error_log.length = 20;
      }
      saveDb();
      res.json({ ok, message, integration: item });
    }
  );

  // ---------- 12. WEBSITE CONTENT MANAGEMENT (CMS) ----------
  app.get("/api/admin/cms", requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({
      published: db.cms_content || defaultCmsContent(),
      draft: db.cms_draft || null,
      versions: (db.cms_versions || []).slice(0, 30),
    });
  });

  app.put(
    "/api/admin/cms/draft",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const base = db.cms_draft || db.cms_content || defaultCmsContent();
      const next: CmsContent = {
        ...base,
        ...(req.body?.content || {}),
        status: "draft",
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      db.cms_draft = next;
      addAudit(req.user!.id, req.user!.email, "cms.save_draft", "homepage", {
        module: "cms",
      });
      saveDb();
      res.json({ draft: next });
    }
  );

  app.post(
    "/api/admin/cms/publish",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const incoming = req.body?.content || db.cms_draft || db.cms_content || defaultCmsContent();
      const published: CmsContent = {
        ...(db.cms_content || defaultCmsContent()),
        ...incoming,
        status: "published",
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      if (!db.cms_versions) db.cms_versions = [];
      if (db.cms_content) {
        db.cms_versions.unshift({
          id: uid("cmsv"),
          admin_email: req.user!.email,
          note: String(req.body?.note || "Published homepage & website content").slice(0, 140),
          snapshot: JSON.parse(JSON.stringify(db.cms_content)),
          created_at: nowIso(),
        });
        if (db.cms_versions.length > 30) db.cms_versions.length = 30;
      }
      db.cms_content = published;
      db.cms_draft = null;
      addAudit(req.user!.id, req.user!.email, "cms.publish", "homepage", {
        module: "cms",
        updated_value: published.hero_heading,
      });
      saveDb();
      res.json({ published });
    }
  );

  app.post(
    "/api/admin/cms/versions/:id/restore",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const v = (db.cms_versions || []).find((item) => item.id === req.params.id);
      if (!v) return res.status(404).json({ error: "CMS version not found." });
      db.cms_content = {
        ...JSON.parse(JSON.stringify(v.snapshot)),
        status: "published",
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      db.cms_draft = null;
      addAudit(req.user!.id, req.user!.email, "cms.restore", v.id, { module: "cms" });
      saveDb();
      res.json({ published: db.cms_content });
    }
  );

  app.post(
    "/api/admin/cms/media",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    express.json({ limit: "10mb" }),
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const label = String(req.body?.label || "Uploaded image").trim().slice(0, 120);
      const dataUrl = String(req.body?.data_url || "");
      const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=]+)$/);
      if (!m || !ALLOWED_IMAGE_MIMES.has(m[1])) {
        return res.status(400).json({ error: "Image must be PNG, JPEG, WebP, or GIF." });
      }
      if (m[1] === "image/svg+xml") {
        return res.status(400).json({ error: "SVG uploads are blocked for security. Use PNG, JPEG, or WebP." });
      }
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 6 * 1024 * 1024) {
        return res.status(400).json({ error: "Image must be under 6 MB." });
      }
      const ext = m[1] === "image/png" ? ".png" : m[1] === "image/webp" ? ".webp" : m[1] === "image/gif" ? ".gif" : ".jpg";
      const fileName = `cms-${crypto.randomUUID()}${ext}`;
      const target = safeResolveWithin(getCmsMediaDir(), fileName);
      if (!target) return res.status(400).json({ error: "Invalid file path." });
      fs.writeFileSync(target, buf);

      const asset = {
        id: uid("asset"),
        label,
        url: `/api/cms/media/${fileName}`,
        mime_type: m[1],
        uploaded_at: nowIso(),
      };
      if (!db.cms_content) db.cms_content = defaultCmsContent();
      db.cms_content.media_assets.unshift(asset);
      saveDb();
      res.status(201).json({ asset });
    }
  );

  // Public serving route for CMS-uploaded images
  app.get("/api/cms/media/:file", (req, res) => {
    const target = safeResolveWithin(getCmsMediaDir(), req.params.file);
    if (!target || !fs.existsSync(target)) return res.status(404).end();
    const ext = path.extname(target).toLowerCase();
    const mime =
      ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
    res.setHeader("Content-Type", mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(target).pipe(res);
  });

  // ---------- 13. ANNOUNCEMENTS & NOTIFICATIONS ----------
  app.get("/api/admin/announcements", requireAdmin, (_req, res) => {
    res.json({ announcements: getDb().announcements || [] });
  });

  app.post(
    "/api/admin/announcements",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const title = String(req.body?.title || "").trim().slice(0, 140);
      const body = String(req.body?.body || "").trim().slice(0, 600);
      if (!title || !body) return res.status(400).json({ error: "Title and message body are required." });
      const levelRaw = String(req.body?.level || "info");
      const placementRaw = String(req.body?.placement || "banner");
      const item: AnnouncementItem = {
        id: uid("ann"),
        title,
        body,
        level: levelRaw === "important" || levelRaw === "maintenance" ? levelRaw : "info",
        placement: placementRaw === "homepage" || placementRaw === "both" ? placementRaw : "banner",
        link_url: safeUrl(req.body?.link_url) || undefined,
        link_label: String(req.body?.link_label || "").trim().slice(0, 60) || undefined,
        active: req.body?.active !== false,
        starts_at: req.body?.starts_at ? String(req.body.starts_at) : undefined,
        expires_at: req.body?.expires_at ? String(req.body.expires_at) : undefined,
        created_at: nowIso(),
        updated_at: nowIso(),
        created_by: req.user!.email,
      };
      if (!db.announcements) db.announcements = [];
      db.announcements.unshift(item);
      addAudit(req.user!.id, req.user!.email, "announcement.create", title, { module: "cms" });
      saveDb();
      res.status(201).json({ announcement: item });
    }
  );

  app.put(
    "/api/admin/announcements/:id",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const item = (db.announcements || []).find((a) => a.id === req.params.id);
      if (!item) return res.status(404).json({ error: "Announcement not found." });
      if (req.body?.title) item.title = String(req.body.title).trim().slice(0, 140);
      if (req.body?.body !== undefined) item.body = String(req.body.body).trim().slice(0, 600);
      if (["info", "important", "maintenance"].includes(String(req.body?.level || ""))) {
        item.level = req.body.level;
      }
      if (["banner", "homepage", "both"].includes(String(req.body?.placement || ""))) {
        item.placement = req.body.placement;
      }
      if (req.body?.link_url !== undefined) item.link_url = safeUrl(req.body.link_url) || undefined;
      if (req.body?.link_label !== undefined) item.link_label = String(req.body.link_label).trim().slice(0, 60) || undefined;
      if (typeof req.body?.active === "boolean") item.active = req.body.active;
      if (req.body?.starts_at !== undefined) item.starts_at = req.body.starts_at || undefined;
      if (req.body?.expires_at !== undefined) item.expires_at = req.body.expires_at || undefined;
      item.updated_at = nowIso();
      addAudit(req.user!.id, req.user!.email, "announcement.update", item.title, { module: "cms" });
      saveDb();
      res.json({ announcement: item });
    }
  );

  app.delete(
    "/api/admin/announcements/:id",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const idx = (db.announcements || []).findIndex((a) => a.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: "Announcement not found." });
      const [removed] = db.announcements!.splice(idx, 1);
      addAudit(req.user!.id, req.user!.email, "announcement.delete", removed.title, { module: "cms" });
      saveDb();
      res.json({ ok: true });
    }
  );

  // ---------- 14. USER & ADMINISTRATOR RBAC MANAGER ----------
  app.get("/api/admin/users", requireAdmin, (req, res) => {
    const db = getDb();
    const q = String(req.query.q || "").toLowerCase().trim();
    let users = db.users;
    if (q) {
      users = users.filter(
        (u) => u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)
      );
    }
    res.json({
      users: users.map((u) => ({
        ...safeUser(u),
        saved_count: (db.saved[u.id] || []).length,
        docs_count: db.documents.filter((d) => d.user_id === u.id).length,
        reminders_count: db.reminders.filter((r) => r.user_id === u.id).length,
        last_login_at: u.last_login_at || null,
      })),
    });
  });

  app.patch(
    "/api/admin/users/:id",
    requireAdmin,
    requireRole("super_admin"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.params.id);
      if (!user) return res.status(404).json({ error: "User not found." });

      const prevRole = `${user.role}/${user.admin_role || "none"}`;
      if (typeof req.body?.disabled === "boolean") {
        if (user.id === req.user!.id && req.body.disabled) {
          return res.status(400).json({ error: "You cannot disable your own active admin account." });
        }
        user.disabled = req.body.disabled;
        if (user.disabled) {
          db.sessions = db.sessions.filter((s) => s.user_id !== user.id);
        }
      }
      if (req.body?.role === "user" || req.body?.role === "admin") {
        if (user.id === req.user!.id && req.body.role !== "admin") {
          return res.status(400).json({ error: "You cannot remove your own administrator access." });
        }
        user.role = req.body.role;
      }
      if (
        ["super_admin", "scheme_manager", "content_manager", "ai_manager", "viewer"].includes(
          String(req.body?.admin_role || "")
        )
      ) {
        if (user.id === req.user!.id && req.body.admin_role !== "super_admin") {
          return res.status(400).json({ error: "You cannot downgrade your own super_admin role." });
        }
        user.admin_role = req.body.admin_role;
        user.role = "admin";
      }
      addAudit(req.user!.id, req.user!.email, "user.update", user.email, {
        module: "users",
        previous_value: prevRole,
        updated_value: `${user.role}/${user.admin_role || "none"}, disabled=${Boolean(user.disabled)}`,
      });
      saveDb();
      res.json({ user: safeUser(user) });
    }
  );

  // ---------- 15. WEBSITE SETTINGS ----------
  app.get("/api/admin/settings", requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ settings: db.site_settings || defaultSiteSettings() });
  });

  app.put(
    "/api/admin/settings",
    requireAdmin,
    requireRole("super_admin", "content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const curr = db.site_settings || defaultSiteSettings();
      const body = req.body || {};
      const accentRaw = String(body.accent_color || curr.accent_color);
      const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw : curr.accent_color;
      const supported = Array.isArray(body.supported_langs)
        ? (body.supported_langs.filter((l: unknown) => ["en", "hi", "bn"].includes(String(l))) as Lang[])
        : curr.supported_langs;
      const socialLinks = Array.isArray(body.social_links)
        ? body.social_links
            .filter((s: { label?: unknown; url?: unknown }) => s && safeUrl(s.url))
            .map((s: { label?: unknown; url?: unknown }) => ({
              label: String(s.label || "Link").trim().slice(0, 40),
              url: safeUrl(s.url),
            }))
            .slice(0, 10)
        : curr.social_links;

      db.site_settings = {
        site_name: String(body.site_name ?? curr.site_name).trim().slice(0, 60) || "SchemeSaathi",
        tagline: String(body.tagline ?? curr.tagline).trim().slice(0, 160),
        logo_url: safeUrl(body.logo_url) || (String(body.logo_url || "").startsWith("/api/cms/media/") ? String(body.logo_url) : curr.logo_url),
        favicon_url: String(body.favicon_url ?? curr.favicon_url).trim().slice(0, 200) || "/favicon.ico",
        default_lang: ["en", "hi", "bn"].includes(String(body.default_lang || "")) ? body.default_lang : curr.default_lang,
        supported_langs: supported.length ? supported : ["en", "hi", "bn"],
        accent_color: safeAccent,
        contact_email: String(body.contact_email ?? curr.contact_email).trim().slice(0, 120),
        contact_phone: String(body.contact_phone ?? curr.contact_phone).trim().slice(0, 40),
        social_links: socialLinks,
        footer_note: String(body.footer_note ?? curr.footer_note).trim().slice(0, 240),
        maintenance_mode: Boolean(body.maintenance_mode ?? curr.maintenance_mode),
        maintenance_message: String(body.maintenance_message ?? curr.maintenance_message).trim().slice(0, 300),
        public_visible: body.public_visible !== undefined ? Boolean(body.public_visible) : curr.public_visible,
        homepage_sections: {
          ...curr.homepage_sections,
          ...(typeof body.homepage_sections === "object" && body.homepage_sections ? body.homepage_sections : {}),
        },
        updated_at: nowIso(),
        updated_by: req.user!.email,
      };
      addAudit(req.user!.id, req.user!.email, "settings.update", db.site_settings.site_name, {
        module: "settings",
        updated_value: `maintenance=${db.site_settings.maintenance_mode}, lang=${db.site_settings.default_lang}`,
      });
      saveDb();
      res.json({ settings: db.site_settings });
    }
  );

  // ---------- 16. ANALYTICS & REPORTING ----------
  app.get("/api/admin/analytics", requireAdmin, (_req, res) => {
    const db = getDb();
    const a = db.analytics || defaultAnalytics();
    const topSchemes = Object.entries(a.scheme_views || {})
      .sort((x, y) => y[1] - x[1])
      .slice(0, 10)
      .map(([slug, views]) => {
        const s = getSchemeBySlug(slug);
        return { slug, title: s?.title.en || slug, category: s?.category || "", views };
      });
    const topCategories = Object.entries(a.category_searches || {})
      .sort((x, y) => y[1] - x[1])
      .slice(0, 8)
      .map(([category, count]) => ({ category, count }));
    const featureUsage = Object.entries(a.feature_usage || {})
      .sort((x, y) => y[1] - x[1])
      .map(([feature, count]) => ({ feature, count }));

    res.json({
      totals: {
        searches: a.total_searches,
        eligibility_checks: a.total_eligibility_checks,
        checklists: a.total_checklists,
        comparisons: a.total_comparisons,
        ai_queries: a.total_ai_queries,
        errors: a.total_errors,
      },
      top_schemes: topSchemes,
      top_categories: topCategories,
      feature_usage: featureUsage,
      language_prefs: a.language_prefs,
      top_questions: (a.top_questions || []).slice(0, 15),
      recent_errors: (a.recent_errors || []).slice(0, 25),
    });
  });

  app.post(
    "/api/admin/analytics/clear-errors",
    requireAdmin,
    requireRole("super_admin"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      if (db.analytics) {
        db.analytics.recent_errors = [];
        db.analytics.total_errors = 0;
        saveDb();
      }
      addAudit(req.user!.id, req.user!.email, "analytics.clear_errors", "error_log", {
        module: "analytics",
      });
      res.json({ ok: true });
    }
  );

  // ---------- 16B. BENEFIT GAP INTELLIGENCE ----------
  app.get("/api/admin/intelligence/benefit-gaps", requireAdmin, (req, res) => {
    const db = getDb();
    const mode = String(req.query.mode || "auto").trim().toLowerCase();
    const safeMode = mode === "actual" || mode === "demo" ? mode : "auto";
    const payload = computeBenefitGapIntelligence({
      schemes: getAllSchemes(),
      categories: db.categories || [],
      analytics: db.analytics || defaultAnalytics(),
      linkChecks: db.scheme_link_checks || {},
      reports: db.reports || [],
      mode: safeMode,
    });
    res.json(payload);
  });

  // ---------- 17. BACKUP & RESTORE (SECRET-FREE) ----------
  app.get("/api/admin/backups", requireAdmin, (_req, res) => {
    res.json({ backups: (getDb().backups || []).slice(0, 40) });
  });

  app.get("/api/admin/export/:kind", requireAdmin, (req: AuthedAdminReq, res) => {
    const kind = req.params.kind;
    let payload: unknown;
    let filename = `schemesaathi-${kind}-${nowIso().slice(0, 10)}.json`;
    const db = getDb();

    if (kind === "schemes") {
      payload = { exported_at: nowIso(), count: getAllSchemes().length, schemes: getAllSchemes() };
    } else if (kind === "cms") {
      payload = {
        exported_at: nowIso(),
        cms_content: db.cms_content || defaultCmsContent(),
        announcements: db.announcements || [],
      };
    } else if (kind === "config") {
      payload = buildConfigExportSecretFree();
    } else {
      return res.status(400).json({ error: "Export kind must be schemes, cms, or config." });
    }

    addAudit(req.user!.id, req.user!.email, `backup.export_${kind}`, filename, {
      module: "backup",
    });
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.send(JSON.stringify(payload, null, 2));
  });

  app.post(
    "/api/admin/backups/create",
    requireAdmin,
    requireRole("super_admin"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const id = uid("bkp");
      const filename = `snapshot-${id}.json`;
      const target = safeResolveWithin(getBackupsDir(), filename);
      if (!target) return res.status(400).json({ error: "Invalid backup path." });

      // Never store raw or encrypted API keys in snapshots
      const snapshotData = {
        version: 1,
        created_at: nowIso(),
        custom_schemes: db.schemes,
        scheme_overrides: db.scheme_overrides || {},
        document_overrides: db.document_overrides || [],
        cms_content: db.cms_content || defaultCmsContent(),
        announcements: db.announcements || [],
        knowledge: db.knowledge || [],
        categories: db.categories || [],
        comparator_settings: db.comparator_settings || defaultComparatorSettings(),
        site_settings: db.site_settings || defaultSiteSettings(),
        config_secret_free: buildConfigExportSecretFree(),
      };
      const serialized = JSON.stringify(snapshotData, null, 2);
      fs.writeFileSync(target, serialized, "utf-8");

      const record: BackupRecord = {
        id,
        kind: "full_snapshot",
        filename,
        size_bytes: Buffer.byteLength(serialized, "utf8"),
        summary: `${db.schemes.length} custom schemes, ${Object.keys(db.scheme_overrides || {}).length} overrides, ${db.knowledge.length} KB notes`,
        created_by: req.user!.email,
        created_at: nowIso(),
      };
      if (!db.backups) db.backups = [];
      db.backups.unshift(record);
      if (db.backups.length > 30) {
        const old = db.backups.pop();
        if (old) {
          const oldPath = safeResolveWithin(getBackupsDir(), old.filename);
          if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
      }
      addAudit(req.user!.id, req.user!.email, "backup.snapshot_create", id, {
        module: "backup",
        updated_value: record.summary,
      });
      saveDb();
      res.status(201).json({ backup: record });
    }
  );

  app.get("/api/admin/backups/:id/download", requireAdmin, (req, res) => {
    const db = getDb();
    const record = (db.backups || []).find((b) => b.id === req.params.id);
    if (!record) return res.status(404).json({ error: "Backup snapshot not found." });
    const target = safeResolveWithin(getBackupsDir(), record.filename);
    if (!target || !fs.existsSync(target)) {
      return res.status(404).json({ error: "Snapshot file is missing on disk." });
    }
    res.setHeader("Content-Disposition", `attachment; filename="${record.filename}"`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    fs.createReadStream(target).pipe(res);
  });

  app.post(
    "/api/admin/backups/:id/restore",
    requireAdmin,
    requireRole("super_admin"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const record = (db.backups || []).find((b) => b.id === req.params.id);
      if (!record) return res.status(404).json({ error: "Backup snapshot not found." });
      const target = safeResolveWithin(getBackupsDir(), record.filename);
      if (!target || !fs.existsSync(target)) {
        return res.status(404).json({ error: "Snapshot file is missing on disk." });
      }
      const data = JSON.parse(fs.readFileSync(target, "utf-8"));
      if (Array.isArray(data.custom_schemes)) db.schemes = data.custom_schemes;
      if (data.scheme_overrides && typeof data.scheme_overrides === "object") db.scheme_overrides = data.scheme_overrides;
      if (Array.isArray(data.document_overrides)) db.document_overrides = data.document_overrides;
      if (data.cms_content) db.cms_content = data.cms_content;
      if (Array.isArray(data.announcements)) db.announcements = data.announcements;
      if (Array.isArray(data.knowledge)) db.knowledge = data.knowledge;
      if (Array.isArray(data.categories)) db.categories = data.categories;
      if (data.comparator_settings) db.comparator_settings = data.comparator_settings;
      if (data.site_settings) db.site_settings = data.site_settings;

      addAudit(req.user!.id, req.user!.email, "backup.restore", record.id, {
        module: "backup",
        updated_value: `Restored snapshot ${record.created_at}`,
      });
      saveDb();
      invalidateSchemeCatalog();
      res.json({ ok: true, restored_from: record.created_at });
    }
  );

  // ---------- 18. EXISTING REPORTS / REVIEWS / CATEGORIES / CONTACT ----------
  app.get("/api/admin/reports", requireAdmin, (_req, res) => {
    res.json({ reports: getDb().reports });
  });

  app.patch(
    "/api/admin/reports/:id",
    requireAdmin,
    requireRole("scheme_manager", "content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const rep = db.reports.find((r) => r.id === req.params.id);
      if (!rep) return res.status(404).json({ error: "Report not found." });
      const status = String(req.body?.status || "");
      if (!["open", "resolved", "dismissed"].includes(status)) {
        return res.status(400).json({ error: "Invalid status." });
      }
      rep.status = status as "open" | "resolved" | "dismissed";
      if (typeof req.body?.resolution_note === "string") {
        rep.resolution_note = req.body.resolution_note.trim().slice(0, 400);
      }
      if (status === "resolved" || status === "dismissed") {
        rep.resolved_at = nowIso();
        rep.resolved_by = req.user!.email;
      }
      addAudit(req.user!.id, req.user!.email, "report.status", `${rep.id}:${status}`, { module: "moderation" });
      saveDb();
      res.json({ report: rep });
    }
  );

  // ---------- 19. SCHEME TRUST SYSTEM ----------
  app.get("/api/admin/trust/summary", requireAdmin, (_req, res) => {
    const db = getDb();
    const summary = computeTrustDashboardSummary(
      getAllSchemes(),
      db.scheme_link_checks || {},
      db.reports || []
    );
    res.json(summary);
  });

  app.get("/api/admin/trust/schemes", requireAdmin, (req, res) => {
    const db = getDb();
    const q = String(req.query.q || "").toLowerCase().trim();
    const filter = String(req.query.filter || "all").toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(5, Number(req.query.limit) || 20));
    const linkChecks = db.scheme_link_checks || {};

    const reportsBySlug = new Map<string, typeof db.reports>();
    for (const r of db.reports || []) {
      if (r.status !== "open") continue;
      const list = reportsBySlug.get(r.scheme_slug) || [];
      list.push(r);
      reportsBySlug.set(r.scheme_slug, list);
    }

    let rows = getAllSchemes()
      .filter((s) => s.active)
      .map((s) => {
        const trust = computeSchemeTrust(s, linkChecks[s.slug] || null, reportsBySlug.get(s.slug) || []);
        return {
          slug: s.slug,
          title: s.title.en,
          ministry: s.ministry,
          state_or_ministry: s.state_or_ministry || s.ministry,
          is_state_scheme: Boolean(s.is_state_scheme),
          state: s.state || "All India",
          category: s.category,
          source_url: s.source_url,
          apply_url: s.apply_url,
          official_website: s.official_website || s.source_url,
          source_publication_date: s.source_publication_date || "",
          last_verified_date: s.last_verified_date || s.checked_at || "",
          verification_note: s.verification_note || "",
          application_status: s.application_status || "unknown",
          conflict_flagged: Boolean(s.conflict_flagged),
          conflict_note: s.conflict_note || "",
          updated_at: s.updated_at || null,
          updated_by: s.updated_by || null,
          trust,
        };
      });

    if (q) {
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.slug.toLowerCase().includes(q) ||
          r.trust.responsible_body.toLowerCase().includes(q) ||
          r.trust.official_website.toLowerCase().includes(q)
      );
    }

    switch (filter) {
      case "official":
        rows = rows.filter((r) => r.trust.is_official_gov_domain);
        break;
      case "recently_verified":
        rows = rows.filter((r) => r.trust.verification_status === "recently_verified");
        break;
      case "needs_verification":
        rows = rows.filter((r) => r.trust.verification_status === "verification_required");
        break;
      case "unavailable":
        rows = rows.filter((r) => r.trust.verification_status === "information_unavailable");
        break;
      case "app_unknown":
        rows = rows.filter((r) => r.trust.application_status === "unknown");
        break;
      case "broken":
        rows = rows.filter((r) => r.trust.link_check?.status === "broken");
        break;
      case "outdated":
        rows = rows.filter((r) => r.trust.is_outdated);
        break;
      case "conflict":
        rows = rows.filter((r) => r.trust.has_conflict);
        break;
      case "missing_info":
        rows = rows.filter((r) => r.trust.missing_fields.length > 0);
        break;
      case "reported":
        rows = rows.filter((r) => r.trust.open_reports_count > 0);
        break;
      case "updated":
        rows = rows.filter((r) => Boolean(r.updated_at || r.trust.last_verified_date));
        rows.sort((a, b) => (b.updated_at || b.trust.last_verified_date || "").localeCompare(a.updated_at || a.trust.last_verified_date || ""));
        break;
      default:
        break;
    }

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = rows.slice((safePage - 1) * limit, safePage * limit);

    res.json({ items, total, page: safePage, limit, total_pages: totalPages });
  });

  app.patch(
    "/api/admin/trust/schemes/:slug",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const slug = sanitizeSlug(String(req.params.slug || ""));
      if (!slug) return res.status(400).json({ error: "Invalid scheme slug." });
      const existing = getSchemeBySlug(slug);
      if (!existing) return res.status(404).json({ error: "Scheme not found." });

      const body = (req.body || {}) as Record<string, unknown>;
      const patch: Partial<SchemeRecord> = {};

      if (body.official_website !== undefined) {
        const val = String(body.official_website || "").trim();
        if (val && !isSafeHttpUrl(val)) {
          return res.status(400).json({ error: "Official website must start with http:// or https://." });
        }
        patch.official_website = val;
      }
      if (body.source_url !== undefined) {
        const val = String(body.source_url || "").trim();
        if (val && !isSafeHttpUrl(val)) {
          return res.status(400).json({ error: "Official source URL must start with http:// or https://." });
        }
        patch.source_url = val;
      }
      if (body.apply_url !== undefined) {
        const val = String(body.apply_url || "").trim();
        if (val && !isSafeHttpUrl(val)) {
          return res.status(400).json({ error: "Official application URL must start with http:// or https://." });
        }
        patch.apply_url = val;
      }
      if (body.ministry !== undefined) {
        const val = String(body.ministry || "").trim().slice(0, 160);
        patch.ministry = val;
        patch.state_or_ministry = val;
      }
      if (body.department !== undefined) {
        patch.department = String(body.department || "").trim().slice(0, 160);
      }

      const validatePastOrTodayDate = (raw: string, label: string): string | null => {
        if (!raw) return "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
          throw new Error(`${label} must use YYYY-MM-DD format.`);
        }
        const ms = Date.parse(`${raw}T00:00:00Z`);
        if (!Number.isFinite(ms)) throw new Error(`${label} is not a valid calendar date.`);
        if (ms > Date.now() + 86_400_000) throw new Error(`${label} cannot be set to a future date.`);
        return raw;
      };

      try {
        if (body.source_publication_date !== undefined) {
          patch.source_publication_date =
            validatePastOrTodayDate(String(body.source_publication_date || "").trim(), "Source publication date") || "";
        }
        if (body.mark_verified_now === true) {
          const today = new Date().toISOString().slice(0, 10);
          patch.last_verified_date = today;
          patch.checked_at = today;
          patch.verified_by = req.user!.email;
        } else if (body.last_verified_date !== undefined) {
          const validDate = validatePastOrTodayDate(String(body.last_verified_date || "").trim(), "Last verified date") || "";
          patch.last_verified_date = validDate;
          patch.checked_at = validDate;
          patch.verified_by = validDate ? req.user!.email : "";
        }
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : "Invalid date." });
      }

      if (body.application_status !== undefined) {
        const st = String(body.application_status);
        if (!["open", "closed", "unknown"].includes(st)) {
          return res.status(400).json({ error: "Application status must be open, closed, or unknown." });
        }
        patch.application_status = st as "open" | "closed" | "unknown";
      }
      if (body.verification_note !== undefined) {
        patch.verification_note = String(body.verification_note || "").trim().slice(0, 500);
      }
      if (typeof body.conflict_flagged === "boolean") {
        patch.conflict_flagged = body.conflict_flagged;
      }
      if (body.conflict_note !== undefined) {
        patch.conflict_note = String(body.conflict_note || "").trim().slice(0, 400);
      }

      patch.updated_at = nowIso();
      patch.updated_by = req.user!.email;

      const db = getDb();
      const customIdx = db.schemes.findIndex((s) => s.slug === slug);
      let updated: SchemeRecord;
      if (customIdx !== -1) {
        updated = { ...db.schemes[customIdx], ...patch };
        db.schemes[customIdx] = updated;
      } else {
        if (!db.scheme_overrides) db.scheme_overrides = {};
        db.scheme_overrides[slug] = {
          ...(db.scheme_overrides[slug] || {}),
          ...patch,
        };
        updated = { ...existing, ...db.scheme_overrides[slug] };
      }

      pushSchemeVersion({
        slug,
        title: updated.title.en,
        adminEmail: req.user!.email,
        reason: body.mark_verified_now === true ? "Scheme trust record verified" : "Scheme trust metadata updated",
        action: "update",
        prev: existing,
        next: updated,
      });
      addAudit(req.user!.id, req.user!.email, "trust.update", slug, {
        module: "trust",
        updated_value: JSON.stringify({
          verified: patch.last_verified_date,
          app_status: patch.application_status,
          conflict_flagged: patch.conflict_flagged,
        }),
      });
      saveDb();
      invalidateSchemeCatalog();

      const fresh = getSchemeBySlug(slug) || updated;
      const openReports = db.reports.filter((r) => r.scheme_slug === slug && r.status === "open");
      res.json({
        scheme: fresh,
        trust: computeSchemeTrust(fresh, db.scheme_link_checks?.[slug] || null, openReports),
      });
    }
  );

  app.post(
    "/api/admin/trust/schemes/:slug/check-link",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    rateLimit(30),
    async (req: AuthedAdminReq, res) => {
      const slug = sanitizeSlug(String(req.params.slug || ""));
      if (!slug) return res.status(400).json({ error: "Invalid scheme slug." });
      const scheme = getSchemeBySlug(slug);
      if (!scheme) return res.status(404).json({ error: "Scheme not found." });

      const targetUrl = scheme.official_website || scheme.source_url || scheme.apply_url || "";
      const result = await checkSchemeOfficialUrl({
        slug,
        url: targetUrl,
        applyUrl: scheme.apply_url,
        checkedBy: req.user!.email,
      });

      const db = getDb();
      if (!db.scheme_link_checks) db.scheme_link_checks = {};
      db.scheme_link_checks[slug] = result;
      addAudit(req.user!.id, req.user!.email, "trust.link_check", `${slug}:${result.status}`, {
        module: "trust",
        status: result.status === "broken" ? "failure" : "success",
      });
      saveDb();

      const openReports = db.reports.filter((r) => r.scheme_slug === slug && r.status === "open");
      res.json({
        link_check: result,
        trust: computeSchemeTrust(scheme, result, openReports),
      });
    }
  );

  app.post(
    "/api/admin/trust/check-links-batch",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    rateLimit(10),
    async (req: AuthedAdminReq, res) => {
      const db = getDb();
      if (!db.scheme_link_checks) db.scheme_link_checks = {};
      const limit = Math.min(12, Math.max(1, Number(req.body?.limit) || 6));
      const requestedSlugs = Array.isArray(req.body?.slugs)
        ? (req.body.slugs as unknown[]).map((s) => sanitizeSlug(String(s))).filter(Boolean).slice(0, 12)
        : [];

      const activeSchemes = getAllSchemes().filter((s) => s.active);
      let candidates: SchemeRecord[];
      if (requestedSlugs.length > 0) {
        const set = new Set(requestedSlugs);
        candidates = activeSchemes.filter((s) => set.has(s.slug));
      } else {
        // Prioritize schemes with open reports first, then unchecked schemes
        const reportedSlugs = new Set(db.reports.filter((r) => r.status === "open").map((r) => r.scheme_slug));
        candidates = activeSchemes
          .filter((s) => reportedSlugs.has(s.slug) || !db.scheme_link_checks![s.slug])
          .sort((a, b) => Number(reportedSlugs.has(b.slug)) - Number(reportedSlugs.has(a.slug)))
          .slice(0, limit);
      }

      const results = [];
      for (const s of candidates) {
        const url = s.official_website || s.source_url || s.apply_url || "";
        const check = await checkSchemeOfficialUrl({
          slug: s.slug,
          url,
          applyUrl: s.apply_url,
          checkedBy: req.user!.email,
          timeoutMs: 5000,
        });
        db.scheme_link_checks[s.slug] = check;
        results.push(check);
      }

      addAudit(req.user!.id, req.user!.email, "trust.link_check_batch", `checked:${results.length}`, {
        module: "trust",
      });
      saveDb();

      const summary = computeTrustDashboardSummary(getAllSchemes(), db.scheme_link_checks, db.reports || []);
      res.json({ checked: results, summary });
    }
  );

  app.get("/api/admin/reviews", requireAdmin, (_req, res) => {
    res.json({ reviews: getDb().reviews });
  });

  app.patch(
    "/api/admin/reviews/:id",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const rev = db.reviews.find((r) => r.id === req.params.id);
      if (!rev) return res.status(404).json({ error: "Review not found." });
      const status = String(req.body?.status || "");
      if (!["pending", "approved", "hidden"].includes(status)) {
        return res.status(400).json({ error: "Invalid status." });
      }
      rev.status = status as "pending" | "approved" | "hidden";
      addAudit(req.user!.id, req.user!.email, "review.status", `${rev.id}:${status}`, { module: "moderation" });
      saveDb();
      res.json({ review: rev });
    }
  );

  app.get("/api/admin/categories", requireAdmin, (_req, res) => {
    res.json({ categories: getDb().categories });
  });

  app.post(
    "/api/admin/categories",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const id = sanitizeSlug(String(req.body?.id || req.body?.name?.en || ""));
      const nameEn = String(req.body?.name?.en || "").trim();
      if (!id || !nameEn) return res.status(400).json({ error: "Category ID and English name are required." });
      if (db.categories.some((c) => c.id === id)) {
        return res.status(409).json({ error: "Category already exists." });
      }
      const cat = {
        id,
        name: {
          en: nameEn,
          hi: String(req.body?.name?.hi || nameEn).trim(),
          bn: String(req.body?.name?.bn || nameEn).trim(),
        },
        description: String(req.body?.description || "").trim(),
      };
      db.categories.push(cat);
      addAudit(req.user!.id, req.user!.email, "category.create", id, { module: "schemes" });
      saveDb();
      res.status(201).json({ category: cat });
    }
  );

  app.delete(
    "/api/admin/categories/:id",
    requireAdmin,
    requireRole("scheme_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const idx = db.categories.findIndex((c) => c.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: "Category not found." });
      const [removed] = db.categories.splice(idx, 1);
      addAudit(req.user!.id, req.user!.email, "category.delete", removed.id, { module: "schemes" });
      saveDb();
      res.json({ ok: true });
    }
  );

  app.get("/api/admin/contact", requireAdmin, (_req, res) => {
    res.json({ messages: getDb().contact_messages });
  });

  app.patch(
    "/api/admin/contact/:id",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const msg = db.contact_messages.find((m) => m.id === req.params.id);
      if (!msg) return res.status(404).json({ error: "Message not found." });
      const status = String(req.body?.status || "");
      if (!["new", "replied", "closed"].includes(status)) {
        return res.status(400).json({ error: "Invalid status." });
      }
      msg.status = status as "new" | "replied" | "closed";
      addAudit(req.user!.id, req.user!.email, "contact.status", `${msg.id}:${status}`, { module: "moderation" });
      saveDb();
      res.json({ message: msg });
    }
  );

  app.delete(
    "/api/admin/contact/:id",
    requireAdmin,
    requireRole("content_manager"),
    requireCsrf,
    (req: AuthedAdminReq, res) => {
      const db = getDb();
      const idx = db.contact_messages.findIndex((m) => m.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: "Message not found." });
      const [removed] = db.contact_messages.splice(idx, 1);
      addAudit(req.user!.id, req.user!.email, "contact.delete", removed.id, { module: "moderation" });
      saveDb();
      res.json({ ok: true });
    }
  );
}

// Keep unused imports clean by exporting helper for server.ts bootstrap
export function getResolvedAdminAiProvider() {
  const db = getDb();
  const cfg = db.ai_config!;
  const decrypted = decryptSecret(cfg.api_key_encrypted, cfg.api_key_iv, cfg.api_key_auth_tag);
  const envKey = process.env.GEMINI_API_KEY?.trim() || "";
  const apiKey = decrypted || envKey;
  const source: "admin" | "env" | "none" = decrypted ? "admin" : envKey ? "env" : "none";
  const geminiInt = (db.integrations || []).find((i) => i.id === "gemini_api");
  const enabled = cfg.active !== false && (geminiInt ? geminiInt.enabled : true);
  const resolvedModel = cfg.model || "gemini-4-hydrogen";
  return {
    enabled,
    provider: cfg.provider,
    model: resolvedModel,
    thinking_level: resolveThinkingLevel(resolvedModel, cfg.thinking_level),
    max_response_length: cfg.max_response_length,
    personality: cfg.personality,
    default_language: cfg.default_language,
    system_prompt: cfg.system_prompt,
    response_behavior: cfg.response_behavior,
    api_key: apiKey,
    api_key_source: source,
  };
}
