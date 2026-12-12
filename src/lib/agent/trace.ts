import { randomUUID } from "node:crypto";
import type { LanguageModelUsage, ProviderMetadata } from "ai";
import { getDb } from "@/lib/db/mongodb";
import {
  AgentTraceSchema,
  COLLECTION_NAMES,
  type AgentTrace,
  type SpecialistHandoffTrace,
  type ToolCallTrace,
} from "@/lib/schemas";

const SENSITIVE_KEY_PATTERN =
  /^(api[-_]?key|openrouter[-_]?api[-_]?key|secret|access[-_]?token|refresh[-_]?token|auth[-_]?token|password|authorization|cookie|mongodb[-_]?uri|connection[-_]?string)$/i;

function maskSecretString(input: string): string {
  return input
    .replace(/sk-or-v1-[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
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
    totalTokens?: number;
  } | null;
  estimatedCostUsd: number | null;
  costStatus: "REPORTED" | "UNAVAILABLE";
}

/**
 * Extracts verified token usage and OpenRouter-reported cost without inventing missing metrics.
 */
export function extractUsageAndCost(params: {
  usage?: LanguageModelUsage | null;
  providerMetadata?: ProviderMetadata | null;
}): UsageAndCostExtraction {
  const { usage, providerMetadata } = params;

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
    const totalTokens =
      typeof usage.totalTokens === "number" && Number.isFinite(usage.totalTokens)
        ? Math.max(0, Math.round(usage.totalTokens))
        : inputTokens !== undefined && outputTokens !== undefined
          ? inputTokens + outputTokens
          : undefined;

    if (
      inputTokens !== undefined ||
      outputTokens !== undefined ||
      totalTokens !== undefined
    ) {
      tokenUsage = {
        ...(inputTokens !== undefined ? { inputTokens } : {}),
        ...(outputTokens !== undefined ? { outputTokens } : {}),
        ...(totalTokens !== undefined ? { totalTokens } : {}),
      };
    }
  }

  let estimatedCostUsd: number | null = null;
  let costStatus: "REPORTED" | "UNAVAILABLE" = "UNAVAILABLE";

  const openrouterMeta = providerMetadata?.openrouter;
  if (openrouterMeta && typeof openrouterMeta === "object") {
    const openrouterUsage = (
      openrouterMeta as { usage?: { cost?: unknown } }
    ).usage;
    if (
      openrouterUsage &&
      typeof openrouterUsage.cost === "number" &&
      Number.isFinite(openrouterUsage.cost) &&
      openrouterUsage.cost >= 0
    ) {
      estimatedCostUsd = openrouterUsage.cost;
      costStatus = "REPORTED";
    }
  }

  return {
    tokenUsage,
    estimatedCostUsd,
    costStatus,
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
  fallbackTriggered: boolean;
  status: "success" | "error";
  errorSummary?: string;
}

export function buildValidatedTurnTrace(params: BuildTurnTraceParams): AgentTrace {
  const { tokenUsage, estimatedCostUsd, costStatus } = extractUsageAndCost({
    usage: params.usage,
    providerMetadata: params.providerMetadata,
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
    totalLatencyMs: Math.max(0, Math.round(params.totalLatencyMs)),
    tokenUsage,
    estimatedCostUsd,
    costStatus,
    fallbackTriggered: params.fallbackTriggered,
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
