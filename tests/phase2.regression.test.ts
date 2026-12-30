import assert from "node:assert/strict";
import { classifyAssistantQuery } from "../server/assistantIntent.ts";
import { analyzeSchemeCompatibility } from "../server/comparator.ts";
import { evaluateEligibility, normalizeDistrictName } from "../server/eligibility.ts";
import { withGeminiDeadline } from "../server/gemini.ts";
import {
  canAnswerConceptLocally,
  diagnoseRejectionLocally,
  generateLocalSchemeChat,
  matchRejectionPattern,
} from "../server/localFallback.ts";
import {
  classifySchemeLink,
  extractBenefitAmount,
  extractBenefitInfo,
  extractDistrictRestriction,
  getAllSchemes,
  getSchemeBySlug,
} from "../server/schemeLoader.ts";
import {
  computeSchemeSourceHash,
  getSchemeTranslation,
  preservesCriticalFacts,
} from "../server/schemeTranslations.ts";
import { getSchemeLinkLabel } from "../src/utils/urls.ts";
import type { SchemeRecord } from "../server/types.ts";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error("  ", err instanceof Error ? err.message : err);
  }
}

function makeSyntheticScheme(partial: Partial<SchemeRecord> & { slug: string; titleEn: string }): SchemeRecord {
  const { titleEn, slug, ...rest } = partial;
  return {
    slug,
    category: "education",
    ministry: "Test Ministry",
    state_or_ministry: "Test Ministry",
    state: "All India",
    is_state_scheme: false,
    checked_at: "",
    source_url: "https://www.myscheme.gov.in/schemes/test",
    apply_url: "https://www.myscheme.gov.in/schemes/test",
    translation_reviewed: true,
    active: true,
    title: { en: titleEn, hi: titleEn, bn: titleEn },
    summary: { en: "Summary", hi: "Summary", bn: "Summary" },
    benefit: { en: "Benefit", hi: "Benefit", bn: "Benefit" },
    benefit_amount: "View official benefit details",
    eligibility_summary: "Check rules.",
    eligibility_rules: [],
    documents_required: [],
    application_steps: [],
    faqs: [],
    tags: [],
    ...rest,
  };
}

