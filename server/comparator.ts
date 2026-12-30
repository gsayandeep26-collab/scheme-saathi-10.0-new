import { evaluateEligibility } from "./eligibility.ts";
import { applyLocalizedOverlay } from "./schemeTranslations.ts";
import { findCommonDocuments, generateSchemeChecklist } from "./smartChecklist.ts";
import type {
  BalancedFinalRecommendation,
  CitizenProfile,
  ComparatorCriterionRow,
  ComparatorCriterionStatus,
  ComparatorDifferenceItem,
  ComparatorDocumentSummary,
  ComparatorSchemeColumn,
  ComparisonVoiceScript,
  CompatibilityCheckFactor,
  CompatibilityDecision,
  CompatibilityExcerpt,
  CompatibilityOutcome,
  CompatibilitySchemeEligibility,
  GuidedChoiceAnswers,
  GuidedRecommendationItem,
  GuidedRecommendationResult,
  Lang,
  SchemeComparisonResult,
  SchemeCompatibilityResult,
  SchemeRecord,
  SeparatedCompatibilityStatus,
  VoiceExplanationSection,
} from "./types.ts";

const NOT_AVAILABLE = "Please check the official portal for the latest information.";

function extractLaunchYear(scheme: SchemeRecord): string | null {
  const haystack = `${scheme.details_full || ""} ${scheme.summary.en || ""} ${scheme.title.en || ""}`;
  const m = haystack.match(/\b(?:launched|introduced|started|established|implemented|commenced|since)\s+(?:in|on|from|w\.?e\.?f\.?)?\s*(?:[A-Za-z]+\s+\d{1,2},?\s+)?((?:19|20)\d{2})\b/i);
  return m ? m[1] : null;
}

function detectApplicationMode(howToApply: string): "online" | "offline" | "both" | "unknown" {
  const t = howToApply.toLowerCase();
  if (!t.trim()) return "unknown";
  const hasOnline = /\b(online|portal|website|web\s*site|e-district|app|mobile app|digilocker|myscheme|apply online|submit online|url|https?:\/\/)\b/.test(t);
  const hasOffline = /\b(offline|in person|visit|office|district office|tehsil|panchayat|csc|common service|bank branch|post office|paper form|hard copy|physical form|submit the form at|block office|bdo|sdm|collector)\b/.test(t);
  if (hasOnline && hasOffline) return "both";
  if (hasOnline) return "online";
  if (hasOffline) return "offline";
  return "unknown";
}

function extractDeadlineAndFrequency(scheme: SchemeRecord): {
  opening_date: string;
  last_date: string;
  availability: string;
  renewal: string;
  status_note: string;
} {
  const text = `${scheme.how_to_apply_full || ""} ${scheme.important_instructions || ""} ${scheme.details_full || ""}`;
  const lower = text.toLowerCase();

  let opening_date = NOT_AVAILABLE;
  let last_date = NOT_AVAILABLE;
  const openMatch = text.match(/(?:opening date|starts?\s+(?:on|from)|applications?\s+open\s+(?:on|from))[:\s]+([^.;\n]{4,60})/i);
  if (openMatch) opening_date = `${openMatch[1].trim()} (confirm current cycle on official portal)`;
  const closeMatch = text.match(/(?:last date|deadline|closing date|apply before|due date)[:\s]+([^.;\n]{4,60})/i);
  if (closeMatch) last_date = `${closeMatch[1].trim()} (confirm current cycle on official portal)`;

  let availability = "Not specified — verify on official portal";
  if (/\b(continuous|throughout the year|round the year|any time|anytime|all year|open year)\b/.test(lower)) {
    availability = "Open / continuous application mentioned in record";
  } else if (/\b(annual|annually|every year|academic year|financial year|yearly)\b/.test(lower)) {
    availability = "Annual / yearly cycle mentioned";
  } else if (/\b(quarterly|monthly)\b/.test(lower)) {
    availability = "Periodic cycle mentioned — confirm current dates";
  }

  let renewal = "Not specified — verify on official portal";
  if (/\b(renew|renewal|re-?apply|every year|annual verification|life certificate)\b/.test(lower)) {
    renewal = "Renewal or periodic verification mentioned in record";
  } else if (/\b(one[\s-]*time)\b/.test(lower)) {
    renewal = "One-time assistance (no ongoing renewal noted)";
  }

  return {
    opening_date,
    last_date,
    availability,
    renewal,
    status_note: "Always verify current opening status and deadlines on the official government portal.",
  };
}

function extractFinancialConditions(scheme: SchemeRecord): {
  benefit_amount: string;
  frequency: string;
  duration: string;
  simultaneous_note: string;
  exclusions: string;
  conditional_note: string;
} {
  const combined = `${scheme.benefits_full || ""} ${scheme.benefit.en || ""} ${scheme.details_full || ""}`;
  const lower = combined.toLowerCase();

  let frequency = "Not specified in record";
  if (/\b(per month|monthly|every month|\/month)\b/.test(lower)) {
    frequency = "Monthly (recurring)";
  } else if (/\b(per annum|per year|annual|annually|yearly|every year|\/year)\b/.test(lower)) {
    frequency = "Annual / Yearly";
  } else if (/\b(instalment|installment|tranche|phase)\b/.test(lower)) {
    frequency = "Released in instalments";
  } else if (/\b(one[\s-]*time|lump\s*sum|lumpsum)\b/.test(lower)) {
    frequency = "One-time assistance";
  } else if (/\b(reimbursement|subsidy|loan|credit)\b/.test(lower)) {
    frequency = "Based on claim, loan, or subsidy terms";
  }

  let duration = "Not specified in record";
  const durMatch = combined.match(/\b(for\s+(?:a\s+)?(?:period\s+of\s+)?\d+\s+(?:months?|years?)|up to\s+\d+\s+(?:months?|years?)|lifetime|till\s+(?:death|age\s+\d+|completion))\b/i);
  if (durMatch) duration = durMatch[1].trim();

  let simultaneous_note = "Not specified — verify whether other schemes can be combined";
  if (/\b(cannot avail|not eligible if|already availing|duplicate|other scholarship|same purpose|simultaneous|in receipt of another)\b/i.test(`${scheme.exclusions_full || ""} ${scheme.eligibility_full || ""}`)) {
    simultaneous_note = "Restrictions on combining with similar schemes are mentioned in the record — check exclusions carefully.";
  }

  const conditional_note = /\b(subject to|depending on|depends on|as per|category|income|course|percentage|eligible)\b/.test(lower)
    ? "Actual benefit may depend on category, income, course, or verified eligibility conditions."
    : "Final amount and disbursement are governed by official scheme guidelines.";

  return {
    benefit_amount: scheme.benefit_amount || "See official portal",
    frequency,
    duration,
    simultaneous_note,
    exclusions: scheme.exclusions_full
      ? scheme.exclusions_full.slice(0, 320).trim() + (scheme.exclusions_full.length > 320 ? "…" : "")
      : "No separate exclusions section provided — verify full guidelines on official portal.",
    conditional_note,
  };
}

function extractBenefitHighlights(scheme: SchemeRecord): {
  category_flags: string[];
  summary: string;
} {
  const text = `${scheme.benefits_full || ""} ${scheme.benefit.en || ""} ${scheme.details_full || ""}`.toLowerCase();
  const flags: string[] = [];
  if (/\b(scholarship|tuition|stipend|fellowship|education|book|hostel|school|college)\b/.test(text)) flags.push("Educational support");
  if (/\b(pension|old age|monthly allowance|widow pension)\b/.test(text)) flags.push("Pension / recurring income");
  if (/\b(insurance|cover|coverage|sum assured|hospital|cashless|treatment|medical|health)\b/.test(text)) flags.push("Health / insurance cover");
  if (/\b(house|housing|pucca|home loan|shelter|awas)\b/.test(text)) flags.push("Housing assistance");
  if (/\b(subsidy|subsidised|subsidized|interest subvention|concession)\b/.test(text)) flags.push("Subsidy");
  if (/\b(loan|credit|finance|collateral|mudra|capital)\b/.test(text)) flags.push("Loan / credit");
  if (/\b(grant|financial assistance|cash|dbt|incentive|award|rupees|₹|rs\.)\b/.test(text)) flags.push("Direct financial assistance");
  if (/\b(training|skill|internship|apprentice|employment|job)\b/.test(text)) flags.push("Skill / employment support");
  if (/\b(farmer|crop|seed|irrigation|agriculture|livestock|fertilizer)\b/.test(text)) flags.push("Farmer / agricultural support");
  if (flags.length === 0) flags.push("Welfare / scheme assistance");

  return {
    category_flags: flags,
    summary: (scheme.benefits_full || scheme.benefit.en || "").slice(0, 380).trim(),
  };
}

function evaluateCriterionCell(
  scheme: SchemeRecord,
  kind:
    | "age"
    | "income"
    | "state"
    | "social_category"
    | "education"
    | "student_employment"
    | "occupation"
    | "gender"
    | "residence_area"
    | "disability"
): { status: ComparatorCriterionStatus; detail: string; simple_detail: string } {
  const eligText = `${scheme.eligibility_full || ""} ${scheme.eligibility_summary || ""} ${scheme.details_full || ""}`;
  const lower = eligText.toLowerCase();
  const hasEligData = (scheme.eligibility_full || "").trim().length > 15 || (scheme.eligibility_summary || "").trim().length > 15;

  if (!hasEligData && kind !== "state") {
    return {
      status: "unavailable",
      detail: "Information unavailable in stored record.",
      simple_detail: "Not listed here — check the official website.",
    };
  }

  switch (kind) {
    case "age": {
      const range = eligText.match(/(?:between\s+)?(\d{1,2})\s*(?:to|-|and|–)\s*(\d{1,2})\s*years/i);
      if (range) {
        return {
          status: "required",
          detail: `Age ${range[1]} to ${range[2]} years mentioned`,
          simple_detail: `You should be between ${range[1]} and ${range[2]} years old.`,
        };
      }
      const min = eligText.match(/(?:minimum age|at least|aged?\s+above|not less than|more than)\s*(\d{1,2})\s*years?/i);
      const max = eligText.match(/(?:maximum age|below|under|not more than|up to)\s*(\d{1,2})\s*years?/i);
      if (min || max) {
        const parts = [];
        if (min) parts.push(`min ${min[1]} yrs`);
        if (max) parts.push(`max ${max[1]} yrs`);
        return {
          status: "required",
          detail: `Age limit: ${parts.join(", ")}`,
          simple_detail: `Age rule applies (${parts.join(", ")}).`,
        };
      }
      if (/\bsenior citizen\b/.test(lower)) {
        return { status: "required", detail: "Senior citizen age criteria apply", simple_detail: "For older citizens (check exact age limit)." };
      }
      return {
        status: "unavailable",
        detail: "No specific age limit stated — verify on official portal",
        simple_detail: "Age limit not clearly listed — check official portal.",
      };
    }

    case "income": {
      const match = eligText.match(/(?:income|earning)[^.;\n]{0,65}?(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d+)?(?:\s*(?:lakh|lac|crore|per annum|p\.a\.|annually))?/i);
      if (match) {
        const clean = match[0].trim();
        return {
          status: "required",
          detail: clean.length > 110 ? clean.slice(0, 107) + "…" : clean,
          simple_detail: `Family yearly income limit applies: ${clean.length > 90 ? clean.slice(0, 87) + "…" : clean}`,
        };
      }
      if (/\b(bpl|below poverty line|ews|economically weaker|low income|income certificate|priority household)\b/.test(lower)) {
        return {
          status: "conditional",
          detail: "BPL / EWS / low-income criteria mentioned",
          simple_detail: "Meant for low-income or priority families — confirm exact limit.",
        };
      }
      return {
        status: "unavailable",
        detail: "Income limit not specified — do not assume unrestricted",
        simple_detail: "Income rule not listed — check official portal.",
      };
    }

    case "state": {
      if (scheme.is_state_scheme) {
        return {
          status: "required",
          detail: `Resident of ${scheme.state || scheme.state_or_ministry}`,
          simple_detail: `You usually need to live in ${scheme.state || scheme.state_or_ministry}.`,
        };
      }
      return {
        status: "not_required",
        detail: "Central scheme — open across India (subject to scheme rules)",
        simple_detail: "Available across India if other rules are met.",
      };
    }

    case "social_category": {
      const cats: string[] = [];
      if (/\b(scheduled caste|\bsc\b)\b/.test(lower)) cats.push("SC");
      if (/\b(scheduled tribe|\bst\b)\b/.test(lower)) cats.push("ST");
      if (/\bobc\b/.test(lower)) cats.push("OBC");
      if (/\bews\b/.test(lower)) cats.push("EWS");
      if (/\bminority|minorities\b/.test(lower)) cats.push("Minority");
      if (cats.length > 0) {
        const isOnly = /\b(only|belonging to|must belong)\b/.test(lower);
        return {
          status: isOnly ? "required" : "conditional",
          detail: `Mentions ${cats.join(" / ")} category`,
          simple_detail: `Special rules mention ${cats.join(" / ")} families — check if open to others.`,
        };
      }
      return {
        status: "unavailable",
        detail: "No category restriction stated — verify on official portal",
        simple_detail: "Category rule not specified here.",
      };
    }

    case "education": {
      const eduMatch = eligText.match(/\b(10th|12th|10\+2|matric|higher secondary|diploma|graduate|undergraduate|post\s*graduate|phd|doctorate|class\s*\d+|studying in|passed|literate)\b[^.;\n]{0,50}/i);
      if (eduMatch) {
        return {
          status: "required",
          detail: eduMatch[0].trim(),
          simple_detail: `Education condition mentioned: ${eduMatch[0].trim()}`,
        };
      }
      return {
        status: "unavailable",
        detail: "No education qualification listed",
        simple_detail: "Education level not specified.",
      };
    }

    case "student_employment": {
      if (/\b(student|enrolled in|pursuing|school|college|university|scholar)\b/.test(lower)) {
        return {
          status: "required",
          detail: "Applicant must be a student / enrolled learner",
          simple_detail: "You need to be studying in a school, college, or institute.",
        };
      }
      if (/\b(unemployed|job seeker|registered with employment exchange)\b/.test(lower)) {
        return {
          status: "conditional",
          detail: "Unemployed / job-seeker condition mentioned",
          simple_detail: "Targeted at people currently looking for work.",
        };
      }
      if (/\b(self[\s-]*employed|salaried|employee|worker|employed)\b/.test(lower)) {
        return {
          status: "conditional",
          detail: "Employment status condition mentioned",
          simple_detail: "Check whether employed or self-employed status is required.",
        };
      }
      return {
        status: "unavailable",
        detail: "Student/employment requirement not specified",
        simple_detail: "Student/work status not listed.",
      };
    }

    case "occupation": {
      const occs: string[] = [];
      if (/\bfarmer|cultivator|kisan|landholder|agricultur/i.test(lower)) occs.push("Farmer");
      if (/\bartisan|weaver|craftsman|handloom|vendor|hawker/i.test(lower)) occs.push("Artisan / Vendor");
      if (/\bentrepreneur|msme|business|startup|enterprise|industrial/i.test(lower)) occs.push("Business / MSME");
      if (/\bfisherm[ae]n|fisher/i.test(lower)) occs.push("Fisherfolk");
      if (/\blabou?r|construction worker|unorganized worker|unorganised worker/i.test(lower)) occs.push("Worker / Labour");
      if (/\bteacher|faculty|researcher/i.test(lower)) occs.push("Teacher / Researcher");
      if (occs.length > 0) {
        return {
          status: "required",
          detail: occs.join(", "),
          simple_detail: `Mainly for: ${occs.join(", ")}.`,
        };
      }
      return {
        status: "unavailable",
        detail: "No specific occupation restriction listed",
        simple_detail: "Specific job type not listed.",
      };
    }

    case "gender": {
      if (/\b(only women|only female|girl child|widow|pregnant|lactating|maternity|woman entrepreneur|female applicant|girls only)\b/.test(lower)) {
        return {
          status: "required",
          detail: "Female / girl child / women-specific criteria",
          simple_detail: "Specifically meant for women, mothers, or girl children.",
        };
      }
      if (/\b(women|female|girl)\b/.test(lower)) {
        return {
          status: "conditional",
          detail: "Includes specific provisions or priority for women/girls",
          simple_detail: "Has special benefits or rules for women/girls — verify details.",
        };
      }
      return {
        status: "unavailable",
        detail: "No gender restriction stated — verify on official portal",
        simple_detail: "Gender rule not specified.",
      };
    }

    case "residence_area": {
      const rural = /\brural|gram panchayat|village\b/.test(lower);
      const urban = /\burban|municipality|city|town\b/.test(lower);
      if (rural && !urban) {
        return { status: "required", detail: "Rural areas", simple_detail: "Mainly for families living in villages (rural areas)." };
      }
      if (urban && !rural) {
        return { status: "required", detail: "Urban areas", simple_detail: "Mainly for families living in towns or cities (urban areas)." };
      }
      if (rural && urban) {
        return { status: "not_required", detail: "Both rural & urban areas mentioned", simple_detail: "Covers both villages and cities." };
      }
      return { status: "unavailable", detail: "Rural/urban scope not stated", simple_detail: "Village/city rule not specified." };
    }

    case "disability": {
      if (/\b(person with disabilit|pwd|divyang|benchmark disabilit|handicapped|udid|visually impaired|locomotor|hearing impaired)\b/.test(lower)) {
        const isOnly = /\b(only|must be a person with|minimum 40%|40% or more)\b/.test(lower);
        return {
          status: isOnly ? "required" : "conditional",
          detail: "Disability-related eligibility or concession mentioned",
          simple_detail: "Includes disability rules or extra support — check minimum %.",
        };
      }
      return { status: "unavailable", detail: "No disability-specific rule listed", simple_detail: "Disability rule not specified." };
    }
  }
}

