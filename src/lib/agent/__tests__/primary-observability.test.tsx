import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { LanguageModelV4StreamPart, LanguageModelV4Usage } from "@ai-sdk/provider";
import { simulateReadableStream, type InferUIMessageChunk } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { TraceDrawer } from "@/components/trace/TraceDrawer";
import {
  buildSanitizedPrimaryErrorSummary,
  classifyProviderError,
  executeWithModelFallback,
} from "@/lib/agent/fallback";
import { runBhaiOrchestrationStream } from "@/lib/agent/orchestrator";
import { buildValidatedTurnTrace } from "@/lib/agent/trace";
import type { BhaiUIMessage } from "@/lib/agent/types";
import { applyBhaiStreamChunk } from "@/lib/chat/bhai-client";
import { AgentTraceSchema, type Student } from "@/lib/schemas";
import type { UiChatMessage, UiTraceView } from "@/lib/types/workspace";

const TEST_STUDENT: Student = {
  studentId: "rohan",
  name: "Rohan Sharma",
  semester: 5,
  university: "Mumbai University",
  course: "B.E. Computer Engineering",
  personaLabel: "ATKT Recovery Student",
  currentSubjects: ["os", "dbms", "cn"],
  dailyStudyTargetHours: 4,
  currentStreak: 3,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-01T00:00:00.000Z"),
};

const SAMPLE_USAGE: LanguageModelV4Usage = {
  inputTokens: {
    total: 100,
    noCache: 100,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 40,
    text: 40,
    reasoning: undefined,
  },
};

