import { randomUUID } from "node:crypto";
import type { LanguageModelUsage, ProviderMetadata } from "ai";
import { getDb } from "@/lib/db/mongodb";
import {
  AgentTraceSchema,
  COLLECTION_NAMES,
  type AgentTrace,
  type ProviderErrorCategoryValue,
  type SpecialistHandoffTrace,
  type ToolCallTrace,
} from "@/lib/schemas";

const SENSITIVE_KEY_PATTERN =
  /^(api[-_]?key|gemini[-_]?api[-_]?key|google[-_]?generative[-_]?ai[-_]?api[-_]?key|secret|access[-_]?token|refresh[-_]?token|auth[-_]?token|password|authorization|x-goog-api-key|cookie|mongodb[-_]?uri|connection[-_]?string)$/i;

function maskSecretString(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/x-goog-api-key[:=]\s*[^\s"']+/gi, "x-goog-api-key:[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/mongodb(\+srv)?:\/\/[^\s"']+/gi, "mongodb://[REDACTED]");
}

/**
 * Recursively redacts sensitive keys and credential patterns from trace payloads.
 */
export function redactSensitiveData(value: unknown): unknown {
  if (typeof value === "string") {
    return maskSecretString(value);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitiveData(item));
  }
  if (value && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        clean[key] = "[REDACTED]";
      } else {
        clean[key] = redactSensitiveData(val);
      }
    }
    return clean;
  }
  return value;
}

export interface UsageAndCostExtraction {
  tokenUsage: {
    inputTokens?: number;
    outputTokens?: number;
    reasoningTokens?: number;
    totalTokens?: number;
  } | null;
  estimatedCostUsd: number | null;
  costStatus: "REPORTED" | "UNAVAILABLE";
  providerRequestId: string | null;
}

/**
 * Extracts verified token usage, reasoning tokens, provider request ID, and
 * provider-reported cost (if any) without inventing missing metrics.
 */
export function extractUsageAndCost(params: {
  usage?: LanguageModelUsage | null;
  providerMetadata?: ProviderMetadata | null;
  responseId?: string | null;
}): UsageAndCostExtraction {
  const { usage, providerMetadata, responseId } = params;

  let tokenUsage: UsageAndCostExtraction["tokenUsage"] = null;
  if (usage) {
    const inputTokens =
      typeof usage.inputTokens === "number" && Number.isFinite(usage.inputTokens)
        ? Math.max(0, Math.round(usage.inputTokens))
        : undefined;
    const outputTokens =
      typeof usage.outputTokens === "number" && Number.isFinite(usage.outputTokens)
        ? Math.max(0, Math.round(usage.outputTokens))
        : undefined;
    const rawReasoning = usage.outputTokenDetails?.reasoningTokens;
    const reasoningTokens =
      typeof rawReasoning === "number" && Number.isFinite(rawReasoning)
        ? Math.max(0, Math.round(rawReasoning))
        : undefined;
    const totalTokens =
      typeof usage.totalTokens === "number" && Number.isFinite(usage.totalTokens)
        ? Math.max(0, Math.round(usage.totalTokens))
        : inputTokens !== undefined && outputTokens !== undefined
          ? inputTokens + outputTokens
          : undefined;

    if (
      inputTokens !== undefined ||
      outputTokens !== undefined ||
      reasoningTokens !== undefined ||
      totalTokens !== undefined
    ) {
      tokenUsage = {
        ...(inputTokens !== undefined ? { inputTokens } : {}),
        ...(outputTokens !== undefined ? { outputTokens } : {}),
        ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
        ...(totalTokens !== undefined ? { totalTokens } : {}),
      };
    }
  }

  const estimatedCostUsd: number | null = null;
  const costStatus: "REPORTED" | "UNAVAILABLE" = "UNAVAILABLE";
  let providerRequestId: string | null =
    typeof responseId === "string" && responseId.trim().length > 0
      ? maskSecretString(responseId.trim()).slice(0, 120)
      : null;

  const googleMeta = providerMetadata?.google;
  if (!providerRequestId && googleMeta && typeof googleMeta === "object") {
    const metaObj = googleMeta as { responseId?: unknown; id?: unknown };
    const metaId =
      typeof metaObj.responseId === "string" && metaObj.responseId.trim().length > 0
        ? metaObj.responseId.trim()
        : typeof metaObj.id === "string" && metaObj.id.trim().length > 0
          ? metaObj.id.trim()
          : null;
    if (metaId) {
      providerRequestId = maskSecretString(metaId).slice(0, 120);
    }
  }

  return {
    tokenUsage,
    estimatedCostUsd,
    costStatus,
    providerRequestId,
  };
}

