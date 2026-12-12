import { ObjectId } from "mongodb";
import { z } from "zod";

export const COLLECTION_NAMES = {
  STUDENTS: "students",
  SUBJECTS: "subjects",
  MATERIAL_PROGRESS: "material_progress",
  MODULE_PERFORMANCE: "module_performance",
  AGENT_ARTIFACTS: "agent_artifacts",
  STUDY_TASKS: "study_tasks",
  EXAMS: "exams",
  AGENT_TRACES: "agent_traces",
} as const;

export type CollectionName =
  (typeof COLLECTION_NAMES)[keyof typeof COLLECTION_NAMES];

export const objectIdSchema = z.instanceof(ObjectId);

export const nonEmptyString = z.string().trim().min(1, "Value must not be empty");

export const identifierSchema = z
  .string()
  .trim()
  .min(1, "Identifier is required")
  .regex(/^[a-zA-Z0-9_-]+$/, "Identifier may only contain letters, numbers, '-' or '_'");

export const semesterSchema = z.number().int().min(1).max(12);

export const percentageSchema = z.number().finite().min(0).max(100);

export const nonNegativeIntSchema = z.number().int().nonnegative();

export const nonNegativeNumberSchema = z.number().finite().nonnegative();

export const bsonDateSchema = z.date();

export const MaterialTypeSchema = z.enum([
  "BH_NOTES",
  "PYQ",
  "VIVA_IMP",
  "QBANK",
]);
export type MaterialType = z.infer<typeof MaterialTypeSchema>;

export const AgentTypeSchema = z.enum(["PLUTO", "KABIR", "LILIC"]);
export type AgentType = z.infer<typeof AgentTypeSchema>;

export const ArtifactTypeSchema = z.enum([
  "NOTES",
  "QBANK",
  "PYQ_PACK",
  "VIVA_IMP",
  "FORMULA_LIST",
  "DOUBT",
]);
export type ArtifactType = z.infer<typeof ArtifactTypeSchema>;

export const TaskStatusSchema = z.enum([
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "OVERDUE",
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskSourceSchema = z.enum(["SEEDED", "ACTION_CARD", "USER"]);
export type TaskSource = z.infer<typeof TaskSourceSchema>;

export const ExamTypeSchema = z.enum([
  "ATKT",
  "REGULAR",
  "MIDSEM",
  "PRACTICAL",
  "VIVA",
]);
export type ExamType = z.infer<typeof ExamTypeSchema>;

export const ExamStatusSchema = z.enum(["UPCOMING", "COMPLETED", "RESCHEDULED"]);
export type ExamStatus = z.infer<typeof ExamStatusSchema>;
