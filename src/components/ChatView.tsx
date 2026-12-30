import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import {
  pauseSpeaking,
  restartSpeaking,
  resumeSpeaking,
  speakTextMultilingual,
  splitSentences,
  stopSpeaking,
  type SpeechPlaybackState,
} from "../audio";
import { formatNumber, langLabel, speechLangCode, t } from "../i18n";
import { SyncedHighlightText } from "./SyncedHighlightText";
import { formatVerifiedDate, getSafeHostname as getHostname, safeHttpUrl } from "../utils/urls";
import type {
  ChatTurn,
  CitizenProfile,
  Lang,
  ProfileCompletion,
  StructuredChatReply,
  User,
} from "../types";

interface ChatViewProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  user: User | null;
  onSelectScheme: (slug: string) => void;
  onNavigateProfile?: () => void;
}

export function ChatView({
  lang,
  onLangChange,
  user,
  onSelectScheme,
  onNavigateProfile,
}: ChatViewProps) {
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [playbackState, setPlaybackState] = useState<SpeechPlaybackState>("idle");
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number>(-1);
  const [activeWordIdx, setActiveWordIdx] = useState<number>(-1);
  const [translatedPlayback, setTranslatedPlayback] = useState<Record<string, { lang: Lang; text: string }>>({});
  const [useProfileContext, setUseProfileContext] = useState(false);
  const [profileCompletionPct, setProfileCompletionPct] = useState<number>(0);
  const [aiConfigured, setAiConfigured] = useState<boolean>(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatSeqRef = useRef<number>(0);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ai_configured?: boolean } | null) => {
        if (d) setAiConfigured(Boolean(d.ai_configured));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setUseProfileContext(false);
      setProfileCompletionPct(0);
      return;
    }
    apiFetch<{ messages: ChatTurn[] }>("/api/chat/history")
      .then((res) => setMessages(res.messages || []))
      .catch(() => {});
    apiFetch<{ profile: CitizenProfile; completion?: ProfileCompletion }>("/api/profile")
      .then((res) => {
        setUseProfileContext(Boolean(res.profile?.chatbot_profile_consent));
        setProfileCompletionPct(res.completion?.percentage ?? 0);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const resetPlaybackUi = () => {
    setSpeakingId(null);
    setPlaybackState("idle");
    setActiveSentenceIdx(-1);
    setActiveWordIdx(-1);
  };

  useEffect(() => {
    stopSpeaking();
    resetPlaybackUi();
    setTranslatedPlayback({});
    setError("");
  }, [lang]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      stopSpeaking();
      mediaRecorderRef.current?.stop();
      recognitionRef.current?.stop();
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  /**
   * Builds spoken text joined by newlines so every rendered field matches
   * the exact sentence offsets computed during highlighted playback.
   */
  const buildSpokenText = (turn: ChatTurn): string => {
    const s = turn.structured;
    if (!s) return turn.content;
    const parts: string[] = [];
    if (s.direct_answer) parts.push(s.direct_answer);
    for (const kp of s.key_points || []) {
      if (kp && kp.trim()) parts.push(kp.trim());
    }
    for (const st of s.steps || []) {
      for (const f of [st.title, st.detail]) {
        if (f && f.trim()) parts.push(f.trim());
      }
    }
    for (const m of s.best_matches || []) {
      for (const f of [m.title, m.benefit_amount, m.why_it_fits, m.when_you_get_it, m.documents_needed, m.next_step]) {
        if (f && f.trim()) parts.push(f.trim());
      }
    }
    for (const c of s.need_to_check || []) {
      for (const f of [c.title, c.question_to_check]) {
        if (f && f.trim()) parts.push(f.trim());
      }
    }
    if (s.clarification_note && s.clarification_note.trim()) parts.push(s.clarification_note.trim());
    if (s.not_for_you_note && s.not_for_you_note.trim()) parts.push(s.not_for_you_note.trim());
    return parts.join("\n").trim() || turn.content;
  };

  const speakMessage = async (id: string, text: string, sourceLang?: Lang) => {
    setError("");
    if (speakingId === id && playbackState !== "idle") {
      stopSpeaking();
      resetPlaybackUi();
      return;
    }
    setSpeakingId(id);
    setPlaybackState("loading");
    setActiveSentenceIdx(-1);
    setActiveWordIdx(-1);
    await speakTextMultilingual({
      text,
      lang,
      sourceLang,
      allowTranslate: true,
      onStateChange: (nextState) => {
        setPlaybackState(nextState);
        if (nextState === "idle") {
          setSpeakingId((cur) => (cur === id ? null : cur));
          setActiveSentenceIdx(-1);
          setActiveWordIdx(-1);
        }
      },
      onResolvedText: (resolvedText, _sentences, translated) => {
        if (translated) {
          setTranslatedPlayback((prev) => ({
            ...prev,
            [id]: { lang, text: resolvedText },
          }));
        }
      },
      onSentenceChange: (idx) => setActiveSentenceIdx(idx),
      onWordChange: (_sIdx, wIdx) => setActiveWordIdx(wIdx),
      onEnd: () => {
        setSpeakingId((cur) => (cur === id ? null : cur));
        setPlaybackState("idle");
        setActiveSentenceIdx(-1);
        setActiveWordIdx(-1);
      },
      onError: (msg) => setError(msg),
    });
  };

  const renderAudioControls = (turn: ChatTurn, compact = false) => {
    const isCurrent = speakingId === turn.id && playbackState !== "idle";
    const baseBtnClass = compact
      ? "inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2 py-1 text-[11px] font-semibold text-ink transition-colors hover:border-accent hover:text-accent cursor-pointer"
      : "inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent cursor-pointer";

    if (!isCurrent) {
      return (
        <button
          type="button"
          onClick={() => speakMessage(turn.id, buildSpokenText(turn), turn.lang)}
          className={
            compact
              ? "inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline cursor-pointer"
              : "inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent cursor-pointer"
          }
        >
          <Volume2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          {t(lang, "chat.listen", { lang: currentLangName })}
        </button>
      );
    }

    return (
      <div className="inline-flex flex-wrap items-center gap-1.5" role="group" aria-label={t(lang, "chat.listening")}>
        {playbackState === "loading" ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent/25 bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {t(lang, "chat.preparing_audio")}
          </span>
        ) : playbackState === "playing" ? (
          <button
            type="button"
            onClick={() => pauseSpeaking()}
            className={`${baseBtnClass} border-accent/35 bg-accent-soft text-accent`}
            title={t(lang, "chat.pause")}
          >
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            {t(lang, "chat.pause")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => resumeSpeaking()}
            className={`${baseBtnClass} border-accent/35 bg-accent-soft text-accent`}
            title={t(lang, "chat.resume")}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {t(lang, "chat.resume")}
          </button>
        )}

        {playbackState !== "loading" && (
          <button
            type="button"
            onClick={() => void restartSpeaking()}
            className={baseBtnClass}
            title={t(lang, "chat.restart")}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t(lang, "chat.restart")}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            stopSpeaking();
            resetPlaybackUi();
          }}
          className={baseBtnClass}
          title={t(lang, "chat.stop")}
        >
          <Square className="h-3 w-3 fill-current" aria-hidden="true" />
          {t(lang, "chat.stop")}
        </button>

        {playbackState === "playing" && (
          <span className="ml-1 inline-flex items-center gap-1 text-[11px] font-medium text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" aria-hidden="true" />
            {t(lang, "chat.listening")}
          </span>
        )}
        {playbackState === "paused" && (
          <span className="ml-1 text-[11px] font-medium text-ink-muted">
            {t(lang, "chat.paused")}
          </span>
        )}
      </div>
    );
  };

  const toggleVoiceRecording = async () => {
    setError("");
    if (recording) {
      mediaRecorderRef.current?.stop();
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setRecording(false);
      return;
    }

    // Use browser SpeechRecognition directly when running without a server API key
    if (!aiConfigured) {
      const win = window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          maxAlternatives: number;
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: (() => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        };
        webkitSpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          maxAlternatives: number;
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: (() => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        };
      };
      const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!Recognition) {
        setError(t(lang, "chat.mic_unavailable"));
        return;
      }
      try {
        const rec = new Recognition();
        rec.lang = speechLangCode(lang);
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (ev) => {
          const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
          if (transcript) {
            setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        };
        rec.onerror = () => {
          setRecording(false);
          recognitionRef.current = null;
          setError(t(lang, "chat.mic_denied"));
        };
        rec.onend = () => {
          setRecording(false);
          recognitionRef.current = null;
        };
        recognitionRef.current = rec;
        rec.start();
        setRecording(true);
      } catch {
        setError(t(lang, "chat.mic_unavailable"));
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(t(lang, "chat.mic_unavailable"));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        chunksRef.current = [];
        if (blob.size < 256) return;

        setTranscribing(true);
        try {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const str = String(reader.result || "");
              const idx = str.indexOf(",");
              resolve(idx >= 0 ? str.slice(idx + 1) : str);
            };
            reader.onerror = () => reject(new Error(t(lang, "chat.recording_error")));
            reader.readAsDataURL(blob);
          });

          const res = await apiFetch<{ transcript: string }>("/api/speech/transcribe", {
            method: "POST",
            body: JSON.stringify({
              data_base64: base64Data,
              mime_type: (blob.type || "audio/webm").split(";")[0],
              lang,
            }),
          });
          setInput((prev) => (prev ? `${prev} ${res.transcript}` : res.transcript));
        } catch (err) {
          setError(err instanceof Error ? err.message : t(lang, "chat.transcribe_error"));
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError(t(lang, "chat.mic_denied"));
    }
  };

  const cancelPendingRequest = () => {
    chatSeqRef.current += 1;
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setLoading(false);
  };

  const sendMessage = async (textOverride?: string) => {
    const question = (textOverride ?? input).trim();
    if (!question || loading) return;
    setInput("");
    setError("");

    const seq = ++chatSeqRef.current;
    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    const userTurn: ChatTurn = {
      id: `local-u-${Date.now()}`,
      role: "user",
      content: question,
      lang,
    };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await apiFetch<{
        answer: string;
        lang?: Lang;
        cited_slugs: string[];
        cited_schemes: { slug: string; title: string; benefit_amount: string; source_url: string }[];
        structured?: StructuredChatReply;
        profile_used?: boolean;
      }>("/api/chat", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          message: question,
          lang,
          use_profile: user ? useProfileContext : false,
          history: messages
            .slice(-6)
            .filter((m) => m.content.trim().length > 0)
            .map((m) => ({
              role: m.role,
              content: m.content,
              ...(m.role === "assistant" && m.cited_slugs?.length
                ? { cited_slugs: m.cited_slugs.slice(0, 8) }
                : {}),
            })),
        }),
      });

      if (seq !== chatSeqRef.current) return;

      const assistantLang = res.lang || lang;
      const assistantTurn: ChatTurn = {
        id: `local-a-${Date.now()}`,
        role: "assistant",
        content: res.answer,
        lang: assistantLang,
        cited_slugs: res.cited_slugs,
        cited_schemes: res.cited_schemes,
        structured: res.structured,
        profile_used: res.profile_used,
      };
      setMessages((prev) => [...prev, assistantTurn]);
      if (user?.settings.read_aloud) {
        speakMessage(assistantTurn.id, buildSpokenText(assistantTurn), assistantLang);
      }
    } catch (err) {
      if (seq !== chatSeqRef.current) return;
      setInput((cur) => (cur.trim() ? cur : question));
      setError(err instanceof Error ? err.message : t(lang, "chat.assistant_error"));
    } finally {
      if (seq === chatSeqRef.current) {
        chatAbortRef.current = null;
        setLoading(false);
      }
    }
  };

  const clearHistory = async () => {
    stopSpeaking();
    if (user) {
      try {
        await apiFetch("/api/chat/history", { method: "DELETE" });
      } catch {
        // ignore
      }
    }
    setMessages([]);
  };

  const currentLangName = langLabel(lang);
  const prompts = [
    t(lang, "chat.prompt_1"),
    t(lang, "chat.prompt_2"),
    t(lang, "chat.prompt_3"),
    t(lang, "chat.prompt_4"),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {t(lang, "chat.page_title")}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t(lang, "chat.page_subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg bg-surface-muted p-0.5">
            {(
              [
                { id: "en", label: t(lang, "common.lang_en") },
                { id: "hi", label: t(lang, "common.lang_hi") },
                { id: "bn", label: t(lang, "common.lang_bn") },
              ] as const
            ).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  stopSpeaking();
                  resetPlaybackUi();
                  onLangChange(l.id);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  lang === l.id ? "bg-surface text-ink shadow-xs" : "text-ink-secondary"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t(lang, "chat.clear")}
            </button>
          )}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Conversation Area */}
        <div className="flex min-h-[540px] flex-col rounded-xl border border-hairline bg-surface lg:col-span-8">
          <div ref={scrollContainerRef} className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col justify-center py-8">
                <p className="font-display text-lg font-semibold text-ink sm:text-xl">
                  {t(lang, "chat.empty_title", { lang: currentLangName })}
                </p>
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-ink-secondary">
                  {t(lang, "chat.empty_sub")}
                </p>
                <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {prompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => sendMessage(p)}
                      className="rounded-xl border border-hairline bg-canvas p-3.5 text-left text-sm leading-snug text-ink transition-colors hover:border-accent hover:bg-accent-soft/40 cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => {
                if (m.role === "user") {
                  return (
                    <div key={m.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-xl bg-accent px-4 py-3 text-sm leading-relaxed text-white whitespace-pre-wrap">
                        {m.content}
                      </div>
                    </div>
                  );
                }

                const s = m.structured;
                const portalUrl = safeHttpUrl(s?.official_portal_url);
                const isMsgActive = speakingId === m.id && playbackState !== "idle";
                const isMsgPaused = isMsgActive && playbackState === "paused";
                const trInfo = translatedPlayback[m.id];
                const usingTranslatedOverlay = Boolean(trInfo && trInfo.lang === lang);
                const highlightInline = isMsgActive && !usingTranslatedOverlay;

                if (!s) {
                  const displayBody = usingTranslatedOverlay && trInfo ? trInfo.text : m.content;
                  return (
                    <div key={m.id} className="flex flex-col items-start gap-2">
                      <div className="max-w-[92%] rounded-xl border border-hairline bg-canvas px-4 py-3.5 text-sm leading-relaxed text-ink whitespace-pre-wrap">
                        {usingTranslatedOverlay && (
                          <span className="mb-1.5 block text-[11px] font-semibold text-accent">
                            {t(lang, "chat.translated_for_audio", { lang: currentLangName })}
                          </span>
                        )}
                        <SyncedHighlightText
                          text={displayBody}
                          isActive={isMsgActive}
                          isPaused={isMsgPaused}
                          activeSentenceIndex={activeSentenceIdx}
                          activeWordIndex={activeWordIdx}
                          sentenceOffset={0}
                          scrollContainerRef={scrollContainerRef}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        {renderAudioControls(m, true)}
                        {(m.cited_schemes?.length
                          ? m.cited_schemes
                          : (m.cited_slugs || []).map((slug) => ({ slug, title: slug }))
                        ).map((c) => (
                          <button
                            key={c.slug}
                            type="button"
                            onClick={() => onSelectScheme(c.slug)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-accent hover:underline cursor-pointer"
                          >
                            {c.title}
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }

                // Precompute exact sentence offsets matching buildSpokenText(m)
                let runningOffset = 0;
                const claimOffset = (field?: string): number => {
                  const start = runningOffset;
                  if (field && field.trim()) {
                    runningOffset += splitSentences(field.trim()).length;
                  }
                  return start;
                };
                const directAnswerOffset = claimOffset(s.direct_answer);
                const keyPointOffsets = (s.key_points || []).map((kp) => claimOffset(kp));
                const stepOffsets = (s.steps || []).map((st) => ({
                  title: claimOffset(st.title),
                  detail: claimOffset(st.detail),
                }));
                const bestMatchOffsets = (s.best_matches || []).map((item) => ({
                  title: claimOffset(item.title),
                  benefit_amount: claimOffset(item.benefit_amount),
                  why_it_fits: claimOffset(item.why_it_fits),
                  when_you_get_it: claimOffset(item.when_you_get_it),
                  documents_needed: claimOffset(item.documents_needed),
                  next_step: claimOffset(item.next_step),
                }));
                const needCheckOffsets = (s.need_to_check || []).map((chk) => ({
                  title: claimOffset(chk.title),
                  question_to_check: claimOffset(chk.question_to_check),
                }));
                const clarificationOffset = claimOffset(s.clarification_note);
                const notForYouOffset = claimOffset(s.not_for_you_note);

                const hasVerifiedSources = Boolean(
                  (s.retrieved_sources && s.retrieved_sources.length > 0) ||
                    (s.best_matches && s.best_matches.length > 0) ||
                    (s.need_to_check && s.need_to_check.length > 0)
                );

                return (
                  <div key={m.id} className="w-full space-y-4">
                    {/* Direct Plain-Language Answer + Listen Controls */}
                    <div className="rounded-xl border border-hairline bg-canvas p-4 sm:p-5">
                      <p className="text-[15px] leading-relaxed text-ink">
                        <SyncedHighlightText
                          text={s.direct_answer}
                          isActive={highlightInline}
                          isPaused={isMsgPaused}
                          activeSentenceIndex={activeSentenceIdx}
                          activeWordIndex={activeWordIdx}
                          sentenceOffset={directAnswerOffset}
                          scrollContainerRef={scrollContainerRef}
                        />
                      </p>
                      {s.categories_explored && s.categories_explored.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-ink-muted mr-1">
                            {t(lang, "chat.categories_label")}:
                          </span>
                          {s.categories_explored.map((cat) => (
                            <span
                              key={cat}
                              className="inline-flex items-center rounded-md border border-hairline bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary"
                            >
                              {cat}
                            </span>
                          ))}
                        </div>
                      )}
                      {s.unverified_notice && (
                        <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                          {s.unverified_notice}
                        </p>
                      )}
                      {usingTranslatedOverlay && trInfo && (
                        <div className="mt-3 rounded-lg border border-accent/20 bg-accent-soft/40 p-3 text-sm leading-relaxed text-ink">
                          <span className="mb-1 block text-[11px] font-semibold text-accent">
                            {t(lang, "chat.translated_for_audio", { lang: currentLangName })}
                          </span>
                          <SyncedHighlightText
                            text={trInfo.text}
                            isActive={isMsgActive}
                            isPaused={isMsgPaused}
                            activeSentenceIndex={activeSentenceIdx}
                            activeWordIndex={activeWordIdx}
                            sentenceOffset={0}
                            scrollContainerRef={scrollContainerRef}
                          />
                        </div>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-hairline pt-3">
                        {renderAudioControls(m, false)}
                        <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                          <ShieldCheck
                            className={`h-3.5 w-3.5 ${hasVerifiedSources ? "text-ok" : "text-ink-muted"}`}
                            aria-hidden="true"
                          />
                          {s.is_general_info && !hasVerifiedSources
                            ? t(lang, "chat.general_info_badge")
                            : hasVerifiedSources
                              ? t(lang, "chat.verified_rules")
                              : t(lang, "chat.general_info_badge")}
                        </span>
                        {s.is_general_info && hasVerifiedSources && (
                          <span className="inline-flex items-center rounded-md border border-hairline bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                            {t(lang, "chat.general_info_badge")}
                          </span>
                        )}
                        {m.profile_used && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                            {t(lang, "chat.profile_used_badge")}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Key Points */}
                    {s.key_points && s.key_points.length > 0 && (
                      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-5">
                        <p className="text-xs font-semibold text-ink">
                          {t(lang, "chat.key_points_label")}
                        </p>
                        <ul className="mt-2.5 space-y-2 text-sm leading-relaxed text-ink-secondary list-disc pl-5">
                          {s.key_points.map((kp, kpIdx) => (
                            <li key={`${m.id}-kp-${kpIdx}`}>
                              <SyncedHighlightText
                                text={kp}
                                isActive={highlightInline}
                                isPaused={isMsgPaused}
                                activeSentenceIndex={activeSentenceIdx}
                                activeWordIndex={activeWordIdx}
                                sentenceOffset={keyPointOffsets[kpIdx]}
                                scrollContainerRef={scrollContainerRef}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Comparison Table */}
                    {s.comparison_table &&
                      s.comparison_table.headers?.length > 1 &&
                      s.comparison_table.rows?.length > 0 && (
                        <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-5">
                          <p className="text-xs font-semibold text-ink">
                            {t(lang, "chat.comparison_label")}
                          </p>
                          <div className="mt-3 overflow-x-auto rounded-lg border border-hairline">
                            <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                              <thead className="bg-canvas text-ink">
                                <tr>
                                  {s.comparison_table.headers.map((header, hIdx) => (
                                    <th
                                      key={`${m.id}-th-${hIdx}`}
                                      className="border-b border-hairline px-3 py-2.5 font-semibold align-top"
                                    >
                                      {header}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-hairline bg-surface text-ink-secondary">
                                {s.comparison_table.rows.map((row, rIdx) => (
                                  <tr key={`${m.id}-tr-${rIdx}`}>
                                    {s.comparison_table!.headers.map((_, cIdx) => (
                                      <td
                                        key={`${m.id}-td-${rIdx}-${cIdx}`}
                                        className={`px-3 py-2.5 align-top leading-relaxed ${
                                          cIdx === 0 ? "font-semibold text-ink bg-canvas/50 whitespace-nowrap" : ""
                                        }`}
                                      >
                                        {row[cIdx] ?? "—"}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                    {/* Step-by-Step Guidance */}
                    {s.steps && s.steps.length > 0 && (
                      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-5">
                        <p className="text-xs font-semibold text-ink">
                          {t(lang, "chat.steps_label")}
                        </p>
                        <ol className="mt-3 space-y-3">
                          {s.steps.map((st, stIdx) => (
                            <li key={`${m.id}-st-${stIdx}`} className="flex gap-3 text-sm leading-relaxed">
                              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-accent/25 bg-accent-soft font-mono-num text-[11px] font-semibold text-accent">
                                {stIdx + 1}
                              </span>
                              <div className="space-y-0.5">
                                <p className="font-semibold text-ink">
                                  <SyncedHighlightText
                                    text={st.title}
                                    isActive={highlightInline}
                                    isPaused={isMsgPaused}
                                    activeSentenceIndex={activeSentenceIdx}
                                    activeWordIndex={activeWordIdx}
                                    sentenceOffset={stepOffsets[stIdx].title}
                                    scrollContainerRef={scrollContainerRef}
                                  />
                                </p>
                                {st.detail && (
                                  <p className="text-xs leading-relaxed text-ink-secondary">
                                    <SyncedHighlightText
                                      text={st.detail}
                                      isActive={highlightInline}
                                      isPaused={isMsgPaused}
                                      activeSentenceIndex={activeSentenceIdx}
                                      activeWordIndex={activeWordIdx}
                                      sentenceOffset={stepOffsets[stIdx].detail}
                                      scrollContainerRef={scrollContainerRef}
                                    />
                                  </p>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {/* Best Match Cards */}
                    {s.best_matches?.length > 0 && (
                      <div className="space-y-3">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ok">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {t(lang, "chat.best_match")}
                        </p>
                        {s.best_matches.map((item, bmIdx) => {
                          const offsets = bestMatchOffsets[bmIdx];
                          const itemUrl = safeHttpUrl(item.apply_url || item.source_url);
                          const sourceUrl = safeHttpUrl(item.source_url);
                          const host = item.source_name || getHostname(item.source_url || item.apply_url);
                          const statusTone =
                            item.eligibility_code === "eligible"
                              ? "text-ok bg-ok-soft border-ok/20"
                              : item.eligibility_code === "ineligible"
                                ? "text-danger bg-danger-soft border-danger/20"
                                : "text-warn bg-warn-soft border-warn/20";
                          return (
                            <div
                              key={item.slug}
                              className="rounded-xl border border-hairline bg-surface p-4 sm:p-5"
                            >
                              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between">
                                <div className="space-y-1">
                                  <h3 className="font-display text-base font-semibold text-ink">
                                    <SyncedHighlightText
                                      text={item.title}
                                      isActive={highlightInline}
                                      isPaused={isMsgPaused}
                                      activeSentenceIndex={activeSentenceIdx}
                                      activeWordIndex={activeWordIdx}
                                      sentenceOffset={offsets.title}
                                      scrollContainerRef={scrollContainerRef}
                                    />
                                  </h3>
                                  {item.eligibility_status && (
                                    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusTone}`}>
                                      {item.eligibility_code === "eligible" ? (
                                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                      ) : (
                                        <Clock className="h-3 w-3" aria-hidden="true" />
                                      )}
                                      {t(lang, "chat.status_label")}: {item.eligibility_status}
                                    </span>
                                  )}
                                </div>
                                <p className="font-mono-num text-sm font-semibold text-accent shrink-0">
                                  <SyncedHighlightText
                                    text={item.benefit_amount}
                                    isActive={highlightInline}
                                    isPaused={isMsgPaused}
                                    activeSentenceIndex={activeSentenceIdx}
                                    activeWordIndex={activeWordIdx}
                                    sentenceOffset={offsets.benefit_amount}
                                    scrollContainerRef={scrollContainerRef}
                                  />
                                </p>
                              </div>

                              <dl className="mt-3 space-y-2.5 text-sm leading-relaxed">
                                <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-12 sm:gap-3">
                                  <dt className="text-xs font-medium text-ink-muted sm:col-span-3 sm:pt-0.5">
                                    {t(lang, "chat.why_fits")}
                                  </dt>
                                  <dd className="text-ink sm:col-span-9">
                                    <SyncedHighlightText
                                      text={item.why_it_fits}
                                      isActive={highlightInline}
                                      isPaused={isMsgPaused}
                                      activeSentenceIndex={activeSentenceIdx}
                                      activeWordIndex={activeWordIdx}
                                      sentenceOffset={offsets.why_it_fits}
                                      scrollContainerRef={scrollContainerRef}
                                    />
                                  </dd>
                                </div>
                                <div className="grid grid-cols-1 gap-0.5 border-t border-hairline pt-2 sm:grid-cols-12 sm:gap-3">
                                  <dt className="text-xs font-medium text-ink-muted sm:col-span-3 sm:pt-0.5">
                                    {t(lang, "chat.when_get")}
                                  </dt>
                                  <dd className="text-ink sm:col-span-9">
                                    <SyncedHighlightText
                                      text={item.when_you_get_it}
                                      isActive={highlightInline}
                                      isPaused={isMsgPaused}
                                      activeSentenceIndex={activeSentenceIdx}
                                      activeWordIndex={activeWordIdx}
                                      sentenceOffset={offsets.when_you_get_it}
                                      scrollContainerRef={scrollContainerRef}
                                    />
                                  </dd>
                                </div>
                                <div className="grid grid-cols-1 gap-0.5 border-t border-hairline pt-2 sm:grid-cols-12 sm:gap-3">
                                  <dt className="text-xs font-medium text-ink-muted sm:col-span-3 sm:pt-0.5">
                                    {t(lang, "chat.docs_needed")}
                                  </dt>
                                  <dd className="text-ink-secondary sm:col-span-9">
                                    <SyncedHighlightText
                                      text={item.documents_needed}
                                      isActive={highlightInline}
                                      isPaused={isMsgPaused}
                                      activeSentenceIndex={activeSentenceIdx}
                                      activeWordIndex={activeWordIdx}
                                      sentenceOffset={offsets.documents_needed}
                                      scrollContainerRef={scrollContainerRef}
                                    />
                                  </dd>
                                </div>
                                <div className="grid grid-cols-1 gap-0.5 border-t border-hairline pt-2 sm:grid-cols-12 sm:gap-3">
                                  <dt className="text-xs font-medium text-ink-muted sm:col-span-3 sm:pt-0.5">
                                    {t(lang, "chat.procedure_label")}
                                  </dt>
                                  <dd className="text-ink sm:col-span-9">
                                    <SyncedHighlightText
                                      text={item.next_step}
                                      isActive={highlightInline}
                                      isPaused={isMsgPaused}
                                      activeSentenceIndex={activeSentenceIdx}
                                      activeWordIndex={activeWordIdx}
                                      sentenceOffset={offsets.next_step}
                                      scrollContainerRef={scrollContainerRef}
                                    />
                                  </dd>
                                </div>
                                {item.deadline_info && (
                                  <div className="grid grid-cols-1 gap-0.5 border-t border-hairline pt-2 sm:grid-cols-12 sm:gap-3">
                                    <dt className="text-xs font-medium text-warn sm:col-span-3 sm:pt-0.5">
                                      {t(lang, "chat.deadline_label")}
                                    </dt>
                                    <dd className="text-xs text-ink-secondary sm:col-span-9">{item.deadline_info}</dd>
                                  </div>
                                )}
                                {item.discrepancy_note && (
                                  <div className="grid grid-cols-1 gap-0.5 border-t border-hairline pt-2 sm:grid-cols-12 sm:gap-3">
                                    <dt className="text-xs font-medium text-warn sm:col-span-3 sm:pt-0.5">
                                      {t(lang, "chat.discrepancy_label")}
                                    </dt>
                                    <dd className="text-xs text-ink-secondary sm:col-span-9">{item.discrepancy_note}</dd>
                                  </div>
                                )}
                                {(host || item.last_verified_date) && (
                                  <div className="grid grid-cols-1 gap-0.5 border-t border-hairline pt-2 sm:grid-cols-12 sm:gap-3">
                                    <dt className="text-xs font-medium text-ink-muted sm:col-span-3 sm:pt-0.5">
                                      {t(lang, "chat.source_label")}
                                    </dt>
                                    <dd className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary sm:col-span-9">
                                      {sourceUrl ? (
                                        <a
                                          href={sourceUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="font-medium text-accent hover:underline"
                                        >
                                          {host || getHostname(sourceUrl)}
                                        </a>
                                      ) : (
                                        <span>{host || "myScheme.gov.in"}</span>
                                      )}
                                      {item.last_verified_date && (
                                        <span className="text-ink-muted">
                                          · {t(lang, "chat.last_verified_label")}: <span className="font-mono-num">{item.last_verified_date}</span>
                                        </span>
                                      )}
                                    </dd>
                                  </div>
                                )}
                              </dl>

                              <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-hairline pt-3">
                                <button
                                  type="button"
                                  onClick={() => onSelectScheme(item.slug)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-solid px-3.5 py-2 text-xs font-semibold text-solid-ink transition-colors hover:bg-solid-hover cursor-pointer"
                                >
                                  {t(lang, "chat.open_details")}
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                {itemUrl && (
                                  <a
                                    href={itemUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                                  >
                                    {t(lang, "chat.apply_link_label")} ({getHostname(itemUrl) || "gov.in"})
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* May Also Apply — Additional Verification Required */}
                    {s.need_to_check?.length > 0 && (
                      <div className="rounded-xl border border-hairline bg-canvas/70 p-4">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-warn">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {t(lang, "chat.need_check")}
                        </p>
                        <ul className="mt-3 divide-y divide-hairline">
                          {s.need_to_check.map((chk, chkIdx) => {
                            const chkOffsets = needCheckOffsets[chkIdx];
                            const chkUrl = safeHttpUrl(chk.apply_url || chk.source_url);
                            const chkHost = chk.source_name || getHostname(chk.source_url || chk.apply_url);
                            return (
                              <li key={chk.slug} className="space-y-2 py-3 first:pt-0 last:pb-0">
                                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                                  <div className="space-y-1 text-sm">
                                    <p className="font-semibold text-ink">
                                      <SyncedHighlightText
                                        text={chk.title}
                                        isActive={highlightInline}
                                        isPaused={isMsgPaused}
                                        activeSentenceIndex={activeSentenceIdx}
                                        activeWordIndex={activeWordIdx}
                                        sentenceOffset={chkOffsets.title}
                                        scrollContainerRef={scrollContainerRef}
                                      />
                                      {chk.benefit_amount && (
                                        <span className="ml-2 font-mono-num text-xs font-medium text-accent">
                                          {chk.benefit_amount}
                                        </span>
                                      )}
                                    </p>
                                    {chk.eligibility_status && (
                                      <span className="inline-flex items-center gap-1 rounded-md border border-warn/25 bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">
                                        {chk.eligibility_status}
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onSelectScheme(chk.slug)}
                                    className="inline-flex items-center gap-1 self-start text-xs font-semibold text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {t(lang, "chat.open_details")}
                                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>
                                <p className="text-xs leading-relaxed text-ink-secondary">
                                  <SyncedHighlightText
                                    text={chk.question_to_check}
                                    isActive={highlightInline}
                                    isPaused={isMsgPaused}
                                    activeSentenceIndex={activeSentenceIdx}
                                    activeWordIndex={activeWordIdx}
                                    sentenceOffset={chkOffsets.question_to_check}
                                    scrollContainerRef={scrollContainerRef}
                                  />
                                </p>
                                {chk.documents_needed && (
                                  <p className="text-xs leading-relaxed text-ink-secondary">
                                    <span className="font-medium text-ink-muted">{t(lang, "chat.docs_needed")}: </span>
                                    {chk.documents_needed}
                                  </p>
                                )}
                                {chk.next_step && (
                                  <p className="text-xs leading-relaxed text-ink-secondary">
                                    <span className="font-medium text-ink-muted">{t(lang, "chat.procedure_label")}: </span>
                                    {chk.next_step}
                                  </p>
                                )}
                                {chk.deadline_info && (
                                  <p className="text-[11px] leading-relaxed text-warn">
                                    <span className="font-medium">{t(lang, "chat.deadline_label")}: </span>
                                    {chk.deadline_info}
                                  </p>
                                )}
                                {chk.discrepancy_note && (
                                  <p className="text-[11px] leading-relaxed text-warn">
                                    <span className="font-medium">{t(lang, "chat.discrepancy_label")}: </span>
                                    {chk.discrepancy_note}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                                  {chkHost && (
                                    <span>
                                      {t(lang, "chat.source_label")}: {chkHost}
                                    </span>
                                  )}
                                  {chk.last_verified_date && (
                                    <span>
                                      · {t(lang, "chat.last_verified_label")}: <span className="font-mono-num">{chk.last_verified_date}</span>
                                    </span>
                                  )}
                                  {chkUrl && (
                                    <a
                                      href={chkUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                                    >
                                      {t(lang, "chat.apply_link_label")}
                                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                    </a>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {/* Smart Clarification Note */}
                    {s.clarification_note && (
                      <div className="rounded-xl border border-accent/20 bg-accent-soft/35 p-3.5 text-xs leading-relaxed text-ink">
                        <span className="font-semibold text-accent">{t(lang, "chat.clarification_label")}: </span>
                        <SyncedHighlightText
                          text={s.clarification_note}
                          isActive={highlightInline}
                          isPaused={isMsgPaused}
                          activeSentenceIndex={activeSentenceIdx}
                          activeWordIndex={activeWordIdx}
                          sentenceOffset={clarificationOffset}
                          scrollContainerRef={scrollContainerRef}
                        />
                      </div>
                    )}

                    {/* Quiet Reassuring Note on Excluded Irrelevant Schemes */}
                    {s.not_for_you_note && (
                      <div className="border-t border-hairline pt-3 text-xs leading-relaxed text-ink-secondary">
                        <span className="font-semibold text-ink">{t(lang, "chat.left_out_title")}: </span>
                        <SyncedHighlightText
                          text={s.not_for_you_note}
                          isActive={highlightInline}
                          isPaused={isMsgPaused}
                          activeSentenceIndex={activeSentenceIdx}
                          activeWordIndex={activeWordIdx}
                          sentenceOffset={notForYouOffset}
                          scrollContainerRef={scrollContainerRef}
                        />
                      </div>
                    )}

                    {/* Preliminary vs Official Confirmation Disclaimer */}
                    {s.disclaimer && (
                      <p className="text-[11px] leading-relaxed text-ink-muted italic">
                        {s.disclaimer}
                      </p>
                    )}

                    {/* Retrieved Official Sources Summary */}
                    {s.retrieved_sources && s.retrieved_sources.length > 0 && (
                      <div className="border-t border-hairline pt-3 text-[11px] leading-relaxed text-ink-muted">
                        <span className="font-semibold text-ink-secondary">{t(lang, "chat.sources_checked_label")}: </span>
                        {s.retrieved_sources.map((ref, idx) => (
                          <span key={ref.slug}>
                            {idx > 0 ? " · " : ""}
                            <button
                              type="button"
                              onClick={() => onSelectScheme(ref.slug)}
                              className="font-medium text-ink-secondary hover:text-accent hover:underline cursor-pointer"
                            >
                              {ref.title}
                            </button>
                            {(() => {
                              const host = getHostname(ref.source_url);
                              const date = formatVerifiedDate(ref.last_verified_date, lang);
                              const meta = [host, date].filter(Boolean).join(", ");
                              return meta ? <span className="ml-1 font-mono-num">({meta})</span> : null;
                            })()}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Official Portal Note */}
                    {s.official_portal_note && (
                      <p className="text-xs leading-relaxed text-ink-muted">
                        {s.official_portal_note}
                        {portalUrl && (
                          <>
                            {" "}
                            <a
                              href={portalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                            >
                              {getHostname(portalUrl)}
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </>
                        )}
                      </p>
                    )}

                    {/* Tappable Follow-Up Questions */}
                    {s.follow_up_questions?.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          {t(lang, "chat.tap_to_reply")}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {s.follow_up_questions.map((q) => (
                            <button
                              key={q}
                              type="button"
                              disabled={loading}
                              onClick={() => sendMessage(q)}
                              className="rounded-lg border border-hairline bg-surface px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:border-accent hover:bg-accent-soft/50 hover:text-accent disabled:opacity-50 cursor-pointer"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {loading && (
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-xl border border-hairline bg-canvas px-4 py-3 text-sm text-ink-secondary">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                  {t(lang, "chat.checking")}
                </div>
                <button
                  type="button"
                  onClick={cancelPendingRequest}
                  className="inline-flex items-center rounded-lg border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink-secondary hover:border-danger hover:text-danger transition-colors cursor-pointer"
                >
                  {lang === "hi" ? "रोकें" : lang === "bn" ? "থামান" : "Cancel"}
                </button>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="border-t border-hairline bg-danger-soft px-5 py-2.5 text-xs font-medium text-danger">
              {error}
            </div>
          )}

          {/* Consented Profile Context Bar */}
          {user && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-canvas/70 px-4 py-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
                <input
                  type="checkbox"
                  checked={useProfileContext}
                  onChange={(e) => setUseProfileContext(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-hairline accent-[var(--color-accent)]"
                />
                <span className="font-medium">{t(lang, "chat.use_profile_label")}</span>
                <span className="text-[11px] text-ink-muted">
                  ({t(lang, "chat.use_profile_hint", { pct: formatNumber(lang, profileCompletionPct) })})
                </span>
              </label>
              {onNavigateProfile && (
                <button
                  type="button"
                  onClick={onNavigateProfile}
                  className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                >
                  {t(lang, "chat.use_profile_edit")}
                </button>
              )}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 border-t border-hairline p-3 sm:p-4"
          >
            <button
              type="button"
              disabled={transcribing}
              onClick={toggleVoiceRecording}
              title={t(lang, "chat.speak_title", { lang: currentLangName })}
              aria-label={recording ? t(lang, "chat.stop_record_aria") : t(lang, "chat.record_aria", { lang: currentLangName })}
              className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 transition-colors cursor-pointer ${
                recording
                  ? "border-danger bg-danger-soft text-danger"
                  : "border-hairline bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              {transcribing ? (
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
              ) : recording ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              <span className="hidden text-xs font-medium sm:inline">
                {transcribing ? t(lang, "chat.transcribing") : recording ? t(lang, "chat.stop") : currentLangName}
              </span>
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t(lang, "chat.placeholder")}
              className="h-11 flex-1 rounded-lg border border-hairline bg-surface px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {t(lang, "chat.send")}
            </button>
          </form>
        </div>

        {/* Context Sidebar */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="border-t border-hairline pt-4">
            <h2 className="font-display text-sm font-semibold text-ink">{t(lang, "chat.sidebar_guard_title")}</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              {t(lang, "chat.sidebar_guard_body")}
            </p>
          </div>
          <div className="border-t border-hairline pt-4">
            <h2 className="font-display text-sm font-semibold text-ink">{t(lang, "chat.sidebar_voice_title")}</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              {t(lang, "chat.sidebar_voice_body")}
            </p>
          </div>
          {!user && (
            <div className="border-t border-hairline pt-4">
              <h2 className="font-display text-sm font-semibold text-ink">{t(lang, "chat.sidebar_account_title")}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                {t(lang, "chat.sidebar_account_body")}
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
