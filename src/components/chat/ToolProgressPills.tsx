"use client";

import type { UiToolStep } from "@/lib/types/workspace";

interface ToolProgressPillsProps {
  steps: UiToolStep[];
  isPreview?: boolean;
}

const KIND_LABELS: Record<UiToolStep["kind"], string> = {
  tool: "Tool",
  handoff: "Handoff",
  generation: "Synthesis",
};

export function ToolProgressPills({
  steps,
  isPreview = false,
}: ToolProgressPillsProps) {
  if (steps.length === 0) {
    return null;
  }

  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      aria-label="Agent execution steps"
    >
      {steps.map((step) => {
        const statusStyles =
          step.status === "completed"
            ? "border-slate-200 bg-slate-50 text-slate-700"
            : step.status === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-indigo-200 bg-indigo-50 text-indigo-800";

        const dotClass =
          step.status === "completed"
            ? "bg-emerald-500"
            : step.status === "error"
              ? "bg-rose-500"
              : "bg-indigo-500 animate-pulse";

        return (
          <span
            key={step.stepId}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusStyles}`}
            title={`${KIND_LABELS[step.kind]}: ${step.toolName}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {KIND_LABELS[step.kind]}
            </span>
            <span>{step.label}</span>
            {typeof step.latencyMs === "number" && (
              <span className="font-mono text-[10px] text-slate-500">
                {step.latencyMs}ms
              </span>
            )}
          </span>
        );
      })}
      {isPreview && (
        <span className="text-[10px] font-medium text-slate-400">
          (Phase 4 preview steps)
        </span>
      )}
    </div>
  );
}
