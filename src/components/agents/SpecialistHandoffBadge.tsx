"use client";

import type { SpecialistKey, UiSpecialistHandoff } from "@/lib/types/workspace";

interface SpecialistHandoffBadgeProps {
  handoff: UiSpecialistHandoff;
  isPreview?: boolean;
}

const SPECIALIST_META: Record<
  SpecialistKey,
  { role: string; accentClass: string; badgeClass: string }
> = {
  UZI: {
    role: "University & ATKT Rules",
    accentClass: "border-amber-200 bg-amber-50/70",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
  },
  KABIR: {
    role: "QBank, PYQ & VIVA IMPs",
    accentClass: "border-indigo-200 bg-indigo-50/60",
    badgeClass: "bg-indigo-100 text-indigo-900 border-indigo-300",
  },
  PLUTO: {
    role: "Study Notes Specialist",
    accentClass: "border-sky-200 bg-sky-50/60",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-300",
  },
  LILIC: {
    role: "Doubt & Concept Coach",
    accentClass: "border-teal-200 bg-teal-50/60",
    badgeClass: "bg-teal-100 text-teal-900 border-teal-300",
  },
};

export function SpecialistHandoffBadge({
  handoff,
  isPreview = false,
}: SpecialistHandoffBadgeProps) {
  const meta = SPECIALIST_META[handoff.specialist];

  return (
    <div
      className={`rounded-lg border px-3 py-2 text-xs ${meta.accentClass}`}
      aria-label={`Specialist handoff to ${handoff.specialistLabel}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
          >
            <span>Specialist: {handoff.specialistLabel}</span>
          </span>
          <span className="text-[11px] font-medium text-slate-600">
            {meta.role}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isPreview && (
            <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
              Phase 4 Preview
            </span>
          )}
          <span
            className={[
              "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
              handoff.status === "completed"
                ? "bg-emerald-100 text-emerald-800"
                : handoff.status === "error"
                  ? "bg-rose-100 text-rose-800"
                  : "bg-slate-200 text-slate-700",
            ].join(" ")}
          >
            {handoff.status}
          </span>
        </div>
      </div>

      <p className="mt-1.5 text-slate-700 leading-relaxed">{handoff.reason}</p>

      {handoff.summary && (
        <p className="mt-1 text-[11px] text-slate-600">{handoff.summary}</p>
      )}

      {handoff.verificationRequired && (
        <p className="mt-1.5 rounded border border-amber-200 bg-white/80 px-2 py-1 text-[11px] font-medium text-amber-900">
          {handoff.specialist === "UZI"
            ? "Verification required: University/ATKT regulations are not stored as an authoritative rule database yet. Confirm with your official university circular."
            : "Verification required: Subject context or stored study records for this check could not be fully confirmed. Verify the subject and details before relying on this summary."}
        </p>
      )}
    </div>
  );
}
