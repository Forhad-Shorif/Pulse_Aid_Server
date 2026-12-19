import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { isMongoConnected } from "./db/client.js";

// Creates the Express app; server.ts owns listening and shutdown so the app stays testable.
export function createApp() {
  const app = express();

  // Basic hardening headers and JSON body parsing for every request.
  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));

  // Allow only configured frontend origins; fall back to all origins in local dev.
  const allowedOrigins = env.CLIENT_ORIGIN
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.length > 0 ? allowedOrigins : true,
      credentials: true,
    }),
  );

  // Simple liveness endpoint with static sample data so the server can be verified quickly.
  app.get("/health/live", (_req, res) => {
    res.json({
      success: true,
      message: "Server is running",
      data: {
        service: "pulse-aid-server",
        status: "ok",
        timestamp: new Date().toISOString(),
      },
      meta: null,
    });
  });

  // Readiness endpoint verifies dependencies (MongoDB) before traffic is routed.
  app.get("/health/ready", (_req, res) => {
    const ready = isMongoConnected();
    res.status(ready ? 200 : 503).json({
      success: ready,
      message: ready ? "Server is ready" : "Dependencies not ready",
      data: { mongodb: ready ? "connected" : "disconnected" },
      meta: null,
    });
  });

  // Unknown routes get a consistent JSON response instead of Express HTML.
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      error: { code: "NOT_FOUND" },
    });
  });

  // Central error handler keeps stack traces out of responses.
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err.message);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: { code: "INTERNAL_SERVER_ERROR" },
    });
  });

  return app;
}
