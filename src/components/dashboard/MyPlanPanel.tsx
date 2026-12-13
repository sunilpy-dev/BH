"use client";

import type { StudentSnapshotBundle } from "@/lib/types/workspace";

interface MyPlanPanelProps {
  persona: StudentSnapshotBundle;
  isRefreshing?: boolean;
  refreshError?: string | null;
  onRefreshPlan?: () => void;
}

const PRIORITY_STYLE: Record<string, string> = {
  CRITICAL: "bg-rose-100 text-rose-800 border-rose-200",
  HIGH: "bg-amber-100 text-amber-800 border-amber-200",
  MEDIUM: "bg-sky-50 text-sky-800 border-sky-200",
  LOW: "bg-slate-100 text-slate-700 border-slate-200",
};

function formatDateDisplay(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(parsed);
}

export function MyPlanPanel({
  persona,
  isRefreshing = false,
  refreshError = null,
  onRefreshPlan,
}: MyPlanPanelProps) {
  const { studyPlan } = persona;

  const refDate = new Date(studyPlan.referenceTimestamp);
  const refYear = refDate.getFullYear();
  const refMonth = refDate.getMonth();
  const refDay = refDate.getDate();

  const isTodayIso = (iso: string): boolean => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
      return false;
    }
    return (
      parsed.getFullYear() === refYear &&
      parsed.getMonth() === refMonth &&
      parsed.getDate() === refDay
    );
  };

  const todayTasks = studyPlan.upcomingTasks.filter((task) =>
    isTodayIso(task.scheduledDate)
  );
  const laterTasks = studyPlan.upcomingTasks.filter(
    (task) => !isTodayIso(task.scheduledDate)
  );

  return (
    <section
      aria-label="My Study Plan and Upcoming Exams"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            My Plan (Next 7 Days)
          </h3>
          <p className="text-[11px] text-slate-500">
            Reference: {formatDateDisplay(studyPlan.referenceTimestamp)} ·{" "}
            {studyPlan.timezoneStrategy}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px]">
          {studyPlan.overdueTasks.length > 0 && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
              {studyPlan.overdueTasks.length} overdue
            </span>
          )}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
            {studyPlan.upcomingTasks.length} upcoming
          </span>
          {onRefreshPlan && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={onRefreshPlan}
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              {isRefreshing ? "Syncing..." : "Refresh"}
            </button>
          )}
        </div>
      </div>

      {refreshError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          {refreshError}
        </div>
      )}

      {/* Upcoming Exams */}
      <div>
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Upcoming Exams
        </h4>
        {studyPlan.upcomingExams.length === 0 ? (
          <p className="mt-1.5 text-xs text-slate-500">
            No upcoming exams scheduled.
          </p>
        ) : (
          <div className="mt-1.5 space-y-1.5">
            {studyPlan.upcomingExams.map((exam) => (
              <div
                key={exam.examId}
                className={[
                  "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
                  exam.examType === "ATKT"
                    ? "border-amber-200 bg-amber-50/70"
                    : "border-slate-200 bg-slate-50/60",
                ].join(" ")}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">
                    {exam.examName}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {exam.subjectName} · {exam.examType} ·{" "}
                    {formatDateDisplay(exam.examDate)}
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                  {exam.daysRemaining}d left
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Overdue Tasks */}
      {studyPlan.overdueTasks.length > 0 && (
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
            Overdue Tasks
          </h4>
          <div className="mt-1.5 space-y-1.5">
            {studyPlan.overdueTasks.map((task) => (
              <div
                key={task.taskId}
                className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-rose-950">
                    {task.title}
                  </span>
                  <span className="shrink-0 rounded border border-rose-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                    OVERDUE
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-rose-900/80">
                  {task.subjectName} · Due {formatDateDisplay(task.scheduledDate)}{" "}
                  · {task.durationMinutes} min
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Today's Tasks */}
      <div>
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Today ({todayTasks.length})
        </h4>
        {todayTasks.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">
            No tasks scheduled for today.
          </p>
        ) : (
          <div className="mt-1.5 space-y-1.5">
            {todayTasks.map((task) => (
              <div
                key={task.taskId}
                className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {task.title}
                  </span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${PRIORITY_STYLE[task.priority] ?? PRIORITY_STYLE.MEDIUM}`}
                  >
                    {task.priority}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {task.subjectName}
                  {task.startTime ? ` · ${task.startTime}` : ""} ·{" "}
                  {task.durationMinutes} min · {task.status}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming Tasks */}
      <div>
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Upcoming ({laterTasks.length})
        </h4>
        {laterTasks.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">
            No additional upcoming tasks in this 7-day window.
          </p>
        ) : (
          <div className="mt-1.5 space-y-1.5">
            {laterTasks.map((task) => (
              <div
                key={task.taskId}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {task.title}
                  </span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${PRIORITY_STYLE[task.priority] ?? PRIORITY_STYLE.MEDIUM}`}
                  >
                    {task.priority}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {task.subjectName} · {formatDateDisplay(task.scheduledDate)}
                  {task.startTime ? ` at ${task.startTime}` : ""} ·{" "}
                  {task.durationMinutes} min
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Completed Tasks */}
      {studyPlan.completedTasks.length > 0 && (
        <div className="border-t border-slate-200 pt-3">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Completed ({studyPlan.completedTasks.length})
          </h4>
          <ul className="mt-1.5 space-y-1">
            {studyPlan.completedTasks.map((task) => (
              <li
                key={task.taskId}
                className="flex items-center justify-between gap-2 text-[11px] text-slate-600"
              >
                <span className="truncate line-through">{task.title}</span>
                <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                  {task.subjectName}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
