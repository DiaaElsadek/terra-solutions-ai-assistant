"use client";

import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  AlertCircle,
  Building2,
  DatabaseZap,
  Info,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { clsx } from "clsx";
import { useClinic } from "@/lib/clinic/context";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { SearchResultCard } from "./SearchResultCard";
import type { ClinicId, ClinicSearchResponse } from "@/types/clinic-search";

const CLIENT_TIMEOUT_MS = 15_000;

/**
 * Dedicated Enterprise Knowledge Search Workspace.
 *
 * Isolates retrieval strictly to the globally selected clinic, enforces
 * stale-request cancellation when clinics or queries change, and displays
 * verbatim JSON answers without hallucination.
 */
export function KnowledgeSearchWorkspace() {
  const { selectedClinic, selectedClinicId } = useClinic();
  const [query, setQuery] = useState("");
  const [searchState, setSearchState] = useState<{
    clinicId: ClinicId | null;
    isLoading: boolean;
    response: ClinicSearchResponse | null;
    error: string | null;
  }>({
    clinicId: null,
    isLoading: false,
    response: null,
    error: null,
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const activeClinicIdRef = useRef<ClinicId>(selectedClinicId);

  // Immediately invalidate in-flight searches on clinic switch without sync setState in effect
  useEffect(() => {
    activeClinicIdRef.current = selectedClinicId;
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }, [selectedClinicId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isLoading =
    searchState.clinicId === selectedClinicId && searchState.isLoading;
  const response =
    searchState.clinicId === selectedClinicId ? searchState.response : null;
  const error =
    searchState.clinicId === selectedClinicId ? searchState.error : null;

  const executeSearch = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const seq = ++requestSeqRef.current;
    const requestClinicId = activeClinicIdRef.current;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const timeoutId = window.setTimeout(
      () => controller.abort("timeout"),
      CLIENT_TIMEOUT_MS
    );

    setSearchState((prev) => ({
      clinicId: requestClinicId,
      isLoading: true,
      response: prev.clinicId === requestClinicId ? prev.response : null,
      error: null,
    }));

    try {
      const res = await fetch("/api/clinic-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          clinicId: requestClinicId,
          query: trimmed,
        }),
      });

      if (
        seq !== requestSeqRef.current ||
        activeClinicIdRef.current !== requestClinicId
      ) {
        return;
      }

      if (!res.ok) {
        let message = `Search failed (HTTP ${res.status}).`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson.error) message = errJson.error;
        } catch {
          /* ignore */
        }
        throw new Error(message);
      }

      const data = (await res.json()) as ClinicSearchResponse;
      if (
        seq !== requestSeqRef.current ||
        activeClinicIdRef.current !== requestClinicId
      ) {
        return;
      }

      setSearchState({
        clinicId: requestClinicId,
        isLoading: false,
        response: data,
        error: null,
      });
    } catch (err) {
      if (
        seq !== requestSeqRef.current ||
        activeClinicIdRef.current !== requestClinicId
      ) {
        return;
      }
      if (controller.signal.aborted && controller.signal.reason !== "timeout") {
        return;
      }
      const msg =
        controller.signal.reason === "timeout"
          ? "Search request timed out. Please try again."
          : err instanceof Error
            ? err.message
            : "An unexpected error occurred while searching.";
      setSearchState({
        clinicId: requestClinicId,
        isLoading: false,
        response: null,
        error: msg,
      });
    } finally {
      window.clearTimeout(timeoutId);
      if (
        seq === requestSeqRef.current &&
        activeClinicIdRef.current === requestClinicId
      ) {
        abortRef.current = null;
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeSearch(query);
  };

  const sampleQuestions = selectedClinic.enabled
    ? selectedClinic.metadata?.sampleQuestions ?? []
    : [];

  return (
    <div className="flex-1 overflow-y-auto bg-background">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Page Heading + Active Clinic Context Banner */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1.5">
              <span className="terra-eyebrow flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3 text-primary" />
                Clinic intelligence
              </span>
              <h1 className="font-display text-[26px] font-bold tracking-tight text-foreground sm:text-[30px]">
                Knowledge Search
              </h1>
              <p className="max-w-2xl text-[13.5px] leading-relaxed text-foreground-muted">
                Retrieve the exact verified answer from the active clinic&apos;s
                knowledge base — in Arabic or English, without AI rewriting.
              </p>
            </div>
          </div>

          {/* Selected Clinic Indicator Card */}
          <div
            className={clsx(
              "rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors",
              selectedClinic.enabled
                ? "border-primary/25 bg-card"
                : "border-amber-600/30 bg-amber-500/[0.06] dark:border-amber-500/30"
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={clsx(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                  selectedClinic.enabled
                    ? "border-emerald-600/25 bg-emerald-500/12 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/12 text-amber-700 dark:border-amber-500/35 dark:text-amber-300"
                )}
              >
                <Building2 className="h-4 w-4" />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="terra-eyebrow">Active clinic</span>
                  <span className="text-sm font-bold text-foreground">
                    {selectedClinic.name}
                  </span>
                  <span
                    dir="rtl"
                    className="text-xs font-medium text-terra-ink-soft font-arabic"
                  >
                    ({selectedClinic.nameAr})
                  </span>
                  {selectedClinic.branchEn && (
                    <span className="rounded-md border border-primary/25 bg-primary/8 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      {selectedClinic.branchEn}
                    </span>
                  )}
                </div>
                <p className="text-xs text-foreground-muted">
                  {selectedClinic.enabled
                    ? "Searching strictly inside this clinic's verified FAQ JSON source."
                    : "This clinic does not have a dedicated FAQ knowledge base file yet."}
                </p>
              </div>
            </div>

            <Badge variant={selectedClinic.enabled ? "success" : "warning"}>
              {selectedClinic.enabled ? "Knowledge Base Ready" : "No KB Available"}
            </Badge>
          </div>
        </section>

        {/* Search Composer */}
        <section>
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <div className="terra-composer-surface rounded-2xl p-2">
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <div className="relative flex flex-1 items-center">
                  <Search className="pointer-events-none absolute start-3.5 h-4 w-4 text-foreground-muted" />
                  <input
                    ref={inputRef}
                    type="text"
                    dir="auto"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      selectedClinic.enabled
                        ? `Search ${selectedClinic.name} FAQs in Arabic or English… (مثال: هل متاح فيشل بيكيني؟)`
                        : `No knowledge base available for ${selectedClinic.name} yet`
                    }
                    aria-label={`Search ${selectedClinic.name} knowledge base`}
                    className="h-11 w-full bg-transparent ps-10 pe-9 text-sm text-foreground placeholder:text-foreground-muted/60 focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setSearchState({
                          clinicId: selectedClinicId,
                          isLoading: false,
                          response: null,
                          error: null,
                        });
                        inputRef.current?.focus();
                      }}
                      aria-label="Clear search query"
                      className="absolute end-2.5 rounded-md p-1 text-foreground-muted transition-colors hover:bg-background-tertiary hover:text-foreground cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  isLoading={isLoading}
                  disabled={!query.trim()}
                  leftIcon={<Search className="h-4 w-4" />}
                  className="h-11 shrink-0 rounded-xl px-5"
                >
                  Search
                </Button>
              </div>

              <div className="mt-1 flex items-center justify-between gap-2 border-t border-border/50 px-2 pb-0.5 pt-1.5 text-[10px] text-foreground-muted/65">
                <span className="inline-flex min-w-0 items-center gap-1">
                  <ShieldCheck className="h-3 w-3 shrink-0 text-primary" />
                  <span className="truncate">
                    Searching within {selectedClinic.name} only
                  </span>
                </span>
                <span className="hidden shrink-0 sm:inline">
                  Press Enter · exact stored answer
                </span>
              </div>
            </div>

            {/* Quick Sample Queries (Strictly for Enabled Clinic Only) */}
            {sampleQuestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground-muted me-1">
                  <Sparkles className="h-3 w-3 text-primary" />
                  Try:
                </span>
                {sampleQuestions.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    dir={sample.lang === "ar" ? "rtl" : "ltr"}
                    onClick={() => {
                      setQuery(sample.text);
                      void executeSearch(sample.text);
                    }}
                    className={clsx(
                      "rounded-full border border-border/80 bg-card/80 px-2.5 py-1 text-[11px] text-foreground-muted hover:border-primary/45 hover:text-foreground hover:bg-card-hover transition-colors cursor-pointer",
                      sample.lang === "ar" && "font-arabic"
                    )}
                  >
                    {sample.text}
                  </button>
                ))}
              </div>
            )}
          </form>
        </section>

        {/* Results / States Region */}
        <section aria-live="polite" className="space-y-4">
          {/* Clinic Without Implemented KB Notice */}
          {!selectedClinic.enabled && !isLoading && !response && !error && (
            <Card className="p-6 sm:p-8 text-center space-y-3 border-amber-600/25 bg-card">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-600/30 bg-amber-500/12 text-amber-700 dark:border-amber-500/35 dark:text-amber-300">
                <DatabaseZap className="h-5 w-5" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h2 className="font-display text-lg font-bold text-foreground">
                  Knowledge Base Not Yet Available for {selectedClinic.name}
                </h2>
                <p className="text-sm text-foreground-muted leading-relaxed">
                  The dedicated FAQ JSON file for{" "}
                  <strong className="text-foreground">{selectedClinic.name}</strong>{" "}
                  has not been added yet. To preserve strict clinic isolation, answers
                  from Well Touch or other clinics are never substituted.
                </p>
                <p
                  dir="rtl"
                  className="text-sm text-terra-ink-soft font-arabic leading-relaxed pt-1"
                >
                  قاعدة المعرفة الخاصة بعيادة {selectedClinic.nameAr} غير مضافة حاليًا،
                  ولا يتم عرض بيانات أي عيادة أخرى كبديل.
                </p>
              </div>
            </Card>
          )}

          {/* Loading State */}
          {isLoading && (
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-primary">
                  Searching {selectedClinic.name} knowledge base…
                </span>
                <span className="text-[11px] text-foreground-muted">
                  Zero-hallucination matching
                </span>
              </div>
              <div className="h-3 w-2/5 rounded-full terra-shimmer" />
              <div className="h-16 w-full rounded-xl terra-shimmer" />
              <div className="h-3 w-1/3 rounded-full terra-shimmer" />
            </Card>
          )}

          {/* Error State */}
          {!isLoading && error && (
            <Card
              role="alert"
              className="p-5 border-red-600/30 bg-red-500/[0.06] dark:border-red-500/35 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Unable to Complete Search</span>
              </div>
              <p className="text-xs text-foreground-muted leading-relaxed">{error}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void executeSearch(query)}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              >
                Try Again
              </Button>
            </Card>
          )}

          {/* Unavailable KB Response Returned by Server */}
          {!isLoading && !error && response?.status === "unavailable_kb" && (
            <Card className="p-6 border-amber-600/30 bg-amber-500/[0.06] dark:border-amber-500/30 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                <DatabaseZap className="h-4 w-4 shrink-0" />
                <span>Knowledge Base Unavailable — {response.clinic.name}</span>
              </div>
              {response.message && (
                <div className="space-y-1.5 text-sm leading-relaxed">
                  <p className="text-foreground">{response.message.en}</p>
                  <p dir="rtl" className="text-terra-ink-soft font-arabic text-right">
                    {response.message.ar}
                  </p>
                </div>
              )}
            </Card>
          )}

          {/* No Match State */}
          {!isLoading && !error && response?.status === "no_match" && (
            <Card className="p-6 text-center space-y-3 border-border">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-background-secondary text-foreground-muted">
                <Info className="h-5 w-5" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h2 className="font-display text-base font-bold text-foreground">
                  {response.selectedLanguage === "ar"
                    ? "لم يتم العثور على تطابق مؤكد"
                    : "No Confirmed Match Found"}
                </h2>
                <p
                  dir={response.selectedLanguage === "ar" ? "rtl" : "ltr"}
                  className={clsx(
                    "text-sm leading-relaxed text-foreground-muted",
                    response.selectedLanguage === "ar" && "font-arabic"
                  )}
                >
                  {response.message?.selected ||
                    (response.selectedLanguage === "ar"
                      ? "لم نعثر على تطابق مؤكد لسؤالك داخل سجلات هذه العيادة."
                      : "No confirmed match was found for your question inside this clinic's records.")}
                </p>
                {response.query && (
                  <p
                    dir="auto"
                    className="mx-auto inline-block max-w-full truncate rounded-lg border border-border/70 bg-background-secondary px-2.5 py-1 text-[11px] text-foreground-muted"
                  >
                    “{response.query}”
                  </p>
                )}
                <p className="pt-1 text-xs text-foreground-subtle">
                  Searched strictly within {response.clinic.name} (
                  {response.metadata.entryCount} verified FAQ entries).
                </p>
                <div className="pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuery("");
                      setSearchState({
                        clinicId: selectedClinicId,
                        isLoading: false,
                        response: null,
                        error: null,
                      });
                      inputRef.current?.focus();
                    }}
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  >
                    Try another question
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Matched / Ambiguous Results (1 or max 2 cards) */}
          {!isLoading &&
            !error &&
            response &&
            (response.status === "matched" || response.status === "ambiguous") && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                  <span className="terra-eyebrow">
                    {response.results.length} verified{" "}
                    {response.results.length === 1 ? "match" : "matches"}
                  </span>
                  <span className="text-[10.5px] text-foreground-muted">
                    {response.clinic.name} · verbatim clinic record
                  </span>
                </div>

                {response.status === "ambiguous" && (
                  <div
                    role="note"
                    className="flex items-start gap-2.5 rounded-xl border border-primary/30 bg-primary/[0.08] px-4 py-3 text-xs text-foreground"
                  >
                    <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-terra-ink dark:text-primary">
                        Two Plausible Interpretations Found
                      </div>
                      <p className="text-foreground-muted">
                        Your question could refer to two distinct entries in{" "}
                        {response.clinic.name}. Both verified answers are shown below
                        so you can select the exact matching context.
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-4">
                  {response.results.map((item) => (
                    <SearchResultCard
                      key={`${response.clinic.id}-${item.id}-${item.selectedLanguage}`}
                      result={item}
                      totalResults={response.results.length}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-foreground-muted">
                  <span>
                    Source: {response.metadata.clinicName} ·{" "}
                    {response.metadata.entryCount} verified entries
                  </span>
                  <span>
                    Answers returned verbatim from clinic JSON (no AI rewriting)
                  </span>
                </div>
              </div>
            )}

          {/* Initial Empty Ready State for Enabled Clinic */}
          {!isLoading && !error && !response && selectedClinic.enabled && (
            <Card className="p-6 text-center space-y-2 border-dashed border-border bg-card/50">
              <p className="text-sm font-medium text-foreground">
                Ready to search {selectedClinic.name} FAQ Knowledge Base
              </p>
              <p className="text-xs text-foreground-muted max-w-md mx-auto leading-relaxed">
                Type a customer question in Arabic, English, Arabizi, or mixed phrasing,
                or select one of the example queries above.
              </p>
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}
