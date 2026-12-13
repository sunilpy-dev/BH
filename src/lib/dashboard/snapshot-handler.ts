import { NextResponse } from "next/server";
import { identifierSchema } from "@/lib/schemas";
import { formatZodIssues } from "@/lib/tools/shared";
import { loadPersonaSnapshotById } from "./snapshots";

function snapshotJsonError(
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

/**
 * HTTP GET handler for `/api/snapshot?studentId=...`, separated for integration testability.
 */
export async function handleSnapshotGet(req: Request): Promise<Response> {
  let studentIdParam: string | null;
  try {
    const url = new URL(req.url);
    studentIdParam = url.searchParams.get("studentId");
  } catch {
    return snapshotJsonError(
      400,
      "INVALID_URL",
      "Invalid snapshot request URL."
    );
  }

  const parsedId = identifierSchema.safeParse(studentIdParam ?? "");
  if (!parsedId.success) {
    return snapshotJsonError(
      400,
      "VALIDATION_ERROR",
      "A valid 'studentId' query parameter is required.",
      formatZodIssues(parsedId.error)
    );
  }

  const result = await loadPersonaSnapshotById(parsedId.data);
  if (!result.ok) {
    return snapshotJsonError(
      result.code === "NOT_FOUND" ? 404 : 500,
      result.code,
      result.errorMessage
    );
  }

  return NextResponse.json(
    {
      ok: true,
      snapshot: result.snapshot,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
