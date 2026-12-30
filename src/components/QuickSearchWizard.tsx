import { ArrowLeft, ArrowRight, CheckCircle2, Clock, RotateCcw, Search, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import { useSchemeCardTranslations } from "../hooks/useSchemeCardTranslations";
import { formatNumber, t, tField, tFieldOption, tState } from "../i18n";
import type { CitizenProfile, Lang, Scheme } from "../types";

const DISTRICTS_BY_STATE: Record<string, string[]> = {
  "West Bengal": ["Kolkata", "Howrah", "North 24 Parganas", "South 24 Parganas", "Hooghly", "Darjeeling", "Siliguri", "Bardhaman", "Murshidabad", "Nadia"],
  Maharashtra: ["Mumbai", "Pune", "Nagpur", "Thane", "Nashik", "Aurangabad", "Solapur", "Kolhapur"],
  "Uttar Pradesh": ["Lucknow", "Varanasi", "Prayagraj", "Kanpur", "Agra", "Noida", "Gorakhpur", "Meerut"],
  Bihar: ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur", "Darbhanga", "Purnia"],
  "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Vellore"],
  Karnataka: ["Bengaluru Urban", "Mysuru", "Hubballi-Dharwad", "Mangaluru", "Belagavi", "Kalaburagi"],
  Gujarat: ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Bhavnagar", "Gandhinagar"],
  Rajasthan: ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer", "Bikaner"],
  "Madhya Pradesh": ["Bhopal", "Indore", "Jabalpur", "Gwalior", "Ujjain", "Rewa"],
  "Delhi (NCT)": ["Central Delhi", "New Delhi", "North Delhi", "South Delhi", "East Delhi", "West Delhi"],
  Assam: ["Kamrup Metropolitan", "Guwahati", "Dibrugarh", "Jorhat", "Silchar", "Nagaon"],
  Odisha: ["Khordha", "Cuttack", "Puri", "Sambalpur", "Ganjam", "Balasore"],
  Kerala: ["Thiruvananthapuram", "Ernakulam", "Kozhikode", "Thrissur", "Kollam", "Kannur"],
  Telangana: ["Hyderabad", "Rangareddy", "Warangal", "Nizamabad", "Karimnagar"],
  "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Tirupati", "Kurnool"],
  Punjab: ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Bathinda"],
  Haryana: ["Gurugram", "Faridabad", "Karnal", "Panipat", "Hisar"],
  Jharkhand: ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro", "Hazaribagh"],
};

const ALL_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
  "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka",
  "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram",
  "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman & Nicobar Islands", "Chandigarh", "Dadra & Nagar Haveli and Daman & Diu",
  "Delhi (NCT)", "Jammu & Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

interface QuickSearchWizardProps {
  lang: Lang;
  onSelectScheme: (slug: string) => void;
  onSaveProfileFlow: () => void;
}

