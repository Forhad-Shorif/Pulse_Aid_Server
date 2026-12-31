import type { Request, Response } from "express";

import { AppError } from "../../lib/errors/app-error.js";
import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  createReview,
  deleteReview,
  listApprovedReviews,
  listModerationReviews,
  moderateReview,
  toggleReviewLike,
} from "./reviews.service.js";
import {
  createReviewSchema,
  listApprovedReviewsQuerySchema,
  listModerationReviewsQuerySchema,
  moderateReviewSchema,
  reviewIdSchema,
  toggleReviewLikeSchema,
} from "./reviews.validation.js";

// Resolves a stable like owner key: signed-in users win, else browser visitor.
function resolveLikerKey(req: Request, visitorId?: string): string | null {
  if (req.auth) return `user:${req.auth.userId}`;
  return visitorId ? `visitor:${visitorId}` : null;
}

// GET /api/v1/reviews — public paginated approved community reviews only.
export async function listApprovedReviewsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listApprovedReviewsQuerySchema.parse(req.query);
  const likerKey = resolveLikerKey(req, query.visitorId);
  const { items, meta } = await listApprovedReviews(
    query,
    likerKey,
    req.auth?.userId ?? null,
  );
  sendSuccess(res, items, { message: "Community reviews loaded", meta });
}

// POST /api/v1/reviews/:id/like — toggle like for auth user or guest visitor.
export async function toggleReviewLikeController(
  req: Request,
  res: Response,
): Promise<void> {
  const reviewId = reviewIdSchema.parse(req.params.id);
  const input = toggleReviewLikeSchema.parse(req.body ?? {});
  const likerKey = resolveLikerKey(req, input.visitorId);
  if (!likerKey) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "A visitor id is required to like this review.",
    );
  }
  const result = await toggleReviewLike(reviewId, likerKey);
  sendSuccess(res, result, {
    message: result.liked ? "Review liked" : "Review like removed",
  });
}

// POST /api/v1/reviews — public review submission for moderation.
// Active signed-in authors are linked to the review for owner deletion.
export async function createReviewController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createReviewSchema.parse(req.body);
  const authorUserId =
    req.auth?.status === "active" ? req.auth.userId : null;
  const created = await createReview(input, authorUserId);
  sendSuccess(res, created, {
    status: 201,
    message: "Review submitted for moderation",
  });
}

// DELETE /api/v1/reviews/:id — author deletes own review; staff from queue.
export async function deleteReviewController(
  req: Request,
  res: Response,
): Promise<void> {
  const reviewId = reviewIdSchema.parse(req.params.id);
  const deleted = await deleteReview(getAuth(req), reviewId);
  sendSuccess(res, deleted, { message: "Review deleted" });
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
