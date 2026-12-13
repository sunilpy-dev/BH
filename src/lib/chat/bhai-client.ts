import type { ActionPayloadUnion, MutateStudyPlanData } from "@/lib/tools";
import type {
  StudentSnapshotBundle,
  UiChatMessage,
  UiModelStatus,
  UiSpecialistHandoff,
  UiToolStep,
  UiTraceView,
} from "@/lib/types/workspace";

const MAX_HISTORY_FOR_REQUEST = 12;
const MAX_MESSAGE_CHARS = 2_000;

export interface ApiErrorInfo {
  code: string;
  message: string;
  details?: string[];
  httpStatus?: number;
}

export type ParsedBhaiStreamChunk =
  | { type: "start"; messageId?: string }
  | { type: "text-start"; id?: string }
  | { type: "text-delta"; id?: string; delta: string }
  | { type: "text-end"; id?: string }
  | {
      type: "data-tool-progress";
      id?: string;
      data: {
        stepId: string;
        toolName: string;
        label: string;
        status: "started" | "completed" | "error";
        latencyMs?: number;
        summary?: string;
      };
    }
  | {
      type: "data-handoff";
      id?: string;
      data: {
        handoffId: string;
        specialist: "LILIC" | "PLUTO" | "KABIR" | "UZI";
        specialistLabel: string;
        reason: string;
        status: "started" | "completed" | "error";
        latencyMs?: number;
        summary?: string;
        verificationRequired?: boolean;
      };
    }
  | {
      type: "data-action-cards";
      data: { cards: MutateStudyPlanData[] };
    }
  | {
      type: "data-model-status";
      data: UiModelStatus;
    }
  | {
      type: "data-trace";
      data: {
        trace: Omit<UiTraceView, "persisted">;
        persisted: boolean;
      };
    }
  | { type: "finish"; finishReason?: string }
  | { type: "error"; errorText?: string }
  | { type: "unknown"; rawType: string };

/**
 * Builds a `POST /api/bhai` request payload conforming to `BhaiChatRequestSchema`
 * (`MAX_HISTORY_MESSAGES = 12`, `MAX_MESSAGE_LENGTH = 2000`), isolated to one persona.
 */
export function buildBhaiRequestPayload(params: {
  studentId: string;
  conversationId: string;
  history: UiChatMessage[];
  userMessage: string;
}) {
  const trimmedUser = params.userMessage.trim().slice(0, MAX_MESSAGE_CHARS);
  const priorTurns = params.history
    .filter((msg) => msg.content.trim().length > 0 && !msg.isStreaming)
    .slice(-(MAX_HISTORY_FOR_REQUEST - 1))
    .map((msg) => ({
      id: msg.id,
      role: msg.role,
      content: msg.content.trim().slice(0, MAX_MESSAGE_CHARS),
    }));

  return {
    studentId: params.studentId,
    conversationId: params.conversationId,
    message: trimmedUser,
    messages: [
      ...priorTurns,
      {
        role: "user" as const,
        content: trimmedUser,
      },
    ],
  };
}

/**
 * Parses buffered SSE text into complete JSON stream chunks plus the trailing incomplete buffer.
 */
export function parseSseBuffer(buffer: string): {
  chunks: ParsedBhaiStreamChunk[];
  remainingBuffer: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const lastNewline = normalized.lastIndexOf("\n");
  if (lastNewline === -1) {
    return { chunks: [], remainingBuffer: normalized };
  }

  const completePart = normalized.slice(0, lastNewline + 1);
  const remainingBuffer = normalized.slice(lastNewline + 1);
  const chunks: ParsedBhaiStreamChunk[] = [];

  for (const rawLine of completePart.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) {
      continue;
    }
    if (!line.startsWith("data:")) {
      continue;
    }
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") {
      continue;
    }
    try {
      const parsed = JSON.parse(payload) as Record<string, unknown>;
      const type = typeof parsed.type === "string" ? parsed.type : "unknown";
      switch (type) {
        case "start":
        case "text-start":
        case "text-delta":
        case "text-end":
        case "data-tool-progress":
        case "data-handoff":
        case "data-action-cards":
        case "data-model-status":
        case "data-trace":
        case "finish":
        case "error":
          chunks.push(parsed as unknown as ParsedBhaiStreamChunk);
          break;
        default:
          chunks.push({ type: "unknown", rawType: type });
          break;
      }
    } catch {
      // Ignore malformed SSE comment/chunk lines rather than crashing the stream reader.
    }
  }

  return { chunks, remainingBuffer };
}

function upsertToolStep(
  existing: UiToolStep[] | undefined,
  nextStep: UiToolStep
): UiToolStep[] {
  const steps = existing ? [...existing] : [];
  const index = steps.findIndex((item) => item.stepId === nextStep.stepId);
  if (index === -1) {
    steps.push(nextStep);
  } else {
    steps[index] = { ...steps[index], ...nextStep };
  }
  return steps;
}

