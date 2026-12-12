"use client";

import { useEffect } from "react";
import type { ArtifactRecord } from "@/lib/types/workspace";

interface ArtifactModalProps {
  artifact: ArtifactRecord | null;
  onClose: () => void;
}

function renderArtifactContent(content: string | Record<string, unknown>) {
  if (typeof content === "string") {
    return (
      <pre className="whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-800">
        {content}
      </pre>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      {Object.entries(content).map(([key, value]) => (
        <div key={key} className="border-b border-slate-200/80 pb-2 last:border-b-0 last:pb-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {key.replace(/([A-Z])/g, " $1").trim()}
          </div>
          {Array.isArray(value) ? (
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-800">
              {value.map((entry, idx) => (
                <li key={idx}>
                  {typeof entry === "string"
                    ? entry
                    : JSON.stringify(entry, null, 2)}
                </li>
              ))}
            </ul>
          ) : typeof value === "object" && value !== null ? (
            <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] text-slate-700">
              {JSON.stringify(value, null, 2)}
            </pre>
          ) : (
            <p className="mt-0.5 text-xs text-slate-800">{String(value)}</p>
          )}
        </div>
      ))}
    </div>
  );
}

export function ArtifactModal({ artifact, onClose }: ArtifactModalProps) {
  useEffect(() => {
    if (!artifact) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [artifact, onClose]);

  if (!artifact) {
    return null;
  }

  const createdLabel = (() => {
    const parsed = new Date(artifact.createdAt);
    return Number.isNaN(parsed.getTime())
      ? artifact.createdAt
      : new Intl.DateTimeFormat("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        }).format(parsed);
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="artifact-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-800">
                {artifact.agentType}
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                {artifact.artifactType}
              </span>
              <span className="text-xs text-slate-500">
                {artifact.subjectName}
                {artifact.module ? ` · ${artifact.module}` : ""}
              </span>
            </div>
            <h3
              id="artifact-modal-title"
              className="mt-1.5 text-base font-semibold text-slate-900"
            >
              {artifact.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Saved on {createdLabel} · ID: {artifact.artifactId}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved artifact"
            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Close
          </button>
        </div>

        <div className="mt-3 space-y-3">
          <p className="text-xs leading-relaxed text-slate-700">
            {artifact.description}
          </p>
          <div>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Saved Content (MongoDB Artifact)
            </h4>
            {renderArtifactContent(artifact.content)}
          </div>
        </div>
      </div>
    </div>
  );
}
