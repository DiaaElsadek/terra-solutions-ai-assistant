"use client";

import { useEffect, useRef } from "react";
import { TerraMark } from "@/components/branding/TerraMark";
import type { Message } from "@/types";
import type { ClinicPublicInfo } from "@/types/clinic-search";
import { MessageBubble } from "./MessageBubble";
import { TypingIndicator } from "./TypingIndicator";
import { SuggestedPrompts } from "./SuggestedPrompts";

/** Breathing room above the anchored message, matching the wrapper's `scroll-mt-4`. */
const ANCHOR_OFFSET = 16;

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
 * Scrollable conversation area with viewport-safe centering (`my-auto`).
 * Opening a conversation smoothly anchors the viewport at the top of its last
 * question, while a newly started response anchors at its own beginning and is
 * not followed to the bottom as it streams.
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
  const lastUserRef = useRef<HTMLDivElement>(null);
  const lastAssistantRef = useRef<HTMLDivElement>(null);
  const prevConvIdRef = useRef<string | undefined>(undefined);
  const prevMessageCountRef = useRef(0);
  const wasGeneratingRef = useRef(false);

  let lastUserIdx = -1;
  let lastAssistantIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (lastUserIdx === -1 && messages[i].role === "user") {
      lastUserIdx = i;
    }
    if (lastAssistantIdx === -1 && messages[i].role === "assistant") {
      lastAssistantIdx = i;
    }
    if (lastUserIdx !== -1 && lastAssistantIdx !== -1) break;
  }

  const lastMessageRole = messages[messages.length - 1]?.role;

  useEffect(() => {
    const isConversationSwitch = prevConvIdRef.current !== conversationId;
    const previousMessageCount = prevMessageCountRef.current;
    const wasGenerating = wasGeneratingRef.current;

    prevConvIdRef.current = conversationId;
    prevMessageCountRef.current = messages.length;
    wasGeneratingRef.current = isGenerating;

    const container = scrollRef.current;
    if (!container) return;

    const scrollBehavior = getScrollBehavior();

    const scrollToTopOf = (element: HTMLElement | null) => {
      if (!element) {
        container.scrollTo({ top: 0, behavior: scrollBehavior });
        return;
      }

      const containerTop = container.getBoundingClientRect().top;
      const targetTop =
        element.getBoundingClientRect().top - containerTop + container.scrollTop;

      container.scrollTo({
        top: Math.max(0, targetTop - ANCHOR_OFFSET),
        behavior: scrollBehavior,
      });
    };

    // Opening a conversation anchors the viewport at its last question.
    if (isConversationSwitch) {
      scrollToTopOf(lastUserRef.current);
      return;
    }

    const hasNewMessages = messages.length > previousMessageCount;
    const generationJustStarted = isGenerating && !wasGenerating;
    const generationBelongsToThisConversation =
      generatingConversationId !== null &&
      generatingConversationId === conversationId;

    if (
      hasNewMessages ||
      (generationJustStarted && generationBelongsToThisConversation)
    ) {
      if (lastMessageRole === "assistant") {
        // A response just started: keep its beginning in view and let the rest
        // stream below without chasing the bottom.
        scrollToTopOf(lastAssistantRef.current);
      } else {
        // A new question was sent: keep it and the typing indicator visible.
        container.scrollTo({
          top: container.scrollHeight,
          behavior: scrollBehavior,
        });
      }
    }

    // Deliberately no scroll when generation finishes: a completed response
    // must not pull the viewport away from the point where it started.
  }, [
    conversationId,
    messages.length,
    lastMessageRole,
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
            ref={
              idx === lastUserIdx
                ? lastUserRef
                : idx === lastAssistantIdx
                  ? lastAssistantRef
                  : undefined
            }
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
