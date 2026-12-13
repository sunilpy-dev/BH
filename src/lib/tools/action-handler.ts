import { NextResponse } from "next/server";
import {
  formatZodIssues,
  mutate_study_plan_or_recommend_action,
  MutateStudyPlanInputSchema,
  type ToolErrorCode,
} from "@/lib/tools";

const MAX_ACTION_BODY_BYTES = 16_384;

function actionJsonError(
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
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

function mapToolErrorToStatus(code: ToolErrorCode): number {
  switch (code) {
    case "VALIDATION_ERROR":
      return 400;
    case "NOT_FOUND":
      return 404;
    case "CONFLICT":
      return 409;
    case "DATABASE_ERROR":
    case "INTERNAL_ERROR":
      return 500;
  }
}

/**
 * HTTP POST handler for `/api/actions`, validating input with Zod and delegating
 * exclusively to the allowlisted Phase 2 action tool with student ownership checks.
 */
export async function handleActionsPost(req: Request): Promise<Response> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_ACTION_BODY_BYTES
    ) {
      return actionJsonError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Request body exceeds maximum allowed size of ${MAX_ACTION_BODY_BYTES} bytes.`
      );
    }
  }

  let rawBodyText: string;
  try {
    rawBodyText = await req.text();
  } catch {
    return actionJsonError(400, "INVALID_BODY", "Failed to read request body.");
  }

  if (Buffer.byteLength(rawBodyText, "utf8") > MAX_ACTION_BODY_BYTES) {
    return actionJsonError(
      413,
      "PAYLOAD_TOO_LARGE",
      `Request body exceeds maximum allowed size of ${MAX_ACTION_BODY_BYTES} bytes.`
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBodyText);
  } catch {
    return actionJsonError(
      400,
      "INVALID_JSON",
      "Request body must be valid JSON."
    );
  }

  const parsedInput = MutateStudyPlanInputSchema.safeParse(parsedJson);
  if (!parsedInput.success) {
    return actionJsonError(
      400,
      "VALIDATION_ERROR",
      "Invalid Action Card request payload.",
      formatZodIssues(parsedInput.error)
    );
  }

  const result = await mutate_study_plan_or_recommend_action(parsedInput.data);
  if (!result.ok) {
    return actionJsonError(
      mapToolErrorToStatus(result.error.code),
      result.error.code,
      result.error.message,
      result.error.details
    );
  }

  return NextResponse.json(
    {
      ok: true,
      data: result.data,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
