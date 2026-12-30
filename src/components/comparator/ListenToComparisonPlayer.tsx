import {
  AlertCircle,
  Gauge,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api";
import { bcp47ForLang } from "../../audio";
import type { ComparisonVoiceScript, Lang, VoiceExplanationSection } from "../../types";

interface ListenToComparisonPlayerProps {
  slugs: string[];
  defaultLang: Lang;
  autoPlaySignal: number;
  onClose?: () => void;
}

type PlayerStatus = "idle" | "loading_script" | "loading_audio" | "playing" | "paused" | "ended" | "error";

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

const UI_COPY: Record<
  Lang,
  {
    kicker: string;
    heading: string;
    play: string;
    pause: string;
    resume: string;
    stop: string;
    replay: string;
    speed: string;
    language: string;
    transcript: string;
    clickToJump: string;
    loadingScript: string;
    loadingAudio: string;
    playingSection: string;
    pausedLabel: string;
    readyLabel: string;
    finishedLabel: string;
    engineAi: string;
    engineBrowser: string;
    noBrowserSupport: string;
    noVoiceForLang: string;
    audioFailed: string;
    scriptFailed: string;
    privacyFallback: string;
    closeLabel: string;
    langNames: Record<Lang, string>;
  }
> = {
  en: {
    kicker: "AI Voice Assistant",
    heading: "Listen to Comparison",
    play: "Play",
    pause: "Pause",
    resume: "Resume",
    stop: "Stop",
    replay: "Replay",
    speed: "Speed",
    language: "Voice Language",
    transcript: "Transcript (Read Along)",
    clickToJump: "Tap any section to listen from there",
    loadingScript: "Preparing simple spoken explanation...",
    loadingAudio: "Generating clear audio...",
    playingSection: "Now speaking section",
    pausedLabel: "Paused",
    readyLabel: "Ready to play",
    finishedLabel: "Finished reading comparison",
    engineAi: "Gemini AI Voice",
    engineBrowser: "Device Speech Voice",
    noBrowserSupport:
      "Voice playback is not supported in this browser. You can still read the full simple-language transcript below.",
    noVoiceForLang:
      "An English voice is not currently installed on this device or browser. You can read the transcript below or try another language.",
    audioFailed:
      "Could not play audio right now. Please try again or read the full transcript below.",
    scriptFailed: "Could not prepare the spoken comparison right now. Please try again.",
    privacyFallback: "Your personal profile details are never sent to voice-generation services.",
    closeLabel: "Close audio player",
    langNames: { en: "English", hi: "हिन्दी", bn: "বাংলা" },
  },
  hi: {
    kicker: "AI वॉइस सहायक",
    heading: "तुलना सुनें",
    play: "चलाएँ",
    pause: "रोकें",
    resume: "फिर से चलाएँ",
    stop: "बंद करें",
    replay: "दोबारा सुनें",
    speed: "गति",
    language: "आवाज़ की भाषा",
    transcript: "साथ-साथ पढ़ें (लिखित पाठ)",
    clickToJump: "किसी भी भाग से सुनने के लिए उस पर क्लिक करें",
    loadingScript: "सरल भाषा में बोलकर समझाने की तैयारी हो रही है...",
    loadingAudio: "स्पष्ट ऑडियो तैयार किया जा रहा है...",
    playingSection: "अभी चल रहा भाग",
    pausedLabel: "रुका हुआ है",
    readyLabel: "सुनने के लिए तैयार",
    finishedLabel: "पूरी तुलना समाप्त हुई",
    engineAi: "Gemini AI आवाज़",
    engineBrowser: "डिवाइस वॉइस",
    noBrowserSupport:
      "इस ब्राउज़र में वॉइस प्लेबैक समर्थित नहीं है। आप नीचे पूरा सरल लिखित विवरण पढ़ सकते हैं।",
    noVoiceForLang:
      "इस डिवाइस या ब्राउज़र पर हिन्दी आवाज़ (hi-IN) उपलब्ध नहीं है। आप नीचे पूरा पाठ पढ़ सकते हैं या डिवाइस में हिन्दी वॉइस पैक चालू करें।",
    audioFailed: "अभी ऑडियो चलाया नहीं जा सका। कृपया पुनः प्रयास करें या नीचे पूरा पाठ पढ़ें।",
    scriptFailed: "अभी बोलने वाला सारांश तैयार नहीं हो सका। कृपया पुनः प्रयास करें।",
    privacyFallback: "आपकी व्यक्तिगत प्रोफ़ाइल जानकारी वॉइस सेवा को नहीं भेजी जाती है।",
    closeLabel: "ऑडियो प्लेयर बंद करें",
    langNames: { en: "English", hi: "हिन्दी", bn: "বাংলা" },
  },
  bn: {
    kicker: "AI ভয়েস সহায়ক",
    heading: "তুলনা শুনুন",
    play: "শুনুন",
    pause: "থামান",
    resume: "আবার শুরু করুন",
    stop: "বন্ধ করুন",
    replay: "পুনরায় শুনুন",
    speed: "গতি",
    language: "কণ্ঠের ভাষা",
    transcript: "একসাথে পড়ুন (লিখিত বিবরণ)",
    clickToJump: "যেকোনো অংশ থেকে শুনতে সেটিতে ট্যাপ করুন",
    loadingScript: "সহজ ভাষায় অডিও ব্যাখ্যা তৈরি হচ্ছে...",
    loadingAudio: "স্পষ্ট অডিও তৈরি করা হচ্ছে...",
    playingSection: "এখন শোনানো হচ্ছে অংশ",
    pausedLabel: "বিরতি দেওয়া হয়েছে",
    readyLabel: "শোনার জন্য প্রস্তুত",
    finishedLabel: "পুরো তুলনা শেষ হয়েছে",
    engineAi: "Gemini AI কণ্ঠস্বর",
    engineBrowser: "ডিভাইস ভয়েস",
    noBrowserSupport:
      "এই ব্রাউজারে ভয়েস প্লেব্যাক সমর্থিত নয়। আপনি নিচের সম্পূর্ণ সহজ লিখিত বিবরণটি পড়তে পারেন।",
    noVoiceForLang:
      "এই ডিভাইস বা ব্রাউজারে বাংলা কণ্ঠস্বর (bn-IN) উপলব্ধ নেই। আপনি নিচের লিখিত বিবরণ পড়তে পারেন অথবা ডিভাইসে বাংলা ভয়েস প্যাক চালু করুন।",
    audioFailed: "এই মুহূর্তে অডিও চালানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন বা নিচের লেখাটি পড়ুন।",
    scriptFailed: "অডিও বিবরণ তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
    privacyFallback: "আপনার ব্যক্তিগত প্রোফাইলের তথ্য ভয়েস পরিষেবায় পাঠানো হয় না।",
    closeLabel: "অডিও প্লেয়ার বন্ধ করুন",
    langNames: { en: "English", hi: "हिन्दी", bn: "বাংলা" },
  },
};

function normalizeVoiceTag(tag: string): string {
  return (tag || "").trim().replace(/_/g, "-").toLowerCase();
}

function loadVoicesWithWait(timeoutMs = 1000): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return Promise.resolve([]);
  }
  const immediate = window.speechSynthesis.getVoices() || [];
  if (immediate.length > 0) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener("voiceschanged", onChange);
      window.clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices() || []);
    };
    const onChange = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    window.speechSynthesis.addEventListener("voiceschanged", onChange);
  });
}

