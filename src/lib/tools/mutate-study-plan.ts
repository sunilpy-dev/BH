import { createHash } from "node:crypto";
import { z } from "zod";
import {
  AgentArtifactSchema,
  COLLECTION_NAMES,
  identifierSchema,
  ModulePerformanceSchema,
  nonEmptyString,
  StudyTaskSchema,
  TaskPrioritySchema,
  TaskSourceSchema,
  TaskStatusSchema,
  type AgentArtifact,
  type ModulePerformance,
  type StudyTask,
  type Subject,
} from "@/lib/schemas";
import {
  createToolResultSchema,
  findStudentById,
  findStudentSubjects,
  formatZodIssues,
  getVerifiedDb,
  mapSafeToolError,
  toolFailure,
  toolSuccess,
  type ToolResult,
} from "./shared";

const time24hSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "startTime must be in HH:MM 24-hour format");

export const ScheduleRevisionActionSchema = z.object({
  type: z.literal("SCHEDULE_REVISION"),
  subjectId: identifierSchema,
  title: nonEmptyString,
  description: nonEmptyString,
  scheduledDate: z.union([z.date(), nonEmptyString]),
  durationMinutes: z.number().int().min(5).max(480),
  priority: TaskPrioritySchema.default("HIGH"),
  startTime: time24hSchema.optional(),
  idempotencyKey: identifierSchema.optional(),
});

export const OpenPlutoNoteActionSchema = z.object({
  type: z.literal("OPEN_PLUTO_NOTE"),
  artifactId: identifierSchema,
});

export const OpenKabirPackActionSchema = z.object({
  type: z.literal("OPEN_KABIR_PACK"),
  artifactId: identifierSchema,
});

export const StartQuizActionSchema = z.object({
  type: z.literal("START_QUIZ"),
  subjectId: identifierSchema,
  moduleNumber: z.number().int().min(1).max(20).optional(),
  topicName: nonEmptyString.optional(),
});

export const AskUziRuleActionSchema = z.object({
  type: z.literal("ASK_UZI_RULE"),
  question: nonEmptyString,
  subjectId: identifierSchema.optional(),
});

export const ActionPayloadUnionSchema = z.discriminatedUnion("type", [
  ScheduleRevisionActionSchema,
  OpenPlutoNoteActionSchema,
  OpenKabirPackActionSchema,
  StartQuizActionSchema,
  AskUziRuleActionSchema,
]);

export const MutateStudyPlanInputSchema = z.object({
  studentId: identifierSchema,
  action: ActionPayloadUnionSchema,
});

export type MutateStudyPlanInput = z.input<typeof MutateStudyPlanInputSchema>;
export type ActionPayloadUnion = z.infer<typeof ActionPayloadUnionSchema>;

const ScheduleRevisionOutputDataSchema = z.object({
  actionType: z.literal("SCHEDULE_REVISION"),
  mutated: z.literal(true),
  alreadyExisted: z.boolean(),
  message: nonEmptyString,
  schedulingMetadata: z
    .object({
      timetableChecked: z.literal(false),
      defaultStartTimeApplied: z.boolean(),
      resolvedStartTime: nonEmptyString,
      existingTasksOnSameDate: z.number().int().nonnegative(),
      overlappingTaskTitles: z.array(nonEmptyString),
      note: nonEmptyString,
    })
    .optional(),
  task: z.object({
    taskId: identifierSchema,
    studentId: identifierSchema,
    subjectId: identifierSchema,
    subjectName: nonEmptyString,
    title: nonEmptyString,
    description: nonEmptyString,
    scheduledDate: z.string(),
    startTime: z.string().optional(),
    durationMinutes: z.number().int(),
    status: TaskStatusSchema,
    priority: TaskPrioritySchema,
    source: TaskSourceSchema,
  }),
});