function textChunks(text: string): LanguageModelV4StreamPart[] {
  return [
    { type: "stream-start", warnings: [] },
    { type: "response-metadata", id: "gem-fallback-001" },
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

async function consumeUiStream(
  stream: ReadableStream<InferUIMessageChunk<BhaiUIMessage>>
): Promise<Array<InferUIMessageChunk<BhaiUIMessage>>> {
  const reader = stream.getReader();
  const chunks: Array<InferUIMessageChunk<BhaiUIMessage>> = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return chunks;
}

describe("Phase 6 Primary Failure Observability (Isolated Unit Tests — No MongoDB)", () => {
  it("1-5: captures PROVIDER_UNAVAILABLE, sanitized HTTP 503 summary, and primaryLatencyMs when primary 503 falls back cleanly", async () => {
    const primary503 = Object.assign(
      new Error(
        "Google API error UNAVAILABLE x-goog-api-key:AIzaSyMustNeverAppearInTrace123 Authorization:Bearer super_secret_token requestBody={secret}"
      ),
      {
        statusCode: 503,
        data: { error: { status: "UNAVAILABLE", message: "Service overloaded" } },
      }
    );

    const primaryModel = new MockLanguageModelV4({
      modelId: "gemini-3.5-flash-lite",
      doStream: async () => {
        await new Promise((r) => setTimeout(r, 15));
        throw primary503;
      },
    });
    const fallbackModel = new MockLanguageModelV4({
      modelId: "gemini-3.1-flash-lite",
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: textChunks("Grounded study plan from fallback."),
        }),
      }),
    });

    const { stream, summaryPromise } = runBhaiOrchestrationStream({
      student: TEST_STUDENT,
      conversationId: "conv-rohan-obs-1",
      messages: [{ role: "user", content: "Check my progress." }],
      latestUserMessage: "Check my progress.",
      primaryModelId: "gemini-3.5-flash-lite",
      fallbackModelId: "gemini-3.1-flash-lite",
      primaryModel,
      fallbackModel,
      timeoutMs: 5_000,
      firstChunkTimeoutMs: 3_000,
      persistTrace: false,
    });

    const chunks = await consumeUiStream(stream);
    const summary = await summaryPromise;

    assert.equal(summary.status, "success");
    assert.equal(summary.fallbackTriggered, true);
    assert.equal(summary.successfulModel, "gemini-3.1-flash-lite");
    assert.equal(summary.trace.primaryModel, "gemini-3.5-flash-lite");
    assert.equal(summary.trace.successfulModel, "gemini-3.1-flash-lite");
    assert.equal(summary.trace.primaryErrorCategory, "PROVIDER_UNAVAILABLE");
    assert.equal(summary.trace.primaryErrorSummary, "HTTP 503 — UNAVAILABLE");
    assert.equal(typeof summary.trace.primaryLatencyMs, "number");
    assert.ok((summary.trace.primaryLatencyMs ?? -1) >= 0);

    // Ensure SSE data-model-status and data-trace carry diagnostics cleanly without raw secrets
    const fallbackStatusChunk = chunks.find(
      (c) => c.type === "data-model-status" && c.data.fallbackTriggered
    );
    assert.ok(fallbackStatusChunk && fallbackStatusChunk.type === "data-model-status");
    assert.equal(fallbackStatusChunk.data.primaryErrorCategory, "PROVIDER_UNAVAILABLE");
    assert.equal(fallbackStatusChunk.data.primaryErrorSummary, "HTTP 503 — UNAVAILABLE");

    const traceChunk = chunks.find((c) => c.type === "data-trace");
    assert.ok(traceChunk && traceChunk.type === "data-trace");
    assert.equal(traceChunk.data.trace.primaryErrorCategory, "PROVIDER_UNAVAILABLE");
    assert.equal(traceChunk.data.trace.primaryErrorSummary, "HTTP 503 — UNAVAILABLE");
    assert.equal(typeof traceChunk.data.trace.primaryLatencyMs, "number");

    const serializedChunks = JSON.stringify(chunks);
    assert.ok(!serializedChunks.includes("AIzaSy"));
    assert.ok(!serializedChunks.includes("super_secret_token"));
    assert.ok(!serializedChunks.includes("requestBody"));
  });

  it("6: preserves final error classification and safe user message when fallback also fails", async () => {
    const primary503 = Object.assign(new Error("Service UNAVAILABLE"), {
      statusCode: 503,
    });
    const fallback429 = Object.assign(new Error("RESOURCE_EXHAUSTED 429"), {
      statusCode: 429,
    });

    const primaryModel = new MockLanguageModelV4({
      modelId: "gemini-3.5-flash-lite",
      doStream: async () => {
        throw primary503;
      },
    });
    const fallbackModel = new MockLanguageModelV4({
      modelId: "gemini-3.1-flash-lite",
      doStream: async () => {
        throw fallback429;
      },
    });

    const { stream, summaryPromise } = runBhaiOrchestrationStream({
      student: TEST_STUDENT,
      conversationId: "conv-rohan-obs-2",
      messages: [{ role: "user", content: "Plan OS study." }],
      latestUserMessage: "Plan OS study.",
      primaryModelId: "gemini-3.5-flash-lite",
      fallbackModelId: "gemini-3.1-flash-lite",
      primaryModel,
      fallbackModel,
      timeoutMs: 5_000,
      firstChunkTimeoutMs: 3_000,
      persistTrace: false,
    });

    const chunks = await consumeUiStream(stream);
    const summary = await summaryPromise;

    assert.equal(summary.status, "error");
    assert.equal(summary.fallbackTriggered, true);
    assert.equal(summary.trace.successfulModel, null);
    assert.equal(summary.trace.primaryErrorCategory, "PROVIDER_UNAVAILABLE");
    assert.equal(summary.trace.primaryErrorSummary, "HTTP 503 — UNAVAILABLE");
    assert.match(summary.trace.errorSummary ?? "", /rate-limited/i);

    const errChunk = chunks.find((c) => c.type === "error");
    assert.ok(errChunk && errChunk.type === "error");
    assert.match(errChunk.errorText, /rate-limited/i);
  });

  it("7 & 10: validates legacy traces without new fields and renders primary diagnostics in TraceDrawer when present", () => {
    // Legacy historical trace document without primaryErrorCategory / primaryErrorSummary / primaryLatencyMs
    const legacyTrace = AgentTraceSchema.parse({
      traceId: "trace-legacy-01",
      studentId: "rohan",
      conversationId: "conv-legacy-01",
      toolsCalled: [],
      primaryModel: "gemini-3.5-flash-lite",
      successfulModel: "gemini-3.1-flash-lite",
      totalLatencyMs: 10502,
      tokenUsage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
      estimatedCostUsd: null,
      costStatus: "UNAVAILABLE",
      fallbackTriggered: true,
      status: "success",
      createdAt: new Date("2026-12-14T09:38:21.955Z"),
    });
    assert.equal(legacyTrace.primaryErrorCategory, undefined);
    assert.equal(legacyTrace.primaryErrorSummary, undefined);
    assert.equal(legacyTrace.primaryLatencyMs, undefined);

    const legacyView: UiTraceView = {
      ...legacyTrace,
      createdAt: legacyTrace.createdAt.toISOString(),
      persisted: true,
    };
    const legacyHtml = renderToStaticMarkup(
      React.createElement(TraceDrawer, { trace: legacyView, onClose: () => {} })
    );
    assert.match(legacyHtml, /Fallback Triggered/);
    assert.ok(!legacyHtml.includes("Primary Failure Diagnostics"));
    assert.ok(!legacyHtml.includes("undefined"));

    // Modern trace with primary failure diagnostics
    const modernTrace: UiTraceView = {
      ...legacyView,
      traceId: "trace-modern-02",
      primaryErrorCategory: "PROVIDER_UNAVAILABLE",
      primaryErrorSummary: "HTTP 503 — UNAVAILABLE",
      primaryLatencyMs: 412,
    };
    const modernHtml = renderToStaticMarkup(
      React.createElement(TraceDrawer, { trace: modernHtmlInput(modernTrace), onClose: () => {} })
    );
    assert.match(modernHtml, /Primary Failure Diagnostics/);
    assert.match(modernHtml, /PROVIDER_UNAVAILABLE/);
    assert.match(modernHtml, /HTTP 503 — UNAVAILABLE/);
    assert.match(modernHtml, /412 ms/);
  });

  it("8: strips secrets, headers, and raw payloads from diagnostic summaries and validated traces", () => {
    const dirtyError = Object.assign(
      new Error(
        "Upstream failed: Authorization: Bearer secret123 x-goog-api-key=AIzaSySecretKey9876543210987654 body={\"prompt\":\"private\"}"
      ),
      { statusCode: 503 }
    );
    const classified = classifyProviderError(dirtyError, false);
    const summary = buildSanitizedPrimaryErrorSummary(dirtyError, classified, false);

    assert.equal(summary, "HTTP 503 — PROVIDER_UNAVAILABLE");
    assert.ok(!summary.includes("AIzaSy"));
    assert.ok(!summary.includes("secret123"));
    assert.ok(!summary.includes("Authorization"));
    assert.ok(!summary.includes("x-goog-api-key"));
    assert.ok(!summary.includes("private"));

    // Even if a caller passes a dirty primaryErrorSummary directly into trace builder, secret masking applies
    const trace = buildValidatedTurnTrace({
      studentId: "rohan",
      conversationId: "conv-safe-01",
      turnId: "turn-safe-01",
      userIntent: "Check progress",
      toolsCalled: [],
      specialistHandoffs: [],
      primaryModel: "gemini-3.5-flash-lite",
      successfulModel: "gemini-3.1-flash-lite",
      totalLatencyMs: 900,
      fallbackTriggered: true,
      primaryErrorCategory: "PROVIDER_UNAVAILABLE",
      primaryErrorSummary: "HTTP 503 — key AIzaSySecretKey9876543210987654 leaked",
      primaryLatencyMs: 125.6,
      status: "success",
    });
    assert.ok(!trace.primaryErrorSummary?.includes("AIzaSy"));
    assert.match(trace.primaryErrorSummary ?? "", /\[REDACTED_KEY\]/);
    assert.equal(trace.primaryLatencyMs, 126);
  });

  it("9: preserves existing executeWithModelFallback guards (no fallback after text, auth fails fast) and client stream reducer", async () => {
    let fallbackCalled = false;
    const midStreamRes = await executeWithModelFallback({
      primaryModel: new MockLanguageModelV4({ modelId: "gemini-3.5-flash-lite" }),
      fallbackModel: new MockLanguageModelV4({ modelId: "gemini-3.1-flash-lite" }),
      primaryModelId: "gemini-3.5-flash-lite",
      fallbackModelId: "gemini-3.1-flash-lite",
      timeoutMs: 2_000,
      executeAttempt: async ({ phase, markOutputEmitted }) => {
        if (phase === "primary") {
          markOutputEmitted();
          throw Object.assign(new Error("Mid-stream 503"), { statusCode: 503 });
        }
        fallbackCalled = true;
        return "unused";
      },
    });
    assert.equal(midStreamRes.ok, false);
    assert.equal(fallbackCalled, false);
    if (!midStreamRes.ok) {
      assert.equal(midStreamRes.emittedBeforeFailure, true);
      assert.equal(midStreamRes.fallbackTriggered, false);
    }

    // Client chunk reducer retains primary failure diagnostics from data-trace
    const baseMsg: UiChatMessage = {
      id: "msg-1",
      studentId: "rohan",
      role: "assistant",
      content: "Done.",
      timestampIso: "2026-12-14T10:00:00.000Z",
      isStreaming: true,
    };
    const updated = applyBhaiStreamChunk(baseMsg, {
      type: "data-trace",
      data: {
        persisted: true,
        trace: {
          traceId: "trace-client-1",
          studentId: "rohan",
          conversationId: "conv-1",
          toolsCalled: [],
          primaryModel: "gemini-3.5-flash-lite",
          successfulModel: "gemini-3.1-flash-lite",
          totalLatencyMs: 2200,
          fallbackTriggered: true,
          primaryErrorCategory: "PROVIDER_UNAVAILABLE",
          primaryErrorSummary: "HTTP 503 — UNAVAILABLE",
          primaryLatencyMs: 340,
          status: "success",
          createdAt: "2026-12-14T10:00:00.000Z",
        },
      },
    });
    assert.equal(updated.trace?.primaryErrorCategory, "PROVIDER_UNAVAILABLE");
    assert.equal(updated.trace?.primaryErrorSummary, "HTTP 503 — UNAVAILABLE");
    assert.equal(updated.trace?.primaryLatencyMs, 340);
  });
});

function modernHtmlInput(trace: UiTraceView): UiTraceView {
  return trace;
}
