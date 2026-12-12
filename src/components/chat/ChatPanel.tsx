"use client";

import { useEffect, useRef, useState } from "react";
import { ActionCardList } from "@/components/actions/ActionCardList";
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
  isGenerating: boolean;
  selectedSubjectId: string;
  onSelectSubject: (subjectId: string) => void;
  onSendMessage: (text: string) => void;
  onClearConversation: () => void;
  onOpenTrace: (trace: UiTraceView) => void;
  onTriggerAction: (
    messageId: string,
    card: UiActionCardPayload,
    cardIndex: number
  ) => void;
  actionFeedbackByKey: Record<string, string>;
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
  isGenerating,
  selectedSubjectId,
  onSelectSubject,
  onSendMessage,
  onClearConversation,
  onOpenTrace,
  onTriggerAction,
  actionFeedbackByKey,
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [showCompactPrompts, setShowCompactPrompts] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const ignoreNextNewlineRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isGenerating]);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || isGenerating) {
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
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                Phase 4 UI Preview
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
                onClick={() => setShowCompactPrompts((prev) => !prev)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                {showCompactPrompts ? "Hide Prompts" : "6 Prompts"}
              </button>
              <button
                type="button"
                onClick={onClearConversation}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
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
              onSendMessage(promptText);
              setShowCompactPrompts(false);
            }}
            compact
          />
        </div>
      )}

      {/* Message List / Empty State */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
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
                The dashboard on the right displays{" "}
                <span className="font-medium text-slate-800">
                  {persona.progress.student.name}&apos;s
                </span>{" "}
                live MongoDB records. In Phase 4, chat replies run as local UI
                previews grounded in those records without calling OpenRouter or
                mutating the database. Live streaming connects in Phase 5.
              </p>
            </div>

            <StarterPrompts
              studentName={persona.progress.student.name}
              subjects={subjectOptions}
              selectedSubjectId={selectedSubjectId}
              onSelectSubject={onSelectSubject}
              onSelectPrompt={onSendMessage}
            />
          </div>
        ) : (
          messages.map((message) => {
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

            return (
              <article key={message.id} className="flex justify-start">
                <div className="w-full max-w-[95%] space-y-2.5 rounded-2xl rounded-bl-xs border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        Bhai
                      </span>
                      {message.isPreview && (
                        <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          UI Preview (Grounded Snapshot)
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
                      isPreview={message.isPreview}
                    />
                  )}

                  {message.handoffs && message.handoffs.length > 0 && (
                    <div className="space-y-2">
                      {message.handoffs.map((handoff) => (
                        <SpecialistHandoffBadge
                          key={handoff.handoffId}
                          handoff={handoff}
                          isPreview={message.isPreview}
                        />
                      ))}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                    {message.content}
                  </div>

                  {message.actionCards && message.actionCards.length > 0 && (
                    <ActionCardList
                      cards={message.actionCards}
                      onTriggerAction={(card, idx) =>
                        onTriggerAction(message.id, card, idx)
                      }
                      actionFeedbackByIndex={Object.fromEntries(
                        message.actionCards.map((_, idx) => [
                          idx,
                          actionFeedbackByKey[`${message.id}:${idx}`] ?? "",
                        ])
                      )}
                    />
                  )}
                </div>
              </article>
            );
          })
        )}

        {isGenerating && (
          <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
            <span
              className="h-2 w-2 rounded-full bg-indigo-600 animate-pulse"
              aria-hidden="true"
            />
            <span>Bhai is inspecting {persona.progress.student.name}&apos;s workspace snapshot...</span>
          </div>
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
          <button
            type="button"
            disabled={!draft.trim() || isGenerating}
            onClick={handleSubmit}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Send
          </button>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Enter to send · Shift+Enter for new line</span>
          <span>Phase 4 presentation mode · Live LLM & DB writes wire in Phase 5</span>
        </div>
      </footer>
    </section>
  );
}
