"use client";

import { useMemo, useState } from "react";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ArtifactModal } from "@/components/dashboard/ArtifactModal";
import { MyPlanPanel } from "@/components/dashboard/MyPlanPanel";
import { StudentSnapshotPanel } from "@/components/dashboard/StudentSnapshotPanel";
import { PersonaSwitcher } from "@/components/layout/PersonaSwitcher";
import { TraceDrawer } from "@/components/trace/TraceDrawer";
import { buildPhase4PreviewResponse } from "@/lib/chat/preview-responder";
import type {
  ArtifactRecord,
  StudentSnapshotBundle,
  UiActionCardPayload,
  UiChatMessage,
  UiTraceView,
} from "@/lib/types/workspace";

interface BhaiWorkspaceProps {
  initialPersonas: StudentSnapshotBundle[];
}

function getDefaultSubjectId(persona: StudentSnapshotBundle): string {
  const atktSubject = persona.progress.subjects.find(
    (subject) => subject.examType === "ATKT"
  );
  return (
    atktSubject?.subjectId ??
    persona.progress.subjects[0]?.subjectId ??
    ""
  );
}

export function BhaiWorkspace({ initialPersonas }: BhaiWorkspaceProps) {
  const defaultPersona =
    initialPersonas.find((item) => item.studentId === "rohan") ??
    initialPersonas[0];

  const [activeStudentId, setActiveStudentId] = useState<string>(
    defaultPersona?.studentId ?? ""
  );
  const [messagesByStudent, setMessagesByStudent] = useState<
    Record<string, UiChatMessage[]>
  >({});
  const [selectedSubjectByStudent, setSelectedSubjectByStudent] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      initialPersonas.map((persona) => [
        persona.studentId,
        getDefaultSubjectId(persona),
      ])
    )
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeArtifact, setActiveArtifact] = useState<ArtifactRecord | null>(
    null
  );
  const [activeTrace, setActiveTrace] = useState<UiTraceView | null>(null);
  const [actionFeedbackByKey, setActionFeedbackByKey] = useState<
    Record<string, string>
  >({});
  const [mobilePanel, setMobilePanel] = useState<"chat" | "dashboard">("chat");

  const activePersona = useMemo(
    () =>
      initialPersonas.find((item) => item.studentId === activeStudentId) ??
      initialPersonas[0],
    [initialPersonas, activeStudentId]
  );

  if (!activePersona) {
    return (
      <main className="mx-auto max-w-4xl p-6">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
          No seeded student personas were found in MongoDB. Run{" "}
          <code className="font-mono">npm run db:seed</code> and reload.
        </div>
      </main>
    );
  }

  const activeMessages = messagesByStudent[activePersona.studentId] ?? [];
  const activeSubjectId =
    selectedSubjectByStudent[activePersona.studentId] ??
    getDefaultSubjectId(activePersona);

  const handleSelectPersona = (nextStudentId: string) => {
    setActiveStudentId(nextStudentId);
    setActiveArtifact(null);
    setActiveTrace(null);
    setIsGenerating(false);
  };

  const handleSelectSubject = (subjectId: string) => {
    setSelectedSubjectByStudent((prev) => ({
      ...prev,
      [activePersona.studentId]: subjectId,
    }));
  };

  const handleSendMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }

    const targetStudentId = activePersona.studentId;
    const userMsg: UiChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestampIso: new Date().toISOString(),
    };

    const previewAssistantMsg = buildPhase4PreviewResponse(
      trimmed,
      activePersona,
      activeSubjectId
    );

    setIsGenerating(true);
    setMessagesByStudent((prev) => ({
      ...prev,
      [targetStudentId]: [
        ...(prev[targetStudentId] ?? []),
        userMsg,
        previewAssistantMsg,
      ],
    }));
    setIsGenerating(false);
  };

  const handleClearConversation = () => {
    setMessagesByStudent((prev) => ({
      ...prev,
      [activePersona.studentId]: [],
    }));
    setActiveTrace(null);
  };

  const handleTriggerAction = (
    messageId: string,
    card: UiActionCardPayload,
    cardIndex: number
  ) => {
    const feedbackKey = `${messageId}:${cardIndex}`;

    if (
      card.actionType === "OPEN_PLUTO_NOTE" ||
      card.actionType === "OPEN_KABIR_PACK"
    ) {
      const matched = activePersona.artifacts.artifacts.find(
        (artifact) => artifact.artifactId === card.card.artifactId
      );
      if (matched) {
        setActiveArtifact(matched);
      } else {
        setActionFeedbackByKey((prev) => ({
          ...prev,
          [feedbackKey]: "Artifact not found in the active student's records.",
        }));
      }
      return;
    }

    if (card.actionType === "SCHEDULE_REVISION") {
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [feedbackKey]:
          "Preview action only in Phase 4 — persisted MongoDB task scheduling wires in Phase 5.",
      }));
      return;
    }

    if (card.actionType === "START_QUIZ") {
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [feedbackKey]:
          "Quiz preview only in Phase 4 — interactive quiz flow wires in Phase 5.",
      }));
      return;
    }

    if (card.actionType === "ASK_UZI_RULE") {
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [feedbackKey]:
          "Handoff request prepared. Live Uzi orchestration connects in Phase 5.",
      }));
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Workspace Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
              BH
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900">
                Bhai — The Agentic Study Orchestrator
              </h1>
              <p className="text-[11px] text-slate-500">
                BrainHeaters Academic Workspace · Demo personas (not production auth)
              </p>
            </div>
          </div>

          <PersonaSwitcher
            personas={initialPersonas}
            activeStudentId={activePersona.studentId}
            onSelectPersona={handleSelectPersona}
          />
        </div>

        {/* Mobile View Switcher */}
        <div className="flex border-t border-slate-200 px-4 py-2 lg:hidden">
          <div
            className="grid w-full grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
            role="tablist"
            aria-label="Mobile workspace panel switcher"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobilePanel === "chat"}
              onClick={() => setMobilePanel("chat")}
              className={[
                "rounded-md py-1.5 text-xs font-semibold transition-colors",
                mobilePanel === "chat"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600",
              ].join(" ")}
            >
              Bhai Chat
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePanel === "dashboard"}
              onClick={() => setMobilePanel("dashboard")}
              className={[
                "rounded-md py-1.5 text-xs font-semibold transition-colors",
                mobilePanel === "dashboard"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600",
              ].join(" ")}
            >
              Snapshot &amp; My Plan
            </button>
          </div>
        </div>
      </header>

      {/* Main Two-Column Desktop Workspace */}
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Bhai Chat */}
        <div
          className={[
            "lg:col-span-7 lg:block",
            mobilePanel === "chat" ? "block" : "hidden",
          ].join(" ")}
        >
          <div className="lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)]">
            <ChatPanel
              persona={activePersona}
              messages={activeMessages}
              isGenerating={isGenerating}
              selectedSubjectId={activeSubjectId}
              onSelectSubject={handleSelectSubject}
              onSendMessage={handleSendMessage}
              onClearConversation={handleClearConversation}
              onOpenTrace={setActiveTrace}
              onTriggerAction={handleTriggerAction}
              actionFeedbackByKey={actionFeedbackByKey}
            />
          </div>
        </div>

        {/* RIGHT COLUMN: Student Snapshot & My Plan */}
        <aside
          aria-label="Student Snapshot and Study Plan"
          className={[
            "space-y-4 lg:col-span-5 lg:block",
            mobilePanel === "dashboard" ? "block" : "hidden",
          ].join(" ")}
        >
          <StudentSnapshotPanel
            persona={activePersona}
            onOpenArtifact={setActiveArtifact}
          />
          <MyPlanPanel persona={activePersona} />
        </aside>
      </main>

      {/* Modals & Drawers */}
      <ArtifactModal
        artifact={activeArtifact}
        onClose={() => setActiveArtifact(null)}
      />
      <TraceDrawer
        trace={activeTrace}
        onClose={() => setActiveTrace(null)}
      />
    </div>
  );
}
