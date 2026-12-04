"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { clsx } from "clsx";
import { useTheme } from "./ThemeProvider";

const noopSubscribe = () => () => {};

interface ThemeToggleProps {
  size?: "sm" | "md";
  showLabel?: boolean;
  className?: string;
}

/**
 * Accessible, hydration-safe Light/Dark mode toggle with Sun and Moon icons.
 */
export function ThemeToggle({
  size = "md",
  showLabel = false,
  className,
}: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isHydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const isDark = isHydrated ? theme === "dark" : true;
  const label = isHydrated
    ? isDark
      ? "Switch to Light Mode"
      : "Switch to Dark Mode"
    : "Toggle color theme";

  const sizeClass =
    size === "sm"
      ? showLabel
        ? "h-8 px-2.5 text-xs rounded-lg gap-1.5"
        : "h-8 w-8 rounded-lg"
      : showLabel
      ? "h-9 px-3 text-xs rounded-lg gap-1.5"
      : "h-9 w-9 rounded-lg";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={isHydrated ? isDark : undefined}
      className={clsx(
        "inline-flex items-center justify-center border border-border bg-card/80 text-foreground-muted hover:text-primary hover:border-border-hover hover:bg-background-tertiary transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring shrink-0",
        sizeClass,
        className
      )}
    >
      {!isHydrated ? (
        <span className="h-4 w-4 rounded-full bg-primary/20" aria-hidden="true" />
      ) : isDark ? (
        <Sun className="h-4 w-4 text-primary transition-transform duration-200" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-primary transition-transform duration-200" aria-hidden="true" />
      )}
      {showLabel && (
        <span className="font-medium">
          {!isHydrated ? "Theme" : isDark ? "Light" : "Dark"}
        </span>
      )}
    </button>
  );
}
