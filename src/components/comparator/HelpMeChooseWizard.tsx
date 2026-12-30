import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Baby,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Compass,
  ExternalLink,
  GitCompare,
  GraduationCap,
  HeartPulse,
  HelpCircle,
  Home,
  IndianRupee,
  Loader2,
  MapPin,
  MoreHorizontal,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Sprout,
  User,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { getSchemeLinkLabel } from "../../utils/urls";
import { useMemo, useState } from "react";
import { apiFetch } from "../../api";
import { INDIAN_DISTRICTS_BY_STATE, INDIAN_STATES_AND_UTS } from "../../data/indianDistricts";
import type {
  GuidedChoiceAnswers,
  GuidedRecommendationItem,
  GuidedRecommendationResult,
  Lang,
} from "../../types";

interface HelpMeChooseWizardProps {
  lang: Lang;
  selectedSlugs: string[];
  onToggleCompareSlug: (slug: string, title: string) => void;
  onCompareSelected: () => void;
  onBackToIntro: () => void;
}

const TOTAL_STEPS = 5;

type OptionItem = {
  id: string;
  label: Record<Lang, string>;
  icon: typeof GraduationCap;
};

const ASSISTANCE_OPTIONS: OptionItem[] = [
  {
    id: "education",
    label: {
      en: "Educational assistance or scholarship",
      hi: "शिक्षा सहायता या छात्रवृत्ति",
      bn: "শিক্ষা সহায়তা বা বৃত্তি",
    },
    icon: GraduationCap,
  },
  {
    id: "financial",
    label: {
      en: "Financial assistance",
      hi: "वित्तीय सहायता",
      bn: "আর্থিক সহায়তা",
    },
    icon: IndianRupee,
  },
  {
    id: "employment",
    label: {
      en: "Employment or self-employment support",
      hi: "रोज़गार या स्वरोज़गार सहायता",
      bn: "কর্মসংস্থান বা স্বনির্ভর সহায়তা",
    },
    icon: Briefcase,
  },
  {
    id: "farmer",
    label: {
      en: "Farmer assistance",
      hi: "किसान सहायता",
      bn: "কৃষক সহায়তা",
    },
    icon: Sprout,
  },
  {
    id: "housing",
    label: {
      en: "Housing assistance",
      hi: "आवास सहायता",
      bn: "আবাসন সহায়তা",
    },
    icon: Home,
  },
  {
    id: "healthcare",
    label: {
      en: "Healthcare assistance",
      hi: "स्वास्थ्य सहायता",
      bn: "স্বাস্থ্যসেবা সহায়তা",
    },
    icon: HeartPulse,
  },
  {
    id: "pension",
    label: {
      en: "Pension or old-age support",
      hi: "पेंशन या वृद्धावस्था सहायता",
      bn: "পেনশন বা বার্ধক্য সহায়তা",
    },
    icon: Wallet,
  },
  {
    id: "women",
    label: {
      en: "Women's welfare",
      hi: "महिला कल्याण",
      bn: "নারী কল্যাণ",
    },
    icon: Users,
  },
  {
    id: "business",
    label: {
      en: "Business or startup support",
      hi: "व्यवसाय या स्टार्टअप सहायता",
      bn: "ব্যবসা বা স্টার্টআপ সহায়তা",
    },
    icon: Building2,
  },
  {
    id: "other",
    label: {
      en: "Other government benefits",
      hi: "अन्य सरकारी लाभ",
      bn: "অন্যান্য সরকারি সুবিধা",
    },
    icon: MoreHorizontal,
  },
  {
    id: "not_sure",
    label: {
      en: "Not sure",
      hi: "निश्चित नहीं हूँ",
      bn: "নিশ্চিত নই",
    },
    icon: HelpCircle,
  },
];

