import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectToMongoDB, disconnectFromMongoDB } from "./db/client.js";
import { ensureIndexes } from "./db/indexes.js";

// Connects dependencies first, then starts the HTTP listener.
async function start() {
  await connectToMongoDB();
  await ensureIndexes();

  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log(`PulseAid server running at http://localhost:${env.PORT}`);
  });

  // Closes the HTTP listener and DB connection cleanly on Ctrl+C or process stop signals.
  function shutdown(signal: string) {
    console.log(`Received ${signal}, shutting down...`);
    server.close(async () => {
      await disconnectFromMongoDB();
      process.exit(0);
    });
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
