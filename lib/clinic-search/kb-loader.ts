/**
 * Server-only Clinic Knowledge Base Loader, Validator & In-Memory Cache.
 *
 * Security & Isolation Guarantees:
 * - Never runs in browser/client bundles (`assertServerContext()`).
 * - Resolves file paths strictly from the centralized `CLINIC_CONFIGS` registry;
 *   never accepts an arbitrary path from client requests.
 * - Enforces path containment inside `<project>/data/Search`.
 * - Never falls back to another clinic's JSON file when a clinic is unconfigured,
 *   missing, or malformed.
 * - Validates actual `knowledge_base` array length dynamically rather than trusting metadata counts.
 */

import fs from "node:fs";
import path from "node:path";
import { getClinicConfigSafe } from "@/constants/clinics";
import type {
  ClinicConfig,
  ClinicFaqDataset,
  ClinicFaqEntry,
  ClinicFaqMedicalRules,
  ClinicFaqPricing,
  ClinicId,
} from "@/types/clinic-search";

const SEARCH_DATA_ROOT = path.resolve(process.cwd(), "data", "Search");

export interface LoadedClinicKnowledgeBase {
  clinic: ClinicConfig;
  metadata: {
    clinicName: string;
    currency: string;
    declaredTotalEntries?: number;
    actualEntryCount: number;
    aiAgentInstructions: string[];
  };
  entries: readonly ClinicFaqEntry[];
  entryById: ReadonlyMap<string, ClinicFaqEntry>;
  loadedAt: string;
  fileMtimeMs: number;
}

export type ClinicKBLoadResult =
  | { ok: true; kb: LoadedClinicKnowledgeBase }
  | {
      ok: false;
      reason: "invalid_clinic" | "unavailable_kb" | "missing_file" | "invalid_json";
      clinic?: ClinicConfig;
      error: string;
    };

const clinicKbCache = new Map<ClinicId, LoadedClinicKnowledgeBase>();

function assertServerContext(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "[Terra Security] Clinic Knowledge Base loader must only run on the server."
    );
  }
}

function isNonEmptyString(val: unknown): val is string {
  return typeof val === "string" && val.trim().length > 0;
}

function isStringArray(val: unknown): val is string[] {
  return Array.isArray(val) && val.every((item) => typeof item === "string");
}

function validatePricing(raw: unknown): ClinicFaqPricing | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.amount !== "number" ||
    !Number.isFinite(obj.amount) ||
    !isNonEmptyString(obj.currency) ||
    !isNonEmptyString(obj.type) ||
    !isNonEmptyString(obj.unit)
  ) {
    return undefined;
  }
  if (
    obj.max_amount !== undefined &&
    (typeof obj.max_amount !== "number" || !Number.isFinite(obj.max_amount))
  ) {
    return undefined;
  }
  return {
    amount: obj.amount,
    ...(obj.max_amount !== undefined ? { max_amount: obj.max_amount } : {}),
    currency: obj.currency,
    type: obj.type,
    unit: obj.unit,
    notes: typeof obj.notes === "string" ? obj.notes : null,
  };
}

function validateMedicalRules(raw: unknown): ClinicFaqMedicalRules | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.requires_consultation !== "boolean" ||
    typeof obj.requires_price_confirmation !== "boolean" ||
    !isStringArray(obj.contraindications)
  ) {
    return undefined;
  }
  if (obj.waiting_period !== null && typeof obj.waiting_period !== "string") {
    return undefined;
  }
  return {
    requires_consultation: obj.requires_consultation,
    requires_price_confirmation: obj.requires_price_confirmation,
    contraindications: obj.contraindications,
    waiting_period: obj.waiting_period,
  };
}

