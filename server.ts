import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { computeProfileCompletion, evaluateEligibility, isProfileEmpty } from "./server/eligibility.ts";
import {
  GeminiApiError,
  analyzeSchemeComparisonWithGemini,
  answerComparisonQuestionWithGemini,
  answerDocumentQuestionWithGemini,
  diagnoseRejectionWithGemini,
  extractDocumentTextWithGemini,
  generateSchemeChat,
  generateVoiceExplanationScriptWithGemini,
  isGeminiModelCoolingDown,
  resolveActiveGeminiConfig,
  sanitizeBase64Payload,
  setAiConfigProvider,
  setGeminiFailureReporter,
  synthesizeSpeechWithGemini,
  transcribeAudioWithGemini,
  translatePlainTextWithGemini,
  translateSchemeCardsBatchWithGemini,
  translateSchemeDetailsWithGemini,
  type TranslatedSchemeContent,
} from "./server/gemini.ts";
import { getResolvedAdminAiProvider, registerAdminRoutes } from "./server/adminRoutes.ts";
import { computeBenefitGapIntelligence } from "./server/benefitGap.ts";
import { computeSchemeTrust } from "./server/trustSystem.ts";
import {
  analyzeSchemeCompatibility,
  buildBalancedFinalRecommendation,
  buildComparisonVoiceScript,
  buildSchemeComparison,
  recommendGuidedSchemes,
} from "./server/comparator.ts";
import { findCommonDocuments, generateSchemeChecklist } from "./server/smartChecklist.ts";
import {
  classifyAssistantQuery,
  type ConversationTurnInput,
} from "./server/assistantIntent.ts";
import {
  buildOutOfScopeOrEmptyReply,
  canAnswerConceptLocally,
  classifyOfficialLink,
  diagnoseRejectionLocally,
  generateLocalSchemeChat,
  identifySchemeFromNotice,
  matchRejectionPattern,
} from "./server/localFallback.ts";
import {
  applyLocalizedOverlay,
  computeSchemeSourceHash,
  getSchemeTranslation,
  getTranslationStats,
  hasNonLatinScript,
  preservesCriticalFacts,
  saveCardTranslation,
  saveFullTranslation,
  type StoredSchemeCardTranslation,
} from "./server/schemeTranslations.ts";
import {
  filterSchemes,
  getAllSchemes,
  getCatalogLoadError,
  getCatalogMeta,
  getSchemeBySlug,
  searchRelevantSchemesForQuery,
  setSchemeOverlayProvider,
  toSchemeListSummary,
} from "./server/schemeLoader.ts";
import { DOCUMENT_TYPES, INTRO_CAPTIONS, PROFILE_FIELDS } from "./server/seedData.ts";
import {
  addAudit,
  defaultAnalytics,
  defaultCmsContent,
  defaultComparatorSettings,
  defaultSiteSettings,
  deleteEncryptedFile,
  getDb,
  getMaxUploadBytes,
  getMediaDir,
  hasPersistentDocumentKey,
  hashPassword,
  isAllowedOfficialUrl,
  isSafeHttpUrl,
  nowIso,
  readEncryptedFile,
  saveDb,
  saveEncryptedFile,
  trackAnalytics,
  uid,
  verifyPassword,
} from "./server/store.ts";
import type {
  CitizenProfile,
  DocumentStatus,
  Lang,
  SavedSmartChecklist,
  SchemeRecord,
  SessionRecord,
  SmartChecklistDocument,
  UserRecord,
} from "./server/types.ts";

const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = "schemesaathi_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Global defensive HTTP security headers (iframe-compatible: no X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)");
  next();
});

app.use(express.json({ limit: "12mb" }));

// Wire unified live scheme overlay (schemes.json + custom/imported schemes + overrides) & dynamic AI provider
setSchemeOverlayProvider(() => {
  const db = getDb();
  return {
    customSchemes: db.schemes || [],
    overrides: db.scheme_overrides || {},
  };
});
setAiConfigProvider(getResolvedAdminAiProvider);
setGeminiFailureReporter(({ operation, parsed, integrationId }) => {
  try {
    trackAnalytics({ type: "error", source: operation, message: parsed.displayMessage });
    const db = getDb();
    const target = (db.integrations || []).find((i) => i.id === integrationId);
    if (target) {
      target.last_tested_at = nowIso();
      target.last_test_ok = false;
      target.last_test_message = parsed.displayMessage;
      if (!target.error_log) target.error_log = [];
      if (!target.error_log[0] || target.error_log[0].message !== parsed.displayMessage) {
        target.error_log.unshift({ at: nowIso(), message: parsed.displayMessage });
        if (target.error_log.length > 20) target.error_log.length = 20;
      }
      saveDb();
    }
  } catch {
    // never let error logging crash a request handler
  }
});

function isAiConfigured(): boolean {
  const cfg = resolveActiveGeminiConfig();
  return Boolean(cfg.api_key && cfg.enabled);
}

function isIntegrationEnabled(integrationId: "gemini_api" | "gemini_tts" | "gemini_transcribe"): boolean {
  const found = (getDb().integrations || []).find((i) => i.id === integrationId);
  return found ? found.enabled !== false : true;
}

function getActiveAnnouncements() {
  const db = getDb();
  const now = Date.now();
  return (db.announcements || []).filter((a) => {
    if (!a.active) return false;
    if (a.starts_at) {
      const st = Date.parse(a.starts_at);
      if (Number.isFinite(st) && st > now) return false;
    }
    if (a.expires_at) {
      const ex = Date.parse(a.expires_at);
      if (Number.isFinite(ex) && ex < now) return false;
    }
    return true;
  });
}

function mergeAdminDocOverrides(schemeSlug: string, docs: SmartChecklistDocument[]): SmartChecklistDocument[] {
  const overrides = (getDb().document_overrides || []).filter(
    (o) => o.scheme_slug === schemeSlug && !o.archived
  );
  if (!overrides.length) return docs;
  const merged = [...docs];
  for (const ov of overrides) {
    const existingIdx = merged.findIndex(
      (d) => d.name.toLowerCase().trim() === ov.name.toLowerCase().trim()
    );
    const mapped: SmartChecklistDocument = {
      id: `admin-${ov.id}`,
      canonical_key: ov.name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
      name: ov.name,
      official_requirement_text: ov.description || ov.name,
      short_explanation: ov.description || `Updated requirement (${ov.requirement_level}).`,
      why_required: ov.description || "Specified in the official scheme guidelines.",
      requirement_level: ov.requirement_level,
      status: existingIdx >= 0 ? merged[existingIdx].status : "pending",
      validity_or_format: ov.validity_or_format,
      issuing_authority: ov.issuing_authority || "Respective government office",
      where_to_obtain: ov.issuing_authority || "Authorized government office or portal",
      application_procedure: ov.preparation_instructions || "Check the official scheme portal for submission steps.",
      prerequisites: [],
      preparation_tips: ov.preparation_instructions ? [ov.preparation_instructions] : [],
      official_source_url: ov.official_url || "",
      official_source_label: ov.official_url ? "Official Portal" : "Admin verified requirement",
      doc_official_url: ov.official_url,
      doc_official_label: ov.official_url ? "Official Link" : undefined,
      is_verified_metadata: true,
      profile_matched: true,
      in_vault: existingIdx >= 0 ? merged[existingIdx].in_vault : false,
      icon: existingIdx >= 0 ? merged[existingIdx].icon : "document",
    };
    if (existingIdx >= 0) {
      merged[existingIdx] = { ...merged[existingIdx], ...mapped, id: merged[existingIdx].id };
    } else {
      merged.push(mapped);
    }
  }
  return merged;
}

// Bounded in-memory rate limiter per IP + route
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function pruneRateBuckets(now: number) {
  for (const [k, v] of rateBuckets) {
    if (now > v.resetAt) rateBuckets.delete(k);
  }
}
const rateCleanupTimer = setInterval(() => pruneRateBuckets(Date.now()), 5 * 60_000);
rateCleanupTimer.unref?.();

function rateLimit(maxPerMin: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || "local"}:${req.path}`;
    const now = Date.now();
    if (rateBuckets.size > 5000) {
      pruneRateBuckets(now);
    }
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMin) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
      return;
    }
    bucket.count += 1;
    next();
  };
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      // Ignore malformed percent-encoded cookie values
    }
  }
  return result;
}

function setSessionCookie(res: Response, token: string) {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  );
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

interface AuthedRequest extends Request {
  user?: UserRecord;
  session?: SessionRecord;
}

function attachSession(req: AuthedRequest, _res: Response, next: NextFunction) {
  const cookies = parseCookies(req.headers.cookie);
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const token = bearer || cookies[SESSION_COOKIE] || "";
  if (!token) {
    next();
    return;
  }
  const db = getDb();
  const session = db.sessions.find((s) => s.token === token);
  if (!session) {
    next();
    return;
  }
  if (new Date(session.expires_at).getTime() < Date.now()) {
    db.sessions = db.sessions.filter((s) => s.token !== token);
    saveDb();
    next();
    return;
  }
  const user = db.users.find((u) => u.id === session.user_id);
  if (user && !user.disabled) {
    req.session = session;
    req.user = user;
  }
  next();
}

app.use(attachSession);

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || !req.session) {
    res.status(401).json({ error: "Please sign in to access this feature." });
    return;
  }
  next();
}

function requireCsrf(req: AuthedRequest, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    next();
    return;
  }
  if (!req.session) {
    next();
    return;
  }
  // Requests using Authorization: Bearer are immune to classic cookie CSRF, otherwise require matching X-CSRF-Token
  const hasBearer = Boolean(req.headers.authorization?.startsWith("Bearer "));
  const provided = String(req.headers["x-csrf-token"] || "");
  if (!hasBearer) {
    const expected = req.session.csrf;
    const valid =
      provided.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
    if (!valid) {
      res.status(403).json({ error: "Invalid or missing security token (X-CSRF-Token). Please refresh and try again." });
      return;
    }
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || !req.session) {
    res.status(401).json({ error: "Sign in required." });
    return;
  }
  if (req.user.role !== "admin") {
    res.status(403).json({ error: "Administrator access required." });
    return;
  }
  next();
}

function safeUser(u: UserRecord) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    admin_role: u.role === "admin" ? u.admin_role || "super_admin" : undefined,
    disabled: Boolean(u.disabled),
    settings: u.settings,
    created_at: u.created_at,
  };
}

function createSessionFor(res: Response, user: UserRecord): SessionRecord {
  const db = getDb();
  const session: SessionRecord = {
    token: crypto.randomBytes(32).toString("hex"),
    user_id: user.id,
    csrf: crypto.randomBytes(24).toString("hex"),
    created_at: nowIso(),
    expires_at: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  };
  db.sessions.push(session);
  saveDb();
  setSessionCookie(res, session.token);
  return session;
}

function normalizeLang(input: unknown): Lang {
  if (input === "hi" || input === "bn" || input === "en") return input;
  return "en";
}

function localizeScheme(s: SchemeRecord, lang: Lang) {
  const db = getDb();
  const linkCheck = db.scheme_link_checks?.[s.slug] || null;
  const openReports = db.reports.filter((r) => r.scheme_slug === s.slug && r.status === "open");
  return {
    ...applyLocalizedOverlay(s, lang),
    trust: computeSchemeTrust(s, linkCheck, openReports),
  };
}

function findCatalogScheme(slug: string): SchemeRecord | undefined {
  const fromJson = getSchemeBySlug(slug);
  if (fromJson) return fromJson;
  return getDb().schemes.find((s) => s.slug === slug);
}

function getCombinedActiveSchemes(): SchemeRecord[] {
  return getAllSchemes().filter((s) => s.active);
}

// ============================================================
// HEALTH & PUBLIC META
// ============================================================
app.get("/api/health", (_req, res) => {
  const meta = getCatalogMeta();
  const aiCfg = resolveActiveGeminiConfig();
  res.json({
    status: meta.load_error ? "degraded" : "ok",
    schemes: meta.total,
    schemes_error: meta.load_error,
    ai_configured: isAiConfigured(),
    ai_model: aiCfg.model,
    persistent_document_key: hasPersistentDocumentKey(),
    checked_at: null,
  });
});

app.get("/api/public/site", (_req, res) => {
  const db = getDb();
  const intro = db.intro_media;
  const introVisible = Boolean(intro && intro.visible !== false);
  const introExists = introVisible
    ? (() => {
        const fp = path.resolve(getMediaDir(), path.basename(intro!.stored_name));
        return fp.startsWith(getMediaDir() + path.sep) && fs.existsSync(fp);
      })()
    : false;

  res.json({
    cms: db.cms_content || defaultCmsContent(),
    settings: db.site_settings || defaultSiteSettings(),
    comparator_settings: db.comparator_settings || defaultComparatorSettings(),
    announcements: getActiveAnnouncements(),
    intro_media: introExists && intro
      ? {
          title: intro.title,
          description: intro.description,
          filename: intro.filename,
          mime_type: intro.mime_type,
          size_bytes: intro.size_bytes,
          uploaded_at: intro.uploaded_at,
          autoplay: Boolean(intro.autoplay),
          loop: Boolean(intro.loop),
          muted: intro.muted !== false,
          visible: true,
          url: `/api/media/intro?v=${encodeURIComponent(intro.uploaded_at)}`,
          thumbnail_url: intro.thumbnail_stored_name
            ? `/api/media/intro/thumbnail?v=${encodeURIComponent(intro.uploaded_at)}`
            : null,
        }
      : null,
  });
});

app.get("/api/categories", (_req, res) => {
  const db = getDb();
  const meta = getCatalogMeta();
  const counts = new Map(meta.categories.map((c) => [c.id, c.count]));
  const categories = db.categories.map((c) => ({
    ...c,
    count: counts.get(c.id) || 0,
  }));
  res.json({ categories });
});

app.get("/api/profile-fields", (_req, res) => {
  res.json({ fields: PROFILE_FIELDS });
});

app.get("/api/document-types", (_req, res) => {
  const aiReady = isAiConfigured();
  res.json({
    document_types: DOCUMENT_TYPES,
    max_upload_mb: Math.round(getMaxUploadBytes() / (1024 * 1024)),
    ocr_languages: aiReady ? ["eng", "hin", "ben"] : [],
    ocr_engine: aiReady ? "multimodal-ai" : "disabled",
    persistent_encryption: hasPersistentDocumentKey(),
  });
});

app.get("/api/media/intro/thumbnail", (_req, res) => {
  const db = getDb();
  const thumb = db.intro_media?.thumbnail_stored_name;
  if (!thumb) {
    res.status(404).end();
    return;
  }
  const filePath = path.resolve(getMediaDir(), path.basename(thumb));
  if (!filePath.startsWith(getMediaDir() + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader("Content-Type", db.intro_media?.thumbnail_mime_type || "image/jpeg");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=3600");
  fs.createReadStream(filePath).pipe(res);
});

app.get("/api/media/intro/info", (_req, res) => {
  const db = getDb();
  const meta = db.intro_media;
  if (!meta || meta.visible === false) {
    res.json({ available: false, media: null });
    return;
  }
  const filePath = path.resolve(getMediaDir(), path.basename(meta.stored_name));
  const exists = filePath.startsWith(getMediaDir() + path.sep) && fs.existsSync(filePath);
  if (!exists) {
    res.json({ available: false, media: null });
    return;
  }
  res.json({
    available: true,
    media: {
      title: meta.title,
      description: meta.description,
      filename: meta.filename,
      mime_type: meta.mime_type,
      size_bytes: meta.size_bytes,
      uploaded_at: meta.uploaded_at,
      autoplay: Boolean(meta.autoplay),
      loop: Boolean(meta.loop),
      muted: meta.muted !== false,
      visible: true,
      url: `/api/media/intro?v=${encodeURIComponent(meta.uploaded_at)}`,
      thumbnail_url: meta.thumbnail_stored_name
        ? `/api/media/intro/thumbnail?v=${encodeURIComponent(meta.uploaded_at)}`
        : null,
    },
  });
});

app.get("/api/media/:name", (req, res) => {
  const name = req.params.name;
  if (name === "captions-en" || name === "captions-hi" || name === "captions-bn") {
    res.setHeader("Content-Type", "text/vtt; charset=utf-8");
    res.send(INTRO_CAPTIONS[name]);
    return;
  }
  if (name === "intro") {
    const db = getDb();
    const meta = db.intro_media;
    const candidateName = meta ? path.basename(meta.stored_name) : "intro.mp4";
    const filePath = path.resolve(getMediaDir(), candidateName);
    if (!filePath.startsWith(getMediaDir() + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: "No intro video file uploaded yet." });
      return;
    }

    const stat = fs.statSync(filePath);
    const totalSize = stat.size;
    const contentType = meta?.mime_type || "video/mp4";
    const range = req.headers.range;

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (!match) {
        res.status(416).end();
        return;
      }
      const start = parseInt(match[1], 10);
      const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
      if (start >= totalSize || start > end) {
        res.status(416).setHeader("Content-Range", `bytes */${totalSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
      res.setHeader("Content-Length", String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader("Content-Length", String(totalSize));
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  res.status(404).json({ error: "Media item not found." });
});

