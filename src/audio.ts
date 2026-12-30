import { apiFetch } from "./api";
import type { Lang } from "./types";

export type SpeechPlaybackState = "idle" | "loading" | "playing" | "paused";

export interface WordToken {
  text: string;
  start: number;
  end: number;
}

export interface SpeakTextOptions {
  text: string;
  lang: Lang;
  sourceLang?: Lang;
  allowTranslate?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
  onStateChange?: (state: SpeechPlaybackState) => void;
  onSentenceChange?: (sentenceIndex: number) => void;
  onWordChange?: (sentenceIndex: number, wordIndex: number) => void;
  onResolvedText?: (text: string, sentences: string[], translated: boolean) => void;
}

interface ActiveSession {
  seq: number;
  opts: SpeakTextOptions;
  spokenText: string;
  sentences: string[];
  translated: boolean;
  mode: "gemini" | "browser" | "pending";
  state: SpeechPlaybackState;
  sentenceIndex: number;
  paused: boolean;
  stopped: boolean;
  abort: AbortController;
  audio: HTMLAudioElement | null;
}

let activeSession: ActiveSession | null = null;
let activeSpeechSeq = 0;
const ttsCache = new Map<string, string>();
const translatedSpeechCache = new Map<string, string>();
let serverAiConfigured: boolean | null = null;
let serverAiCheckedAt = 0;

export function resetServerAiConfigCache() {
  serverAiConfigured = null;
  serverAiCheckedAt = 0;
}

async function isServerAiConfigured(): Promise<boolean> {
  const now = Date.now();
  // Re-check periodically so newly saved Admin Portal keys take effect without a full reload
  if (serverAiConfigured !== null && now - serverAiCheckedAt < 60_000) {
    return serverAiConfigured;
  }
  try {
    const r = await fetch("/api/health");
    if (!r.ok) {
      serverAiConfigured = false;
      serverAiCheckedAt = now;
      return false;
    }
    const data = (await r.json()) as { ai_configured?: boolean };
    serverAiConfigured = Boolean(data.ai_configured);
    serverAiCheckedAt = now;
    return serverAiConfigured;
  } catch {
    serverAiConfigured = false;
    serverAiCheckedAt = now;
    return false;
  }
}

export function bcp47ForLang(lang: Lang): string {
  if (lang === "hi") return "hi-IN";
  if (lang === "bn") return "bn-IN";
  return "en-IN";
}

function stripNeutralTokens(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(/\S+@\S+\.\S+/g, " ")
    .replace(/\b[A-Z0-9][A-Z0-9\-/&.]{0,9}\b/g, (tok) => {
      const alphaCount = (tok.match(/[A-Za-z]/g) || []).length;
      return alphaCount <= 6 ? " " : tok;
    })
    .replace(/\be-?KYC\b/gi, " ")
    .replace(/\bRs\.?\b/gi, " ");
}

/**
 * Checks whether the meaningful text is predominantly written in the target language's script.
 * Ignores URLs, numbers, punctuation, and short uppercase acronyms like PM-KISAN / BPL / SC / ST.
 */
export function hasExpectedScript(text: string, lang: Lang): boolean {
  const sample = (text || "").trim();
  if (!sample) return false;
  const cleaned = stripNeutralTokens(sample);
  const devanagari = (cleaned.match(/[\u0900-\u097F]/g) || []).length;
  const bengali = (cleaned.match(/[\u0980-\u09FF]/g) || []).length;
  const latin = (cleaned.match(/[A-Za-z]/g) || []).length;

  if (lang === "hi") {
    if (devanagari === 0) return false;
    const ratio = devanagari / Math.max(1, devanagari + latin + bengali);
    return ratio >= 0.45 && devanagari >= bengali;
  }
  if (lang === "bn") {
    if (bengali === 0) return false;
    const ratio = bengali / Math.max(1, bengali + latin + devanagari);
    return ratio >= 0.45 && bengali >= devanagari;
  }
  // English
  const indic = devanagari + bengali;
  if (indic === 0) return true;
  if (latin === 0) return false;
  return latin / (latin + indic) >= 0.55;
}

