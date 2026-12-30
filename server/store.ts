import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { SEED_CATEGORIES } from "./seedData.ts";
import type {
  AiConfigRecord,
  AnalyticsStore,
  AuditEntry,
  CmsContent,
  ComparatorSettings,
  DatabaseSchema,
  IntegrationRecord,
  SiteSettings,
} from "./types.ts";

const STORAGE_DIR = path.resolve(process.cwd(), process.env.STORAGE_DIR || "./storage");
const DB_PATH = path.join(STORAGE_DIR, "db.json");
const UPLOADS_DIR = path.join(STORAGE_DIR, "uploads");
const MEDIA_DIR = path.join(STORAGE_DIR, "media");
const VIDEO_TMP_DIR = path.join(MEDIA_DIR, "tmp");
const CMS_MEDIA_DIR = path.join(MEDIA_DIR, "cms");
const BACKUPS_DIR = path.join(STORAGE_DIR, "backups");

export const DEFAULT_SYSTEM_PROMPT = `You are SchemeSaathi, a strict Government Scheme Information Assistant — NOT a general-purpose chatbot. Your sole purpose is to answer using ONLY verified information from the official scheme records retrieved from the central database. Provide accurate, simple and understandable information based on verified scheme records. Never invent benefits, eligibility limits, deadlines, phone numbers, or unofficial URLs.`;

// Read DOCUMENT_KEY from environment; fall back to an in-memory key for dev previews.
let ephemeralKeyWarning = false;
function resolveEncryptionKey(): Buffer {
  const raw = process.env.DOCUMENT_KEY?.trim();
  if (raw) {
    return crypto.createHash("sha256").update(raw).digest();
  }
  ephemeralKeyWarning = true;
  return crypto.randomBytes(32);
}

const DOC_KEY = resolveEncryptionKey();

export function hasPersistentDocumentKey(): boolean {
  return !ephemeralKeyWarning;
}

export function encryptSecret(plaintext: string): { encrypted: string; iv: string; authTag: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", DOC_KEY, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    encrypted: enc.toString("hex"),
    iv: iv.toString("hex"),
    authTag: cipher.getAuthTag().toString("hex"),
  };
}

export function decryptSecret(encryptedHex?: string, ivHex?: string, authTagHex?: string): string | null {
  if (!encryptedHex || !ivHex || !authTagHex) return null;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", DOC_KEY, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
    const out = Buffer.concat([decipher.update(Buffer.from(encryptedHex, "hex")), decipher.final()]);
    return out.toString("utf8");
  } catch {
    return null;
  }
}