const OpenPlutoNoteOutputDataSchema = z.object({
  actionType: z.literal("OPEN_PLUTO_NOTE"),
  mutated: z.literal(false),
  card: z.object({
    label: nonEmptyString,
    artifactId: identifierSchema,
    agentType: z.literal("PLUTO"),
    artifactType: z.literal("NOTES"),
    subjectId: identifierSchema,
    subjectName: nonEmptyString,
    title: nonEmptyString,
    description: nonEmptyString,
    module: nonEmptyString.optional(),
    createdAt: z.string(),
    content: z.union([nonEmptyString, z.record(z.string(), z.unknown())]),
  }),
});

const OpenKabirPackOutputDataSchema = z.object({
  actionType: z.literal("OPEN_KABIR_PACK"),
  mutated: z.literal(false),
  card: z.object({
    label: nonEmptyString,
    artifactId: identifierSchema,
    agentType: z.literal("KABIR"),
    artifactType: z.enum(["QBANK", "PYQ_PACK", "VIVA_IMP", "FORMULA_LIST"]),
    subjectId: identifierSchema,
    subjectName: nonEmptyString,
    title: nonEmptyString,
    description: nonEmptyString,
    module: nonEmptyString.optional(),
    createdAt: z.string(),
    content: z.union([nonEmptyString, z.record(z.string(), z.unknown())]),
  }),
});

const StartQuizOutputDataSchema = z.object({
  actionType: z.literal("START_QUIZ"),
  mutated: z.literal(false),
  executed: z.literal(false),
  card: z.object({
    label: nonEmptyString,
    studentId: identifierSchema,
    subjectId: identifierSchema,
    subjectName: nonEmptyString,
    moduleNumber: z.number().int().positive().nullable(),
    moduleName: nonEmptyString.nullable(),
    topicName: nonEmptyString.nullable(),
    linkedQBankArtifactId: identifierSchema.nullable(),
    linkedQBankTitle: nonEmptyString.nullable(),
    note: nonEmptyString,
  }),
});

const AskUziRuleOutputDataSchema = z.object({
  actionType: z.literal("ASK_UZI_RULE"),
  mutated: z.literal(false),
  consulted: z.literal(false),
  handoffRequest: z.object({
    targetSpecialist: z.literal("UZI"),
    status: z.literal("HANDOFF_REQUESTED"),
    studentId: identifierSchema,
    university: nonEmptyString,
    course: nonEmptyString,
    semester: z.number().int(),
    subjectId: identifierSchema.nullable(),
    subjectName: nonEmptyString.nullable(),
    question: nonEmptyString,
  }),
});

export const MutateStudyPlanDataSchema = z.discriminatedUnion("actionType", [
  ScheduleRevisionOutputDataSchema,
  OpenPlutoNoteOutputDataSchema,
  OpenKabirPackOutputDataSchema,
  StartQuizOutputDataSchema,
  AskUziRuleOutputDataSchema,
]);

export type MutateStudyPlanData = z.infer<typeof MutateStudyPlanDataSchema>;

export const MutateStudyPlanOutputSchema = createToolResultSchema(
  MutateStudyPlanDataSchema
);

export type MutateStudyPlanResult = ToolResult<MutateStudyPlanData>;

export interface ResolveStartQuizParams {
  studentId: string;
  subject: Subject;
  moduleNumber?: number;
  topicName?: string;
  modulePerformances: ModulePerformance[];
  kabirQBankArtifacts: AgentArtifact[];
}

export type ResolveStartQuizOutcome =
  | {
      ok: true;
      data: z.infer<typeof StartQuizOutputDataSchema>;
    }
  | {
      ok: false;
      code: "NOT_FOUND" | "VALIDATION_ERROR";
      message: string;
    };

function matchesTopicQuery(
  perf: ModulePerformance,
  normalizedQuery: string
): boolean {
  const topic = perf.topicName.toLowerCase();
  const mod = perf.moduleName.toLowerCase();
  if (topic === normalizedQuery || mod === normalizedQuery) {
    return true;
  }
  if (normalizedQuery.length >= 3) {
    return topic.includes(normalizedQuery) || mod.includes(normalizedQuery);
  }
  return false;
}

