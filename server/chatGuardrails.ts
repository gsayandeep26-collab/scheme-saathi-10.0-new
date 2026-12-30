import { evaluateEligibility, type EligibilityResult } from "./eligibility.ts";
import { hasWelfareSignal, type AssistantIntent } from "./assistantIntent.ts";
import { applyLocalizedOverlay, hasDominantScript } from "./schemeTranslations.ts";
import type {
  CitizenProfile,
  Lang,
  RetrievedSourceRef,
  SchemeRecord,
  StructuredChatReply,
} from "./types.ts";

export const UNVERIFIED_MSG: Record<Lang, string> = {
  en: "I couldn't verify this specific scheme detail from the available official records.",
  hi: "मैं उपलब्ध आधिकारिक रिकॉर्ड से इस विशिष्ट योजना विवरण की पुष्टि नहीं कर सका।",
  bn: "উপলব্ধ সরকারি রেকর্ড থেকে আমি এই নির্দিষ্ট প্রকল্পের তথ্যটি যাচাই করতে পারিনি।",
};

export const SCOPE_NOTICE: Record<Lang, string> = {
  en: "I am a Government Scheme Information Assistant and can only answer using verified records from the official schemes database. Try asking about a central or state scheme, or share your state, age, occupation, or income.",
  hi: "मैं एक सरकारी योजना सूचना सहायक हूँ और केवल आधिकारिक योजना डेटाबेस के सत्यापित रिकॉर्ड के आधार पर उत्तर दे सकता हूँ। कृपया किसी केंद्रीय या राज्य योजना के बारे में पूछें, या अपना राज्य, आयु, व्यवसाय या आय बताएँ।",
  bn: "আমি একজন সরকারি প্রকল্প তথ্য সহায়ক এবং কেবল সরকারি প্রকল্প ডেটাবেসের যাচাইকৃত রেকর্ডের ভিত্তিতেই উত্তর দিতে পারি। অনুগ্রহ করে কোনো কেন্দ্রীয় বা রাজ্য প্রকল্প সম্পর্কে জিজ্ঞাসা করুন, অথবা আপনার রাজ্য, বয়স, পেশা বা আয় জানান।",
};

export const ELIGIBILITY_STATUS_LABELS: Record<
  Lang,
  Record<"eligible" | "needs_info" | "ineligible", string>
> = {
  en: {
    eligible: "Eligible",
    needs_info: "Potentially eligible – additional verification required",
    ineligible: "Not eligible",
  },
  hi: {
    eligible: "पात्र",
    needs_info: "संभवतः पात्र – अतिरिक्त सत्यापन आवश्यक है",
    ineligible: "पात्र नहीं",
  },
  bn: {
    eligible: "যোগ্য",
    needs_info: "সম্ভাব্য যোগ্য – অতিরিক্ত যাচাইকরণ প্রয়োজন",
    ineligible: "যোগ্য নয়",
  },
};

const OFFICIAL_EXACT_HOSTS = new Set([
  "myscheme.gov.in",
  "www.myscheme.gov.in",
  "scholarships.gov.in",
  "www.scholarships.gov.in",
  "pfrda.org.in",
  "www.pfrda.org.in",
  "jansamarth.in",
  "www.jansamarth.in",
  "umang.gov.in",
  "www.umang.gov.in",
  "india.gov.in",
  "www.india.gov.in",
  "npci.org.in",
  "www.npci.org.in",
  "uidai.gov.in",
  "www.uidai.gov.in",
  "enps.nsdl.com",
]);

export function isOfficialGovUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      OFFICIAL_EXACT_HOSTS.has(host) ||
      host.endsWith(".gov.in") ||
      host.endsWith(".nic.in")
    );
  } catch {
    return false;
  }
}

export function extractSourceName(rawUrl?: string, fallback?: string): string {
  if (rawUrl && isOfficialGovUrl(rawUrl)) {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
      if (host === "myscheme.gov.in") return "myScheme.gov.in";
      if (host === "scholarships.gov.in") return "scholarships.gov.in (NSP)";
      if (host === "india.gov.in") return "india.gov.in";
      if (host === "umang.gov.in") return "UMANG (umang.gov.in)";
      if (host === "pfrda.org.in") return "PFRDA (pfrda.org.in)";
      if (host === "jansamarth.in") return "JanSamarth (jansamarth.in)";
      return host;
    } catch {
      // fall through
    }
  }
  return fallback || "myScheme.gov.in";
}

