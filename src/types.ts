export type Lang = "en" | "hi" | "bn";

export interface LocalizedText {
  en: string;
  hi: string;
  bn: string;
}

export interface EligibilityCriterion {
  field: string;
  label: string;
  status: "met" | "not_met" | "unknown";
  required: boolean;
  expected: string;
  actual: string;
  note?: string;
  evidence?: string;
}

export interface EligibilityResult {
  slug: string;
  status: "eligible" | "ineligible" | "needs_info";
  match_label?: "potential_match" | "more_info_needed" | "does_not_meet_condition" | "official_verification_required";
  is_blank_profile?: boolean;
  met_count: number;
  total_rules: number;
  score: number;
  has_verified_rules?: boolean;
  satisfied_conditions?: string[];
  missing_conditions?: string[];
  rejection_reasons?: string[];
  follow_up_questions?: string[];
  criteria: EligibilityCriterion[];
  summary: string;
}

export interface ProfileCompletion {
  percentage: number;
  filled_count: number;
  total_fields: number;
  missing_fields: string[];
}

export interface DashboardSummary {
  profile_completion: ProfileCompletion;
  counts: {
    total_catalog: number;
    total_matching: number;
    eligible: number;
    possibly_eligible: number;
    ineligible: number;
    saved: number;
    recently_viewed: number;
  };
  saved_schemes: Scheme[];
  recently_viewed: (Scheme & { viewed_at?: string })[];
  recommended_schemes: Scheme[];
}

export type VerificationLabel =
  | "official_source_linked"
  | "recently_verified"
  | "verification_required"
  | "information_unavailable"
  | "application_status_unknown";

export type LinkCheckStatus =
  | "ok"
  | "redirect"
  | "broken"
  | "blocked"
  | "timeout"
  | "unreachable"
  | "unchecked";

export interface SchemeTrustMetadata {
  official_name: string;
  responsible_body: string;
  official_website: string;
  official_application_url: string;
  is_official_gov_domain: boolean;
  source_publication_date: string | null;
  last_verified_date: string | null;
  verified_by: string | null;
  verification_status: VerificationLabel;
  verification_labels: VerificationLabel[];
  verification_note: string;
  application_status: "open" | "closed" | "unknown";
  missing_fields: string[];
  is_outdated: boolean;
  outdated_reason?: string;
  has_conflict: boolean;
  conflict_notes: string[];
  open_reports_count: number;
  link_check: {
    status: LinkCheckStatus;
    status_code?: number;
    checked_at?: string;
    final_url?: string;
    error?: string;
    url?: string;
  } | null;
  updated_at: string | null;
}

export interface Scheme {
  slug: string;
  category: string;
  ministry: string;
  state_or_ministry?: string;
  state?: string;
  is_state_scheme?: boolean;
  checked_at: string;
  source_url: string;
  apply_url: string;
  official_website?: string;
  source_publication_date?: string;
  last_verified_date?: string;
  verified_by?: string;
  verification_note?: string;
  application_status?: "open" | "closed" | "unknown";
  conflict_flagged?: boolean;
  conflict_note?: string;
  trust?: SchemeTrustMetadata;
  translation_reviewed: boolean;
  active: boolean;
  title: LocalizedText;
  summary: LocalizedText;
  benefit: LocalizedText;
  display_title: string;
  display_summary: string;
  display_benefit: string;
  display_benefit_amount?: string;
  display_eligibility_summary?: string;
  display_ministry?: string;
  display_target_beneficiaries?: string;
  is_translated?: boolean;
  full_translated?: boolean;
  translation_status?: "native" | "translated" | "original_only";
  language?: Lang;
  benefit_amount: string;
  benefit_info?: BenefitInfo;
  link_info?: SchemeLinkInfo;
  eligibility_summary: string;
  eligibility_groups?: string[];
  documents_required: string[];
  application_steps: string[];
  faqs: { q: string; a: string }[];
  tags: string[];
  details_full?: string;
  benefits_full?: string;
  eligibility_full?: string;
  exclusions_full?: string;
  documents_full?: string;
  how_to_apply_full?: string;
  important_instructions?: string;
  display_important_instructions?: string;
  explore_categories?: string[];
  is_saved?: boolean;
  eligibility?: EligibilityResult | null;
  checklist_completed?: number;
  checklist_total?: number;
}