function buildCoreMotive(scheme: SchemeRecord): {
  why_introduced: string;
  problem_solved: string;
  primary_beneficiary: string;
  objective: string;
} {
  const details = (scheme.details_full || scheme.summary.en || "").replace(/\s+/g, " ").trim();
  const firstSentence = details.split(/(?<=[.!?])\s+/)[0] || scheme.summary.en || "";
  const groups = (scheme.eligibility_groups || []).length > 0
    ? scheme.eligibility_groups!.map((g) => g.replace(/_/g, " ")).join(", ")
    : "Eligible Indian citizens meeting official scheme criteria";

  const problemSolved =
    firstSentence.length > 220 ? firstSentence.slice(0, 217) + "…" : firstSentence || NOT_AVAILABLE;

  return {
    why_introduced: `Offered by ${scheme.state_or_ministry || scheme.ministry} under ${scheme.category.replace(/_/g, " ")}.`,
    problem_solved: problemSolved,
    primary_beneficiary: groups,
    objective: (scheme.benefit.en || scheme.benefit_amount || "Check official scheme portal").slice(0, 220),
  };
}

function buildBiggestDifferences(columns: ComparatorSchemeColumn[]): ComparatorDifferenceItem[] {
  const diffs: ComparatorDifferenceItem[] = [];
  if (columns.length < 2) return diffs;

  // 1. Focus / Category
  const categories = new Set(columns.map((c) => c.category.toLowerCase()));
  if (categories.size > 1) {
    diffs.push({
      id: "diff-category",
      label: "Main Focus",
      summary: columns
        .map((c) => `${c.short_label} focuses on ${c.category.replace(/_/g, " ")}`)
        .join(", while ") + ".",
    });
  } else {
    diffs.push({
      id: "diff-purpose",
      label: "Core Purpose",
      summary: `All selected schemes fall under ${columns[0].category.replace(/_/g, " ")}, but their target objectives differ: ${columns.map((c) => `${c.short_label} (${c.purpose.primary_beneficiary})`).join(" vs. ")}.`,
    });
  }

  // 2. Central vs State coverage
  const levels = new Set(columns.map((c) => (c.is_state_scheme ? `State (${c.state})` : "Central (All India)")));
  if (levels.size > 1) {
    diffs.push({
      id: "diff-level",
      label: "Government Coverage",
      summary: columns
        .map((c) =>
          c.is_state_scheme
            ? `${c.short_label} is a state scheme (${c.state})`
            : `${c.short_label} is a central scheme (All India)`
        )
        .join(", whereas ") + ".",
    });
  }

  // 3. Benefit amount comparison
  const amounts = new Set(columns.map((c) => c.benefit_amount.trim().toLowerCase()));
  if (amounts.size > 1) {
    diffs.push({
      id: "diff-benefit",
      label: "Benefit Amount & Type",
      summary: columns
        .map((c) => `${c.short_label}: ${c.benefit_amount} (${c.financial.frequency})`)
        .join(" | "),
    });
  }

  // 4. Financial frequency difference
  const freqs = new Set(columns.map((c) => c.financial.frequency));
  if (freqs.size > 1 && diffs.length < 7) {
    diffs.push({
      id: "diff-frequency",
      label: "How Benefits Are Paid",
      summary: columns
        .map((c) => `${c.short_label}: ${c.financial.frequency}`)
        .join(" vs. "),
    });
  }

  // 5. Application mode difference
  const modes = new Set(columns.map((c) => c.application.mode));
  if (modes.size > 1) {
    diffs.push({
      id: "diff-apply",
      label: "How to Apply",
      summary: columns
        .map((c) => {
          const mLabel =
            c.application.mode === "online"
              ? "online"
              : c.application.mode === "offline"
                ? "offline / in-person"
                : c.application.mode === "both"
                  ? "online or offline"
                  : "unspecified (check official portal)";
          return `${c.short_label} is ${mLabel}`;
        })
        .join(", while ") + ".",
    });
  }

  // 6. Document count difference
  const docCounts = columns.map((c) => c.document_count);
  if (new Set(docCounts).size > 1) {
    diffs.push({
      id: "diff-docs",
      label: "Document Preparation Load",
      summary: columns
        .map((c) => `${c.short_label} lists ${c.document_count} document item(s)`)
        .join(" compared to ") + ".",
    });
  }

  // 7. Eligibility differences (student/income/gender/occupation)
  const eligPairs: { label: string; field: (c: ComparatorSchemeColumn) => string }[] = [
    { label: "Target Beneficiaries", field: (c) => c.purpose.primary_beneficiary },
    { label: "Department / Authority", field: (c) => c.ministry },
  ];
  for (const ep of eligPairs) {
    if (diffs.length >= 6) break;
    const vals = new Set(columns.map((c) => ep.field(c).toLowerCase()));
    if (vals.size > 1) {
      diffs.push({
        id: `diff-${ep.label.toLowerCase().replace(/\s+/g, "-")}`,
        label: ep.label,
        summary: columns.map((c) => `${c.short_label}: ${ep.field(c)}`).join(" | "),
      });
    }
  }

  return diffs.slice(0, 7);
}

export function buildSchemeComparison(opts: {
  schemes: SchemeRecord[];
  profile?: CitizenProfile;
  useProfile: boolean;
  lang: Lang;
}): SchemeComparisonResult {
  const { schemes, useProfile, lang } = opts;
  const activeProfile = useProfile ? opts.profile : undefined;
  const letters = ["A", "B", "C"];

  // Generate real checklists from existing Smart Document Checklist parser
  const checklists = schemes.map((s) =>
    generateSchemeChecklist({
      scheme: s,
      profile: activeProfile,
      useProfile,
      lang,
    })
  );
  const commonGroups = findCommonDocuments(checklists);

  const columns: ComparatorSchemeColumn[] = schemes.map((s, idx) => {
    const loc = applyLocalizedOverlay(s, lang);
    const checklist = checklists[idx];
    const mode = detectApplicationMode(s.how_to_apply_full || "");
    const benefitInfo = extractBenefitHighlights(s);
    const deadlineInfo = extractDeadlineAndFrequency(s);
    const financialInfo = extractFinancialConditions(s);
    const purpose = buildCoreMotive(s);

    const suitability =
      activeProfile && Object.keys(activeProfile).length > 0
        ? evaluateEligibility(s, activeProfile, lang)
        : null;

    let suitabilitySummary: string | null = null;
    if (suitability) {
      if (suitability.status === "eligible") {
        suitabilitySummary =
          "Based on your saved profile, you appear to meet the evaluated conditions. Final eligibility still depends on official document verification.";
      } else if (suitability.status === "ineligible") {
        const reason = suitability.rejection_reasons?.[0] || "one or more listed conditions";
        suitabilitySummary = `Based on your profile, you may not meet ${reason}. Verify exact exceptions on the official portal.`;
      } else {
        const missing = suitability.missing_conditions?.slice(0, 2).join(" and ") || "additional details";
        suitabilitySummary = `More details needed — check ${missing} against the official scheme rules before applying.`;
      }
    }

    return {
      slug: s.slug,
      short_label: `Scheme ${letters[idx] || idx + 1}`,
      title: loc.display_title || s.title.en,
      english_title: s.title.en,
      ministry: loc.display_ministry || s.state_or_ministry || s.ministry,
      is_state_scheme: Boolean(s.is_state_scheme),
      state: s.state || "All India",
      category: s.category,
      launch_year: extractLaunchYear(s),
      geographic_coverage: s.is_state_scheme ? `${s.state || s.state_or_ministry} residents` : "All India (Central Scheme)",
      target_beneficiaries: loc.display_target_beneficiaries || (s.eligibility_groups || []).join(", ") || "Verify on official portal",
      source_url: s.source_url,
      apply_url: s.apply_url,
      checked_at: s.checked_at,
      purpose,
      benefit_amount: loc.display_benefit_amount || s.benefit_amount || "See official portal",
      benefit_summary: benefitInfo.summary || loc.display_benefit,
      benefit_flags: benefitInfo.category_flags,
      application: {
        mode,
        mode_label:
          mode === "online"
            ? "Online"
            : mode === "offline"
              ? "Offline / In-person"
              : mode === "both"
                ? "Online & Offline"
                : "Check official portal",
        steps: (loc.application_steps && loc.application_steps.length > 0
          ? loc.application_steps
          : s.application_steps || []
        ).slice(0, 8),
        raw_summary: (s.how_to_apply_full || "").slice(0, 320),
      },
      deadlines: deadlineInfo,
      financial: financialInfo,
      document_count: checklist.documents.length,
      documents: checklist.documents.map((d) => ({
        id: d.id,
        canonical_key: d.canonical_key,
        name: d.name,
        requirement_level: d.requirement_level,
        validity_or_format: d.validity_or_format,
      })),
      suitability: suitability
        ? {
            status: suitability.status,
            score: suitability.score,
            met_count: suitability.met_count,
            total_rules: suitability.total_rules,
            summary: suitabilitySummary || suitability.summary,
          }
        : null,
    };
  });

  // Eligibility matrix rows
  const criteriaDefs: {
    key:
      | "age"
      | "income"
      | "state"
      | "social_category"
      | "education"
      | "student_employment"
      | "occupation"
      | "gender"
      | "residence_area"
      | "disability";
    label: string;
    simple_label: string;
  }[] = [
    { key: "age", label: "Minimum & Maximum Age", simple_label: "Your Age" },
    { key: "income", label: "Annual Family Income Limit", simple_label: "Family Yearly Income" },
    { key: "state", label: "State / Residence Requirement", simple_label: "Where You Live (State)" },
    { key: "social_category", label: "Social Category", simple_label: "Community / Category (SC/ST/OBC/EWS)" },
    { key: "education", label: "Education Qualification", simple_label: "School or College Study Level" },
    { key: "student_employment", label: "Student / Employment Status", simple_label: "Are You Studying or Working?" },
    { key: "occupation", label: "Occupation", simple_label: "Type of Work / Job" },
    { key: "gender", label: "Gender-Specific Rules", simple_label: "For Women / Girls Only?" },
    { key: "residence_area", label: "Rural or Urban Area", simple_label: "Village or City?" },
    { key: "disability", label: "Disability-Related Criteria", simple_label: "Special Support for Disability" },
  ];

  const eligibility_matrix: ComparatorCriterionRow[] = criteriaDefs.map((def) => {
    const cells = schemes.map((s) => evaluateCriterionCell(s, def.key));
    const uniqueStatuses = new Set(cells.map((c) => c.status));
    const uniqueDetails = new Set(cells.map((c) => c.detail));
    return {
      key: def.key,
      label: def.label,
      simple_label: def.simple_label,
      differs: uniqueStatuses.size > 1 || uniqueDetails.size > 1,
      cells,
    };
  });

  // Document comparison summary: common vs unique per scheme vs conditional vs needs verification
  const commonKeys = new Set(
    commonGroups.filter((g) => g.scheme_count === schemes.length).map((g) => g.canonical_key)
  );
  const partialCommonKeys = new Set(
    commonGroups.filter((g) => g.scheme_count < schemes.length).map((g) => g.canonical_key)
  );

  const documents_comparison: ComparatorDocumentSummary = {
    common_all: commonGroups
      .filter((g) => g.scheme_count === schemes.length)
      .map((g) => ({
        canonical_key: g.canonical_key,
        display_name: g.display_name,
        has_different_conditions: g.has_different_conditions,
        warning: g.condition_warning,
        entries: g.entries,
      })),
    partial_shared: commonGroups
      .filter((g) => g.scheme_count < schemes.length)
      .map((g) => ({
        canonical_key: g.canonical_key,
        display_name: g.display_name,
        has_different_conditions: g.has_different_conditions,
        warning: g.condition_warning,
        entries: g.entries,
      })),
    unique_by_scheme: columns.map((col) => ({
      scheme_slug: col.slug,
      short_label: col.short_label,
      title: col.title,
      documents: col.documents.filter(
        (d) =>
          d.canonical_key !== "needs_verification" &&
          !commonKeys.has(d.canonical_key) &&
          !partialCommonKeys.has(d.canonical_key)
      ),
    })),
    conditional_count: columns.reduce(
      (sum, c) => sum + c.documents.filter((d) => d.requirement_level === "conditional" || d.requirement_level === "optional").length,
      0
    ),
    needs_verification_count: columns.reduce(
      (sum, c) => sum + c.documents.filter((d) => d.requirement_level === "needs_verification").length,
      0
    ),
  };

  // Non-sensitive profile summary (consented only)
  const profile_summary: Record<string, string> = {};
  if (activeProfile) {
    if (typeof activeProfile.age === "number") profile_summary["Age"] = `${activeProfile.age} yrs`;
    if (activeProfile.state) profile_summary["State"] = activeProfile.state;
    if (activeProfile.residence) profile_summary["Area"] = activeProfile.residence === "rural" ? "Rural" : "Urban";
    if (typeof activeProfile.annual_income === "number") {
      profile_summary["Annual Income"] = `₹${activeProfile.annual_income.toLocaleString("en-IN")}`;
    }
    if (activeProfile.social_category && activeProfile.social_category !== "prefer_not_to_say") {
      profile_summary["Category"] = activeProfile.social_category.toUpperCase();
    }
    if (activeProfile.current_status) {
      profile_summary["Status"] = activeProfile.current_status.replace(/_/g, " ");
    }
    if (activeProfile.occupation) {
      profile_summary["Occupation"] = activeProfile.occupation.replace(/_/g, " ");
    }
    if (activeProfile.education_qualification) {
      profile_summary["Education"] = activeProfile.education_qualification.replace(/_/g, " ");
    }
  }

  return {
    columns,
    eligibility_matrix,
    documents_comparison,
    biggest_differences: buildBiggestDifferences(columns),
    profile_used: Boolean(activeProfile && Object.keys(activeProfile).length > 0),
    profile_summary,
    generated_at: new Date().toISOString(),
  };
}

