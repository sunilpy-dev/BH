"use client";

import type { UiActionCardPayload } from "@/lib/types/workspace";

export interface ActionFeedbackState {
  status: "success" | "info" | "error";
  text: string;
}

interface ActionCardListProps {
  cards: UiActionCardPayload[];
  onTriggerAction: (card: UiActionCardPayload, index: number) => void;
  actionFeedbackByIndex?: Record<number, ActionFeedbackState | undefined>;
  pendingIndex?: number | null;
}

function getFeedbackClass(status: ActionFeedbackState["status"]): string {
  switch (status) {
    case "success":
      return "text-emerald-900 bg-emerald-50 border-emerald-200";
    case "error":
      return "text-rose-900 bg-rose-50 border-rose-200";
    case "info":
      return "text-amber-900 bg-amber-50 border-amber-200";
  }
}

export function ActionCardList({
  cards,
  onTriggerAction,
  actionFeedbackByIndex = {},
  pendingIndex = null,
}: ActionCardListProps) {
  if (cards.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2" aria-label="Recommended action cards">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        Action Cards
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {cards.map((card, index) => {
          const feedback = actionFeedbackByIndex[index];
          const isPending = pendingIndex === index;

          if (card.actionType === "SCHEDULE_REVISION") {
            const isPersisted = card.mutated === true;
            const title = isPersisted ? card.task.title : card.title;
            const description = isPersisted
              ? card.task.description
              : card.description;
            const subjectName = isPersisted
              ? card.task.subjectName
              : card.subjectName;
            const duration = isPersisted
              ? card.task.durationMinutes
              : card.durationMinutes;
            const priority = isPersisted ? card.task.priority : card.priority;
            const dateLabel = isPersisted
              ? card.task.scheduledDate.slice(0, 10)
              : card.scheduledDateLabel;

            return (
              <div
                key={`action-${card.actionType}-${index}`}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                      Schedule Revision
                    </span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {priority} · {duration} min
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-xs font-semibold text-slate-900">
                    {title}
                  </h4>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    {description}
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {subjectName} · {dateLabel}
                  </p>
                </div>

                <div className="mt-3">
                  <button
                    type="button"
                    disabled={isPending || isPersisted}
                    onClick={() => onTriggerAction(card, index)}
                    className="w-full rounded-md border border-indigo-600 bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    {isPersisted
                      ? "Saved to My Plan"
                      : isPending
                        ? "Saving to MongoDB..."
                        : "Schedule Revision"}
                  </button>
                  {isPersisted && !feedback && (
                    <p className="mt-1.5 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-900">
                      {card.message}
                    </p>
                  )}
                  {feedback && (
                    <p
                      className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${getFeedbackClass(feedback.status)}`}
                    >
                      {feedback.text}
                    </p>
                  )}
                </div>
              </div>
            );
          }

          if (card.actionType === "OPEN_PLUTO_NOTE") {
            return (
              <div
                key={`action-${card.actionType}-${card.card.artifactId}-${index}`}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-800">
                      Pluto Note
                    </span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {card.card.subjectName}
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-xs font-semibold text-slate-900">
                    {card.card.title}
                  </h4>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    {card.card.description}
                  </p>
                </div>

                <div className="mt-3">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onTriggerAction(card, index)}
                    className="w-full rounded-md border border-sky-600 bg-white px-2.5 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  >
                    {isPending ? "Verifying ownership..." : card.card.label}
                  </button>
                  {feedback && (
                    <p
                      className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${getFeedbackClass(feedback.status)}`}
                    >
                      {feedback.text}
                    </p>
                  )}
                </div>
              </div>
            );
          }

          if (card.actionType === "OPEN_KABIR_PACK") {
            return (
              <div
                key={`action-${card.actionType}-${card.card.artifactId}-${index}`}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-800">
                      Kabir · {card.card.artifactType}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {card.card.subjectName}
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-xs font-semibold text-slate-900">
                    {card.card.title}
                  </h4>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    {card.card.description}
                  </p>
                </div>

                <div className="mt-3">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onTriggerAction(card, index)}
                    className="w-full rounded-md border border-indigo-600 bg-white px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    {isPending ? "Verifying ownership..." : card.card.label}
                  </button>
                  {feedback && (
                    <p
                      className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${getFeedbackClass(feedback.status)}`}
                    >
                      {feedback.text}
                    </p>
                  )}
                </div>
              </div>
            );
          }

          if (card.actionType === "START_QUIZ") {
            return (
              <div
                key={`action-${card.actionType}-${index}`}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                      Practice Quiz Recommendation
                    </span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {card.card.subjectName}
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-xs font-semibold text-slate-900">
                    {card.card.topicName ??
                      card.card.moduleName ??
                      card.card.subjectName}
                  </h4>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    {card.card.linkedQBankTitle
                      ? `Linked QBank: ${card.card.linkedQBankTitle}.`
                      : card.card.note}
                  </p>
                </div>

                <div className="mt-3">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onTriggerAction(card, index)}
                    className="w-full rounded-md border border-emerald-600 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                  >
                    {isPending ? "Validating recommendation..." : card.card.label}
                  </button>
                  {feedback && (
                    <p
                      className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${getFeedbackClass(feedback.status)}`}
                    >
                      {feedback.text}
                    </p>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={`action-${card.actionType}-${index}`}
              className="flex flex-col justify-between rounded-lg border border-amber-200 bg-amber-50/40 p-3 shadow-2xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900">
                    Ask Uzi · University Rules
                  </span>
                  <span className="text-[10px] font-medium text-slate-600">
                    {card.handoffRequest.subjectName ?? "General Rules"}
                  </span>
                </div>
                <h4 className="mt-1.5 text-xs font-semibold text-slate-900">
                  {card.handoffRequest.question}
                </h4>
                <p className="mt-1 text-[11px] text-slate-600">
                  {card.handoffRequest.university} · Sem{" "}
                  {card.handoffRequest.semester} ({card.handoffRequest.status})
                </p>
                <p className="mt-1 text-[11px] text-amber-800">
                  Prepares a structured handoff request only — university
                  circulars and ATKT rules are not verified automatically.
                </p>
              </div>

              <div className="mt-3">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => onTriggerAction(card, index)}
                  className="w-full rounded-md border border-amber-600 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
                >
                  {isPending
                    ? "Preparing Uzi handoff request..."
                    : "Prepare Uzi Handoff Request"}
                </button>
                {feedback && (
                  <p
                    className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${getFeedbackClass(feedback.status)}`}
                  >
                    {feedback.text}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