function findMatchingQBankArtifact(
  artifacts: AgentArtifact[],
  moduleNumber: number | null,
  topicName: string | null
): AgentArtifact | null {
  if (artifacts.length === 0) {
    return null;
  }

  if (moduleNumber === null && !topicName) {
    return artifacts.find((art) => !art.module) ?? null;
  }

  const normalizedTopic = topicName?.trim().toLowerCase() ?? null;
  const modulePattern =
    moduleNumber !== null ? new RegExp(`\\bmodule\\s*${moduleNumber}\\b`, "i") : null;

  for (const art of artifacts) {
    const haystack = [
      art.title,
      art.description,
      art.module ?? "",
      ...(art.tags ?? []),
    ]
      .join(" ")
      .toLowerCase();

    const moduleMatched =
      modulePattern !== null && art.module ? modulePattern.test(art.module) : false;
    const topicMatched =
      normalizedTopic !== null &&
      normalizedTopic.length >= 3 &&
      haystack.includes(normalizedTopic);

    if (moduleMatched || topicMatched) {
      return art;
    }
  }

  return null;
}

/**
 * Pure deterministic module/topic & QBank resolution for START_QUIZ.
 * Rejects invalid moduleNumbers, mismatched module+topic pairs, and ambiguous/missing topics
 * without substituting modules[0] or cross-module QBanks.
 */
export function resolveStartQuizSelection({
  studentId,
  subject,
  moduleNumber: requestedModuleNumber,
  topicName: requestedTopicName,
  modulePerformances,
  kabirQBankArtifacts,
}: ResolveStartQuizParams): ResolveStartQuizOutcome {
  const trimmedTopic = requestedTopicName?.trim() || undefined;
  let selectedPerf: ModulePerformance | null = null;

  if (requestedModuleNumber !== undefined) {
    const byModule = modulePerformances.find(
      (p) => p.moduleNumber === requestedModuleNumber
    );
    if (!byModule) {
      return {
        ok: false,
        code: "NOT_FOUND",
        message: `Module ${requestedModuleNumber} was not found for ${subject.subjectName} (${subject.subjectId}).`,
      };
    }

    if (trimmedTopic) {
      const normalizedTopic = trimmedTopic.toLowerCase();
      if (!matchesTopicQuery(byModule, normalizedTopic)) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          message: `Topic "${trimmedTopic}" does not match Module ${requestedModuleNumber} (${byModule.moduleName} — ${byModule.topicName}) in ${subject.subjectName}.`,
        };
      }
    }

    selectedPerf = byModule;
  } else if (trimmedTopic) {
    const normalizedTopic = trimmedTopic.toLowerCase();
    const matches = modulePerformances.filter((p) =>
      matchesTopicQuery(p, normalizedTopic)
    );

    if (matches.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        message: `No module or topic matching "${trimmedTopic}" was found in ${subject.subjectName}.`,
      };
    }

    if (matches.length > 1) {
      const exactMatches = matches.filter(
        (p) =>
          p.topicName.toLowerCase() === normalizedTopic ||
          p.moduleName.toLowerCase() === normalizedTopic
      );
      if (exactMatches.length === 1) {
        selectedPerf = exactMatches[0];
      } else {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          message: `Topic "${trimmedTopic}" matched multiple modules in ${subject.subjectName} (${matches
            .map((m) => `Module ${m.moduleNumber}: ${m.topicName}`)
            .join(", ")}). Please specify moduleNumber.`,
        };
      }
    } else {
      selectedPerf = matches[0];
    }
  }

  const resolvedModuleNumber =
    requestedModuleNumber ?? selectedPerf?.moduleNumber ?? null;
  const resolvedModuleName = selectedPerf?.moduleName ?? null;
  const resolvedTopicName = selectedPerf?.topicName ?? trimmedTopic ?? null;

  const matchedQBank = findMatchingQBankArtifact(
    kabirQBankArtifacts,
    resolvedModuleNumber,
    resolvedTopicName
  );

  const labelParts = [subject.subjectName];
  if (resolvedModuleNumber !== null) {
    labelParts.push(`Module ${resolvedModuleNumber}`);
  }
  if (resolvedTopicName) {
    labelParts.push(resolvedTopicName);
  }

  return {
    ok: true,
    data: {
      actionType: "START_QUIZ",
      mutated: false,
      executed: false,
      card: {
        label: `Start Practice Quiz: ${labelParts.join(" — ")}`,
        studentId,
        subjectId: subject.subjectId,
        subjectName: subject.subjectName,
        moduleNumber: resolvedModuleNumber,
        moduleName: resolvedModuleName,
        topicName: resolvedTopicName,
        linkedQBankArtifactId: matchedQBank?.artifactId ?? null,
        linkedQBankTitle: matchedQBank?.title ?? null,
        note: "Quiz Action Card prepared from stored subject/module records; interactive quiz runner is not executed automatically.",
      },
    },
  };
}

