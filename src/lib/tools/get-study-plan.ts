import { z } from "zod";
import {
  COLLECTION_NAMES,
  ExamSchema,
  ExamStatusSchema,
  ExamTypeSchema,
  identifierSchema,
  nonEmptyString,
  StudyTaskSchema,
  TaskPrioritySchema,
  TaskSourceSchema,
  TaskStatusSchema,
  type Exam,
  type StudyTask,
} from "@/lib/schemas";
import {
  createToolResultSchema,
  findStudentById,
  formatZodIssues,
  getVerifiedDb,
  mapSafeToolError,
  toolFailure,
  toolSuccess,
  type ToolResult,
} from "./shared";

export const StudyPlanRangeSchema = z.enum(["today", "3days", "week"]);
export type StudyPlanRange = z.infer<typeof StudyPlanRangeSchema>;

export const GetStudyPlanInputSchema = z.object({
  studentId: identifierSchema,
  range: StudyPlanRangeSchema,
  referenceDate: z.date().optional(),
});

export type GetStudyPlanInput = z.infer<typeof GetStudyPlanInputSchema>;

const PlanTaskItemSchema = z.object({
  taskId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  title: nonEmptyString,
  description: nonEmptyString,
  scheduledDate: z.string(),
  startTime: z.string().optional(),
  durationMinutes: z.number().int().positive(),
  status: TaskStatusSchema,
  isOverdue: z.boolean(),
  priority: TaskPrioritySchema,
  source: TaskSourceSchema,
});

const PlanExamItemSchema = z.object({
  examId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  examName: nonEmptyString,
  examType: ExamTypeSchema,
  examDate: z.string(),
  daysRemaining: z.number().int(),
  withinSelectedRange: z.boolean(),
  status: ExamStatusSchema,
});

export const GetStudyPlanDataSchema = z.object({
  studentId: identifierSchema,
  range: StudyPlanRangeSchema,
  timezoneStrategy: nonEmptyString,
  referenceTimestamp: z.string(),
  rangeStart: z.string(),
  rangeEnd: z.string(),
  overdueTasks: z.array(PlanTaskItemSchema),
  upcomingTasks: z.array(PlanTaskItemSchema),
  completedTasks: z.array(PlanTaskItemSchema),
  upcomingExams: z.array(PlanExamItemSchema),
  examSummary: z
    .object({
      upcomingCount: z.number().int().nonnegative(),
      pastOrCompletedCount: z.number().int().nonnegative(),
      hasAnyExamRecords: z.boolean(),
    })
    .optional(),
  availabilityContext: z
    .object({
      timetableStored: z.literal(false),
      freeBusyChecked: z.literal(false),
      note: nonEmptyString,
    })
    .optional(),
});

export type GetStudyPlanData = z.infer<typeof GetStudyPlanDataSchema>;

export const GetStudyPlanOutputSchema = createToolResultSchema(
  GetStudyPlanDataSchema
);

export type GetStudyPlanResult = ToolResult<GetStudyPlanData>;

const TIMEZONE_STRATEGY =
  "Local server calendar-day boundaries: rangeStart is 00:00:00.000 of the reference local date; rangeEnd is 23:59:59.999 of day+0 (today), day+2 (3days), or day+6 (week). Incomplete tasks scheduled strictly before rangeStart or marked OVERDUE are surfaced in overdueTasks without mutating stored documents.";

function startOfLocalDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    0,
    0,
    0,
    0
  );
}

function endOfLocalDayOffset(baseStartOfDay: Date, dayOffset: number): Date {
  return new Date(
    baseStartOfDay.getFullYear(),
    baseStartOfDay.getMonth(),
    baseStartOfDay.getDate() + dayOffset,
    23,
    59,
    59,
    999
  );
}

function getRangeDayOffset(range: StudyPlanRange): number {
  switch (range) {
    case "today":
      return 0;
    case "3days":
      return 2;
    case "week":
      return 6;
  }
}

function toPlanTaskItem(task: StudyTask, isOverdue: boolean) {
  return {
    taskId: task.taskId,
    subjectId: task.subjectId,
    subjectName: task.subjectName,
    title: task.title,
    description: task.description,
    scheduledDate: task.scheduledDate.toISOString(),
    ...(task.startTime ? { startTime: task.startTime } : {}),
    durationMinutes: task.durationMinutes,
    status: task.status,
    isOverdue,
    priority: task.priority,
    source: task.source,
  };
}

function computeCalendarDayDiff(fromStartOfDay: Date, targetDate: Date): number {
  const targetStart = startOfLocalDay(targetDate);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((targetStart.getTime() - fromStartOfDay.getTime()) / msPerDay);
}

