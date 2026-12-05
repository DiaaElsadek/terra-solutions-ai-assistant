import { clsx } from "clsx";
import {
  normalizeTone,
  sanitizePlainText,
  type SemanticTone,
} from "@/lib/ai/response-schema";
import {
  detectTextDirection,
  dirAlignClass,
  type TextDirection,
} from "@/lib/i18n/bidi";
import { CopyValueButton } from "./tone-styles";

export interface MetricItem {
  label: string;
  value: string;
  tone?: SemanticTone;
  calculationNote?: string;
}

const METRIC_VALUE_TONES: Record<SemanticTone, string> = {
  default: "text-foreground",
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-700 dark:text-amber-300",
  danger: "text-red-700 dark:text-red-300",
  info: "text-sky-700 dark:text-sky-300",
  muted: "text-foreground-muted",
  accent: "text-terra-ink dark:text-primary",
  important: "text-terra-ink dark:text-primary",
};

const METRIC_DOT_TONES: Record<SemanticTone, string> = {
  default: "bg-foreground-muted/60",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-red-500",
  info: "bg-sky-500",
  muted: "bg-foreground-muted/50",
  accent: "bg-primary",
  important: "bg-primary",
};

/**
 * Some verified records store a short note ("Numbing cream is free upon
 * patient request") in a metric value. Rendering a sentence as a 19px headline
 * overpowers the answer, so narrative values get a quieter body treatment.
 */
function isNarrativeValue(value: string): boolean {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return value.length > 36 || (words.length >= 5 && !/\d/.test(value));
}

/**
 * Displays verified numerical values (prices, durations, quantities, percentages)
 * as one quiet, hairline-separated strip instead of a wall of cards. Units remain
 * isolated so mixed Arabic/English answers keep every number in reading order.
 */
export function ResponseMetricGroup({
  items,
  fallbackDir = "ltr",
}: {
  items: MetricItem[];
  fallbackDir?: TextDirection;
}) {
  const validItems = items
    .map((m) => ({
      label: sanitizePlainText(m.label),
      value: sanitizePlainText(m.value),
      tone: normalizeTone(m.tone, "info"),
      calculationNote: m.calculationNote
        ? sanitizePlainText(m.calculationNote)
        : undefined,
    }))
    .filter((m) => Boolean(m.label && m.value));

  if (validItems.length === 0) return null;

  return (
    <div
      className={clsx(
        "grid gap-px overflow-hidden rounded-xl border border-border/75 bg-border/45",
        validItems.length > 1 ? "sm:grid-cols-2" : "max-w-sm"
      )}
    >
      {validItems.map((m, idx) => {
        const labelDir = detectTextDirection(m.label, fallbackDir);
        const noteDir = m.calculationNote
          ? detectTextDirection(m.calculationNote, labelDir)
          : labelDir;
        const valDir = detectTextDirection(m.value, "ltr");
        const narrative = isNarrativeValue(m.value);

        return (
          <div
            key={`${m.label}-${idx}`}
            dir={labelDir}
            className="group/metric min-w-0 bg-surface-inset/85 px-4 py-3"
          >
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={clsx(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  METRIC_DOT_TONES[m.tone]
                )}
              />
              <span
                dir={labelDir}
                className={clsx(
                  "terra-eyebrow min-w-0 leading-snug",
                  dirAlignClass(labelDir)
                )}
              >
                {m.label}
              </span>
            </div>

            <div
              className={clsx(
                "mt-1 flex justify-between gap-2",
                narrative ? "items-start" : "items-center"
              )}
            >
              <bdi
                dir={valDir}
                className={clsx(
                  "min-w-0 break-words",
                  narrative
                    ? "font-display text-[13px] font-semibold leading-snug tracking-tight"
                    : "font-display text-[19px] font-bold leading-tight tracking-tight terra-tabular",
                  METRIC_VALUE_TONES[m.tone]
                )}
              >
                {m.value}
              </bdi>
              <CopyValueButton value={m.value} label="Copy metric" />
            </div>

            {m.calculationNote && (
              <p
                dir={noteDir}
                className={clsx(
                  "mt-1 text-[10.5px] leading-snug text-foreground-muted/85",
                  dirAlignClass(noteDir)
                )}
              >
                {m.calculationNote}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
