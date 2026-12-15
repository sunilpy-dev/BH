import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { z } from "zod";

export const DEFAULT_MODEL_TIMEOUT_MS = 25_000;
export const DEFAULT_FIRST_CHUNK_TIMEOUT_MS = 12_000;

/**
 * Verified Google Gemini Developer API Free Tier models (ai.google.dev/gemini-api/docs/models
 * & ai.google.dev/gemini-api/docs/pricing): both support Function Calling and Streaming
 * without requiring a Google Cloud Billing account for Free Tier quotas.
 */
export const APPROVED_PRIMARY_MODEL = "gemini-3.5-flash-lite" as const;
export const APPROVED_FALLBACK_MODEL = "gemini-3.1-flash-lite" as const;

export const APPROVED_GEMINI_MODELS = {
  primary: APPROVED_PRIMARY_MODEL,
  fallback: APPROVED_FALLBACK_MODEL,
} as const;

export type ApprovedPrimaryModelId = typeof APPROVED_PRIMARY_MODEL;
export type ApprovedFallbackModelId = typeof APPROVED_FALLBACK_MODEL;

export const ApprovedPrimaryModelSchema = z.literal(APPROVED_PRIMARY_MODEL);
export const ApprovedFallbackModelSchema = z.literal(APPROVED_FALLBACK_MODEL);

const MODEL_ENV_SPECS = [
  {
    name: "GEMINI_MODEL",
    role: "primary",
    schema: ApprovedPrimaryModelSchema,
  },
  {
    name: "PRIMARY_MODEL",
    role: "primary",
    schema: ApprovedPrimaryModelSchema,
  },
  {
    name: "GEMINI_FALLBACK_MODEL",
    role: "fallback",
    schema: ApprovedFallbackModelSchema,
  },
  {
    name: "FALLBACK_MODEL",
    role: "fallback",
    schema: ApprovedFallbackModelSchema,
  },
] as const;

const PLACEHOLDER_KEY_PATTERNS = [
  "your_key",
  "your-api-key",
  "your_gemini_api_key",
  "replace_me",
  "changeme",
  "aiza_example",
];

const GeminiConfigSchema = z
  .object({
    apiKey: z
      .string()
      .trim()
      .min(10, "GEMINI_API_KEY is missing or too short."),
    primaryModelId: ApprovedPrimaryModelSchema,
    fallbackModelId: ApprovedFallbackModelSchema,
  })
  .refine((cfg) => !Object.is(cfg.primaryModelId, cfg.fallbackModelId), {
    message: "Primary and fallback Gemini models must be distinct.",
  });

export interface ResolvedModelPair {
  primaryModelId: ApprovedPrimaryModelId;
  fallbackModelId: ApprovedFallbackModelId;
  primaryModel: LanguageModel;
  fallbackModel: LanguageModel;
}

export type ProviderConfigResult =
  | { ok: true; config: ResolvedModelPair }
  | {
      ok: false;
      code: "MODEL_NOT_CONFIGURED";
      message: string;
      missingVars: string[];
      invalidVars?: string[];
    };

function isPlaceholderValue(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_KEY_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * Validates Google Gemini API credentials (`GEMINI_API_KEY`) and enforces the exact,
 * fail-closed two-model Free Tier allowlist across `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL`
 * and legacy `PRIMARY_MODEL` / `FALLBACK_MODEL` before constructing any Gemini model.
 */
export function resolveGeminiModels(): ProviderConfigResult {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";

  if (!apiKey || isPlaceholderValue(apiKey)) {
    return {
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
      missingVars: ["GEMINI_API_KEY"],
      message:
        "Google Gemini API provider is not configured. Missing environment variable(s): GEMINI_API_KEY. Set it in .env.local before calling live models.",
    };
  }

  // Fail-closed validation of EVERY explicitly configured override variable,
  // including empty/whitespace values and lower-priority legacy aliases.
  const invalidVars: string[] = [];
  for (const spec of MODEL_ENV_SPECS) {
    const rawValue = process.env[spec.name];
    if (rawValue === undefined) {
      continue;
    }
    const parsedVar = spec.schema.safeParse(rawValue);
    if (!parsedVar.success) {
      invalidVars.push(spec.name);
    }
  }

  if (invalidVars.length > 0) {
    return {
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
      missingVars: [],
      invalidVars,
      message: `Gemini billing-safety check rejected disallowed or malformed model configuration in ${invalidVars.join(", ")}. Only approved Free Tier models are permitted (${APPROVED_PRIMARY_MODEL} for primary, ${APPROVED_FALLBACK_MODEL} for fallback).`,
    };
  }

  const primaryModelId =
    process.env.GEMINI_MODEL ??
    process.env.PRIMARY_MODEL ??
    APPROVED_PRIMARY_MODEL;

  const fallbackModelId =
    process.env.GEMINI_FALLBACK_MODEL ??
    process.env.FALLBACK_MODEL ??
    APPROVED_FALLBACK_MODEL;

  const parsed = GeminiConfigSchema.safeParse({
    apiKey,
    primaryModelId,
    fallbackModelId,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
      missingVars: ["GEMINI_API_KEY"],
      message: "Google Gemini environment configuration is invalid.",
    };
  }

  const google = createGoogleGenerativeAI({
    apiKey: parsed.data.apiKey,
  });

  return {
    ok: true,
    config: {
      primaryModelId: parsed.data.primaryModelId,
      fallbackModelId: parsed.data.fallbackModelId,
      primaryModel: google(parsed.data.primaryModelId),
      fallbackModel: google(parsed.data.fallbackModelId),
    },
  };
}