function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) {
    return null;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export interface EvaluateScheduleContextParams {
  taskId: string;
  rawScheduledDate: Date | string;
  scheduledDate: Date;
  requestedStartTime?: string;
  durationMinutes: number;
  sameDayTasks: StudyTask[];
  alreadyExisted: boolean;
}

/**
 * Evaluates default-time usage, existing same-day task overlaps, and non-availability of
 * college timetable data for SCHEDULE_REVISION without fabricating free/busy guarantees.
 */
export function evaluateScheduleContext({
  taskId,
  rawScheduledDate,
  scheduledDate,
  requestedStartTime,
  durationMinutes,
  sameDayTasks,
  alreadyExisted,
}: EvaluateScheduleContextParams) {
  const isDateOnlyString =
    typeof rawScheduledDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawScheduledDate.trim());
  const defaultStartTimeApplied = isDateOnlyString && !requestedStartTime;

  const resolvedStartTime =
    requestedStartTime ??
    `${String(scheduledDate.getHours()).padStart(2, "0")}:${String(
      scheduledDate.getMinutes()
    ).padStart(2, "0")}`;

  const candidateStartMin = parseTimeToMinutes(resolvedStartTime);
  const candidateEndMin =
    candidateStartMin !== null ? candidateStartMin + durationMinutes : null;

  const activeOtherTasks = sameDayTasks.filter(
    (t) => t.taskId !== taskId && t.status !== "COMPLETED"
  );

  const overlappingTaskTitles: string[] = [];
  for (const other of activeOtherTasks) {
    const otherTime =
      other.startTime ??
      `${String(other.scheduledDate.getHours()).padStart(2, "0")}:${String(
        other.scheduledDate.getMinutes()
      ).padStart(2, "0")}`;
    const otherStart = parseTimeToMinutes(otherTime);
    if (
      candidateStartMin !== null &&
      candidateEndMin !== null &&
      otherStart !== null
    ) {
      const otherEnd = otherStart + other.durationMinutes;
      if (candidateStartMin < otherEnd && otherStart < candidateEndMin) {
        overlappingTaskTitles.push(other.title);
      }
    }
  }

  const notes: string[] = [
    "College timetable and personal free/busy availability are not stored in MongoDB.",
  ];
  if (defaultStartTimeApplied) {
    notes.push("Default 18:00 local time was used because startTime was omitted.");
  }
  if (overlappingTaskTitles.length > 0) {
    notes.push(
      `Time overlaps existing scheduled task(s): ${overlappingTaskTitles.join(", ")}.`
    );
  } else if (activeOtherTasks.length > 0) {
    notes.push(
      `${activeOtherTasks.length} other study task(s) are already scheduled on this date.`
    );
  }

  const baseMessage = alreadyExisted
    ? "Matching revision task already exists in the study plan; avoided creating a duplicate."
    : "Revision task added to the persisted study plan.";

  return {
    message: `${baseMessage} (${notes.join(" ")})`,
    schedulingMetadata: {
      timetableChecked: false as const,
      defaultStartTimeApplied,
      resolvedStartTime,
      existingTasksOnSameDate: activeOtherTasks.length,
      overlappingTaskTitles,
      note: notes.join(" "),
    },
  };
}

