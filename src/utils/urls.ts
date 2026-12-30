export function safeHttpUrl(raw?: string | null): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeExternalHref(raw?: string | null): boolean {
  return safeHttpUrl(raw) !== null;
}

export function getSafeHostname(raw?: string | null, fallback = ""): string {
  const safe = safeHttpUrl(raw);
  if (!safe) return fallback;
  try {
    return new URL(safe).hostname.replace(/^www\./, "");
  } catch {
    return fallback;
  }
}

export function isMySchemeInfoUrl(raw?: string | null): boolean {
  const host = getSafeHostname(raw).toLowerCase();
  return host === "myscheme.gov.in" || host.endsWith(".myscheme.gov.in");
}

export function getSchemeLinkLabel(
  url: string | null | undefined,
  lang: "en" | "hi" | "bn",
  linkInfo?: { link_type?: string; label_en?: string; label_hi?: string; label_bn?: string } | null
): string {
  if (linkInfo?.link_type) {
    if (lang === "hi" && linkInfo.label_hi) return linkInfo.label_hi;
    if (lang === "bn" && linkInfo.label_bn) return linkInfo.label_bn;
    if (linkInfo.label_en) return linkInfo.label_en;
  }
  if (isMySchemeInfoUrl(url)) {
    return lang === "hi"
      ? "myScheme पर देखें"
      : lang === "bn"
        ? "myScheme-এ দেখুন"
        : "View on myScheme";
  }
  return lang === "hi"
    ? "आधिकारिक पोर्टल पर आवेदन करें"
    : lang === "bn"
      ? "সরকারি পোর্টালে আবেদন করুন"
      : "Apply on Official Portal";
}

export const APP_NAME = "SchemeSaathi";

/**
 * Safely formats a stored verification timestamp for display in en-IN/hi-IN/bn-IN.
 * Returns null for missing, placeholder, invalid, or future dates so no bogus dates are shown.
 */
export function formatVerifiedDate(raw: string | null | undefined, lang: "en" | "hi" | "bn"): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^(?:not yet verified|pending|n\/a|none|null|undefined|invalid date)$/i.test(s)) return null;
  const parsed = Date.parse(s);
  if (!Number.isFinite(parsed)) return null;
  // Reject implausible future timestamps (> 24h ahead of current clock)
  if (parsed > Date.now() + 24 * 60 * 60 * 1000) return null;
  const locale = lang === "hi" ? "hi-IN" : lang === "bn" ? "bn-IN" : "en-IN";
  try {
    return new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(parsed));
  } catch {
    return null;
  }
}

export interface FormattedSourceDisplay {
  href: string | null;
  host: string;
  label: string;
  metaSuffix: string;
  isAvailable: boolean;
  isInvalid: boolean;
  isMyScheme: boolean;
}

/**
 * Builds a clean, localized source link representation without empty brackets,
 * fabricated hostnames, or undefined placeholders.
 */
export function formatSourceDisplay(opts: {
  url?: string | null;
  label?: string | null;
  verifiedDate?: string | null;
  lang: "en" | "hi" | "bn";
  linkInfo?: { link_type?: string; label_en?: string; label_hi?: string; label_bn?: string } | null;
}): FormattedSourceDisplay {
  const rawUrl = String(opts.url || "").trim();
  if (!rawUrl) {
    return {
      href: null,
      host: "",
      label:
        opts.lang === "hi"
          ? "आधिकारिक स्रोत अनुपलब्ध"
          : opts.lang === "bn"
            ? "সরকারি উৎস অনুপলব্ধ"
            : "Official source unavailable",
      metaSuffix: "",
      isAvailable: false,
      isInvalid: false,
      isMyScheme: false,
    };
  }
  const safe = safeHttpUrl(rawUrl);
  if (!safe) {
    return {
      href: null,
      host: "",
      label:
        opts.lang === "hi"
          ? "स्रोत लिंक सत्यापन आवश्यक"
          : opts.lang === "bn"
            ? "উৎসের লিংক যাচাই প্রয়োজন"
            : "Source link requires verification",
      metaSuffix: "",
      isAvailable: false,
      isInvalid: true,
      isMyScheme: false,
    };
  }
  const host = getSafeHostname(safe);
  const myScheme = isMySchemeInfoUrl(safe);
  const customLabel = String(opts.label || "").trim();
  const label = customLabel || getSchemeLinkLabel(safe, opts.lang, opts.linkInfo);
  const formattedDate = formatVerifiedDate(opts.verifiedDate, opts.lang);
  const parts = [host, formattedDate].filter(Boolean);
  const metaSuffix = parts.length > 0 ? `(${parts.join(", ")})` : "";
  return {
    href: safe,
    host,
    label,
    metaSuffix,
    isAvailable: true,
    isInvalid: false,
    isMyScheme: myScheme,
  };
}


