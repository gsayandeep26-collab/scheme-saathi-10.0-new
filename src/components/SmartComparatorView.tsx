import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  GitCompare,
  Headphones,
  HelpCircle,
  Info,
  Languages,
  Loader2,
  MessageSquareText,
  Printer,
  RotateCcw,
  Scale,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../api";
import type {
  BalancedFinalRecommendation,
  Category,
  ComparatorCriterionStatus,
  ComparisonAiAnalysis,
  Lang,
  SavedComparison,
  SchemeCompatibilityResult,
  SchemeComparisonResult,
  SchemeFilterOptions,
  User,
} from "../types";
import { exportComparisonToPdf } from "../utils/comparatorPdf";
import { getSchemeLinkLabel, isSafeExternalHref } from "../utils/urls";
import { CompareAiQaDrawer } from "./comparator/CompareAiQaDrawer";
import { CompareSelectorPanel } from "./comparator/CompareSelectorPanel";
import { CompatibilityCheckerPanel } from "./comparator/CompatibilityCheckerPanel";
import { DecisionJourneyBar, type JourneyStage } from "./comparator/DecisionJourneyBar";
import { HelpMeChooseWizard } from "./comparator/HelpMeChooseWizard";
import { ListenToComparisonPlayer } from "./comparator/ListenToComparisonPlayer";

interface SmartComparatorViewProps {
  user: User | null;
  lang: Lang;
  categories: Category[];
  filterOptions: SchemeFilterOptions | null;
  onRequireAuth: () => void;
  onNavigateProfile: () => void;
  onOpenChecklist: (slug: string) => void;
  initialCompareSlugs?: string[] | null;
  onClearInitialSlugs?: () => void;
}

const GUEST_STORAGE_KEY = "schemesaathi-guest-comparisons-v1";

function loadGuestComparisons(): SavedComparison[] {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

function saveGuestComparisons(items: SavedComparison[]) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(items.slice(0, 10)));
  } catch {
    // ignore quota errors
  }
}

const COPY: Record<
  Lang,
  {
    badge: string;
    tagline: string;
    heroTitle: string;
    heroDesc: string;
    startBtn: string;
    helpMeChooseBtn: string;
    card1Title: string;
    card1Desc: string;
    card2Title: string;
    card2Desc: string;
    card3Title: string;
    card3Desc: string;
    simpleToggle: string;
    simpleDesc: string;
    profileToggle: string;
    profileCta: string;
    savedTitle: string;
    biggestDiffsTitle: string;
    aiTitle: string;
    aiBtn: string;
    suitsTitle: string;
    finalTitle: string;
    saveBtn: string;
    pdfBtn: string;
    shareBtn: string;
    printBtn: string;
    askAiBtn: string;
    checkCompatBtn: string;
    checkingCompatBtn: string;
    listenBtn: string;
    listenBottomTitle: string;
    listenBottomDesc: string;
    changeBtn: string;
    resetBtn: string;
    checklistBtn: string;
    statusRequired: string;
    statusNotRequired: string;
    statusConditional: string;
    statusUnavailable: string;
  }