export function extractDeadlineInfo(s: SchemeRecord, lang: Lang): string | undefined {
  const hay = [
    s.details_full || "",
    s.eligibility_full || "",
    s.how_to_apply_full || "",
    s.important_instructions || "",
  ].join(" ");
  if (!/\b(deadline|last\s*date|closing\s*date|due\s*date|apply\s*before|cut[-\s]?off\s*date)\b/i.test(hay)) {
    return undefined;
  }
  if (lang === "hi") {
    return "समय-सीमा इस रिकॉर्ड में उल्लिखित है, परंतु वर्तमान तिथि की पुष्टि आधिकारिक पोर्टल पर अवश्य करें।";
  }
  if (lang === "bn") {
    return "এই রেকর্ডে আবেদনের সময়সীমার উল্লেখ আছে, তবে বর্তমান শেষ তারিখ সরকারি পোর্টালে নিশ্চিত করুন।";
  }
  return "A deadline or last date is mentioned in the record — do not rely on unverified dates; confirm the current deadline on the official portal.";
}

const SCHEME_DOMAIN_SIGNAL =
  /\b(scheme|schemes|yojana|yojna|prakalpa|scholarship|scholarships|pension|subsidy|subsidies|grant|grants|loan|loans|mudra|kisan|awas|pmay|pmjay|ayushman|ujjwala|sukanya|ration|bpl|ews|farmer|farmers|student|students|widow|disability|divyang|pwd|health\s*card|insurance|housing|welfare|benefit|benefits|certificate|aadhaar|dbt|e-?kyc|portal|ministry|eligible|eligibility|govt|government|apply|documents?|stipend|fellowship|hostel|startup|msme|artisan|weaver|unemploy|skill|training|crop|education|school|college|maternity|woman|women|girl|senior\s*citizen|old\s*age)\b|छात्र|छात्रा|विद्यार्थी|छात्रवृत्ति|किसान|खेती|पेंशन|आवास|स्वास्थ्य|आयुष्मान|बीमा|योजना|सरकारी|लोन|ऋण|राशन|বিপিএল|ছাত্র|ছাত্রী|শিক্ষার্থী|বৃত্তি|কৃষক|চাষ|পেনশন|আবাস|বাড়ি|স্বাস্থ্য|আয়ুষ্মান|বীমা|প্রকল্প|সরকারি|ঋণ|রেশন|বিধবা|প্রতিবন্ধী|বেকার/i;

const OUT_OF_SCOPE_SIGNAL =
  /\b(weather|forecast|temperature|rain\s+today|tell\s+me\s+a\s+joke|joke|funny\s+story|recipe|how\s+to\s+cook|biryani|pasta|cake|write\s+a\s+poem|poem|essay\s+about|cricket\s+score|match\s+score|football\s+score|ipl\s+score|movie\s+recommendation|best\s+movies|song\s+lyrics|who\s+won\s+the|stock\s+price|bitcoin|crypto|ethereum|write\s+python|javascript\s+code|html\s+code|debug\s+my\s+code|solve\s+equation|homework|horoscope|astrology|capital\s+of|president\s+of\s+usa|dating\s+advice)\b/i;

export function isOutOfScopeNonSchemeQuery(question: string): boolean {
  const q = question.trim();
  if (!q) return true;
  if (SCHEME_DOMAIN_SIGNAL.test(q) || hasWelfareSignal(q)) return false;
  return OUT_OF_SCOPE_SIGNAL.test(q);
}