const BENEFICIARY_OPTIONS: OptionItem[] = [
  { id: "myself", label: { en: "Myself", hi: "मेरे लिए", bn: "আমার জন্য" }, icon: User },
  { id: "child", label: { en: "My child", hi: "मेरे बच्चे के लिए", bn: "আমার সন্তানের জন্য" }, icon: Baby },
  { id: "parents", label: { en: "My parents", hi: "मेरे माता-पिता के लिए", bn: "আমার বাবা-মায়ের জন্য" }, icon: UserCheck },
  { id: "family", label: { en: "My family", hi: "मेरे परिवार के लिए", bn: "আমার পরিবারের জন্য" }, icon: Users },
  { id: "someone_else", label: { en: "Someone else", hi: "किसी अन्य व्यक्ति के लिए", bn: "অন্য কারও জন্য" }, icon: HelpCircle },
];

const SITUATION_OPTIONS: OptionItem[] = [
  { id: "student", label: { en: "Student", hi: "छात्र / छात्रा", bn: "ছাত্র / ছাত্রী" }, icon: GraduationCap },
  { id: "farmer", label: { en: "Farmer", hi: "किसान", bn: "কৃষক" }, icon: Sprout },
  { id: "employed", label: { en: "Employed", hi: "कार्यरत / नौकरीपेशा", bn: "কর্মরত / চাকরিজীবী" }, icon: Briefcase },
  { id: "unemployed", label: { en: "Unemployed", hi: "बेरोज़गार", bn: "বেকার" }, icon: Compass },
  { id: "business_owner", label: { en: "Business owner", hi: "व्यवसायी / स्वरोज़गार", bn: "ব্যবসায়ী" }, icon: Building2 },
  { id: "homemaker", label: { en: "Homemaker", hi: "गृहिणी", bn: "গৃহিণী" }, icon: Home },
  { id: "senior_citizen", label: { en: "Senior citizen", hi: "वरिष्ठ नागरिक", bn: "প্রবীণ নাগরিক" }, icon: Wallet },
  { id: "other", label: { en: "Other", hi: "अन्य", bn: "অন্যান্য" }, icon: MoreHorizontal },
];

const INCOME_RANGES: { id: string; label: Record<Lang, string> }[] = [
  { id: "under_1l", label: { en: "Below ₹1,00,000 / year", hi: "₹1,00,000 से कम / वर्ष", bn: "বছরে ₹১,০০,০০০-এর কম" } },
  { id: "1l_2_5l", label: { en: "₹1,00,000 – ₹2,50,000 / year", hi: "₹1,00,000 – ₹2,50,000 / वर्ष", bn: "বছরে ₹১,০০,০০০ – ₹২,৫০,০০০" } },
  { id: "2_5l_5l", label: { en: "₹2,50,000 – ₹5,00,000 / year", hi: "₹2,50,000 – ₹5,00,000 / वर्ष", bn: "বছরে ₹২,৫০,০০০ – ₹৫,০০,০০০" } },
  { id: "5l_8l", label: { en: "₹5,00,000 – ₹8,00,000 / year", hi: "₹5,00,000 – ₹8,00,000 / वर्ष", bn: "বছরে ₹৫,০০,০০০ – ₹৮,০০,০০০" } },
  { id: "above_8l", label: { en: "Above ₹8,00,000 / year", hi: "₹8,00,000 से अधिक / वर्ष", bn: "বছরে ₹৮,০০,০০০-এর বেশি" } },
];

const TEXT: Record<
  Lang,
  {
    title: string;
    subtitle: string;
    stepOf: (s: number) => string;
    q1: string;
    q2: string;
    q3: string;
    q4: string;
    q4Hint: string;
    q5: string;
    q5Hint: string;
    stateLabel: string;
    statePlaceholder: string;
    districtLabel: string;
    districtPlaceholder: string;
    exactIncomeLabel: string;
    exactIncomePh: string;
    back: string;
    next: string;
    skip: string;
    seeResults: string;
    matching: string;
    resultsTitle: string;
    resultsSub: (count: number, total: number) => string;
    editAnswers: string;
    startOver: string;
    compareNow: string;
    compareBtn: string;
    addedCompare: string;
    purposeLabel: string;
    benefitLabel: string;
    eligLabel: string;
    whyMatchLabel: string;
    conditionsLabel: string;
    missingLabel: string;
    officialLabel: string;
    statusMayMatch: string;
    statusNeedsInfo: string;
    privacyNote: string;
    selectedCount: (n: number) => string;
  }