> = {
  en: {
    badge: "Smart Scheme Comparator",
    tagline: "Understand the Difference. Choose What Suits You.",
    heroTitle: "Not Sure Which Scheme Suits You? Compare Before You Apply!",
    heroDesc:
      "Different government schemes offer different benefits to different people. SchemeSaathi helps you understand their differences in simple language. Compare benefits, eligibility, required documents and application procedures so you can understand which scheme matches your needs.",
    startBtn: "Start Comparing Schemes",
    helpMeChooseBtn: "Not Sure Which Scheme to Choose? Let Us Help",
    card1Title: "Understand Benefits",
    card1Desc: "Find out what each scheme offers and what kind of assistance you can receive.",
    card2Title: "Compare Eligibility",
    card2Desc:
      "Understand who can apply, what conditions must be fulfilled and which scheme matches your situation.",
    card3Title: "Make an Informed Choice",
    card3Desc: "Discover which scheme suits your particular needs without confusion.",
    simpleToggle: "Explain Everything in Simple Language",
    simpleDesc: "Switches eligibility terms and AI guidance to plain everyday words.",
    profileToggle: "Personalize with my saved profile",
    profileCta: "Create My Profile for Personalized Comparison",
    savedTitle: "Saved Comparisons",
    biggestDiffsTitle: "The Biggest Differences Between These Schemes",
    aiTitle: "Neutral AI Comparative Analysis",
    aiBtn: "Generate AI Analysis",
    suitsTitle: "Which Scheme Suits Your Needs?",
    finalTitle: "Our AI's Final Understanding",
    saveBtn: "Save",
    pdfBtn: "Download PDF",
    shareBtn: "Share Link",
    printBtn: "Print",
    askAiBtn: "Ask AI About This Comparison",
    checkCompatBtn: "Check If I Can Apply for Both",
    checkingCompatBtn: "Checking Compatibility...",
    listenBtn: "Listen to Comparison",
    listenBottomTitle: "Prefer listening instead of reading?",
    listenBottomDesc:
      "Hear a calm, simple-language walkthrough of this comparison in English, Hindi, or Bengali.",
    changeBtn: "Change Schemes",
    resetBtn: "Reset",
    checklistBtn: "Generate Document Checklist",
    statusRequired: "Required",
    statusNotRequired: "Not required",
    statusConditional: "Conditional",
    statusUnavailable: "Information unavailable",
  },
  hi: {
    badge: "स्मार्ट योजना तुलनाकार",
    tagline: "अंतर समझें। जो आपके लिए सही हो, वही चुनें।",
    heroTitle: "समझ नहीं आ रहा कौन-सी योजना सही है? आवेदन से पहले तुलना करें!",
    heroDesc:
      "अलग-अलग सरकारी योजनाएँ अलग-अलग नागरिकों को अलग लाभ देती हैं। स्कीमसाथी सरल भाषा में उनके लाभ, पात्रता, आवश्यक दस्तावेज़ और आवेदन प्रक्रिया की तुलना करने में आपकी मदद करता है।",
    startBtn: "योजनाओं की तुलना शुरू करें",
    helpMeChooseBtn: "समझ नहीं आ रहा कौन-सी योजना चुनें? हम मदद करेंगे",
    card1Title: "लाभ समझें",
    card1Desc: "जानें कि प्रत्येक योजना क्या सहायता देती है और आपको क्या लाभ मिल सकता है।",
    card2Title: "पात्रता की तुलना करें",
    card2Desc: "समझें कौन आवेदन कर सकता है और कौन-सी शर्तें आपकी स्थिति से मेल खाती हैं।",
    card3Title: "सही निर्णय लें",
    card3Desc: "बिना किसी भ्रम के जानें कि आपकी ज़रूरत के हिसाब से कौन-सी योजना उपयुक्त है।",
    simpleToggle: "सब कुछ सरल भाषा में समझाएँ",
    simpleDesc: "पात्रता शर्तों और AI मार्गदर्शन को रोज़मर्रा की आसान भाषा में बदलता है।",
    profileToggle: "मेरी सहेजी गई प्रोफ़ाइल के साथ व्यक्तिगत तुलना करें",
    profileCta: "व्यक्तिगत तुलना के लिए मेरी प्रोफ़ाइल बनाएँ",
    savedTitle: "सहेजी गई तुलनाएँ",
    biggestDiffsTitle: "इन योजनाओं के बीच सबसे बड़े अंतर",
    aiTitle: "निष्पक्ष AI तुलनात्मक विश्लेषण",
    aiBtn: "AI विश्लेषण तैयार करें",
    suitsTitle: "आपकी ज़रूरत के अनुसार कौन-सी योजना उपयुक्त है?",
    finalTitle: "AI का अंतिम निष्कर्ष",
    saveBtn: "सहेजें",
    pdfBtn: "PDF डाउनलोड",
    shareBtn: "लिंक साझा करें",
    printBtn: "प्रिंट",
    askAiBtn: "इस तुलना के बारे में AI से पूछें",
    checkCompatBtn: "जाँचें कि क्या मैं दोनों के लिए आवेदन कर सकता/सकती हूँ",
    checkingCompatBtn: "अनुकूलता जाँची जा रही है...",
    listenBtn: "तुलना सुनें",
    listenBottomTitle: "पढ़ने के बजाय सुनना पसंद करेंगे?",
    listenBottomDesc:
      "इस पूरी तुलना को हिन्दी, बांग्ला या अंग्रेजी में सरल और स्पष्ट आवाज़ में सुनें।",
    changeBtn: "योजनाएँ बदलें",
    resetBtn: "रीसेट",
    checklistBtn: "दस्तावेज़ चेकलिस्ट बनाएँ",
    statusRequired: "आवश्यक",
    statusNotRequired: "आवश्यक नहीं",
    statusConditional: "शर्त आधारित",
    statusUnavailable: "जानकारी उपलब्ध नहीं",
  },
  bn: {
    badge: "স্মার্ট প্রকল্প তুলনাকারী",
    tagline: "পার্থক্য বুঝুন। আপনার উপযুক্তটি বেছে নিন।",
    heroTitle: "কোন প্রকল্প আপনার উপযুক্ত বুঝতে পারছেন না? আবেদনের আগে তুলনা করুন!",
    heroDesc:
      "বিভিন্ন সরকারি প্রকল্প বিভিন্ন মানুষের জন্য আলাদা সুবিধা দেয়। স্কিমসাথী সহজ ভাষায় সুবিধা, যোগ্যতা, প্রয়োজনীয় নথি ও আবেদন প্রক্রিয়ার তুলনা করতে সাহায্য করে।",
    startBtn: "প্রকল্পের তুলনা শুরু করুন",
    helpMeChooseBtn: "কোন প্রকল্প বেছে নেবেন বুঝতে পারছেন না? আমরা সাহায্য করব",
    card1Title: "সুবিধা বুঝুন",
    card1Desc: "জানুন প্রতিটি প্রকল্প কী সহায়তা দেয় এবং আপনি কী ধরনের লাভ পেতে পারেন।",
    card2Title: "যোগ্যতা তুলনা করুন",
    card2Desc: "বুঝুন কে আবেদন করতে পারেন এবং কোন শর্তগুলি আপনার অবস্থার সাথে মেলে।",
    card3Title: "সঠিক সিদ্ধান্ত নিন",
    card3Desc: "কোনো বিভ্রান্তি ছাড়াই জানুন আপনার প্রয়োজনের সাথে কোন প্রকল্পটি মানানসই।",
    simpleToggle: "সবকিছু সহজ ভাষায় বুঝিয়ে বলুন",
    simpleDesc: "যোগ্যতার শর্ত ও AI নির্দেশনা সহজ দৈনন্দিন ভাষায় দেখায়।",
    profileToggle: "আমার সংরক্ষিত প্রোফাইল দিয়ে ব্যক্তিগত তুলনা করুন",
    profileCta: "ব্যক্তিগত তুলনার জন্য প্রোফাইল তৈরি করুন",
    savedTitle: "সংরক্ষিত তুলনাসমূহ",
    biggestDiffsTitle: "এই প্রকল্পগুলির মধ্যে সবচেয়ে বড় পার্থক্য",
    aiTitle: "নিরপেক্ষ AI তুলনামূলক বিশ্লেষণ",
    aiBtn: "AI বিশ্লেষণ তৈরি করুন",
    suitsTitle: "আপনার প্রয়োজনের জন্য কোন প্রকল্পটি উপযুক্ত?",
    finalTitle: "AI-এর চূড়ান্ত পর্যবেক্ষণ",
    saveBtn: "সংরক্ষণ",
    pdfBtn: "PDF ডাউনলোড",
    shareBtn: "লিঙ্ক শেয়ার করুন",
    printBtn: "প্রিন্ট",
    askAiBtn: "এই তুলনা সম্পর্কে AI-কে জিজ্ঞাসা করুন",
    checkCompatBtn: "আমি কি উভয়ের জন্য আবেদন করতে পারি যাচাই করুন",
    checkingCompatBtn: "সামঞ্জস্য যাচাই করা হচ্ছে...",
    listenBtn: "তুলনা শুনুন",
    listenBottomTitle: "পড়ার বদলে শুনতে পছন্দ করেন?",
    listenBottomDesc:
      "এই পুরো তুলনাটি বাংলা, হিন্দি বা ইংরেজিতে সহজ ও স্পষ্ট ভাষায় শুনুন।",
    changeBtn: "প্রকল্প পরিবর্তন করুন",
    resetBtn: "রিসেট",
    checklistBtn: "ডকুমেন্ট চেকলিস্ট তৈরি করুন",
    statusRequired: "প্রয়োজনীয়",
    statusNotRequired: "প্রয়োজন নেই",
    statusConditional: "শর্তসাপেক্ষ",
    statusUnavailable: "তথ্য উপলব্ধ নয়",
  },
};

function StatusBadge({ status, lang }: { status: ComparatorCriterionStatus; lang: Lang }) {
  const c = COPY[lang] || COPY.en;
  if (status === "required") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8] dark:text-blue-300">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {c.statusRequired}
      </span>
    );
  }
  if (status === "not_required") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-[#047857] dark:text-emerald-300">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {c.statusNotRequired}
      </span>
    );
  }
  if (status === "conditional") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {c.statusConditional}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
      <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {c.statusUnavailable}
    </span>
  );
}