export function buildRetrievedSources(schemes: SchemeRecord[], lang: Lang): RetrievedSourceRef[] {
  const refs: RetrievedSourceRef[] = [];
  const seen = new Set<string>();
  for (const s of schemes.filter((x) => x.active).slice(0, 5)) {
    if (seen.has(s.slug)) continue;
    seen.add(s.slug);
    const loc = applyLocalizedOverlay(s, lang);
    const safeUrl = isOfficialGovUrl(s.source_url)
      ? s.source_url
      : isOfficialGovUrl(s.apply_url)
        ? s.apply_url
        : "https://www.myscheme.gov.in";
    refs.push({
      slug: s.slug,
      title: loc.display_title,
      source_url: safeUrl,
      last_verified_date: s.last_verified_date || s.checked_at || "",
    });
  }
  return refs;
}

export function resolveVerifiedEligibilityStatus(
  elig: EligibilityResult,
  lang: Lang
): { code: "eligible" | "needs_info" | "ineligible"; label: string } {
  // NEVER declare someone "Eligible" unless mandatory conditions exist, at least 2 criteria are verified,
  // and ALL mandatory conditions are verified met.
  const requiredCriteria = elig.criteria.filter((c) => c.required);
  const allRequiredMet =
    requiredCriteria.length > 0 && requiredCriteria.every((c) => c.status === "met");
  const code: "eligible" | "needs_info" | "ineligible" =
    elig.status === "ineligible"
      ? "ineligible"
      : elig.has_verified_rules &&
          elig.status === "eligible" &&
          allRequiredMet &&
          elig.met_count >= 2
        ? "eligible"
        : "needs_info";
  return {
    code,
    label: ELIGIBILITY_STATUS_LABELS[lang]?.[code] || ELIGIBILITY_STATUS_LABELS.en[code],
  };
}

export interface ExtractedFacts {
  mentionsStudent: boolean;
  mentionsSchool: boolean;
  mentionsCollege: boolean;
  mentionsBpl: boolean;
  mentionsGirlOrFemale: boolean;
  mentionsFarmer: boolean;
  mentionsBusiness: boolean;
  mentionsPension: boolean;
  mentionsHousing: boolean;
  mentionsHealth: boolean;
  mentionsLpg: boolean;
  mentionsSavings: boolean;
  explicitAge?: number;
  mergedProfile: CitizenProfile;
}

const MATCH = {
  student: /\b(student|students|study|studying|scholarship|scholarships|education|school|college|university|degree|tuition|class\s*\d+|pre[-\s]?matric|post[-\s]?matric)\b|छात्र|छात्रा|विद्यार्थी|पढ़ाई|छात्रवृत्ति|स्कूल|कॉलेज|শিক্ষার্থী|ছাত্র|ছাত্রী|পড়াশোনা|বৃত্তি|স্কুল|কলেজ/i,
  school: /\b(school|pre[-\s]?matric|class\s*([1-9]|10)\b|high\s*school)\b|स्कूल|कक्षा\s*([1-9]|10)|স্কুল|শ্রেণি\s*([1-9]|10)/i,
  college: /\b(college|university|degree|undergrad|graduate|post[-\s]?grad|phd|b\.?tech|b\.?sc|b\.?com|b\.?a\b|class\s*1[12]|post[-\s]?matric)\b|कॉलेज|स्नातक|विश्वविद्यालय|কলেজ|স্নাতক|বিশ্ববিদ্যালয়/i,
  bpl: /\b(bpl|below poverty|poor|poverty|low[-\s]?income|ration\s*card|ews|priority\s*card|antyodaya)\b|गरीब|बीपीएल|राशन|कम आय|বিপিএল|দরিদ্র|গরিব|রেশন/i,
  girlFemale: /\b(girl|girls|daughter|woman|women|female|lady|ladies|wife|mother|sister)\b|लड़की|बेटी|महिला|बालिका|বালিকা|মেয়ে|মহিলা|কন্যা/i,
  farmer: /\b(farmer|farmers|kisan|farm|farming|agriculture|agricultural|crop|crops|cultivat|land\s*owner|khasra|khata)\b|किसान|खेती|कृषि|जमीन|কৃষক|চাষ|জমি|কৃষি/i,
  business: /\b(business|shop|loan|loans|mudra|vendor|street vendor|artisan|tailor|workshop|startup|self[-\s]?employ|micro[-\s]?business|credit)\b|व्यापार|दुकान|ऋण|लोन|कारीगर|ব্যবসা|দোকান|ঋণ|কারিগর/i,
  pension: /\b(pension|retire|retirement|old\s*age|senior\s*citizen|after\s*60|atal\s*pension|apy)\b|पेंशन|बुढ़ापा|वृद्ध|পেনশন|বৃদ্ধ/i,
  housing: /\b(house|home|awas|pmay|shelter|kutcha|pucca|homeless|roof)\b|घर|मकान|आवास|কুঁড়ে|আবাস|বাড়ি/i,
  health: /\b(health|hospital|medical|doctor|treatment|illness|surgery|insurance|ayushman|pm[-\s]?jay)\b|स्वास्थ्य|अस्पताल|इलाज|बीमा|आयुष्मान|স্বাস্থ্য|হাসপাতাল|চিকিৎসা|বীমা|আয়ুষ্মান/i,
  lpg: /\b(lpg|gas|cylinder|ujjwala|stove|cooking\s*fuel)\b|गैस|सिलेंडर|उज्ज्वला|चूल्हा|গ্যাস|সিলিন্ডার|উজ্জ্বলা/i,
  savings: /\b(saving|savings|deposit|account|sukanya|ssy|interest|future)\b|बचत|खाता|सुकन्या|সঞ্চয়|সুকন্যা/i,
};