> = {
  en: {
    title: "Help Me Choose",
    subtitle: "Answer up to 5 simple questions to discover official schemes that may fit your needs. You can skip any optional question.",
    stepOf: (s) => `Question ${s} of ${TOTAL_STEPS}`,
    q1: "What kind of assistance are you looking for?",
    q2: "Who needs the benefit?",
    q3: "What is your current situation?",
    q4: "Which state do you live in?",
    q4Hint: "Optional — helps show schemes specific to your state alongside nationwide Central schemes.",
    q5: "What is your annual family income?",
    q5Hint: "Optional — choose a rough range or enter an exact yearly amount in INR. Never share bank or Aadhaar numbers.",
    stateLabel: "State / Union Territory",
    statePlaceholder: "Select your state or UT",
    districtLabel: "District (optional)",
    districtPlaceholder: "Select your district",
    exactIncomeLabel: "Or enter exact annual income (INR)",
    exactIncomePh: "e.g. 180000",
    back: "Back",
    next: "Next",
    skip: "Skip",
    seeResults: "Find Matching Schemes",
    matching: "Checking official scheme records…",
    resultsTitle: "Here Are Some Schemes You May Want to Explore",
    resultsSub: (count, total) =>
      `Showing ${count} relevant schemes matched from ${total.toLocaleString()} official records using your answers and eligibility rules.`,
    editAnswers: "Change Answers",
    startOver: "Start Over",
    compareNow: "Compare Selected Schemes",
    compareBtn: "Compare Scheme",
    addedCompare: "Added to Compare",
    purposeLabel: "Main purpose",
    benefitLabel: "Key benefit",
    eligLabel: "Basic eligibility",
    whyMatchLabel: "Why it matches your needs",
    conditionsLabel: "Important conditions",
    missingLabel: "Missing / verify before applying",
    officialLabel: "Official Source",
    statusMayMatch: "May match — confirm on portal",
    statusNeedsInfo: "Needs more details",
    privacyNote: "No account required and no sensitive IDs collected. Final eligibility is always determined on official portals.",
    selectedCount: (n) => `${n} of 3 selected to compare`,
  },
  hi: {
    title: "सही योजना चुनने में मदद करें",
    subtitle: "अपनी ज़रूरत से मेल खाने वाली सरकारी योजनाएँ खोजने के लिए 5 सरल प्रश्नों के उत्तर दें। वैकल्पिक प्रश्न छोड़ भी सकते हैं।",
    stepOf: (s) => `प्रश्न ${s} / ${TOTAL_STEPS}`,
    q1: "आप किस प्रकार की सहायता खोज रहे हैं?",
    q2: "यह लाभ किसे चाहिए?",
    q3: "आपकी वर्तमान स्थिति क्या है?",
    q4: "आप किस राज्य में रहते हैं?",
    q4Hint: "वैकल्पिक — इससे आपके राज्य की योजनाएँ और केंद्रीय योजनाएँ सही से दिखती हैं।",
    q5: "आपके परिवार की वार्षिक आय क्या है?",
    q5Hint: "वैकल्पिक — एक अनुमानित सीमा चुनें या सटीक वार्षिक राशि लिखें। आधार या बैंक नंबर कभी न डालें।",
    stateLabel: "राज्य / केंद्र शासित प्रदेश",
    statePlaceholder: "अपना राज्य चुनें",
    districtLabel: "ज़िला (वैकल्पिक)",
    districtPlaceholder: "अपना ज़िला चुनें",
    exactIncomeLabel: "या सटीक वार्षिक आय लिखें (INR)",
    exactIncomePh: "जैसे 180000",
    back: "पीछे",
    next: "आगे",
    skip: "छोड़ें",
    seeResults: "उपयुक्त योजनाएँ दिखाएँ",
    matching: "सरकारी योजना रिकॉर्ड की जाँच हो रही है…",
    resultsTitle: "यहाँ कुछ योजनाएँ हैं जिन्हें आप देख सकते हैं",
    resultsSub: (count, total) =>
      `आपके उत्तरों और पात्रता नियमों के आधार पर ${total.toLocaleString()} आधिकारिक रिकॉर्ड में से ${count} प्रासंगिक योजनाएँ मिलीं।`,
    editAnswers: "उत्तर बदलें",
    startOver: "फिर से शुरू करें",
    compareNow: "चुनी गई योजनाओं की तुलना करें",
    compareBtn: "योजना की तुलना करें",
    addedCompare: "तुलना में जोड़ा गया",
    purposeLabel: "मुख्य उद्देश्य",
    benefitLabel: "मुख्य लाभ",
    eligLabel: "बुनियादी पात्रता",
    whyMatchLabel: "यह आपकी ज़रूरत से क्यों मेल खाती है",
    conditionsLabel: "महत्वपूर्ण शर्तें",
    missingLabel: "लापता जानकारी / आवेदन से पहले जाँचें",
    officialLabel: "आधिकारिक स्रोत",
    statusMayMatch: "मेल खा सकता है — पोर्टल पर पुष्टि करें",
    statusNeedsInfo: "अधिक जानकारी आवश्यक",
    privacyNote: "किसी खाते या संवेदनशील पहचान संख्या की आवश्यकता नहीं है। अंतिम पात्रता आधिकारिक पोर्टल पर तय होगी।",
    selectedCount: (n) => `तुलना के लिए 3 में से ${n} चुनी गईं`,
  },
  bn: {
    title: "সঠিক প্রকল্প বেছে নিতে সাহায্য",
    subtitle: "আপনার প্রয়োজন অনুযায়ী সরকারি প্রকল্প খুঁজতে ৫টি সহজ প্রশ্নের উত্তর দিন। ঐচ্ছিক প্রশ্ন এড়িয়ে যেতে পারেন।",
    stepOf: (s) => `প্রশ্ন ${s} / ${TOTAL_STEPS}`,
    q1: "আপনি কী ধরনের সহায়তা খুঁজছেন?",
    q2: "এই সুবিধা কার প্রয়োজন?",
    q3: "আপনার বর্তমান অবস্থা কী?",
    q4: "আপনি কোন রাজ্যে থাকেন?",
    q4Hint: "ঐচ্ছিক — এটি আপনার রাজ্যের প্রকল্প এবং কেন্দ্রীয় প্রকল্পগুলি দেখাতে সাহায্য করে।",
    q5: "আপনার পরিবারের বার্ষিক আয় কত?",
    q5Hint: "ঐচ্ছিক — একটি আনুমানিক সীমা বেছে নিন বা সঠিক বার্ষিক পরিমাণ লিখুন। আধার বা ব্যাঙ্ক নম্বর দেবেন না।",
    stateLabel: "রাজ্য / কেন্দ্রশাসিত অঞ্চল",
    statePlaceholder: "আপনার রাজ্য নির্বাচন করুন",
    districtLabel: "জেলা (ঐচ্ছিক)",
    districtPlaceholder: "আপনার জেলা নির্বাচন করুন",
    exactIncomeLabel: "অথবা সঠিক বার্ষিক আয় লিখুন (INR)",
    exactIncomePh: "যেমন 180000",
    back: "পিছনে",
    next: "পরবর্তী",
    skip: "এড়িয়ে যান",
    seeResults: "উপযুক্ত প্রকল্প দেখুন",
    matching: "সরকারি প্রকল্পের তথ্য যাচাই হচ্ছে…",
    resultsTitle: "এখানে কিছু প্রকল্প রয়েছে যা আপনি দেখতে পারেন",
    resultsSub: (count, total) =>
      `আপনার উত্তর এবং যোগ্যতার নিয়মের ভিত্তিতে ${total.toLocaleString()}টি সরকারি রেকর্ড থেকে ${count}টি প্রাসঙ্গিক প্রকল্প দেখানো হচ্ছে।`,
    editAnswers: "উত্তর পরিবর্তন করুন",
    startOver: "আবার শুরু করুন",
    compareNow: "নির্বাচিত প্রকল্পের তুলনা করুন",
    compareBtn: "প্রকল্প তুলনা করুন",
    addedCompare: "তুলনায় যুক্ত হয়েছে",
    purposeLabel: "মূল উদ্দেশ্য",
    benefitLabel: "মূল সুবিধা",
    eligLabel: "প্রাথমিক যোগ্যতা",
    whyMatchLabel: "কেন এটি আপনার প্রয়োজনের সাথে মেলে",
    conditionsLabel: "গুরুত্বপূর্ণ শর্তাবলী",
    missingLabel: "বাকি তথ্য / আবেদনের আগে যাচাই করুন",
    officialLabel: "সরকারি সূত্র",
    statusMayMatch: "মিল থাকতে পারে — পোর্টালে নিশ্চিত করুন",
    statusNeedsInfo: "আরও তথ্য প্রয়োজন",
    privacyNote: "কোনো অ্যাকাউন্ট বা সংবেদনশীল নম্বরের প্রয়োজন নেই। চূড়ান্ত যোগ্যতা সরকারি পোর্টালে নির্ধারিত হয়।",
    selectedCount: (n) => `তুলনার জন্য ৩টির মধ্যে ${n}টি নির্বাচিত`,
  },
};