const ABBREVIATIONS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "sr",
  "jr",
  "st",
  "no",
  "rs",
  "vs",
  "etc",
  "e.g",
  "i.e",
  "govt",
  "dept",
  "min",
  "max",
  "approx",
  "sq",
  "p.a",
  "p.m",
  "a.m",
]);

/**
 * Unicode-aware sentence splitter supporting English (. ! ?) as well as
 * Hindi & Bengali dandas (। ॥) and paragraph breaks. Avoids splitting URLs,
 * decimal numbers, and common civic abbreviations (Rs., Dr., No., e.g.).
 */
export function splitSentences(text: string): string[] {
  const normalized = (text || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n+/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const sentences: string[] = [];

  for (const para of paragraphs) {
    let start = 0;
    for (let i = 0; i < para.length; i += 1) {
      const ch = para[i];
      const isTerminator = ch === "." || ch === "!" || ch === "?" || ch === "।" || ch === "॥";
      if (!isTerminator) continue;

      // Consume consecutive terminators (e.g., "?!", "...", "॥")
      let end = i;
      while (
        end + 1 < para.length &&
        (para[end + 1] === "." || para[end + 1] === "!" || para[end + 1] === "?" || para[end + 1] === "।" || para[end + 1] === "॥")
      ) {
        end += 1;
      }

      // Skip periods inside decimals, URLs, or email addresses
      if (ch === ".") {
        const prevChar = para[i - 1] || "";
        const nextChar = para[end + 1] || "";
        if (/\d/.test(prevChar) && /\d/.test(nextChar)) {
          i = end;
          continue;
        }
        if (nextChar && !/\s/.test(nextChar) && !/["')\]”’]/.test(nextChar)) {
          i = end;
          continue;
        }
        // Check token immediately before the period for common abbreviations
        const before = para.slice(start, i);
        const lastTokenMatch = before.match(/([A-Za-z.]+)$/);
        if (lastTokenMatch) {
          const tok = lastTokenMatch[1].toLowerCase().replace(/^\.+/, "");
          if (ABBREVIATIONS.has(tok) || (tok.length === 1 && /^[a-z]$/.test(tok))) {
            i = end;
            continue;
          }
        }
      }

      // Include closing quote/bracket if immediately attached
      while (end + 1 < para.length && /["')\]”’]/.test(para[end + 1])) {
        end += 1;
      }

      const nextAfter = para[end + 1];
      if (nextAfter === undefined || /\s/.test(nextAfter)) {
        const piece = para.slice(start, end + 1).trim();
        if (piece) sentences.push(piece);
        start = end + 1;
        while (start < para.length && /\s/.test(para[start])) start += 1;
        i = start - 1;
      } else {
        i = end;
      }
    }
    const tail = para.slice(start).trim();
    if (tail) sentences.push(tail);
  }

  return sentences;
}

/**
 * Splits a sentence into word tokens with exact UTF-16 start/end offsets
 * so browser SpeechSynthesis `onboundary` charIndex values map accurately.
 */
export function splitWords(sentence: string): WordToken[] {
  const tokens: WordToken[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sentence)) !== null) {
    tokens.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

function findWordIndexAtChar(words: WordToken[], charIndex: number): number {
  if (words.length === 0) return -1;
  for (let i = 0; i < words.length; i += 1) {
    if (charIndex >= words[i].start && charIndex < words[i].end) return i;
    if (charIndex < words[i].start) return Math.max(0, i - 1);
  }
  return words.length - 1;
}

function findWordIndexByProgress(words: WordToken[], progress: number): number {
  if (words.length === 0) return -1;
  const clamped = Math.max(0, Math.min(0.9999, progress));
  const weights = words.map((w) => Math.max(2, w.text.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  const target = clamped * totalWeight;
  let acc = 0;
  for (let i = 0; i < weights.length; i += 1) {
    acc += weights[i];
    if (target < acc) return i;
  }
  return words.length - 1;
}

const VOICE_ERROR_MESSAGES: Record<Lang, { translateFailed: string; noVoice: string; playbackFailed: string }> = {
  en: {
    translateFailed: "Could not translate this text into English for reading aloud.",
    noVoice: "Voice playback is unavailable in English (en-IN) on this device right now.",
    playbackFailed: "Audio playback failed in this browser.",
  },
  hi: {
    translateFailed: "सुनने के लिए इस जानकारी का हिन्दी अनुवाद अभी उपलब्ध नहीं है। अंग्रेजी पाठ को हिन्दी आवाज़ में नहीं पढ़ा जाएगा।",
    noVoice: "इस डिवाइस या ब्राउज़र पर हिन्दी आवाज़ (hi-IN) उपलब्ध नहीं है। कृपया हिन्दी वॉइस पैक सक्षम करें या बाद में पुनः प्रयास करें।",
    playbackFailed: "इस ब्राउज़र में हिन्दी ऑडियो चलाया नहीं जा सका।",
  },
  bn: {
    translateFailed: "শোনার জন্য এই তথ্যটির বাংলা অনুবাদ এখন পাওয়া যাচ্ছে না। ইংরেজি লেখা বাংলা কণ্ঠস্বরে পড়া হবে না।",
    noVoice: "এই ডিভাইস বা ব্রাউজারে বাংলা কণ্ঠস্বর (bn-IN) উপলব্ধ নেই। অনুগ্রহ করে বাংলা ভয়েস প্যাক চালু করুন অথবা পরে আবার চেষ্টা করুন।",
    playbackFailed: "এই ব্রাউজারে বাংলা অডিও চালু করা যায়নি।",
  },
};

function setSessionState(session: ActiveSession, state: SpeechPlaybackState) {
  if (session.seq !== activeSpeechSeq || session.stopped) return;
  session.state = state;
  session.opts.onStateChange?.(state);
}

function clearAudioElement(audio: HTMLAudioElement | null) {
  if (!audio) return;
  try {
    audio.onended = null;
    audio.onerror = null;
    audio.ontimeupdate = null;
    audio.onplay = null;
    audio.pause();
    audio.currentTime = 0;
  } catch {
    // ignore media teardown errors
  }
}

export function getPlaybackState(): SpeechPlaybackState {
  return activeSession?.state ?? "idle";
}

export function stopSpeaking() {
  activeSpeechSeq += 1;
  const prev = activeSession;
  activeSession = null;
  if (prev) {
    prev.stopped = true;
    try {
      prev.abort.abort();
    } catch {
      // ignore abort errors
    }
    clearAudioElement(prev.audio);
    prev.audio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore speech synthesis teardown errors
    }
  }
  if (prev) {
    prev.state = "idle";
    prev.opts.onWordChange?.(-1, -1);
    prev.opts.onSentenceChange?.(-1);
    prev.opts.onStateChange?.("idle");
    prev.opts.onEnd?.();
  }
}

export function pauseSpeaking(): boolean {
  const session = activeSession;
  if (!session || session.stopped || session.state !== "playing") return false;
  session.paused = true;
  if (session.mode === "gemini" && session.audio) {
    try {
      session.audio.pause();
    } catch {
      return false;
    }
    setSessionState(session, "paused");
    return true;
  }
  if (session.mode === "browser" && typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.pause();
    } catch {
      return false;
    }
    setSessionState(session, "paused");
    return true;
  }
  return false;
}

export function resumeSpeaking(): boolean {
  const session = activeSession;
  if (!session || session.stopped || session.state !== "paused") return false;
  session.paused = false;
  if (session.mode === "gemini" && session.audio) {
    setSessionState(session, "playing");
    session.audio.play().catch(() => {
      if (session.seq === activeSpeechSeq && !session.stopped) {
        session.opts.onError?.(VOICE_ERROR_MESSAGES[session.opts.lang].playbackFailed);
        stopSpeaking();
      }
    });
    return true;
  }
  if (session.mode === "browser" && typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.resume();
    } catch {
      return false;
    }
    setSessionState(session, "playing");
    return true;
  }
  return false;
}

export async function restartSpeaking(): Promise<boolean> {
  const session = activeSession;
  if (!session || session.stopped || session.sentences.length === 0) return false;
  const { opts, spokenText, sentences, translated } = session;

  // Cancel current audio/synthesis without clearing the session config
  activeSpeechSeq += 1;
  session.stopped = true;
  try {
    session.abort.abort();
  } catch {
    // ignore
  }
  clearAudioElement(session.audio);
  session.audio = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  const nextSession: ActiveSession = {
    seq: activeSpeechSeq,
    opts,
    spokenText,
    sentences,
    translated,
    mode: "pending",
    state: "loading",
    sentenceIndex: 0,
    paused: false,
    stopped: false,
    abort: new AbortController(),
    audio: null,
  };
  activeSession = nextSession;
  opts.onWordChange?.(-1, -1);
  opts.onSentenceChange?.(0);
  opts.onStateChange?.("loading");
  await startSessionPlayback(nextSession, 0);
  return true;
}

function loadBrowserVoices(timeoutMs = 1200): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return Promise.resolve([]);
  }
  const immediate = window.speechSynthesis.getVoices() || [];
  if (immediate.length > 0) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener("voiceschanged", onChange);
      clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices() || []);
    };
    const onChange = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    window.speechSynthesis.addEventListener("voiceschanged", onChange);
  });
}