function parseScheduledDate(
  rawDate: Date | string,
  startTime?: string
): Date | null {
  let parsed: Date;

  if (rawDate instanceof Date) {
    parsed = new Date(rawDate.getTime());
  } else {
    const trimmed = rawDate.trim();
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]);
      const day = Number(dateOnlyMatch[3]);
      let hours = 18;
      let minutes = 0;
      if (startTime) {
        const [hStr, mStr] = startTime.split(":");
        hours = Number(hStr);
        minutes = Number(mStr);
      }
      const localDate = new Date(year, month - 1, day, hours, minutes, 0, 0);
      if (
        localDate.getFullYear() !== year ||
        localDate.getMonth() !== month - 1 ||
        localDate.getDate() !== day
      ) {
        return null;
      }
      return localDate;
    }

    parsed = new Date(trimmed);
  }

  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}

function buildDeterministicTaskId(params: {
  studentId: string;
  subjectId: string;
  title: string;
  scheduledDate: Date;
  durationMinutes: number;
  startTime?: string;
  idempotencyKey?: string;
}): string {
  const seed = params.idempotencyKey
    ? `key:${params.studentId}:${params.idempotencyKey}`
    : [
        params.studentId,
        params.subjectId,
        params.title.trim().toLowerCase(),
        `${params.scheduledDate.getFullYear()}-${String(
          params.scheduledDate.getMonth() + 1
        ).padStart(2, "0")}-${String(params.scheduledDate.getDate()).padStart(
          2,
          "0"
        )}`,
        params.startTime ?? "",
        String(params.durationMinutes),
      ].join("|");

  const digest = createHash("sha256").update(seed).digest("hex").slice(0, 16);
  return `task-action-${digest}`;
}

function toTaskSummary(task: StudyTask) {
  return {
    taskId: task.taskId,
    studentId: task.studentId,
    subjectId: task.subjectId,
    subjectName: task.subjectName,
    title: task.title,
    description: task.description,
    scheduledDate: task.scheduledDate.toISOString(),
    ...(task.startTime ? { startTime: task.startTime } : {}),
    durationMinutes: task.durationMinutes,
    status: task.status,
    priority: task.priority,
    source: task.source,
  };
}

/**
 * Persists a scheduled revision task or returns a validated structured Action Card / specialist handoff payload.
 */