async function main() {
  // Group 1: AI routing & bounded deadline (BUG-09)
  await test("BUG-09: conceptual question routes locally via KB in EN/HI/BN", () => {
    const q = "What is the difference between central and state schemes?";
    const cls = classifyAssistantQuery({ question: q, history: [], lang: "en" });
    assert.equal(canAnswerConceptLocally(cls), true);
    for (const lang of ["en", "hi", "bn"] as const) {
      const reply = generateLocalSchemeChat({ question: q, lang, schemes: [], history: [], classified: cls });
      assert.equal(reply.mode, "catalog");
      assert.ok(reply.answer.length > 40, `Expected substantial ${lang} KB answer`);
    }
  });

  await test("BUG-09: withGeminiDeadline rejects cleanly when deadline expires", async () => {
    const slow = new Promise<string>((resolve) => setTimeout(() => resolve("late"), 500));
    await assert.rejects(
      () => withGeminiDeadline(slow, 40, "test_op", "gemini-4-hydrogen"),
      /timed out/i
    );
  });

  // Group 2: Rejection Helper 12 situations EN/HI/BN + grounding (BUG-10)
  await test("BUG-10: rejection patterns classify 12 distinct situations", () => {
    const samples: [string, string][] = [
      ["Your e-KYC is pending on portal", "ekyc"],
      ["Please resubmit a legible income certificate.", "income_certificate"],
      ["Uploaded scan is blurry and unreadable", "unclear_document"],
      ["Your certificate is expired from previous financial year", "expired_certificate"],
      ["Mandatory caste certificate is missing and not uploaded", "missing_document"],
      ["Name mismatch between Aadhaar and application", "name_dob_mismatch"],
      ["Invalid IFSC code / PFMS rejected bank account number", "bank_account_ifsc"],
      ["Aadhaar not seeded with NPCI for DBT transfer", "aadhaar_dbt"],
      ["Pending verification by head of institution (HOI)", "institution_verification"],
      ["Incomplete application form, signature missing", "incomplete_application"],
      ["Duplicate application found, already registered", "duplicate_application"],
      ["Applicant is ineligible due to income tax exclusion", "ineligible_rule"],
    ];
    for (const [text, expectedId] of samples) {
      const match = matchRejectionPattern(text);
      assert.ok(match, `Expected pattern match for: ${text}`);
      assert.equal(match.id, expectedId, `Expected ${expectedId} for "${text}", got ${match.id}`);
    }
  });

  await test("BUG-10: unconfirmed generic scholarship notice keeps BUG-08 grounding EN/HI/BN", () => {
    const notice = "Your scholarship application is on hold. Please resubmit a legible income certificate.";
    const allSchemes = getAllSchemes();
    for (const lang of ["en", "hi", "bn"] as const) {
      const d = diagnoseRejectionLocally({ noticeText: notice, lang, schemes: allSchemes });
      assert.equal(d.scheme_identification_status, "unknown");
      assert.equal(d.matched_scheme_slug, undefined);
      assert.equal(d.official_link, "https://www.myscheme.gov.in");
      assert.equal(d.official_link_label, "general_portal");
      assert.ok(d.plain_explanation.length > 15);
    }
  });

  // Group 3: Translation versioning & critical-fact preservation (BUG-11)
  await test("BUG-11: source hash changes when English source text changes", () => {
    const base = makeSyntheticScheme({ slug: "h1", titleEn: "Test Scholarship" });
    const changed = makeSyntheticScheme({ slug: "h1", titleEn: "Test Scholarship Updated" });
    assert.notEqual(computeSchemeSourceHash(base), computeSchemeSourceHash(changed));
  });

  await test("BUG-11: preservesCriticalFacts accepts Indic numerals and flags dropped amounts/negations/URLs", () => {
    const okHi = preservesCriticalFacts("₹12,000 per year. Not eligible if employed.", "₹१२,००० प्रति वर्ष। नौकरी करने वाले अपात्र हैं।", "hi");
    assert.equal(okHi.ok, true);

    const droppedNum = preservesCriticalFacts("₹12,000 per year", "प्रति वर्ष सहायता", "hi");
    assert.equal(droppedNum.ok, false);
    assert.ok(droppedNum.reasons.some((r) => r.startsWith("missing_number")));

    const droppedNeg = preservesCriticalFacts("Applicant is not eligible if already availing", "आवेदक को लाभ मिलेगा", "hi");
    assert.equal(droppedNeg.ok, false);
    assert.ok(droppedNeg.reasons.includes("missing_negation"));

    const droppedUrl = preservesCriticalFacts("Visit https://scholarships.gov.in", "आधिकारिक पोर्टल पर जाएँ", "hi");
    assert.equal(droppedUrl.ok, false);
    assert.ok(droppedUrl.reasons.some((r) => r.startsWith("missing_url")));
  });

  // Group 4: Benefit extraction across all 2,063 records (BUG-13)
  await test("BUG-13: zero malformed 'rs,' or punctuation-only benefit_amount across full 2,063 catalog", () => {
    const schemes = getAllSchemes();
    assert.equal(schemes.length, 2063);
    const bad = schemes.filter((s) => {
      const amt = (s.benefit_amount || "").trim();
      return /^rs[.,]?$/i.test(amt) || amt === "₹" || /^[.,;\s-]+$/.test(amt);
    });
    assert.equal(bad.length, 0, `Malformed benefit_amount found: ${bad.slice(0, 5).map((s) => `${s.slug}:${s.benefit_amount}`).join(", ")}`);
  });

  await test("BUG-13: handles 'farmers,' non-match, multi-tier svmcms, csss-cus range, and foreign CAD", () => {
    assert.equal(extractBenefitAmount("Support for farmers, workers, and others, with guidance.", "Help Scheme"), "View official benefit details");
    assert.equal(extractBenefitAmount("Annual family income below ₹2,50,000 eligible for mentorship.", "Mentor Scheme"), "View official benefit details");

    const svmcms = getSchemeBySlug("svmcms");
    assert.ok(svmcms);
    assert.equal(svmcms.benefit_info?.is_multi_tier, true);
    assert.ok(svmcms.benefit_amount.includes("1,000") && svmcms.benefit_amount.includes("8,000"), `Unexpected svmcms benefit: ${svmcms.benefit_amount}`);

    const csss = getSchemeBySlug("csss-cus");
    assert.ok(csss);
    assert.ok(csss.benefit_amount.includes("12,000") && csss.benefit_amount.includes("20,000"), `Unexpected csss benefit: ${csss.benefit_amount}`);

    const amGris = extractBenefitInfo("The total cost of the program is $12,000 CAD per student.", "AM-GRIS");
    assert.equal(amGris.type, "foreign_currency");
    assert.ok(amGris.display.includes("12,000") && amGris.display.includes("CAD"));
  });

  // Group 5: District matching (BUG-14)
  await test("BUG-14: ignores office locations & universal district text, enforces explicit district with spelling variants", () => {
    assert.deepEqual(extractDistrictRestriction("Apply at the District Industries Centre in any district of the state."), []);
    assert.deepEqual(extractDistrictRestriction("Contact the District Programme Officer for verification."), []);
    assert.deepEqual(extractDistrictRestriction("Only for residents of Bengaluru district."), ["Bengaluru"]);

    assert.equal(normalizeDistrictName("Bangalore"), "bengaluru");
    assert.equal(normalizeDistrictName("Calcutta district"), "kolkata");
    assert.equal(normalizeDistrictName("Prayagraj"), "prayagraj");
    assert.equal(normalizeDistrictName("Allahabad"), "prayagraj");

    const districtRestricted = makeSyntheticScheme({
      slug: "dist-only",
      titleEn: "Bengaluru Pilot Grant",
      eligibility_rules: [{ field: "district", label: "Resident of Bengaluru", op: "eq", value: "Bengaluru", required: true }],
    });
    assert.equal(evaluateEligibility(districtRestricted, { district: "Bangalore" }, "en").status, "eligible");
    assert.equal(evaluateEligibility(districtRestricted, { district: "Mysuru" }, "en").status, "ineligible");

    const stateWide = makeSyntheticScheme({
      slug: "wb-wide",
      titleEn: "WB State Scheme",
      is_state_scheme: true,
      state: "West Bengal",
      eligibility_rules: [{ field: "state", label: "Resident of West Bengal", op: "eq", value: "West Bengal", required: true }],
    });
    const stateWideRes = evaluateEligibility(stateWide, { state: "West Bengal", district: "Howrah" }, "en");
    assert.notEqual(stateWideRes.status, "ineligible");
    assert.equal(stateWideRes.rejection_reasons.length, 0);
    assert.equal(stateWideRes.met_count, 1);
  });

  // Group 6: Official link classification (BUG-15)
  await test("BUG-15: all 2,063 myScheme URLs classified as scheme_info_page, never direct_portal", () => {
    const schemes = getAllSchemes();
    const mySchemePages = schemes.filter((s) => s.link_info?.link_type === "scheme_info_page");
    assert.equal(mySchemePages.length, 2063);
    assert.equal(mySchemePages[0].link_info?.label_en, "View on myScheme");
    assert.equal(mySchemePages[0].link_info?.is_direct_apply, false);

    const direct = classifySchemeLink({ apply_url: "https://scholarships.gov.in/apply" });
    assert.equal(direct.link_type, "direct_portal");
    assert.equal(direct.is_direct_apply, true);

    const closed = classifySchemeLink({ apply_url: "https://scholarships.gov.in/apply", application_status: "closed" });
    assert.equal(closed.link_type, "closed");
    assert.equal(closed.is_direct_apply, false);

    const unavail = classifySchemeLink({ apply_url: "" });
    assert.equal(unavail.link_type, "unavailable");
  });

  // Group 7: Separated compatibility decisions (BUG-16)
  await test("BUG-16: svmcms vs csss-cus separates application_submission from benefit_receipt accurately without hardcoding", () => {
    const svmcms = getSchemeBySlug("svmcms");
    const csss = getSchemeBySlug("csss-cus");
    assert.ok(svmcms && csss);
    const res = analyzeSchemeCompatibility({ schemes: [svmcms, csss], useProfile: false, lang: "en" });
    assert.ok(res.application_submission, "Missing application_submission decision");
    assert.ok(res.benefit_receipt, "Missing benefit_receipt decision");
    assert.equal(res.application_submission.status, "insufficient_information");
    assert.equal(res.benefit_receipt.status, "restricted");
    assert.ok(res.benefit_receipt.source_excerpt.toLowerCase().includes("other scholarship"));
    assert.ok(res.benefit_receipt.uncertainty_note.toLowerCase().includes("scheme a") || res.benefit_receipt.uncertainty_note.toLowerCase().includes("no separate exclusions"));
    assert.ok((res.before_accepting_checks || []).length >= 2);
  });

  await test("BUG-16: synthetic compatibility handles silence, conflict, and explicit permission honestly", () => {
    const silentA = makeSyntheticScheme({ slug: "sil-a", titleEn: "Silent A", exclusions_full: "" });
    const silentB = makeSyntheticScheme({ slug: "sil-b", titleEn: "Silent B", exclusions_full: "", ministry: "Different Dept" });
    const silRes = analyzeSchemeCompatibility({ schemes: [silentA, silentB], useProfile: false, lang: "en" });
    assert.equal(silRes.application_submission?.status, "insufficient_information");
    assert.equal(silRes.benefit_receipt?.status, "insufficient_information");

    const conflictA = makeSyntheticScheme({
      slug: "cnf-a",
      titleEn: "Conflict A",
      exclusions_full: "Cannot avail any other government scheme simultaneously.",
    });
    const conflictB = makeSyntheticScheme({
      slug: "cnf-b",
      titleEn: "Conflict B",
      exclusions_full: "Benefits can be availed alongside any other government scheme.",
    });
    const cnfRes = analyzeSchemeCompatibility({ schemes: [conflictA, conflictB], useProfile: false, lang: "en" });
    assert.equal(cnfRes.benefit_receipt?.status, "conflicting_information");

    const permA = makeSyntheticScheme({
      slug: "prm-a",
      titleEn: "Perm A",
      exclusions_full: "This grant is over and above any other scholarship.",
      eligibility_full: "Students may apply for multiple schemes separately.",
    });
    const permB = makeSyntheticScheme({
      slug: "prm-b",
      titleEn: "Perm B",
      exclusions_full: "This grant is in addition to any other assistance.",
      eligibility_full: "Candidates can apply for other schemes.",
    });
    const prmRes = analyzeSchemeCompatibility({ schemes: [permA, permB], useProfile: false, lang: "en" });
    assert.equal(prmRes.application_submission?.status, "appears_permitted");
    assert.equal(prmRes.benefit_receipt?.status, "appears_permitted");

    const condA = makeSyntheticScheme({
      slug: "cnd-a",
      titleEn: "Conditional A",
      exclusions_full: "Submit a self-declaration regarding non-receipt of another scholarship.",
    });
    const condB = makeSyntheticScheme({
      slug: "cnd-b",
      titleEn: "Conditional B",
      exclusions_full: "",
    });
    const condRes = analyzeSchemeCompatibility({ schemes: [condA, condB], useProfile: false, lang: "en" });
    assert.equal(condRes.application_submission?.status, "conditional");
    assert.equal(condRes.benefit_receipt?.status, "conditional");
  });

  // Independent QA additions
  await test("BUG-11 (QA): unhashed legacy cache invalidated when expectedSourceHash requested; hiNeg rejects Bengali chars", () => {
    const legacy = getSchemeTranslation("pm-kisan", "hi", { expectedSourceHash: "anyhash12345" });
    assert.equal(legacy, null);
    const negCheck = preservesCriticalFacts("Not eligible if employed.", "নয়", "hi");
    assert.equal(negCheck.ok, false);
    assert.ok(negCheck.reasons.includes("missing_negation"));
  });

  await test("BUG-13 (QA): income limits, citizen contributions, and macro corpus budgets rejected from benefit_amount", () => {
    const pdos = getSchemeBySlug("pdos");
    const pms = getSchemeBySlug("pms");
    const assp = getSchemeBySlug("assp");
    const msy = getSchemeBySlug("msy");
    const pmayu = getSchemeBySlug("pmay-u");
    assert.ok(pdos && !pdos.benefit_amount.includes("15 lakh"), `pdos leaked income: ${pdos?.benefit_amount}`);
    assert.ok(pms && !pms.benefit_amount.includes("3 lakh"), `pms leaked income: ${pms?.benefit_amount}`);
    assert.ok(assp && !assp.benefit_amount.includes("50"), `assp leaked contribution: ${assp?.benefit_amount}`);
    assert.ok(msy && !msy.benefit_amount.includes("crore"), `msy leaked corpus: ${msy?.benefit_amount}`);
    assert.ok(
      extractBenefitInfo("Annual household income from Rs. 3,00,001 to Rs. 6,00,000 qualifies for EWS/LIG.", "Test").display === "View official benefit details"
    );
    assert.ok(pmayu && !/₹3 lakh–₹12 lakh/i.test(pmayu.benefit_amount), `pmay-u leaked income bracket: ${pmayu?.benefit_amount}`);
  });

  await test("BUG-15 (QA): getSchemeLinkLabel distinguishes myScheme listing pages from direct .gov.in portals in EN/HI/BN", () => {
    assert.equal(getSchemeLinkLabel("https://www.myscheme.gov.in/schemes/svmcms", "en"), "View on myScheme");
    assert.equal(getSchemeLinkLabel("https://www.myscheme.gov.in/schemes/svmcms", "hi"), "myScheme पर देखें");
    assert.equal(getSchemeLinkLabel("https://www.myscheme.gov.in/schemes/svmcms", "bn"), "myScheme-এ দেখুন");
    assert.equal(getSchemeLinkLabel("https://scholarships.gov.in/apply", "en"), "Apply on Official Portal");
  });

  console.log(`\nPhase 2 Summary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
  if (failed > 0) process.exit(1);
}

main();
