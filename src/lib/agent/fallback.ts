import type { LanguageModel } from "ai";

export interface PrimaryFailureDiagnostics {
  primaryErrorCategory?: ProviderErrorCategory;
  primaryErrorSummary?: string;
  primaryLatencyMs?: number;
}

export interface FallbackExecutionOptions<T> {
  primaryModel: LanguageModel;
  fallbackModel: LanguageModel;
  primaryModelId: string;
  fallbackModelId: string;
  timeoutMs: number;
  parentAbortSignal?: AbortSignal;
  onAttemptStart?: (info: {
    phase: "primary" | "fallback";
    modelId: string;
    fallbackTriggered: boolean;
    primaryErrorCategory?: ProviderErrorCategory;
    primaryErrorSummary?: string;
    primaryLatencyMs?: number;
  }) => void;
  executeAttempt: (params: {
    model: LanguageModel;
    modelId: string;
    phase: "primary" | "fallback";
    abortSignal: AbortSignal;
    hasEmittedOutput: () => boolean;
    markOutputEmitted: () => void;
  }) => Promise<T>;
}

export interface FallbackExecutionResult<T> extends PrimaryFailureDiagnostics {
  ok: true;
  value: T;
  fallbackTriggered: boolean;
  successfulModelId: string;
}

export interface FallbackExecutionFailure extends PrimaryFailureDiagnostics {
  ok: false;
  fallbackTriggered: boolean;
  abortedByClient: boolean;
  emittedBeforeFailure: boolean;
  safeErrorMessage: string;
}

export type ProviderErrorCategory =
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER_UNAVAILABLE"
  | "AUTH_INVALID"
  | "BAD_REQUEST"
  | "CLIENT_ABORT"
  | "UNKNOWN";

export interface ClassifiedProviderError {
  retryable: boolean;
  category: ProviderErrorCategory;
  safeUserMessage: string;
}

function readNumericStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== "object") {
    return undefined;
  }
  const candidate = err as {
    statusCode?: unknown;
    status?: unknown;
    cause?: unknown;
  };
  if (typeof candidate.statusCode === "number") {
    return candidate.statusCode;
  }
  if (typeof candidate.status === "number") {
    return candidate.status;
  }
  if (candidate.cause && typeof candidate.cause === "object") {
    return readNumericStatusCode(candidate.cause);
  }
  return undefined;
}

function readErrorCodeOrName(err: unknown): string {
  if (!err || typeof err !== "object") {
    return "";
  }
  const candidate = err as { name?: unknown; code?: unknown };
  return `${typeof candidate.name === "string" ? candidate.name : ""} ${
    typeof candidate.code === "string" ? candidate.code : ""
  }`.toLowerCase();
}

/**
 * Classifies provider/model errors so authentication, validation, and application
 * logic failures fail fast instead of falsely retrying on the fallback model.
 */
export function classifyProviderError(
  err: unknown,
  didTimeout: boolean
): ClassifiedProviderError {
  if (didTimeout) {
    return {
      retryable: true,
      category: "TIMEOUT",
      safeUserMessage:
        "The AI model timed out before completing the response. Please try again shortly.",
    };
  }

  const statusCode = readNumericStatusCode(err);
  const nameAndCode = readErrorCodeOrName(err);
  const rawMessage =
    err instanceof Error
      ? err.message.toLowerCase()
      : typeof err === "string"
        ? err.toLowerCase()
        : "";

  // Non-retryable authentication / credential / permission errors (same API key applies to fallback)
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    rawMessage.includes("api_key_invalid") ||
    rawMessage.includes("api key not valid") ||
    rawMessage.includes("invalid api key") ||
    rawMessage.includes("unauthorized") ||
    rawMessage.includes("authentication failed") ||
    rawMessage.includes("permission_denied")
  ) {
    return {
      retryable: false,
      category: "AUTH_INVALID",
      safeUserMessage:
        "Google Gemini API authentication failed. Verify GEMINI_API_KEY in .env.local and try again.",
    };
  }

  // Non-retryable validation or application logic errors
  if (
    statusCode === 400 ||
    nameAndCode.includes("zoderror") ||
    nameAndCode.includes("typevalidationerror") ||
    rawMessage.includes("validation_error") ||
    rawMessage.includes("invalid tool arguments")
  ) {
    return {
      retryable: false,
      category: "BAD_REQUEST",
      safeUserMessage:
        "The model request could not be validated. Please rephrase your question and try again.",
    };
  }

  // Retryable rate limits / quota exhaustion
  if (
    statusCode === 429 ||
    rawMessage.includes("rate limit") ||
    rawMessage.includes("too many requests") ||
    rawMessage.includes("resource_exhausted") ||
    rawMessage.includes("quota exceeded")
  ) {
    return {
      retryable: true,
      category: "RATE_LIMIT",
      safeUserMessage:
        "The AI provider is temporarily rate-limited. Please wait a moment and try again.",
    };
  }

  // Retryable timeouts / upstream outages / model unavailability
  if (
    statusCode === 408 ||
    statusCode === 404 ||
    (statusCode !== undefined && statusCode >= 500) ||
    rawMessage.includes("timed out") ||
    rawMessage.includes("timeout") ||
    rawMessage.includes("overloaded") ||
    rawMessage.includes("unavailable") ||
    rawMessage.includes("econnreset") ||
    rawMessage.includes("etimedout") ||
    rawMessage.includes("fetch failed")
  ) {
    return {
      retryable: true,
      category: "PROVIDER_UNAVAILABLE",
      safeUserMessage:
        "The AI model provider is temporarily unavailable. Please try again shortly.",
    };
  }

  return {
    retryable: true,
    category: "UNKNOWN",
    safeUserMessage:
      "The AI model could not complete this request. Please try again shortly.",
  };
}

