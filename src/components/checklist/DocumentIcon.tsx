import {
  Accessibility,
  Baby,
  BadgeIndianRupee,
  Briefcase,
  Camera,
  CreditCard,
  FileBadge2,
  FileText,
  GraduationCap,
  Home,
  IdCard,
  Landmark,
  Sprout,
  Stethoscope,
  Users,
} from "lucide-react";
import type { ChecklistDocIcon } from "../../types";

export function DocumentIcon({
  icon,
  className = "h-5 w-5",
}: {
  icon: ChecklistDocIcon;
  className?: string;
}) {
  switch (icon) {
    case "id":
      return <IdCard className={className} aria-hidden="true" />;
    case "card":
      return <CreditCard className={className} aria-hidden="true" />;
    case "bank":
      return <Landmark className={className} aria-hidden="true" />;
    case "income":
      return <BadgeIndianRupee className={className} aria-hidden="true" />;
    case "caste":
      return <Users className={className} aria-hidden="true" />;
    case "residence":
      return <Home className={className} aria-hidden="true" />;
    case "land":
      return <Sprout className={className} aria-hidden="true" />;
    case "birth":
      return <Baby className={className} aria-hidden="true" />;
    case "education":
      return <GraduationCap className={className} aria-hidden="true" />;
    case "photo":
      return <Camera className={className} aria-hidden="true" />;
    case "disability":
      return <Accessibility className={className} aria-hidden="true" />;
    case "ration":
      return <FileBadge2 className={className} aria-hidden="true" />;
    case "business":
      return <Briefcase className={className} aria-hidden="true" />;
    case "medical":
      return <Stethoscope className={className} aria-hidden="true" />;
    case "certificate":
      return <FileBadge2 className={className} aria-hidden="true" />;
    default:
      return <FileText className={className} aria-hidden="true" />;
  }
}
