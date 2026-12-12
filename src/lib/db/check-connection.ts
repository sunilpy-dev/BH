import { COLLECTION_NAMES } from "@/lib/schemas";
import { loadLocalEnv } from "./load-env";
import { closeMongoClient, DATABASE_NAME, getDb } from "./mongodb";

async function main(): Promise<void> {
  loadLocalEnv();

  try {
    const db = await getDb();
    const pingResult = await db.command({ ping: 1 });
    const collections = await db
      .listCollections({}, { nameOnly: true })
      .toArray();
    const collectionNames = collections.map((c) => c.name).sort();

    console.log("MongoDB connection check passed.");
    console.log(`Database: ${db.databaseName} (expected: ${DATABASE_NAME})`);
    console.log(`Ping response: ${JSON.stringify(pingResult)}`);
    console.log(
      `Collections (${collectionNames.length}): ${
        collectionNames.length > 0 ? collectionNames.join(", ") : "(none yet)"
      }`
    );

    const expected = Object.values(COLLECTION_NAMES);
    const missing = expected.filter((name) => !collectionNames.includes(name));
    if (missing.length > 0) {
      console.log(`Collections not yet created: ${missing.join(", ")}`);
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`MongoDB connection check failed: ${message}`);
    process.exitCode = 1;
  } finally {
    await closeMongoClient();
  }
}

void main();