export function HelpMeChooseWizard({
  lang,
  selectedSlugs,
  onToggleCompareSlug,
  onCompareSelected,
  onBackToIntro,
}: HelpMeChooseWizardProps) {
  const tx = TEXT[lang] || TEXT.en;
  const [step, setStep] = useState(1);
  const [answers, setAnswers] = useState<GuidedChoiceAnswers>({});
  const [exactIncomeInput, setExactIncomeInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<GuidedRecommendationResult | null>(null);

  const districts = useMemo(() => {
    if (!answers.state) return [];
    return INDIAN_DISTRICTS_BY_STATE[answers.state] || [];
  }, [answers.state]);

  const submitAnswers = async (override?: GuidedChoiceAnswers) => {
    const payload = override || answers;
    const trimmedExact = exactIncomeInput.trim();
    let annual_income: number | undefined;
    if (trimmedExact) {
      const n = Number(trimmedExact.replace(/,/g, ""));
      if (Number.isFinite(n) && n >= 0) annual_income = Math.round(n);
    }

    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<GuidedRecommendationResult>("/api/comparator/help-me-choose", {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          annual_income,
          lang,
        }),
      });
      setResult(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not match schemes right now.");
    } finally {
      setLoading(false);
    }
  };

  const handleNext = () => {
    if (step < TOTAL_STEPS) {
      setStep((s) => s + 1);
    } else {
      void submitAnswers();
    }
  };

  const handleSkip = () => {
    if (step === 2) {
      const next = { ...answers, beneficiary: "" };
      setAnswers(next);
      setStep(3);
    } else if (step === 3) {
      const next = { ...answers, situation: "" };
      setAnswers(next);
      setStep(4);
    } else if (step === 4) {
      const next = { ...answers, state: "", district: "" };
      setAnswers(next);
      setStep(5);
    } else if (step === 5) {
      const next = { ...answers, income_range: "", annual_income: undefined };
      setAnswers(next);
      setExactIncomeInput("");
      void submitAnswers(next);
    } else {
      setStep((s) => Math.min(TOTAL_STEPS, s + 1));
    }
  };

  const handleStartOver = () => {
    setAnswers({});
    setExactIncomeInput("");
    setResult(null);
    setError("");
    setStep(1);
  };

  // RESULTS VIEW
  if (result) {
    return (
      <section className="space-y-6">
        <div className="rounded-3xl border border-hairline bg-surface p-6 shadow-xs sm:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-[#059669] dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {tx.title}
              </span>
              <h1 className="font-display text-2xl font-extrabold text-[#102A43] dark:text-white sm:text-3xl">
                {tx.resultsTitle}
              </h1>
              <p className="text-sm text-ink-secondary">
                {tx.resultsSub(result.recommendations.length, result.total_evaluated)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setStep(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink hover:border-[#2563EB]/40 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {tx.editAnswers}
              </button>
              <button
                type="button"
                onClick={handleStartOver}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {tx.startOver}
              </button>
            </div>
          </div>

          {Object.keys(result.profile_summary).length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-4">
              {Object.entries(result.profile_summary).map(([k, v]) => (
                <span
                  key={k}
                  className="rounded-lg border border-hairline bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-secondary"
                >
                  <strong className="text-ink">{k}:</strong> {v}
                </span>
              ))}
            </div>
          )}

          <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{result.note}</span>
          </p>
        </div>

        {/* Sticky Compare Bar when user selects schemes */}
        <div className="sticky top-16 z-20 flex flex-col gap-3 rounded-2xl border border-[#2563EB]/30 bg-surface/95 p-4 shadow-md backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm font-bold text-[#102A43] dark:text-white">
            <GitCompare className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            {tx.selectedCount(selectedSlugs.length)}
          </p>
          <button
            type="button"
            disabled={selectedSlugs.length < 2}
            onClick={onCompareSelected}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <GitCompare className="h-4 w-4" aria-hidden="true" />
            {tx.compareNow}
          </button>
        </div>

        {/* Recommendation Cards */}
        <div className="grid gap-4 md:grid-cols-2">
          {result.recommendations.map((rec: GuidedRecommendationItem) => {
            const isSelected = selectedSlugs.includes(rec.slug);
            const atLimit = !isSelected && selectedSlugs.length >= 3;
            return (
              <article
                key={rec.slug}
                className={`flex flex-col justify-between rounded-2xl border bg-surface p-5 shadow-xs transition-all ${
                  isSelected
                    ? "border-[#2563EB] ring-1 ring-[#2563EB]/30"
                    : "border-hairline hover:border-[#2563EB]/40"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                      {rec.is_state_scheme
                        ? `State · ${rec.state}`
                        : "Central Scheme"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        rec.eligibility_status === "eligible"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-[#047857] dark:text-emerald-300"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {rec.eligibility_status === "eligible" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {rec.eligibility_status === "eligible"
                        ? tx.statusMayMatch
                        : tx.statusNeedsInfo}
                    </span>
                  </div>

                  <div>
                    <h2 className="font-display text-base font-bold leading-snug text-[#102A43] dark:text-white">
                      {rec.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">{rec.ministry}</p>
                  </div>

                  <div className="grid gap-2.5 text-xs">
                    <div>
                      <span className="font-bold uppercase tracking-wide text-[10px] text-ink-muted">
                        {tx.purposeLabel}
                      </span>
                      <p className="mt-0.5 leading-relaxed text-ink-secondary">{rec.purpose}</p>
                    </div>

                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
                      <span className="font-bold uppercase tracking-wide text-[10px] text-emerald-800 dark:text-emerald-300">
                        {tx.benefitLabel}
                      </span>
                      <p className="mt-0.5 font-bold text-[#059669] dark:text-emerald-400">
                        {rec.key_benefit}
                      </p>
                    </div>

                    <div>
                      <span className="font-bold uppercase tracking-wide text-[10px] text-ink-muted">
                        {tx.eligLabel}
                      </span>
                      <p className="mt-0.5 leading-relaxed text-ink-secondary">
                        {rec.basic_eligibility}
                      </p>
                    </div>

                    <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
                      <span className="font-bold uppercase tracking-wide text-[10px] text-[#1D4ED8] dark:text-blue-300">
                        {tx.whyMatchLabel}
                      </span>
                      <ul className="mt-1 space-y-1 text-ink-secondary">
                        {rec.why_matches.map((m, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" aria-hidden="true" />
                            <span>{m}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {rec.important_conditions.length > 0 && (
                      <div>
                        <span className="font-bold uppercase tracking-wide text-[10px] text-ink-muted">
                          {tx.conditionsLabel}
                        </span>
                        <ul className="mt-1 space-y-0.5 text-ink-secondary">
                          {rec.important_conditions.map((cond, i) => (
                            <li key={i}>• {cond}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {rec.missing_information.length > 0 && (
                      <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                        <span className="font-bold">{tx.missingLabel}:</span>{" "}
                        {rec.missing_information.join(" · ")}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
                  <button
                    type="button"
                    disabled={atLimit}
                    onClick={() => onToggleCompareSlug(rec.slug, rec.title)}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                      isSelected
                        ? "bg-[#059669] text-white hover:bg-emerald-700"
                        : "bg-[#2563EB] text-white hover:bg-blue-700"
                    }`}
                  >
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {isSelected ? tx.addedCompare : tx.compareBtn}
                  </button>
                  {(rec.source_url || rec.apply_url) && (
                    <a
                      href={rec.source_url || rec.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface-muted px-3 py-2.5 text-xs font-semibold text-ink hover:border-[#2563EB]/40"
                    >
                      {getSchemeLinkLabel(rec.source_url || rec.apply_url, lang)}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  // WIZARD STEP UI
  const progressPct = Math.round((step / TOTAL_STEPS) * 100);

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBackToIntro}
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Smart Scheme Comparator
          </button>
          <h1 className="font-display text-2xl font-extrabold text-[#102A43] dark:text-white sm:text-3xl">
            {tx.title}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{tx.subtitle}</p>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-ink-secondary">
          <span>{tx.stepOf(step)}</span>
          <span>{progressPct}%</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted border border-hairline">
          <div
            className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Question Card */}
      <div className="rounded-3xl border border-hairline bg-surface p-6 shadow-sm sm:p-8">
        {step === 1 && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#102A43] dark:text-white">
              {tx.q1}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {ASSISTANCE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = answers.assistance === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, assistance: opt.id }))}
                    className={`flex items-center gap-3 rounded-2xl border p-4 text-left text-sm font-semibold transition-all cursor-pointer ${
                      active
                        ? "border-[#2563EB] bg-blue-500/10 text-[#102A43] shadow-xs ring-1 ring-[#2563EB]/30 dark:text-white"
                        : "border-hairline bg-surface-muted/40 text-ink hover:border-[#2563EB]/40"
                    }`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        active
                          ? "bg-[#2563EB] text-white"
                          : "bg-surface text-[#2563EB] border border-hairline"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="leading-snug">{opt.label[lang] || opt.label.en}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#102A43] dark:text-white">
              {tx.q2}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {BENEFICIARY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = answers.beneficiary === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, beneficiary: opt.id }))}
                    className={`flex items-center gap-3 rounded-2xl border p-4 text-left text-sm font-semibold transition-all cursor-pointer ${
                      active
                        ? "border-[#2563EB] bg-blue-500/10 text-[#102A43] shadow-xs ring-1 ring-[#2563EB]/30 dark:text-white"
                        : "border-hairline bg-surface-muted/40 text-ink hover:border-[#2563EB]/40"
                    }`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        active
                          ? "bg-[#2563EB] text-white"
                          : "bg-surface text-[#059669] border border-hairline"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>{opt.label[lang] || opt.label.en}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#102A43] dark:text-white">
              {tx.q3}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {SITUATION_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = answers.situation === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, situation: opt.id }))}
                    className={`flex items-center gap-3 rounded-2xl border p-4 text-left text-sm font-semibold transition-all cursor-pointer ${
                      active
                        ? "border-[#2563EB] bg-blue-500/10 text-[#102A43] shadow-xs ring-1 ring-[#2563EB]/30 dark:text-white"
                        : "border-hairline bg-surface-muted/40 text-ink hover:border-[#2563EB]/40"
                    }`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        active
                          ? "bg-[#2563EB] text-white"
                          : "bg-surface text-[#F59E0B] border border-hairline"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>{opt.label[lang] || opt.label.en}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#102A43] dark:text-white">
                <MapPin className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
                {tx.q4}
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">{tx.q4Hint}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="font-semibold text-ink">{tx.stateLabel}</span>
                <select
                  value={answers.state || ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, state: e.target.value, district: "" }))
                  }
                  className="w-full rounded-xl border border-hairline bg-surface-muted px-3.5 py-3 text-sm text-ink focus:border-[#2563EB] focus:outline-none"
                >
                  <option value="">{tx.statePlaceholder}</option>
                  {INDIAN_STATES_AND_UTS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-semibold text-ink">{tx.districtLabel}</span>
                <select
                  value={answers.district || ""}
                  disabled={!answers.state || districts.length === 0}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, district: e.target.value }))}
                  className="w-full rounded-xl border border-hairline bg-surface-muted px-3.5 py-3 text-sm text-ink focus:border-[#2563EB] focus:outline-none disabled:opacity-50"
                >
                  <option value="">{tx.districtPlaceholder}</option>
                  {districts.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <div>
              <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#102A43] dark:text-white">
                <IndianRupee className="h-5 w-5 text-[#059669]" aria-hidden="true" />
                {tx.q5}
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">{tx.q5Hint}</p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {INCOME_RANGES.map((r) => {
                const active = answers.income_range === r.id && !exactIncomeInput.trim();
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setExactIncomeInput("");
                      setAnswers((prev) => ({ ...prev, income_range: r.id, annual_income: undefined }));
                    }}
                    className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-all cursor-pointer ${
                      active
                        ? "border-[#059669] bg-emerald-500/10 text-[#102A43] ring-1 ring-[#059669]/30 dark:text-white"
                        : "border-hairline bg-surface-muted/40 text-ink hover:border-[#059669]/40"
                    }`}
                  >
                    {r.label[lang] || r.label.en}
                  </button>
                );
              })}
            </div>

            <label className="block space-y-1.5 pt-2 text-sm">
              <span className="font-semibold text-ink">{tx.exactIncomeLabel}</span>
              <input
                type="number"
                min={0}
                step={1000}
                value={exactIncomeInput}
                onChange={(e) => {
                  setExactIncomeInput(e.target.value);
                  if (e.target.value.trim()) {
                    setAnswers((prev) => ({ ...prev, income_range: "" }));
                  }
                }}
                placeholder={tx.exactIncomePh}
                className="w-full rounded-xl border border-hairline bg-surface-muted px-4 py-3 text-sm text-ink placeholder:text-ink-muted focus:border-[#059669] focus:outline-none"
              />
            </label>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Navigation Footer */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-5">
          <button
            type="button"
            disabled={step === 1 || loading}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-4 py-2.5 text-sm font-semibold text-ink hover:border-[#2563EB]/40 disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {tx.back}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleSkip}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline px-4 py-2.5 text-sm font-semibold text-ink-secondary hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              {tx.skip}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleNext}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {tx.matching}
                </>
              ) : step < TOTAL_STEPS ? (
                <>
                  {tx.next}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {tx.seeResults}
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-ink-muted">{tx.privacyNote}</p>
    </section>
  );
}
