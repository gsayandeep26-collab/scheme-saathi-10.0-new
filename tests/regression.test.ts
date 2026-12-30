import assert from "node:assert/strict";
import fs from "node:fs";
import { getAllSchemes, getSchemeBySlug, extractApplicantAgeRules } from "../server/schemeLoader.ts";
import { evaluateEligibility, isProfileEmpty } from "../server/eligibility.ts";
import { generateSchemeChecklist } from "../server/smartChecklist.ts";
import {
  classifyOfficialLink,
  diagnoseRejectionLocally,
  identifySchemeFromNotice,
} from "../server/localFallback.ts";
import type { CitizenProfile, Lang } from "../server/types.ts";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error("  ", err instanceof Error ? err.message : err);
  }
}

const schemes = getAllSchemes();

// Group A: Blank & edge-case profiles
test("A1: Blank profile {} is detected empty and yields 0 eligible", () => {
  assert.equal(isProfileEmpty({}), true);
  const elig = schemes.filter((s) => evaluateEligibility(s, {}, "en").status === "eligible");
  assert.equal(elig.length, 0, `Expected 0 eligible for {}, got ${elig.length}: ${elig.slice(0, 5).map((s) => s.slug).join(", ")}`);
});

test("A2: Blank/whitespace/prefer_not_to_say/consent-only profile yields 0 eligible", () => {
  const edgeProfile = {
    state: "   ",
    gender: "prefer_not_to_say",
    social_category: "prefer_not_to_say",
    disability_status: "prefer_not_to_say",
    chatbot_profile_consent: true,
  } as unknown as CitizenProfile;
  assert.equal(isProfileEmpty(edgeProfile), true);
  const elig = schemes.filter((s) => evaluateEligibility(s, edgeProfile, "en").status === "eligible");
  assert.equal(elig.length, 0);
});

test("A3: Numeric 0 income and boolean false are meaningful (NOT treated as blank)", () => {
  assert.equal(isProfileEmpty({ annual_income: 0 }), false);
  assert.equal(isProfileEmpty({ owns_cultivable_land: false }), false);
  assert.equal(isProfileEmpty({ is_government_employee: false }), false);
});

// Group B: Bug-specific scheme checks for 19yo West Bengal urban student
const studentProfile: CitizenProfile = {
  age: 19,
  gender: "female",
  state: "West Bengal",
  district: "Nadia",
  residence: "urban",
  occupation: "student",
  annual_income: 200000,
};

test("B1: ahs (govt employees) is NOT eligible for urban student", () => {
  const s = getSchemeBySlug("ahs");
  assert.ok(s, "ahs must exist");
  const r = evaluateEligibility(s, studentProfile, "en");
  assert.notEqual(r.status, "eligible", `ahs should not be eligible, got ${r.status} (${r.summary})`);
});

test("B2: ai-rtf (non-Indian nationals only) is NOT eligible for student with unknown nationality", () => {
  const s = getSchemeBySlug("ai-rtf");
  assert.ok(s, "ai-rtf must exist");
  const r = evaluateEligibility(s, studentProfile, "en");
  assert.notEqual(r.status, "eligible", `ai-rtf should not be eligible, got ${r.status} (${r.summary})`);
  const indianStudent: CitizenProfile = { ...studentProfile, nationality: "indian" };
  const rIn = evaluateEligibility(s, indianStudent, "en");
  assert.equal(rIn.status, "ineligible", `ai-rtf must be ineligible for Indian national, got ${rIn.status}`);
});

test("B3: aiideals (institution >= 10 yrs) has NO applicant age>=10 rule and is NOT eligible for student", () => {
  const s = getSchemeBySlug("aiideals");
  assert.ok(s, "aiideals must exist");
  const hasAge10 = s.eligibility_rules.some((rule) => rule.field === "age" && rule.value === 10);
  assert.equal(hasAge10, false, "aiideals must not extract age >= 10 from institution existence");
  const r = evaluateEligibility(s, studentProfile, "en");
  assert.notEqual(r.status, "eligible", `aiideals should not be eligible for individual student, got ${r.status}`);
});

test("B4: csss-cus (80th percentile, regular degree, no other scholarship) is NOT unconditionally eligible", () => {
  const s = getSchemeBySlug("csss-cus");
  assert.ok(s, "csss-cus must exist");
  const r = evaluateEligibility(s, studentProfile, "en");
  assert.notEqual(r.status, "eligible", `csss-cus should require more verification, got ${r.status}`);
});

