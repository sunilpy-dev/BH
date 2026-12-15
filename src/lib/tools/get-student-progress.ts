import { z } from "zod";
import {
  COLLECTION_NAMES,
  identifierSchema,
  MaterialProgressSchema,
  MaterialTypeSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  nonNegativeNumberSchema,
  percentageSchema,
  type MaterialProgress,
  type Student,
  type Subject,
} from "@/lib/schemas";
import {
  createToolResultSchema,
  findStudentById,
  findStudentSubjects,
  formatZodIssues,
  getVerifiedDb,
  mapSafeToolError,
  matchStudentSubject,
  toolFailure,
  toolSuccess,
  type ToolResult,
} from "./shared";

export const GetStudentProgressInputSchema = z.object({
  studentId: identifierSchema,
  subject: nonEmptyString.optional(),
});

export type GetStudentProgressInput = z.infer<
  typeof GetStudentProgressInputSchema
>;

const MaterialTypeSummarySchema = z.object({
  materialType: MaterialTypeSchema,
  unit: z.enum(["pages", "items"]),
  completed: nonNegativeIntSchema,
  total: nonNegativeIntSchema,
  remaining: nonNegativeIntSchema,
  completionPercentage: percentageSchema,
  recordCount: nonNegativeIntSchema,
  trackingStatus: z.enum(["TRACKED", "UNTRACKED"]).optional(),
});

const MaterialItemDetailSchema = z.object({
  materialType: MaterialTypeSchema,
  materialName: nonEmptyString,
  module: nonEmptyString.optional(),
  totalPages: nonNegativeIntSchema.optional(),
  completedPages: nonNegativeIntSchema.optional(),
  totalItems: nonNegativeIntSchema.optional(),
  completedItems: nonNegativeIntSchema.optional(),
  completionPercentage: percentageSchema,
  remainingCount: nonNegativeIntSchema,
  updatedAt: z.string(),
});

const SubjectProgressSchema = z.object({
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  subjectCode: nonEmptyString,
  examType: nonEmptyString,
  examDate: z.string().nullable(),
  averageCompletionPercentage: percentageSchema,
  hasProgressRecords: z.boolean().optional(),
  progressStatus: z.enum(["TRACKED", "UNTRACKED"]).optional(),
  materials: z.array(MaterialItemDetailSchema),
});

export const GetStudentProgressDataSchema = z.object({
  student: z.object({
    studentId: identifierSchema,
    name: nonEmptyString,
    semester: z.number().int(),
    university: nonEmptyString,
    course: nonEmptyString,
    personaLabel: nonEmptyString,
    dailyStudyTargetHours: nonNegativeNumberSchema,
    currentStreak: nonNegativeIntSchema,
  }),
  subjectFilter: z.object({
    requested: nonEmptyString.nullable(),
    matchedSubjectId: identifierSchema.nullable(),
    matchedSubjectName: nonEmptyString.nullable(),
    matchType: z
      .enum(["NONE", "EXACT", "PARTIAL_UNAMBIGUOUS", "AMBIGUOUS", "UNMATCHED"])
      .optional(),
    ambiguousMatches: z.array(nonEmptyString).optional(),
  }),
  readingHoursVsTarget: z.object({
    dailyTargetHours: nonNegativeNumberSchema,
    actualReadingHours: nonNegativeNumberSchema.nullable(),
    status: z.literal("UNAVAILABLE"),
    note: nonEmptyString,
  }),
  overallSummary: z.object({
    totalMaterialRecords: nonNegativeIntSchema,
    averageCompletionPercentage: percentageSchema,
    pagesCompleted: nonNegativeIntSchema,
    pagesTotal: nonNegativeIntSchema,
    pagesRemaining: nonNegativeIntSchema,
    itemsCompleted: nonNegativeIntSchema,
    itemsTotal: nonNegativeIntSchema,
    itemsRemaining: nonNegativeIntSchema,
    trackingStatus: z.enum(["TRACKED", "PARTIAL", "UNTRACKED"]).optional(),
  }),
  byMaterialType: z.array(MaterialTypeSummarySchema),
  subjects: z.array(SubjectProgressSchema),
});

export type GetStudentProgressData = z.infer<
  typeof GetStudentProgressDataSchema
>;

export const GetStudentProgressOutputSchema = createToolResultSchema(
  GetStudentProgressDataSchema
);

export type GetStudentProgressResult = ToolResult<GetStudentProgressData>;

