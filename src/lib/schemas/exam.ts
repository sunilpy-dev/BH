import { z } from "zod";
import {
  bsonDateSchema,
  ExamStatusSchema,
  ExamTypeSchema,
  identifierSchema,
  nonEmptyString,
  objectIdSchema,
} from "./common";

const ExamBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  examId: identifierSchema,
  studentId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  examName: nonEmptyString,
  examType: ExamTypeSchema,
  examDate: bsonDateSchema,
  status: ExamStatusSchema,
  createdAt: bsonDateSchema,
  updatedAt: bsonDateSchema,
});

export const ExamSchema = ExamBaseSchema;
export const ExamInsertSchema = ExamBaseSchema.omit({
  _id: true,
  createdAt: true,
  updatedAt: true,
});
export const ExamUpdateSchema = ExamInsertSchema
  .omit({ examId: true, studentId: true })
  .partial();

export type Exam = z.infer<typeof ExamSchema>;
export type ExamInsert = z.infer<typeof ExamInsertSchema>;
export type ExamUpdate = z.infer<typeof ExamUpdateSchema>;
