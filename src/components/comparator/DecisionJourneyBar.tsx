import {
  CheckCircle2,
  Compass,
  FileCheck2,
  Headphones,
  Scale,
  ShieldCheck,
} from "lucide-react";
import type { Lang } from "../../types";

export type JourneyStage = "discover" | "compare" | "compatibility" | "listen" | "checklist";

interface DecisionJourneyBarProps {
  lang: Lang;
  mode: "intro" | "guided" | "select" | "compare";
  hasComparison: boolean;
  compatibilityChecked: boolean;
  listenOpen: boolean;
  onSelectStage: (stage: JourneyStage) => void;
}

const LABELS: Record<Lang, Record<JourneyStage, string> & { heading: string }> = {
  en: {
    heading: "Your Guided Decision Journey",
    discover: "1. Discover",
    compare: "2. Compare",
    compatibility: "3. Both Together?",
    listen: "4. Listen",
    checklist: "5. Save & Checklist",
  },
  hi: {
    heading: "आपकी चरण-दर-चरण निर्णय यात्रा",
    discover: "1. खोजें",
    compare: "2. तुलना करें",
    compatibility: "3. दोनों एक साथ?",
    listen: "4. सुनें",
    checklist: "5. सहेजें व चेकलिस्ट",
  },
  bn: {
    heading: "আপনার ধাপে ধাপে সিদ্ধান্তের যাত্রা",
    discover: "১. খুঁজুন",
    compare: "২. তুলনা করুন",
    compatibility: "৩. একসাথে উভয়?",
    listen: "৪. শুনুন",
    checklist: "৫. সংরক্ষণ ও চেকলিস্ট",
  },
};

export function DecisionJourneyBar({
  lang,
  mode,
  hasComparison,
  compatibilityChecked,
  listenOpen,
  onSelectStage,
}: DecisionJourneyBarProps) {
  const l = LABELS[lang] || LABELS.en;

  const steps: {
    id: JourneyStage;
    label: string;
    icon: typeof Compass;
    active: boolean;
    done: boolean;
    disabled: boolean;
  }[] = [
    {
      id: "discover",
      label: l.discover,
      icon: Compass,
      active: mode === "guided" || mode === "select" || mode === "intro",
      done: hasComparison,
      disabled: false,
    },
    {
      id: "compare",
      label: l.compare,
      icon: Scale,
      active: mode === "compare" && !listenOpen,
      done: hasComparison,
      disabled: !hasComparison,
    },
    {
      id: "compatibility",
      label: l.compatibility,
      icon: ShieldCheck,
      active: mode === "compare" && compatibilityChecked,
      done: hasComparison && compatibilityChecked,
      disabled: !hasComparison,
    },
    {
      id: "listen",
      label: l.listen,
      icon: Headphones,
      active: mode === "compare" && listenOpen,
      done: false,
      disabled: !hasComparison,
    },
    {
      id: "checklist",
      label: l.checklist,
      icon: FileCheck2,
      active: false,
      done: false,
      disabled: !hasComparison,
    },
  ];

  return (
    <nav
      aria-label={l.heading}
      className="rounded-2xl border border-hairline bg-surface px-3 py-2.5 shadow-xs no-print"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="hidden text-[11px] font-bold uppercase tracking-wider text-ink-muted lg:inline">
          {l.heading}
        </span>
        <ol className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0 lg:justify-end">
          {steps.map((step) => {
            const Icon = step.done && !step.active ? CheckCircle2 : step.icon;
            return (
              <li key={step.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectStage(step.id)}
                  disabled={step.disabled}
                  aria-current={step.active ? "step" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${
                    step.active
                      ? "bg-[#2563EB] text-white shadow-xs cursor-pointer"
                      : step.done
                        ? "bg-emerald-500/10 text-[#047857] hover:bg-emerald-500/20 dark:text-emerald-300 cursor-pointer"
                        : step.disabled
                          ? "bg-surface-muted/50 text-ink-muted/60 cursor-not-allowed"
                          : "bg-surface-muted text-ink-secondary hover:bg-blue-500/10 hover:text-[#2563EB] cursor-pointer"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
