import { get_agent_artifacts, get_student_progress } from "@/lib/tools";
import { sanitizeUntrustedText } from "../prompts";
import {
  SpecialistHandoffOutputSchema,
  type SpecialistExecutionContext,
  type SpecialistHandoffOutput,
} from "../types";
import { resolveSpecialistSubjectScope } from "./shared";

/**
 * Kabir — Question Bank, PYQ, VIVA IMP & Formula List Specialist.
 */
export async function handleKabirSpecialist(
  ctx: SpecialistExecutionContext
): Promise<SpecialistHandoffOutput> {
  const fetchArtifacts = ctx.deps?.getAgentArtifacts ?? get_agent_artifacts;
  const fetchProgress = ctx.deps?.getStudentProgress ?? get_student_progress;

  const [artifactsRes, progressRes] = await Promise.all([
    fetchArtifacts({
      studentId: ctx.studentId,
      subject: ctx.subject,
      agentType: "KABIR",
    }),
    fetchProgress({ studentId: ctx.studentId, subject: ctx.subject }),
  ]);

  const unavailableSources: string[] = [];
  if (!artifactsRes.ok) {
    unavailableSources.push(`Kabir artifacts (${artifactsRes.error.code})`);
  }
  if (!progressRes.ok) {
    unavailableSources.push(`Student progress (${progressRes.error.code})`);
  }

  const subjectScope = resolveSpecialistSubjectScope(progressRes, ctx.subject);
  if (subjectScope.status === "SUBJECT_AMBIGUOUS") {
    return SpecialistHandoffOutputSchema.parse({
      specialist: "KABIR",
      specialistLabel: "Kabir — QBank, PYQ & VIVA IMP Specialist",
      executed: true,
      reason: ctx.reason,
      studentId: ctx.studentId,
      dataStatus: unavailableSources.length > 0 ? "PARTIAL" : "COMPLETE",
      unavailableSources,
      subjectMatched: false,
      clarificationRequired: true,
      subjectContext: null,
      summary: `Requested subject "${subjectScope.requestedSubject}" is ambiguous (${subjectScope.ambiguousCandidates.join(", ")}); clarification required.`,
      verifiedFacts: [
        `Requested subject "${subjectScope.requestedSubject}" matched multiple enrolled subjects for student "${ctx.studentId}": ${subjectScope.ambiguousCandidates.join(", ")}.`,
      ],
      guidancePoints: [
        `Ask the student to clarify which subject they want Kabir packs or PYQ/QBank progress for: ${subjectScope.ambiguousCandidates.join(" or ")}.`,
      ],
      referencedArtifacts: [],
      artifactContentIncluded: false,
      verificationRequired: true,
      limitations: [
        `Ambiguous subject "${subjectScope.requestedSubject}" (${subjectScope.ambiguousCandidates.join(", ")}) — no substitute subject or cross-subject totals were used.`,
      ],
    });
  }

  if (subjectScope.status === "SUBJECT_NOT_FOUND") {
    return SpecialistHandoffOutputSchema.parse({
      specialist: "KABIR",
      specialistLabel: "Kabir — QBank, PYQ & VIVA IMP Specialist",
      executed: true,
      reason: ctx.reason,
      studentId: ctx.studentId,
      dataStatus: unavailableSources.length > 0 ? "PARTIAL" : "COMPLETE",
      unavailableSources,
      subjectMatched: false,
      clarificationRequired: true,
      subjectContext: null,
      summary: `Could not match requested subject "${subjectScope.requestedSubject}" to ${ctx.studentId}'s enrolled subjects; clarification required.`,
      verifiedFacts: [
        `Requested subject "${subjectScope.requestedSubject}" did not match any enrolled subject for student "${ctx.studentId}".`,
      ],
      guidancePoints: [
        "Ask the student to clarify which enrolled subject they want Kabir packs or PYQ/QBank progress for.",
      ],
      referencedArtifacts: [],
      artifactContentIncluded: false,
      verificationRequired: true,
      limitations: [
        `Subject "${subjectScope.requestedSubject}" was not found for this student; no substitute subject or cross-subject totals were used.`,
      ],
    });
  }

  const matchedSubject =
    subjectScope.status === "MATCHED_SUBJECT"
      ? subjectScope.matchedSubject
      : null;

  const kabirArtifacts = artifactsRes.ok ? artifactsRes.data.artifacts : [];
  const scopePrefix = matchedSubject
    ? `${matchedSubject.subjectName} only`
    : "Overall across enrolled subjects";

  const verifiedFacts: string[] = [];
  if (!progressRes.ok) {
    verifiedFacts.push(
      `PYQ/QBank/VIVA progress could not be retrieved (${progressRes.error.code}: ${progressRes.error.message}).`
    );
  } else {
    for (const typeName of ["PYQ", "QBANK", "VIVA_IMP"] as const) {
      const summary = progressRes.data.byMaterialType.find(
        (m) => m.materialType === typeName
      );
      if (summary && summary.recordCount > 0) {
        verifiedFacts.push(
          `${typeName} (${scopePrefix}): ${summary.completed}/${summary.total} ${summary.unit} completed (${summary.completionPercentage}%), ${summary.remaining} remaining.`
        );
      } else {
        verifiedFacts.push(
          `${typeName} (${scopePrefix}): untracked (no stored progress records in database).`
        );
      }
    }
  }

  if (!artifactsRes.ok) {
    verifiedFacts.push(
      `Saved Kabir packs could not be retrieved (${artifactsRes.error.code}: ${artifactsRes.error.message}).`
    );
  } else if (kabirArtifacts.length > 0) {
    for (const pack of kabirArtifacts) {
      const safeTitle = sanitizeUntrustedText(pack.title);
      const safeDescription = sanitizeUntrustedText(pack.description);
      verifiedFacts.push(
        `METADATA ONLY (full saved content not loaded in handoff): Existing Kabir ${pack.artifactType} "${safeTitle}" (${pack.subjectName}, saved ${pack.createdAt.slice(0, 10)}): ${safeDescription}`
      );
    }
  } else {
    verifiedFacts.push("Query succeeded: 0 saved Kabir packs matched this filter.");
  }

  const totalFailure = !artifactsRes.ok && !progressRes.ok;
  const dataStatus = totalFailure
    ? "UNAVAILABLE"
    : unavailableSources.length > 0
      ? "PARTIAL"
      : "COMPLETE";

  const guidancePoints = totalFailure
    ? [
        "Report that Kabir QBank/PYQ packs and progress could not be retrieved due to a data-access failure.",
      ]
    : [
        kabirArtifacts.length > 0
          ? `Start practice immediately with saved Kabir pack "${sanitizeUntrustedText(kabirArtifacts[0].title)}".`
          : artifactsRes.ok
            ? "No saved Kabir pack exists for this filter; focus on remaining PYQ/QBank material items."
            : "Saved Kabir pack lookup failed; avoid claiming whether packs exist until database access is restored.",
        "Practice timed past-paper questions and verify step-wise derivations before attempting full mocks.",
      ];

  const limitations = [
    "Kabir specialist handoff surfaces artifact metadata (title/description/ID) without full saved QBank/PYQ content; call get_agent_artifacts before quoting specific stored questions, and never claim newly generated practice questions are official university PYQs.",
    ...(unavailableSources.length > 0
      ? [`Unavailable data sources: ${unavailableSources.join(", ")}.`]
      : []),
  ];

  return SpecialistHandoffOutputSchema.parse({
    specialist: "KABIR",
    specialistLabel: "Kabir — QBank, PYQ & VIVA IMP Specialist",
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
      ? `Kabir could not access stored practice packs or progress (${unavailableSources.join("; ")}).`
      : `Kabir reviewed ${artifactsRes.ok ? kabirArtifacts.length : "unavailable"} saved pack(s) and ${progressRes.ok ? scopePrefix : "unavailable"} completion metrics.`,
    verifiedFacts,
    guidancePoints,
    referencedArtifacts: kabirArtifacts.map((pack) => ({
      artifactId: pack.artifactId,
      title: sanitizeUntrustedText(pack.title),
      artifactType: pack.artifactType,
      subjectId: pack.subjectId,
      subjectName: pack.subjectName,
      createdAt: pack.createdAt,
    })),
    artifactContentIncluded: false,
    verificationRequired: unavailableSources.length > 0,
    limitations,
  });
}
