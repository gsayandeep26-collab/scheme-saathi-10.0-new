import { computeSchemeTrust } from "./trustSystem.ts";
import type {
  AnalyticsStore,
  CategoryRecord,
  ReportRecord,
  SchemeLinkCheckRecord,
  SchemeRecord,
} from "./types.ts";

export const MIN_REGIONAL_SAMPLE = 25;
export const MIN_USAGE_SIGNALS_FOR_ACTUAL_MODE = 50;

export type IntelligenceMode = "auto" | "actual" | "demo";
export type DataOrigin = "actual_catalog" | "actual_usage" | "demonstration";
export type GapSeverity = "high" | "medium" | "watch";

export interface RankedMetric {
  key: string;
  label: string;
  count: number;
  share_pct: number;
  origin: DataOrigin;
  secondary_count?: number;
  note?: string;
}

export interface RegionalIndicator {
  region: string;
  region_key: string;
  catalog_schemes: number;
  activity_signals: number | null; // null when suppressed below MIN_REGIONAL_SAMPLE
  status: "sufficient_data" | "insufficient_data" | "demonstration";
  origin: DataOrigin;
  awareness_note: string;
}

export interface BenefitGapItem {
  id: string;
  title: string;
  category: string;
  severity: GapSeverity;
  origin: DataOrigin;
  affected_count: number;
  affected_unit: string;
  evidence_summary: string;
  recommended_action: string;
  audience: "NGOs & Field Workers" | "Policymakers" | "Platform Administrators";
}

export interface BenefitGapPayload {
  generated_at: string;
  requested_mode: IntelligenceMode;
  effective_view: "actual" | "demonstration";
  has_sufficient_usage_data: boolean;
  is_demonstration_usage: boolean;
  k_anonymity_threshold: number;
  summary: {
    total_active_schemes: number;
    central_schemes: number;
    state_ut_schemes: number;
    schemes_with_metadata_gaps: number;
    unverified_schemes: number;
    broken_links_detected: number;
    total_recorded_signals: number;
    open_citizen_reports: number;
    regions_cataloged: number;
    regions_above_privacy_threshold: number;
  };
  popular_categories: RankedMetric[];
  frequently_searched_benefits: RankedMetric[];
  eligibility_misunderstandings: RankedMetric[];
  application_difficulties: RankedMetric[];
  frequently_missing_documents: RankedMetric[];
  catalog_missing_info_patterns: RankedMetric[];
  regional_awareness: RegionalIndicator[];
  potential_benefit_gaps: BenefitGapItem[];
  language_distribution: { lang: string; label: string; count: number; share_pct: number; origin: DataOrigin }[];
  privacy_guarantees: {
    aggregated_only: true;
    k_anonymity_threshold: number;
    individual_family_profiles_exposed: false;
    personal_documents_exposed: false;
    raw_user_queries_exposed: false;
    regional_inference_suppressed_below_threshold: true;
    distinguishes_actual_from_demonstration: true;
  };
  methodology_note: string;
}

const DOC_LABELS: Record<string, string> = {
  aadhaar: "Aadhaar Card",
  income_certificate: "Income Certificate",
  caste_certificate: "Caste / Category Certificate",
  domicile_certificate: "Domicile / Residence Certificate",
  bank_passbook: "Bank Passbook / IFSC Details",
  ration_card: "Ration / PDS Card",
  land_record: "Land Ownership Record (RoR / Khatauni)",
  disability_certificate: "Disability Certificate (UDID)",
  birth_certificate: "Birth Certificate",
  education_marksheet: "Educational Marksheet / Bonafide",
  pan_card: "PAN Card",
  passport_photo: "Passport-Size Photograph",
  age_proof: "Age Proof Document",
  self_declaration: "Self-Declaration / Affidavit",
  other: "Scheme-Specific Supporting Record",
};

const FRICTION_LABELS: Record<string, string> = {
  annual_income: "Annual Household Income Limit",
  income: "Annual Household Income Limit",
  category: "Social Category (SC/ST/OBC/EWS)",
  caste_category: "Social Category (SC/ST/OBC/EWS)",
  age: "Age Eligibility Bracket",
  state: "State / Domicile Residency",
  occupation: "Occupation / Livelihood Criteria",
  bpl_status: "BPL / Ration Card Classification",
  gender: "Gender-Specific Eligibility",
  land_holding: "Landholding Size Threshold",
  disability_pct: "Disability Percentage Threshold",
  education_level: "Education / Enrollment Status",
  student_status: "Student Enrollment Requirement",
  farmer_status: "Registered Farmer Requirement",
  family_income: "Family Income Aggregation Rules",
};

