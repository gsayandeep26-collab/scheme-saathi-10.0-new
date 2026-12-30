import bn from "./translations/bn.json";
import en from "./translations/en.json";
import hi from "./translations/hi.json";
import type { Lang } from "./types";

type DictValue = string | { [key: string]: DictValue };

const DICTIONARIES: Record<Lang, Record<string, DictValue>> = {
  en: en as Record<string, DictValue>,
  hi: hi as Record<string, DictValue>,
  bn: bn as Record<string, DictValue>,
};

function lookup(dict: Record<string, DictValue>, key: string): string | undefined {
  const parts = key.split(".");
  let current: DictValue | undefined = dict;
  for (const part of parts) {
    if (!current || typeof current === "string") return undefined;
    current = current[part];
  }
  return typeof current === "string" ? current : undefined;
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ""
  );
}

/**
 * Centralized dot-notation translator with fallback to English.
 * Supports {{var}} interpolation.
 */
export function t(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>
): string {
  const active = DICTIONARIES[lang] || DICTIONARIES.en;
  const resolved = lookup(active, key) ?? lookup(DICTIONARIES.en, key);
  if (resolved !== undefined) {
    return interpolate(resolved, vars);
  }
  return key;
}

export function tOptional(
  lang: Lang,
  key: string,
  fallback: string,
  vars?: Record<string, string | number>
): string {
  const active = DICTIONARIES[lang] || DICTIONARIES.en;
  const resolved = lookup(active, key) ?? lookup(DICTIONARIES.en, key);
  if (resolved !== undefined) {
    return interpolate(resolved, vars);
  }
  return interpolate(fallback, vars);
}

export function tCategory(lang: Lang, id: string, fallback?: string): string {
  return tOptional(lang, `explore_categories.${id}`, fallback || id);
}

export function tCategoryDesc(lang: Lang, id: string, fallback?: string): string {
  return tOptional(lang, `explore_category_desc.${id}`, fallback || "");
}

export function tEligibilityGroup(lang: Lang, id: string, fallback?: string): string {
  return tOptional(lang, `eligibility_groups.${id}`, fallback || id);
}

export function tState(lang: Lang, name: string): string {
  if (!name) return name;
  return tOptional(lang, `states.${name}`, name);
}

export function tField(lang: Lang, key: string, fallback?: string): string {
  return tOptional(lang, `fields.${key}`, fallback || key);
}

export function tFieldOption(lang: Lang, value: string, fallback?: string): string {
  return tOptional(lang, `field_options.${value}`, fallback || value);
}

export function tDocType(lang: Lang, id: string, fallback?: string): string {
  return tOptional(lang, `doc_types.${id}`, fallback || id);
}

export function tDocHint(lang: Lang, id: string, fallback?: string): string {
  return tOptional(lang, `doc_hints.${id}`, fallback || "");
}

export function tPortalSubtitle(lang: Lang, id: string, fallback?: string): string {
  return tOptional(lang, `portal_subtitles.${id}`, fallback || "");
}

export function langLabel(lang: Lang): string {
  if (lang === "hi") return "हिन्दी";
  if (lang === "bn") return "বাংলা";
  return "English";
}

export function speechLangCode(lang: Lang): string {
  if (lang === "hi") return "hi-IN";
  if (lang === "bn") return "bn-IN";
  return "en-IN";
}

export function formatNumber(lang: Lang, n: number): string {
  try {
    const locale = lang === "hi" ? "hi-IN" : lang === "bn" ? "bn-IN" : "en-IN";
    return n.toLocaleString(locale);
  } catch {
    return n.toLocaleString("en-IN");
  }
}

export function normalizeLangClient(input: unknown): Lang {
  if (input === "hi" || input === "bn" || input === "en") return input;
  return "en";
}
