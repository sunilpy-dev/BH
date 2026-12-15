import { z } from "zod";
import {
  COLLECTION_NAMES,
  identifierSchema,
  ModulePerformanceSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  percentageSchema,
  type ModulePerformance,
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

export const GetWeakTopicsInputSchema = z.object({
  studentId: identifierSchema,
  subject: nonEmptyString.optional(),
});

export type GetWeakTopicsInput = z.infer<typeof GetWeakTopicsInputSchema>;

const WeaknessPrioritySchema = z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]);

const RankedWeakTopicSchema = z.object({
  rank: z.number().int().positive(),
  weaknessPriority: WeaknessPrioritySchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  moduleNumber: z.number().int().positive(),
  moduleName: nonEmptyString,
  topicName: nonEmptyString,
  quizScore: percentageSchema.nullable(),
  labScore: percentageSchema.nullable(),
  compositeScore: percentageSchema,
  attemptCount: nonNegativeIntSchema,
  lastAttemptAt: z.string().nullable(),
});

const UnattemptedTopicSchema = z.object({
  weaknessPriority: z.literal("UNATTEMPTED"),
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  moduleNumber: z.number().int().positive(),
  moduleName: nonEmptyString,
  topicName: nonEmptyString,
  quizScore: z.null(),
  labScore: z.null(),
  attemptCount: z.literal(0),
  lastAttemptAt: z.null(),
});

export const GetWeakTopicsDataSchema = z.object({
  studentId: identifierSchema,
  subjectFilter: z.object({
    requested: nonEmptyString.nullable(),
    matchedSubjectId: identifierSchema.nullable(),
    matchedSubjectName: nonEmptyString.nullable(),
    matchType: z
      .enum(["NONE", "EXACT", "PARTIAL_UNAMBIGUOUS", "AMBIGUOUS", "UNMATCHED"])
      .optional(),
    ambiguousMatches: z.array(nonEmptyString).optional(),
  }),
  rankingMethodology: nonEmptyString,
  weakTopics: z.array(RankedWeakTopicSchema),
  unattemptedTopics: z.array(UnattemptedTopicSchema),
});

export type GetWeakTopicsData = z.infer<typeof GetWeakTopicsDataSchema>;

export const GetWeakTopicsOutputSchema = createToolResultSchema(
  GetWeakTopicsDataSchema
);

export type GetWeakTopicsResult = ToolResult<GetWeakTopicsData>;

const RANKING_METHODOLOGY =
  "Attempted modules (attemptCount > 0 with at least one recorded score) are sorted ascending by compositeScore = round(0.7 * quizScore + 0.3 * labScore) when both scores exist, or the single available score when one is null. Unattempted modules (attemptCount === 0 or no scores) are excluded from numeric weakness ranking and returned separately in unattemptedTopics. Deterministic tie-breakers: quizScore ascending, attemptCount ascending, subjectId ascending, moduleNumber ascending. Priorities: CRITICAL (<40%), HIGH (40–59.9%), MEDIUM (60–74.9%), LOW (>=75%).";

function computeCompositeScore(record: ModulePerformance): number | null {
  const quiz = record.quizScore ?? null;
  const lab = record.labScore ?? null;

  if (record.attemptCount === 0 || (quiz === null && lab === null)) {
    return null;
  }

  if (quiz !== null && lab !== null) {
    return Math.round((quiz * 0.7 + lab * 0.3) * 100) / 100;
  }

  return quiz ?? lab;
}

function classifyWeaknessPriority(
  compositeScore: number
): z.infer<typeof WeaknessPrioritySchema> {
  if (compositeScore < 40) return "CRITICAL";
  if (compositeScore < 60) return "HIGH";
  if (compositeScore < 75) return "MEDIUM";
  return "LOW";
}

/**
 * Aggregates and deterministically ranks weakest attempted modules/topics from module_performance.
 */
