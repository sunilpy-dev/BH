import { get_student_progress, get_study_plan } from "@/lib/tools";
import {
  SpecialistHandoffOutputSchema,
  type SpecialistExecutionContext,
  type SpecialistHandoffOutput,
} from "../types";
import { resolveSpecialistSubjectScope } from "./shared";

/**
 * Uzi — University & ATKT Rules Specialist.
 * Grounds response in verified student/exam records while explicitly flagging that
 * authoritative university circulars/passing-rule tables are not stored locally.
 */
export async function handleUziSpecialist(
  ctx: SpecialistExecutionContext
): Promise<SpecialistHandoffOutput> {
  const fetchProgress = ctx.deps?.getStudentProgress ?? get_student_progress;
  const fetchStudyPlan = ctx.deps?.getStudyPlan ?? get_study_plan;

  const [progressRes, planRes] = await Promise.all([
    fetchProgress({ studentId: ctx.studentId, subject: ctx.subject }),
    fetchStudyPlan({ studentId: ctx.studentId, range: "week" }),
  ]);

  const unavailableSources: string[] = [];
  if (!progressRes.ok) {
    unavailableSources.push(`Student academic profile (${progressRes.error.code})`);
  }
  if (!planRes.ok) {
    unavailableSources.push(`Study plan & exam schedule (${planRes.error.code})`);
  }

  const subjectScope = resolveSpecialistSubjectScope(progressRes, ctx.subject);
  if (subjectScope.status === "SUBJECT_NOT_FOUND") {
    return SpecialistHandoffOutputSchema.parse({
      specialist: "UZI",
      specialistLabel: "Uzi — University & ATKT Rules Specialist",
      executed: true,
      reason: ctx.reason,
      studentId: ctx.studentId,
      dataStatus: unavailableSources.length > 0 ? "PARTIAL" : "COMPLETE",
      unavailableSources,
      subjectMatched: false,
      clarificationRequired: true,
      subjectContext: null,
      summary: `Could not match requested subject "${subjectScope.requestedSubject}" to ${ctx.studentId}'s enrolled subjects; clarification and official rule verification required.`,
      verifiedFacts: [
        `Requested subject "${subjectScope.requestedSubject}" did not match any enrolled subject for student "${ctx.studentId}".`,
      ],
      guidancePoints: [
        "Ask the student to confirm the exact subject name or code before mapping exam dates or ATKT status.",
        "Remind the student to verify official ATKT ordinances with their university examination cell.",
      ],
      referencedArtifacts: [],
      authoritativeRuleVerified: false,
      verificationRequired: true,
      limitations: [
        `Subject "${subjectScope.requestedSubject}" was not found for this student; no substitute exam or subject was assumed.`,
        "No authoritative university ordinance or ATKT rule knowledge base is stored in this application.",
      ],
    });
  }

  const student = progressRes.ok ? progressRes.data.student : null;
  const matchedSubject =
    subjectScope.status === "MATCHED_SUBJECT"
      ? subjectScope.matchedSubject
      : null;

  const upcomingExams = planRes.ok ? planRes.data.upcomingExams : [];
  const relevantExam = matchedSubject
    ? upcomingExams.find((e) => e.subjectId === matchedSubject.subjectId) ?? null
    : ctx.subject
      ? null
      : upcomingExams.find((e) => e.examType === "ATKT") ??
        upcomingExams[0] ??
        null;

  const verifiedFacts: string[] = [];
  if (!progressRes.ok) {
    verifiedFacts.push(
      `Student academic record could not be retrieved (${progressRes.error.code}: ${progressRes.error.message}).`
    );
  } else if (student) {
    verifiedFacts.push(
      `Student academic record: ${student.name} (${student.studentId}), ${student.course}, Semester ${student.semester}, University: ${student.university}.`
    );
  }

  if (!planRes.ok) {
    verifiedFacts.push(
      `Exam schedule could not be retrieved (${planRes.error.code}: ${planRes.error.message}).`
    );
  } else if (relevantExam) {
    verifiedFacts.push(
      `Stored exam record: ${relevantExam.examName} (${relevantExam.examType}), scheduled ${relevantExam.examDate.slice(0, 10)} (${relevantExam.daysRemaining} day(s) remaining), status: ${relevantExam.status}.`
    );
  } else {
    verifiedFacts.push(
      "Query succeeded: no upcoming exam record matched this student/subject filter."
    );
  }

  const totalFailure = !progressRes.ok && !planRes.ok;
  const dataStatus = totalFailure
    ? "UNAVAILABLE"
    : unavailableSources.length > 0
      ? "PARTIAL"
      : "COMPLETE";

  const guidancePoints = [
    "Focus preparation on clearing the written end-semester/ATKT paper requirements for the scheduled exam date.",
    `Confirm exact ATKT passing marks, internal/external head-of-passing rules, grace marks, and carry-forward eligibility directly with ${student?.university ?? "your university"} examination circulars or college exam cell before relying on any threshold.`,
    "Do not assume uniform ATKT passing or grace-mark rules across semesters, schemes (CBCS/NEP), or autonomous colleges.",
  ];

  const limitations = [
    "No authoritative university ordinance or ATKT rule knowledge base is stored in this application.",
    "Specific passing marks, grace marks, revaluation deadlines, and KT carry-forward eligibility require official verification from the university/college exam cell.",
    ...(unavailableSources.length > 0
      ? [`Unavailable data sources: ${unavailableSources.join(", ")}.`]
      : []),
  ];

  return SpecialistHandoffOutputSchema.parse({
    specialist: "UZI",
    specialistLabel: "Uzi — University & ATKT Rules Specialist",
    executed: true,
    reason: ctx.reason,
    studentId: ctx.studentId,
    dataStatus,
    unavailableSources,
    subjectMatched: true,
    clarificationRequired: false,
    subjectContext: matchedSubject
      ? {
          subjectId: matchedSubject.subjectId,
          subjectName: matchedSubject.subjectName,
          examType: matchedSubject.examType,
          examDate: matchedSubject.examDate,
        }
      : null,
    summary: totalFailure
      ? `Uzi could not access student profile or exam records (${unavailableSources.join("; ")}), and official university ATKT regulations require external verification.`
      : `Uzi verified ${student?.university ?? "student"} exam context${relevantExam ? ` (${relevantExam.examName}, ${relevantExam.daysRemaining} day(s) left)` : ""} and flagged that official university ATKT regulations are not stored locally and require verification.`,
    verifiedFacts,
    guidancePoints,
    referencedArtifacts: [],
    authoritativeRuleVerified: false,
    verificationRequired: true,
    limitations,
  });
}