export interface BenefitInfo {
  display: string;
  type: "cash" | "range" | "multi_tier" | "percentage" | "foreign_currency" | "non_monetary" | "unspecified";
  frequency?: "monthly" | "annual" | "one_time" | "per_semester" | "unspecified";
  min_amount?: number;
  max_amount?: number;
  currency?: string;
  is_range: boolean;
  is_multi_tier: boolean;
  raw_excerpt?: string;
}

export type SchemeLinkType =
  | "direct_portal"
  | "official_website"
  | "scheme_info_page"
  | "offline"
  | "unavailable"
  | "closed";

export interface SchemeLinkInfo {
  link_type: SchemeLinkType;
  url: string;
  is_direct_apply: boolean;
  label_en: string;
  label_hi: string;
  label_bn: string;
}

export interface Category {
  id: string;
  name: LocalizedText;
  description: string;
  count?: number;
}

export interface ExploreCategoryOption {
  id: string;
  label: string;
  description: string;
  count: number;
}

export interface RegionOption {
  name: string;
  query_name: string;
  type: "state" | "ut";
  regional_count: number;
  central_count: number;
  total_available: number;
}

export interface SchemeFilterOptions {
  total: number;
  central_count?: number;
  states: { name: string; count: number }[];
  regions?: RegionOption[];
  ministries: { name: string; count: number }[];
  eligibility_groups: { id: string; label: string; count: number }[];
  categories: { id: string; count: number }[];
  explore_categories?: ExploreCategoryOption[];
}

export type AdminRole =
  | "super_admin"
  | "scheme_manager"
  | "content_manager"
  | "ai_manager"
  | "viewer";

export interface User {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  admin_role?: AdminRole;
  disabled?: boolean;
  last_login_at?: string;
  settings: {
    lang: Lang;
    high_contrast: boolean;
    read_aloud: boolean;
    theme?: "light" | "dark";
  };
  created_at: string;
}

export interface ProfileField {
  key: string;
  label: string;
  type: "number" | "select" | "boolean";
  section?: string;
  optional?: boolean;
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
}

export type CitizenProfile = Record<string, string | number | boolean | undefined>;

export interface ChecklistItem {
  doc_type: string;
  label: string;
  hint: string;
  checked: boolean;
  in_vault: boolean;
  vault_doc_title: string | null;
}

export interface DocumentType {
  id: string;
  label: string;
  hint: string;
}

export interface VaultDocument {
  id: string;
  title: string;
  doc_type: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  extracted_text: string;
  detected_language: string;
  uploaded_at: string;
}

export interface Reminder {
  id: string;
  scheme_slug?: string;
  title: string;
  due_date: string;
  notes: string;
  completed: boolean;
  created_at: string;
}

export interface DashboardNotification {
  id: string;
  level: "urgent" | "upcoming" | "info";
  title: string;
  detail: string;
}

export interface StructuredMatchItem {
  slug: string;
  title: string;
  benefit_amount: string;
  why_it_fits: string;
  when_you_get_it: string;
  documents_needed: string;
  next_step: string;
  source_url: string;
  apply_url?: string;
  source_name?: string;
  last_verified_date?: string;
  eligibility_status?: string;
  eligibility_code?: "eligible" | "needs_info" | "ineligible";
  deadline_info?: string;
  verification_level?: "verified" | "requires_confirmation" | "unavailable";
  discrepancy_note?: string;
}

export interface StructuredCheckItem {
  slug: string;
  title: string;
  benefit_amount: string;
  question_to_check: string;
  source_url: string;
  apply_url?: string;
  source_name?: string;
  last_verified_date?: string;
  eligibility_status?: string;
  eligibility_code?: "eligible" | "needs_info" | "ineligible";
  documents_needed?: string;
  next_step?: string;
  deadline_info?: string;
  verification_level?: "verified" | "requires_confirmation" | "unavailable";
  discrepancy_note?: string;
}

