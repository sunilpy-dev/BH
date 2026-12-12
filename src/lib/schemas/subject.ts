import { z } from "zod";
import {
  bsonDateSchema,
  ExamTypeSchema,
  identifierSchema,
  nonEmptyString,
  objectIdSchema,
  semesterSchema,
} from "./common";

const SubjectBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  subjectId: identifierSchema,
  studentId: identifierSchema,
  subjectName: nonEmptyString,
  subjectCode: nonEmptyString,
  semester: semesterSchema,
  examType: ExamTypeSchema,
  examDate: bsonDateSchema.optional(),
  createdAt: bsonDateSchema,
  updatedAt: bsonDateSchema,
});

export const SubjectSchema = SubjectBaseSchema;
export const SubjectInsertSchema = SubjectBaseSchema.omit({
  _id: true,
  createdAt: true,
  updatedAt: true,
});
export const SubjectUpdateSchema = SubjectInsertSchema
  .omit({ subjectId: true, studentId: true })
  .partial();

export type Subject = z.infer<typeof SubjectSchema>;
export type SubjectInsert = z.infer<typeof SubjectInsertSchema>;
export type SubjectUpdate = z.infer<typeof SubjectUpdateSchema>;
