import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  Languages,
  Loader2,
  Printer,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import { hasExpectedScript, speakTextMultilingual, stopSpeaking } from "../audio";
import { formatNumber, langLabel, t, tDocHint, tDocType, tEligibilityGroup, tField, tState } from "../i18n";
import type {
  ChecklistItem,
  Lang,
  Scheme,
  SchemeReview,
  User,
} from "../types";
import { formatVerifiedDate, getSchemeLinkLabel } from "../utils/urls";
import { isSafeExternalHref, TrustBadge } from "./TrustBadge";

interface TranslatedSchemeContent {
  title: string;
  summary: string;
  benefit: string;
  benefit_amount?: string;
  eligibility_summary?: string;
  state_or_ministry?: string;
  target_beneficiaries?: string;
  details_full?: string;
  benefits_full?: string;
  eligibility_full?: string;
  exclusions_full?: string;
  documents_full?: string;
  how_to_apply_full?: string;
  important_instructions?: string;
  application_steps?: string[];
  faqs?: { q: string; a: string }[];
}

interface SchemeDetailModalProps {
  slug: string;
  lang: Lang;
  user: User | null;
  onClose: () => void;
  onToggleSave: (slug: string, currentlySaved: boolean) => void;
  onRequireAuth: () => void;
  onOpenVault: () => void;
  onOpenSmartChecklist?: (slug: string) => void;
}