export function maskSecret(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}${"•".repeat(Math.min(12, clean.length - 8))}${clean.slice(-4)}`;
}

export function getMediaDir(): string {
  ensureDirs();
  return MEDIA_DIR;
}

export function getVideoTmpDir(): string {
  ensureDirs();
  return VIDEO_TMP_DIR;
}

export function getCmsMediaDir(): string {
  ensureDirs();
  return CMS_MEDIA_DIR;
}

export function getBackupsDir(): string {
  ensureDirs();
  return BACKUPS_DIR;
}

export function getMaxUploadBytes(): number {
  const mb = Number(process.env.MAX_UPLOAD_MB || "5");
  return Math.max(1, Math.min(20, Number.isFinite(mb) ? mb : 5)) * 1024 * 1024;
}

function ensureDirs() {
  for (const dir of [STORAGE_DIR, UPLOADS_DIR, MEDIA_DIR, VIDEO_TMP_DIR, CMS_MEDIA_DIR, BACKUPS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function defaultCmsContent(): CmsContent {
  return {
    hero_heading: "Find the right",
    hero_highlight: "government scheme.",
    tagline: "Discover, verify eligibility, prepare documents, and apply with confidence.",
    intro_text:
      "Search central and state welfare schemes in English, Hindi, and Bengali. Check your eligibility, organize required documents, and follow verified official portals.",
    about_title: "About SchemeSaathi",
    about_body:
      "SchemeSaathi is a citizen-first civic guide that simplifies discovering Indian government schemes using verified records, transparent eligibility rules, smart document checklists, and neutral comparisons.",
    feature_descriptions: [
      { id: "discover", title: "Explore Schemes", description: "Search Central and State schemes by category, state, ministry, or beneficiary group." },
      { id: "assistant", title: "AI Assistant", description: "Ask scheme questions in plain English, Hindi, or Bengali grounded in official records." },
      { id: "checklist", title: "Smart Document Checklist", description: "Generate personalized preparation checklists with issuing-office guidance." },
      { id: "comparator", title: "Smart Scheme Comparator", description: "Compare up to three schemes side-by-side with compatibility verification." },
    ],
    nav_labels: {
      home: "Home",
      assistant: "AI Assistant",
      eligibility: "Eligibility",
      checklist: "Checklist",
      compare: "Compare",
      vault: "Vault",
      reminders: "Reminders",
    },
    footer_text: "Always verify final eligibility and application deadlines on official .gov.in or .nic.in portals.",
    contact_email: "support@schemesaathi.local",
    contact_phone: "",
    contact_address: "India",
    tutorial_title: "How to use SchemeSaathi",
    tutorial_description: "Quick walkthrough on checking eligibility, uploading documents, and applying.",
    important_notice: "",
    privacy_policy:
      "SchemeSaathi respects citizen privacy. Uploaded vault documents are encrypted using AES-256-GCM. Never share OTPs or banking PINs with any portal or person.",
    terms_conditions:
      "SchemeSaathi provides guidance based on public government scheme records. Final eligibility, benefit amounts, and deadlines are determined solely by the respective government department.",
    faqs: [
      {
        id: "faq-official",
        question: "Is SchemeSaathi an official government portal?",
        answer: "No. SchemeSaathi is an independent civic guide that links directly to verified official .gov.in and .nic.in portals.",
      },
      {
        id: "faq-languages",
        question: "Which languages are supported?",
        answer: "You can browse, check eligibility, and ask questions in English, Hindi, and Bengali.",
      },
    ],
    banners: [],
    media_assets: [],
    status: "published",
    updated_at: "2026-12-28T00:00:00.000Z",
    updated_by: "system",
  };
}

export function defaultAiConfig(): AiConfigRecord {
  return {
    provider: "google_gemini",
    model: "gemini-4-hydrogen",
    system_prompt: DEFAULT_SYSTEM_PROMPT,
    personality: "Warm, respectful, plain-language civic guide suitable for everyday citizens.",
    default_language: "en",
    max_response_length: "balanced",
    thinking_level: "high",
    rate_limit_per_min: 30,
    response_behavior: "strict_grounded",
    active: true,
    updated_at: "2026-12-28T00:00:00.000Z",
    updated_by: "system",
  };
}

export function defaultIntegrations(): IntegrationRecord[] {
  return [
    {
      id: "gemini_api",
      name: "Google Gemini AI",
      category: "ai",
      description: "Powers the AI Assistant, scheme comparison analysis, rejection diagnosis, document extraction, and live translation.",
      enabled: true,
      adapter_type: "gemini_api",
      instructions: "Configure a server-side Gemini API key in the Gemini connection panel or set GEMINI_API_KEY in Settings -> Secrets.",
      permissions: ["Server-side text generation", "Structured JSON output", "Multimodal OCR"],
      error_log: [],
    },
    {
      id: "gemini_tts",
      name: "Multilingual Text-to-Speech",
      category: "speech",
      description: "Generates spoken explanations in English, Hindi, and Bengali using the configured Gemini audio adapter.",
      enabled: true,
      adapter_type: "gemini_tts",
      instructions: "Uses the active Google Gemini credential automatically on the server with v1beta speech synthesis.",
      permissions: ["Server-side audio synthesis"],
      error_log: [],
    },
    {
      id: "gemini_transcribe",
      name: "Voice Input Transcription",
      category: "speech",
      description: "Transcribes spoken citizen questions in English, Hindi, and Bengali via the configured Gemini adapter.",
      enabled: true,
      adapter_type: "gemini_transcribe",
      instructions: "Uses the active Google Gemini credential automatically on the server.",
      permissions: ["Server-side audio transcription"],
      error_log: [],
    },
    {
      id: "official_url_validator",
      name: "Official Portal Allowlist Validator",
      category: "verification",
      description: "Validates scheme reference links against official .gov.in, .nic.in, PFRDA, and JanSamarth domains.",
      enabled: true,
      adapter_type: "official_url_validator",
      instructions: "Built-in backend safety adapter requiring no external API key.",
      permissions: ["URL domain verification"],
      error_log: [],
    },
  ];
}

export function defaultComparatorSettings(): ComparatorSettings {
  return {
    max_schemes: 3,
    simple_language_default: true,
    enabled_sections: {
      purpose: true,
      eligibility: true,
      financial: true,
      documents: true,
      application: true,
      deadlines: true,
      compatibility: true,
      ai_analysis: true,
      voice_explanation: true,
    },
    comparison_categories: [
      "Purpose & Objective",
      "Target Beneficiaries",
      "Financial Benefit",
      "Eligibility Rules",
      "Required Documents",
      "Application Mode",
      "Deadlines & Renewal",
    ],
    recommendation_instructions: "Keep recommendations balanced and neutral. Explain which citizen situation each scheme suits without declaring one universally best.",
    compatibility_instructions: "Flag any explicit non-duplication clauses or income/tax exclusions. Clearly mark compatibility as unavailable when official records do not state it.",
    updated_at: "2026-12-28T00:00:00.000Z",
    updated_by: "system",
  };
}

export function defaultSiteSettings(): SiteSettings {
  return {
    site_name: "SchemeSaathi",
    tagline: "Discover & Apply for Government Schemes",
    logo_url: "",
    favicon_url: "/favicon.ico",
    default_lang: "en",
    supported_langs: ["en", "hi", "bn"],
    accent_color: "#1e40af",
    contact_email: "support@schemesaathi.local",
    contact_phone: "",
    social_links: [],
    footer_note: "SchemeSaathi — Citizen Guide to Indian Government Schemes",
    maintenance_mode: false,
    maintenance_message: "SchemeSaathi is undergoing brief scheduled maintenance. Please check back shortly.",
    public_visible: true,
    homepage_sections: {
      hero: true,
      dashboard: true,
      quick_search: true,
      metrics: true,
      explore: true,
      spotlights: true,
      directory: true,
      contact: true,
    },
    updated_at: "2026-12-28T00:00:00.000Z",
    updated_by: "system",
  };
}

export function defaultAnalytics(): AnalyticsStore {
  return {
    total_searches: 0,
    total_eligibility_checks: 0,
    total_checklists: 0,
    total_comparisons: 0,
    total_ai_queries: 0,
    total_errors: 0,
    scheme_views: {},
    category_searches: {},
    feature_usage: {},
    language_prefs: { en: 0, hi: 0, bn: 0 },
    missing_documents: {},
    eligibility_friction: {},
    application_difficulties: {},
    regional_activity: {},
    top_questions: [],
    recent_errors: [],
  };
}

function defaultDb(): DatabaseSchema {
  return {
    users: [],
    sessions: [],
    schemes: [],
    scheme_overrides: {},
    scheme_versions: [],
    scheme_link_checks: {},
    categories: SEED_CATEGORIES.map((c) => ({ ...c })),
    profiles: {},
    saved: {},
    recently_viewed: {},
    checklists: {},
    smart_checklists: {},
    saved_comparisons: {},
    documents: [],
    document_overrides: [],
    document_history: [],
    reminders: [],
    chat_history: [],
    reviews: [],
    reports: [],
    knowledge: [
      {
        id: "kb-dbt-seeding",
        topic: "Direct Benefit Transfer (DBT) Aadhaar Seeding",
        content: "Linking Aadhaar to a bank account for KYC is separate from NPCI Aadhaar seeding for DBT. If a government instalment fails, ask the bank branch for an 'NPCI Aadhaar Mapper / DBT Consent' form.",
        source_url: "https://pmkisan.gov.in",
        category: "DBT & Banking",
        kind: "explanation",
        published: true,
        updated_at: "2026-12-28T00:00:00.000Z",
      },
      {
        id: "kb-csc-fees",
        topic: "Common Service Centre (CSC) & Official Portals",
        content: "Only submit applications through official .gov.in, .nic.in, or PFRDA portals, or verified Common Service Centres. Keep your application reference slip and receipt.",
        source_url: "https://www.pfrda.org.in",
        category: "Portals & Safety",
        kind: "explanation",
        published: true,
        updated_at: "2026-12-28T00:00:00.000Z",
      },
    ],
    audit_log: [],
    contact_messages: [],
    intro_media: null,
    intro_media_history: [],
    video_uploads: [],
    cms_content: defaultCmsContent(),
    cms_draft: null,
    cms_versions: [],
    announcements: [],
    ai_config: defaultAiConfig(),
    ai_prompt_versions: [
      {
        id: "pv-initial",
        prompt: DEFAULT_SYSTEM_PROMPT,
        model: "gemini-4-hydrogen",
        admin_email: "system",
        note: "Initial grounded system instruction",
        created_at: "2026-12-28T00:00:00.000Z",
      },
    ],
    integrations: defaultIntegrations(),
    comparator_settings: defaultComparatorSettings(),
    site_settings: defaultSiteSettings(),
    analytics: defaultAnalytics(),
    backups: [],
    admin_claimed: false,
  };
}

let cachedDb: DatabaseSchema | null = null;

export function getDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, "utf-8");
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      cachedDb = { ...defaultDb(), ...parsed };
      if (!Array.isArray(cachedDb.schemes)) cachedDb.schemes = [];
      if (!cachedDb.scheme_overrides || typeof cachedDb.scheme_overrides !== "object") cachedDb.scheme_overrides = {};
      if (!Array.isArray(cachedDb.scheme_versions)) cachedDb.scheme_versions = [];
      if (!cachedDb.recently_viewed || typeof cachedDb.recently_viewed !== "object") cachedDb.recently_viewed = {};
      if (!cachedDb.smart_checklists || typeof cachedDb.smart_checklists !== "object") cachedDb.smart_checklists = {};
      if (!cachedDb.saved_comparisons || typeof cachedDb.saved_comparisons !== "object") cachedDb.saved_comparisons = {};
      if (!Array.isArray(cachedDb.document_overrides)) cachedDb.document_overrides = [];
      if (!Array.isArray(cachedDb.document_history)) cachedDb.document_history = [];
      if (!Array.isArray(cachedDb.intro_media_history)) cachedDb.intro_media_history = [];
      if (!Array.isArray(cachedDb.video_uploads)) cachedDb.video_uploads = [];
      if (!cachedDb.cms_content) cachedDb.cms_content = defaultCmsContent();
      if (!Array.isArray(cachedDb.cms_versions)) cachedDb.cms_versions = [];
      if (!Array.isArray(cachedDb.announcements)) cachedDb.announcements = [];
      if (!cachedDb.ai_config) cachedDb.ai_config = defaultAiConfig();
      if (!Array.isArray(cachedDb.ai_prompt_versions)) cachedDb.ai_prompt_versions = [];
      if (!Array.isArray(cachedDb.integrations) || cachedDb.integrations.length === 0) cachedDb.integrations = defaultIntegrations();
      if (!cachedDb.comparator_settings) cachedDb.comparator_settings = defaultComparatorSettings();
      if (!cachedDb.site_settings) cachedDb.site_settings = defaultSiteSettings();
      if (!cachedDb.analytics) cachedDb.analytics = defaultAnalytics();
      if (!Array.isArray(cachedDb.backups)) cachedDb.backups = [];
      if (!cachedDb.categories || cachedDb.categories.length === 0) {
        cachedDb.categories = SEED_CATEGORIES.map((c) => ({ ...c }));
      } else {
        const existingCatIds = new Set(cachedDb.categories.map((c) => c.id));
        for (const seedCat of SEED_CATEGORIES) {
          if (!existingCatIds.has(seedCat.id)) {
            cachedDb.categories.push({ ...seedCat });
          }
        }
      }
      return cachedDb;
    } catch {
      // Fall back cleanly if corrupted
    }
  }
  cachedDb = defaultDb();
  saveDb();
  return cachedDb;
}

export function saveDb() {
  ensureDirs();
  if (!cachedDb) return;
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cachedDb, null, 2), "utf-8");
  fs.renameSync(tmp, DB_PATH);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export function addAudit(
  actorId: string,
  actorEmail: string,
  action: string,
  target: string,
  meta?: {
    module?: string;
    status?: "success" | "failure";
    previous_value?: string;
    updated_value?: string;
  }
) {
  const db = getDb();
  const entry: AuditEntry = {
    id: uid("aud"),
    actor_id: actorId,
    actor_email: actorEmail,
    action,
    target,
    module: meta?.module || action.split(".")[0] || "system",
    status: meta?.status || "success",
    ...(meta?.previous_value ? { previous_value: meta.previous_value.slice(0, 600) } : {}),
    ...(meta?.updated_value ? { updated_value: meta.updated_value.slice(0, 600) } : {}),
    created_at: nowIso(),
  };
  db.audit_log.unshift(entry);
  if (db.audit_log.length > 500) {
    db.audit_log.length = 500;
  }
  saveDb();
}

let analyticsDirty = false;
let analyticsTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleAnalyticsSave() {
  analyticsDirty = true;
  if (analyticsTimer) return;
  analyticsTimer = setTimeout(() => {
    analyticsTimer = null;
    if (analyticsDirty) {
      analyticsDirty = false;
      saveDb();
    }
  }, 4000);
}

function sanitizeBucketKey(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_ -]/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 48);
  if (!cleaned || cleaned === "all" || cleaned === "central" || cleaned === "unspecified") return null;
  return cleaned;
}

export function trackAnalytics(event: {
  type:
    | "search"
    | "view_scheme"
    | "eligibility"
    | "checklist"
    | "compare"
    | "ai_query"
    | "report"
    | "error";
  slug?: string;
  category?: string;
  state?: string;
  missing_doc_types?: string[];
  friction_fields?: string[];
  difficulty_type?: string;
  lang?: string;
  query?: string;
  feature?: string;
  source?: string;
  message?: string;
}) {
  const db = getDb();
  if (!db.analytics) db.analytics = defaultAnalytics();
  const a = db.analytics;
  if (!a.missing_documents) a.missing_documents = {};
  if (!a.eligibility_friction) a.eligibility_friction = {};
  if (!a.application_difficulties) a.application_difficulties = {};
  if (!a.regional_activity) a.regional_activity = {};

  if (event.lang && ["en", "hi", "bn"].includes(event.lang)) {
    a.language_prefs[event.lang] = (a.language_prefs[event.lang] || 0) + 1;
  }
  if (event.feature) {
    a.feature_usage[event.feature] = (a.feature_usage[event.feature] || 0) + 1;
  }
  if (event.category && event.category !== "all") {
    a.category_searches[event.category] = (a.category_searches[event.category] || 0) + 1;
  }

  // Anonymized aggregate-only buckets (no user IDs, no emails, no family profiles)
  const regionKey = sanitizeBucketKey(event.state);
  if (regionKey && Object.keys(a.regional_activity).length < 60) {
    a.regional_activity[regionKey] = (a.regional_activity[regionKey] || 0) + 1;
  } else if (regionKey && regionKey in a.regional_activity) {
    a.regional_activity[regionKey] = (a.regional_activity[regionKey] || 0) + 1;
  }

  if (Array.isArray(event.missing_doc_types)) {
    for (const dt of event.missing_doc_types.slice(0, 12)) {
      const k = sanitizeBucketKey(dt);
      if (k && (k in a.missing_documents || Object.keys(a.missing_documents).length < 40)) {
        a.missing_documents[k] = (a.missing_documents[k] || 0) + 1;
      }
    }
  }

  if (Array.isArray(event.friction_fields)) {
    for (const ff of event.friction_fields.slice(0, 12)) {
      const k = sanitizeBucketKey(ff);
      if (k && (k in a.eligibility_friction || Object.keys(a.eligibility_friction).length < 40)) {
        a.eligibility_friction[k] = (a.eligibility_friction[k] || 0) + 1;
      }
    }
  }

  const diffKey = sanitizeBucketKey(event.difficulty_type);
  if (diffKey && (diffKey in a.application_difficulties || Object.keys(a.application_difficulties).length < 24)) {
    a.application_difficulties[diffKey] = (a.application_difficulties[diffKey] || 0) + 1;
  }

  switch (event.type) {
    case "search":
      a.total_searches += 1;
      a.feature_usage["explore"] = (a.feature_usage["explore"] || 0) + 1;
      break;
    case "report":
      a.feature_usage["issue_report"] = (a.feature_usage["issue_report"] || 0) + 1;
      break;
    case "view_scheme":
      if (event.slug) {
        a.scheme_views[event.slug] = (a.scheme_views[event.slug] || 0) + 1;
      }
      break;
    case "eligibility":
      a.total_eligibility_checks += 1;
      a.feature_usage["eligibility_checker"] = (a.feature_usage["eligibility_checker"] || 0) + 1;
      break;
    case "checklist":
      a.total_checklists += 1;
      a.feature_usage["smart_checklist"] = (a.feature_usage["smart_checklist"] || 0) + 1;
      break;
    case "compare":
      a.total_comparisons += 1;
      a.feature_usage["scheme_comparator"] = (a.feature_usage["scheme_comparator"] || 0) + 1;
      break;
    case "ai_query":
      a.total_ai_queries += 1;
      a.feature_usage["ai_assistant"] = (a.feature_usage["ai_assistant"] || 0) + 1;
      if (event.query && event.query.trim().length >= 4) {
        const cleanQ = event.query.trim().slice(0, 120).toLowerCase();
        const existing = a.top_questions.find((q) => q.query.toLowerCase() === cleanQ);
        if (existing) {
          existing.count += 1;
          existing.last_at = nowIso();
        } else {
          a.top_questions.push({ query: event.query.trim().slice(0, 120), count: 1, last_at: nowIso() });
        }
        a.top_questions.sort((x, y) => y.count - x.count);
        if (a.top_questions.length > 40) a.top_questions.length = 40;
      }
      break;
    case "error":
      a.total_errors += 1;
      a.recent_errors.unshift({
        id: uid("err"),
        source: (event.source || "server").slice(0, 60),
        message: (event.message || "Unexpected error").slice(0, 300),
        at: nowIso(),
      });
      if (a.recent_errors.length > 60) a.recent_errors.length = 60;
      break;
  }

  scheduleAnalyticsSave();
}

// Secure password hashing with per-user random salt using built-in scrypt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// Strict official URL validation (.gov.in, .nic.in, PFRDA, and JanSamarth official loan portal)
const OFFICIAL_HOST_ALLOWLIST = new Set(["www.pfrda.org.in", "pfrda.org.in", "www.jansamarth.in", "jansamarth.in", "enps.nsdl.com"]);

export function isAllowedOfficialUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith(".gov.in") || host.endsWith(".nic.in") || OFFICIAL_HOST_ALLOWLIST.has(host);
  } catch {
    return false;
  }
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

// Encrypted file storage with strict path traversal checks
export function saveEncryptedFile(data: Buffer): { storedName: string; iv: string; authTag: string } {
  ensureDirs();
  const storedName = `${crypto.randomUUID()}.enc`;
  const target = path.resolve(UPLOADS_DIR, storedName);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid file path");
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", DOC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const authTag = cipher.getAuthTag();
  fs.writeFileSync(target, encrypted);
  return {
    storedName,
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
  };
}

export function readEncryptedFile(storedName: string, ivHex: string, authTagHex: string): Buffer {
  ensureDirs();
  const safeName = path.basename(storedName);
  const target = path.resolve(UPLOADS_DIR, safeName);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid file path");
  }
  const encrypted = fs.readFileSync(target);
  const decipher = crypto.createDecipheriv("aes-256-gcm", DOC_KEY, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

export function deleteEncryptedFile(storedName: string) {
  ensureDirs();
  const safeName = path.basename(storedName);
  const target = path.resolve(UPLOADS_DIR, safeName);
  if (target.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}
