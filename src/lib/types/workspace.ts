import type {
  GetAgentArtifactsData,
  GetStudentProgressData,
  GetStudyPlanData,
  GetWeakTopicsData,
  MutateStudyPlanData,
} from "@/lib/tools";

export type SpecialistKey = "LILIC" | "PLUTO" | "KABIR" | "UZI";

export interface StudentSnapshotBundle {
  studentId: string;
  progress: GetStudentProgressData;
  weakTopics: GetWeakTopicsData;
  artifacts: GetAgentArtifactsData;
  studyPlan: GetStudyPlanData;
  loadedAtIso: string;
}

export type ArtifactRecord = GetAgentArtifactsData["artifacts"][number];

export interface UiToolStep {
  stepId: string;
  toolName: string;
  label: string;
  kind: "tool" | "handoff" | "generation";
  status: "started" | "completed" | "error";
  latencyMs?: number;
}

export interface UiSpecialistHandoff {
  handoffId: string;
  specialist: SpecialistKey;
  specialistLabel: string;
  reason: string;
  status: "started" | "completed" | "error";
  verificationRequired?: boolean;
  summary?: string;
}

export interface UiTraceView {
  traceId: string;
  turnId?: string;
  studentId: string;
  conversationId: string;
  userIntent?: string;
  toolsCalled: Array<{
    toolName: string;
    argsSummary?: Record<string, unknown>;
    latencyMs?: number;
    status: "success" | "error";
  }>;
  specialistHandoffs?: Array<{
    specialist: SpecialistKey;
    reason: string;
    subjectId?: string | null;
    latencyMs?: number;
    status: "success" | "error";
  }>;
  primaryModel?: string;
  successfulModel?: string | null;
  totalLatencyMs: number | null;
  tokenUsage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  } | null;
  estimatedCostUsd?: number | null;
  costStatus?: "REPORTED" | "UNAVAILABLE";
  fallbackTriggered: boolean | null;
  status?: "success" | "error";
  isPreviewPlaceholder?: boolean;
  previewNote?: string;
  createdAt?: string;
}

export type UiActionCardPayload =
  | MutateStudyPlanData
  | {
      actionType: "SCHEDULE_REVISION";
      mutated: false;
      previewOnly: true;
      subjectId: string;
      subjectName: string;
      title: string;
      description: string;
      scheduledDateLabel: string;
      durationMinutes: number;
      priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    };

export interface UiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestampIso: string;
  isPreview?: boolean;
  toolSteps?: UiToolStep[];
  handoffs?: UiSpecialistHandoff[];
  actionCards?: UiActionCardPayload[];
  trace?: UiTraceView;
}
