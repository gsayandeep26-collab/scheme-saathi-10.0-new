import fs from "node:fs";
import path from "node:path";
import { getSchemeTranslation, hasDominantScript } from "./schemeTranslations.ts";
import type {
  ApplicantType,
  BenefitInfo,
  CitizenProfile,
  EligibilityRule,
  Lang,
  LocalizedText,
  RuleCoverage,
  SchemeLinkInfo,
  SchemeRecord,
} from "./types.ts";

export type MaybeLocalized = string | Partial<Record<Lang, string>>;

export interface RawSchemeJson {
  id?: string;
  name?: MaybeLocalized;
  title?: MaybeLocalized;
  description?: MaybeLocalized;
  short_description?: MaybeLocalized;
  state_or_ministry?: MaybeLocalized;
  details?: MaybeLocalized;
  benefits?: MaybeLocalized;
  eligibility?: MaybeLocalized;
  exclusions?: MaybeLocalized;
  documents?: MaybeLocalized;
  how_to_apply?: MaybeLocalized;
  important_instructions?: MaybeLocalized;
  link?: string;
}

function pickRawText(val: MaybeLocalized | undefined, lang: Lang = "en"): string {
  if (!val) return "";
  if (typeof val === "string") return lang === "en" ? val : "";
  if (typeof val === "object") {
    const exact = val[lang];
    if (typeof exact === "string" && exact.trim()) return exact;
    if (lang === "en") return val.en || "";
  }
  return "";
}

export interface EligibilityGroupOption {
  id: string;
  label: string;
}

export const ELIGIBILITY_GROUPS: EligibilityGroupOption[] = [
  { id: "women", label: "Women & Girl Child" },
  { id: "student", label: "Students & Scholarships" },
  { id: "farmer", label: "Farmers & Agriculture" },
  { id: "bpl_low_income", label: "BPL / Low Income" },
  { id: "sc_st_obc", label: "SC / ST / OBC / Minority" },
  { id: "senior_citizen", label: "Senior Citizens (60+)" },
  { id: "disability", label: "Persons with Disabilities" },
  { id: "youth_unemployed", label: "Youth & Job Seekers" },
  { id: "entrepreneur_msme", label: "Business / MSME / Artisans" },
];

export interface ExploreCategoryDef {
  id: string;
  label: string;
  description: string;
}

export const EXPLORE_CATEGORIES: ExploreCategoryDef[] = [
  { id: "agriculture_rural_environment", label: "Agriculture, Rural & Environment", description: "Farming support, irrigation, livestock, rural livelihoods, and environmental conservation." },
  { id: "banking_finance_insurance", label: "Banking, Financial Services and Insurance", description: "Loans, credit subsidies, savings, pensions, provident funds, and insurance coverage." },
  { id: "business_entrepreneurship", label: "Business & Entrepreneurship", description: "MSME support, startups, industrial subsidies, handloom, artisans, and self-employment." },
  { id: "education_learning", label: "Education & Learning", description: "Scholarships, fellowships, school & college aid, hostels, coaching, and research grants." },
  { id: "health_wellness", label: "Health & Wellness", description: "Cashless treatment, medical reimbursement, maternal health, nutrition, and insurance." },
  { id: "housing_shelter", label: "Housing & Shelter", description: "Pucca house assistance, home loan interest subsidies, hostels, and shelter schemes." },
  { id: "public_safety_law_justice", label: "Public Safety, Law & Justice", description: "Legal aid, victim compensation, safety assistance, police/defence welfare, and civil rights." },
  { id: "science_it_communications", label: "Science, IT & Communications", description: "R&D fellowships, innovation grants, electronics, digital literacy, and telecom initiatives." },
  { id: "skills_employment", label: "Skills & Employment", description: "Skill training, apprenticeships, internships, job creation, and unemployment assistance." },
  { id: "social_welfare_empowerment", label: "Social Welfare & Empowerment", description: "SC/ST/OBC/minority welfare, disability support, senior citizen pensions, and community aid." },
  { id: "sports_culture", label: "Sports & Culture", description: "Athlete awards, sports academies, cultural artists, heritage, and youth activities." },
  { id: "transport_infrastructure", label: "Transport & Infrastructure", description: "EV subsidies, road safety, commercial vehicles, fisheries vessels, and public infrastructure." },
  { id: "travel_tourism", label: "Travel & Tourism", description: "Pilgrimage assistance, tourism promotion, homestays, hospitality, and travel grants." },
  { id: "utility_sanitation", label: "Utility & Sanitation", description: "Clean drinking water, sanitation, toilets, LPG/cooking gas, electricity, and solar power." },
  { id: "women_and_child", label: "Women and Child", description: "Maternity support, girl child savings, nutrition, widow pensions, and women empowerment." },
];

export interface RegionDef {
  name: string;
  query_name: string;
  type: "state" | "ut";
  aliases: string[];
}

export const ALL_REGIONS: RegionDef[] = [
  { name: "Andhra Pradesh", query_name: "Andhra Pradesh", type: "state", aliases: ["andhra pradesh"] },
  { name: "Arunachal Pradesh", query_name: "Arunachal Pradesh", type: "state", aliases: ["arunachal pradesh"] },
  { name: "Assam", query_name: "Assam", type: "state", aliases: ["assam"] },
  { name: "Bihar", query_name: "Bihar", type: "state", aliases: ["bihar"] },
  { name: "Chhattisgarh", query_name: "Chhattisgarh", type: "state", aliases: ["chhattisgarh"] },
  { name: "Goa", query_name: "Goa", type: "state", aliases: ["goa"] },
  { name: "Gujarat", query_name: "Gujarat", type: "state", aliases: ["gujarat"] },
  { name: "Haryana", query_name: "Haryana", type: "state", aliases: ["haryana"] },
  { name: "Himachal Pradesh", query_name: "Himachal Pradesh", type: "state", aliases: ["himachal pradesh"] },
  { name: "Jharkhand", query_name: "Jharkhand", type: "state", aliases: ["jharkhand"] },
  { name: "Karnataka", query_name: "Karnataka", type: "state", aliases: ["karnataka"] },
  { name: "Kerala", query_name: "Kerala", type: "state", aliases: ["kerala"] },
  { name: "Madhya Pradesh", query_name: "Madhya Pradesh", type: "state", aliases: ["madhya pradesh"] },
  { name: "Maharashtra", query_name: "Maharashtra", type: "state", aliases: ["maharashtra"] },
  { name: "Manipur", query_name: "Manipur", type: "state", aliases: ["manipur"] },
  { name: "Meghalaya", query_name: "Meghalaya", type: "state", aliases: ["meghalaya"] },
  { name: "Mizoram", query_name: "Mizoram", type: "state", aliases: ["mizoram"] },
  { name: "Nagaland", query_name: "Nagaland", type: "state", aliases: ["nagaland"] },
  { name: "Odisha", query_name: "Odisha", type: "state", aliases: ["odisha"] },
  { name: "Punjab", query_name: "Punjab", type: "state", aliases: ["punjab"] },
  { name: "Rajasthan", query_name: "Rajasthan", type: "state", aliases: ["rajasthan"] },
  { name: "Sikkim", query_name: "Sikkim", type: "state", aliases: ["sikkim"] },
  { name: "Tamil Nadu", query_name: "Tamil Nadu", type: "state", aliases: ["tamil nadu"] },
  { name: "Telangana", query_name: "Telangana", type: "state", aliases: ["telangana"] },
  { name: "Tripura", query_name: "Tripura", type: "state", aliases: ["tripura"] },
  { name: "Uttar Pradesh", query_name: "Uttar Pradesh", type: "state", aliases: ["uttar pradesh"] },
  { name: "Uttarakhand", query_name: "Uttarakhand", type: "state", aliases: ["uttarakhand"] },
  { name: "West Bengal", query_name: "West Bengal", type: "state", aliases: ["west bengal"] },
  {
    name: "Andaman and Nicobar Islands",
    query_name: "Andaman and Nicobar Islands",
    type: "ut",
    aliases: ["andaman and nicobar islands", "andaman & nicobar islands", "andaman and nicobar"],
  },
  { name: "Chandigarh", query_name: "Chandigarh", type: "ut", aliases: ["chandigarh"] },
  {
    name: "Dadra and Nagar Haveli and Daman and Diu",
    query_name: "The Dadra And Nagar Haveli And Daman And Diu",
    type: "ut",
    aliases: [
      "dadra and nagar haveli and daman and diu",
      "the dadra and nagar haveli and daman and diu",
      "dadra & nagar haveli and daman & diu",
    ],
  },
  { name: "Delhi (NCT)", query_name: "Delhi", type: "ut", aliases: ["delhi", "delhi (nct)", "nct of delhi", "new delhi"] },
  {
    name: "Jammu and Kashmir",
    query_name: "Jammu and Kashmir",
    type: "ut",
    aliases: ["jammu and kashmir", "jammu & kashmir"],
  },
  { name: "Ladakh", query_name: "Ladakh", type: "ut", aliases: ["ladakh"] },
  { name: "Lakshadweep", query_name: "Lakshadweep", type: "ut", aliases: ["lakshadweep"] },
  { name: "Puducherry", query_name: "Puducherry", type: "ut", aliases: ["puducherry", "pondicherry"] },
];

export interface SchemeCatalogMeta {
  total: number;
  central_count: number;
  states: { name: string; count: number }[];
  regions: {
    name: string;
    query_name: string;
    type: "state" | "ut";
    regional_count: number;
    central_count: number;
    total_available: number;
  }[];
  ministries: { name: string; count: number }[];
  eligibility_groups: { id: string; label: string; count: number }[];
  categories: { id: string; count: number }[];
  explore_categories: { id: string; label: string; description: string; count: number }[];
  load_error: string | null;
  loaded_at: string;
}

interface SchemeSearchDoc {
  normTitle: string;
  compactTitle: string;
  normBaseTitle: string;
  titleTokenList: string[];
  titleTokens: Set<string>;
  normSlug: string;
  compactSlug: string;
  exactAliases: Set<string>;
  prefixAliases: Set<string>;
  normMinistry: string;
  ministryTokens: Set<string>;
  normState: string;
  stateTokens: Set<string>;
  normCategory: string;
  normGroups: string;
  normDetails: string;
  normBenefits: string;
  normEligibility: string;
  normHowToApply: string;
  normFullDesc: string;
  combinedTokens: Set<string>;
  fullDescTokens: Set<string>;
  usesNspPhrase: boolean;
  usesNspUrl: boolean;
}

interface CatalogState {
  schemes: SchemeRecord[];
  bySlug: Map<string, SchemeRecord>;
  searchDocs: Map<string, SchemeSearchDoc>;
  meta: SchemeCatalogMeta;
  mtimeMs: number;
}

const CP1252_REVERSE = new Map<number, number>([
  [0x20ac, 0x80],
  [0x201a, 0x82],
  [0x0192, 0x83],
  [0x201e, 0x84],
  [0x2026, 0x85],
  [0x2020, 0x86],
  [0x2021, 0x87],
  [0x02c6, 0x88],
  [0x2030, 0x89],
  [0x0160, 0x8a],
  [0x2039, 0x8b],
  [0x0152, 0x8c],
  [0x017d, 0x8e],
  [0x2018, 0x91],
  [0x2019, 0x92],
  [0x201c, 0x93],
  [0x201d, 0x94],
  [0x2022, 0x95],
  [0x2013, 0x96],
  [0x2014, 0x97],
  [0x02dc, 0x98],
  [0x2122, 0x99],
  [0x0161, 0x9a],
  [0x203a, 0x9b],
  [0x0153, 0x9c],
  [0x017e, 0x9e],
  [0x0178, 0x9f],
]);

function charToCp1252Byte(code: number): number | null {
  if (code >= 0x00 && code <= 0xff) return code;
  return CP1252_REVERSE.get(code) ?? null;
}

/**
 * Safely repairs common UTF-8-read-as-Windows-1252 mojibake sequences (e.g. â‚¹ -> ₹)
 * in memory without modifying schemes.json on disk.
 */