export function extractFactsFromMessage(
  question: string,
  history: { role: "user" | "assistant"; content: string }[],
  baseProfile?: CitizenProfile
): ExtractedFacts {
  const userText = [
    ...history.filter((h) => h.role === "user").slice(-3).map((h) => h.content),
    question,
  ].join(" ");

  const normalizedAgeText = userText
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

  const ageMatch =
    /\b(?:i am|i'm|i am a|i'm a|my age is|aged|daughter is|girl is|she is|he is)\s*(\d{1,2})\b/i.exec(normalizedAgeText) ||
    /\b(\d{1,2})\s*(?:-\s*)?(?:years?\s*old|yrs?\s*old|yr\s*old|year\s*old)\b/i.exec(normalizedAgeText) ||
    /(?:उम्र|आयु|বয়স)\s*[:\-]?\s*(\d{1,2})\b/i.exec(normalizedAgeText) ||
    /(?<!\b(?:after|at|above|over|below|under|from|till|until|by)\s)\bage\s*[:\-]?\s*(\d{1,2})\b/i.exec(normalizedAgeText);
  const parsedAge = ageMatch ? Number(ageMatch[1]) : undefined;
  const explicitAge =
    parsedAge !== undefined && parsedAge >= 1 && parsedAge <= 105 ? parsedAge : baseProfile?.age;

  const mentionsStudent =
    MATCH.student.test(userText) ||
    baseProfile?.occupation === "student" ||
    baseProfile?.current_status === "student";
  const mentionsSchool = MATCH.school.test(userText);
  const mentionsCollege =
    MATCH.college.test(userText) ||
    ["class_12", "diploma", "undergraduate", "postgraduate", "doctorate"].includes(
      baseProfile?.education_qualification || ""
    );
  const mentionsBpl = MATCH.bpl.test(userText) || baseProfile?.has_bpl_or_priority_card === true;
  const mentionsGirlOrFemale = MATCH.girlFemale.test(userText) || baseProfile?.gender === "female";
  const mentionsFarmer =
    MATCH.farmer.test(userText) ||
    baseProfile?.occupation === "farmer" ||
    baseProfile?.current_status === "farmer" ||
    baseProfile?.owns_cultivable_land === true;
  const mentionsBusiness =
    MATCH.business.test(userText) ||
    baseProfile?.occupation === "artisan_vendor" ||
    baseProfile?.occupation === "self_employed" ||
    baseProfile?.occupation === "business_owner" ||
    baseProfile?.current_status === "self_employed";
  const mentionsPension = MATCH.pension.test(userText);
  const mentionsHousing = MATCH.housing.test(userText);
  const mentionsHealth = MATCH.health.test(userText);
  const mentionsLpg = MATCH.lpg.test(userText);
  const mentionsSavings = MATCH.savings.test(userText);

  const mergedProfile: CitizenProfile = { ...(baseProfile || {}) };
  if (explicitAge !== undefined) mergedProfile.age = explicitAge;
  if (mentionsGirlOrFemale) mergedProfile.gender = "female";
  if (mentionsBpl) mergedProfile.has_bpl_or_priority_card = true;
  if (mentionsStudent && !mergedProfile.occupation) mergedProfile.occupation = "student";
  else if (mentionsFarmer && !mergedProfile.occupation) mergedProfile.occupation = "farmer";

  return {
    mentionsStudent,
    mentionsSchool,
    mentionsCollege,
    mentionsBpl,
    mentionsGirlOrFemale,
    mentionsFarmer,
    mentionsBusiness,
    mentionsPension,
    mentionsHousing,
    mentionsHealth,
    mentionsLpg,
    mentionsSavings,
    explicitAge,
    mergedProfile,
  };
}