test("B5: private_employee and salaried do NOT satisfy government_employee requirement", () => {
  const ahs = getSchemeBySlug("ahs");
  assert.ok(ahs);
  const priv = evaluateEligibility(ahs, { state: "West Bengal", occupation: "private_employee" }, "en");
  assert.notEqual(priv.status, "eligible");
  assert.equal(priv.status, "ineligible");
  const sal = evaluateEligibility(ahs, { state: "West Bengal", occupation: "salaried" }, "en");
  assert.notEqual(sal.status, "eligible");
});

// Group C: Age extraction hygiene
test("C1: Institution existence / residual service / experience durations rejected by extractApplicantAgeRules", () => {
  assert.equal(extractApplicantAgeRules("The institution must be in existence for at least 10 years.").rules.length, 0);
  assert.equal(extractApplicantAgeRules("Applicant must have at least 5 years of residual service before retirement.").rules.length, 0);
  assert.equal(extractApplicantAgeRules("Candidate should possess minimum 3 years of work experience.").rules.length, 0);
  assert.equal(extractApplicantAgeRules("The applicant should be a resident for at least 10 years.").rules.length, 0);
  const valid = extractApplicantAgeRules("The applicant must be aged between 18 and 35 years.");
  assert.equal(valid.rules.length, 2);
  assert.equal(valid.rules[0].op, "gte");
  assert.equal(valid.rules[0].value, 18);
  assert.equal(valid.rules[1].op, "lte");
  assert.equal(valid.rules[1].value, 35);
});

test("C2: Strict vs inclusive age operators preserved", () => {
  const strict = extractApplicantAgeRules("Applicant must be below 30 years of age.");
  assert.equal(strict.rules.length, 1);
  assert.equal(strict.rules[0].op, "lt");
  assert.equal(strict.rules[0].value, 30);
});

test("C3: dpwb / aicte-spices / apun-ghar do not emit bogus applicant age rules", () => {
  for (const slug of ["aicte-spices", "apun-ghar", "dpwb"]) {
    const s = getSchemeBySlug(slug);
    if (!s) continue;
    const ageRules = s.eligibility_rules.filter((r) => r.field === "age");
    assert.equal(ageRules.length, 0, `${slug} should have 0 bogus age rules, got ${JSON.stringify(ageRules)}`);
  }
});

test("C4: anioaas rejects 'resided > 10 years' and extracts real 'age >= 60'", () => {
  const s = getSchemeBySlug("anioaas");
  assert.ok(s);
  const ageRules = s.eligibility_rules.filter((r) => r.field === "age");
  assert.equal(ageRules.some((r) => r.value === 10), false, `anioaas must not extract age > 10, got ${JSON.stringify(ageRules)}`);
  assert.equal(ageRules.some((r) => r.op === "gte" && r.value === 60), true, `anioaas must extract age >= 60, got ${JSON.stringify(ageRules)}`);
});

test("B6: Urban local body awards and restricted student/overseas/entrepreneur schemes are not falsely eligible", () => {
  for (const slug of ["nassvsbulbpsfsc", "dacssiselosobcebc", "pbby", "nssw", "nsfpgs", "rkvyshfvlstl"]) {
    const s = getSchemeBySlug(slug);
    assert.ok(s, `${slug} must exist`);
    const r = evaluateEligibility(s, studentProfile, "en");
    assert.notEqual(r.status, "eligible", `${slug} should not be eligible for studentProfile, got ${r.status}`);
  }
});

// Group D: Smart checklist extraction & completeness
test("D1: csss-cus extracts all 6 requirements including email_contact and conditional docs", () => {
  const s = getSchemeBySlug("csss-cus");
  assert.ok(s);
  const cl = generateSchemeChecklist({ scheme: s, useProfile: false, lang: "en" });
  assert.ok(cl.documents.length >= 5, `Expected >= 5 items for csss-cus, got ${cl.documents.length}: ${cl.documents.map((d) => d.name).join(" | ")}`);
  const emailDoc = cl.documents.find((d) => d.canonical_key === "email_contact");
  assert.ok(emailDoc, "email_contact item should be extracted");
  assert.equal(emailDoc.document_category, "contact_info");
  const casteDoc = cl.documents.find((d) => d.canonical_key === "caste_cert");
  assert.ok(casteDoc, "caste_cert should be extracted");
  assert.equal(casteDoc.requirement_level, "conditional");
  const disabDoc = cl.documents.find((d) => d.canonical_key === "disability_cert");
  assert.ok(disabDoc, "disability_cert should be extracted");
  assert.equal(disabDoc.requirement_level, "conditional");
});