// Public Quick Scheme Search Wizard (no account required)
app.post("/api/quick-search", rateLimit(40), (req, res) => {
  const db = getDb();
  const lang = normalizeLang(req.body?.lang);
  const incoming = (req.body?.profile || req.body || {}) as Record<string, unknown>;
  const cleaned: CitizenProfile = {};

  if (incoming.age !== undefined && incoming.age !== "") {
    const n = Number(incoming.age);
    if (Number.isFinite(n) && n >= 0 && n <= 120) cleaned.age = Math.floor(n);
  }
  if (incoming.annual_income !== undefined && incoming.annual_income !== "") {
    const n = Number(incoming.annual_income);
    if (Number.isFinite(n) && n >= 0) cleaned.annual_income = Math.round(n);
  }
  if (["female", "male", "other"].includes(String(incoming.gender))) {
    cleaned.gender = incoming.gender as CitizenProfile["gender"];
  }
  if (typeof incoming.state === "string" && incoming.state.trim()) {
    cleaned.state = incoming.state.trim();
  }
  if (typeof incoming.district === "string" && incoming.district.trim()) {
    cleaned.district = incoming.district.trim().slice(0, 80);
  }
  if (["rural", "urban"].includes(String(incoming.residence))) {
    cleaned.residence = incoming.residence as CitizenProfile["residence"];
  }
  if (["individual", "institution", "organization"].includes(String(incoming.applicant_type))) {
    cleaned.applicant_type = incoming.applicant_type as CitizenProfile["applicant_type"];
  }
  if (["indian", "foreign"].includes(String(incoming.nationality))) {
    cleaned.nationality = incoming.nationality as CitizenProfile["nationality"];
  }
  if (typeof incoming.is_government_employee === "boolean") {
    cleaned.is_government_employee = incoming.is_government_employee;
  }
  const occs = ["farmer", "artisan_vendor", "salaried", "private_employee", "government_employee", "self_employed", "student", "homemaker", "unemployed", "business_owner", "daily_wage_worker", "other"];
  if (occs.includes(String(incoming.occupation))) {
    cleaned.occupation = incoming.occupation as CitizenProfile["occupation"];
  }
  for (const key of [
    "owns_cultivable_land",
    "has_pucca_house",
    "has_bpl_or_priority_card",
    "has_girl_child_under_10",
    "has_lpg_connection",
    "income_tax_payer",
    "has_bank_account",
  ] as const) {
    if (typeof incoming[key] === "boolean") {
      cleaned[key] = incoming[key] as boolean;
    }
  }

  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }

  const blankProfile = isProfileEmpty(cleaned);
  const rank = { eligible: 0, needs_info: 1, ineligible: 2 };
  const evaluated = getCombinedActiveSchemes()
    .map((s) => ({
      scheme: s,
      eligibility: evaluateEligibility(s, cleaned, lang),
    }))
    .sort((a, b) => {
      const statusDiff = rank[a.eligibility.status] - rank[b.eligibility.status];
      if (statusDiff !== 0) return statusDiff;
      const metDiff = b.eligibility.met_count - a.eligibility.met_count;
      if (metDiff !== 0) return metDiff;
      const scoreDiff = b.eligibility.score - a.eligibility.score;
      if (scoreDiff !== 0) return scoreDiff;
      const aUnres = a.scheme.rule_coverage?.unresolved_conditions.length || 0;
      const bUnres = b.scheme.rule_coverage?.unresolved_conditions.length || 0;
      return aUnres - bUnres;
    });

  const counts = {
    eligible: evaluated.filter((r) => r.eligibility.status === "eligible").length,
    needs_info: evaluated.filter((r) => r.eligibility.status === "needs_info").length,
    ineligible: evaluated.filter((r) => r.eligibility.status === "ineligible").length,
  };

  // Return top 60 sorted matches so the UI stays fast while reporting accurate totals across all records
  const results = evaluated.slice(0, 60).map((r) => ({
    ...toSchemeListSummary(localizeScheme(r.scheme, lang)),
    eligibility: r.eligibility,
  }));

  res.json({
    results,
    counts,
    is_blank_profile: blankProfile,
    total_evaluated: evaluated.length,
  });
});

// Public Contact & Feedback Form
app.post("/api/contact", rateLimit(10), (req, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 100);
  const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 140);
  const topic = String(req.body?.topic || "General inquiry").trim().slice(0, 100);
  const message = String(req.body?.message || "").trim().slice(0, 1500);

  if (name.length < 2) {
    res.status(400).json({ error: "Please enter your name." });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (message.length < 10) {
    res.status(400).json({ error: "Please enter a brief message (at least 10 characters)." });
    return;
  }

  const db = getDb();
  const entry = {
    id: uid("msg"),
    name,
    email,
    topic,
    message,
    status: "new" as const,
    created_at: nowIso(),
  };
  db.contact_messages.unshift(entry);
  saveDb();
  res.status(201).json({ ok: true, id: entry.id });
});

// Multilingual Speech Synthesis (English, Hindi, Bengali), Speech Translation & Voice Transcription
app.post("/api/speech/translate", rateLimit(30), requireCsrf, async (req, res) => {
  const text = String(req.body?.text || "").trim();
  const lang = normalizeLang(req.body?.lang);
  if (!text) {
    res.status(400).json({ error: "Text is required for translation." });
    return;
  }
  if (lang === "en" && !/[\u0900-\u097F\u0980-\u09FF]/.test(text)) {
    res.json({ translated_text: text, lang: "en", cached: true });
    return;
  }
  try {
    const translated_text = await translatePlainTextWithGemini({ text, lang });
    res.json({ translated_text, lang, cached: false });
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : "Could not translate text for audio playback.",
    });
  }
});

app.post("/api/speech/tts", rateLimit(30), requireCsrf, async (req, res) => {
  const text = String(req.body?.text || "").trim();
  const lang = normalizeLang(req.body?.lang);
  if (!text) {
    res.status(400).json({ error: "Text is required for audio explanation." });
    return;
  }
  if (!isAiConfigured() || !isIntegrationEnabled("gemini_tts")) {
    res.status(503).json({
      error: "Text-to-Speech integration is currently disabled or missing an API key.",
    });
    return;
  }
  try {
    const audio = await synthesizeSpeechWithGemini({ text, lang });
    res.json(audio);
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : "Could not generate audio explanation right now.",
    });
  }
});

app.post("/api/speech/transcribe", rateLimit(25), requireCsrf, async (req, res) => {
  const base64Data = sanitizeBase64Payload(String(req.body?.data_base64 || ""));
  const mimeType = String(req.body?.mime_type || "audio/webm").split(";")[0].trim().toLowerCase();
  const lang = normalizeLang(req.body?.lang);
  if (!base64Data) {
    res.status(400).json({ error: "Audio data is required." });
    return;
  }
  const allowedAudio = new Set(["audio/webm", "audio/mp4", "audio/mpeg", "audio/mp3", "audio/wav", "audio/ogg", "audio/m4a", "video/webm"]);
  if (!allowedAudio.has(mimeType)) {
    res.status(400).json({ error: "Unsupported audio recording format." });
    return;
  }
  const audioBuffer = Buffer.from(base64Data, "base64");
  if (audioBuffer.length < 16) {
    res.status(400).json({ error: "Audio recording is empty or invalid." });
    return;
  }
  if (!isAiConfigured() || !isIntegrationEnabled("gemini_transcribe")) {
    res.status(503).json({
      error: "Voice transcription integration is currently disabled or missing an API key.",
    });
    return;
  }
  try {
    const result = await transcribeAudioWithGemini({
      base64Data,
      mimeType: mimeType === "video/webm" ? "audio/webm" : mimeType,
      lang,
    });
    res.json(result);
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : "Could not transcribe voice input right now.",
    });
  }
});

// ============================================================
// AUTHENTICATION & ADMIN CLAIM
// ============================================================
app.get("/api/auth/admin-status", (_req, res) => {
  const db = getDb();
  const hasPasscodeEnv = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const hasAdminUser = db.users.some((u) => u.role === "admin");
  res.json({
    has_admin: hasAdminUser,
    admin_claimed: db.admin_claimed || hasPasscodeEnv,
    passcode_configured: hasPasscodeEnv,
  });
});

app.post("/api/auth/register", rateLimit(20), (req: AuthedRequest, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (name.length < 2 || name.length > 120) {
    res.status(400).json({ error: "Please enter a valid full name (2–120 characters)." });
    return;
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (password.length < 8 || password.length > 256) {
    res.status(400).json({ error: "Password must be between 8 and 256 characters long." });
    return;
  }

  const db = getDb();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: "An account with this email already exists." });
    return;
  }

  const user: UserRecord = {
    id: uid("usr"),
    email,
    name,
    password_hash: hashPassword(password),
    role: "user",
    settings: {
      lang: normalizeLang(req.body?.lang),
      high_contrast: false,
      read_aloud: false,
    },
    created_at: nowIso(),
  };

  db.users.push(user);
  saveDb();
  const session = createSessionFor(res, user);
  addAudit(user.id, user.email, "account.register", user.email);

  res.status(201).json({
    user: safeUser(user),
    csrf: session.csrf,
    session_token: session.token,
  });
});

