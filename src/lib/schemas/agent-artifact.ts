import { z } from "zod";
import {
  AgentTypeSchema,
  ArtifactTypeSchema,
  bsonDateSchema,
  identifierSchema,
  nonEmptyString,
  objectIdSchema,
} from "./common";

export const ArtifactContentSchema = z.union([
  nonEmptyString,
  z.record(z.string(), z.unknown()),
]);

const AgentArtifactBaseSchema = z.object({
  _id: objectIdSchema.optional(),
  artifactId: identifierSchema,
  studentId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  agentType: AgentTypeSchema,
  artifactType: ArtifactTypeSchema,
  title: nonEmptyString,
  description: nonEmptyString,
  content: ArtifactContentSchema,
  module: nonEmptyString.optional(),
  tags: z.array(nonEmptyString).optional(),
  createdAt: bsonDateSchema,
  updatedAt: bsonDateSchema,
});

export const AgentArtifactSchema = AgentArtifactBaseSchema;
export const AgentArtifactInsertSchema = AgentArtifactBaseSchema.omit({
  _id: true,
  createdAt: true,
  updatedAt: true,
});
export const AgentArtifactUpdateSchema = AgentArtifactInsertSchema
  .omit({ artifactId: true, studentId: true })
  .partial();

export type AgentArtifact = z.infer<typeof AgentArtifactSchema>;
export type AgentArtifactInsert = z.infer<typeof AgentArtifactInsertSchema>;
export type AgentArtifactUpdate = z.infer<typeof AgentArtifactUpdateSchema>;