function linkAbortSignal(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number
): {
  controller: AbortController;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => {
    controller.abort(parentSignal?.reason ?? new Error("Client disconnected"));
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      onParentAbort();
    } else {
      parentSignal.addEventListener("abort", onParentAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Model request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  return {
    controller,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener("abort", onParentAbort);
      }
    },
  };
}

const SAFE_PROVIDER_REASON_TOKENS = [
  "UNAVAILABLE",
  "RESOURCE_EXHAUSTED",
  "DEADLINE_EXCEEDED",
  "INTERNAL",
  "NOT_FOUND",
  "OVERLOADED",
  "PERMISSION_DENIED",
  "UNAUTHENTICATED",
  "INVALID_ARGUMENT",
  "ABORTED",
] as const;

function readSafeProviderReasonToken(err: unknown): string | undefined {
  const candidates: string[] = [];
  if (err instanceof Error && err.message) {
    candidates.push(err.message);
  } else if (typeof err === "string") {
    candidates.push(err);
  }
  if (err && typeof err === "object") {
    const dataErr = (
      err as { data?: { error?: { status?: unknown; message?: unknown } } }
    ).data?.error;
    if (typeof dataErr?.status === "string") {
      candidates.push(dataErr.status);
    }
    if (typeof dataErr?.message === "string") {
      candidates.push(dataErr.message);
    }
  }
  const combined = candidates.join(" ").toUpperCase();
  for (const token of SAFE_PROVIDER_REASON_TOKENS) {
    if (combined.includes(token)) {
      return token;
    }
  }
  if (combined.includes("RATE LIMIT") || combined.includes("TOO MANY REQUESTS")) {
    return "RATE_LIMITED";
  }
  if (combined.includes("TIMED OUT") || combined.includes("TIMEOUT")) {
    return "TIMEOUT";
  }
  if (combined.includes("FETCH FAILED") || combined.includes("ECONNRESET")) {
    return "NETWORK_ERROR";
  }
  return undefined;
}

/**
 * Builds a strict, allowlist-based diagnostic summary for the failed primary attempt
 * without leaking raw upstream messages, keys, headers, bodies, or stack traces.
 */
export function buildSanitizedPrimaryErrorSummary(
  err: unknown,
  classification: ClassifiedProviderError,
  didTimeout: boolean
): string {
  if (didTimeout || classification.category === "TIMEOUT") {
    return "TIMEOUT — Request timed out";
  }
  const statusCode = readNumericStatusCode(err);
  const reasonToken = readSafeProviderReasonToken(err);

  if (statusCode !== undefined) {
    return `HTTP ${statusCode} — ${reasonToken ?? classification.category}`.slice(
      0,
      160
    );
  }
  if (reasonToken) {
    return `${classification.category} — ${reasonToken}`.slice(0, 160);
  }
  return `${classification.category} — Primary attempt failed`.slice(0, 160);
}

/**
 * Executes a streaming/model attempt on the primary model with timeout control, falling back
 * to the secondary model ONLY on retryable provider failures before user-visible text begins.
 */
