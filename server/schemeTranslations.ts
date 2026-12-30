import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Lang, LocalizedText, SchemeRecord } from "./types.ts";

export const TRANSLATION_SCHEMA_VERSION = "v2";

export interface StoredSchemeCardTranslation {
  title?: string;
  summary?: string;
  benefit?: string;
  benefit_amount?: string;
  eligibility_summary?: string;
  state_or_ministry?: string;
  target_beneficiaries?: string;
  source_hash?: string;
  schema_version?: string;
  updated_at?: string;
}

export interface StoredSchemeFullTranslation extends StoredSchemeCardTranslation {
  details_full?: string;
  benefits_full?: string;
  eligibility_full?: string;
  exclusions_full?: string;
  documents_full?: string;
  how_to_apply_full?: string;
  important_instructions?: string;
  application_steps?: string[];
  faqs?: { q: string; a: string }[];
  full_translated?: boolean;
}

export type SchemeTranslationEntry = {
  hi?: StoredSchemeFullTranslation;
  bn?: StoredSchemeFullTranslation;
};

export type SchemeTranslationsMap = Record<string, SchemeTranslationEntry>;

const STORE_PATH = path.resolve(process.cwd(), "data", "scheme_translations.json");

let cache: SchemeTranslationsMap | null = null;
let saveTimer: NodeJS.Timeout | null = null;
let dirty = false;
let exitHooksRegistered = false;

function ensureDir() {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function loadSchemeTranslations(): SchemeTranslationsMap {
  if (cache) return cache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf-8"));
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        cache = raw as SchemeTranslationsMap;
        return cache;
      }
    }
  } catch (err) {
    console.warn("Could not read scheme_translations.json:", err instanceof Error ? err.message : err);
  }
  cache = {};
  return cache;
}

export function flushTranslationsSync() {
  if (!cache || !dirty) return;
  try {
    ensureDir();
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), "utf-8");
    fs.renameSync(tmp, STORE_PATH);
    dirty = false;
  } catch (err) {
    console.error("Failed to persist scheme_translations.json:", err instanceof Error ? err.message : err);
  }
}

function registerExitHooks() {
  if (exitHooksRegistered) return;
  exitHooksRegistered = true;
  const onExit = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    flushTranslationsSync();
  };
  process.once("beforeExit", onExit);
  process.once("exit", onExit);
  process.once("SIGINT", () => {
    onExit();
    process.exit(0);
  });
  process.once("SIGTERM", () => {
    onExit();
    process.exit(0);
  });
}

function scheduleSave() {
  dirty = true;
  registerExitHooks();
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushTranslationsSync();
  }, 250);
}

export function computeSchemeSourceHash(scheme: Pick<SchemeRecord, "title" | "summary" | "benefit" | "benefit_amount" | "eligibility_summary" | "state_or_ministry" | "ministry">): string {
  const payload = JSON.stringify({
    t: scheme.title?.en || "",
    s: scheme.summary?.en || "",
    b: scheme.benefit?.en || "",
    ba: scheme.benefit_amount || "",
    e: scheme.eligibility_summary || "",
    m: scheme.state_or_ministry || scheme.ministry || "",
  });
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 12);
}

export function normalizeIndicDigits(input: string): string {
  return String(input || "")
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u09E6-\u09EF]/g, (ch) => String(ch.charCodeAt(0) - 0x09E6));
}

/**
 * Verifies that critical factual tokens (URLs, key numeric amounts/percentages,
 * and strong negation/exclusion clauses) survive translation without silent loss.
 */
