import { MongoClient, type Db, type MongoClientOptions } from "mongodb";

const DATABASE_NAME = "bhai";

interface MongoGlobalCache {
  client: MongoClient | null;
  clientPromise: Promise<MongoClient> | null;
}

declare global {
  var __bhaiMongoCache: MongoGlobalCache | undefined;
}

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    throw new Error(
      "MONGODB_URI environment variable is missing. Set MONGODB_URI=mongodb://127.0.0.1:27017/bhai in .env.local."
    );
  }

  if (!uri.startsWith("mongodb://") && !uri.startsWith("mongodb+srv://")) {
    throw new Error(
      "MONGODB_URI must be a valid MongoDB connection string starting with mongodb://."
    );
  }

  return uri;
}

const globalCache: MongoGlobalCache = globalThis.__bhaiMongoCache ?? {
  client: null,
  clientPromise: null,
};

if (process.env.NODE_ENV !== "production") {
  globalThis.__bhaiMongoCache = globalCache;
}

const clientOptions: MongoClientOptions = {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
};

/**
 * Returns the shared MongoClient singleton, reusing connections across Next.js hot reloads.
 */
export async function getMongoClient(): Promise<MongoClient> {
  if (globalCache.client) {
    return globalCache.client;
  }

  if (!globalCache.clientPromise) {
    const uri = getMongoUri();
    const client = new MongoClient(uri, clientOptions);
    globalCache.clientPromise = client
      .connect()
      .then((connectedClient) => {
        globalCache.client = connectedClient;
        return connectedClient;
      })
      .catch((error: unknown) => {
        globalCache.clientPromise = null;
        const message =
          error instanceof Error ? error.message : "Unknown MongoDB connection error";
        throw new Error(`Failed to connect to MongoDB database "${DATABASE_NAME}": ${message}`);
      });
  }

  return globalCache.clientPromise;
}

/**
 * Returns the `bhai` MongoDB database instance backed by the shared MongoClient singleton.
 */
export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(DATABASE_NAME);
}

/**
 * Closes the shared MongoClient connection. Intended for CLI scripts (seed/check) on exit.
 */
export async function closeMongoClient(): Promise<void> {
  const client = globalCache.client;
  globalCache.client = null;
  globalCache.clientPromise = null;

  if (client) {
    await client.close();
  }
}

export { DATABASE_NAME };
