import { connection } from "next/server";
import { getDb } from "@/lib/db/mongodb";
import { COLLECTION_NAMES, StudentSchema } from "@/lib/schemas";
import {
  get_agent_artifacts,
  get_student_progress,
  get_study_plan,
  get_weak_topics,
} from "@/lib/tools";
import { findStudentById } from "@/lib/tools/shared";
import type { StudentSnapshotBundle } from "@/lib/types/workspace";

export interface LoadedWorkspaceSnapshots {
  ok: true;
  personas: StudentSnapshotBundle[];
}

export interface FailedWorkspaceSnapshots {
  ok: false;
  errorMessage: string;
}

export type SingleSnapshotLoadResult =
  | { ok: true; snapshot: StudentSnapshotBundle }
  | {
      ok: false;
      code: "NOT_FOUND" | "INTERNAL_ERROR";
      errorMessage: string;
    };

const PERSONA_ORDER = ["rohan", "priya", "arjun"] as const;

/**
 * Loads a single student's live MongoDB snapshot using the validated Phase 2 tools.
 * Safe to call from both API route handlers and Node integration tests.
 */
export async function loadPersonaSnapshotById(
  studentId: string
): Promise<SingleSnapshotLoadResult> {
  try {
    const db = await getDb();
    const student = await findStudentById(db, studentId);
    if (!student) {
      return {
        ok: false,
        code: "NOT_FOUND",
        errorMessage: `Student "${studentId}" was not found.`,
      };
    }

    const [progressRes, weakRes, artifactsRes, planRes] = await Promise.all([
      get_student_progress({ studentId: student.studentId }),
      get_weak_topics({ studentId: student.studentId }),
      get_agent_artifacts({ studentId: student.studentId }),
      get_study_plan({ studentId: student.studentId, range: "week" }),
    ]);

    if (!progressRes.ok || !weakRes.ok || !artifactsRes.ok || !planRes.ok) {
      return {
        ok: false,
        code: "INTERNAL_ERROR",
        errorMessage: `Failed to load complete snapshot data for persona "${student.studentId}".`,
      };
    }

    return {
      ok: true,
      snapshot: {
        studentId: student.studentId,
        progress: progressRes.data,
        weakTopics: weakRes.data,
        artifacts: artifactsRes.data,
        studyPlan: planRes.data,
        loadedAtIso: new Date().toISOString(),
      },
    };
  } catch {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      errorMessage:
        "Unable to connect to local MongoDB (`mongodb://127.0.0.1:27017/bhai`). Ensure the MongoDB service is running.",
    };
  }
}

/**
 * Loads all seeded persona snapshots from MongoDB on the server for SSR workspace hydration.
 */
export async function loadAllPersonaSnapshots(): Promise<
  LoadedWorkspaceSnapshots | FailedWorkspaceSnapshots
> {
  await connection();

  try {
    const db = await getDb();
    const rawStudents = await db
      .collection(COLLECTION_NAMES.STUDENTS)
      .find({})
      .toArray();

    if (rawStudents.length === 0) {
      return {
        ok: false,
        errorMessage:
          "No seeded student personas were found in MongoDB. Run `npm run db:seed` and refresh.",
      };
    }

    const parsedStudents = rawStudents.map((doc) => StudentSchema.parse(doc));
    parsedStudents.sort((a, b) => {
      const idxA = PERSONA_ORDER.indexOf(
        a.studentId as (typeof PERSONA_ORDER)[number]
      );
      const idxB = PERSONA_ORDER.indexOf(
        b.studentId as (typeof PERSONA_ORDER)[number]
      );
      const rankA = idxA === -1 ? 99 : idxA;
      const rankB = idxB === -1 ? 99 : idxB;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name);
    });

    const bundles: StudentSnapshotBundle[] = [];
    for (const student of parsedStudents) {
      const result = await loadPersonaSnapshotById(student.studentId);
      if (!result.ok) {
        return {
          ok: false,
          errorMessage: result.errorMessage,
        };
      }
      bundles.push(result.snapshot);
    }

    return { ok: true, personas: bundles };
  } catch {
    return {
      ok: false,
      errorMessage:
        "Unable to connect to local MongoDB (`mongodb://127.0.0.1:27017/bhai`). Ensure the MongoDB service is running.",
    };
  }
}