app.post("/api/auth/login", rateLimit(25), (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  const db = getDb();
  if (email.length > 254 || password.length > 256) {
    res.status(401).json({ error: "Incorrect email or password." });
    return;
  }
  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: "Incorrect email or password." });
    return;
  }
  if (user.disabled) {
    res.status(403).json({ error: "This account has been disabled by an administrator." });
    return;
  }
  user.last_login_at = nowIso();
  const session = createSessionFor(res, user);
  res.json({
    user: safeUser(user),
    csrf: session.csrf,
    session_token: session.token,
  });
});

app.post("/api/auth/logout", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  if (req.session) {
    db.sessions = db.sessions.filter((s) => s.token !== req.session!.token);
    saveDb();
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get("/api/auth/me", (req: AuthedRequest, res) => {
  if (!req.user || !req.session) {
    res.status(200).json({ user: null, csrf: null });
    return;
  }
  res.json({
    user: safeUser(req.user),
    csrf: req.session.csrf,
  });
});

app.patch("/api/auth/settings", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user) {
    res.status(404).json({ error: "Account not found." });
    return;
  }
  if (req.body?.name && String(req.body.name).trim().length >= 2) {
    user.name = String(req.body.name).trim();
  }
  if (req.body?.lang) {
    user.settings.lang = normalizeLang(req.body.lang);
  }
  if (typeof req.body?.high_contrast === "boolean") {
    user.settings.high_contrast = req.body.high_contrast;
  }
  if (typeof req.body?.read_aloud === "boolean") {
    user.settings.read_aloud = req.body.read_aloud;
  }
  if (req.body?.theme === "light" || req.body?.theme === "dark") {
    user.settings.theme = req.body.theme;
  }
  saveDb();
  res.json({ user: safeUser(user) });
});

app.delete("/api/auth/account", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  // Clean up encrypted documents on disk
  for (const doc of db.documents.filter((d) => d.user_id === userId)) {
    deleteEncryptedFile(doc.stored_name);
  }
  db.documents = db.documents.filter((d) => d.user_id !== userId);
  db.reminders = db.reminders.filter((r) => r.user_id !== userId);
  db.chat_history = db.chat_history.filter((c) => c.user_id !== userId);
  db.sessions = db.sessions.filter((s) => s.user_id !== userId);
  delete db.profiles[userId];
  delete db.saved[userId];
  delete db.checklists[userId];
  if (db.smart_checklists) delete db.smart_checklists[userId];
  if (db.saved_comparisons) delete db.saved_comparisons[userId];
  db.users = db.users.filter((u) => u.id !== userId);
  saveDb();
  clearSessionCookie(res);
  res.json({ deleted: true });
});

// First-run admin setup / claim (supports ADMIN_PASSCODE env override OR one-time claim)
app.post("/api/auth/claim-admin", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const submitted = String(req.body?.passcode || "");

  if (envPasscode) {
    const submittedDigest = crypto.createHash("sha256").update(submitted, "utf8").digest();
    const expectedDigest = crypto.createHash("sha256").update(envPasscode, "utf8").digest();
    if (submitted.length > 256 || !crypto.timingSafeEqual(submittedDigest, expectedDigest)) {
      res.status(403).json({ error: "Incorrect administrator passcode." });
      return;
    }
    user.role = "admin";
    user.admin_role = "super_admin";
    db.admin_claimed = true;
    saveDb();
    addAudit(user.id, user.email, "admin.elevate", user.email, { module: "auth" });
    res.json({ user: safeUser(user) });
    return;
  }

  if (db.admin_claimed || db.users.some((u) => u.role === "admin")) {
    res.status(403).json({ error: "Administrator access has already been claimed." });
    return;
  }
  if (submitted.length < 8) {
    res.status(400).json({ error: "Confirm with your account password or a passcode of at least 8 characters." });
    return;
  }
  user.role = "admin";
  user.admin_role = "super_admin";
  db.admin_claimed = true;
  saveDb();
  addAudit(user.id, user.email, "admin.claim_first_run", user.email, { module: "auth" });
  res.json({ user: safeUser(user) });
});

// Direct Admin Console unlock via server-side ADMIN_PASSCODE secret (never hardcoded)
app.post("/api/auth/admin-passcode-login", rateLimit(10), (req: AuthedRequest, res) => {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (!envPasscode) {
    res.status(503).json({
      error: "Admin passcode is not configured yet. Add ADMIN_PASSCODE in Settings -> Secrets and try again.",
    });
    return;
  }

  const submitted = String(req.body?.passcode || "");
  if (!submitted || submitted.length > 256) {
    res.status(400).json({ error: "Please enter a valid admin password." });
    return;
  }

  // Constant-time comparison using fixed-length SHA-256 digests
  const submittedDigest = crypto.createHash("sha256").update(submitted, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(envPasscode, "utf8").digest();
  if (!crypto.timingSafeEqual(submittedDigest, expectedDigest)) {
    addAudit(req.user?.id || "anon", req.user?.email || "anonymous", "admin.passcode_denied", "admin_console", {
      module: "auth",
      status: "failure",
    });
    res.status(403).json({ error: "Incorrect admin password. Please try again." });
    return;
  }

  const db = getDb();
  let adminUser: UserRecord | undefined;

  if (req.user) {
    const existing = db.users.find((u) => u.id === req.user!.id);
    if (existing?.disabled) {
      res.status(403).json({ error: "This account has been disabled." });
      return;
    }
    adminUser = existing;
  }

  if (!adminUser) {
    adminUser =
      db.users.find((u) => u.role === "admin" && (u.admin_role || "super_admin") === "super_admin" && !u.disabled) ||
      db.users.find((u) => u.email.toLowerCase() === "admin@schemesaathi.local" && !u.disabled);
  }

  if (!adminUser) {
    adminUser = {
      id: uid("usr"),
      email: "admin@schemesaathi.local",
      name: "Super Admin",
      password_hash: hashPassword(crypto.randomBytes(32).toString("hex")),
      role: "admin",
      admin_role: "super_admin",
      settings: {
        lang: normalizeLang(req.body?.lang),
        high_contrast: false,
        read_aloud: false,
      },
      created_at: nowIso(),
    };
    db.users.push(adminUser);
  } else {
    adminUser.role = "admin";
    adminUser.admin_role = "super_admin";
  }

  adminUser.last_login_at = nowIso();
  db.admin_claimed = true;
  // Rotate out any prior session token on privilege elevation
  if (req.session) {
    db.sessions = db.sessions.filter((s) => s.token !== req.session!.token);
  }
  saveDb();

  // Issue a fresh session token on privilege elevation
  const session = createSessionFor(res, adminUser);
  addAudit(adminUser.id, adminUser.email, "admin.passcode_login", adminUser.email, {
    module: "auth",
  });

  res.json({
    user: safeUser(adminUser),
    csrf: session.csrf,
    session_token: session.token,
  });
});

// ============================================================
// PUBLIC SCHEMES & ELIGIBILITY (FROM schemes.json)
// ============================================================
app.get("/api/schemes/filters", (_req, res) => {
  const meta = getCatalogMeta();
  if (meta.load_error) {
    res.status(503).json({ error: meta.load_error });
    return;
  }
  res.json({
    total: meta.total,
    central_count: meta.central_count,
    states: meta.states,
    regions: meta.regions,
    ministries: meta.ministries,
    eligibility_groups: meta.eligibility_groups,
    categories: meta.categories,
    explore_categories: meta.explore_categories,
    loaded_at: meta.loaded_at,
  });
});

app.get("/api/schemes/translation-stats", (_req, res) => {
  const stats = getTranslationStats();
  res.json({
    ...stats,
    catalog_total: getCatalogMeta().total,
    ai_configured: isAiConfigured(),
  });
});

const inFlightCardTranslations = new Map<string, Promise<StoredSchemeCardTranslation | null>>();

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

app.post("/api/schemes/translate-batch", rateLimit(30), requireCsrf, async (req, res) => {
  const targetLang = normalizeLang(req.body?.lang);
  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(
      rawSlugs
        .map((s: unknown) => String(s || "").trim())
        .filter(Boolean)
    )
  ).slice(0, 20);

  if (targetLang === "en" || slugs.length === 0) {
    res.json({
      translations: {},
      lang: targetLang,
      partial: false,
      translated_count: 0,
      cached_count: 0,
      failed_count: 0,
      fallback_slugs: [],
    });
    return;
  }

  const translations: Record<string, StoredSchemeCardTranslation> = {};
  const missing: { scheme: SchemeRecord; sourceHash: string }[] = [];
  const pendingPromises: Promise<void>[] = [];
  let cachedCount = 0;
  const fallbackSlugs: string[] = [];

  for (const slug of slugs) {
    const scheme = findCatalogScheme(slug);
    if (!scheme || !scheme.active) {
      fallbackSlugs.push(slug);
      continue;
    }
    const sourceHash = computeSchemeSourceHash(scheme);
    const existing = getSchemeTranslation(slug, targetLang, { expectedSourceHash: sourceHash });
    if (existing?.title && hasNonLatinScript(existing.title, targetLang)) {
      translations[slug] = {
        title: existing.title,
        summary: existing.summary || "",
        benefit: existing.benefit || "",
        benefit_amount: existing.benefit_amount || "",
        eligibility_summary: existing.eligibility_summary || "",
        state_or_ministry: existing.state_or_ministry || "",
        target_beneficiaries: existing.target_beneficiaries || "",
      };
      cachedCount += 1;
      continue;
    }
    const inflightKey = `${targetLang}:${slug}:${sourceHash}`;
    const inflight = inFlightCardTranslations.get(inflightKey);
    if (inflight) {
      pendingPromises.push(
        inflight.then((data) => {
          if (data?.title && hasNonLatinScript(data.title, targetLang)) {
            translations[slug] = data;
          } else {
            fallbackSlugs.push(slug);
          }
        })
      );
      continue;
    }
    missing.push({ scheme, sourceHash });
  }

  let translatedCount = 0;
  let lastError = "";
  const aiConfigured = isAiConfigured();
  const cooling = aiConfigured ? isGeminiModelCoolingDown() : { cooling: false };

  if (missing.length > 0 && aiConfigured && !cooling.cooling) {
    const chunks = chunkArray(missing, 5);
    const maxConcurrency = 2;
    let chunkIndex = 0;

    const runChunk = async (chunk: { scheme: SchemeRecord; sourceHash: string }[]) => {
      const resolvers = new Map<string, (val: StoredSchemeCardTranslation | null) => void>();
      for (const item of chunk) {
        const key = `${targetLang}:${item.scheme.slug}:${item.sourceHash}`;
        const p = new Promise<StoredSchemeCardTranslation | null>((resolve) => {
          resolvers.set(item.scheme.slug, resolve);
        });
        inFlightCardTranslations.set(key, p);
      }

      try {
        if (isGeminiModelCoolingDown().cooling) {
          throw new Error("Live translation is temporarily paused due to API rate limits.");
        }
        const newlyTranslated = await translateSchemeCardsBatchWithGemini({
          schemes: chunk.map((c) => c.scheme),
          lang: targetLang,
        });
        for (const item of chunk) {
          const slug = item.scheme.slug;
          const data = newlyTranslated[slug];
          if (data?.title && hasNonLatinScript(data.title, targetLang)) {
            const benefitFactCheck = preservesCriticalFacts(
              item.scheme.benefit_amount || "",
              data.benefit_amount || "",
              targetLang
            );
            const eligFactCheck = preservesCriticalFacts(
              item.scheme.eligibility_summary || "",
              data.eligibility_summary || "",
              targetLang
            );
            const safeData: StoredSchemeCardTranslation = {
              ...data,
              // Keep English field individually if critical URLs, numbers, or negations were dropped
              benefit_amount: benefitFactCheck.ok
                ? data.benefit_amount || item.scheme.benefit_amount
                : item.scheme.benefit_amount,
              eligibility_summary: eligFactCheck.ok
                ? data.eligibility_summary || item.scheme.eligibility_summary
                : item.scheme.eligibility_summary,
              source_hash: item.sourceHash,
            };
            saveCardTranslation(slug, targetLang, safeData);
            translations[slug] = safeData;
            translatedCount += 1;
            resolvers.get(slug)?.(safeData);
          } else {
            fallbackSlugs.push(slug);
            resolvers.get(slug)?.(null);
          }
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Live translation is currently unavailable.";
        for (const item of chunk) {
          fallbackSlugs.push(item.scheme.slug);
          resolvers.get(item.scheme.slug)?.(null);
        }
      } finally {
        for (const item of chunk) {
          inFlightCardTranslations.delete(`${targetLang}:${item.scheme.slug}:${item.sourceHash}`);
        }
      }
    };

    const workers = Array.from({ length: Math.min(maxConcurrency, chunks.length) }, async () => {
      while (chunkIndex < chunks.length) {
        const idx = chunkIndex++;
        await runChunk(chunks[idx]);
      }
    });
    await Promise.all(workers);
  } else if (missing.length > 0) {
    for (const item of missing) fallbackSlugs.push(item.scheme.slug);
    if (cooling.cooling) {
      lastError = "Live translation is temporarily paused due to API rate limits. Showing English text.";
    }
  }

  if (pendingPromises.length > 0) {
    await Promise.all(pendingPromises);
  }

  const uniqueFallbacks = Array.from(new Set(fallbackSlugs));
  res.json({
    translations,
    lang: targetLang,
    partial: uniqueFallbacks.length > 0 && Object.keys(translations).length > 0,
    translated_count: translatedCount,
    cached_count: cachedCount,
    failed_count: uniqueFallbacks.length,
    fallback_slugs: uniqueFallbacks,
    ai_configured: aiConfigured,
    ...(lastError ? { error: lastError } : {}),
  });
});

app.get("/api/schemes", (req: AuthedRequest, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError, schemes: [], total: 0, page: 1, limit: 20, total_pages: 1 });
    return;
  }

  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const q = String(req.query.q || "").trim();
  const category = String(req.query.category || "").trim();
  const state = String(req.query.state || "").trim();
  const ministry = String(req.query.ministry || "").trim();
  const eligibility = String(req.query.eligibility || "").trim();
  const includeCentral = req.query.include_central === "true" || req.query.include_central === "1";
  const rawScope = String(req.query.region_scope || "").trim().toLowerCase();
  const regionScope =
    rawScope === "all" || rawScope === "regional" || rawScope === "central"
      ? rawScope
      : undefined;
  const rawSort = String(req.query.sort || "").trim().toLowerCase();
  const sort =
    rawSort === "name_asc" || rawSort === "name_desc" || rawSort === "benefit_desc"
      ? rawSort
      : "relevance";
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 20);

  const result = filterSchemes({
    q,
    lang,
    category,
    state,
    ministry,
    eligibility,
    include_central: includeCentral,
    region_scope: regionScope,
    sort,
    page,
    limit,
  });
  if (q || (category && category !== "all") || (state && state !== "all" && state !== "central")) {
    trackAnalytics({ type: "search", category, state, lang });
  }
  const profile = req.user ? db.profiles[req.user.id] : undefined;
  const savedSet = new Set(req.user ? db.saved[req.user.id] || [] : []);

  res.json({
    schemes: result.items.map((s) => ({
      ...toSchemeListSummary(localizeScheme(s, lang)),
      is_saved: savedSet.has(s.slug),
      eligibility: profile ? evaluateEligibility(s, profile, lang) : null,
    })),
    total: result.total,
    catalog_total: getCatalogMeta().total,
    page: result.page,
    limit: result.limit,
    total_pages: result.total_pages,
    ...(result.regional_count !== undefined ? { regional_count: result.regional_count } : {}),
    ...(result.central_count !== undefined ? { central_count: result.central_count } : {}),
  });
});

