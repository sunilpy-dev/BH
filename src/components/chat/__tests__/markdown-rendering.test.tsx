import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpecialistHandoffBadge } from "@/components/agents/SpecialistHandoffBadge";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { applyBhaiStreamChunk } from "@/lib/chat/bhai-client";
import { preprocessAssistantMarkdown } from "@/lib/chat/markdown";
import type {
  SpecialistKey,
  StudentSnapshotBundle,
  UiChatMessage,
} from "@/lib/types/workspace";

const MOCK_PERSONA: StudentSnapshotBundle = {
  studentId: "rohan",
  loadedAtIso: "2026-12-14T10:00:00.000Z",
  progress: {
    student: {
      studentId: "rohan",
      name: "Rohan Sharma",
      semester: 5,
      course: "B.E. Computer Engineering",
      university: "Mumbai University",
      personaLabel: "ATKT Recovery Student",
      dailyStudyTargetHours: 4,
      currentStreak: 3,
    },
    subjectFilter: {
      requested: null,
      matchedSubjectId: null,
      matchedSubjectName: null,
    },
    overallSummary: {
      totalMaterialRecords: 4,
      averageCompletionPercentage: 42,
      pagesCompleted: 21,
      pagesTotal: 50,
      pagesRemaining: 29,
      itemsCompleted: 6,
      itemsTotal: 28,
      itemsRemaining: 22,
    },
    byMaterialType: [],
    subjects: [
      {
        subjectId: "os",
        subjectName: "Operating Systems",
        subjectCode: "CS501",
        examType: "ATKT",
        examDate: "2026-12-20T00:00:00.000Z",
        averageCompletionPercentage: 42,
        materials: [],
      },
    ],
    readingHoursVsTarget: {
      actualReadingHours: null,
      dailyTargetHours: 4,
      status: "UNAVAILABLE",
      note: "Daily reading-hour logs are not stored in the schema.",
    },
  },
  weakTopics: {
    studentId: "rohan",
    subjectFilter: {
      requested: null,
      matchedSubjectId: null,
      matchedSubjectName: null,
    },
    weakTopics: [],
    unattemptedTopics: [],
    rankingMethodology: "Deterministic lowest-score ranking",
  },
  artifacts: {
    studentId: "rohan",
    subjectFilter: {
      requested: null,
      matchedSubjectId: null,
      matchedSubjectName: null,
    },
    totalCount: 0,
    countsByAgent: { PLUTO: 0, KABIR: 0, LILIC: 0 },
    artifacts: [],
  },
  studyPlan: {
    studentId: "rohan",
    range: "3days",
    referenceTimestamp: "2026-12-14T10:00:00.000Z",
    rangeStart: "2026-12-14T00:00:00.000Z",
    rangeEnd: "2026-12-16T23:59:59.999Z",
    timezoneStrategy: "Local calendar day boundaries",
    overdueTasks: [],
    upcomingTasks: [],
    completedTasks: [],
    upcomingExams: [],
  },
};

function renderMarkdown(markdown: string): string {
  return renderToStaticMarkup(
    React.createElement(MarkdownMessage, { content: markdown })
  );
}

