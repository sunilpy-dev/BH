"use client";

import { useEffect } from "react";
import type { UiTraceView } from "@/lib/types/workspace";

interface TraceDrawerProps {
  trace: UiTraceView | null;
  onClose: () => void;
}

export function TraceDrawer({ trace, onClose }: TraceDrawerProps) {
  useEffect(() => {
    if (!trace) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [trace, onClose]);

  if (!trace) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trace-drawer-title"
      onClick={onClose}
    >
      <aside
        className="h-full w-full max-w-md overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="trace-drawer-title"
                className="text-sm font-semibold text-slate-900"
              >
                Developer Agent Trace
              </h3>
              {trace.isPreviewPlaceholder ? (
                <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  Preview
                </span>
              ) : trace.persisted ? (
                <span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                  Persisted (agent_traces)
                </span>
              ) : (
                <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                  In-memory only
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              {trace.traceId}
            </p>
            <p className="text-[11px] text-slate-500">
              Student: <span className="font-mono">{trace.studentId}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close developer trace drawer"
            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Close
          </button>
        </div>

        {trace.isPreviewPlaceholder && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {trace.previewNote ??
              "Preview trace only: no live model or database trace was recorded."}
          </div>
        )}

        {trace.status === "error" && trace.errorSummary && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
            <span className="font-semibold">Turn Error:</span>{" "}
            {trace.errorSummary}
          </div>
        )}

        <div className="mt-4 space-y-4 text-xs">
          {/* Core Metrics */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Total Latency
              </div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900">
                {trace.totalLatencyMs !== null
                  ? `${trace.totalLatencyMs} ms`
                  : "Unavailable"}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Fallback Triggered
              </div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {trace.fallbackTriggered === null
                  ? "Unavailable"
                  : trace.fallbackTriggered
                    ? "Yes"
                    : "No"}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Token Usage
              </div>
              <div className="mt-0.5 font-mono text-slate-900">
                {trace.tokenUsage &&
                typeof trace.tokenUsage.totalTokens === "number"
                  ? `${trace.tokenUsage.totalTokens} total (${trace.tokenUsage.inputTokens ?? 0} in / ${trace.tokenUsage.outputTokens ?? 0} out${typeof trace.tokenUsage.reasoningTokens === "number" ? ` / ${trace.tokenUsage.reasoningTokens} reason` : ""})`
                  : "Unavailable"}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Estimated Cost (USD)
              </div>
              <div className="mt-0.5 font-mono text-slate-900">
                {trace.costStatus === "UNAVAILABLE" ||
                typeof trace.estimatedCostUsd !== "number"
                  ? "Unavailable"
                  : `$${trace.estimatedCostUsd.toFixed(6)}`}
              </div>
            </div>
          </div>

          {/* Model Info */}
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Model Execution
            </div>
            <div className="mt-1 space-y-1 text-[11px] text-slate-700">
              <div>
                Primary Model:{" "}
                <span className="font-mono font-medium">
                  {trace.primaryModel ?? "Unavailable"}
                </span>
              </div>
              <div>
                Successful Model:{" "}
                <span className="font-mono font-medium">
                  {trace.successfulModel ?? "Unavailable"}
                </span>
              </div>
              {trace.fallbackTriggered === true &&
                (trace.primaryErrorCategory ||
                  trace.primaryErrorSummary ||
                  typeof trace.primaryLatencyMs === "number") && (
                  <div className="mt-2 rounded-md border border-amber-200 bg-amber-50/70 p-2 text-[11px] text-amber-950 space-y-0.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                      Primary Failure Diagnostics
                    </div>
                    {trace.primaryErrorCategory && (
                      <div>
                        Primary Failure Category:{" "}
                        <span className="font-mono font-semibold">
                          {trace.primaryErrorCategory}
                        </span>
                      </div>
                    )}
                    {trace.primaryErrorSummary && (
                      <div>
                        Primary Failure Summary:{" "}
                        <span className="font-mono font-medium break-words">
                          {trace.primaryErrorSummary}
                        </span>
                      </div>
                    )}
                    {typeof trace.primaryLatencyMs === "number" && (
                      <div>
                        Primary Attempt Latency:{" "}
                        <span className="font-mono font-medium">
                          {trace.primaryLatencyMs} ms
                        </span>
                      </div>
                    )}
                  </div>
                )}
              {trace.providerRequestId && (
                <div>
                  Provider Request ID:{" "}
                  <span className="font-mono font-medium break-all">
                    {trace.providerRequestId}
                  </span>
                </div>
              )}
              {trace.userIntent && (
                <div>
                  User Intent:{" "}
                  <span className="font-mono font-medium break-words">
                    {trace.userIntent}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Tools Called */}
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Tools Called ({trace.toolsCalled.length})
            </h4>
            {trace.toolsCalled.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-500">
                No backend tool calls recorded on this turn.
              </p>
            ) : (
              <div className="mt-1.5 space-y-2">
                {trace.toolsCalled.map((tool, index) => (
                  <div
                    key={`${tool.toolName}-${index}`}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-900">
                        {tool.toolName}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {typeof tool.latencyMs === "number" && (
                          <span className="font-mono text-[10px] text-slate-500">
                            {tool.latencyMs}ms
                          </span>
                        )}
                        <span
                          className={[
                            "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                            tool.status === "success"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800",
                          ].join(" ")}
                        >
                          {tool.status}
                        </span>
                      </div>
                    </div>
                    {tool.argsSummary && (
                      <pre className="mt-1.5 overflow-x-auto rounded border border-slate-200 bg-white p-2 font-mono text-[10px] text-slate-700">
                        {JSON.stringify(tool.argsSummary, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Specialist Handoffs */}
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Specialist Handoffs ({trace.specialistHandoffs?.length ?? 0})
            </h4>
            {!trace.specialistHandoffs ||
            trace.specialistHandoffs.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-500">
                No specialist handoffs triggered on this turn.
              </p>
            ) : (
              <div className="mt-1.5 space-y-2">
                {trace.specialistHandoffs.map((handoff, idx) => (
                  <div
                    key={`${handoff.specialist}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {handoff.specialist}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {typeof handoff.latencyMs === "number" && (
                          <span className="font-mono text-[10px] text-slate-500">
                            {handoff.latencyMs}ms
                          </span>
                        )}
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                          {handoff.status}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-700">
                      {handoff.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
