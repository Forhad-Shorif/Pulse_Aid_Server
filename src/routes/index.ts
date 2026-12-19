import { Router } from "express";

import { sendSuccess } from "../lib/http/response.js";
import { userRoutes } from "../modules/users/user.routes.js";

// Single registry for every `/api/v1` endpoint; app.ts mounts this once.
export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  sendSuccess(res, {
    service: "pulse-aid-server",
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

apiRouter.use("/users", userRoutes);
