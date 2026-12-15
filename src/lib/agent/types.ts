import type { LanguageModel, UIMessage } from "ai";
import { z } from "zod";
import {
  AgentTraceSchema,
  identifierSchema,
  nonEmptyString,
  ProviderErrorCategorySchema,
  SpecialistNameSchema,
  type AgentTrace,
  type SpecialistName,
} from "@/lib/schemas";
import { MutateStudyPlanDataSchema, type MutateStudyPlanData } from "@/lib/tools";

export const MAX_REQUEST_BODY_BYTES = 32_768;
export const MAX_MESSAGE_LENGTH = 2_000;
export const MAX_HISTORY_MESSAGES = 12;

export const SimpleChatMessageSchema = z.object({
  id: z.string().optional(),
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH).optional(),
  parts: z
    .array(
      z.object({
        type: z.string(),
        text: z.string().optional(),
      })
    )
    .optional(),
});

export const BhaiChatRequestSchema = z
  .object({
    studentId: identifierSchema,
    conversationId: identifierSchema.optional(),
    message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH).optional(),
    messages: z.array(SimpleChatMessageSchema).max(MAX_HISTORY_MESSAGES).optional(),
  })
  .superRefine((data, ctx) => {
    const hasMessage = Boolean(data.message && data.message.trim().length > 0);
    const hasMessages = Boolean(data.messages && data.messages.length > 0);
    if (!hasMessage && !hasMessages) {
      ctx.addIssue({
        code: "custom",
        message: "Provide either 'message' or a non-empty 'messages' array.",
        path: ["message"],
      });
    }
  });

export type BhaiChatRequest = z.infer<typeof BhaiChatRequestSchema>;

export const SpecialistHandoffInputSchema = z.object({
  specialist: SpecialistNameSchema,
  question: nonEmptyString.max(1_000),
  reason: nonEmptyString.max(300),
  subject: nonEmptyString.max(120).optional(),
});

export type SpecialistHandoffInput = z.infer<typeof SpecialistHandoffInputSchema>;

export const SpecialistArtifactRefSchema = z.object({
  artifactId: identifierSchema,
  title: nonEmptyString,
  artifactType: nonEmptyString,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  createdAt: z.string(),
});

export const SpecialistHandoffOutputSchema = z.object({
  specialist: SpecialistNameSchema,
  specialistLabel: nonEmptyString,
  executed: z.literal(true),
  reason: nonEmptyString,
  studentId: identifierSchema,
  dataStatus: z.enum(["COMPLETE", "PARTIAL", "UNAVAILABLE"]).default("COMPLETE"),
  unavailableSources: z.array(nonEmptyString).default([]),
  subjectMatched: z.boolean().default(true),
  clarificationRequired: z.boolean().default(false),
  subjectContext: z
    .object({
      subjectId: identifierSchema,
      subjectName: nonEmptyString,
      examType: nonEmptyString,
      examDate: z.string().nullable(),
    })
    .nullable(),
  summary: nonEmptyString,
  verifiedFacts: z.array(nonEmptyString),
  guidancePoints: z.array(nonEmptyString),
  referencedArtifacts: z.array(SpecialistArtifactRefSchema),
  artifactContentIncluded: z.boolean().default(false),
  authoritativeRuleVerified: z.boolean().optional(),
  verificationRequired: z.boolean(),
  newNoteSaved: z.boolean().optional(),
  limitations: z.array(nonEmptyString),
});

export type SpecialistHandoffOutput = z.infer<
  typeof SpecialistHandoffOutputSchema
>;

export const ToolProgressEventSchema = z.object({
  stepId: nonEmptyString,
  toolName: nonEmptyString,
  label: nonEmptyString,
  status: z.enum(["started", "completed", "error"]),
  latencyMs: z.number().nonnegative().optional(),
  summary: z.string().optional(),
});

export type ToolProgressEvent = z.infer<typeof ToolProgressEventSchema>;

export const SpecialistHandoffEventSchema = z.object({
  handoffId: nonEmptyString,
  specialist: SpecialistNameSchema,
  specialistLabel: nonEmptyString,
  reason: nonEmptyString,
  status: z.enum(["started", "completed", "error"]),
  latencyMs: z.number().nonnegative().optional(),
  summary: z.string().optional(),
  verificationRequired: z.boolean().optional(),
});

export type SpecialistHandoffEvent = z.infer<
  typeof SpecialistHandoffEventSchema
>;

export const ActionCardEventSchema = z.object({
  cards: z.array(MutateStudyPlanDataSchema),
});

export const ModelStatusEventSchema = z.object({
  phase: z.enum(["primary", "fallback"]),
  modelId: nonEmptyString,
  fallbackTriggered: z.boolean(),
  message: nonEmptyString,
  primaryErrorCategory: ProviderErrorCategorySchema.optional(),
  primaryErrorSummary: z.string().trim().min(1).max(160).optional(),
  primaryLatencyMs: z.number().nonnegative().optional(),
});

export type ModelStatusEvent = z.infer<typeof ModelStatusEventSchema>;

export const TraceCompletionEventSchema = z.object({
  trace: AgentTraceSchema.omit({ _id: true, createdAt: true }).extend({
    createdAt: z.string(),
  }),
  persisted: z.boolean(),
});

export type TraceCompletionEvent = z.infer<typeof TraceCompletionEventSchema>;

export type BhaiUIDataTypes = {
  "tool-progress": ToolProgressEvent;
  handoff: SpecialistHandoffEvent;
  "action-cards": { cards: MutateStudyPlanData[] };
  "model-status": ModelStatusEvent;
  trace: TraceCompletionEvent;
};

export type BhaiUIMessage = UIMessage<unknown, BhaiUIDataTypes>;

export interface NormalizedChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface OrchestratorModelOverrides {
  primaryModel?: LanguageModel;
  fallbackModel?: LanguageModel;
  primaryModelId?: string;
  fallbackModelId?: string;
  timeoutMs?: number;
  firstChunkTimeoutMs?: number;
  persistTrace?: boolean;
}

export interface OrchestrationSummary {
  turnId: string;
  trace: AgentTrace;
  tracePersisted: boolean;
  assistantText: string;
  actionCards: MutateStudyPlanData[];
  specialistHandoffs: SpecialistHandoffOutput[];
  fallbackTriggered: boolean;
  successfulModel: string | null;
  status: "success" | "error";
  errorMessage?: string;
}

export interface SpecialistToolDeps {
  getAgentArtifacts?: typeof import("@/lib/tools").get_agent_artifacts;
  getStudentProgress?: typeof import("@/lib/tools").get_student_progress;
  getWeakTopics?: typeof import("@/lib/tools").get_weak_topics;
  getStudyPlan?: typeof import("@/lib/tools").get_study_plan;
}

export interface SpecialistExecutionContext {
  studentId: string;
  question: string;
  reason: string;
  subject?: string;
  deps?: SpecialistToolDeps;
}

export type SpecialistHandler = (
  ctx: SpecialistExecutionContext
) => Promise<SpecialistHandoffOutput>;

export type SpecialistRegistry = Record<SpecialistName, SpecialistHandler>;
