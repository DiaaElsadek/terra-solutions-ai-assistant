/**
 * Clinic-Isolated Hybrid Semantic Knowledge Search Engine.
 *
 * Architecture & Zero-Hallucination Policy:
 * 1. Validates `clinicId` strictly via server-side registry (`loadClinicKnowledgeBase`).
 *    Never mixes clinics, never searches across all clinics, and never falls back to another clinic.
 * 2. Uses pre-indexed bilingual normalization, Arabizi decoding, phonetic skeleton matching,
 *    and concept/body-area/context alignment to shortlist <= 8 candidates from the selected clinic.
 * 3. When Gemini is configured on the server, passes ONLY the bounded shortlist (never answers,
 *    never internal_notes, never the full KB) for semantic intent verification & disambiguation,
 *    returning candidate IDs and confidence scores only.
 * 4. Validates every returned entry ID against the selected clinic's validated JSON map
 *    and extracts `answer_ar` or `answer_en` verbatim without rewriting or embellishing.
 * 5. Enforces configurable confidence thresholds and a strict maximum of 2 results.
 */

import { getClinicConfigSafe, toPublicClinicInfo } from "@/constants/clinics";
import { resolveGeminiKey } from "@/lib/ai/gemini-provider";
import { redactCustomerPII } from "@/lib/security/privacy";
import { arabicPhoneticSkeleton } from "@/lib/knowledge/transliteration";
import type {
  ClinicAnswerLanguage,
  ClinicConfig,
  ClinicFaqEntry,
  ClinicPublicInfo,
  ClinicSearchResponse,
  ClinicSearchResultItem,
} from "@/types/clinic-search";
import {
  loadClinicKnowledgeBase,
  type LoadedClinicKnowledgeBase,
} from "./kb-loader";
import {
  analyzeClinicQuery,
  extractConceptIdsFromText,
  normalizeClinicText,
  type NormalizedClinicQuery,
} from "./language-normalizer";

export const CLINIC_SEARCH_CONFIG = {
  maxResults: 2,
  shortlistLimit: 8,
  minDeterministicScore: 10.5,
  minConfidence: 0.55,
  secondaryMinConfidence: 0.62,
  ambiguityScoreRatio: 0.76,
  aiTimeoutMs: 8_000,
} as const;

export const NO_MATCH_MESSAGES = {
  ar: "لم يتم العثور على إجابة مؤكدة لهذا السؤال في قاعدة بيانات العيادة المختارة.",
  en: "No confirmed answer was found for this question in the selected clinic's knowledge base.",
} as const;

export function buildUnavailableClinicMessage(clinic: ClinicConfig | ClinicPublicInfo): {
  ar: string;
  en: string;
} {
  return {
    ar: `قاعدة المعرفة الخاصة بعيادة ${clinic.nameAr} غير متوفرة حاليًا. لم يتم إضافة ملف الأسئلة والأجوبة الخاص بهذه العيادة بعد، ولا يتم استخدام بيانات أي عيادة أخرى كبديل.`,
    en: `No knowledge base is currently available for ${clinic.name}. This clinic's FAQ dataset has not been added yet, and data from other clinics is never used as a fallback.`,
  };
}

interface IndexedFaqItem {
  entry: ClinicFaqEntry;
  topicNorm: string;
  inquiryNorm: string;
  intentEnNorm: string;
  intentArNorm: string;
  tagsNorm: string[];
  alternativesNorm: string[];
  categoryNorm: string;
  answersNorm: string;
  primaryConceptIds: Set<string>;
  alternativeConceptIds: Set<string>;
  bodyAreaConcepts: Set<string>;
  treatmentConcepts: Set<string>;
  conditionConcepts: Set<string>;
  primaryTokens: Set<string>;
  phoneticSet: Set<string>;
}

interface IndexedClinicKB {
  items: IndexedFaqItem[];
  termIdf: Map<string, number>;
  allDomainTokens: Set<string>;
}