function fixEncoding(input: string | undefined | null): string {
  if (!input || typeof input !== "string") return "";
  let s = input.replace(/ï»¿/g, "").replace(/\uFEFF/g, "");
  // Quick check: skip byte decoding if no classic mojibake lead chars exist
  if (/[âÃÂï]/.test(s)) {
    const out: string[] = [];
    let i = 0;
    while (i < s.length) {
      const code = s.charCodeAt(i);
      const b0 = charToCp1252Byte(code);
      if (b0 !== null && b0 >= 0xc2 && b0 <= 0xf4) {
        const needed = b0 < 0xe0 ? 2 : b0 < 0xf0 ? 3 : 4;
        if (i + needed <= s.length) {
          const bytes: number[] = [b0];
          let valid = true;
          for (let j = 1; j < needed; j++) {
            const bj = charToCp1252Byte(s.charCodeAt(i + j));
            if (bj === null || bj < 0x80 || bj > 0xbf) {
              valid = false;
              break;
            }
            bytes.push(bj);
          }
          if (valid) {
            const decoded = Buffer.from(bytes).toString("utf8");
            if (!decoded.includes("\uFFFD")) {
              out.push(decoded);
              i += needed;
              continue;
            }
          }
        }
      }
      out.push(s[i]);
      i += 1;
    }
    s = out.join("");
  }
  // Clean truncated UTF-8 sequences where a scraper stripped a trailing control/continuation byte
  s = s
    .replace(/ï¬/g, "fi")
    .replace(/â€•/g, " — ")
    .replace(/â€(?![\u0080-\u00bf])/g, "”")
    .replace(/â—/g, "•")
    .replace(/Â(?=[“”‘’])/g, " ");
  return s
    .replace(/\u200b/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function truncateText(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.65 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

const SPELLING_MAP: Record<string, string> = {
  awaas: "awas",
  yojna: "yojana",
  yoiana: "yojana",
  yojona: "yojana",
  aadhar: "aadhaar",
  kissan: "kisan",
  sanman: "samman",
  matrik: "matric",
  maitrik: "matric",
  scolarship: "scholarship",
  scholership: "scholarship",
  krushi: "krishi",
  ujwala: "ujjwala",
  ayushmaan: "ayushman",
  grameen: "gramin",
  gareeb: "garib",
  vikaas: "vikas",
  pention: "pension",
  bharosha: "bharosa",
  mohila: "mahila",
  chatravriti: "chhatravriti",
  chhatravritti: "chhatravriti",
  chhaatravrtti: "chhatravriti",
  chattervriti: "chhatravriti",
  ambedakar: "ambedkar",
};

const COMPOUND_SPLITS: Record<string, string[]> = {
  pradhanmantri: ["pradhan", "mantri"],
  mukhyamantri: ["mukhya", "mantri"],
  pmkisan: ["pm", "kisan"],
  pmayg: ["pmay", "g"],
  pmayu: ["pmay", "u"],
  pmjay: ["pmjay"],
};

const ACRONYM_STOP_WORDS = new Set([
  "of", "for", "the", "and", "to", "in", "on", "a", "an", "by", "with", "at", "from", "as",
]);

const BASE_TITLE_SUFFIXES = new Set([
  "urban", "gramin", "rural", "degree", "diploma", "uttarakhand", "assam", "sikkim",
]);

function normalizeText(input: string | undefined | null): string {
  if (!input || typeof input !== "string") return "";
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200b-\u200d\uFEFF]/g, "")
    .replace(/[’‘'"]/g, "")
    .replace(/[-_/.,:;()[\]{}!?&+|\\—–•·₹]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalizeToken(tok: string): string {
  return SPELLING_MAP[tok] || tok;
}

function normalizeTokens(input: string | undefined | null): string[] {
  const norm = normalizeText(input);
  if (!norm) return [];
  const out: string[] = [];
  for (const rawTok of norm.split(" ")) {
    if (!rawTok) continue;
    const split = COMPOUND_SPLITS[rawTok];
    if (split) {
      for (const s of split) out.push(canonicalizeToken(s));
    } else {
      out.push(canonicalizeToken(rawTok));
    }
  }
  return out;
}

function normalizeForMatch(input: string | undefined | null): string {
  return normalizeTokens(input).join(" ");
}

function toCompact(normStr: string): string {
  return normStr.replace(/\s+/g, "");
}

function containsWholePhrase(hayNorm: string, phraseNorm: string): boolean {
  if (!hayNorm || !phraseNorm) return false;
  return ` ${hayNorm} `.includes(` ${phraseNorm} `);
}

function extractParentheticalAliases(rawTitle: string): string[] {
  const aliases: string[] = [];
  const matches = rawTitle.match(/\(([^)]{2,30})\)/g) || [];
  for (const m of matches) {
    const inner = m.slice(1, -1).trim();
    const norm = normalizeForMatch(inner);
    if (norm && norm.length >= 2) {
      aliases.push(norm);
    }
  }
  return aliases;
}

function computeBaseTitle(normTitle: string): string {
  const toks = normTitle.split(" ").filter(Boolean);
  if (toks.length >= 3 && BASE_TITLE_SUFFIXES.has(toks[toks.length - 1])) {
    return toks.slice(0, -1).join(" ");
  }
  return normTitle;
}

function computeAcronym(normPhrase: string): string {
  const words = normPhrase.split(" ").filter((w) => w && !ACRONYM_STOP_WORDS.has(w));
  if (words.length < 2 || words.length > 8) return "";
  return words.map((w) => w[0]).join("");
}

function countPhraseOccurrences(hayNorm: string, phraseNorm: string): number {
  if (!hayNorm || !phraseNorm) return 0;
  const padded = ` ${hayNorm} `;
  const needle = ` ${phraseNorm} `;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = padded.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length - 1;
  }
  return count;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isMinistryLabel(label: string): boolean {
  return /\b(ministry|department|niti aayog|comptroller|auditor general|authority|commission|board|council)\b/i.test(
    label
  );
}

function parseScaledAmount(numStr: string, unitRaw?: string): number | null {
  const num = Number(numStr.replace(/,/g, ""));
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (unitRaw || "").toLowerCase();
  if (unit.startsWith("crore")) return num * 10_000_000;
  if (unit.startsWith("lakh") || unit.startsWith("lac")) return num * 100_000;
  if (unit.startsWith("thousand")) return num * 1_000;
  return num;
}

function formatInrCompact(val: number): string {
  if (val >= 10_000_000) {
    const cr = val / 10_000_000;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/\.?0+$/, "")} crore`;
  }
  if (val >= 100_000) {
    const lk = val / 100_000;
    return `₹${Number.isInteger(lk) ? lk : lk.toFixed(2).replace(/\.?0+$/, "")} lakh`;
  }
  return `₹${Math.round(val).toLocaleString("en-IN")}`;
}

function detectBenefitFrequency(text: string): BenefitInfo["frequency"] {
  if (/\b(per\s*month|p\.?\s*m\.?|monthly|\/\s*mo(?:nth)?)\b/i.test(text)) return "monthly";
  if (/\b(per\s*(?:year|annum)|p\.?\s*a\.?|annually|annual\s*assistance|\/\s*(?:yr|year))\b/i.test(text)) return "annual";
  if (/\b(per\s*semester|semester)\b/i.test(text)) return "per_semester";
  if (/\b(one[\s-]*time|lump[\s-]*sum)\b/i.test(text)) return "one_time";
  return "unspecified";
}

function frequencySuffix(freq: BenefitInfo["frequency"]): string {
  if (freq === "monthly") return "/month";
  if (freq === "annual") return "/year";
  if (freq === "per_semester") return "/semester";
  if (freq === "one_time") return " (one-time)";
  return "";
}

export function extractBenefitInfo(benefits: string, name: string): BenefitInfo {
  const text = String(benefits || name || "").replace(/\s+/g, " ").trim();
  if (!text) {
    return {
      display: "View official benefit details",
      type: "unspecified",
      is_range: false,
      is_multi_tier: false,
    };
  }

  // Strict word boundary before Rs/INR and at least one leading digit — eliminates "farmers," -> "rs,"
  const inrRegex = /(?:₹|\bRs\.?|\bINR)\s*(\d[\d,]*(?:\.\d+)?)\s*(crores?|lakhs?|lacs?|thousands?)?/gi;
  const matches: { amount: number; raw: string; index: number; end: number; context: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = inrRegex.exec(text)) !== null) {
    const val = parseScaledAmount(m[1], m[2]);
    if (val === null || val < 10) continue;
    const before = text.slice(Math.max(0, m.index - 65), m.index).toLowerCase();
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 55).toLowerCase();
    // Skip amounts that clearly represent application fees, deposits, citizen contributions, income ceilings, or macro scheme budgets
    const isIncomeLimit =
      /\b(?:annual|family|household|parental|gross|net)?\s*income\s*(?:is|of|limit|ceiling|less|below|not\s+exceed\w*|up\s*to|upto|should\s+not|must\s+not|doesn'?t\s+exceed|<=|<|from|between)?\s*(?:of\s+)?(?:up\s*to\s+|upto\s+|below\s+|less\s+than\s+|from\s+|between\s+)?$/.test(
        before
      ) ||
      /\b(?:annual|family|household|income)\b[^.;:]{0,36}\b(?:up\s*to|upto|below|less\s+than|not\s+exceed\w*|limit\s+of|ceiling\s+of|from\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s*(?:lakhs?|lacs?)?\s+to|between\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s*(?:lakhs?|lacs?)?\s+and)\s*$/.test(
        before
      ) ||
      /^\s*(?:\/-\s*)?(?:income\s+limit|annual\s+income|family\s+income|household\s+income)\b/.test(after);
    const isFeeDepositOrContribution =
      /\b(?:application\s+fee|registration\s+fee|exam\s+fee|processing\s+fee|security\s+deposit|earnest\s+money|minimum\s+balance|minimum\s+deposit|fine\s+of|penalty\s+of|stamp\s+duty)\b[^.;:]{0,18}$/.test(
        before
      ) ||
      /\b(?:monthly|beneficiary|citizen|applicant|member|employee|worker|subscriber)\s+contribution\s+(?:of|is)?\s*$/.test(
        before
      ) ||
      /^\s*(?:\/-\s*)?(?:application\s+fee|registration\s+fee|security\s+deposit|by\s+the\s+beneficiary)\b/.test(after) ||
      /\bcontribution\s+of\s*$/.test(before) && /\bby\s+the\s+beneficiary\b/.test(text.slice(m.index, m.index + 70).toLowerCase());
    const isMacroBudget =
      val >= 100_000_0000 &&
      /\b(?:corpus|outlay|budget|allocation|fund\s+size|total\s+cost\s+of\s+the\s+scheme|mission\s+cost)\b/.test(
        `${before} ${after}`
      );
    if (isIncomeLimit || isFeeDepositOrContribution || isMacroBudget) continue;
    matches.push({
      amount: val,
      raw: m[0].replace(/\s+/g, " ").trim(),
      index: m.index,
      end: m.index + m[0].length,
      context: text.slice(Math.max(0, m.index - 25), Math.min(text.length, m.index + m[0].length + 40)),
    });
  }

  if (matches.length > 0) {
    const sampleWindow = text.slice(0, Math.min(text.length, 450));
    const hasMonthly = /\b(per\s*month|p\.?\s*m\.?|monthly|\/\s*mo(?:nth)?)\b/i.test(sampleWindow);
    const hasAnnual = /\b(per\s*(?:year|annum)|p\.?\s*a\.?|annually|annual\s*assistance|\/\s*(?:yr|year))\b/i.test(sampleWindow);
    const freq = hasMonthly && hasAnnual ? "unspecified" : detectBenefitFrequency(sampleWindow);
    const suffix = frequencySuffix(freq);
    const uniqueAmounts = Array.from(new Set(matches.map((x) => x.amount))).sort((a, b) => a - b);

    // Filter out tiny outlier sub-charges only if there are much larger primary amounts (>= 50x)
    const primaryAmounts =
      uniqueAmounts.length >= 2 && uniqueAmounts[uniqueAmounts.length - 1] >= 1000
        ? uniqueAmounts.filter((a) => a >= 100)
        : uniqueAmounts;

    // For range/multi-tier displays, avoid stamping "/month" or "/year" onto an amount >= 100 crore (likely macro corpus mixed with grant)
    const cleanPrimary =
      primaryAmounts.length >= 2 && primaryAmounts[primaryAmounts.length - 1] >= 100_000_0000 && primaryAmounts[0] < 1_000_000
        ? primaryAmounts.filter((a) => a < 100_000_0000)
        : primaryAmounts;

    if (cleanPrimary.length >= 3) {
      const min = cleanPrimary[0];
      const max = cleanPrimary[cleanPrimary.length - 1];
      const rangeSuffix = freq === "monthly" && max > 50_000 ? "" : suffix;
      return {
        display:
          min === max
            ? `${formatInrCompact(min)}${rangeSuffix}`
            : `Varies (${formatInrCompact(min)}–${formatInrCompact(max)}${rangeSuffix})`,
        type: "multi_tier",
        frequency: rangeSuffix ? freq : "unspecified",
        min_amount: min,
        max_amount: max,
        currency: "INR",
        is_range: min !== max,
        is_multi_tier: true,
        raw_excerpt: matches[0].context,
      };
    }

    if (cleanPrimary.length === 2 && cleanPrimary[0] !== cleanPrimary[1]) {
      const min = cleanPrimary[0];
      const max = cleanPrimary[1];
      const rangeSuffix = freq === "monthly" && max > 50_000 ? "" : suffix;
      return {
        display: `${formatInrCompact(min)}–${formatInrCompact(max)}${rangeSuffix}`,
        type: "range",
        frequency: rangeSuffix ? freq : "unspecified",
        min_amount: min,
        max_amount: max,
        currency: "INR",
        is_range: true,
        is_multi_tier: false,
        raw_excerpt: matches[0].context,
      };
    }

    const single = cleanPrimary[0] ?? matches[0].amount;
    return {
      display: `${formatInrCompact(single)}${suffix}`,
      type: "cash",
      frequency: freq,
      min_amount: single,
      max_amount: single,
      currency: "INR",
      is_range: false,
      is_multi_tier: false,
      raw_excerpt: matches[0].context,
    };
  }

  // Foreign currency support (e.g. "$12,000 CAD")
  const fxMatch = /(\$|US\$|CAD\$?|USD|EUR|GBP|€|£)\s*(\d[\d,]*(?:\.\d+)?)\s*(CAD|USD|EUR|GBP)?/i.exec(text);
  if (fxMatch) {
    const val = Number(fxMatch[2].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) {
      const sym = fxMatch[1].trim();
      const code = (fxMatch[3] || "").toUpperCase();
      const display = `${sym}${Math.round(val).toLocaleString("en-US")}${code && !sym.toUpperCase().includes(code) ? ` ${code}` : ""}`;
      return {
        display,
        type: "foreign_currency",
        min_amount: val,
        max_amount: val,
        currency: code || sym,
        is_range: false,
        is_multi_tier: false,
        raw_excerpt: fxMatch[0],
      };
    }
  }

  const pctMatch = /\b(\d{1,3}(?:\.\d+)?)\s*%\s*(subsidy|grant|assistance|concession|interest\s*subvention|scholarship|discount|reimbursement)?/i.exec(
    text
  );
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    if (Number.isFinite(pct) && pct > 0 && pct <= 100) {
      return {
        display: pctMatch[0].replace(/\s+/g, " ").trim(),
        type: "percentage",
        min_amount: pct,
        max_amount: pct,
        is_range: false,
        is_multi_tier: false,
        raw_excerpt: pctMatch[0],
      };
    }
  }

  if (/scholarship|fellowship|stipend/i.test(text)) {
    return { display: "Scholarship / stipend", type: "non_monetary", is_range: false, is_multi_tier: false };
  }
  if (/pension/i.test(text)) {
    return { display: "Pension support", type: "non_monetary", is_range: false, is_multi_tier: false };
  }
  if (/loan|credit/i.test(text)) {
    return { display: "Loan / credit support", type: "non_monetary", is_range: false, is_multi_tier: false };
  }
  if (/insurance|cashless|treatment|medical/i.test(text)) {
    return { display: "Healthcare / insurance", type: "non_monetary", is_range: false, is_multi_tier: false };
  }
  if (/training|skill/i.test(text)) {
    return { display: "Training & skill support", type: "non_monetary", is_range: false, is_multi_tier: false };
  }
  if (/subsidy|grant|financial assistance/i.test(text)) {
    return { display: "Financial assistance", type: "non_monetary", is_range: false, is_multi_tier: false };
  }
  return {
    display: "View official benefit details",
    type: "unspecified",
    is_range: false,
    is_multi_tier: false,
  };
}

export function extractBenefitAmount(benefits: string, name: string): string {
  return extractBenefitInfo(benefits, name).display;
}

export function classifySchemeLink(opts: {
  source_url?: string;
  apply_url?: string;
  how_to_apply_full?: string;
  application_status?: "open" | "closed" | "unknown";
}): SchemeLinkInfo {
  if (opts.application_status === "closed") {
    const url = isSafeHttpUrl(opts.apply_url || "") ? (opts.apply_url as string) : (isSafeHttpUrl(opts.source_url || "") ? (opts.source_url as string) : "");
    return {
      link_type: "closed",
      url,
      is_direct_apply: false,
      label_en: "Applications currently closed",
      label_hi: "आवेदन वर्तमान में बंद हैं",
      label_bn: "আবেদন বর্তমানে বন্ধ রয়েছে",
    };
  }
  const candidate = (opts.apply_url || opts.source_url || "").trim();
  const applyText = (opts.how_to_apply_full || "").toLowerCase();
  const looksOfflineOnly =
    /\b(offline\s+only|submit\s+physically|in\s+person\s+at)\b/.test(applyText) &&
    !/\b(online|portal|apply\s+at\s+https?|www\.)\b/.test(applyText);

  if (!candidate || !isSafeHttpUrl(candidate)) {
    return {
      link_type: looksOfflineOnly ? "offline" : "unavailable",
      url: "",
      is_direct_apply: false,
      label_en: looksOfflineOnly ? "Offline application (visit local office)" : "Official link unavailable",
      label_hi: looksOfflineOnly ? "ऑफ़लाइन आवेदन (स्थानीय कार्यालय जाएँ)" : "आधिकारिक लिंक उपलब्ध नहीं",
      label_bn: looksOfflineOnly ? "অফলাইন আবেদন (স্থানীয় অফিসে যান)" : "সরকারি লিঙ্ক উপলব্ধ নয়",
    };
  }

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const isMyScheme = host === "myscheme.gov.in" || host === "www.myscheme.gov.in";
    if (isMyScheme) {
      return {
        link_type: "scheme_info_page",
        url: candidate,
        is_direct_apply: false,
        label_en: "View on myScheme",
        label_hi: "myScheme पर देखें",
        label_bn: "myScheme-এ দেখুন",
      };
    }
    const isGovHost = /\.(gov|nic)\.in$/i.test(host);
    const isPortalPath = /\/(apply|portal|register|application|login|nsp|dbt|scholarships)/i.test(parsed.pathname) || /apply|portal/i.test(host);
    if (isGovHost && isPortalPath) {
      return {
        link_type: "direct_portal",
        url: candidate,
        is_direct_apply: true,
        label_en: "Apply on Official Portal",
        label_hi: "आधिकारिक पोर्टल पर आवेदन करें",
        label_bn: "সরকারি পোর্টালে আবেদন করুন",
      };
    }
    return {
      link_type: "official_website",
      url: candidate,
      is_direct_apply: false,
      label_en: "Visit Official Website",
      label_hi: "आधिकारिक वेबसाइट देखें",
      label_bn: "সরকারি ওয়েবসাইট দেখুন",
    };
  } catch {
    return {
      link_type: "unavailable",
      url: "",
      is_direct_apply: false,
      label_en: "Official link unavailable",
      label_hi: "आधिकारिक लिंक उपलब्ध नहीं",
      label_bn: "সরকারি লিঙ্ক উপলব্ধ নয়",
    };
  }
}

const DISTRICT_FALSE_POSITIVES = new Set([
  "any", "all", "every", "the", "a", "an", "your", "their", "respective", "concerned",
  "home", "same", "other", "state", "border", "mining", "affected", "aspirational",
  "backward", "tribal", "rural", "urban", "selected", "identified", "notified",
  "covered", "eligible", "nearby", "neighbouring", "neighboring", "adjacent",
  "certain", "various", "following", "above", "below", "each", "both", "these",
  "those", "such", "one", "two", "three", "four", "five", "six", "seven", "eight",
  "nine", "ten", "iap", "non-iap", "naxal", "left", "wing", "hill", "coastal",
  "programme", "program", "industries", "welfare", "education", "social", "agriculture",
  "health", "labour", "labor", "development", "revenue", "police", "collector",
  "magistrate", "officer", "office", "centre", "center", "level", "committee",
  "board", "portal", "administration", "authority", "hospital", "court", "hq",
  "headquarter", "headquarters", "head", "nodal", "employment", "exchange", "court",
]);

/**
 * Conservatively extracts explicit applicant-district eligibility restrictions.
 * Never flags office locations ("District Industries Centre", "District Officer")
 * or universal phrases ("any district of the state").
 */
export function extractDistrictRestriction(eligText: string): string[] {
  if (!eligText || !/\bdistrict/i.test(eligText)) return [];
  const found = new Set<string>();
  const patterns = [
    /\b(?:only\s+for\s+(?:the\s+)?residents?\s+of|restricted\s+to|limited\s+to|permanent\s+residents?\s+of|applicable\s+only\s+in|applicable\s+only\s+to)\s+(?:the\s+)?([A-Za-z]+(?:\s+[A-Za-z]+)?)\s+district\b/gi,
    /\b(?:residing|living|domiciled)\s+in\s+(?:the\s+)?([A-Za-z]+(?:\s+[A-Za-z]+)?)\s+district\b/gi,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(eligText)) !== null) {
      const candidate = m[1].trim();
      const lower = candidate.toLowerCase();
      if (lower.length < 3 || DISTRICT_FALSE_POSITIVES.has(lower)) continue;
      if (!candidate.split(/\s+/).every((tok) => /^[A-Z][a-z]+$/.test(tok))) continue;
      if (lower.split(/\s+/).every((tok) => DISTRICT_FALSE_POSITIVES.has(tok))) continue;
      found.add(candidate);
    }
  }
  return Array.from(found);
}

function inferCategory(name: string, ministry: string, details: string): string {
  const primary = `${name} ${ministry}`.toLowerCase();
  const secondary = details.slice(0, 600).toLowerCase();
  const hay = `${primary} ${secondary}`;

  if (/\b(agricultur|farmer|kisan|crop|harvest|seed|fertilizer|irrigation|horticultur|dairy|fisheri|livestock|animal husbandry|poultry|soil|beekeeping|apicultur|sericultur)\b/.test(primary)) {
    return "agriculture";
  }
  if (/\b(scholarship|fellowship|student|education|school|college|university|phd|research|aicte|ugc|hostel|tuition|vidya|shiksha|academic|study|coaching|matric)\b/.test(primary)) {
    return "education";
  }
  if (/\b(housing|awas|house|shelter|home loan|urban affairs|slum|construction of house|building assistance)\b/.test(primary)) {
    return "housing";
  }
  if (/\b(health|hospital|medical|ayushman|maternity|clinic|disease|treatment|immunization|nutrition|mental health|medicine|doctor|ambulance|patient)\b/.test(primary)) {
    return "health";
  }
  if (/\b(pension|old age|widow pension|retirement|vridha|vriddha|superannuation)\b/.test(primary)) {
    return "pension";
  }
  if (/\b(solar|renewable|energy|lpg|ujjwala|biogas|electricity|led|ev |electric vehicle|fuel|power subsidy)\b/.test(primary)) {
    return "energy";
  }
  if (/\b(msme|enterprise|entrepreneur|startup|business|loan|credit|mudra|subsidy on|industry|industrial|handloom|weaver|handicraft|artisan|textile|commerce|export|self[- ]employ|vendor|shop|capital investment|cluster)\b/.test(primary)) {
    return "business";
  }

  // Secondary pass over details excerpt
  if (/\b(farmer|crop|agriculture|kisan|fisheries|dairy|irrigation)\b/.test(hay)) return "agriculture";
  if (/\b(scholarship|fellowship|student|school|college|education)\b/.test(hay)) return "education";
  if (/\b(housing|awas|pucca house|shelter)\b/.test(hay)) return "housing";
  if (/\b(hospital|medical|health care|healthcare|disease|maternity|treatment)\b/.test(hay)) return "health";
  if (/\b(pension|old age|senior citizen)\b/.test(hay)) return "pension";
  if (/\b(solar|renewable energy|biogas|lpg|cooking gas)\b/.test(hay)) return "energy";
  if (/\b(msme|entrepreneur|enterprise|startup|artisan|weaver|loan|self-employment)\b/.test(hay)) return "business";

  return "social_welfare";
}

function inferEligibilityGroups(raw: {
  name: string;
  eligibility: string;
  details: string;
  ministry: string;
}): string[] {
  const groups = new Set<string>();
  const eligText = `${raw.name} ${raw.eligibility}`.toLowerCase();
  const fullText = `${eligText} ${raw.ministry.toLowerCase()} ${raw.details.slice(0, 500).toLowerCase()}`;

  if (/\b(woman|women|female|girl|girls|daughter|widow|pregnant|lactating|mother|maternity|mahila|balika|kanya|single woman)\b/.test(eligText)) {
    groups.add("women");
  }
  if (/\b(student|students|scholarship|fellowship|pre-?matric|post-?matric|school|college|university|undergraduate|postgraduate|phd|m\.?sc|b\.?tech|pupil|academic)\b/.test(fullText)) {
    groups.add("student");
  }
  if (/\b(farmer|farmers|kisan|agricultur|cultivator|landholder|fisherman|fishermen|dairy farmer|horticultur|crop)\b/.test(fullText)) {
    groups.add("farmer");
  }
  if (/\b(bpl|below poverty|poverty line|antyodaya|ews|economically weaker|low[- ]income|ration card|priority household|annual (?:family |household )?income)\b/.test(eligText)) {
    groups.add("bpl_low_income");
  }
  if (/\b(scheduled caste|scheduled tribe|sc\/st|\bsc\b|\bst\b|\bobc\b|backward class|minority|minorities|tribal|adivasi|sebc|vjnt|nt\/dnt|ebc)\b/.test(eligText)) {
    groups.add("sc_st_obc");
  }
  if (/\b(senior citizen|old age|elderly|aged 60|above 60|60 years|65 years|70 years|pensioner)\b/.test(eligText)) {
    groups.add("senior_citizen");
  }
  if (/\b(differently[- ]abled|disabled|disability|disabilities|divyang|pwd|handicap|locomotor|visually impaired|hearing impaired|benchmark disability)\b/.test(eligText)) {
    groups.add("disability");
  }
  if (/\b(youth|unemployed|job seeker|internship|apprentice|skill training|educated unemployed|young)\b/.test(fullText)) {
    groups.add("youth_unemployed");
  }
  if (/\b(entrepreneur|msme|micro enterprise|small enterprise|startup|artisan|weaver|handicraft|handloom|vendor|self[- ]employ|cooperative societ|shg|self help group)\b/.test(fullText)) {
    groups.add("entrepreneur_msme");
  }

  return Array.from(groups);
}

function inferDocumentsRequired(docsText: string): string[] {
  const lower = docsText.toLowerCase();
  const ids: string[] = [];
  if (/\b(aadhaar|aadhar|uid)\b/.test(lower)) ids.push("aadhaar");
  if (/\bpan\s*card|\bpermanent account number|\bpan\b/.test(lower)) ids.push("pan");
  if (/\b(bank|passbook|cancelled cheque|ifsc|account details)\b/.test(lower)) ids.push("bank_passbook");
  if (/\bincome\s*cert|income\s*proof/.test(lower)) ids.push("income_cert");
  if (/\b(ration\s*card|bpl\s*card|antyodaya)\b/.test(lower)) ids.push("ration_card");
  if (/\b(land|khasra|khata|patta|ror|jamabandi|7\/12|cultivable)\b/.test(lower)) ids.push("land_record");
  if (/\b(birth\s*cert|age\s*proof|date\s*of\s*birth)\b/.test(lower)) ids.push("birth_cert");
  if (/\b(domicile|residence\s*cert|resident|address\s*proof|nativity)\b/.test(lower)) ids.push("residence_cert");
  if (/\b(udyam|udyoga?\s*aadhar|msme|business\s*plan|project\s*proposal|gst|registration\s*cert|shop\s*act)\b/.test(lower)) {
    ids.push("business_proof");
  }
  if (ids.length === 0) ids.push("other");
  return ids;
}

function parseApplicationSteps(howToApply: string): string[] {
  if (!howToApply) return [];
  // Normalize mode prefix like "OnlineStep 01:" or "OfflineStep 1:"
  const normalized = howToApply
    .replace(/^(Online|Offline|Online\s*&\s*Offline|Both)(?=Step\s*\d)/i, "$1\n")
    .replace(/(?<!^)(?=\bStep\s*0?\d+\s*[:.\-])/gi, "\n");

  const parts = normalized
    .split(/\n+/)
    .map((line) => line.replace(/^Step\s*0?\d+\s*[:.\-]\s*/i, "").trim())
    .filter((line) => line.length > 0);

  if (parts.length > 1) return parts;

  // Fallback: split cleanly into readable sentences/paragraphs when long
  if (howToApply.length > 420) {
    const sentences = howToApply
      .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 1) {
      const grouped: string[] = [];
      let buf = "";
      for (const sen of sentences) {
        if (buf && buf.length + sen.length > 320) {
          grouped.push(buf);
          buf = sen;
        } else {
          buf = buf ? `${buf} ${sen}` : sen;
        }
      }
      if (buf) grouped.push(buf);
      return grouped;
    }
  }
  return [howToApply];
}

function parseIndianRupeeCap(text: string): { cap: number; strict: boolean; evidence: string } | null {
  // Split into sentence-like clauses so benefit amounts ("grant of ₹50,000") are never confused with income caps
  const clauses = text.split(/(?<=[.;\n])\s+|(?<=[a-z0-9)])(?=[A-Z][a-z])/).filter(Boolean);
  for (const clause of clauses) {
    if (!/\b(income|earning|earnings|salary|emoluments|turn\s*over|turnover)\b/i.test(clause)) continue;
    // Skip pure benefit/grant statements unless they explicitly limit income
    if (/\b(scholarship of|grant of|assistance of|benefit of|stipend of|subsidy of|pension of)\b/i.test(clause) && !/\bincome\b/i.test(clause)) {
      continue;
    }
    const m =
      /(?:annual|family|household|parental|parents?'?|combined|total|gross|monthly)?\s*(?:family\s+|household\s+|parental\s+|annual\s+)?income[^.;\n]{0,70}?(not\s+exceed(?:ing)?|up\s*to|upto|below|less\s*than(?:\s+or\s+equal\s+to)?|within|maximum\s+(?:of)?|does\s+not\s+exceed|should\s+not\s+exceed|at\s+most|<=|<)\s*(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d+)?)\s*(lakh|lakhs|lac|lacs|crore|crores|thousand)?/i.exec(
        clause
      );
    if (!m) continue;
    const rawOp = m[1].toLowerCase().replace(/\s+/g, " ");
    const strict = (rawOp === "below" || rawOp === "less than" || rawOp === "<") && !rawOp.includes("equal");
    const num = Number(m[2].replace(/,/g, ""));
    if (!Number.isFinite(num) || num <= 0) continue;
    const unit = (m[3] || "").toLowerCase();
    let cap = num;
    if (unit.startsWith("lakh") || unit.startsWith("lac")) cap = Math.round(num * 100000);
    else if (unit.startsWith("crore")) cap = Math.round(num * 10000000);
    else if (unit === "thousand") cap = Math.round(num * 1000);
    else cap = Math.round(num);
    if (/\bmonthly\b/i.test(m[0]) && cap < 200000) {
      cap = cap * 12;
    }
    if (cap < 500) continue;
    return { cap, strict, evidence: m[0].trim().slice(0, 180) };
  }
  return null;
}

const NON_APPLICANT_AGE_CONTEXT =
  /\b(in\s+existence|of\s+existence|existing\s+for|existed\s+for|established\s+(?:for|at\s+least|minimum)|operating\s+(?:for|history|since)|functioning\s+(?:for|since)|registered\s+(?:for|as|at\s+least)|standing\s+of|residual\s+service|remaining\s+service|years?\s+(?:of\s+)?(?:work\s+|teaching\s+|research\s+|professional\s+|relevant\s+|industry\s+|prior\s+|field\s+)?experience|experience\s+(?:of|for)\s+(?:at\s+least|minimum|more\s+than|\d)|course\s+duration|duration\s+of|loan\s+tenure|repayment\s+period|lock[- ]in\s+period|renewal\s+period|resided\s+(?:in|within)|residen(?:t|ce|cy)\s+(?:of|in|for)[^.]{0,60}?(?:at\s+least|minimum|more\s+than|\d)|living\s+in[^.]{0,40}?(?:at\s+least|minimum|\d)|domicil(?:e|ed)[^.]{0,40}?(?:at\s+least|minimum|\d)|age\s+of\s+the\s+(?:applicant\s+)?(?:university|institution|institute|college|school|organization|organisation|company|startup|entity|msme|ngo|society|enterprise|unit|firm)|(?:university|institution|institute|college|school|organization|organisation|company|startup|entity|msme|ngo|society|enterprise|unit|firm)[^.]{0,45}?(?:at\s+least|minimum|below|under|more\s+than|completed)\s+\d{1,2}\s*years?|(?:completed|minimum\s+of|at\s+least)\s+\d{1,2}\s*years?\s+(?:of\s+)?(?:service|operation|existence|registration|schooling|study|degree|experience|continuous|stay|residence))\b/i;

const DEPENDENT_AGE_CONTEXT =
  /\b(girl\s+child|daughter|son|child|children|ward|spouse|wife|husband|dependent|infant|newborn|parent|mother|father)\b/i;

function splitEligibilityClauses(text: string): string[] {
  if (!text) return [];
  return text
    .replace(/(?<=[a-z0-9)\]])\.(?=[A-Z])/g, ".\n")
    .replace(/(?<=[a-z0-9).])\s*(?=\([a-zivx0-9]{1,3}\)|\d{1,2}\.\s+[A-Z])/g, "\n")
    .replace(/(?<=[.;])\s+/g, "\n")
    .replace(/(?<=[a-z0-9)])(?=(?:The\s+age\s+of|The\s+applicant|Applicant|Candidate|Beneficiary|Students?|Citizens?|Individual|Age)\b)/g, "\n")
    .split(/\n+/)
    .map((c) => c.trim())
    .filter((c) => c.length >= 4);
}

/**
 * Context-aware applicant age extractor (fixes BUG-03).
 * Distinguishes applicant age from institution existence, work experience,
 * course duration, residency duration, residual service, and child/dependent age.
 */
export function extractApplicantAgeRules(eligText: string): {
  rules: EligibilityRule[];
  unresolvedAgeNotes: string[];
} {
  const rules: EligibilityRule[] = [];
  const unresolvedAgeNotes: string[] = [];
  if (!eligText || !eligText.trim()) return { rules, unresolvedAgeNotes };

  let hasMin = false;
  let hasMax = false;
  const clauses = splitEligibilityClauses(eligText);

  for (const clause of clauses) {
    if (!/\byears?\b|\byrs?\b|\bage\b/i.test(clause)) continue;

    // 1. Reject non-applicant duration/institution/experience/residency clauses immediately
    if (
      NON_APPLICANT_AGE_CONTEXT.test(clause) ||
      /\bperiod\s+of\s+residence\b/i.test(clause) ||
      /\bfor\s+(?:disabled\s+)?persons?\s+(?:below|under)\s+\d{1,2}\s*years?.*?\b(?:residence|residency|stay|time\s+span)\b/i.test(clause)
    ) {
      if (/\b(?:existence|operating|established|university|institution|institute|college)\b/i.test(clause)) {
        unresolvedAgeNotes.push("Institution operating duration condition requires verification");
      } else if (/\bexperience\b/i.test(clause)) {
        unresolvedAgeNotes.push("Required work/relevant experience duration");
      } else if (/\bresiden|living in|domicil|period\s+of\s+residence/i.test(clause)) {
        unresolvedAgeNotes.push("Residency duration requirement");
      } else if (/\bresidual\s+service|remaining\s+service\b/i.test(clause)) {
        unresolvedAgeNotes.push("Remaining service duration requirement");
      }
      continue;
    }

    // 2. Skip child / dependent / spouse age clauses so they are never applied to the applicant/parent
    if (DEPENDENT_AGE_CONTEXT.test(clause) && !/\b(?:applicant|candidate)\s+(?:must|should|is)\s+(?:be\s+)?(?:aged?|between|above|below|under|at\s+least|at\s+most|up\s+to|\d)/i.test(clause)) {
      unresolvedAgeNotes.push("Child/dependent age condition (not applicant age)");
      continue;
    }

    // Require explicit age cue near the number (avoids arbitrary "N years" matches)
    const hasExplicitAgeCue = /\b(?:age|aged|years?\s+old|of\s+age|between\s+\d{1,2}\s+(?:and|to|-|–)\s+\d{1,2}\s*years?)\b/i.test(clause);
    if (!hasExplicitAgeCue) continue;

    // Skip "N years of <noun>" patterns even if "age" appears elsewhere in the same clause
    const cleaned = clause.replace(/\b\d{1,2}\s*years?\s+(?:of\s+)?(?:experience|service|existence|duration|course|validity|residence|stay|residency|tenure|repayment|membership|registration|operation|standing|study|degree|gap|lock[- ]in|period)\b/gi, "");
    if (!/\b\d{1,2}\b/.test(cleaned)) continue;

    // Range: "between 18 and 35 years" / "aged 18 to 35 years" / "age: 18-35 years"
    const betweenMatch =
      /(?:age(?:\s+limit)?\s*(?:is|of|:|should\s+be|must\s+be)?\s*)?(?:between|aged?|from)\s+(\d{1,2})\s+(?:and|to|-|–)\s+(\d{1,2})\s*(?:years?|yrs?)/i.exec(
        cleaned
      ) ||
      /\bage\s*[:\-]?\s*(\d{1,2})\s*(?:to|-|–)\s*(\d{1,2})\s*(?:years?|yrs?)/i.exec(cleaned);
    if (betweenMatch && !hasMin && !hasMax) {
      const minAge = Number(betweenMatch[1]);
      const maxAge = Number(betweenMatch[2]);
      if (minAge >= 1 && maxAge > minAge && maxAge <= 100) {
        rules.push({
          field: "age",
          label: `Age at least ${minAge} years`,
          op: "gte",
          value: minAge,
          required: true,
          evidence: betweenMatch[0].trim().slice(0, 140),
        });
        rules.push({
          field: "age",
          label: `Age not more than ${maxAge} years`,
          op: "lte",
          value: maxAge,
          required: true,
          evidence: betweenMatch[0].trim().slice(0, 140),
        });
        hasMin = true;
        hasMax = true;
        continue;
      }
    }

    // Minimum age patterns — distinguish strict (above/over/more than) vs inclusive (at least/minimum/not less than/N years or above)
    if (!hasMin) {
      const orAboveMatch =
        /\b(\d{1,2})\s*(?:years?|yrs?)\s+(?:or\s+above|and\s+above|or\s+older|and\s+older|or\s+more)\b/i.exec(
          cleaned
        );
      if (orAboveMatch) {
        const val = Number(orAboveMatch[1]);
        if (val >= 1 && val <= 90) {
          rules.push({
            field: "age",
            label: `Age at least ${val} years`,
            op: "gte",
            value: val,
            required: true,
            evidence: orAboveMatch[0].trim().slice(0, 140),
          });
          hasMin = true;
        }
      }
    }
    if (!hasMin) {
      const minMatch =
        /\b(above|over|more\s+than|greater\s+than|minimum\s+age(?:\s+(?:is|of|:|should\s+be|must\s+be))?|at\s+least|not\s+less\s+than|aged?\s*(?:>=|at\s+least|minimum)?)\s*(\d{1,2})\s*(?:years?|yrs?)(?:\s+(?:old|of\s+age|or\s+above|and\s+above|or\s+older))?/i.exec(
          cleaned
        );
      if (minMatch) {
        const prefix = minMatch[1].toLowerCase().replace(/\s+/g, " ");
        const tail = cleaned.slice(minMatch.index, minMatch.index + minMatch[0].length + 20).toLowerCase();
        // Guard against "up to the age of 70 years" being parsed as a minimum
        const before = cleaned.slice(Math.max(0, minMatch.index - 22), minMatch.index).toLowerCase();
        if (!/\b(up\s*to|upto|below|under|not\s+more|not\s+exceed|maximum|less\s+than|within|max)\b/.test(before)) {
          const val = Number(minMatch[2]);
          const isStrict = (prefix === "above" || prefix === "over" || prefix === "more than" || prefix === "greater than") && !/\bor\s+above|and\s+above|or\s+more|or\s+older/.test(tail);
          if (val >= 1 && val <= 90) {
            rules.push({
              field: "age",
              label: isStrict ? `Age above ${val} years` : `Age at least ${val} years`,
              op: isStrict ? "gt" : "gte",
              value: val,
              required: true,
              evidence: minMatch[0].trim().slice(0, 140),
            });
            hasMin = true;
          }
        }
      }
    }

    // Maximum age patterns — distinguish strict (below/under/less than) vs inclusive (up to/at most/not more than/within)
    if (!hasMax) {
      const maxMatch =
        /\b(below|under|less\s+than|younger\s+than|maximum\s+age(?:\s+(?:is|of|:|should\s+be|must\s+be))?|not\s+(?:more|exceed|above|older)\s+than|up\s*to(?:\s+the\s+age\s+of)?|upto(?:\s+the\s+age\s+of)?|within(?:\s+the\s+age\s+of)?|at\s+most|not\s+exceed(?:ing)?)\s*(?:the\s+age\s+of\s*)?(?:is|of|:)?\s*(\d{1,2})\s*(?:years?|yrs?)(?:\s+(?:old|of\s+age|or\s+below|or\s+less))?/i.exec(
          cleaned
        );
      if (maxMatch) {
        const prefix = maxMatch[1].toLowerCase().replace(/\s+/g, " ");
        const tail = cleaned.slice(maxMatch.index, maxMatch.index + maxMatch[0].length + 20).toLowerCase();
        const val = Number(maxMatch[2]);
        const isStrict = (prefix === "below" || prefix === "under" || prefix === "less than" || prefix === "younger than") && !/\bor\s+below|or\s+less|or\s+equal/.test(tail);
        if (val >= 1 && val <= 100) {
          rules.push({
            field: "age",
            label: isStrict ? `Age below ${val} years` : `Age up to ${val} years`,
            op: isStrict ? "lt" : "lte",
            value: val,
            required: true,
            evidence: maxMatch[0].trim().slice(0, 140),
          });
          hasMax = true;
        }
      }
    }
  }

  return { rules, unresolvedAgeNotes: Array.from(new Set(unresolvedAgeNotes)) };
}

interface ApplicantScopeClassification {
  applicantType: ApplicantType;
  beneficiaryType: string;
  institutionOnly: boolean;
  govtEmployeeOnly: boolean;
  nonIndianOnly: boolean;
}

function classifyApplicantAndScope(opts: {
  name: string;
  eligibility: string;
  details: string;
  ministry: string;
  groups: string[];
}): ApplicantScopeClassification {
  const eligText = opts.eligibility || "";
  const eligLower = eligText.toLowerCase();
  const titleLower = opts.name.toLowerCase();
  const combined = `${titleLower} ${eligLower} ${(opts.details || "").slice(0, 400).toLowerCase()}`;

  // 1. Explicit non-Indian / foreign national schemes
  const nonIndianOnly =
    /\bindian\s+nationals?\s+(?:are|is)\s+not\s+eligible\b/i.test(eligText) ||
    /\b(?:applicant|candidate|fellow)\s+must\s+be\s+(?:a\s+)?(?:holding\s+the\s+nationality\s+of|citizen\s+of|national\s+of)\s+(?:any\s+of\s+the\s+)?(?:asean|foreign|other|overseas|african|saarc|bimstec)/i.test(eligText) ||
    /\bonly\s+(?:for\s+)?foreign\s+nationals?\b/i.test(eligText) ||
    /\bforeign\s+nationals?\s+(?:only|may\s+apply|are\s+eligible)\b/i.test(eligText);

  // 2. Explicit institution / organization / NGO-only applicant schemes
  const hasExplicitIndividualApplicant =
    /\b(?:individual\s+applicant|applicant\s+must\s+be\s+a\s+(?:student|citizen|farmer|woman|girl|person|resident|indian)|students?\s+(?:can|may|should|must)\s+apply|aspiring\s+entrepreneurs?|self[- ]employed\s+individual)\b/i.test(
      eligText
    );
  const strongInstitutionPattern =
    /\b(?:aicte[- ]approved\s+(?:engineering\s+)?(?:colleges?|institutes?|institutions?)|university\s+departments?\s+(?:in\s+existence|may\s+apply|are\s+eligible)|aspiring\s+institutions?\s+(?:shall|must|may|should)|the\s+institution\s+must\s+(?:provide|have|be|submit)|only\s+(?:for\s+)?(?:educational\s+institutions?|universities|colleges?|registered\s+ngos?|non[- ]governmental\s+organizations?|research\s+organizations?|startups?|msmes?)|(?:institutes?|institutions?|colleges?|universities|ngos?|registered\s+organizations?|voluntary\s+organizations?|trusts?|societies)\s+(?:may|can|are\s+eligible\s+to|should)\s+apply|applicant\s+(?:university|institution|institute|college|organization|organisation|ngo|company|startup|msme|entity|firm)\s+(?:must|should|shall)|award\s+shall\s+be\s+given\s+to\s+(?:municipal\s+bodies|cantonment\s+boards|urban\s+local\s+bodies|local\s+bodies|institutions?|organizations?|ngos?)|municipal\s+bodies\s+or\s+cantonment\s+boards)\b/i;
  const institutionTitlePattern = /\b(idea\s*lab|aicte[- ]spices|e[- ]yuva\s+center|center\s+of\s+excellence|incubation\s+cent(?:er|re)|hostel\s+construction\s+grant|institutional\s+grant)\b/i;
  const institutionOnly =
    !hasExplicitIndividualApplicant &&
    (strongInstitutionPattern.test(eligText) || (institutionTitlePattern.test(titleLower) && /\b(institution|institute|college|university|organization|organisation|ngo)\b/i.test(eligText)));

  // 3. Explicit serving government employee schemes
  const govtEmployeeOnly =
    /\b(?:all\s+serving\s+(?:state|central)?\s*gov(?:ernment|t\.?)\s+employees?|serving\s+(?:state|central)\s+gov(?:ernment|t\.?)\s+employees?|only\s+(?:for\s+)?(?:state|central)?\s*gov(?:ernment|t\.?)\s+employees?|employees?\s+of\s+(?:the\s+)?(?:state|central)\s+gov(?:ernment|t\.?)|must\s+be\s+a\s+(?:regular|permanent|serving)?\s*(?:state|central)?\s*gov(?:ernment|t\.?)\s+(?:employee|servant)|government\s+servants?\s+only)\b/i.test(
      eligText
    ) && !/\b(?:children|wards?|sons?|daughters?)\s+of\s+(?:state|central)?\s*gov(?:ernment|t\.?)\s+employees?\b/i.test(eligLower);

  let applicantType: ApplicantType = "unknown";
  let beneficiaryType = "General citizen";

  if (institutionOnly) {
    if (/\bngo|non[- ]governmental|voluntary\s+organization|trust|society\b/i.test(eligLower)) applicantType = "ngo";
    else if (/\bstartup\b/i.test(eligLower)) applicantType = "startup";
    else if (/\bmsme|micro.*enterprise|small.*enterprise|unit\b/i.test(eligLower)) applicantType = "msme";
    else if (/\bresearch\s+org|r&d\s+inst/i.test(eligLower)) applicantType = "organization";
    else applicantType = "institution";
    beneficiaryType = /\bstudent|faculty|researcher\b/i.test(combined) ? "Students / Faculty (via Institution)" : "Institution / Organization";
  } else if (govtEmployeeOnly) {
    applicantType = "government_employee";
    beneficiaryType = "Serving Government Employee";
  } else if (nonIndianOnly) {
    applicantType = "research_scholar";
    beneficiaryType = "Eligible Foreign / Non-Indian National";
  } else if (/\b(self[- ]help\s+group|\bshg\b)\b/i.test(eligLower) && !/\bindividual\b/i.test(eligLower)) {
    applicantType = "self_help_group";
    beneficiaryType = "Self-Help Group (SHG)";
  } else if (opts.groups.includes("student") && /\b(student|studying|enrolled|scholarship|fellowship|phd|postgraduate|undergraduate)\b/i.test(eligLower)) {
    applicantType = /\b(phd|doctoral|post[- ]?doctoral|research\s+scholar|research\s+fellow)\b/i.test(eligLower)
      ? "research_scholar"
      : "student";
    beneficiaryType = applicantType === "research_scholar" ? "Research Scholar" : "Student";
  } else if (opts.groups.includes("farmer") && /\b(farmer|cultivator|landholder|agriculturist|fisherm[ae]n)\b/i.test(eligLower)) {
    applicantType = "farmer";
    beneficiaryType = "Farmer / Cultivator";
  } else if (opts.groups.includes("senior_citizen") && /\b(senior\s+citizen|aged?\s*60|elderly|old\s+age|superannuated)\b/i.test(eligLower)) {
    applicantType = "senior_citizen";
    beneficiaryType = "Senior Citizen";
  } else if (opts.groups.includes("disability") && /\b(person\s+with\s+disabilit|divyang|benchmark\s+disabilit|differently[- ]abled|pwd)\b/i.test(eligLower)) {
    applicantType = "person_with_disability";
    beneficiaryType = "Person with Disability";
  } else if (/\b(unemployed\s+youth|registered\s+unemployed|job\s+seeker|educated\s+unemployed)\b/i.test(eligLower)) {
    applicantType = "unemployed";
    beneficiaryType = "Unemployed Applicant";
  } else if (/\b(entrepreneur|msme|micro[- ]enterprise|startup|business\s+owner|artisan|weaver)\b/i.test(eligLower)) {
    applicantType = "entrepreneur";
    beneficiaryType = "Entrepreneur / Artisan / Enterprise";
  } else if (/\b(applicant|citizen|resident|individual|person|woman|women|girl|widow|household|family)\b/i.test(eligLower)) {
    applicantType = "individual";
    beneficiaryType = "Individual Citizen / Household";
  }

  return {
    applicantType,
    beneficiaryType,
    institutionOnly,
    govtEmployeeOnly,
    nonIndianOnly,
  };
}

function detectUnresolvedConditions(eligText: string, exclusionsText: string, ageNotes: string[]): string[] {
  const unresolved: string[] = [...ageNotes];
  const hay = `${eligText || ""} ${exclusionsText || ""}`;

  if (/\b\d{1,3}(?:st|nd|rd|th)\s+percentile\b/i.test(hay)) {
    unresolved.push("Qualifying examination percentile threshold");
  } else if (/\b\d{1,3}(?:\.\d+)?\s*%\s*(?:marks|aggregate|score|cgpa)?\b/i.test(eligText) && /\b(marks|score|aggregate|percentage|exam|board|class\s*1[02]|degree|graduation)\b/i.test(eligText)) {
    unresolved.push("Minimum qualifying marks / percentage");
  }
  if (/\b(regular\s+(?:degree\s+)?courses?|full[- ]time\s+course|not\s+correspondence|distance\s+mode|open\s+university)\b/i.test(hay)) {
    unresolved.push("Regular / full-time course mode requirement");
  }
  if (/\b(not\s+(?:be\s+)?(?:availing|receiving|getting)|other\s+scholarship|any\s+other\s+scholarship|duplicate\s+scholarship|simultaneously)\b/i.test(hay)) {
    unresolved.push("Existing scholarship / duplicate benefit exclusion");
  }
  if (/\b(recognized\s+by|approved\s+by|aicte[- ]approved|ugc[- ]recognized|nba\s+accreditation|naac)\b/i.test(hay)) {
    unresolved.push("Institution recognition / accreditation status");
  }
  if (/\b(master'?s\s+degree|bachelor'?s\s+degree|diploma|degree\s+in|natural\s+sciences|engineering|medicine|affiliated\s+with)\b/i.test(eligText)) {
    unresolved.push("Specific academic qualification / discipline");
  }
  if (/\b(endorsement\s+letter|endorsed\s+by|head\s+of\s+(?:the\s+)?institution|nominated\s+by)\b/i.test(hay)) {
    unresolved.push("Institutional endorsement requirement");
  }
  if (/\b(cultivable\s+land|landholding|acres?|hectares?|khasra|khata)\b/i.test(eligText)) {
    unresolved.push("Land ownership / holding criteria");
  }
  if (/\b(all\s+india\s+service|local\s+bodies|income\s+tax\s+payer|taxpayer|govt\.?\s+employees?)\b/i.test(exclusionsText)) {
    unresolved.push("Category/service exclusions listed in scheme record");
  }
  if (/\b(?:or|either)\b.{0,80}\b(?:eligible|qualify|must|degree|class\s*1[02]|certificate)\b/i.test(eligText)) {
    unresolved.push("Alternative qualification path (manual confirmation recommended)");
  }
  if (/\b(backward\s+class(?:es)?|\bobcs?\b|\bebcs?\b|\bdnts?\b|\bscs?\b|\bsts?\b|\bscheduled\s+castes?|\bscheduled\s+tribes?|\bminority\b|\btransgender\b|\bsingle\s+girl\s+child|\bpregnant\b|\blactating\b|\bmaternal\b|\bfisherm[ae]n\b|\bcoir\s+worker|\bkhadi\b|\bcoconut\b|\bpravasi\b|\boverseas\s+(?:indian|employment|studies)|\bemigration\s+clearance|\bemeritus\b|\bsuperannuated\b|\bsenior\s+citizen|\bsixty\s+years?\b|\bperson\s+with\s+disabilit|\bdivyang|\bbpl\b|\bbelow\s+poverty\s+line|\bweaver\b|\bartisan\b|\bwidow\b|\bmust\s+be\s+an\s+entrepreneur|\bown\s+premises\b|\blease\s+agreement\b|\bpursuing\s+first\s+postgraduate\b|\bfirst\s+year\s+of\s+postgraduate\b|\b10th\s+pass\s+with\s+science\b|\bstudies\s+abroad\b|\blevels?\s+abroad\b|\beducation\s+loan\b)/i.test(hay)) {
    unresolved.push("Specific beneficiary/category restriction requires confirmation");
  }

  return Array.from(new Set(unresolved));
}

function buildRuleCoverage(opts: {
  rules: EligibilityRule[];
  eligibilityText: string;
  exclusionsText: string;
  scope: ApplicantScopeClassification;
  unresolvedConditions: string[];
}): RuleCoverage {
  const mandatoryCount = opts.rules.filter((r) => r.required).length;
  const optionalCount = opts.rules.filter((r) => !r.required).length;
  const reqRules = opts.rules.filter((r) => r.required);
  const stateOnly = reqRules.length === 1 && reqRules[0].field === "state";
  const hasExclusions = Boolean((opts.exclusionsText || "").trim().length > 5);
  const evidenceAvailable = Boolean((opts.eligibilityText || "").trim().length > 10);

  let coverageStatus: RuleCoverage["coverage_status"];
  if (!evidenceAvailable || opts.rules.length === 0 || mandatoryCount === 0) {
    coverageStatus = "insufficient_information";
  } else if (stateOnly || opts.unresolvedConditions.length > 0 || hasExclusions) {
    coverageStatus = "partially_structured";
  } else if (opts.scope.applicantType === "unknown") {
    coverageStatus = "manual_review_required";
  } else {
    coverageStatus = "sufficiently_structured";
  }

  return {
    applicant_type: opts.scope.applicantType,
    applicant_type_known: opts.scope.applicantType !== "unknown",
    mandatory_rules_extracted: mandatoryCount,
    optional_rules_extracted: optionalCount,
    unresolved_conditions: opts.unresolvedConditions,
    has_exclusions: hasExclusions,
    exclusion_review_status: hasExclusions ? "requires_review" : "none_listed",
    evidence_available: evidenceAvailable,
    coverage_status: coverageStatus,
    review_required: coverageStatus !== "sufficiently_structured",
    state_only: stateOnly,
    ...(opts.scope.nonIndianOnly ? { non_indian_only: true } : {}),
    ...(opts.scope.institutionOnly ? { institution_only: true } : {}),
    ...(opts.scope.govtEmployeeOnly ? { govt_employee_only: true } : {}),
  };
}

function inferEligibilityRules(opts: {
  state: string;
  isStateScheme: boolean;
  eligibility: string;
  exclusions?: string;
  groups: string[];
  scope: ApplicantScopeClassification;
}): { rules: EligibilityRule[]; ageNotes: string[] } {
  const rules: EligibilityRule[] = [];
  const eligText = opts.eligibility || "";
  const eligLower = eligText.toLowerCase();

  // 0. Strong applicant/scope gate rules (fixes BUG-02)
  if (opts.scope.institutionOnly) {
    rules.push({
      field: "applicant_type",
      label: "Eligible educational/research institution or organization",
      op: "eq",
      value: "institution",
      required: true,
      note: "This scheme is intended for institutions/organizations, not individual citizens.",
    });
  }
  if (opts.scope.nonIndianOnly) {
    rules.push({
      field: "nationality",
      label: "Eligible non-Indian / foreign national",
      op: "eq",
      value: "foreign",
      required: true,
      note: "Indian nationals are explicitly excluded or scheme is restricted to foreign nationals.",
    });
  }
  if (opts.scope.govtEmployeeOnly) {
    rules.push({
      field: "occupation",
      label: "Serving government employee",
      op: "eq",
      value: "government_employee",
      required: true,
      note: "Restricted to serving government employees under the applicable service rules.",
    });
  }

  // 1. State / UT residence
  if (opts.isStateScheme && opts.state && opts.state !== "All India") {
    rules.push({
      field: "state",
      label: `Resident of ${opts.state}`,
      op: "eq",
      value: opts.state,
      required: true,
    });
  }

  // 1b. Explicit district-only restriction (never excludes state-wide/central schemes)
  const restrictedDistricts = extractDistrictRestriction(eligText);
  if (restrictedDistricts.length > 0) {
    rules.push({
      field: "district",
      label:
        restrictedDistricts.length === 1
          ? `Resident of ${restrictedDistricts[0]} district`
          : `Resident of eligible districts: ${restrictedDistricts.join(", ")}`,
      op: restrictedDistricts.length === 1 ? "eq" : "in",
      value: restrictedDistricts.length === 1 ? restrictedDistricts[0] : restrictedDistricts,
      required: true,
      note: "Explicit district eligibility condition extracted from scheme text.",
    });
  }

  // 2. Strict gender restriction (only when clearly female-only or male-only)
  if (
    /\b(applicant must be a? ?female|only (?:for )?women|female candidates?|girl child|woman entrepreneur|women entrepreneurs?|pregnant women|lactating mothers?)\b/.test(eligLower) &&
    !/\b(male and female|men and women|both male|irrespective of gender|all genders)\b/.test(eligLower)
  ) {
    rules.push({
      field: "gender",
      label: "Female applicant",
      op: "eq",
      value: "female",
      required: true,
    });
  } else if (
    /\b(applicant must be a? ?male|only (?:for )?men|male candidates?)\b/.test(eligLower) &&
    !/\b(male and female|men and women|female)\b/.test(eligLower)
  ) {
    rules.push({
      field: "gender",
      label: "Male applicant",
      op: "eq",
      value: "male",
      required: true,
    });
  }

  // 3. Context-aware applicant age bounds (fixes BUG-03)
  const ageExtracted = opts.scope.institutionOnly
    ? { rules: [], unresolvedAgeNotes: ["Institution existence/operating duration requires verification"] }
    : extractApplicantAgeRules(eligText);
  rules.push(...ageExtracted.rules);

  // 4. Residence type (only when unambiguously Rural-only or Urban-only)
  if (/\b(rural area|rural areas|rural household|rural resident|gram panchayat|rural youth|rural poor|living in rural)\b/.test(eligLower) && !/\burban\b/.test(eligLower)) {
    rules.push({ field: "residence", label: "Rural resident", op: "eq", value: "rural", required: true });
  } else if (/\b(urban area|urban areas|urban household|urban resident|urban poor|municipality|municipal corporation|living in urban)\b/.test(eligLower) && !/\brural\b/.test(eligLower)) {
    rules.push({ field: "residence", label: "Urban resident", op: "eq", value: "urban", required: true });
  }

  // 5. Annual family income cap (strict vs inclusive preserved)
  const incomeParsed = parseIndianRupeeCap(eligText);
  if (incomeParsed !== null && incomeParsed.cap >= 10000 && incomeParsed.cap <= 5000000) {
    rules.push({
      field: "annual_income",
      label: incomeParsed.strict
        ? `Annual family income below ₹${incomeParsed.cap.toLocaleString("en-IN")}`
        : `Annual family income up to ₹${incomeParsed.cap.toLocaleString("en-IN")}`,
      op: incomeParsed.strict ? "lt" : "lte",
      value: incomeParsed.cap,
      required: true,
      evidence: incomeParsed.evidence,
    });
  }

  // 6. Social category (only when unambiguously restricted — exclude phrases like "all categories" or "general and reserved")
  if (!/\b(all categories|any category|irrespective of caste|general category also)\b/.test(eligLower)) {
    const cats = new Set<string>();
    if (/\b(scheduled caste|scheduled castes|\bsc\b)\b/.test(eligLower)) cats.add("sc");
    if (/\b(scheduled tribe|scheduled tribes|\bst\b)\b/.test(eligLower)) cats.add("st");
    if (/\b(other backward class|other backward classes|\bobc\b)\b/.test(eligLower)) cats.add("obc");
    if (/\b(economically weaker section|\bews\b)\b/.test(eligLower)) cats.add("ews");
    if (cats.size > 0 && cats.size <= 3 && /\b(belong(?:ing)? to|must be|only for|exclusively for|candidates? from|students? from|members? of)\b/.test(eligLower)) {
      rules.push({
        field: "social_category",
        label: `Social category: ${Array.from(cats).map((c) => c.toUpperCase()).join(" / ")}`,
        op: "in",
        value: Array.from(cats),
        required: true,
      });
    }
  }

  // 7. Disability status & benchmark percentage (only when explicitly targeted)
  if (/\b(person with disabilit|persons with disabilit|divyang|benchmark disabilit|differently abled|physically handicapped|applicant must be disabled)\b/.test(eligLower)) {
    rules.push({
      field: "disability_status",
      label: "Person with disability (PwD)",
      op: "eq",
      value: "yes",
      required: true,
    });
    const pctMatch = /(\d{2})\s*%\s*(?:or more|and above|\+|higher)?\s*(?:disabilit|benchmark|impairment|locomotor|visual|hearing)/i.exec(eligText);
    if (pctMatch) {
      const pct = Number(pctMatch[1]);
      if (pct >= 20 && pct <= 100) {
        rules.push({
          field: "disability_percentage",
          label: `Disability percentage at least ${pct}%`,
          op: "gte",
          value: pct,
          required: true,
        });
      }
    }
  }

  // 8. Marital status (only when unambiguously stated)
  if (/\b(widow|widowed woman|widows only|applicant must be a widow)\b/.test(eligLower) && !/\b(married|unmarried)\b/.test(eligLower)) {
    rules.push({
      field: "marital_status",
      label: "Widowed applicant",
      op: "eq",
      value: "widowed",
      required: true,
    });
  } else if (/\b(unmarried girl|unmarried woman|unmarried daughter|applicant must be unmarried)\b/.test(eligLower) && !/\b(married and unmarried|widow)\b/.test(eligLower)) {
    rules.push({
      field: "marital_status",
      label: "Unmarried / Single applicant",
      op: "eq",
      value: "single",
      required: true,
    });
  }

  // 9. Minimum education qualification (when unambiguously stated for scholarships/fellowships)
  if (/\b(phd|doctoral degree|doctorate)\b/.test(eligLower) && /\b(enrolled in|pursuing|completed|passed|degree|qualification)\b/.test(eligLower)) {
    rules.push({
      field: "education_qualification",
      label: "Minimum education: Postgraduate / Doctorate",
      op: "in",
      value: ["postgraduate", "doctorate"],
      required: false,
    });
  } else if (/\b(postgraduate|post graduate|master'?s degree)\b/.test(eligLower) && /\b(passed|completed|pursuing|minimum qualification)\b/.test(eligLower)) {
    rules.push({
      field: "education_qualification",
      label: "Education: Undergraduate or higher",
      op: "in",
      value: ["undergraduate", "postgraduate", "doctorate"],
      required: false,
    });
  } else if (/\b(passed (?:class )?12|12th pass|higher secondary|intermediate pass)\b/.test(eligLower)) {
    rules.push({
      field: "education_qualification",
      label: "Minimum education: Class 12",
      op: "in",
      value: ["class_12", "diploma", "undergraduate", "postgraduate", "doctorate"],
      required: false,
    });
  } else if (/\b(passed (?:class )?10|10th pass|matriculation pass|sslc pass)\b/.test(eligLower)) {
    rules.push({
      field: "education_qualification",
      label: "Minimum education: Class 10",
      op: "in",
      value: ["class_10", "class_12", "diploma", "undergraduate", "postgraduate", "doctorate"],
      required: false,
    });
  }

  // 10. BPL / Priority card
  if (/\b(bpl|below poverty line)\b/.test(eligLower) && !/\b(apl|above poverty)\b/.test(eligLower)) {
    rules.push({
      field: "has_bpl_or_priority_card",
      label: "BPL / Priority Ration Card household",
      op: "bool",
      value: true,
      required: false,
    });
  }

  // 11. Occupation / Current Status (skip when already gated by govt_employee or institution)
  if (!opts.scope.govtEmployeeOnly && !opts.scope.institutionOnly) {
    if (opts.groups.includes("student") && /\b(student|studying|enrolled)\b/.test(eligLower)) {
      rules.push({
        field: "occupation",
        label: "Enrolled student",
        op: "eq",
        value: "student",
        required: false,
      });
    } else if (opts.groups.includes("farmer") && /\b(farmer|cultivator|agricultural)\b/.test(eligLower)) {
      rules.push({
        field: "occupation",
        label: "Farmer / Cultivator",
        op: "eq",
        value: "farmer",
        required: false,
      });
    } else if (/\b(unemployed youth|unemployed candidate|registered unemployed|job seeker)\b/.test(eligLower)) {
      rules.push({
        field: "current_status",
        label: "Unemployed / Job seeker",
        op: "eq",
        value: "unemployed",
        required: false,
      });
    }
  }

  return { rules, ageNotes: ageExtracted.unresolvedAgeNotes };
}

const PRIMARY_TO_EXPLORE_CATEGORY: Record<string, string> = {
  agriculture: "agriculture_rural_environment",
  business: "business_entrepreneurship",
  education: "education_learning",
  energy: "utility_sanitation",
  health: "health_wellness",
  housing: "housing_shelter",
  pension: "banking_finance_insurance",
  social_welfare: "social_welfare_empowerment",
};

function stripNonObjectiveClauses(text: string): string {
  // Remove common exception/exclusion references like "not eligible if availing Kanyashree"
  // so mentioned external schemes or disqualifiers do not skew category assignment.
  return String(text || "")
    .replace(/\b(?:not eligible|ineligible|excluded|except|other than|apart from|already availing|not receiving)[^.;\n]{0,120}/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inferExploreCategories(raw: {
  name: string;
  ministry: string;
  details: string;
  benefits: string;
  eligibility: string;
  primaryCategory: string;
}): string[] {
  const cats = new Set<string>();
  const primaryCat = PRIMARY_TO_EXPLORE_CATEGORY[raw.primaryCategory];
  if (primaryCat) cats.add(primaryCat);

  const title = raw.name.toLowerCase();
  const ministry = raw.ministry.toLowerCase();
  const titleAndMinistry = `${title} ${ministry}`;
  const cleanDetails = stripNonObjectiveClauses(raw.details.slice(0, 650)).toLowerCase();
  const cleanBenefits = stripNonObjectiveClauses(raw.benefits.slice(0, 400)).toLowerCase();
  const strongHay = `${titleAndMinistry} ${cleanDetails.slice(0, 320)}`;
  const isEducationCore =
    raw.primaryCategory === "education" ||
    /\b(scholarship|fellowship|merit[- ]cum[- ]means|stipend|post[- ]?matric|pre[- ]?matric|aicte|ugc|phd|undergraduate|postgraduate|tuition|vidya|shiksha)\b/.test(title);
  const isFarmerCore =
    raw.primaryCategory === "agriculture" ||
    /\b(kisan|farmer|farmers|agriculture|agricultural|crop insurance|horticulture|fisheries|livestock|animal husbandry)\b/.test(title);

  // Evidence-weighted rules: score >= 2 required for secondary categories,
  // where title match = 3, ministry match = 2, objective/details/benefit phrase = 1–2.
  const scoreCategory = (
    id: string,
    titleRe: RegExp,
    ministryRe: RegExp | null,
    bodyRe: RegExp,
    minScore = 2
  ) => {
    if (cats.has(id)) return;
    let score = 0;
    if (titleRe.test(title)) score += 3;
    if (ministryRe && ministryRe.test(ministry)) score += 2;
    if (bodyRe.test(cleanDetails)) score += 1;
    if (bodyRe.test(cleanBenefits)) score += 1;
    // Prevent loose passing mentions inside scholarship/farmer descriptions from inflating categories
    if (score >= minScore) {
      cats.add(id);
    }
  };

  scoreCategory(
    "agriculture_rural_environment",
    /\b(agricultur|farmer|farmers|kisan|crop|harvest|seed|fertiliz|irrigation|horticultur|dairy|fisheri|livestock|animal husbandry|poultry|beekeeping|apicultur|sericultur|forest|wildlife|environment|watershed|organic farm|vermicompost|fodder|cattle)\b/,
    /\b(agriculture|farmers welfare|rural development|fisheries|animal husbandry|environment|forest)\b/,
    /\b(agricultural|crop insurance|farm equipment|dairy farming|livestock|fisherman|fishermen|soil health|irrigation|watershed|afforestation|organic farming)\b/,
    2
  );

  scoreCategory(
    "banking_finance_insurance",
    /\b(bank|banking|insurance|pmjjby|pmsby|provident fund|epf|ppf|sukanya|pension|microfinance|credit|loan|interest subvention|fixed deposit|savings scheme|annuity|gratuity|mudra|capital subsidy|financial literacy)\b/,
    /\b(financial services|finance|banking|insurance)\b/,
    /\b(insurance cover|life insurance|crop insurance|health insurance|interest subvention|bank loan|credit guarantee|fixed deposit|pension scheme|savings account|annuity)\b/,
    2
  );

  scoreCategory(
    "business_entrepreneurship",
    /\b(business|entrepreneur|enterprise|msme|startup|start[- ]up|industrial|commerce|export|handloom|weaver|handicraft|artisan|textile|mudra|self[- ]employ|vendor|hawker|manufacturing|co-?operative|micro enterprise|food processing|khadi|coir|cluster)\b/,
    /\b(msme|micro, small|commerce|industry|industries|textiles|food processing|entrepreneurship)\b/,
    /\b(msme|micro enterprise|small enterprise|startup|business loan|working capital|industrial unit|export promotion|manufacturing unit|self[- ]employment)\b/,
    isEducationCore ? 3 : 2
  );

  scoreCategory(
    "education_learning",
    /\b(education|scholarship|fellowship|student|students|school|college|university|academic|study|tuition|hostel|coaching|matric|post[- ]?matric|pre[- ]?matric|phd|undergraduate|postgraduate|aicte|ugc|literacy|vidya|shiksha|research training)\b/,
    /\b(education|higher education|school education|literacy)\b/,
    /\b(scholarship|fellowship|tuition fee|merit[- ]cum[- ]means|academic year|enrolled in|higher education|school student|college student)\b/,
    2
  );

  scoreCategory(
    "health_wellness",
    /\b(health|wellness|hospital|medical|medicine|ayush|ayushman|clinic|disease|treatment|surgery|immuniz|vaccin|nutrition|mental health|patient|doctor|ambulance|cancer|kidney|tb|tuberculosis|hiv|maternity|antenatal|postnatal|sanitary|blood|eye care|dental|prosthetic)\b/,
    /\b(health|family welfare|ayush)\b/,
    /\b(hospitalization|hospitalisation|cashless treatment|medical treatment|surgical|health insurance|immunization|maternal health|clinical care|mental health)\b/,
    isEducationCore || isFarmerCore ? 3 : 2
  );

  scoreCategory(
    "housing_shelter",
    /\b(housing|awas|awaas|house|shelter|home loan|pucca house|slum|dwelling|homeless|rental housing|building assistance|repair of house)\b/,
    /\b(housing|urban affairs)\b/,
    /\b(pucca house|housing assistance|construction of house|affordable housing|shelter home|home loan|house repair)\b/,
    2
  );

  scoreCategory(
    "public_safety_law_justice",
    /\b(public safety|law|justice|legal|advocate|lawyer|court|victim compensation|prison|police|defence|defense|soldier|army|navy|air force|ex-?servicemen|martyr|fire|disaster|crime|human rights|domestic violence|cyber|consumer protection)\b/,
    /\b(home affairs|law and justice|defence|defense|ex-servicemen)\b/,
    /\b(legal aid|victim compensation|ex-servicemen|police welfare|disaster relief|consumer protection|court fee)\b/,
    2
  );

  scoreCategory(
    "science_it_communications",
    /\b(science|technology|r&d|innovation|scientist|scientific|information technology|electronics|software|hardware|digital|computer|broadband|telecom|communication|satellite|space|biotech|patent|robotics|earth science|idea lab)\b/,
    /\b(science and technology|electronics|information technology|telecommunications|biotechnology|space|atomic energy)\b/,
    /\b(scientific research|r&d grant|patent filing|biotechnology|broadband|telecom infrastructure|robotics|laboratory equipment)\b/,
    isEducationCore ? 3 : 2
  );

  scoreCategory(
    "skills_employment",
    /\b(skill|employment|job|jobs|unemploy|apprentice|internship|placement|recruitment|livelihood|vocational|iti|polytechnic|kaushal|rozgar|rojgar|labour|labor|construction worker|gig worker)\b/,
    /\b(skill development|labour|labor|employment)\b/,
    /\b(skill training|vocational training|apprenticeship|unemployment allowance|job placement|wage employment|construction worker)\b/,
    isEducationCore ? 3 : 2
  );

  scoreCategory(
    "social_welfare_empowerment",
    /\b(social welfare|social justice|empowerment|scheduled caste|scheduled tribe|\bsc\b|\bst\b|\bobc\b|minority|tribal|adivasi|bpl|ews|backward class|differently[- ]abled|disability|divyang|pwd|senior citizen|old age|elderly|widow|orphan|destitute|transgender|antyodaya|food security)\b/,
    /\b(social justice|tribal affairs|minority affairs|welfare)\b/,
    /\b(senior citizen|old age pension|widow pension|differently[- ]abled|benchmark disability|scheduled caste welfare|tribal welfare|ration card)\b/,
    2
  );

  scoreCategory(
    "sports_culture",
    /\b(sport|sports|athlete|player|olympic|khelo|coach|stadium|tournament|championship|medal|culture|cultural|artist|artists|music|dance|theatre|theater|heritage|museum|folk|cinema|film|literature|author|writer|kala samman|sahitya samman|khel samman|festival)\b/,
    /\b(sports|youth affairs|culture)\b/,
    /\b(sportsperson|athlete|national championship|cultural troupe|performing arts|folk artist|literary award|museum grant)\b/,
    isEducationCore || isFarmerCore ? 3 : 2
  );

  scoreCategory(
    "transport_infrastructure",
    /\b(transport|infrastructure|road|highway|railway|metro|electric vehicle|auto[- ]rickshaw|taxi|driving|bridge|port|shipping|waterway|airport|aviation|logistics|cold storage|warehouse|market yard|mandi|godown|industrial park|smart city)\b/,
    /\b(road transport|railways|civil aviation|shipping|ports|urban development)\b/,
    /\b(electric vehicle|cold storage|warehouse construction|bus pass|transport subsidy|road construction|logistics park)\b/,
    2
  );

  scoreCategory(
    "travel_tourism",
    /\b(travel|tourism|tourist|pilgrim|pilgrimage|yatra|homestay|hospitality|heritage site|eco[- ]tourism|airfare|travel grant|excursion|international travel|overseas)\b/,
    /\b(tourism|external affairs)\b/,
    /\b(pilgrimage|homestay|tourism promotion|travel grant|international airfare|tour operator)\b/,
    isEducationCore ? 3 : 2
  );

  scoreCategory(
    "utility_sanitation",
    /\b(sanitation|toilet|swachh|waste|garbage|sewage|drainage|drinking water|water supply|jal|tap water|electricity|power|energy|solar|renewable|biogas|lpg|cooking gas|ujjwala|cylinder|street light|clean energy|led bulb)\b/,
    /\b(new and renewable energy|power|petroleum|drinking water|sanitation|jal shakti)\b/,
    /\b(solar pump|solar rooftop|lpg connection|cooking gas|toilet construction|drinking water|biogas plant|sewage treatment)\b/,
    2
  );

  // Women & Child: ONLY assign when title/ministry explicitly targets women/girl-child/maternity/childcare,
  // OR body text explicitly describes it as exclusively for women/girls/widows/mothers (never from passing
  // mentions of female students or unrelated scheme names like Kanyashree in exceptions!).
  if (!cats.has("women_and_child")) {
    const womenTitle = /\b(woman|women|female|girl|girls|daughter|balika|kanya|mahila|widow|pregnant|lactating|mother|maternity|child|children|infant|newborn|adolescent|anganwadi|marriage|beti|stree|nari|single woman|girl child|sukanya)\b/.test(title);
    const womenMinistry = /\b(women and child|mahila|bal vikas)\b/.test(ministry);
    const womenExclusiveBody = /\b(exclusively for (?:women|girls|female|widows|mothers)|only for (?:women|girls|female|widows|mothers)|girl child savings|maternity benefit|pregnant and lactating women|widow pension|marriage assistance for girls)\b/.test(strongHay);
    if (womenTitle || womenMinistry || womenExclusiveBody) {
      cats.add("women_and_child");
    }
  }

  if (cats.size === 0) {
    cats.add("social_welfare_empowerment");
  }
  return Array.from(cats);
}

function resolveRegionAlias(rawInput: string): RegionDef | undefined {
  const norm = normalizeForMatch(rawInput);
  if (!norm) return undefined;
  return ALL_REGIONS.find(
    (r) =>
      normalizeForMatch(r.name) === norm ||
      normalizeForMatch(r.query_name) === norm ||
      r.aliases.some((a) => normalizeForMatch(a) === norm)
  );
}

function getSchemesFilePath(): string {
  return path.resolve(process.cwd(), "schemes.json");
}

function buildEmptyState(errorMsg: string): CatalogState {
  return {
    schemes: [],
    bySlug: new Map(),
    searchDocs: new Map(),
    meta: {
      total: 0,
      central_count: 0,
      states: [],
      regions: ALL_REGIONS.map((r) => ({
        name: r.name,
        query_name: r.query_name,
        type: r.type,
        regional_count: 0,
        central_count: 0,
        total_available: 0,
      })),
      ministries: [],
      eligibility_groups: ELIGIBILITY_GROUPS.map((g) => ({ ...g, count: 0 })),
      categories: [],
      explore_categories: EXPLORE_CATEGORIES.map((c) => ({ ...c, count: 0 })),
      load_error: errorMsg,
      loaded_at: new Date().toISOString(),
    },
    mtimeMs: -1,
  };
}

export interface SchemeOverlayData {
  customSchemes: SchemeRecord[];
  overrides: Record<string, Partial<SchemeRecord>>;
}

let overlayProvider: (() => SchemeOverlayData) | null = null;
let cachedCatalog: CatalogState | null = null;
let overlayRevision = 1;
let cachedOverlayRevision = 0;

export function setSchemeOverlayProvider(provider: () => SchemeOverlayData) {
  overlayProvider = provider;
  overlayRevision += 1;
  cachedCatalog = null;
}

export function invalidateSchemeCatalog() {
  overlayRevision += 1;
  cachedCatalog = null;
}

function buildSearchDocForRecord(record: SchemeRecord): SchemeSearchDoc {
  const name = record.title.en || "";
  const slug = record.slug;
  const stateOrMinistry = record.state_or_ministry || record.ministry || "Government of India";
  const isState = Boolean(record.is_state_scheme);
  const category = record.category || "social_welfare";
  const eligibilityGroups = record.eligibility_groups || [];
  const detailsFull = record.details_full || record.summary.en || "";
  const benefitsFull = record.benefits_full || record.benefit.en || "";
  const eligibilityFull = record.eligibility_full || record.eligibility_summary || "";
  const exclusionsFull = record.exclusions_full || "";
  const documentsFull = record.documents_full || "";
  const howToApplyFull = record.how_to_apply_full || record.application_steps.join(" ");

  const titleTokenList = normalizeTokens(name);
  const normTitle = titleTokenList.join(" ");
  const compactTitle = toCompact(normTitle);
  const normBaseTitle = computeBaseTitle(normTitle);
  const normSlug = normalizeForMatch(slug);
  const compactSlug = toCompact(normSlug);

  const exactAliases = new Set<string>();
  const prefixAliases = new Set<string>();

  if (normSlug) {
    exactAliases.add(normSlug);
    exactAliases.add(compactSlug);
  }
  for (const rawAlias of extractParentheticalAliases(name)) {
    exactAliases.add(rawAlias);
    exactAliases.add(toCompact(rawAlias));
  }
  const titleAcronym = computeAcronym(normTitle);
  if (titleAcronym.length >= 3) {
    exactAliases.add(titleAcronym);
  }
  const baseAcronym = computeAcronym(normBaseTitle);
  if (baseAcronym.length >= 3 && normBaseTitle !== normTitle) {
    prefixAliases.add(baseAcronym);
  }
  const slugParts = normSlug.split(" ").filter(Boolean);
  if (slugParts.length === 2 && slugParts[0].length >= 3 && slugParts[1].length <= 2) {
    if (baseAcronym === slugParts[0] || titleAcronym.startsWith(slugParts[0])) {
      prefixAliases.add(slugParts[0]);
    }
  }

  const ministryTokensList = isState ? [] : normalizeTokens(stateOrMinistry);
  const stateTokensList = isState ? normalizeTokens(stateOrMinistry) : [];
  const normMinistry = ministryTokensList.join(" ");
  const normState = stateTokensList.join(" ");
  const normCategory = normalizeForMatch(category.replace(/_/g, " "));
  const groupLabels = eligibilityGroups
    .map((gid) => ELIGIBILITY_GROUPS.find((g) => g.id === gid)?.label || gid)
    .join(" ");
  const normGroups = normalizeForMatch(`${eligibilityGroups.join(" ")} ${groupLabels}`);

  const normDetails = normalizeForMatch(detailsFull);
  const normBenefits = normalizeForMatch(benefitsFull);
  const normEligibility = normalizeForMatch(eligibilityFull);
  const normExclusions = normalizeForMatch(exclusionsFull);
  const normDocuments = normalizeForMatch(documentsFull);
  const normHowToApply = normalizeForMatch(howToApplyFull);
  const normFullDesc = [
    normDetails,
    normBenefits,
    normEligibility,
    normExclusions,
    normDocuments,
    normHowToApply,
    normGroups,
    normCategory,
  ]
    .filter(Boolean)
    .join(" ");

  const rawAllLower = `${detailsFull} ${benefitsFull} ${eligibilityFull} ${howToApplyFull} ${documentsFull}`.toLowerCase();
  const usesNspPhrase = containsWholePhrase(normFullDesc, "national scholarship portal");
  const usesNspUrl = rawAllLower.includes("scholarships.gov.in");

  const titleTokens = new Set(titleTokenList);
  const ministryTokens = new Set(ministryTokensList);
  const stateTokens = new Set(stateTokensList);
  const fullDescTokens = new Set(normFullDesc ? normFullDesc.split(" ") : []);
  const combinedTokens = new Set<string>([
    ...titleTokens,
    ...ministryTokens,
    ...stateTokens,
    ...fullDescTokens,
    ...Array.from(exactAliases).flatMap((a) => a.split(" ")),
    ...normSlug.split(" ").filter(Boolean),
  ]);

  return {
    normTitle,
    compactTitle,
    normBaseTitle,
    titleTokenList,
    titleTokens,
    normSlug,
    compactSlug,
    exactAliases,
    prefixAliases,
    normMinistry,
    ministryTokens,
    normState,
    stateTokens,
    normCategory,
    normGroups,
    normDetails,
    normBenefits,
    normEligibility,
    normHowToApply,
    normFullDesc,
    combinedTokens,
    fullDescTokens,
    usesNspPhrase,
    usesNspUrl,
  };
}

let cachedBaseCatalog: { schemes: SchemeRecord[]; mtimeMs: number } | null = null;

function loadCatalog(): CatalogState {
  const filePath = getSchemesFilePath();
  if (!fs.existsSync(filePath)) {
    cachedCatalog = buildEmptyState("schemes.json was not found in the project root.");
    return cachedCatalog;
  }

  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(filePath).mtimeMs;
  } catch {
    cachedCatalog = buildEmptyState("Could not read schemes.json metadata.");
    return cachedCatalog;
  }

  if (
    cachedCatalog &&
    cachedCatalog.mtimeMs === mtimeMs &&
    cachedOverlayRevision === overlayRevision &&
    !cachedCatalog.meta.load_error
  ) {
    return cachedCatalog;
  }

  let baseSchemes: SchemeRecord[];
  if (cachedBaseCatalog && cachedBaseCatalog.mtimeMs === mtimeMs) {
    baseSchemes = cachedBaseCatalog.schemes;
  } else {
    baseSchemes = loadBaseSchemesFromDisk(filePath, mtimeMs);
    if (!baseSchemes.length && cachedCatalog?.meta.load_error) {
      return cachedCatalog;
    }
    cachedBaseCatalog = { schemes: baseSchemes, mtimeMs };
  }

  // Merge central schemes.json with live admin overrides + custom/imported schemes
  const overlay = overlayProvider ? overlayProvider() : { customSchemes: [], overrides: {} };
  const mergedList: SchemeRecord[] = [];
  const seenSlugs = new Set<string>();

  for (const base of baseSchemes) {
    const ov = overlay.overrides[base.slug];
    const merged: SchemeRecord = ov
      ? {
          ...base,
          ...ov,
          slug: base.slug,
          title: ov.title ? { ...base.title, ...ov.title } : base.title,
          summary: ov.summary ? { ...base.summary, ...ov.summary } : base.summary,
          benefit: ov.benefit ? { ...base.benefit, ...ov.benefit } : base.benefit,
          active:
            typeof ov.status === "string"
              ? ov.status === "published"
              : typeof ov.active === "boolean"
                ? ov.active
                : base.active,
          status: ov.status || (ov.active === false ? "archived" : "published"),
        }
      : { ...base, status: base.status || (base.active ? "published" : "archived") };
    mergedList.push(merged);
    seenSlugs.add(merged.slug);
  }

  for (const custom of overlay.customSchemes) {
    if (!custom?.slug) continue;
    const status = custom.status || (custom.active === false ? "archived" : "published");
    const normalized: SchemeRecord = {
      ...custom,
      is_custom: true,
      status,
      active: status === "published" && custom.active !== false,
    };
    if (seenSlugs.has(normalized.slug)) {
      const idx = mergedList.findIndex((s) => s.slug === normalized.slug);
      if (idx !== -1) mergedList[idx] = normalized;
    } else {
      mergedList.push(normalized);
      seenSlugs.add(normalized.slug);
    }
  }

  const bySlug = new Map<string, SchemeRecord>();
  const searchDocs = new Map<string, SchemeSearchDoc>();
  const stateCounts = new Map<string, number>();
  const ministryCounts = new Map<string, number>();
  const groupCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  const exploreCategoryCounts = new Map<string, number>();
  let centralCount = 0;
  let activeCount = 0;

  for (const g of ELIGIBILITY_GROUPS) groupCounts.set(g.id, 0);
  for (const c of EXPLORE_CATEGORIES) exploreCategoryCounts.set(c.id, 0);

  for (const record of mergedList) {
    bySlug.set(record.slug, record);
    searchDocs.set(record.slug, buildSearchDocForRecord(record));
    if (!record.active) continue;
    activeCount += 1;
    const som = record.state_or_ministry || record.ministry || "Government of India";
    if (record.is_state_scheme) {
      stateCounts.set(som, (stateCounts.get(som) || 0) + 1);
    } else {
      ministryCounts.set(som, (ministryCounts.get(som) || 0) + 1);
      centralCount += 1;
    }
    categoryCounts.set(record.category, (categoryCounts.get(record.category) || 0) + 1);
    for (const ec of record.explore_categories || []) {
      exploreCategoryCounts.set(ec, (exploreCategoryCounts.get(ec) || 0) + 1);
    }
    for (const g of record.eligibility_groups || []) {
      groupCounts.set(g, (groupCounts.get(g) || 0) + 1);
    }
  }

  const regions = ALL_REGIONS.map((r) => {
    let regionalCount = 0;
    for (const [stName, cnt] of stateCounts.entries()) {
      const normSt = normalizeForMatch(stName);
      if (
        normSt === normalizeForMatch(r.query_name) ||
        normSt === normalizeForMatch(r.name) ||
        r.aliases.some((a) => normalizeForMatch(a) === normSt)
      ) {
        regionalCount += cnt;
      }
    }
    return {
      name: r.name,
      query_name: r.query_name,
      type: r.type,
      regional_count: regionalCount,
      central_count: centralCount,
      total_available: regionalCount + centralCount,
    };
  });

  cachedOverlayRevision = overlayRevision;
  cachedCatalog = {
    schemes: mergedList,
    bySlug,
    searchDocs,
    meta: {
      total: activeCount,
      central_count: centralCount,
      states: Array.from(stateCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      regions,
      ministries: Array.from(ministryCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      eligibility_groups: ELIGIBILITY_GROUPS.map((g) => ({
        id: g.id,
        label: g.label,
        count: groupCounts.get(g.id) || 0,
      })),
      categories: Array.from(categoryCounts.entries())
        .map(([id, count]) => ({ id, count }))
        .sort((a, b) => b.count - a.count),
      explore_categories: EXPLORE_CATEGORIES.map((c) => ({
        ...c,
        count: exploreCategoryCounts.get(c.id) || 0,
      })),
      load_error: null,
      loaded_at: new Date().toISOString(),
    },
    mtimeMs,
  };

  console.log(`Loaded unified catalog: ${activeCount} active / ${mergedList.length} total schemes`);
  return cachedCatalog;
}

function loadBaseSchemesFromDisk(filePath: string, mtimeMs: number): SchemeRecord[] {

  let rawData: unknown;
  try {
    const fileContent = fs.readFileSync(filePath, "utf-8");
    rawData = JSON.parse(fileContent);
  } catch (err) {
    console.error("Failed to parse schemes.json:", err instanceof Error ? err.message : err);
    cachedCatalog = buildEmptyState(
      "Could not parse schemes.json. Please verify that the file contains valid JSON."
    );
    cachedCatalog.mtimeMs = mtimeMs;
    return [];
  }

  if (!Array.isArray(rawData)) {
    cachedCatalog = buildEmptyState("schemes.json must contain a JSON array of scheme records.");
    cachedCatalog.mtimeMs = mtimeMs;
    return [];
  }

  // First pass: collect clean state/ministry labels to repair concatenated scraped headers in memory
  const cleanLabelsSet = new Set<string>();
  for (const item of rawData) {
    if (!item || typeof item !== "object") continue;
    const rawSom = fixEncoding(pickRawText(item.state_or_ministry, "en"));
    if (rawSom && rawSom.length <= 100) {
      cleanLabelsSet.add(rawSom);
    }
  }
  const cleanLabelsSorted = Array.from(cleanLabelsSet).sort((a, b) => b.length - a.length);

  const schemes: SchemeRecord[] = [];
  const seenBaseSlugs = new Set<string>();

  for (let idx = 0; idx < rawData.length; idx++) {
    const raw = rawData[idx] as RawSchemeJson | null | undefined;
    if (!raw || typeof raw !== "object") continue;

    const name = fixEncoding(pickRawText(raw.name ?? raw.title, "en"));
    if (!name) continue;
    const nameHi = fixEncoding(pickRawText(raw.name ?? raw.title, "hi"));
    const nameBn = fixEncoding(pickRawText(raw.name ?? raw.title, "bn"));

    let slug = String(raw.id || "").trim();
    if (!slug) {
      slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 64) || `scheme-${idx + 1}`;
    }
    if (seenBaseSlugs.has(slug)) {
      slug = `${slug}-${idx + 1}`;
    }

    let stateOrMinistry = fixEncoding(pickRawText(raw.state_or_ministry, "en")) || "Government of India";
    if (stateOrMinistry.length > 100) {
      const matchedPrefix = cleanLabelsSorted.find((label) =>
        stateOrMinistry.toLowerCase().startsWith(label.toLowerCase())
      );
      if (matchedPrefix) {
        stateOrMinistry = matchedPrefix;
      } else {
        stateOrMinistry = truncateText(stateOrMinistry, 80);
      }
    }

    const detailsFull = fixEncoding(pickRawText(raw.details ?? raw.description, "en"));
    const shortDescEn = fixEncoding(pickRawText(raw.short_description, "en"));
    const shortDescHi = fixEncoding(pickRawText(raw.short_description ?? raw.description, "hi"));
    const shortDescBn = fixEncoding(pickRawText(raw.short_description ?? raw.description, "bn"));
    const benefitsFull = fixEncoding(pickRawText(raw.benefits, "en"));
    const benefitsHi = fixEncoding(pickRawText(raw.benefits, "hi"));
    const benefitsBn = fixEncoding(pickRawText(raw.benefits, "bn"));
    const eligibilityFull = fixEncoding(pickRawText(raw.eligibility, "en"));
    const exclusionsFull = fixEncoding(pickRawText(raw.exclusions, "en"));
    const documentsFull = fixEncoding(pickRawText(raw.documents, "en"));
    const howToApplyFull = fixEncoding(pickRawText(raw.how_to_apply, "en"));
    const importantInstructions = fixEncoding(pickRawText(raw.important_instructions, "en"));

    const rawLink = String(raw.link || "").trim();
    const safeLink = isSafeHttpUrl(rawLink) ? rawLink : "";

    const isState = !isMinistryLabel(stateOrMinistry) && stateOrMinistry !== "Government of India";
    const stateName = isState ? stateOrMinistry : "All India";
    const category = inferCategory(name, stateOrMinistry, detailsFull);
    const eligibilityGroups = inferEligibilityGroups({
      name,
      eligibility: eligibilityFull,
      details: detailsFull,
      ministry: stateOrMinistry,
    });
    const docsRequired = inferDocumentsRequired(documentsFull);
    const applicationSteps = parseApplicationSteps(howToApplyFull);
    const benefitInfo = extractBenefitInfo(benefitsFull, name);
    const benefitAmount = benefitInfo.display;
    const linkInfo = classifySchemeLink({
      source_url: safeLink,
      apply_url: safeLink,
      how_to_apply_full: howToApplyFull,
    });

    const summaryText = detailsFull
      ? truncateText(detailsFull, 220)
      : benefitsFull
        ? truncateText(benefitsFull, 220)
        : `Government scheme offered by ${stateOrMinistry}.`;

    const benefitShort = benefitsFull
      ? truncateText(benefitsFull, 220)
      : "Check complete scheme details and official portal.";

    const eligibilityShort = eligibilityFull
      ? truncateText(eligibilityFull, 280)
      : "Refer to the official portal for eligibility criteria.";

    const tags = Array.from(
      new Set([
        category,
        isState ? "state" : "central",
        stateOrMinistry.toLowerCase(),
        ...eligibilityGroups,
      ])
    );

    const exploreCategories = inferExploreCategories({
      name,
      ministry: stateOrMinistry,
      details: detailsFull,
      benefits: benefitsFull,
      eligibility: eligibilityFull,
      primaryCategory: category,
    });

    const scope = classifyApplicantAndScope({
      name,
      eligibility: eligibilityFull,
      details: detailsFull,
      ministry: stateOrMinistry,
      groups: eligibilityGroups,
    });
    const ruleExtraction = inferEligibilityRules({
      state: stateName,
      isStateScheme: isState,
      eligibility: eligibilityFull,
      exclusions: exclusionsFull,
      groups: eligibilityGroups,
      scope,
    });
    const unresolvedConditions = detectUnresolvedConditions(
      eligibilityFull,
      exclusionsFull,
      ruleExtraction.ageNotes
    );
    const ruleCoverage = buildRuleCoverage({
      rules: ruleExtraction.rules,
      eligibilityText: eligibilityFull,
      exclusionsText: exclusionsFull,
      scope,
      unresolvedConditions,
    });

    const record: SchemeRecord = {
      slug,
      category,
      ministry: stateOrMinistry,
      state_or_ministry: stateOrMinistry,
      state: stateName,
      is_state_scheme: isState,
      // Never fabricate a verification date on imported catalog records; only admin-verified or real source dates populate this.
      checked_at: "",
      source_url: safeLink,
      apply_url: safeLink,
      official_website: safeLink || undefined,
      translation_reviewed: true,
      active: true,
      title: {
        en: name,
        hi: nameHi && hasDominantScript(nameHi, "hi") ? nameHi : name,
        bn: nameBn && hasDominantScript(nameBn, "bn") ? nameBn : name,
      },
      summary: {
        en: shortDescEn || summaryText,
        hi: shortDescHi && hasDominantScript(shortDescHi, "hi") ? shortDescHi : (shortDescEn || summaryText),
        bn: shortDescBn && hasDominantScript(shortDescBn, "bn") ? shortDescBn : (shortDescEn || summaryText),
      },
      benefit: {
        en: benefitShort,
        hi: benefitsHi && hasDominantScript(benefitsHi, "hi") ? truncateText(benefitsHi, 220) : benefitShort,
        bn: benefitsBn && hasDominantScript(benefitsBn, "bn") ? truncateText(benefitsBn, 220) : benefitShort,
      },
      benefit_amount: benefitAmount,
      benefit_info: benefitInfo,
      link_info: linkInfo,
      eligibility_summary: eligibilityShort,
      eligibility_rules: ruleExtraction.rules,
      eligibility_groups: eligibilityGroups,
      applicant_type: scope.applicantType,
      beneficiary_type: scope.beneficiaryType,
      rule_coverage: ruleCoverage,
      documents_required: docsRequired,
      application_steps: applicationSteps,
      faqs: [],
      tags,
      details_full: detailsFull,
      benefits_full: benefitsFull,
      eligibility_full: eligibilityFull,
      exclusions_full: exclusionsFull,
      documents_full: documentsFull,
      how_to_apply_full: howToApplyFull,
      ...(importantInstructions ? { important_instructions: importantInstructions } : {}),
      explore_categories: exploreCategories,
    };

    schemes.push(record);
    seenBaseSlugs.add(slug);
  }

  return schemes;
}

export function getAllSchemes(): SchemeRecord[] {
  return loadCatalog().schemes;
}

export function getBaseSchemesFromCache(): SchemeRecord[] {
  loadCatalog();
  return cachedBaseCatalog?.schemes || [];
}

export function getSchemeBySlug(slug: string): SchemeRecord | undefined {
  return loadCatalog().bySlug.get(slug);
}

export function getCatalogMeta(): SchemeCatalogMeta {
  return loadCatalog().meta;
}

export function getCatalogLoadError(): string | null {
  return loadCatalog().meta.load_error;
}

/**
 * Strips bulky full-text fields for paginated directory listings so API payloads stay fast.
 */
export function toSchemeListSummary<T extends SchemeRecord>(s: T): Omit<
  T,
  "details_full" | "benefits_full" | "eligibility_full" | "exclusions_full" | "documents_full" | "how_to_apply_full"
> {
  const {
    details_full: _d,
    benefits_full: _b,
    eligibility_full: _e,
    exclusions_full: _x,
    documents_full: _doc,
    how_to_apply_full: _h,
    ...rest
  } = s;
  return rest;
}

export interface SchemeFilterParams {
  q?: string;
  lang?: Lang;
  category?: string;
  state?: string;
  ministry?: string;
  eligibility?: string;
  include_central?: boolean;
  region_scope?: "all" | "regional" | "central";
  sort?: "relevance" | "name_asc" | "name_desc" | "benefit_desc";
  page?: number;
  limit?: number;
}

function tokenMatchesSet(tok: string, set: Set<string>, allowPrefix: boolean): boolean {
  if (set.has(tok)) return true;
  if (allowPrefix && tok.length >= 4) {
    for (const word of set) {
      if (word.startsWith(tok)) return true;
    }
  }
  return false;
}

function allTokensMatch(qTokens: string[], set: Set<string>, allowLastPrefix: boolean): boolean {
  if (qTokens.length === 0) return false;
  for (let i = 0; i < qTokens.length; i++) {
    const isLast = i === qTokens.length - 1;
    if (!tokenMatchesSet(qTokens[i], set, allowLastPrefix && isLast)) {
      return false;
    }
  }
  return true;
}

interface MatchResult {
  scheme: SchemeRecord;
  tier: number;
  subScore: number;
}

function scoreSchemeForDirectorySearch(
  scheme: SchemeRecord,
  doc: SchemeSearchDoc,
  qNorm: string,
  qCompact: string,
  qTokens: string[]
): MatchResult | null {
  if (!qNorm || qTokens.length === 0) return null;

  // Tier 1: Exact scheme name match
  if (doc.normTitle === qNorm || (qCompact.length >= 2 && doc.compactTitle === qCompact)) {
    return { scheme, tier: 1, subScore: 1000 };
  }

  // Tier 2: Exact alternative name, abbreviation, slug, or exact base scheme title
  if (
    doc.exactAliases.has(qNorm) ||
    doc.exactAliases.has(qCompact) ||
    doc.prefixAliases.has(qNorm) ||
    doc.prefixAliases.has(qCompact) ||
    doc.normSlug === qNorm ||
    doc.compactSlug === qCompact ||
    (doc.normBaseTitle && doc.normBaseTitle === qNorm)
  ) {
    const isExactSlugOrAlias =
      doc.exactAliases.has(qNorm) ||
      doc.exactAliases.has(qCompact) ||
      doc.normSlug === qNorm ||
      doc.compactSlug === qCompact;
    const isBaseExact = doc.normBaseTitle === qNorm;
    return {
      scheme,
      tier: 2,
      subScore: (isExactSlugOrAlias ? 900 : isBaseExact ? 850 : 800) - doc.normTitle.length * 0.01,
    };
  }

  // Tier 3: Partial scheme name (whole-phrase first, then all whole tokens in title)
  if (containsWholePhrase(doc.normTitle, qNorm)) {
    const startsBonus = doc.normTitle.startsWith(qNorm) ? 100 : 0;
    const lengthBonus = Math.max(0, 80 - doc.normTitle.length * 0.3);
    return { scheme, tier: 3, subScore: 600 + startsBonus + lengthBonus };
  }
  if (allTokensMatch(qTokens, doc.titleTokens, qTokens.length === 1 && qTokens[0].length >= 4)) {
    const coverage = (qTokens.length / Math.max(1, doc.titleTokenList.length)) * 100;
    return { scheme, tier: 3, subScore: 400 + coverage };
  }
  // Check exact title+slug combined match for multi-word queries like "pm kisan yojana"
  if (qTokens.length >= 2) {
    const titleAndAliasTokens = new Set<string>([
      ...doc.titleTokens,
      ...doc.normSlug.split(" ").filter(Boolean),
      ...Array.from(doc.exactAliases).flatMap((a) => a.split(" ")),
      ...Array.from(doc.prefixAliases),
    ]);
    if (allTokensMatch(qTokens, titleAndAliasTokens, false)) {
      return { scheme, tier: 3, subScore: 250 };
    }
  }

  // Tier 4: Ministry and department match
  if (doc.normMinistry) {
    if (containsWholePhrase(doc.normMinistry, qNorm)) {
      return { scheme, tier: 4, subScore: 500 };
    }
    if (allTokensMatch(qTokens, doc.ministryTokens, false)) {
      return { scheme, tier: 4, subScore: 300 };
    }
  }

  // Tier 5: State match
  if (doc.normState) {
    if (containsWholePhrase(doc.normState, qNorm)) {
      return { scheme, tier: 5, subScore: 500 };
    }
    if (allTokensMatch(qTokens, doc.stateTokens, false)) {
      return { scheme, tier: 5, subScore: 300 };
    }
  }

  // Tier 6: Description and relevant keywords (strict whole-phrase / whole-word matching)
  if (qNorm === "national scholarship portal") {
    if (doc.usesNspPhrase || doc.usesNspUrl) {
      const phraseHits = countPhraseOccurrences(doc.normFullDesc, qNorm);
      const inDetails = containsWholePhrase(doc.normDetails, qNorm) ? 40 : 0;
      const inHowTo = containsWholePhrase(doc.normHowToApply, qNorm) ? 25 : 0;
      const urlBonus = doc.usesNspUrl ? 20 : 0;
      return {
        scheme,
        tier: 6,
        subScore: (doc.usesNspPhrase ? 400 : 180) + Math.min(phraseHits, 5) * 15 + inDetails + inHowTo + urlBonus,
      };
    }
    return null;
  }

  if (containsWholePhrase(doc.normFullDesc, qNorm)) {
    const occ = Math.min(countPhraseOccurrences(doc.normFullDesc, qNorm), 6);
    const inDetails = containsWholePhrase(doc.normDetails, qNorm) ? 30 : 0;
    const inBenefits = containsWholePhrase(doc.normBenefits, qNorm) ? 20 : 0;
    const inElig = containsWholePhrase(doc.normEligibility, qNorm) ? 15 : 0;
    return { scheme, tier: 6, subScore: 300 + occ * 12 + inDetails + inBenefits + inElig };
  }

  // Allow whole-word multi-token match across description + metadata (only when ALL query words appear)
  if (qTokens.length >= 1 && allTokensMatch(qTokens, doc.combinedTokens, false)) {
    let score = 100;
    for (const tok of qTokens) {
      if (doc.titleTokens.has(tok)) score += 30;
      else if (doc.ministryTokens.has(tok)) score += 20;
      else if (doc.stateTokens.has(tok)) score += 18;
      else if (doc.fullDescTokens.has(tok)) score += 8;
    }
    return { scheme, tier: 6, subScore: score };
  }

  return null;
}

function parseBenefitNumericValue(benefitAmount: string): number {
  const m = /(?:₹|Rs\.?\s*)\s*([\d,]+(?:\.\d+)?)\s*(crores?|lakhs?|lacs?|thousands?)?/i.exec(benefitAmount || "");
  if (!m) return 0;
  const num = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(num)) return 0;
  const unit = (m[2] || "").toLowerCase();
  if (unit.startsWith("crore")) return num * 10_000_000;
  if (unit.startsWith("lakh") || unit.startsWith("lac")) return num * 100_000;
  if (unit.startsWith("thousand")) return num * 1_000;
  return num;
}

export function filterSchemes(params: SchemeFilterParams): {
  items: SchemeRecord[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  regional_count?: number;
  central_count?: number;
} {
  const catalog = loadCatalog();
  const rawQ = (params.q || "").trim();
  const qTokens = normalizeTokens(rawQ);
  const qNorm = qTokens.join(" ");
  const qCompact = toCompact(qNorm);

  const category = (params.category || "").trim().toLowerCase();
  const state = (params.state || "").trim().toLowerCase();
  const ministry = (params.ministry || "").trim().toLowerCase();
  const eligibility = (params.eligibility || "").trim().toLowerCase();
  const includeCentral = Boolean(params.include_central);
  const regionScope = params.region_scope || (includeCentral ? "all" : "regional");
  const sort = params.sort || "relevance";

  let filtered = catalog.schemes.filter((s) => s.active);

  if (category && category !== "all") {
    filtered = filtered.filter(
      (s) =>
        s.category.toLowerCase() === category ||
        (s.explore_categories || []).includes(category)
    );
  }

  let regionalCount: number | undefined;
  let centralScopeCount: number | undefined;

  if (state && state !== "all") {
    if (state === "central") {
      filtered = filtered.filter((s) => !s.is_state_scheme);
    } else {
      const regionDef = resolveRegionAlias(state);
      const validNames = new Set<string>(
        regionDef
          ? [normalizeForMatch(regionDef.name), normalizeForMatch(regionDef.query_name), ...regionDef.aliases.map(normalizeForMatch)]
          : [normalizeForMatch(state)]
      );
      const matchesRegion = (s: SchemeRecord) =>
        s.is_state_scheme &&
        (validNames.has(normalizeForMatch(s.state)) ||
          validNames.has(normalizeForMatch(s.state_or_ministry)));

      if (includeCentral || params.region_scope) {
        const regList = filtered.filter(matchesRegion);
        const cenList = filtered.filter((s) => !s.is_state_scheme);
        regionalCount = regList.length;
        centralScopeCount = cenList.length;
        if (regionScope === "regional") {
          filtered = regList;
        } else if (regionScope === "central") {
          filtered = cenList;
        } else {
          // Put State/UT schemes before Central schemes when showing all in a region
          filtered = [...regList, ...cenList];
        }
      } else {
        filtered = filtered.filter(matchesRegion);
      }
    }
  }

  if (ministry && ministry !== "all") {
    filtered = filtered.filter((s) => (s.ministry || "").toLowerCase() === ministry);
  }

  if (eligibility && eligibility !== "all") {
    filtered = filtered.filter((s) => {
      if ((s.eligibility_groups || []).includes(eligibility)) return true;
      const eligText = (s.eligibility_full || s.eligibility_summary || "").toLowerCase();
      return eligText.includes(eligibility);
    });
  }

  if (qTokens.length > 0) {
    const matches: MatchResult[] = [];
    const qLower = rawQ.toLowerCase();
    const hasIndicQ = /[\u0900-\u097F\u0980-\u09FF]/.test(qLower);

    for (const s of filtered) {
      const doc = catalog.searchDocs.get(s.slug);
      if (!doc) continue;
      let res = scoreSchemeForDirectorySearch(s, doc, qNorm, qCompact, qTokens);

      // Also match translated Hindi/Bengali titles, summaries, benefits, and eligibility records
      if (!res || hasIndicQ) {
        const trHi = getSchemeTranslation(s.slug, "hi");
        const trBn = getSchemeTranslation(s.slug, "bn");
        const trTitleText = `${trHi?.title || ""} ${trBn?.title || ""} ${s.title.hi || ""} ${s.title.bn || ""}`.toLowerCase();
        const trBodyText = [
          trHi?.summary, trHi?.benefit, trHi?.eligibility_summary, trHi?.state_or_ministry, trHi?.target_beneficiaries,
          trBn?.summary, trBn?.benefit, trBn?.eligibility_summary, trBn?.state_or_ministry, trBn?.target_beneficiaries,
        ].filter(Boolean).join(" ").toLowerCase();

        if (trTitleText.includes(qLower)) {
          res = { scheme: s, tier: 1, subScore: 950 };
        } else if (qTokens.every((t) => trTitleText.includes(t))) {
          res = { scheme: s, tier: 3, subScore: 550 };
        } else if (!res && trBodyText.includes(qLower)) {
          res = { scheme: s, tier: 6, subScore: 260 };
        } else if (!res && qTokens.every((t) => `${trTitleText} ${trBodyText}`.includes(t))) {
          res = { scheme: s, tier: 6, subScore: 180 };
        }
      }

      if (res) matches.push(res);
    }

    // Strict exact-match shield: when Tier 1 (exact scheme name) or Tier 2 (exact
    // abbreviation / alias / slug) matches exist, exclude unrelated schemes that only
    // mention the query in passing inside their description text (Tier 6).
    const hasExactOrAlias = matches.some((m) => m.tier <= 2);
    const finalMatches = hasExactOrAlias ? matches.filter((m) => m.tier <= 2) : matches;

    finalMatches.sort(
      (a, b) =>
        a.tier - b.tier ||
        b.subScore - a.subScore ||
        a.scheme.title.en.localeCompare(b.scheme.title.en)
    );
    filtered = finalMatches.map((x) => x.scheme);
  }

  const sortLang = params.lang || "en";
  const getSortTitle = (s: SchemeRecord) => {
    if (sortLang === "en") return s.title.en;
    const tr = getSchemeTranslation(s.slug, sortLang);
    if (tr?.title && hasDominantScript(tr.title, sortLang)) return tr.title;
    return s.title.en;
  };

  if (sort === "name_asc") {
    filtered = [...filtered].sort((a, b) => getSortTitle(a).localeCompare(getSortTitle(b), sortLang === "en" ? "en" : `${sortLang}-IN`));
  } else if (sort === "name_desc") {
    filtered = [...filtered].sort((a, b) => getSortTitle(b).localeCompare(getSortTitle(a), sortLang === "en" ? "en" : `${sortLang}-IN`));
  } else if (sort === "benefit_desc") {
    filtered = [...filtered].sort(
      (a, b) =>
        parseBenefitNumericValue(b.benefit_amount) - parseBenefitNumericValue(a.benefit_amount) ||
        getSortTitle(a).localeCompare(getSortTitle(b))
    );
  }

  const limit = Math.max(1, Math.min(100, Number(params.limit) || 20));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.max(1, Math.min(totalPages, Number(params.page) || 1));
  const start = (page - 1) * limit;

  return {
    items: filtered.slice(start, start + limit),
    total,
    page,
    limit,
    total_pages: totalPages,
    ...(regionalCount !== undefined ? { regional_count: regionalCount } : {}),
    ...(centralScopeCount !== undefined ? { central_count: centralScopeCount } : {}),
  };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "what", "which", "where",
  "when", "how", "can", "are", "you", "your", "our", "their", "about", "into", "over",
  "under", "some", "any", "get", "give", "tell", "need", "want", "help", "find", "show",
  "please", "scheme", "schemes", "government", "india", "indian", "yojana", "apply",
  "eligible", "eligibility", "there", "also", "likely", "would", "could", "will", "family",
  "am", "is", "in", "on", "of", "to", "a", "an", "my", "me", "i", "do", "does", "be",
]);

const QUERY_SYNONYMS: Record<string, string[]> = {
  student: ["student", "scholarship", "education", "school", "college", "matric", "fellowship"],
  छात्र: ["student", "scholarship", "education", "school", "college"],
  छात्रा: ["student", "scholarship", "women", "girl", "education"],
  विद्यार्थी: ["student", "scholarship", "education"],
  छात्रवृत्ति: ["scholarship", "student", "education", "fellowship"],
  ছাত্র: ["student", "scholarship", "education", "school", "college"],
  ছাত্রী: ["student", "scholarship", "women", "girl", "education"],
  শিক্ষার্থী: ["student", "scholarship", "education"],
  শিক্ষা: ["education", "scholarship", "student", "school", "college"],
  পড়াশোনা: ["education", "student", "scholarship", "school", "college"],
  বৃত্তি: ["scholarship", "student", "education", "fellowship"],
  স্কুল: ["school", "pre-matric", "student", "education"],
  কলেজ: ["college", "post-matric", "scholarship", "undergraduate"],
  farmer: ["farmer", "kisan", "agriculture", "agricultural", "crop", "cultivator", "irrigation"],
  किसान: ["farmer", "kisan", "agriculture", "crop"],
  कृषि: ["agriculture", "farmer", "crop"],
  কৃষক: ["farmer", "kisan", "agriculture", "crop"],
  কৃষি: ["agriculture", "farmer", "crop"],
  চাষি: ["farmer", "agriculture", "crop"],
  চাষ: ["farmer", "agriculture", "crop"],
  bpl: ["bpl", "below poverty", "poverty", "low income", "ews", "ration", "antyodaya"],
  गरीब: ["bpl", "below poverty", "low income", "ews"],
  बीपीएल: ["bpl", "below poverty", "ration"],
  বিপিএল: ["bpl", "below poverty", "ration"],
  গরিব: ["bpl", "below poverty", "low income", "ews"],
  দরিদ্র: ["bpl", "below poverty", "low income", "ews"],
  girl: ["girl", "women", "female", "daughter", "balika", "kanya", "mahila"],
  woman: ["women", "female", "girl", "mahila", "widow", "mother"],
  women: ["women", "female", "girl", "mahila", "widow", "mother"],
  बेटी: ["girl", "daughter", "women", "female"],
  महिला: ["women", "female", "mahila"],
  মেয়ে: ["girl", "women", "female"],
  মহিলা: ["women", "female", "mahila"],
  নারী: ["women", "female", "mahila"],
  কন্যা: ["girl", "daughter", "women", "female"],
  pension: ["pension", "old age", "senior citizen", "retirement", "elderly"],
  पेंशन: ["pension", "old age", "senior citizen"],
  পেনশন: ["pension", "old age", "senior citizen"],
  বার্ধক্য: ["old age", "pension", "senior citizen"],
  বৃদ্ধ: ["old age", "senior citizen", "pension"],
  health: ["health", "medical", "hospital", "ayushman", "insurance", "treatment"],
  स्वास्थ्य: ["health", "medical", "hospital"],
  इलाज: ["health", "medical", "hospital", "treatment"],
  স্বাস্থ্য: ["health", "medical", "hospital"],
  চিকিৎসা: ["health", "medical", "hospital", "treatment"],
  হাসপাতাল: ["health", "hospital", "medical", "ayushman"],
  বীমা: ["insurance", "health", "life"],
  house: ["housing", "house", "awas", "shelter", "home"],
  housing: ["housing", "house", "awas", "shelter"],
  आवास: ["housing", "house", "awas"],
  घर: ["housing", "house", "awas"],
  আবাস: ["housing", "house", "awas"],
  বাড়ি: ["housing", "house", "awas", "shelter"],
  ঘর: ["housing", "house", "awas"],
  loan: ["loan", "credit", "mudra", "subsidy", "business", "enterprise"],
  business: ["business", "msme", "enterprise", "entrepreneur", "startup", "loan"],
  ऋण: ["loan", "credit", "subsidy"],
  व्यापार: ["business", "msme", "enterprise", "loan"],
  ঋণ: ["loan", "credit", "subsidy"],
  ব্যবসা: ["business", "msme", "enterprise", "entrepreneur", "loan"],
  দোকান: ["business", "shop", "loan", "vendor"],
  widow: ["widow", "women", "pension", "destitute"],
  विधवा: ["widow", "women", "pension"],
  বিধবা: ["widow", "women", "pension"],
  disabled: ["disability", "disabled", "differently abled", "divyang", "pwd"],
  disability: ["disability", "disabled", "differently abled", "divyang", "pwd"],
  दिव्यांग: ["disability", "disabled", "divyang", "pwd"],
  প্রতিবন্ধী: ["disability", "disabled", "divyang", "pwd"],
  unemployed: ["unemployed", "youth", "employment", "skill", "training", "apprentice", "internship"],
  graduate: ["graduate", "undergraduate", "degree", "youth", "unemployed", "fellowship", "scholarship"],
  engineering: ["engineering", "technical", "btech", "degree", "college", "scholarship", "aicte", "pragati"],
  diploma: ["diploma", "polytechnic", "iti", "technical", "scholarship", "skill"],
  senior: ["senior citizen", "old age", "elderly", "pension", "retirement", "nsap"],
  elderly: ["senior citizen", "old age", "elderly", "pension", "retirement"],
  rural: ["rural", "village", "gramin", "panchayat", "livelihood", "mgnrega", "agriculture"],
  village: ["rural", "village", "gramin", "panchayat", "livelihood"],
  development: ["development", "livelihood", "infrastructure", "rural", "skill"],
  maternity: ["maternity", "pregnant", "mother", "women", "child", "nutrition"],
  pregnant: ["maternity", "pregnant", "mother", "women", "nutrition"],
  small: ["small", "micro", "msme", "vendor", "mudra", "business"],
  startup: ["startup", "entrepreneur", "msme", "innovation", "incubation"],
  ministry: ["ministry", "department", "central", "government"],
  sc: ["sc", "scheduled caste", "post-matric", "pre-matric", "scholarship", "social welfare"],
  st: ["st", "scheduled tribe", "tribal", "post-matric", "scholarship"],
  obc: ["obc", "backward class", "post-matric", "scholarship"],
  minority: ["minority", "minorities", "scholarship", "maulana", "begum"],
  solar: ["solar", "renewable", "electricity", "rooftop", "green"],
  legal: ["legal", "aid", "justice", "victim", "compensation"],
  tourism: ["tourism", "travel", "pilgrimage", "homestay", "hospitality"],
  transport: ["transport", "vehicle", "electric", "ev", "subsidy"],
  science: ["science", "technology", "research", "fellowship", "innovation"],
  technology: ["technology", "science", "digital", "research", "innovation"],
  environment: ["environment", "climate", "solar", "forest", "conservation"],
  बेरोजगार: ["unemployed", "youth", "employment", "skill"],
  বেকার: ["unemployed", "youth", "employment", "skill"],
  চাকরি: ["employment", "job", "skill", "training", "youth"],
  কর্মসংস্থান: ["employment", "job", "skill", "training"],
  ইঞ্জিনিয়ারিং: ["engineering", "technical", "college", "scholarship"],
  স্নাতক: ["graduate", "undergraduate", "college", "scholarship", "unemployed"],
  প্রবীণ: ["senior citizen", "old age", "pension", "elderly"],
  গ্রামীণ: ["rural", "village", "panchayat", "livelihood"],
  artisan: ["artisan", "weaver", "handloom", "handicraft", "craft", "vishwakarma"],
  कारीगर: ["artisan", "weaver", "handloom", "handicraft"],
  কারিগর: ["artisan", "weaver", "handloom", "handicraft"],
  পশ্চিমবঙ্গ: ["west bengal"],
  বাংলা: ["west bengal"],
  বিহার: ["bihar"],
  অসম: ["assam"],
  ওড়িশা: ["odisha"],
  उत्तर: ["uttar pradesh"],
  बिहार: ["bihar"],
  महाराष्ट्र: ["maharashtra"],
  बंगाल: ["west bengal"],
  राजस्थान: ["rajasthan"],
  तमिलनाडु: ["tamil nadu"],
  कर्नाटक: ["karnataka"],
  केरल: ["kerala"],
  गुजरात: ["gujarat"],
  मध्य: ["madhya pradesh"],
  झारखंड: ["jharkhand"],
  ओडिशा: ["odisha"],
  असम: ["assam"],
  पंजाब: ["punjab"],
  हरियाणा: ["haryana"],
};

/**
 * Semantic + metadata relevance retrieval over all active schemes in schemes.json.
 * Supports follow-up slug recall, multi-state comparisons, 18-domain category hints,
 * and EN/HI/BN Indic script matching.
 */
export function searchRelevantSchemesForQuery(opts: {
  query: string;
  history?: { role: "user" | "assistant"; content: string; cited_slugs?: string[] }[];
  profile?: CitizenProfile;
  limit?: number;
  explicitSlugs?: string[];
  categoryHints?: string[];
  stateHints?: string[];
  preferCentralAndState?: boolean;
  isComparison?: boolean;
}): SchemeRecord[] {
  const catalog = loadCatalog();
  const limit = Math.max(1, Math.min(12, opts.limit ?? 6));
  if (catalog.schemes.length === 0) return [];

  const bySlug = new Map(catalog.schemes.map((s) => [s.slug, s]));
  const recalled: SchemeRecord[] = [];
  const recalledSet = new Set<string>();
  for (const slug of opts.explicitSlugs || []) {
    const found = bySlug.get(slug);
    if (found && found.active && !recalledSet.has(found.slug)) {
      recalledSet.add(found.slug);
      recalled.push(found);
    }
  }

  const combinedUserText = [
    ...(opts.history || []).filter((h) => h.role === "user").slice(-2).map((h) => h.content),
    opts.query,
  ]
    .join(" ")
    .toLowerCase();

  // Extract ASCII and Indic word tokens
  const rawTokens = combinedUserText
    .split(/[\s,.;:!?()\[\]{}"'“”‘’/\\|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const expandedTerms = new Set<string>();
  for (const tok of rawTokens) {
    expandedTerms.add(tok);
    const syns = QUERY_SYNONYMS[tok];
    if (syns) {
      for (const s of syns) expandedTerms.add(s);
    }
  }

  // Enrich search with saved profile attributes (only when caller passes consented profile)
  const profileState = (opts.profile?.state || "").toLowerCase().trim();
  const statusOrOcc = `${opts.profile?.current_status || ""} ${opts.profile?.occupation || ""}`.toLowerCase();
  if (statusOrOcc.includes("student")) expandedTerms.add("student");
  if (statusOrOcc.includes("farmer")) expandedTerms.add("farmer");
  if (statusOrOcc.includes("artisan")) expandedTerms.add("artisan");
  if (statusOrOcc.includes("self_employed") || statusOrOcc.includes("business_owner")) expandedTerms.add("entrepreneur");
  if (statusOrOcc.includes("unemployed")) expandedTerms.add("unemployed");
  if (statusOrOcc.includes("daily_wage")) expandedTerms.add("labour");
  if (opts.profile?.gender === "female") expandedTerms.add("women");
  if (opts.profile?.marital_status === "widowed") expandedTerms.add("widow");
  if (opts.profile?.disability_status === "yes") {
    expandedTerms.add("disability");
    expandedTerms.add("divyang");
  }
  if (opts.profile?.social_category && !["general", "other", "prefer_not_to_say"].includes(opts.profile.social_category)) {
    expandedTerms.add(opts.profile.social_category);
  }
  if (opts.profile?.education_qualification) {
    if (["undergraduate", "postgraduate", "doctorate"].includes(opts.profile.education_qualification)) {
      expandedTerms.add("college");
      expandedTerms.add("scholarship");
    } else if (opts.profile.education_qualification === "class_12") {
      expandedTerms.add("post-matric");
    } else if (opts.profile.education_qualification === "below_class_10") {
      expandedTerms.add("pre-matric");
    }
  }
  if (opts.profile?.residence === "rural") expandedTerms.add("rural");
  if (opts.profile?.has_bpl_or_priority_card) expandedTerms.add("bpl");
  if (typeof opts.profile?.age === "number" && opts.profile.age >= 60) expandedTerms.add("senior");

  const terms = Array.from(expandedTerms);

  // Collect explicit state hints from caller + text + profile
  const hintedStatesLower = new Set<string>(
    (opts.stateHints || []).map((st) => st.toLowerCase().trim()).filter(Boolean)
  );
  for (const st of catalog.meta.states) {
    const stLower = st.name.toLowerCase();
    if (
      stLower.length >= 3 &&
      (combinedUserText.includes(stLower) || expandedTerms.has(stLower))
    ) {
      hintedStatesLower.add(stLower);
    }
  }
  const hasExplicitState = hintedStatesLower.size > 0;
  if (!hasExplicitState && profileState) {
    hintedStatesLower.add(profileState);
  }
  const effectiveStates = Array.from(hintedStatesLower);
  const categoryHintSet = new Set((opts.categoryHints || []).map((c) => c.toLowerCase().trim()).filter(Boolean));

  const qTokensNorm = normalizeTokens(opts.query);
  const qNorm = qTokensNorm.join(" ");
  const qCompact = toCompact(qNorm);

  // Tokens directly typed by user (for verifying fabricated named-scheme queries aren't answered as real)
  const distinctiveRawTokens = rawTokens.filter(
    (t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^(pm|cm|govt|gov|state|central|national|prakalpa|mission|abhiyan|portal|card|ticket|compare|difference|between|versus|vs|explain|simple|language|benefits?|documents?|apply|available)$/.test(t)
  );
  const hasExplicitSchemeFraming = /\b(yojana|yojna|scheme|prakalpa|mission|abhiyan)\b/i.test(opts.query);
  const hasAnyDomainSynonym = rawTokens.some((t) => Boolean(QUERY_SYNONYMS[t]));

  const scored: { scheme: SchemeRecord; score: number; matchedDistinctive: number }[] = [];

  for (const s of catalog.schemes) {
    if (!s.active) continue;
    const doc = catalog.searchDocs.get(s.slug);
    if (!doc) continue;
    const title = doc.normTitle;
    const hay = doc.normFullDesc;
    const somLower = (s.state_or_ministry || "").toLowerCase();
    const groups = s.eligibility_groups || [];
    const exploreCats = (s.explore_categories || []).map((c) => c.toLowerCase());

    let score = 0;

    // Prioritize exact scheme name, abbreviation, or slug matches (e.g. "PM-KISAN", "PMAY", "Kanyashree")
    if (qNorm.length >= 2) {
      if (doc.normTitle === qNorm || doc.compactTitle === qCompact) {
        score += 140;
      } else if (
        doc.exactAliases.has(qNorm) ||
        doc.exactAliases.has(qCompact) ||
        doc.prefixAliases.has(qNorm) ||
        doc.prefixAliases.has(qCompact) ||
        doc.normSlug === qNorm ||
        doc.compactSlug === qCompact
      ) {
        score += 115;
      } else if (containsWholePhrase(title, qNorm)) {
        score += 65;
      }
    }

    // Also detect named schemes mentioned inside longer comparison/explanation questions
    if (doc.compactSlug.length >= 4 && opts.query.toLowerCase().replace(/[^a-z0-9]/g, "").includes(doc.compactSlug)) {
      score += 45;
    }

    // Semantic category hint boost (connects broader welfare topics to real catalog categories)
    if (categoryHintSet.size > 0 && exploreCats.some((ec) => categoryHintSet.has(ec))) {
      score += 9;
    }

    for (const term of terms) {
      const normTerm = normalizeForMatch(term);
      if (!normTerm) continue;
      const isDirect = rawTokens.includes(term) || qTokensNorm.includes(normTerm);
      const weight = isDirect ? 2 : 1;
      if (doc.titleTokens.has(normTerm) || containsWholePhrase(title, normTerm)) {
        score += 10 * weight;
      } else if (
        doc.exactAliases.has(normTerm) ||
        doc.prefixAliases.has(normTerm) ||
        doc.normSlug === normTerm
      ) {
        score += 14 * weight;
      } else if (somLower.includes(normTerm)) {
        score += 7 * weight;
      } else if (groups.some((g) => g.includes(normTerm))) {
        score += 5 * weight;
      } else if (doc.fullDescTokens.has(normTerm) || containsWholePhrase(hay, normTerm)) {
        score += 2 * weight;
      }
    }

    // Track distinctive user tokens matching title/alias/slug
    let matchedDistinctive = 0;
    for (const dt of distinctiveRawTokens) {
      const ndt = normalizeForMatch(dt);
      if (!ndt) continue;
      if (
        doc.titleTokens.has(ndt) ||
        containsWholePhrase(title, ndt) ||
        doc.exactAliases.has(ndt) ||
        doc.normSlug.includes(ndt)
      ) {
        matchedDistinctive += 1;
      }
    }

    // Match translated Hindi/Bengali titles & summaries for Indic queries
    const trHi = getSchemeTranslation(s.slug, "hi");
    const trBn = getSchemeTranslation(s.slug, "bn");
    const trTitle = `${trHi?.title || ""} ${trBn?.title || ""}`.toLowerCase();
    const trDesc = `${trHi?.summary || ""} ${trHi?.benefit || ""} ${trBn?.summary || ""} ${trBn?.benefit || ""}`.toLowerCase();
    for (const tok of rawTokens) {
      if (tok.length >= 2 && /[\u0900-\u097F\u0980-\u09FF]/.test(tok)) {
        if (trTitle.includes(tok)) score += 28;
        else if (trDesc.includes(tok)) score += 8;
      }
    }

    // Geographic applicability scoring
    if (effectiveStates.length > 0) {
      const matchesTargetState = effectiveStates.some((st) => somLower === st || somLower.includes(st));
      if (matchesTargetState) {
        score += 14;
      } else if (!s.is_state_scheme) {
        score += opts.preferCentralAndState ? 10 : 4; // Central schemes apply nationwide
      } else if (score > 0 && hasExplicitState) {
        score = Math.max(0, score - 7);
      }
    } else if (!s.is_state_scheme && score > 0) {
      score += 3;
    }

    // Slight quality preference for records with rich verified details
    if (score > 0 && s.benefits_full && s.eligibility_full) {
      score += 1.5;
    }
    if (score > 0 && s.documents_full && s.how_to_apply_full) {
      score += 1;
    }

    // Boost category/title alignment for core benefit intents
    const askedPension = expandedTerms.has("pension");
    const askedAward = rawTokens.includes("award") || rawTokens.includes("awards") || rawTokens.includes("prize");
    if (askedPension) {
      if (s.category === "pension") score += 16;
      if (title.includes("pension")) score += 14;
    }
    if ((rawTokens.includes("scholarship") || rawTokens.includes("scholarships") || rawTokens.includes("fellowship")) && s.category === "education") {
      score += 12;
    }
    if (rawTokens.includes("engineering") && (hay.includes("engineering") || hay.includes("technical") || hay.includes("b.tech"))) {
      score += 14;
    }
    if (!askedAward && score > 0 && /\b(national award|vayoshreshtha samman|best district|best public sector)\b/.test(title)) {
      score = Math.max(0, score - 24);
    }

    // Avoid recommending retirement pensions to explicit students unless pension asked
    if (expandedTerms.has("student") && !askedPension && s.category === "pension") {
      score = Math.max(0, score - 12);
    }

    if (score >= 10) {
      scored.push({ scheme: s, score, matchedDistinctive });
    }
  }

  // Guard against invented/non-existent named schemes (e.g. "PM Space Rocket Free Ticket Yojana 2099")
  if (
    recalled.length === 0 &&
    hasExplicitSchemeFraming &&
    !hasAnyDomainSynonym &&
    categoryHintSet.size === 0 &&
    distinctiveRawTokens.length >= 2 &&
    scored.length > 0
  ) {
    const maxTitleMatches = Math.max(...scored.map((x) => x.matchedDistinctive));
    const minRequired = Math.min(2, Math.ceil(distinctiveRawTokens.length * 0.5));
    if (maxTitleMatches < minRequired) {
      return [];
    }
  }

  scored.sort((a, b) => b.score - a.score || a.scheme.title.en.localeCompare(b.scheme.title.en));

  // If comparing central vs state schemes, ensure balanced representation of both
  const out: SchemeRecord[] = [...recalled];
  const seen = new Set(recalled.map((r) => r.slug));

  if ((opts.preferCentralAndState || opts.isComparison) && effectiveStates.length > 0) {
    const centralPicks = scored.filter((x) => !x.scheme.is_state_scheme && !seen.has(x.scheme.slug)).slice(0, Math.ceil(limit / 2));
    const statePicks = scored
      .filter((x) => x.scheme.is_state_scheme && effectiveStates.some((st) => (x.scheme.state_or_ministry || "").toLowerCase().includes(st)) && !seen.has(x.scheme.slug))
      .slice(0, Math.ceil(limit / 2));
    const interleaved = Math.max(centralPicks.length, statePicks.length);
    for (let i = 0; i < interleaved && out.length < limit; i++) {
      if (statePicks[i] && !seen.has(statePicks[i].scheme.slug)) {
        seen.add(statePicks[i].scheme.slug);
        out.push(statePicks[i].scheme);
      }
      if (centralPicks[i] && !seen.has(centralPicks[i].scheme.slug) && out.length < limit) {
        seen.add(centralPicks[i].scheme.slug);
        out.push(centralPicks[i].scheme);
      }
    }
  }

  for (const item of scored) {
    if (out.length >= limit) break;
    if (!seen.has(item.scheme.slug)) {
      seen.add(item.scheme.slug);
      out.push(item.scheme);
    }
  }

  return out.slice(0, limit);
}