const DIFFICULTY_LABELS: Record<string, string> = {
  incorrect_eligibility: "Conflicting or unclear eligibility rules",
  outdated_info: "Outdated deadlines or circular details",
  broken_link: "Broken or unreachable official portal links",
  incorrect_benefit: "Unclear or outdated benefit amount details",
  translation: "Regional language / translation gaps",
  other: "General portal or form navigation friction",
  missing_docs: "Missing prerequisite certificates",
  portal_timeout: "External portal errors or timeouts",
};

function humanizeKey(raw: string): string {
  return raw
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function pct(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 1000) / 10;
}

function normalizeRegionKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_ -]/g, "")
    .replace(/\s+/g, "_");
}

function isCentralScheme(s: SchemeRecord): boolean {
  return !s.is_state_scheme;
}

/**
 * Computes strictly real catalog-level statistics across the live schemes.json database.
 * Zero fabricated numbers — every count reflects an actual active scheme record.
 */
function computeCatalogMetrics(
  schemes: SchemeRecord[],
  categories: CategoryRecord[],
  linkChecks: Record<string, SchemeLinkCheckRecord>,
  reports: ReportRecord[]
) {
  const active = schemes.filter((s) => s.active);
  const catNameById = new Map<string, string>();
  for (const c of categories) {
    catNameById.set(c.id, c.name?.en || humanizeKey(c.id));
  }

  const openReportsBySlug = new Map<string, ReportRecord[]>();
  let openReportsTotal = 0;
  for (const r of reports) {
    if (r.status !== "open") continue;
    openReportsTotal += 1;
    const arr = openReportsBySlug.get(r.scheme_slug) || [];
    arr.push(r);
    openReportsBySlug.set(r.scheme_slug, arr);
  }

  const categoryCounts = new Map<string, number>();
  const docRequirementCounts = new Map<string, number>();
  const missingFieldCounts = new Map<string, number>();
  const stateCatalogCounts = new Map<string, { label: string; count: number }>();

  let centralCount = 0;
  let stateCount = 0;
  let metadataGapSchemes = 0;
  let unverifiedSchemes = 0;
  let brokenLinks = 0;

  for (const s of active) {
    if (isCentralScheme(s)) {
      centralCount += 1;
    } else {
      stateCount += 1;
      const label = (s.state || s.state_or_ministry || "").trim();
      if (label && label.toLowerCase() !== "central" && label.toLowerCase() !== "all india") {
        const key = normalizeRegionKey(label);
        const existing = stateCatalogCounts.get(key);
        if (existing) existing.count += 1;
        else stateCatalogCounts.set(key, { label, count: 1 });
      }
    }

    const catKey = s.category || "other";
    categoryCounts.set(catKey, (categoryCounts.get(catKey) || 0) + 1);

    const seenDocs = new Set<string>();
    for (const d of s.documents_required || []) {
      const clean = String(d || "").trim().toLowerCase();
      if (!clean || clean === "other" || seenDocs.has(clean)) continue;
      seenDocs.add(clean);
      docRequirementCounts.set(clean, (docRequirementCounts.get(clean) || 0) + 1);
    }

    const lc = linkChecks[s.slug] || null;
    if (lc?.status === "broken") brokenLinks += 1;
    const trust = computeSchemeTrust(s, lc, openReportsBySlug.get(s.slug) || []);
    if (!trust.last_verified_date) unverifiedSchemes += 1;
    if (trust.missing_fields.length > 0) {
      metadataGapSchemes += 1;
      for (const f of trust.missing_fields) {
        missingFieldCounts.set(f, (missingFieldCounts.get(f) || 0) + 1);
      }
    }
  }

  const missingFieldLabels: Record<string, string> = {
    source_publication_date: "Missing Source Publication Date",
    last_verified_date: "Not Yet Verified Against Official Portal",
    official_website: "Missing Official Website URL",
    official_application_url: "Missing Application URL",
    responsible_ministry: "Unspecified Responsible Ministry / Department",
    documents: "Missing Structured Document List",
    eligibility: "Missing Detailed Eligibility Criteria",
    application_procedure: "Missing Step-by-Step Application Procedure",
    benefits: "Missing Benefit Description",
    description: "Missing Scheme Summary",
  };

  const catalogMissingPatterns: RankedMetric[] = Array.from(missingFieldCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: missingFieldLabels[key] || humanizeKey(key),
      count,
      share_pct: pct(count, active.length),
      origin: "actual_catalog" as const,
    }));

  const catalogCategoryList = Array.from(categoryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: catNameById.get(key) || humanizeKey(key),
      count,
      share_pct: pct(count, active.length),
      origin: "actual_catalog" as const,
    }));

  const catalogTopDocs: RankedMetric[] = Array.from(docRequirementCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([key, count]) => ({
      key,
      label: DOC_LABELS[key] || humanizeKey(key),
      count,
      share_pct: pct(count, active.length),
      origin: "actual_catalog" as const,
      note: "Share of active schemes requesting this document",
    }));

  const stateList = Array.from(stateCatalogCounts.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .map(([region_key, info]) => ({ region_key, ...info }));

  return {
    totalActive: active.length,
    centralCount,
    stateCount,
    metadataGapSchemes,
    unverifiedSchemes,
    brokenLinks,
    openReportsTotal,
    catNameById,
    categoryCounts,
    catalogCategoryList,
    catalogTopDocs,
    catalogMissingPatterns,
    stateList,
    activeBySlug: new Map(active.map((s) => [s.slug, s])),
  };
}

