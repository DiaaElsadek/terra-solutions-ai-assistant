"use client";

import {
  useState,
  useRef,
  useEffect,
  useId,
  type KeyboardEvent,
  type FormEvent,
} from "react";
import { ArrowUp, Globe, ShieldCheck, Sparkles, Square } from "lucide-react";
import { clsx } from "clsx";

interface ChatInputProps {
  onSend: (message: string) => void;
  onStop: () => void;
  isGenerating: boolean;
  externalSearchAvailable?: boolean;
  includeExternalSearch?: boolean;
  onToggleExternalSearch?: (next: boolean) => void;
  /** Active clinic name, shown as grounding context beneath the composer. */
  clinicName?: string;
}

const MAX_MESSAGE_CHARS = 2000;

/**
 * Premium multilingual message composer with an integrated context toolbar,
 * auto-growing textarea, explicit Send/Stop states, optional web-reference
 * toggle, and direction-safe bilingual placeholder copy.
 */
export function ChatInput({
  onSend,
  onStop,
  isGenerating,
  externalSearchAvailable = false,
  includeExternalSearch = false,
  onToggleExternalSearch,
  clinicName,
}: ChatInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || isGenerating || trimmed.length > MAX_MESSAGE_CHARS) return;
    onSend(trimmed);
    setValue("");
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isGenerating) {
      onStop();
      return;
    }
    submit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const remaining = MAX_MESSAGE_CHARS - value.length;
  const showCounter = value.length >= 1500;
  const overLimit = value.length > MAX_MESSAGE_CHARS;

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 border-t border-border/70 bg-background/92 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-6 sm:py-4"
    >
      <div className="mx-auto max-w-3xl">
        <div
          className={clsx(
            "terra-composer-surface overflow-hidden rounded-2xl transition-colors",
            overLimit && "border-red-500/60"
          )}
        >
          <div className="flex items-end gap-2 px-3 py-2.5 sm:px-3.5">
            <textarea
              ref={textareaRef}
              rows={1}
              dir="auto"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isGenerating}
              enterKeyHint="send"
              aria-label="Message Terra Solutions Assistant"
              aria-describedby={hintId}
              placeholder={
                isGenerating
                  ? "Preparing a verified answer…"
                  : "Ask about a service, price, device, clinic, or safety rule…"
              }
              className="min-h-[38px] flex-1 resize-none bg-transparent py-1.5 text-[14px] leading-relaxed text-foreground placeholder:text-foreground-muted/60 focus:outline-none disabled:opacity-60 max-h-[168px]"
            />

            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generating response"
                title="Stop generating"
                className="mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background-secondary text-foreground-muted transition-colors hover:border-red-500/45 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-ring dark:hover:text-red-400 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!value.trim() || overLimit}
                aria-label="Send message"
                title="Send (Enter)"
                className="mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-all hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
              >
                <ArrowUp className="h-4 w-4" strokeWidth={2.4} />
              </button>
            )}
          </div>

          <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border/55 px-3 py-1.5 sm:px-3.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[10.5px] font-medium text-foreground-muted">
                <ShieldCheck className="h-3 w-3 shrink-0 text-primary" />
                <span className="truncate">
                  {clinicName ? `Grounded in ${clinicName}` : "Grounded in Terra records"}
                </span>
              </span>

              {externalSearchAvailable && onToggleExternalSearch && (
                <button
                  type="button"
                  disabled={isGenerating}
                  aria-pressed={includeExternalSearch}
                  onClick={() => onToggleExternalSearch(!includeExternalSearch)}
                  title="Optionally include secondary external web results alongside company records"
                  className={clsx(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-50",
                    includeExternalSearch
                      ? "border-primary/50 bg-primary/12 text-primary"
                      : "border-border/80 text-foreground-muted hover:border-border-hover hover:text-foreground"
                  )}
                >
                  <Globe className="h-2.5 w-2.5" />
                  <span>Web {includeExternalSearch ? "on" : "off"}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {showCounter && (
                <span
                  className={clsx(
                    "font-mono text-[10px] tabular-nums terra-tabular",
                    overLimit
                      ? "font-semibold text-red-600 dark:text-red-400"
                      : "text-amber-700 dark:text-amber-300"
                  )}
                >
                  {remaining} left
                </span>
              )}

              <span
                id={hintId}
                className="hidden items-center gap-1 text-[10.5px] text-foreground-muted/75 sm:flex"
              >
                <kbd className="rounded border border-border/80 bg-background-secondary px-1 py-px font-mono text-[9px]">
                  Enter
                </kbd>
                send
                <span aria-hidden="true" className="px-0.5 text-border">·</span>
                <kbd className="rounded border border-border/80 bg-background-secondary px-1 py-px font-mono text-[9px]">
                  Shift + Enter
                </kbd>
                new line
              </span>

              <span className="hidden items-center gap-1 text-[10px] text-foreground-muted/70 lg:flex">
                <Sparkles className="h-2.5 w-2.5 text-primary/70" />
                Refer clinical assessments to doctors
              </span>
            </div>
          </div>
        </div>

        <p className="sr-only">
          Terra Assistant answers from approved internal knowledge records. Press
          Enter to send and Shift plus Enter for a new line. Ask in Arabic or
          English.
        </p>
      </div>
    </form>
  );
}
