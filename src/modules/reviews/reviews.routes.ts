import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { createPublicFormLimiter } from "../../middleware/rate-limit.js";
import {
  createReviewController,
  listApprovedReviewsController,
  listModerationReviewsController,
  moderateReviewController,
} from "./reviews.controller.js";

export const reviewRoutes = Router();

// Public reads show approved reviews only; public writes are rate limited.
const reviewLimiter = createPublicFormLimiter({
  windowMinutes: 10,
  maxRequests: 5,
});

reviewRoutes.get("/", listApprovedReviewsController);
reviewRoutes.post("/", reviewLimiter, createReviewController);

// Volunteers and admins share the moderation queue; service records audit logs.
reviewRoutes.get(
  "/queue",
  authenticate,
  requireRole("volunteers", "admin"),
  listModerationReviewsController,
);
reviewRoutes.patch(
  "/:id/status",
  authenticate,
  requireRole("volunteers", "admin"),
  moderateReviewController,
);