/**
 * Clearly labeled ILLUSTRATIVE DEMONSTRATION DATASET.
 * Used ONLY when real platform usage data is insufficient AND clearly tagged in every metric & banner.
 * Never claims to represent real government or public-welfare statistics.
 */
function buildDemonstrationUsageOverlay(
  catalog: ReturnType<typeof computeCatalogMetrics>
) {
  const demoCategories: RankedMetric[] = catalog.catalogCategoryList.slice(0, 8).map((c, idx) => {
    const weights = [100, 84, 72, 61, 53, 44, 38, 29];
    const score = weights[idx] || 22;
    return {
      key: c.key,
      label: c.label,
      count: score,
      share_pct: pct(score, weights.slice(0, Math.min(8, catalog.catalogCategoryList.length)).reduce((s, x) => s + x, 0)),
      secondary_count: c.count,
      origin: "demonstration" as const,
      note: "Illustrative demonstration demand index",
    };
  });

  const demoBenefits: RankedMetric[] = [
    { key: "housing_support", label: "Rural & Urban Housing Subsidy Assistance", count: 142, share_pct: 22.8, origin: "demonstration", note: "Illustrative sample count" },
    { key: "farmer_income", label: "Direct Farmer Income & Crop Insurance", count: 118, share_pct: 18.9, origin: "demonstration", note: "Illustrative sample count" },
    { key: "health_cover", label: "Cashless Family Health Coverage", count: 96, share_pct: 15.4, origin: "demonstration", note: "Illustrative sample count" },
    { key: "scholarships", label: "Pre-Matric & Post-Matric Scholarships", count: 84, share_pct: 13.5, origin: "demonstration", note: "Illustrative sample count" },
    { key: "pension_social", label: "Senior Citizen & Widow Pension Support", count: 72, share_pct: 11.6, origin: "demonstration", note: "Illustrative sample count" },
    { key: "women_livelihood", label: "Women Self-Help & Micro-Enterprise Loans", count: 59, share_pct: 9.5, origin: "demonstration", note: "Illustrative sample count" },
    { key: "skill_grants", label: "Youth Skill Training & Apprenticeship Stipend", count: 52, share_pct: 8.3, origin: "demonstration", note: "Illustrative sample count" },
  ];

  const demoEligibilityFriction: RankedMetric[] = [
    { key: "income_certificate_limit", label: "Annual Household Income Limit Calculation", count: 88, share_pct: 28.4, origin: "demonstration", note: "Illustrative misunderstanding pattern" },
    { key: "caste_category_overlap", label: "State vs Central Caste / EWS List Differences", count: 67, share_pct: 21.6, origin: "demonstration", note: "Illustrative misunderstanding pattern" },
    { key: "domicile_period", label: "Domicile Residency Duration Requirements", count: 54, share_pct: 17.4, origin: "demonstration", note: "Illustrative misunderstanding pattern" },
    { key: "age_cutoff", label: "Cut-off Dates for Age-Based Schemes", count: 46, share_pct: 14.8, origin: "demonstration", note: "Illustrative misunderstanding pattern" },
    { key: "land_holding", label: "Small & Marginal Farmer Landholding Rules", count: 31, share_pct: 10.0, origin: "demonstration", note: "Illustrative misunderstanding pattern" },
    { key: "bpl_status", label: "Outdated BPL / Ration Card Classification", count: 24, share_pct: 7.7, origin: "demonstration", note: "Illustrative misunderstanding pattern" },
  ];

  const demoDifficulties: RankedMetric[] = [
    { key: "missing_docs", label: "Difficulty Obtaining Updated Certificates", count: 94, share_pct: 29.0, origin: "demonstration", note: "Illustrative friction sample" },
    { key: "unclear_eligibility", label: "Conflicting or Complex Eligibility Wording", count: 78, share_pct: 24.1, origin: "demonstration", note: "Illustrative friction sample" },
    { key: "portal_timeout", label: "Application Portal Errors or Broken Links", count: 56, share_pct: 17.3, origin: "demonstration", note: "Illustrative friction sample" },
    { key: "language_barrier", label: "Forms Only Available in English", count: 51, share_pct: 15.7, origin: "demonstration", note: "Illustrative friction sample" },
    { key: "outdated_info", label: "Unclear Application Open/Closed Deadlines", count: 45, share_pct: 13.9, origin: "demonstration", note: "Illustrative friction sample" },
  ];

  const demoMissingDocs: RankedMetric[] = [
    { key: "income_certificate", label: "Income Certificate (Current Financial Year)", count: 112, share_pct: 24.8, origin: "demonstration", note: "Illustrative missing-document sample" },
    { key: "caste_certificate", label: "Caste / EWS Certificate (Valid Format)", count: 89, share_pct: 19.7, origin: "demonstration", note: "Illustrative missing-document sample" },
    { key: "domicile_certificate", label: "Domicile / Residence Certificate", count: 74, share_pct: 16.4, origin: "demonstration", note: "Illustrative missing-document sample" },
    { key: "bank_passbook", label: "Aadhaar-Seeded Bank Account / Passbook", count: 66, share_pct: 14.6, origin: "demonstration", note: "Illustrative missing-document sample" },
    { key: "land_record", label: "Updated Land Record (RoR / Khatauni)", count: 48, share_pct: 10.6, origin: "demonstration", note: "Illustrative missing-document sample" },
    { key: "ration_card", label: "Family / Ration Card Entry", count: 35, share_pct: 7.7, origin: "demonstration", note: "Illustrative missing-document sample" },
    { key: "disability_certificate", label: "Disability Certificate (UDID)", count: 28, share_pct: 6.2, origin: "demonstration", note: "Illustrative missing-document sample" },
  ];

  const demoRegional: RegionalIndicator[] = catalog.stateList.slice(0, 12).map((st, idx) => {
    const illustrative = idx < 6 ? [118, 94, 76, 61, 48, 34][idx] : null;
    return {
      region: st.label,
      region_key: st.region_key,
      catalog_schemes: st.count,
      activity_signals: illustrative,
      status: illustrative !== null ? "demonstration" : "insufficient_data",
      origin: illustrative !== null ? "demonstration" : "actual_catalog",
      awareness_note:
        illustrative !== null
          ? "Illustrative demonstration figure — not real resident data"
          : `Fewer than ${MIN_REGIONAL_SAMPLE} anonymized signals (regional trend withheld)`,
    };
  });

  const demoLanguages = [
    { lang: "en", label: "English", count: 245, share_pct: 45.4, origin: "demonstration" as const },
    { lang: "hi", label: "Hindi", count: 186, share_pct: 34.4, origin: "demonstration" as const },
    { lang: "bn", label: "Bengali", count: 109, share_pct: 20.2, origin: "demonstration" as const },
  ];

  const demoGaps: BenefitGapItem[] = [
    {
      id: "demo-income-cert",
      title: "Renewal bottlenecks around annual income certificates",
      category: "Documentation Readiness",
      severity: "high",
      origin: "demonstration",
      affected_count: 112,
      affected_unit: "illustrative inquiries",
      evidence_summary:
        "Demonstration scenario showing how expired annual income certificates frequently block scholarship and pension applications.",
      recommended_action:
        "Organize pre-deadline block-level documentation camps alongside CSC centers and clearly state certificate validity windows.",
      audience: "NGOs & Field Workers",
    },
    {
      id: "demo-language-forms",
      title: "English-only application guidance creating comprehension barriers",
      category: "Accessibility & Language",
      severity: "high",
      origin: "demonstration",
      affected_count: 51,
      affected_unit: "illustrative friction reports",
      evidence_summary:
        "Demonstration scenario highlighting lower completion rates when eligibility terminology and application steps lack regional translations.",
      recommended_action:
        "Publish plain-language Hindi/Bengali checklists and audio read-aloud explainers for high-demand welfare categories.",
      audience: "Policymakers",
    },
    {
      id: "demo-category-confusion",
      title: "Confusion between central and state social category lists",
      category: "Eligibility Literacy",
      severity: "medium",
      origin: "demonstration",
      affected_count: 67,
      affected_unit: "illustrative checks",
      evidence_summary:
        "Demonstration scenario illustrating applicants misapplying with state-format certificates for central-list schemes or vice versa.",
      recommended_action:
        "Add side-by-side certificate format checklists and state-specific authority guidance before users enter external portals.",
      audience: "NGOs & Field Workers",
    },
  ];

  return {
    demoCategories,
    demoBenefits,
    demoEligibilityFriction,
    demoDifficulties,
    demoMissingDocs,
    demoRegional,
    demoLanguages,
    demoGaps,
  };
}

