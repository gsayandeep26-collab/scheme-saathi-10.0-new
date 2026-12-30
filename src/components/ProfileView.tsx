import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api";
import {
  INCOME_RANGES,
  INDIAN_DISTRICTS_BY_STATE,
  INDIAN_STATES_AND_UTS,
} from "../data/indianDistricts";
import { useSchemeCardTranslations } from "../hooks/useSchemeCardTranslations";
import { formatNumber, t, tField, tFieldOption, tState } from "../i18n";
import type {
  CitizenProfile,
  Lang,
  ProfileCompletion,
  ProfileField,
  Scheme,
  User,
} from "../types";
import { getSafeHostname, safeHttpUrl } from "../utils/urls";

interface ProfileViewProps {
  user: User | null;
  lang: Lang;
  onRequireAuth: () => void;
  onSelectScheme: (slug: string) => void;
  onProfileUpdated: () => void;
}

type MatchTab = "all" | "eligible" | "possibly" | "ineligible";

interface RecommendationsResponse {
  recommendations: Scheme[];
  eligible: Scheme[];
  possibly_eligible: Scheme[];
  ineligible: Scheme[];
  counts: {
    total_catalog: number;
    eligible: number;
    possibly_eligible: number;
    ineligible: number;
    total_matching: number;
  };
  completion?: ProfileCompletion;
}

const CORE_KEYS = [
  "age",
  "state",
  "district",
  "gender",
  "annual_income",
  "social_category",
  "residence",
  "education_qualification",
  "current_status",
  "disability_status",
  "occupation",
  "marital_status",
] as const;

