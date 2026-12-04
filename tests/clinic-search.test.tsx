import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CLINIC_CONFIGS,
  DEFAULT_CLINIC_ID,
  getClinicConfig,
  getPublicClinicList,
  isValidClinicId,
} from "@/constants/clinics";
import { ROUTES, STORAGE_KEYS } from "@/constants/config";
import {
  invalidateClinicKnowledgeCache,
  loadClinicKnowledgeBase,
  validateClinicFaqDataset,
} from "@/lib/clinic-search/kb-loader";
import {
  NO_MATCH_MESSAGES,
  searchClinicKnowledgeBase,
} from "@/lib/clinic-search/search-engine";
import { ClinicProvider } from "@/lib/clinic/context";
import { ClinicSelector } from "@/components/clinic/ClinicSelector";
import { KnowledgeSearchWorkspace } from "@/components/search/KnowledgeSearchWorkspace";
import { SearchResultCard } from "@/components/search/SearchResultCard";
import {
  GET as clinicSearchGet,
  POST as clinicSearchPost,
} from "@/app/api/clinic-search/route";
import { POST as chatPost } from "@/app/api/chat/route";
import { resetRateLimits } from "@/lib/security/api-guard";
import type { ClinicFaqDataset } from "@/types/clinic-search";

const WT_PATH = path.join(
  process.cwd(),
  "data",
  "Search",
  "Well_Touch",
  "Well_Touch_Clinic_Answers_and_Questions.json"
);

function readWellTouchRaw(): ClinicFaqDataset {
  return JSON.parse(fs.readFileSync(WT_PATH, "utf8")) as ClinicFaqDataset;
}

describe("Multi-Clinic Configuration & Knowledge Base Loader", () => {
  beforeEach(() => {
    invalidateClinicKnowledgeCache();
  });

  it("registers all 5 clinics with distinct IDs and separates the two One Touch branches", () => {
    assert.equal(CLINIC_CONFIGS.length, 5);
    const ids = new Set(CLINIC_CONFIGS.map((c) => c.id));
    assert.equal(ids.size, 5);
    assert.ok(ids.has("one_touch_al_motared"));
    assert.ok(ids.has("one_touch_al_markhaneya"));
    assert.ok(ids.has("dermadent"));
    assert.ok(ids.has("well_touch"));
    assert.ok(ids.has("new_age"));

    const motared = getClinicConfig("one_touch_al_motared");
    const markhaneya = getClinicConfig("one_touch_al_markhaneya");
    assert.notEqual(motared.id, markhaneya.id);
    assert.notEqual(motared.name, markhaneya.name);
    assert.notEqual(motared.nameAr, markhaneya.nameAr);
    assert.equal(motared.enabled, false);
    assert.equal(markhaneya.enabled, false);

    assert.equal(DEFAULT_CLINIC_ID, "well_touch");
    assert.equal(getClinicConfig("well_touch").enabled, true);
    assert.equal(ROUTES.search, "/search");
    assert.ok(STORAGE_KEYS.selectedClinic);

    // Public list must never expose server filesystem knowledgeBase paths
    const publicList = getPublicClinicList();
    assert.equal(publicList.length, 5);
    assert.equal("knowledgeBase" in publicList[3], false);
    assert.equal(isValidClinicId("../../etc/passwd"), false);
  });

  it("loads Well Touch JSON dynamically using actual array length, caches it, and rejects malformed datasets", () => {
    const first = loadClinicKnowledgeBase("well_touch");
    assert.equal(first.ok, true);
    if (!first.ok) return;

    const raw = readWellTouchRaw();
    // Metadata declares 59, actual array has 58 — loader must validate actual array length
    assert.equal(first.kb.metadata.actualEntryCount, raw.knowledge_base.length);
    assert.equal(first.kb.entries.length, raw.knowledge_base.length);

    const second = loadClinicKnowledgeBase("well_touch");
    assert.equal(second.ok, true);
    if (second.ok) {
      assert.equal(second.kb.loadedAt, first.kb.loadedAt);
    }

    const malformed = validateClinicFaqDataset({ metadata: {}, knowledge_base: [{ id: "BAD" }] });
    assert.equal(malformed.valid, false);

    const unconfigured = loadClinicKnowledgeBase("dermadent");
    assert.equal(unconfigured.ok, false);
    if (!unconfigured.ok) {
      assert.equal(unconfigured.reason, "unavailable_kb");
    }
  });
});