app.get("/api/schemes/:slug", (req: AuthedRequest, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }
  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const scheme = findCatalogScheme(req.params.slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }
  const reviews = db.reviews
    .filter((r) => r.scheme_slug === scheme.slug && r.status === "approved")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const isSaved = req.user ? (db.saved[req.user.id] || []).includes(scheme.slug) : false;
  const profile = req.user ? db.profiles[req.user.id] : undefined;

  trackAnalytics({
    type: "view_scheme",
    slug: scheme.slug,
    category: scheme.category,
    state: scheme.is_state_scheme ? scheme.state || scheme.state_or_ministry : undefined,
    lang,
  });
  if (req.user) {
    if (!db.recently_viewed) db.recently_viewed = {};
    const existing = (db.recently_viewed[req.user.id] || []).filter((r) => r.slug !== scheme.slug);
    existing.unshift({ slug: scheme.slug, viewed_at: nowIso() });
    db.recently_viewed[req.user.id] = existing.slice(0, 12);
    saveDb();
  }

  res.json({
    scheme: {
      ...localizeScheme(scheme, lang),
      is_saved: isSaved,
      eligibility: profile ? evaluateEligibility(scheme, profile, lang) : null,
    },
    reviews,
    doc_types: DOCUMENT_TYPES,
  });
});

// Persistent + in-memory cache for full Gemini translations of English-only schemes.json records
const schemeTranslationCache = new Map<string, TranslatedSchemeContent>();

app.post("/api/schemes/:slug/translate", rateLimit(20), requireCsrf, async (req, res) => {
  const targetLang = normalizeLang(req.body?.lang ?? req.query.lang);
  const scheme = findCatalogScheme(req.params.slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }

  if (targetLang === "en") {
    res.json({
      translated: {
        title: scheme.title.en,
        summary: scheme.summary.en,
        benefit: scheme.benefit.en,
        benefit_amount: scheme.benefit_amount || "",
        eligibility_summary: scheme.eligibility_summary || "",
        state_or_ministry: scheme.state_or_ministry || scheme.ministry || "",
        target_beneficiaries: (scheme.eligibility_groups || []).join(", "),
        details_full: scheme.details_full || "",
        benefits_full: scheme.benefits_full || "",
        eligibility_full: scheme.eligibility_full || "",
        exclusions_full: scheme.exclusions_full || "",
        documents_full: scheme.documents_full || "",
        how_to_apply_full: scheme.how_to_apply_full || "",
        important_instructions: scheme.important_instructions || "",
        application_steps: scheme.application_steps || [],
        faqs: scheme.faqs || [],
      },
      cached: true,
      source_lang: "en",
      lang: "en",
    });
    return;
  }

  const stored = getSchemeTranslation(scheme.slug, targetLang);
  if (stored?.full_translated && stored.title && hasNonLatinScript(stored.title, targetLang)) {
    const fullPayload: TranslatedSchemeContent = {
      title: stored.title,
      summary: stored.summary || "",
      benefit: stored.benefit || "",
      benefit_amount: stored.benefit_amount || scheme.benefit_amount || "",
      eligibility_summary: stored.eligibility_summary || scheme.eligibility_summary || "",
      state_or_ministry: stored.state_or_ministry || scheme.state_or_ministry || scheme.ministry || "",
      target_beneficiaries: stored.target_beneficiaries || (scheme.eligibility_groups || []).join(", "),
      details_full: stored.details_full || "",
      benefits_full: stored.benefits_full || "",
      eligibility_full: stored.eligibility_full || "",
      exclusions_full: stored.exclusions_full || "",
      documents_full: stored.documents_full || "",
      how_to_apply_full: stored.how_to_apply_full || "",
      important_instructions: stored.important_instructions || scheme.important_instructions || "",
      application_steps: stored.application_steps || [],
      faqs: stored.faqs || [],
    };
    res.json({ translated: fullPayload, cached: true, source_lang: "en", lang: targetLang });
    return;
  }

  const cacheKey = `${scheme.slug}:${targetLang}`;
  const cached = schemeTranslationCache.get(cacheKey);
  if (cached) {
    res.json({ translated: cached, cached: true, source_lang: "en", lang: targetLang });
    return;
  }

  try {
    const translated = await translateSchemeDetailsWithGemini({ scheme, lang: targetLang });
    schemeTranslationCache.set(cacheKey, translated);
    if (hasNonLatinScript(translated.title, targetLang)) {
      saveFullTranslation(scheme.slug, targetLang, translated);
    }
    res.json({ translated, cached: false, source_lang: "en", lang: targetLang });
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error:
        err instanceof Error
          ? err.message
          : "Live translation is currently unavailable.",
    });
  }
});

app.post("/api/eligibility/:slug", (req: AuthedRequest, res) => {
  const db = getDb();
  const lang = normalizeLang(req.body?.lang ?? req.query.lang);
  const scheme = findCatalogScheme(req.params.slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }
  const submitted = (req.body?.profile || req.body || {}) as CitizenProfile;
  const baseProfile = req.user ? db.profiles[req.user.id] || {} : {};
  const merged = { ...baseProfile, ...submitted };
  const result = evaluateEligibility(scheme, merged, lang);
  const frictionFields = (result.criteria || [])
    .filter((c) => c.status !== "met")
    .map((c) => c.field);
  trackAnalytics({
    type: "eligibility",
    slug: scheme.slug,
    category: scheme.category,
    state: merged.state || (scheme.is_state_scheme ? scheme.state : undefined),
    friction_fields: frictionFields,
    lang,
  });
  res.json({ eligibility: result, scheme_slug: scheme.slug });
});

// ============================================================
// PROFILE, RECOMMENDATIONS & SAVED CHECKLISTS
// ============================================================
app.get("/api/profile", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const profile = db.profiles[req.user!.id] || {};
  res.json({ profile, completion: computeProfileCompletion(profile) });
});

app.put("/api/profile", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const incoming = (req.body?.profile || req.body || {}) as Record<string, unknown>;
  const cleaned: CitizenProfile = {};

  if (incoming.age !== undefined && incoming.age !== "" && incoming.age !== null) {
    const n = Number(incoming.age);
    if (!Number.isFinite(n) || n < 0 || n > 120) {
      res.status(400).json({ error: "Age must be between 0 and 120." });
      return;
    }
    cleaned.age = Math.floor(n);
  }
  if (incoming.annual_income !== undefined && incoming.annual_income !== "" && incoming.annual_income !== null) {
    const n = Number(incoming.annual_income);
    if (!Number.isFinite(n) || n < 0 || n > 100000000) {
      res.status(400).json({ error: "Annual family income must be a valid non-negative INR amount." });
      return;
    }
    cleaned.annual_income = Math.round(n);
  }
  if (["female", "male", "other", "prefer_not_to_say"].includes(String(incoming.gender))) {
    cleaned.gender = incoming.gender as CitizenProfile["gender"];
  }
  if (typeof incoming.state === "string" && incoming.state.trim()) {
    cleaned.state = incoming.state.trim().slice(0, 80);
  }
  if (typeof incoming.district === "string" && incoming.district.trim()) {
    const cleanDist = incoming.district.replace(/[<>]/g, "").trim().slice(0, 80);
    // Do not accept numeric document IDs in the district field
    if (cleanDist && !/^\d{6,}$/.test(cleanDist.replace(/\s+/g, ""))) {
      cleaned.district = cleanDist;
    }
  }
  if (["rural", "urban"].includes(String(incoming.residence))) {
    cleaned.residence = incoming.residence as CitizenProfile["residence"];
  }
  if (["general", "sc", "st", "obc", "ews", "other", "prefer_not_to_say"].includes(String(incoming.social_category))) {
    cleaned.social_category = incoming.social_category as CitizenProfile["social_category"];
  }
  if (
    ["below_class_10", "class_10", "class_12", "diploma", "undergraduate", "postgraduate", "doctorate", "other"].includes(
      String(incoming.education_qualification)
    )
  ) {
    cleaned.education_qualification = incoming.education_qualification as CitizenProfile["education_qualification"];
  }
  if (["student", "employed", "self_employed", "unemployed", "farmer", "homemaker", "other"].includes(String(incoming.current_status))) {
    cleaned.current_status = incoming.current_status as CitizenProfile["current_status"];
  }
  if (["yes", "no", "prefer_not_to_say"].includes(String(incoming.disability_status))) {
    cleaned.disability_status = incoming.disability_status as CitizenProfile["disability_status"];
  }
  if (cleaned.disability_status === "yes") {
    if (
      ["locomotor", "visual", "hearing", "speech_language", "intellectual", "mental_illness", "multiple", "other"].includes(
        String(incoming.disability_category)
      )
    ) {
      cleaned.disability_category = incoming.disability_category as CitizenProfile["disability_category"];
    }
    if (incoming.disability_percentage !== undefined && incoming.disability_percentage !== "" && incoming.disability_percentage !== null) {
      const pct = Number(incoming.disability_percentage);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        res.status(400).json({ error: "Disability percentage must be between 0 and 100." });
        return;
      }
      cleaned.disability_percentage = Math.round(pct);
    }
  }
  const occs = [
    "student", "farmer", "private_employee", "government_employee", "business_owner",
    "daily_wage_worker", "artisan_vendor", "self_employed", "salaried", "homemaker", "unemployed", "other",
  ];
  if (occs.includes(String(incoming.occupation))) {
    cleaned.occupation = incoming.occupation as CitizenProfile["occupation"];
  }
  if (["single", "married", "widowed", "divorced", "other", "prefer_not_to_say"].includes(String(incoming.marital_status))) {
    cleaned.marital_status = incoming.marital_status as CitizenProfile["marital_status"];
  }
  if (typeof incoming.chatbot_profile_consent === "boolean") {
    cleaned.chatbot_profile_consent = incoming.chatbot_profile_consent;
  }
  for (const key of [
    "owns_cultivable_land",
    "has_pucca_house",
    "has_bpl_or_priority_card",
    "has_girl_child_under_10",
    "has_lpg_connection",
    "income_tax_payer",
    "has_bank_account",
  ] as const) {
    if (typeof incoming[key] === "boolean") {
      cleaned[key] = incoming[key] as boolean;
    }
  }

  db.profiles[req.user!.id] = cleaned;
  saveDb();
  res.json({ profile: cleaned, completion: computeProfileCompletion(cleaned) });
});

app.delete("/api/profile", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  delete db.profiles[req.user!.id];
  saveDb();
  res.json({ cleared: true, completion: computeProfileCompletion({}) });
});