function normalizeStateName(raw: string | undefined): string {
  return (raw || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\(nct\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function statesMatch(schemeState: string | undefined, userState: string): boolean {
  const s = normalizeStateName(schemeState);
  const u = normalizeStateName(userState);
  if (!s || !u) return false;
  return s === u || s.includes(u) || u.includes(s);
}

const ASSISTANCE_MATCH_MAP: Record<
  string,
  {
    categories: string[];
    groups: string[];
    keywords: RegExp;
    label: Record<Lang, string>;
  }
> = {
  education: {
    categories: ["education_learning", "education"],
    groups: ["student"],
    keywords: /\b(scholarship|fellowship|tuition|stipend|education|school|college|student|hostel|study|academic|vidya|coaching)\b/i,
    label: { en: "education or scholarship support", hi: "शिक्षा या छात्रवृत्ति सहायता", bn: "শিক্ষা বা বৃত্তি সহায়তা" },
  },
  financial: {
    categories: ["banking_finance_insurance", "social_welfare_empowerment"],
    groups: ["bpl_low_income"],
    keywords: /\b(financial assistance|cash|grant|dbt|allowance|relief|subsidy|loan|savings|income support|welfare fund|economic)\b/i,
    label: { en: "financial assistance", hi: "वित्तीय सहायता", bn: "আর্থিক সহায়তা" },
  },
  employment: {
    categories: ["skills_employment", "business_entrepreneurship"],
    groups: ["youth_unemployed", "entrepreneur_msme"],
    keywords: /\b(employment|job|skill|training|apprentice|internship|self-employment|livelihood|unemploy|placement|artisan|rozgar)\b/i,
    label: { en: "employment or self-employment support", hi: "रोज़गार या स्वरोज़गार सहायता", bn: "কর্মসংস্থান বা স্বনির্ভর সহায়তা" },
  },
  farmer: {
    categories: ["agriculture_rural_environment", "agriculture"],
    groups: ["farmer"],
    keywords: /\b(farmer|kisan|crop|agriculture|irrigation|seed|fertilizer|livestock|dairy|fisheries|horticulture|soil|harvest)\b/i,
    label: { en: "farmer or agriculture support", hi: "किसान या कृषि सहायता", bn: "কৃষক বা কৃষি সহায়তা" },
  },
  housing: {
    categories: ["housing_shelter", "housing"],
    groups: ["bpl_low_income"],
    keywords: /\b(house|housing|awas|pucca|home loan|shelter|construction|rent|urban housing|rural housing|homeless)\b/i,
    label: { en: "housing assistance", hi: "आवास सहायता", bn: "আবাসন সহায়তা" },
  },
  healthcare: {
    categories: ["health_wellness", "health"],
    groups: ["bpl_low_income", "disability"],
    keywords: /\b(health|medical|hospital|treatment|insurance|cashless|maternity|ayushman|surgery|medicine|disease|wellness|nutrition)\b/i,
    label: { en: "healthcare assistance", hi: "स्वास्थ्य सहायता", bn: "স্বাস্থ্যসেবা সহায়তা" },
  },
  pension: {
    categories: ["banking_finance_insurance", "social_welfare_empowerment"],
    groups: ["senior_citizen"],
    keywords: /\b(pension|old age|retirement|monthly allowance|senior citizen|widow pension|vridha|annuity|atal pension)\b/i,
    label: { en: "pension or old-age support", hi: "पेंशन या वृद्धावस्था सहायता", bn: "পেনশন বা বার্ধক্য সহায়তা" },
  },
  women: {
    categories: ["women_and_child"],
    groups: ["women"],
    keywords: /\b(women|woman|girl|female|maternity|pregnant|widow|mahila|daughter|beti|shg|self help group|ladli|kanyashree)\b/i,
    label: { en: "women's welfare", hi: "महिला कल्याण", bn: "নারী কল্যাণ" },
  },
  business: {
    categories: ["business_entrepreneurship", "banking_finance_insurance"],
    groups: ["entrepreneur_msme"],
    keywords: /\b(business|startup|msme|enterprise|entrepreneur|mudra|capital|industrial|factory|vendor|shop|commercial|loan|credit)\b/i,
    label: { en: "business or startup support", hi: "व्यवसाय या स्टार्टअप सहायता", bn: "ব্যবসা বা স্টার্টআপ সহায়তা" },
  },
  other: {
    categories: ["social_welfare_empowerment", "utility_sanitation", "transport_infrastructure", "sports_culture"],
    groups: [],
    keywords: /\b(welfare|benefit|assistance|support|grant|subsidy|card|service)\b/i,
    label: { en: "general government welfare", hi: "सामान्य सरकारी कल्याण", bn: "সাধারণ সরকারি কল্যাণ" },
  },
};

const SITUATION_MAP: Record<
  string,
  {
    profileOccupation?: CitizenProfile["occupation"];
    profileStatus?: CitizenProfile["current_status"];
    groups: string[];
    keywords: RegExp;
    label: Record<Lang, string>;
  }
> = {
  student: {
    profileOccupation: "student",
    profileStatus: "student",
    groups: ["student"],
    keywords: /\b(student|scholar|school|college|university|undergraduate|postgraduate|study|diploma|class\s*\d+)\b/i,
    label: { en: "student", hi: "छात्र/छात्रा", bn: "ছাত্র/ছাত্রী" },
  },
  farmer: {
    profileOccupation: "farmer",
    profileStatus: "farmer",
    groups: ["farmer"],
    keywords: /\b(farmer|kisan|agricultur|cultivat|crop|landholder|tenant farmer|fisherm)\b/i,
    label: { en: "farmer", hi: "किसान", bn: "কৃষক" },
  },
  employed: {
    profileOccupation: "salaried",
    profileStatus: "employed",
    groups: [],
    keywords: /\b(employ|worker|labour|labor|salaried|employee|epfo|esi|organised|unorganised)\b/i,
    label: { en: "employed worker", hi: "कार्यरत", bn: "কর্মরত" },
  },
  unemployed: {
    profileOccupation: "unemployed",
    profileStatus: "unemployed",
    groups: ["youth_unemployed"],
    keywords: /\b(unemploy|job seeker|seeking work|skill|trainee|apprentice|youth|self-employment|rozgar)\b/i,
    label: { en: "job seeker / unemployed", hi: "बेरोज़गार / नौकरी की तलाश में", bn: "বেকার / কাজের সন্ধানে" },
  },
  business_owner: {
    profileOccupation: "business_owner",
    profileStatus: "self_employed",
    groups: ["entrepreneur_msme"],
    keywords: /\b(business|entrepreneur|msme|startup|self-employed|vendor|artisan|shopkeeper|enterprise|trader)\b/i,
    label: { en: "business owner / self-employed", hi: "व्यवसायी / स्वरोज़गार", bn: "ব্যবসায়ী / স্বনির্ভর" },
  },
  homemaker: {
    profileOccupation: "homemaker",
    profileStatus: "homemaker",
    groups: ["women"],
    keywords: /\b(homemaker|housewife|women|household|family|maternal|widow|shg|lpg|cooking gas)\b/i,
    label: { en: "homemaker", hi: "गृहिणी", bn: "গৃহিণী" },
  },
  senior_citizen: {
    profileStatus: "other",
    groups: ["senior_citizen"],
    keywords: /\b(senior citizen|old age|elderly|aged\s*60|pension|retired|life certificate|vridha)\b/i,
    label: { en: "senior citizen", hi: "वरिष्ठ नागरिक", bn: "প্রবীণ নাগরিক" },
  },
};

function firstCleanSentence(text: string | undefined, maxLen = 175): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const m = clean.match(/^[^.!?]+[.!?]/);
  const s = m ? m[0] : clean;
  return s.length > maxLen ? `${s.slice(0, maxLen - 1).trim()}…` : s;
}

function incomeUpperFromRange(range: string | undefined): number | undefined {
  switch (range) {
    case "under_1l":
      return 100_000;
    case "1l_2_5l":
      return 250_000;
    case "2_5l_5l":
      return 500_000;
    case "5l_8l":
      return 800_000;
    case "above_8l":
      return 1_000_000;
    default:
      return undefined;
  }
}

export function recommendGuidedSchemes(opts: {
  allSchemes: SchemeRecord[];
  answers: GuidedChoiceAnswers;
  lang: Lang;
  savedProfile?: CitizenProfile;
  limit?: number;
}): GuidedRecommendationResult {
  const { allSchemes, answers, lang, savedProfile } = opts;
  const limit = Math.max(4, Math.min(20, opts.limit || 12));

  const assistance = (answers.assistance || "").trim().toLowerCase();
  const beneficiary = (answers.beneficiary || "").trim().toLowerCase();
  const situation = (answers.situation || "").trim().toLowerCase();
  const userState = (answers.state || "").trim();
  const userDistrict = (answers.district || "").trim();

  const exactIncome =
    typeof answers.annual_income === "number" &&
    Number.isFinite(answers.annual_income) &&
    answers.annual_income >= 0
      ? Math.round(answers.annual_income)
      : undefined;
  const derivedIncome = exactIncome ?? incomeUpperFromRange(answers.income_range);

  // Build non-sensitive profile strictly from user answers (plus non-empty saved state only if user didn't pick one)
  const derivedProfile: CitizenProfile = {};
  if (userState) derivedProfile.state = userState;
  else if (savedProfile?.state) derivedProfile.state = savedProfile.state;
  if (userDistrict) derivedProfile.district = userDistrict;
  if (derivedIncome !== undefined) derivedProfile.annual_income = derivedIncome;

  const sitCfg = SITUATION_MAP[situation];
  // Only map occupation/status to the user directly when beneficiary is myself or unspecified
  if (sitCfg && (!beneficiary || beneficiary === "myself")) {
    if (sitCfg.profileOccupation) derivedProfile.occupation = sitCfg.profileOccupation;
    if (sitCfg.profileStatus) derivedProfile.current_status = sitCfg.profileStatus;
  }

  const skipped_questions: string[] = [];
  if (!assistance || assistance === "not_sure") skipped_questions.push("assistance");
  if (!beneficiary) skipped_questions.push("beneficiary");
  if (!situation || situation === "other") skipped_questions.push("situation");
  if (!userState) skipped_questions.push("state");
  if (derivedIncome === undefined) skipped_questions.push("income");

  const profile_summary: Record<string, string> = {};
  const assistCfg = ASSISTANCE_MATCH_MAP[assistance];
  if (assistCfg) profile_summary["Need"] = assistCfg.label.en;
  if (beneficiary) profile_summary["For"] = beneficiary.replace(/_/g, " ");
  if (sitCfg) profile_summary["Situation"] = sitCfg.label.en;
  if (userState) profile_summary["State"] = userDistrict ? `${userState} (${userDistrict})` : userState;
  if (exactIncome !== undefined) {
    profile_summary["Annual Income"] = `₹${exactIncome.toLocaleString("en-IN")}`;
  } else if (answers.income_range) {
    const rangeLabels: Record<string, string> = {
      under_1l: "Below ₹1,00,000",
      "1l_2_5l": "₹1,00,000 – ₹2,50,000",
      "2_5l_5l": "₹2,50,000 – ₹5,00,000",
      "5l_8l": "₹5,00,000 – ₹8,00,000",
      above_8l: "Above ₹8,00,000",
    };
    profile_summary["Annual Income"] = rangeLabels[answers.income_range] || answers.income_range;
  }

  const activeSchemes = allSchemes.filter((s) => s.active);
  const scored: { item: GuidedRecommendationItem; score: number }[] = [];

  for (const scheme of activeSchemes) {
    // Respect explicit state choice — exclude schemes exclusive to a different state
    if (userState && scheme.is_state_scheme && !statesMatch(scheme.state, userState)) {
      continue;
    }

    const haystack = `${scheme.title.en} ${scheme.summary.en} ${scheme.benefit.en} ${scheme.eligibility_summary} ${(scheme.tags || []).join(" ")}`.toLowerCase();
    const eligGroups = new Set(scheme.eligibility_groups || []);
    const exploreCats = new Set(scheme.explore_categories || []);

    let score = 0;
    const why_matches: string[] = [];

    // 1. Assistance type matching
    if (assistCfg) {
      const catHit =
        assistCfg.categories.includes(scheme.category) ||
        assistCfg.categories.some((c) => exploreCats.has(c));
      const groupHit = assistCfg.groups.some((g) => eligGroups.has(g));
      const kwHit = assistCfg.keywords.test(haystack);

      if (catHit) score += 42;
      if (groupHit) score += 24;
      if (kwHit) score += 20;

      if (catHit || groupHit || kwHit) {
        why_matches.push(
          lang === "hi"
            ? `यह योजना ${assistCfg.label.hi} से संबंधित है।`
            : lang === "bn"
              ? `এই প্রকল্পটি ${assistCfg.label.bn}-এর সাথে সম্পর্কিত।`
              : `Focuses on ${assistCfg.label.en}, matching what you are looking for.`
        );
      }
    } else {
      // "Not sure" or skipped — prefer widely applicable schemes with rich verified details
      if ((scheme.benefit_amount || "").length > 3) score += 6;
      if ((scheme.eligibility_rules || []).length > 0) score += 10;
    }

    // 2. Beneficiary matching
    if (beneficiary === "child") {
      if (eligGroups.has("student") || /\b(child|girl|student|daughter|school|minor|education|scholarship|maternity|balika)\b/.test(haystack)) {
        score += 18;
        why_matches.push(
          lang === "hi"
            ? "बच्चों या छात्रों के लिए सहायता उपलब्ध हो सकती है।"
            : lang === "bn"
              ? "শিশু বা শিক্ষার্থীদের জন্য সহায়তা থাকতে পারে।"
              : "Includes support relevant to children, daughters, or students."
        );
      }
    } else if (beneficiary === "parents") {
      if (eligGroups.has("senior_citizen") || /\b(senior|old age|elderly|pension|parent|health|medical|widow)\b/.test(haystack)) {
        score += 20;
        why_matches.push(
          lang === "hi"
            ? "वरिष्ठ नागरिकों या माता-पिता की ज़रूरतों से मेल खाती है।"
            : lang === "bn"
              ? "প্রবীণ নাগরিক বা বাবা-মায়ের প্রয়োজনের সাথে মানানসই।"
              : "Relevant for parents or older family members."
        );
      }
    } else if (beneficiary === "family") {
      if (/\b(family|household|ration|housing|awas|health|insurance|lpg|card|bpl|pmjay)\b/.test(haystack)) {
        score += 16;
        why_matches.push(
          lang === "hi"
            ? "पूरे परिवार या घर के लाभ के लिए बनाई गई है।"
            : lang === "bn"
              ? "সম্পূর্ণ পরিবার বা গৃহস্থালির সুবিধার জন্য উপযুক্ত।"
              : "Designed to support households and families."
        );
      }
    }

    // 3. Situation matching
    if (sitCfg) {
      const sitGroupHit = sitCfg.groups.some((g) => eligGroups.has(g));
      const sitKwHit = sitCfg.keywords.test(haystack);
      if (sitGroupHit) score += 22;
      if (sitKwHit) score += 14;
      if (sitGroupHit || sitKwHit) {
        why_matches.push(
          lang === "hi"
            ? `आपकी वर्तमान स्थिति (${sitCfg.label.hi}) के अनुकूल प्रतीत होती है।`
            : lang === "bn"
              ? `আপনার বর্তমান অবস্থার (${sitCfg.label.bn}) সাথে মানানসই বলে মনে হয়।`
              : `Targets citizens in your situation (${sitCfg.label.en}).`
        );
      }
    }

    // 4. State matching
    if (userState) {
      if (scheme.is_state_scheme && statesMatch(scheme.state, userState)) {
        score += 24;
        why_matches.push(
          lang === "hi"
            ? `${userState} के निवासियों के लिए विशेष राज्य योजना।`
            : lang === "bn"
              ? `${userState}-এর বাসিন্দাদের জন্য বিশেষ রাজ্য প্রকল্প।`
              : `State scheme specifically offered in ${userState}.`
        );
      } else if (!scheme.is_state_scheme) {
        score += 8;
        why_matches.push(
          lang === "hi"
            ? "यह केंद्रीय योजना पूरे भारत में उपलब्ध है।"
            : lang === "bn"
              ? "এই কেন্দ্রীয় প্রকল্পটি সারা ভারতে উপলব্ধ।"
              : "Central scheme available across India (subject to rules)."
        );
      }
    } else if (!scheme.is_state_scheme) {
      score += 6;
    }

    // 5. Run existing eligibility engine
    const elig = evaluateEligibility(scheme, derivedProfile, lang);
    if (elig.status === "ineligible") {
      // Skip hard mismatches when user provided explicit conflicting answers
      score -= 45;
    } else if (elig.status === "eligible" && elig.met_count > 0) {
      score += 22 + Math.min(8, elig.met_count * 2);
      if (derivedIncome !== undefined) {
        why_matches.push(
          lang === "hi"
            ? "आपकी बताई गई जानकारी शुरुआती नियमों से मेल खाती है (पोर्टल पर पुष्टि करें)।"
            : lang === "bn"
              ? "আপনার দেওয়া তথ্য প্রাথমিক শর্তগুলির সাথে মেলে (পোর্টালে নিশ্চিত করুন)।"
              : "Your provided details align with recorded rules (confirm on official portal)."
        );
      }
    } else if (elig.status === "needs_info") {
      score += 8;
    }

    // Prefer schemes that have an official source URL & descriptive benefit
    if (scheme.source_url) score += 3;
    if ((scheme.benefit_amount || "").trim() && !/see portal/i.test(scheme.benefit_amount)) score += 4;

    if (score < 12) continue;

    // Build honest missing information list
    const missing_information: string[] = [];
    for (const mc of elig.missing_conditions || []) {
      const clean = mc.trim();
      if (clean && !missing_information.includes(clean)) missing_information.push(clean);
    }
    if (!userState && scheme.is_state_scheme) {
      missing_information.push(
        lang === "hi"
          ? `निवास राज्य की पुष्टि आवश्यक (${scheme.state || "राज्य योजना"})`
          : lang === "bn"
            ? `বাসস্থান রাজ্য নিশ্চিত করা প্রয়োজন (${scheme.state || "রাজ্য প্রকল্প"})`
            : `Confirm state residency (${scheme.state || "State scheme"})`
      );
    }
    if (derivedIncome === undefined && /\b(income|bpl|ews|poverty)\b/i.test(`${scheme.eligibility_summary} ${scheme.eligibility_full || ""}`)) {
      missing_information.push(
        lang === "hi"
          ? "वार्षिक पारिवारिक आय की पुष्टि करें"
          : lang === "bn"
            ? "বার্ষিক পারিবারিক আয় নিশ্চিত করুন"
            : "Confirm your annual family income limit"
      );
    }
    if (/\b(age|years|senior citizen|minor)\b/i.test(scheme.eligibility_summary) && !missing_information.some((m) => /age|आयु|বয়স/i.test(m))) {
      missing_information.push(
        lang === "hi"
          ? "सटीक आयु सीमा आधिकारिक पोर्टल पर जाँचें"
          : lang === "bn"
            ? "সঠিক বয়সের সীমা সরকারি পোর্টালে যাচাই করুন"
            : "Check exact age criteria on the official portal"
      );
    }
    if (missing_information.length === 0 && elig.status !== "eligible") {
      missing_information.push(
        lang === "hi"
          ? "आवेदन से पहले आधिकारिक पोर्टल पर सभी शर्तें सत्यापित करें"
          : lang === "bn"
            ? "আবেদনের আগে সরকারি পোর্টালে সব শর্ত যাচাই করুন"
            : "Verify detailed eligibility conditions on the official portal"
      );
    }

    // Important eligibility conditions
    const important_conditions: string[] = [];
    for (const sc of elig.satisfied_conditions || []) {
      if (important_conditions.length < 3) important_conditions.push(sc);
    }
    if (important_conditions.length < 2 && scheme.eligibility_summary) {
      const s1 = firstCleanSentence(scheme.eligibility_summary, 130);
      if (s1 && !important_conditions.includes(s1)) important_conditions.push(s1);
    }
    if (scheme.is_state_scheme && scheme.state) {
      const stateRule =
        lang === "hi"
          ? `केवल ${scheme.state} के पात्र निवासियों के लिए।`
          : lang === "bn"
            ? `কেবল ${scheme.state}-এর যোগ্য বাসিন্দাদের জন্য।`
            : `Applicable to eligible residents of ${scheme.state}.`;
      if (!important_conditions.includes(stateRule)) important_conditions.unshift(stateRule);
    }

    const localized = applyLocalizedOverlay(scheme, lang);
    if (why_matches.length === 0) {
      why_matches.push(
        lang === "hi"
          ? "यह एक सक्रिय सरकारी कल्याण योजना है जिसे आप देख सकते हैं।"
          : lang === "bn"
            ? "এটি একটি সক্রিয় সরকারি কল্যাণমূলক প্রকল্প যা আপনি দেখতে পারেন।"
            : "Active official government scheme relevant to explore."
      );
    }

    scored.push({
      score,
      item: {
        slug: scheme.slug,
        title: localized.display_title,
        english_title: scheme.title.en,
        ministry: localized.display_ministry || scheme.state_or_ministry || scheme.ministry,
        category: scheme.category,
        is_state_scheme: Boolean(scheme.is_state_scheme),
        state: scheme.state || "",
        purpose:
          firstCleanSentence(localized.display_summary || scheme.details_full || scheme.summary.en, 165) ||
          "Official government welfare scheme.",
        key_benefit:
          localized.display_benefit_amount ||
          scheme.benefit_amount ||
          firstCleanSentence(localized.display_benefit || scheme.benefit.en, 110) ||
          "Check official portal for benefit details.",
        basic_eligibility:
          firstCleanSentence(localized.display_eligibility_summary || scheme.eligibility_summary, 150) ||
          "Check official portal for eligibility criteria.",
        why_matches: Array.from(new Set(why_matches)).slice(0, 3),
        important_conditions: Array.from(new Set(important_conditions)).slice(0, 3),
        missing_information: Array.from(new Set(missing_information)).slice(0, 3),
        eligibility_status: elig.status,
        source_url: scheme.source_url,
        apply_url: scheme.apply_url || scheme.source_url,
        checked_at: scheme.checked_at,
        score,
      },
    });
  }

  // Keep non-ineligible schemes first; sort descending by score
  scored.sort((a, b) => {
    const aInelig = a.item.eligibility_status === "ineligible" ? 1 : 0;
    const bInelig = b.item.eligibility_status === "ineligible" ? 1 : 0;
    if (aInelig !== bInelig) return aInelig - bInelig;
    return b.score - a.score;
  });

  const nonInelig = scored.filter((s) => s.item.eligibility_status !== "ineligible");
  const finalPool = nonInelig.length >= 4 ? nonInelig : scored;

  const note =
    lang === "hi"
      ? "ये सुझाव आपके उत्तरों और आधिकारिक योजना रिकॉर्ड पर आधारित हैं। ये अंतिम पात्रता की गारंटी नहीं देते — कृपया आधिकारिक सरकारी पोर्टल पर पुष्टि करें।"
      : lang === "bn"
        ? "এই পরামর্শগুলি আপনার উত্তর এবং সরকারি প্রকল্পের রেকর্ডের ওপর ভিত্তি করে তৈরি। এগুলি নিশ্চিত যোগ্যতার গ্যারান্টি নয় — অনুগ্রহ করে সরকারি পোর্টালে যাচাই করুন।"
        : "These suggestions are matched from actual official scheme records using your answers and the eligibility engine. They do not guarantee eligibility — always confirm final rules on the official portal.";

  return {
    recommendations: finalPool.slice(0, limit).map((s) => s.item),
    total_evaluated: activeSchemes.length,
    profile_summary,
    skipped_questions,
    note,
  };
}

function findMatchingSentence(text: string, regex: RegExp, maxLen = 220): string {
  if (!text) return "";
  const parts = text
    .replace(/\r?\n+/g, ". ")
    .split(/(?<=[.!?])\s+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 10);
  for (const part of parts) {
    if (regex.test(part)) {
      return part.length > maxLen ? `${part.slice(0, maxLen - 1).trim()}…` : part;
    }
  }
  const m = text.match(regex);
  if (!m || m.index === undefined) return "";
  const start = Math.max(0, m.index - 60);
  const end = Math.min(text.length, m.index + m[0].length + 120);
  const snippet = text.slice(start, end).replace(/\s+/g, " ").trim();
  return snippet.length > maxLen ? `${snippet.slice(0, maxLen - 1).trim()}…` : snippet;
}

const APPLICATION_BAR_REGEX =
  /\b(cannot\s+apply\s+for\s+(?:any\s+)?(?:other|another)|shall\s+not\s+apply\s+for\s+(?:any\s+)?(?:other|another)|not\s+permitted\s+to\s+apply\s+for\s+(?:any\s+)?(?:other|another)|only\s+one\s+(?:scholarship\s+)?application|multiple\s+applications?\s+(?:are\s+)?(?:not\s+allowed|barred|prohibited)|barred\s+from\s+applying)\b/i;

const APPLICATION_PERMISSION_REGEX =
  /\b(may\s+apply\s+for\s+(?:more\s+than\s+one|multiple|other)|can\s+apply\s+for\s+(?:multiple|other)\s+schemes?|allowed\s+to\s+apply\s+for\s+(?:other|multiple))\b/i;

const RESTRICTION_REGEX =
  /\b(cannot avail|shall not be eligible|not be eligible if|not eligible if.{0,40}?(?:other|another|already|availing|receiving)|already (?:availing|receiving|benefiting|taking).{0,55}?(?:scheme|scholarship|pension|benefit|assistance|subsidy)|in receipt of (?:any )?(?:other|another)|receiving (?:any )?(?:other|another) (?:government )?(?:scheme|scholarship|pension|financial assistance|subsidy)|double benefit|duplicate benefit|only one (?:scheme|scholarship|pension|benefit)|not permitted to avail|barred from receiving|cannot receive.{0,40}?(?:simultaneous|both|another)|overlapping.{0,30}?(?:benefit|assistance|scheme)|same purpose.{0,40}?(?:other|another|scheme))\b/i;

const HARD_BAR_REGEX =
  /\b(shall not be eligible|barred from receiving|double benefit is not|cannot avail any other|already availing (?:the )?benefit from any other|not eligible if already receiving.{0,40}?(?:government|scholarship|pension|benefit)|only one (?:scholarship|pension|scheme) can be availed|no simultaneous|cannot receive benefits? from any other)\b/i;

const PERMISSION_REGEX =
  /\b(in addition to (?:any )?other|over and above (?:any )?other|can be availed alongside|not barred from.{0,35}?other|irrespective of.{0,35}?other scheme|even if.{0,35}?receiving another|may also avail.{0,30}?other)\b/i;

const DECLARATION_REGEX =
  /\b(self[\s-]*declaration|affidavit|undertaking|non[\s-]*receipt certificate|no objection certificate|\bnoc\b|declaration.{0,35}?(?:not availing|not receiving|other scheme|another scholarship))\b/i;

function purposeBucket(scheme: SchemeRecord): string {
  const cat = (scheme.category || "").toLowerCase();
  const txt = `${scheme.title.en} ${scheme.summary.en} ${scheme.benefit.en}`.toLowerCase();
  if (/education|scholarship|fellowship|student/.test(cat + " " + txt)) return "education";
  if (/pension|old age|widow pension|retirement/.test(txt)) return "pension";
  if (/housing|shelter|awas|pucca/.test(cat + " " + txt)) return "housing";
  if (/health|medical|hospital|ayushman/.test(cat + " " + txt)) return "healthcare";
  if (/agriculture|farmer|kisan|crop/.test(cat + " " + txt)) return "agriculture";
  if (/business|startup|msme|mudra|loan/.test(cat + " " + txt)) return "business_finance";
  if (/employment|skill|internship|apprentice/.test(cat + " " + txt)) return "employment";
  if (/women|maternity|girl child/.test(cat + " " + txt)) return "women";
  return cat || "welfare";
}

export function analyzeSchemeCompatibility(opts: {
  schemes: SchemeRecord[];
  profile?: CitizenProfile;
  useProfile: boolean;
  lang: Lang;
}): SchemeCompatibilityResult {
  const { schemes, profile, useProfile, lang } = opts;
  const activeProfile = useProfile && profile && Object.keys(profile).length > 0 ? profile : undefined;
  const letters = ["A", "B", "C"];

  const perScheme: CompatibilitySchemeEligibility[] = schemes.map((scheme, idx) => {
    const localized = applyLocalizedOverlay(scheme, lang);
    const short_label = `Scheme ${letters[idx] || idx + 1}`;
    const fullRuleText = [
      scheme.exclusions_full || "",
      scheme.eligibility_full || "",
      scheme.eligibility_summary || "",
      scheme.important_instructions || "",
      scheme.benefits_full || "",
    ]
      .filter(Boolean)
      .join("\n");

    const restrictionExcerpt = findMatchingSentence(fullRuleText, RESTRICTION_REGEX);
    const permissionExcerpt = findMatchingSentence(fullRuleText, PERMISSION_REGEX);
    const applicationBarExcerpt = findMatchingSentence(fullRuleText, APPLICATION_BAR_REGEX);
    const declarationExcerpt = findMatchingSentence(
      `${fullRuleText}\n${scheme.documents_full || ""}`,
      DECLARATION_REGEX
    );
    const hasExclusionsText = Boolean((scheme.exclusions_full || "").trim().length > 5);

    const elig = activeProfile ? evaluateEligibility(scheme, activeProfile, lang) : null;

    return {
      slug: scheme.slug,
      short_label,
      title: localized.display_title,
      ministry: localized.display_ministry || scheme.state_or_ministry || scheme.ministry,
      is_state_scheme: Boolean(scheme.is_state_scheme),
      state: scheme.state || "",
      source_url: scheme.source_url,
      apply_url: scheme.apply_url || scheme.source_url,
      individual_status: elig ? elig.status : "not_checked",
      satisfied_conditions: elig ? elig.satisfied_conditions.slice(0, 4) : [],
      missing_conditions: elig ? elig.missing_conditions.slice(0, 4) : [],
      rejection_reasons: elig ? elig.rejection_reasons.slice(0, 4) : [],
      has_explicit_restriction: Boolean(restrictionExcerpt),
      restriction_excerpt: restrictionExcerpt,
      has_explicit_permission: Boolean(permissionExcerpt),
      permission_excerpt: permissionExcerpt,
      declaration_required: Boolean(declarationExcerpt),
      declaration_excerpt: declarationExcerpt,
      has_application_bar: Boolean(applicationBarExcerpt),
      application_bar_excerpt: applicationBarExcerpt,
      has_exclusions_text: hasExclusionsText,
    };
  });

  // Check purpose & department overlap
  const buckets = schemes.map((s) => purposeBucket(s));
  const samePurpose = new Set(buckets).size < buckets.length;
  const ministries = schemes.map((s) => (s.state_or_ministry || s.ministry || "").toLowerCase().trim());
  const differentDepartments = new Set(ministries).size > 1;

  const anyRestriction = perScheme.some((s) => s.has_explicit_restriction);
  const anyPermission = perScheme.some((s) => s.has_explicit_permission);
  const anyApplicationBar = perScheme.some((s) => s.has_application_bar);
  const allAppPermitted =
    schemes.length >= 2 &&
    schemes.every((s) =>
      APPLICATION_PERMISSION_REGEX.test(
        `${s.exclusions_full || ""} ${s.eligibility_full || ""} ${s.important_instructions || ""}`
      )
    ) &&
    !anyApplicationBar;
  const hardBarCount = schemes.filter((s) =>
    HARD_BAR_REGEX.test(`${s.exclusions_full || ""} ${s.eligibility_full || ""} ${s.important_instructions || ""}`)
  ).length;
  const allExplicitlyPermitted =
    perScheme.length >= 2 && perScheme.every((s) => s.has_explicit_permission) && !anyRestriction;
  const anyDeclaration = perScheme.some((s) => s.declaration_required);
  const missingExclusionsSchemes = perScheme.filter((s) => !s.has_exclusions_text);
  const restrictingSchemes = perScheme.filter((s) => s.has_explicit_restriction);
  const appBarSchemes = perScheme.filter((s) => s.has_application_bar);
  const allVerifiedDates = schemes.every((s) => Boolean((s.checked_at || "").trim()));
  const baseVerificationStatus: CompatibilityDecision["verification_status"] = allVerifiedDates
    ? "verified_record"
    : missingExclusionsSchemes.length === schemes.length
      ? "unverified_record"
      : "partial_record";

  // 1. Separate decision: "Can I apply for both schemes?"
  let appStatus: SeparatedCompatibilityStatus = "insufficient_information";
  if (anyApplicationBar && allAppPermitted) {
    appStatus = "conflicting_information";
  } else if (anyApplicationBar) {
    appStatus = "restricted";
  } else if (allAppPermitted) {
    appStatus = "appears_permitted";
  } else if (anyDeclaration) {
    appStatus = "conditional";
  } else {
    appStatus = "insufficient_information";
  }

  const appSourceScheme = appBarSchemes[0] || perScheme.find((s) => s.declaration_required) || perScheme[0];
  const appUncertaintyNote =
    missingExclusionsSchemes.length > 0
      ? lang === "hi"
        ? `नोट: ${missingExclusionsSchemes.map((s) => s.short_label).join(", ")} के संग्रहीत रिकॉर्ड में अलग अपवाद (Exclusions) पाठ उपलब्ध नहीं है।`
        : lang === "bn"
          ? `দ্রষ্টব্য: ${missingExclusionsSchemes.map((s) => s.short_label).join(", ")}-এর সংরক্ষিত রেকর্ডে আলাদা ব্যতিক্রম (Exclusions) লেখা নেই।`
          : `Note: Stored record for ${missingExclusionsSchemes.map((s) => s.short_label).join(", ")} has no separate exclusions text — silence does not confirm permission.`
      : lang === "hi"
        ? "आवेदन करने और एक साथ लाभ लेने के नियम अलग-अलग हो सकते हैं।"
        : lang === "bn"
          ? "আবেদন করা এবং একসাথে সুবিধা নেওয়ার নিয়ম আলাদা হতে পারে।"
          : "Rules for submitting applications and receiving final disbursements can differ.";

  const application_submission: CompatibilityDecision = {
    status: appStatus,
    title:
      appStatus === "restricted"
        ? lang === "hi" ? "दोनों आवेदन करने पर प्रतिबंध मिला" : lang === "bn" ? "উভয় আবেদন করার ওপর নিষেধাজ্ঞা পাওয়া গেছে" : "Restricted — Application Bar Found"
        : appStatus === "appears_permitted"
          ? lang === "hi" ? "दोनों आवेदन अनुमत प्रतीत होते हैं" : lang === "bn" ? "উভয় আবেদন অনুমোদিত বলে মনে হয়" : "Appears Permitted"
          : appStatus === "conditional"
            ? lang === "hi" ? "शर्त-आधारित (घोषणा-पत्र आवश्यक)" : lang === "bn" ? "শর্তসাপেক্ষ (ঘোষণাপত্র প্রয়োজন)" : "Conditional — Declaration Required"
            : appStatus === "conflicting_information"
              ? lang === "hi" ? "परस्पर विरोधी जानकारी" : lang === "bn" ? "পরস্পরবিরোধী তথ্য" : "Conflicting Information"
              : lang === "hi" ? "पर्याप्त जानकारी नहीं" : lang === "bn" ? "পর্যাপ্ত তথ্য নেই" : "Insufficient Information",
    explanation:
      appStatus === "restricted"
        ? lang === "hi"
          ? `${appSourceScheme?.short_label} (${appSourceScheme?.title}) के रिकॉर्ड में अन्य समान योजना में आवेदन करने पर रोक का उल्लेख है।`
          : lang === "bn"
            ? `${appSourceScheme?.short_label} (${appSourceScheme?.title})-এর রেকর্ডে অন্য প্রকল্পে আবেদন করার ওপর নিষেধাজ্ঞার উল্লেখ আছে।`
            : `Stored rules for ${appSourceScheme?.short_label} (${appSourceScheme?.title}) contain wording restricting submitting another application.`
        : appStatus === "appears_permitted"
          ? lang === "hi"
            ? "दोनों योजनाओं के उपलब्ध रिकॉर्ड अलग-अलग आवेदन की अनुमति देने का संकेत देते हैं, लेकिन अंतिम लाभ स्वीकृति से पहले नियम अवश्य जाँचें।"
            : lang === "bn"
              ? "উভয় প্রকল্পের রেকর্ডে আলাদাভাবে আবেদন করার অনুমতির ইঙ্গিত রয়েছে, তবে চূড়ান্ত সুবিধা নেওয়ার আগে নিয়ম যাচাই করুন।"
              : "Stored records indicate submitting applications separately may be permitted. Receiving both benefits simultaneously is checked separately below."
          : appStatus === "conditional"
            ? lang === "hi"
              ? "आवेदन के समय अन्य योजनाओं के बारे में स्व-घोषणापत्र या NOC देना पड़ सकता है। आवेदन करने से पहले घोषणा की शर्तें पढ़ें।"
              : lang === "bn"
                ? "আবেদনের সময় অন্য প্রকল্প সম্পর্কে স্ব-ঘোষণাপত্র বা NOC দিতে হতে পারে। আগে ঘোষণার শর্তগুলি পড়ুন।"
                : "At least one scheme mentions a declaration, affidavit, or undertaking regarding other schemes during application."
            : lang === "hi"
              ? "संग्रहीत रिकॉर्ड में यह स्पष्ट नहीं लिखा है कि आप दोनों योजनाओं में एक साथ आवेदन जमा कर सकते हैं या नहीं। आवेदन करना और दोनों का लाभ लेना अलग-अलग नियम हैं।"
              : lang === "bn"
                ? "সংরক্ষিত রেকর্ডে স্পষ্টভাবে লেখা নেই যে আপনি উভয় প্রকল্পে একসাথে আবেদন জমা দিতে পারবেন কিনা। আবেদন জমা দেওয়া ও উভয় সুবিধা নেওয়া আলাদা নিয়ম।"
                : "Stored records do not explicitly state whether you may submit applications to both schemes at the same time. Note: submitting an application is separate from receiving benefits from both.",
    scope:
      lang === "hi" ? "केवल आवेदन जमा करना" : lang === "bn" ? "শুধুমাত্র আবেদন জমা দেওয়া" : "Application submission only",
    source_excerpt: appSourceScheme?.application_bar_excerpt || appSourceScheme?.declaration_excerpt || "",
    source_url: appSourceScheme?.source_url || "",
    verification_status: baseVerificationStatus,
    uncertainty_note: appUncertaintyNote,
    next_action:
      lang === "hi"
        ? "आवेदन करने से पहले दोनों आधिकारिक पोर्टल के निर्देश और पोर्टल-स्तरीय डुप्लीकेट नियम पढ़ें।"
        : lang === "bn"
          ? "আবেদন জমা দেওয়ার আগে দুটি সরকারি পোর্টালের নির্দেশিকা ও ডুপ্লিকেট আবেদনের নিয়ম পড়ুন।"
          : "Check both official portals for application-level rules before submitting multiple applications.",
  };

  // 2. Separate decision: "Can I receive benefits from both schemes?"
  let benefitStatus: SeparatedCompatibilityStatus = "insufficient_information";
  if (anyRestriction && anyPermission) {
    benefitStatus = "conflicting_information";
  } else if (hardBarCount > 0 && samePurpose && !allExplicitlyPermitted) {
    benefitStatus = "restricted";
  } else if (anyRestriction || anyDeclaration) {
    benefitStatus = "conditional";
  } else if (allExplicitlyPermitted) {
    benefitStatus =
      activeProfile && perScheme.some((s) => s.individual_status === "needs_info")
        ? "individual_eligibility_unknown"
        : "appears_permitted";
  } else {
    benefitStatus = "insufficient_information";
  }

  const benefitSourceScheme = restrictingSchemes[0] || perScheme.find((s) => s.has_explicit_permission) || perScheme[0];
  const benefitUncertaintyNote =
    missingExclusionsSchemes.length > 0
      ? lang === "hi"
        ? `${missingExclusionsSchemes.map((s) => s.short_label).join(", ")} में अलग अपवाद (Exclusions) पाठ उपलब्ध नहीं है — इसे अनुमति न मानें।`
        : lang === "bn"
          ? `${missingExclusionsSchemes.map((s) => s.short_label).join(", ")}-এর রেকর্ডে আলাদা ব্যতিক্রম (Exclusions) নেই — এটিকে অনুমতি হিসেবে ধরবেন না।`
          : `No separate exclusions text is stored for ${missingExclusionsSchemes.map((s) => s.short_label).join(", ")} — never assume missing text means permission.`
      : lang === "hi"
        ? "अलग-अलग विभाग होने का मतलब यह नहीं है कि दोनों लाभ एक साथ मिल सकते हैं।"
        : lang === "bn"
          ? "আলাদা দপ্তর মানেই উভয় সুবিধা একসাথে পাওয়া যাবে এমন নয়।"
          : "Different departments or silence in guidelines do not guarantee simultaneous benefit receipt.";

  const benefit_receipt: CompatibilityDecision = {
    status: benefitStatus,
    title:
      benefitStatus === "restricted"
        ? lang === "hi" ? "एक साथ लाभ लेना प्रतिबंधित प्रतीत होता है" : lang === "bn" ? "একসাথে সুবিধা নেওয়া সীমিত / নিষিদ্ধ" : "Restricted — Overlapping Benefit Bar"
        : benefitStatus === "conditional"
          ? lang === "hi" ? "शर्त-आधारित — सत्यापन आवश्यक" : lang === "bn" ? "শর্তসাপেক্ষ — যাচাই প্রয়োজন" : "Conditional — Verify Exclusions"
          : benefitStatus === "conflicting_information"
            ? lang === "hi" ? "परस्पर विरोधी जानकारी" : lang === "bn" ? "পরস্পরবিরোধী তথ্য" : "Conflicting Information"
            : benefitStatus === "appears_permitted"
              ? lang === "hi" ? "एक साथ लाभ अनुमत प्रतीत होता है" : lang === "bn" ? "একসাথে সুবিধা অনুমোদিত বলে মনে হয়" : "Appears Permitted"
              : benefitStatus === "individual_eligibility_unknown"
                ? lang === "hi" ? "व्यक्तिगत पात्रता अज्ञात है" : lang === "bn" ? "ব্যক্তিগত যোগ্যতা অজানা" : "Individual Eligibility Unknown"
                : lang === "hi" ? "पर्याप्त जानकारी नहीं" : lang === "bn" ? "পর্যাপ্ত তথ্য নেই" : "Insufficient Information",
    explanation:
      benefitStatus === "restricted"
        ? lang === "hi"
          ? `${restrictingSchemes.map((s) => `${s.short_label} (${s.title})`).join(" और ")} के आधिकारिक अपवादों में अन्य समान योजना/छात्रवृत्ति से एक साथ लाभ लेने पर रोक लिखी है।`
          : lang === "bn"
            ? `${restrictingSchemes.map((s) => `${s.short_label} (${s.title})`).join(" ও ")}-এর সরকারি ব্যতিক্রমে একই ধরনের অন্য প্রকল্প/বৃত্তি থেকে একসাথে সুবিধা নেওয়ার ওপর নিষেধাজ্ঞা আছে।`
            : `Official stored exclusions for ${restrictingSchemes.map((s) => `${s.short_label} (${s.title})`).join(" and ")} restrict receiving overlapping benefits from another government scheme in the same domain.`
        : benefitStatus === "conditional"
          ? lang === "hi"
            ? "योजना रिकॉर्ड में शर्तें, आंशिक प्रतिबंध या गैर-प्राप्ति घोषणा-पत्र का उल्लेख है। किसी भी एक योजना का लाभ स्वीकार करने से पहले पुष्टि करें।"
            : lang === "bn"
              ? "রেকর্ডে শর্ত, আংশিক নিষেধাজ্ঞা বা অ-প্রাপ্তির ঘোষণাপত্রের উল্লেখ আছে। কোনো একটির সুবিধা গ্রহণ করার আগে যাচাই করুন।"
              : "Stored records mention restrictions, conditions, or non-receipt declarations that must be verified before accepting benefits from both schemes."
          : benefitStatus === "conflicting_information"
            ? lang === "hi"
              ? "रिकॉर्ड में अनुमति और प्रतिबंध दोनों तरह के संकेत हैं। संबंधित विभाग से लिखित पुष्टि आवश्यक है।"
              : lang === "bn"
                ? "রেকর্ডে অনুমতি এবং নিষেধাজ্ঞা উভয়ের ইঙ্গিত পাওয়া গেছে। সংশ্লিষ্ট দপ্তরের লিখিত নিশ্চিতকরণ প্রয়োজন।"
                : "Stored text contains both permission-like and restriction-like wording. Written confirmation from the department is required."
            : benefitStatus === "appears_permitted"
              ? lang === "hi"
                ? "दोनों योजनाओं के उपलब्ध पाठ एक साथ लाभ लेने की अनुमति देते दिखते हैं, बशर्ते आप दोनों की व्यक्तिगत शर्तें पूरी करें।"
                : lang === "bn"
                  ? "উভয় প্রকল্পের নথিতে একসাথে সুবিধা নেওয়ার অনুমতির ইঙ্গিত রয়েছে, যদি আপনি প্রতিটি শর্ত পূরণ করেন।"
                  : "Both stored scheme records contain explicit wording indicating benefits may be availed alongside other schemes, subject to individual eligibility."
              : benefitStatus === "individual_eligibility_unknown"
                ? lang === "hi"
                  ? "योजनाएँ एक साथ मिल सकती हैं, पर आपकी व्यक्तिगत पात्रता की पुष्टि के लिए कुछ जानकारी अधूरी है।"
                  : lang === "bn"
                    ? "প্রকল্পগুলি একসাথে পাওয়া যেতে পারে, কিন্তু আপনার ব্যক্তিগত যোগ্যতা নিশ্চিত করতে আরও তথ্য প্রয়োজন।"
                    : "Combined receipt appears permitted in stored text, but your individual eligibility for one or more schemes needs further confirmation."
                : lang === "hi"
                  ? "संग्रहीत रिकॉर्ड यह पुष्टि नहीं करते कि दोनों लाभ एक साथ लिए जा सकते हैं या नहीं। कृपया विभाग से पुष्टि करें।"
                  : lang === "bn"
                    ? "সংরক্ষিত রেকর্ড নিশ্চিত করে না যে উভয় সুবিধা একসাথে নেওয়া যাবে কিনা। দয়া করে দপ্তরে যাচাই করুন।"
                    : "Stored records do not provide enough evidence to confirm or deny whether benefits from both schemes may be received together.",
    scope:
      lang === "hi" ? "अंतिम लाभ प्राप्त करना" : lang === "bn" ? "চূড়ান্ত সুবিধা গ্রহণ" : "Simultaneous benefit receipt",
    source_excerpt: benefitSourceScheme?.restriction_excerpt || benefitSourceScheme?.permission_excerpt || "",
    source_url: benefitSourceScheme?.source_url || "",
    verification_status: baseVerificationStatus,
    uncertainty_note: benefitUncertaintyNote,
    next_action:
      benefitStatus === "restricted" || benefitStatus === "conditional"
        ? lang === "hi"
          ? "दोनों लाभ स्वीकार न करें जब तक दोनों विभाग लिखित में अनुमति न दें। आवश्यकता होने पर केवल एक बेहतर विकल्प चुनें।"
          : lang === "bn"
            ? "দুটি দপ্তরের লিখিত নিশ্চিতকরণ ছাড়া উভয় সুবিধা গ্রহণ করবেন না। প্রয়োজনে একটি উপযুক্ত বিকল্প বেছে নিন।"
            : "Do not accept disbursements from both until both administering authorities confirm in writing whether combining is allowed."
        : lang === "hi"
          ? "स्वीकृति से पहले आधिकारिक दिशानिर्देश, अपवाद और नवीनतम अधिसूचना देखें।"
          : lang === "bn"
            ? "সুবিধা গ্রহণের আগে সরকারি নির্দেশিকা, ব্যতিক্রম ও সাম্প্রতিক বিজ্ঞপ্তি দেখুন।"
            : "Confirm latest exclusions, government notifications, and official portal FAQs before accepting benefits.",
  };

  const before_accepting_checks: string[] =
    lang === "hi"
      ? [
          "दोनों योजनाओं के नवीनतम आधिकारिक दिशानिर्देशों में 'एक से अधिक लाभ' / 'Exclusions' खंड पढ़ें।",
          "यदि किसी फॉर्म में 'अन्य छात्रवृत्ति/योजना से लाभ नहीं ले रहे हैं' घोषणा-पत्र है, तो केवल सत्य जानकारी दें।",
          "एक ही शैक्षणिक वर्ष/उद्देश्य के लिए भुगतान स्वीकार करने से पहले संबंधित नोडल अधिकारी से पुष्टि करें।",
        ]
      : lang === "bn"
        ? [
            "দুটি প্রকল্পের সাম্প্রতিক সরকারি নির্দেশিকায় 'একাধিক সুবিধা' / 'Exclusions' অংশটি পড়ুন।",
            "কোনো ফর্মে 'অন্য বৃত্তি/প্রকল্পের সুবিধা নিচ্ছি না' ঘোষণাপত্র থাকলে কেবল সত্য তথ্য দিন।",
            "একই শিক্ষাবর্ষ/উদ্দেশ্যের জন্য অর্থ গ্রহণের আগে সংশ্লিষ্ট নোডাল অফিসারের সাথে নিশ্চিত করুন।",
          ]
        : [
            "Read the latest 'Exclusions' / 'Multiple Benefits' clause on each scheme's official guidelines PDF.",
            "If either application asks you to declare you are not receiving another benefit, answer strictly truthfully.",
            "Confirm in writing with the nodal officer before accepting overlapping disbursements for the same course or purpose.",
          ];

  // Backward-compatible summary outcome mapped strictly from benefit_receipt
  let outcome: CompatibilityOutcome = "unavailable";
  if (benefitStatus === "restricted") {
    outcome = "restricted";
  } else if (benefitStatus === "conditional" || benefitStatus === "conflicting_information") {
    outcome = "conditional";
  } else if (benefitStatus === "appears_permitted") {
    outcome = "permitted";
  } else {
    outcome = "unavailable";
  }

  const outcomeTitles: Record<CompatibilityOutcome, Record<Lang, string>> = {
    permitted: {
      en: "SIMULTANEOUS BENEFITS APPEAR PERMITTED",
      hi: "एक साथ लाभ लेना अनुमत प्रतीत होता है",
      bn: "একসাথে সুবিধা নেওয়া অনুমোদিত বলে মনে হয়",
    },
    conditional: {
      en: "CONDITIONAL COMPATIBILITY",
      hi: "शर्त-आधारित अनुकूलता",
      bn: "শর্তসাপেক্ষ সামঞ্জস্য",
    },
    restricted: {
      en: "SIMULTANEOUS BENEFITS ARE RESTRICTED",
      hi: "एक साथ लाभ लेने पर प्रतिबंध है",
      bn: "একসাথে সুবিধা নেওয়া নিষিদ্ধ / সীমিত",
    },
    unavailable: {
      en: "INFORMATION NOT AVAILABLE",
      hi: "जानकारी उपलब्ध नहीं है",
      bn: "তথ্য উপলব্ধ নয়",
    },
  };

  const restrictedNames = perScheme
    .filter((s) => s.has_explicit_restriction)
    .map((s) => `${s.short_label} (${s.title})`);

  let simple_explanation = "";
  let warning_banner = "";

  if (outcome === "permitted") {
    simple_explanation =
      lang === "hi"
        ? "उपलब्ध आधिकारिक जानकारी संकेत देती है कि ये लाभ एक साथ मिल सकते हैं, बशर्ते आप प्रत्येक योजना की व्यक्तिगत पात्रता शर्तें पूरी करें। आवेदन से पहले आधिकारिक पोर्टल पर पुष्टि अवश्य करें।"
        : lang === "bn"
          ? "উপলব্ধ সরকারি তথ্য অনুযায়ী এই সুবিধাগুলি একসাথে পাওয়া যেতে পারে, যদি আপনি প্রতিটি প্রকল্পের নিজস্ব যোগ্যতার শর্ত পূরণ করেন। আবেদনের আগে সরকারি পোর্টালে নিশ্চিত করুন।"
          : "Available official information indicates that both benefits may be received together, subject to individual eligibility and conditions. Please confirm the latest rules on each official portal before applying.";
    warning_banner =
      lang === "hi"
        ? "अंतिम निर्णय संबंधित सरकारी विभाग की आधिकारिक सत्यापन प्रक्रिया पर निर्भर करता है।"
        : lang === "bn"
          ? "চূড়ান্ত সিদ্ধান্ত সংশ্লিষ্ট সরকারি দপ্তরের যাচাইয়ের ওপর নির্ভর করে।"
          : "Final approval always depends on official department verification.";
  } else if (outcome === "restricted") {
    simple_explanation =
      lang === "hi"
        ? `${restrictedNames.join(" और ")} के आधिकारिक नियमों में अन्य समान सरकारी योजनाओं से एक साथ लाभ लेने पर प्रतिबंध का उल्लेख है। आवेदन से पहले संबंधित विभाग से पुष्टि करें।`
        : lang === "bn"
          ? `${restrictedNames.join(" ও ")}-এর সরকারি নিয়মে একই ধরনের অন্য সরকারি প্রকল্প থেকে একসাথে সুবিধা নেওয়ার ওপর বিধিনিষেধ রয়েছে। আবেদনের আগে সংশ্লিষ্ট দপ্তরে যাচাই করুন।`
          : `Official scheme text for ${restrictedNames.join(" and ")} includes a restriction against receiving overlapping benefits from another government scheme for the same purpose. Do not assume both can be claimed together.`;
    warning_banner =
      lang === "hi"
        ? "अपात्र लाभ लेने से आवेदन रद्द या वसूली हो सकती है। पहले आधिकारिक नियम पढ़ें।"
        : lang === "bn"
          ? "নিয়ম ভেঙে একাধিক সুবিধা নিলে আবেদন বাতিল হতে পারে। আগে সরকারি নিয়ম দেখুন।"
          : "Claiming restricted overlapping benefits can lead to rejection or recovery. Read the official exclusions carefully.";
  } else if (outcome === "conditional") {
    simple_explanation =
      lang === "hi"
        ? `दोनों योजनाएँ आपके लिए उपलब्ध हो सकती हैं, लेकिन ${restrictedNames.length > 0 ? restrictedNames.join(" और ") : "इन योजनाओं"} में ऐसी शर्तें, प्रतिबंध या घोषणा-पत्र शामिल हैं जिन्हें लाभ लेने से पहले जाँचना ज़रूरी है। कृपया आधिकारिक विभाग से पुष्टि करें।`
        : lang === "bn"
          ? `উভয় প্রকল্পই আপনার জন্য উপলব্ধ হতে পারে, তবে ${restrictedNames.length > 0 ? restrictedNames.join(" ও ") : "এই প্রকল্পগুলিতে"} কিছু শর্ত, বিধিনিষেধ বা ঘোষণাপত্র রয়েছে যা আগে যাচাই করা দরকার। অনুগ্রহ করে সরকারি দপ্তর থেকে নিশ্চিত করুন।`
          : `Both schemes may be available to you, but ${restrictedNames.length > 0 ? restrictedNames.join(" and ") : "these schemes"} mention conditions, restrictions, or declarations that need to be checked before receiving benefits from both. Please verify this with the official department.`;
    warning_banner =
      lang === "hi"
        ? "केवल अलग-अलग विभाग होने का मतलब यह नहीं है कि दोनों लाभ एक साथ लिए जा सकते हैं।"
        : lang === "bn"
          ? "আলাদা দপ্তর মানেই যে দুটি সুবিধা একসাথে পাওয়া যাবে, তা নিশ্চিত নয়।"
          : "Different departments do not automatically guarantee simultaneous eligibility. Verify exclusions directly.";
  } else {
    simple_explanation =
      lang === "hi"
        ? "हम यह सत्यापित नहीं कर सके कि ये दोनों लाभ एक साथ प्राप्त किए जा सकते हैं या नहीं। कृपया आवेदन करने से पहले संबंधित सरकारी विभागों से पुष्टि करें।"
        : lang === "bn"
          ? "এই দুটি সুবিধা একসাথে পাওয়া যাবে কি না তা আমরা যাচাই করতে পারিনি। অনুগ্রহ করে আবেদন করার আগে সংশ্লিষ্ট সরকারি দপ্তরগুলিতে নিশ্চিত করুন।"
          : "We could not verify whether these two benefits can be received together. Please confirm with the respective government departments before applying.";
    warning_banner =
      lang === "hi"
        ? "स्पष्ट आधिकारिक नियम उपलब्ध न होने के कारण हम कोई धारणा नहीं बना रहे हैं।"
        : lang === "bn"
          ? "স্পষ্ট সরকারি নিয়ম পাওয়া না যাওয়ায় আমরা কোনো অনুমান করছি না।"
          : "Because no explicit combine-or-restrict clause was found in the stored records, SchemeSaathi does not guess compatibility.";
  }

  // 7 Required Analysis Dimensions
  const factors: CompatibilityCheckFactor[] = [
    {
      id: "simultaneous_permission",
      label:
        lang === "hi"
          ? "1. एक साथ लाभ की अनुमति"
          : lang === "bn"
            ? "১. একসাথে সুবিধার অনুমতি"
            : "1. Simultaneous Benefit Permission",
      status: allExplicitlyPermitted ? "yes" : anyRestriction ? "no" : "unknown",
      detail: allExplicitlyPermitted
        ? "All selected scheme records contain wording indicating benefits may be availed alongside other schemes."
        : anyRestriction
          ? "At least one selected scheme mentions a restriction or condition regarding other government schemes."
          : "No explicit clause permitting simultaneous benefits was found in the stored scheme records.",
    },
    {
      id: "other_scheme_restriction",
      label:
        lang === "hi"
          ? "2. अन्य योजनाओं से लाभ पर प्रतिबंध"
          : lang === "bn"
            ? "২. অন্য প্রকল্পের সুবিধার ওপর বিধিনিষেধ"
            : "2. Restrictions on Other Government Schemes",
      status: anyRestriction ? "caution" : "unknown",
      detail: anyRestriction
        ? `Restriction wording found in ${restrictedNames.join(", ")}. See Official Rules excerpts below.`
        : "No explicit restriction clause found in the stored text — still confirm with the department before applying.",
    },
    {
      id: "same_purpose",
      label:
        lang === "hi"
          ? "3. क्या उद्देश्य समान है?"
          : lang === "bn"
            ? "৩. প্রকল্পগুলির উদ্দেশ্য কি একই?"
            : "3. Same Purpose Overlap",
      status: samePurpose ? "caution" : "yes",
      detail: samePurpose
        ? "These schemes appear to target a similar welfare area. Similar purpose does NOT automatically make them incompatible, but overlapping-benefit checks are especially important."
        : "These schemes appear to serve different primary purposes. Different purposes do NOT automatically guarantee compatibility — confirm official exclusions.",
    },
    {
      id: "financial_overlap",
      label:
        lang === "hi"
          ? "4. समान वित्तीय सहायता पर रोक"
          : lang === "bn"
            ? "৪. আর্থিক সহায়তার পুনরাবৃত্তি নিষেধাজ্ঞা"
            : "4. Overlapping Financial Assistance Rules",
      status: hardBarCount > 0 && samePurpose ? "no" : anyRestriction ? "caution" : "unknown",
      detail:
        hardBarCount > 0 && samePurpose
          ? "Explicit overlapping-benefit restriction detected within the same welfare domain."
          : anyRestriction
            ? "Check whether the restriction applies to the exact benefit type or only to duplicate assistance."
            : "Stored records do not specify whether overlapping financial assistance is allowed or restricted.",
    },
    {
      id: "separate_eligibility",
      label:
        lang === "hi"
          ? "5. अलग पात्रता शर्तें पूरी करनी होंगी"
          : lang === "bn"
            ? "৫. পৃথক যোগ্যতার শর্ত পূরণ"
            : "5. Separate Eligibility Requirements",
      status: "caution",
      detail: activeProfile
        ? perScheme
            .map(
              (s) =>
                `${s.short_label}: ${
                  s.individual_status === "eligible"
                    ? "Appears to match recorded rules"
                    : s.individual_status === "ineligible"
                      ? "Conflict detected in profile"
                      : "Needs confirmation"
                }`
            )
            .join(" · ")
        : "Each scheme has its own independent eligibility rules. Enable your saved profile to see per-scheme checks.",
    },
    {
      id: "departments",
      label:
        lang === "hi"
          ? "6. संचालित करने वाले विभाग"
          : lang === "bn"
            ? "৬. পরিচালনাকারী দপ্তর"
            : "6. Administering Departments",
      status: "unknown",
      detail: differentDepartments
        ? "Administered by different departments/governments. Note: Different departments do NOT automatically permit receiving both benefits together."
        : "Administered under the same ministry or department — double-benefit rules are often checked carefully.",
    },
    {
      id: "declarations",
      label:
        lang === "hi"
          ? "7. अतिरिक्त घोषणा-पत्र या दस्तावेज़"
          : lang === "bn"
            ? "৭. অতিরিক্ত ঘোষণাপত্র বা নথি"
            : "7. Additional Declarations or Documents",
      status: anyDeclaration ? "caution" : "unknown",
      detail: anyDeclaration
        ? `At least one scheme mentions a declaration, affidavit, undertaking, or NOC regarding other benefits (${perScheme
            .filter((s) => s.declaration_required)
            .map((s) => s.short_label)
            .join(", ")}).`
        : "No special non-receipt declaration wording was found in the stored record — verify during application.",
    },
  ];

  const additional_checks: string[] = [];
  if (samePurpose) {
    additional_checks.push("Confirm whether receiving one scheme disqualifies you from another scheme covering the same need.");
  }
  if (differentDepartments) {
    additional_checks.push("Contact both administering departments — never assume cross-department compatibility.");
  }
  if (anyDeclaration) {
    additional_checks.push("Prepare any required self-declaration or non-receipt affidavit truthfully.");
  }
  for (const s of perScheme) {
    if (s.missing_conditions.length > 0) {
      additional_checks.push(`${s.short_label}: confirm ${s.missing_conditions.slice(0, 2).join(", ")}.`);
    }
  }
  if (additional_checks.length === 0) {
    additional_checks.push("Verify the latest official notification or FAQ for each scheme before submitting both applications.");
  }

  const official_excerpts: CompatibilityExcerpt[] = schemes.map((s, idx) => {
    const localized = applyLocalizedOverlay(s, lang);
    return {
      slug: s.slug,
      short_label: `Scheme ${letters[idx] || idx + 1}`,
      title: localized.display_title,
      source_url: s.source_url,
      apply_url: s.apply_url || s.source_url,
      checked_at: s.checked_at,
      exclusions_excerpt: (s.exclusions_full || "").slice(0, 520).trim(),
      eligibility_excerpt: (s.eligibility_full || s.eligibility_summary || "").slice(0, 520).trim(),
      important_instructions_excerpt: (s.important_instructions || "").slice(0, 380).trim(),
    };
  });

  return {
    outcome,
    outcome_title: outcomeTitles[outcome][lang] || outcomeTitles[outcome].en,
    simple_explanation,
    warning_banner,
    application_submission,
    benefit_receipt,
    before_accepting_checks,
    factors,
    schemes: perScheme,
    additional_checks: Array.from(new Set(additional_checks)).slice(0, 6),
    official_excerpts,
    profile_used: Boolean(activeProfile),
    same_purpose: samePurpose,
    different_departments: differentDepartments,
    generated_at: new Date().toISOString(),
  };
}

function cleanForSpeech(text: string, maxLen = 240): string {
  const cleaned = (text || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[•▪◦●◆★*#`_~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastPeriod = Math.max(slice.lastIndexOf("."), slice.lastIndexOf("।"), slice.lastIndexOf(";"));
  if (lastPeriod > maxLen * 0.5) return slice.slice(0, lastPeriod + 1).trim();
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trim()}.`;
}

function joinListHuman(items: string[], lang: Lang): string {
  const filtered = items.map((i) => i.trim()).filter(Boolean);
  if (filtered.length === 0) return "";
  if (filtered.length === 1) return filtered[0];
  const conj = lang === "hi" ? " और " : lang === "bn" ? " এবং " : " and ";
  if (filtered.length === 2) return `${filtered[0]}${conj}${filtered[1]}`;
  return `${filtered.slice(0, -1).join(", ")},${conj}${filtered[filtered.length - 1]}`;
}

function schemeOrdinal(idx: number, lang: Lang): string {
  if (lang === "hi") {
    return idx === 0 ? "पहली योजना" : idx === 1 ? "दूसरी योजना" : "तीसरी योजना";
  }
  if (lang === "bn") {
    return idx === 0 ? "প্রথম প্রকল্প" : idx === 1 ? "দ্বিতীয় প্রকল্প" : "তৃতীয় প্রকল্প";
  }
  return idx === 0 ? "The first scheme" : idx === 1 ? "The second scheme" : "The third scheme";
}

export function buildComparisonVoiceScript(opts: {
  schemes: SchemeRecord[];
  lang: Lang;
}): ComparisonVoiceScript {
  const { schemes, lang } = opts;
  // Strictly non-personal: never reads or includes citizen profile data.
  const comparison = buildSchemeComparison({ schemes, useProfile: false, lang });
  const compatibility = analyzeSchemeCompatibility({ schemes, useProfile: false, lang });
  const cols = comparison.columns;
  const count = cols.length;

  const titles = {
    en: [
      "Introduction",
      "Main Purpose of Each Scheme",
      "Major Benefits",
      "Eligibility Comparison",
      "Required Documents",
      "How to Apply",
      "Most Important Differences",
      "Can You Receive Both Together?",
      "Balanced Final Guidance",
    ],
    hi: [
      "परिचय",
      "हर योजना का मुख्य उद्देश्य",
      "प्रमुख लाभ",
      "पात्रता की तुलना",
      "आवश्यक दस्तावेज़",
      "आवेदन प्रक्रिया",
      "सबसे महत्वपूर्ण अंतर",
      "क्या दोनों लाभ एक साथ मिल सकते हैं?",
      "संतुलित अंतिम मार्गदर्शन",
    ],
    bn: [
      "পরিচিতি",
      "প্রতিটি প্রকল্পের মূল উদ্দেশ্য",
      "প্রধান সুবিধাসমূহ",
      "যোগ্যতার তুলনা",
      "প্রয়োজনীয় নথিপত্র",
      "আবেদন পদ্ধতি",
      "সবচেয়ে গুরুত্বপূর্ণ পার্থক্য",
      "উভয় সুবিধা কি একসাথে পাওয়া যাবে?",
      "নিরপেক্ষ চূড়ান্ত পরামর্শ",
    ],
  }[lang];

  // 1. Introduction
  const nameList = joinListHuman(cols.map((c) => c.title), lang);
  const introText =
    lang === "hi"
      ? `आइए इन ${count} सरकारी योजनाओं के बीच का अंतर सरल भाषा में समझते हैं। आज हम ${nameList} की तुलना कर रहे हैं। ${cols
          .map((c, i) =>
            `${schemeOrdinal(i, lang)} ${c.is_state_scheme ? `${c.state} राज्य सरकार की योजना है` : "केंद्र सरकार की योजना है"}, जिसे ${cleanForSpeech(c.ministry, 90)} द्वारा चलाया जाता है।`
          )
          .join(" ")}`
      : lang === "bn"
        ? `চলুন সহজ ভাষায় এই ${count}টি সরকারি প্রকল্পের পার্থক্য বুঝে নিই। আজ আমরা ${nameList} তুলনা করছি। ${cols
            .map((c, i) =>
              `${schemeOrdinal(i, lang)} হলো ${c.is_state_scheme ? `${c.state} রাজ্য সরকারের প্রকল্প` : "কেন্দ্রীয় সরকারের প্রকল্প"}, যা ${cleanForSpeech(c.ministry, 90)} পরিচালনা করে।`
            )
            .join(" ")}`
        : `Let's understand the difference between these ${count} government schemes in simple language. Today we are comparing ${nameList}. ${cols
            .map((c, i) =>
              `${schemeOrdinal(i, lang)} is ${c.is_state_scheme ? `a state scheme in ${c.state}` : "a Central Government scheme"} managed by ${cleanForSpeech(c.ministry, 90)}.`
            )
            .join(" ")}`;

  // 2. Main Purpose
  const purposeText = cols
    .map((c, i) => {
      const desc = cleanForSpeech(c.purpose.objective || c.purpose.why_introduced || c.benefit_summary, 200);
      if (lang === "hi") {
        return desc
          ? `${schemeOrdinal(i, lang)}, ${c.title}, का मुख्य उद्देश्य है: ${desc}`
          : `${schemeOrdinal(i, lang)}, ${c.title}, के उद्देश्य की विस्तृत जानकारी आधिकारिक पोर्टल पर देखी जा सकती है।`;
      }
      if (lang === "bn") {
        return desc
          ? `${schemeOrdinal(i, lang)}, ${c.title}, এর মূল উদ্দেশ্য হলো: ${desc}`
          : `${schemeOrdinal(i, lang)}, ${c.title}, এর বিস্তারিত উদ্দেশ্য সরকারি পোর্টালে দেখে নিন।`;
      }
      return desc
        ? `${schemeOrdinal(i, lang)}, ${c.title}, focuses on the following: ${desc}`
        : `${schemeOrdinal(i, lang)}, ${c.title}, does not have a short purpose summary recorded; please check the official portal.`;
    })
    .join(" ");

  // 3. Major Benefits
  const benefitsText = cols
    .map((c, i) => {
      const amt = cleanForSpeech(c.benefit_amount, 90);
      const sum = cleanForSpeech(c.benefit_summary, 180);
      const detail = amt && sum && !sum.includes(amt) ? `${amt}. ${sum}` : amt || sum;
      if (lang === "hi") {
        return detail
          ? `${schemeOrdinal(i, lang)} के तहत प्रमुख लाभ: ${detail}`
          : `${schemeOrdinal(i, lang)} की सटीक लाभ राशि डेटाबेस में दर्ज नहीं है, कृपया आधिकारिक पोर्टल से पुष्टि करें।`;
      }
      if (lang === "bn") {
        return detail
          ? `${schemeOrdinal(i, lang)}-এ প্রধান সুবিধা: ${detail}`
          : `${schemeOrdinal(i, lang)}-এর নির্দিষ্ট সুবিধার পরিমাণ আমাদের তথ্যে নেই, অনুগ্রহ করে সরকারি পোর্টালে যাচাই করুন।`;
      }
      return detail
        ? `Under ${schemeOrdinal(i, lang).toLowerCase()}, the main benefit is: ${detail}`
        : `Exact benefit details for ${schemeOrdinal(i, lang).toLowerCase()} are not listed here; please verify on the official portal.`;
    })
    .join(" ");

  // 4. Eligibility Comparison
  const diffEligRows = comparison.eligibility_matrix.filter((r) => r.differs).slice(0, 4);
  const eligRowsToRead = diffEligRows.length > 0 ? diffEligRows : comparison.eligibility_matrix.slice(0, 3);
  const eligibilityText =
    eligRowsToRead.length > 0
      ? (lang === "hi"
          ? `पात्रता की मुख्य शर्तों की तुलना इस प्रकार है। ${eligRowsToRead
              .map(
                (r) =>
                  `${r.simple_label || r.label}: ${cols
                    .map((c, i) => `${schemeOrdinal(i, lang)} में ${cleanForSpeech(r.cells[i]?.simple_detail || r.cells[i]?.detail || "जानकारी उपलब्ध नहीं", 90)}`)
                    .join("; ")}।`
              )
              .join(" ")}`
          : lang === "bn"
            ? `যোগ্যতার মূল শর্তগুলির তুলনা নিচে দেওয়া হলো। ${eligRowsToRead
                .map(
                  (r) =>
                    `${r.simple_label || r.label}: ${cols
                      .map((c, i) => `${schemeOrdinal(i, lang)}-এ ${cleanForSpeech(r.cells[i]?.simple_detail || r.cells[i]?.detail || "তথ্য উপলব্ধ নয়", 90)}`)
                      .join("; ")}।`
                )
                .join(" ")}`
            : `Here is how eligibility conditions compare. ${eligRowsToRead
                .map(
                  (r) =>
                    `For ${r.simple_label || r.label}: ${cols
                      .map((c, i) => `${schemeOrdinal(i, lang)} shows ${cleanForSpeech(r.cells[i]?.simple_detail || r.cells[i]?.detail || "information unavailable", 90)}`)
                      .join("; ")}.`
                )
                .join(" ")}`)
      : lang === "hi"
        ? "इन योजनाओं की विस्तृत पात्रता शर्तों को आवेदन से पहले आधिकारिक पोर्टल पर ज़रूर जाँचें।"
        : lang === "bn"
          ? "আবেদনের আগে প্রতিটি প্রকল্পের বিস্তারিত যোগ্যতার শর্ত সরকারি পোর্টালে যাচাই করুন।"
          : "Please check the full eligibility rules for each scheme on the official portal before applying.";

  // 5. Required Documents
  const commonDocs = comparison.documents_comparison.common_all.map((d) => d.display_name).slice(0, 5);
  const uniqueDocParts = comparison.documents_comparison.unique_by_scheme
    .filter((u) => u.documents.length > 0)
    .map((u, idx) => {
      const names = joinListHuman(u.documents.slice(0, 4).map((d) => d.name), lang);
      if (lang === "hi") return `${schemeOrdinal(idx, lang)} के लिए अलग से ${names} लग सकते हैं।`;
      if (lang === "bn") return `${schemeOrdinal(idx, lang)}-এর জন্য আলাদাভাবে ${names} লাগতে পারে।`;
      return `${schemeOrdinal(idx, lang)} additionally lists ${names}.`;
    });

  const documentsText =
    lang === "hi"
      ? `${
          commonDocs.length > 0
            ? `दोनों योजनाओं में सामान्य दस्तावेज़ हैं: ${joinListHuman(commonDocs, lang)}।`
            : "इन योजनाओं में एक जैसे दस्तावेज़ अलग-अलग हो सकते हैं।"
        } ${uniqueDocParts.join(" ")} सटीक दस्तावेज़ सूची आधिकारिक पोर्टल से भी जांच लें।`
      : lang === "bn"
        ? `${
            commonDocs.length > 0
              ? `উভয় প্রকল্পে সাধারণ নথিপত্র হলো: ${joinListHuman(commonDocs, lang)}।`
              : "এই প্রকল্পগুলিতে প্রয়োজনীয় নথি আলাদা হতে পারে।"
          } ${uniqueDocParts.join(" ")} আবেদনের আগে সরকারি পোর্টালে সম্পূর্ণ তালিকা দেখে নিন।`
        : `${
            commonDocs.length > 0
              ? `Common documents shared across the schemes include ${joinListHuman(commonDocs, lang)}.`
              : "The listed documents differ across these schemes."
          } ${uniqueDocParts.join(" ")} Always confirm the latest document list on the official portal.`;

  // 6. Application Procedures
  const applicationText = cols
    .map((c, i) => {
      const stepPreview = c.application.steps.length > 0 ? cleanForSpeech(c.application.steps.slice(0, 2).join(" "), 160) : "";
      const mode = c.application.mode_label;
      if (lang === "hi") {
        return `${schemeOrdinal(i, lang)} में आवेदन का माध्यम है: ${mode}। ${
          stepPreview ? `मुख्य प्रक्रिया: ${stepPreview}` : "कृपया आवेदन के सटीक चरण आधिकारिक पोर्टल पर देखें।"
        }`;
      }
      if (lang === "bn") {
        return `${schemeOrdinal(i, lang)}-এ আবেদনের মাধ্যম হলো: ${mode}। ${
          stepPreview ? `মূল ধাপ: ${stepPreview}` : "আবেদনের সঠিক ধাপগুলি সরকারি পোর্টালে দেখে নিন।"
        }`;
      }
      return `${schemeOrdinal(i, lang)} can be applied for via: ${mode}. ${
        stepPreview ? `Key steps include: ${stepPreview}` : "Please check the official portal for exact submission steps."
      }`;
    })
    .join(" ");

  // 7. Most Important Differences
  const topDiffs = comparison.biggest_differences.slice(0, 4);
  const diffText =
    topDiffs.length > 0
      ? (lang === "hi"
          ? `इन योजनाओं के सबसे बड़े अंतर इस प्रकार हैं। ${topDiffs
              .map((d) => `${d.label}: ${cleanForSpeech(d.summary, 130)}`)
              .join(" ")}`
          : lang === "bn"
            ? `এই প্রকল্পগুলির সবচেয়ে বড় পার্থক্য হলো: ${topDiffs
                .map((d) => `${d.label}: ${cleanForSpeech(d.summary, 130)}`)
                .join(" ")}`
            : `The most important differences are as follows. ${topDiffs
                .map((d) => `${d.label}: ${cleanForSpeech(d.summary, 130)}`)
                .join(" ")}`)
      : lang === "hi"
        ? "इन योजनाओं की शर्तें और लाभ अलग-अलग विभागों द्वारा तय किए जाते हैं।"
        : lang === "bn"
          ? "এই প্রকল্পগুলির শর্ত ও সুবিধা আলাদা দপ্তর দ্বারা নির্ধারিত হয়।"
          : "Each scheme has distinct terms managed by its respective department.";

  // 8. Receiving Both Schemes Together (from verified compatibility checker)
  const compatText =
    lang === "hi"
      ? `${compatibility.outcome_title}। ${compatibility.simple_explanation}`
      : lang === "bn"
        ? `${compatibility.outcome_title}। ${compatibility.simple_explanation}`
        : `${compatibility.outcome_title}. ${compatibility.simple_explanation}`;

  // 9. Balanced Final Guidance (shared single source of truth)
  const balanced = buildBalancedFinalRecommendation({ comparison, compatibility, lang });
  const finalText = balanced.summary;

  const sections: VoiceExplanationSection[] = [
    { id: "intro", order: 1, title: titles[0], text: introText },
    { id: "purpose", order: 2, title: titles[1], text: purposeText },
    { id: "benefits", order: 3, title: titles[2], text: benefitsText },
    { id: "eligibility", order: 4, title: titles[3], text: eligibilityText },
    { id: "documents", order: 5, title: titles[4], text: documentsText },
    { id: "application", order: 6, title: titles[5], text: applicationText },
    { id: "differences", order: 7, title: titles[6], text: diffText },
    { id: "compatibility", order: 8, title: titles[7], text: compatText },
    { id: "recommendation", order: 9, title: titles[8], text: finalText },
  ];

  const privacyNote =
    lang === "hi"
      ? "आपकी व्यक्तिगत प्रोफ़ाइल जानकारी वॉइस सेवा को नहीं भेजी जाती है।"
      : lang === "bn"
        ? "আপনার ব্যক্তিগত প্রোফাইলের তথ্য ভয়েস পরিষেবায় পাঠানো হয় না।"
        : "Your personal profile details are never sent to voice-generation services.";

  return {
    lang,
    intro_label:
      lang === "hi"
        ? "तुलना सुनें — ऑडियो सारांश"
        : lang === "bn"
          ? "তুলনা শুনুন — অডিও সারাংশ"
          : "Listen to Comparison — Audio Summary",
    full_text: sections.map((s) => `${s.title}. ${s.text}`).join("\n\n"),
    sections,
    has_compatibility_info: compatibility.outcome !== "unavailable",
    compatibility_outcome: compatibility.outcome,
    generated_by: "catalog",
    privacy_note: privacyNote,
    generated_at: new Date().toISOString(),
  };
}

export function buildBalancedFinalRecommendation(opts: {
  comparison: SchemeComparisonResult;
  compatibility: SchemeCompatibilityResult;
  lang: Lang;
}): BalancedFinalRecommendation {
  const { comparison, compatibility, lang } = opts;
  const cols = comparison.columns;

  const by_scheme = cols.map((col) => {
    const scopeNote = col.is_state_scheme
      ? lang === "hi"
        ? `${col.state} निवासी`
        : lang === "bn"
          ? `${col.state}-এর বাসিন্দা`
          : `${col.state} residents`
      : lang === "hi"
        ? "अखिल भारतीय / केंद्रीय योजना"
        : lang === "bn"
          ? "সর্বভারতীয় / কেন্দ্রীয় প্রকল্প"
          : "central / nationwide scheme";

    const purposeSnippet = cleanForSpeech(
      col.purpose.primary_beneficiary || col.purpose.objective || col.category || col.title,
      95
    );
    const benefitHint = col.benefit_amount
      ? ` (${cleanForSpeech(col.benefit_amount, 55)})`
      : "";

    const best_when =
      lang === "hi"
        ? `जब आपकी ज़रूरत ${purposeSnippet} से जुड़ी हो (${scopeNote})${benefitHint}।`
        : lang === "bn"
          ? `যখন আপনার প্রয়োজন ${purposeSnippet}-এর সাথে মেলে (${scopeNote})${benefitHint}।`
          : `When your main need matches ${purposeSnippet} (${scopeNote})${benefitHint}.`;

    const missingCheck =
      col.suitability?.status === "ineligible"
        ? lang === "hi"
          ? "आपकी सहेजी गई प्रोफ़ाइल के आधार पर कुछ अनिवार्य शर्तें मेल नहीं खा रही हैं — आधिकारिक नियम पुनः जाँचें।"
          : lang === "bn"
            ? "আপনার সংরক্ষিত প্রোফাইল অনুযায়ী কিছু আবশ্যিক শর্ত মিলছে না — সরকারি নিয়ম আবার যাচাই করুন।"
            : "Your saved profile does not match one or more listed conditions — verify the official rules first."
        : col.suitability?.status === "needs_info"
          ? lang === "hi"
            ? "पात्रता पुष्टि के लिए अपनी प्रोफ़ाइल या आधिकारिक पोर्टल पर अतिरिक्त शर्तें जाँचें।"
            : lang === "bn"
              ? "যোগ্যতা নিশ্চিত করতে প্রোফাইল বা সরকারি পোর্টালে অতিরিক্ত শর্ত যাচাই করুন।"
              : "Some eligibility details need confirmation on your profile or the official portal."
          : lang === "hi"
            ? `आवेदन से पहले ${col.document_count} सूचीबद्ध दस्तावेज़ और नवीनतम समय-सीमा आधिकारिक पोर्टल पर जाँचें।`
            : lang === "bn"
              ? `আবেদনের আগে ${col.document_count}টি তালিকাভুক্ত নথি ও সর্বশেষ সময়সীমা সরকারি পোর্টালে যাচাই করুন।`
              : `Verify the ${col.document_count} listed document(s) and latest deadline on the official portal before applying.`;

    return {
      slug: col.slug,
      short_label: col.short_label,
      title: col.title,
      best_when,
      key_check: missingCheck,
    };
  });

  const headline =
    lang === "hi"
      ? "संतुलित अंतिम मार्गदर्शन — आपके लिए कौन-सी योजना उपयुक्त हो सकती है"
      : lang === "bn"
        ? "নিরপেক্ষ চূড়ান্ত পরামর্শ — কোন প্রকল্পটি আপনার জন্য উপযুক্ত হতে পারে"
        : "Balanced Final Recommendation — Which Scheme Suits Which Need";

  const compatNote =
    lang === "hi"
      ? `${compatibility.outcome_title}: ${compatibility.simple_explanation}`
      : lang === "bn"
        ? `${compatibility.outcome_title}: ${compatibility.simple_explanation}`
        : `${compatibility.outcome_title}: ${compatibility.simple_explanation}`;

  const summary =
    lang === "hi"
      ? `इनमें से कोई एक योजना सभी के लिए बेहतर नहीं है। ${cols
          .map((col, idx) => `${schemeOrdinal(idx, lang)} (${col.title}) तब अधिक प्रासंगिक है जब आपकी मुख्य ज़रूरत ${cleanForSpeech(col.category || col.purpose.objective || col.title, 70)} से जुड़ी हो।`)
          .join(" ")} एक साथ आवेदन करने के संबंध में: ${compatNote}`
      : lang === "bn"
        ? `কোনো একটি প্রকল্প সবার জন্য সেরা নয়। ${cols
            .map((col, idx) => `${schemeOrdinal(idx, lang)} (${col.title}) তখন বেশি উপযুক্ত যখন আপনার মূল প্রয়োজন ${cleanForSpeech(col.category || col.purpose.objective || col.title, 70)} সম্পর্কিত।`)
            .join(" ")} একসাথে আবেদনের বিষয়ে: ${compatNote}`
        : `Neither scheme is universally better for everyone. ${cols
            .map((col, idx) => `${schemeOrdinal(idx, lang)} (${col.title}) fits best when your primary need involves ${cleanForSpeech(col.category || col.purpose.objective || col.title, 70)}.`)
            .join(" ")} Regarding applying for both: ${compatNote}`;

  const disclaimer =
    lang === "hi"
      ? "यह मार्गदर्शन केवल आधिकारिक योजना डेटा पर आधारित है। आवेदन से पहले हमेशा संबंधित सरकारी पोर्टल (.gov.in / .nic.in) पर अंतिम पात्रता, दस्तावेज़ और तिथियों की पुष्टि करें।"
      : lang === "bn"
        ? "এই পরামর্শ কেবল সরকারি প্রকল্পের তথ্যের ওপর ভিত্তি করে তৈরি। আবেদনের আগে সর্বদা সংশ্লিষ্ট সরকারি পোর্টাল (.gov.in / .nic.in)-এ চূড়ান্ত যোগ্যতা, নথি ও তারিখ নিশ্চিত করুন।"
        : "This recommendation is derived strictly from the same verified official scheme records shown in the comparison, compatibility check, and voice summary. Always confirm final eligibility, documents, and deadlines on official .gov.in / .nic.in portals.";

  return {
    headline,
    summary,
    by_scheme,
    compatibility_outcome: compatibility.outcome,
    compatibility_note: compatNote,
    disclaimer,
  };
}