export interface SchemeVerdict {
  slug: string;
  title: string;
  bucket: "best_match" | "need_to_check" | "excluded";
  reason: string;
  eligibility_status: "eligible" | "ineligible" | "needs_info";
  eligibility_label: string;
  payout_timing: string;
}

const isSlug = (slug: string, ...candidates: string[]) => candidates.includes(slug);

export function classifySchemesForTurn(
  schemes: SchemeRecord[],
  facts: ExtractedFacts,
  lang: Lang = "en",
  intent?: AssistantIntent
): { verdicts: SchemeVerdict[]; excludedSlugs: Set<string> } {
  const active = schemes.filter((s) => s.active);
  const verdicts: SchemeVerdict[] = [];
  const excludedSlugs = new Set<string>();
  const isInformationalIntent =
    intent === "scheme_explanation" ||
    intent === "scheme_comparison" ||
    intent === "application_guidance" ||
    intent === "document_assistance" ||
    intent === "department_inquiry" ||
    intent === "followup_question" ||
    intent === "rejection_assistance" ||
    intent === "general_welfare_knowledge";

  for (const s of active) {
    const elig = evaluateEligibility(s, facts.mergedProfile, lang);
    const verifiedStatus = resolveVerifiedEligibilityStatus(elig, lang);
    const loc = applyLocalizedOverlay(s, lang);
    let bucket: SchemeVerdict["bucket"] = "need_to_check";
    let reason = elig.summary;

    // For explanation, comparison, guidance, document, department, or follow-up questions,
    // never hide a retrieved scheme simply because the user didn't repeat their personal facts.
    if (isInformationalIntent) {
      bucket = verifiedStatus.code === "eligible" ? "best_match" : "need_to_check";
      reason = elig.summary;
    } else if (elig.status === "ineligible") {
      bucket = "excluded";
      reason = `${ELIGIBILITY_STATUS_LABELS[lang].ineligible}: ${elig.summary}`;
    } else if (isSlug(s.slug, "apy", "atal-pension-yojana")) {
      if (facts.explicitAge !== undefined && (facts.explicitAge < 18 || facts.explicitAge > 40)) {
        bucket = "excluded";
        reason = "Enrolment age is 18–40 years per official criteria.";
      } else if (facts.mentionsStudent && !facts.mentionsPension) {
        bucket = "excluded";
        reason = "Retirement pension scheme — excluded because the question is about student support.";
      } else if (!facts.mentionsPension) {
        bucket = "excluded";
        reason = "Excluded unless asking specifically about retirement pension.";
      } else {
        bucket = verifiedStatus.code === "eligible" ? "best_match" : "need_to_check";
      }
    } else if (isSlug(s.slug, "ssy", "sukanya-samriddhi-yojana")) {
      if (facts.explicitAge !== undefined && facts.explicitAge >= 10) {
        bucket = "excluded";
        reason = "Only for a girl child below 10 years old.";
      } else if (facts.mentionsGirlOrFemale && (facts.explicitAge === undefined || facts.explicitAge < 10)) {
        bucket = verifiedStatus.code === "eligible" ? "best_match" : "need_to_check";
      } else if (!facts.mentionsSavings && !facts.mentionsGirlOrFemale) {
        bucket = "excluded";
        reason = "Only applies to households with a girl child under 10 years old.";
      }
    } else if (s.slug === "pm-kisan") {
      if (!facts.mentionsFarmer && facts.mergedProfile.owns_cultivable_land !== true) {
        bucket = "excluded";
        reason = "Only for eligible farmer families owning cultivable land.";
      } else {
        bucket = verifiedStatus.code === "eligible" ? "best_match" : "need_to_check";
      }
    } else if (isSlug(s.slug, "pmmy", "pm-mudra-yojana")) {
      if (!facts.mentionsBusiness) {
        bucket = "excluded";
        reason = "Business loan scheme — excluded because the question is not about business credit.";
      } else {
        bucket = verifiedStatus.code === "eligible" ? "best_match" : "need_to_check";
      }
    } else if (facts.mentionsStudent && !facts.mentionsPension && s.category === "pension") {
      bucket = "excluded";
      reason = "Retirement pension scheme — excluded for student support queries.";
    } else if (
      /\bpre[-\s]?matric\b/i.test(s.title.en) &&
      (facts.mentionsCollege ||
        ["undergraduate", "postgraduate", "doctorate"].includes(
          facts.mergedProfile.education_qualification || ""
        ))
    ) {
      bucket = "excluded";
      reason = "Pre-matric scholarship is for school students (up to Class 10), not college/higher-education students.";
    } else if (verifiedStatus.code === "eligible") {
      bucket = "best_match";
      reason = elig.summary;
    } else {
      bucket = "need_to_check";
      reason = elig.summary;
    }

    if (bucket === "excluded") excludedSlugs.add(s.slug);
    verdicts.push({
      slug: s.slug,
      title: loc.display_title,
      bucket,
      reason,
      eligibility_status: verifiedStatus.code,
      eligibility_label: verifiedStatus.label,
      payout_timing: UNVERIFIED_MSG[lang],
    });
  }

  return { verdicts, excludedSlugs };
}