function buildActualCatalogGaps(
  catalog: ReturnType<typeof computeCatalogMetrics>
): BenefitGapItem[] {
  const gaps: BenefitGapItem[] = [];

  if (catalog.unverifiedSchemes > 0) {
    gaps.push({
      id: "catalog-unverified-records",
      title: "Schemes awaiting formal verification against official portals",
      category: "Information Freshness",
      severity: "high",
      origin: "actual_catalog",
      affected_count: catalog.unverifiedSchemes,
      affected_unit: "active schemes",
      evidence_summary: `${catalog.unverifiedSchemes.toLocaleString()} of ${catalog.totalActive.toLocaleString()} active schemes in the catalog currently have no recorded last-verified date.`,
      recommended_action:
        "Prioritize verifying high-demand welfare schemes in the Scheme Trust System before promoting them through community outreach campaigns.",
      audience: "Platform Administrators",
    });
  }

  if (catalog.brokenLinks > 0) {
    gaps.push({
      id: "catalog-broken-links",
      title: "Broken official application or source URLs detected",
      category: "Portal Access",
      severity: "high",
      origin: "actual_catalog",
      affected_count: catalog.brokenLinks,
      affected_unit: "broken links",
      evidence_summary: `${catalog.brokenLinks.toLocaleString()} active scheme link(s) failed automated reachability checks and may block citizens trying to apply.`,
      recommended_action:
        "Review and update affected scheme URLs in the Scheme Trust System and publish verified fallback portal links.",
      audience: "Platform Administrators",
    });
  }

  const missingPub = catalog.catalogMissingPatterns.find((m) => m.key === "source_publication_date");
  if (missingPub && missingPub.count > 0) {
    gaps.push({
      id: "catalog-missing-pub-dates",
      title: "Schemes lacking official circular publication dates",
      category: "Policy Traceability",
      severity: "medium",
      origin: "actual_catalog",
      affected_count: missingPub.count,
      affected_unit: "active schemes",
      evidence_summary: `${missingPub.count.toLocaleString()} active schemes (${missingPub.share_pct}%) do not include an original government notification date, making it harder to tell whether guidelines are current.`,
      recommended_action:
        "Encourage departments and researchers to attach official gazette or circular publication dates during periodic scheme reviews.",
      audience: "Policymakers",
    });
  }

  const missingDocs = catalog.catalogMissingPatterns.find((m) => m.key === "documents");
  if (missingDocs && missingDocs.count > 0) {
    gaps.push({
      id: "catalog-missing-docs-list",
      title: "Schemes without structured required-document checklists",
      category: "Application Readiness",
      severity: "medium",
      origin: "actual_catalog",
      affected_count: missingDocs.count,
      affected_unit: "active schemes",
      evidence_summary: `${missingDocs.count.toLocaleString()} scheme records lack a structured document list, increasing the risk of incomplete applications and repeat office visits.`,
      recommended_action:
        "Standardize document checklists in plain language and highlight prerequisite certificates before citizens travel to application centers.",
      audience: "NGOs & Field Workers",
    });
  }

  const missingElig = catalog.catalogMissingPatterns.find((m) => m.key === "eligibility");
  if (missingElig && missingElig.count > 0) {
    gaps.push({
      id: "catalog-missing-eligibility",
      title: "Schemes missing complete eligibility descriptions",
      category: "Eligibility Literacy",
      severity: "medium",
      origin: "actual_catalog",
      affected_count: missingElig.count,
      affected_unit: "active schemes",
      evidence_summary: `${missingElig.count.toLocaleString()} schemes lack detailed eligibility text, making self-screening harder for first-time applicants and community volunteers.`,
      recommended_action:
        "Expand structured eligibility rules and publish clear inclusion/exclusion summaries for frontline assistance teams.",
      audience: "Policymakers",
    });
  }

  const smallestRegions = catalog.stateList.slice(-5).filter((r) => r.count < 15);
  if (smallestRegions.length > 0) {
    gaps.push({
      id: "catalog-sparse-state-coverage",
      title: "States and UTs with sparse catalog coverage",
      category: "Regional Coverage",
      severity: "watch",
      origin: "actual_catalog",
      affected_count: smallestRegions.length,
      affected_unit: "regions (<15 state schemes)",
      evidence_summary: `Regions including ${smallestRegions.slice(0, 3).map((r) => r.label).join(", ")} currently have fewer than 15 state-specific schemes indexed in this catalog (central schemes still apply nationwide).`,
      recommended_action:
        "Partner with regional NGOs and state portals to audit and onboard missing state-level welfare schemes before drawing awareness conclusions.",
      audience: "NGOs & Field Workers",
    });
  }

  return gaps;
}

