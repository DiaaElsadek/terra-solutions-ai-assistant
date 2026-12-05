import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { KnowledgeSearchWorkspace } from "@/components/search/KnowledgeSearchWorkspace";
import { Spinner } from "@/components/ui/Spinner";

// This workspace is gated by client-side auth state and cannot render a
// meaningful instant shell, so opt it out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = {
  title: "Knowledge Search",
  description:
    "AI-powered semantic FAQ search grounded exclusively in the selected clinic's verified knowledge base.",
};

export default function SearchPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center bg-background">
            <Spinner size="lg" className="text-primary" />
          </div>
        }
      >
        <KnowledgeSearchWorkspace />
      </Suspense>
    </AuthGuard>
  );
}
