import type {
  StudentSnapshotBundle,
  UiActionCardPayload,
  UiChatMessage,
  UiSpecialistHandoff,
  UiToolStep,
  UiTraceView,
} from "@/lib/types/workspace";

function findMentionedSubject(
  prompt: string,
  persona: StudentSnapshotBundle,
  preferredSubjectId?: string
) {
  const normalized = prompt.toLowerCase();
  const matched = persona.progress.subjects.find(
    (subject) =>
      normalized.includes(subject.subjectName.toLowerCase()) ||
      normalized.includes(subject.subjectCode.toLowerCase()) ||
      normalized.includes(subject.subjectId.toLowerCase())
  );
  if (matched) {
    return matched;
  }
  return (
    persona.progress.subjects.find(
      (subject) => subject.subjectId === preferredSubjectId
    ) ?? persona.progress.subjects[0]
  );
}

/**
 * Generates an honest Phase 4 UI preview reply grounded strictly in the
 * persona's loaded MongoDB snapshot. Never executes LLM calls or DB writes.
 */
export function buildPhase4PreviewResponse(
  prompt: string,
  persona: StudentSnapshotBundle,
  preferredSubjectId?: string
): UiChatMessage {
  const nowIso = new Date().toISOString();
  const normalized = prompt.toLowerCase();
  const focusSubject = findMentionedSubject(
    prompt,
    persona,
    preferredSubjectId
  );

  const student = persona.progress.student;
  const subjectWeak = focusSubject
    ? persona.weakTopics.weakTopics.filter(
        (topic) => topic.subjectId === focusSubject.subjectId
      )
    : persona.weakTopics.weakTopics;
  const weakList =
    subjectWeak.length > 0 ? subjectWeak : persona.weakTopics.weakTopics;

  const subjectArtifacts = focusSubject
    ? persona.artifacts.artifacts.filter(
        (artifact) => artifact.subjectId === focusSubject.subjectId
      )
    : persona.artifacts.artifacts;
  const relevantArtifacts =
    subjectArtifacts.length > 0
      ? subjectArtifacts
      : persona.artifacts.artifacts;

  const plutoNote = relevantArtifacts.find(
    (artifact) =>
      artifact.agentType === "PLUTO" && artifact.artifactType === "NOTES"
  );
  const kabirPack = relevantArtifacts.find(
    (artifact) =>
      artifact.agentType === "KABIR" &&
      (artifact.artifactType === "QBANK" ||
        artifact.artifactType === "PYQ_PACK" ||
        artifact.artifactType === "VIVA_IMP" ||
        artifact.artifactType === "FORMULA_LIST")
  );
  const lilicDoubt = relevantArtifacts.find(
    (artifact) => artifact.agentType === "LILIC"
  );

  const isAtktOrRuleQuery =
    normalized.includes("atkt") ||
    normalized.includes("rule") ||
    normalized.includes("grace") ||
    normalized.includes("passing");
  const isArtifactQuery =
    normalized.includes("note") ||
    normalized.includes("kabir") ||
    normalized.includes("pluto") ||
    normalized.includes("pack") ||
    normalized.includes("pyq");
  const isWeakQuery =
    normalized.includes("weak") ||
    normalized.includes("fix") ||
    normalized.includes("score");
  const isPlanQuery =
    normalized.includes("plan") ||
    normalized.includes("3 day") ||
    normalized.includes("next") ||
    normalized.includes("how much");

  const toolSteps: UiToolStep[] = [
    {
      stepId: "step-progress",
      toolName: "get_student_progress",
      label: "Checking student progress",
      kind: "tool",
      status: "completed",
    },
    {
      stepId: "step-weak",
      toolName: "get_weak_topics",
      label: "Analyzing weak modules",
      kind: "tool",
      status: "completed",
    },
  ];

  const handoffs: UiSpecialistHandoff[] = [];
  const actionCards: UiActionCardPayload[] = [];
  const lines: string[] = [];

  lines.push(
    `[Phase 4 UI Preview — grounded in ${student.name}'s MongoDB snapshot; live OpenRouter streaming activates in Phase 5]`
  );
  lines.push("");

  if (isAtktOrRuleQuery) {
    toolSteps.push({
      stepId: "step-plan",
      toolName: "get_study_plan",
      label: "Checking exam & ATKT dates",
      kind: "tool",
      status: "completed",
    });
    toolSteps.push({
      stepId: "step-uzi",
      toolName: "uzi_specialist",
      label: "Consulting Uzi (University Rules)",
      kind: "handoff",
      status: "completed",
    });

    handoffs.push({
      handoffId: "handoff-uzi",
      specialist: "UZI",
      specialistLabel: "Uzi",
      reason: `Routing ${focusSubject?.subjectName ?? "ATKT"} rule and passing-criteria guidance to Uzi.`,
      status: "completed",
      verificationRequired: true,
      summary:
        "No verified university circular database is stored locally; Uzi separates verified exam dates from rules that require official circular confirmation.",
    });

    const exam = persona.studyPlan.upcomingExams.find(
      (item) => item.subjectId === focusSubject?.subjectId
    ) ?? persona.studyPlan.upcomingExams[0];

    if (exam) {
      lines.push(
        `Verified from ${student.name}'s schedule: ${exam.examName} (${exam.subjectName}, ${exam.examType}) is in ${exam.daysRemaining} day(s).`
      );
    }
    if (weakList[0]) {
      lines.push(
        `Academic priority to maximize marks: focus first on ${weakList[0].topicName} (${weakList[0].quizScore ?? "unscored"}% quiz score in ${weakList[0].subjectName} Module ${weakList[0].moduleNumber}).`
      );
    }
    lines.push(
      `Important limitation: specific passing marks, grace-mark eligibility, and ATKT carry-forward rules for ${student.university} are not stored as an authoritative rule base in this app—verify those directly against your latest university circular.`
    );

    actionCards.push({
      actionType: "ASK_UZI_RULE",
      mutated: false,
      consulted: false,
      handoffRequest: {
        targetSpecialist: "UZI",
        status: "HANDOFF_REQUESTED",
        studentId: student.studentId,
        university: student.university,
        course: student.course,
        semester: student.semester,
        subjectId: focusSubject?.subjectId ?? null,
        subjectName: focusSubject?.subjectName ?? null,
        question: prompt,
      },
    });
  } else if (isArtifactQuery) {
    toolSteps.push({
      stepId: "step-artifacts",
      toolName: "get_agent_artifacts",
      label: "Searching saved Pluto & Kabir work",
      kind: "tool",
      status: "completed",
    });

    if (plutoNote) {
      toolSteps.push({
        stepId: "step-pluto",
        toolName: "pluto_specialist",
        label: "Consulting Pluto",
        kind: "handoff",
        status: "completed",
      });
      handoffs.push({
        handoffId: "handoff-pluto",
        specialist: "PLUTO",
        specialistLabel: "Pluto",
        reason: `Surfacing existing Pluto notes for ${plutoNote.subjectName}.`,
        status: "completed",
      });
    }

    if (kabirPack) {
      toolSteps.push({
        stepId: "step-kabir",
        toolName: "kabir_specialist",
        label: "Consulting Kabir",
        kind: "handoff",
        status: "completed",
      });
      handoffs.push({
        handoffId: "handoff-kabir",
        specialist: "KABIR",
        specialistLabel: "Kabir",
        reason: `Surfacing saved ${kabirPack.artifactType} pack for ${kabirPack.subjectName}.`,
        status: "completed",
      });
    }

    if (relevantArtifacts.length === 0) {
      lines.push(
        `No saved Pluto, Kabir, or Lilic artifacts were found for ${focusSubject?.subjectName ?? student.name}.`
      );
    } else {
      lines.push(
        `Found ${relevantArtifacts.length} saved artifact(s) for ${focusSubject?.subjectName ?? student.name}:`
      );
      for (const art of relevantArtifacts) {
        lines.push(`- [${art.agentType} · ${art.artifactType}] ${art.title}`);
      }
    }
  } else if (isWeakQuery) {
    if (lilicDoubt) {
      toolSteps.push({
        stepId: "step-lilic",
        toolName: "lilic_specialist",
        label: "Consulting Lilic",
        kind: "handoff",
        status: "completed",
      });
      handoffs.push({
        handoffId: "handoff-lilic",
        specialist: "LILIC",
        specialistLabel: "Lilic",
        reason: `Checking saved concept doubts (${lilicDoubt.title}).`,
        status: "completed",
      });
    }

    if (weakList.length > 0) {
      lines.push(`Weakest modules recorded for ${student.name}:`);
      for (const topic of weakList.slice(0, 3)) {
        lines.push(
          `- #${topic.rank} ${topic.topicName} (${topic.subjectName} · Module ${topic.moduleNumber}): quiz ${topic.quizScore ?? "N/A"}%${topic.labScore !== null ? `, lab ${topic.labScore}%` : ""} [${topic.weaknessPriority}]`
        );
      }
    } else {
      lines.push(`No weak scored modules recorded for ${student.name}.`);
    }

    if (persona.weakTopics.unattemptedTopics.length > 0) {
      lines.push(
        `Note: ${persona.weakTopics.unattemptedTopics.length} unattempted topic(s) are tracked separately and not ranked as 0%.`
      );
    }
  } else {
    toolSteps.push({
      stepId: "step-plan",
      toolName: "get_study_plan",
      label: "Preparing study plan snapshot",
      kind: "tool",
      status: "completed",
    });

    if (focusSubject) {
      lines.push(
        `${focusSubject.subjectName} (${focusSubject.subjectCode}) overall completion: ${focusSubject.averageCompletionPercentage}%.`
      );
      for (const mat of focusSubject.materials) {
        const detail =
          typeof mat.totalPages === "number"
            ? `${mat.completedPages ?? 0}/${mat.totalPages} pages (${mat.remainingCount} remaining)`
            : `${mat.completedItems ?? 0}/${mat.totalItems ?? 0} items (${mat.remainingCount} remaining)`;
        lines.push(`- ${mat.materialName}: ${mat.completionPercentage}% (${detail})`);
      }
    }

    if (weakList[0]) {
      lines.push(
        `Top priority gap: ${weakList[0].topicName} (${weakList[0].quizScore ?? "N/A"}% quiz score).`
      );
    }

    if (persona.studyPlan.overdueTasks.length > 0) {
      lines.push(
        `Overdue item to clear first: "${persona.studyPlan.overdueTasks[0].title}" (${persona.studyPlan.overdueTasks[0].durationMinutes} min).`
      );
    }

    if (persona.progress.readingHoursVsTarget.actualReadingHours === null) {
      lines.push(
        `Daily study target is ${student.dailyStudyTargetHours} hrs/day (actual logged reading hours are unavailable in the current schema).`
      );
    }

    if (isPlanQuery && focusSubject) {
      actionCards.push({
        actionType: "SCHEDULE_REVISION",
        mutated: false,
        previewOnly: true,
        subjectId: focusSubject.subjectId,
        subjectName: focusSubject.subjectName,
        title: `Revise ${weakList[0]?.topicName ?? focusSubject.subjectName}`,
        description: `Preview 45-minute focused revision block grounded in ${student.name}'s snapshot (persists in Phase 5).`,
        scheduledDateLabel: "Tomorrow (Preview)",
        durationMinutes: 45,
        priority: focusSubject.examType === "ATKT" ? "CRITICAL" : "HIGH",
      });
    }
  }

  if (plutoNote) {
    actionCards.push({
      actionType: "OPEN_PLUTO_NOTE",
      mutated: false,
      card: {
        label: "Open Pluto Note",
        artifactId: plutoNote.artifactId,
        agentType: "PLUTO",
        artifactType: "NOTES",
        subjectId: plutoNote.subjectId,
        subjectName: plutoNote.subjectName,
        title: plutoNote.title,
        description: plutoNote.description,
        ...(plutoNote.module ? { module: plutoNote.module } : {}),
        createdAt: plutoNote.createdAt,
        content: plutoNote.content,
      },
    });
  }

  if (kabirPack) {
    const kabirType =
      kabirPack.artifactType === "QBANK" ||
      kabirPack.artifactType === "PYQ_PACK" ||
      kabirPack.artifactType === "VIVA_IMP" ||
      kabirPack.artifactType === "FORMULA_LIST"
        ? kabirPack.artifactType
        : "QBANK";

    actionCards.push({
      actionType: "OPEN_KABIR_PACK",
      mutated: false,
      card: {
        label: `Open Kabir ${kabirType}`,
        artifactId: kabirPack.artifactId,
        agentType: "KABIR",
        artifactType: kabirType,
        subjectId: kabirPack.subjectId,
        subjectName: kabirPack.subjectName,
        title: kabirPack.title,
        description: kabirPack.description,
        ...(kabirPack.module ? { module: kabirPack.module } : {}),
        createdAt: kabirPack.createdAt,
        content: kabirPack.content,
      },
    });
  }

  if (focusSubject && weakList[0] && actionCards.length < 3) {
    actionCards.push({
      actionType: "START_QUIZ",
      mutated: false,
      executed: false,
      card: {
        label: "Preview Practice Quiz",
        studentId: student.studentId,
        subjectId: focusSubject.subjectId,
        subjectName: focusSubject.subjectName,
        moduleNumber: weakList[0].moduleNumber,
        moduleName: weakList[0].moduleName,
        topicName: weakList[0].topicName,
        linkedQBankArtifactId: kabirPack?.artifactId ?? null,
        linkedQBankTitle: kabirPack?.title ?? null,
        note: "Interactive quiz execution connects in Phase 5.",
      },
    });
  }

  toolSteps.push({
    stepId: "step-gen",
    toolName: "preview_synthesis",
    label: "Formatted grounded snapshot preview",
    kind: "generation",
    status: "completed",
  });

  const trace: UiTraceView = {
    traceId: `preview-trace-${Date.now()}`,
    studentId: student.studentId,
    conversationId: `preview-conv-${student.studentId}`,
    userIntent: isAtktOrRuleQuery
      ? "ATKT_RULE_OR_STRATEGY"
      : isArtifactQuery
        ? "ARTIFACT_LOOKUP"
        : isWeakQuery
          ? "WEAK_TOPIC_DIAGNOSIS"
          : "STUDY_PLAN_GUIDANCE",
    toolsCalled: toolSteps
      .filter((step) => step.kind === "tool")
      .map((step) => ({
        toolName: step.toolName,
        argsSummary: {
          studentId: student.studentId,
          ...(focusSubject ? { subjectId: focusSubject.subjectId } : {}),
        },
        status: "success" as const,
      })),
    specialistHandoffs: handoffs.map((handoff) => ({
      specialist: handoff.specialist,
      reason: handoff.reason,
      subjectId: focusSubject?.subjectId ?? null,
      status: "success" as const,
    })),
    primaryModel: "Phase 4 UI Preview (not called)",
    successfulModel: null,
    totalLatencyMs: null,
    tokenUsage: null,
    estimatedCostUsd: null,
    costStatus: "UNAVAILABLE",
    fallbackTriggered: null,
    status: "success",
    isPreviewPlaceholder: true,
    previewNote:
      "Phase 4 presentation preview: real OpenRouter latency, token counts, USD cost, fallback state, and MongoDB agent_traces persistence activate in Phase 5.",
    createdAt: nowIso,
  };

  return {
    id: `assistant-${Date.now()}`,
    role: "assistant",
    content: lines.join("\n"),
    timestampIso: nowIso,
    isPreview: true,
    toolSteps,
    handoffs,
    actionCards,
    trace,
  };
}
