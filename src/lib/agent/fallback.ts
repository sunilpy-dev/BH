import type { LanguageModel } from "ai";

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

export interface FallbackExecutionResult<T> {
  ok: true;
  value: T;
  fallbackTriggered: boolean;
  successfulModelId: string;
}

export interface FallbackExecutionFailure {
  ok: false;
  fallbackTriggered: boolean;
  abortedByClient: boolean;
  emittedBeforeFailure: boolean;
  safeErrorMessage: string;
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

/**
 * Executes a streaming/model attempt on the primary model with timeout control, falling back
 * to the secondary model ONLY if the primary fails or times out before user-visible text begins.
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

  const primarySignal = linkAbortSignal(
    options.parentAbortSignal,
    options.timeoutMs
  );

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
  } catch {
    primarySignal.cleanup();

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
  }

  // Attempt 2: Fallback model (only reached when primary failed/timed out before emitting text)
  options.onAttemptStart?.({
    phase: "fallback",
    modelId: options.fallbackModelId,
    fallbackTriggered: true,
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
    };
  } catch {
    fallbackSignal.cleanup();

    if (options.parentAbortSignal?.aborted) {
      return {
        ok: false,
        fallbackTriggered: true,
        abortedByClient: true,
        emittedBeforeFailure: emittedOutput,
        safeErrorMessage: "Request cancelled by client.",
      };
    }

    return {
      ok: false,
      fallbackTriggered: true,
      abortedByClient: false,
      emittedBeforeFailure: emittedOutput,
      safeErrorMessage: emittedOutput
        ? "The fallback response stream was interrupted mid-generation."
        : "Both the primary and fallback AI models are currently unavailable or timed out. Please try again shortly.",
    };
  }
}