function normalizeVoiceLang(tag: string): string {
  return (tag || "").trim().replace(/_/g, "-").toLowerCase();
}

function findMatchingBrowserVoice(lang: Lang, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const exactBcp = bcp47ForLang(lang).toLowerCase();

  // 1. Exact locale match (e.g. hi-IN, bn-IN, en-IN)
  const exact = voices.find((v) => normalizeVoiceLang(v.lang) === exactBcp);
  if (exact) return exact;

  // 2. Language prefix match (e.g. bn-BD, hi-IN, en-GB)
  const prefix = voices.find((v) => normalizeVoiceLang(v.lang).startsWith(`${lang}-`));
  if (prefix) return prefix;

  // 3. Bare language code match (e.g. "hi", "bn", "en")
  const bare = voices.find((v) => normalizeVoiceLang(v.lang) === lang);
  if (bare) return bare;

  // 4. Careful name-based fallback — NEVER cross-match English voice for Hindi/Bengali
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

/**
 * Splits a single sentence into sub-chunks under ~190 chars only if needed for Chrome/Edge
 * SpeechSynthesis length limits, while tracking each chunk's starting char offset in the sentence.
 */
function chunkSentenceWithOffsets(sentence: string, maxLen = 190): { text: string; offset: number }[] {
  if (sentence.length <= maxLen) return [{ text: sentence, offset: 0 }];
  const chunks: { text: string; offset: number }[] = [];
  let cursor = 0;
  while (cursor < sentence.length) {
    while (cursor < sentence.length && /\s/.test(sentence[cursor])) cursor += 1;
    if (cursor >= sentence.length) break;
    const remaining = sentence.length - cursor;
    if (remaining <= maxLen) {
      chunks.push({ text: sentence.slice(cursor), offset: cursor });
      break;
    }
    const slice = sentence.slice(cursor, cursor + maxLen);
    let breakAt = Math.max(slice.lastIndexOf(", "), slice.lastIndexOf("; "), slice.lastIndexOf(" — "), slice.lastIndexOf(" "));
    if (breakAt <= 20) breakAt = maxLen;
    chunks.push({ text: sentence.slice(cursor, cursor + breakAt).trimEnd(), offset: cursor });
    cursor += breakAt;
  }
  return chunks;
}

async function fetchGeminiSentenceAudio(
  sentence: string,
  lang: Lang,
  signal: AbortSignal
): Promise<string> {
  const cacheKey = `${lang}::${sentence}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) return cached;

  const res = await apiFetch<{ audio_base64: string; mime_type: string }>("/api/speech/tts", {
    method: "POST",
    body: JSON.stringify({ text: sentence, lang }),
    signal,
  });
  const mime = res.mime_type || "audio/wav";
  const dataUrl = `data:${mime};base64,${res.audio_base64}`;
  if (ttsCache.size > 160) {
    const firstKey = ttsCache.keys().next().value;
    if (firstKey) ttsCache.delete(firstKey);
  }
  ttsCache.set(cacheKey, dataUrl);
  return dataUrl;
}

function finishSession(session: ActiveSession) {
  if (session.seq !== activeSpeechSeq || session.stopped) return;
  session.stopped = true;
  clearAudioElement(session.audio);
  session.audio = null;
  if (activeSession === session) activeSession = null;
  session.state = "idle";
  session.opts.onWordChange?.(-1, -1);
  session.opts.onSentenceChange?.(-1);
  session.opts.onStateChange?.("idle");
  session.opts.onEnd?.();
}

async function playWithBrowserSynthesis(
  session: ActiveSession,
  startSentenceIndex: number
): Promise<boolean> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const voices = await loadBrowserVoices();
  if (session.seq !== activeSpeechSeq || session.stopped) return true;

  const lang = session.opts.lang;
  const voice = findMatchingBrowserVoice(lang, voices);
  // Strictly refuse to read Hindi/Bengali text using an English voice (or vice versa)
  if (!voice) return false;

  session.mode = "browser";
  window.speechSynthesis.cancel();

  const queue: { sentenceIndex: number; text: string; charOffset: number; words: WordToken[] }[] = [];
  for (let i = startSentenceIndex; i < session.sentences.length; i += 1) {
    const sentence = session.sentences[i];
    const words = splitWords(sentence);
    for (const chunk of chunkSentenceWithOffsets(sentence)) {
      queue.push({ sentenceIndex: i, text: chunk.text, charOffset: chunk.offset, words });
    }
  }
  if (queue.length === 0) return false;

  let qIdx = 0;
  let notifiedStart = false;
  let lastSentence = -1;

  const speakNext = () => {
    if (session.seq !== activeSpeechSeq || session.stopped) return;
    if (qIdx >= queue.length) {
      finishSession(session);
      return;
    }
    const item = queue[qIdx];
    const utterance = new SpeechSynthesisUtterance(item.text);
    utterance.lang = bcp47ForLang(lang);
    utterance.voice = voice;
    utterance.rate = 0.96;

    utterance.onstart = () => {
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      session.sentenceIndex = item.sentenceIndex;
      if (!notifiedStart) {
        notifiedStart = true;
        setSessionState(session, session.paused ? "paused" : "playing");
        session.opts.onStart?.();
      }
      if (lastSentence !== item.sentenceIndex) {
        lastSentence = item.sentenceIndex;
        session.opts.onSentenceChange?.(item.sentenceIndex);
        session.opts.onWordChange?.(item.sentenceIndex, item.words.length > 0 ? 0 : -1);
      }
    };

    utterance.onboundary = (ev) => {
      if (session.seq !== activeSpeechSeq || session.stopped || session.paused) return;
      if (ev.name && ev.name !== "word") return;
      const charIdx = item.charOffset + (typeof ev.charIndex === "number" ? ev.charIndex : 0);
      const wIdx = findWordIndexAtChar(item.words, charIdx);
      if (wIdx >= 0) {
        session.opts.onWordChange?.(item.sentenceIndex, wIdx);
      }
    };

    utterance.onend = () => {
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      qIdx += 1;
      speakNext();
    };

    utterance.onerror = (ev) => {
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      if (ev.error === "canceled" || ev.error === "interrupted") return;
      session.opts.onError?.(VOICE_ERROR_MESSAGES[lang].playbackFailed);
      finishSession(session);
    };

    window.speechSynthesis.speak(utterance);
  };

  speakNext();
  return true;
}

async function playWithGeminiSentences(
  session: ActiveSession,
  startSentenceIndex: number
): Promise<void> {
  const { sentences, opts, abort } = session;
  const lang = opts.lang;
  session.mode = "gemini";

  // Map sentence index -> prefetched Promise<string> for seamless back-to-back playback
  const prefetched = new Map<number, Promise<string>>();
  const ensurePrefetch = (idx: number): Promise<string> | null => {
    if (idx >= sentences.length) return null;
    const existing = prefetched.get(idx);
    if (existing) return existing;
    const p = fetchGeminiSentenceAudio(sentences[idx], lang, abort.signal);
    prefetched.set(idx, p);
    // Avoid unhandled rejection if playback stops early
    p.catch(() => {});
    return p;
  };

  let notifiedStart = false;

  const playSentenceAt = async (idx: number) => {
    if (session.seq !== activeSpeechSeq || session.stopped) return;
    if (idx >= sentences.length) {
      finishSession(session);
      return;
    }

    session.sentenceIndex = idx;
    const sentence = sentences[idx];
    const words = splitWords(sentence);

    let dataUrl: string;
    try {
      const p = ensurePrefetch(idx);
      if (!p) {
        finishSession(session);
        return;
      }
      dataUrl = await p;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      // Seamless fallback to matching browser voice starting at the exact remaining sentence
      const ok = await playWithBrowserSynthesis(session, idx);
      if (!ok && session.seq === activeSpeechSeq && !session.stopped) {
        opts.onError?.(VOICE_ERROR_MESSAGES[lang].noVoice);
        finishSession(session);
      }
      return;
    }

    if (session.seq !== activeSpeechSeq || session.stopped) return;

    // Immediately prefetch the next sentence while this sentence plays
    ensurePrefetch(idx + 1);

    clearAudioElement(session.audio);
    const audio = new Audio(dataUrl);
    audio.lang = bcp47ForLang(lang);
    session.audio = audio;

    let lastWordIdx = -1;
    audio.ontimeupdate = () => {
      if (session.seq !== activeSpeechSeq || session.stopped || audio.paused) return;
      if (!audio.duration || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      const wIdx = findWordIndexByProgress(words, audio.currentTime / audio.duration);
      if (wIdx !== lastWordIdx) {
        lastWordIdx = wIdx;
        opts.onWordChange?.(idx, wIdx);
      }
    };

    audio.onplay = () => {
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      if (!notifiedStart) {
        notifiedStart = true;
        opts.onStart?.();
      }
      setSessionState(session, "playing");
      opts.onSentenceChange?.(idx);
      if (lastWordIdx < 0 && words.length > 0) {
        lastWordIdx = 0;
        opts.onWordChange?.(idx, 0);
      }
    };

    audio.onended = () => {
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      if (session.audio === audio) session.audio = null;
      void playSentenceAt(idx + 1);
    };

    audio.onerror = async () => {
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      if (session.audio === audio) session.audio = null;
      const ok = await playWithBrowserSynthesis(session, idx);
      if (!ok && session.seq === activeSpeechSeq && !session.stopped) {
        opts.onError?.(VOICE_ERROR_MESSAGES[lang].playbackFailed);
        finishSession(session);
      }
    };

    if (session.paused) {
      setSessionState(session, "paused");
      opts.onSentenceChange?.(idx);
      return;
    }

    try {
      await audio.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (session.seq !== activeSpeechSeq || session.stopped) return;
      const ok = await playWithBrowserSynthesis(session, idx);
      if (!ok && session.seq === activeSpeechSeq && !session.stopped) {
        opts.onError?.(VOICE_ERROR_MESSAGES[lang].playbackFailed);
        finishSession(session);
      }
    }
  };

  await playSentenceAt(startSentenceIndex);
}

async function startSessionPlayback(session: ActiveSession, startSentenceIndex: number) {
  const hasAi = await isServerAiConfigured();
  if (session.seq !== activeSpeechSeq || session.stopped) return;

  if (!hasAi) {
    const ok = await playWithBrowserSynthesis(session, startSentenceIndex);
    if (!ok && session.seq === activeSpeechSeq && !session.stopped) {
      session.opts.onError?.(VOICE_ERROR_MESSAGES[session.opts.lang].noVoice);
      finishSession(session);
    }
    return;
  }

  await playWithGeminiSentences(session, startSentenceIndex);
}

export async function speakTextMultilingual(opts: SpeakTextOptions): Promise<void> {
  // Tear down any previous playback quietly (without double-calling previous onEnd before starting new)
  activeSpeechSeq += 1;
  const seq = activeSpeechSeq;
  if (activeSession) {
    activeSession.stopped = true;
    try {
      activeSession.abort.abort();
    } catch {
      // ignore
    }
    clearAudioElement(activeSession.audio);
    activeSession.audio = null;
    activeSession = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  const rawText = opts.text.trim();
  if (!rawText) {
    opts.onStateChange?.("idle");
    opts.onEnd?.();
    return;
  }

  const controller = new AbortController();
  const session: ActiveSession = {
    seq,
    opts,
    spokenText: "",
    sentences: [],
    translated: false,
    mode: "pending",
    state: "loading",
    sentenceIndex: 0,
    paused: false,
    stopped: false,
    abort: controller,
    audio: null,
  };
  activeSession = session;
  opts.onStateChange?.("loading");

  let spokenText = rawText;
  let wasTranslated = false;
  const needsTranslation =
    (opts.sourceLang && opts.sourceLang !== opts.lang) ||
    !hasExpectedScript(spokenText, opts.lang);

  if (needsTranslation) {
    spokenText = rawText.slice(0, 3600);
    if (opts.allowTranslate === false) {
      if (seq === activeSpeechSeq) {
        opts.onError?.(VOICE_ERROR_MESSAGES[opts.lang].translateFailed);
        finishSession(session);
      }
      return;
    }
    const trKey = `${opts.lang}::${spokenText}`;
    const cachedTr = translatedSpeechCache.get(trKey);
    if (cachedTr) {
      spokenText = cachedTr;
      wasTranslated = true;
    } else {
      try {
        const trRes = await apiFetch<{ translated_text: string }>("/api/speech/translate", {
          method: "POST",
          body: JSON.stringify({ text: spokenText, lang: opts.lang }),
          signal: controller.signal,
        });
        if (seq !== activeSpeechSeq || session.stopped) return;
        const candidate = (trRes.translated_text || "").trim();
        if (!candidate || !hasExpectedScript(candidate, opts.lang)) {
          opts.onError?.(VOICE_ERROR_MESSAGES[opts.lang].translateFailed);
          finishSession(session);
          return;
        }
        if (translatedSpeechCache.size > 40) {
          const firstKey = translatedSpeechCache.keys().next().value;
          if (firstKey) translatedSpeechCache.delete(firstKey);
        }
        translatedSpeechCache.set(trKey, candidate);
        spokenText = candidate.slice(0, 3600);
        wasTranslated = true;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq === activeSpeechSeq && !session.stopped) {
          opts.onError?.(VOICE_ERROR_MESSAGES[opts.lang].translateFailed);
          finishSession(session);
        }
        return;
      }
    }
  }

  if (seq !== activeSpeechSeq || session.stopped) return;

  // Final safety guard: never send wrong-script text to TTS
  if (!hasExpectedScript(spokenText, opts.lang)) {
    opts.onError?.(VOICE_ERROR_MESSAGES[opts.lang].translateFailed);
    finishSession(session);
    return;
  }

  const sentences = splitSentences(spokenText);
  if (sentences.length === 0) {
    finishSession(session);
    return;
  }

  session.spokenText = spokenText;
  session.sentences = sentences;
  session.translated = wasTranslated;
  opts.onResolvedText?.(spokenText, sentences, wasTranslated);

  await startSessionPlayback(session, 0);
}
