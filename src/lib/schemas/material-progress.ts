import { z } from "zod";
import {
  bsonDateSchema,
  identifierSchema,
  MaterialTypeSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  objectIdSchema,
  percentageSchema,
} from "./common";

const MaterialProgressBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  studentId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  materialType: MaterialTypeSchema,
  materialName: nonEmptyString,
  module: nonEmptyString.optional(),
  totalPages: nonNegativeIntSchema.optional(),
  completedPages: nonNegativeIntSchema.optional(),
  totalItems: nonNegativeIntSchema.optional(),
  completedItems: nonNegativeIntSchema.optional(),
  completionPercentage: percentageSchema,
  remainingCount: nonNegativeIntSchema,
  updatedAt: bsonDateSchema,
});

function validateMaterialProgressUnits(
  data: {
    totalPages?: number;
    completedPages?: number;
    totalItems?: number;
    completedItems?: number;
    completionPercentage: number;
    remainingCount: number;
  },
  ctx: z.RefinementCtx
) {
  const hasPages =
    data.totalPages !== undefined || data.completedPages !== undefined;
  const hasItems =
    data.totalItems !== undefined || data.completedItems !== undefined;

  if (!hasPages && !hasItems) {
    ctx.addIssue({
      code: "custom",
      message: "Either page counts (totalPages/completedPages) or item counts (totalItems/completedItems) must be provided.",
      path: ["totalPages"],
    });
    return;
  }

  if (hasPages && hasItems) {
    ctx.addIssue({
      code: "custom",
      message: "Do not mix page units and item units in the same material_progress record.",
      path: ["totalItems"],
    });
    return;
  }

  let total = 0;
  let completed = 0;

  if (hasPages) {
    if (data.totalPages === undefined || data.completedPages === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Both totalPages and completedPages are required when tracking pages.",
        path: ["completedPages"],
      });
      return;
    }
    total = data.totalPages;
    completed = data.completedPages;
    if (completed > total) {
      ctx.addIssue({
        code: "custom",
        message: "completedPages cannot exceed totalPages.",
        path: ["completedPages"],
      });
    }
  } else {
    if (data.totalItems === undefined || data.completedItems === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Both totalItems and completedItems are required when tracking items.",
        path: ["completedItems"],
      });
      return;
    }
    total = data.totalItems;
    completed = data.completedItems;
    if (completed > total) {
      ctx.addIssue({
        code: "custom",
        message: "completedItems cannot exceed totalItems.",
        path: ["completedItems"],
      });
    }
  }

  const expectedRemaining = total - completed;
  if (data.remainingCount !== expectedRemaining) {
    ctx.addIssue({
      code: "custom",
      message: `remainingCount (${data.remainingCount}) must equal total - completed (${expectedRemaining}).`,
      path: ["remainingCount"],
    });
  }

  const expectedPercent = total === 0 ? 0 : Math.round((completed / total) * 100);
  if (Math.abs(data.completionPercentage - expectedPercent) > 1) {
    ctx.addIssue({
      code: "custom",
      message: `completionPercentage (${data.completionPercentage}) is inconsistent with ${completed}/${total} (~${expectedPercent}%).`,
      path: ["completionPercentage"],
    });
  }
}

export const MaterialProgressSchema = MaterialProgressBaseSchema.superRefine(
  validateMaterialProgressUnits
);

export const MaterialProgressInsertSchema = MaterialProgressBaseSchema.omit({
  _id: true,
  updatedAt: true,
}).superRefine(validateMaterialProgressUnits);

export const MaterialProgressUpdateSchema = MaterialProgressBaseSchema.omit({
  _id: true,
  studentId: true,
  subjectId: true,
  materialType: true,
  updatedAt: true,
}).partial();

export type MaterialProgress = z.infer<typeof MaterialProgressSchema>;
export type MaterialProgressInsert = z.infer<typeof MaterialProgressInsertSchema>;
export type MaterialProgressUpdate = z.infer<typeof MaterialProgressUpdateSchema>;