app.get("/api/my/eligibility", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const profile = db.profiles[req.user!.id] || {};
  const rank = { eligible: 0, needs_info: 1, ineligible: 2 };
  const results = getCombinedActiveSchemes()
    .map((s) => {
      const loc = localizeScheme(s, lang);
      return {
        slug: s.slug,
        title: loc.title,
        display_title: loc.display_title,
        category: s.category,
        benefit_amount: loc.display_benefit_amount || s.benefit_amount,
        display_benefit_amount: loc.display_benefit_amount || s.benefit_amount,
        is_translated: loc.is_translated,
        translation_status: loc.translation_status,
        source_url: s.source_url,
        eligibility: evaluateEligibility(s, profile, lang),
      };
    })
    .sort((a, b) => rank[a.eligibility.status] - rank[b.eligibility.status] || b.eligibility.score - a.eligibility.score)
    .slice(0, 100);
  res.json({ profile, completion: computeProfileCompletion(profile), results });
});

function buildEvaluatedCatalog(profile: CitizenProfile, lang: Lang, savedSlugs: Set<string>) {
  const rank = { eligible: 0, needs_info: 1, ineligible: 2 };
  const all = getCombinedActiveSchemes().map((s) => {
    const elig = evaluateEligibility(s, profile, lang);
    const localized = toSchemeListSummary(localizeScheme(s, lang));
    return {
      ...localized,
      is_saved: savedSlugs.has(s.slug),
      eligibility: elig,
    };
  });

  const sortFn = (a: (typeof all)[number], b: (typeof all)[number]) =>
    rank[a.eligibility.status] - rank[b.eligibility.status] ||
    (b.eligibility.has_verified_rules ? 1 : 0) - (a.eligibility.has_verified_rules ? 1 : 0) ||
    b.eligibility.score - a.eligibility.score ||
    b.eligibility.met_count - a.eligibility.met_count;

  const eligible = all.filter((s) => s.eligibility.status === "eligible").sort(sortFn);
  const possibly_eligible = all.filter((s) => s.eligibility.status === "needs_info").sort(sortFn);
  const ineligible = all.filter((s) => s.eligibility.status === "ineligible").sort(sortFn);
  return { all, eligible, possibly_eligible, ineligible };
}

app.get("/api/recommendations", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const profile = db.profiles[req.user!.id] || {};
  const savedSet = new Set(db.saved[req.user!.id] || []);
  const { all, eligible, possibly_eligible, ineligible } = buildEvaluatedCatalog(profile, lang, savedSet);
  const recommendations = [...eligible.slice(0, 40), ...possibly_eligible.slice(0, 30), ...ineligible.slice(0, 20)];
  res.json({
    recommendations,
    eligible: eligible.slice(0, 50),
    possibly_eligible: possibly_eligible.slice(0, 50),
    ineligible: ineligible.slice(0, 40),
    counts: {
      total_catalog: all.length,
      eligible: eligible.length,
      possibly_eligible: possibly_eligible.length,
      ineligible: ineligible.length,
      total_matching: eligible.length + possibly_eligible.length,
    },
    completion: computeProfileCompletion(profile),
  });
});

app.get("/api/dashboard", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const profile = db.profiles[req.user!.id] || {};
  const completion = computeProfileCompletion(profile);
  const savedSlugs = db.saved[req.user!.id] || [];
  const savedSet = new Set(savedSlugs);
  const { all, eligible, possibly_eligible, ineligible } = buildEvaluatedCatalog(profile, lang, savedSet);

  const saved_schemes = savedSlugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active))
    .map((s) => ({
      ...toSchemeListSummary(localizeScheme(s, lang)),
      is_saved: true,
      eligibility: evaluateEligibility(s, profile, lang),
    }));

  const recentEntries = db.recently_viewed?.[req.user!.id] || [];
  const recently_viewed = recentEntries
    .map((entry) => {
      const s = findCatalogScheme(entry.slug);
      if (!s || !s.active) return null;
      return {
        ...toSchemeListSummary(localizeScheme(s, lang)),
        is_saved: savedSet.has(s.slug),
        viewed_at: entry.viewed_at,
        eligibility: evaluateEligibility(s, profile, lang),
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .slice(0, 8);

  const recommended_schemes = [...eligible.slice(0, 6), ...possibly_eligible.slice(0, Math.max(0, 6 - eligible.length))];

  res.json({
    profile_completion: completion,
    counts: {
      total_catalog: all.length,
      total_matching: eligible.length + possibly_eligible.length,
      eligible: eligible.length,
      possibly_eligible: possibly_eligible.length,
      ineligible: ineligible.length,
      saved: saved_schemes.length,
      recently_viewed: recently_viewed.length,
    },
    saved_schemes: saved_schemes.slice(0, 6),
    recently_viewed,
    recommended_schemes,
  });
});

app.get("/api/saved", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const slugs = db.saved[req.user!.id] || [];
  const vaultTypes = new Set(db.documents.filter((d) => d.user_id === req.user!.id).map((d) => d.doc_type));
  const items = slugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active))
    .map((s) => {
      const checks = db.checklists[req.user!.id]?.[s.slug] || {};
      const completed = s.documents_required.filter((d) => checks[d] || vaultTypes.has(d)).length;
      return {
        ...toSchemeListSummary(localizeScheme(s, lang)),
        checklist_completed: completed,
        checklist_total: s.documents_required.length,
      };
    });
  res.json({ saved: items });
});

app.put("/api/saved/:slug", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const scheme = findCatalogScheme(req.params.slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }
  const list = db.saved[req.user!.id] || [];
  if (!list.includes(scheme.slug)) {
    list.push(scheme.slug);
    db.saved[req.user!.id] = list;
    saveDb();
  }
  res.json({ saved: true, slug: scheme.slug });
});

app.delete("/api/saved/:slug", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  db.saved[req.user!.id] = (db.saved[req.user!.id] || []).filter((s) => s !== req.params.slug);
  saveDb();
  res.json({ saved: false, slug: req.params.slug });
});

app.get("/api/schemes/:slug/checklist", (req: AuthedRequest, res) => {
  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const scheme = findCatalogScheme(req.params.slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }
  const loc = localizeScheme(scheme, lang);
  const userChecks = req.user ? db.checklists[req.user.id]?.[scheme.slug] || {} : {};
  const userDocs = req.user ? db.documents.filter((d) => d.user_id === req.user!.id) : [];
  const docTypeMap = new Map(DOCUMENT_TYPES.map((d) => [d.id, d]));

  const items = scheme.documents_required.map((docId) => {
    const info = docTypeMap.get(docId) || { id: docId, label: docId, hint: "" };
    const matchedDoc = userDocs.find((d) => d.doc_type === docId);
    return {
      doc_type: docId,
      label: info.label,
      hint: info.hint,
      checked: Boolean(userChecks[docId]),
      in_vault: Boolean(matchedDoc),
      vault_doc_title: matchedDoc?.title || null,
    };
  });

  res.json({
    scheme_slug: scheme.slug,
    scheme_title: loc.display_title,
    source_url: scheme.source_url,
    apply_url: scheme.apply_url,
    checked_at: scheme.checked_at,
    items,
    application_steps: loc.application_steps,
  });
});

app.patch("/api/schemes/:slug/checklist", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const scheme = findCatalogScheme(req.params.slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }
  const docType = String(req.body?.doc_type || "").trim().slice(0, 80);
  const checked = Boolean(req.body?.checked);
  if (!docType) {
    res.status(400).json({ error: "Missing doc_type." });
    return;
  }
  if (!db.checklists[req.user!.id]) db.checklists[req.user!.id] = {};
  if (!db.checklists[req.user!.id][scheme.slug]) db.checklists[req.user!.id][scheme.slug] = {};
  db.checklists[req.user!.id][scheme.slug][docType] = checked;
  saveDb();
  res.json({ ok: true, doc_type: docType, checked });
});

// ============================================================
// SMART DOCUMENT CHECKLIST (PERSONALIZED, MULTI-SCHEME, AI)
// ============================================================
const VALID_DOC_STATUSES = new Set<DocumentStatus>([
  "available",
  "pending",
  "not_applicable",
  "needs_verification",
]);

function sanitizeStatuses(raw: unknown): Record<string, DocumentStatus> {
  const out: Record<string, DocumentStatus> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = String(k).slice(0, 180);
    if (typeof v === "string" && VALID_DOC_STATUSES.has(v as DocumentStatus)) {
      out[key] = v as DocumentStatus;
    }
  }
  return out;
}

function sanitizeNotes(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = String(k).slice(0, 180);
    if (typeof v === "string" && v.trim()) {
      out[key] = v.trim().slice(0, 400);
    }
  }
  return out;
}

app.post("/api/smart-checklists/generate", rateLimit(40), requireCsrf, (req: AuthedRequest, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }

  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(rawSlugs.map((s: unknown) => String(s || "").trim()).filter(Boolean))
  ).slice(0, 6);

  if (slugs.length === 0) {
    res.status(400).json({ error: "Please select at least one scheme to generate a checklist." });
    return;
  }

  const lang = normalizeLang(req.body?.lang);
  const db = getDb();
  const savedProfile = req.user ? db.profiles[req.user.id] : undefined;
  // Respect user consent: only apply profile when explicitly requested or enabled
  const useProfile = Boolean(req.body?.use_profile && savedProfile && Object.keys(savedProfile).length > 0);
  const vaultDocTypes = req.user
    ? new Set(db.documents.filter((d) => d.user_id === req.user!.id).map((d) => d.doc_type))
    : undefined;
  const savedLists = req.user ? db.smart_checklists?.[req.user.id] || [] : [];

  const checklists = [];
  for (const slug of slugs) {
    const scheme = findCatalogScheme(slug);
    if (!scheme || !scheme.active) continue;
    const savedMatch = savedLists.find((item) => item.scheme_slug === scheme.slug);
    const cl = generateSchemeChecklist({
      scheme,
      profile: savedProfile,
      useProfile,
      vaultDocTypes,
      existingStatuses: savedMatch?.statuses,
      lang,
    });
    cl.documents = mergeAdminDocOverrides(scheme.slug, cl.documents);
    checklists.push(cl);
  }

  if (checklists.length === 0) {
    res.status(404).json({ error: "No matching schemes were found in the catalog." });
    return;
  }

  const missingDocTypes = Array.from(
    new Set(
      checklists.flatMap((cl) =>
        (cl.documents || [])
          .filter((d) => d.status === "pending" || d.status === "needs_verification")
          .map((d) => d.canonical_key)
          .filter((dt) => Boolean(dt && dt !== "other"))
      )
    )
  ).slice(0, 12);
  trackAnalytics({
    type: "checklist",
    slug: checklists[0]?.scheme_slug,
    missing_doc_types: missingDocTypes,
    state: savedProfile?.state,
    lang,
  });
  const common_documents = findCommonDocuments(checklists);
  res.json({
    checklists,
    common_documents,
    profile_available: Boolean(savedProfile && Object.keys(savedProfile).length > 0),
    profile_used: useProfile,
    ai_configured: isAiConfigured(),
  });
});

app.get("/api/smart-checklists/saved", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const list = (db.smart_checklists?.[req.user!.id] || []).slice().sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at)
  );
  res.json({ checklists: list });
});

app.put("/api/smart-checklists/saved", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const slug = String(req.body?.scheme_slug || "").trim();
  if (!slug) {
    res.status(400).json({ error: "Missing scheme_slug." });
    return;
  }
  const scheme = findCatalogScheme(slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }

  const statuses = sanitizeStatuses(req.body?.statuses);
  const notes = sanitizeNotes(req.body?.notes);
  const safeCount = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  };
  const counts = {
    total: safeCount(req.body?.total_count),
    available: safeCount(req.body?.available_count),
    pending: safeCount(req.body?.pending_count),
    na: safeCount(req.body?.na_count),
    verify: safeCount(req.body?.verify_count),
  };
  const listIncomplete = Boolean(req.body?.list_incomplete) || counts.verify > 0 || counts.total === 0;
  const denominator = Math.max(0, counts.available + counts.pending);
  const rawProgress = denominator > 0 ? Math.round((counts.available / denominator) * 100) : 0;
  const progress = Math.max(0, Math.min(100, Number.isFinite(rawProgress) ? rawProgress : 0));

  const db = getDb();
  if (!db.smart_checklists) db.smart_checklists = {};
  const userLists = db.smart_checklists[req.user!.id] || [];
  const existingIdx = userLists.findIndex((item) => item.scheme_slug === slug);
  const now = nowIso();

  const record: SavedSmartChecklist = {
    scheme_slug: scheme.slug,
    scheme_title: scheme.title.en,
    ministry: scheme.state_or_ministry || scheme.ministry,
    category: scheme.category,
    is_state_scheme: Boolean(scheme.is_state_scheme),
    state: scheme.state || "All India",
    source_url: scheme.source_url,
    apply_url: scheme.apply_url,
    statuses,
    notes,
    total_count: counts.total,
    available_count: counts.available,
    pending_count: counts.pending,
    na_count: counts.na,
    verify_count: counts.verify,
    progress_percent: progress,
    list_incomplete: listIncomplete,
    saved_at: existingIdx >= 0 ? userLists[existingIdx].saved_at : now,
    updated_at: now,
  };

  if (existingIdx >= 0) {
    userLists[existingIdx] = record;
  } else {
    userLists.unshift(record);
  }
  db.smart_checklists[req.user!.id] = userLists.slice(0, 30);
  saveDb();
  res.json({ checklist: record, checklists: db.smart_checklists[req.user!.id] });
});

