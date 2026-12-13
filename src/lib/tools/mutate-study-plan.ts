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
  type StudyTask,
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

        const tasksCol = db.collection(COLLECTION_NAMES.STUDY_TASKS);
        const upsertResult = await tasksCol.updateOne(
          { taskId },
          { $setOnInsert: candidateTask },
          { upsert: true }
        );

        const alreadyExisted = upsertResult.upsertedCount === 0;
        const storedRaw = await tasksCol.findOne({ taskId });
        if (!storedRaw) {
          return toolFailure(
            "DATABASE_ERROR",
            "Scheduled revision task could not be verified after insert."
          );
        }

        const storedTask = StudyTaskSchema.parse(storedRaw);

        return toolSuccess(MutateStudyPlanOutputSchema, {
          actionType: "SCHEDULE_REVISION",
          mutated: true,
          alreadyExisted,
          message: alreadyExisted
            ? "Matching revision task already exists in the study plan; avoided creating a duplicate."
            : "Revision task added to the persisted study plan.",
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

        const modulePerfFilter: {
          studentId: string;
          subjectId: string;
          moduleNumber?: number;
        } = {
          studentId,
          subjectId: subject.subjectId,
        };
        if (action.moduleNumber !== undefined) {
          modulePerfFilter.moduleNumber = action.moduleNumber;
        }

        const rawPerf = await db
          .collection(COLLECTION_NAMES.MODULE_PERFORMANCE)
          .findOne(modulePerfFilter);

        const parsedPerf = rawPerf
          ? ModulePerformanceSchema.parse(rawPerf)
          : null;

        const rawQBank = await db
          .collection(COLLECTION_NAMES.AGENT_ARTIFACTS)
          .findOne({
            studentId,
            subjectId: subject.subjectId,
            agentType: "KABIR",
            artifactType: "QBANK",
          });
        const parsedQBank = rawQBank
          ? AgentArtifactSchema.parse(rawQBank)
          : null;

        const moduleNumber =
          action.moduleNumber ?? parsedPerf?.moduleNumber ?? null;
        const moduleName = parsedPerf?.moduleName ?? null;
        const topicName = action.topicName ?? parsedPerf?.topicName ?? null;

        const labelParts = [subject.subjectName];
        if (moduleNumber !== null) {
          labelParts.push(`Module ${moduleNumber}`);
        }
        if (topicName) {
          labelParts.push(topicName);
        }

        return toolSuccess(MutateStudyPlanOutputSchema, {
          actionType: "START_QUIZ",
          mutated: false,
          executed: false,
          card: {
            label: `Start Practice Quiz: ${labelParts.join(" — ")}`,
            studentId,
            subjectId: subject.subjectId,
            subjectName: subject.subjectName,
            moduleNumber,
            moduleName,
            topicName,
            linkedQBankArtifactId: parsedQBank?.artifactId ?? null,
            linkedQBankTitle: parsedQBank?.title ?? null,
            note: "Quiz Action Card prepared from stored subject/module records; interactive quiz runner belongs to UI integration.",
          },
        });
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
