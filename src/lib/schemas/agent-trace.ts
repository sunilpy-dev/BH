import { z } from "zod";
import {
  bsonDateSchema,
  identifierSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  nonNegativeNumberSchema,
  objectIdSchema,
} from "./common";

export const ToolCallTraceSchema = z.object({
  toolName: nonEmptyString,
  argsSummary: z.record(z.string(), z.unknown()).optional(),
  latencyMs: nonNegativeNumberSchema.optional(),
  status: z.enum(["success", "error"]).default("success"),
});

export const TokenUsageSchema = z.object({
  inputTokens: nonNegativeIntSchema.optional(),
  outputTokens: nonNegativeIntSchema.optional(),
  totalTokens: nonNegativeIntSchema.optional(),
});

const AgentTraceBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  traceId: identifierSchema,
  studentId: identifierSchema,
  conversationId: identifierSchema,
  toolsCalled: z.array(ToolCallTraceSchema),
  totalLatencyMs: nonNegativeNumberSchema,
  tokenUsage: TokenUsageSchema.nullable().optional(),
  estimatedCostUsd: nonNegativeNumberSchema.nullable().optional(),
  fallbackTriggered: z.boolean(),
  createdAt: bsonDateSchema,
});

export const AgentTraceSchema = AgentTraceBaseSchema;
export const AgentTraceInsertSchema = AgentTraceBaseSchema.omit({
  _id: true,
  createdAt: true,
});

export type ToolCallTrace = z.infer<typeof ToolCallTraceSchema>;
export type TokenUsage = z.infer<typeof TokenUsageSchema>;
export type AgentTrace = z.infer<typeof AgentTraceSchema>;
export type AgentTraceInsert = z.infer<typeof AgentTraceInsertSchema>;