function upsertHandoff(
  existing: UiSpecialistHandoff[] | undefined,
  nextHandoff: UiSpecialistHandoff
): UiSpecialistHandoff[] {
  const handoffs = existing ? [...existing] : [];
  const index = handoffs.findIndex(
    (item) => item.handoffId === nextHandoff.handoffId
  );
  if (index === -1) {
    handoffs.push(nextHandoff);
  } else {
    handoffs[index] = { ...handoffs[index], ...nextHandoff };
  }
  return handoffs;
}

/**
 * Pure reducer that applies a parsed UIMessageStream SSE chunk onto an assistant `UiChatMessage`.
 */
export function applyBhaiStreamChunk(
  message: UiChatMessage,
  chunk: ParsedBhaiStreamChunk
): UiChatMessage {
  switch (chunk.type) {
    case "start":
      return {
        ...message,
        isStreaming: true,
      };

    case "data-model-status":
      return {
        ...message,
        modelStatus: chunk.data,
      };

    case "data-tool-progress":
      return {
        ...message,
        toolSteps: upsertToolStep(message.toolSteps, {
          stepId: chunk.data.stepId,
          toolName: chunk.data.toolName,
          label: chunk.data.label,
          kind: "tool",
          status: chunk.data.status,
          latencyMs: chunk.data.latencyMs,
        }),
      };

    case "data-handoff": {
      const handoffStep: UiToolStep = {
        stepId: `handoff-step-${chunk.data.handoffId}`,
        toolName: `${chunk.data.specialist.toLowerCase()}_specialist`,
        label: `Consulting ${chunk.data.specialistLabel}`,
        kind: "handoff",
        status: chunk.data.status,
        latencyMs: chunk.data.latencyMs,
      };

      return {
        ...message,
        toolSteps: upsertToolStep(message.toolSteps, handoffStep),
        handoffs: upsertHandoff(message.handoffs, {
          handoffId: chunk.data.handoffId,
          specialist: chunk.data.specialist,
          specialistLabel: chunk.data.specialistLabel,
          reason: chunk.data.reason,
          status: chunk.data.status,
          latencyMs: chunk.data.latencyMs,
          summary: chunk.data.summary,
          verificationRequired: chunk.data.verificationRequired,
        }),
      };
    }

    case "text-start":
      return {
        ...message,
        toolSteps: upsertToolStep(message.toolSteps, {
          stepId: "generation-step",
          toolName: "response_stream",
          label: "Generating grounded response…",
          kind: "generation",
          status: "started",
        }),
      };

    case "text-delta":
      return {
        ...message,
        content: `${message.content}${chunk.delta}`,
        toolSteps: upsertToolStep(message.toolSteps, {
          stepId: "generation-step",
          toolName: "response_stream",
          label: "Generating grounded response…",
          kind: "generation",
          status: "started",
        }),
      };

    case "text-end":
      return {
        ...message,
        toolSteps: upsertToolStep(message.toolSteps, {
          stepId: "generation-step",
          toolName: "response_stream",
          label: "Response generated",
          kind: "generation",
          status: "completed",
        }),
      };

    case "data-action-cards":
      return {
        ...message,
        actionCards: chunk.data.cards,
      };

    case "data-trace":
      return {
        ...message,
        trace: {
          ...chunk.data.trace,
          persisted: chunk.data.persisted,
          isPreviewPlaceholder: false,
        },
      };

    case "error": {
      const updatedSteps = (message.toolSteps ?? []).map((step) =>
        step.status === "started" ? { ...step, status: "error" as const } : step
      );
      const updatedHandoffs = (message.handoffs ?? []).map((handoff) =>
        handoff.status === "started"
          ? { ...handoff, status: "error" as const }
          : handoff
      );
      return {
        ...message,
        isStreaming: false,
        errorMessage:
          chunk.errorText ??
          "The assistant failed to complete this response. Please try again.",
        toolSteps: updatedSteps,
        handoffs: updatedHandoffs,
      };
    }

    case "finish": {
      const finalizedSteps = (message.toolSteps ?? []).map((step) =>
        step.kind === "generation" && step.status === "started"
          ? { ...step, label: "Response generated", status: "completed" as const }
          : step
      );
      return {
        ...message,
        isStreaming: false,
        toolSteps: finalizedSteps,
      };
    }

    case "unknown":
      return message;
  }
}

export async function parseApiErrorResponse(
  response: Response,
  fallbackMessage: string
): Promise<ApiErrorInfo> {
  try {
    const parsed = (await response.json()) as {
      error?: { code?: string; message?: string; details?: string[] };
    };
    if (parsed?.error?.message) {
      return {
        code: parsed.error.code ?? `HTTP_${response.status}`,
        message: parsed.error.message,
        details: parsed.error.details,
        httpStatus: response.status,
      };
    }
  } catch {
    // Non-JSON error body
  }
  return {
    code: `HTTP_${response.status}`,
    message: fallbackMessage,
    httpStatus: response.status,
  };
}

