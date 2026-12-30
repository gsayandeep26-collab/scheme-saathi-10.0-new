import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { stopSpeaking } from "../audio";
import { normalizeLangClient, t as translate } from "../i18n";
import type { Lang } from "../types";

export const LANG_STORAGE_KEY = "schemesaathi-lang";

interface LanguageContextValue {
  lang: Lang;
  setLang: (next: Lang) => void;
  hasExplicitChoice: () => boolean;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "en" || saved === "hi" || saved === "bn") return saved;
  } catch {
    // ignore storage errors
  }
  return "en";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readInitialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.lang = lang;
    stopSpeaking();
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    const normalized = normalizeLangClient(next);
    stopSpeaking();
    setLangState(normalized);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, normalized);
    } catch {
      // ignore storage errors
    }
    document.documentElement.lang = normalized;
    document.documentElement.dataset.lang = normalized;
  }, []);

  const hasExplicitChoice = useCallback(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      return saved === "en" || saved === "hi" || saved === "bn";
    } catch {
      return false;
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, hasExplicitChoice, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return ctx;
}