describe("Clinic Isolation & Zero-Cross-Clinic Leakage", () => {
  it("never leaks Well Touch answers to Dermadent, One Touch branches, or New Age", async () => {
    const wt = await searchClinicKnowledgeBase("well_touch", "هل متاح فيشل بيكيني؟", {
      useAI: false,
    });
    assert.equal(wt.status, "matched");
    assert.equal(wt.results[0]?.id, "WT-014");

    for (const clinicId of [
      "dermadent",
      "one_touch_al_motared",
      "one_touch_al_markhaneya",
      "new_age",
    ] as const) {
      const res = await searchClinicKnowledgeBase(clinicId, "هل متاح فيشل بيكيني؟", {
        useAI: false,
      });
      assert.equal(res.status, "unavailable_kb");
      assert.equal(res.results.length, 0);
      assert.equal(res.clinic.id, clinicId);
      assert.ok(res.message?.selected);
      assert.equal(res.message?.selected.includes("999"), false);
    }
  });
});

describe("Semantic Understanding, Language Variations & Exact Answer Integrity", () => {
  const raw = readWellTouchRaw();
  const byId = new Map(raw.knowledge_base.map((e) => [e.id, e]));

  it("matches all required Arabic, English, and mixed Bikini Facial variations to WT-014 verbatim", async () => {
    const wt014 = byId.get("WT-014")!;

    const arabicQueries = [
      "هل متاح فيشل بيكيني؟",
      "عندكم facial للبيكيني؟",
      "ممكن اعرف عندكم بيكيني فيشل؟",
      "عندكم فيشيال بكيني",
      "3andoko feeshial bikiny?",
    ];
    for (const q of arabicQueries) {
      const res = await searchClinicKnowledgeBase("well_touch", q, { useAI: false });
      assert.equal(res.results[0]?.id, "WT-014", `Failed query: ${q}`);
      assert.equal(res.results[0]?.selectedLanguage, "ar");
      assert.equal(res.results[0]?.selectedAnswer, wt014.answer_ar);
      assert.equal(res.results[0]?.medicalRules.requires_price_confirmation, true);
      assert.equal(res.results[0]?.pricing?.amount, 999);
      assert.equal(res.results[0]?.pricing?.max_amount, 1000);
    }

    const englishQueries = [
      "Bikini facial available?",
      "Do you offer bikini facial?",
      "Is there a facial treatment for bikini area?",
    ];
    for (const q of englishQueries) {
      const res = await searchClinicKnowledgeBase("well_touch", q, { useAI: false });
      assert.equal(res.results[0]?.id, "WT-014", `Failed query: ${q}`);
      assert.equal(res.results[0]?.selectedLanguage, "en");
      assert.equal(res.results[0]?.selectedAnswer, wt014.answer_en);
    }
  });

  it("preserves starting_from pricing, consultation flags, alternatives, and strips internal notes", async () => {
    // WT-001: starting_from + requires_consultation
    const handDermapen = await searchClinicKnowledgeBase(
      "well_touch",
      "هل متاح ديرمابن لليد؟",
      { useAI: false }
    );
    assert.equal(handDermapen.results[0]?.id, "WT-001");
    assert.equal(handDermapen.results[0]?.selectedAnswer, byId.get("WT-001")!.answer_ar);
    assert.equal(handDermapen.results[0]?.pricing?.type, "starting_from");
    assert.equal(handDermapen.results[0]?.pricing?.amount, 799);
    assert.equal(handDermapen.results[0]?.medicalRules.requires_consultation, true);

    // WT-020: unavailable + alternatives
    const prf = await searchClinicKnowledgeBase(
      "well_touch",
      "Is PRF available for under-eye?",
      { useAI: false }
    );
    assert.equal(prf.results[0]?.id, "WT-020");
    assert.equal(prf.results[0]?.availabilityStatus, "unavailable");
    assert.deepEqual(prf.results[0]?.alternatives, ["PRP (Platelet-Rich Plasma)"]);
    assert.equal(prf.results[0]?.selectedAnswer, byId.get("WT-020")!.answer_en);

    // WT-012: Roaccutane peeling contraindication
    const roaccutanePeel = await searchClinicKnowledgeBase(
      "well_touch",
      "هل ينفع تقشير وهي بتاخد ريكوتان؟",
      { useAI: false }
    );
    assert.equal(roaccutanePeel.results[0]?.id, "WT-012");
    assert.equal(roaccutanePeel.results[0]?.medicalRules.requires_consultation, true);

    // WT-051: RF Microneedling typo + starting_from + requires_price_confirmation
    const rfMicro = await searchClinicKnowledgeBase(
      "well_touch",
      "RF microneddeling available?",
      { useAI: false }
    );
    assert.equal(rfMicro.results[0]?.id, "WT-051");
    assert.equal(rfMicro.results[0]?.pricing?.type, "starting_from");
    assert.equal(rfMicro.results[0]?.medicalRules.requires_price_confirmation, true);

    // WT-045: Direct Profhilo inquiry must rank WT-045 #1, not Neauvia alternative WT-008
    const profhilo = await searchClinicKnowledgeBase(
      "well_touch",
      "هل متاح بروفايلو الاصلي؟",
      { useAI: false }
    );
    assert.equal(profhilo.results[0]?.id, "WT-045");

    // Body-area & context separation: Buttocks Hydrafacial (WT-003) vs Back Facial Offer Scope (WT-034)
    const buttocksHydra = await searchClinicKnowledgeBase(
      "well_touch",
      "هل متاح هايدرافيشل للمؤخرة؟",
      { useAI: false }
    );
    assert.equal(buttocksHydra.results[0]?.id, "WT-003");
    assert.equal(buttocksHydra.results[0]?.medicalRules.requires_price_confirmation, true);

    const backOffer = await searchClinicKnowledgeBase(
      "well_touch",
      "عرض فيشل الظهر بيتضمن المؤخرة؟",
      { useAI: false }
    );
    assert.equal(backOffer.results[0]?.id, "WT-034");

    // Roaccutane procedure separation: Dissolving (WT-026) vs Hydrafacial (WT-027)
    const roaccutaneDissolve = await searchClinicKnowledgeBase(
      "well_touch",
      "تذويب الفيلر للخدين مع الريكوتان",
      { useAI: false }
    );
    assert.equal(roaccutaneDissolve.results[0]?.id, "WT-026");

    const roaccutaneHydra = await searchClinicKnowledgeBase(
      "well_touch",
      "هل الهايدرافيشل ينفع مع الريكوتان؟",
      { useAI: false }
    );
    assert.equal(roaccutaneHydra.results[0]?.id, "WT-027");

    // WT-058: XERF unavailable + alternative + consultation
    const xerf = await searchClinicKnowledgeBase("well_touch", "Do you have XERF?", {
      useAI: false,
    });
    assert.equal(xerf.results[0]?.id, "WT-058");
    assert.equal(xerf.results[0]?.availabilityStatus, "unavailable");
    assert.deepEqual(xerf.results[0]?.alternatives, [
      "RF Skin Tightening Device (Compomat)",
    ]);
    assert.equal(xerf.results[0]?.medicalRules.requires_consultation, true);

    // Ensure internal_notes and ticket_references are NEVER exposed on result items
    const serialized = JSON.stringify(handDermapen.results[0]);
    assert.equal(serialized.includes("internal_notes"), false);
    assert.equal(serialized.includes("ticket_references"), false);
  });

  it("caps ambiguous matches at 2 candidates and abstains cleanly on out-of-domain queries", async () => {
    const ambigLaser = await searchClinicKnowledgeBase(
      "well_touch",
      "هل ينفع الليزر بعد البوتوكس؟",
      { useAI: false }
    );
    assert.equal(ambigLaser.status, "ambiguous");
    assert.equal(ambigLaser.results.length, 2);
    assert.deepEqual(
      ambigLaser.results.map((r) => r.id).sort(),
      ["WT-006", "WT-030"]
    );

    const ambigFacialPrice = await searchClinicKnowledgeBase(
      "well_touch",
      "سعر الفيشل كام؟",
      { useAI: false }
    );
    assert.equal(ambigFacialPrice.status, "ambiguous");
    assert.equal(ambigFacialPrice.results.length, 2);
    assert.ok(ambigFacialPrice.results.every((r) => r.pricing !== null));

    const noMatchAr = await searchClinicKnowledgeBase(
      "well_touch",
      "ما هي عاصمة فرنسا وما مواعيد عمل فرع دبي؟",
      { useAI: false }
    );
    assert.equal(noMatchAr.status, "no_match");
    assert.equal(noMatchAr.results.length, 0);
    assert.equal(noMatchAr.message?.selected, NO_MATCH_MESSAGES.ar);

    const noMatchEn = await searchClinicKnowledgeBase(
      "well_touch",
      "Do you sell cars or offer dental implants?",
      { useAI: false }
    );
    assert.equal(noMatchEn.status, "no_match");
    assert.equal(noMatchEn.results.length, 0);
    assert.equal(noMatchEn.message?.selected, NO_MATCH_MESSAGES.en);
  });
});

