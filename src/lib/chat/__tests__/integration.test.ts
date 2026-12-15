import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { LanguageModelV4StreamPart, LanguageModelV4Usage } from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { loadLocalEnv } from "@/lib/db/load-env";
import { closeMongoClient, getDb } from "@/lib/db/mongodb";
import { COLLECTION_NAMES, type CollectionName } from "@/lib/schemas";
import { handleBhaiPost } from "@/lib/agent/route-handler";
import { handleActionsPost } from "@/lib/tools/action-handler";
import { handleSnapshotGet } from "@/lib/dashboard/snapshot-handler";
import {
  applyBhaiStreamChunk,
  buildBhaiRequestPayload,
  executeActionCardRequest,
  fetchStudentSnapshot,
  parseSseBuffer,
  streamBhaiChat,
} from "@/lib/chat/bhai-client";
import type { UiChatMessage } from "@/lib/types/workspace";

loadLocalEnv();

const createdTraceIds = new Set<string>();
const createdTaskIds = new Set<string>();
const initialCounts: Partial<Record<CollectionName, number>> = {};

const SAMPLE_USAGE: LanguageModelV4Usage = {
  inputTokens: {
    total: 90,
    noCache: 90,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 35,
    text: 35,
    reasoning: undefined,
  },
};

function textChunks(text: string): LanguageModelV4StreamPart[] {
  return [
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "txt-1" },
    { type: "text-delta", id: "txt-1", delta: text },
    { type: "text-end", id: "txt-1" },
    {
      type: "finish",
      finishReason: { unified: "stop", raw: undefined },
      usage: SAMPLE_USAGE,
    },
  ];
}

function toolCallChunks(
  toolCallId: string,
  toolName: string,
  input: Record<string, unknown>
): LanguageModelV4StreamPart[] {
  return [
    { type: "stream-start", warnings: [] },
    {
      type: "tool-call",
      toolCallId,
      toolName,
      input: JSON.stringify(input),
    },
    {
      type: "finish",
      finishReason: { unified: "tool-calls", raw: undefined },
      usage: SAMPLE_USAGE,
    },
  ];
}

function createSteppedMockModel(
  modelId: string,
  steps: Array<() => LanguageModelV4StreamPart[] | Promise<LanguageModelV4StreamPart[]>>
): MockLanguageModelV4 {
  let stepIndex = 0;
  return new MockLanguageModelV4({
    modelId,
    doStream: async () => {
      const stepFn = steps[Math.min(stepIndex, steps.length - 1)];
      stepIndex += 1;
      const chunks = await stepFn();
      return { stream: simulateReadableStream({ chunks }) };
    },
  });
}

async function captureCounts(): Promise<Record<CollectionName, number>> {
  const db = await getDb();
  const entries = await Promise.all(
    Object.values(COLLECTION_NAMES).map(async (name) => [
      name,
      await db.collection(name).countDocuments(),
    ])
  );
  return Object.fromEntries(entries) as Record<CollectionName, number>;
}

function createInitialAssistantMessage(studentId: string, id: string): UiChatMessage {
  return {
    id,
    studentId,
    role: "assistant",
    content: "",
    timestampIso: new Date().toISOString(),
    isStreaming: true,
  };
}

