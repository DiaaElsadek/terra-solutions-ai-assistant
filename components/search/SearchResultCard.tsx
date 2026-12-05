"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Layers,
  ShieldAlert,
  Stethoscope,
  Tag,
} from "lucide-react";
import { clsx } from "clsx";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { BidiText } from "@/components/ui/RichText";
import type {
  ClinicAnswerLanguage,
  ClinicSearchResultItem,
} from "@/types/clinic-search";

interface SearchResultCardProps {
  result: ClinicSearchResultItem;
  totalResults: number;
}

const AVAILABILITY_META: Record<
  string,
  { label: string; labelAr: string; variant: BadgeVariant; icon: typeof CheckCircle2 }
> = {
  available: {
    label: "Available",
    labelAr: "متاح",
    variant: "success",
    icon: CheckCircle2,
  },
  allowed: {
    label: "Allowed",
    labelAr: "مسموح",
    variant: "success",
    icon: CheckCircle2,
  },
  available_with_conditions: {
    label: "Available with Conditions",
    labelAr: "متاح بشروط",
    variant: "warning",
    icon: AlertTriangle,
  },
  requires_doctor_approval: {
    label: "Requires Doctor Approval",
    labelAr: "يتطلب موافقة الطبيب",
    variant: "warning",
    icon: Stethoscope,
  },
  delayed: {
    label: "Delayed",
    labelAr: "مؤجل",
    variant: "warning",
    icon: Clock,
  },
  contraindicated: {
    label: "Contraindicated",
    labelAr: "ممنوع طبيًا",
    variant: "danger",
    icon: ShieldAlert,
  },
  unavailable: {
    label: "Unavailable",
    labelAr: "غير متاح",
    variant: "danger",
    icon: AlertTriangle,
  },
  not_included: {
    label: "Not Included",
    labelAr: "غير مشمول",
    variant: "muted",
    icon: AlertTriangle,
  },
  prohibited_by_health_authority: {
    label: "Prohibited by Health Authority",
    labelAr: "ممنوع من وزارة الصحة",
    variant: "danger",
    icon: ShieldAlert,
  },
  not_applicable: {
    label: "Not Applicable",
    labelAr: "غير مخصص لهذا الغرض",
    variant: "muted",
    icon: AlertTriangle,
  },
};

const PRICING_TYPE_LABELS: Record<string, { en: string; ar: string }> = {
  starting_from: { en: "Starting From", ar: "يبدأ من" },
  fixed: { en: "Listed Price", ar: "السعر المحدد" },
  upgrade_difference: { en: "Upgrade Difference", ar: "فرق الترقية" },
  offer_price: { en: "Offer Price", ar: "سعر العرض" },
};

const PRICING_UNIT_LABELS: Record<string, { en: string; ar: string }> = {
  per_session: { en: "per session", ar: "للجلسة" },
  per_1ml: { en: "per 1 ml", ar: "لكل 1 مل" },
  per_treatment: { en: "per treatment", ar: "للعلاج" },
  per_procedure: { en: "per procedure", ar: "للإجراء" },
  per_syringe: { en: "per syringe", ar: "للحقنة / الإبرة" },
};

/**
 * A single verified clinic FAQ record, presented as an editorial answer sheet:
 * one primary answer surface, a quiet pricing strip, consolidated clinical
 * conditions, and documented alternatives — without stacking unrelated cards.
 */