export function validateClinicFaqDataset(
  raw: unknown
): { valid: true; dataset: ClinicFaqDataset } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") {
    return { valid: false, errors: ["Knowledge base root must be a JSON object."] };
  }

  const obj = raw as Record<string, unknown>;
  const metadata = obj.metadata;
  if (!metadata || typeof metadata !== "object") {
    errors.push("Missing metadata object.");
  }

  if (!Array.isArray(obj.knowledge_base) || obj.knowledge_base.length === 0) {
    errors.push("knowledge_base must be a non-empty array.");
    return { valid: false, errors };
  }

  const seenIds = new Set<string>();
  const validatedEntries: ClinicFaqEntry[] = [];

  for (let i = 0; i < obj.knowledge_base.length; i++) {
    const item = obj.knowledge_base[i];
    if (!item || typeof item !== "object") {
      errors.push(`Entry at index ${i} must be an object.`);
      continue;
    }
    const e = item as Record<string, unknown>;

    if (!isNonEmptyString(e.id)) {
      errors.push(`Entry at index ${i} is missing a valid id.`);
      continue;
    }
    if (seenIds.has(e.id)) {
      errors.push(`Duplicate entry id "${e.id}".`);
      continue;
    }
    seenIds.add(e.id);

    if (!isNonEmptyString(e.category)) {
      errors.push(`Entry "${e.id}" is missing category.`);
    }
    if (!isNonEmptyString(e.treatment_or_topic)) {
      errors.push(`Entry "${e.id}" is missing treatment_or_topic.`);
    }
    if (!isNonEmptyString(e.answer_ar) || !isNonEmptyString(e.answer_en)) {
      errors.push(`Entry "${e.id}" must include both answer_ar and answer_en.`);
    }
    if (!isNonEmptyString(e.availability_status)) {
      errors.push(`Entry "${e.id}" is missing availability_status.`);
    }
    if (!isStringArray(e.alternatives)) {
      errors.push(`Entry "${e.id}" alternatives must be a string array.`);
    }
    if (!isStringArray(e.tags)) {
      errors.push(`Entry "${e.id}" tags must be a string array.`);
    }

    const pricing = validatePricing(e.pricing);
    if (pricing === undefined) {
      errors.push(`Entry "${e.id}" has invalid pricing object.`);
    }

    const medicalRules = validateMedicalRules(e.medical_conditions_and_rules);
    if (!medicalRules) {
      errors.push(`Entry "${e.id}" has invalid medical_conditions_and_rules.`);
    }

    if (errors.length > 0) continue;

    validatedEntries.push({
      id: e.id,
      category: String(e.category),
      treatment_or_topic: String(e.treatment_or_topic),
      original_inquiry: typeof e.original_inquiry === "string" ? e.original_inquiry : "",
      normalized_intent_en:
        typeof e.normalized_intent_en === "string" ? e.normalized_intent_en : "",
      normalized_intent_ar:
        typeof e.normalized_intent_ar === "string" ? e.normalized_intent_ar : "",
      answer_ar: String(e.answer_ar),
      answer_en: String(e.answer_en),
      availability_status: String(e.availability_status),
      alternatives: e.alternatives as string[],
      pricing: pricing ?? null,
      medical_conditions_and_rules: medicalRules!,
      tags: e.tags as string[],
      ticket_references: isStringArray(e.ticket_references) ? e.ticket_references : [],
      last_updated: typeof e.last_updated === "string" ? e.last_updated : null,
      internal_notes: typeof e.internal_notes === "string" ? e.internal_notes : null,
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors: errors.slice(0, 10) };
  }

  const metaObj = (metadata || {}) as Record<string, unknown>;
  const declaredTotal =
    typeof metaObj.total_entries === "number" ? metaObj.total_entries : undefined;

  return {
    valid: true,
    dataset: {
      metadata: {
        clinic_name: isNonEmptyString(metaObj.clinic_name)
          ? metaObj.clinic_name
          : "Clinic Knowledge Base",
        document_purpose:
          typeof metaObj.document_purpose === "string"
            ? metaObj.document_purpose
            : undefined,
        source_file:
          typeof metaObj.source_file === "string" ? metaObj.source_file : undefined,
        currency: isNonEmptyString(metaObj.currency) ? metaObj.currency : "AED",
        total_entries: declaredTotal,
        date_range:
          metaObj.date_range && typeof metaObj.date_range === "object"
            ? (metaObj.date_range as { from?: string; to?: string })
            : undefined,
        ai_agent_instructions: isStringArray(metaObj.ai_agent_instructions)
          ? metaObj.ai_agent_instructions
          : [],
      },
      knowledge_base: validatedEntries,
    },
  };
}

