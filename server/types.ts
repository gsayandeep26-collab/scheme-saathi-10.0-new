export type Lang = "en" | "hi" | "bn";

export interface LocalizedText {
  en: string;
  hi: string;
  bn: string;
}

export type ApplicantType =
  | "individual"
  | "student"
  | "farmer"
  | "government_employee"
  | "private_employee"
  | "unemployed"
  | "entrepreneur"
  | "research_scholar"
  | "senior_citizen"
  | "person_with_disability"
  | "self_help_group"
  | "institution"
  | "organization"
  | "ngo"
  | "startup"
  | "msme"
  | "government_department"
  | "unknown";

export type RuleCoverageStatus =
  | "sufficiently_structured"
  | "partially_structured"
  | "insufficient_information"
  | "manual_review_required";

export interface RuleCoverage {
  applicant_type: ApplicantType;
  applicant_type_known: boolean;
  mandatory_rules_extracted: number;
  optional_rules_extracted: number;
  unresolved_conditions: string[];
  has_exclusions: boolean;
  exclusion_review_status: "none_listed" | "requires_review" | "parsed";
  evidence_available: boolean;
  coverage_status: RuleCoverageStatus;
  review_required: boolean;
  state_only: boolean;
  non_indian_only?: boolean;
  institution_only?: boolean;
  govt_employee_only?: boolean;
}

export interface EligibilityRule {
  field: string;
  label: string;
  op: "eq" | "in" | "gte" | "lte" | "gt" | "lt" | "bool";
  value: string | number | boolean | string[];
  required: boolean;
  note?: string;
  evidence?: string;
}

export type AdminRole = "super_admin" | "scheme_manager" | "content_manager" | "ai_manager" | "viewer";