const indexedKbCache = new WeakMap<LoadedClinicKnowledgeBase, IndexedClinicKB>();

function buildIndexedKB(kb: LoadedClinicKnowledgeBase): IndexedClinicKB {
  const cached = indexedKbCache.get(kb);
  if (cached) return cached;

  const docFreq = new Map<string, number>();
  const allDomainTokens = new Set<string>();

  const items: IndexedFaqItem[] = kb.entries.map((entry) => {
    const topicNorm = normalizeClinicText(entry.treatment_or_topic);
    const inquiryNorm = normalizeClinicText(entry.original_inquiry);
    const intentEnNorm = normalizeClinicText(entry.normalized_intent_en);
    const intentArNorm = normalizeClinicText(entry.normalized_intent_ar);
    const tagsNorm = entry.tags.map((t) => normalizeClinicText(t)).filter(Boolean);
    const alternativesNorm = entry.alternatives
      .map((a) => normalizeClinicText(a))
      .filter(Boolean);
    const categoryNorm = normalizeClinicText(entry.category);
    const answersNorm = normalizeClinicText(`${entry.answer_ar} ${entry.answer_en}`);

    const primaryText = `${topicNorm} ${inquiryNorm} ${intentEnNorm} ${intentArNorm} ${tagsNorm.join(" ")}`;
    const primaryConceptIds = extractConceptIdsFromText(primaryText);
    const alternativeConceptIds = extractConceptIdsFromText(alternativesNorm.join(" "));

    const bodyAreaConcepts = new Set<string>();
    const treatmentConcepts = new Set<string>();
    const conditionConcepts = new Set<string>();
    for (const cid of primaryConceptIds) {
      if (cid.startsWith("area_")) bodyAreaConcepts.add(cid);
      else if (cid.startsWith("cond_")) conditionConcepts.add(cid);
      else if (!cid.startsWith("intent_")) treatmentConcepts.add(cid);
    }

    const rawTokens = primaryText
      .replace(/[^\p{L}\p{N}+\s.-]/gu, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    const primaryTokens = new Set<string>(rawTokens);
    const phoneticSet = new Set<string>();

    for (const tok of primaryTokens) {
      allDomainTokens.add(tok);
      const sk = arabicPhoneticSkeleton(tok);
      if (sk.length >= 3) phoneticSet.add(sk);
    }

    const docTokens = new Set<string>([
      ...primaryTokens,
      ...alternativesNorm.join(" ").split(/\s+/).filter(Boolean),
    ]);
    for (const dt of docTokens) {
      docFreq.set(dt, (docFreq.get(dt) || 0) + 1);
    }

    return {
      entry,
      topicNorm,
      inquiryNorm,
      intentEnNorm,
      intentArNorm,
      tagsNorm,
      alternativesNorm,
      categoryNorm,
      answersNorm,
      primaryConceptIds,
      alternativeConceptIds,
      bodyAreaConcepts,
      treatmentConcepts,
      conditionConcepts,
      primaryTokens,
      phoneticSet,
    };
  });

  const N = Math.max(1, items.length);
  const termIdf = new Map<string, number>();
  for (const [term, df] of docFreq.entries()) {
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    termIdf.set(term, Math.min(2.5, Math.max(0.75, idf / 2 + 0.65)));
  }

  const built: IndexedClinicKB = { items, termIdf, allDomainTokens };
  indexedKbCache.set(kb, built);
  return built;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function fieldContainsTerm(text: string, term: string): boolean {
  if (!text || !term) return false;
  if (term.includes(" ")) {
    return text.includes(term);
  }
  if (term.length <= 4) {
    return new RegExp(
      `(^|[^\\p{L}\\p{N}])${escapeRegExp(term)}([^\\p{L}\\p{N}]|$)`,
      "u"
    ).test(text);
  }
  return text.includes(term);
}

interface ScoredCandidate {
  item: IndexedFaqItem;
  score: number;
  confidence: number;
  matchedConcepts: string[];
  reason: string;
}

function scoreEntriesDeterministically(
  indexedKb: IndexedClinicKB,
  plan: NormalizedClinicQuery
): ScoredCandidate[] {
  const {
    normalized,
    tokens,
    tokenExpansions,
    concepts,
    treatmentConcepts,
    bodyAreaConcepts,
    conditionConcepts,
    intentConcepts,
  } = plan;

  if (tokens.length === 0 && concepts.size === 0) {
    return [];
  }

  const asksAlternative = intentConcepts.has("intent_alternatives");
  const coreConcepts = new Set<string>([
    ...treatmentConcepts,
    ...bodyAreaConcepts,
    ...conditionConcepts,
  ]);

  // Out-of-scope domain guard: require at least one core clinic entity OR direct KB token match
  const hasAnyDomainSignal =
    coreConcepts.size > 0 ||
    tokens.some((t) => indexedKb.allDomainTokens.has(t));
  if (!hasAnyDomainSignal) {
    return [];
  }

  const candidates: ScoredCandidate[] = [];

  for (const item of indexedKb.items) {
    let score = 0;
    const reasons: string[] = [];

    // 1. Exact/near-exact inquiry or intent phrase match
    if (normalized.length >= 4) {
      if (
        item.inquiryNorm === normalized ||
        item.intentArNorm === normalized ||
        item.intentEnNorm === normalized ||
        item.topicNorm === normalized
      ) {
        score += 36;
        reasons.push("Exact inquiry/intent match");
      } else if (
        item.inquiryNorm.includes(normalized) ||
        item.topicNorm.includes(normalized) ||
        item.intentEnNorm.includes(normalized) ||
        item.intentArNorm.includes(normalized)
      ) {
        score += 18;
        reasons.push("Phrase match in topic or intent");
      }
    }

    // 2. Primary concept alignment (treatments + body areas + clinical contexts)
    const matchedPrimaryConcepts: string[] = [];
    const matchedAlternativeConcepts: string[] = [];

    for (const cid of coreConcepts) {
      if (item.primaryConceptIds.has(cid)) {
        matchedPrimaryConcepts.push(cid);
      } else if (item.alternativeConceptIds.has(cid)) {
        matchedAlternativeConcepts.push(cid);
      }
    }

    if (matchedPrimaryConcepts.length > 0) {
      const ratio =
        coreConcepts.size > 0 ? matchedPrimaryConcepts.length / coreConcepts.size : 1;
      score += matchedPrimaryConcepts.length * 11 + ratio * 16;
      reasons.push(`Matched concepts: ${matchedPrimaryConcepts.join(", ")}`);
    }

    if (matchedAlternativeConcepts.length > 0) {
      // Lower weight unless user asked for alternatives or no primary treatment matched
      score += matchedAlternativeConcepts.length * (asksAlternative ? 9 : 3.5);
    }

    // Extra synergy when BOTH a specific treatment AND a specific body area/condition match
    const matchedTreatments = matchedPrimaryConcepts.filter((c) =>
      treatmentConcepts.has(c)
    ).length;
    const matchedAreas = matchedPrimaryConcepts.filter((c) =>
      bodyAreaConcepts.has(c)
    ).length;
    const matchedConditions = matchedPrimaryConcepts.filter((c) =>
      conditionConcepts.has(c)
    ).length;

    if (matchedTreatments >= 1 && (matchedAreas >= 1 || matchedConditions >= 1)) {
      score += 14;
      reasons.push("Exact treatment + body area/context alignment");
    }

    // Intent alignment (pricing, alternatives, device specs/model, schedules/waiting period)
    if (plan.asksPrice && item.entry.pricing !== null) {
      score += 4.5;
      reasons.push("Contains verified pricing");
    }
    for (const ic of intentConcepts) {
      if (ic === "intent_alternatives" && item.entry.alternatives.length > 0) {
        score += 4;
      }
      if (
        ic === "intent_specs_model" &&
        (item.entry.category === "Clinic Devices & Equipment" ||
          /model|spot size|compomat|syncro/i.test(item.topicNorm))
      ) {
        score += 5;
      }
      if (
        ic === "intent_schedule_interval" &&
        (Boolean(item.entry.medical_conditions_and_rules.waiting_period) ||
          item.entry.category === "Treatment Schedules & Intervals" ||
          item.entry.category === "Post-Procedure Aftercare" ||
          item.entry.category === "Post-Procedure & Compatibility")
      ) {
        score += 5;
      }
    }

    // Body-area contradiction penalty:
    // If query explicitly requested a specific body area (e.g. bikini) and this entry
    // targets a DIFFERENT body area (e.g. buttocks or inner thighs) without matching the requested area
    if (bodyAreaConcepts.size > 0 && matchedAreas === 0 && item.bodyAreaConcepts.size > 0) {
      score -= 18;
    }

    // Condition contradiction penalty:
    // If query focuses on a condition (e.g. roaccutane, thyroid, breastfeeding) and entry misses it while targeting another condition
    if (
      conditionConcepts.size > 0 &&
      matchedConditions === 0 &&
      item.conditionConcepts.size > 0
    ) {
      score -= 10;
    }

    // 3. Token & per-token expansion BM25-weighted field matching
    let matchedQueryTokens = 0;
    for (const token of tokens) {
      const idf = indexedKb.termIdf.get(token) ?? 1.0;
      let tokenBest = 0;

      if (fieldContainsTerm(item.topicNorm, token)) {
        tokenBest = Math.max(tokenBest, 8.5 * idf);
      }
      if (item.tagsNorm.some((t) => fieldContainsTerm(t, token))) {
        tokenBest = Math.max(tokenBest, 8.0 * idf);
      }
      if (
        fieldContainsTerm(item.intentEnNorm, token) ||
        fieldContainsTerm(item.intentArNorm, token) ||
        fieldContainsTerm(item.inquiryNorm, token)
      ) {
        tokenBest = Math.max(tokenBest, 7.0 * idf);
      }
      if (fieldContainsTerm(item.categoryNorm, token)) {
        tokenBest = Math.max(tokenBest, 3.0 * idf);
      }
      if (fieldContainsTerm(item.answersNorm, token)) {
        tokenBest = Math.max(tokenBest, 2.5 * idf);
      }
      if (item.alternativesNorm.some((a) => fieldContainsTerm(a, token))) {
        tokenBest = Math.max(tokenBest, (asksAlternative ? 6.5 : 2.2) * idf);
      }

      if (tokenBest === 0) {
        const sk = arabicPhoneticSkeleton(token);
        if (sk.length >= 3 && item.phoneticSet.has(sk)) {
          tokenBest = Math.max(tokenBest, 6.0);
        }
        // Check ONLY this specific token's own synonym/Arabizi expansions
        const perTokenVariants = tokenExpansions[token] || [];
        for (const exp of perTokenVariants) {
          if (exp === token || exp.length < 2) continue;
          if (
            fieldContainsTerm(item.topicNorm, exp) ||
            item.tagsNorm.some((t) => fieldContainsTerm(t, exp)) ||
            fieldContainsTerm(item.intentEnNorm, exp) ||
            fieldContainsTerm(item.intentArNorm, exp)
          ) {
            tokenBest = Math.max(tokenBest, 5.5);
            break;
          }
        }
      }

      if (tokenBest > 0) {
        score += tokenBest;
        matchedQueryTokens += 1;
      }
    }

    // Token coverage bonus & out-of-domain guard
    if (tokens.length > 0) {
      const coverage = matchedQueryTokens / tokens.length;
      if (coverage >= 1) {
        score += 8;
      } else if (coverage >= 0.6) {
        score += 4;
      } else if (coverage < 0.35 && matchedPrimaryConcepts.length === 0) {
        continue;
      }

      // If no core medical/treatment concept matched and fewer than half of tokens matched, abstain
      if (matchedPrimaryConcepts.length === 0 && coverage < 0.5) {
        continue;
      }

      // If multi-word query has tokens that don't exist anywhere in the clinic KB
      if (tokens.length >= 2 && coverage < 0.55) {
        const unmatchedNonConcept = tokens.filter((t) => {
          const inKb = indexedKb.allDomainTokens.has(t);
          const perTokenVariants = tokenExpansions[t] || [];
          const inExpanded = perTokenVariants.some((e) => indexedKb.allDomainTokens.has(e));
          return !inKb && !inExpanded;
        });
        if (unmatchedNonConcept.length >= 1) {
          score -= 10 * unmatchedNonConcept.length;
        }
      }
    }

    if (score < CLINIC_SEARCH_CONFIG.minDeterministicScore) {
      continue;
    }

    // Calibrated confidence in [0, 0.99]
    const confidence = Math.min(0.99, Math.round((score / 56) * 100) / 100);
    candidates.push({
      item,
      score: Math.round(score * 100) / 100,
      confidence,
      matchedConcepts: matchedPrimaryConcepts,
      reason: reasons[0] || "Keyword & semantic intent match",
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

interface GeminiSelectorOutput {
  status?: "matched" | "ambiguous" | "no_match";
  matches?: Array<{
    id?: string;
    confidence?: number;
    interpretation?: string;
    reason?: string;
  }>;
}

async function runGeminiSemanticSelector(params: {
  query: string;
  clinicName: string;
  shortlist: ScoredCandidate[];
  signal?: AbortSignal;
}): Promise<{
  ok: true;
  status: "matched" | "ambiguous" | "no_match";
  matches: Array<{ id: string; confidence: number; interpretation: string; reason: string }>;
} | { ok: false }> {
  const apiKey = resolveGeminiKey();
  if (!apiKey || params.shortlist.length === 0) {
    return { ok: false };
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const candidateSummaries = params.shortlist.map((c) => ({
    id: c.item.entry.id,
    category: c.item.entry.category,
    treatment_or_topic: c.item.entry.treatment_or_topic,
    normalized_intent_en: c.item.entry.normalized_intent_en,
    normalized_intent_ar: c.item.entry.normalized_intent_ar,
    availability_status: c.item.entry.availability_status,
    tags: c.item.entry.tags,
  }));

  const safeQuery = redactCustomerPII(params.query).sanitized;

  const systemInstruction = [
    `You are a strict semantic FAQ intent matcher for "${params.clinicName}" only.`,
    `RULES:`,
    `1. You MUST NOT author, paraphrase, translate, or invent any factual answer.`,
    `2. Select ONLY candidate IDs from the provided CANDIDATES array that directly answer the employee's question.`,
    `3. Evaluate exact intent alignment: requested treatment/device, body area (e.g., bikini vs buttocks vs inner thighs vs hands), clinical condition (e.g., Roaccutane, thyroid, breastfeeding), and question context.`,
    `4. Return 1 match when one candidate clearly fits. Return 2 matches ONLY when the query is genuinely ambiguous between two plausible interpretations in CANDIDATES. NEVER return more than 2 matches.`,
    `5. Return status "no_match" with matches: [] if none of the candidates genuinely answer the question (including out-of-scope services, clinic addresses/hours/phone numbers, or unrelated topics).`,
    `6. Return ONLY valid JSON: { "status": "matched" | "ambiguous" | "no_match", "matches": [{ "id": "EXACT_ID", "confidence": 0.0-1.0, "interpretation": "Short distinguishing label", "reason": "Brief intent explanation" }] }`,
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort("timeout"),
    CLINIC_SEARCH_CONFIG.aiTimeoutMs
  );
  const onExternalAbort = () => controller.abort("client-abort");
  params.signal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: JSON.stringify({
                  employee_query: safeQuery,
                  candidates: candidateSummaries,
                }),
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!res.ok) return { ok: false };

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("") || "";
    if (!rawText.trim()) return { ok: false };

    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const parsed = JSON.parse(cleaned) as GeminiSelectorOutput;

    if (!parsed || typeof parsed !== "object") return { ok: false };

    const shortlistIds = new Set(params.shortlist.map((c) => c.item.entry.id));
    const rawMatches = Array.isArray(parsed.matches) ? parsed.matches : [];
    const seen = new Set<string>();
    const validatedMatches: Array<{
      id: string;
      confidence: number;
      interpretation: string;
      reason: string;
    }> = [];

    for (const m of rawMatches) {
      if (!m || typeof m !== "object") continue;
      if (typeof m.id !== "string" || !shortlistIds.has(m.id) || seen.has(m.id)) {
        continue;
      }
      const conf =
        typeof m.confidence === "number" && Number.isFinite(m.confidence)
          ? Math.max(0, Math.min(1, m.confidence))
          : 0.7;
      if (conf < CLINIC_SEARCH_CONFIG.minConfidence) continue;

      seen.add(m.id);
      validatedMatches.push({
        id: m.id,
        confidence: Math.round(conf * 100) / 100,
        interpretation:
          typeof m.interpretation === "string" && m.interpretation.trim()
            ? m.interpretation.trim().slice(0, 120)
            : "",
        reason:
          typeof m.reason === "string" && m.reason.trim()
            ? m.reason.trim().slice(0, 180)
            : "",
      });

      if (validatedMatches.length >= CLINIC_SEARCH_CONFIG.maxResults) break;
    }

    if (parsed.status === "no_match" || validatedMatches.length === 0) {
      return { ok: true, status: "no_match", matches: [] };
    }

    // Keep second result only if genuinely plausible and close to top confidence
    if (
      validatedMatches.length === 2 &&
      (validatedMatches[1].confidence < CLINIC_SEARCH_CONFIG.secondaryMinConfidence ||
        validatedMatches[0].confidence - validatedMatches[1].confidence > 0.22)
    ) {
      validatedMatches.pop();
    }

    return {
      ok: true,
      status: validatedMatches.length > 1 ? "ambiguous" : "matched",
      matches: validatedMatches,
    };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener("abort", onExternalAbort);
  }
}

function buildResultItemFromEntry(params: {
  entry: ClinicFaqEntry;
  answerLanguage: ClinicAnswerLanguage;
  confidence: number;
  matchRank: 1 | 2;
  interpretationLabel?: string;
  matchReason?: string;
}): ClinicSearchResultItem {
  const { entry, answerLanguage } = params;
  // Strictly select verbatim answer from JSON — never rewrite, paraphrase, or combine
  const selectedAnswer =
    answerLanguage === "ar" ? entry.answer_ar : entry.answer_en;

  return {
    id: entry.id,
    category: entry.category,
    treatmentOrTopic: entry.treatment_or_topic,
    originalInquiry: entry.original_inquiry,
    normalizedIntentEn: entry.normalized_intent_en,
    normalizedIntentAr: entry.normalized_intent_ar,
    answerAr: entry.answer_ar,
    answerEn: entry.answer_en,
    selectedAnswer,
    selectedLanguage: answerLanguage,
    availabilityStatus: entry.availability_status,
    alternatives: [...entry.alternatives],
    pricing: entry.pricing ? { ...entry.pricing } : null,
    medicalRules: {
      requires_consultation: entry.medical_conditions_and_rules.requires_consultation,
      requires_price_confirmation:
        entry.medical_conditions_and_rules.requires_price_confirmation,
      contraindications: [...entry.medical_conditions_and_rules.contraindications],
      waiting_period: entry.medical_conditions_and_rules.waiting_period,
    },
    tags: [...entry.tags],
    lastUpdated: entry.last_updated,
    confidence: params.confidence,
    matchRank: params.matchRank,
    interpretationLabel:
      params.interpretationLabel ||
      `${entry.treatment_or_topic} (${entry.category})`,
    matchReason: params.matchReason,
  };
}

export interface SearchClinicOptions {
  /** Override whether Gemini semantic verification is attempted (default true when key configured). */
  useAI?: boolean;
  /** Maximum results returned (capped at 2 per Zero-Hallucination & Ambiguity policy). */
  maxResults?: number;
  /** Optional request abort signal. */
  signal?: AbortSignal;
}

/**
 * Search ONLY the specified clinic's Knowledge Base for an employee's question.
 * Returns verified verbatim answers from that clinic's JSON or an explicit
 * unavailable/no-match state.
 */
export async function searchClinicKnowledgeBase(
  clinicId: unknown,
  rawQuery: string,
  options: SearchClinicOptions = {}
): Promise<ClinicSearchResponse> {
  const query = rawQuery.trim();
  const plan = analyzeClinicQuery(query);
  const clinicConfig = getClinicConfigSafe(clinicId);

  if (!clinicConfig) {
    throw new Error("Invalid clinic identifier.");
  }

  const publicClinic = toPublicClinicInfo(clinicConfig);
  const loaded = loadClinicKnowledgeBase(clinicConfig.id);

  if (!loaded.ok) {
    if (loaded.reason === "unavailable_kb" || loaded.reason === "missing_file") {
      const msg = buildUnavailableClinicMessage(publicClinic);
      return {
        status: "unavailable_kb",
        clinic: publicClinic,
        query,
        queryLanguage: plan.queryLanguage,
        selectedLanguage: plan.answerLanguage,
        results: [],
        message: {
          ar: msg.ar,
          en: msg.en,
          selected: plan.answerLanguage === "ar" ? msg.ar : msg.en,
        },
        metadata: {
          entryCount: 0,
          clinicName: publicClinic.name,
          currency: publicClinic.metadata?.defaultCurrency || "AED",
          retrievalMode: "none",
          aiAgentInstructions: [],
        },
      };
    }

    return {
      status: "error",
      clinic: publicClinic,
      query,
      queryLanguage: plan.queryLanguage,
      selectedLanguage: plan.answerLanguage,
      results: [],
      message: {
        ar: "تعذر تحميل قاعدة بيانات العيادة المختارة بشكل سليم.",
        en: loaded.error,
        selected:
          plan.answerLanguage === "ar"
            ? "تعذر تحميل قاعدة بيانات العيادة المختارة بشكل سليم."
            : loaded.error,
      },
      metadata: {
        entryCount: 0,
        clinicName: publicClinic.name,
        currency: publicClinic.metadata?.defaultCurrency || "AED",
        retrievalMode: "none",
        aiAgentInstructions: [],
      },
    };
  }

  const kb = loaded.kb;
  const indexedKb = buildIndexedKB(kb);
  const maxResults = Math.min(
    CLINIC_SEARCH_CONFIG.maxResults,
    Math.max(1, options.maxResults ?? CLINIC_SEARCH_CONFIG.maxResults)
  );

  // Stage A: Deterministic bilingual hybrid shortlist (<= 8 candidates)
  const deterministicRanked = scoreEntriesDeterministically(indexedKb, plan);
  const shortlist = deterministicRanked.slice(0, CLINIC_SEARCH_CONFIG.shortlistLimit);

  const buildNoMatch = (
    retrievalMode: "hybrid_ai" | "deterministic_hybrid"
  ): ClinicSearchResponse => ({
    status: "no_match",
    clinic: publicClinic,
    query,
    queryLanguage: plan.queryLanguage,
    selectedLanguage: plan.answerLanguage,
    results: [],
    message: {
      ar: NO_MATCH_MESSAGES.ar,
      en: NO_MATCH_MESSAGES.en,
      selected:
        plan.answerLanguage === "ar" ? NO_MATCH_MESSAGES.ar : NO_MATCH_MESSAGES.en,
    },
    metadata: {
      entryCount: kb.metadata.actualEntryCount,
      declaredMetadataCount: kb.metadata.declaredTotalEntries,
      clinicName: kb.metadata.clinicName,
      currency: kb.metadata.currency,
      retrievalMode,
      aiAgentInstructions: kb.metadata.aiAgentInstructions,
    },
  });

  if (shortlist.length === 0) {
    return buildNoMatch("deterministic_hybrid");
  }

  // Stage B: Optional Gemini semantic verification over the bounded shortlist ONLY
  const shouldUseAI = options.useAI !== false && Boolean(resolveGeminiKey());
  if (shouldUseAI && !options.signal?.aborted) {
    const aiSelection = await runGeminiSemanticSelector({
      query,
      clinicName: kb.metadata.clinicName,
      shortlist,
      signal: options.signal,
    });

    if (aiSelection.ok) {
      if (aiSelection.status === "no_match" || aiSelection.matches.length === 0) {
        return buildNoMatch("hybrid_ai");
      }

      const verifiedResults: ClinicSearchResultItem[] = [];
      for (let i = 0; i < Math.min(maxResults, aiSelection.matches.length); i++) {
        const sel = aiSelection.matches[i];
        // Validate ID against the selected clinic's validated JSON entry map
        const entry = kb.entryById.get(sel.id);
        if (!entry) continue;

        verifiedResults.push(
          buildResultItemFromEntry({
            entry,
            answerLanguage: plan.answerLanguage,
            confidence: sel.confidence,
            matchRank: (verifiedResults.length + 1) as 1 | 2,
            interpretationLabel:
              sel.interpretation || `${entry.treatment_or_topic} (${entry.category})`,
            matchReason: sel.reason,
          })
        );
      }

      if (verifiedResults.length === 0) {
        return buildNoMatch("hybrid_ai");
      }

      return {
        status: verifiedResults.length > 1 ? "ambiguous" : "matched",
        clinic: publicClinic,
        query,
        queryLanguage: plan.queryLanguage,
        selectedLanguage: plan.answerLanguage,
        results: verifiedResults,
        metadata: {
          entryCount: kb.metadata.actualEntryCount,
          declaredMetadataCount: kb.metadata.declaredTotalEntries,
          clinicName: kb.metadata.clinicName,
          currency: kb.metadata.currency,
          retrievalMode: "hybrid_ai",
          aiAgentInstructions: kb.metadata.aiAgentInstructions,
        },
      };
    }
  }

  // Deterministic Hybrid Fallback (also used directly in offline/test mode)
  const top = shortlist[0];
  if (!top || top.confidence < CLINIC_SEARCH_CONFIG.minConfidence) {
    return buildNoMatch("deterministic_hybrid");
  }

  const chosen: ScoredCandidate[] = [top];
  const second = shortlist[1];
  if (
    maxResults >= 2 &&
    second &&
    second.confidence >= CLINIC_SEARCH_CONFIG.secondaryMinConfidence &&
    second.score >= top.score * CLINIC_SEARCH_CONFIG.ambiguityScoreRatio
  ) {
    // Only surface second interpretation when it represents a genuinely distinct FAQ
    if (second.item.entry.id !== top.item.entry.id) {
      chosen.push(second);
    }
  }

  const results = chosen.map((c, idx) =>
    buildResultItemFromEntry({
      entry: c.item.entry,
      answerLanguage: plan.answerLanguage,
      confidence: c.confidence,
      matchRank: (idx + 1) as 1 | 2,
      interpretationLabel: `${c.item.entry.treatment_or_topic} (${c.item.entry.category})`,
      matchReason: c.reason,
    })
  );

  return {
    status: results.length > 1 ? "ambiguous" : "matched",
    clinic: publicClinic,
    query,
    queryLanguage: plan.queryLanguage,
    selectedLanguage: plan.answerLanguage,
    results,
    metadata: {
      entryCount: kb.metadata.actualEntryCount,
      declaredMetadataCount: kb.metadata.declaredTotalEntries,
      clinicName: kb.metadata.clinicName,
      currency: kb.metadata.currency,
      retrievalMode: "deterministic_hybrid",
      aiAgentInstructions: kb.metadata.aiAgentInstructions,
    },
  };
}
