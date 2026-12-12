import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import { z } from "zod";

export const DEFAULT_MODEL_TIMEOUT_MS = 25_000;
export const DEFAULT_FIRST_CHUNK_TIMEOUT_MS = 12_000;

const PLACEHOLDER_KEY_PATTERNS = [
  "your_key",
  "your-api-key",
  "replace_me",
  "changeme",
  "sk-or-v1-example",
];

const OpenRouterConfigSchema = z.object({
  apiKey: z.string().trim().min(10, "OPENROUTER_API_KEY is missing or too short."),
  primaryModelId: z.string().trim().min(1, "PRIMARY_MODEL is not configured."),
  fallbackModelId: z.string().trim().min(1, "FALLBACK_MODEL is not configured."),
});

export interface ResolvedModelPair {
  primaryModelId: string;
  fallbackModelId: string;
  primaryModel: LanguageModel;
  fallbackModel: LanguageModel;
}

export type ProviderConfigResult =
  | { ok: true; config: ResolvedModelPair }
  | { ok: false; code: "MODEL_NOT_CONFIGURED"; message: string; missingVars: string[] };

function isPlaceholderValue(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_KEY_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * Validates OpenRouter environment variables without exposing secret values or throwing raw headers.
 */
export function resolveOpenRouterModels(): ProviderConfigResult {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim() ?? "";
  const primaryModelId = process.env.PRIMARY_MODEL?.trim() ?? "";
  const fallbackModelId = process.env.FALLBACK_MODEL?.trim() ?? "";

  const missingVars: string[] = [];
  if (!apiKey || isPlaceholderValue(apiKey)) {
    missingVars.push("OPENROUTER_API_KEY");
  }
  if (!primaryModelId) {
    missingVars.push("PRIMARY_MODEL");
  }
  if (!fallbackModelId) {
    missingVars.push("FALLBACK_MODEL");
  }

  if (missingVars.length > 0) {
    return {
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
      missingVars,
      message: `OpenRouter provider is not configured. Missing environment variable(s): ${missingVars.join(", ")}. Set them in .env.local before calling live models.`,
    };
  }

  const parsed = OpenRouterConfigSchema.safeParse({
    apiKey,
    primaryModelId,
    fallbackModelId,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
      missingVars: ["OPENROUTER_API_KEY", "PRIMARY_MODEL", "FALLBACK_MODEL"],
      message: "OpenRouter environment configuration is invalid.",
    };
  }

  const openrouter = createOpenRouter({
    apiKey: parsed.data.apiKey,
    compatibility: "strict",
    appName: "Bhai: The Agentic Study Orchestrator",
  });

  return {
    ok: true,
    config: {
      primaryModelId: parsed.data.primaryModelId,
      fallbackModelId: parsed.data.fallbackModelId,
      primaryModel: openrouter.chat(parsed.data.primaryModelId, {
        usage: { include: true },
      }),
      fallbackModel: openrouter.chat(parsed.data.fallbackModelId, {
        usage: { include: true },
      }),
    },
  };
}