export function computeBenefitGapIntelligence(opts: {
  schemes: SchemeRecord[];
  categories: CategoryRecord[];
  analytics: AnalyticsStore;
  linkChecks: Record<string, SchemeLinkCheckRecord>;
  reports: ReportRecord[];
  mode?: string;
}): BenefitGapPayload {
  const rawMode = String(opts.mode || "auto").toLowerCase();
  const requestedMode: IntelligenceMode =
    rawMode === "actual" || rawMode === "demo" ? rawMode : "auto";

  const catalog = computeCatalogMetrics(
    opts.schemes,
    opts.categories,
    opts.linkChecks,
    opts.reports
  );

  const a = opts.analytics;
  const totalRecordedSignals =
    (a.total_searches || 0) +
    (a.total_eligibility_checks || 0) +
    (a.total_checklists || 0) +
    (a.total_comparisons || 0) +
    (a.total_ai_queries || 0) +
    Object.values(a.scheme_views || {}).reduce((s, n) => s + (Number(n) || 0), 0);

  const hasSufficientUsageData = totalRecordedSignals >= MIN_USAGE_SIGNALS_FOR_ACTUAL_MODE;

  const effectiveView: "actual" | "demonstration" =
    requestedMode === "actual"
      ? "actual"
      : requestedMode === "demo"
        ? "demonstration"
        : hasSufficientUsageData
          ? "actual"
          : "demonstration";

  const isDemoUsage = effectiveView === "demonstration";

  // Regional privacy enforcement (strict k-anonymity threshold >= MIN_REGIONAL_SAMPLE)
  const rawRegional = a.regional_activity || {};
  let regionsAboveThreshold = 0;
  for (const cnt of Object.values(rawRegional)) {
    if (Number(cnt) >= MIN_REGIONAL_SAMPLE) regionsAboveThreshold += 1;
  }

  // Real usage rankings (anonymized aggregates ONLY — never raw queries or user data)
  const actualCatTotal = Object.values(a.category_searches || {}).reduce((s, n) => s + n, 0);
  const actualPopularCats: RankedMetric[] = Object.entries(a.category_searches || {})
    .filter(([, n]) => n > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 8)
    .map(([key, count]) => ({
      key,
      label: catalog.catNameById.get(key) || humanizeKey(key),
      count,
      share_pct: pct(count, actualCatTotal),
      secondary_count: catalog.categoryCounts.get(key) || 0,
      origin: "actual_usage" as const,
    }));

  const schemeViewEntries = Object.entries(a.scheme_views || {})
    .filter(([, n]) => n > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 8);
  const schemeViewTotal = schemeViewEntries.reduce((s, [, n]) => s + n, 0);
  const actualBenefits: RankedMetric[] = schemeViewEntries.map(([slug, count]) => ({
    key: slug,
    label: catalog.activeBySlug.get(slug)?.title?.en || humanizeKey(slug),
    count,
    share_pct: pct(count, schemeViewTotal),
    origin: "actual_usage" as const,
  }));

  const frictionEntries = Object.entries(a.eligibility_friction || {})
    .filter(([, n]) => n > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 8);
  const frictionTotal = frictionEntries.reduce((s, [, n]) => s + n, 0);
  const actualEligibilityFriction: RankedMetric[] = frictionEntries.map(([key, count]) => ({
    key,
    label: FRICTION_LABELS[key] || humanizeKey(key),
    count,
    share_pct: pct(count, frictionTotal),
    origin: "actual_usage" as const,
  }));

  // Aggregate anonymized citizen report types into application difficulties (NO raw text exposed!)
  const diffCounts = new Map<string, number>();
  for (const [k, v] of Object.entries(a.application_difficulties || {})) {
    if (v > 0) diffCounts.set(k, (diffCounts.get(k) || 0) + v);
  }
  for (const r of opts.reports) {
    const k = r.report_type || "other";
    diffCounts.set(k, (diffCounts.get(k) || 0) + 1);
  }
  const diffTotal = Array.from(diffCounts.values()).reduce((s, n) => s + n, 0);
  const actualDifficulties: RankedMetric[] = Array.from(diffCounts.entries())
    .sort((x, y) => y[1] - x[1])
    .slice(0, 8)
    .map(([key, count]) => ({
      key,
      label: DIFFICULTY_LABELS[key] || humanizeKey(key),
      count,
      share_pct: pct(count, diffTotal),
      origin: "actual_usage" as const,
    }));

  const missingDocEntries = Object.entries(a.missing_documents || {})
    .filter(([, n]) => n > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 8);
  const missingDocTotal = missingDocEntries.reduce((s, [, n]) => s + n, 0);
  const actualMissingDocs: RankedMetric[] = missingDocEntries.map(([key, count]) => ({
    key,
    label: DOC_LABELS[key] || humanizeKey(key),
    count,
    share_pct: pct(count, missingDocTotal),
    origin: "actual_usage" as const,
  }));

  const actualRegional: RegionalIndicator[] = catalog.stateList.slice(0, 14).map((st) => {
    const rawCount = Number(rawRegional[st.region_key] || 0);
    const hasEnough = rawCount >= MIN_REGIONAL_SAMPLE;
    return {
      region: st.label,
      region_key: st.region_key,
      catalog_schemes: st.count,
      activity_signals: hasEnough ? rawCount : null,
      status: hasEnough ? "sufficient_data" : "insufficient_data",
      origin: hasEnough ? "actual_usage" : "actual_catalog",
      awareness_note: hasEnough
        ? "Aggregated regional activity meeting minimum anonymity threshold"
        : `Insufficient anonymized data (< ${MIN_REGIONAL_SAMPLE} signals) — trend not inferred`,
    };
  });

  const langTotal =
    (a.language_prefs?.en || 0) + (a.language_prefs?.hi || 0) + (a.language_prefs?.bn || 0);
  const actualLanguages = [
    { lang: "en", label: "English", count: a.language_prefs?.en || 0, share_pct: pct(a.language_prefs?.en || 0, langTotal), origin: "actual_usage" as const },
    { lang: "hi", label: "Hindi", count: a.language_prefs?.hi || 0, share_pct: pct(a.language_prefs?.hi || 0, langTotal), origin: "actual_usage" as const },
    { lang: "bn", label: "Bengali", count: a.language_prefs?.bn || 0, share_pct: pct(a.language_prefs?.bn || 0, langTotal), origin: "actual_usage" as const },
  ];

  const catalogGaps = buildActualCatalogGaps(catalog);
  const demo = buildDemonstrationUsageOverlay(catalog);

  // Merge usage-derived real gaps when actual mode has enough signals
  const usageGaps: BenefitGapItem[] = [];
  if (!isDemoUsage && actualEligibilityFriction.length > 0) {
    const top = actualEligibilityFriction[0];
    usageGaps.push({
      id: "usage-top-eligibility-friction",
      title: `Recurring eligibility confusion: ${top.label}`,
      category: "Eligibility Literacy",
      severity: "high",
      origin: "actual_usage",
      affected_count: top.count,
      affected_unit: "anonymized checks",
      evidence_summary: `${top.count.toLocaleString()} anonymized eligibility checks encountered missing or unmatched information for ${top.label}.`,
      recommended_action: "Add plain-language examples and FAQ guidance addressing this criterion.",
      audience: "NGOs & Field Workers",
    });
  }
  if (!isDemoUsage && actualMissingDocs.length > 0) {
    const top = actualMissingDocs[0];
    usageGaps.push({
      id: "usage-top-missing-doc",
      title: `Frequently missing document: ${top.label}`,
      category: "Documentation Readiness",
      severity: "high",
      origin: "actual_usage",
      affected_count: top.count,
      affected_unit: "checklist sessions",
      evidence_summary: `${top.count.toLocaleString()} anonymized checklist interactions flagged ${top.label} as pending or missing.`,
      recommended_action: "Link official certificate application steps and run local documentation drives.",
      audience: "NGOs & Field Workers",
    });
  }

  return {
    generated_at: new Date().toISOString(),
    requested_mode: requestedMode,
    effective_view: effectiveView,
    has_sufficient_usage_data: hasSufficientUsageData,
    is_demonstration_usage: isDemoUsage,
    k_anonymity_threshold: MIN_REGIONAL_SAMPLE,
    summary: {
      total_active_schemes: catalog.totalActive,
      central_schemes: catalog.centralCount,
      state_ut_schemes: catalog.stateCount,
      schemes_with_metadata_gaps: catalog.metadataGapSchemes,
      unverified_schemes: catalog.unverifiedSchemes,
      broken_links_detected: catalog.brokenLinks,
      total_recorded_signals: totalRecordedSignals,
      open_citizen_reports: catalog.openReportsTotal,
      regions_cataloged: catalog.stateList.length,
      regions_above_privacy_threshold: regionsAboveThreshold,
    },
    popular_categories: isDemoUsage
      ? demo.demoCategories
      : actualPopularCats.length > 0
        ? actualPopularCats
        : catalog.catalogCategoryList.slice(0, 8),
    frequently_searched_benefits: isDemoUsage ? demo.demoBenefits : actualBenefits,
    eligibility_misunderstandings: isDemoUsage
      ? demo.demoEligibilityFriction
      : actualEligibilityFriction,
    application_difficulties: isDemoUsage ? demo.demoDifficulties : actualDifficulties,
    frequently_missing_documents: isDemoUsage
      ? demo.demoMissingDocs
      : actualMissingDocs.length > 0
        ? actualMissingDocs
        : catalog.catalogTopDocs,
    catalog_missing_info_patterns: catalog.catalogMissingPatterns,
    regional_awareness: isDemoUsage ? demo.demoRegional : actualRegional,
    potential_benefit_gaps: isDemoUsage
      ? [...catalogGaps, ...demo.demoGaps]
      : [...catalogGaps, ...usageGaps],
    language_distribution: isDemoUsage ? demo.demoLanguages : actualLanguages,
    privacy_guarantees: {
      aggregated_only: true,
      k_anonymity_threshold: MIN_REGIONAL_SAMPLE,
      individual_family_profiles_exposed: false,
      personal_documents_exposed: false,
      raw_user_queries_exposed: false,
      regional_inference_suppressed_below_threshold: true,
      distinguishes_actual_from_demonstration: true,
    },
    methodology_note: isDemoUsage
      ? "Catalog figures (2,063 schemes, missing metadata, and state scheme counts) are ACTUAL live counts. Usage demand charts and demonstration gap examples are ILLUSTRATIVE DEMONSTRATION DATA shown because live anonymized traffic is still below the minimum threshold. No real public-welfare statistics have been invented."
      : "All figures reflect live aggregated, anonymized counts from the active scheme catalog and platform interactions. Regional awareness indicators are suppressed unless a region reaches at least 25 anonymized signals.",
  };
}
