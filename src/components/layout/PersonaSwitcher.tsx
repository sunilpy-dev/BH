"use client";

import type { StudentSnapshotBundle } from "@/lib/types/workspace";

interface PersonaSwitcherProps {
  personas: StudentSnapshotBundle[];
  activeStudentId: string;
  onSelectPersona: (studentId: string) => void;
}

function getPersonaBadge(persona: StudentSnapshotBundle): {
  tag: string;
  toneClass: string;
} {
  const nearestExam = persona.studyPlan.upcomingExams[0];
  const hasAtkt = persona.studyPlan.upcomingExams.some(
    (exam) => exam.examType === "ATKT"
  );
  if (hasAtkt && nearestExam) {
    return {
      tag: `ATKT · ${nearestExam.daysRemaining}d`,
      toneClass: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (persona.studyPlan.overdueTasks.length > 0) {
    return {
      tag: `${persona.studyPlan.overdueTasks.length} overdue`,
      toneClass: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  return {
    tag: `${persona.progress.student.currentStreak}d streak`,
    toneClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
}

export function PersonaSwitcher({
  personas,
  activeStudentId,
  onSelectPersona,
}: PersonaSwitcherProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Demo student persona switcher"
    >
      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mr-1">
        Demo Persona
      </span>
      {personas.map((persona) => {
        const isActive = persona.studentId === activeStudentId;
        const badge = getPersonaBadge(persona);

        return (
          <button
            key={persona.studentId}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectPersona(persona.studentId)}
            className={[
              "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600",
              isActive
                ? "border-indigo-600 bg-indigo-50/80 text-indigo-950 shadow-xs"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
            ].join(" ")}
          >
            <span className="font-semibold">{persona.progress.student.name}</span>
            <span className="text-[11px] text-slate-500">
              Sem {persona.progress.student.semester}
            </span>
            <span
              className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${badge.toneClass}`}
            >
              {badge.tag}
            </span>
          </button>
        );
      })}
    </div>
  );
}
