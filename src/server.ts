import app from "./app.js";
import { env } from "./config/env.js";
import { ensureDatabaseReady } from "./db/bootstrap.js";
import { disconnectFromMongoDB } from "./db/client.js";

// Connects dependencies first, then starts the HTTP listener.
async function start() {
  await ensureDatabaseReady();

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