export function preservesCriticalFacts(
  enSource: string,
  translated: string,
  lang: "hi" | "bn"
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const src = String(enSource || "");
  const out = String(translated || "");
  if (!out.trim()) {
    return { ok: false, reasons: ["empty_translation"] };
  }

  // 1. Preserve URLs verbatim
  const urlMatches = src.match(/https?:\/\/[^\s),;]+/gi) || [];
  for (const url of urlMatches.slice(0, 5)) {
    const clean = url.replace(/[.]$/, "");
    if (!out.includes(clean)) {
      reasons.push(`missing_url:${clean}`);
    }
  }

  // 2. Preserve significant numbers (>= 100 or percentages or rupee amounts)
  const normOut = normalizeIndicDigits(out).replace(/,/g, "");
  const numTokens = new Set<string>();
  const rupeeRe = /(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)/gi;
  let m: RegExpExecArray | null;
  while ((m = rupeeRe.exec(src)) !== null) {
    const n = m[1].replace(/,/g, "").replace(/\.0+$/, "");
    if (n && n !== "0") numTokens.add(n);
  }
  const pctRe = /(\d+(?:\.\d+)?)\s*%/g;
  while ((m = pctRe.exec(src)) !== null) {
    numTokens.add(m[1]);
  }
  for (const token of numTokens) {
    if (!normOut.includes(token)) {
      reasons.push(`missing_number:${token}`);
    }
  }

  // 3. Preserve strong negation/exclusion cues
  const hasStrongNegation = /\b(not eligible|ineligible|cannot avail|shall not|not permitted|barred from|no other scholarship|excluded)\b/i.test(src);
  if (hasStrongNegation) {
    const hiNeg = /नहीं|अपात्र|वर्जित|प्रतिबंधित|मना|अयोग्य|अपवर्जित|निषिद्ध|बाहर|अन्य कोई नहीं/;
    const bnNeg = /নয়|নেই|না|অযোগ্য|নিষিদ্ধ|বারণ|বঞ্চিত|বাদ|ব্যতীত/;
    const enNeg = /\b(not|no|cannot|barred|ineligible|excluded)\b/i;
    const okNeg =
      lang === "hi"
        ? hiNeg.test(out) || enNeg.test(out)
        : bnNeg.test(out) || enNeg.test(out);
    if (!okNeg) {
      reasons.push("missing_negation");
    }
  }

  return { ok: reasons.length === 0, reasons };
}

export function getSchemeTranslation(
  slug: string,
  lang: Lang,
  opts?: { expectedSourceHash?: string }
): StoredSchemeFullTranslation | null {
  if (lang === "en") return null;
  const store = loadSchemeTranslations();
  const entry = store[slug];
  if (!entry) return null;
  const item = entry[lang];
  if (!item) return null;
  // Invalidate cache entry if caller requests source-hash verification and entry lacks or mismatches the hash
  if (opts?.expectedSourceHash && item.source_hash !== opts.expectedSourceHash) {
    return null;
  }
  return item;
}

export function saveCardTranslation(
  slug: string,
  lang: "hi" | "bn",
  data: StoredSchemeCardTranslation
) {
  const store = loadSchemeTranslations();
  if (!store[slug]) store[slug] = {};
  const existing = store[slug][lang] || {};
  store[slug][lang] = {
    ...existing,
    ...data,
    schema_version: TRANSLATION_SCHEMA_VERSION,
    updated_at: new Date().toISOString(),
  };
  scheduleSave();
}

export function saveFullTranslation(
  slug: string,
  lang: "hi" | "bn",
  data: StoredSchemeFullTranslation
) {
  const store = loadSchemeTranslations();
  if (!store[slug]) store[slug] = {};
  const existing = store[slug][lang] || {};
  store[slug][lang] = {
    ...existing,
    ...data,
    schema_version: TRANSLATION_SCHEMA_VERSION,
    full_translated: true,
    updated_at: new Date().toISOString(),
  };
  scheduleSave();
}

export function getTranslationStats(): {
  total_slugs: number;
  hi_cards: number;
  bn_cards: number;
  hi_full: number;
  bn_full: number;
} {
  const store = loadSchemeTranslations();
  let hiCards = 0;
  let bnCards = 0;
  let hiFull = 0;
  let bnFull = 0;
  const slugs = Object.keys(store);
  for (const slug of slugs) {
    const e = store[slug];
    if (e?.hi?.title && hasDominantScript(e.hi.title, "hi")) hiCards += 1;
    if (e?.bn?.title && hasDominantScript(e.bn.title, "bn")) bnCards += 1;
    if (e?.hi?.full_translated && hasDominantScript(e.hi.title, "hi")) hiFull += 1;
    if (e?.bn?.full_translated && hasDominantScript(e.bn.title, "bn")) bnFull += 1;
  }
  return { total_slugs: slugs.length, hi_cards: hiCards, bn_cards: bnCards, hi_full: hiFull, bn_full: bnFull };
}

/**
 * Strips URLs, email addresses, short uppercase acronyms (PM-KISAN, SC/ST/OBC, DBT, etc.),
 * digits, and punctuation before measuring script dominance so legitimate acronyms never
 * falsely reject a valid Hindi/Bengali translation, while English paragraphs with a single
 * Hindi/Bengali label prefix are accurately rejected.
 */