function isPathInsideSearchRoot(resolvedPath: string): boolean {
  const rel = path.relative(SEARCH_DATA_ROOT, resolvedPath);
  return Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function extractSafeSearchSubpath(configuredPath: string): string | null {
  const normalized = configuredPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized.startsWith("data/Search/")) {
    return null;
  }
  const subPath = normalized.slice("data/Search/".length);
  if (!subPath || subPath.split("/").some((seg) => !seg || seg === "." || seg === "..")) {
    return null;
  }
  return subPath;
}

/**
 * Load, validate, and cache the selected clinic's dedicated JSON Knowledge Base.
 * Strictly isolated per clinicId — never accesses or falls back to another clinic's file.
 */
export function loadClinicKnowledgeBase(clinicId: unknown): ClinicKBLoadResult {
  assertServerContext();

  const clinic = getClinicConfigSafe(clinicId);
  if (!clinic) {
    return {
      ok: false,
      reason: "invalid_clinic",
      error: "Invalid or unrecognized clinic identifier.",
    };
  }

  if (!clinic.enabled || !clinic.knowledgeBase) {
    return {
      ok: false,
      reason: "unavailable_kb",
      clinic,
      error: `No FAQ knowledge base is configured for ${clinic.name} yet.`,
    };
  }

  const subPath = extractSafeSearchSubpath(clinic.knowledgeBase);
  const resolvedPath = subPath
    ? path.join(process.cwd(), "data", "Search", subPath)
    : null;
  if (!resolvedPath || !isPathInsideSearchRoot(resolvedPath)) {
    return {
      ok: false,
      reason: "invalid_clinic",
      clinic,
      error: "Knowledge base path violates search data containment policy.",
    };
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolvedPath);
    if (!stat.isFile()) {
      return {
        ok: false,
        reason: "missing_file",
        clinic,
        error: `Knowledge base file is missing for ${clinic.name}.`,
      };
    }
  } catch {
    return {
      ok: false,
      reason: "missing_file",
      clinic,
      error: `Knowledge base file is missing for ${clinic.name}.`,
    };
  }

  const cached = clinicKbCache.get(clinic.id);
  if (cached && cached.fileMtimeMs === stat.mtimeMs) {
    return { ok: true, kb: cached };
  }

  let parsedRaw: unknown;
  try {
    const rawContent = fs.readFileSync(resolvedPath, "utf8");
    parsedRaw = JSON.parse(rawContent);
  } catch (err) {
    return {
      ok: false,
      reason: "invalid_json",
      clinic,
      error:
        err instanceof Error
          ? `Malformed JSON knowledge base for ${clinic.name}: ${err.message}`
          : `Malformed JSON knowledge base for ${clinic.name}.`,
    };
  }

  const validation = validateClinicFaqDataset(parsedRaw);
  if (!validation.valid) {
    return {
      ok: false,
      reason: "invalid_json",
      clinic,
      error: `Knowledge base validation failed for ${clinic.name}: ${validation.errors.join("; ")}`,
    };
  }

  const { dataset } = validation;
  const entryById = new Map<string, ClinicFaqEntry>();
  for (const entry of dataset.knowledge_base) {
    entryById.set(entry.id, entry);
  }

  const loaded: LoadedClinicKnowledgeBase = {
    clinic,
    metadata: {
      clinicName: dataset.metadata.clinic_name,
      currency: dataset.metadata.currency,
      declaredTotalEntries: dataset.metadata.total_entries,
      actualEntryCount: dataset.knowledge_base.length,
      aiAgentInstructions: dataset.metadata.ai_agent_instructions ?? [],
    },
    entries: dataset.knowledge_base,
    entryById,
    loadedAt: new Date().toISOString(),
    fileMtimeMs: stat.mtimeMs,
  };

  clinicKbCache.set(clinic.id, loaded);
  return { ok: true, kb: loaded };
}

/** Clear cached clinic KBs (useful after file updates or in tests). */
export function invalidateClinicKnowledgeCache(clinicId?: ClinicId): void {
  if (clinicId) {
    clinicKbCache.delete(clinicId);
  } else {
    clinicKbCache.clear();
  }
}

export function getCachedClinicEntryCount(clinicId: ClinicId): number | null {
  return clinicKbCache.get(clinicId)?.metadata.actualEntryCount ?? null;
}
