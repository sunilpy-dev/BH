import { z } from "zod";
import {
  bsonDateSchema,
  identifierSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  nonNegativeNumberSchema,
  objectIdSchema,
  semesterSchema,
} from "./common";

const StudentBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  studentId: identifierSchema,
  name: nonEmptyString,
  email: z.email().optional(),
  semester: semesterSchema,
  university: nonEmptyString,
  course: nonEmptyString,
  personaLabel: nonEmptyString,
  currentSubjects: z.array(identifierSchema).min(1),
  dailyStudyTargetHours: nonNegativeNumberSchema.max(24),
  currentStreak: nonNegativeIntSchema,
  createdAt: bsonDateSchema,
  updatedAt: bsonDateSchema,
});

export const StudentSchema = StudentBaseSchema;
export const StudentInsertSchema = StudentBaseSchema.omit({
  _id: true,
  createdAt: true,
  updatedAt: true,
});
export const StudentUpdateSchema = StudentInsertSchema
  .omit({ studentId: true })
  .partial();

export type Student = z.infer<typeof StudentSchema>;
export type StudentInsert = z.infer<typeof StudentInsertSchema>;
export type StudentUpdate = z.infer<typeof StudentUpdateSchema>;
