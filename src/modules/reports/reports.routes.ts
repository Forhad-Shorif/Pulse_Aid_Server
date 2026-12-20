import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  createReportController,
  listMyReportsController,
  listReportQueueController,
  reviewReportController,
} from "./reports.controller.js";

export const reportRoutes = Router();

// Own history and submission stay available to every active signed-in user.
reportRoutes.get("/my", authenticate, requireRole(), listMyReportsController);
reportRoutes.post("/", authenticate, requireRole(), createReportController);

// Moderation queue is volunteer/admin only; assignment scope is enforced in
// the service for each review mutation.
reportRoutes.get(
  "/queue",
  authenticate,
  requireRole("volunteers", "admin"),
  listReportQueueController,
);
reportRoutes.patch(
  "/:id/review",
  authenticate,
  requireRole("volunteers", "admin"),
  reviewReportController,
);
