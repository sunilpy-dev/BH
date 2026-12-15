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

export type SubjectMatchType =
  | "NONE"
  | "EXACT"
  | "PARTIAL_UNAMBIGUOUS"
  | "AMBIGUOUS"
  | "UNMATCHED";

export interface SubjectMatchResult {
  requested: string | null;
  matchedSubject: Subject | null;
  matchType: SubjectMatchType;
  ambiguousCandidates: string[];
}

function tokenizeAlphaNum(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

function isTokenSafeSubjectMatch(
  subjectName: string,
  queryTokens: string[]
): boolean {
  if (queryTokens.length === 0) {
    return false;
  }
  const subjectWords = tokenizeAlphaNum(subjectName);
  if (subjectWords.length === 0) {
    return false;
  }

  if (queryTokens.length === 1) {
    const token = queryTokens[0];
    if (token.length < 3) {
      return false;
    }
    return subjectWords.some(
      (word) => word === token || (token.length >= 5 && word.startsWith(token))
    );
  }

  return queryTokens.every((qToken) =>
    subjectWords.some(
      (word) => word === qToken || (qToken.length >= 3 && word.startsWith(qToken))
    )
  );
}

/**
 * Matches a caller-supplied subject string (ID, code, or name) against the student's enrolled subjects
 * without accepting short/ambiguous cross-subject substrings.
 */
export function matchStudentSubject(
  subjects: Subject[],
  subjectQuery?: string
): SubjectMatchResult {
  if (!subjectQuery) {
    return {
      requested: null,
      matchedSubject: null,
      matchType: "NONE",
      ambiguousCandidates: [],
    };
  }

  const trimmed = subjectQuery.trim();
  const normalized = trimmed.toLowerCase();
  if (!normalized) {
    return {
      requested: null,
      matchedSubject: null,
      matchType: "NONE",
      ambiguousCandidates: [],
    };
  }

  const exactMatch = subjects.find(
    (s) =>
      s.subjectId.toLowerCase() === normalized ||
      s.subjectCode.toLowerCase() === normalized ||
      s.subjectName.toLowerCase() === normalized
  );
  if (exactMatch) {
    return {
      requested: trimmed,
      matchedSubject: exactMatch,
      matchType: "EXACT",
      ambiguousCandidates: [],
    };
  }

  const queryTokens = tokenizeAlphaNum(normalized);
  const partialMatches = subjects.filter((s) =>
    isTokenSafeSubjectMatch(s.subjectName, queryTokens)
  );

  if (partialMatches.length === 1) {
    return {
      requested: trimmed,
      matchedSubject: partialMatches[0],
      matchType: "PARTIAL_UNAMBIGUOUS",
      ambiguousCandidates: [],
    };
  }

  if (partialMatches.length > 1) {
    return {
      requested: trimmed,
      matchedSubject: null,
      matchType: "AMBIGUOUS",
      ambiguousCandidates: partialMatches.map((s) => s.subjectName),
    };
  }

  return {
    requested: trimmed,
    matchedSubject: null,
    matchType: "UNMATCHED",
    ambiguousCandidates: [],
  };
}
