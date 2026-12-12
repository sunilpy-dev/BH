import type { GetStudentProgressResult } from "@/lib/tools";

export type SpecialistSubjectScope =
  | {
      status: "LOOKUP_FAILED";
      errorCode: string;
      errorMessage: string;
    }
  | {
      status: "SUBJECT_NOT_FOUND";
      requestedSubject: string;
      enrolledSubjectNames: string[];
    }
  | {
      status: "MATCHED_SUBJECT";
      matchedSubject: Extract<
        GetStudentProgressResult,
        { ok: true }
      >["data"]["subjects"][number];
      progressData: Extract<GetStudentProgressResult, { ok: true }>["data"];
    }
  | {
      status: "ALL_SUBJECTS";
      progressData: Extract<GetStudentProgressResult, { ok: true }>["data"];
    };

/**
 * Resolves the requested subject strictly against the student's progress query result
 * without silently falling back to `subjects[0]`.
 */
export function resolveSpecialistSubjectScope(
  progressRes: GetStudentProgressResult,
  requestedSubject?: string
): SpecialistSubjectScope {
  if (!progressRes.ok) {
    return {
      status: "LOOKUP_FAILED",
      errorCode: progressRes.error.code,
      errorMessage: progressRes.error.message,
    };
  }

  const data = progressRes.data;
  const trimmedRequest = requestedSubject?.trim();

  if (trimmedRequest) {
    const matchedId = data.subjectFilter.matchedSubjectId;
    if (!matchedId) {
      return {
        status: "SUBJECT_NOT_FOUND",
        requestedSubject: trimmedRequest,
        enrolledSubjectNames: data.subjects.map((s) => s.subjectName),
      };
    }

    const matchedSubject = data.subjects.find(
      (s) => s.subjectId === matchedId
    );
    if (!matchedSubject) {
      return {
        status: "SUBJECT_NOT_FOUND",
        requestedSubject: trimmedRequest,
        enrolledSubjectNames: data.subjects.map((s) => s.subjectName),
      };
    }

    return {
      status: "MATCHED_SUBJECT",
      matchedSubject,
      progressData: data,
    };
  }

  return {
    status: "ALL_SUBJECTS",
    progressData: data,
  };
}
