import { Router } from "express";

import {
  authenticate,
  optionalAuthenticate,
  requireRole,
} from "../../middleware/authenticate.js";
import { createPublicFormLimiter } from "../../middleware/rate-limit.js";
import {
  createReviewController,
  deleteReviewController,
  listApprovedReviewsController,
  listModerationReviewsController,
  moderateReviewController,
  toggleReviewLikeController,
} from "./reviews.controller.js";

export const reviewRoutes = Router();

// Public reads show approved reviews only; public writes are rate limited.
const reviewLimiter = createPublicFormLimiter({
  windowMinutes: 10,
  maxRequests: 5,
});
const likeLimiter = createPublicFormLimiter({
  windowMinutes: 10,
  maxRequests: 60,
});

reviewRoutes.get("/", optionalAuthenticate, listApprovedReviewsController);
reviewRoutes.post(
  "/",
  reviewLimiter,
  optionalAuthenticate,
  createReviewController,
);
reviewRoutes.delete(
  "/:id",
  authenticate,
  requireRole(),
  deleteReviewController,
);
reviewRoutes.post(
  "/:id/like",
  optionalAuthenticate,
  likeLimiter,
  toggleReviewLikeController,
);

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
