import { type Db, MongoClient } from "mongodb";
import { env } from "../config/env.js";

// One shared client and database handle for the whole process so connections
// are pooled instead of re-created per request.
const client = new MongoClient(env.MONGODB_CONNECTION_STRING);
const database = client.db(env.MONGODB_DB_NAME);

let connected = false;
let connectPromise: Promise<void> | null = null;

// Opens the connection pool once; repeat callers share the same promise.
export function connectToMongoDB(): Promise<void> {
  if (connected) return Promise.resolve();
  if (!connectPromise) {
    connectPromise = client
      .connect()
      .then(() => {
        connected = true;
        // Always an explicit name so Better Auth and app collections share one database.
        console.log(`MongoDB connected: ${env.MONGODB_DB_NAME}`);
      })
      .catch((error) => {
        connectPromise = null;
        throw error;
      });
  }
  return connectPromise;
}

// Returns the database handle. It is safe to call before connecting because
// the driver opens sockets lazily on the first operation.
export function getDb(): Db {
  return database;
}

// Exposes the client for the Better Auth MongoDB adapter (it needs the same pool).
export function getMongoClient(): MongoClient {
  return client;
}

// Reports whether the pool is actually connected (used by the readiness check).
export function isMongoConnected(): boolean {
  return connected;
}

// Gracefully closes the shared client during server shutdown.
export async function disconnectFromMongoDB(): Promise<void> {
  await client.close();
  connected = false;
  connectPromise = null;
}