app.delete("/api/smart-checklists/saved/:slug", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  if (!db.smart_checklists) db.smart_checklists = {};
  const slug = String(req.params.slug || "").trim();
  db.smart_checklists[req.user!.id] = (db.smart_checklists[req.user!.id] || []).filter(
    (item) => item.scheme_slug !== slug
  );
  saveDb();
  res.json({ deleted: true, scheme_slug: slug });
});

app.post("/api/smart-checklists/ask-ai", rateLimit(20), requireCsrf, async (req: AuthedRequest, res) => {
  const slug = String(req.body?.scheme_slug || "").trim();
  const question = String(req.body?.question || "").trim();
  const lang = normalizeLang(req.body?.lang);
  const focusDocumentName = typeof req.body?.focus_document_name === "string"
    ? req.body.focus_document_name.trim().slice(0, 120)
    : undefined;

  if (!slug || question.length < 3) {
    res.status(400).json({ error: "Please select a scheme and enter a question about your documents." });
    return;
  }
  const scheme = findCatalogScheme(slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }
  if (!isAiConfigured()) {
    res.status(503).json({
      error: "AI Document Assistant is not available right now. Configure a Gemini API key in the Super Admin Portal or Settings -> Secrets.",
    });
    return;
  }

  const db = getDb();
  const savedProfile = req.user && req.body?.use_profile ? db.profiles[req.user.id] : undefined;
  const generated = generateSchemeChecklist({
    scheme,
    profile: savedProfile,
    useProfile: Boolean(savedProfile),
    lang,
  });
  generated.documents = mergeAdminDocOverrides(scheme.slug, generated.documents);

  const clientStatuses = sanitizeStatuses(req.body?.statuses);
  const docsContext = generated.documents.map((d) => ({
    name: d.name,
    requirement_level: d.requirement_level,
    status: clientStatuses[d.id] || d.status,
    official_requirement_text: d.official_requirement_text,
    validity_or_format: d.validity_or_format,
    issuing_authority: d.issuing_authority,
  }));

  try {
    const reply = await answerDocumentQuestionWithGemini({
      question,
      lang,
      scheme,
      documentsContext: docsContext,
      profileSummary: generated.profile_summary,
      focusDocumentName,
    });
    res.json({ reply, lang, scheme_slug: scheme.slug });
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : "The document assistant could not answer right now. Please try again.",
    });
  }
});

// ============================================================
// SMART SCHEME COMPARATOR (2–3 SCHEMES, AI, SAVED)
// ============================================================
app.post("/api/comparator/help-me-choose", rateLimit(40), requireCsrf, (req: AuthedRequest, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }
  const lang = normalizeLang(req.body?.lang);
  const rawIncome = req.body?.annual_income;
  const parsedIncome =
    rawIncome === "" || rawIncome === null || rawIncome === undefined
      ? undefined
      : Number(rawIncome);
  const annual_income =
    parsedIncome !== undefined && Number.isFinite(parsedIncome) && parsedIncome >= 0 && parsedIncome <= 100_000_000
      ? Math.round(parsedIncome)
      : undefined;

  const answers = {
    assistance: typeof req.body?.assistance === "string" ? req.body.assistance.trim().slice(0, 40) : "",
    beneficiary: typeof req.body?.beneficiary === "string" ? req.body.beneficiary.trim().slice(0, 40) : "",
    situation: typeof req.body?.situation === "string" ? req.body.situation.trim().slice(0, 40) : "",
    state: typeof req.body?.state === "string" ? req.body.state.trim().slice(0, 80) : "",
    district: typeof req.body?.district === "string" ? req.body.district.trim().slice(0, 80) : "",
    income_range: typeof req.body?.income_range === "string" ? req.body.income_range.trim().slice(0, 40) : "",
    annual_income,
  };

  const db = getDb();
  const savedProfile = req.user ? db.profiles[req.user.id] : undefined;
  const result = recommendGuidedSchemes({
    allSchemes: getAllSchemes(),
    answers,
    lang,
    savedProfile,
    limit: 12,
  });

  res.json(result);
});

app.post("/api/comparator/compatibility", rateLimit(40), requireCsrf, (req: AuthedRequest, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }
  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(rawSlugs.map((s: unknown) => String(s || "").trim()).filter(Boolean))
  ).slice(0, 3);
  if (slugs.length < 2) {
    res.status(400).json({ error: "Please select at least 2 different schemes to check compatibility." });
    return;
  }
  const schemes = slugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active));
  if (schemes.length < 2) {
    res.status(404).json({ error: "At least 2 selected schemes were not found in the catalog." });
    return;
  }
  const lang = normalizeLang(req.body?.lang);
  const db = getDb();
  const savedProfile = req.user ? db.profiles[req.user.id] : undefined;
  const useProfile = Boolean(req.body?.use_profile && savedProfile && Object.keys(savedProfile).length > 0);
  const compatibility = analyzeSchemeCompatibility({
    schemes,
    profile: savedProfile,
    useProfile,
    lang,
  });
  res.json({
    compatibility,
    ai_configured: isAiConfigured(),
  });
});

const comparatorVoiceCache = new Map<
  string,
  {
    sections: { id: string; order: number; title: string; text: string }[];
    full_text: string;
    expiresAt: number;
  }
>();
const COMPARATOR_VOICE_CACHE_TTL_MS = 6 * 60 * 60_000;

app.post("/api/comparator/voice-script", rateLimit(30), requireCsrf, async (req, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }
  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(rawSlugs.map((s: unknown) => String(s || "").trim()).filter(Boolean))
  ).slice(0, 3);
  if (slugs.length < 2) {
    res.status(400).json({ error: "Please select at least 2 different schemes to listen to the comparison." });
    return;
  }
  const schemes = slugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active));
  if (schemes.length < 2) {
    res.status(404).json({ error: "At least 2 selected schemes were not found in the catalog." });
    return;
  }
  const lang = normalizeLang(req.body?.lang);
  const useAi = req.body?.use_ai !== false;
  // Privacy rule: strictly build voice script from public catalog records (no user profile sent).
  const baseScript = buildComparisonVoiceScript({ schemes, lang });
  const aiConfigured = isAiConfigured();
  const cacheKey = `${[...slugs].sort().join("|")}:${lang}`;
  const cached = comparatorVoiceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({
      script: {
        ...baseScript,
        sections: cached.sections,
        full_text: cached.full_text,
        generated_by: "gemini" as const,
      },
      ai_configured: aiConfigured,
      cached: true,
    });
    return;
  }

  if (useAi && aiConfigured && !isGeminiModelCoolingDown().cooling) {
    try {
      const enhancedSections = await generateVoiceExplanationScriptWithGemini({
        sectionsDigest: baseScript.sections.map((s) => ({
          id: s.id,
          order: s.order,
          title: s.title,
          facts: s.text,
        })),
        lang,
      });
      if (enhancedSections.length >= 6) {
        const fullText = enhancedSections.map((s) => `${s.title}. ${s.text}`).join("\n\n");
        if (comparatorVoiceCache.size >= 100) {
          const oldestKey = comparatorVoiceCache.keys().next().value;
          if (oldestKey) comparatorVoiceCache.delete(oldestKey);
        }
        comparatorVoiceCache.set(cacheKey, {
          sections: enhancedSections,
          full_text: fullText,
          expiresAt: Date.now() + COMPARATOR_VOICE_CACHE_TTL_MS,
        });
        const script = {
          ...baseScript,
          sections: enhancedSections,
          full_text: fullText,
          generated_by: "gemini" as const,
        };
        res.json({ script, ai_configured: true });
        return;
      }
    } catch (err) {
      console.warn("[Comparator Voice] Using verified catalog script:", err instanceof Error ? err.message : err);
    }
  }

  res.json({ script: baseScript, ai_configured: aiConfigured });
});

app.post("/api/comparator/compare", rateLimit(40), requireCsrf, (req: AuthedRequest, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }
  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(rawSlugs.map((s: unknown) => String(s || "").trim()).filter(Boolean))
  ).slice(0, 3);

  if (slugs.length < 2) {
    res.status(400).json({ error: "Please select at least 2 different schemes to compare." });
    return;
  }

  const schemes = slugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active));

  if (schemes.length < 2) {
    res.status(404).json({ error: "At least 2 selected schemes were not found in the catalog." });
    return;
  }

  const lang = normalizeLang(req.body?.lang);
  const db = getDb();
  const savedProfile = req.user ? db.profiles[req.user.id] : undefined;
  const useProfile = Boolean(req.body?.use_profile && savedProfile && Object.keys(savedProfile).length > 0);

  const comparison = buildSchemeComparison({
    schemes,
    profile: savedProfile,
    useProfile,
    lang,
  });

  const compatibility = analyzeSchemeCompatibility({
    schemes,
    profile: savedProfile,
    useProfile,
    lang,
  });

  const balanced_recommendation = buildBalancedFinalRecommendation({
    comparison,
    compatibility,
    lang,
  });

  trackAnalytics({ type: "compare", lang });
  res.json({
    comparison,
    compatibility,
    balanced_recommendation,
    profile_available: Boolean(savedProfile && Object.keys(savedProfile).length > 0),
    ai_configured: isAiConfigured(),
  });
});

app.post("/api/comparator/ai-analysis", rateLimit(15), requireCsrf, async (req: AuthedRequest, res) => {
  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(rawSlugs.map((s: unknown) => String(s || "").trim()).filter(Boolean))
  ).slice(0, 3);
  if (slugs.length < 2) {
    res.status(400).json({ error: "Please select at least 2 schemes to analyze." });
    return;
  }
  if (!isAiConfigured()) {
    res.status(503).json({
      error: "AI Comparative Analysis is unavailable until Gemini AI is configured in the Super Admin Portal. The factual side-by-side comparison below is still complete.",
    });
    return;
  }
  const schemes = slugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active));
  if (schemes.length < 2) {
    res.status(404).json({ error: "Selected schemes not found." });
    return;
  }

  const lang = normalizeLang(req.body?.lang);
  const simpleLanguage = Boolean(req.body?.simple_language);
  const db = getDb();
  const savedProfile = req.user && req.body?.use_profile ? db.profiles[req.user.id] : undefined;
  const comparison = buildSchemeComparison({
    schemes,
    profile: savedProfile,
    useProfile: Boolean(savedProfile),
    lang,
  });
  const compatibility = analyzeSchemeCompatibility({
    schemes,
    profile: savedProfile,
    useProfile: Boolean(savedProfile),
    lang,
  });

  try {
    const analysis = await analyzeSchemeComparisonWithGemini({
      schemes,
      lang,
      simpleLanguage,
      profileSummary: comparison.profile_summary,
      compatibilitySummary: {
        outcome: compatibility.outcome,
        outcome_title: compatibility.outcome_title,
        simple_explanation: compatibility.simple_explanation,
      },
    });
    res.json({ analysis, lang, simple_language: simpleLanguage });
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : "Could not run AI comparison analysis right now.",
    });
  }
});

app.post("/api/comparator/ask-ai", rateLimit(20), requireCsrf, async (req: AuthedRequest, res) => {
  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(rawSlugs.map((s: unknown) => String(s || "").trim()).filter(Boolean))
  ).slice(0, 3);
  const question = String(req.body?.question || "").trim();
  if (slugs.length < 2 || question.length < 3) {
    res.status(400).json({ error: "Select at least 2 schemes and ask a question." });
    return;
  }
  if (!isAiConfigured()) {
    res.status(503).json({
      error: "AI Comparison Q&A is unavailable until Gemini AI is configured in the Super Admin Portal.",
    });
    return;
  }
  const schemes = slugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active));
  if (schemes.length < 2) {
    res.status(404).json({ error: "Selected schemes not found." });
    return;
  }
  const lang = normalizeLang(req.body?.lang);
  const simpleLanguage = Boolean(req.body?.simple_language);
  const db = getDb();
  const savedProfile = req.user && req.body?.use_profile ? db.profiles[req.user.id] : undefined;
  const comparison = buildSchemeComparison({
    schemes,
    profile: savedProfile,
    useProfile: Boolean(savedProfile),
    lang,
  });

  try {
    const reply = await answerComparisonQuestionWithGemini({
      question,
      schemes,
      lang,
      simpleLanguage,
      profileSummary: comparison.profile_summary,
    });
    res.json({ reply, lang });
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : "Could not answer right now.",
    });
  }
});

app.get("/api/comparator/saved", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const list = (db.saved_comparisons?.[req.user!.id] || []).slice().sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
  res.json({ comparisons: list });
});

