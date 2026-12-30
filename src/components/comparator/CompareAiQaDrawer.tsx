import {
  ExternalLink,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api";
import type { ComparatorSchemeColumn, ComparisonQaReply, Lang } from "../../types";

interface CompareAiQaDrawerProps {
  open: boolean;
  onClose: () => void;
  columns: ComparatorSchemeColumn[];
  lang: Lang;
  simpleLanguage: boolean;
  useProfile: boolean;
  initialQuestion?: string | null;
  onClearInitialQuestion?: () => void;
}

interface QaMessage {
  id: string;
  role: "user" | "assistant" | "error";
  text?: string;
  reply?: ComparisonQaReply;
}

const QUICK_QUESTIONS: Record<Lang, string[]> = {
  en: [
    "Which scheme is easier to apply for with fewer documents?",
    "What is the single biggest difference between these schemes?",
    "Can a citizen apply for all of these schemes together?",
    "Which scheme provides recurring financial assistance?",
    "How do the income limits compare across these schemes?",
    "I am a college student — which scheme relates more to me?",
  ],
  hi: [
    "किस योजना के लिए कम दस्तावेज़ों में आवेदन करना आसान है?",
    "इन योजनाओं के बीच सबसे बड़ा अंतर क्या है?",
    "क्या कोई नागरिक इन सभी योजनाओं के लिए एक साथ आवेदन कर सकता है?",
    "कौन-सी योजना नियमित या बार-बार आर्थिक सहायता देती है?",
    "इन योजनाओं की आय सीमा में क्या अंतर है?",
    "मैं कॉलेज का छात्र/छात्रा हूँ — मेरे लिए कौन-सी योजना अधिक उपयुक्त है?",
  ],
  bn: [
    "কম নথি দিয়ে কোন প্রকল্পে আবেদন করা সহজ?",
    "এই প্রকল্পগুলির মধ্যে সবচেয়ে বড় পার্থক্য কী?",
    "একজন নাগরিক কি এই সব প্রকল্পে একসাথে আবেদন করতে পারেন?",
    "কোন প্রকল্পে নিয়মিত আর্থিক সহায়তা পাওয়া যায়?",
    "এই প্রকল্পগুলির আয়ের সীমার তুলনা কী?",
    "আমি একজন কলেজ ছাত্র/ছাত্রী — আমার জন্য কোন প্রকল্পটি বেশি প্রাসঙ্গিক?",
  ],
};

export function CompareAiQaDrawer({
  open,
  onClose,
  columns,
  lang,
  simpleLanguage,
  useProfile,
  initialQuestion,
  onClearInitialQuestion,
}: CompareAiQaDrawerProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<QaMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  useEffect(() => {
    if (open && initialQuestion && initialQuestion.trim().length >= 3) {
      void ask(initialQuestion);
      onClearInitialQuestion?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuestion]);

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question || loading) return;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: question }]);
    setInput("");
    setLoading(true);
    try {
      const res = await apiFetch<{ reply: ComparisonQaReply }>("/api/comparator/ask-ai", {
        method: "POST",
        body: JSON.stringify({
          slugs: columns.map((c) => c.slug),
          question,
          lang,
          simple_language: simpleLanguage,
          use_profile: useProfile,
        }),
      });
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "assistant", reply: res.reply }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "error",
          text:
            err instanceof Error
              ? err.message
              : "Could not reach the comparison AI assistant right now.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#071124]/50 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Ask AI About This Comparison"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-hairline bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 bg-[#102A43] px-5 py-4 text-white">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#F59E0B]">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold leading-tight">
                {lang === "hi"
                  ? "इस तुलना के बारे में AI से पूछें"
                  : lang === "bn"
                    ? "এই তুলনা সম্পর্কে AI-কে জিজ্ঞাসা করুন"
                    : "Ask AI About This Comparison"}
              </h2>
              <p className="mt-0.5 text-xs text-slate-300 line-clamp-1">
                {columns.map((c) => c.short_label).join(" vs ")} ·{" "}
                {simpleLanguage ? "Simple Language" : "Standard"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI comparison assistant"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-hairline bg-surface-muted/60 p-4 text-xs leading-relaxed text-ink-secondary">
                <p className="text-sm font-semibold text-ink">
                  {lang === "hi"
                    ? "चुनी गई योजनाओं के अंतर सरल भाषा में समझें।"
                    : lang === "bn"
                      ? "নির্বাচিত প্রকল্পগুলির পার্থক্য সহজ ভাষায় বুঝুন।"
                      : "Ask follow-up questions about these schemes."}
                </p>
                <p className="mt-1">
                  {lang === "hi"
                    ? "उत्तर केवल इन्हीं योजनाओं के आधिकारिक डेटा पर आधारित होते हैं। आधार या बैंक नंबर यहाँ कभी न लिखें।"
                    : lang === "bn"
                      ? "উত্তরগুলি কেবল এই প্রকল্পগুলির সরকারি তথ্যের ওপর ভিত্তি করে দেওয়া হয়। আধার বা ব্যাঙ্ক নম্বর লিখবেন না।"
                      : "Answers use only the verified data of the selected schemes and stay strictly neutral. Never type Aadhaar, PAN, or bank numbers here."}
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {lang === "hi" ? "त्वरित प्रश्न" : lang === "bn" ? "দ্রুত প্রশ্ন" : "Quick questions"}
                </p>
                {(QUICK_QUESTIONS[lang] || QUICK_QUESTIONS.en).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void ask(q)}
                    className="block w-full rounded-xl border border-hairline bg-surface px-3.5 py-2.5 text-left text-xs font-medium text-ink transition-colors hover:border-[#2563EB]/40 hover:bg-blue-500/5 cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => {
            if (m.role === "user") {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#2563EB] px-4 py-2.5 text-sm text-white shadow-sm">
                    {m.text}
                  </div>
                </div>
              );
            }
            if (m.role === "error") {
              return (
                <div
                  key={m.id}
                  className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p className="leading-relaxed">{m.text}</p>
                </div>
              );
            }
            const r = m.reply!;
            return (
              <div
                key={m.id}
                className="space-y-3 rounded-2xl rounded-tl-sm border border-hairline bg-surface-muted/50 p-4 text-sm text-ink shadow-xs"
              >
                <p className="leading-relaxed whitespace-pre-line">{r.answer}</p>
                {r.key_points.length > 0 && (
                  <ul className="space-y-1.5 rounded-lg border border-hairline bg-surface p-3 text-xs text-ink-secondary">
                    {r.key_points.map((pt, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB]" />
                        <span className="leading-relaxed">{pt}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {r.official_links.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {r.official_links.map((link) => (
                      <a
                        key={link.url}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#2563EB]/25 bg-blue-500/5 px-2.5 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-500/10 dark:text-blue-300"
                      >
                        {link.label}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                )}
                {r.caveat && (
                  <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                    {r.caveat}
                  </p>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 rounded-xl border border-hairline bg-surface-muted/50 px-4 py-3 text-xs text-ink-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" aria-hidden="true" />
              {lang === "hi"
                ? "सरकारी रिकॉर्ड की जाँच हो रही है…"
                : lang === "bn"
                  ? "সরকারি তথ্য যাচাই হচ্ছে…"
                  : "Checking verified scheme records…"}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="border-t border-hairline bg-surface p-4"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                lang === "hi"
                  ? "इन योजनाओं की तुलना से जुड़ा प्रश्न पूछें…"
                  : lang === "bn"
                    ? "এই তুলনা সম্পর্কে প্রশ্ন লিখুন…"
                    : "Ask a question about these schemes…"
              }
              className="flex-1 rounded-xl border border-hairline bg-surface-muted px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 3}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              aria-label="Send question"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
