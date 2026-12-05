import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { knowledgeRetriever } from "@/lib/knowledge/retriever";
import { localFallbackProvider } from "@/lib/ai/providers/local-fallback-provider";
import { AIResponseRenderer } from "@/components/chat/AIResponseRenderer";
import { MessageHeader } from "@/components/chat/response/MessageHeader";
import { ResponseMetricGroup } from "@/components/chat/response/ResponseMetric";
import { SearchResultCard } from "@/components/search/SearchResultCard";
import type { RichAIResponse } from "@/lib/ai/response-schema";
import type { ClinicSearchResultItem } from "@/types/clinic-search";

const SYSTEM_PROMPT = "sys";

async function answerFor(query: string) {
  const retrieval = knowledgeRetriever.retrieve(query, { limit: 6 });
  return localFallbackProvider.generateResponse({
    userMessage: query,
    conversationHistory: [],
    systemPrompt: SYSTEM_PROMPT,
    contextPackage: "",
    retrieval,
  });
}

const searchResultFixture: ClinicSearchResultItem = {
  id: "WT-014",
  category: "Facial",
  treatmentOrTopic: "Bikini Facial",
  originalInquiry: "هل متاح فيشل بيكيني؟",
  normalizedIntentEn: "Bikini facial availability",
  normalizedIntentAr: "توفر فيشل بيكيني",
  answerAr: "نعم، فيشل بيكيني متاح بعد استشارة الأخصائية.",
  answerEn: "Yes, the bikini facial is available after a specialist consultation.",
  selectedAnswer: "Yes, the bikini facial is available after a specialist consultation.",
  selectedLanguage: "en",
  availabilityStatus: "available_with_conditions",
  alternatives: ["Full body facial"],
  pricing: {
    amount: 350,
    currency: "AED",
    type: "starting_from",
    unit: "per_session",
    notes: "Final price must be confirmed with the clinic.",
  },
  medicalRules: {
    requires_consultation: true,
    requires_price_confirmation: true,
    contraindications: ["Active skin infection"],
    waiting_period: "24 hours after waxing",
  },
  tags: ["facial", "bikini"],
  lastUpdated: "2026-01-01",
  confidence: 0.87,
  matchRank: 1,
  interpretationLabel: "Bikini facial",
};

describe("Premium UX — Required Bilingual Conversation Cases", () => {
  it("keeps Arabic, English, and mixed questions structured and direction-safe", async () => {
    const cases = [
      { query: "هل فيه عروض ليزر متاحة؟", dir: 'dir="rtl"' },
      { query: "What laser offers are currently available?", dir: 'dir="ltr"' },
      { query: "هل Facial متاح في العيادة؟", dir: 'dir="auto"' },
      { query: "بكام جلسة الليزر؟ وهل السعر نهائي؟", dir: 'dir="rtl"' },
      { query: "السعر 350 AED، والعرض متاح حتى 31/12.", dir: 'dir="auto"' },
    ];

    for (const testCase of cases) {
      const response = await answerFor(testCase.query);
      assert.ok(response.structured, `Structured answer expected for "${testCase.query}"`);
      assert.ok(
        response.structured.answer.blocks.length > 0,
        `Blocks expected for "${testCase.query}"`
      );

      const html = renderToStaticMarkup(
        React.createElement(AIResponseRenderer, { response: response.structured })
      );
      assert.ok(html.includes(testCase.dir), `Root direction for "${testCase.query}"`);
      assert.equal(html.includes("<script>"), false);
      assert.equal(html.includes("<important>"), false);
    }
  });

  it("preserves prices and dates as isolated LTR runs inside Arabic prose", () => {
    const response: RichAIResponse = {
      schemaVersion: "1.0",
      language: "mixed",
      status: "success",
      answer: {
        summary: "السعر 350 AED، والعرض متاح حتى 31/12.",
        blocks: [
          {
            type: "paragraph",
            text: "السعر 350 AED، والعرض متاح حتى 31/12.",
          },
          { type: "metric", label: "سعر الجلسة", value: "350 AED", tone: "success" },
        ],
      },
      sources: [],
      meta: { provider: "local_fallback", model: "test", grounded: true },
    };

    const html = renderToStaticMarkup(
      React.createElement(AIResponseRenderer, { response })
    );
    assert.ok(html.includes("350"));
    assert.ok(html.includes("31/12"));
    assert.ok(html.includes('<bdi dir="ltr">'), "Mixed numbers are isolated in bdi");
    assert.ok(html.includes('dir="rtl"'), "Arabic lines keep their own direction");
  });

  it("does not claim a direct KB match when no verified answer exists", () => {
    const noMatch = renderToStaticMarkup(
      React.createElement(MessageHeader, {
        confidenceLevel: "none",
        isFallbackActive: true,
        formattedTime: "10:54 PM",
      })
    );
    assert.ok(noMatch.includes("Unavailable in KB"));
    assert.equal(noMatch.includes("Direct KB Match"), false);

    const verified = renderToStaticMarkup(
      React.createElement(MessageHeader, {
        confidenceLevel: "strong",
        isFallbackActive: true,
        formattedTime: "10:54 PM",
      })
    );
    assert.ok(verified.includes("Verified Record"));
    assert.ok(verified.includes("Direct KB Match"));
  });

  it("quiets narrative metric values while keeping short prices prominent", () => {
    const html = renderToStaticMarkup(
      React.createElement(ResponseMetricGroup, {
        items: [
          {
            label: "Verified price",
            value: "Numbing cream is free upon patient request",
            tone: "success",
          },
          { label: "Session price", value: "350 AED", tone: "success" },
        ],
      })
    );

    assert.ok(html.includes("text-[13px] font-semibold"), "Narrative values use body scale");
    assert.ok(html.includes("text-[19px] font-bold"), "Short values keep headline scale");
    assert.ok(html.includes("350 AED"));
    assert.ok(html.includes("Copy metric"));
  });

  it("renders no-result answers with an explicit unavailable status", async () => {
    const response = await answerFor("هل عندكم بوتوكس الشعر؟");
    assert.equal(response.structured?.status, "not_found");
    assert.ok(response.structured?.answer.summary);

    const html = renderToStaticMarkup(
      React.createElement(AIResponseRenderer, { response: response.structured! })
    );
    assert.ok(
      html.includes("مش موجودة") || html.includes("not currently available"),
      "Unavailable knowledge is stated plainly"
    );
    assert.equal(html.includes("<script>"), false);
  });

  it("renders safety and condition requirements as explicit warnings", async () => {
    const response = await answerFor("هل البوتوكس مسموح للحامل؟");
    const html = renderToStaticMarkup(
      React.createElement(AIResponseRenderer, { response: response.structured! })
    );

    assert.ok(
      /warning|danger|success/.test(
        response.structured?.answer.blocks.map((b) => ("tone" in b ? b.tone : "")).join(" ") || ""
      ),
      "Safety answer carries a semantic tone"
    );
    assert.ok(
      html.includes("الحمل") || html.includes("pregnan") || html.includes("آمن") || html.includes("safe"),
      "Safety guidance is visible"
    );
  });

  it("handles long Arabic and English answers without dropping structure", () => {
    const longArabic = "هذه إجابة تفصيلية ".repeat(80);
    const longEnglish = "This is a detailed verified answer. ".repeat(80);
    const response: RichAIResponse = {
      schemaVersion: "1.0",
      language: "mixed",
      status: "success",
      answer: {
        summary: "ملخص الإجابة الطويلة",
        blocks: [
          { type: "heading", level: 1, text: "الأسعار والشروط", tone: "accent" },
          { type: "paragraph", text: longArabic },
          { type: "heading", level: 2, text: "Pricing and conditions", tone: "accent" },
          { type: "paragraph", text: longEnglish },
          { type: "metric", label: "السعر", value: "350 AED", tone: "success" },
          { type: "callout", tone: "warning", title: "تحقق", text: "أكد السعر مع العيادة." },
          { type: "list", style: "numbered", title: "الخطوات", items: ["استشارة", "تأكيد", "جلسة"] },
          { type: "quote", text: "نص معتمد", citation: "WT-014" },
        ],
      },
      sources: [],
      meta: { provider: "local_fallback", model: "test", grounded: true },
    };

    const html = renderToStaticMarkup(
      React.createElement(AIResponseRenderer, { response })
    );
    assert.ok(html.includes("الأسعار والشروط"));
    assert.ok(html.includes("Pricing and conditions"));
    assert.ok(html.includes("350 AED"));
    assert.ok(html.includes("WT-014"));
    assert.equal(html.includes("<script>"), false);
  });
});

