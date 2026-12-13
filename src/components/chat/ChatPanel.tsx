"use client";

import { useEffect, useRef, useState } from "react";
import {
  ActionCardList,
  type ActionFeedbackState,
} from "@/components/actions/ActionCardList";
import { SpecialistHandoffBadge } from "@/components/agents/SpecialistHandoffBadge";
import { StarterPrompts } from "@/components/chat/StarterPrompts";
import { ToolProgressPills } from "@/components/chat/ToolProgressPills";
import type {
  StudentSnapshotBundle,
  UiActionCardPayload,
  UiChatMessage,
  UiTraceView,
} from "@/lib/types/workspace";

interface ChatPanelProps {
  persona: StudentSnapshotBundle;
  messages: UiChatMessage[];
  isStreaming: boolean;
  selectedSubjectId: string;
  onSelectSubject: (subjectId: string) => void;
  onSendMessage: (text: string) => void;
  onCancelStream: () => void;
  onRetryPrompt?: (promptText: string) => void;
  onClearConversation: () => void;
  onOpenTrace: (trace: UiTraceView) => void;
  onTriggerAction: (
    messageId: string,
    card: UiActionCardPayload,
    cardIndex: number
  ) => void;
  actionFeedbackByKey: Record<string, ActionFeedbackState | undefined>;
  pendingActionKey: string | null;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function ChatPanel({
  persona,
  messages,
  isStreaming,
  selectedSubjectId,
  onSelectSubject,
  onSendMessage,
  onCancelStream,
  onRetryPrompt,
  onClearConversation,
  onOpenTrace,
  onTriggerAction,
  actionFeedbackByKey,
  pendingActionKey,
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [showCompactPrompts, setShowCompactPrompts] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const ignoreNextNewlineRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isStreaming]);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || isStreaming) {
      return;
    }
    ignoreNextNewlineRef.current = true;
    onSendMessage(trimmed);
    setDraft("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
    }
    setShowCompactPrompts(false);
    setTimeout(() => {
      if (
        ignoreNextNewlineRef.current &&
        textareaRef.current &&
        textareaRef.current.value === "\n"
      ) {
        textareaRef.current.value = "";
      }
      ignoreNextNewlineRef.current = false;
    }, 50);
  };

  const handleDraftChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = event.target.value;
    if (ignoreNextNewlineRef.current && nextValue === "\n") {
      event.target.value = "";
      ignoreNextNewlineRef.current = false;
      setDraft("");
      return;
    }
    ignoreNextNewlineRef.current = false;
    setDraft(nextValue);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleKeyUp = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      ignoreNextNewlineRef.current &&
      event.currentTarget.value === "\n"
    ) {
      event.currentTarget.value = "";
      setDraft("");
    }
  };

  const subjectOptions = persona.progress.subjects.map((subj) => ({
    subjectId: subj.subjectId,
    subjectName: subj.subjectName,
    subjectCode: subj.subjectCode,
    examType: subj.examType,
  }));

  return (
    <section
      aria-label="Bhai chat workspace"
      className="flex h-full min-h-[580px] flex-col rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      {/* Chat Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
            BH
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Bhai — Study Orchestrator
              </h2>
              <span
                className={[
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                  isStreaming
                    ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800",
                ].join(" ")}
              >
                {isStreaming ? "Streaming..." : "API Connected"}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Active student:{" "}
              <span className="font-medium text-slate-700">
                {persona.progress.student.name}
              </span>{" "}
              (Sem {persona.progress.student.semester} ·{" "}
              {persona.progress.student.course})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <>
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => setShowCompactPrompts((prev) => !prev)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                {showCompactPrompts ? "Hide Prompts" : "6 Prompts"}
              </button>
              <button
                type="button"
                disabled={isStreaming}
                onClick={onClearConversation}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                Reset Chat
              </button>
            </>
          )}
        </div>
      </header>

      {/* Collapsible prompt strip when conversation is active */}
      {messages.length > 0 && showCompactPrompts && (
        <div className="border-b border-slate-200 bg-slate-50/80 px-4 py-3">
          <StarterPrompts
            studentName={persona.progress.student.name}
            subjects={subjectOptions}
            selectedSubjectId={selectedSubjectId}
            onSelectSubject={onSelectSubject}
            onSelectPrompt={(promptText) => {
              if (!isStreaming) {
                onSendMessage(promptText);
                setShowCompactPrompts(false);
              }
            }}
            compact
          />
        </div>
      )}

      {/* Message List / Empty State */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-between gap-6 py-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Grounded Academic Workspace
              </p>
              <h3 className="mt-1 text-base font-semibold text-slate-900">
                Ask Bhai about your progress, weak modules, notes, or ATKT plan
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Messages stream from{" "}
                <code className="font-mono text-[11px]">POST /api/bhai</code>{" "}
                using{" "}
                <span className="font-medium text-slate-800">
                  {persona.progress.student.name}&apos;s
                </span>{" "}
                server-verified MongoDB records, tool calls, specialist
                handoffs, and persisted trace telemetry.
              </p>
            </div>

            <StarterPrompts
              studentName={persona.progress.student.name}
              subjects={subjectOptions}
              selectedSubjectId={selectedSubjectId}
              onSelectSubject={onSelectSubject}
              onSelectPrompt={(promptText) => {
                if (!isStreaming) {
                  onSendMessage(promptText);
                }
              }}
            />
          </div>
        ) : (
          messages.map((message, messageIdx) => {
            if (message.role === "user") {
              return (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-xs bg-indigo-600 px-4 py-2.5 text-sm text-white shadow-2xs">
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {message.content}
                    </p>
                    <p className="mt-1 text-right text-[10px] text-indigo-100">
                      {formatMessageTime(message.timestampIso)}
                    </p>
                  </div>
                </div>
              );
            }

            const previousUserMessage =
              messageIdx > 0 && messages[messageIdx - 1]?.role === "user"
                ? messages[messageIdx - 1].content
                : undefined;

            const canRetrySafely = Boolean(
              onRetryPrompt &&
                previousUserMessage &&
                message.errorMessage &&
                !isStreaming &&
                (message.errorCode === "MODEL_NOT_CONFIGURED" ||
                  message.errorCode === "CONFIGURATION_ERROR" ||
                  message.errorCode === "NETWORK_ERROR" ||
                  (!message.toolSteps?.length && !message.content))
            );

            let pendingCardIndex: number | null = null;
            if (pendingActionKey?.startsWith(`${message.id}:`)) {
              const rawIndex = Number(pendingActionKey.split(":")[1]);
              if (Number.isInteger(rawIndex)) {
                pendingCardIndex = rawIndex;
              }
            }

            return (
              <article key={message.id} className="flex justify-start">
                <div className="w-full max-w-[95%] space-y-2.5 rounded-2xl rounded-bl-xs border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        Bhai
                      </span>
                      {message.isStreaming && (
                        <span className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800">
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-indigo-600 animate-pulse"
                            aria-hidden="true"
                          />
                          Streaming
                        </span>
                      )}
                      {message.modelStatus?.fallbackTriggered && (
                        <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                          Fallback: {message.modelStatus.modelId}
                        </span>
                      )}
                      <span className="text-[10px] text-slate-500">
                        {formatMessageTime(message.timestampIso)}
                      </span>
                    </div>

                    {message.trace && (
                      <button
                        type="button"
                        onClick={() => onOpenTrace(message.trace!)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                      >
                        <span>View Trace</span>
                      </button>
                    )}
                  </div>

                  {message.toolSteps && message.toolSteps.length > 0 && (
                    <ToolProgressPills
                      steps={message.toolSteps}
                      isPreview={false}
                    />
                  )}

                  {message.handoffs && message.handoffs.length > 0 && (
                    <div className="space-y-2">
                      {message.handoffs.map((handoff) => (
                        <SpecialistHandoffBadge
                          key={handoff.handoffId}
                          handoff={handoff}
                          isPreview={false}
                        />
                      ))}
                    </div>
                  )}

                  {message.content && (
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                      {message.content}
                    </div>
                  )}

                  {message.errorMessage && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold">
                            {message.errorCode === "MODEL_NOT_CONFIGURED" ||
                            message.errorCode === "CONFIGURATION_ERROR"
                              ? "Model Provider Not Configured:"
                              : "Request Error:"}
                          </span>{" "}
                          {message.errorMessage}
                        </div>
                        {canRetrySafely && previousUserMessage && (
                          <button
                            type="button"
                            onClick={() => onRetryPrompt?.(previousUserMessage)}
                            className="rounded border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-800 hover:bg-rose-100"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {message.actionCards && message.actionCards.length > 0 && (
                    <ActionCardList
                      cards={message.actionCards}
                      pendingIndex={pendingCardIndex}
                      onTriggerAction={(card, idx) =>
                        onTriggerAction(message.id, card, idx)
                      }
                      actionFeedbackByIndex={Object.fromEntries(
                        message.actionCards.map((_, idx) => [
                          idx,
                          actionFeedbackByKey[`${message.id}:${idx}`],
                        ])
                      )}
                    />
                  )}
                </div>
              </article>
            );
          })
        )}

        <div ref={bottomRef} />
      </div>

      {/* Chat Composer */}
      <footer className="border-t border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="bhai-chat-input" className="sr-only">
              Ask Bhai a question
            </label>
            <textarea
              ref={textareaRef}
              id="bhai-chat-input"
              rows={2}
              value={draft}
              onChange={handleDraftChange}
              onKeyDown={handleKeyDown}
              onKeyUp={handleKeyUp}
              placeholder={`Ask Bhai about ${persona.progress.student.name}'s subjects, weak topics, notes, or ATKT plan...`}
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
          </div>
          {isStreaming ? (
            <button
              type="button"
              onClick={onCancelStream}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-rose-300 bg-rose-50 px-4 text-sm font-medium text-rose-800 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              disabled={!draft.trim()}
              onClick={handleSubmit}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              Send
            </button>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Enter to send · Shift+Enter for new line</span>
          <span>Live POST /api/bhai · Student ID verified server-side</span>
        </div>
      </footer>
    </section>
  );
}
