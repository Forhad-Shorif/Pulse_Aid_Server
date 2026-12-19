import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { connectToMongoDB, disconnectFromMongoDB } from "./db/client.js";

const app = createApp();

// Connects dependencies first, then starts the HTTP listener.
async function start() {
  await connectToMongoDB();

  const server = app.listen(env.PORT, () => {
    console.log(`PulseAid server running at http://localhost:${env.PORT}`);
  });

  // Closes HTTP listener and DB connection cleanly on Ctrl+C or process stop signals.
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

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
