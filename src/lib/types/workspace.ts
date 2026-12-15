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
  latencyMs?: number;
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
  providerRequestId?: string | null;
  totalLatencyMs: number | null;
  tokenUsage?: {
    inputTokens?: number;
    outputTokens?: number;
    reasoningTokens?: number;
    totalTokens?: number;
  } | null;
  estimatedCostUsd?: number | null;
  costStatus?: "REPORTED" | "UNAVAILABLE";
  fallbackTriggered: boolean | null;
  primaryErrorCategory?:
    | "RATE_LIMIT"
    | "TIMEOUT"
    | "PROVIDER_UNAVAILABLE"
    | "AUTH_INVALID"
    | "BAD_REQUEST"
    | "CLIENT_ABORT"
    | "UNKNOWN";
  primaryErrorSummary?: string;
  primaryLatencyMs?: number;
  status?: "success" | "error";
  errorSummary?: string;
  persisted?: boolean;
  isPreviewPlaceholder?: boolean;
  previewNote?: string;
  createdAt?: string;
}

export type UiActionCardPayload =
  | MutateStudyPlanData
  | {
      actionType: "SCHEDULE_REVISION";
      mutated: false;
      previewOnly?: boolean;
      subjectId: string;
      subjectName: string;
      title: string;
      description: string;
      scheduledDateLabel: string;
      scheduledDate?: string;
      startTime?: string;
      durationMinutes: number;
      priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
      idempotencyKey?: string;
    };

export interface UiModelStatus {
  phase: "primary" | "fallback";
  modelId: string;
  fallbackTriggered: boolean;
  message: string;
  primaryErrorCategory?:
    | "RATE_LIMIT"
    | "TIMEOUT"
    | "PROVIDER_UNAVAILABLE"
    | "AUTH_INVALID"
    | "BAD_REQUEST"
    | "CLIENT_ABORT"
    | "UNKNOWN";
  primaryErrorSummary?: string;
  primaryLatencyMs?: number;
}

export interface UiChatMessage {
  id: string;
  studentId?: string;
  role: "user" | "assistant";
  content: string;
  timestampIso: string;
  isStreaming?: boolean;
  isPreview?: boolean;
  errorMessage?: string;
  errorCode?: string;
  modelStatus?: UiModelStatus;
  toolSteps?: UiToolStep[];
  handoffs?: UiSpecialistHandoff[];
  actionCards?: UiActionCardPayload[];
  trace?: UiTraceView;
}
