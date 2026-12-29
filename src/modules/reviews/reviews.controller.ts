import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  createReview,
  listApprovedReviews,
  listModerationReviews,
  moderateReview,
} from "./reviews.service.js";
import {
  createReviewSchema,
  listApprovedReviewsQuerySchema,
  listModerationReviewsQuerySchema,
  moderateReviewSchema,
  reviewIdSchema,
} from "./reviews.validation.js";

// GET /api/v1/reviews — public paginated approved community reviews only.
export async function listApprovedReviewsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listApprovedReviewsQuerySchema.parse(req.query);
  const { items, meta } = await listApprovedReviews(query);
  sendSuccess(res, items, { message: "Community reviews loaded", meta });
}

// POST /api/v1/reviews — public review submission for moderation.
export async function createReviewController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createReviewSchema.parse(req.body);
  const created = await createReview(input);
  sendSuccess(res, created, {
    status: 201,
    message: "Review submitted for moderation",
  });
}

// GET /api/v1/reviews/queue and /admin/reviews — moderation queue.
export async function listModerationReviewsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listModerationReviewsQuerySchema.parse(req.query);
  const { items, meta } = await listModerationReviews(query);
  sendSuccess(res, items, { message: "Reviews loaded", meta });
}

// PATCH /api/v1/reviews/:id/status and /admin/reviews/:id/status — decision.
export async function moderateReviewController(
  req: Request,
  res: Response,
): Promise<void> {
  const reviewId = reviewIdSchema.parse(req.params.id);
  const input = moderateReviewSchema.parse(req.body);
  const updated = await moderateReview(getAuth(req), reviewId, input);
  sendSuccess(res, updated, { message: "Review status updated" });
}