describe("Premium UX — Clinic Search Presentation", () => {
  it("shows retrieval confidence only when a real value exists", () => {
    const withConfidence = renderToStaticMarkup(
      React.createElement(SearchResultCard, {
        result: searchResultFixture,
        totalResults: 2,
      })
    );
    assert.ok(withConfidence.includes("87%"));
    assert.ok(withConfidence.includes("Match confidence 87 percent"));
    assert.ok(withConfidence.includes("Primary Match"));
    assert.ok(withConfidence.includes("Price Confirmation Required"));
    assert.ok(withConfidence.includes("Specialist / Doctor Consultation Required"));
    assert.ok(withConfidence.includes("Documented Alternatives"));

    const withoutConfidence = renderToStaticMarkup(
      React.createElement(SearchResultCard, {
        result: { ...searchResultFixture, confidence: 0 },
        totalResults: 1,
      })
    );
    assert.equal(withoutConfidence.includes("Match confidence"), false);
    assert.equal(withoutConfidence.includes("87%"), false);
  });

  it("renders Arabic answer content with explicit RTL direction and exact copy", () => {
    const html = renderToStaticMarkup(
      React.createElement(SearchResultCard, {
        result: { ...searchResultFixture, selectedLanguage: "ar" },
        totalResults: 1,
      })
    );
    assert.ok(html.includes('dir="rtl"'));
    assert.ok(html.includes("فيشل بيكيني"));
    assert.ok(html.includes("Copy Answer"));
    assert.ok(html.includes("تأكيد السعر مطلوب"));
  });
});

describe("Premium UX — Theme Token Completeness", () => {
  it("defines the editorial surface and composer tokens in both themes", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "app", "globals.css"),
      "utf8"
    );

    for (const token of [
      "--surface-raised",
      "--surface-sunken",
      "--answer-surface",
      "--composer-bg",
      "--hairline",
      "--gold-line",
      "--confidence-track",
      "--shadow-composer",
      "--shadow-float",
    ]) {
      const occurrences = css.split(token).length - 1;
      assert.ok(occurrences >= 3, `${token} must be declared and registered`);
    }

    assert.ok(css.includes(".terra-composer-surface"));
    assert.ok(css.includes(".terra-eyebrow"));
    assert.ok(css.includes(".terra-record"));
    assert.ok(css.includes("prefers-reduced-motion"));
  });
});
