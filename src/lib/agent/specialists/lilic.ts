import {
  get_agent_artifacts,
  get_student_progress,
  get_weak_topics,
} from "@/lib/tools";
import { sanitizeUntrustedText } from "../prompts";
import {
  SpecialistHandoffOutputSchema,
  type SpecialistExecutionContext,
  type SpecialistHandoffOutput,
} from "../types";
import { resolveSpecialistSubjectScope } from "./shared";

/**
 * Lilic — Doubt and Concept Specialist.
 * Grounds concept guidance in the student's existing Lilic doubts, weak modules, and verified subject context.
 */
export async function handleLilicSpecialist(
  ctx: SpecialistExecutionContext
): Promise<SpecialistHandoffOutput> {
  const fetchArtifacts = ctx.deps?.getAgentArtifacts ?? get_agent_artifacts;
  const fetchWeakTopics = ctx.deps?.getWeakTopics ?? get_weak_topics;
  const fetchProgress = ctx.deps?.getStudentProgress ?? get_student_progress;

  const [artifactsRes, weakRes, progressRes] = await Promise.all([
    fetchArtifacts({
      studentId: ctx.studentId,
      subject: ctx.subject,
      agentType: "LILIC",
    }),
    fetchWeakTopics({ studentId: ctx.studentId, subject: ctx.subject }),
    fetchProgress({ studentId: ctx.studentId, subject: ctx.subject }),
  ]);

  const unavailableSources: string[] = [];
  if (!artifactsRes.ok) {
    unavailableSources.push(`Lilic artifacts (${artifactsRes.error.code})`);
  }
  if (!weakRes.ok) {
    unavailableSources.push(`Weak topics (${weakRes.error.code})`);
  }
  if (!progressRes.ok) {
    unavailableSources.push(`Student progress (${progressRes.error.code})`);
  }

  const subjectScope = resolveSpecialistSubjectScope(progressRes, ctx.subject);
  if (subjectScope.status === "SUBJECT_AMBIGUOUS") {
    return SpecialistHandoffOutputSchema.parse({
      specialist: "LILIC",
      specialistLabel: "Lilic — Doubt & Concept Specialist",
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
        `Ask the student to clarify which subject they mean before referencing subject-specific doubts or weak topics: ${subjectScope.ambiguousCandidates.join(" or ")}.`,
      ],
      referencedArtifacts: [],
      artifactContentIncluded: false,
      verificationRequired: true,
      limitations: [
        `Ambiguous subject "${subjectScope.requestedSubject}" (${subjectScope.ambiguousCandidates.join(", ")}) — no substitute subject was assumed.`,
      ],
    });
  }

  if (subjectScope.status === "SUBJECT_NOT_FOUND") {
    return SpecialistHandoffOutputSchema.parse({
      specialist: "LILIC",
      specialistLabel: "Lilic — Doubt & Concept Specialist",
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
        `Ask the student to clarify which subject they mean before referencing subject-specific doubts or weak topics.`,
      ],
      referencedArtifacts: [],
      artifactContentIncluded: false,
      verificationRequired: true,
      limitations: [
        `Subject "${subjectScope.requestedSubject}" was not found for this student; no substitute subject was assumed.`,
      ],
    });
  }

  const matchedSubject =
    subjectScope.status === "MATCHED_SUBJECT"
      ? subjectScope.matchedSubject
      : null;

  const lilicArtifacts = artifactsRes.ok ? artifactsRes.data.artifacts : [];
  const weakTopics = weakRes.ok ? weakRes.data.weakTopics.slice(0, 3) : [];

  const verifiedFacts: string[] = [];
  if (!artifactsRes.ok) {
    verifiedFacts.push(
      `Saved Lilic doubt artifacts could not be retrieved (${artifactsRes.error.code}: ${artifactsRes.error.message}).`
    );
  } else if (lilicArtifacts.length > 0) {
    for (const art of lilicArtifacts) {
      const safeTitle = sanitizeUntrustedText(art.title);
      const safeDescription = sanitizeUntrustedText(art.description);
      verifiedFacts.push(
        `METADATA ONLY (full saved doubt body not loaded in handoff): Existing Lilic doubt "${safeTitle}" (${art.subjectName}, saved ${art.createdAt.slice(0, 10)}): ${safeDescription}`
      );
    }
  } else {
    verifiedFacts.push("Query succeeded: 0 prior saved Lilic doubt artifacts matched this filter.");
  }

  if (!weakRes.ok) {
    verifiedFacts.push(
      `Weak-topic scores could not be retrieved (${weakRes.error.code}: ${weakRes.error.message}).`
    );
  } else {
    for (const weak of weakTopics) {
      verifiedFacts.push(
        `Weak topic context (${weak.subjectName}): Module ${weak.moduleNumber} ${weak.moduleName} (${weak.topicName}) — quiz ${weak.quizScore ?? "N/A"}%, priority ${weak.weaknessPriority}.`
      );
    }
  }

  const totalFailure = !artifactsRes.ok && !weakRes.ok && !progressRes.ok;
  const dataStatus = totalFailure
    ? "UNAVAILABLE"
    : unavailableSources.length > 0
      ? "PARTIAL"
      : "COMPLETE";

  const scopeLabel = matchedSubject
    ? matchedSubject.subjectName
    : "all enrolled subjects";

  const guidancePoints = totalFailure
    ? [
        "Report that student doubt history, weak topics, and subject data are currently unavailable due to a data-access failure.",
        "Offer general conceptual clarification only without claiming any stored student scores or saved doubts.",
      ]
    : [
        `Address the core concept directly in the context of ${scopeLabel}: "${sanitizeUntrustedText(ctx.question)}".`,
        lilicArtifacts.length > 0
          ? `Connect the explanation with saved Lilic doubt "${sanitizeUntrustedText(lilicArtifacts[0].title)}" to reinforce continuity.`
          : artifactsRes.ok
            ? "Break down the concept step-by-step from definitions to a worked example without inventing course records."
            : "Saved doubt history was unavailable; focus on clear step-by-step conceptual explanation without guessing prior doubts.",
        weakTopics.length > 0
          ? `Prioritize clarifying prerequisites tied to ${weakTopics[0].moduleName} (${weakTopics[0].topicName}).`
          : "End with a quick self-check question to confirm conceptual clarity.",
      ];

  const limitations = [
    "Lilic specialist handoff surfaces saved doubt metadata only (full doubt body is not loaded unless fetched via get_agent_artifacts); no new doubt artifact was persisted in this turn.",
    ...(unavailableSources.length > 0
      ? [`Unavailable data sources: ${unavailableSources.join(", ")}.`]
      : []),
  ];

  return SpecialistHandoffOutputSchema.parse({
    specialist: "LILIC",
    specialistLabel: "Lilic — Doubt & Concept Specialist",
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
      ? `Lilic could not access stored artifacts, weak topics, or progress (${unavailableSources.join("; ")}).`
      : `Lilic reviewed ${artifactsRes.ok ? lilicArtifacts.length : "unavailable"} doubt artifact(s) and ${weakRes.ok ? weakTopics.length : "unavailable"} weak-topic record(s) across ${scopeLabel}.`,
    verifiedFacts,
    guidancePoints,
    referencedArtifacts: lilicArtifacts.map((art) => ({
      artifactId: art.artifactId,
      title: sanitizeUntrustedText(art.title),
      artifactType: art.artifactType,
      subjectId: art.subjectId,
      subjectName: art.subjectName,
      createdAt: art.createdAt,
    })),
    artifactContentIncluded: false,
    verificationRequired: unavailableSources.length > 0,
    limitations,
  });
}
