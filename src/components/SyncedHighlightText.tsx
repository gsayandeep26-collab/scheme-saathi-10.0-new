import { useEffect, useMemo, useRef, type RefObject } from "react";
import { splitSentences, splitWords } from "../audio";

interface SyncedHighlightTextProps {
  text: string;
  isActive: boolean;
  isPaused?: boolean;
  activeSentenceIndex: number;
  activeWordIndex: number;
  sentenceOffset?: number;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  className?: string;
}

export function SyncedHighlightText({
  text,
  isActive,
  isPaused = false,
  activeSentenceIndex,
  activeWordIndex,
  sentenceOffset = 0,
  scrollContainerRef,
  className,
}: SyncedHighlightTextProps) {
  const activeSpanRef = useRef<HTMLSpanElement | null>(null);
  const sentences = useMemo(() => (isActive ? splitSentences(text) : []), [isActive, text]);

  const localActiveIdx =
    isActive && activeSentenceIndex >= sentenceOffset && activeSentenceIndex < sentenceOffset + sentences.length
      ? activeSentenceIndex - sentenceOffset
      : -1;

  useEffect(() => {
    if (localActiveIdx < 0 || !activeSpanRef.current || !scrollContainerRef?.current) return;
    const container = scrollContainerRef.current;
    const el = activeSpanRef.current;

    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();

    // Only scroll the conversation container — never jump the entire webpage
    const topThreshold = cRect.top + cRect.height * 0.16;
    const bottomThreshold = cRect.bottom - cRect.height * 0.22;

    if (eRect.top < topThreshold || eRect.bottom > bottomThreshold) {
      const targetScrollTop =
        container.scrollTop + (eRect.top - cRect.top) - Math.max(28, cRect.height * 0.28);
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      container.scrollTo({
        top: Math.max(0, targetScrollTop),
        behavior: prefersReduced ? "auto" : "smooth",
      });
    }
  }, [localActiveIdx, scrollContainerRef]);

  if (!isActive || sentences.length === 0) {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  return (
    <span className={className}>
      {sentences.map((sentence, idx) => {
        const isCurrent = idx === localActiveIdx;
        if (!isCurrent) {
          return (
            <span key={idx} className="tts-sentence">
              {sentence}
              {idx < sentences.length - 1 ? " " : ""}
            </span>
          );
        }

        const words = splitWords(sentence);
        const sentenceClass = isPaused
          ? "tts-sentence tts-sentence-paused"
          : "tts-sentence tts-sentence-active";

        return (
          <span
            key={idx}
            ref={activeSpanRef}
            data-tts-active="true"
            className={sentenceClass}
          >
            {words.length > 0 && activeWordIndex >= 0
              ? words.map((w, wIdx) => (
                  <span key={wIdx}>
                    <span
                      className={
                        wIdx === activeWordIndex ? "tts-word tts-word-active" : "tts-word"
                      }
                    >
                      {w.text}
                    </span>
                    {wIdx < words.length - 1 ? " " : ""}
                  </span>
                ))
              : sentence}
            {idx < sentences.length - 1 ? " " : ""}
          </span>
        );
      })}
    </span>
  );
}
