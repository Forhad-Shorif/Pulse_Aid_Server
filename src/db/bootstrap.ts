import { connectToMongoDB } from "./client.js";
import { ensureIndexes } from "./indexes.js";

let readyPromise: Promise<void> | null = null;

// Connects MongoDB and prepares indexes once per process. Local startup and
// Vercel serverless requests both await this same cached promise.
export function ensureDatabaseReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      await connectToMongoDB();
      await ensureIndexes();
    })().catch((error) => {
      // Allow the next request to retry after a transient connection failure.
      readyPromise = null;
      throw error;
    });
  }
  return readyPromise;
}