function toPlanExamItem(
  exam: Exam,
  rangeStart: Date,
  rangeEnd: Date
) {
  return {
    examId: exam.examId,
    subjectId: exam.subjectId,
    subjectName: exam.subjectName,
    examName: exam.examName,
    examType: exam.examType,
    examDate: exam.examDate.toISOString(),
    daysRemaining: computeCalendarDayDiff(rangeStart, exam.examDate),
    withinSelectedRange:
      exam.examDate.getTime() >= rangeStart.getTime() &&
      exam.examDate.getTime() <= rangeEnd.getTime(),
    status: exam.status,
  };
}

export interface BuildStudyPlanParams {
  studentId: string;
  range: StudyPlanRange;
  referenceDate: Date;
  tasks: StudyTask[];
  exams: Exam[];
}

/**
 * Pure deterministic builder for get_study_plan output.
 * Separates upcoming vs past/completed exams and explicitly states that timetable free/busy availability is not stored.
 */
export function buildStudyPlanData({
  studentId,
  range,
  referenceDate,
  tasks,
  exams,
}: BuildStudyPlanParams): GetStudyPlanData {
  const rangeStart = startOfLocalDay(referenceDate);
  const rangeEnd = endOfLocalDayOffset(rangeStart, getRangeDayOffset(range));

  const overdueTasks: ReturnType<typeof toPlanTaskItem>[] = [];
  const upcomingTasks: ReturnType<typeof toPlanTaskItem>[] = [];
  const completedTasks: ReturnType<typeof toPlanTaskItem>[] = [];

  for (const task of tasks) {
    const scheduledMs = task.scheduledDate.getTime();

    if (task.status === "COMPLETED") {
      completedTasks.push(toPlanTaskItem(task, false));
      continue;
    }

    if (task.status === "OVERDUE" || scheduledMs < rangeStart.getTime()) {
      overdueTasks.push(toPlanTaskItem(task, true));
      continue;
    }

    if (scheduledMs >= rangeStart.getTime() && scheduledMs <= rangeEnd.getTime()) {
      upcomingTasks.push(toPlanTaskItem(task, false));
    }
  }

  const upcomingExams = exams
    .filter(
      (exam) =>
        exam.status !== "COMPLETED" &&
        exam.examDate.getTime() >= rangeStart.getTime()
    )
    .map((exam) => toPlanExamItem(exam, rangeStart, rangeEnd));

  return {
    studentId,
    range,
    timezoneStrategy: TIMEZONE_STRATEGY,
    referenceTimestamp: referenceDate.toISOString(),
    rangeStart: rangeStart.toISOString(),
    rangeEnd: rangeEnd.toISOString(),
    overdueTasks,
    upcomingTasks,
    completedTasks,
    upcomingExams,
    examSummary: {
      upcomingCount: upcomingExams.length,
      pastOrCompletedCount: Math.max(0, exams.length - upcomingExams.length),
      hasAnyExamRecords: exams.length > 0,
    },
    availabilityContext: {
      timetableStored: false,
      freeBusyChecked: false,
      note: "Class/lecture timetable and personal busy slots are not stored in the database; scheduling relies on existing study tasks only.",
    },
  };
}

/**
 * Retrieves upcoming tasks, overdue tasks, completed context tasks, and upcoming exam dates for a range.
 */
export async function get_study_plan(
  rawInput: GetStudyPlanInput
): Promise<GetStudyPlanResult> {
  const parsedInput = GetStudyPlanInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return toolFailure(
      "VALIDATION_ERROR",
      "Invalid input for get_study_plan.",
      formatZodIssues(parsedInput.error)
    );
  }

  const { studentId, range, referenceDate } = parsedInput.data;
  const now = referenceDate ?? new Date();

  try {
    const db = await getVerifiedDb();
    const student = await findStudentById(db, studentId);
    if (!student) {
      return toolFailure("NOT_FOUND", `Student "${studentId}" was not found.`);
    }

    const [rawTasks, rawExams] = await Promise.all([
      db
        .collection(COLLECTION_NAMES.STUDY_TASKS)
        .find({ studentId })
        .sort({ scheduledDate: 1, startTime: 1 })
        .toArray(),
      db
        .collection(COLLECTION_NAMES.EXAMS)
        .find({ studentId })
        .sort({ examDate: 1 })
        .toArray(),
    ]);

    const tasks = rawTasks.map((doc) => StudyTaskSchema.parse(doc));
    const exams = rawExams.map((doc) => ExamSchema.parse(doc));

    return toolSuccess(
      GetStudyPlanOutputSchema,
      buildStudyPlanData({
        studentId,
        range,
        referenceDate: now,
        tasks,
        exams,
      })
    );
  } catch (error: unknown) {
    return mapSafeToolError(error, "Failed to retrieve student study plan.");
  }
}