app.post("/api/comparator/saved", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const rawSlugs = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
  const slugs: string[] = Array.from(
    new Set<string>(rawSlugs.map((s: unknown) => String(s || "").trim()).filter(Boolean))
  ).slice(0, 3);
  if (slugs.length < 2) {
    res.status(400).json({ error: "Select at least 2 schemes to save." });
    return;
  }
  const schemes = slugs
    .map((slug) => findCatalogScheme(slug))
    .filter((s): s is SchemeRecord => Boolean(s && s.active));
  if (schemes.length < 2) {
    res.status(404).json({ error: "Selected schemes not found." });
    return;
  }
  const db = getDb();
  if (!db.saved_comparisons) db.saved_comparisons = {};
  const list = db.saved_comparisons[req.user!.id] || [];
  const key = [...slugs].sort().join("|");
  const filtered = list.filter((c) => [...c.slugs].sort().join("|") !== key);
  const entry = {
    id: uid("cmp"),
    slugs: schemes.map((s) => s.slug),
    titles: schemes.map((s) => s.title.en),
    created_at: nowIso(),
  };
  db.saved_comparisons[req.user!.id] = [entry, ...filtered].slice(0, 20);
  saveDb();
  res.status(201).json({ comparison: entry, comparisons: db.saved_comparisons[req.user!.id] });
});

app.delete("/api/comparator/saved/:id", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  if (!db.saved_comparisons) db.saved_comparisons = {};
  db.saved_comparisons[req.user!.id] = (db.saved_comparisons[req.user!.id] || []).filter(
    (c) => c.id !== req.params.id
  );
  saveDb();
  res.json({ deleted: true, id: req.params.id });
});

// ============================================================
// ENCRYPTED DOCUMENT VAULT
// ============================================================
app.get("/api/documents", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const docs = db.documents
    .filter((d) => d.user_id === req.user!.id)
    .sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at))
    .map(({ stored_name: _s, iv: _iv, auth_tag: _tag, ...rest }) => rest);
  res.json({ documents: docs });
});

app.post("/api/documents", requireAuth, requireCsrf, rateLimit(20), async (req: AuthedRequest, res) => {
  try {
    const filename = String(req.body?.filename || "document").trim().slice(0, 140);
    const title = String(req.body?.title || filename).trim().slice(0, 140);
    const rawMime = String(req.body?.mime_type || "application/octet-stream").split(";")[0].trim().toLowerCase();
    const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const base64Data = sanitizeBase64Payload(String(req.body?.data_base64 || ""));
    const requestedType = String(req.body?.doc_type || "other");

    const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"]);
    if (!allowedMimes.has(mimeType)) {
      res.status(400).json({ error: "Please upload a PNG, JPG, WebP, PDF, or plain text file." });
      return;
    }
    if (!base64Data) {
      res.status(400).json({ error: "File data is empty." });
      return;
    }

    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length === 0) {
      res.status(400).json({ error: "Uploaded file data is invalid or empty." });
      return;
    }
    const maxBytes = getMaxUploadBytes();
    if (buffer.length > maxBytes) {
      res.status(413).json({ error: `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB upload limit.` });
      return;
    }

    const { storedName, iv, authTag } = saveEncryptedFile(buffer);

    let extractedText = "";
    let detectedLanguage = "English";
    let finalType = requestedType;

    if (mimeType === "text/plain") {
      extractedText = buffer.toString("utf-8").slice(0, 6000);
    } else if (isAiConfigured()) {
      try {
        const ocr = await extractDocumentTextWithGemini({ base64Data, mimeType });
        extractedText = ocr.extracted_text.slice(0, 6000);
        detectedLanguage = ocr.detected_language || "English";
        if (requestedType === "auto" && ocr.suggested_doc_type) {
          finalType = ocr.suggested_doc_type;
        }
      } catch (ocrErr) {
        console.warn("[Documents OCR] Saved encrypted file without AI text extraction:", ocrErr instanceof Error ? ocrErr.message : ocrErr);
        extractedText = "File encrypted and saved. Automatic text preview was unavailable for this file.";
      }
    } else {
      extractedText = "File encrypted and saved securely. Text preview is shown automatically for plain text (.txt) files.";
    }

    if (finalType === "auto") finalType = "other";

    const db = getDb();
    const record = {
      id: uid("doc"),
      user_id: req.user!.id,
      title,
      doc_type: finalType,
      filename,
      mime_type: mimeType,
      size_bytes: buffer.length,
      stored_name: storedName,
      iv,
      auth_tag: authTag,
      extracted_text: extractedText,
      detected_language: detectedLanguage,
      uploaded_at: nowIso(),
    };
    db.documents.push(record);
    saveDb();

    const { stored_name: _s, iv: _iv, auth_tag: _tag, ...publicDoc } = record;
    res.status(201).json({ document: publicDoc });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Could not save document." });
  }
});

app.patch("/api/documents/:id", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const doc = db.documents.find((d) => d.id === req.params.id && d.user_id === req.user!.id);
  if (!doc) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (typeof req.body?.title === "string" && req.body.title.trim()) {
    doc.title = req.body.title.trim().slice(0, 140);
  }
  if (typeof req.body?.doc_type === "string" && DOCUMENT_TYPES.some((t) => t.id === req.body.doc_type)) {
    doc.doc_type = req.body.doc_type;
  }
  saveDb();
  const { stored_name: _s, iv: _iv, auth_tag: _tag, ...publicDoc } = doc;
  res.json({ document: publicDoc });
});

app.delete("/api/documents/:id", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.documents.findIndex((d) => d.id === req.params.id && d.user_id === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  const [removed] = db.documents.splice(idx, 1);
  deleteEncryptedFile(removed.stored_name);
  saveDb();
  res.json({ deleted: true });
});

app.get("/api/documents/:id/file", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const doc = db.documents.find((d) => d.id === req.params.id && d.user_id === req.user!.id);
  if (!doc) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  try {
    const buffer = readEncryptedFile(doc.stored_name, doc.iv, doc.auth_tag);
    res.setHeader("Content-Type", doc.mime_type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("Content-Disposition", `attachment; filename="${doc.filename.replace(/["\r\n]/g, "")}"`);
    res.send(buffer);
  } catch {
    res.status(500).json({ error: "Could not decrypt file. Check DOCUMENT_KEY configuration." });
  }
});

// ============================================================
// REMINDERS & DASHBOARD NOTIFICATIONS
// ============================================================
app.get("/api/reminders", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const list = db.reminders
    .filter((r) => r.user_id === req.user!.id)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  res.json({ reminders: list });
});

app.post("/api/reminders", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const title = String(req.body?.title || "").trim();
  const dueDate = String(req.body?.due_date || "").trim();
  if (!title || !dueDate) {
    res.status(400).json({ error: "Title and due date are required." });
    return;
  }
  const db = getDb();
  const reminder = {
    id: uid("rem"),
    user_id: req.user!.id,
    scheme_slug: typeof req.body?.scheme_slug === "string" ? req.body.scheme_slug : undefined,
    title: title.slice(0, 140),
    due_date: dueDate,
    notes: String(req.body?.notes || "").slice(0, 400),
    completed: false,
    created_at: nowIso(),
  };
  db.reminders.push(reminder);
  saveDb();
  res.status(201).json({ reminder });
});

app.patch("/api/reminders/:id", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const rem = db.reminders.find((r) => r.id === req.params.id && r.user_id === req.user!.id);
  if (!rem) {
    res.status(404).json({ error: "Reminder not found." });
    return;
  }
  if (typeof req.body?.title === "string" && req.body.title.trim()) rem.title = req.body.title.trim().slice(0, 140);
  if (typeof req.body?.due_date === "string" && req.body.due_date.trim()) rem.due_date = req.body.due_date.trim();
  if (typeof req.body?.notes === "string") rem.notes = req.body.notes.slice(0, 400);
  if (typeof req.body?.completed === "boolean") rem.completed = req.body.completed;
  saveDb();
  res.json({ reminder: rem });
});

app.delete("/api/reminders/:id", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.reminders.findIndex((r) => r.id === req.params.id && r.user_id === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: "Reminder not found." });
    return;
  }
  db.reminders.splice(idx, 1);
  saveDb();
  res.json({ deleted: true });
});

app.get("/api/notifications", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const lang = normalizeLang(req.query.lang);
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  const notes: { id: string; level: "urgent" | "upcoming" | "info"; title: string; detail: string }[] = [];

  for (const r of db.reminders.filter((rem) => rem.user_id === req.user!.id && !rem.completed)) {
    const dueLabel = lang === "hi" ? `अंतिम तिथि ${r.due_date}` : lang === "bn" ? `শেষ তারিখ ${r.due_date}` : `Due ${r.due_date}`;
    if (r.due_date < today) {
      const prefix = lang === "hi" ? "विलंबित" : lang === "bn" ? "মেয়াদোত্তীর্ণ" : "Overdue";
      notes.push({ id: `n-${r.id}`, level: "urgent", title: `${prefix}: ${r.title}`, detail: dueLabel });
    } else if (r.due_date <= soon) {
      const prefix = lang === "hi" ? "आगामी" : lang === "bn" ? "আসন্ন" : "Upcoming";
      notes.push({ id: `n-${r.id}`, level: "upcoming", title: `${prefix}: ${r.title}`, detail: dueLabel });
    }
  }

  const savedSlugs = db.saved[req.user!.id] || [];
  const docTypes = new Set(db.documents.filter((d) => d.user_id === req.user!.id).map((d) => d.doc_type));
  for (const slug of savedSlugs) {
    const scheme = findCatalogScheme(slug);
    if (!scheme) continue;
    const checks = db.checklists[req.user!.id]?.[slug] || {};
    const missing = scheme.documents_required.filter((d) => !checks[d] && !docTypes.has(d));
    if (missing.length > 0) {
      const titleName = applyLocalizedOverlay(scheme, lang).display_title;
      const pendingText =
        lang === "hi"
          ? `${titleName}: ${missing.length} दस्तावेज़ लंबित हैं`
          : lang === "bn"
            ? `${titleName}: ${missing.length}টি নথি বাকি আছে`
            : `${titleName}: ${missing.length} document${missing.length > 1 ? "s" : ""} pending`;
      const detailText =
        lang === "hi"
          ? "अपनी चेकलिस्ट पूरी करें या एन्क्रिप्टेड वॉल्ट में प्रतियाँ अपलोड करें।"
          : lang === "bn"
            ? "আপনার চেকলিস্ট সম্পূর্ণ করুন অথবা এনক্রিপ্টেড ভল্টে কপি আপলোড করুন।"
            : "Complete your checklist or upload copies to your encrypted vault.";
      notes.push({
        id: `n-chk-${slug}`,
        level: "info",
        title: pendingText,
        detail: detailText,
      });
    }
  }

  res.json({ notifications: notes });
});

// ============================================================
// AI CHAT, REJECTION DIAGNOSIS, REVIEWS & REPORTS
// ============================================================
app.get("/api/chat/history", requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const messages = db.chat_history
    .filter((c) => c.user_id === req.user!.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  res.json({ messages });
});

app.delete("/api/chat/history", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  db.chat_history = db.chat_history.filter((c) => c.user_id !== req.user!.id);
  saveDb();
  res.json({ cleared: true });
});