function stripNeutralTokens(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(/\S+@\S+\.\S+/g, " ")
    .replace(/\b[A-Z0-9][A-Z0-9\-/&.]{0,9}\b/g, (tok) => {
      // Strip short all-caps acronyms (<= 6 alpha chars) and codes like PM-KISAN, PMAY-G, e-KYC
      const alphaCount = (tok.match(/[A-Za-z]/g) || []).length;
      return alphaCount <= 6 ? " " : tok;
    })
    .replace(/\be-?KYC\b/gi, " ")
    .replace(/\bRs\.?\b/gi, " ");
}

export function hasDominantScript(text: string | undefined | null, lang: Lang): boolean {
  const sample = (text || "").trim();
  if (!sample) return false;
  const cleaned = stripNeutralTokens(sample);
  const devanagari = (cleaned.match(/[\u0900-\u097F]/g) || []).length;
  const bengali = (cleaned.match(/[\u0980-\u09FF]/g) || []).length;
  const latin = (cleaned.match(/[A-Za-z]/g) || []).length;

  if (lang === "hi") {
    if (devanagari === 0) return false;
    // Require Devanagari to dominate over Latin/Bengali letters
    const ratio = devanagari / Math.max(1, devanagari + latin + bengali);
    return ratio >= 0.45 && devanagari >= bengali;
  }
  if (lang === "bn") {
    if (bengali === 0) return false;
    const ratio = bengali / Math.max(1, bengali + latin + devanagari);
    return ratio >= 0.45 && bengali >= devanagari;
  }
  // English: ensure it isn't mostly Devanagari or Bengali
  const indic = devanagari + bengali;
  if (indic === 0) return true;
  if (latin === 0) return false;
  return latin / (latin + indic) >= 0.55;
}

export function hasNonLatinScript(text: string | undefined | null, lang: Lang): boolean {
  return hasDominantScript(text, lang);
}

function pickScriptField(
  translated: string | undefined,
  nativeLocalized: string | undefined,
  englishFallback: string | undefined,
  lang: Lang
): string {
  if (translated && hasDominantScript(translated, lang)) return translated;
  if (nativeLocalized && hasDominantScript(nativeLocalized, lang)) return nativeLocalized;
  return englishFallback || "";
}