function summarizeMaterialType(
  records: MaterialProgress[],
  materialType: z.infer<typeof MaterialTypeSchema>
) {
  const matching = records.filter((r) => r.materialType === materialType);
  const unit = materialType === "BH_NOTES" ? "pages" : "items";

  let completed = 0;
  let total = 0;
  let remaining = 0;

  for (const record of matching) {
    if (record.totalPages !== undefined && record.completedPages !== undefined) {
      total += record.totalPages;
      completed += record.completedPages;
    } else if (
      record.totalItems !== undefined &&
      record.completedItems !== undefined
    ) {
      total += record.totalItems;
      completed += record.completedItems;
    }
    remaining += record.remainingCount;
  }

  const completionPercentage =
    total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    materialType,
    unit: unit as "pages" | "items",
    completed,
    total,
    remaining,
    completionPercentage,
    recordCount: matching.length,
    trackingStatus: (matching.length === 0 ? "UNTRACKED" : "TRACKED") as
      | "TRACKED"
      | "UNTRACKED",
  };
}

export interface BuildStudentProgressParams {
  student: Student;
  subjectMatch: ReturnType<typeof matchStudentSubject>;
  enrolledSubjects: Subject[];
  progressRecords: MaterialProgress[];
}

/**
 * Pure deterministic builder for get_student_progress output.
 * Distinguishes confirmed 0% tracked records from untracked/missing progress records
 * and surfaces explicit ambiguous/unmatched subject filter metadata.
 */
export function buildStudentProgressData({
  student,
  subjectMatch,
  enrolledSubjects,
  progressRecords,
}: BuildStudentProgressParams): GetStudentProgressData {
  const baseStudent = {
    studentId: student.studentId,
    name: student.name,
    semester: student.semester,
    university: student.university,
    course: student.course,
    personaLabel: student.personaLabel,
    dailyStudyTargetHours: student.dailyStudyTargetHours,
    currentStreak: student.currentStreak,
  };

  const readingHoursVsTarget = {
    dailyTargetHours: student.dailyStudyTargetHours,
    actualReadingHours: null,
    status: "UNAVAILABLE" as const,
    note: "Actual daily reading-hour logs are not stored in the database; dailyStudyTargetHours reflects the student's configured target only.",
  };

  if (subjectMatch.requested && !subjectMatch.matchedSubject) {
    return {
      student: baseStudent,
      subjectFilter: {
        requested: subjectMatch.requested,
        matchedSubjectId: null,
        matchedSubjectName: null,
        matchType: subjectMatch.matchType,
        ambiguousMatches: subjectMatch.ambiguousCandidates,
      },
      readingHoursVsTarget,
      overallSummary: {
        totalMaterialRecords: 0,
        averageCompletionPercentage: 0,
        pagesCompleted: 0,
        pagesTotal: 0,
        pagesRemaining: 0,
        itemsCompleted: 0,
        itemsTotal: 0,
        itemsRemaining: 0,
        trackingStatus: "UNTRACKED",
      },
      byMaterialType: (
        ["BH_NOTES", "PYQ", "VIVA_IMP", "QBANK"] as const
      ).map((mt) => summarizeMaterialType([], mt)),
      subjects: [],
    };
  }

  const targetSubjects = subjectMatch.matchedSubject
    ? [subjectMatch.matchedSubject]
    : enrolledSubjects;

  let pagesCompleted = 0;
  let pagesTotal = 0;
  let pagesRemaining = 0;
  let itemsCompleted = 0;
  let itemsTotal = 0;
  let itemsRemaining = 0;

  for (const rec of progressRecords) {
    if (rec.totalPages !== undefined && rec.completedPages !== undefined) {
      pagesTotal += rec.totalPages;
      pagesCompleted += rec.completedPages;
      pagesRemaining += rec.remainingCount;
    } else if (
      rec.totalItems !== undefined &&
      rec.completedItems !== undefined
    ) {
      itemsTotal += rec.totalItems;
      itemsCompleted += rec.completedItems;
      itemsRemaining += rec.remainingCount;
    }
  }

  const averageCompletionPercentage =
    progressRecords.length === 0
      ? 0
      : Math.round(
          progressRecords.reduce(
            (acc, item) => acc + item.completionPercentage,
            0
          ) / progressRecords.length
        );

  const byMaterialType = (
    ["BH_NOTES", "PYQ", "VIVA_IMP", "QBANK"] as const
  ).map((mt) => summarizeMaterialType(progressRecords, mt));

  const subjects = targetSubjects.map((subj) => {
    const subjMaterials = progressRecords.filter(
      (rec) => rec.subjectId === subj.subjectId
    );
    const subjAverage =
      subjMaterials.length === 0
        ? 0
        : Math.round(
            subjMaterials.reduce(
              (acc, item) => acc + item.completionPercentage,
              0
            ) / subjMaterials.length
          );
    const hasProgressRecords = subjMaterials.length > 0;

    return {
      subjectId: subj.subjectId,
      subjectName: subj.subjectName,
      subjectCode: subj.subjectCode,
      examType: subj.examType,
      examDate: subj.examDate ? subj.examDate.toISOString() : null,
      averageCompletionPercentage: subjAverage,
      hasProgressRecords,
      progressStatus: (hasProgressRecords ? "TRACKED" : "UNTRACKED") as
        | "TRACKED"
        | "UNTRACKED",
      materials: subjMaterials.map((rec) => ({
        materialType: rec.materialType,
        materialName: rec.materialName,
        module: rec.module,
        totalPages: rec.totalPages,
        completedPages: rec.completedPages,
        totalItems: rec.totalItems,
        completedItems: rec.completedItems,
        completionPercentage: rec.completionPercentage,
        remainingCount: rec.remainingCount,
        updatedAt: rec.updatedAt.toISOString(),
      })),
    };
  });

  const trackingStatus: "TRACKED" | "PARTIAL" | "UNTRACKED" =
    progressRecords.length === 0
      ? "UNTRACKED"
      : subjects.some((s) => !s.hasProgressRecords)
        ? "PARTIAL"
        : "TRACKED";

  return {
    student: baseStudent,
    subjectFilter: {
      requested: subjectMatch.requested,
      matchedSubjectId: subjectMatch.matchedSubject?.subjectId ?? null,
      matchedSubjectName: subjectMatch.matchedSubject?.subjectName ?? null,
      matchType: subjectMatch.matchType,
      ambiguousMatches: subjectMatch.ambiguousCandidates,
    },
    readingHoursVsTarget,
    overallSummary: {
      totalMaterialRecords: progressRecords.length,
      averageCompletionPercentage,
      pagesCompleted,
      pagesTotal,
      pagesRemaining,
      itemsCompleted,
      itemsTotal,
      itemsRemaining,
      trackingStatus,
    },
    byMaterialType,
    subjects,
  };
}

