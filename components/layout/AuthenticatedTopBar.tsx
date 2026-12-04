"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquare, Search, LogOut } from "lucide-react";
import { clsx } from "clsx";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Avatar } from "@/components/ui/Avatar";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ClinicSelector } from "@/components/clinic/ClinicSelector";
import { useAuth } from "@/lib/auth/context";
import { ROUTES } from "@/constants/config";

/**
 * Shared authenticated workspace navigation header:
 * Chat | Search | Clinic Selector | Theme & Session
 */
export function AuthenticatedTopBar() {
  const pathname = usePathname() || "";
  const { user, signOut } = useAuth();

  const isChatActive =
    pathname === ROUTES.chat || pathname.startsWith(`${ROUTES.chat}/`);
  const isSearchActive =
    pathname === ROUTES.search || pathname.startsWith(`${ROUTES.search}/`);

  return (
    <header className="shrink-0 border-b border-border/85 bg-background/95 backdrop-blur-md z-30">
      {/* Primary Bar */}
      <div className="flex h-14 items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5">
        {/* Left: Brand + Primary Workspace Navigation (Chat | Search) */}
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <BrandLogo
            href={ROUTES.home}
            subtitle="Assistant"
            size="sm"
            priority
            hideSubtitleOnMobile
            className="shrink-0"
          />

          <div
            className="hidden sm:block h-5 w-px bg-border/80"
            aria-hidden="true"
          />

          <nav
            aria-label="Authenticated workspace sections"
            className="flex items-center gap-1 rounded-xl border border-border/80 bg-background-secondary/80 p-1"
          >
            <Link
              href={ROUTES.chat}
              aria-current={isChatActive ? "page" : undefined}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-ring",
                isChatActive
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-foreground-muted hover:text-foreground hover:bg-background-tertiary"
              )}
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <span>Chat</span>
            </Link>

            <Link
              href={ROUTES.search}
              aria-current={isSearchActive ? "page" : undefined}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-ring",
                isSearchActive
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-foreground-muted hover:text-foreground hover:bg-background-tertiary"
              )}
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span>Search</span>
            </Link>
          </nav>
        </div>

        {/* Right: Global Clinic Selector (desktop) + Theme + User */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:block">
            <ClinicSelector />
          </div>

          <ThemeToggle size="sm" />

          <div className="hidden sm:flex items-center gap-2 border-s border-border/80 ps-2">
            <Avatar name={user?.fullName || "Agent"} variant="user" size="sm" />
            <span className="hidden xl:inline max-w-[130px] truncate text-xs font-medium text-foreground-muted">
              {user?.fullName || "Agent"}
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex items-center justify-center p-1.5 rounded-lg text-foreground-muted hover:text-primary hover:bg-background-tertiary transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Sign out"
            title="Sign out"
            className="sm:hidden inline-flex items-center justify-center p-1.5 rounded-lg text-foreground-muted hover:text-primary hover:bg-background-tertiary transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mobile/Small Tablet Clinic Selector Bar */}
      <div className="md:hidden border-t border-border/60 bg-background-secondary/50 px-3 py-1.5">
        <ClinicSelector fullWidth />
      </div>
    </header>
  );
}
