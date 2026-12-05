import { Suspense } from "react";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { AuthenticatedTopBar } from "@/components/layout/AuthenticatedTopBar";
import { Spinner } from "@/components/ui/Spinner";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <AuthGuard>
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center bg-background">
              <Spinner size="lg" className="text-primary" />
            </div>
          }
        >
          <AuthenticatedTopBar />
          <div
            id="main-content"
            tabIndex={-1}
            className="flex min-h-0 flex-1 flex-col overflow-hidden focus:outline-none"
          >
            {children}
          </div>
        </Suspense>
      </AuthGuard>
    </div>
  );
}

