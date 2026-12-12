import type {
  Collection,
  Db,
  Document,
  Filter,
  UpdateFilter,
} from "mongodb";
import { ensureDatabaseIndexes } from "@/lib/db/indexes";
import { loadLocalEnv } from "@/lib/db/load-env";
import { closeMongoClient, getDb } from "@/lib/db/mongodb";
import { COLLECTION_NAMES, type CollectionName } from "@/lib/schemas";
import { buildValidatedSeedData } from "./seed-data";

interface UpsertCounts {
  collection: CollectionName;
  inserted: number;
  updated: number;
  totalDocuments: number;
}

async function upsertByFilter(
  collection: Collection<Document>,
  filter: Filter<Document>,
  doc: Document,
  hasCreatedAt: boolean
): Promise<"inserted" | "updated"> {
  if (hasCreatedAt && "createdAt" in doc) {
    const { createdAt, ...rest } = doc;
    const update: UpdateFilter<Document> = {
      $set: rest,
      $setOnInsert: { createdAt },
    };
    const result = await collection.updateOne(filter, update, { upsert: true });
    return result.upsertedCount > 0 ? "inserted" : "updated";
  }

  const update: UpdateFilter<Document> = { $set: doc };
  const result = await collection.updateOne(filter, update, { upsert: true });
  return result.upsertedCount > 0 ? "inserted" : "updated";
}

async function seedAllCollections(db: Db): Promise<UpsertCounts[]> {
  const dataset = buildValidatedSeedData();
  const summaries: UpsertCounts[] = [];

  // 1. students
  {
    const col = db.collection(COLLECTION_NAMES.STUDENTS);
    let inserted = 0;
    let updated = 0;
    for (const student of dataset.students) {
      const outcome = await upsertByFilter(
        col,
        { studentId: student.studentId },
        student,
        true
      );
      if (outcome === "inserted") inserted += 1;
      else updated += 1;
    }
    summaries.push({
      collection: COLLECTION_NAMES.STUDENTS,
      inserted,
      updated,
      totalDocuments: await col.countDocuments(),
    });
  }

  // 2. subjects
  {
    const col = db.collection(COLLECTION_NAMES.SUBJECTS);
    let inserted = 0;
    let updated = 0;
    for (const subject of dataset.subjects) {
      const outcome = await upsertByFilter(
        col,
        { studentId: subject.studentId, subjectId: subject.subjectId },
        subject,
        true
      );
      if (outcome === "inserted") inserted += 1;
      else updated += 1;
    }
    summaries.push({
      collection: COLLECTION_NAMES.SUBJECTS,
      inserted,
      updated,
      totalDocuments: await col.countDocuments(),
    });
  }

  // 3. material_progress
  {
    const col = db.collection(COLLECTION_NAMES.MATERIAL_PROGRESS);
    let inserted = 0;
    let updated = 0;
    for (const progress of dataset.materialProgress) {
      const outcome = await upsertByFilter(
        col,
        {
          studentId: progress.studentId,
          subjectId: progress.subjectId,
          materialType: progress.materialType,
          materialName: progress.materialName,
        },
        progress,
        false
      );
      if (outcome === "inserted") inserted += 1;
      else updated += 1;
    }
    summaries.push({
      collection: COLLECTION_NAMES.MATERIAL_PROGRESS,
      inserted,
      updated,
      totalDocuments: await col.countDocuments(),
    });
  }

  // 4. module_performance
  {
    const col = db.collection(COLLECTION_NAMES.MODULE_PERFORMANCE);
    let inserted = 0;
    let updated = 0;
    for (const perf of dataset.modulePerformance) {
      const outcome = await upsertByFilter(
        col,
        {
          studentId: perf.studentId,
          subjectId: perf.subjectId,
          moduleNumber: perf.moduleNumber,
          topicName: perf.topicName,
        },
        perf,
        false
      );
      if (outcome === "inserted") inserted += 1;
      else updated += 1;
    }
    summaries.push({
      collection: COLLECTION_NAMES.MODULE_PERFORMANCE,
      inserted,
      updated,
      totalDocuments: await col.countDocuments(),
    });
  }

  // 5. agent_artifacts
  {
    const col = db.collection(COLLECTION_NAMES.AGENT_ARTIFACTS);
    let inserted = 0;
    let updated = 0;
    for (const artifact of dataset.agentArtifacts) {
      const outcome = await upsertByFilter(
        col,
        { artifactId: artifact.artifactId },
        artifact,
        true
      );
      if (outcome === "inserted") inserted += 1;
      else updated += 1;
    }
    summaries.push({
      collection: COLLECTION_NAMES.AGENT_ARTIFACTS,
      inserted,
      updated,
      totalDocuments: await col.countDocuments(),
    });
  }

  // 6. study_tasks
  {
    const col = db.collection(COLLECTION_NAMES.STUDY_TASKS);
    let inserted = 0;
    let updated = 0;
    for (const task of dataset.studyTasks) {
      const outcome = await upsertByFilter(
        col,
        { taskId: task.taskId },
        task,
        true
      );
      if (outcome === "inserted") inserted += 1;
      else updated += 1;
    }
    summaries.push({
      collection: COLLECTION_NAMES.STUDY_TASKS,
      inserted,
      updated,
      totalDocuments: await col.countDocuments(),
    });
  }

  // 7. exams
  {
    const col = db.collection(COLLECTION_NAMES.EXAMS);
    let inserted = 0;
    let updated = 0;
    for (const exam of dataset.exams) {
      const outcome = await upsertByFilter(
        col,
        { examId: exam.examId },
        exam,
        true
      );
      if (outcome === "inserted") inserted += 1;
      else updated += 1;
    }
    summaries.push({
      collection: COLLECTION_NAMES.EXAMS,
      inserted,
      updated,
      totalDocuments: await col.countDocuments(),
    });
  }

  // 8. agent_traces (collection + indexes initialized; no fake traces seeded)
  summaries.push({
    collection: COLLECTION_NAMES.AGENT_TRACES,
    inserted: 0,
    updated: 0,
    totalDocuments: await db
      .collection(COLLECTION_NAMES.AGENT_TRACES)
      .countDocuments(),
  });

  return summaries;
}

async function main(): Promise<void> {
  loadLocalEnv();

  try {
    const db = await getDb();
    const indexSummary = await ensureDatabaseIndexes(db);
    const seedSummary = await seedAllCollections(db);

    console.log("Indexes initialized successfully:");
    for (const [collection, indexes] of Object.entries(indexSummary)) {
      console.log(`  - ${collection}: ${indexes.join(", ")}`);
    }

    console.log("\nSeed summary (idempotent upsert):");
    for (const item of seedSummary) {
      console.log(
        `  - ${item.collection}: inserted=${item.inserted}, updated=${item.updated}, total=${item.totalDocuments}`
      );
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Database seed failed: ${message}`);
    process.exitCode = 1;
  } finally {
    await closeMongoClient();
  }
}

void main();
