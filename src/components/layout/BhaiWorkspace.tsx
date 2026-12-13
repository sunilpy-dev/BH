"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ActionFeedbackState } from "@/components/actions/ActionCardList";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ArtifactModal } from "@/components/dashboard/ArtifactModal";
import { MyPlanPanel } from "@/components/dashboard/MyPlanPanel";
import { StudentSnapshotPanel } from "@/components/dashboard/StudentSnapshotPanel";
import { PersonaSwitcher } from "@/components/layout/PersonaSwitcher";
import { TraceDrawer } from "@/components/trace/TraceDrawer";
import {
  applyBhaiStreamChunk,
  executeActionCardRequest,
  fetchStudentSnapshot,
  streamBhaiChat,
} from "@/lib/chat/bhai-client";
import type { ActionPayloadUnion } from "@/lib/tools";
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

function createConversationId(studentId: string): string {
  return `conv-${studentId}-${Math.random().toString(36).slice(2, 10)}`;
}

export function BhaiWorkspace({ initialPersonas }: BhaiWorkspaceProps) {
  const [personasById, setPersonasById] = useState<
    Record<string, StudentSnapshotBundle>
  >(() =>
    Object.fromEntries(
      initialPersonas.map((persona) => [persona.studentId, persona])
    )
  );
  const personaOrder = useMemo(
    () => initialPersonas.map((item) => item.studentId),
    [initialPersonas]
  );

  const defaultStudentId =
    personasById["rohan"]?.studentId ?? initialPersonas[0]?.studentId ?? "";

  const [activeStudentId, setActiveStudentId] =
    useState<string>(defaultStudentId);
  const [messagesByStudent, setMessagesByStudent] = useState<
    Record<string, UiChatMessage[]>
  >({});
  const [conversationIdByStudent, setConversationIdByStudent] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      initialPersonas.map((persona) => [
        persona.studentId,
        createConversationId(persona.studentId),
      ])
    )
  );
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
  const [streamingStudentId, setStreamingStudentId] = useState<string | null>(
    null
  );
  const [activeArtifact, setActiveArtifact] = useState<ArtifactRecord | null>(
    null
  );
  const [verifyingArtifactId, setVerifyingArtifactId] = useState<string | null>(
    null
  );
  const [artifactActionError, setArtifactActionError] = useState<string | null>(
    null
  );
  const [activeTrace, setActiveTrace] = useState<UiTraceView | null>(null);
  const [actionFeedbackByKey, setActionFeedbackByKey] = useState<
    Record<string, ActionFeedbackState | undefined>
  >({});
  const [pendingActionKey, setPendingActionKey] = useState<string | null>(null);
  const [refreshingStudentId, setRefreshingStudentId] = useState<string | null>(
    null
  );
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"chat" | "dashboard">("chat");

  const activeAbortRef = useRef<AbortController | null>(null);
  const activeStreamTokenRef = useRef<number>(0);
  const activeStudentRef = useRef<string>(activeStudentId);

  useEffect(() => {
    activeStudentRef.current = activeStudentId;
  }, [activeStudentId]);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  const orderedPersonas = useMemo(
    () =>
      personaOrder
        .map((id) => personasById[id])
        .filter((item): item is StudentSnapshotBundle => Boolean(item)),
    [personaOrder, personasById]
  );

  const activePersona =
    personasById[activeStudentId] ?? orderedPersonas[0] ?? null;

  const refreshSnapshot = useCallback(async (studentId: string) => {
    setRefreshingStudentId(studentId);
    setRefreshError(null);
    const result = await fetchStudentSnapshot({ studentId });
    setRefreshingStudentId((current) =>
      current === studentId ? null : current
    );

    if (!result.ok) {
      if (!result.aborted && activeStudentRef.current === studentId) {
        setRefreshError(
          result.error?.message ?? "Unable to refresh student snapshot."
        );
      }
      return;
    }

    setPersonasById((prev) => ({
      ...prev,
      [studentId]: result.snapshot,
    }));
  }, []);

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
    if (nextStudentId === activePersona.studentId) {
      return;
    }

    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
      activeStreamTokenRef.current += 1;
      const previousId = activePersona.studentId;
      setMessagesByStudent((prev) => ({
        ...prev,
        [previousId]: (prev[previousId] ?? []).map((msg) =>
          msg.isStreaming
            ? {
                ...msg,
                isStreaming: false,
                errorMessage:
                  msg.errorMessage ??
                  "Request cancelled when switching student personas.",
              }
            : msg
        ),
      }));
      setStreamingStudentId(null);
    }

    setActiveStudentId(nextStudentId);
    setActiveArtifact(null);
    setArtifactActionError(null);
    setActiveTrace(null);
    setRefreshError(null);
    void refreshSnapshot(nextStudentId);
  };

  const handleSelectSubject = (subjectId: string) => {
    setSelectedSubjectByStudent((prev) => ({
      ...prev,
      [activePersona.studentId]: subjectId,
    }));
  };

  const handleCancelStream = () => {
    if (!activeAbortRef.current) {
      return;
    }
    const targetStudentId = activePersona.studentId;
    activeAbortRef.current.abort();
    activeAbortRef.current = null;
    activeStreamTokenRef.current += 1;
    setStreamingStudentId(null);
    setMessagesByStudent((prev) => ({
      ...prev,
      [targetStudentId]: (prev[targetStudentId] ?? []).map((msg) =>
        msg.isStreaming
          ? {
              ...msg,
              isStreaming: false,
              errorMessage: msg.errorMessage ?? "Response stopped by user.",
            }
          : msg
      ),
    }));
  };

  const handleSendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streamingStudentId !== null) {
      return;
    }

    const targetStudentId = activePersona.studentId;
    const conversationId =
      conversationIdByStudent[targetStudentId] ??
      createConversationId(targetStudentId);
    const priorHistory = messagesByStudent[targetStudentId] ?? [];

    const nowIso = new Date().toISOString();
    const userMsgId = `user-${Date.now()}`;
    const assistantMsgId = `assistant-${Date.now() + 1}`;

    const userMsg: UiChatMessage = {
      id: userMsgId,
      studentId: targetStudentId,
      role: "user",
      content: trimmed,
      timestampIso: nowIso,
    };

    const assistantPlaceholder: UiChatMessage = {
      id: assistantMsgId,
      studentId: targetStudentId,
      role: "assistant",
      content: "",
      timestampIso: nowIso,
      isStreaming: true,
    };

    const controller = new AbortController();
    activeAbortRef.current = controller;
    const streamToken = ++activeStreamTokenRef.current;

    setStreamingStudentId(targetStudentId);
    setMessagesByStudent((prev) => ({
      ...prev,
      [targetStudentId]: [...priorHistory, userMsg, assistantPlaceholder],
    }));

    const result = await streamBhaiChat({
      studentId: targetStudentId,
      conversationId,
      history: priorHistory,
      userMessage: trimmed,
      signal: controller.signal,
      onChunk: (chunk) => {
        if (activeStreamTokenRef.current !== streamToken) {
          return;
        }
        setMessagesByStudent((prev) => ({
          ...prev,
          [targetStudentId]: (prev[targetStudentId] ?? []).map((msg) =>
            msg.id === assistantMsgId ? applyBhaiStreamChunk(msg, chunk) : msg
          ),
        }));

        if (
          chunk.type === "data-action-cards" &&
          chunk.data.cards.some(
            (card) =>
              card.actionType === "SCHEDULE_REVISION" && card.mutated === true
          )
        ) {
          void refreshSnapshot(targetStudentId);
        }
      },
    });

    if (activeStreamTokenRef.current !== streamToken) {
      return;
    }

    activeAbortRef.current = null;
    setStreamingStudentId(null);

    if (!result.ok) {
      setMessagesByStudent((prev) => ({
        ...prev,
        [targetStudentId]: (prev[targetStudentId] ?? []).map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                isStreaming: false,
                errorCode: result.aborted ? "ABORTED" : result.error?.code,
                errorMessage: result.aborted
                  ? msg.errorMessage ?? "Response cancelled."
                  : result.error?.message ??
                    "Unable to complete Bhai chat request.",
              }
            : msg
        ),
      }));
    } else {
      setMessagesByStudent((prev) => ({
        ...prev,
        [targetStudentId]: (prev[targetStudentId] ?? []).map((msg) =>
          msg.id === assistantMsgId ? { ...msg, isStreaming: false } : msg
        ),
      }));
    }
  };

  const handleClearConversation = () => {
    if (streamingStudentId !== null) {
      return;
    }
    const targetId = activePersona.studentId;
    setMessagesByStudent((prev) => ({
      ...prev,
      [targetId]: [],
    }));
    setConversationIdByStudent((prev) => ({
      ...prev,
      [targetId]: createConversationId(targetId),
    }));
    setActiveTrace(null);
  };

  const handleOpenDashboardArtifact = async (artifact: ArtifactRecord) => {
    if (verifyingArtifactId) {
      return;
    }
    const targetStudentId = activePersona.studentId;
    setArtifactActionError(null);

    if (artifact.agentType === "PLUTO" && artifact.artifactType === "NOTES") {
      setVerifyingArtifactId(artifact.artifactId);
      const res = await executeActionCardRequest({
        studentId: targetStudentId,
        action: { type: "OPEN_PLUTO_NOTE", artifactId: artifact.artifactId },
      });
      setVerifyingArtifactId(null);
      if (!res.ok) {
        setArtifactActionError(
          res.error?.message ?? "Artifact ownership check failed."
        );
        return;
      }
      if (res.data.actionType === "OPEN_PLUTO_NOTE") {
        setActiveArtifact({
          ...artifact,
          title: res.data.card.title,
          description: res.data.card.description,
          content: res.data.card.content,
        });
      }
      return;
    }

    if (
      artifact.agentType === "KABIR" &&
      (artifact.artifactType === "QBANK" ||
        artifact.artifactType === "PYQ_PACK" ||
        artifact.artifactType === "VIVA_IMP" ||
        artifact.artifactType === "FORMULA_LIST")
    ) {
      setVerifyingArtifactId(artifact.artifactId);
      const res = await executeActionCardRequest({
        studentId: targetStudentId,
        action: { type: "OPEN_KABIR_PACK", artifactId: artifact.artifactId },
      });
      setVerifyingArtifactId(null);
      if (!res.ok) {
        setArtifactActionError(
          res.error?.message ?? "Artifact ownership check failed."
        );
        return;
      }
      if (res.data.actionType === "OPEN_KABIR_PACK") {
        setActiveArtifact({
          ...artifact,
          title: res.data.card.title,
          description: res.data.card.description,
          content: res.data.card.content,
        });
      }
      return;
    }

    if (artifact.studentId !== targetStudentId) {
      setArtifactActionError(
        "Artifact does not belong to the active student persona."
      );
      return;
    }
    setActiveArtifact(artifact);
  };

  const handleTriggerAction = async (
    messageId: string,
    card: UiActionCardPayload,
    cardIndex: number
  ) => {
    const actionKey = `${messageId}:${cardIndex}`;
    if (pendingActionKey !== null) {
      return;
    }

    const targetStudentId = activePersona.studentId;
    let actionPayload: ActionPayloadUnion | null = null;

    if (card.actionType === "SCHEDULE_REVISION") {
      if (card.mutated) {
        return;
      }
      actionPayload = {
        type: "SCHEDULE_REVISION",
        subjectId: card.subjectId,
        title: card.title,
        description: card.description,
        scheduledDate:
          card.scheduledDate ?? new Date(Date.now() + 86_400_000).toISOString(),
        durationMinutes: card.durationMinutes,
        priority: card.priority,
        ...(card.startTime ? { startTime: card.startTime } : {}),
        ...(card.idempotencyKey ? { idempotencyKey: card.idempotencyKey } : {}),
      };
    } else if (card.actionType === "OPEN_PLUTO_NOTE") {
      actionPayload = {
        type: "OPEN_PLUTO_NOTE",
        artifactId: card.card.artifactId,
      };
    } else if (card.actionType === "OPEN_KABIR_PACK") {
      actionPayload = {
        type: "OPEN_KABIR_PACK",
        artifactId: card.card.artifactId,
      };
    } else if (card.actionType === "START_QUIZ") {
      actionPayload = {
        type: "START_QUIZ",
        subjectId: card.card.subjectId,
        ...(card.card.moduleNumber !== null
          ? { moduleNumber: card.card.moduleNumber }
          : {}),
        ...(card.card.topicName ? { topicName: card.card.topicName } : {}),
      };
    } else if (card.actionType === "ASK_UZI_RULE") {
      actionPayload = {
        type: "ASK_UZI_RULE",
        question: card.handoffRequest.question,
        ...(card.handoffRequest.subjectId
          ? { subjectId: card.handoffRequest.subjectId }
          : {}),
      };
    }

    if (!actionPayload) {
      return;
    }

    setPendingActionKey(actionKey);
    const result = await executeActionCardRequest({
      studentId: targetStudentId,
      action: actionPayload,
    });
    setPendingActionKey(null);

    if (!result.ok) {
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [actionKey]: {
          status: "error",
          text:
            result.error?.message ?? "Unable to execute Action Card request.",
        },
      }));
      return;
    }

    const data = result.data;

    if (data.actionType === "SCHEDULE_REVISION") {
      setMessagesByStudent((prev) => ({
        ...prev,
        [targetStudentId]: (prev[targetStudentId] ?? []).map((msg) =>
          msg.id === messageId && msg.actionCards
            ? {
                ...msg,
                actionCards: msg.actionCards.map((item, idx) =>
                  idx === cardIndex ? data : item
                ),
              }
            : msg
        ),
      }));
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [actionKey]: {
          status: "success",
          text: data.message,
        },
      }));
      await refreshSnapshot(targetStudentId);
      return;
    }

    if (
      data.actionType === "OPEN_PLUTO_NOTE" ||
      data.actionType === "OPEN_KABIR_PACK"
    ) {
      setActiveArtifact({
        artifactId: data.card.artifactId,
        studentId: targetStudentId,
        subjectId: data.card.subjectId,
        subjectName: data.card.subjectName,
        agentType: data.card.agentType,
        artifactType: data.card.artifactType,
        title: data.card.title,
        description: data.card.description,
        ...(data.card.module ? { module: data.card.module } : {}),
        content: data.card.content,
        createdAt: data.card.createdAt,
        updatedAt: data.card.createdAt,
      });
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [actionKey]: {
          status: "success",
          text: "Verified student ownership and opened saved artifact.",
        },
      }));
      return;
    }

    if (data.actionType === "START_QUIZ") {
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [actionKey]: {
          status: "info",
          text: data.card.note,
        },
      }));
      return;
    }

    if (data.actionType === "ASK_UZI_RULE") {
      setActionFeedbackByKey((prev) => ({
        ...prev,
        [actionKey]: {
          status: "info",
          text: `Structured handoff prepared (${data.handoffRequest.status}). University rules were not automatically verified.`,
        },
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
                BrainHeaters Academic Workspace · Demo personas (not production
                auth)
              </p>
            </div>
          </div>

          <PersonaSwitcher
            personas={orderedPersonas}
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
              isStreaming={streamingStudentId === activePersona.studentId}
              selectedSubjectId={activeSubjectId}
              onSelectSubject={handleSelectSubject}
              onSendMessage={handleSendMessage}
              onCancelStream={handleCancelStream}
              onRetryPrompt={handleSendMessage}
              onClearConversation={handleClearConversation}
              onOpenTrace={setActiveTrace}
              onTriggerAction={handleTriggerAction}
              actionFeedbackByKey={actionFeedbackByKey}
              pendingActionKey={pendingActionKey}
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
            onOpenArtifact={handleOpenDashboardArtifact}
            verifyingArtifactId={verifyingArtifactId}
            artifactActionError={artifactActionError}
          />
          <MyPlanPanel
            persona={activePersona}
            isRefreshing={refreshingStudentId === activePersona.studentId}
            refreshError={refreshError}
            onRefreshPlan={() => void refreshSnapshot(activePersona.studentId)}
          />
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