const FALLBACK_GENDER = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const FALLBACK_MARITAL = [
  { value: "single", label: "Single" },
  { value: "married", label: "Married" },
  { value: "widowed", label: "Widowed" },
  { value: "divorced", label: "Divorced" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const FALLBACK_SOCIAL = [
  { value: "general", label: "General" },
  { value: "sc", label: "SC (Scheduled Caste)" },
  { value: "st", label: "ST (Scheduled Tribe)" },
  { value: "obc", label: "OBC (Other Backward Class)" },
  { value: "ews", label: "EWS (Economically Weaker Section)" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const FALLBACK_RESIDENCE = [
  { value: "rural", label: "Rural (Gram Panchayat)" },
  { value: "urban", label: "Urban (Municipality / City)" },
];

const FALLBACK_EDUCATION = [
  { value: "below_class_10", label: "Below Class 10" },
  { value: "class_10", label: "Class 10 (Matriculation)" },
  { value: "class_12", label: "Class 12 (Higher Secondary)" },
  { value: "diploma", label: "Diploma / ITI" },
  { value: "undergraduate", label: "Undergraduate (Degree)" },
  { value: "postgraduate", label: "Postgraduate (Master's)" },
  { value: "doctorate", label: "Doctorate (PhD)" },
  { value: "other", label: "Other" },
];

const FALLBACK_STATUS = [
  { value: "student", label: "Student" },
  { value: "employed", label: "Employed" },
  { value: "self_employed", label: "Self-employed" },
  { value: "unemployed", label: "Unemployed" },
  { value: "farmer", label: "Farmer" },
  { value: "homemaker", label: "Homemaker" },
  { value: "other", label: "Other" },
];

const FALLBACK_OCCUPATIONS = [
  { value: "student", label: "Student" },
  { value: "farmer", label: "Farmer" },
  { value: "private_employee", label: "Private Employee" },
  { value: "government_employee", label: "Government Employee" },
  { value: "business_owner", label: "Business Owner" },
  { value: "daily_wage_worker", label: "Daily Wage Worker" },
  { value: "artisan_vendor", label: "Artisan / Small Vendor" },
  { value: "self_employed", label: "Self-Employed" },
  { value: "salaried", label: "Salaried Employee" },
  { value: "homemaker", label: "Homemaker" },
  { value: "unemployed", label: "Currently Seeking Work" },
  { value: "other", label: "Others" },
];

const FALLBACK_DISABILITY_STATUS = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const FALLBACK_DISABILITY_CATS = [
  { value: "locomotor", label: "Locomotor Disability" },
  { value: "visual", label: "Visual Impairment / Blindness" },
  { value: "hearing", label: "Hearing Impairment" },
  { value: "speech_language", label: "Speech & Language Disability" },
  { value: "intellectual", label: "Intellectual Disability" },
  { value: "mental_illness", label: "Mental Illness" },
  { value: "multiple", label: "Multiple Disabilities" },
  { value: "other", label: "Other Benchmark Disability" },
];

function computeLocalCompletion(profile: CitizenProfile): ProfileCompletion {
  const missing_fields: string[] = [];
  let filled = 0;
  for (const key of CORE_KEYS) {
    const val = profile[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      filled += 1;
    } else {
      missing_fields.push(key);
    }
  }
  const total_fields = CORE_KEYS.length;
  return {
    percentage: Math.round((filled / total_fields) * 100),
    filled_count: filled,
    total_fields,
    missing_fields,
  };
}

export function ProfileView({
  user,
  lang,
  onRequireAuth,
  onSelectScheme,
  onProfileUpdated,
}: ProfileViewProps) {
  const [fields, setFields] = useState<ProfileField[]>([]);
  const [profile, setProfile] = useState<CitizenProfile>({});
  const [recData, setRecData] = useState<RecommendationsResponse | null>(null);
  const [activeTab, setActiveTab] = useState<MatchTab>("eligible");
  const [occupationQuery, setOccupationQuery] = useState("");
  const [customDistrictMode, setCustomDistrictMode] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  const displayedSchemes = useMemo(() => {
    if (!recData) return [];
    if (activeTab === "eligible") return recData.eligible || [];
    if (activeTab === "possibly") return recData.possibly_eligible || [];
    if (activeTab === "ineligible") return recData.ineligible || [];
    return recData.recommendations || [];
  }, [recData, activeTab]);

  const { getLocalizedScheme } = useSchemeCardTranslations(displayedSchemes, lang);

  const fieldMap = useMemo(() => {
    const map: Record<string, ProfileField> = {};
    for (const f of fields) map[f.key] = f;
    return map;
  }, [fields]);

  const completion = useMemo(() => computeLocalCompletion(profile), [profile]);

  const selectedState = String(profile.state || "");
  const stateDistricts = useMemo(
    () => (selectedState ? INDIAN_DISTRICTS_BY_STATE[selectedState] || [] : []),
    [selectedState]
  );

  const occupationOptions = fieldMap.occupation?.options?.length
    ? fieldMap.occupation.options
    : FALLBACK_OCCUPATIONS;

  const filteredOccupations = useMemo(() => {
    const q = occupationQuery.trim().toLowerCase();
    if (!q) return occupationOptions;
    const current = String(profile.occupation || "");
    return occupationOptions.filter((o) => {
      if (o.value === current) return true;
      const localized = tFieldOption(lang, o.value, o.label).toLowerCase();
      return o.label.toLowerCase().includes(q) || localized.includes(q) || o.value.toLowerCase().includes(q);
    });
  }, [occupationOptions, occupationQuery, lang, profile.occupation]);

  const loadFields = async () => {
    try {
      const res = await apiFetch<{ fields: ProfileField[] }>("/api/profile-fields");
      setFields(res.fields || []);
    } catch {
      // Fall back to static options
    }
  };

  const applyRecommendations = (res: RecommendationsResponse) => {
    setRecData(res);
    if (res.counts.eligible > 0) {
      setActiveTab((prev) => (prev === "all" || prev === "eligible" ? prev : "eligible"));
    } else if (res.counts.possibly_eligible > 0) {
      setActiveTab("possibly");
    }
  };

  const loadUserProfile = async () => {
    if (!user) return;
    try {
      const [pRes, rRes] = await Promise.all([
        apiFetch<{ profile: CitizenProfile; completion?: ProfileCompletion }>("/api/profile"),
        apiFetch<RecommendationsResponse>(`/api/recommendations?lang=${lang}`),
      ]);
      const loadedProfile = pRes.profile || {};
      setProfile(loadedProfile);
      const st = String(loadedProfile.state || "");
      const dist = String(loadedProfile.district || "");
      if (st && dist && !(INDIAN_DISTRICTS_BY_STATE[st] || []).includes(dist)) {
        setCustomDistrictMode(true);
      } else {
        setCustomDistrictMode(false);
      }
      applyRecommendations(rRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "profile.load_error"));
    }
  };

  useEffect(() => {
    loadFields();
  }, []);

  useEffect(() => {
    if (user) {
      loadUserProfile();
    } else {
      setRecData(null);
    }
  }, [user, lang]);

  const updateField = (key: string, value: string | number | boolean | undefined) => {
    setProfile((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "state") {
        const validList = value ? INDIAN_DISTRICTS_BY_STATE[String(value)] || [] : [];
        if (next.district && !validList.includes(String(next.district))) {
          next.district = undefined;
          setCustomDistrictMode(false);
        }
      }
      if (key === "disability_status" && value !== "yes") {
        next.disability_category = undefined;
        next.disability_percentage = undefined;
      }
      return next;
    });
  };

  const validateProfile = (): string | null => {
    if (profile.age !== undefined && profile.age !== "") {
      const ageNum = Number(profile.age);
      if (!Number.isFinite(ageNum) || ageNum < 0 || ageNum > 120) {
        return t(lang, "profile.validation_age");
      }
    }
    if (profile.annual_income !== undefined && profile.annual_income !== "") {
      const incNum = Number(profile.annual_income);
      if (!Number.isFinite(incNum) || incNum < 0 || incNum > 100000000) {
        return t(lang, "profile.validation_income");
      }
    }
    if (
      profile.disability_status === "yes" &&
      profile.disability_percentage !== undefined &&
      profile.disability_percentage !== ""
    ) {
      const pct = Number(profile.disability_percentage);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        return t(lang, "profile.validation_disability_pct");
      }
    }
    if (typeof profile.district === "string" && profile.district.trim()) {
      if (/^\d{6,}$/.test(profile.district.replace(/\s+/g, ""))) {
        return t(lang, "profile.validation_district");
      }
    }
    return null;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const validationErr = validateProfile();
    if (validationErr) {
      setError(validationErr);
      setStatusMsg("");
      return;
    }
    setSaving(true);
    setStatusMsg("");
    setError("");
    setConfirmClear(false);
    try {
      const saveRes = await apiFetch<{ profile: CitizenProfile }>("/api/profile", {
        method: "PUT",
        body: JSON.stringify({ profile }),
      });
      setProfile(saveRes.profile || {});
      const rRes = await apiFetch<RecommendationsResponse>(`/api/recommendations?lang=${lang}`);
      setRecData(rRes);
      if (rRes.counts.eligible > 0 && activeTab === "ineligible") {
        setActiveTab("eligible");
      }
      setStatusMsg(t(lang, "profile.saved_msg"));
      onProfileUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "profile.save_error"));
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setError("");
    setStatusMsg("");
    setConfirmClear(false);
    setOccupationQuery("");
    setCustomDistrictMode(false);
    if (!user) {
      setProfile({});
      return;
    }
    try {
      await apiFetch("/api/profile", { method: "DELETE" });
      setProfile({});
      const rRes = await apiFetch<RecommendationsResponse>(`/api/recommendations?lang=${lang}`);
      setRecData(rRes);
      setStatusMsg(t(lang, "profile.cleared_msg"));
      onProfileUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "profile.save_error"));
    }
  };

  const genderOptions = fieldMap.gender?.options?.length ? fieldMap.gender.options : FALLBACK_GENDER;
  const maritalOptions = fieldMap.marital_status?.options?.length
    ? fieldMap.marital_status.options
    : FALLBACK_MARITAL;
  const socialOptions = fieldMap.social_category?.options?.length
    ? fieldMap.social_category.options
    : FALLBACK_SOCIAL;
  const residenceOptions = fieldMap.residence?.options?.length
    ? fieldMap.residence.options
    : FALLBACK_RESIDENCE;
  const educationOptions = fieldMap.education_qualification?.options?.length
    ? fieldMap.education_qualification.options
    : FALLBACK_EDUCATION;
  const statusOptions = fieldMap.current_status?.options?.length
    ? fieldMap.current_status.options
    : FALLBACK_STATUS;
  const disabilityStatusOptions = fieldMap.disability_status?.options?.length
    ? fieldMap.disability_status.options
    : FALLBACK_DISABILITY_STATUS;
  const disabilityCategoryOptions = fieldMap.disability_category?.options?.length
    ? fieldMap.disability_category.options
    : FALLBACK_DISABILITY_CATS;

  const booleanFields = fields.filter((f) => f.type === "boolean");

  const tabs: { id: MatchTab; label: string; count: number }[] = [
    { id: "eligible", label: t(lang, "profile.tab_eligible"), count: recData?.counts.eligible ?? 0 },
    {
      id: "possibly",
      label: t(lang, "profile.tab_possibly"),
      count: recData?.counts.possibly_eligible ?? 0,
    },
    {
      id: "ineligible",
      label: t(lang, "profile.tab_ineligible"),
      count: recData?.counts.ineligible ?? 0,
    },
    {
      id: "all",
      label: t(lang, "profile.tab_all"),
      count: recData?.counts.total_catalog ?? 0,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {t(lang, "profile.title")}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t(lang, "profile.subtitle")}</p>
        </div>

        {/* Profile Completion Indicator */}
        <div className="w-full sm:w-64 shrink-0 rounded-lg border border-hairline bg-surface p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink-secondary">
              {t(lang, "profile.completion_label")}
            </span>
            <span className="font-mono-num font-semibold text-accent">
              {formatNumber(lang, completion.percentage)}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${completion.percentage}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-ink-muted">
            {t(lang, "profile.completion_count", {
              filled: formatNumber(lang, completion.filled_count),
              total: formatNumber(lang, completion.total_fields),
            })}
          </p>
        </div>
      </div>

      {!user && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-hairline bg-surface p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-base font-semibold text-ink">
              {t(lang, "profile.signin_title")}
            </p>
            <p className="mt-0.5 text-sm text-ink-secondary">{t(lang, "profile.signin_sub")}</p>
          </div>
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t(lang, "profile.signin_cta")}
          </button>
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Expanded Citizen Profile Form */}
        <form
          onSubmit={handleSave}
          className="space-y-6 rounded-xl border border-hairline bg-surface p-5 sm:p-6 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-ink">
              {t(lang, "profile.form_title")}
            </h2>
          </div>

          {/* Section 1: Personal & Location */}
          <section className="space-y-3 border-t border-hairline pt-4">
            <div>
              <h3 className="text-xs font-semibold text-ink">
                {t(lang, "profile.section_personal")}
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {t(lang, "profile.section_personal_desc")}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "age", "Age (years)")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={profile.age === undefined ? "" : String(profile.age)}
                  onChange={(e) =>
                    updateField("age", e.target.value === "" ? undefined : Number(e.target.value))
                  }
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink tabular-nums focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "gender", "Gender")}
                </label>
                <select
                  value={String(profile.gender ?? "")}
                  onChange={(e) => updateField("gender", e.target.value || undefined)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "common.select_option")}</option>
                  {genderOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tFieldOption(lang, o.value, o.label)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "state", "State / UT")}
                </label>
                <select
                  value={selectedState}
                  onChange={(e) => updateField("state", e.target.value || undefined)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "common.select_option")}</option>
                  {INDIAN_STATES_AND_UTS.map((st) => (
                    <option key={st} value={st}>
                      {tState(lang, st)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "district", "District")}{" "}
                  <span className="font-normal text-ink-muted">({t(lang, "common.optional")})</span>
                </label>
                {!customDistrictMode ? (
                  <select
                    disabled={!selectedState}
                    value={String(profile.district ?? "")}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "__other__") {
                        setCustomDistrictMode(true);
                        updateField("district", "");
                      } else {
                        updateField("district", val || undefined);
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none disabled:opacity-60"
                  >
                    <option value="">
                      {selectedState
                        ? t(lang, "common.select_option")
                        : t(lang, "profile.select_state_first")}
                    </option>
                    {stateDistricts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    {selectedState && (
                      <option value="__other__">{t(lang, "profile.other_district")}</option>
                    )}
                  </select>
                ) : (
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="text"
                      value={String(profile.district ?? "")}
                      placeholder={t(lang, "profile.custom_district_placeholder")}
                      onChange={(e) => updateField("district", e.target.value)}
                      className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCustomDistrictMode(false);
                        updateField("district", undefined);
                      }}
                      className="rounded-lg border border-hairline px-2.5 text-xs text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      {t(lang, "common.clear")}
                    </button>
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "marital_status", "Marital Status")}{" "}
                  <span className="font-normal text-ink-muted">({t(lang, "common.optional")})</span>
                </label>
                <select
                  value={String(profile.marital_status ?? "")}
                  onChange={(e) => updateField("marital_status", e.target.value || undefined)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "common.select_option")}</option>
                  {maritalOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tFieldOption(lang, o.value, o.label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Section 2: Household & Financial */}
          <section className="space-y-3 border-t border-hairline pt-4">
            <div>
              <h3 className="text-xs font-semibold text-ink">
                {t(lang, "profile.section_household")}
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {t(lang, "profile.section_household_desc")}
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "annual_income", "Annual Family Income (INR)")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  step={1000}
                  value={profile.annual_income === undefined ? "" : String(profile.annual_income)}
                  onChange={(e) =>
                    updateField(
                      "annual_income",
                      e.target.value === "" ? undefined : Number(e.target.value)
                    )
                  }
                  placeholder="e.g. 200000"
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink tabular-nums focus:border-accent focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-ink-muted">
                    {t(lang, "profile.income_ranges_label")}
                  </span>
                  {INCOME_RANGES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => updateField("annual_income", r.value)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        Number(profile.annual_income) === r.value
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">
                    {tField(lang, "social_category", "Social Category")}{" "}
                    <span className="font-normal text-ink-muted">({t(lang, "common.optional")})</span>
                  </label>
                  <select
                    value={String(profile.social_category ?? "")}
                    onChange={(e) => updateField("social_category", e.target.value || undefined)}
                    className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="">{t(lang, "common.select_option")}</option>
                    {socialOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {tFieldOption(lang, o.value, o.label)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink-secondary">
                    {tField(lang, "residence", "Residence Type")}
                  </label>
                  <select
                    value={String(profile.residence ?? "")}
                    onChange={(e) => updateField("residence", e.target.value || undefined)}
                    className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="">{t(lang, "common.select_option")}</option>
                    {residenceOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {tFieldOption(lang, o.value, o.label)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Education & Work */}
          <section className="space-y-3 border-t border-hairline pt-4">
            <div>
              <h3 className="text-xs font-semibold text-ink">
                {t(lang, "profile.section_education")}
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {t(lang, "profile.section_education_desc")}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "education_qualification", "Education Qualification")}{" "}
                  <span className="font-normal text-ink-muted">({t(lang, "common.optional")})</span>
                </label>
                <select
                  value={String(profile.education_qualification ?? "")}
                  onChange={(e) =>
                    updateField("education_qualification", e.target.value || undefined)
                  }
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "common.select_option")}</option>
                  {educationOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tFieldOption(lang, o.value, o.label)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "current_status", "Current Status")}
                </label>
                <select
                  value={String(profile.current_status ?? "")}
                  onChange={(e) => updateField("current_status", e.target.value || undefined)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "common.select_option")}</option>
                  {statusOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tFieldOption(lang, o.value, o.label)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "occupation", "Occupation")}{" "}
                  <span className="font-normal text-ink-muted">({t(lang, "common.optional")})</span>
                </label>
                <div className="relative mt-1">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={occupationQuery}
                    onChange={(e) => setOccupationQuery(e.target.value)}
                    placeholder={t(lang, "profile.search_occupation_placeholder")}
                    className="w-full rounded-t-lg border border-b-0 border-hairline bg-canvas py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
                <select
                  value={String(profile.occupation ?? "")}
                  onChange={(e) => updateField("occupation", e.target.value || undefined)}
                  className="w-full rounded-b-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "common.select_option")}</option>
                  {filteredOccupations.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tFieldOption(lang, o.value, o.label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Section 4: Accessibility & Support */}
          <section className="space-y-3 border-t border-hairline pt-4">
            <div>
              <h3 className="text-xs font-semibold text-ink">
                {t(lang, "profile.section_accessibility")}
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {t(lang, "profile.section_accessibility_desc")}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className={profile.disability_status === "yes" ? "" : "sm:col-span-2"}>
                <label className="block text-xs font-medium text-ink-secondary">
                  {tField(lang, "disability_status", "Disability Status")}{" "}
                  <span className="font-normal text-ink-muted">({t(lang, "common.optional")})</span>
                </label>
                <select
                  value={String(profile.disability_status ?? "")}
                  onChange={(e) => updateField("disability_status", e.target.value || undefined)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="">{t(lang, "common.select_option")}</option>
                  {disabilityStatusOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tFieldOption(lang, o.value, o.label)}
                    </option>
                  ))}
                </select>
              </div>

              {profile.disability_status === "yes" && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">
                      {tField(lang, "disability_percentage", "Disability Percentage (%)")}{" "}
                      <span className="font-normal text-ink-muted">
                        ({t(lang, "common.optional")})
                      </span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={
                        profile.disability_percentage === undefined
                          ? ""
                          : String(profile.disability_percentage)
                      }
                      onChange={(e) =>
                        updateField(
                          "disability_percentage",
                          e.target.value === "" ? undefined : Number(e.target.value)
                        )
                      }
                      placeholder="e.g. 40"
                      className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink tabular-nums focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-ink-secondary">
                      {tField(lang, "disability_category", "Disability Category")}{" "}
                      <span className="font-normal text-ink-muted">
                        ({t(lang, "common.optional")})
                      </span>
                    </label>
                    <select
                      value={String(profile.disability_category ?? "")}
                      onChange={(e) =>
                        updateField("disability_category", e.target.value || undefined)
                      }
                      className="mt-1 w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                    >
                      <option value="">{t(lang, "common.select_option")}</option>
                      {disabilityCategoryOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {tFieldOption(lang, o.value, o.label)}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Section 5: Household Circumstances & Consent */}
          <section className="space-y-3 border-t border-hairline pt-4">
            <div>
              <h3 className="text-xs font-semibold text-ink">
                {t(lang, "profile.circumstances_title")}
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {t(lang, "profile.section_circumstances_desc")}
              </p>
            </div>
            {booleanFields.map((field) => {
              const val = profile[field.key];
              return (
                <div
                  key={field.key}
                  className="flex flex-col gap-2 border-b border-hairline pb-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="text-sm text-ink">{tField(lang, field.key, field.label)}</span>
                  <div className="inline-flex rounded-lg bg-surface-muted p-0.5 shrink-0">
                    {[
                      { label: t(lang, "common.yes"), v: true },
                      { label: t(lang, "common.no"), v: false },
                    ].map((opt) => (
                      <button
                        key={String(opt.v)}
                        type="button"
                        onClick={() => updateField(field.key, val === opt.v ? undefined : opt.v)}
                        className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                          val === opt.v
                            ? "bg-surface text-ink shadow-xs"
                            : "text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            <label className="flex items-start gap-2.5 rounded-lg border border-hairline bg-canvas p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(profile.chatbot_profile_consent)}
                onChange={(e) => updateField("chatbot_profile_consent", e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-hairline accent-[var(--color-accent)]"
              />
              <span className="text-xs leading-relaxed text-ink">
                <span className="font-semibold block">
                  {t(lang, "profile.consent_chatbot_label")}
                </span>
                <span className="text-ink-muted">{t(lang, "profile.consent_chatbot_desc")}</span>
              </span>
            </label>

            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-muted">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 text-ok shrink-0" aria-hidden="true" />
              <span>{t(lang, "profile.privacy_note")}</span>
            </p>
          </section>

          {error && <p className="text-xs font-medium text-danger">{error}</p>}
          {statusMsg && <p className="text-xs font-medium text-ok">{statusMsg}</p>}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {saving ? t(lang, "profile.evaluating") : t(lang, "profile.save_check")}
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="rounded-lg border border-hairline bg-surface px-4 py-2.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                {t(lang, "profile.clear_profile")}
              </button>
            ) : (
              <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-danger/40 bg-danger-soft px-3 py-1.5 text-xs">
                <span className="font-medium text-danger">{t(lang, "profile.confirm_clear")}</span>
                <button
                  type="button"
                  onClick={handleClear}
                  className="font-semibold text-danger underline cursor-pointer"
                >
                  {t(lang, "common.yes")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  {t(lang, "common.cancel")}
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Categorized Eligibility Recommendations */}
        <div className="lg:col-span-6">
          <h2 className="font-display text-lg font-semibold text-ink">
            {t(lang, "profile.matches_title")}
          </h2>
          <p className="mt-1 text-xs text-ink-muted">{t(lang, "profile.matches_sub")}</p>

          {/* 3 Clear Result Category Tabs + All */}
          {user && recData && (
            <div className="mt-4 flex flex-wrap gap-1.5 border-b border-hairline pb-3">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                const badgeColor =
                  tab.id === "eligible"
                    ? "text-ok"
                    : tab.id === "possibly"
                      ? "text-warn"
                      : tab.id === "ineligible"
                        ? "text-danger"
                        : "text-ink-muted";
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-hairline bg-surface text-ink-secondary hover:text-ink"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`font-mono-num ${active ? "text-accent" : badgeColor}`}>
                      {formatNumber(lang, tab.count)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-4 divide-y divide-hairline border-y border-hairline bg-surface">
            {!user ? (
              <div className="p-8 text-center text-sm text-ink-secondary">
                {t(lang, "profile.empty_signed_out")}
              </div>
            ) : !recData ? (
              <div className="p-8 text-center text-sm text-ink-secondary">
                {t(lang, "profile.empty_signed_in")}
              </div>
            ) : displayedSchemes.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-secondary">
                {t(lang, "profile.empty_tab")}
              </div>
            ) : (
              displayedSchemes.map((raw) => {
                const s = getLocalizedScheme(raw);
                const elig = s.eligibility;
                const st = elig?.status;
                const isOriginalEnglish = lang !== "en" && !s.is_translated;
                const applyLink = safeHttpUrl(s.apply_url || s.source_url);
                const department =
                  s.display_ministry ||
                  (s.is_state_scheme
                    ? tState(lang, s.state_or_ministry || s.ministry)
                    : s.state_or_ministry || s.ministry);
                const benefits = s.display_benefit_amount || s.benefit_amount;
                const requirements = s.display_eligibility_summary || s.eligibility_summary;
                const satisfied = elig?.satisfied_conditions || [];
                const missing = elig?.missing_conditions || [];
                const rejections = elig?.rejection_reasons || [];

                return (
                  <article key={s.slug} className="p-5 hover:bg-canvas transition-colors space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectScheme(s.slug)}
                            className="font-display text-base font-semibold text-ink hover:text-accent text-left cursor-pointer"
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
                          {t(lang, "profile.department_label")}:{" "}
                          <span className="text-ink-secondary font-medium">{department}</span>
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                          st === "eligible"
                            ? "text-ok"
                            : st === "needs_info"
                              ? "text-warn"
                              : "text-danger"
                        }`}
                      >
                        {st === "eligible" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : st === "needs_info" ? (
                          <Clock className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        {st === "eligible"
                          ? t(lang, "profile.tab_eligible")
                          : st === "needs_info"
                            ? t(lang, "profile.tab_possibly")
                            : t(lang, "profile.tab_ineligible")}
                      </span>
                    </div>

                    {benefits && (
                      <p className="text-xs text-ink">
                        <span className="font-semibold text-ink-secondary">
                          {t(lang, "profile.benefits_label")}:{" "}
                        </span>
                        {benefits}
                      </p>
                    )}

                    {requirements && (
                      <p className="text-xs leading-relaxed text-ink-secondary">
                        <span className="font-semibold">
                          {t(lang, "profile.requirements_label")}:{" "}
                        </span>
                        {requirements}
                      </p>
                    )}

                    {elig && elig.has_verified_rules === false && (
                      <p className="flex items-start gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 py-2 text-[11px] text-ink-muted">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 text-warn shrink-0" />
                        <span>{t(lang, "profile.no_verified_rules")}</span>
                      </p>
                    )}

                    {satisfied.length > 0 && (
                      <div className="space-y-1 text-xs text-ok">
                        <p className="font-semibold">{t(lang, "profile.satisfied_label")}:</p>
                        <ul className="space-y-0.5 pl-1">
                          {satisfied.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {missing.length > 0 && (
                      <div className="space-y-1 text-xs text-warn">
                        <p className="font-semibold">{t(lang, "profile.missing_label")}:</p>
                        <ul className="space-y-0.5 pl-1">
                          {missing.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <Clock className="mt-0.5 h-3 w-3 shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {rejections.length > 0 && (
                      <div className="space-y-1 text-xs text-danger">
                        <p className="font-semibold">{t(lang, "profile.rejection_label")}:</p>
                        <ul className="space-y-0.5 pl-1">
                          {rejections.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectScheme(s.slug)}
                        className="font-semibold text-accent hover:underline cursor-pointer"
                      >
                        {t(lang, "common.view_details")}
                      </button>
                      {applyLink && (
                        <a
                          href={applyLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-accent hover:underline"
                        >
                          {t(lang, "profile.apply_link")} ({getSafeHostname(applyLink) || "gov.in"})
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