describe("AI Candidate ID Verification & API Security Guards", () => {
  const originalFetch = globalThis.fetch;
  let prevGeminiKey: string | undefined;

  beforeEach(() => {
    resetRateLimits();
    prevGeminiKey = process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  });

  it("rejects hallucinated entry IDs from AI and retrieves verbatim JSON answers for valid IDs", async () => {
    process.env.GEMINI_API_KEY = "AIzaSyTestClinicSearchKey123456";
    const wt014 = readWellTouchRaw().knowledge_base.find((e) => e.id === "WT-014")!;

    // Case 1: AI tries to return a nonexistent/hallucinated ID "WT-999" -> rejected -> no_match
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      status: "matched",
                      matches: [{ id: "WT-999", confidence: 0.99 }],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    const rejected = await searchClinicKnowledgeBase(
      "well_touch",
      "هل متاح فيشل بيكيني؟",
      { useAI: true }
    );
    assert.equal(rejected.status, "no_match");
    assert.equal(rejected.results.length, 0);

    // Case 2: AI returns valid WT-014 -> backend retrieves exact answer_ar from JSON
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      status: "matched",
                      matches: [
                        {
                          id: "WT-014",
                          confidence: 0.97,
                          interpretation: "Bikini facial availability",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    const verified = await searchClinicKnowledgeBase(
      "well_touch",
      "هل متاح فيشل بيكيني؟",
      { useAI: true }
    );
    assert.equal(verified.status, "matched");
    assert.equal(verified.metadata.retrievalMode, "hybrid_ai");
    assert.equal(verified.results[0]?.id, "WT-014");
    assert.equal(verified.results[0]?.selectedAnswer, wt014.answer_ar);
  });

  it("enforces clinicId validation and rejects client file paths on /api/clinic-search and /api/chat", async () => {
    const clinicsRes = await clinicSearchGet();
    assert.equal(clinicsRes.status, 200);

    const pathInjectionRes = await clinicSearchPost(
      new Request("http://localhost:3000/api/clinic-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId: "well_touch",
          query: "bikini facial",
          filePath: "/etc/passwd",
        }),
      })
    );
    assert.equal(pathInjectionRes.status, 400);

    const badClinicRes = await clinicSearchPost(
      new Request("http://localhost:3000/api/clinic-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId: "unknown_clinic",
          query: "bikini facial",
        }),
      })
    );
    assert.equal(badClinicRes.status, 400);

    const validSearchRes = await clinicSearchPost(
      new Request("http://localhost:3000/api/clinic-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId: "well_touch",
          query: "Is the bikini facial available?",
          useAI: false,
        }),
      })
    );
    assert.equal(validSearchRes.status, 200);
    const validBody = (await validSearchRes.json()) as {
      status: string;
      results: Array<{ id: string }>;
    };
    assert.equal(validBody.status, "matched");
    assert.equal(validBody.results[0]?.id, "WT-014");

    // /api/chat preserves normal chatbot behavior with valid clinicId and rejects invalid clinicId
    const badChatRes = await chatPost(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Juvederm Voluma",
          clinicId: "bogus_clinic",
          preferredProvider: "mock",
        }),
      })
    );
    assert.equal(badChatRes.status, 400);

    const validChatRes = await chatPost(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Juvederm Voluma",
          clinicId: "well_touch",
          preferredProvider: "mock",
        }),
      })
    );
    assert.equal(validChatRes.status, 200);
  });
});