app.post("/api/chat", rateLimit(20), requireCsrf, async (req: AuthedRequest, res) => {
  const question = String(req.body?.message || req.body?.question || "").trim();
  const lang = normalizeLang(req.body?.lang);
  if (!question) {
    res.status(400).json({ error: "Please enter a question." });
    return;
  }
  const db = getDb();
  const savedProfile = req.user ? db.profiles[req.user.id] : undefined;
  // Use saved profile ONLY when the user explicitly consents (per-request toggle or saved preference)
  const useProfile =
    typeof req.body?.use_profile === "boolean"
      ? req.body.use_profile
      : Boolean(savedProfile?.chatbot_profile_consent);
  const profile = req.user && useProfile ? savedProfile : undefined;
  const userHistory: ConversationTurnInput[] = req.user
    ? db.chat_history
        .filter((c) => c.user_id === req.user!.id)
        .slice(-8)
        .map((c) => ({
          role: c.role,
          content: c.content,
          cited_slugs: Array.isArray(c.cited_slugs) ? c.cited_slugs.slice(0, 12) : undefined,
        }))
    : (Array.isArray(req.body?.history) ? req.body.history : [])
        .filter(
          (h: unknown): h is { role: "user" | "assistant"; content: string; cited_slugs?: unknown } =>
            Boolean(h) &&
            typeof h === "object" &&
            ((h as { role?: unknown }).role === "user" || (h as { role?: unknown }).role === "assistant") &&
            typeof (h as { content?: unknown }).content === "string" &&
            Boolean((h as { content: string }).content.trim())
        )
        .slice(-8)
        .map((h: { role: "user" | "assistant"; content: string; cited_slugs?: unknown }) => ({
          role: h.role,
          content: h.content.trim().slice(0, 1200),
          cited_slugs: Array.isArray(h.cited_slugs)
            ? h.cited_slugs
                .filter((s): s is string => typeof s === "string" && Boolean(s.trim()))
                .slice(0, 12)
                .map((s) => s.trim().slice(0, 160))
            : undefined,
        }));

  try {
    const classified = classifyAssistantQuery({
      question,
      history: userHistory,
      profile,
      lang,
    });

    const relevantSchemes = classified.requiresSchemeRetrieval
      ? searchRelevantSchemesForQuery({
          query: classified.expandedQuery || question,
          history: userHistory,
          profile,
          limit: classified.recommendedLimit,
          explicitSlugs: classified.explicitSlugs,
          categoryHints: classified.categoryHints,
          stateHints: classified.detectedStates,
          preferCentralAndState: classified.mentionsCentral && classified.detectedStates.length > 0,
          isComparison: classified.isComparison,
        })
      : [];

    const allowGeneralKnowledgeTurn =
      classified.isUnrelatedGeneral ||
      classified.intent === "general_welfare_knowledge" ||
      classified.intent === "department_inquiry" ||
      classified.intent === "document_assistance" ||
      classified.intent === "rejection_assistance" ||
      classified.intent === "application_guidance" ||
      classified.intent === "category_exploration";

    let reply: {
      answer: string;
      cited_slugs: string[];
      structured: ReturnType<typeof generateLocalSchemeChat>["structured"];
      mode: "gemini" | "catalog";
    };

    trackAnalytics({ type: "ai_query", query: question, lang });
    const routeLocally =
      classified.isGreeting ||
      canAnswerConceptLocally(classified) ||
      (isAiConfigured() && isGeminiModelCoolingDown().cooling);

    if (routeLocally) {
      reply = generateLocalSchemeChat({
        question,
        lang,
        schemes: relevantSchemes,
        profile,
        history: userHistory,
        classified,
      });
    } else if (relevantSchemes.length === 0 && !allowGeneralKnowledgeTurn) {
      reply = buildOutOfScopeOrEmptyReply(lang, question);
    } else if (isAiConfigured()) {
      try {
        reply = await generateSchemeChat({
          question,
          lang,
          schemes: relevantSchemes,
          knowledge: db.knowledge.filter((k) => k.published !== false),
          profile,
          history: userHistory,
          classified,
        });
      } catch (err) {
        console.warn("[Chat] Gemini failed; returning catalog-grounded fallback:", err instanceof Error ? err.message : err);
        reply = generateLocalSchemeChat({
          question,
          lang,
          schemes: relevantSchemes,
          profile,
          history: userHistory,
          classified,
        });
      }
    } else {
      reply = generateLocalSchemeChat({
        question,
        lang,
        schemes: relevantSchemes,
        profile,
        history: userHistory,
        classified,
      });
    }

    if (req.user) {
      db.chat_history.push({
        id: uid("msg"),
        user_id: req.user.id,
        role: "user",
        content: question,
        cited_slugs: [],
        lang,
        created_at: nowIso(),
      });
      db.chat_history.push({
        id: uid("msg"),
        user_id: req.user.id,
        role: "assistant",
        content: reply.answer,
        cited_slugs: reply.cited_slugs,
        structured: reply.structured,
        lang,
        created_at: nowIso(),
      });
      saveDb();
    }

    const localizedTitleBySlug = new Map<string, { title?: string; benefit_amount?: string }>();
    for (const m of reply.structured.best_matches) {
      localizedTitleBySlug.set(m.slug, { title: m.title, benefit_amount: m.benefit_amount });
    }
    for (const m of reply.structured.need_to_check) {
      if (!localizedTitleBySlug.has(m.slug)) {
        localizedTitleBySlug.set(m.slug, { title: m.title, benefit_amount: m.benefit_amount });
      }
    }

    res.json({
      answer: reply.answer,
      lang,
      profile_used: Boolean(profile && Object.keys(profile).length > 0),
      cited_slugs: reply.cited_slugs,
      structured: reply.structured,
      cited_schemes: reply.cited_slugs
        .map((slug) => findCatalogScheme(slug))
        .filter((s): s is SchemeRecord => Boolean(s))
        .map((s) => {
          const loc = applyLocalizedOverlay(s, lang);
          const aiItem = localizedTitleBySlug.get(s.slug);
          return {
            slug: s.slug,
            title: aiItem?.title || loc.display_title,
            benefit_amount: aiItem?.benefit_amount || loc.display_benefit_amount || s.benefit_amount,
            source_url: s.source_url,
          };
        }),
      matched_count: relevantSchemes.length,
      retrieved_count: relevantSchemes.length,
      retrieved_sources: reply.structured.retrieved_sources || [],
      catalog_total: getCatalogMeta().total,
      mode: reply.mode,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "The assistant is temporarily unavailable. Please try again.",
    });
  }
});

app.post("/api/rejection/extract", rateLimit(15), requireCsrf, async (req, res) => {
  try {
    const rawMime = String(req.body?.mime_type || "application/octet-stream").split(";")[0].trim().toLowerCase();
    const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const base64Data = sanitizeBase64Payload(String(req.body?.data_base64 || ""));
    const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"]);
    if (!allowedMimes.has(mimeType)) {
      res.status(400).json({ error: "Please upload a PNG, JPG, WebP, PDF, or plain text file." });
      return;
    }
    if (!base64Data) {
      res.status(400).json({ error: "File data is empty." });
      return;
    }
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length === 0) {
      res.status(400).json({ error: "Uploaded file data is invalid or empty." });
      return;
    }
    const maxBytes = getMaxUploadBytes();
    if (buffer.length > maxBytes) {
      res.status(413).json({ error: `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB upload limit.` });
      return;
    }
    if (mimeType === "text/plain") {
      res.json({ extracted_text: buffer.toString("utf-8").slice(0, 6000), detected_language: "English" });
      return;
    }
    if (!isAiConfigured()) {
      res.json({
        extracted_text: "",
        detected_language: "English",
        notice: "Automatic image/PDF scanning is offline. Please upload a .txt notice or paste the rejection text below.",
      });
      return;
    }
    const ocr = await extractDocumentTextWithGemini({ base64Data, mimeType });
    res.json({
      extracted_text: (ocr.extracted_text || "").slice(0, 6000),
      detected_language: ocr.detected_language || "English",
    });
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    const detail = err instanceof Error ? err.message : "Could not read text from the uploaded notice.";
    res.status(status).json({ error: `${detail} You can also paste the notice text manually below.` });
  }
});

app.post("/api/rejection/diagnose", rateLimit(15), requireCsrf, async (req: AuthedRequest, res) => {
  const noticeText = String(req.body?.text || req.body?.notice_text || "").trim();
  const schemeSlug = typeof req.body?.scheme_slug === "string" && req.body.scheme_slug ? req.body.scheme_slug : undefined;
  const lang = normalizeLang(req.body?.lang);
  if (noticeText.length < 8) {
    res.status(400).json({ error: "Please paste the rejection message or hold notice (at least 8 characters)." });
    return;
  }
  try {
    const allActive = getCombinedActiveSchemes();
    const identification = identifySchemeFromNotice({
      noticeText,
      explicitSlug: schemeSlug,
      allSchemes: allActive,
      lang,
    });
    const confirmedScheme = identification.status === "confirmed" ? identification.matchedScheme : undefined;
    const confirmedList = confirmedScheme ? [confirmedScheme] : [];
    const linkInfo = confirmedScheme
      ? classifyOfficialLink(confirmedScheme.source_url)
      : { url: "https://www.myscheme.gov.in", label: "general_portal" as const };

    const matchedPattern = matchRejectionPattern(noticeText);
    const shouldDiagnoseLocally =
      !isAiConfigured() ||
      isGeminiModelCoolingDown().cooling ||
      (matchedPattern !== null && noticeText.length <= 600);

    let diagnosis;
    let diagnosisMode: "local" | "gemini" = "local";
    if (!shouldDiagnoseLocally) {
      try {
        diagnosis = await diagnoseRejectionWithGemini({
          noticeText,
          schemeSlug: confirmedScheme?.slug,
          lang,
          schemes: confirmedList,
        });
        diagnosisMode = "gemini";
      } catch (err) {
        console.warn("[Rejection Diagnose] Gemini failed; returning local diagnosis fallback:", err instanceof Error ? err.message : err);
        diagnosis = diagnoseRejectionLocally({
          noticeText,
          schemeSlug: confirmedScheme?.slug,
          lang,
          schemes: confirmedList,
          identification,
        });
        diagnosisMode = "local";
      }
    } else {
      diagnosis = diagnoseRejectionLocally({
        noticeText,
        schemeSlug: confirmedScheme?.slug,
        lang,
        schemes: confirmedList,
        identification,
      });
      diagnosisMode = "local";
    }

    res.json({
      mode: diagnosisMode,
      diagnosis: {
        ...diagnosis,
        matched_scheme_slug: confirmedScheme?.slug,
        official_link: linkInfo.url,
        official_link_label: linkInfo.label,
        scheme_identification_status: identification.status,
        possible_matches: identification.possibleMatches.length > 0 ? identification.possibleMatches : undefined,
        identification_note: identification.identificationNote,
      },
    });
  } catch (err) {
    const status = err instanceof GeminiApiError ? err.httpStatus : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : "Could not analyze the rejection notice right now.",
    });
  }
});

app.post("/api/schemes/:slug/reviews", requireAuth, requireCsrf, (req: AuthedRequest, res) => {
  const db = getDb();
  const scheme = findCatalogScheme(req.params.slug);
  if (!scheme || !scheme.active) {
    res.status(404).json({ error: "Scheme not found." });
    return;
  }
  const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating || 5))));
  const comment = String(req.body?.comment || "").trim().slice(0, 600);
  if (comment.length < 5) {
    res.status(400).json({ error: "Please write a brief note about your application experience." });
    return;
  }
  const review = {
    id: uid("rev"),
    scheme_slug: scheme.slug,
    user_id: req.user!.id,
    author_name: req.user!.name,
    rating,
    comment,
    status: "approved" as const,
    created_at: nowIso(),
  };
  db.reviews.unshift(review);
  saveDb();
  res.status(201).json({ review });
});

app.post("/api/reports", rateLimit(15), requireCsrf, (req: AuthedRequest, res) => {
  const schemeSlug = String(req.body?.scheme_slug || "").trim().slice(0, 120);
  const rawType = String(req.body?.report_type || "other").trim().toLowerCase();
  const allowedTypes = new Set([
    "incorrect_eligibility",
    "outdated_info",
    "broken_link",
    "incorrect_benefit",
    "translation",
    "other",
  ]);
  const reportType = (allowedTypes.has(rawType) ? rawType : "other") as
    | "incorrect_eligibility"
    | "outdated_info"
    | "broken_link"
    | "incorrect_benefit"
    | "translation"
    | "other";
  const reason = String(req.body?.reason || "Outdated information").trim().slice(0, 120);
  const details = String(req.body?.details || "").trim().slice(0, 800);
  const rawReportedUrl = String(req.body?.reported_url || "").trim().slice(0, 400);
  if (rawReportedUrl && !isSafeHttpUrl(rawReportedUrl)) {
    res.status(400).json({ error: "Please provide a valid http:// or https:// URL." });
    return;
  }
  const reportedUrl = rawReportedUrl || undefined;
  if (!schemeSlug || details.length < 5) {
    res.status(400).json({ error: "Please describe the issue with the scheme record (at least 5 characters)." });
    return;
  }
  const scheme = findCatalogScheme(schemeSlug);
  const db = getDb();
  const report = {
    id: uid("rep"),
    scheme_slug: schemeSlug,
    scheme_title: scheme?.title?.en || String(req.body?.scheme_title || schemeSlug).trim().slice(0, 160),
    user_id: req.user?.id,
    report_type: reportType,
    reason,
    details,
    reported_url: reportedUrl,
    status: "open" as const,
    created_at: nowIso(),
  };
  db.reports.unshift(report);
  trackAnalytics({
    type: "report",
    slug: schemeSlug,
    category: scheme?.category,
    state: scheme?.is_state_scheme ? scheme.state : undefined,
    difficulty_type: reportType,
  });
  saveDb();
  res.status(201).json({ report });
});

// ============================================================
// BENEFIT GAP INTELLIGENCE (AGGREGATED & ANONYMIZED)
// ============================================================
app.get("/api/intelligence/benefit-gaps", rateLimit(60), (req, res) => {
  const loadError = getCatalogLoadError();
  if (loadError) {
    res.status(503).json({ error: loadError });
    return;
  }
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

// ============================================================
// SUPER ADMIN PORTAL ROUTES (CENTRALIZED MANAGEMENT)
// ============================================================
registerAdminRoutes(app, {
  requireAdmin,
  requireCsrf,
  rateLimit,
  safeUser,
});

// Return JSON 404 for any unmatched /api/* route in both dev (Vite middleware) and prod
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

// Defensive JSON error handler (prevents leaking stack traces or HTML error pages)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const errObj = err as { status?: number; statusCode?: number; type?: string };
  if (errObj?.type === "entity.too.large" || errObj?.status === 413) {
    res.status(413).json({ error: "Uploaded request is too large. Please upload a smaller file." });
    return;
  }
  if (err instanceof SyntaxError && (errObj?.status === 400 || errObj?.statusCode === 400)) {
    res.status(400).json({ error: "Invalid request payload format." });
    return;
  }
  console.error("[Server] Unhandled request error:", err instanceof Error ? err.message : "Unknown error");
  if (!res.headersSent) {
    res.status(500).json({ error: "Something went wrong while processing your request. Please try again." });
  }
});

// ============================================================
// SERVER STARTUP (VITE MIDDLEWARE IN DEV, DIST IN PROD)
// ============================================================
async function start() {
  getDb(); // Initialize app state
  getCatalogMeta(); // Parse and cache schemes.json on boot
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "API endpoint not found." });
        return;
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SchemeSaathi server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start SchemeSaathi server:", err);
  process.exit(1);
});
