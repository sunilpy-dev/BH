import type { Db } from "mongodb";
import { z } from "zod";
import { getDb } from "@/lib/db/mongodb";
import {
  COLLECTION_NAMES,
  SubjectSchema,
  StudentSchema,
  type Student,
  type Subject,
} from "@/lib/schemas";

export const ToolErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "CONFLICT",
  "DATABASE_ERROR",
  "INTERNAL_ERROR",
]);

export type ToolErrorCode = z.infer<typeof ToolErrorCodeSchema>;

export const ToolErrorDetailSchema = z.object({
  code: ToolErrorCodeSchema,
  message: z.string().min(1),
  details: z.array(z.string()).optional(),
});

export type ToolErrorDetail = z.infer<typeof ToolErrorDetailSchema>;

export type ToolResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ToolErrorDetail };

export function createToolResultSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.discriminatedUnion("ok", [
    z.object({
      ok: z.literal(true),
      data: dataSchema,
    }),
    z.object({
      ok: z.literal(false),
      error: ToolErrorDetailSchema,
    }),
  ]);
}

export function toolFailure<T>(
  code: ToolErrorCode,
  message: string,
  details?: string[]
): ToolResult<T> {
  return {
    ok: false,
    error: details && details.length > 0 ? { code, message, details } : { code, message },
  };
}

export function toolSuccess<T>(
  outputSchema: z.ZodType<ToolResult<T>>,
  data: T
): ToolResult<T> {
  return outputSchema.parse({ ok: true, data });
}

export function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "input";
    return `${path}: ${issue.message}`;
  });
}

export function mapSafeToolError<T>(
  error: unknown,
  fallbackMessage: string
): ToolResult<T> {
  if (error instanceof z.ZodError) {
    return toolFailure(
      "VALIDATION_ERROR",
      "Tool output validation failed.",
      formatZodIssues(error)
    );
  }

  if (error instanceof Error) {
    const lower = error.message.toLowerCase();
    if (
      lower.includes("mongodb") ||
      lower.includes("etimedout") ||
      lower.includes("econnrefused") ||
      lower.includes("topology") ||
      lower.includes("server selection")
    ) {
      return toolFailure(
        "DATABASE_ERROR",
        "Database operation could not be completed. Please verify local MongoDB is running."
      );
    }
  }

  return toolFailure("INTERNAL_ERROR", fallbackMessage);
}

export async function getVerifiedDb(): Promise<Db> {
  return getDb();
}

export async function findStudentById(
  db: Db,
  studentId: string
): Promise<Student | null> {
  const raw = await db
    .collection(COLLECTION_NAMES.STUDENTS)
    .findOne({ studentId });

  if (!raw) {
    return null;
  }

  return StudentSchema.parse(raw);
}

export async function findStudentSubjects(
  db: Db,
  studentId: string
): Promise<Subject[]> {
  const rawList = await db
    .collection(COLLECTION_NAMES.SUBJECTS)
    .find({ studentId })
    .sort({ semester: 1, subjectName: 1 })
    .toArray();

  return rawList.map((doc) => SubjectSchema.parse(doc));
}

export interface SubjectMatchResult {
  requested: string | null;
  matchedSubject: Subject | null;
}

/**
 * Matches a caller-supplied subject string (ID, code, or name) against the student's enrolled subjects.
 */
export function matchStudentSubject(
  subjects: Subject[],
  subjectQuery?: string
): SubjectMatchResult {
  if (!subjectQuery) {
    return { requested: null, matchedSubject: null };
  }

  const normalized = subjectQuery.trim().toLowerCase();
  if (!normalized) {
    return { requested: null, matchedSubject: null };
  }

  const exactMatch = subjects.find(
    (s) =>
      s.subjectId.toLowerCase() === normalized ||
      s.subjectCode.toLowerCase() === normalized ||
      s.subjectName.toLowerCase() === normalized
  );
  if (exactMatch) {
    return { requested: subjectQuery.trim(), matchedSubject: exactMatch };
  }

  const partialMatches = subjects.filter((s) =>
    s.subjectName.toLowerCase().includes(normalized)
  );
  if (partialMatches.length === 1) {
    return { requested: subjectQuery.trim(), matchedSubject: partialMatches[0] };
  }

  return { requested: subjectQuery.trim(), matchedSubject: null };
}