export async function executeWithModelFallback<T>(
  options: FallbackExecutionOptions<T>
): Promise<FallbackExecutionResult<T> | FallbackExecutionFailure> {
  let emittedOutput = false;
  const hasEmittedOutput = () => emittedOutput;
  const markOutputEmitted = () => {
    emittedOutput = true;
  };

  // Attempt 1: Primary model
  options.onAttemptStart?.({
    phase: "primary",
    modelId: options.primaryModelId,
    fallbackTriggered: false,
  });

  const primaryStartedAt = Date.now();
  const primarySignal = linkAbortSignal(
    options.parentAbortSignal,
    options.timeoutMs
  );

  let primaryClassification: ClassifiedProviderError | null = null;
  let primaryDiagnostics: PrimaryFailureDiagnostics = {};

  try {
    const value = await options.executeAttempt({
      model: options.primaryModel,
      modelId: options.primaryModelId,
      phase: "primary",
      abortSignal: primarySignal.controller.signal,
      hasEmittedOutput,
      markOutputEmitted,
    });
    primarySignal.cleanup();
    return {
      ok: true,
      value,
      fallbackTriggered: false,
      successfulModelId: options.primaryModelId,
    };
  } catch (err) {
    primarySignal.cleanup();
    const primaryLatencyMs = Math.max(0, Date.now() - primaryStartedAt);

    if (options.parentAbortSignal?.aborted) {
      return {
        ok: false,
        fallbackTriggered: false,
        abortedByClient: true,
        emittedBeforeFailure: emittedOutput,
        safeErrorMessage: "Request cancelled by client.",
      };
    }

    // Never switch models after assistant tokens have already been delivered to the user.
    if (emittedOutput) {
      return {
        ok: false,
        fallbackTriggered: false,
        abortedByClient: false,
        emittedBeforeFailure: true,
        safeErrorMessage: primarySignal.didTimeout()
          ? "The response stream timed out mid-generation. Partial output was stopped safely."
          : "The response stream was interrupted mid-generation. Partial output was stopped safely.",
      };
    }

    const timedOut = primarySignal.didTimeout();
    primaryClassification = classifyProviderError(err, timedOut);
    primaryDiagnostics = {
      primaryErrorCategory: primaryClassification.category,
      primaryErrorSummary: buildSanitizedPrimaryErrorSummary(
        err,
        primaryClassification,
        timedOut
      ),
      primaryLatencyMs,
    };
    if (!primaryClassification.retryable) {
      return {
        ok: false,
        fallbackTriggered: false,
        abortedByClient: false,
        emittedBeforeFailure: false,
        safeErrorMessage: primaryClassification.safeUserMessage,
        ...primaryDiagnostics,
      };
    }
  }

  // Attempt 2: Fallback model (reached only on retryable provider failure before text emission)
  options.onAttemptStart?.({
    phase: "fallback",
    modelId: options.fallbackModelId,
    fallbackTriggered: true,
    ...primaryDiagnostics,
  });

  const fallbackSignal = linkAbortSignal(
    options.parentAbortSignal,
    options.timeoutMs
  );

  try {
    const value = await options.executeAttempt({
      model: options.fallbackModel,
      modelId: options.fallbackModelId,
      phase: "fallback",
      abortSignal: fallbackSignal.controller.signal,
      hasEmittedOutput,
      markOutputEmitted,
    });
    fallbackSignal.cleanup();
    return {
      ok: true,
      value,
      fallbackTriggered: true,
      successfulModelId: options.fallbackModelId,
      ...primaryDiagnostics,
    };
  } catch (err) {
    fallbackSignal.cleanup();

    if (options.parentAbortSignal?.aborted) {
      return {
        ok: false,
        fallbackTriggered: true,
        abortedByClient: true,
        emittedBeforeFailure: emittedOutput,
        safeErrorMessage: "Request cancelled by client.",
        ...primaryDiagnostics,
      };
    }

    const fallbackClassification = classifyProviderError(
      err,
      fallbackSignal.didTimeout()
    );

    if (emittedOutput) {
      return {
        ok: false,
        fallbackTriggered: true,
        abortedByClient: false,
        emittedBeforeFailure: true,
        safeErrorMessage:
          "The fallback response stream was interrupted mid-generation.",
        ...primaryDiagnostics,
      };
    }

    if (
      primaryClassification?.category === "RATE_LIMIT" ||
      fallbackClassification.category === "RATE_LIMIT"
    ) {
      return {
        ok: false,
        fallbackTriggered: true,
        abortedByClient: false,
        emittedBeforeFailure: false,
        safeErrorMessage:
          "Both the primary and fallback AI models are currently rate-limited. Please wait a moment and try again.",
        ...primaryDiagnostics,
      };
    }

    if (fallbackClassification.category === "AUTH_INVALID") {
      return {
        ok: false,
        fallbackTriggered: true,
        abortedByClient: false,
        emittedBeforeFailure: false,
        safeErrorMessage: fallbackClassification.safeUserMessage,
        ...primaryDiagnostics,
      };
    }

    return {
      ok: false,
      fallbackTriggered: true,
      abortedByClient: false,
      emittedBeforeFailure: false,
      safeErrorMessage:
        "Both the primary and fallback AI models are currently unavailable or timed out. Please try again shortly.",
      ...primaryDiagnostics,
    };
  }
}
