/**
 * Shared TypeScript contracts for multi-clinic context selection
 * and clinic-isolated AI Knowledge Search.
 */

export type ClinicId =
  | "one_touch_al_motared"
  | "one_touch_al_markhaneya"
  | "dermadent"
  | "well_touch"
  | "new_age";

export interface ClinicConfig {
  /** Unique internal clinic/branch identifier. */
  id: ClinicId;
  /** Primary display name (includes branch when applicable). */
  name: string;
  /** Clean English name. */
  nameEn: string;
  /** Clean Arabic name. */
  nameAr: string;
  /** Branch display label in English, if multi-branch clinic. */
  branchEn?: string;
  /** Branch display label in Arabic, if multi-branch clinic. */
  branchAr?: string;
  /** Optional parent brand group (never collapses branch isolation). */
  brandGroup: string;
  /** Canonical clinic ID used in existing chatbot records (when applicable). */
  canonicalClinicId: string;
  /** Relative project path to the clinic's FAQ Knowledge Base JSON, or null if not yet supplied. */
  knowledgeBase: string | null;
  /** Whether a dedicated FAQ Knowledge Base is currently enabled and available for this clinic. */
  enabled: boolean;
  /** Optional location/operational metadata for future expansion. */
  metadata?: {
    region?: string;
    defaultCurrency?: string;
    sampleQuestions?: Array<{ text: string; lang: "ar" | "en" }>;
  };
}

/** Client-safe clinic descriptor (never exposes server file paths). */
export interface ClinicPublicInfo {
  id: ClinicId;
  name: string;
  nameEn: string;
  nameAr: string;
  branchEn?: string;
  branchAr?: string;
  brandGroup: string;
  canonicalClinicId: string;
  enabled: boolean;
  metadata?: {
    region?: string;
    defaultCurrency?: string;
    sampleQuestions?: Array<{ text: string; lang: "ar" | "en" }>;
  };
}

export type ClinicFaqAvailabilityStatus =
  | "available"
  | "available_with_conditions"
  | "unavailable"
  | "allowed"
  | "not_applicable"
  | "contraindicated"
  | "prohibited_by_health_authority"
  | "requires_doctor_approval"
  | "not_included"
  | "delayed";

export interface ClinicFaqPricing {
  amount: number;
  max_amount?: number;
  currency: string;
  type: "starting_from" | "fixed" | "upgrade_difference" | "offer_price" | string;
  unit: string;
  notes: string | null;
}

export interface ClinicFaqMedicalRules {
  requires_consultation: boolean;
  requires_price_confirmation: boolean;
  contraindications: string[];
  waiting_period: string | null;
}

export interface ClinicFaqEntry {
  id: string;
  category: string;
  treatment_or_topic: string;
  original_inquiry: string;
  normalized_intent_en: string;
  normalized_intent_ar: string;
  answer_ar: string;
  answer_en: string;
  availability_status: ClinicFaqAvailabilityStatus | string;
  alternatives: string[];
  pricing: ClinicFaqPricing | null;
  medical_conditions_and_rules: ClinicFaqMedicalRules;
  tags: string[];
  ticket_references: string[];
  last_updated: string | null;
  internal_notes: string | null;
}

export interface ClinicFaqMetadata {
  clinic_name: string;
  document_purpose?: string;
  source_file?: string;
  currency: string;
  total_entries?: number;
  date_range?: {
    from?: string;
    to?: string;
  };
  ai_agent_instructions?: string[];
}

export interface ClinicFaqDataset {
  metadata: ClinicFaqMetadata;
  knowledge_base: ClinicFaqEntry[];
}

export type ClinicAnswerLanguage = "ar" | "en";

/**
 * Sanitized search result item returned to the UI.
 * Strictly omits `internal_notes` and `ticket_references`, and preserves
 * verbatim `answer_ar` and `answer_en` from the matched JSON entry.
 */
export interface ClinicSearchResultItem {
  id: string;
  category: string;
  treatmentOrTopic: string;
  originalInquiry: string;
  normalizedIntentEn: string;
  normalizedIntentAr: string;
  answerAr: string;
  answerEn: string;
  selectedAnswer: string;
  selectedLanguage: ClinicAnswerLanguage;
  availabilityStatus: string;
  alternatives: string[];
  pricing: ClinicFaqPricing | null;
  medicalRules: ClinicFaqMedicalRules;
  tags: string[];
  lastUpdated: string | null;
  confidence: number;
  matchRank: 1 | 2;
  interpretationLabel: string;
  matchReason?: string;
}

export type ClinicSearchResponseStatus =
  | "matched"
  | "ambiguous"
  | "no_match"
  | "unavailable_kb"
  | "error";

export interface ClinicSearchResponse {
  status: ClinicSearchResponseStatus;
  clinic: ClinicPublicInfo;
  query: string;
  queryLanguage: "ar" | "en" | "mixed";
  selectedLanguage: ClinicAnswerLanguage;
  results: ClinicSearchResultItem[];
  message?: {
    ar: string;
    en: string;
    selected: string;
  };
  metadata: {
    entryCount: number;
    declaredMetadataCount?: number;
    clinicName: string;
    currency: string;
    retrievalMode: "hybrid_ai" | "deterministic_hybrid" | "none";
    aiAgentInstructions: string[];
  };
}