describe("Global Clinic Selector & Search UI SSR Rendering", () => {
  it("renders ClinicProvider, ClinicSelector, KnowledgeSearchWorkspace, and SearchResultCard cleanly", () => {
    const selectorHtml = renderToStaticMarkup(
      React.createElement(
        ClinicProvider,
        null,
        React.createElement(ClinicSelector)
      )
    );
    assert.ok(selectorHtml.includes("One Touch — Al Mo&#x27;tared") || selectorHtml.includes("One Touch — Al Mo'tared"));
    assert.ok(selectorHtml.includes("One Touch — Al Markhaneya"));
    assert.ok(selectorHtml.includes("وان تاتش (المعترض)"));
    assert.ok(selectorHtml.includes("وان تاتش (المرخانية)"));
    assert.ok(selectorHtml.includes("Dermadent"));
    assert.ok(selectorHtml.includes("Well Touch"));
    assert.ok(selectorHtml.includes("New Age"));

    const searchHtml = renderToStaticMarkup(
      React.createElement(
        ClinicProvider,
        null,
        React.createElement(KnowledgeSearchWorkspace)
      )
    );
    assert.ok(searchHtml.includes("Knowledge Search"));

    const cardHtml = renderToStaticMarkup(
      React.createElement(SearchResultCard, {
        totalResults: 1,
        result: {
          id: "WT-014",
          category: "Facials & Body Care",
          treatmentOrTopic: "Bikini Facial Availability and Price",
          originalInquiry: "هل متاح فيشل بيكيني؟",
          normalizedIntentEn: "Is Bikini Facial available and how much does it cost?",
          normalizedIntentAr: "هل يتوفر فيشل لمنطقة البكيني وكم سعر الجلسة؟",
          answerAr:
            "متاح، ويتراوح سعره بين 999 و 1000 درهم إماراتي للجلسة (يرجى تأكيد السعر الحالي مع العيادة).",
          answerEn:
            "Available at 999–1000 AED per session (please confirm exact current price with the clinic).",
          selectedAnswer:
            "متاح، ويتراوح سعره بين 999 و 1000 درهم إماراتي للجلسة (يرجى تأكيد السعر الحالي مع العيادة).",
          selectedLanguage: "ar",
          availabilityStatus: "available",
          alternatives: [],
          pricing: {
            amount: 999,
            max_amount: 1000,
            currency: "AED",
            type: "fixed",
            unit: "per_session",
            notes: "Confirm with clinic",
          },
          medicalRules: {
            requires_consultation: true,
            requires_price_confirmation: true,
            contraindications: [],
            waiting_period: null,
          },
          tags: ["bikini_facial"],
          lastUpdated: "2026-09-20",
          confidence: 0.96,
          matchRank: 1,
          interpretationLabel: "Bikini Facial Availability and Price",
        },
      })
    );
    assert.ok(cardHtml.includes("WT-014"));
    assert.ok(cardHtml.includes("Copy Answer"));
    assert.ok(cardHtml.includes("999–1000"));
    assert.ok(cardHtml.includes("تأكيد السعر مطلوب"));
    assert.ok(cardHtml.includes("استشارة الطبيب"));
  });
});