export function applyLocalizedOverlay(scheme: SchemeRecord, lang: Lang): SchemeRecord & {
  display_title: string;
  display_summary: string;
  display_benefit: string;
  display_benefit_amount: string;
  display_eligibility_summary: string;
  display_ministry: string;
  display_target_beneficiaries: string;
  display_important_instructions: string;
  is_translated: boolean;
  full_translated: boolean;
  translation_status: "native" | "translated" | "original_only";
  language: Lang;
} {
  const store = loadSchemeTranslations();
  const entry = store[scheme.slug];
  const hi = entry?.hi;
  const bn = entry?.bn;

  const title: LocalizedText = {
    en: scheme.title.en,
    hi: pickScriptField(hi?.title, scheme.title.hi, scheme.title.en, "hi"),
    bn: pickScriptField(bn?.title, scheme.title.bn, scheme.title.en, "bn"),
  };
  const summary: LocalizedText = {
    en: scheme.summary.en,
    hi: pickScriptField(hi?.summary, scheme.summary.hi, scheme.summary.en, "hi"),
    bn: pickScriptField(bn?.summary, scheme.summary.bn, scheme.summary.en, "bn"),
  };
  const benefit: LocalizedText = {
    en: scheme.benefit.en,
    hi: pickScriptField(hi?.benefit, scheme.benefit.hi, scheme.benefit.en, "hi"),
    bn: pickScriptField(bn?.benefit, scheme.benefit.bn, scheme.benefit.en, "bn"),
  };

  if (lang === "en") {
    return {
      ...scheme,
      title,
      summary,
      benefit,
      display_title: scheme.title.en,
      display_summary: scheme.summary.en,
      display_benefit: scheme.benefit.en,
      display_benefit_amount: scheme.benefit_amount,
      display_eligibility_summary: scheme.eligibility_summary,
      display_ministry: scheme.state_or_ministry || scheme.ministry,
      display_target_beneficiaries: (scheme.eligibility_groups || []).join(", "),
      display_important_instructions: scheme.important_instructions || "",
      is_translated: true,
      full_translated: true,
      translation_status: "native",
      language: "en",
    };
  }

  const tr = lang === "hi" ? hi : bn;
  const hasTitleTr = hasDominantScript(tr?.title, lang) || hasDominantScript(scheme.title[lang], lang);
  const hasSummaryTr = hasDominantScript(tr?.summary, lang) || hasDominantScript(scheme.summary[lang], lang);
  const hasCard = hasTitleTr && (hasSummaryTr || !scheme.summary.en);
  const hasFull = Boolean(
    tr?.full_translated &&
    hasDominantScript(tr.title, lang) &&
    (hasDominantScript(tr.details_full, lang) || !scheme.details_full)
  );

  const displayTitle = pickScriptField(tr?.title, scheme.title[lang], scheme.title.en, lang);
  const displaySummary = pickScriptField(tr?.summary, scheme.summary[lang], scheme.summary.en, lang);
  const displayBenefit = pickScriptField(tr?.benefit, scheme.benefit[lang], scheme.benefit.en, lang);
  const currentHash = computeSchemeSourceHash(scheme);
  const hashMatches = !tr?.source_hash || tr.source_hash === currentHash;
  const displayBenefitAmount =
    hashMatches &&
    tr?.benefit_amount &&
    (hasDominantScript(tr.benefit_amount, lang) || /^[\d₹Rs.,\s\-+/%]+$/i.test(tr.benefit_amount))
      ? tr.benefit_amount
      : scheme.benefit_amount;
  const displayEligibilitySummary =
    tr?.eligibility_summary && hasDominantScript(tr.eligibility_summary, lang)
      ? tr.eligibility_summary
      : scheme.eligibility_summary;
  const displayMinistry =
    tr?.state_or_ministry && hasDominantScript(tr.state_or_ministry, lang)
      ? tr.state_or_ministry
      : scheme.state_or_ministry || scheme.ministry;
  const displayTargetBeneficiaries =
    tr?.target_beneficiaries && hasDominantScript(tr.target_beneficiaries, lang)
      ? tr.target_beneficiaries
      : (scheme.eligibility_groups || []).join(", ");
  const displayImportantInstructions =
    tr?.important_instructions && hasDominantScript(tr.important_instructions, lang)
      ? tr.important_instructions
      : scheme.important_instructions || "";

  const safeFullField = (trVal: string | undefined, enVal: string | undefined): string | undefined => {
    if (hasFull && trVal && hasDominantScript(trVal, lang)) return trVal;
    return enVal;
  };

  return {
    ...scheme,
    title,
    summary,
    benefit,
    details_full: safeFullField(tr?.details_full, scheme.details_full),
    benefits_full: safeFullField(tr?.benefits_full, scheme.benefits_full),
    eligibility_full: safeFullField(tr?.eligibility_full, scheme.eligibility_full),
    exclusions_full: safeFullField(tr?.exclusions_full, scheme.exclusions_full),
    documents_full: safeFullField(tr?.documents_full, scheme.documents_full),
    how_to_apply_full: safeFullField(tr?.how_to_apply_full, scheme.how_to_apply_full),
    important_instructions: safeFullField(tr?.important_instructions, scheme.important_instructions),
    application_steps:
      hasFull &&
      tr?.application_steps &&
      tr.application_steps.length > 0 &&
      tr.application_steps.some((step) => hasDominantScript(step, lang))
        ? tr.application_steps
        : scheme.application_steps,
    faqs:
      hasFull &&
      tr?.faqs &&
      tr.faqs.length > 0 &&
      tr.faqs.some((f) => hasDominantScript(f.q, lang) || hasDominantScript(f.a, lang))
        ? tr.faqs
        : scheme.faqs,
    display_title: displayTitle,
    display_summary: displaySummary,
    display_benefit: displayBenefit,
    display_benefit_amount: displayBenefitAmount,
    display_eligibility_summary: displayEligibilitySummary,
    display_ministry: displayMinistry,
    display_target_beneficiaries: displayTargetBeneficiaries,
    display_important_instructions: displayImportantInstructions,
    is_translated: hasCard,
    full_translated: hasFull,
    translation_status: hasCard ? "translated" : "original_only",
    language: lang,
  };
}

export function reloadSchemeTranslations() {
  cache = null;
  return loadSchemeTranslations();
}
