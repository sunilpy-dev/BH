"use client";

import type {
  ArtifactRecord,
  StudentSnapshotBundle,
} from "@/lib/types/workspace";

interface StudentSnapshotPanelProps {
  persona: StudentSnapshotBundle;
  onOpenArtifact: (artifact: ArtifactRecord) => void;
  verifyingArtifactId?: string | null;
  artifactActionError?: string | null;
}

const MATERIAL_LABELS: Record<string, string> = {
  BH_NOTES: "BH Notes",
  PYQ: "PYQs",
  VIVA_IMP: "VIVA IMP",
  QBANK: "QBank",
};

const WEAKNESS_BADGE: Record<string, string> = {
  CRITICAL: "bg-rose-100 text-rose-800 border-rose-200",
  HIGH: "bg-amber-100 text-amber-800 border-amber-200",
  MEDIUM: "bg-yellow-50 text-yellow-800 border-yellow-200",
  LOW: "bg-emerald-50 text-emerald-800 border-emerald-200",
  UNATTEMPTED: "bg-slate-100 text-slate-700 border-slate-200",
};

export function StudentSnapshotPanel({
  persona,
  onOpenArtifact,
  verifyingArtifactId = null,
  artifactActionError = null,
}: StudentSnapshotPanelProps) {
  const { progress, weakTopics, artifacts, studyPlan } = persona;
  const nearestExam = studyPlan.upcomingExams[0];
  const atktExams = studyPlan.upcomingExams.filter(
    (exam) => exam.examType === "ATKT"
  );

  return (
    <div className="space-y-4">
      {/* 1. Academic Overview */}
      <section
        aria-label="Student academic overview"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {progress.student.name}
              </h2>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                {progress.student.personaLabel}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Semester {progress.student.semester} · {progress.student.course}
            </p>
            <p className="text-[11px] text-slate-500">
              {progress.student.university}
            </p>
          </div>

          <div className="text-right">
            <div className="text-xs font-semibold text-slate-900">
              {progress.overallSummary.trackingStatus === "UNTRACKED" ||
              progress.overallSummary.totalMaterialRecords === 0
                ? "Untracked"
                : `${progress.overallSummary.averageCompletionPercentage}% overall`}
            </div>
            <div className="text-[11px] text-slate-500">
              {progress.student.currentStreak}d study streak
            </div>
          </div>
        </div>

        {/* Study Target vs Actual Reading Hours (explicitly honest) */}
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Daily Study Target
            </div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {progress.readingHoursVsTarget.dailyTargetHours} hrs/day
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Logged Reading Hours
            </div>
            <div className="mt-0.5 font-medium text-slate-700">
              {progress.readingHoursVsTarget.actualReadingHours === null
                ? "Unavailable (not tracked)"
                : `${progress.readingHoursVsTarget.actualReadingHours} hrs`}
            </div>
          </div>
        </div>

        {/* Material Type Breakdown */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {progress.byMaterialType.map((mat) => {
            const isUntracked =
              mat.trackingStatus === "UNTRACKED" || mat.recordCount === 0;
            return (
              <div
                key={mat.materialType}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {MATERIAL_LABELS[mat.materialType] ?? mat.materialType}
                </div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">
                  {isUntracked ? "Untracked" : `${mat.completionPercentage}%`}
                </div>
                <div className="text-[10px] text-slate-500">
                  {isUntracked
                    ? "No progress records"
                    : `${mat.completed}/${mat.total} ${mat.unit} · ${mat.remaining} left`}
                </div>
              </div>
            );
          })}
        </div>

        {/* Upcoming Exam / ATKT Alert */}
        {nearestExam && (
          <div
            className={[
              "mt-3 rounded-lg border px-3 py-2 text-xs",
              atktExams.length > 0
                ? "border-amber-200 bg-amber-50/80 text-amber-950"
                : "border-indigo-200 bg-indigo-50/60 text-indigo-950",
            ].join(" ")}
          >
            <span className="font-semibold">
              {nearestExam.examType} Alert:
            </span>{" "}
            {nearestExam.examName} ({nearestExam.subjectName}) in{" "}
            <span className="font-semibold">
              {nearestExam.daysRemaining} day
              {nearestExam.daysRemaining === 1 ? "" : "s"}
            </span>
          </div>
        )}
      </section>

      {/* 2. Subject Progress */}
      <section
        aria-label="Subject progress"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Subject Progress
          </h3>
          <span className="text-[11px] text-slate-500">
            {progress.subjects.length} enrolled
          </span>
        </div>

        {progress.subjects.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No enrolled subjects found.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {progress.subjects.map((subject) => {
              const isSubjectUntracked =
                subject.progressStatus === "UNTRACKED" ||
                subject.hasProgressRecords === false ||
                subject.materials.length === 0;
              return (
              <div
                key={subject.subjectId}
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {subject.subjectName}
                      </span>
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {subject.subjectCode}
                      </span>
                      {subject.examType === "ATKT" && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          ATKT
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-slate-900">
                    {isSubjectUntracked
                      ? "Untracked"
                      : `${subject.averageCompletionPercentage}%`}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{
                      width: isSubjectUntracked
                        ? "0%"
                        : `${Math.min(100, Math.max(0, subject.averageCompletionPercentage))}%`,
                    }}
                  />
                </div>

                {/* Materials */}
                {isSubjectUntracked ? (
                  <p className="mt-2 text-[11px] text-slate-500">
                    No tracked study material progress recorded for this subject yet.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {subject.materials.map((mat, idx) => {
                      const hasPages = typeof mat.totalPages === "number";
                      const countText = hasPages
                        ? `${mat.completedPages ?? 0}/${mat.totalPages} pages (${mat.remainingCount} remaining)`
                        : `${mat.completedItems ?? 0}/${mat.totalItems ?? 0} items (${mat.remainingCount} remaining)`;

                      return (
                        <li
                          key={`${subject.subjectId}-${mat.materialType}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600"
                        >
                          <span className="truncate font-medium text-slate-700">
                            {mat.materialName}
                          </span>
                          <span className="shrink-0 text-slate-500">
                            {mat.completionPercentage}% · {countText}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Weak Modules & Unattempted Topics */}
      <section
        aria-label="Weak subjects and modules"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Weak Modules &amp; Scores
          </h3>
          <span className="text-[11px] text-slate-500">
            Ranked lowest quiz/lab first
          </span>
        </div>

        {weakTopics.weakTopics.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No attempted module scores recorded yet.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            {weakTopics.weakTopics.map((topic) => (
              <div
                key={`${topic.subjectId}-mod-${topic.moduleNumber}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-semibold text-slate-500">
                      #{topic.rank}
                    </span>
                    <span className="truncate font-semibold text-slate-900">
                      {topic.topicName}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {topic.subjectName} · Module {topic.moduleNumber} (
                    {topic.moduleName})
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right">
                    <div className="font-semibold text-slate-900">
                      {topic.quizScore !== null
                        ? `${topic.quizScore}% quiz`
                        : "No quiz"}
                    </div>
                    {topic.labScore !== null && (
                      <div className="text-[10px] text-slate-500">
                        {topic.labScore}% lab
                      </div>
                    )}
                  </div>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${WEAKNESS_BADGE[topic.weaknessPriority] ?? WEAKNESS_BADGE.MEDIUM}`}
                  >
                    {topic.weaknessPriority}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {weakTopics.unattemptedTopics.length > 0 && (
          <div className="mt-3 border-t border-slate-200 pt-2.5">
            <div className="text-[11px] font-medium text-slate-600">
              Unattempted Topics (not scored as 0%)
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {weakTopics.unattemptedTopics.map((topic) => (
                <span
                  key={`${topic.subjectId}-un-${topic.moduleNumber}`}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
                >
                  {topic.subjectName} M{topic.moduleNumber}: {topic.topicName}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. Existing Specialist Artifacts */}
      <section
        aria-label="Saved specialist work"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Saved Specialist Work
          </h3>
          <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-600">
            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-800">
              Pluto: {artifacts.countsByAgent.PLUTO}
            </span>
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-800">
              Kabir: {artifacts.countsByAgent.KABIR}
            </span>
            <span className="rounded bg-teal-50 px-1.5 py-0.5 text-teal-800">
              Lilic: {artifacts.countsByAgent.LILIC}
            </span>
          </div>
        </div>

        {artifactActionError && (
          <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
            {artifactActionError}
          </div>
        )}

        {artifacts.artifacts.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No saved Pluto, Kabir, or Lilic artifacts for this student yet.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            {artifacts.artifacts.map((artifact) => {
              const isVerifying = verifyingArtifactId === artifact.artifactId;
              return (
                <button
                  key={artifact.artifactId}
                  type="button"
                  disabled={Boolean(verifyingArtifactId)}
                  onClick={() => onOpenArtifact(artifact)}
                  className="flex w-full items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {artifact.agentType}
                      </span>
                      <span className="text-[10px] font-medium text-slate-500">
                        {artifact.artifactType} · {artifact.subjectName}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs font-semibold text-slate-900">
                      {artifact.title}
                    </div>
                    <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-600">
                      {artifact.description}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] font-medium text-indigo-600">
                    {isVerifying ? "Checking..." : "Open"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
