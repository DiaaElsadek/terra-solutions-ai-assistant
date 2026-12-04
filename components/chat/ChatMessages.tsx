"use client";

import { useEffect, useRef } from "react";
import { TerraMark } from "@/components/branding/TerraMark";
import type { Message } from "@/types";
import type { ClinicPublicInfo } from "@/types/clinic-search";
import { MessageBubble } from "./MessageBubble";
import { TypingIndicator } from "./TypingIndicator";
import { SuggestedPrompts } from "./SuggestedPrompts";

/** Breathing room above the last response, matching the wrapper's `scroll-mt-4`. */
const LAST_RESPONSE_OFFSET = 16;

/** Respect the OS reduced-motion preference while keeping scroll transitions smooth by default. */
function getScrollBehavior(): ScrollBehavior {
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return "auto";
  }
  return "smooth";
}

interface ChatMessagesProps {
  conversationId?: string;
  messages: Message[];
  isGenerating: boolean;
  generatingConversationId?: string | null;
  userName?: string;
  selectedClinic?: ClinicPublicInfo;
  onSelectPrompt: (prompt: string) => void;
  onRetry: () => void;
}

/**
 * Scrollable conversation area with viewport-safe centering (`my-auto`),
 * smoothly scrolling to the top of the last assistant response when opening a
 * conversation, and smooth scroll-to-bottom updates during active generation.
 */
export function ChatMessages({
  conversationId,
  messages,
  isGenerating,
  generatingConversationId,
  userName,
  selectedClinic,
  onSelectPrompt,
  onRetry,
}: ChatMessagesProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastAssistantRef = useRef<HTMLDivElement>(null);
  const scrollAnimationFrameRef = useRef<number | null>(null);
  const prevConvIdRef = useRef<string | undefined>(undefined);
  const prevMessageCountRef = useRef(0);
  const prevGeneratingConvIdRef = useRef<string | null>(null);
  const wasGeneratingRef = useRef(false);

  let lastAssistantIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") {
      lastAssistantIdx = i;
      break;
    }
  }

  useEffect(() => {
    const isConversationSwitch = prevConvIdRef.current !== conversationId;
    const previousMessageCount = prevMessageCountRef.current;
    const previousGeneratingConvId = prevGeneratingConvIdRef.current;
    const wasGenerating = wasGeneratingRef.current;

    prevConvIdRef.current = conversationId;
    prevMessageCountRef.current = messages.length;
    prevGeneratingConvIdRef.current = generatingConversationId ?? null;
    wasGeneratingRef.current = isGenerating;

    const container = scrollRef.current;
    if (!container) return;

    const scrollBehavior = getScrollBehavior();

    if (isConversationSwitch) {
      const target = lastAssistantRef.current;
      let targetScrollTop = container.scrollHeight;

      if (target) {
        const containerTop = container.getBoundingClientRect().top;
        const targetTop =
          target.getBoundingClientRect().top - containerTop + container.scrollTop;
        targetScrollTop = Math.max(0, targetTop - LAST_RESPONSE_OFFSET);
      }

      // Start the smooth animation after the newly opened conversation has
      // been painted. A double frame guarantees a paint has happened first;
      // initiating it in the same frame makes browsers jump instantly.
      if (scrollAnimationFrameRef.current !== null) {
        cancelAnimationFrame(scrollAnimationFrameRef.current);
      }
      console.log(
        "[ChatScroll] schedule " +
          JSON.stringify({
            targetScrollTop,
            current: container.scrollTop,
            scrollHeight: container.scrollHeight,
            behavior: scrollBehavior,
          })
      );
      scrollAnimationFrameRef.current = requestAnimationFrame(() => {
        scrollAnimationFrameRef.current = requestAnimationFrame(() => {
          scrollAnimationFrameRef.current = null;
          if (!container.isConnected) return;
          console.log(
            "[ChatScroll] fire " +
              JSON.stringify({
                current: container.scrollTop,
                targetScrollTop,
                scrollHeight: container.scrollHeight,
                behavior: scrollBehavior,
              })
          );
          container.scrollTo({
            top: targetScrollTop,
            behavior: scrollBehavior,
          });
          console.log("[ChatScroll] after " + container.scrollTop);
        });
      });
      return;
    }

    const hasNewMessages = messages.length > previousMessageCount;
    const generationJustStarted = isGenerating && !wasGenerating;
    const generationJustFinished = wasGenerating && !isGenerating;
    const generationOwner = generationJustFinished
      ? previousGeneratingConvId
      : generatingConversationId ?? null;
    const generationBelongsToThisConversation =
      generationOwner !== null && generationOwner === conversationId;

    // Follow the live turn only when it belongs to the visible conversation.
    // A response finishing in a background conversation must not yank an
    // already-opened conversation away from its last-response anchor.
    if (
      hasNewMessages ||
      (generationJustStarted && generationBelongsToThisConversation) ||
      (generationJustFinished && generationBelongsToThisConversation)
    ) {
      if (scrollAnimationFrameRef.current !== null) {
        cancelAnimationFrame(scrollAnimationFrameRef.current);
        scrollAnimationFrameRef.current = null;
      }
      container.scrollTo({
        top: container.scrollHeight,
        behavior: scrollBehavior,
      });
    }
  }, [
    conversationId,
    messages.length,
    isGenerating,
    generatingConversationId,
  ]);

  if (messages.length === 0 && !isGenerating) {
    return (
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 flex flex-col">
        <div className="my-auto mx-auto w-full max-w-3xl flex flex-col items-center text-center terra-animate-in">
          <TerraMark size="lg" variant="tile" className="mb-3.5" />

          <span className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/8 px-3 py-0.5 text-[11px] font-medium text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            Terra Solutions Assistant ·{" "}
            {selectedClinic ? selectedClinic.name : "Internal Knowledge Hub"}
          </span>

          <h2
            dir="rtl"
            className="font-display text-xl sm:text-[26px] font-bold text-foreground tracking-tight leading-snug"
          >
            أهلًا بيك، اسأل عن أي خدمة أو جهاز أو سعر
          </h2>
          <p
            dir="rtl"
            className="mt-1.5 text-[13.5px] sm:text-sm text-terra-ink/90 max-w-xl leading-relaxed"
          >
            استرجاع فوري للأسعار الموثقة، العروض، مواصفات الأجهزة، وقواعد الحمل والرضاعة أثناء المكالمة.
          </p>
          <p className="mt-1 mb-6 text-xs text-foreground-muted/85 max-w-lg leading-relaxed">
            Ask naturally in Arabic or English — every answer traces back to Terra&apos;s verified sheets.
          </p>

          <SuggestedPrompts onSelect={onSelectPrompt} disabled={isGenerating} />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      style={{ overflowAnchor: "none" }}
      className="flex-1 overflow-y-auto px-3 py-5 sm:px-6 sm:py-6 space-y-6"
      role="log"
      aria-live="polite"
      aria-label="Conversation messages"
    >
      <div className="mx-auto max-w-3xl space-y-6 pb-2">
        {messages.map((msg, idx) => (
          <div
            key={msg.id}
            ref={idx === lastAssistantIdx ? lastAssistantRef : undefined}
            className="scroll-mt-4"
          >
            <MessageBubble
              message={msg}
              userName={userName}
              isLastAssistant={idx === lastAssistantIdx}
              onRetry={onRetry}
            />
          </div>
        ))}
        {isGenerating && <TypingIndicator />}
      </div>
    </div>
  );
}
