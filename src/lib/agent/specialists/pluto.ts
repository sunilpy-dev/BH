import { get_agent_artifacts, get_student_progress } from "@/lib/tools";
import { sanitizeUntrustedText } from "../prompts";
import {
  SpecialistHandoffOutputSchema,
  type SpecialistExecutionContext,
  type SpecialistHandoffOutput,
} from "../types";
import { resolveSpecialistSubjectScope } from "./shared";

/**
 * Pluto — Study Notes Specialist.
 * Surfaces existing saved Pluto notes and BH Notes progress without claiming a new note was saved.
 */
export async function handlePlutoSpecialist(
  ctx: SpecialistExecutionContext
): Promise<SpecialistHandoffOutput> {
  const fetchArtifacts = ctx.deps?.getAgentArtifacts ?? get_agent_artifacts;
  const fetchProgress = ctx.deps?.getStudentProgress ?? get_student_progress;

  const [artifactsRes, progressRes] = await Promise.all([
    fetchArtifacts({
      studentId: ctx.studentId,
      subject: ctx.subject,
      agentType: "PLUTO",
    }),
    fetchProgress({ studentId: ctx.studentId, subject: ctx.subject }),
  ]);

  const unavailableSources: string[] = [];
  if (!artifactsRes.ok) {
    unavailableSources.push(`Pluto notes (${artifactsRes.error.code})`);
  }
  if (!progressRes.ok) {
    unavailableSources.push(`Student progress (${progressRes.error.code})`);
  }

  const subjectScope = resolveSpecialistSubjectScope(progressRes, ctx.subject);
  if (subjectScope.status === "SUBJECT_AMBIGUOUS") {
    return SpecialistHandoffOutputSchema.parse({
      specialist: "PLUTO",
      specialistLabel: "Pluto — Study Notes Specialist",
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
        `Ask the student to clarify which subject they want saved Pluto notes or BH Notes progress for: ${subjectScope.ambiguousCandidates.join(" or ")}.`,
      ],
      referencedArtifacts: [],
      artifactContentIncluded: false,
      verificationRequired: true,
      newNoteSaved: false,
      limitations: [
        `Ambiguous subject "${subjectScope.requestedSubject}" (${subjectScope.ambiguousCandidates.join(", ")}) — no substitute subject or cross-subject totals were used.`,
      ],
    });
  }

  if (subjectScope.status === "SUBJECT_NOT_FOUND") {
    return SpecialistHandoffOutputSchema.parse({
      specialist: "PLUTO",
      specialistLabel: "Pluto — Study Notes Specialist",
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
        "Ask the student to clarify which enrolled subject they want saved Pluto notes or BH Notes progress for.",
      ],
      referencedArtifacts: [],
      artifactContentIncluded: false,
      verificationRequired: true,
      newNoteSaved: false,
      limitations: [
        `Subject "${subjectScope.requestedSubject}" was not found for this student; no substitute subject or cross-subject totals were used.`,
      ],
    });
  }

  const matchedSubject =
    subjectScope.status === "MATCHED_SUBJECT"
      ? subjectScope.matchedSubject
      : null;

  const plutoNotes = artifactsRes.ok ? artifactsRes.data.artifacts : [];
  const bhNotesSummary = progressRes.ok
    ? progressRes.data.byMaterialType.find((m) => m.materialType === "BH_NOTES")
    : undefined;
  const scopePrefix = matchedSubject
    ? `${matchedSubject.subjectName} only`
    : "Overall across enrolled subjects";

  const verifiedFacts: string[] = [];
  if (!progressRes.ok) {
    verifiedFacts.push(
      `BH Notes progress could not be retrieved (${progressRes.error.code}: ${progressRes.error.message}).`
    );
  } else if (bhNotesSummary && bhNotesSummary.recordCount > 0) {
    verifiedFacts.push(
      `BH Notes completion (${scopePrefix}): ${bhNotesSummary.completed}/${bhNotesSummary.total} ${bhNotesSummary.unit} (${bhNotesSummary.completionPercentage}%), ${bhNotesSummary.remaining} ${bhNotesSummary.unit} remaining.`
    );
  } else {
    verifiedFacts.push(
      `BH Notes completion (${scopePrefix}): untracked (no stored BH Notes progress records in database).`
    );
  }

  if (!artifactsRes.ok) {
    verifiedFacts.push(
      `Saved Pluto notes could not be retrieved (${artifactsRes.error.code}: ${artifactsRes.error.message}).`
    );
  } else if (plutoNotes.length > 0) {
    for (const note of plutoNotes) {
      const safeTitle = sanitizeUntrustedText(note.title);
      const safeDescription = sanitizeUntrustedText(note.description);
      verifiedFacts.push(
        `METADATA ONLY (full saved note body not loaded in handoff): Saved Pluto note "${safeTitle}" (${note.subjectName}, saved ${note.createdAt.slice(0, 10)}): ${safeDescription}`
      );
    }
  } else {
    verifiedFacts.push("Query succeeded: 0 saved Pluto notes matched this filter.");
  }

  const totalFailure = !artifactsRes.ok && !progressRes.ok;
  const dataStatus = totalFailure
    ? "UNAVAILABLE"
    : unavailableSources.length > 0
      ? "PARTIAL"
      : "COMPLETE";

  const guidancePoints = totalFailure
    ? [
        "Report that saved Pluto notes and BH Notes progress are currently unavailable due to a data-access failure.",
      ]
    : [
        plutoNotes.length > 0
          ? `Reuse saved Pluto note "${sanitizeUntrustedText(plutoNotes[0].title)}" first before creating duplicate notes.`
          : artifactsRes.ok
            ? "No existing Pluto note matches this filter; recommend focused reading from remaining BH Notes pages."
            : "Saved Pluto notes lookup failed; avoid claiming whether saved notes exist.",
        bhNotesSummary && bhNotesSummary.remaining > 0
          ? `Prioritize covering the ${bhNotesSummary.remaining} remaining BH Notes ${bhNotesSummary.unit} (${scopePrefix}).`
          : "Keep revision notes concise and aligned to upcoming exam modules.",
      ];

  const limitations = [
    "Pluto specialist handoff surfaces saved note metadata only (full note content is not returned here); call get_agent_artifacts before quoting note body, and no new Pluto note was created or saved.",
    ...(unavailableSources.length > 0
      ? [`Unavailable data sources: ${unavailableSources.join(", ")}.`]
      : []),
  ];

  return SpecialistHandoffOutputSchema.parse({
    specialist: "PLUTO",
    specialistLabel: "Pluto — Study Notes Specialist",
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
      ? `Pluto could not access saved notes or BH Notes progress (${unavailableSources.join("; ")}).`
      : `Pluto reviewed ${artifactsRes.ok ? plutoNotes.length : "unavailable"} saved note(s) and ${progressRes.ok ? scopePrefix : "unavailable"} BH Notes progress.`,
    verifiedFacts,
    guidancePoints,
    referencedArtifacts: plutoNotes.map((note) => ({
      artifactId: note.artifactId,
      title: sanitizeUntrustedText(note.title),
      artifactType: note.artifactType,
      subjectId: note.subjectId,
      subjectName: note.subjectName,
      createdAt: note.createdAt,
    })),
    artifactContentIncluded: false,
    verificationRequired: unavailableSources.length > 0,
    newNoteSaved: false,
    limitations,
  });
}
