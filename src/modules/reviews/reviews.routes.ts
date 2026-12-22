import { Router } from "express";

import { createPublicFormLimiter } from "../../middleware/rate-limit.js";
import {
  createReviewController,
  listApprovedReviewsController,
} from "./reviews.controller.js";

export const reviewRoutes = Router();

// Public reads show approved reviews only; public writes are rate limited.
const reviewLimiter = createPublicFormLimiter({
  windowMinutes: 10,
  maxRequests: 5,
});

reviewRoutes.get("/", listApprovedReviewsController);
reviewRoutes.post("/", reviewLimiter, createReviewController);