export function SearchResultCard({
  result,
  totalResults,
}: SearchResultCardProps) {
  const [displayLang, setDisplayLang] = useState<ClinicAnswerLanguage>(
    result.selectedLanguage
  );
  const [copied, setCopied] = useState(false);

  const exactAnswer = displayLang === "ar" ? result.answerAr : result.answerEn;
  const isRtl = displayLang === "ar";
  const statusInfo = AVAILABILITY_META[result.availabilityStatus] ?? {
    label: result.availabilityStatus.replace(/_/g, " "),
    labelAr: result.availabilityStatus,
    variant: "muted" as BadgeVariant,
    icon: Tag,
  };
  const StatusIcon = statusInfo.icon;

  const confidencePct = Number.isFinite(result.confidence)
    ? Math.max(0, Math.min(100, Math.round(result.confidence * 100)))
    : null;
  const showConfidence = confidencePct !== null && confidencePct > 0;

  const handleCopyExactAnswer = async () => {
    try {
      // Copy only the exact stored answer, never UI labels or wrapper text.
      await navigator.clipboard.writeText(exactAnswer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* Clipboard unavailable */
    }
  };

  const pricingType = result.pricing
    ? PRICING_TYPE_LABELS[result.pricing.type] ?? {
        en: result.pricing.type.replace(/_/g, " "),
        ar: result.pricing.type,
      }
    : null;
  const pricingUnit = result.pricing
    ? PRICING_UNIT_LABELS[result.pricing.unit] ?? {
        en: result.pricing.unit.replace(/_/g, " "),
        ar: result.pricing.unit,
      }
    : null;

  const hasMedicalRules =
    result.medicalRules.requires_price_confirmation ||
    result.medicalRules.requires_consultation ||
    Boolean(result.medicalRules.waiting_period) ||
    result.medicalRules.contraindications.length > 0;

  return (
    <article className="terra-record terra-animate-in overflow-hidden rounded-2xl border border-border/80 shadow-[var(--shadow-subtle)]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-background-secondary/55 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-1.5">
          {totalResults > 1 && (
            <Badge variant={result.matchRank === 1 ? "gold" : "info"}>
              <Layers className="h-3 w-3" />
              {result.matchRank === 1
                ? "Primary Match"
                : "Alternative Interpretation"}
            </Badge>
          )}

          <Badge variant="muted">{result.category}</Badge>

          <Badge variant={statusInfo.variant}>
            <StatusIcon className="h-3 w-3" />
            <span>{isRtl ? statusInfo.labelAr : statusInfo.label}</span>
          </Badge>
        </div>

        <div className="flex items-center gap-3">
          {showConfidence && (
            <div
              className="flex items-center gap-1.5"
              title="Retrieval confidence from the clinic FAQ index"
            >
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-foreground-muted/80">
                Match
              </span>
              <span className="font-mono text-[11px] font-semibold text-terra-ink terra-tabular">
                {confidencePct}%
              </span>
              <span
                role="img"
                aria-label={`Match confidence ${confidencePct} percent`}
                className="terra-confidence-track h-1 w-12 overflow-hidden rounded-full"
              >
                <span
                  className="terra-confidence-fill block h-full rounded-full"
                  style={{ width: `${confidencePct}%` }}
                />
              </span>
            </div>
          )}

          <span
            title="Verified JSON Entry ID"
            className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground-muted"
          >
            {result.id}
          </span>
        </div>
      </header>

      <div className="space-y-4 p-4 sm:p-5">
        <div className="space-y-1.5">
          <h3 className="font-display text-base font-bold leading-snug text-foreground sm:text-lg">
            {result.treatmentOrTopic}
          </h3>
          {(result.normalizedIntentAr || result.normalizedIntentEn) && (
            <p
              dir={isRtl ? "rtl" : "ltr"}
              className={clsx(
                "text-xs leading-relaxed text-foreground-muted",
                isRtl ? "text-right font-arabic" : "text-left"
              )}
            >
              {isRtl
                ? result.normalizedIntentAr || result.normalizedIntentEn
                : result.normalizedIntentEn || result.normalizedIntentAr}
            </p>
          )}
        </div>

        <section
          aria-label={isRtl ? "الإجابة المعتمدة" : "Verified stored answer"}
          className="rounded-xl border border-primary/20 bg-surface-inset p-3.5 sm:p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="terra-eyebrow">
              {isRtl ? "الإجابة المعتمدة (نص مطابق)" : "Verified Stored Answer"}
            </span>

            <div className="flex items-center gap-1.5">
              <div
                className="inline-flex rounded-lg border border-border bg-card p-0.5"
                role="group"
                aria-label="Answer language"
              >
                <button
                  type="button"
                  aria-pressed={displayLang === "ar"}
                  onClick={() => setDisplayLang("ar")}
                  className={clsx(
                    "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                    displayLang === "ar"
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  عربي
                </button>
                <button
                  type="button"
                  aria-pressed={displayLang === "en"}
                  onClick={() => setDisplayLang("en")}
                  className={clsx(
                    "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                    displayLang === "en"
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  EN
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyExactAnswer()}
                aria-label="Copy exact stored answer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Copied
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Answer</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div
            dir={isRtl ? "rtl" : "ltr"}
            className={clsx(
              "mt-2.5 select-all whitespace-pre-wrap text-[13.5px] font-medium leading-[1.75] text-foreground sm:text-sm",
              isRtl ? "text-right font-arabic" : "text-left"
            )}
          >
            <BidiText
              text={exactAnswer}
              fallbackDir={isRtl ? "rtl" : "ltr"}
              lineClassName="leading-[1.75]"
            />
          </div>
        </section>

        {result.pricing && (
          <section
            aria-label="Verified pricing"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-600/25 bg-emerald-500/[0.06] px-4 py-3 dark:border-emerald-500/30 dark:bg-emerald-500/[0.08]"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  {isRtl ? pricingType?.ar : pricingType?.en}
                </span>
                <Badge variant="outline" className="text-[10px]">
                  {isRtl ? pricingUnit?.ar : pricingUnit?.en}
                </Badge>
              </div>
              {result.pricing.notes && (
                <p
                  dir={isRtl ? "rtl" : "ltr"}
                  className={clsx(
                    "text-[11px] leading-relaxed text-foreground-muted",
                    isRtl && "font-arabic"
                  )}
                >
                  {result.pricing.notes}
                </p>
              )}
            </div>

            <div
              dir="ltr"
              className="font-display text-xl font-bold text-emerald-700 dark:text-emerald-300 terra-tabular"
            >
              {result.pricing.type === "starting_from" && (
                <span className="me-1 text-[11px] font-medium">
                  {isRtl ? "يبدأ من" : "From"}
                </span>
              )}
              <bdi>
                {result.pricing.max_amount
                  ? `${result.pricing.amount}–${result.pricing.max_amount}`
                  : result.pricing.amount}
              </bdi>{" "}
              <span className="text-xs font-semibold">{result.pricing.currency}</span>
            </div>
          </section>
        )}

        {hasMedicalRules && (
          <section
            aria-label="Clinical conditions and reminders"
            className="overflow-hidden rounded-xl border border-border/70"
          >
            {result.medicalRules.requires_price_confirmation && (
              <div className="flex items-start gap-2.5 border-b border-border/60 bg-amber-500/[0.05] px-3.5 py-2.5 dark:bg-amber-500/[0.07]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {isRtl ? "تأكيد السعر مطلوب" : "Price Confirmation Required"}
                  </p>
                  <p
                    dir={isRtl ? "rtl" : "ltr"}
                    className={clsx(
                      "text-[11.5px] leading-relaxed text-amber-900/85 dark:text-amber-200/80",
                      isRtl && "font-arabic"
                    )}
                  >
                    {isRtl
                      ? "يجب تأكيد السعر النهائي الحالي مع العيادة قبل تأكيده للعميل."
                      : "The exact current price must be confirmed directly with the clinic before quoting it as final."}
                  </p>
                </div>
              </div>
            )}

            {result.medicalRules.requires_consultation && (
              <div className="flex items-start gap-2.5 border-b border-border/60 bg-sky-500/[0.05] px-3.5 py-2.5 dark:bg-sky-500/[0.07]">
                <Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-sky-950 dark:text-sky-200">
                    {isRtl
                      ? "استشارة الطبيب / الأخصائية مطلوبة"
                      : "Specialist / Doctor Consultation Required"}
                  </p>
                  <p
                    dir={isRtl ? "rtl" : "ltr"}
                    className={clsx(
                      "text-[11.5px] leading-relaxed text-sky-950/85 dark:text-sky-200/80",
                      isRtl && "font-arabic"
                    )}
                  >
                    {isRtl
                      ? "يلزم استشارة الطبيب أو الأخصائية المختصة لتقييم الحالة وتأكيد الأهلية قبل الإجراء."
                      : "A specialist or doctor consultation is mandatory to evaluate the case and confirm eligibility prior to the procedure."}
                  </p>
                </div>
              </div>
            )}

            {result.medicalRules.waiting_period && (
              <div className="flex items-start gap-2.5 border-b border-border/60 px-3.5 py-2.5 last:border-b-0">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p className="min-w-0 text-[11.5px] leading-relaxed text-foreground">
                  <strong className="font-semibold">
                    {isRtl ? "فترة الانتظار:" : "Waiting Period:"}
                  </strong>{" "}
                  <bdi>{result.medicalRules.waiting_period}</bdi>
                </p>
              </div>
            )}

            {result.medicalRules.contraindications.length > 0 && (
              <div className="flex items-start gap-2.5 bg-red-500/[0.04] px-3.5 py-2.5 last:border-b-0 dark:bg-red-500/[0.06]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <p className="min-w-0 text-[11.5px] leading-relaxed text-foreground">
                  <strong className="font-semibold text-red-700 dark:text-red-300">
                    {isRtl ? "موانع الاستخدام:" : "Contraindications:"}
                  </strong>{" "}
                  {result.medicalRules.contraindications.join(" · ")}
                </p>
              </div>
            )}
          </section>
        )}

        {result.alternatives.length > 0 && (
          <section
            aria-label="Documented alternatives"
            className="border-s-2 border-primary/40 ps-3.5"
          >
            <div className="terra-eyebrow">
              {isRtl
                ? "البدائل الموثقة في سجل العيادة"
                : "Documented Alternatives (Same Clinic Record)"}
            </div>
            <ul className="mt-1.5 list-disc space-y-0.5 ps-4 text-xs leading-relaxed text-foreground marker:text-primary/70">
              {result.alternatives.map((alt, i) => (
                <li key={i} dir="auto">
                  {alt}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}