export async function get_weak_topics(
  rawInput: GetWeakTopicsInput
): Promise<GetWeakTopicsResult> {
  const parsedInput = GetWeakTopicsInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return toolFailure(
      "VALIDATION_ERROR",
      "Invalid input for get_weak_topics.",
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
      return toolSuccess(GetWeakTopicsOutputSchema, {
        studentId,
        subjectFilter: {
          requested: subjectMatch.requested,
          matchedSubjectId: null,
          matchedSubjectName: null,
          matchType: subjectMatch.matchType,
          ambiguousMatches: subjectMatch.ambiguousCandidates,
        },
        rankingMethodology: RANKING_METHODOLOGY,
        weakTopics: [],
        unattemptedTopics: [],
      });
    }

    const filter: { studentId: string; subjectId?: string } = { studentId };
    if (subjectMatch.matchedSubject) {
      filter.subjectId = subjectMatch.matchedSubject.subjectId;
    }

    const rawRecords = await db
      .collection(COLLECTION_NAMES.MODULE_PERFORMANCE)
      .find(filter)
      .toArray();

    const parsedRecords = rawRecords.map((doc) =>
      ModulePerformanceSchema.parse(doc)
    );

    const attempted: Array<{
      record: ModulePerformance;
      compositeScore: number;
    }> = [];
    const unattempted: ModulePerformance[] = [];

    for (const record of parsedRecords) {
      const compositeScore = computeCompositeScore(record);
      if (compositeScore === null) {
        unattempted.push(record);
      } else {
        attempted.push({ record, compositeScore });
      }
    }

    attempted.sort((a, b) => {
      if (a.compositeScore !== b.compositeScore) {
        return a.compositeScore - b.compositeScore;
      }
      const aPrimary = a.record.quizScore ?? a.compositeScore;
      const bPrimary = b.record.quizScore ?? b.compositeScore;
      if (aPrimary !== bPrimary) {
        return aPrimary - bPrimary;
      }
      if (a.record.attemptCount !== b.record.attemptCount) {
        return a.record.attemptCount - b.record.attemptCount;
      }
      if (a.record.subjectId !== b.record.subjectId) {
        return a.record.subjectId.localeCompare(b.record.subjectId);
      }
      return a.record.moduleNumber - b.record.moduleNumber;
    });

    unattempted.sort((a, b) => {
      if (a.subjectId !== b.subjectId) {
        return a.subjectId.localeCompare(b.subjectId);
      }
      return a.moduleNumber - b.moduleNumber;
    });

    return toolSuccess(GetWeakTopicsOutputSchema, {
      studentId,
      subjectFilter: {
        requested: subjectMatch.requested,
        matchedSubjectId: subjectMatch.matchedSubject?.subjectId ?? null,
        matchedSubjectName: subjectMatch.matchedSubject?.subjectName ?? null,
        matchType: subjectMatch.matchType,
        ambiguousMatches: subjectMatch.ambiguousCandidates,
      },
      rankingMethodology: RANKING_METHODOLOGY,
      weakTopics: attempted.map((entry, idx) => ({
        rank: idx + 1,
        weaknessPriority: classifyWeaknessPriority(entry.compositeScore),
        subjectId: entry.record.subjectId,
        subjectName: entry.record.subjectName,
        moduleNumber: entry.record.moduleNumber,
        moduleName: entry.record.moduleName,
        topicName: entry.record.topicName,
        quizScore: entry.record.quizScore ?? null,
        labScore: entry.record.labScore ?? null,
        compositeScore: entry.compositeScore,
        attemptCount: entry.record.attemptCount,
        lastAttemptAt: entry.record.lastAttemptAt
          ? entry.record.lastAttemptAt.toISOString()
          : null,
      })),
      unattemptedTopics: unattempted.map((record) => ({
        weaknessPriority: "UNATTEMPTED" as const,
        subjectId: record.subjectId,
        subjectName: record.subjectName,
        moduleNumber: record.moduleNumber,
        moduleName: record.moduleName,
        topicName: record.topicName,
        quizScore: null,
        labScore: null,
        attemptCount: 0 as const,
        lastAttemptAt: null,
      })),
    });
  } catch (error: unknown) {
    return mapSafeToolError(error, "Failed to retrieve weak topics.");
  }
}