function pickLocalizedTitle(rawTitle: string | undefined, locTitle: string, lang: Lang): string {
  const candidate = (rawTitle || "").trim();
  if (lang === "en") return candidate || locTitle;
  if (candidate && hasDominantScript(candidate, lang)) return candidate;
  if (locTitle && hasDominantScript(locTitle, lang)) return locTitle;
  return candidate || locTitle;
}

function pickLocalizedBenefit(rawBenefit: string | undefined, locBenefit: string, fallback: string, lang: Lang): string {
  const candidate = (rawBenefit || "").trim();
  if (lang === "en") return candidate || locBenefit || fallback;
  if (candidate && (hasDominantScript(candidate, lang) || /^[\d₹Rs.,\s\-+/%]+$/i.test(candidate))) return candidate;
  if (locBenefit && (hasDominantScript(locBenefit, lang) || /^[\d₹Rs.,\s\-+/%]+$/i.test(locBenefit))) return locBenefit;
  return candidate || locBenefit || fallback;
}

function cleanRecordDocs(s: SchemeRecord, lang: Lang): string {
  const loc = applyLocalizedOverlay(s, lang);
  const full = (loc.documents_full || s.documents_full || "").trim();
  if (full) {
    return full.length > 360 ? `${full.slice(0, 357).trimEnd()}…` : full;
  }
  const realIds = (s.documents_required || []).filter((d) => d && d !== "other");
  if (realIds.length > 0) {
    return realIds.join(", ");
  }
  return UNVERIFIED_MSG[lang];
}

function cleanRecordProcedure(s: SchemeRecord, lang: Lang): string {
  const loc = applyLocalizedOverlay(s, lang);
  if (loc.application_steps && loc.application_steps.length > 0) {
    const joined = loc.application_steps.slice(0, 3).join(" ");
    return joined.length > 420 ? `${joined.slice(0, 417).trimEnd()}…` : joined;
  }
  const full = (loc.how_to_apply_full || s.how_to_apply_full || "").trim();
  if (full) {
    return full.length > 420 ? `${full.slice(0, 417).trimEnd()}…` : full;
  }
  return UNVERIFIED_MSG[lang];
}