/**
 * Retrieves overall and subject-level study material completion, remaining counts, and streak for a student.
 */
export async function get_student_progress(
  rawInput: GetStudentProgressInput
): Promise<GetStudentProgressResult> {
  const parsedInput = GetStudentProgressInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return toolFailure(
      "VALIDATION_ERROR",
      "Invalid input for get_student_progress.",
      formatZodIssues(parsedInput.error)
    );
  }

  const { studentId, subject } = parsedInput.data;

  try {
    const db = await getVerifiedDb();
    const student = await findStudentById(db, studentId);
    if (!student) {
      return toolFailure("NOT_FOUND", `Student "${studentId}" was not found.`);
    }

    const enrolledSubjects = await findStudentSubjects(db, studentId);
    const subjectMatch = matchStudentSubject(enrolledSubjects, subject);

    if (subjectMatch.requested && !subjectMatch.matchedSubject) {
      return toolSuccess(
        GetStudentProgressOutputSchema,
        buildStudentProgressData({
          student,
          subjectMatch,
          enrolledSubjects,
          progressRecords: [],
        })
      );
    }

    const filter: { studentId: string; subjectId?: string } = { studentId };
    if (subjectMatch.matchedSubject) {
      filter.subjectId = subjectMatch.matchedSubject.subjectId;
    }

    const rawProgress = await db
      .collection(COLLECTION_NAMES.MATERIAL_PROGRESS)
      .find(filter)
      .sort({ subjectId: 1, materialType: 1, materialName: 1 })
      .toArray();

    const progressRecords = rawProgress.map((doc) =>
      MaterialProgressSchema.parse(doc)
    );

    return toolSuccess(
      GetStudentProgressOutputSchema,
      buildStudentProgressData({
        student,
        subjectMatch,
        enrolledSubjects,
        progressRecords,
      })
    );
  } catch (error: unknown) {
    return mapSafeToolError(
      error,
      "Failed to retrieve student study progress."
    );
  }
}
