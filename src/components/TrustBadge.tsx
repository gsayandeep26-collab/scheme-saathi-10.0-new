import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Link2,
  ShieldAlert,
} from "lucide-react";
import { t } from "../i18n";
import type { Lang, VerificationLabel } from "../types";

export const VERIFICATION_LABEL_KEYS: Record<VerificationLabel, string> = {
  official_source_linked: "trust.status_official_source_linked",
  recently_verified: "trust.status_recently_verified",
  verification_required: "trust.status_verification_required",
  information_unavailable: "trust.status_information_unavailable",
  application_status_unknown: "trust.status_application_status_unknown",
};

const LABEL_STYLES: Record<VerificationLabel, string> = {
  official_source_linked:
    "border-accent/30 bg-accent-soft text-accent",
  recently_verified:
    "border-ok/30 bg-ok-soft text-ok",
  verification_required:
    "border-warn/35 bg-warn-soft text-warn",
  information_unavailable:
    "border-danger/30 bg-danger-soft text-danger",
  application_status_unknown:
    "border-hairline-strong bg-surface-muted text-ink-secondary",
};

function LabelIcon({ label, className }: { label: VerificationLabel; className: string }) {
  switch (label) {
    case "official_source_linked":
      return <Link2 className={className} aria-hidden="true" />;
    case "recently_verified":
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case "verification_required":
      return <AlertTriangle className={className} aria-hidden="true" />;
    case "information_unavailable":
      return <ShieldAlert className={className} aria-hidden="true" />;
    case "application_status_unknown":
    default:
      return <HelpCircle className={className} aria-hidden="true" />;
  }
}

export function TrustBadge({
  label,
  lang,
  compact = false,
  hasConflict = false,
  linkBroken = false,
}: {
  label: VerificationLabel;
  lang: Lang;
  compact?: boolean;
  hasConflict?: boolean;
  linkBroken?: boolean;
}) {
  const effectiveLabel: VerificationLabel =
    linkBroken || hasConflict ? "verification_required" : label;
  const text = t(lang, VERIFICATION_LABEL_KEYS[effectiveLabel]);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold whitespace-nowrap ${
        LABEL_STYLES[effectiveLabel]
      } ${compact ? "px-1.5 py-0.5 text-[10px] leading-tight" : "px-2.5 py-1 text-xs"}`}
    >
      <LabelIcon
        label={effectiveLabel}
        className={compact ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0"}
      />
      <span>{text}</span>
    </span>
  );
}

export { isSafeExternalHref } from "../utils/urls";

