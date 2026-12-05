"use client";

import {
  useState,
  useRef,
  useEffect,
  useId,
  type KeyboardEvent,
} from "react";
import { Building2, Check, ChevronDown, Database } from "lucide-react";
import { clsx } from "clsx";
import { useClinic } from "@/lib/clinic/context";
import type { ClinicId } from "@/types/clinic-search";

interface ClinicSelectorProps {
  fullWidth?: boolean;
  className?: string;
}

/**
 * Accessible global clinic-selection dropdown for authenticated navigation.
 * Explicitly separates the two One Touch branches and distinguishes
 * clinics with an active FAQ Knowledge Base from pending clinics.
 */
export function ClinicSelector({
  fullWidth = false,
  className,
}: ClinicSelectorProps) {
  const { clinics, selectedClinicId, selectedClinic, setSelectedClinicId } =
    useClinic();
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(() =>
    Math.max(
      0,
      clinics.findIndex((c) => c.id === selectedClinicId)
    )
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();
  const labelId = useId();

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const onWindowKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    window.addEventListener("keydown", onWindowKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("keydown", onWindowKeyDown);
    };
  }, [open]);

  const selectClinic = (clinicId: ClinicId) => {
    setSelectedClinicId(clinicId);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openDropdown = (initialIndex?: number) => {
    const activeIdx = clinics.findIndex((c) => c.id === selectedClinicId);
    setHighlightedIndex(
      typeof initialIndex === "number" ? initialIndex : Math.max(0, activeIdx)
    );
    setOpen(true);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      if (
        e.key === "Enter" ||
        e.key === " " ||
        e.key === "ArrowDown" ||
        e.key === "ArrowUp"
      ) {
        e.preventDefault();
        openDropdown();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % clinics.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + clinics.length) % clinics.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setHighlightedIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setHighlightedIndex(clinics.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const target = clinics[highlightedIndex];
      if (target) selectClinic(target.id);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const activeOptionId = clinics[highlightedIndex]
    ? `${listboxId}-opt-${clinics[highlightedIndex].id}`
    : undefined;

  return (
    <div
      ref={containerRef}
      onKeyDown={handleKeyDown}
      className={clsx("relative", fullWidth ? "w-full" : "w-auto", className)}
    >
      <span id={labelId} className="sr-only">
        Active Clinic Context
      </span>

      <button
        ref={triggerRef}
        type="button"
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => (open ? setOpen(false) : openDropdown())}
        className={clsx(
          "group flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-start transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
          fullWidth ? "w-full h-10" : "h-10 min-w-[232px] max-w-[290px]",
          open
            ? "border-primary bg-card shadow-sm ring-2 ring-ring/40"
            : "border-border bg-background-secondary/85 hover:border-border-hover hover:bg-card"
        )}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span
            className={clsx(
              "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
              selectedClinic.enabled
                ? "border-emerald-600/30 bg-emerald-500/12 text-emerald-700 dark:border-emerald-500/35 dark:text-emerald-300"
                : "border-amber-600/30 bg-amber-500/12 text-amber-700 dark:border-amber-500/35 dark:text-amber-300"
            )}
          >
            <Building2 className="h-3 w-3" />
          </span>

          <span className="flex min-w-0 flex-1 flex-col items-start leading-tight">
            <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-foreground-muted/75">
              Active clinic
            </span>
            <span className="flex w-full items-center gap-1.5">
              <span className="truncate text-[11.5px] font-semibold text-foreground">
                {selectedClinic.name}
              </span>
            </span>
          </span>
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          <span
            title={
              selectedClinic.enabled
                ? "Clinic FAQ knowledge base ready"
                : "Clinic FAQ knowledge base pending"
            }
            className={clsx(
              "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium border",
              selectedClinic.enabled
                ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300"
                : "border-border bg-background-tertiary text-foreground-muted"
            )}
          >
            <span
              aria-hidden="true"
              className={clsx(
                "h-1.5 w-1.5 rounded-full",
                selectedClinic.enabled
                  ? "bg-emerald-500"
                  : "bg-amber-500/80"
              )}
            />
            <span className="hidden sm:inline">
              {selectedClinic.enabled ? "KB Ready" : "No KB"}
            </span>
          </span>

          <ChevronDown
            className={clsx(
              "h-3.5 w-3.5 text-foreground-muted transition-transform duration-150",
              open && "rotate-180 text-primary"
            )}
          />
        </span>
      </button>

      {/* Dropdown listbox with smooth transition */}
      <div
        id={listboxId}
        role="listbox"
        aria-labelledby={labelId}
        aria-activedescendant={open ? activeOptionId : undefined}
        aria-hidden={!open}
        className={clsx(
          "terra-float absolute end-0 top-[calc(100%+6px)] z-50 rounded-xl border border-border bg-popover text-popover-foreground p-1.5 origin-top transition-[opacity,transform,visibility] duration-150 ease-[var(--ease-terra)]",
          fullWidth ? "w-full min-w-[260px]" : "w-80 sm:w-[340px]",
          open
            ? "visible opacity-100 translate-y-0 scale-100 pointer-events-auto"
            : "invisible opacity-0 -translate-y-1 scale-[0.98] pointer-events-none"
        )}
      >
        <div className="px-2.5 py-1.5 border-b border-border/70 mb-1 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
            Select Clinic Context
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-foreground-subtle">
            <Database className="h-3 w-3 text-primary" />
            Isolated per clinic
          </span>
        </div>

        <div className="space-y-0.5 max-h-[340px] overflow-y-auto">
          {clinics.map((clinic, index) => {
            const isSelected = clinic.id === selectedClinicId;
            const isHighlighted = index === highlightedIndex;

            return (
              <button
                key={clinic.id}
                id={`${listboxId}-opt-${clinic.id}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={open ? 0 : -1}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => selectClinic(clinic.id)}
                className={clsx(
                  "w-full flex items-start justify-between gap-2.5 rounded-lg px-2.5 py-2 text-start transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                  isSelected
                    ? "bg-primary/12 border border-primary/30"
                    : isHighlighted
                      ? "bg-background-tertiary border border-transparent"
                      : "border border-transparent hover:bg-background-tertiary/70"
                )}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={clsx(
                        "text-xs font-semibold",
                        isSelected ? "text-terra-ink dark:text-primary" : "text-foreground"
                      )}
                    >
                      {clinic.nameEn}
                    </span>
                    {clinic.branchEn && (
                      <span className="rounded-md border border-primary/25 bg-primary/8 px-1.5 py-0.2 text-[10px] font-medium text-primary">
                        Branch: {clinic.branchEn}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-foreground-muted">
                    <span dir="rtl" className="font-arabic">
                      {clinic.nameAr}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border",
                      clinic.enabled
                        ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300"
                        : "border-border bg-background-secondary text-foreground-muted"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={clsx(
                        "h-1.5 w-1.5 rounded-full",
                        clinic.enabled ? "bg-emerald-500" : "bg-amber-500/75"
                      )}
                    />
                    {clinic.enabled ? "KB Ready" : "Pending"}
                  </span>

                  {isSelected && (
                    <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
