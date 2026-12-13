import { z } from "zod";
import {
  bsonDateSchema,
  identifierSchema,
  nonEmptyString,
  objectIdSchema,
  TaskPrioritySchema,
  TaskSourceSchema,
  TaskStatusSchema,
} from "./common";

const time24hSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "startTime must be in HH:MM 24-hour format");

const StudyTaskBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  taskId: identifierSchema,
  studentId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  title: nonEmptyString,
  description: nonEmptyString,
  scheduledDate: bsonDateSchema,
  startTime: time24hSchema.nullish().transform((val) => val ?? undefined),
  durationMinutes: z.number().int().min(5).max(480),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  source: TaskSourceSchema,
  createdAt: bsonDateSchema,
  updatedAt: bsonDateSchema,
});

export const StudyTaskSchema = StudyTaskBaseSchema;
export const StudyTaskInsertSchema = StudyTaskBaseSchema.omit({
  _id: true,
  createdAt: true,
  updatedAt: true,
});
export const StudyTaskUpdateSchema = StudyTaskInsertSchema
  .omit({ taskId: true, studentId: true })
  .partial();

export type StudyTask = z.infer<typeof StudyTaskSchema>;
export type StudyTaskInsert = z.infer<typeof StudyTaskInsertSchema>;
export type StudyTaskUpdate = z.infer<typeof StudyTaskUpdateSchema>;