describe("Safe Assistant Markdown & Action Card Rendering", () => {
  it("1-7: renders headings (H1-H6), bold, italic, ordered/unordered lists, blockquotes, inline code, and fenced code blocks", () => {
    const markdown = [
      "# Main Plan",
      "## Subject Focus",
      "### Deadlocks Overview",
      "#### Key Concept",
      "##### Sub-note",
      "###### Reference",
      "",
      "Focus on **Mutual Exclusion** and *Hold and Wait* first.",
      "",
      "- Check `bankerSafeSeq()` before allocating",
      "- Review Coffman conditions",
      "",
      "1. Read BH Notes",
      "2. Solve Kabir QBank",
      "",
      "> Always verify circular wait in resource allocation graphs.",
      "",
      "```ts",
      "const safe = isSafeState(available, need);",
      "```",
    ].join("\n");

    const html = renderMarkdown(markdown);

    assert.match(html, /<h1[^>]*>Main Plan<\/h1>/);
    assert.match(html, /<h2[^>]*>Subject Focus<\/h2>/);
    assert.match(html, /<h3[^>]*>Deadlocks Overview<\/h3>/);
    assert.match(html, /<h4[^>]*>Key Concept<\/h4>/);
    assert.match(html, /<h5[^>]*>Sub-note<\/h5>/);
    assert.match(html, /<h6[^>]*>Reference<\/h6>/);
    assert.match(html, /<strong[^>]*>Mutual Exclusion<\/strong>/);
    assert.match(html, /<em[^>]*>Hold and Wait<\/em>/);
    assert.match(html, /<ul[^>]*>[\s\S]*<li[^>]*>Check <code[^>]*>bankerSafeSeq\(\)<\/code> before allocating<\/li>/);
    assert.match(html, /<ol[^>]*>[\s\S]*<li[^>]*>Read BH Notes<\/li>[\s\S]*<li[^>]*>Solve Kabir QBank<\/li>/);
    assert.match(html, /<blockquote[^>]*>[\s\S]*Always verify circular wait/);
    assert.match(html, /<pre[^>]*><code[^>]*>const safe = isSafeState\(available, need\);\n<\/code><\/pre>/);
  });

  it("8: normalizes unnecessarily escaped Markdown outside code while preserving escapes inside inline code and fenced code blocks", () => {
    const input = [
      String.raw`\# Escaped Heading`,
      "",
      String.raw`\*\*Important text\*\* should be bold, while 2 \* 3 = 6 keeps multiplication.`,
      "",
      'Inline code preserves `\\*\\*literal\\*\\*` escapes.',
      "",
      "```md",
      String.raw`\*\*Keep inside code block\*\*`,
      "```",
    ].join("\n");

    const html = renderMarkdown(input);
    assert.match(html, /<h1[^>]*>Escaped Heading<\/h1>/);
    assert.match(html, /<strong[^>]*>Important text<\/strong>/);
    assert.ok(!html.includes("\\*\\*Important text\\*\\*"));
    assert.match(html, /2 \* 3 = 6/);
    assert.match(html, /<code[^>]*>\\\*\\\*literal\\\*\\\*<\/code>/);
    assert.match(html, /<pre[^>]*><code[^>]*>\\\*\\\*Keep inside code block\\\*\\\*\n<\/code><\/pre>/);
  });

  it("9: neutralizes raw HTML, scripts, event handlers, and javascript: links without executing DOM", () => {
    const malicious = [
      "Safe explanation start.",
      '<script>alert("xss")</script>',
      '<img src="x" onerror="alert(1)" />',
      '<div onclick="alert(1)">Keep legitimate explanation text</div>',
      "[Bad link](javascript:alert(1))",
    ].join("\n\n");

    const html = renderMarkdown(malicious);
    assert.match(html, /Safe explanation start\./);
    assert.match(html, /Keep legitimate explanation text/);
    assert.ok(!html.includes("<script"));
    assert.ok(!html.includes("<img"));
    assert.ok(!html.includes("onerror="));
    assert.ok(!html.includes("onclick="));
    assert.ok(!html.includes("javascript:"));
  });

  it("10: strips embedded Action Card HTML in prose while keeping legitimate assistant explanation intact", () => {
    const leakyProse = [
      "### Study Recommendation",
      "",
      "Review **Deadlocks** for 45 minutes today.",
      "",
      '<div class="action-card"><h4>Schedule Revision</h4><button>Schedule Revision</button></div>',
      '<action-card type="SCHEDULE_REVISION" title="Duplicate" />',
      "",
      "Then attempt 10 QBank questions.",
    ].join("\n");

    const preprocessed = preprocessAssistantMarkdown(leakyProse);
    assert.ok(!preprocessed.includes("action-card"));
    assert.ok(!preprocessed.includes("<button"));

    const html = renderMarkdown(leakyProse);
    assert.match(html, /<h3[^>]*>Study Recommendation<\/h3>/);
    assert.match(html, /Review <strong[^>]*>Deadlocks<\/strong> for 45 minutes today\./);
    assert.match(html, /Then attempt 10 QBank questions\./);
    assert.ok(!html.includes("<button"));
    assert.ok(!html.includes("action-card"));
  });

  it("11 & 13 & 14: renders ChatPanel with MarkdownMessage, structured ActionCardList, and SpecialistHandoffBadge side-by-side", () => {
    const assistantMsg: UiChatMessage = {
      id: "assistant-1",
      studentId: "rohan",
      role: "assistant",
      isStreaming: false,
      timestampIso: "2026-12-14T10:01:00.000Z",
      handoffs: [
        {
          handoffId: "handoff-lilic-1",
          specialist: "LILIC",
          specialistLabel: "Lilic — Doubt & Concept Specialist",
          reason: "Explain the 4 Coffman deadlock conditions simply.",
          status: "completed",
          summary: "Lilic reviewed 1 doubt artifact and 2 weak-topic records.",
          latencyMs: 39,
          verificationRequired: false,
        },
      ],
      content: [
        "### Four Necessary Conditions for Deadlock",
        "",
        "1. **Mutual Exclusion**: Only one process holds a resource at a time.",
        "2. **Circular Wait**: Processes form a waiting ring.",
        "",
        '<div class="action-card"><button>Fake HTML Card</button></div>',
      ].join("\n"),
      actionCards: [
        {
          actionType: "START_QUIZ",
          mutated: false,
          executed: false,
          card: {
            label: "Start Deadlocks Practice Quiz",
            studentId: "rohan",
            subjectId: "os",
            subjectName: "Operating Systems",
            moduleNumber: 2,
            moduleName: "Process Synchronization & Deadlocks",
            topicName: "Deadlocks",
            linkedQBankArtifactId: "art-rohan-os-qbank",
            linkedQBankTitle: "Kabir OS Deadlocks QBank",
            note: "Practice recommendation only.",
          },
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(ChatPanel, {
        persona: MOCK_PERSONA,
        messages: [assistantMsg],
        isStreaming: false,
        selectedSubjectId: "os",
        onSelectSubject: () => {},
        onSendMessage: () => {},
        onCancelStream: () => {},
        onClearConversation: () => {},
        onOpenTrace: () => {},
        onTriggerAction: () => {},
        actionFeedbackByKey: {},
        pendingActionKey: null,
      })
    );

    assert.match(html, /Specialist: Lilic — Doubt &amp; Concept Specialist/);
    assert.match(html, /<h3[^>]*>Four Necessary Conditions for Deadlock<\/h3>/);
    assert.match(html, /<ol[^>]*>[\s\S]*<strong[^>]*>Mutual Exclusion<\/strong>/);
    assert.ok(!html.includes("Fake HTML Card"));
    assert.match(html, /Recommended action cards/);
    assert.match(html, /Start Deadlocks Practice Quiz/);
  });

  it("12: handles partial streaming Markdown gracefully and renders identically upon completion", () => {
    let msg: UiChatMessage = {
      id: "stream-1",
      studentId: "rohan",
      role: "assistant",
      content: "",
      timestampIso: "2026-12-14T10:02:00.000Z",
      isStreaming: true,
    };

    const deltas = [
      "### Study Plan\n\n",
      "\\*\\*Step 1:",
      "\\*\\* Revise Deadlocks\n",
      "```ts\nconst x = 1;",
      "\n```",
    ];

    msg = applyBhaiStreamChunk(msg, { type: "start" });
    msg = applyBhaiStreamChunk(msg, { type: "text-start" });

    // Partial chunk mid-stream (unclosed bold escape and unclosed fence)
    for (const delta of deltas.slice(0, 4)) {
      msg = applyBhaiStreamChunk(msg, { type: "text-delta", delta });
      const partialHtml = renderMarkdown(msg.content);
      assert.match(partialHtml, /<h3[^>]*>Study Plan<\/h3>/);
    }

    // Streaming unclosed fence still safely renders <pre><code>
    const midCodeHtml = renderMarkdown(msg.content);
    assert.match(midCodeHtml, /<pre[^>]*><code[^>]*>const x = 1;/);

    // Final delta + finish
    msg = applyBhaiStreamChunk(msg, { type: "text-delta", delta: deltas[4] });
    msg = applyBhaiStreamChunk(msg, { type: "text-end" });
    const streamingCompleteHtml = renderMarkdown(msg.content);

    msg = applyBhaiStreamChunk(msg, { type: "finish", finishReason: "stop" });
    const finishedHtml = renderMarkdown(msg.content);

    assert.equal(streamingCompleteHtml, finishedHtml);
    assert.match(finishedHtml, /<strong[^>]*>Step 1:<\/strong> Revise Deadlocks/);
    assert.match(finishedHtml, /<pre[^>]*><code[^>]*>const x = 1;\n<\/code><\/pre>/);
  });

  it("HR-03: renders specialist-appropriate verification banners for UZI vs KABIR, PLUTO, and LILIC", () => {
    const specialists: ReadonlyArray<{ key: SpecialistKey; label: string }> = [
      { key: "UZI", label: "Uzi — University & ATKT Rules Specialist" },
      { key: "KABIR", label: "Kabir — QBank, PYQ & VIVA IMP Specialist" },
      { key: "PLUTO", label: "Pluto — Study Notes Specialist" },
      { key: "LILIC", label: "Lilic — Doubt & Concept Specialist" },
    ];

    for (const spec of specialists) {
      const withWarningHtml = renderToStaticMarkup(
        React.createElement(SpecialistHandoffBadge, {
          handoff: {
            handoffId: `hoff-warn-${spec.key.toLowerCase()}`,
            specialist: spec.key,
            specialistLabel: spec.label,
            reason: `Check ${spec.key} details`,
            status: "completed",
            summary: `Reviewed ${spec.key} scope.`,
            verificationRequired: true,
          },
        })
      );

      assert.match(withWarningHtml, /Verification required:/);
      if (spec.key === "UZI") {
        assert.match(withWarningHtml, /University\/ATKT regulations/);
        assert.match(withWarningHtml, /official university circular/);
      } else {
        assert.match(withWarningHtml, /Subject context or stored study records/);
        assert.ok(!withWarningHtml.includes("University/ATKT"));
        assert.ok(!withWarningHtml.includes("university circular"));
        assert.ok(!/database\s+(failure|error|outage)/i.test(withWarningHtml));
      }

      const withoutWarningHtml = renderToStaticMarkup(
        React.createElement(SpecialistHandoffBadge, {
          handoff: {
            handoffId: `hoff-clean-${spec.key.toLowerCase()}`,
            specialist: spec.key,
            specialistLabel: spec.label,
            reason: `Check ${spec.key} details`,
            status: "completed",
            summary: `Reviewed ${spec.key} scope.`,
            verificationRequired: false,
          },
        })
      );

      assert.ok(!withoutWarningHtml.includes("Verification required:"));
      assert.ok(!withoutWarningHtml.includes("University/ATKT"));
    }
  });
});
