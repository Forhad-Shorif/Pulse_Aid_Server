import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express from "express";
// import helmet from "helmet";
import * as helmetNs from "helmet";

import { auth } from "./config/auth.js";
import { trustedOrigins } from "./config/env.js";
import { isMongoConnected } from "./db/client.js";
import { sendSuccess } from "./lib/http/response.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { apiRouter } from "./routes/index.js";

const authHandler = toNodeHandler(auth);

// Resolves helmet callable across CJS/ESM bundle shapes on Vercel.
type HelmetFn = (options?: Parameters<typeof import("helmet").default>[0]) => ReturnType<typeof import("helmet").default>;
const helmetMiddleware: HelmetFn =
  (helmetNs as unknown as { default?: HelmetFn }).default ?? (helmetNs as unknown as HelmetFn);

// Creates the Express app; server.ts owns listening and shutdown so the app stays testable.
export function createApp() {
  const app = express();

  // Lets rate limiting and Better Auth read the real client IP behind a proxy.
  app.set("trust proxy", 1);

  // Basic hardening headers for every request.
  // app.use(helmet());
 // Basic hardening headers for every request.
  app.use(helmetMiddleware());

  // Allow only the configured frontend origins, with cookies for Better Auth sessions.
  app.use(cors({ origin: trustedOrigins, credentials: true }));

  // Better Auth owns `/api/auth/*` and reads its own raw body, so it mounts
  // before express.json(). Matching on the original path keeps the full URL
  // that Better Auth's router expects.
  app.use((req, res, next) => {
    const path = req.originalUrl.split("?")[0] ?? "";
    if (path !== "/api/auth" && !path.startsWith("/api/auth/")) {
      next();
      return;
    }
    return authHandler(req, res);
  });

  app.use(express.json({ limit: "1mb" }));

  // Liveness endpoint for quick manual checks.
  app.get("/health/live", (_req, res) => {
    sendSuccess(res, {
      service: "pulse-aid-server",
      status: "ok",
      timestamp: new Date().toISOString(),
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

  // Every business endpoint lives under `/api/v1`.
  app.use("/api/v1", apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