export interface RetrievedSourceRef {
  slug: string;
  title: string;
  source_url: string;
  last_verified_date: string;
}

export interface StructuredChatReply {
  direct_answer: string;
  response_type?:
    | "recommendation"
    | "category_overview"
    | "explanation"
    | "comparison"
    | "guidance"
    | "knowledge"
    | "clarification"
    | "general";
  key_points?: string[];
  comparison_table?: {
    headers: string[];
    rows: string[][];
  };
  steps?: {
    title: string;
    detail: string;
  }[];
  categories_explored?: string[];
  clarification_note?: string;
  is_general_info?: boolean;
  disclaimer?: string;
  best_matches: StructuredMatchItem[];
  need_to_check: StructuredCheckItem[];
  not_for_you_note: string;
  follow_up_questions: string[];
  official_portal_note?: string;
  official_portal_url?: string;
  retrieved_sources?: RetrievedSourceRef[];
  unverified_notice?: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  lang?: Lang;
  cited_slugs?: string[];
  cited_schemes?: { slug: string; title: string; benefit_amount: string; source_url: string }[];
  structured?: StructuredChatReply;
  profile_used?: boolean;
  created_at?: string;
}

export interface DiagnosisResult {
  probable_issue: string;
  severity: "fixable" | "verification_needed" | "ineligible";
  plain_explanation: string;
  next_steps: string[];
  documents_to_prepare: string[];
  appeal_draft: string;
  official_link: string;
  official_link_label?: "official_portal" | "scheme_info_page" | "general_portal";
  matched_scheme_slug?: string;
  scheme_identification_status?: "confirmed" | "multiple_matches" | "unknown";
  possible_matches?: { slug: string; title: string; state_or_ministry: string }[];
  identification_note?: string;
}

export interface SchemeReview {
  id: string;
  scheme_slug: string;
  author_name: string;
  rating: number;
  comment: string;
  status: string;
  created_at: string;
}

export interface IntroMediaInfo {
  title: string;
  description: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
  url: string;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  visible?: boolean;
  thumbnail_url?: string | null;
}

