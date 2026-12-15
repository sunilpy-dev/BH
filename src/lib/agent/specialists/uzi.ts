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
  if (subjectScope.status === "SUBJECT_AMBIGUOUS") {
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
      summary: `Requested subject "${subjectScope.requestedSubject}" is ambiguous (${subjectScope.ambiguousCandidates.join(", ")}); clarification required before mapping ATKT/exam dates.`,
      verifiedFacts: [
        `Requested subject "${subjectScope.requestedSubject}" matched multiple enrolled subjects for student "${ctx.studentId}": ${subjectScope.ambiguousCandidates.join(", ")}.`,
      ],
      guidancePoints: [
        `Ask the student to clarify which exact subject they mean: ${subjectScope.ambiguousCandidates.join(" or ")}.`,
        "Remind the student to verify official ATKT ordinances with their university examination cell.",
      ],
      referencedArtifacts: [],
      artifactContentIncluded: false,
      authoritativeRuleVerified: false,
      verificationRequired: true,
      limitations: [
        `Ambiguous subject "${subjectScope.requestedSubject}" (${subjectScope.ambiguousCandidates.join(", ")}) — no exam or subject was guessed.`,
        "No authoritative university ordinance or ATKT rule knowledge base is stored in this application.",
      ],
    });
  }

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
      artifactContentIncluded: false,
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
  const pastOrCompletedExamCount = planRes.ok
    ? planRes.data.examSummary?.pastOrCompletedCount ?? 0
    : 0;
  const atktExams = upcomingExams.filter((e) => e.examType === "ATKT");
  const relevantExam = matchedSubject
    ? upcomingExams.find((e) => e.subjectId === matchedSubject.subjectId) ?? null
    : ctx.subject
      ? null
      : atktExams.length === 1
        ? atktExams[0]
        : null;
  const examClarificationNeeded =
    !matchedSubject &&
    !ctx.subject &&
    !relevantExam &&
    (atktExams.length > 1 || (atktExams.length === 0 && upcomingExams.length > 0));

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
  } else if (!matchedSubject && !ctx.subject && atktExams.length > 1) {
    verifiedFacts.push(
      `Multiple upcoming ATKT exams exist (${atktExams
        .map((e) => `${e.subjectName} on ${e.examDate.slice(0, 10)}`)
        .join("; ")}); clarification required to pick a single subject.`
    );
  } else if (!matchedSubject && !ctx.subject && upcomingExams.length > 0) {
    verifiedFacts.push(
      `No upcoming ATKT exam is scheduled; ${upcomingExams.length} upcoming non-ATKT exam(s) exist (${upcomingExams
        .map((e) => `${e.subjectName} (${e.examType}) on ${e.examDate.slice(0, 10)}`)
        .join("; ")}).`
    );
  } else {
    verifiedFacts.push(
      pastOrCompletedExamCount > 0
        ? `Query succeeded: 0 upcoming exams matched this student/subject filter (${pastOrCompletedExamCount} past or completed exam record(s) exist in history).`
        : "Query succeeded: no upcoming or historical exam record matched this student/subject filter."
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
    clarificationRequired: examClarificationNeeded,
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
      : examClarificationNeeded
        ? `Uzi verified ${student?.university ?? "student"} academic context, noted ${atktExams.length} upcoming ATKT exam(s) and ${upcomingExams.length} total upcoming exam(s), and flagged that subject clarification and official university circular verification are required.`
        : `Uzi verified ${student?.university ?? "student"} exam context${relevantExam ? ` (${relevantExam.examName}, ${relevantExam.daysRemaining} day(s) left)` : ""} and flagged that official university ATKT regulations are not stored locally and require verification.`,
    verifiedFacts,
    guidancePoints: [
      ...(examClarificationNeeded
        ? [
            "Ask the student which specific enrolled subject/exam they want ATKT or exam guidance for instead of assuming one.",
          ]
        : []),
      ...guidancePoints,
    ],
    referencedArtifacts: [],
    artifactContentIncluded: false,
    authoritativeRuleVerified: false,
    verificationRequired: true,
    limitations,
  });
}
