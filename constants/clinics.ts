/**
 * Centralized Multi-Clinic Configuration Registry.
 *
 * Adding a new clinic's FAQ Knowledge Base requires only registering its JSON file path
 * and setting `enabled: true` here — never cross-referencing or falling back across clinics.
 */

import type { ClinicConfig, ClinicId, ClinicPublicInfo } from "@/types/clinic-search";

export const DEFAULT_CLINIC_ID: ClinicId = "well_touch";

export const CLINIC_CONFIGS: readonly ClinicConfig[] = [
  {
    id: "one_touch_al_motared",
    name: "One Touch (Al Mo'tared)",
    nameEn: "One Touch — Al Mo'tared",
    nameAr: "وان تاتش (المعترض)",
    branchEn: "Al Mo'tared",
    branchAr: "المعترض",
    brandGroup: "One Touch",
    canonicalClinicId: "one-touch",
    knowledgeBase: null,
    enabled: false,
    metadata: {
      region: "UAE",
      defaultCurrency: "AED",
    },
  },
  {
    id: "one_touch_al_markhaneya",
    name: "One Touch (Al Markhaneya)",
    nameEn: "One Touch — Al Markhaneya",
    nameAr: "وان تاتش (المرخانية)",
    branchEn: "Al Markhaneya",
    branchAr: "المرخانية",
    brandGroup: "One Touch",
    canonicalClinicId: "one-touch",
    knowledgeBase: null,
    enabled: false,
    metadata: {
      region: "UAE",
      defaultCurrency: "AED",
    },
  },
  {
    id: "dermadent",
    name: "Dermadent",
    nameEn: "Dermadent",
    nameAr: "ديرمادنت",
    brandGroup: "Dermadent",
    canonicalClinicId: "dermadent",
    knowledgeBase: null,
    enabled: false,
    metadata: {
      region: "UAE",
      defaultCurrency: "AED",
    },
  },
  {
    id: "well_touch",
    name: "Well Touch",
    nameEn: "Well Touch",
    nameAr: "ويل تاتش",
    brandGroup: "Well Touch",
    canonicalClinicId: "well-touch",
    knowledgeBase: "data/Search/Well_Touch/Well_Touch_Clinic_Answers_and_Questions.json",
    enabled: true,
    metadata: {
      region: "UAE",
      defaultCurrency: "AED",
      sampleQuestions: [
        { text: "هل متاح فيشل بيكيني؟", lang: "ar" },
        { text: "Is RF Microneedling available?", lang: "en" },
        { text: "هل ينفع تقشير وهي بتاخد ريكوتان؟", lang: "ar" },
        { text: "What is the price of belly button piercing?", lang: "en" },
        { text: "اسم جهاز ال RF اللي في العيادة ايه؟", lang: "ar" },
        { text: "Is PRF available for under-eye?", lang: "en" },
      ],
    },
  },
  {
    id: "new_age",
    name: "New Age",
    nameEn: "New Age",
    nameAr: "نيو إيدج",
    brandGroup: "New Age",
    canonicalClinicId: "new-age",
    knowledgeBase: null,
    enabled: false,
    metadata: {
      region: "UAE",
      defaultCurrency: "AED",
    },
  },
] as const;

const CLINIC_BY_ID = new Map<ClinicId, ClinicConfig>(
  CLINIC_CONFIGS.map((clinic) => [clinic.id, clinic])
);

export const CLINIC_ID_LIST: readonly ClinicId[] = CLINIC_CONFIGS.map((c) => c.id);

export function isValidClinicId(value: unknown): value is ClinicId {
  return typeof value === "string" && CLINIC_BY_ID.has(value as ClinicId);
}

export function getClinicConfig(clinicId: ClinicId): ClinicConfig {
  const found = CLINIC_BY_ID.get(clinicId);
  if (!found) {
    throw new Error(`Unknown clinic identifier: ${String(clinicId)}`);
  }
  return found;
}

export function getClinicConfigSafe(clinicId: unknown): ClinicConfig | null {
  if (!isValidClinicId(clinicId)) return null;
  return CLINIC_BY_ID.get(clinicId) ?? null;
}

export function toPublicClinicInfo(cfg: ClinicConfig): ClinicPublicInfo {
  return {
    id: cfg.id,
    name: cfg.name,
    nameEn: cfg.nameEn,
    nameAr: cfg.nameAr,
    branchEn: cfg.branchEn,
    branchAr: cfg.branchAr,
    brandGroup: cfg.brandGroup,
    canonicalClinicId: cfg.canonicalClinicId,
    enabled: cfg.enabled,
    metadata: cfg.metadata,
  };
}

export function getPublicClinicList(): ClinicPublicInfo[] {
  return CLINIC_CONFIGS.map(toPublicClinicInfo);
}
