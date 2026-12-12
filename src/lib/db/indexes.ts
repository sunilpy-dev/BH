import type { CreateIndexesOptions, Db, IndexSpecification } from "mongodb";
import { COLLECTION_NAMES, type CollectionName } from "@/lib/schemas";

export interface IndexDefinition {
  collection: CollectionName;
  keys: IndexSpecification;
  options: CreateIndexesOptions & { name: string };
}

export const DATABASE_INDEX_DEFINITIONS: readonly IndexDefinition[] = [
  // students
  {
    collection: COLLECTION_NAMES.STUDENTS,
    keys: { studentId: 1 },
    options: { unique: true, name: "uq_students_studentId" },
  },

  // subjects
  {
    collection: COLLECTION_NAMES.SUBJECTS,
    keys: { studentId: 1, subjectId: 1 },
    options: { unique: true, name: "uq_subjects_studentId_subjectId" },
  },
  {
    collection: COLLECTION_NAMES.SUBJECTS,
    keys: { subjectId: 1 },
    options: { name: "idx_subjects_subjectId" },
  },

  // material_progress
  {
    collection: COLLECTION_NAMES.MATERIAL_PROGRESS,
    keys: { studentId: 1, subjectId: 1, materialType: 1, materialName: 1 },
    options: {
      unique: true,
      name: "uq_material_progress_student_subject_type_name",
    },
  },

  // module_performance
  {
    collection: COLLECTION_NAMES.MODULE_PERFORMANCE,
    keys: { studentId: 1, subjectId: 1, moduleNumber: 1, topicName: 1 },
    options: {
      unique: true,
      name: "uq_module_perf_student_subject_module_topic",
    },
  },

  // agent_artifacts
  {
    collection: COLLECTION_NAMES.AGENT_ARTIFACTS,
    keys: { artifactId: 1 },
    options: { unique: true, name: "uq_agent_artifacts_artifactId" },
  },
  {
    collection: COLLECTION_NAMES.AGENT_ARTIFACTS,
    keys: { studentId: 1, subjectId: 1, createdAt: -1 },
    options: { name: "idx_agent_artifacts_student_subject_createdAt" },
  },
  {
    collection: COLLECTION_NAMES.AGENT_ARTIFACTS,
    keys: { studentId: 1, agentType: 1, artifactType: 1 },
    options: { name: "idx_agent_artifacts_student_agent_type" },
  },

  // study_tasks
  {
    collection: COLLECTION_NAMES.STUDY_TASKS,
    keys: { taskId: 1 },
    options: { unique: true, name: "uq_study_tasks_taskId" },
  },
  {
    collection: COLLECTION_NAMES.STUDY_TASKS,
    keys: { studentId: 1, scheduledDate: 1, status: 1 },
    options: { name: "idx_study_tasks_student_scheduled_status" },
  },

  // exams
  {
    collection: COLLECTION_NAMES.EXAMS,
    keys: { examId: 1 },
    options: { unique: true, name: "uq_exams_examId" },
  },
  {
    collection: COLLECTION_NAMES.EXAMS,
    keys: { studentId: 1, examDate: 1 },
    options: { name: "idx_exams_student_examDate" },
  },

  // agent_traces
  {
    collection: COLLECTION_NAMES.AGENT_TRACES,
    keys: { traceId: 1 },
    options: { unique: true, name: "uq_agent_traces_traceId" },
  },
  {
    collection: COLLECTION_NAMES.AGENT_TRACES,
    keys: { studentId: 1, createdAt: -1 },
    options: { name: "idx_agent_traces_student_createdAt" },
  },
  {
    collection: COLLECTION_NAMES.AGENT_TRACES,
    keys: { conversationId: 1, createdAt: 1 },
    options: { name: "idx_agent_traces_conversation_createdAt" },
  },
];

export type IndexSummaryByCollection = Record<CollectionName, string[]>;

/**
 * Safely ensures all required collections and indexes exist without dropping existing data or indexes.
 */
export async function ensureDatabaseIndexes(
  db: Db
): Promise<IndexSummaryByCollection> {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (col) => col.name
    )
  );

  for (const collectionName of Object.values(COLLECTION_NAMES)) {
    if (!existingCollections.has(collectionName)) {
      await db.createCollection(collectionName);
    }
  }

  const summary: IndexSummaryByCollection = {
    students: [],
    subjects: [],
    material_progress: [],
    module_performance: [],
    agent_artifacts: [],
    study_tasks: [],
    exams: [],
    agent_traces: [],
  };

  for (const def of DATABASE_INDEX_DEFINITIONS) {
    const indexName = await db
      .collection(def.collection)
      .createIndex(def.keys, def.options);
    summary[def.collection].push(indexName);
  }

  return summary;
}