/**
 * Streams a chat turn from `POST /api/bhai`, forwarding every parsed SSE chunk until completion or abort.
 */
export async function streamBhaiChat(params: {
  studentId: string;
  conversationId: string;
  history: UiChatMessage[];
  userMessage: string;
  signal: AbortSignal;
  fetchImpl?: typeof fetch;
  onChunk: (chunk: ParsedBhaiStreamChunk) => void;
}): Promise<
  | { ok: true }
  | { ok: false; aborted: boolean; error?: ApiErrorInfo }
> {
  const fetcher = params.fetchImpl ?? fetch;
  const payload = buildBhaiRequestPayload({
    studentId: params.studentId,
    conversationId: params.conversationId,
    history: params.history,
    userMessage: params.userMessage,
  });

  let response: Response;
  try {
    response = await fetcher("/api/bhai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, aborted: true };
    }
    return {
      ok: false,
      aborted: false,
      error: {
        code: "NETWORK_ERROR",
        message:
          "Unable to reach the Bhai backend service. Check that the server is running and retry.",
      },
    };
  }

  if (!response.ok) {
    const apiError = await parseApiErrorResponse(
      response,
      `Bhai request failed with status ${response.status}.`
    );
    return { ok: false, aborted: false, error: apiError };
  }

  if (!response.body) {
    return {
      ok: false,
      aborted: false,
      error: {
        code: "EMPTY_STREAM",
        message: "The server returned an empty response stream.",
      },
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        if (buffer.trim().length > 0) {
          const flushed = parseSseBuffer(`${buffer}\n`);
          for (const chunk of flushed.chunks) {
            params.onChunk(chunk);
          }
        }
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseBuffer(buffer);
      buffer = parsed.remainingBuffer;
      for (const chunk of parsed.chunks) {
        params.onChunk(chunk);
      }
    }
    return { ok: true };
  } catch (err) {
    if (
      params.signal.aborted ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      return { ok: false, aborted: true };
    }
    return {
      ok: false,
      aborted: false,
      error: {
        code: "STREAM_READ_ERROR",
        message: "The response stream was interrupted before completion.",
      },
    };
  } finally {
    reader.releaseLock();
  }
}

/**
 * Executes a validated Action Card request against `POST /api/actions`.
 */
export async function executeActionCardRequest(params: {
  studentId: string;
  action: ActionPayloadUnion;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; data: MutateStudyPlanData }
  | { ok: false; aborted: boolean; error?: ApiErrorInfo }
> {
  const fetcher = params.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetcher("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentId: params.studentId,
        action: params.action,
      }),
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, aborted: true };
    }
    return {
      ok: false,
      aborted: false,
      error: {
        code: "NETWORK_ERROR",
        message: "Network failure while contacting `/api/actions`.",
      },
    };
  }

  if (!response.ok) {
    const apiError = await parseApiErrorResponse(
      response,
      `Action request failed with status ${response.status}.`
    );
    return { ok: false, aborted: false, error: apiError };
  }

  try {
    const body = (await response.json()) as {
      ok?: boolean;
      data?: MutateStudyPlanData;
    };
    if (!body?.ok || !body.data) {
      return {
        ok: false,
        aborted: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Unexpected response shape from `/api/actions`.",
        },
      };
    }
    return { ok: true, data: body.data };
  } catch {
    return {
      ok: false,
      aborted: false,
      error: {
        code: "INVALID_RESPONSE",
        message: "Failed to decode JSON response from `/api/actions`.",
      },
    };
  }
}

/**
 * Fetches an up-to-date live MongoDB snapshot for `studentId` from `GET /api/snapshot`.
 */
export async function fetchStudentSnapshot(params: {
  studentId: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; snapshot: StudentSnapshotBundle }
  | { ok: false; aborted: boolean; error?: ApiErrorInfo }
> {
  const fetcher = params.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetcher(
      `/api/snapshot?studentId=${encodeURIComponent(params.studentId)}`,
      {
        method: "GET",
        cache: "no-store",
        signal: params.signal,
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, aborted: true };
    }
    return {
      ok: false,
      aborted: false,
      error: {
        code: "NETWORK_ERROR",
        message: "Network failure while refreshing student snapshot.",
      },
    };
  }

  if (!response.ok) {
    const apiError = await parseApiErrorResponse(
      response,
      `Snapshot refresh failed with status ${response.status}.`
    );
    return { ok: false, aborted: false, error: apiError };
  }

  try {
    const body = (await response.json()) as {
      ok?: boolean;
      snapshot?: StudentSnapshotBundle;
    };
    if (!body?.ok || !body.snapshot) {
      return {
        ok: false,
        aborted: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Unexpected response shape from `/api/snapshot`.",
        },
      };
    }
    return { ok: true, snapshot: body.snapshot };
  } catch {
    return {
      ok: false,
      aborted: false,
      error: {
        code: "INVALID_RESPONSE",
        message: "Failed to decode JSON response from `/api/snapshot`.",
      },
    };
  }
}
