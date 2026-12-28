import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express from "express";
import helmet, { type HelmetOptions } from "helmet";

import { auth } from "./config/auth.js";
import { trustedOrigins } from "./config/env.js";
import { ensureDatabaseReady } from "./db/bootstrap.js";
import { isMongoConnected } from "./db/client.js";
import { sendSuccess } from "./lib/http/response.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { apiRouter } from "./routes/index.js";

const authHandler = toNodeHandler(auth);

// Helmet is callable at runtime, but Vercel's type-check sees its default import
// as a namespace. One narrow cast keeps Vercel and local type-check in agreement.
const applyHelmet = helmet as unknown as (
  options?: Readonly<HelmetOptions>,
) => express.RequestHandler;

// Creates the Express app; server.ts owns listening and shutdown locally while
// Vercel can run the default export below as a single serverless function.
export function createApp() {
  const app = express();

  // Lets rate limiting and Better Auth read the real client IP behind a proxy.
  app.set("trust proxy", 1);

  // Basic hardening headers for every request.
  app.use(applyHelmet());

  // Allow only the configured frontend origins, with cookies for Better Auth sessions.
  app.use(cors({ origin: trustedOrigins, credentials: true }));

  // Health probes stay dependency-free; every API/auth call waits for the shared
  // MongoDB connection so serverless cold starts behave like the local server.
  app.use(async (req, _res, next) => {
    if (req.path === "/health/live" || req.path === "/health/ready") {
      next();
      return;
    }
    try {
      await ensureDatabaseReady();
      next();
    } catch (error) {
      next(error);
    }
  });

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

  // Stripe signs the raw webhook payload, so capture it as a Buffer before the
  // global JSON parser runs; the route itself is handled by payments.routes.
  const stripeWebhookRawBody = express.raw({
    type: "application/json",
    limit: "100kb",
  });
  app.use((req, res, next) => {
    const path = req.originalUrl.split("?")[0] ?? "";
    if (
      req.method === "POST" &&
      path === "/api/v1/payments/stripe/webhook"
    ) {
      stripeWebhookRawBody(req, res, next);
      return;
    }
    next();
  });

  app.use(express.json({ limit: "1mb" }));

  // SSLCommerz success/fail/cancel/IPN callbacks arrive as classic HTML form
  // posts, so only URL-encoded fields are accepted with a small body cap.
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));

  // Friendly landing response for the deployed backend URL. This keeps the root
  // useful for humans while all real endpoints continue to live under `/api/v1`.
  app.get("/", (_req, res) => {
    sendSuccess(
      res,
      {
        service: "PulseAid API",
        status: "online",
        description: "Blood donation platform backend",
        endpoints: {
          api: "/api/v1",
          health: "/health/live",
          readiness: "/health/ready",
        },
        timestamp: new Date().toISOString(),
      },
      { message: "PulseAid API is up and running." },
    );
  });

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

// Default export is what Vercel's Express runtime serves in production.
const app = createApp();
export default app;