export function QuickSearchWizard({
  lang,
  onSelectScheme,
  onSaveProfileFlow,
}: QuickSearchWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [age, setAge] = useState<string>("");
  const [stateName, setStateName] = useState<string>("");
  const [district, setDistrict] = useState<string>("");
  const [occupation, setOccupation] = useState<string>("");
  const [residence, setResidence] = useState<string>("");
  const [gender, setGender] = useState<string>("");
  const [annualIncome, setAnnualIncome] = useState<string>("");
  const [flags, setFlags] = useState<{
    has_bpl_or_priority_card?: boolean;
    owns_cultivable_land?: boolean;
    has_girl_child_under_10?: boolean;
    has_pucca_house?: boolean;
    has_lpg_connection?: boolean;
    income_tax_payer?: boolean;
    has_bank_account?: boolean;
  }>({});

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<Scheme[] | null>(null);
  const [resultsLang, setResultsLang] = useState<Lang | null>(null);
  const [counts, setCounts] = useState<{ eligible: number; needs_info: number; ineligible: number } | null>(null);
  const [isBlankProfile, setIsBlankProfile] = useState(false);
  const { getLocalizedScheme } = useSchemeCardTranslations(results || [], lang);

  const districtOptions = DISTRICTS_BY_STATE[stateName] || [];

  const runSearch = async (targetLang: Lang = lang) => {
    setSearching(true);
    setError("");
    const profile: CitizenProfile = {
      age: age !== "" ? Number(age) : undefined,
      state: stateName || undefined,
      district: district || undefined,
      occupation: occupation || undefined,
      residence: residence || undefined,
      gender: gender || undefined,
      annual_income: annualIncome !== "" ? Number(annualIncome) : undefined,
      ...flags,
    };
    try {
      const res = await apiFetch<{
        results: Scheme[];
        counts: { eligible: number; needs_info: number; ineligible: number };
        is_blank_profile?: boolean;
      }>("/api/quick-search", {
        method: "POST",
        body: JSON.stringify({ profile, lang: targetLang }),
      });
      setResults(res.results || []);
      setResultsLang(targetLang);
      setCounts(res.counts);
      setIsBlankProfile(Boolean(res.is_blank_profile));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(targetLang, "quick.error"));
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (results !== null && resultsLang !== null && resultsLang !== lang) {
      runSearch(lang);
    }
  }, [lang]);

  const resetWizard = () => {
    setStep(1);
    setResults(null);
    setResultsLang(null);
    setCounts(null);
    setIsBlankProfile(false);
    setError("");
  };

  const setBool = (key: keyof typeof flags, val: boolean) => {
    setFlags((prev) => ({ ...prev, [key]: val }));
  };

  const boolQuestions: { key: keyof typeof flags; label: string }[] = [
    { key: "has_bpl_or_priority_card", label: tField(lang, "has_bpl_or_priority_card") },
    { key: "owns_cultivable_land", label: tField(lang, "owns_cultivable_land") },
    { key: "has_girl_child_under_10", label: tField(lang, "has_girl_child_under_10") },
    { key: "has_bank_account", label: tField(lang, "has_bank_account") },
    { key: "has_pucca_house", label: tField(lang, "has_pucca_house") },
    { key: "has_lpg_connection", label: tField(lang, "has_lpg_connection") },
    { key: "income_tax_payer", label: tField(lang, "income_tax_payer") },
  ];

  return (
    <section
      id="quick-search"
      className="mt-10 rounded-2xl border border-hairline bg-surface p-6 shadow-xs sm:p-8"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Search className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {t(lang, "quick.title")}
            </h2>
            <p className="mt-0.5 text-sm text-ink-secondary">
              {t(lang, "quick.subtitle")}
            </p>
          </div>
        </div>
        <span className="font-mono-num text-xs font-semibold text-accent">
          {results ? t(lang, "quick.results_ready") : t(lang, "quick.step_of", { step: formatNumber(lang, step) })}
        </span>
      </div>

      {/* Step progress bar */}
      {!results && (
        <div className="mt-6 grid grid-cols-3 gap-3">
          {[
            { num: 1 as const, label: t(lang, "quick.step_1_label") },
            { num: 2 as const, label: t(lang, "quick.step_2_label") },
            { num: 3 as const, label: t(lang, "quick.step_3_label") },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num)}
              className="text-left cursor-pointer"
            >
              <div
                className={`h-1 w-full rounded-full transition-colors ${
                  step >= s.num ? "bg-accent" : "bg-hairline"
                }`}
              />
              <p
                className={`mt-2 text-xs font-semibold truncate ${
                  step === s.num ? "text-accent" : "text-ink-muted"
                }`}
              >
                {s.label}
              </p>
            </button>
          ))}
        </div>
      )}

      {/* Steps */}
      {!results ? (
        <div className="mt-6">
          {step === 1 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  {t(lang, "quick.age_label")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder={t(lang, "quick.age_placeholder")}
                  className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink tabular-nums focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  {t(lang, "quick.state_label")}
                </label>
                <select
                  value={stateName}
                  onChange={(e) => {
                    setStateName(e.target.value);
                    setDistrict("");
                  }}
                  className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "quick.select_state")}</option>
                  {ALL_STATES.map((s) => (
                    <option key={s} value={s}>{tState(lang, s)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  {t(lang, "quick.district_label")}
                </label>
                {districtOptions.length > 0 ? (
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="">{t(lang, "quick.select_district")}</option>
                    {districtOptions.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                    <option value="Other">{t(lang, "quick.other_district")}</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder={stateName ? t(lang, "quick.type_district") : t(lang, "quick.select_state_first")}
                    className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  {t(lang, "quick.occupation_label")}
                </label>
                <select
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "quick.select_occupation")}</option>
                  <option value="farmer">{tFieldOption(lang, "farmer")}</option>
                  <option value="artisan_vendor">{tFieldOption(lang, "artisan_vendor")}</option>
                  <option value="self_employed">{tFieldOption(lang, "self_employed")}</option>
                  <option value="student">{tFieldOption(lang, "student")}</option>
                  <option value="homemaker">{tFieldOption(lang, "homemaker")}</option>
                  <option value="salaried">{tFieldOption(lang, "salaried")}</option>
                  <option value="unemployed">{tFieldOption(lang, "unemployed")}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  {t(lang, "quick.residence_label")}
                </label>
                <select
                  value={residence}
                  onChange={(e) => setResidence(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "quick.select_area")}</option>
                  <option value="rural">{tFieldOption(lang, "rural")}</option>
                  <option value="urban">{tFieldOption(lang, "urban")}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  {t(lang, "quick.gender_label")}
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "quick.select_gender")}</option>
                  <option value="female">{tFieldOption(lang, "female")}</option>
                  <option value="male">{tFieldOption(lang, "male")}</option>
                  <option value="other">{tFieldOption(lang, "other")}</option>
                </select>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="max-w-xs">
                <label className="block text-xs font-semibold text-ink">
                  {t(lang, "quick.income_label")}
                </label>
                <input
                  type="number"
                  min={0}
                  value={annualIncome}
                  onChange={(e) => setAnnualIncome(e.target.value)}
                  placeholder={t(lang, "quick.income_placeholder")}
                  className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink tabular-nums focus:border-accent focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {boolQuestions.map((q) => (
                  <div
                    key={q.key}
                    className="flex items-center justify-between gap-3 border-b border-hairline pb-2.5"
                  >
                    <span className="text-xs font-medium text-ink">{q.label}</span>
                    <div className="inline-flex rounded-md bg-surface-muted p-0.5 shrink-0">
                      {[
                        { label: t(lang, "common.yes"), v: true },
                        { label: t(lang, "common.no"), v: false },
                      ].map((opt) => (
                        <button
                          key={String(opt.v)}
                          type="button"
                          onClick={() => setBool(q.key, opt.v)}
                          className={`rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                            flags[q.key] === opt.v
                              ? "bg-surface text-ink shadow-xs"
                              : "text-ink-secondary"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && <p className="mt-4 text-xs font-medium text-danger">{error}</p>}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-5">
            <p className="text-xs text-ink-muted">{t(lang, "quick.disclaimer")}</p>
            <div className="flex items-center gap-3">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(lang, "common.back")}
                </button>
              )}
              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer whitespace-nowrap"
                >
                  {step === 1 ? t(lang, "quick.next_step_2") : t(lang, "quick.next_step_3")}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => runSearch(lang)}
                  disabled={searching}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {searching ? t(lang, "quick.checking") : t(lang, "quick.show_matches")}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Results view */
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-y border-hairline py-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ok">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t(lang, "quick.eligible_count", { count: formatNumber(lang, counts?.eligible ?? 0) })}
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-warn">
                <Clock className="h-3.5 w-3.5" />
                {t(lang, "quick.needs_info_count", { count: formatNumber(lang, counts?.needs_info ?? 0) })}
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-muted">
                <XCircle className="h-3.5 w-3.5" />
                {t(lang, "quick.ineligible_count", { count: formatNumber(lang, counts?.ineligible ?? 0) })}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetWizard}
                className="inline-flex items-center gap-1.5 font-semibold text-ink-secondary hover:text-ink cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t(lang, "quick.start_over")}
              </button>
              <button
                type="button"
                onClick={onSaveProfileFlow}
                className="rounded-lg bg-accent px-3.5 py-1.5 font-semibold text-white hover:bg-accent-hover cursor-pointer"
              >
                {t(lang, "quick.save_profile")}
              </button>
            </div>
          </div>

          {isBlankProfile && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              <p className="font-semibold">{t(lang, "quick.blank_profile_title")}</p>
              <p className="mt-0.5">{t(lang, "quick.blank_profile_message")}</p>
            </div>
          )}

          <div className="divide-y divide-hairline">
            {results.map((raw) => {
              const s = getLocalizedScheme(raw);
              const st = s.eligibility?.status;
              const isOriginalEnglish = lang !== "en" && !s.is_translated;
              return (
                <div
                  key={s.slug}
                  className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectScheme(s.slug)}
                        className="font-display text-sm font-semibold text-ink hover:text-accent cursor-pointer text-left"
                      >
                        {s.display_title}
                      </button>
                      {isOriginalEnglish && (
                        <span className="text-[11px] font-medium text-warn">
                          {t(lang, "common.original_english_badge")}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {s.display_benefit_amount || s.benefit_amount} · {s.eligibility?.summary}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        st === "eligible"
                          ? "text-ok"
                          : st === "needs_info"
                            ? "text-warn"
                            : "text-danger"
                      }`}
                    >
                      {st === "eligible"
                        ? t(lang, "quick.match_potential")
                        : s.eligibility?.match_label === "official_verification_required"
                          ? t(lang, "quick.match_official_verify")
                          : s.eligibility?.match_label === "potential_match"
                            ? t(lang, "quick.match_potential")
                            : st === "needs_info"
                              ? t(lang, "quick.match_more_info")
                              : t(lang, "quick.match_not_met")}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectScheme(s.slug)}
                      className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                    >
                      {t(lang, "common.details")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
