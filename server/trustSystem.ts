import dns from "node:dns/promises";
import net from "node:net";
import { isSafeHttpUrl, nowIso } from "./store.ts";
import type {
  LinkCheckStatus,
  ReportRecord,
  SchemeLinkCheckRecord,
  SchemeRecord,
  SchemeTrustMetadata,
  VerificationLabel,
} from "./types.ts";

const RECENT_VERIFICATION_DAYS = 180;

const KNOWN_OFFICIAL_DOMAINS = [
  "myscheme.gov.in",
  "scholarships.gov.in",
  "india.gov.in",
  "pmkisan.gov.in",
  "pmjay.gov.in",
  "pmayg.nic.in",
  "pmaymis.gov.in",
  "pfrda.org.in",
  "epfindia.gov.in",
  "mudra.org.in",
  "jansamarth.in",
  "nabard.org",
  "sidbi.in",
  "nsiindia.gov.in",
  "uidai.gov.in",
  "digilocker.gov.in",
  "umang.gov.in",
  "npci.org.in",
];

export function isOfficialGovernmentUrl(raw?: string | null): boolean {
  const s = String(raw || "").trim();
  if (!s || !isSafeHttpUrl(s)) return false;
  try {
    const host = new URL(s).hostname.toLowerCase().replace(/^www\./, "");
    if (
      host.endsWith(".gov.in") ||
      host.endsWith(".nic.in") ||
      host.endsWith(".ac.in") ||
      host.endsWith(".edu.in") ||
      host.endsWith(".gov")
    ) {
      return true;
    }
    return KNOWN_OFFICIAL_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function parseIsoDateMs(raw?: string | null): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function daysSince(ms: number): number {
  return (Date.now() - ms) / (1000 * 60 * 60 * 24);
}

function cleanUrl(raw?: string | null): string {
  const s = String(raw || "").trim();
  return s && isSafeHttpUrl(s) ? s : "";
}

/**
 * Computes honest, evidence-based trust metadata for any scheme record.
 * NEVER fabricates verification dates or government approval.
 */
export function computeSchemeTrust(
  scheme: SchemeRecord,
  linkCheck?: SchemeLinkCheckRecord | null,
  openReports: ReportRecord[] = []
): SchemeTrustMetadata {
  const officialWebsite = cleanUrl(scheme.official_website || scheme.source_url);
  const officialAppUrl = cleanUrl(scheme.apply_url || scheme.source_url);
  const hasGovSource = isOfficialGovernmentUrl(officialWebsite) || isOfficialGovernmentUrl(officialAppUrl);
  const responsibleBody = (scheme.department || scheme.state_or_ministry || scheme.ministry || "").trim();

  // Only accept explicit real dates — NEVER default to today's date
  const verifiedRaw = (scheme.last_verified_date || scheme.checked_at || "").trim();
  const verifiedMs = parseIsoDateMs(verifiedRaw);
  const lastVerifiedDate = verifiedMs !== null && verifiedMs <= Date.now() + 86_400_000 ? verifiedRaw : null;

  const pubRaw = (scheme.source_publication_date || "").trim();
  const pubMs = parseIsoDateMs(pubRaw);
  const sourcePublicationDate = pubMs !== null && pubMs <= Date.now() + 86_400_000 ? pubRaw : null;

  const missingFields: string[] = [];
  if (!officialWebsite) missingFields.push("official_website");
  if (!officialAppUrl) missingFields.push("official_application_url");
  if (!responsibleBody || responsibleBody === "Unspecified") missingFields.push("responsible_ministry");
  if (!sourcePublicationDate) missingFields.push("source_publication_date");
  if (!lastVerifiedDate) missingFields.push("last_verified_date");
  if (!scheme.details_full && !scheme.summary?.en) missingFields.push("description");
  if (!scheme.eligibility_full && !scheme.eligibility_summary) missingFields.push("eligibility");
  if (!scheme.benefits_full && !scheme.benefit?.en) missingFields.push("benefits");
  if (!scheme.documents_full && !(scheme.documents_required || []).some((d) => d && d !== "other")) {
    missingFields.push("documents");
  }
  if (!scheme.how_to_apply_full && !(scheme.application_steps || []).length) {
    missingFields.push("application_procedure");
  }

  // Outdated detection (explicit verification older than 180 days OR passed application deadline)
  let isOutdated = false;
  let outdatedReason: string | undefined;
  if (verifiedMs !== null && daysSince(verifiedMs) > RECENT_VERIFICATION_DAYS) {
    isOutdated = true;
    outdatedReason = `Last verified over ${RECENT_VERIFICATION_DAYS} days ago (${verifiedRaw}).`;
  }
  const deadlineMs = parseIsoDateMs(scheme.application_deadline);
  if (deadlineMs !== null && deadlineMs < Date.now() - 86_400_000) {
    isOutdated = true;
    outdatedReason = outdatedReason
      ? `${outdatedReason} Listed deadline (${scheme.application_deadline}) has passed.`
      : `Listed application deadline (${scheme.application_deadline}) has passed.`;
  }

  // Conflict detection (admin-flagged, open inaccuracy reports, date inversions, or scope mismatch)
  const conflictNotes: string[] = [];
  if (scheme.conflict_flagged) {
    conflictNotes.push(scheme.conflict_note?.trim() || "Administrator flagged conflicting details for review.");
  }
  if (openReports.length > 0) {
    const reasons = Array.from(new Set(openReports.map((r) => r.reason).filter(Boolean))).slice(0, 3);
    conflictNotes.push(
      `${openReports.length} open citizen report${openReports.length === 1 ? "" : "s"} (${reasons.join(", ")}).`
    );
  }
  const startMs = parseIsoDateMs(scheme.application_start_date);
  if (startMs !== null && deadlineMs !== null && deadlineMs < startMs) {
    conflictNotes.push("Application deadline is earlier than the listed start date.");
  }
  if (scheme.is_state_scheme && (!scheme.state || scheme.state === "All India")) {
    conflictNotes.push("Marked as a state scheme, but no specific state is assigned.");
  }
  if (officialWebsite && !isOfficialGovernmentUrl(officialWebsite)) {
    conflictNotes.push("Listed source website is not a recognized official government domain.");
  }

  const hasConflict = conflictNotes.length > 0;
  const isBrokenLink = linkCheck?.status === "broken";
  const hasCoreInfo = Boolean(
    (scheme.details_full || scheme.summary?.en) &&
      (scheme.eligibility_full || scheme.eligibility_summary || scheme.benefits_full || scheme.benefit?.en)
  );

  // Application status — never assume "open" without explicit admin verification or active dates
  let applicationStatus: "open" | "closed" | "unknown" = scheme.application_status || "unknown";
  if (!scheme.application_status && deadlineMs !== null && deadlineMs < Date.now() - 86_400_000) {
    applicationStatus = "closed";
  }

  // Determine exact applicable verification labels from the 5-label taxonomy
  const labels = new Set<VerificationLabel>();

  if (hasGovSource) {
    labels.add("official_source_linked");
  }
  if (lastVerifiedDate && !isOutdated && !hasConflict && !isBrokenLink) {
    labels.add("recently_verified");
  }
  if (!hasCoreInfo || (!officialWebsite && !officialAppUrl)) {
    labels.add("information_unavailable");
  }
  if (isBrokenLink || isOutdated || hasConflict || !hasGovSource || linkCheck?.status === "unreachable") {
    labels.add("verification_required");
  }
  if (applicationStatus === "unknown") {
    labels.add("application_status_unknown");
  }

  // Primary status chosen honestly by highest urgency / strongest evidence
  let primaryStatus: VerificationLabel;
  if (!hasCoreInfo || (!officialWebsite && !officialAppUrl)) {
    primaryStatus = "information_unavailable";
  } else if (isBrokenLink || hasConflict || isOutdated || !hasGovSource || linkCheck?.status === "unreachable") {
    primaryStatus = "verification_required";
  } else if (lastVerifiedDate && verifiedMs !== null && daysSince(verifiedMs) <= RECENT_VERIFICATION_DAYS) {
    primaryStatus = "recently_verified";
  } else if (hasGovSource) {
    primaryStatus = "official_source_linked";
  } else {
    primaryStatus = "verification_required";
  }

  let note = (scheme.verification_note || "").trim();
  if (!note) {
    if (primaryStatus === "recently_verified") {
      note = `Explicitly verified on ${lastVerifiedDate}${scheme.verified_by ? ` by ${scheme.verified_by}` : ""}. Confirm current deadlines on the official portal before applying.`;
    } else if (primaryStatus === "official_source_linked") {
      note = "Linked to an official government domain. No manual admin verification date has been recorded yet — confirm latest rules on the official portal.";
    } else if (primaryStatus === "information_unavailable") {
      note = "Key official information or source URLs are missing from this record. Do not rely on this entry without checking an official government portal.";
    } else {
      note = isBrokenLink
        ? "The latest automated check flagged a broken link. Administrator review is required."
        : hasConflict
          ? "Potential conflicting information or citizen issue reports require administrator review."
          : isOutdated
            ? outdatedReason || "Information may be outdated and requires re-verification."
            : "This record requires verification against an official government source.";
    }
  }

  return {
    official_name: scheme.title.en || scheme.slug,
    responsible_body: responsibleBody || "Unavailable",
    official_website: officialWebsite,
    official_application_url: officialAppUrl,
    is_official_gov_domain: hasGovSource,
    source_publication_date: sourcePublicationDate,
    last_verified_date: lastVerifiedDate,
    verified_by: scheme.verified_by || null,
    verification_status: primaryStatus,
    verification_labels: Array.from(labels),
    verification_note: note,
    application_status: applicationStatus,
    missing_fields: missingFields,
    is_outdated: isOutdated,
    ...(outdatedReason ? { outdated_reason: outdatedReason } : {}),
    has_conflict: hasConflict,
    conflict_notes: conflictNotes,
    open_reports_count: openReports.length,
    link_check: linkCheck
      ? {
          status: linkCheck.status,
          status_code: linkCheck.status_code,
          checked_at: linkCheck.checked_at,
          final_url: linkCheck.final_url,
          error: linkCheck.error,
          url: linkCheck.url,
        }
      : null,
    updated_at: scheme.updated_at || null,
  };
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const ver = net.isIP(normalized);
  if (ver === 4) {
    const parts = normalized.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16/12
    if (a === 192 && b === 168) return true; // private 192.168/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (ver === 6) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
    if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
      return true; // link-local
    }
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeOutboundUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL format.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// URLs are permitted.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Embedded credentials in URLs are not allowed.");
  }
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    throw new Error("Non-standard ports are blocked for safety.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Internal or local hostnames cannot be checked.");
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Private or loopback IP addresses cannot be checked.");
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length) {
    throw new Error("Could not resolve domain name.");
  }
  for (const addr of resolved) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error("Resolved address points to a restricted network range.");
    }
  }
  return parsed;
}