export function enforcePostCheckGuardrails(
  raw: StructuredChatReply,
  schemes: SchemeRecord[],
  excludedSlugs: Set<string>,
  lang: Lang = "en",
  profile?: CitizenProfile
): { cleaned: StructuredChatReply; cited_slugs: string[] } {
  const bySlug = new Map(schemes.map((s) => [s.slug, s]));
  const effProfile = profile || {};

  const best_matches = (raw.best_matches || [])
    .filter((item) => {
      const s = bySlug.get(item.slug);
      if (!s || excludedSlugs.has(item.slug)) return false;
      const elig = evaluateEligibility(s, effProfile, lang);
      // Never allow an ineligible scheme into best_matches
      return elig.status !== "ineligible";
    })
    .map((item) => {
      const s = bySlug.get(item.slug)!;
      const loc = applyLocalizedOverlay(s, lang);
      const elig = evaluateEligibility(s, effProfile, lang);
      const verified = resolveVerifiedEligibilityStatus(elig, lang);
      const safeSourceUrl = isOfficialGovUrl(s.source_url) ? s.source_url : "";
      const safeApplyUrl = isOfficialGovUrl(s.apply_url) ? s.apply_url : safeSourceUrl;
      const hasDocs = Boolean((s.documents_full || "").trim() || (s.documents_required || []).some((d) => d && d !== "other"));
      const hasSteps = Boolean((s.application_steps || []).length > 0 || (s.how_to_apply_full || "").trim());
      const verification_level: "verified" | "requires_confirmation" | "unavailable" =
        verified.code === "eligible" && safeSourceUrl && hasDocs && hasSteps
          ? "verified"
          : safeSourceUrl
            ? "requires_confirmation"
            : "unavailable";
      const discrepancyNote = item.discrepancy_note?.trim() || undefined;

      return {
        ...item,
        title: pickLocalizedTitle(item.title, loc.display_title, lang),
        benefit_amount: pickLocalizedBenefit(
          item.benefit_amount,
          loc.display_benefit_amount,
          s.benefit_amount || UNVERIFIED_MSG[lang],
          lang
        ),
        documents_needed: (item.documents_needed || "").trim() || cleanRecordDocs(s, lang),
        next_step: (item.next_step || "").trim() || cleanRecordProcedure(s, lang),
        source_url: safeSourceUrl,
        apply_url: safeApplyUrl || undefined,
        source_name: extractSourceName(safeSourceUrl || safeApplyUrl, s.state_or_ministry || s.ministry),
        last_verified_date: s.last_verified_date || s.checked_at || "",
        eligibility_code: verified.code,
        eligibility_status: verified.label,
        deadline_info: extractDeadlineInfo(s, lang),
        verification_level,
        ...(discrepancyNote ? { discrepancy_note: discrepancyNote } : {}),
      };
    });

  const seenBest = new Set(best_matches.map((m) => m.slug));
  const need_to_check = (raw.need_to_check || [])
    .filter((item) => {
      const s = bySlug.get(item.slug);
      if (!s || excludedSlugs.has(item.slug) || seenBest.has(item.slug)) return false;
      const elig = evaluateEligibility(s, effProfile, lang);
      return elig.status !== "ineligible";
    })
    .map((item) => {
      const s = bySlug.get(item.slug)!;
      const loc = applyLocalizedOverlay(s, lang);
      const elig = evaluateEligibility(s, effProfile, lang);
      const verified = resolveVerifiedEligibilityStatus(elig, lang);
      const safeSourceUrl = isOfficialGovUrl(s.source_url) ? s.source_url : "";
      const safeApplyUrl = isOfficialGovUrl(s.apply_url) ? s.apply_url : safeSourceUrl;
      const discrepancyNote = item.discrepancy_note?.trim() || undefined;

      return {
        ...item,
        title: pickLocalizedTitle(item.title, loc.display_title, lang),
        benefit_amount: pickLocalizedBenefit(
          item.benefit_amount,
          loc.display_benefit_amount,
          s.benefit_amount || UNVERIFIED_MSG[lang],
          lang
        ),
        documents_needed: (item.documents_needed || "").trim() || cleanRecordDocs(s, lang),
        next_step: (item.next_step || "").trim() || cleanRecordProcedure(s, lang),
        source_url: safeSourceUrl,
        apply_url: safeApplyUrl || undefined,
        source_name: extractSourceName(safeSourceUrl || safeApplyUrl, s.state_or_ministry || s.ministry),
        last_verified_date: s.last_verified_date || s.checked_at || "",
        eligibility_code: verified.code,
        eligibility_status: verified.label,
        deadline_info: extractDeadlineInfo(s, lang),
        verification_level: safeSourceUrl ? ("requires_confirmation" as const) : ("unavailable" as const),
        ...(discrepancyNote ? { discrepancy_note: discrepancyNote } : {}),
      };
    });

  const cited_slugs = Array.from(
    new Set([...best_matches.map((m) => m.slug), ...need_to_check.map((m) => m.slug)])
  );
  const retrieved_sources = buildRetrievedSources(schemes, lang);
  const hasAnyResults = best_matches.length > 0 || need_to_check.length > 0;
  const safePortalUrl = isOfficialGovUrl(raw.official_portal_url)
    ? raw.official_portal_url
    : hasAnyResults
      ? "https://www.myscheme.gov.in"
      : undefined;

  const cleanKeyPoints = Array.isArray(raw.key_points)
    ? raw.key_points.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 8)
    : undefined;
  const cleanSteps = Array.isArray(raw.steps)
    ? raw.steps
        .filter((st) => st && (st.title || st.detail))
        .map((st) => ({
          title: String(st.title || "").trim().slice(0, 120),
          detail: String(st.detail || "").trim().slice(0, 500),
        }))
        .slice(0, 8)
    : undefined;
  const cleanTable =
    raw.comparison_table &&
    Array.isArray(raw.comparison_table.headers) &&
    raw.comparison_table.headers.length >= 2 &&
    Array.isArray(raw.comparison_table.rows) &&
    raw.comparison_table.rows.length > 0
      ? {
          headers: raw.comparison_table.headers.map((h) => String(h || "").trim()).slice(0, 5),
          rows: raw.comparison_table.rows
            .filter((r) => Array.isArray(r) && r.length > 0)
            .map((r) => r.map((cell) => String(cell ?? "").trim()).slice(0, 5))
            .slice(0, 10),
        }
      : undefined;
  const cleanCategories = Array.isArray(raw.categories_explored)
    ? raw.categories_explored.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 6)
    : undefined;

  return {
    cleaned: {
      direct_answer:
        (raw.direct_answer || "").trim() ||
        (hasAnyResults ? UNVERIFIED_MSG[lang] : `${UNVERIFIED_MSG[lang]} ${SCOPE_NOTICE[lang]}`),
      ...(raw.response_type ? { response_type: raw.response_type } : {}),
      ...(cleanKeyPoints && cleanKeyPoints.length > 0 ? { key_points: cleanKeyPoints } : {}),
      ...(cleanTable ? { comparison_table: cleanTable } : {}),
      ...(cleanSteps && cleanSteps.length > 0 ? { steps: cleanSteps } : {}),
      ...(cleanCategories && cleanCategories.length > 0 ? { categories_explored: cleanCategories } : {}),
      ...(raw.clarification_note?.trim() ? { clarification_note: raw.clarification_note.trim().slice(0, 420) } : {}),
      ...(typeof raw.is_general_info === "boolean" ? { is_general_info: raw.is_general_info } : {}),
      ...(raw.disclaimer?.trim() ? { disclaimer: raw.disclaimer.trim().slice(0, 320) } : {}),
      best_matches,
      need_to_check,
      not_for_you_note: raw.not_for_you_note || "",
      follow_up_questions: (raw.follow_up_questions || []).slice(0, 4),
      official_portal_note: raw.official_portal_note,
      official_portal_url: safePortalUrl,
      retrieved_sources,
      unverified_notice: raw.unverified_notice,
    },
    cited_slugs,
  };
}
