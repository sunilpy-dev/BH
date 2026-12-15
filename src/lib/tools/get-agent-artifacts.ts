import { z } from "zod";
import {
  AgentArtifactSchema,
  AgentTypeSchema,
  ArtifactContentSchema,
  ArtifactTypeSchema,
  COLLECTION_NAMES,
  identifierSchema,
  nonEmptyString,
  nonNegativeIntSchema,
  type AgentType,
  type ArtifactType,
} from "@/lib/schemas";
import {
  createToolResultSchema,
  findStudentById,
  findStudentSubjects,
  formatZodIssues,
  getVerifiedDb,
  mapSafeToolError,
  matchStudentSubject,
  toolFailure,
  toolSuccess,
  type ToolResult,
} from "./shared";

export const GetAgentArtifactsInputSchema = z.object({
  studentId: identifierSchema,
  subject: nonEmptyString.optional(),
  agentType: AgentTypeSchema.optional(),
  artifactType: ArtifactTypeSchema.optional(),
});

export type GetAgentArtifactsInput = z.infer<
  typeof GetAgentArtifactsInputSchema
>;

const ArtifactSummaryItemSchema = z.object({
  artifactId: identifierSchema,
  studentId: identifierSchema,
  subjectId: identifierSchema,
  subjectName: nonEmptyString,
  agentType: AgentTypeSchema,
  artifactType: ArtifactTypeSchema,
  title: nonEmptyString,
  description: nonEmptyString,
  module: nonEmptyString.optional(),
  tags: z.array(nonEmptyString).optional(),
  content: ArtifactContentSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const GetAgentArtifactsDataSchema = z.object({
  studentId: identifierSchema,
  subjectFilter: z.object({
    requested: nonEmptyString.nullable(),
    matchedSubjectId: identifierSchema.nullable(),
    matchedSubjectName: nonEmptyString.nullable(),
    matchType: z
      .enum(["NONE", "EXACT", "PARTIAL_UNAMBIGUOUS", "AMBIGUOUS", "UNMATCHED"])
      .optional(),
    ambiguousMatches: z.array(nonEmptyString).optional(),
  }),
  totalCount: nonNegativeIntSchema,
  countsByAgent: z.object({
    PLUTO: nonNegativeIntSchema,
    KABIR: nonNegativeIntSchema,
    LILIC: nonNegativeIntSchema,
  }),
  artifacts: z.array(ArtifactSummaryItemSchema),
});

export type GetAgentArtifactsData = z.infer<typeof GetAgentArtifactsDataSchema>;

export const GetAgentArtifactsOutputSchema = createToolResultSchema(
  GetAgentArtifactsDataSchema
);

export type GetAgentArtifactsResult = ToolResult<GetAgentArtifactsData>;

/**
 * Retrieves saved Pluto notes, Kabir packs/IMPs, and Lilic doubts for a student.
 */
export async function get_agent_artifacts(
  rawInput: GetAgentArtifactsInput
): Promise<GetAgentArtifactsResult> {
  const parsedInput = GetAgentArtifactsInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return toolFailure(
      "VALIDATION_ERROR",
      "Invalid input for get_agent_artifacts.",
      formatZodIssues(parsedInput.error)
    );
  }

  const { studentId, subject, agentType, artifactType } = parsedInput.data;

  try {
    const db = await getVerifiedDb();
    const student = await findStudentById(db, studentId);
    if (!student) {
      return toolFailure("NOT_FOUND", `Student "${studentId}" was not found.`);
    }

    const enrolledSubjects = await findStudentSubjects(db, studentId);
    const subjectMatch = matchStudentSubject(enrolledSubjects, subject);

    if (subjectMatch.requested && !subjectMatch.matchedSubject) {
      return toolSuccess(GetAgentArtifactsOutputSchema, {
        studentId,
        subjectFilter: {
          requested: subjectMatch.requested,
          matchedSubjectId: null,
          matchedSubjectName: null,
          matchType: subjectMatch.matchType,
          ambiguousMatches: subjectMatch.ambiguousCandidates,
        },
        totalCount: 0,
        countsByAgent: { PLUTO: 0, KABIR: 0, LILIC: 0 },
        artifacts: [],
      });
    }

    const filter: {
      studentId: string;
      subjectId?: string;
      agentType?: AgentType;
      artifactType?: ArtifactType;
    } = { studentId };

    if (subjectMatch.matchedSubject) {
      filter.subjectId = subjectMatch.matchedSubject.subjectId;
    }
    if (agentType) {
      filter.agentType = agentType;
    }
    if (artifactType) {
      filter.artifactType = artifactType;
    }

    const rawArtifacts = await db
      .collection(COLLECTION_NAMES.AGENT_ARTIFACTS)
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    const artifacts = rawArtifacts.map((doc) => AgentArtifactSchema.parse(doc));

    const countsByAgent = {
      PLUTO: 0,
      KABIR: 0,
      LILIC: 0,
    };
    for (const item of artifacts) {
      countsByAgent[item.agentType] += 1;
    }

    return toolSuccess(GetAgentArtifactsOutputSchema, {
      studentId,
      subjectFilter: {
        requested: subjectMatch.requested,
        matchedSubjectId: subjectMatch.matchedSubject?.subjectId ?? null,
        matchedSubjectName: subjectMatch.matchedSubject?.subjectName ?? null,
        matchType: subjectMatch.matchType,
        ambiguousMatches: subjectMatch.ambiguousCandidates,
      },
      totalCount: artifacts.length,
      countsByAgent,
      artifacts: artifacts.map((item) => ({
        artifactId: item.artifactId,
        studentId: item.studentId,
        subjectId: item.subjectId,
        subjectName: item.subjectName,
        agentType: item.agentType,
        artifactType: item.artifactType,
        title: item.title,
        description: item.description,
        module: item.module,
        tags: item.tags,
        content: item.content,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
    });
  } catch (error: unknown) {
    return mapSafeToolError(error, "Failed to retrieve saved agent artifacts.");
  }
}
