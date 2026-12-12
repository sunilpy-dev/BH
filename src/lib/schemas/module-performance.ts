import { z } from "zod";
import {
  bsonDateSchema,
  identifierSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  objectIdSchema,
  percentageSchema,
} from "./common";

const ModulePerformanceBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  studentId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  moduleNumber: z.number().int().min(1).max(20),
  moduleName: nonEmptyString,
  topicName: nonEmptyString,
  quizScore: percentageSchema.nullable().optional(),
  labScore: percentageSchema.nullable().optional(),
  attemptCount: nonNegativeIntSchema,
  lastAttemptAt: bsonDateSchema.nullable().optional(),
  updatedAt: bsonDateSchema,
});

function validateAttemptConsistency(
  data: {
    quizScore?: number | null;
    labScore?: number | null;
    attemptCount: number;
    lastAttemptAt?: Date | null;
  },
  ctx: z.RefinementCtx
) {
  const hasAnyScore =
    (data.quizScore !== undefined && data.quizScore !== null) ||
    (data.labScore !== undefined && data.labScore !== null);

  if (data.attemptCount === 0 && hasAnyScore) {
    ctx.addIssue({
      code: "custom",
      message: "quizScore/labScore cannot be set when attemptCount is 0.",
      path: ["attemptCount"],
    });
  }

  if (data.attemptCount > 0 && !data.lastAttemptAt) {
    ctx.addIssue({
      code: "custom",
      message: "lastAttemptAt is required when attemptCount is greater than 0.",
      path: ["lastAttemptAt"],
    });
  }
}

export const ModulePerformanceSchema = ModulePerformanceBaseSchema.superRefine(
  validateAttemptConsistency
);

export const ModulePerformanceInsertSchema = ModulePerformanceBaseSchema.omit({
  _id: true,
  updatedAt: true,
}).superRefine(validateAttemptConsistency);

export const ModulePerformanceUpdateSchema = ModulePerformanceBaseSchema.omit({
  _id: true,
  studentId: true,
  subjectId: true,
  moduleNumber: true,
  updatedAt: true,
}).partial();

export type ModulePerformance = z.infer<typeof ModulePerformanceSchema>;
export type ModulePerformanceInsert = z.infer<typeof ModulePerformanceInsertSchema>;
export type ModulePerformanceUpdate = z.infer<typeof ModulePerformanceUpdateSchema>;
