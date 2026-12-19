import { type Db, MongoClient } from "mongodb";
import { env } from "../config/env.js";

// Single shared MongoClient for the whole process so connections are pooled efficiently.
const client = new MongoClient(env.MONGODB_URI);

let db: Db | null = null;

// Connects to MongoDB and caches the database handle; returns the client.
export async function connectToMongoDB(): Promise<MongoClient> {
  try {
    await client.connect();
    db = client.db(env.MONGODB_DB_NAME);
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
    throw err;
  }
}

// Returns the active database, throwing if accessed before connecting.
export function getDb(): Db {
  if (!db) {
    throw new Error("MongoDB is not connected. Call connectToMongoDB() first.");
  }
  return db;
}

// Reports whether the client currently has an active connection (used by readiness checks).
export function isMongoConnected(): boolean {
  return db !== null;
}

// Gracefully closes the shared client during server shutdown.
export async function disconnectFromMongoDB(): Promise<void> {
  await client.close();
  db = null;
}