export interface SchemeRecord {
  slug: string;
  category: string;
  ministry: string;
  state_or_ministry?: string;
  state?: string;
  district?: string;
  department?: string;
  objective?: string;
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
  application_start_date?: string;
  application_deadline?: string;
  renewal_info?: string;
  translation_reviewed: boolean;
  active: boolean;
  status?: "published" | "draft" | "archived";
  is_custom?: boolean;
  updated_by?: string;
  updated_at?: string;
  title: LocalizedText;
  summary: LocalizedText;
  benefit: LocalizedText;
  benefit_amount: string;
  benefit_info?: BenefitInfo;
  link_info?: SchemeLinkInfo;
  eligibility_summary: string;
  eligibility_rules: EligibilityRule[];
  eligibility_groups?: string[];
  applicant_type?: ApplicantType;
  beneficiary_type?: string;
  rule_coverage?: RuleCoverage;
  documents_required: string[];
  optional_documents?: string[];
  conditions_full?: string;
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
  explore_categories?: string[];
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

export interface CategoryRecord {
  id: string;
  name: LocalizedText;
  description: string;
}

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  password_hash: string;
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

export interface SessionRecord {
  token: string;
  user_id: string;
  csrf: string;
  created_at: string;
  expires_at: string;
}

export interface CitizenProfile {
  applicant_type?: "individual" | "institution" | "organization";
  nationality?: "indian" | "foreign" | "prefer_not_to_say";
  age?: number;
  gender?: "female" | "male" | "other" | "prefer_not_to_say";
  state?: string;
  district?: string;
  residence?: "rural" | "urban";
  annual_income?: number;
  social_category?: "general" | "sc" | "st" | "obc" | "ews" | "other" | "prefer_not_to_say";
  education_qualification?:
    | "below_class_10"
    | "class_10"
    | "class_12"
    | "diploma"
    | "undergraduate"
    | "postgraduate"
    | "doctorate"
    | "other";
  current_status?:
    | "student"
    | "employed"
    | "self_employed"
    | "unemployed"
    | "farmer"
    | "homemaker"
    | "other";
  disability_status?: "yes" | "no" | "prefer_not_to_say";
  disability_category?:
    | "locomotor"
    | "visual"
    | "hearing"
    | "speech_language"
    | "intellectual"
    | "mental_illness"
    | "multiple"
    | "other";
  disability_percentage?: number;
  occupation?:
    | "student"
    | "farmer"
    | "private_employee"
    | "government_employee"
    | "business_owner"
    | "daily_wage_worker"
    | "homemaker"
    | "artisan_vendor"
    | "self_employed"
    | "salaried"
    | "unemployed"
    | "other";
  marital_status?: "single" | "married" | "widowed" | "divorced" | "other" | "prefer_not_to_say";
  is_government_employee?: boolean;
  existing_scholarship?: boolean;
  qualifying_percentage?: number;
  qualifying_percentile?: number;
  work_experience_years?: number;
  institution_existence_years?: number;
  chatbot_profile_consent?: boolean;
  owns_cultivable_land?: boolean;
  has_pucca_house?: boolean;
  has_bpl_or_priority_card?: boolean;
  has_girl_child_under_10?: boolean;
  has_lpg_connection?: boolean;
  income_tax_payer?: boolean;
  has_bank_account?: boolean;
}

export interface RecentlyViewedItem {
  slug: string;
  viewed_at: string;
}

export interface DocumentRecord {
  id: string;
  user_id: string;
  title: string;
  doc_type: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  stored_name: string;
  iv: string;
  auth_tag: string;
  extracted_text: string;
  detected_language: string;
  uploaded_at: string;
}

export interface ReminderRecord {
  id: string;
  user_id: string;
  scheme_slug?: string;
  title: string;
  due_date: string;
  notes: string;
  completed: boolean;
  created_at: string;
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

export interface ChatMessage {
  id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  cited_slugs: string[];
  structured?: StructuredChatReply;
  lang: Lang;
  created_at: string;
}

export interface ReviewRecord {
  id: string;
  scheme_slug: string;
  user_id: string;
  author_name: string;
  rating: number;
  comment: string;
  status: "pending" | "approved" | "hidden";
  created_at: string;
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

export interface SchemeLinkCheckRecord {
  slug: string;
  url: string;
  apply_url?: string;
  status: LinkCheckStatus;
  status_code?: number;
  final_url?: string;
  error?: string;
  checked_at: string;
  checked_by: string;
}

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

export type ReportIssueType =
  | "incorrect_eligibility"
  | "outdated_info"
  | "broken_link"
  | "incorrect_benefit"
  | "translation"
  | "other";

export interface ReportRecord {
  id: string;
  scheme_slug: string;
  scheme_title?: string;
  user_id?: string;
  report_type?: ReportIssueType;
  reason: string;
  details: string;
  reported_url?: string;
  status: "open" | "resolved" | "dismissed";
  resolution_note?: string;
  resolved_by?: string;
  resolved_at?: string;
  created_at: string;
}

export interface KnowledgeEntry {
  id: string;
  topic: string;
  content: string;
  source_url?: string;
  category?: string;
  kind?: "explanation" | "faq" | "notification" | "file";
  published?: boolean;
  updated_at: string;
  updated_by?: string;
}

export interface AuditEntry {
  id: string;
  actor_id: string;
  actor_email: string;
  action: string;
  target: string;
  module?: string;
  status?: "success" | "failure";
  previous_value?: string;
  updated_value?: string;
  created_at: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: "new" | "replied" | "closed";
  created_at: string;
}

export interface IntroMediaMeta {
  id?: string;
  filename: string;
  stored_name: string;
  mime_type: string;
  size_bytes: number;
  title: string;
  description: string;
  thumbnail_stored_name?: string;
  thumbnail_mime_type?: string;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  visible?: boolean;
  status?: "published" | "draft";
  storage_location?: string;
  uploaded_at: string;
  uploaded_by: string;
}

export interface VideoUploadSession {
  id: string;
  filename: string;
  stored_part_name: string;
  mime_type: string;
  total_size: number;
  received_bytes: number;
  title: string;
  description: string;
  autoplay: boolean;
  loop: boolean;
  muted: boolean;
  visible: boolean;
  status: "uploading" | "completed" | "aborted" | "failed";
  error?: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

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
  icon:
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
  icon: SmartChecklistDocument["icon"];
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

export interface SchemeVersionEntry {
  id: string;
  slug: string;
  scheme_title: string;
  admin_email: string;
  reason: string;
  action: "create" | "update" | "import" | "archive" | "restore" | "publish" | "eligibility";
  previous_snapshot: SchemeRecord | null;
  updated_snapshot: SchemeRecord;
  created_at: string;
}

export interface CmsBanner {
  id: string;
  title: string;
  subtitle: string;
  cta_label: string;
  cta_url: string;
  image_url?: string;
  active: boolean;
}

export interface CmsFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface CmsContent {
  hero_heading: string;
  hero_highlight: string;
  tagline: string;
  intro_text: string;
  about_title: string;
  about_body: string;
  feature_descriptions: {
    id: string;
    title: string;
    description: string;
  }[];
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
  faqs: CmsFaqItem[];
  banners: CmsBanner[];
  media_assets: { id: string; label: string; url: string; mime_type: string; uploaded_at: string }[];
  status: "published" | "draft";
  updated_at: string;
  updated_by: string;
}

export interface CmsVersionEntry {
  id: string;
  admin_email: string;
  note: string;
  snapshot: CmsContent;
  created_at: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  level: "info" | "important" | "maintenance";
  placement: "banner" | "homepage" | "both";
  link_url?: string;
  link_label?: string;
  active: boolean;
  starts_at?: string;
  expires_at?: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

export interface AiConfigRecord {
  provider: "google_gemini";
  model: string;
  system_prompt: string;
  personality: string;
  default_language: Lang;
  max_response_length: "concise" | "balanced" | "detailed";
  thinking_level: "minimal" | "low" | "medium" | "high";
  rate_limit_per_min: number;
  response_behavior: "strict_grounded" | "helpful_explained";
  active: boolean;
  api_key_encrypted?: string;
  api_key_iv?: string;
  api_key_auth_tag?: string;
  api_key_masked?: string;
  last_tested_at?: string;
  last_test_ok?: boolean;
  last_test_message?: string;
  updated_at: string;
  updated_by: string;
}

export interface AiPromptVersionEntry {
  id: string;
  prompt: string;
  model: string;
  admin_email: string;
  note: string;
  created_at: string;
}

export interface IntegrationRecord {
  id: string;
  name: string;
  category: "ai" | "translation" | "speech" | "verification" | "notification";
  description: string;
  enabled: boolean;
  adapter_type: "gemini_api" | "gemini_tts" | "gemini_transcribe" | "official_url_validator";
  instructions: string;
  permissions: string[];
  config_masked?: string;
  last_tested_at?: string;
  last_test_ok?: boolean;
  last_test_message?: string;
  error_log: { at: string; message: string }[];
}

export interface DocumentRequirementOverride {
  id: string;
  scheme_slug: string;
  name: string;
  description: string;
  requirement_level: DocumentRequirementLevel;
  issuing_authority: string;
  preparation_instructions: string;
  official_url?: string;
  validity_or_format?: string;
  archived: boolean;
  updated_at: string;
  updated_by: string;
}

export interface DocumentHistoryEntry {
  id: string;
  scheme_slug: string;
  doc_name: string;
  action: "add" | "update" | "archive" | "restore";
  admin_email: string;
  summary: string;
  created_at: string;
}

export interface ComparatorSettings {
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

export interface SiteSettings {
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

export interface AnalyticsStore {
  total_searches: number;
  total_eligibility_checks: number;
  total_checklists: number;
  total_comparisons: number;
  total_ai_queries: number;
  total_errors: number;
  scheme_views: Record<string, number>;
  category_searches: Record<string, number>;
  feature_usage: Record<string, number>;
  language_prefs: Record<string, number>;
  missing_documents?: Record<string, number>;
  eligibility_friction?: Record<string, number>;
  application_difficulties?: Record<string, number>;
  regional_activity?: Record<string, number>;
  top_questions: { query: string; count: number; last_at: string }[];
  recent_errors: { id: string; source: string; message: string; at: string }[];
}

export interface BackupRecord {
  id: string;
  kind: "schemes" | "cms" | "config" | "full_snapshot";
  filename: string;
  size_bytes: number;
  summary: string;
  created_by: string;
  created_at: string;
}

export interface DatabaseSchema {
  users: UserRecord[];
  sessions: SessionRecord[];
  schemes: SchemeRecord[];
  scheme_overrides?: Record<string, Partial<SchemeRecord>>;
  scheme_versions?: SchemeVersionEntry[];
  categories: CategoryRecord[];
  profiles: Record<string, CitizenProfile>;
  saved: Record<string, string[]>;
  recently_viewed?: Record<string, RecentlyViewedItem[]>;
  checklists: Record<string, Record<string, Record<string, boolean>>>;
  smart_checklists?: Record<string, SavedSmartChecklist[]>;
  saved_comparisons?: Record<string, SavedComparison[]>;
  documents: DocumentRecord[];
  document_overrides?: DocumentRequirementOverride[];
  document_history?: DocumentHistoryEntry[];
  reminders: ReminderRecord[];
  chat_history: ChatMessage[];
  reviews: ReviewRecord[];
  reports: ReportRecord[];
  knowledge: KnowledgeEntry[];
  audit_log: AuditEntry[];
  contact_messages: ContactMessage[];
  intro_media: IntroMediaMeta | null;
  intro_media_history?: IntroMediaMeta[];
  video_uploads?: VideoUploadSession[];
  cms_content?: CmsContent;
  cms_draft?: CmsContent | null;
  cms_versions?: CmsVersionEntry[];
  announcements?: AnnouncementItem[];
  ai_config?: AiConfigRecord;
  ai_prompt_versions?: AiPromptVersionEntry[];
  integrations?: IntegrationRecord[];
  comparator_settings?: ComparatorSettings;
  site_settings?: SiteSettings;
  analytics?: AnalyticsStore;
  backups?: BackupRecord[];
  scheme_link_checks?: Record<string, SchemeLinkCheckRecord>;
  admin_claimed: boolean;
}
