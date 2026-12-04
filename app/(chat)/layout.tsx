import { Suspense } from "react";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { AuthenticatedTopBar } from "@/components/layout/AuthenticatedTopBar";
import { Spinner } from "@/components/ui/Spinner";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
      <AuthGuard>
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center bg-background">
              <Spinner size="lg" className="text-primary" />
            </div>
          }
        >
          <AuthenticatedTopBar />
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {children}
          </div>
        </Suspense>
      </AuthGuard>
    </div>
  );
}

