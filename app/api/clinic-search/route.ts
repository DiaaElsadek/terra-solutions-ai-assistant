/**
 * Server-side Clinic-Isolated Knowledge Search API Route.
 *
 * Security & Consistency Guarantees:
 * - Validates `clinicId` strictly against the centralized `CLINIC_CONFIGS` registry.
 * - Rejects arbitrary file paths or unrecognized clinic IDs with HTTP 400.
 * - Enforces sliding-window rate limiting and input sanitization.
 * - Never leaks `internal_notes`, `ticket_references`, or server API keys.
 */

import { NextResponse } from "next/server";
import { getPublicClinicList, isValidClinicId } from "@/constants/clinics";
import { searchClinicKnowledgeBase } from "@/lib/clinic-search/search-engine";
import {
  API_LIMITS,
  checkRateLimit,
  extractClientKey,
  sanitizeUserText,
  toSafeErrorMessage,
} from "@/lib/security/api-guard";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    clinics: getPublicClinicList(),
  });
}

export async function POST(request: Request) {
  const clientKey = extractClientKey(request);
  const rate = checkRateLimit(clientKey, 45);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment before searching again." },
      {
        status: 429,
        headers: {
          "Retry-After": String(
            Math.max(1, Math.ceil((rate.resetAtMs - Date.now()) / 1000))
          ),
        },
      }
    );
  }

  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read search request body." },
      { status: 400 }
    );
  }

  if (Buffer.byteLength(rawBody, "utf8") > API_LIMITS.maxBodyBytes) {
    return NextResponse.json(
      { error: "Search request body exceeds maximum size." },
      { status: 413 }
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!parsed || typeof parsed !== "object") {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  const obj = parsed as Record<string, unknown>;

  // Reject any attempt to supply a client file path or unvalidated clinic ID
  if ("knowledgeBase" in obj || "filePath" in obj || "path" in obj) {
    return NextResponse.json(
      { error: "Direct knowledge base file paths are not permitted." },
      { status: 400 }
    );
  }

  if (!isValidClinicId(obj.clinicId)) {
    return NextResponse.json(
      { error: "A valid registered clinicId is required." },
      { status: 400 }
    );
  }

  if (typeof obj.query !== "string") {
    return NextResponse.json(
      { error: "Search query must be a string." },
      { status: 400 }
    );
  }

  const query = sanitizeUserText(obj.query);
  if (!query) {
    return NextResponse.json(
      { error: "Search query cannot be empty." },
      { status: 400 }
    );
  }

  if (query.length > 500) {
    return NextResponse.json(
      { error: "Search query exceeds 500 characters." },
      { status: 400 }
    );
  }

  try {
    const result = await searchClinicKnowledgeBase(obj.clinicId, query, {
      useAI: obj.useAI === false ? false : true,
      signal: request.signal,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[Terra Clinic Search Error]", toSafeErrorMessage(err));
    return NextResponse.json(
      { error: "Unable to complete clinic knowledge search." },
      { status: 500 }
    );
  }
}
