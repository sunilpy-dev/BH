import { createUIMessageStreamResponse } from "ai";
import { NextResponse } from "next/server";
import {
  prepareOrchestrationContext,
  runBhaiOrchestrationStream,
} from "./orchestrator";
import {
  BhaiChatRequestSchema,
  MAX_REQUEST_BODY_BYTES,
  type OrchestratorModelOverrides,
} from "./types";
import { formatZodIssues } from "@/lib/tools/shared";

function jsonError(
  status: number,
  code: string,
  message: string,
  details?: string[]
): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(details && details.length > 0 ? { details } : {}),
      },
    },
    { status }
  );
}

/**
 * Core HTTP handler for POST /api/bhai, separated from Next.js route exports for testability.
 */
export async function handleBhaiPost(
  req: Request,
  overrides?: OrchestratorModelOverrides
): Promise<Response> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_REQUEST_BODY_BYTES
    ) {
      return jsonError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Request body exceeds maximum allowed size of ${MAX_REQUEST_BODY_BYTES} bytes.`
      );
    }
  }

  let rawBodyText: string;
  try {
    rawBodyText = await req.text();
  } catch {
    return jsonError(400, "INVALID_BODY", "Failed to read request body.");
  }

  if (Buffer.byteLength(rawBodyText, "utf8") > MAX_REQUEST_BODY_BYTES) {
    return jsonError(
      413,
      "PAYLOAD_TOO_LARGE",
      `Request body exceeds maximum allowed size of ${MAX_REQUEST_BODY_BYTES} bytes.`
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBodyText);
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsedRequest = BhaiChatRequestSchema.safeParse(parsedJson);
  if (!parsedRequest.success) {
    return jsonError(
      400,
      "VALIDATION_ERROR",
      "Invalid chat request payload.",
      formatZodIssues(parsedRequest.error)
    );
  }

  let prepared;
  try {
    prepared = await prepareOrchestrationContext(parsedRequest.data, overrides);
  } catch {
    return jsonError(
      500,
      "INTERNAL_ERROR",
      "Unable to initialize Bhai orchestration context."
    );
  }

  if (!prepared.ok) {
    return jsonError(prepared.httpStatus, prepared.code, prepared.message);
  }

  const { stream } = runBhaiOrchestrationStream(prepared.context, req.signal);
  return createUIMessageStreamResponse({ stream });
}
