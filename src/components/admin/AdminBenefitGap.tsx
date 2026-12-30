import type { Lang } from "../../types";
import { BenefitGapDashboard } from "../BenefitGapDashboard";

export function AdminBenefitGap({ lang }: { lang: Lang }) {
  return (
    <BenefitGapDashboard
      lang={lang}
      endpoint="/api/admin/intelligence/benefit-gaps"
      embeddedAdmin
    />
  );
}