export async function mutate_study_plan_or_recommend_action(
  rawInput: MutateStudyPlanInput
): Promise<MutateStudyPlanResult> {
  const parsedInput = MutateStudyPlanInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return toolFailure(
      "VALIDATION_ERROR",
      "Invalid input for mutate_study_plan_or_recommend_action.",
      formatZodIssues(parsedInput.error)
    );
  }

  const { studentId, action } = parsedInput.data;

  try {
    const db = await getVerifiedDb();
    const student = await findStudentById(db, studentId);
    if (!student) {
      return toolFailure("NOT_FOUND", `Student "${studentId}" was not found.`);
    }

    const enrolledSubjects = await findStudentSubjects(db, studentId);

    switch (action.type) {
      case "SCHEDULE_REVISION": {
        const subject = enrolledSubjects.find(
          (s) => s.subjectId === action.subjectId
        );
        if (!subject) {
          return toolFailure(
            "NOT_FOUND",
            `Subject "${action.subjectId}" does not belong to student "${studentId}".`
          );
        }

        const scheduledDate = parseScheduledDate(
          action.scheduledDate,
          action.startTime
        );
        if (!scheduledDate) {
          return toolFailure(
            "VALIDATION_ERROR",
            "scheduledDate must be a valid date."
          );
        }

        const taskId = buildDeterministicTaskId({
          studentId,
          subjectId: subject.subjectId,
          title: action.title,
          scheduledDate,
          durationMinutes: action.durationMinutes,
          ...(action.startTime ? { startTime: action.startTime } : {}),
          idempotencyKey: action.idempotencyKey,
        });

        const now = new Date();
        const candidateTask = StudyTaskSchema.parse({
          taskId,
          studentId,
          subjectId: subject.subjectId,
          subjectName: subject.subjectName,
          title: action.title,
          description: action.description,
          scheduledDate,
          ...(action.startTime ? { startTime: action.startTime } : {}),
          durationMinutes: action.durationMinutes,
          status: "PENDING",
          priority: action.priority,
          source: "ACTION_CARD",
          createdAt: now,
          updatedAt: now,
        });

        const dayStart = new Date(
          scheduledDate.getFullYear(),
          scheduledDate.getMonth(),
          scheduledDate.getDate(),
          0,
          0,
          0,
          0
        );
        const dayEnd = new Date(
          scheduledDate.getFullYear(),
          scheduledDate.getMonth(),
          scheduledDate.getDate(),
          23,
          59,
          59,
          999
        );

        const tasksCol = db.collection(COLLECTION_NAMES.STUDY_TASKS);
        const upsertResult = await tasksCol.updateOne(
          { taskId },
          { $setOnInsert: candidateTask },
          { upsert: true }
        );

        const alreadyExisted = upsertResult.upsertedCount === 0;
        const [storedRaw, sameDayRaw] = await Promise.all([
          tasksCol.findOne({ taskId }),
          tasksCol
            .find({
              studentId,
              scheduledDate: { $gte: dayStart, $lte: dayEnd },
            })
            .toArray(),
        ]);

        if (!storedRaw) {
          return toolFailure(
            "DATABASE_ERROR",
            "Scheduled revision task could not be verified after insert."
          );
        }

        const storedTask = StudyTaskSchema.parse(storedRaw);
        const sameDayTasks = sameDayRaw.map((doc) => StudyTaskSchema.parse(doc));
        const scheduleEval = evaluateScheduleContext({
          taskId,
          rawScheduledDate: action.scheduledDate,
          scheduledDate,
          requestedStartTime: action.startTime,
          durationMinutes: action.durationMinutes,
          sameDayTasks,
          alreadyExisted,
        });

        return toolSuccess(MutateStudyPlanOutputSchema, {
          actionType: "SCHEDULE_REVISION",
          mutated: true,
          alreadyExisted,
          message: scheduleEval.message,
          schedulingMetadata: scheduleEval.schedulingMetadata,
          task: toTaskSummary(storedTask),
        });
      }

      case "OPEN_PLUTO_NOTE": {
        const rawArtifact = await db
          .collection(COLLECTION_NAMES.AGENT_ARTIFACTS)
          .findOne({ artifactId: action.artifactId });

        if (!rawArtifact) {
          return toolFailure(
            "NOT_FOUND",
            `Pluto note "${action.artifactId}" was not found.`
          );
        }

        const artifact = AgentArtifactSchema.parse(rawArtifact);
        if (artifact.studentId !== studentId) {
          return toolFailure(
            "CONFLICT",
            `Artifact "${action.artifactId}" does not belong to student "${studentId}".`
          );
        }
        if (
          artifact.agentType !== "PLUTO" ||
          artifact.artifactType !== "NOTES"
        ) {
          return toolFailure(
            "VALIDATION_ERROR",
            `Artifact "${action.artifactId}" is not a PLUTO NOTES artifact.`
          );
        }

        return toolSuccess(MutateStudyPlanOutputSchema, {
          actionType: "OPEN_PLUTO_NOTE",
          mutated: false,
          card: {
            label: `Open Pluto Note: ${artifact.title}`,
            artifactId: artifact.artifactId,
            agentType: "PLUTO",
            artifactType: "NOTES",
            subjectId: artifact.subjectId,
            subjectName: artifact.subjectName,
            title: artifact.title,
            description: artifact.description,
            module: artifact.module,
            createdAt: artifact.createdAt.toISOString(),
            content: artifact.content,
          },
        });
      }

      case "OPEN_KABIR_PACK": {
        const rawArtifact = await db
          .collection(COLLECTION_NAMES.AGENT_ARTIFACTS)
          .findOne({ artifactId: action.artifactId });

        if (!rawArtifact) {
          return toolFailure(
            "NOT_FOUND",
            `Kabir pack "${action.artifactId}" was not found.`
          );
        }

        const artifact = AgentArtifactSchema.parse(rawArtifact);
        if (artifact.studentId !== studentId) {
          return toolFailure(
            "CONFLICT",
            `Artifact "${action.artifactId}" does not belong to student "${studentId}".`
          );
        }
        if (artifact.agentType !== "KABIR") {
          return toolFailure(
            "VALIDATION_ERROR",
            `Artifact "${action.artifactId}" does not belong to specialist KABIR.`
          );
        }
        if (
          artifact.artifactType !== "QBANK" &&
          artifact.artifactType !== "PYQ_PACK" &&
          artifact.artifactType !== "VIVA_IMP" &&
          artifact.artifactType !== "FORMULA_LIST"
        ) {
          return toolFailure(
            "VALIDATION_ERROR",
            `Artifact "${action.artifactId}" is not a valid Kabir pack type.`
          );
        }

        return toolSuccess(MutateStudyPlanOutputSchema, {
          actionType: "OPEN_KABIR_PACK",
          mutated: false,
          card: {
            label: `Open Kabir Pack: ${artifact.title}`,
            artifactId: artifact.artifactId,
            agentType: "KABIR",
            artifactType: artifact.artifactType,
            subjectId: artifact.subjectId,
            subjectName: artifact.subjectName,
            title: artifact.title,
            description: artifact.description,
            module: artifact.module,
            createdAt: artifact.createdAt.toISOString(),
            content: artifact.content,
          },
        });
      }

      case "START_QUIZ": {
        const subject = enrolledSubjects.find(
          (s) => s.subjectId === action.subjectId
        );
        if (!subject) {
          return toolFailure(
            "NOT_FOUND",
            `Subject "${action.subjectId}" does not belong to student "${studentId}".`
          );
        }

        const [rawPerfs, rawQBanks] = await Promise.all([
          db
            .collection(COLLECTION_NAMES.MODULE_PERFORMANCE)
            .find({
              studentId,
              subjectId: subject.subjectId,
            })
            .sort({ moduleNumber: 1 })
            .toArray(),
          db
            .collection(COLLECTION_NAMES.AGENT_ARTIFACTS)
            .find({
              studentId,
              subjectId: subject.subjectId,
              agentType: "KABIR",
              artifactType: "QBANK",
            })
            .sort({ createdAt: -1 })
            .toArray(),
        ]);

        const modulePerformances = rawPerfs.map((doc) =>
          ModulePerformanceSchema.parse(doc)
        );
        const kabirQBankArtifacts = rawQBanks.map((doc) =>
          AgentArtifactSchema.parse(doc)
        );

        const quizOutcome = resolveStartQuizSelection({
          studentId,
          subject,
          moduleNumber: action.moduleNumber,
          topicName: action.topicName,
          modulePerformances,
          kabirQBankArtifacts,
        });

        if (!quizOutcome.ok) {
          return toolFailure(quizOutcome.code, quizOutcome.message);
        }

        return toolSuccess(MutateStudyPlanOutputSchema, quizOutcome.data);
      }

      case "ASK_UZI_RULE": {
        let matchedSubjectId: string | null = null;
        let matchedSubjectName: string | null = null;

        if (action.subjectId) {
          const subject = enrolledSubjects.find(
            (s) => s.subjectId === action.subjectId
          );
          if (!subject) {
            return toolFailure(
              "NOT_FOUND",
              `Subject "${action.subjectId}" does not belong to student "${studentId}".`
            );
          }
          matchedSubjectId = subject.subjectId;
          matchedSubjectName = subject.subjectName;
        }

        return toolSuccess(MutateStudyPlanOutputSchema, {
          actionType: "ASK_UZI_RULE",
          mutated: false,
          consulted: false,
          handoffRequest: {
            targetSpecialist: "UZI",
            status: "HANDOFF_REQUESTED",
            studentId,
            university: student.university,
            course: student.course,
            semester: student.semester,
            subjectId: matchedSubjectId,
            subjectName: matchedSubjectName,
            question: action.question,
          },
        });
      }
    }
  } catch (error: unknown) {
    return mapSafeToolError(
      error,
      "Failed to process study plan mutation or action recommendation."
    );
  }
}