test("D2: Scheme with empty documents_full is marked missing_source and has_unresolved_requirements", () => {
  const emptyDocScheme = schemes.find((s) => !(s.documents_full || "").trim());
  if (!emptyDocScheme) return;
  const cl = generateSchemeChecklist({ scheme: emptyDocScheme, useProfile: false, lang: "en" });
  assert.equal(cl.list_completeness, "missing_source");
  assert.equal(cl.has_unresolved_requirements, true);
  assert.equal(cl.documents[0].requirement_level, "needs_verification");
});

// Group E: Rejection helper scheme identification & grounding
test("E1: Generic scholarship notice never guesses 25-ciss or pmkisan.gov.in", () => {
  const notice = "Your scholarship application is on hold. Please resubmit a legible income certificate.";
  const res = diagnoseRejectionLocally({ noticeText: notice, lang: "en", schemes });
  assert.equal(res.scheme_identification_status, "unknown");
  assert.equal(res.matched_scheme_slug, undefined);
  assert.equal(res.official_link, "https://www.myscheme.gov.in");
  assert.equal(res.official_link_label, "general_portal");
  assert.ok(!res.official_link.includes("pmkisan"));
  assert.ok(res.appeal_draft.includes("[Enter Scheme Name]"));
  assert.equal(res.severity, "fixable");
});

test("E2: Explicit valid slug produces confirmed scheme and accurate link label", () => {
  const res = diagnoseRejectionLocally({
    noticeText: "Your application is pending for income certificate verification.",
    schemeSlug: "csss-cus",
    lang: "en",
    schemes,
  });
  assert.equal(res.scheme_identification_status, "confirmed");
  assert.equal(res.matched_scheme_slug, "csss-cus");
  const info = classifyOfficialLink(res.official_link);
  assert.equal(res.official_link_label, info.label);
});

test("E3: Hindi & Bengali generic notices match document/income issue without guessing scheme", () => {
  const hi = diagnoseRejectionLocally({
    noticeText: "आपका छात्रवृत्ति आवेदन अस्पष्ट आय प्रमाणपत्र के कारण लंबित है।",
    lang: "hi",
    schemes,
  });
  assert.equal(hi.scheme_identification_status, "unknown");
  assert.equal(hi.severity, "fixable");
  const bn = diagnoseRejectionLocally({
    noticeText: "অস্পষ্ট আয়ের সনদের কারণে আপনার আবেদনটি স্থগিত রয়েছে।",
    lang: "bn",
    schemes,
  });
  assert.equal(bn.scheme_identification_status, "unknown");
  assert.equal(bn.severity, "fixable");
});

test("E4: Exact multi-word scheme title confirms uniquely", () => {
  const csss = getSchemeBySlug("csss-cus");
  assert.ok(csss);
  const id = identifySchemeFromNotice({
    noticeText: `Notice regarding ${csss.title.en}: please verify your bank account.`,
    allSchemes: schemes,
    lang: "en",
  });
  assert.equal(id.status, "confirmed");
  assert.equal(id.matchedScheme?.slug, "csss-cus");
});

// Group F: Verification honesty & translation checks
test("F1: No hardcoded 'Verified 28 Dec 2026' claim in EN/HI/BN translations", () => {
  for (const lang of ["en", "hi", "bn"] as Lang[]) {
    const raw = fs.readFileSync(`src/translations/${lang}.json`, "utf8");
    assert.ok(!raw.includes("28 Dec 2026"), `${lang}.json still contains 28 Dec 2026`);
    assert.ok(!raw.includes("28 दिसं 2026"), `${lang}.json still contains 28 दिसं 2026`);
    assert.ok(!raw.includes("২৮ ডিসেম্বর ২০২৬"), `${lang}.json still contains ২৮ ডিসেম্বর ২০২৬`);
  }
});

test("F2: Catalog schemes keep empty checked_at (no fabricated verification dates)", () => {
  const withFakeDate = schemes.filter((s) => Boolean(s.checked_at && s.checked_at.trim()));
  assert.equal(withFakeDate.length, 0, `Expected 0 fabricated checked_at dates, got ${withFakeDate.length}`);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