export function SmartComparatorView({
  user,
  lang,
  categories,
  filterOptions,
  onRequireAuth,
  onNavigateProfile,
  onOpenChecklist,
  initialCompareSlugs,
  onClearInitialSlugs,
}: SmartComparatorViewProps) {
  const c = COPY[lang] || COPY.en;

  const [mode, setMode] = useState<"intro" | "guided" | "select" | "compare">("intro");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [selectionWarning, setSelectionWarning] = useState("");
  const [simpleLanguage, setSimpleLanguage] = useState(false);
  const [useProfile, setUseProfile] = useState(false);

  const [comparison, setComparison] = useState<SchemeComparisonResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState("");

  const [aiAnalysis, setAiAnalysis] = useState<ComparisonAiAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [qaOpen, setQaOpen] = useState(false);
  const [qaInitialQuestion, setQaInitialQuestion] = useState<string | null>(null);

  const [compatibility, setCompatibility] = useState<SchemeCompatibilityResult | null>(null);
  const [compatPanelOpen, setCompatPanelOpen] = useState(false);
  const [compatLoading, setCompatLoading] = useState(false);
  const [compatError, setCompatError] = useState("");
  const [balancedRecommendation, setBalancedRecommendation] =
    useState<BalancedFinalRecommendation | null>(null);
  const [listenOpen, setListenOpen] = useState(false);
  const [listenAutoPlaySignal, setListenAutoPlaySignal] = useState(0);

  const [savedList, setSavedList] = useState<SavedComparison[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string>("");

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
    return {
      A: !isMobile,
      B: !isMobile,
      C: !isMobile,
      D: !isMobile,
      E: !isMobile,
      F: !isMobile,
      G: !isMobile,
      H: !isMobile,
      I: true,
    };
  });

  const allSectionsExpanded = ["A", "B", "C", "D", "E", "F", "G", "H", "I"].every((k) => expanded[k]);
  const toggleAllSections = () => {
    const nextVal = !allSectionsExpanded;
    setExpanded({ A: nextVal, B: nextVal, C: nextVal, D: nextVal, E: nextVal, F: nextVal, G: nextVal, H: nextVal, I: nextVal });
  };
  const jumpToSection = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: true }));
    window.requestAnimationFrame(() => {
      document.getElementById(`compare-section-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? "" : prev)), 3200);
  }, []);

  // Load saved comparisons (account DB if signed in, localStorage if guest)
  useEffect(() => {
    if (user) {
      apiFetch<{ comparisons: SavedComparison[] }>("/api/comparator/saved")
        .then((res) => setSavedList(res.comparisons || []))
        .catch(() => setSavedList([]));
    } else {
      setSavedList(loadGuestComparisons());
      setUseProfile(false);
    }
  }, [user]);

  const runCompare = useCallback(
    async (slugsToCompare: string[], profileFlag: boolean) => {
      const unique = Array.from(new Set(slugsToCompare.filter(Boolean))).slice(0, 3);
      if (unique.length < 2) {
        setSelectionWarning("Please select at least 2 different schemes to compare.");
        return;
      }
      setSelectionWarning("");
      setComparing(true);
      setCompareError("");
      setAiAnalysis(null);
      setAiError("");
      setCompatibility(null);
      setCompatPanelOpen(false);
      setBalancedRecommendation(null);
      setCompatError("");
      setListenOpen(false);
      try {
        const res = await apiFetch<{
          comparison: SchemeComparisonResult;
          compatibility?: SchemeCompatibilityResult;
          balanced_recommendation?: BalancedFinalRecommendation;
        }>("/api/comparator/compare", {
          method: "POST",
          body: JSON.stringify({
            slugs: unique,
            use_profile: profileFlag && Boolean(user),
            lang,
          }),
        });
        setComparison(res.comparison);
        if (res.compatibility) setCompatibility(res.compatibility);
        if (res.balanced_recommendation) {
          setBalancedRecommendation(res.balanced_recommendation);
        }
        setSelectedSlugs(unique);
        setMode("compare");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {
        setCompareError(
          err instanceof Error ? err.message : "Could not generate scheme comparison."
        );
      } finally {
        setComparing(false);
      }
    },
    [lang, user]
  );

  // Auto-load shared link ?view=comparator&compare=slug1,slug2
  useEffect(() => {
    if (initialCompareSlugs && initialCompareSlugs.length >= 2) {
      void runCompare(initialCompareSlugs, false);
      onClearInitialSlugs?.();
    }
  }, [initialCompareSlugs, onClearInitialSlugs, runCompare]);

  // Refresh comparison when language or profile toggle changes in compare mode
  const handleToggleProfile = async (next: boolean) => {
    if (next && !user) {
      onRequireAuth();
      return;
    }
    setUseProfile(next);
    if (mode === "compare" && selectedSlugs.length >= 2) {
      await runCompare(selectedSlugs, next);
    }
  };

  useEffect(() => {
    if (mode === "compare" && selectedSlugs.length >= 2 && comparison) {
      void runCompare(selectedSlugs, useProfile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const handleToggleSlug = (scheme: { slug: string; title: string }) => {
    setSelectionWarning("");
    setSelectedSlugs((prev) => {
      if (prev.includes(scheme.slug)) {
        return prev.filter((s) => s !== scheme.slug);
      }
      if (prev.length >= 3) {
        setSelectionWarning("You can compare up to 3 schemes at a time.");
        return prev;
      }
      return [...prev, scheme.slug];
    });
  };

  const handleGenerateAi = async () => {
    if (!comparison || aiLoading) return;
    setAiLoading(true);
    setAiError("");
    try {
      const res = await apiFetch<{ analysis: ComparisonAiAnalysis }>("/api/comparator/ai-analysis", {
        method: "POST",
        body: JSON.stringify({
          slugs: comparison.columns.map((col) => col.slug),
          lang,
          simple_language: simpleLanguage,
          use_profile: useProfile && Boolean(user),
        }),
      });
      setAiAnalysis(res.analysis);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : "AI comparative analysis is currently unavailable."
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleCheckCompatibility = async () => {
    if (!comparison || compatLoading) return;
    setCompatPanelOpen(true);
    setCompatLoading(true);
    setCompatError("");
    try {
      const res = await apiFetch<{ compatibility: SchemeCompatibilityResult }>(
        "/api/comparator/compatibility",
        {
          method: "POST",
          body: JSON.stringify({
            slugs: comparison.columns.map((col) => col.slug),
            use_profile: useProfile && Boolean(user),
            lang,
          }),
        }
      );
      setCompatibility(res.compatibility);
      setTimeout(() => {
        document.getElementById("compatibility-checker-panel")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 60);
    } catch (err) {
      setCompatError(
        err instanceof Error
          ? err.message
          : "Could not check compatibility right now."
      );
    } finally {
      setCompatLoading(false);
    }
  };

  const handleCompareConditionsFromCompat = () => {
    setExpanded((prev) => ({ ...prev, D: true }));
    setTimeout(() => {
      document.getElementById("compare-section-D")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  };

  const handleAskAiAboutCompatibility = () => {
    if (!comparison) return;
    const names = comparison.columns.map((col) => col.short_label).join(" and ");
    const question =
      lang === "hi"
        ? `क्या मैं ${names} दोनों के लिए एक साथ आवेदन कर सकता/सकती हूँ या दोनों का लाभ एक साथ ले सकता/सकती हूँ? आधिकारिक नियमों और शर्तों के आधार पर सरल भाषा में समझाएँ।`
        : lang === "bn"
          ? `আমি কি ${names} উভয়ের জন্য একসাথে আবেদন করতে পারি বা উভয় সুবিধা একসাথে পেতে পারি? সরকারি নিয়ম ও শর্তের ভিত্তিতে সহজ ভাষায় বুঝিয়ে বলুন।`
          : `Can I apply for both ${names} or receive their benefits at the same time? Explain clearly based on their official rules, exclusions, and conditions.`;
    setQaInitialQuestion(question);
    setQaOpen(true);
  };

  const handleOpenListen = () => {
    setListenOpen(true);
    setListenAutoPlaySignal((n) => n + 1);
    setTimeout(() => {
      document.getElementById("listen-to-comparison-panel")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  };

  const handleSaveComparison = async () => {
    if (!comparison || saving) return;
    setSaving(true);
    try {
      const slugs = comparison.columns.map((col) => col.slug);
      const titles = comparison.columns.map((col) => col.title);
      if (user) {
        const res = await apiFetch<{ saved: SavedComparison; comparisons: SavedComparison[] }>(
          "/api/comparator/saved",
          {
            method: "POST",
            body: JSON.stringify({ slugs, titles }),
          }
        );
        setSavedList(res.comparisons || []);
      } else {
        const entry: SavedComparison = {
          id: `guest-${Date.now()}`,
          slugs,
          titles,
          created_at: new Date().toISOString(),
        };
        const updated = [entry, ...savedList.filter((i) => i.slugs.join(",") !== slugs.join(","))].slice(
          0,
          10
        );
        saveGuestComparisons(updated);
        setSavedList(updated);
      }
      showToast("Comparison saved so you can revisit it anytime.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save comparison.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    if (user) {
      try {
        await apiFetch(`/api/comparator/saved/${encodeURIComponent(id)}`, { method: "DELETE" });
        setSavedList((prev) => prev.filter((item) => item.id !== id));
      } catch {
        // ignore
      }
    } else {
      const next = savedList.filter((item) => item.id !== id);
      saveGuestComparisons(next);
      setSavedList(next);
    }
  };

  const handleShareLink = async () => {
    if (!comparison) return;
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("view", "comparator");
    url.searchParams.set("compare", comparison.columns.map((col) => col.slug).join(","));
    try {
      await navigator.clipboard.writeText(url.toString());
      showToast("Safe comparison link copied! No personal profile data is included.");
    } catch {
      showToast(url.toString());
    }
  };

  const handleReset = () => {
    setSelectedSlugs([]);
    setComparison(null);
    setAiAnalysis(null);
    setAiError("");
    setCompatibility(null);
    setCompatPanelOpen(false);
    setBalancedRecommendation(null);
    setCompatError("");
    setListenOpen(false);
    setCompareError("");
    setSelectionWarning("");
    setMode("select");
  };

  const handleJourneyStage = (stage: JourneyStage) => {
    if (stage === "discover") {
      setMode("guided");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (!comparison) return;
    if (stage === "compare") {
      setMode("compare");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (stage === "compatibility") {
      setMode("compare");
      if (compatibility) {
        setCompatPanelOpen(true);
        setTimeout(() => {
          document.getElementById("compatibility-checker-panel")?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 60);
      } else {
        void handleCheckCompatibility();
      }
    } else if (stage === "listen") {
      setMode("compare");
      handleOpenListen();
    } else if (stage === "checklist") {
      setMode("compare");
      setTimeout(() => {
        document.getElementById("decision-next-steps")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 60);
    }
  };

  const toggleSection = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const gridColsClass =
    comparison?.columns.length === 3
      ? "grid-cols-1 md:grid-cols-3"
      : "grid-cols-1 md:grid-cols-2";

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 print-container">
      {/* Toast banner */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-emerald-500/30 bg-[#102A43] px-4 py-3 text-xs font-semibold text-white shadow-xl no-print"
        >
          {toast}
        </div>
      )}

      {/* Unified Guided Decision Journey Bar */}
      {mode !== "intro" && (
        <DecisionJourneyBar
          lang={lang}
          mode={mode}
          hasComparison={Boolean(comparison)}
          compatibilityChecked={Boolean(compatPanelOpen && compatibility)}
          listenOpen={listenOpen}
          onSelectStage={handleJourneyStage}
        />
      )}

      {/* Hero Intro Section */}
      {mode === "intro" && (
        <section className="space-y-8">
          <div className="overflow-hidden rounded-3xl border border-hairline bg-surface shadow-sm">
            <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
              <div className="space-y-5 lg:col-span-7">
                <span className="inline-flex items-center gap-2 rounded-lg border border-[#2563EB]/25 bg-blue-500/10 px-3 py-1 text-xs font-bold text-[#2563EB] dark:text-blue-300">
                  <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                  {c.badge}
                </span>
                <div className="space-y-2">
                  <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#102A43] dark:text-white sm:text-4xl">
                    {c.heroTitle}
                  </h1>
                  <p className="text-sm font-semibold text-[#059669] dark:text-emerald-400">
                    {c.tagline}
                  </p>
                </div>
                <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
                  {c.heroDesc}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setMode("guided")}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#059669] px-6 py-3 text-sm font-bold text-white shadow-md transition-colors hover:bg-emerald-700 cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                    {c.helpMeChooseBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("select")}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3 text-sm font-bold text-white shadow-md transition-colors hover:bg-blue-700 cursor-pointer"
                  >
                    <GitCompare className="h-4 w-4" aria-hidden="true" />
                    {c.startBtn}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {!user && (
                    <button
                      type="button"
                      onClick={onRequireAuth}
                      className="inline-flex items-center gap-2 rounded-xl border border-hairline bg-surface-muted px-4 py-3 text-sm font-semibold text-ink hover:border-[#2563EB]/40 cursor-pointer"
                    >
                      <UserCheck className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                      {c.profileCta}
                    </button>
                  )}
                </div>
              </div>

              {/* Friendly SVG Side-by-Side Comparison Illustration */}
              <div className="flex items-center justify-center lg:col-span-5" aria-hidden="true">
                <div className="w-full max-w-md rounded-2xl border border-hairline bg-[#F8FAFC] p-5 dark:bg-slate-900/60">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-1 rounded-xl border border-blue-200 bg-white p-3.5 shadow-xs dark:border-blue-500/30 dark:bg-slate-800">
                      <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-lg bg-[#2563EB]/10 text-[#2563EB] font-bold text-xs">
                        A
                      </div>
                      <div className="h-2.5 w-4/5 rounded bg-[#102A43]/80 dark:bg-slate-200" />
                      <div className="mt-2 h-2 w-full rounded bg-slate-200 dark:bg-slate-600" />
                      <div className="mt-1.5 h-2 w-3/4 rounded bg-slate-200 dark:bg-slate-600" />
                      <div className="mt-3 flex items-center gap-1.5 text-[10px] font-bold text-[#059669]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Benefit
                      </div>
                    </div>

                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F59E0B] text-[#102A43] shadow-sm font-black text-xs">
                      VS
                    </div>

                    <div className="flex-1 rounded-xl border border-emerald-200 bg-white p-3.5 shadow-xs dark:border-emerald-500/30 dark:bg-slate-800">
                      <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-lg bg-[#059669]/10 text-[#059669] font-bold text-xs">
                        B
                      </div>
                      <div className="h-2.5 w-4/5 rounded bg-[#102A43]/80 dark:bg-slate-200" />
                      <div className="mt-2 h-2 w-full rounded bg-slate-200 dark:bg-slate-600" />
                      <div className="mt-1.5 h-2 w-2/3 rounded bg-slate-200 dark:bg-slate-600" />
                      <div className="mt-3 flex items-center gap-1.5 text-[10px] font-bold text-[#2563EB]">
                        <FileCheck2 className="h-3.5 w-3.5" /> Docs
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-[#102A43] px-3 py-2 text-[11px] font-semibold text-white">
                    <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                    2,063 verified schemes · Neutral guidance
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Intro Cards */}
          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                num: "01",
                title: c.card1Title,
                desc: c.card1Desc,
                icon: FileText,
                accent: "text-[#2563EB] bg-blue-500/10",
              },
              {
                num: "02",
                title: c.card2Title,
                desc: c.card2Desc,
                icon: Users,
                accent: "text-[#F59E0B] bg-amber-500/10",
              },
              {
                num: "03",
                title: c.card3Title,
                desc: c.card3Desc,
                icon: Scale,
                accent: "text-[#059669] bg-emerald-500/10",
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.num}
                  className="rounded-2xl border border-hairline bg-surface p-6 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.accent}`}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-extrabold tracking-widest text-ink-muted">
                      {card.num}
                    </span>
                  </div>
                  <h2 className="mt-4 font-display text-lg font-bold text-[#102A43] dark:text-white">
                    {card.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Help Me Choose Guided Questionnaire Mode */}
      {mode === "guided" && (
        <HelpMeChooseWizard
          lang={lang}
          selectedSlugs={selectedSlugs}
          onToggleCompareSlug={(slug, title) => handleToggleSlug({ slug, title })}
          onCompareSelected={() => void runCompare(selectedSlugs, useProfile)}
          onBackToIntro={() => setMode("intro")}
        />
      )}

      {/* Saved Comparisons Strip */}
      {savedList.length > 0 && mode !== "compare" && mode !== "guided" && (
        <section className="space-y-3 rounded-2xl border border-hairline bg-surface p-5 shadow-xs no-print">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#102A43] dark:text-white">
            <Bookmark className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
            {c.savedTitle} ({savedList.length})
          </h2>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {savedList.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-hairline bg-surface-muted/60 px-3.5 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => void runCompare(item.slugs, useProfile)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="truncate text-xs font-bold text-[#102A43] dark:text-white">
                    {item.titles.join(" vs ")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    {new Date(item.created_at).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSaved(item.id)}
                  aria-label="Delete saved comparison"
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Scheme Selection Mode */}
      {mode === "select" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#102A43] dark:text-white">
                {c.badge}
              </h1>
              <p className="text-sm text-ink-secondary">{c.tagline}</p>
            </div>
            {comparison && (
              <button
                type="button"
                onClick={() => setMode("compare")}
                className="rounded-xl border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
              >
                Back to Current Comparison
              </button>
            )}
          </div>

          {compareError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{compareError}</span>
            </div>
          )}

          <CompareSelectorPanel
            lang={lang}
            user={user}
            categories={categories}
            filterOptions={filterOptions}
            selectedSlugs={selectedSlugs}
            onToggleSlug={handleToggleSlug}
            onClearSelection={() => setSelectedSlugs([])}
            onCompare={() => void runCompare(selectedSlugs, useProfile)}
            onRequireAuth={onRequireAuth}
            comparing={comparing}
            selectionWarning={selectionWarning}
          />
        </div>
      )}

      {/* Full Comparison View */}
      {mode === "compare" && comparison && (
        <div className="space-y-6">
          {/* Header & Toolbar */}
          <div className="space-y-4 rounded-2xl border border-hairline bg-surface p-5 shadow-xs">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#2563EB] dark:text-blue-400">
                  <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                  {c.badge} · {comparison.columns.length} Schemes
                </span>
                <h1 className="mt-1 font-display text-2xl font-extrabold text-[#102A43] dark:text-white">
                  {comparison.columns.map((col) => col.short_label).join(" vs ")}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => void handleSaveComparison()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-semibold text-ink hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <Bookmark className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                  {c.saveBtn}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportComparisonToPdf({
                      comparison,
                      compatibility,
                      balancedRecommendation,
                      aiAnalysis,
                      simpleLanguage,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-semibold text-ink hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                  {c.pdfBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareLink()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-semibold text-ink hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
                  {c.shareBtn}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-semibold text-ink hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  {c.printBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("select")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-semibold text-ink hover:border-[#2563EB]/40 cursor-pointer"
                >
                  <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                  {c.changeBtn}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-semibold text-ink-secondary hover:text-red-600 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {c.resetBtn}
                </button>
              </div>
            </div>

            {/* Accessibility & Personalization Toggles */}
            <div className="flex flex-col gap-3 border-t border-hairline pt-4 md:flex-row md:items-center md:justify-between no-print">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2.5 rounded-xl border border-hairline bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simpleLanguage}
                    onChange={(e) => setSimpleLanguage(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#2563EB]"
                  />
                  <Languages className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  <span>{c.simpleToggle}</span>
                </label>

                <label className="inline-flex items-center gap-2.5 rounded-xl border border-hairline bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useProfile}
                    onChange={(e) => void handleToggleProfile(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#059669]"
                  />
                  <UserCheck className="h-4 w-4 text-[#059669]" aria-hidden="true" />
                  <span>{c.profileToggle}</span>
                </label>

                {!user && (
                  <button
                    type="button"
                    onClick={onNavigateProfile}
                    className="text-xs font-semibold text-[#2563EB] underline underline-offset-2 hover:text-blue-700 cursor-pointer"
                  >
                    {c.profileCta}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenListen}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <Headphones className="h-4 w-4" aria-hidden="true" />
                  {c.listenBtn}
                </button>

                <button
                  type="button"
                  onClick={() => void handleCheckCompatibility()}
                  disabled={compatLoading}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {compatLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  )}
                  {compatLoading ? c.checkingCompatBtn : c.checkCompatBtn}
                </button>

                <button
                  type="button"
                  onClick={() => setQaOpen(true)}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#102A43] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700 cursor-pointer"
                >
                  <MessageSquareText className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                  {c.askAiBtn}
                </button>
              </div>
            </div>

            {simpleLanguage && (
              <p className="flex items-center gap-2 rounded-xl border border-blue-500/20 bg-blue-500/5 px-3.5 py-2 text-xs text-ink-secondary">
                <Info className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                {c.simpleDesc}
              </p>
            )}

            {comparison.profile_used && Object.keys(comparison.profile_summary).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2 text-xs text-ink-secondary">
                <span className="font-bold text-[#059669] dark:text-emerald-400">
                  Profile context active:
                </span>
                {Object.entries(comparison.profile_summary).map(([k, v]) => (
                  <span key={k} className="rounded bg-surface px-2 py-0.5 text-[11px] font-medium border border-hairline">
                    {k}: {v}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Listen to Comparison — AI Voice Assistant */}
          {listenOpen && (
            <ListenToComparisonPlayer
              slugs={comparison.columns.map((col) => col.slug)}
              defaultLang={lang}
              autoPlaySignal={listenAutoPlaySignal}
              onClose={() => setListenOpen(false)}
            />
          )}

          {/* Can I Apply for Both? Compatibility Checker */}
          <div id="compatibility-checker-panel" className="scroll-mt-24 space-y-3">
            {compatError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{compatError}</span>
              </div>
            )}
            {compatPanelOpen && compatibility && (
              <CompatibilityCheckerPanel
                result={compatibility}
                lang={lang}
                onCompareConditions={handleCompareConditionsFromCompat}
                onAskAiCompatibility={handleAskAiAboutCompatibility}
                onClose={() => setCompatPanelOpen(false)}
              />
            )}
          </div>

          {/* Compact accessible section jump bar (especially helpful on mobile) */}
          <nav
            aria-label={lang === "hi" ? "तुलना अनुभाग" : lang === "bn" ? "তুলনার বিভাগ" : "Comparison sections"}
            className="no-print -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1"
          >
            {(
              [
                { id: "I", en: "Key Diffs", hi: "मुख्य अंतर", bn: "মূল পার্থক্য" },
                { id: "C", en: "Benefits", hi: "लाभ", bn: "সুবিধা" },
                { id: "D", en: "Eligibility", hi: "पात्रता", bn: "যোগ্যতা" },
                { id: "E", en: "Documents", hi: "दस्तावेज़", bn: "নথি" },
                { id: "F", en: "Apply", hi: "आवेदन", bn: "আবেদন" },
                { id: "H", en: "Rules", hi: "शर्तें", bn: "শর্ত" },
              ] as const
            ).map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => jumpToSection(sec.id)}
                className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  expanded[sec.id]
                    ? "border-[#2563EB]/40 bg-[#2563EB]/10 text-[#2563EB] dark:text-blue-300"
                    : "border-hairline bg-surface text-ink-secondary hover:border-[#2563EB]/40 hover:text-ink"
                }`}
              >
                {lang === "hi" ? sec.hi : lang === "bn" ? sec.bn : sec.en}
              </button>
            ))}
            <button
              type="button"
              onClick={toggleAllSections}
              className="ml-auto min-h-[40px] shrink-0 whitespace-nowrap rounded-lg border border-hairline bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink hover:border-hairline-strong cursor-pointer"
            >
              {allSectionsExpanded
                ? lang === "hi" ? "सभी समेटें" : lang === "bn" ? "সব সংকুচিত করুন" : "Collapse all"
                : lang === "hi" ? "सभी खोलें" : lang === "bn" ? "সব দেখুন" : "Expand all"}
            </button>
          </nav>

          {/* Quick Summary Side-by-Side Table */}
          <section className="rounded-2xl border border-hairline bg-surface p-3.5 shadow-xs sm:p-5">
            <h2 className="mb-3 font-display text-lg font-bold text-[#102A43] dark:text-white sm:mb-4">
              {lang === "hi" ? "त्वरित सारांश" : lang === "bn" ? "দ্রুত সারসংক্ষেপ" : "Quick Summary"}
            </h2>
            <div className={`grid gap-4 ${gridColsClass}`}>
              {comparison.columns.map((col, idx) => {
                const headerAccent =
                  idx === 0
                    ? "border-t-4 border-t-[#2563EB]"
                    : idx === 1
                      ? "border-t-4 border-t-[#059669]"
                      : "border-t-4 border-t-[#F59E0B]";
                return (
                  <div
                    key={col.slug}
                    className={`flex flex-col justify-between rounded-2xl border border-hairline bg-surface-muted/40 p-4 ${headerAccent}`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
                          {col.short_label}
                        </span>
                        <span className="rounded-md bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-secondary border border-hairline">
                          {col.is_state_scheme ? `State · ${col.state}` : "Central Scheme"}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold leading-snug text-[#102A43] dark:text-white">
                        {col.title}
                      </h3>
                      <p className="text-xs text-ink-muted">{col.ministry}</p>
                      <div className="rounded-xl border border-hairline bg-surface p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                          Key Benefit
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[#059669] dark:text-emerald-400">
                          {col.benefit_amount || col.benefit_summary.slice(0, 120)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-ink-secondary">
                        <span className="rounded bg-surface px-2 py-0.5 border border-hairline">
                          {col.document_count} docs listed
                        </span>
                        <span className="rounded bg-surface px-2 py-0.5 border border-hairline">
                          {col.application.mode_label}
                        </span>
                      </div>
                      {col.suitability && (
                        <div className="rounded-xl border border-hairline bg-surface p-2.5 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              col.suitability.status === "eligible"
                                ? "text-[#059669]"
                                : col.suitability.status === "ineligible"
                                  ? "text-red-600 dark:text-red-400"
                                  : "text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {col.suitability.status === "eligible" ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : col.suitability.status === "ineligible" ? (
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {col.suitability.status === "eligible"
                              ? "Profile Match: Likely Eligible"
                              : col.suitability.status === "ineligible"
                                ? "Profile Match: May Not Qualify"
                                : "Profile Match: Needs Confirmation"}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 no-print">
                      <button
                        type="button"
                        onClick={() => onOpenChecklist(col.slug)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {lang === "hi" ? "चेकलिस्ट" : lang === "bn" ? "চেকলিস্ট" : "Checklist"}
                      </button>
                      {isSafeExternalHref(col.apply_url || col.source_url) && (
                        <a
                          href={col.apply_url || col.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-[#2563EB]/40"
                        >
                          {getSchemeLinkLabel(col.apply_url || col.source_url, lang)}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section I: Biggest Differences Highlight */}
          <CollapsibleSection
            id="I"
            title={`I. ${c.biggestDiffsTitle}`}
            open={expanded.I}
            onToggle={() => toggleSection("I")}
            accent="border-l-4 border-l-[#F59E0B]"
          >
            <div className="grid gap-3 md:grid-cols-2">
              {comparison.biggest_differences.map((diff) => (
                <div
                  key={diff.id}
                  className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5"
                >
                  <p className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                    {diff.label}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-ink">{diff.summary}</p>
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Section A: Basic Information */}
          <CollapsibleSection
            id="A"
            title={lang === "hi" ? "A. बुनियादी जानकारी" : lang === "bn" ? "A. মৌলিক তথ্য" : "A. Basic Information"}
            open={expanded.A}
            onToggle={() => toggleSection("A")}
          >
            <div className={`grid gap-4 ${gridColsClass}`}>
              {comparison.columns.map((col) => (
                <div key={col.slug} className="space-y-2 rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs">
                  <p className="font-bold text-[#102A43] dark:text-white">{col.short_label}: {col.title}</p>
                  <InfoRow label="Ministry / Dept" value={col.ministry} />
                  <InfoRow
                    label="Government Type"
                    value={col.is_state_scheme ? `State Scheme (${col.state})` : "Central Government"}
                  />
                  <InfoRow label="Category" value={col.category.replace(/_/g, " ")} />
                  <InfoRow label="Coverage" value={col.geographic_coverage} />
                  <InfoRow label="Target Group" value={col.target_beneficiaries || "All eligible citizens"} />
                  <InfoRow
                    label="Launch Year"
                    value={col.launch_year || "Information unavailable in official summary"}
                  />
                  <InfoRow label="Record Checked" value={col.checked_at || "Official database"} />
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Section B: Main Purpose & Core Motive */}
          <CollapsibleSection
            id="B"
            title={lang === "hi" ? "B. मुख्य उद्देश्य" : lang === "bn" ? "B. মূল উদ্দেশ্য" : "B. Main Purpose & Core Motive"}
            open={expanded.B}
            onToggle={() => toggleSection("B")}
          >
            <div className={`grid gap-4 ${gridColsClass}`}>
              {comparison.columns.map((col) => (
                <div key={col.slug} className="space-y-2.5 rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs">
                  <p className="font-bold text-[#102A43] dark:text-white">{col.short_label}: {col.title}</p>
                  <InfoRow label="Why it was introduced" value={col.purpose.why_introduced} />
                  <InfoRow label="Problem it solves" value={col.purpose.problem_solved} />
                  <InfoRow label="Primary beneficiary" value={col.purpose.primary_beneficiary} />
                  <InfoRow label="Main objective" value={col.purpose.objective} />
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Section C: Benefits Comparison */}
          <CollapsibleSection
            id="C"
            title={lang === "hi" ? "C. लाभ तुलना" : lang === "bn" ? "C. সুবিধার তুলনা" : "C. Benefits Comparison"}
            open={expanded.C}
            onToggle={() => toggleSection("C")}
          >
            <div className={`grid gap-4 ${gridColsClass}`}>
              {comparison.columns.map((col) => (
                <div key={col.slug} className="space-y-2.5 rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs">
                  <p className="font-bold text-[#102A43] dark:text-white">{col.short_label}: {col.title}</p>
                  <div className="rounded-lg bg-emerald-500/10 p-3 border border-emerald-500/20">
                    <p className="text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300">
                      Headline Benefit
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#059669] dark:text-emerald-400">
                      {col.benefit_amount || "Check details below"}
                    </p>
                  </div>
                  <p className="leading-relaxed text-ink-secondary">{col.benefit_summary}</p>
                  {col.benefit_flags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {col.benefit_flags.map((flag) => (
                        <span
                          key={flag}
                          className="rounded-md border border-[#2563EB]/25 bg-blue-500/5 px-2 py-0.5 text-[11px] font-semibold text-[#2563EB] dark:text-blue-300"
                        >
                          {flag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Section D: Eligibility Comparison Matrix */}
          <CollapsibleSection
            id="D"
            title={lang === "hi" ? "D. पात्रता तुलना" : lang === "bn" ? "D. যোগ্যতার তুলনা" : "D. Eligibility Comparison"}
            open={expanded.D}
            onToggle={() => toggleSection("D")}
          >
            <div className="overflow-x-auto rounded-xl border border-hairline">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead className="bg-surface-muted">
                  <tr>
                    <th className="w-44 border-b border-hairline px-3.5 py-3 font-bold text-[#102A43] dark:text-white">
                      Criterion
                    </th>
                    {comparison.columns.map((col) => (
                      <th
                        key={col.slug}
                        className="border-b border-hairline px-3.5 py-3 font-bold text-[#102A43] dark:text-white"
                      >
                        {col.short_label}
                        <span className="mt-0.5 block text-[11px] font-normal text-ink-muted line-clamp-1">
                          {col.title}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.eligibility_matrix.map((row) => (
                    <tr
                      key={row.key}
                      className={row.differs ? "bg-amber-500/5" : "bg-surface"}
                    >
                      <td className="border-b border-hairline px-3.5 py-3 align-top font-semibold text-ink">
                        <div className="flex items-start gap-1.5">
                          <span>{simpleLanguage ? row.simple_label : row.label}</span>
                          {row.differs && (
                            <span
                              title="Differs across compared schemes"
                              className="mt-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200"
                            >
                              Differs
                            </span>
                          )}
                        </div>
                      </td>
                      {row.cells.map((cell, ci) => (
                        <td
                          key={ci}
                          className="border-b border-hairline px-3.5 py-3 align-top text-ink-secondary"
                        >
                          <div className="space-y-1.5">
                            <StatusBadge status={cell.status} lang={lang} />
                            <p className="leading-relaxed">
                              {simpleLanguage ? cell.simple_detail : cell.detail}
                            </p>
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CollapsibleSection>

          {/* Section E: Required Documents Comparison */}
          <CollapsibleSection
            id="E"
            title={lang === "hi" ? "E. आवश्यक दस्तावेज़ों की तुलना" : lang === "bn" ? "E. প্রয়োজনীয় নথির তুলনা" : "E. Required Documents Comparison"}
            open={expanded.E}
            onToggle={() => toggleSection("E")}
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                  Common to all: {comparison.documents_comparison.common_all.length}
                </span>
                <span className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 font-semibold text-[#1D4ED8] dark:text-blue-300">
                  Shared by some: {comparison.documents_comparison.partial_shared.length}
                </span>
                <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 font-semibold text-amber-800 dark:text-amber-300">
                  Conditional: {comparison.documents_comparison.conditional_count}
                </span>
                <span className="rounded-lg border border-hairline bg-surface-muted px-3 py-1.5 font-semibold text-ink-secondary">
                  Needs verification: {comparison.documents_comparison.needs_verification_count}
                </span>
              </div>

              {comparison.documents_comparison.common_all.length > 0 && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    Common Documents Needed for All Selected Schemes
                  </p>
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {comparison.documents_comparison.common_all.map((g) => (
                      <div
                        key={g.canonical_key}
                        className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs"
                      >
                        <p className="font-semibold text-ink">{g.display_name}</p>
                        {g.has_different_conditions && (
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            {g.warning || "Different validity or format conditions may apply."}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {comparison.documents_comparison.partial_shared.length > 0 && (
                <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-4">
                  <p className="text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
                    Documents Shared by Some Schemes
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-ink-secondary">
                    {comparison.documents_comparison.partial_shared.map((g) => (
                      <li key={g.canonical_key}>
                        <strong className="text-ink">{g.display_name}:</strong>{" "}
                        {g.entries.map((e) => e.scheme_title).join(", ")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className={`grid gap-4 ${gridColsClass}`}>
                {comparison.documents_comparison.unique_by_scheme.map((u) => (
                  <div
                    key={u.scheme_slug}
                    className="flex flex-col justify-between rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#102A43] dark:text-white">
                        Unique to {u.short_label}
                      </p>
                      <p className="text-[11px] text-ink-muted line-clamp-1">{u.title}</p>
                      {u.documents.length === 0 ? (
                        <p className="mt-2 text-ink-muted italic">
                          No additional unique documents detected.
                        </p>
                      ) : (
                        <ul className="mt-2.5 space-y-1.5">
                          {u.documents.map((d) => (
                            <li key={d.id} className="flex items-start gap-2 text-ink-secondary">
                              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" aria-hidden="true" />
                              <span>
                                {d.name}{" "}
                                <span className="text-[10px] font-semibold uppercase text-ink-muted">
                                  ({d.requirement_level.replace(/_/g, " ")})
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenChecklist(u.scheme_slug)}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer no-print"
                    >
                      <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {c.checklistBtn}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </CollapsibleSection>

          {/* Section F: Application Process */}
          <CollapsibleSection
            id="F"
            title={lang === "hi" ? "F. आवेदन प्रक्रिया" : lang === "bn" ? "F. আবেদন প্রক্রিয়া" : "F. Application Process"}
            open={expanded.F}
            onToggle={() => toggleSection("F")}
          >
            <div className={`grid gap-4 ${gridColsClass}`}>
              {comparison.columns.map((col) => (
                <div key={col.slug} className="space-y-3 rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-[#102A43] dark:text-white">{col.short_label}</p>
                    <span className="rounded-md border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8] dark:text-blue-300">
                      {col.application.mode_label}
                    </span>
                  </div>
                  <ol className="space-y-2">
                    {col.application.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-2 text-ink-secondary">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#102A43] text-[10px] font-bold text-white dark:bg-[#2563EB]">
                          {i + 1}
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                  {isSafeExternalHref(col.apply_url || col.source_url) && (
                    <a
                      href={col.apply_url || col.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#2563EB] hover:underline dark:text-blue-300"
                    >
                      {getSchemeLinkLabel(col.apply_url || col.source_url, lang)}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Section G: Application Deadlines & Availability */}
          <CollapsibleSection
            id="G"
            title={lang === "hi" ? "G. आवेदन समय-सीमा और आवृत्ति" : lang === "bn" ? "G. আবেদনের সময়সীমা ও পর্যায়" : "G. Application Deadline & Frequency"}
            open={expanded.G}
            onToggle={() => toggleSection("G")}
          >
            <div className={`grid gap-4 ${gridColsClass}`}>
              {comparison.columns.map((col) => (
                <div key={col.slug} className="space-y-2 rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs">
                  <p className="flex items-center gap-1.5 font-bold text-[#102A43] dark:text-white">
                    <Clock className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                    {col.short_label}: {col.title}
                  </p>
                  <InfoRow label="Opening Date" value={col.deadlines.opening_date} />
                  <InfoRow label="Last Date" value={col.deadlines.last_date} />
                  <InfoRow label="Availability" value={col.deadlines.availability} />
                  <InfoRow label="Renewal" value={col.deadlines.renewal} />
                  <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                    {col.deadlines.status_note}
                  </p>
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Section H: Financial & Important Conditions */}
          <CollapsibleSection
            id="H"
            title={lang === "hi" ? "H. वित्तीय और महत्वपूर्ण शर्तें" : lang === "bn" ? "H. আর্থিক ও গুরুত্বপূর্ণ শর্ত" : "H. Financial & Important Conditions"}
            open={expanded.H}
            onToggle={() => toggleSection("H")}
          >
            <div className={`grid gap-4 ${gridColsClass}`}>
              {comparison.columns.map((col) => (
                <div key={col.slug} className="space-y-2 rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs">
                  <p className="font-bold text-[#102A43] dark:text-white">{col.short_label}</p>
                  <InfoRow label="Benefit Amount" value={col.financial.benefit_amount} />
                  <InfoRow label="Frequency" value={col.financial.frequency} />
                  <InfoRow label="Duration" value={col.financial.duration} />
                  <InfoRow label="Combining Schemes" value={col.financial.simultaneous_note} />
                  <InfoRow label="Key Exclusions" value={col.financial.exclusions} />
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Neutral Gemini AI Comparative Analysis */}
          <section className="space-y-4 rounded-2xl border border-[#2563EB]/30 bg-surface p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#102A43] dark:text-white">
                  <Sparkles className="h-5 w-5 text-[#F59E0B]" aria-hidden="true" />
                  {c.aiTitle}
                </h2>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Balanced, neutral explanation grounded strictly in verified scheme records. Never declares one scheme universally better.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateAi()}
                disabled={aiLoading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer no-print"
              >
                {aiLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {aiAnalysis ? "Refresh AI Analysis" : c.aiBtn}
              </button>
            </div>

            {aiError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-bold">AI Analysis Unavailable</p>
                  <p className="leading-relaxed">{aiError}</p>
                </div>
              </div>
            )}

            {aiAnalysis && (
              <div className="space-y-5 pt-2">
                <p className="rounded-xl border border-hairline bg-surface-muted/50 p-4 text-sm leading-relaxed text-ink">
                  {aiAnalysis.overview}
                </p>

                {aiAnalysis.similarities.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#059669] dark:text-emerald-400">
                      Key Similarities
                    </h3>
                    <ul className="space-y-1.5 text-xs text-ink-secondary">
                      {aiAnalysis.similarities.map((s, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" aria-hidden="true" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-3">
                  <h3 className="font-display text-base font-bold text-[#102A43] dark:text-white">
                    {c.suitsTitle}
                  </h3>
                  <div className={`grid gap-4 ${gridColsClass}`}>
                    {aiAnalysis.recommendations_by_scheme.map((rec) => (
                      <div
                        key={rec.slug}
                        className="space-y-3 rounded-xl border border-hairline bg-surface-muted/40 p-4 text-xs"
                      >
                        <p className="font-bold text-[#2563EB] dark:text-blue-300">
                          {rec.short_label} ({rec.title}) may suit you better if:
                        </p>
                        <ul className="space-y-1.5 text-ink-secondary">
                          {rec.suits_you_if.map((pt, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-[#2563EB]" aria-hidden="true" />
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                        {rec.check_before_applying.length > 0 && (
                          <div className="border-t border-hairline pt-2 text-[11px] text-amber-800 dark:text-amber-200">
                            <strong>Check before applying:</strong>{" "}
                            {rec.check_before_applying.join(" · ")}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {aiAnalysis.missing_or_conflicting_info.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
                    <p className="mb-1 flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Missing or Ambiguous Official Details
                    </p>
                    <ul className="space-y-1">
                      {aiAnalysis.missing_or_conflicting_info.map((item, i) => (
                        <li key={i}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="rounded-xl bg-[#102A43] p-4 text-white">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
                    {c.finalTitle}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-100">
                    {aiAnalysis.final_understanding}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Step 8: Balanced Final Recommendation (Single Source of Truth) */}
          {balancedRecommendation && (
            <section
              id="balanced-final-recommendation"
              className="scroll-mt-24 space-y-4 rounded-3xl border border-[#2563EB]/25 bg-surface p-6 shadow-sm"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {lang === "hi"
                      ? "संतुलित अंतिम मार्गदर्शन"
                      : lang === "bn"
                        ? "নিরপেক্ষ চূড়ান্ত পরামর্শ"
                        : "Balanced Final Guidance"}
                  </span>
                  <h2 className="mt-1 font-display text-xl font-extrabold text-[#102A43] dark:text-white">
                    {balancedRecommendation.headline}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleJourneyStage("compatibility")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface-muted px-3 py-2 text-xs font-bold text-ink hover:border-[#059669]/40 cursor-pointer no-print"
                >
                  <ShieldCheck className="h-4 w-4 text-[#059669]" aria-hidden="true" />
                  {compatibility?.outcome_title || c.checkCompatBtn}
                </button>
              </div>

              <p className="rounded-2xl bg-[#102A43] p-4 text-sm leading-relaxed text-slate-100">
                {balancedRecommendation.summary}
              </p>

              <div className={`grid gap-4 ${gridColsClass}`}>
                {balancedRecommendation.by_scheme.map((rec) => (
                  <div
                    key={rec.slug}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-hairline bg-surface-muted/40 p-4"
                  >
                    <div className="space-y-2">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#2563EB] dark:text-blue-300">
                        {rec.short_label}
                      </p>
                      <h3 className="font-display text-base font-bold text-[#102A43] dark:text-white">
                        {rec.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-ink-secondary">
                        <strong className="text-ink">
                          {lang === "hi" ? "कब उपयुक्त: " : lang === "bn" ? "কখন উপযুক্ত: " : "Suits you when: "}
                        </strong>
                        {rec.best_when}
                      </p>
                      <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                        <strong>
                          {lang === "hi" ? "क्या जाँचें: " : lang === "bn" ? "কী যাচাই করবেন: " : "Key check: "}
                        </strong>
                        {rec.key_check}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-ink-muted">{balancedRecommendation.disclaimer}</p>
            </section>
          )}

          {/* Step 9: Save, Download, Listen & Prepare to Apply Hub */}
          <section
            id="decision-next-steps"
            className="scroll-mt-24 space-y-5 rounded-3xl border-2 border-[#059669]/25 bg-emerald-500/5 p-6 shadow-sm no-print"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#059669] text-white shadow-xs">
                  <FileCheck2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#059669] dark:text-emerald-400">
                    {lang === "hi" ? "अगला कदम" : lang === "bn" ? "পরবর্তী ধাপ" : "Next Step: Prepare to Apply"}
                  </p>
                  <h2 className="font-display text-lg font-extrabold text-[#102A43] dark:text-white">
                    {lang === "hi"
                      ? "तुलना सहेजें, सुनें और दस्तावेज़ चेकलिस्ट पर आगे बढ़ें"
                      : lang === "bn"
                        ? "তুলনা সংরক্ষণ করুন, শুনুন এবং ডকুমেন্ট চেকলিস্টে এগিয়ে যান"
                        : "Save, Listen & Proceed to Smart Document Checklist"}
                  </h2>
                  <p className="text-xs text-ink-secondary">{c.listenBottomDesc}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenListen}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer"
                >
                  <Headphones className="h-4 w-4" aria-hidden="true" />
                  {c.listenBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveComparison()}
                  disabled={saving}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-surface px-4 text-xs font-bold text-ink hover:border-[#F59E0B]/60 cursor-pointer"
                >
                  <Bookmark className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                  {c.saveBtn}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportComparisonToPdf({
                      comparison,
                      compatibility,
                      balancedRecommendation,
                      aiAnalysis,
                      simpleLanguage,
                    })
                  }
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-surface px-4 text-xs font-bold text-ink hover:border-[#2563EB]/50 cursor-pointer"
                >
                  <Download className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  {c.pdfBtn}
                </button>
              </div>
            </div>

            <div className={`grid gap-3 ${gridColsClass}`}>
              {comparison.columns.map((col) => (
                <button
                  key={col.slug}
                  type="button"
                  onClick={() => onOpenChecklist(col.slug)}
                  className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl border border-[#059669]/30 bg-surface px-4 py-3 text-left transition hover:border-[#059669] hover:shadow-xs cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#059669] dark:text-emerald-400">
                      {c.checklistBtn} · {col.short_label}
                    </p>
                    <p className="truncate text-sm font-bold text-[#102A43] dark:text-white">
                      {col.title}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#059669]" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>

          <p className="text-center text-xs text-ink-muted">
            Always verify final eligibility, deadlines, and documents on official .gov.in / .nic.in portals before applying.
          </p>

          <CompareAiQaDrawer
            open={qaOpen}
            onClose={() => setQaOpen(false)}
            columns={comparison.columns}
            lang={lang}
            simpleLanguage={simpleLanguage}
            useProfile={useProfile && Boolean(user)}
            initialQuestion={qaInitialQuestion}
            onClearInitialQuestion={() => setQaInitialQuestion(null)}
          />
        </div>
      )}
    </div>
  );
}

function CollapsibleSection({
  id,
  title,
  open,
  onToggle,
  accent,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  accent?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={`compare-section-${id}`}
      className={`scroll-mt-24 overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xs ${accent || ""}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`compare-panel-${id}`}
        className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-surface-muted/50 cursor-pointer sm:px-5 sm:py-4"
      >
        <h2 className="font-display text-base font-bold text-[#102A43] dark:text-white">
          {title}
        </h2>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        )}
      </button>
      {open && (
        <div id={`compare-panel-${id}`} className="border-t border-hairline p-3.5 sm:p-5">
          {children}
        </div>
      )}
    </section>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-0.5 leading-relaxed text-ink-secondary">{value}</p>
    </div>
  );
}
