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
  listModerationReviewsQuerySchema,
  moderateReviewSchema,
  reviewIdSchema,
} from "./reviews.validation.js";

// GET /api/v1/reviews — public approved community reviews only.
export async function listApprovedReviewsController(
  _req: Request,
  res: Response,
): Promise<void> {
  const items = await listApprovedReviews();
  sendSuccess(res, items, { message: "Community reviews loaded" });
}

// POST /api/v1/reviews — public review submission for admin moderation.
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

// GET /api/v1/admin/reviews — admin-only moderation queue.
export async function listModerationReviewsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listModerationReviewsQuerySchema.parse(req.query);
  const { items, meta } = await listModerationReviews(query);
  sendSuccess(res, items, { message: "Reviews loaded", meta });
}

// PATCH /api/v1/admin/reviews/:id/status — admin approve/reject decision.
export async function moderateReviewController(
  req: Request,
  res: Response,
): Promise<void> {
  const reviewId = reviewIdSchema.parse(req.params.id);
  const input = moderateReviewSchema.parse(req.body);
  const updated = await moderateReview(getAuth(req), reviewId, input);
  sendSuccess(res, updated, { message: "Review status updated" });
}
