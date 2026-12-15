import { z } from "zod";
import {
  bsonDateSchema,
  identifierSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  nonNegativeNumberSchema,
  objectIdSchema,
} from "./common";

export const SpecialistNameSchema = z.enum(["LILIC", "PLUTO", "KABIR", "UZI"]);
export type SpecialistName = z.infer<typeof SpecialistNameSchema>;

export const ProviderErrorCategorySchema = z.enum([
  "RATE_LIMIT",
  "TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "AUTH_INVALID",
  "BAD_REQUEST",
  "CLIENT_ABORT",
  "UNKNOWN",
]);
export type ProviderErrorCategoryValue = z.infer<
  typeof ProviderErrorCategorySchema
>;

export const SpecialistHandoffTraceSchema = z.object({
  specialist: SpecialistNameSchema,
  reason: nonEmptyString,
  subjectId: identifierSchema.nullable().optional(),
  latencyMs: nonNegativeNumberSchema.optional(),
  status: z.enum(["success", "error"]).default("success"),
});

export const ToolCallTraceSchema = z.object({
  toolName: nonEmptyString,
  argsSummary: z.record(z.string(), z.unknown()).optional(),
  latencyMs: nonNegativeNumberSchema.optional(),
  status: z.enum(["success", "error"]).default("success"),
});

export const TokenUsageSchema = z.object({
  inputTokens: nonNegativeIntSchema.optional(),
  outputTokens: nonNegativeIntSchema.optional(),
  reasoningTokens: nonNegativeIntSchema.optional(),
  totalTokens: nonNegativeIntSchema.optional(),
});

const AgentTraceBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  traceId: identifierSchema,
  turnId: identifierSchema.optional(),
  studentId: identifierSchema,
  conversationId: identifierSchema,
  userIntent: nonEmptyString.optional(),
  toolsCalled: z.array(ToolCallTraceSchema),
  specialistHandoffs: z.array(SpecialistHandoffTraceSchema).optional(),
  primaryModel: nonEmptyString.optional(),
  successfulModel: nonEmptyString.nullable().optional(),
  providerRequestId: nonEmptyString.nullable().optional(),
  totalLatencyMs: nonNegativeNumberSchema,
  tokenUsage: TokenUsageSchema.nullable().optional(),
  estimatedCostUsd: nonNegativeNumberSchema.nullable().optional(),
  costStatus: z.enum(["REPORTED", "UNAVAILABLE"]).optional(),
  fallbackTriggered: z.boolean(),
  primaryErrorCategory: ProviderErrorCategorySchema.optional(),
  primaryErrorSummary: z.string().trim().min(1).max(160).optional(),
  primaryLatencyMs: nonNegativeNumberSchema.optional(),
  status: z.enum(["success", "error"]).optional(),
  errorSummary: nonEmptyString.optional(),
  createdAt: bsonDateSchema,
});

export const AgentTraceSchema = AgentTraceBaseSchema;
export const AgentTraceInsertSchema = AgentTraceBaseSchema.omit({
  _id: true,
  createdAt: true,
});

export type SpecialistHandoffTrace = z.infer<typeof SpecialistHandoffTraceSchema>;
export type ToolCallTrace = z.infer<typeof ToolCallTraceSchema>;
export type TokenUsage = z.infer<typeof TokenUsageSchema>;
export type AgentTrace = z.infer<typeof AgentTraceSchema>;
export type AgentTraceInsert = z.infer<typeof AgentTraceInsertSchema>;