function pickStrictMatchingVoice(lang: Lang, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const target = bcp47ForLang(lang).toLowerCase();
  const exact = voices.find((v) => normalizeVoiceTag(v.lang) === target);
  if (exact) return exact;

  const prefix = voices.find((v) => normalizeVoiceTag(v.lang).startsWith(`${lang}-`));
  if (prefix) return prefix;

  const bare = voices.find((v) => normalizeVoiceTag(v.lang) === lang);
  if (bare) return bare;

  if (lang === "bn") {
    return voices.find((v) => /\b(bengali|bangla)\b|বাংলা/i.test(v.name)) || null;
  }
  if (lang === "hi") {
    return voices.find((v) => /\bhindi\b|हिन्दी|हिंदी/i.test(v.name)) || null;
  }
  return (
    voices.find(
      (v) =>
        /\benglish\b/i.test(v.name) &&
        !/\b(hindi|bengali|bangla|tamil|telugu|marathi|gujarati|kannada|malayalam|punjabi|urdu)\b/i.test(v.name)
    ) || null
  );
}

function splitSpeechChunks(text: string, maxLen = 185): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.split(/(?<=[।.!?;\n])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let buf = "";

  for (const s of sentences) {
    if ((buf + " " + s).trim().length <= maxLen) {
      buf = (buf + " " + s).trim();
      continue;
    }
    if (buf) {
      chunks.push(buf);
      buf = "";
    }
    if (s.length <= maxLen) {
      buf = s;
    } else {
      const words = s.split(/\s+/);
      let part = "";
      for (const w of words) {
        if ((part + " " + w).trim().length <= maxLen) {
          part = (part + " " + w).trim();
        } else {
          if (part) chunks.push(part);
          part = w;
        }
      }
      if (part) buf = part;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export function ListenToComparisonPlayer({
  slugs,
  defaultLang,
  autoPlaySignal,
  onClose,
}: ListenToComparisonPlayerProps) {
  const [voiceLang, setVoiceLang] = useState<Lang>(defaultLang);
  const [script, setScript] = useState<ComparisonVoiceScript | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [engineUsed, setEngineUsed] = useState<"ai" | "browser" | null>(null);
  const [status, setStatus] = useState<PlayerStatus>("idle");
  const [activeSectionIdx, setActiveSectionIdx] = useState<number>(-1);
  const [speed, setSpeed] = useState<number>(1);
  const [notice, setNotice] = useState<string>("");

  const sessionSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const sectionRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const speedRef = useRef(speed);
  const lastSlugsKeyRef = useRef("");
  const handledAutoPlayRef = useRef(0);
  const modeRef = useRef<"ai" | "browser" | null>(null);

  const c = UI_COPY[voiceLang] || UI_COPY.en;
  const slugsKey = slugs.join("|");

  // Keep speed synced into active HTML audio immediately
  useEffect(() => {
    speedRef.current = speed;
    if (audioRef.current) {
      try {
        audioRef.current.playbackRate = speed;
      } catch {
        // ignore playbackRate issues
      }
    }
  }, [speed]);

  // Sync default language when app language changes
  useEffect(() => {
    setVoiceLang(defaultLang);
  }, [defaultLang]);

  const teardownPlayback = useCallback(() => {
    sessionSeqRef.current += 1;
    modeRef.current = null;
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        // ignore
      }
      abortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  // Stop playback cleanly on unmount
  useEffect(() => {
    return () => {
      teardownPlayback();
    };
  }, [teardownPlayback]);

  // Scroll active section gently inside view
  useEffect(() => {
    if (!script || activeSectionIdx < 0) return;
    const sec = script.sections[activeSectionIdx];
    if (!sec) return;
    const el = sectionRefs.current[sec.id];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeSectionIdx, script]);

  const playSectionsWithBrowser = useCallback(
    async (
      sections: VoiceExplanationSection[],
      startIdx: number,
      targetLang: Lang,
      seq: number
    ): Promise<boolean> => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setNotice(UI_COPY[targetLang].noBrowserSupport);
        setStatus("error");
        return false;
      }

      const voices = await loadVoicesWithWait();
      if (seq !== sessionSeqRef.current) return true;

      const voice = pickStrictMatchingVoice(targetLang, voices);
      if (!voice) {
        setNotice(UI_COPY[targetLang].noVoiceForLang);
        setStatus("error");
        return false;
      }

      modeRef.current = "browser";
      setEngineUsed("browser");
      setNotice("");
      window.speechSynthesis.cancel();

      const speakSection = (idx: number) => {
        if (seq !== sessionSeqRef.current) return;
        if (idx >= sections.length) {
          modeRef.current = null;
          setStatus("ended");
          setActiveSectionIdx(-1);
          return;
        }

        const section = sections[idx];
        const spokenLine = `${section.title}. ${section.text}`;
        const chunks = splitSpeechChunks(spokenLine);
        if (chunks.length === 0) {
          speakSection(idx + 1);
          return;
        }

        setActiveSectionIdx(idx);
        setStatus("playing");
        let chunkIdx = 0;

        const speakChunk = () => {
          if (seq !== sessionSeqRef.current) return;
          if (chunkIdx >= chunks.length) {
            speakSection(idx + 1);
            return;
          }
          const utterance = new SpeechSynthesisUtterance(chunks[chunkIdx]);
          utterance.lang = bcp47ForLang(targetLang);
          utterance.voice = voice;
          utterance.rate = speedRef.current;
          utterance.onend = () => {
            if (seq !== sessionSeqRef.current) return;
            chunkIdx += 1;
            speakChunk();
          };
          utterance.onerror = (ev) => {
            if (seq !== sessionSeqRef.current) return;
            if (ev.error === "canceled" || ev.error === "interrupted") return;
            modeRef.current = null;
            setNotice(UI_COPY[targetLang].audioFailed);
            setStatus("error");
          };
          window.speechSynthesis.speak(utterance);
        };

        speakChunk();
      };

      speakSection(startIdx);
      return true;
    },
    []
  );

  const playSections = useCallback(
    async (
      activeScript: ComparisonVoiceScript,
      startIdx: number,
      useGeminiTts: boolean
    ) => {
      teardownPlayback();
      const seq = sessionSeqRef.current;
      const targetLang = activeScript.lang;
      const sections = activeScript.sections;
      if (!sections.length || startIdx >= sections.length) return;

      setNotice("");

      if (useGeminiTts) {
        const playAiSection = async (idx: number) => {
          if (seq !== sessionSeqRef.current) return;
          if (idx >= sections.length) {
            modeRef.current = null;
            setStatus("ended");
            setActiveSectionIdx(-1);
            return;
          }
          const section = sections[idx];
          const textToSpeak = `${section.title}. ${section.text}`.slice(0, 1800);
          const cacheKey = `${targetLang}::${textToSpeak}`;

          setActiveSectionIdx(idx);
          let dataUrl = audioCacheRef.current.get(cacheKey);
          if (!dataUrl) {
            setStatus("loading_audio");
            const controller = new AbortController();
            abortRef.current = controller;
            try {
              const res = await apiFetch<{ audio_base64: string; mime_type: string }>(
                "/api/speech/tts",
                {
                  method: "POST",
                  body: JSON.stringify({ text: textToSpeak, lang: targetLang }),
                  signal: controller.signal,
                }
              );
              if (seq !== sessionSeqRef.current) return;
              const mime = res.mime_type || "audio/wav";
              dataUrl = `data:${mime};base64,${res.audio_base64}`;
              if (audioCacheRef.current.size > 36) {
                const oldest = audioCacheRef.current.keys().next().value;
                if (oldest) audioCacheRef.current.delete(oldest);
              }
              audioCacheRef.current.set(cacheKey, dataUrl);
            } catch (err) {
              if (err instanceof DOMException && err.name === "AbortError") return;
              if (seq !== sessionSeqRef.current) return;
              // Fall back gracefully to strict browser speech synthesis
              await playSectionsWithBrowser(sections, idx, targetLang, seq);
              return;
            } finally {
              if (abortRef.current === controller) abortRef.current = null;
            }
          }

          if (seq !== sessionSeqRef.current) return;
          modeRef.current = "ai";
          setEngineUsed("ai");
          const audio = new Audio(dataUrl);
          audio.lang = bcp47ForLang(targetLang);
          audio.playbackRate = speedRef.current;
          audioRef.current = audio;

          audio.onended = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (seq !== sessionSeqRef.current) return;
            void playAiSection(idx + 1);
          };
          audio.onerror = () => {
            if (audioRef.current === audio) audioRef.current = null;
            if (seq !== sessionSeqRef.current) return;
            void playSectionsWithBrowser(sections, idx, targetLang, seq);
          };

          try {
            setStatus("playing");
            await audio.play();
          } catch {
            if (seq !== sessionSeqRef.current) return;
            await playSectionsWithBrowser(sections, idx, targetLang, seq);
          }
        };

        void playAiSection(startIdx);
        return;
      }

      await playSectionsWithBrowser(sections, startIdx, targetLang, seq);
    },
    [playSectionsWithBrowser, teardownPlayback]
  );

  const fetchScript = useCallback(
    async (targetLang: Lang, autoPlayAfterLoad: boolean, useAi = autoPlayAfterLoad) => {
      if (slugs.length < 2) return null;
      teardownPlayback();
      setStatus("loading_script");
      setNotice("");
      setActiveSectionIdx(-1);

      const controller = new AbortController();
      abortRef.current = controller;
      const mySeq = sessionSeqRef.current;

      try {
        const res = await apiFetch<{ script: ComparisonVoiceScript; ai_configured: boolean }>(
          "/api/comparator/voice-script",
          {
            method: "POST",
            body: JSON.stringify({ slugs, lang: targetLang, use_ai: useAi }),
            signal: controller.signal,
          }
        );
        if (mySeq !== sessionSeqRef.current) return null;
        setScript(res.script);
        setAiConfigured(Boolean(res.ai_configured));
        setStatus("idle");
        if (autoPlayAfterLoad) {
          void playSections(res.script, 0, Boolean(res.ai_configured));
        }
        return res;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return null;
        if (mySeq !== sessionSeqRef.current) return null;
        setNotice(err instanceof Error ? err.message : UI_COPY[targetLang].scriptFailed);
        setStatus("error");
        return null;
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [playSections, slugs, teardownPlayback]
  );

  // Refresh script whenever compared schemes or chosen voice language change
  // Only request Gemini polishing when the user explicitly triggers playback (saves daily quota).
  useEffect(() => {
    const schemesChanged = lastSlugsKeyRef.current !== slugsKey;
    lastSlugsKeyRef.current = slugsKey;
    const shouldAutoPlay = autoPlaySignal > handledAutoPlayRef.current;
    if (shouldAutoPlay) {
      handledAutoPlayRef.current = autoPlaySignal;
    }
    if (schemesChanged) {
      setScript(null);
      audioCacheRef.current.clear();
    }
    void fetchScript(voiceLang, shouldAutoPlay, shouldAutoPlay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slugsKey, voiceLang]);

  // Handle explicit Play trigger from top/bottom "Listen to Comparison" buttons
  useEffect(() => {
    if (autoPlaySignal > handledAutoPlayRef.current) {
      handledAutoPlayRef.current = autoPlaySignal;
      if (script && script.lang === voiceLang) {
        void playSections(script, 0, aiConfigured);
      } else {
        void fetchScript(voiceLang, true);
      }
    }
  }, [autoPlaySignal, aiConfigured, fetchScript, playSections, script, voiceLang]);

  const handlePlayOrResume = () => {
    if (status === "paused") {
      if (modeRef.current === "ai" && audioRef.current) {
        audioRef.current.playbackRate = speedRef.current;
        void audioRef.current.play();
        setStatus("playing");
        return;
      }
      if (modeRef.current === "browser" && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.resume();
        setStatus("playing");
        return;
      }
    }
    if (script && script.lang === voiceLang) {
      const startAt = activeSectionIdx >= 0 && status !== "ended" ? activeSectionIdx : 0;
      void playSections(script, startAt, aiConfigured);
    } else {
      void fetchScript(voiceLang, true);
    }
  };

  const handlePause = () => {
    if (status !== "playing") return;
    if (modeRef.current === "ai" && audioRef.current) {
      audioRef.current.pause();
      setStatus("paused");
      return;
    }
    if (modeRef.current === "browser" && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.pause();
      setStatus("paused");
    }
  };

  const handleStop = () => {
    teardownPlayback();
    setActiveSectionIdx(-1);
    setStatus("idle");
  };

  const handleReplay = () => {
    if (script && script.lang === voiceLang) {
      void playSections(script, 0, aiConfigured);
    } else {
      void fetchScript(voiceLang, true);
    }
  };

  const handleJumpToSection = (idx: number) => {
    if (!script) return;
    void playSections(script, idx, aiConfigured);
  };

  const isBusy = status === "loading_script" || status === "loading_audio";

  return (
    <section
      id="listen-to-comparison-panel"
      role="region"
      aria-label={c.heading}
      onKeyDown={(e) => {
        if (e.key === "Escape" && onClose) {
          teardownPlayback();
          onClose();
        }
      }}
      className="scroll-mt-24 overflow-hidden rounded-3xl border-2 border-[#2563EB]/30 bg-surface shadow-md no-print"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-hairline bg-blue-500/5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-sm">
            <Headphones className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
              {c.kicker}
              {engineUsed && (
                <span className="ml-2 font-semibold text-ink-muted">
                  · {engineUsed === "ai" ? c.engineAi : c.engineBrowser}
                </span>
              )}
            </p>
            <h2 className="font-display text-xl font-extrabold text-[#102A43] dark:text-white">
              {c.heading}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Language Switcher */}
          <div
            role="group"
            aria-label={c.language}
            className="inline-flex rounded-xl border border-hairline bg-surface p-1"
          >
            {(["en", "hi", "bn"] as Lang[]).map((code) => {
              const active = voiceLang === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setVoiceLang(code)}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : "text-ink-secondary hover:bg-surface-muted"
                  }`}
                >
                  {c.langNames[code]}
                </button>
              );
            })}
          </div>

          {onClose && (
            <button
              type="button"
              onClick={() => {
                teardownPlayback();
                onClose();
              }}
              aria-label={c.closeLabel}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="space-y-4 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            {status === "playing" ? (
              <button
                type="button"
                onClick={handlePause}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#F59E0B] px-5 text-sm font-extrabold text-[#102A43] shadow-sm hover:bg-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
              >
                <Pause className="h-5 w-5" aria-hidden="true" />
                {c.pause}
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePlayOrResume}
                disabled={status === "loading_script"}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-6 text-sm font-extrabold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {isBusy ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-5 w-5" aria-hidden="true" />
                )}
                {status === "paused" ? c.resume : c.play}
              </button>
            )}

            <button
              type="button"
              onClick={handleStop}
              disabled={status === "idle" || status === "ended" || status === "loading_script"}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface-muted px-4 text-sm font-bold text-ink hover:border-red-400/50 hover:text-red-600 disabled:opacity-45 focus:outline-none focus:ring-2 focus:ring-red-400 cursor-pointer"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              {c.stop}
            </button>

            <button
              type="button"
              onClick={handleReplay}
              disabled={status === "loading_script"}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface-muted px-4 text-sm font-bold text-ink hover:border-[#2563EB]/40 disabled:opacity-45 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {c.replay}
            </button>
          </div>

          {/* Playback Speed */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted">
              <Gauge className="h-4 w-4" aria-hidden="true" />
              {c.speed}:
            </span>
            <div
              role="group"
              aria-label={c.speed}
              className="inline-flex rounded-xl border border-hairline bg-surface-muted p-1"
            >
              {SPEED_OPTIONS.map((rate) => {
                const active = speed === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setSpeed(rate)}
                    aria-pressed={active}
                    className={`min-h-[36px] rounded-lg px-2.5 text-xs font-bold transition cursor-pointer ${
                      active
                        ? "bg-[#102A43] text-white dark:bg-[#2563EB]"
                        : "text-ink-secondary hover:bg-surface"
                    }`}
                  >
                    {rate}×
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Status Bar */}
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-surface-muted/60 px-3.5 py-2 text-xs font-semibold text-ink-secondary"
        >
          <span className="inline-flex items-center gap-2">
            {status === "playing" ? (
              <Volume2 className="h-4 w-4 text-[#2563EB] animate-pulse" aria-hidden="true" />
            ) : status === "error" ? (
              <VolumeX className="h-4 w-4 text-amber-600" aria-hidden="true" />
            ) : (
              <Headphones className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            )}
            {status === "loading_script"
              ? c.loadingScript
              : status === "loading_audio"
                ? c.loadingAudio
                : status === "playing" && activeSectionIdx >= 0 && script
                  ? `${c.playingSection} ${activeSectionIdx + 1} / ${script.sections.length}: ${script.sections[activeSectionIdx]?.title}`
                  : status === "paused"
                    ? c.pausedLabel
                    : status === "ended"
                      ? c.finishedLabel
                      : c.readyLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
            {script?.privacy_note || c.privacyFallback}
          </span>
        </div>

        {/* Graceful Warning / Error Alert */}
        {notice && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-sm text-amber-900 dark:text-amber-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {/* Section-by-Section Highlighted Transcript */}
        {script && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
                {c.transcript}
              </h3>
              <span className="text-[11px] text-ink-muted">{c.clickToJump}</span>
            </div>

            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {script.sections.map((sec, idx) => {
                const isActive = idx === activeSectionIdx && (status === "playing" || status === "paused" || status === "loading_audio");
                return (
                  <button
                    key={sec.id}
                    ref={(el) => {
                      sectionRefs.current[sec.id] = el;
                    }}
                    type="button"
                    onClick={() => handleJumpToSection(idx)}
                    aria-current={isActive ? "step" : undefined}
                    className={`w-full rounded-2xl border p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-[#2563EB] cursor-pointer ${
                      isActive
                        ? "border-l-4 border-[#2563EB] bg-blue-500/10 shadow-xs"
                        : "border-hairline bg-surface hover:border-[#2563EB]/40 hover:bg-surface-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide ${
                          isActive ? "text-[#2563EB] dark:text-blue-300" : "text-ink-muted"
                        }`}
                      >
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                            isActive
                              ? "bg-[#2563EB] text-white"
                              : "bg-surface-muted text-ink-secondary"
                          }`}
                        >
                          {sec.order}
                        </span>
                        {sec.title}
                      </span>
                      {isActive && (
                        <Volume2 className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                      )}
                    </div>
                    <p
                      className={`mt-1.5 text-sm leading-relaxed ${
                        isActive ? "font-medium text-[#102A43] dark:text-white" : "text-ink-secondary"
                      }`}
                    >
                      {sec.text}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