export interface SiteAnnouncement {
  id: string;
  title: string;
  body: string;
  level: "info" | "important" | "maintenance";
  placement: "banner" | "homepage" | "both";
  link_url?: string;
  link_label?: string;
  starts_at?: string;
  expires_at?: string;
  active: boolean;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

export interface PublicCmsContent {
  hero_heading: string;
  hero_highlight: string;
  tagline: string;
  intro_text: string;
  about_title: string;
  about_body: string;
  feature_descriptions: { id: string; title: string; description: string }[];
  nav_labels: Record<string, string>;
  footer_text: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  tutorial_title: string;
  tutorial_description: string;
  important_notice: string;
  privacy_policy: string;
  terms_conditions: string;
  banners: { id: string; title: string; subtitle: string; cta_label: string; cta_url: string; image_url?: string; active: boolean }[];
  faqs: { id: string; question: string; answer: string }[];
  media_assets: { id: string; label: string; url: string; mime_type: string; uploaded_at: string }[];
  status: "published" | "draft";
  updated_at: string;
  updated_by: string;
}

export interface PublicSiteSettings {
  site_name: string;
  tagline: string;
  logo_url: string;
  favicon_url: string;
  default_lang: Lang;
  supported_langs: Lang[];
  accent_color: string;
  contact_email: string;
  contact_phone: string;
  social_links: { label: string; url: string }[];
  footer_note: string;
  maintenance_mode: boolean;
  maintenance_message: string;
  public_visible: boolean;
  homepage_sections: {
    hero: boolean;
    dashboard: boolean;
    quick_search: boolean;
    metrics: boolean;
    explore: boolean;
    spotlights: boolean;
    directory: boolean;
    contact: boolean;
  };
  updated_at: string;
  updated_by: string;
}

export interface PublicComparatorSettings {
  max_schemes: number;
  simple_language_default: boolean;
  enabled_sections: {
    purpose: boolean;
    eligibility: boolean;
    financial: boolean;
    documents: boolean;
    application: boolean;
    deadlines: boolean;
    compatibility: boolean;
    ai_analysis: boolean;
    voice_explanation: boolean;
  };
  comparison_categories: string[];
  recommendation_instructions: string;
  compatibility_instructions: string;
  updated_at: string;
  updated_by: string;
}

export interface PublicSitePayload {
  cms: PublicCmsContent | null;
  settings: PublicSiteSettings | null;
  comparator_settings: PublicComparatorSettings | null;
  announcements: SiteAnnouncement[];
  intro_media: IntroMediaInfo | null;
}

export interface ContactMessageItem {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: "new" | "replied" | "closed";
  created_at: string;
}

export type BrowseTarget =
  | { type: "category"; value: string; label: string }
  | { type: "region"; value: string; label: string; regionType: "state" | "ut" }
  | { type: "ministry"; value: string; label: string };

export type DocumentRequirementLevel =
  | "mandatory"
  | "optional"
  | "conditional"
  | "needs_verification";

export type DocumentStatus =
  | "available"
  | "pending"
  | "not_applicable"
  | "needs_verification";

export type ChecklistDocIcon =
  | "id"
  | "card"
  | "bank"
  | "income"
  | "caste"
  | "residence"
  | "land"
  | "birth"
  | "education"
  | "photo"
  | "disability"
  | "ration"
  | "business"
  | "medical"
  | "certificate"
  | "document";

export interface SmartChecklistDocument {
  id: string;
  canonical_key: string;
  name: string;
  official_requirement_text: string;
  short_explanation: string;
  why_required: string;
  requirement_level: DocumentRequirementLevel;
  status: DocumentStatus;
  document_category?: "certificate" | "identity" | "financial" | "contact_info" | "academic" | "application_form" | "other";
  application_stage?: "fresh" | "renewal" | "post_approval" | "both";
  condition_applicability?: string;
  alternatives?: string[];
  validity_or_format?: string;
  issuing_authority: string;
  where_to_obtain: string;
  application_procedure: string;
  prerequisites: string[];
  preparation_tips: string[];
  official_source_url: string;
  official_source_label: string;
  doc_official_url?: string;
  doc_official_label?: string;
  is_verified_metadata: boolean;
  profile_matched: boolean;
  profile_note?: string;
  in_vault: boolean;
  icon: ChecklistDocIcon;
}

export interface SmartChecklistPayload {
  scheme_slug: string;
  scheme_title: string;
  ministry: string;
  category: string;
  is_state_scheme: boolean;
  state: string;
  source_url: string;
  apply_url: string;
  checked_at: string;
  important_instructions: string;
  application_steps: string[];
  has_raw_documents: boolean;
  documents: SmartChecklistDocument[];
  extraction_warnings?: string[];
  has_unresolved_requirements?: boolean;
  list_completeness?: "reviewed" | "partial_unverified" | "missing_source";
  profile_used: boolean;
  profile_summary: Record<string, string>;
  generated_at: string;
}

export interface CommonDocumentGroup {
  canonical_key: string;
  display_name: string;
  icon: ChecklistDocIcon;
  scheme_count: number;
  has_different_conditions: boolean;
  condition_warning?: string;
  entries: {
    scheme_slug: string;
    scheme_title: string;
    doc_id: string;
    doc_name: string;
    requirement_level: DocumentRequirementLevel;
    validity_or_format?: string;
    official_requirement_text: string;
  }[];
}

export interface SavedSmartChecklist {
  scheme_slug: string;
  scheme_title: string;
  ministry: string;
  category: string;
  is_state_scheme: boolean;
  state: string;
  source_url: string;
  apply_url: string;
  statuses: Record<string, DocumentStatus>;
  notes?: Record<string, string>;
  total_count: number;
  available_count: number;
  pending_count: number;
  na_count: number;
  verify_count: number;
  progress_percent: number;
  list_incomplete?: boolean;
  saved_at: string;
  updated_at: string;
}

export interface DocumentAssistantReply {
  answer: string;
  steps: string[];
  official_links: { label: string; url: string }[];
  verification_warnings: string[];
  suggested_followups: string[];
}

export type ComparatorCriterionStatus = "required" | "not_required" | "conditional" | "unavailable";

export interface ComparatorSchemeColumn {
  slug: string;
  short_label: string;
  title: string;
  english_title: string;
  ministry: string;
  is_state_scheme: boolean;
  state: string;
  category: string;
  launch_year: string | null;
  geographic_coverage: string;
  target_beneficiaries: string;
  source_url: string;
  apply_url: string;
  checked_at: string;
  purpose: {
    why_introduced: string;
    problem_solved: string;
    primary_beneficiary: string;
    objective: string;
  };
  benefit_amount: string;
  benefit_summary: string;
  benefit_flags: string[];
  application: {
    mode: "online" | "offline" | "both" | "unknown";
    mode_label: string;
    steps: string[];
    raw_summary: string;
  };
  deadlines: {
    opening_date: string;
    last_date: string;
    availability: string;
    renewal: string;
    status_note: string;
  };
  financial: {
    benefit_amount: string;
    frequency: string;
    duration: string;
    simultaneous_note: string;
    exclusions: string;
    conditional_note: string;
  };
  document_count: number;
  documents: {
    id: string;
    canonical_key: string;
    name: string;
    requirement_level: DocumentRequirementLevel;
    validity_or_format?: string;
  }[];
  suitability: {
    status: "eligible" | "ineligible" | "needs_info";
    score: number;
    met_count: number;
    total_rules: number;
    summary: string;
  } | null;
}

export interface ComparatorCriterionRow {
  key: string;
  label: string;
  simple_label: string;
  differs: boolean;
  cells: {
    status: ComparatorCriterionStatus;
    detail: string;
    simple_detail: string;
  }[];
}

export interface ComparatorDocumentGroup {
  canonical_key: string;
  display_name: string;
  has_different_conditions: boolean;
  warning?: string;
  entries: CommonDocumentGroup["entries"];
}

export interface ComparatorDocumentSummary {
  common_all: ComparatorDocumentGroup[];
  partial_shared: ComparatorDocumentGroup[];
  unique_by_scheme: {
    scheme_slug: string;
    short_label: string;
    title: string;
    documents: {
      id: string;
      canonical_key: string;
      name: string;
      requirement_level: DocumentRequirementLevel;
      validity_or_format?: string;
    }[];
  }[];
  conditional_count: number;
  needs_verification_count: number;
}

export interface ComparatorDifferenceItem {
  id: string;
  label: string;
  summary: string;
}

export interface SchemeComparisonResult {
  columns: ComparatorSchemeColumn[];
  eligibility_matrix: ComparatorCriterionRow[];
  documents_comparison: ComparatorDocumentSummary;
  biggest_differences: ComparatorDifferenceItem[];
  profile_used: boolean;
  profile_summary: Record<string, string>;
  generated_at: string;
}

export interface SavedComparison {
  id: string;
  slugs: string[];
  titles: string[];
  created_at: string;
}

export interface ComparisonAiAnalysis {
  overview: string;
  purpose_comparison: {
    slug: string;
    short_label: string;
    title: string;
    simple_purpose: string;
    who_it_helps: string;
  }[];
  biggest_differences: { label: string; summary: string }[];
  similarities: string[];
  missing_or_conflicting_info: string[];
  recommendations_by_scheme: {
    slug: string;
    short_label: string;
    title: string;
    suits_you_if: string[];
    check_before_applying: string[];
  }[];
  final_understanding: string;
}

export interface ComparisonQaReply {
  answer: string;
  key_points: string[];
  official_links: { label: string; url: string }[];
  caveat: string;
}

export interface GuidedChoiceAnswers {
  assistance?: string;
  beneficiary?: string;
  situation?: string;
  state?: string;
  district?: string;
  income_range?: string;
  annual_income?: number;
}

export interface GuidedRecommendationItem {
  slug: string;
  title: string;
  english_title: string;
  ministry: string;
  category: string;
  is_state_scheme: boolean;
  state: string;
  purpose: string;
  key_benefit: string;
  basic_eligibility: string;
  why_matches: string[];
  important_conditions: string[];
  missing_information: string[];
  eligibility_status: "eligible" | "needs_info" | "ineligible";
  source_url: string;
  apply_url: string;
  checked_at: string;
  score: number;
}

export interface GuidedRecommendationResult {
  recommendations: GuidedRecommendationItem[];
  total_evaluated: number;
  profile_summary: Record<string, string>;
  skipped_questions: string[];
  note: string;
}

export type CompatibilityOutcome = "permitted" | "conditional" | "restricted" | "unavailable";

export interface CompatibilityCheckFactor {
  id: string;
  label: string;
  status: "yes" | "no" | "caution" | "unknown";
  detail: string;
}

export type SeparatedCompatibilityStatus =
  | "appears_permitted"
  | "restricted"
  | "conditional"
  | "insufficient_information"
  | "conflicting_information"
  | "individual_eligibility_unknown";

export interface CompatibilityDecision {
  status: SeparatedCompatibilityStatus;
  title: string;
  explanation: string;
  scope: string;
  source_excerpt: string;
  source_url: string;
  verification_status: "verified_record" | "partial_record" | "unverified_record";
  uncertainty_note: string;
  next_action: string;
}

export interface CompatibilitySchemeEligibility {
  slug: string;
  short_label: string;
  title: string;
  ministry: string;
  is_state_scheme: boolean;
  state: string;
  source_url: string;
  apply_url: string;
  individual_status: "eligible" | "ineligible" | "needs_info" | "not_checked";
  satisfied_conditions: string[];
  missing_conditions: string[];
  rejection_reasons: string[];
  has_explicit_restriction: boolean;
  restriction_excerpt: string;
  has_explicit_permission: boolean;
  permission_excerpt: string;
  declaration_required: boolean;
  declaration_excerpt: string;
  has_application_bar?: boolean;
  application_bar_excerpt?: string;
  has_exclusions_text?: boolean;
}

export interface CompatibilityExcerpt {
  slug: string;
  short_label: string;
  title: string;
  source_url: string;
  apply_url: string;
  checked_at: string;
  exclusions_excerpt: string;
  eligibility_excerpt: string;
  important_instructions_excerpt: string;
}

export interface SchemeCompatibilityResult {
  outcome: CompatibilityOutcome;
  outcome_title: string;
  simple_explanation: string;
  warning_banner: string;
  application_submission?: CompatibilityDecision;
  benefit_receipt?: CompatibilityDecision;
  before_accepting_checks?: string[];
  factors: CompatibilityCheckFactor[];
  schemes: CompatibilitySchemeEligibility[];
  additional_checks: string[];
  official_excerpts: CompatibilityExcerpt[];
  profile_used: boolean;
  same_purpose: boolean;
  different_departments: boolean;
  generated_at: string;
}

export interface VoiceExplanationSection {
  id: string;
  order: number;
  title: string;
  text: string;
}

export interface ComparisonVoiceScript {
  lang: Lang;
  intro_label: string;
  full_text: string;
  sections: VoiceExplanationSection[];
  has_compatibility_info: boolean;
  compatibility_outcome: CompatibilityOutcome;
  generated_by: "gemini" | "catalog";
  privacy_note: string;
  generated_at: string;
}

export interface BalancedFinalRecommendation {
  headline: string;
  summary: string;
  by_scheme: {
    slug: string;
    short_label: string;
    title: string;
    best_when: string;
    key_check: string;
  }[];
  compatibility_outcome: CompatibilityOutcome;
  compatibility_note: string;
  disclaimer: string;
}

export type ViewId =
  | "discover"
  | "browse"
  | "assistant"
  | "profile"
  | "checklist"
  | "comparator"
  | "vault"
  | "reminders"
  | "intelligence"
  | "admin";