export interface BuildTurnTraceParams {
  studentId: string;
  conversationId: string;
  turnId: string;
  userIntent: string;
  toolsCalled: ToolCallTrace[];
  specialistHandoffs: SpecialistHandoffTrace[];
  primaryModel: string;
  successfulModel: string | null;
  totalLatencyMs: number;
  usage?: LanguageModelUsage | null;
  providerMetadata?: ProviderMetadata | null;
  responseId?: string | null;
  fallbackTriggered: boolean;
  primaryErrorCategory?: ProviderErrorCategoryValue;
  primaryErrorSummary?: string;
  primaryLatencyMs?: number;
  status: "success" | "error";
  errorSummary?: string;
}

export function buildValidatedTurnTrace(params: BuildTurnTraceParams): AgentTrace {
  const { tokenUsage, estimatedCostUsd, costStatus, providerRequestId } =
    extractUsageAndCost({
      usage: params.usage,
      providerMetadata: params.providerMetadata,
      responseId: params.responseId,
    });

  const safeToolsCalled = params.toolsCalled.map((entry) => ({
    toolName: entry.toolName,
    argsSummary: entry.argsSummary
      ? (redactSensitiveData(entry.argsSummary) as Record<string, unknown>)
      : undefined,
    latencyMs:
      entry.latencyMs !== undefined
        ? Math.max(0, Math.round(entry.latencyMs))
        : undefined,
    status: entry.status,
  }));

  const safeHandoffs = params.specialistHandoffs.map((h) => ({
    specialist: h.specialist,
    reason: maskSecretString(h.reason).slice(0, 300),
    subjectId: h.subjectId ?? null,
    latencyMs:
      h.latencyMs !== undefined ? Math.max(0, Math.round(h.latencyMs)) : undefined,
    status: h.status,
  }));

  return AgentTraceSchema.parse({
    traceId: `trace-${randomUUID().replace(/-/g, "").slice(0, 16)}`,
    turnId: params.turnId,
    studentId: params.studentId,
    conversationId: params.conversationId,
    userIntent: maskSecretString(params.userIntent).slice(0, 200),
    toolsCalled: safeToolsCalled,
    specialistHandoffs: safeHandoffs,
    primaryModel: params.primaryModel,
    successfulModel: params.successfulModel,
    providerRequestId,
    totalLatencyMs: Math.max(0, Math.round(params.totalLatencyMs)),
    tokenUsage,
    estimatedCostUsd,
    costStatus,
    fallbackTriggered: params.fallbackTriggered,
    ...(params.primaryErrorCategory
      ? { primaryErrorCategory: params.primaryErrorCategory }
      : {}),
    ...(params.primaryErrorSummary && params.primaryErrorSummary.trim().length > 0
      ? {
          primaryErrorSummary: maskSecretString(
            params.primaryErrorSummary.trim()
          ).slice(0, 160),
        }
      : {}),
    ...(params.primaryLatencyMs !== undefined
      ? { primaryLatencyMs: Math.max(0, Math.round(params.primaryLatencyMs)) }
      : {}),
    status: params.status,
    ...(params.errorSummary
      ? { errorSummary: maskSecretString(params.errorSummary).slice(0, 300) }
      : {}),
    createdAt: new Date(),
  });
}

/**
 * Persists a validated turn trace to MongoDB `agent_traces` without failing the user response on write error.
 */
export async function persistTurnTraceSafely(
  trace: AgentTrace
): Promise<boolean> {
  try {
    const validated = AgentTraceSchema.parse(trace);
    const db = await getDb();
    await db.collection(COLLECTION_NAMES.AGENT_TRACES).insertOne(validated);
    return true;
  } catch {
    return false;
  }
}