/**
 * Safely checks whether a scheme's official government URL responds reliably.
 * Uses strict outbound host validation, no credentials, manual redirects, and short timeouts.
 */
export async function checkSchemeOfficialUrl(opts: {
  slug: string;
  url: string;
  applyUrl?: string;
  checkedBy: string;
  timeoutMs?: number;
}): Promise<SchemeLinkCheckRecord> {
  const checkedAt = nowIso();
  const targetUrl = String(opts.url || "").trim();
  if (!targetUrl) {
    return {
      slug: opts.slug,
      url: "",
      apply_url: opts.applyUrl,
      status: "broken",
      error: "No official URL configured.",
      checked_at: checkedAt,
      checked_by: opts.checkedBy,
    };
  }

  let safeUrl: URL;
  try {
    safeUrl = await assertSafeOutboundUrl(targetUrl);
  } catch (err) {
    return {
      slug: opts.slug,
      url: targetUrl,
      apply_url: opts.applyUrl,
      status: "unreachable",
      error: err instanceof Error ? err.message : "URL failed safety check.",
      checked_at: checkedAt,
      checked_by: opts.checkedBy,
    };
  }

  const timeoutMs = opts.timeoutMs ?? 6500;
  const doProbe = async (method: "HEAD" | "GET"): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(safeUrl.toString(), {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "SchemeSaathi-LinkVerifier/1.0 (+public-info-checker)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        },
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let res = await doProbe("HEAD");
    if (res.status === 405 || res.status === 501 || res.status === 403) {
      // Some government portals block HEAD; try lightweight GET and cancel body immediately
      res = await doProbe("GET");
    }
    try {
      await res.body?.cancel();
    } catch {
      // ignore body cancel error
    }

    const code = res.status;
    let status: LinkCheckStatus;
    let finalUrl: string | undefined;
    let error: string | undefined;

    if (code >= 200 && code < 300) {
      status = "ok";
    } else if (code >= 300 && code < 400) {
      const location = res.headers.get("location");
      if (location) {
        try {
          const nextParsed = new URL(location, safeUrl.toString());
          finalUrl = isSafeHttpUrl(nextParsed.toString()) ? nextParsed.toString() : undefined;
        } catch {
          finalUrl = undefined;
        }
      }
      status = "redirect";
    } else if (code === 404 || code === 410 || code >= 500) {
      status = "broken";
      error = `Server responded with HTTP ${code}.`;
    } else if (code === 401 || code === 403 || code === 429) {
      status = "blocked";
      error = `Portal limited automated check (HTTP ${code}). Verify manually in browser.`;
    } else {
      status = "unreachable";
      error = `Unexpected HTTP ${code}.`;
    }

    return {
      slug: opts.slug,
      url: safeUrl.toString(),
      apply_url: opts.applyUrl,
      status,
      status_code: code,
      final_url: finalUrl,
      error,
      checked_at: checkedAt,
      checked_by: opts.checkedBy,
    };
  } catch (err) {
    const isAbort =
      (err instanceof Error && err.name === "AbortError") ||
      (typeof err === "object" && err !== null && (err as { name?: string }).name === "AbortError");
    return {
      slug: opts.slug,
      url: safeUrl.toString(),
      apply_url: opts.applyUrl,
      status: isAbort ? "timeout" : "unreachable",
      error: isAbort
        ? `Timed out after ${Math.round(timeoutMs / 1000)}s.`
        : err instanceof Error
          ? err.message.slice(0, 140)
          : "Network error while checking link.",
      checked_at: checkedAt,
      checked_by: opts.checkedBy,
    };
  }
}

export interface TrustDashboardSummary {
  total_schemes: number;
  with_official_sources: number;
  recently_verified: number;
  requiring_verification: number;
  information_unavailable: number;
  application_status_unknown: number;
  broken_links: number;
  checked_links: number;
  outdated_schemes: number;
  conflicting_schemes: number;
  missing_info_schemes: number;
  open_issue_reports: number;
  recently_updated_schemes: {
    slug: string;
    title: string;
    responsible_body: string;
    verification_status: VerificationLabel;
    last_verified_date: string | null;
    updated_at: string | null;
    updated_by?: string;
  }[];
}

export function computeTrustDashboardSummary(
  schemes: SchemeRecord[],
  linkChecks: Record<string, SchemeLinkCheckRecord>,
  reports: ReportRecord[]
): TrustDashboardSummary {
  const reportsBySlug = new Map<string, ReportRecord[]>();
  let openReportsTotal = 0;
  for (const r of reports) {
    if (r.status !== "open") continue;
    openReportsTotal += 1;
    const arr = reportsBySlug.get(r.scheme_slug) || [];
    arr.push(r);
    reportsBySlug.set(r.scheme_slug, arr);
  }

  let withOfficialSources = 0;
  let recentlyVerified = 0;
  let requiringVerification = 0;
  let infoUnavailable = 0;
  let appStatusUnknown = 0;
  let brokenLinks = 0;
  let checkedLinks = 0;
  let outdatedSchemes = 0;
  let conflictingSchemes = 0;
  let missingInfoSchemes = 0;

  const updatedList: TrustDashboardSummary["recently_updated_schemes"] = [];

  for (const s of schemes) {
    if (!s.active) continue;
    const lc = linkChecks[s.slug] || null;
    const reps = reportsBySlug.get(s.slug) || [];
    const trust = computeSchemeTrust(s, lc, reps);

    if (trust.is_official_gov_domain) withOfficialSources += 1;
    if (trust.verification_status === "recently_verified") recentlyVerified += 1;
    if (trust.verification_status === "verification_required") requiringVerification += 1;
    if (trust.verification_status === "information_unavailable") infoUnavailable += 1;
    if (trust.application_status === "unknown") appStatusUnknown += 1;
    if (lc) {
      checkedLinks += 1;
      if (lc.status === "broken") brokenLinks += 1;
    }
    if (trust.is_outdated) outdatedSchemes += 1;
    if (trust.has_conflict) conflictingSchemes += 1;
    if (trust.missing_fields.length > 0) missingInfoSchemes += 1;

    if (s.updated_at || trust.last_verified_date) {
      updatedList.push({
        slug: s.slug,
        title: s.title.en,
        responsible_body: trust.responsible_body,
        verification_status: trust.verification_status,
        last_verified_date: trust.last_verified_date,
        updated_at: s.updated_at || null,
        updated_by: s.updated_by || s.verified_by,
      });
    }
  }

  updatedList.sort((a, b) => {
    const aT = a.updated_at || a.last_verified_date || "";
    const bT = b.updated_at || b.last_verified_date || "";
    return bT.localeCompare(aT);
  });

  return {
    total_schemes: schemes.filter((s) => s.active).length,
    with_official_sources: withOfficialSources,
    recently_verified: recentlyVerified,
    requiring_verification: requiringVerification,
    information_unavailable: infoUnavailable,
    application_status_unknown: appStatusUnknown,
    broken_links: brokenLinks,
    checked_links: checkedLinks,
    outdated_schemes: outdatedSchemes,
    conflicting_schemes: conflictingSchemes,
    missing_info_schemes: missingInfoSchemes,
    open_issue_reports: openReportsTotal,
    recently_updated_schemes: updatedList.slice(0, 10),
  };
}
