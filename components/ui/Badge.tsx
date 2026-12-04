import type { HTMLAttributes, ReactNode } from "react";
import { clsx } from "clsx";

export type BadgeVariant =
  | "gold"
  | "muted"
  | "outline"
  | "success"
  | "warning"
  | "danger"
  | "info";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  children: ReactNode;
}

const variantClasses: Record<BadgeVariant, string> = {
  gold: "bg-primary/12 text-primary border border-primary/30 dark:bg-primary/15",
  muted: "bg-background-tertiary text-foreground-muted border border-border",
  outline: "bg-transparent text-foreground-muted border border-border",
  success:
    "bg-emerald-500/12 text-emerald-700 border border-emerald-600/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  warning:
    "bg-amber-500/12 text-amber-800 border border-amber-600/25 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  danger:
    "bg-red-500/10 text-red-700 border border-red-600/25 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30",
  info:
    "bg-sky-500/10 text-sky-700 border border-sky-600/25 dark:bg-sky-500/12 dark:text-sky-200 dark:border-sky-500/30",
};

export function Badge({
  variant = "gold",
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        variantClasses[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

