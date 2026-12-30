import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api";
import type {
  DocumentAssistantReply,
  DocumentStatus,
  Lang,
  SmartChecklistPayload,
} from "../../types";

interface DocumentAiDrawerProps {
  open: boolean;
  onClose: () => void;
  checklist: SmartChecklistPayload;
  statuses: Record<string, DocumentStatus>;
  lang: Lang;
  useProfile: boolean;
  initialQuestion?: string;
  focusDocName?: string;
}

interface AiMessage {
  id: string;
  role: "user" | "assistant" | "error";
  text?: string;
  reply?: DocumentAssistantReply;
}

const STARTER_QUESTIONS: Record<Lang, string[]> = {
  en: [
    "Where can I get an income certificate?",
    "What documents should I prepare before applying?",
    "Which documents are mandatory vs optional here?",
    "What should I do if I don't have a required certificate yet?",
  ],
  hi: [
    "आय प्रमाण पत्र कहाँ से बनवाएँ?",
    "आवेदन करने से पहले कौन-से दस्तावेज़ तैयार रखें?",
    "यहाँ कौन-से दस्तावेज़ अनिवार्य हैं और कौन-से वैकल्पिक?",
    "अगर मेरे पास कोई आवश्यक प्रमाण पत्र अभी नहीं है तो क्या करूँ?",
  ],
  bn: [
    "আয়ের শংসাপত্র কোথা থেকে পাব?",
    "আবেদনের আগে কোন কোন নথি প্রস্তুত রাখা উচিত?",
    "এখানে কোন নথি বাধ্যতামূলক এবং কোনটি ঐচ্ছিক?",
    "প্রয়োজনীয় কোনো শংসাপত্র না থাকলে কী করব?",
  ],
};

export function DocumentAiDrawer({
  open,
  onClose,
  checklist,
  statuses,
  lang,
  useProfile,
  initialQuestion,
  focusDocName,
}: DocumentAiDrawerProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastAutoQuestionRef = useRef<string>("");

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const askQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const userMsg: AiMessage = { id: `u-${Date.now()}`, role: "user", text: question };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await apiFetch<{ reply: DocumentAssistantReply }>("/api/smart-checklists/ask-ai", {
        method: "POST",
        body: JSON.stringify({
          scheme_slug: checklist.scheme_slug,
          question,
          lang,
          use_profile: useProfile,
          statuses,
          focus_document_name: focusDocName,
        }),
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", reply: res.reply },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "error",
          text:
            err instanceof Error
              ? err.message
              : "Could not reach the AI Document Assistant right now.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && initialQuestion && initialQuestion !== lastAutoQuestionRef.current) {
      lastAutoQuestionRef.current = initialQuestion;
      void askQuestion(initialQuestion);
    }
  }, [open, initialQuestion]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#071124]/50 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Smart AI Document Assistant"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-hairline bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-[#102A43] px-5 py-4 text-white">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#F59E0B]">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold leading-tight">
                AI Document Assistant
              </h2>
              <p className="mt-0.5 text-xs text-slate-300 line-clamp-1">
                Context: {checklist.scheme_title}
              </p>
              <span className="mt-1 inline-flex items-center rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-200">
                {lang === "hi" ? "हिन्दी" : lang === "bn" ? "বাংলা" : "English"} · Grounded in official record
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Document Assistant"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Message List */}
        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-hairline bg-surface-muted/60 p-4 text-sm text-ink-secondary">
                <p className="font-semibold text-ink">
                  Ask anything about the documents for this scheme.
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  Answers use this scheme&apos;s official documentation list, never invent government fees or requirements, and link only to verified official portals. Do not enter Aadhaar or sensitive ID numbers.
                </p>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Quick questions
                </p>
                <div className="space-y-2">
                  {(STARTER_QUESTIONS[lang] || STARTER_QUESTIONS.en).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void askQuestion(q)}
                      className="block w-full rounded-xl border border-hairline bg-surface px-3.5 py-2.5 text-left text-xs font-medium text-ink transition-colors hover:border-[#2563EB]/40 hover:bg-blue-500/5 cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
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

                {r.steps.length > 0 && (
                  <div className="rounded-lg border border-hairline bg-surface p-3">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#102A43] dark:text-blue-400">
                      Step-by-step guidance
                    </p>
                    <ol className="space-y-1.5 text-xs text-ink-secondary">
                      {r.steps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/10 text-[10px] font-bold text-[#2563EB] dark:text-blue-300">
                            {i + 1}
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {r.verification_warnings.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3 text-xs text-yellow-900 dark:text-yellow-200">
                    <p className="flex items-center gap-1 font-bold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Verify before applying
                    </p>
                    {r.verification_warnings.map((w, i) => (
                      <p key={i} className="leading-relaxed">
                        • {w}
                      </p>
                    ))}
                  </div>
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

                {r.suggested_followups.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-hairline pt-2.5">
                    {r.suggested_followups.map((fq) => (
                      <button
                        key={fq}
                        type="button"
                        onClick={() => void askQuestion(fq)}
                        className="rounded-lg border border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:border-[#2563EB]/40 hover:text-[#2563EB] cursor-pointer"
                      >
                        {fq}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 rounded-xl border border-hairline bg-surface-muted/50 px-4 py-3 text-xs text-ink-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" aria-hidden="true" />
              Checking official document details…
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askQuestion(input);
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
                  ? "दस्तावेज़ों के बारे में पूछें…"
                  : lang === "bn"
                    ? "নথি সম্পর্কে জিজ্ঞাসা করুন…"
                    : "Ask about a document, format, or where to get it…"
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
          <p className="mt-1.5 text-[11px] text-ink-muted">
            Privacy tip: Never type Aadhaar, PAN, or bank account numbers here.
          </p>
        </form>
      </div>
    </div>
  );
}