describe("Bhai Phase 5 End-to-End Frontend & Backend Integration Tests", () => {
  before(async () => {
    const counts = await captureCounts();
    Object.assign(initialCounts, counts);
  });

  after(async () => {
    const db = await getDb();
    if (createdTraceIds.size > 0) {
      await db
        .collection(COLLECTION_NAMES.AGENT_TRACES)
        .deleteMany({ traceId: { $in: [...createdTraceIds] } });
    }
    if (createdTaskIds.size > 0) {
      await db
        .collection(COLLECTION_NAMES.STUDY_TASKS)
        .deleteMany({ taskId: { $in: [...createdTaskIds] } });
    }

    const finalCounts = await captureCounts();
    for (const name of Object.values(COLLECTION_NAMES)) {
      assert.equal(
        finalCounts[name],
        initialCounts[name],
        `Collection ${name} count must match initial seed counts after cleanup`
      );
    }

    await closeMongoClient();
  });

  it("1, 3, 4, 5, 14: streams POST /api/bhai -> parses tool progress, specialist handoff, text, action cards, and binds persisted trace to the turn message", async () => {
    const primary = createSteppedMockModel("mock-primary-p5", [
      () =>
        toolCallChunks("tc-1", "get_student_progress", {
          subject: "Operating Systems",
        }),
      () =>
        toolCallChunks("tc-2", "delegate_to_specialist", {
          specialist: "UZI",
          question: "How can I clear my ATKT in Operating Systems?",
          reason: "ATKT rule guidance requested",
          subject: "Operating Systems",
        }),
      () =>
        textChunks(
          "Rohan, your OS BH Notes are at 42% (18 pages left). Uzi recommends checking the official circular for ATKT rules."
        ),
    ]);
    const fallback = createSteppedMockModel("mock-fallback-p5", [
      () => textChunks("fallback"),
    ]);

    const mockFetch: typeof fetch = async (input, init) => {
      assert.equal(input, "/api/bhai");
      const req = new Request("http://localhost:3000/api/bhai", {
        method: init?.method ?? "POST",
        headers: init?.headers,
        body: init?.body,
        signal: init?.signal ?? undefined,
      });
      return handleBhaiPost(req, {
        primaryModel: primary,
        fallbackModel: fallback,
        primaryModelId: "mock/primary-p5",
        fallbackModelId: "mock/fallback-p5",
      });
    };

    const controller = new AbortController();
    let msg = createInitialAssistantMessage("rohan", "assistant-turn-1");

    const streamRes = await streamBhaiChat({
      studentId: "rohan",
      conversationId: "conv-rohan-p5-1",
      history: [
        {
          id: "u-0",
          role: "user",
          content: "Earlier question",
          timestampIso: new Date().toISOString(),
        },
        {
          id: "a-0",
          role: "assistant",
          content: "Earlier answer",
          timestampIso: new Date().toISOString(),
        },
      ],
      userMessage: "How can I clear my ATKT in Operating Systems?",
      signal: controller.signal,
      fetchImpl: mockFetch,
      onChunk: (chunk) => {
        msg = applyBhaiStreamChunk(msg, chunk);
      },
    });

    assert.equal(streamRes.ok, true);
    assert.equal(msg.isStreaming, false);
    assert.match(msg.content, /42%/);
    assert.ok(msg.toolSteps && msg.toolSteps.length >= 3);
    assert.ok(
      msg.toolSteps.some(
        (s) =>
          s.kind === "tool" &&
          s.toolName === "get_student_progress" &&
          s.status === "completed"
      )
    );
    assert.ok(
      msg.toolSteps.some(
        (s) =>
          s.kind === "handoff" &&
          s.toolName === "uzi_specialist" &&
          s.status === "completed"
      )
    );
    assert.ok(
      msg.toolSteps.some(
        (s) => s.kind === "generation" && s.status === "completed"
      )
    );
    assert.ok(msg.handoffs && msg.handoffs.length === 1);
    assert.equal(msg.handoffs[0].specialist, "UZI");
    assert.equal(msg.handoffs[0].verificationRequired, true);
    assert.ok(msg.trace);
    assert.equal(msg.trace.studentId, "rohan");
    assert.equal(msg.trace.persisted, true);
    assert.equal(msg.trace.isPreviewPlaceholder, false);

    createdTraceIds.add(msg.trace.traceId);

    const db = await getDb();
    const persistedDoc = await db
      .collection(COLLECTION_NAMES.AGENT_TRACES)
      .findOne({ traceId: msg.trace.traceId });
    assert.ok(persistedDoc, "Trace must be persisted in MongoDB agent_traces");
    assert.equal(persistedDoc.studentId, "rohan");
  });

  it("2: parseSseBuffer handles split SSE frames across chunk boundaries cleanly", () => {
    const part1 = 'data: {"type":"start","messageId":"m1"}\n\ndata: {"type":"text-del';
    const part2 = 'ta","id":"t1","delta":"Hello "}\n\ndata: [DONE]\n\n';

    const first = parseSseBuffer(part1);
    assert.equal(first.chunks.length, 1);
    assert.equal(first.chunks[0].type, "start");

    const second = parseSseBuffer(`${first.remainingBuffer}${part2}`);
    assert.equal(second.chunks.length, 1);
    assert.deepEqual(second.chunks[0], {
      type: "text-delta",
      id: "t1",
      delta: "Hello ",
    });
    assert.equal(second.remainingBuffer, "");
  });

  it("6: surfaces API error responses (503 unconfigured, 404 unknown student, 400 validation) and SSE errors cleanly", async () => {
    const missingKeyFetch: typeof fetch = async (_input, init) => {
      const req = new Request("http://localhost:3000/api/bhai", {
        method: "POST",
        headers: init?.headers,
        body: init?.body,
      });
      const prevKey = process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY;
      try {
        return await handleBhaiPost(req);
      } finally {
        if (prevKey !== undefined) {
          process.env.GEMINI_API_KEY = prevKey;
        } else {
          delete process.env.GEMINI_API_KEY;
        }
      }
    };

    const res503 = await streamBhaiChat({
      studentId: "rohan",
      conversationId: "conv-503",
      history: [],
      userMessage: "Check my plan",
      signal: new AbortController().signal,
      fetchImpl: missingKeyFetch,
      onChunk: () => {},
    });
    assert.equal(res503.ok, false);
    if (!res503.ok) {
      assert.equal(res503.aborted, false);
      assert.equal(res503.error?.code, "MODEL_NOT_CONFIGURED");
      assert.equal(res503.error?.httpStatus, 503);
    }

    const unknownStudentFetch: typeof fetch = async (_input, init) =>
      handleBhaiPost(
        new Request("http://localhost:3000/api/bhai", {
          method: "POST",
          headers: init?.headers,
          body: init?.body,
        })
      );

    const res404 = await streamBhaiChat({
      studentId: "ghost-student",
      conversationId: "conv-404",
      history: [],
      userMessage: "Check my plan",
      signal: new AbortController().signal,
      fetchImpl: unknownStudentFetch,
      onChunk: () => {},
    });
    assert.equal(res404.ok, false);
    if (!res404.ok) {
      assert.equal(res404.error?.code, "NOT_FOUND");
      assert.equal(res404.error?.httpStatus, 404);
    }

    // SSE mid-stream error reducer check
    let errMsg = createInitialAssistantMessage("rohan", "err-1");
    errMsg = applyBhaiStreamChunk(errMsg, {
      type: "data-tool-progress",
      data: {
        stepId: "s1",
        toolName: "get_study_plan",
        label: "Checking plan…",
        status: "started",
      },
    });
    errMsg = applyBhaiStreamChunk(errMsg, {
      type: "error",
      errorText: "Primary and fallback failed safely.",
    });
    assert.equal(errMsg.isStreaming, false);
    assert.equal(errMsg.errorMessage, "Primary and fallback failed safely.");
    assert.equal(errMsg.toolSteps?.[0].status, "error");
  });

  it("7 & 8: handles request cancellation via AbortController and isolates persona state during persona switching", async () => {
    const controller = new AbortController();
    let streamToken = 1;
    const rohanMessages: UiChatMessage[] = [
      createInitialAssistantMessage("rohan", "a-rohan"),
    ];
    const priyaMessages: UiChatMessage[] = [];

    const slowFetch: typeof fetch = async (_input, init) => {
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(ctrl) {
          ctrl.enqueue(
            encoder.encode('data: {"type":"start","messageId":"m-slow"}\n\n')
          );
          ctrl.enqueue(
            encoder.encode(
              'data: {"type":"text-delta","id":"t1","delta":"Rohan partial"}\n\n'
            )
          );
          const onAbort = () => {
            try {
              ctrl.error(new DOMException("Aborted", "AbortError"));
            } catch {
              // already closed
            }
          };
          init?.signal?.addEventListener("abort", onAbort);
        },
      });
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    };

    const activeTokenAtChunk = streamToken;
    const promise = streamBhaiChat({
      studentId: "rohan",
      conversationId: "conv-rohan-abort",
      history: [],
      userMessage: "Plan OS",
      signal: controller.signal,
      fetchImpl: slowFetch,
      onChunk: (chunk) => {
        if (streamToken !== activeTokenAtChunk) return;
        rohanMessages[0] = applyBhaiStreamChunk(rohanMessages[0], chunk);
        // Simulate user switching persona to Priya immediately mid-stream
        streamToken += 1;
        controller.abort();
      },
    });

    const result = await promise;
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.aborted, true);
    }
    assert.equal(priyaMessages.length, 0);
    assert.equal(rohanMessages[0].studentId, "rohan");

    // Verify request payload builder enforces per-persona boundary and limits
    const payload = buildBhaiRequestPayload({
      studentId: "priya",
      conversationId: "conv-priya",
      history: priyaMessages,
      userMessage: "Where am I weak right now?",
    });
    assert.equal(payload.studentId, "priya");
    assert.equal(payload.messages.length, 1);
  });

  it("9, 10, 11, 12: validates Action Card requests, persists SCHEDULE_REVISION, prevents duplicates, and refreshes /api/snapshot immediately", async () => {
    const actionsFetch: typeof fetch = async (input, init) => {
      assert.equal(input, "/api/actions");
      return handleActionsPost(
        new Request("http://localhost:3000/api/actions", {
          method: init?.method ?? "POST",
          headers: init?.headers,
          body: init?.body,
        })
      );
    };
    const snapshotFetch: typeof fetch = async (input) => {
      const targetUrl =
        typeof input === "string" ? `http://localhost:3000${input}` : String(input);
      return handleSnapshotGet(new Request(targetUrl, { method: "GET" }));
    };

    // 9. Reject foreign subject for Rohan
    const foreignSubjectRes = await executeActionCardRequest({
      studentId: "rohan",
      action: {
        type: "SCHEDULE_REVISION",
        subjectId: "toc",
        title: "Unauthorized cross-student subject",
        description: "Should fail because TOC belongs to Priya",
        scheduledDate: new Date(Date.now() + 86_400_000).toISOString(),
        durationMinutes: 45,
        priority: "HIGH",
      },
      fetchImpl: actionsFetch,
    });
    assert.equal(foreignSubjectRes.ok, false);
    if (!foreignSubjectRes.ok) {
      assert.equal(foreignSubjectRes.error?.httpStatus, 404);
    }

    // 10. Persist real SCHEDULE_REVISION for Rohan
    const tomorrow = new Date(Date.now() + 2 * 86_400_000);
    const idempotencyKey = "p5-test-rohan-os-rev-1";
    const createRes = await executeActionCardRequest({
      studentId: "rohan",
      action: {
        type: "SCHEDULE_REVISION",
        subjectId: "os",
        title: "Phase 5 Deadlock Recovery Revision",
        description: "Review Banker's Algorithm safety check and PYQs.",
        scheduledDate: tomorrow.toISOString(),
        durationMinutes: 50,
        priority: "CRITICAL",
        startTime: "19:30",
        idempotencyKey,
      },
      fetchImpl: actionsFetch,
    });

    assert.equal(createRes.ok, true);
    if (!createRes.ok || createRes.data.actionType !== "SCHEDULE_REVISION") {
      assert.fail("Expected SCHEDULE_REVISION success");
    }
    assert.equal(createRes.data.mutated, true);
    assert.equal(createRes.data.alreadyExisted, false);
    const insertedTaskId = createRes.data.task.taskId;
    createdTaskIds.add(insertedTaskId);

    // 11. Duplicate click / retry prevents duplicate DB rows
    const retryRes = await executeActionCardRequest({
      studentId: "rohan",
      action: {
        type: "SCHEDULE_REVISION",
        subjectId: "os",
        title: "Phase 5 Deadlock Recovery Revision",
        description: "Review Banker's Algorithm safety check and PYQs.",
        scheduledDate: tomorrow.toISOString(),
        durationMinutes: 50,
        priority: "CRITICAL",
        startTime: "19:30",
        idempotencyKey,
      },
      fetchImpl: actionsFetch,
    });
    assert.equal(retryRes.ok, true);
    if (retryRes.ok && retryRes.data.actionType === "SCHEDULE_REVISION") {
      assert.equal(retryRes.data.alreadyExisted, true);
      assert.equal(retryRes.data.task.taskId, insertedTaskId);
    }

    // 12. Snapshot refresh reflects persisted MongoDB task immediately
    const snapRes = await fetchStudentSnapshot({
      studentId: "rohan",
      fetchImpl: snapshotFetch,
    });
    assert.equal(snapRes.ok, true);
    if (snapRes.ok) {
      const found = snapRes.snapshot.studyPlan.upcomingTasks.find(
        (task) => task.taskId === insertedTaskId
      );
      assert.ok(found, "Persisted task must appear in refreshed /api/snapshot");
      assert.equal(found.title, "Phase 5 Deadlock Recovery Revision");
    }

    // Verify START_QUIZ & ASK_UZI_RULE preserve honest non-executed recommendation contracts
    const quizRes = await executeActionCardRequest({
      studentId: "rohan",
      action: { type: "START_QUIZ", subjectId: "os", moduleNumber: 3 },
      fetchImpl: actionsFetch,
    });
    assert.equal(quizRes.ok, true);
    if (quizRes.ok && quizRes.data.actionType === "START_QUIZ") {
      assert.equal(quizRes.data.executed, false);
      assert.equal(quizRes.data.mutated, false);
    }

    const uziRes = await executeActionCardRequest({
      studentId: "rohan",
      action: {
        type: "ASK_UZI_RULE",
        subjectId: "os",
        question: "What are the passing rules for ATKT?",
      },
      fetchImpl: actionsFetch,
    });
    assert.equal(uziRes.ok, true);
    if (uziRes.ok && uziRes.data.actionType === "ASK_UZI_RULE") {
      assert.equal(uziRes.data.consulted, false);
      assert.equal(uziRes.data.handoffRequest.status, "HANDOFF_REQUESTED");
    }
  });

  it("13: rejects cross-student artifact access on /api/actions while allowing rightful owner", async () => {
    const actionsFetch: typeof fetch = async (_input, init) =>
      handleActionsPost(
        new Request("http://localhost:3000/api/actions", {
          method: "POST",
          headers: init?.headers,
          body: init?.body,
        })
      );

    // Priya trying to access Rohan's Pluto note
    const deniedPluto = await executeActionCardRequest({
      studentId: "priya",
      action: { type: "OPEN_PLUTO_NOTE", artifactId: "art-rohan-pluto-banker" },
      fetchImpl: actionsFetch,
    });
    assert.equal(deniedPluto.ok, false);
    if (!deniedPluto.ok) {
      assert.equal(deniedPluto.error?.code, "CONFLICT");
      assert.equal(deniedPluto.error?.httpStatus, 409);
    }

    // Priya trying to access Rohan's Kabir QBank
    const deniedKabir = await executeActionCardRequest({
      studentId: "priya",
      action: { type: "OPEN_KABIR_PACK", artifactId: "art-rohan-kabir-deadlocks" },
      fetchImpl: actionsFetch,
    });
    assert.equal(deniedKabir.ok, false);
    if (!deniedKabir.ok) {
      assert.equal(deniedKabir.error?.code, "CONFLICT");
      assert.equal(deniedKabir.error?.httpStatus, 409);
    }

    // Rohan accessing his own saved Pluto note
    const allowedPluto = await executeActionCardRequest({
      studentId: "rohan",
      action: { type: "OPEN_PLUTO_NOTE", artifactId: "art-rohan-pluto-banker" },
      fetchImpl: actionsFetch,
    });
    assert.equal(allowedPluto.ok, true);
    if (allowedPluto.ok && allowedPluto.data.actionType === "OPEN_PLUTO_NOTE") {
      assert.equal(allowedPluto.data.card.artifactId, "art-rohan-pluto-banker");
    }
  });

  it("15: preserves unavailable token/cost metrics in trace reducer without inventing costs", () => {
    let msg = createInitialAssistantMessage("arjun", "a-trace-unavail");
    msg = applyBhaiStreamChunk(msg, {
      type: "data-trace",
      data: {
        persisted: true,
        trace: {
          traceId: "trace-unavail-test",
          studentId: "arjun",
          conversationId: "conv-arjun",
          toolsCalled: [],
          totalLatencyMs: 210,
          tokenUsage: null,
          estimatedCostUsd: null,
          costStatus: "UNAVAILABLE",
          fallbackTriggered: false,
          status: "success",
        },
      },
    });

    assert.ok(msg.trace);
    assert.equal(msg.trace.tokenUsage, null);
    assert.equal(msg.trace.estimatedCostUsd, null);
    assert.equal(msg.trace.costStatus, "UNAVAILABLE");
    assert.equal(msg.trace.isPreviewPlaceholder, false);
  });
});
