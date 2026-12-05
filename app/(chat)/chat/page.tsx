import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import { Spinner } from "@/components/ui/Spinner";

// This workspace is gated by client-side auth state and cannot render a
// meaningful instant shell, so opt it out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = {
  title: "Assistant Workspace",
  description: "Call center and customer support knowledge workspace for Terra Solutions.",
};

export default function ChatPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="flex h-screen items-center justify-center bg-background">
            <Spinner size="lg" className="text-primary" />
          </div>
        }
      >
        <ChatWorkspace />
      </Suspense>
    </AuthGuard>
  );
}