export function SchemeDetailModal({
  slug,
  lang,
  user,
  onClose,
  onToggleSave,
  onRequireAuth,
  onOpenVault,
  onOpenSmartChecklist,
}: SchemeDetailModalProps) {
  const [scheme, setScheme] = useState<Scheme | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [reviews, setReviews] = useState<SchemeReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [audioState, setAudioState] = useState<"idle" | "loading" | "playing">("idle");
  const [audioErr, setAudioErr] = useState("");

  // Live translation state for English-only records from schemes.json
  const [translated, setTranslated] = useState<TranslatedSchemeContent | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewStatus, setReviewStatus] = useState("");

  const [reportType, setReportType] = useState<
    "incorrect_eligibility" | "outdated_info" | "broken_link" | "incorrect_benefit" | "translation" | "other"
  >("incorrect_eligibility");
  const [reportUrl, setReportUrl] = useState("");
  const [reportDetails, setReportDetails] = useState("");
  const [reportStatus, setReportStatus] = useState("");
  const [reportIsError, setReportIsError] = useState(false);
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const reportSectionRef = useRef<HTMLDivElement | null>(null);

  const requestTranslation = async (
    targetSlug: string,
    targetLang: Lang
  ): Promise<TranslatedSchemeContent | null> => {
    if (targetLang === "en") return null;
    setTranslating(true);
    setTranslateError("");
    try {
      const res = await apiFetch<{ translated: TranslatedSchemeContent }>(
        `/api/schemes/${encodeURIComponent(targetSlug)}/translate`,
        {
          method: "POST",
          body: JSON.stringify({ lang: targetLang }),
        }
      );
      setTranslated(res.translated);
      setShowOriginal(false);
      return res.translated;
    } catch (err) {
      const baseMsg = t(targetLang, "detail.translate_error");
      const detail = err instanceof Error && err.message ? err.message.trim() : "";
      setTranslateError(detail ? `${baseMsg} (${detail})` : baseMsg);
      setTranslated(null);
      return null;
    } finally {
      setTranslating(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError("");
    setTranslated(null);
    setTranslateError("");
    setShowOriginal(false);
    setAudioState("idle");
    setAudioErr("");
    const safeSlug = encodeURIComponent(slug);
    try {
      const [detailRes, chkRes] = await Promise.all([
        apiFetch<{ scheme: Scheme; reviews: SchemeReview[] }>(`/api/schemes/${safeSlug}?lang=${lang}`),
        apiFetch<{ items: ChecklistItem[] }>(`/api/schemes/${safeSlug}/checklist?lang=${lang}`),
      ]);
      setScheme(detailRes.scheme);
      setReviews(detailRes.reviews || []);
      setChecklist(chkRes.items || []);

      // If the server already returned a persisted full translation, use it immediately.
      // Otherwise trigger live full-record translation automatically when Hindi/Bengali is selected.
      if (lang !== "en" && detailRes.scheme) {
        if (detailRes.scheme.full_translated && hasExpectedScript(detailRes.scheme.display_title, lang)) {
          setTranslated({
            title: detailRes.scheme.display_title,
            summary: detailRes.scheme.display_summary,
            benefit: detailRes.scheme.display_benefit,
            benefit_amount: detailRes.scheme.display_benefit_amount,
            eligibility_summary: detailRes.scheme.display_eligibility_summary,
            state_or_ministry: detailRes.scheme.display_ministry,
            target_beneficiaries: detailRes.scheme.display_target_beneficiaries,
            details_full: detailRes.scheme.details_full,
            benefits_full: detailRes.scheme.benefits_full,
            eligibility_full: detailRes.scheme.eligibility_full,
            exclusions_full: detailRes.scheme.exclusions_full,
            documents_full: detailRes.scheme.documents_full,
            how_to_apply_full: detailRes.scheme.how_to_apply_full,
            important_instructions:
              detailRes.scheme.display_important_instructions || detailRes.scheme.important_instructions,
            application_steps: detailRes.scheme.application_steps,
            faqs: detailRes.scheme.faqs,
          });
        } else {
          requestTranslation(slug, lang);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "detail.load_error"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    stopSpeaking();
    loadData();
    return () => stopSpeaking();
  }, [slug, lang]);

  useEffect(() => {
    stopSpeaking();
    setAudioState("idle");
    setAudioErr("");
  }, [showOriginal]);

  const toggleCheck = async (docType: string, nextVal: boolean) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setChecklist((prev) =>
      prev.map((item) => (item.doc_type === docType ? { ...item, checked: nextVal } : item))
    );
    try {
      await apiFetch(`/api/schemes/${encodeURIComponent(slug)}/checklist`, {
        method: "PATCH",
        body: JSON.stringify({ doc_type: docType, checked: nextVal }),
      });
    } catch {
      loadData();
    }
  };

  const handleSaveClick = async () => {
    if (!scheme) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    await onToggleSave(scheme.slug, Boolean(scheme.is_saved));
    setScheme((prev) => (prev ? { ...prev, is_saved: !prev.is_saved } : prev));
  };

  const useTranslated = Boolean(lang !== "en" && translated && !showOriginal);

  const activeTitle = useTranslated
    ? translated!.title || scheme?.display_title
    : showOriginal
      ? scheme?.title.en
      : scheme?.display_title;
  const activeSummary = useTranslated
    ? translated!.summary || scheme?.display_summary
    : showOriginal
      ? scheme?.summary.en
      : scheme?.display_summary;
  const activeBenefit = useTranslated
    ? translated!.benefit || scheme?.display_benefit
    : showOriginal
      ? scheme?.benefit.en
      : scheme?.display_benefit;
  const activeBenefitAmount = useTranslated
    ? translated!.benefit_amount || scheme?.display_benefit_amount || scheme?.benefit_amount
    : showOriginal
      ? scheme?.benefit_amount
      : scheme?.display_benefit_amount || scheme?.benefit_amount;
  const activeMinistry = useTranslated
    ? translated!.state_or_ministry || scheme?.display_ministry || scheme?.state_or_ministry || scheme?.ministry
    : showOriginal
      ? scheme?.state_or_ministry || scheme?.ministry
      : scheme?.display_ministry ||
        (scheme?.is_state_scheme ? tState(lang, scheme.state_or_ministry || scheme.ministry) : scheme?.state_or_ministry || scheme?.ministry);
  const pickScripted = (val: string | undefined, targetLang: Lang): string =>
    val && (targetLang === "en" || hasExpectedScript(val, targetLang)) ? val : "";

  const activeTargetBeneficiaries = useTranslated
    ? pickScripted(translated!.target_beneficiaries, lang) ||
      pickScripted(scheme?.display_target_beneficiaries, lang) ||
      tEligibilityGroup(lang, scheme?.eligibility_groups?.[0] || "", "")
    : lang !== "en" && !showOriginal
      ? pickScripted(scheme?.display_target_beneficiaries, lang) ||
        tEligibilityGroup(lang, scheme?.eligibility_groups?.[0] || "", "")
      : scheme?.display_target_beneficiaries || "";
  const activeDetailsFull = useTranslated ? translated!.details_full || scheme?.details_full : scheme?.details_full;
  const activeBenefitsFull = useTranslated ? translated!.benefits_full || scheme?.benefits_full : scheme?.benefits_full;
  const activeEligibilityFull = useTranslated
    ? translated!.eligibility_full || translated!.eligibility_summary || scheme?.eligibility_full
    : showOriginal
      ? scheme?.eligibility_full || scheme?.eligibility_summary
      : scheme?.eligibility_full || scheme?.display_eligibility_summary || scheme?.eligibility_summary;
  const activeExclusionsFull = useTranslated ? translated!.exclusions_full || scheme?.exclusions_full : scheme?.exclusions_full;
  const activeDocumentsFull = useTranslated ? translated!.documents_full || scheme?.documents_full : scheme?.documents_full;
  const activeHowToApplyFull = useTranslated ? translated!.how_to_apply_full || scheme?.how_to_apply_full : scheme?.how_to_apply_full;
  const activeImportantInstructions = useTranslated
    ? translated!.important_instructions || scheme?.display_important_instructions || scheme?.important_instructions
    : showOriginal
      ? scheme?.important_instructions
      : scheme?.display_important_instructions || scheme?.important_instructions;
  const activeSteps =
    useTranslated && translated!.application_steps && translated!.application_steps.length > 0
      ? translated!.application_steps
      : scheme?.application_steps || [];
  const activeFaqs =
    useTranslated && translated!.faqs && translated!.faqs.length > 0
      ? translated!.faqs
      : scheme?.faqs || [];

  const toggleSpeak = async () => {
    if (!scheme) return;
    setAudioErr("");
    if (audioState === "playing" || audioState === "loading") {
      stopSpeaking();
      setAudioState("idle");
      return;
    }

    const speakLang: Lang = showOriginal ? "en" : lang;
    let payload: TranslatedSchemeContent | null = translated;

    // Never silently read English scheme text with a Hindi or Bengali voice
    if (speakLang !== "en" && (!payload || !hasExpectedScript(payload.title, speakLang))) {
      setAudioState("loading");
      payload = await requestTranslation(slug, speakLang);
      if (!payload || !hasExpectedScript(payload.title, speakLang)) {
        setAudioState("idle");
        setAudioErr(t(speakLang, "detail.no_translated_audio", { lang: langLabel(speakLang) }));
        return;
      }
    }

    const spTitle =
      speakLang !== "en" && payload
        ? pickScripted(payload.title, speakLang)
        : showOriginal
          ? scheme.title.en
          : activeTitle || "";
    const spSummary =
      speakLang !== "en" && payload
        ? pickScripted(payload.summary, speakLang)
        : showOriginal
          ? scheme.summary.en
          : activeSummary || "";
    const spBenefit =
      speakLang !== "en" && payload
        ? pickScripted(payload.benefits_full || payload.benefit, speakLang)
        : showOriginal
          ? scheme.benefit.en
          : activeBenefitsFull || activeBenefit || "";
    const spDetails =
      speakLang !== "en" && payload
        ? pickScripted(payload.details_full, speakLang)
        : showOriginal
          ? scheme.details_full || ""
          : activeDetailsFull || "";
    const spElig =
      speakLang !== "en" && payload
        ? pickScripted(payload.eligibility_full || payload.eligibility_summary, speakLang)
        : activeEligibilityFull || scheme.eligibility_summary || "";
    const spDocs =
      speakLang !== "en" && payload
        ? pickScripted(payload.documents_full, speakLang)
        : activeDocumentsFull || "";
    const spApply =
      speakLang !== "en" && payload
        ? pickScripted(payload.how_to_apply_full || (payload.application_steps || []).join(". "), speakLang)
        : activeHowToApplyFull || activeSteps.join(". ");
    const spInstructions =
      speakLang !== "en" && payload
        ? pickScripted(payload.important_instructions, speakLang)
        : activeImportantInstructions || "";

    const rawSections = [spTitle, spSummary, spBenefit, spDetails, spElig, spDocs, spApply, spInstructions].filter(Boolean);
    if (rawSections.length === 0 || (speakLang !== "en" && !hasExpectedScript(rawSections.join(" "), speakLang))) {
      setAudioState("idle");
      setAudioErr(t(speakLang, "detail.no_translated_audio", { lang: langLabel(speakLang) }));
      return;
    }

    const text =
      speakLang === "hi"
        ? [
            spTitle,
            spSummary,
            spBenefit ? `लाभ: ${spBenefit.slice(0, 320)}` : "",
            spDetails ? `विवरण: ${spDetails.slice(0, 300)}` : "",
            spElig ? `पात्रता: ${spElig.slice(0, 420)}` : "",
            spDocs ? `आवश्यक दस्तावेज़: ${spDocs.slice(0, 260)}` : "",
            spApply ? `आवेदन प्रक्रिया: ${spApply.slice(0, 260)}` : "",
            spInstructions ? `महत्वपूर्ण निर्देश: ${spInstructions.slice(0, 220)}` : "",
          ].filter(Boolean).join(". ")
        : speakLang === "bn"
          ? [
              spTitle,
              spSummary,
              spBenefit ? `সুবিধা: ${spBenefit.slice(0, 320)}` : "",
              spDetails ? `বিবরণ: ${spDetails.slice(0, 300)}` : "",
              spElig ? `যোগ্যতা: ${spElig.slice(0, 420)}` : "",
              spDocs ? `প্রয়োজনীয় নথিপত্র: ${spDocs.slice(0, 260)}` : "",
              spApply ? `আবেদন প্রক্রিয়া: ${spApply.slice(0, 260)}` : "",
              spInstructions ? `গুরুত্বপূর্ণ নির্দেশাবলী: ${spInstructions.slice(0, 220)}` : "",
            ].filter(Boolean).join(". ")
          : [
              spTitle,
              spSummary,
              spBenefit ? `Benefit: ${spBenefit.slice(0, 320)}` : "",
              spDetails ? `Details: ${spDetails.slice(0, 300)}` : "",
              spElig ? `Eligibility: ${spElig.slice(0, 420)}` : "",
              spDocs ? `Documents: ${spDocs.slice(0, 260)}` : "",
              spApply ? `How to apply: ${spApply.slice(0, 260)}` : "",
              spInstructions ? `Important instructions: ${spInstructions.slice(0, 220)}` : "",
            ].filter(Boolean).join(". ");

    setAudioState("loading");
    await speakTextMultilingual({
      text,
      lang: speakLang,
      sourceLang: speakLang,
      allowTranslate: false,
      onStart: () => setAudioState("playing"),
      onEnd: () => setAudioState("idle"),
      onError: (msg) => setAudioErr(msg),
    });
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setReviewStatus("");
    try {
      const res = await apiFetch<{ review: SchemeReview }>(`/api/schemes/${encodeURIComponent(slug)}/reviews`, {
        method: "POST",
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      });
      setReviews((prev) => [res.review, ...prev]);
      setReviewComment("");
      setReviewStatus(t(lang, "detail.review_success"));
    } catch (err) {
      setReviewStatus(err instanceof Error ? err.message : t(lang, "detail.review_error"));
    }
  };

  const openReportForm = (defaultType?: typeof reportType) => {
    if (defaultType) setReportType(defaultType);
    setShowReport(true);
    setReportStatus("");
    setReportIsError(false);
    window.setTimeout(() => {
      reportSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportStatus("");
    setReportIsError(false);
    const trimmedDetails = reportDetails.trim();
    if (trimmedDetails.length < 5) {
      setReportIsError(true);
      setReportStatus(t(lang, "trust.report_min_details"));
      return;
    }
    const reasonLabels: Record<typeof reportType, string> = {
      incorrect_eligibility: "Incorrect eligibility criteria",
      outdated_info: "Outdated scheme information",
      broken_link: "Broken or unreachable official link",
      incorrect_benefit: "Incorrect benefit amount",
      translation: "Translation correction needed",
      other: "Other factual issue",
    };
    setReportSubmitting(true);
    try {
      await apiFetch("/api/reports", {
        method: "POST",
        body: JSON.stringify({
          scheme_slug: slug,
          scheme_title: scheme?.title.en || activeTitle || slug,
          report_type: reportType,
          reason: reasonLabels[reportType],
          reported_url: reportUrl.trim() || undefined,
          details: trimmedDetails,
        }),
      });
      setReportDetails("");
      setReportUrl("");
      setReportIsError(false);
      setReportStatus(t(lang, "trust.report_success"));
      setShowReport(false);
      setScheme((prev) =>
        prev && prev.trust
          ? {
              ...prev,
              trust: {
                ...prev.trust,
                open_reports_count: prev.trust.open_reports_count + 1,
                has_conflict: true,
                verification_status: "verification_required",
              },
            }
          : prev
      );
    } catch (err) {
      setReportIsError(true);
      setReportStatus(err instanceof Error ? err.message : t(lang, "trust.report_error"));
    } finally {
      setReportSubmitting(false);
    }
  };

  const currentLangName = langLabel(lang);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px] sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, "detail.dialog_aria")}
    >
      <div className="print-container relative w-full max-w-3xl rounded-xl border border-hairline bg-surface shadow-xl">
        {/* Header bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-hairline bg-surface px-6 py-4 no-print rounded-t-xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            {scheme?.trust ? (
              <>
                <TrustBadge
                  label={scheme.trust.verification_status}
                  lang={lang}
                  compact
                  hasConflict={scheme.trust.has_conflict}
                  linkBroken={scheme.trust.link_check?.status === "broken"}
                />
                <span className="hidden sm:inline text-ink-muted">
                  {(() => {
                    const verifiedLabel = formatVerifiedDate(scheme.trust.last_verified_date, lang);
                    return verifiedLabel
                      ? t(lang, "detail.checked_on", { date: verifiedLabel })
                      : t(lang, "trust.not_yet_verified");
                  })()}
                </span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>{t(lang, "trust.not_yet_verified")}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, "detail.close_aria")}
            className="rounded-lg p-1.5 text-ink-secondary hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8">
          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-2/3 animate-pulse rounded bg-surface-muted" />
              <div className="h-20 w-full animate-pulse rounded bg-surface-muted" />
              <div className="h-40 w-full animate-pulse rounded bg-surface-muted" />
            </div>
          ) : error || !scheme ? (
            <p className="text-sm text-danger">{error || t(lang, "detail.not_found")}</p>
          ) : (
            <div className="space-y-8">
              <div>
                <p className="text-xs font-medium text-ink-muted">
                  {activeMinistry}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                  {activeTitle}
                </h2>
                {useTranslated && scheme.title.en && scheme.title.en !== activeTitle && (
                  <p className="mt-1 text-xs text-ink-muted">
                    {t(lang, "detail.original_name_label")}: <span className="font-medium text-ink-secondary">{scheme.title.en}</span>
                  </p>
                )}
                <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                  {activeSummary}
                </p>

                {/* Live translation status & toggle for Hindi / Bengali */}
                {lang !== "en" && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface-muted/70 px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2 text-ink-secondary">
                      {translating ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent shrink-0" aria-hidden="true" />
                          <span>{t(lang, "detail.translating", { lang: currentLangName })}</span>
                        </>
                      ) : translated ? (
                        <>
                          <Languages className="h-3.5 w-3.5 text-ok shrink-0" aria-hidden="true" />
                          <span>{t(lang, "detail.translated_badge", { lang: currentLangName })}</span>
                        </>
                      ) : translateError ? (
                        <span className="text-warn">{translateError}</span>
                      ) : (
                        <span className="text-warn">{t(lang, "detail.untranslated_badge")}</span>
                      )}
                    </div>
                    {!translating && (translated || translateError) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (translated) {
                            setShowOriginal((v) => !v);
                          } else {
                            requestTranslation(slug, lang);
                          }
                        }}
                        className="font-semibold text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {translated
                          ? showOriginal
                            ? t(lang, "detail.show_translated", { lang: currentLangName })
                            : t(lang, "detail.show_original")
                          : t(lang, "detail.translate_retry")}
                      </button>
                    )}
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-3 no-print">
                  {isSafeExternalHref(scheme.apply_url) && (
                    <a
                      href={scheme.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
                    >
                      {getSchemeLinkLabel(scheme.apply_url, lang, scheme.link_info)}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveClick}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                      scheme.is_saved
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-hairline bg-surface text-ink hover:border-hairline-strong"
                    }`}
                  >
                    {scheme.is_saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                    {scheme.is_saved ? t(lang, "common.saved") : t(lang, "common.save")}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    {t(lang, "common.print_checklist")}
                  </button>
                  <button
                    type="button"
                    onClick={toggleSpeak}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    {audioState === "loading" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                    ) : audioState === "playing" ? (
                      <VolumeX className="h-3.5 w-3.5 text-accent" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-accent" />
                    )}
                    {audioState === "loading"
                      ? t(lang, "common.loading_audio")
                      : audioState === "playing"
                        ? t(lang, "common.stop_reading")
                        : `${t(lang, "common.read_aloud")} (${currentLangName})`}
                  </button>
                </div>
                {audioErr && <p className="mt-2 text-xs text-danger">{audioErr}</p>}
              </div>

              {/* Benefit & Official Source */}
              <div className="grid grid-cols-1 gap-6 border-y border-hairline py-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-ink-muted">{t(lang, "detail.key_benefit")}</p>
                  <p className="mt-1 text-sm font-semibold text-ink">{activeBenefitAmount}</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                    {activeBenefitsFull || activeBenefit}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-ink-muted">{t(lang, "common.official_source")}</p>
                  {isSafeExternalHref(scheme.source_url) ? (
                    <a
                      href={scheme.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline break-all"
                    >
                      {scheme.source_url}
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <p className="mt-1 text-sm text-ink-muted">{t(lang, "trust.unavailable")}</p>
                  )}
                  <p className="mt-3 text-xs text-ink-muted">
                    {t(lang, "detail.dept_state")}:{" "}
                    <span className="font-medium text-ink">
                      {activeMinistry}
                    </span>
                  </p>
                  {activeTargetBeneficiaries && (
                    <p className="mt-1.5 text-xs text-ink-muted">
                      {t(lang, "detail.target_beneficiaries")}:{" "}
                      <span className="font-medium text-ink">{activeTargetBeneficiaries}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Scheme Trust & Verification Panel */}
              {scheme.trust && (
                <section
                  aria-label={t(lang, "trust.panel_title")}
                  className="rounded-xl border border-hairline bg-canvas p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                        <h3 className="font-display text-base font-semibold text-ink">
                          {t(lang, "trust.panel_title")}
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {t(lang, "trust.panel_subtitle")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openReportForm()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-warn/40 bg-warn-soft px-3 py-1.5 text-xs font-semibold text-warn transition-colors hover:bg-warn/15 no-print cursor-pointer whitespace-nowrap"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      {t(lang, "trust.report_btn")}
                    </button>
                  </div>

                  {/* Verification status labels */}
                  <div className="flex flex-wrap items-center gap-2">
                    {scheme.trust.verification_labels.map((lbl) => (
                      <TrustBadge key={lbl} label={lbl} lang={lang} />
                    ))}
                    {scheme.trust.open_reports_count > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-danger/30 bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        {t(lang, "trust.open_reports_badge", {
                          count: formatNumber(lang, scheme.trust.open_reports_count),
                        })}
                      </span>
                    )}
                  </div>

                  {/* 7 Required Official Metadata Fields */}
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-hairline pt-4 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.official_name")}</dt>
                      <dd className="mt-0.5 font-semibold text-ink">
                        {scheme.trust.official_name || t(lang, "trust.unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.responsible_body")}</dt>
                      <dd className="mt-0.5 font-semibold text-ink">
                        {scheme.trust.responsible_body || t(lang, "trust.unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.official_website")}</dt>
                      <dd className="mt-0.5">
                        {isSafeExternalHref(scheme.trust.official_website) ? (
                          <a
                            href={scheme.trust.official_website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-accent hover:underline break-all"
                          >
                            {scheme.trust.official_website}
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-ink-muted">{t(lang, "trust.unavailable")}</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.official_app_url")}</dt>
                      <dd className="mt-0.5">
                        {isSafeExternalHref(scheme.trust.official_application_url) ? (
                          <a
                            href={scheme.trust.official_application_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-accent hover:underline break-all"
                          >
                            {scheme.trust.official_application_url}
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-ink-muted">{t(lang, "trust.unavailable")}</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.publication_date")}</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {scheme.trust.source_publication_date || t(lang, "trust.unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.last_verified")}</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {(() => {
                          const verifiedLabel = formatVerifiedDate(scheme.trust.last_verified_date, lang);
                          if (!verifiedLabel) {
                            return <span className="text-warn font-semibold">{t(lang, "trust.not_yet_verified")}</span>;
                          }
                          return (
                            <>
                              <span className="font-mono-num">{verifiedLabel}</span>
                              {scheme.trust.verified_by && (
                                <span className="ml-1.5 text-ink-muted">
                                  ({t(lang, "trust.verified_by", { actor: scheme.trust.verified_by })})
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.app_status")}</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {scheme.trust.application_status === "open"
                          ? t(lang, "trust.app_open")
                          : scheme.trust.application_status === "closed"
                            ? t(lang, "trust.app_closed")
                            : t(lang, "trust.app_unknown")}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-ink-muted">{t(lang, "trust.link_check_label")}</dt>
                      <dd className="mt-0.5 font-medium">
                        {!scheme.trust.link_check ? (
                          <span className="text-ink-muted">{t(lang, "trust.link_unchecked")}</span>
                        ) : scheme.trust.link_check.status === "ok" ? (
                          <span className="text-ok">{t(lang, "trust.link_ok")}</span>
                        ) : scheme.trust.link_check.status === "redirect" ? (
                          <span className="text-accent">{t(lang, "trust.link_redirect")}</span>
                        ) : scheme.trust.link_check.status === "broken" ? (
                          <span className="text-danger">{t(lang, "trust.link_broken")}</span>
                        ) : scheme.trust.link_check.status === "blocked" ? (
                          <span className="text-warn">{t(lang, "trust.link_blocked")}</span>
                        ) : scheme.trust.link_check.status === "timeout" ? (
                          <span className="text-warn">{t(lang, "trust.link_timeout")}</span>
                        ) : (
                          <span className="text-warn">{t(lang, "trust.link_unreachable")}</span>
                        )}
                        {scheme.trust.link_check?.checked_at && (
                          <span className="ml-1.5 font-mono-num text-[11px] text-ink-muted">
                            ({scheme.trust.link_check.checked_at.slice(0, 10)})
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>

                  {scheme.trust.verification_note && (
                    <p className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink-secondary">
                      {scheme.trust.verification_note}
                    </p>
                  )}

                  {scheme.trust.is_outdated && scheme.trust.outdated_reason && (
                    <div className="flex items-start gap-2 rounded-lg border border-warn/35 bg-warn-soft/60 px-3 py-2 text-xs text-ink">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden="true" />
                      <div>
                        <span className="font-semibold text-warn">{t(lang, "trust.outdated_title")}: </span>
                        <span>{scheme.trust.outdated_reason}</span>
                      </div>
                    </div>
                  )}

                  {scheme.trust.has_conflict && scheme.trust.conflict_notes.length > 0 && (
                    <div className="rounded-lg border border-danger/30 bg-danger-soft/60 px-3 py-2 text-xs text-ink">
                      <p className="font-semibold text-danger">{t(lang, "trust.conflict_title")}</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-secondary">
                        {scheme.trust.conflict_notes.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {scheme.trust.missing_fields.length > 0 && (
                    <div className="text-xs text-ink-muted">
                      <span className="font-semibold text-ink-secondary">{t(lang, "trust.missing_info_title")}: </span>
                      <span>
                        {scheme.trust.missing_fields
                          .map((f) => t(lang, `trust.missing_field_${f}`) || f)
                          .join(", ")}
                      </span>
                    </div>
                  )}
                </section>
              )}

              {/* Full Scheme Overview / Details */}
              {activeDetailsFull && (
                <div>
                  <h3 className="font-display text-lg font-semibold text-ink">{t(lang, "detail.complete_details")}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                    {activeDetailsFull}
                  </p>
                </div>
              )}

              {/* Eligibility Check Snapshot */}
              <div>
                <h3 className="font-display text-lg font-semibold text-ink">{t(lang, "detail.eligibility_title")}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                  {activeEligibilityFull || scheme.eligibility_summary}
                </p>
                {scheme.eligibility && scheme.eligibility.criteria.length > 0 && (
                  <div className="mt-4 space-y-2 border-t border-hairline pt-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                      {scheme.eligibility.status === "eligible" ? (
                        <CheckCircle2 className="h-4 w-4 text-ok" />
                      ) : scheme.eligibility.status === "needs_info" ? (
                        <Clock className="h-4 w-4 text-warn" />
                      ) : (
                        <XCircle className="h-4 w-4 text-danger" />
                      )}
                      <span>{scheme.eligibility.summary}</span>
                    </div>
                    {scheme.eligibility.criteria.map((c, idx) => (
                      <div key={`${c.field}-${idx}`} className="flex items-center justify-between gap-4 border-b border-hairline py-2 text-xs last:border-b-0">
                        <span className="text-ink">{tField(lang, c.field, c.label)}</span>
                        <span
                          className={
                            c.status === "met"
                              ? "font-semibold text-ok"
                              : c.status === "not_met"
                                ? "font-semibold text-danger"
                                : "font-medium text-warn"
                          }
                        >
                          {c.status === "met"
                            ? t(lang, "common.met")
                            : c.status === "not_met"
                              ? `${t(lang, "common.not_met")} (${c.actual})`
                              : t(lang, "common.missing")}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Exclusions */}
              {activeExclusionsFull && (
                <div>
                  <h3 className="font-display text-lg font-semibold text-ink">{t(lang, "detail.exclusions_title")}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                    {activeExclusionsFull}
                  </p>
                </div>
              )}

              {/* Printable Document Checklist & Official Documents Text */}
              <div>
                <div className="flex items-center justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-ink">{t(lang, "detail.documents_title")}</h3>
                  <div className="flex items-center gap-3 no-print">
                    {onOpenSmartChecklist && (
                      <button
                        type="button"
                        onClick={() => onOpenSmartChecklist(slug)}
                        className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400 cursor-pointer"
                      >
                        Open Smart Checklist →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenVault}
                      className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                    >
                      {t(lang, "detail.manage_vault")}
                    </button>
                  </div>
                </div>
                {activeDocumentsFull && (
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                    {activeDocumentsFull}
                  </p>
                )}
                <div className="mt-4 divide-y divide-hairline border-y border-hairline">
                  {checklist.map((item) => (
                    <label
                      key={item.doc_type}
                      className="flex cursor-pointer items-start gap-3 py-3.5 hover:bg-canvas px-2"
                    >
                      <input
                        type="checkbox"
                        checked={item.checked || item.in_vault}
                        onChange={(e) => toggleCheck(item.doc_type, e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-hairline-strong accent-accent"
                      />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-ink">
                          {tDocType(lang, item.doc_type, item.label)}
                          {item.in_vault && (
                            <span className="ml-2 text-xs font-normal text-ok">
                              {t(lang, "detail.in_vault", { title: item.vault_doc_title || "" })}
                            </span>
                          )}
                        </p>
                        {(tDocHint(lang, item.doc_type, item.hint) || item.hint) && (
                          <p className="text-xs text-ink-muted">{tDocHint(lang, item.doc_type, item.hint)}</p>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Application Steps */}
              <div>
                <h3 className="font-display text-lg font-semibold text-ink">{t(lang, "detail.how_to_apply")}</h3>
                {activeSteps.length > 1 ? (
                  <ol className="mt-3 space-y-3">
                    {activeSteps.map((step, i) => (
                      <li key={i} className="flex gap-3 text-sm leading-relaxed text-ink-secondary">
                        <span className="font-mono-num text-xs font-semibold text-accent pt-0.5">
                          {String(i + 1).padStart(2, "0")}.
                        </span>
                        <span className="whitespace-pre-line">{step}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                    {activeHowToApplyFull || activeSteps[0] || t(lang, "detail.apply_fallback")}
                  </p>
                )}
              </div>

              {/* Important Instructions */}
              {activeImportantInstructions && (
                <div className="rounded-lg border border-warn/30 bg-warn-soft/50 p-4">
                  <h3 className="font-display text-base font-semibold text-ink">
                    {t(lang, "detail.important_instructions")}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                    {activeImportantInstructions}
                  </p>
                </div>
              )}

              {/* FAQs */}
              {activeFaqs.length > 0 && (
                <div>
                  <h3 className="font-display text-lg font-semibold text-ink">{t(lang, "detail.faqs_title")}</h3>
                  <div className="mt-3 space-y-4">
                    {activeFaqs.map((faq, i) => (
                      <div key={i} className="border-b border-hairline pb-3 last:border-b-0">
                        <p className="text-sm font-semibold text-ink">{faq.q}</p>
                        <p className="mt-1 text-sm text-ink-secondary">{faq.a}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Citizen Experience Reviews & Report */}
              <div ref={reportSectionRef} className="border-t border-hairline pt-6 no-print">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-ink">
                    {t(lang, "detail.citizen_notes", { count: formatNumber(lang, reviews.length) })}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowReport((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-warn/40 bg-warn-soft px-3 py-1.5 text-xs font-semibold text-warn hover:bg-warn/15 cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    {t(lang, "trust.report_btn")}
                  </button>
                </div>

                {showReport && (
                  <form onSubmit={submitReport} className="mt-4 space-y-3 rounded-xl border border-hairline bg-canvas p-4">
                    <div>
                      <p className="text-sm font-semibold text-ink">{t(lang, "trust.report_title")}</p>
                      <p className="text-xs text-ink-muted">{t(lang, "trust.report_subtitle")}</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-secondary">
                        {t(lang, "trust.report_type_label")}
                      </label>
                      <select
                        value={reportType}
                        onChange={(e) => setReportType(e.target.value as typeof reportType)}
                        className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                      >
                        <option value="incorrect_eligibility">{t(lang, "trust.report_incorrect_eligibility")}</option>
                        <option value="outdated_info">{t(lang, "trust.report_outdated_info")}</option>
                        <option value="broken_link">{t(lang, "trust.report_broken_link")}</option>
                        <option value="incorrect_benefit">{t(lang, "trust.report_incorrect_benefit")}</option>
                        <option value="translation">{t(lang, "trust.report_translation")}</option>
                        <option value="other">{t(lang, "trust.report_other")}</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-secondary">
                        {t(lang, "trust.report_url_label")}
                      </label>
                      <input
                        type="url"
                        value={reportUrl}
                        onChange={(e) => setReportUrl(e.target.value)}
                        placeholder={t(lang, "trust.report_url_placeholder")}
                        className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-secondary">
                        {t(lang, "trust.report_details_label")}
                      </label>
                      <textarea
                        value={reportDetails}
                        onChange={(e) => setReportDetails(e.target.value)}
                        placeholder={t(lang, "trust.report_details_placeholder")}
                        rows={3}
                        required
                        minLength={5}
                        maxLength={800}
                        className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={reportSubmitting}
                        className="rounded-lg bg-solid px-4 py-2 text-xs font-semibold text-solid-ink hover:bg-solid-hover disabled:opacity-60 cursor-pointer"
                      >
                        {reportSubmitting ? t(lang, "common.loading") : t(lang, "trust.report_submit")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReport(false)}
                        className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                      >
                        {t(lang, "trust.report_cancel")}
                      </button>
                    </div>
                  </form>
                )}
                {reportStatus && (
                  <p className={`mt-2 text-xs font-medium ${reportIsError ? "text-danger" : "text-ok"}`}>
                    {reportStatus}
                  </p>
                )}

                <form onSubmit={submitReview} className="mt-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-medium text-ink-secondary">
                      {t(lang, "detail.clarity_rating")}
                    </label>
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs text-ink"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>{n} / 5</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder={user ? t(lang, "detail.review_placeholder") : t(lang, "detail.review_signin_placeholder")}
                      className="flex-1 rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink"
                    />
                    <button
                      type="submit"
                      className="rounded-lg border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink hover:border-hairline-strong cursor-pointer whitespace-nowrap"
                    >
                      {t(lang, "detail.post_note")}
                    </button>
                  </div>
                  {reviewStatus && <p className="text-xs text-ink-secondary">{reviewStatus}</p>}
                </form>

                {reviews.length > 0 && (
                  <div className="mt-4 space-y-3">
                    {reviews.map((r) => (
                      <div key={r.id} className="border-b border-hairline pb-3 last:border-b-0">
                        <div className="flex items-center gap-2 text-xs text-ink-muted">
                          <span className="font-medium text-ink">{r.author_name}</span>
                          <span>·</span>
                          <span className="font-mono-num">{r.rating}/5</span>
                          <span>·</span>
                          <span>{r.created_at.slice(0, 10)}</span>
                        </div>
                        <p className="mt-1 text-sm text-ink-secondary">{r.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
