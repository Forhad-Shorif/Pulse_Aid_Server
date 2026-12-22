import { ObjectId, type Filter } from "mongodb";

import {
  reviews,
  type BloodGroup,
  type Review,
  type ReviewRole,
  type ReviewStatus,
} from "../../db/collections.js";
import { recordAuditLog } from "../../lib/audit/audit-log.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateReviewInput,
  ListModerationReviewsQuery,
  ModerateReviewInput,
} from "./reviews.validation.js";

// Safe review shape shared by the public home list and admin moderation queue.
export type ReviewResponse = {
  id: string;
  name: string;
  role: ReviewRole;
  district: string;
  bloodGroup: BloodGroup;
  rating: number;
  review: string;
  status: ReviewStatus;
  createdAt: string;
  updatedAt: string;
};

// Shared 404 so missing reviews answer consistently.
function reviewNotFound(): AppError {
  return new AppError(404, "REVIEW_NOT_FOUND", "This review is no longer available.");
}

// Maps a stored review to the API DTO.
function toReviewResponse(doc: Review): ReviewResponse {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    role: doc.role,
    district: doc.district,
    bloodGroup: doc.bloodGroup,
    rating: doc.rating,
    review: doc.review,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Creates a pending review; public visibility waits for admin approval.
export async function createReview(
  input: CreateReviewInput,
): Promise<ReviewResponse> {
  const now = new Date();
  const doc: Review = {
    _id: new ObjectId(),
    name: input.name,
    role: input.role,
    district: input.district,
    bloodGroup: input.bloodGroup,
    rating: input.rating,
    review: input.review,
    status: "pending",
    moderatedByUserId: null,
    moderatedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await reviews().insertOne(doc);
  return toReviewResponse(doc);
}

// What: returns approved reviews for the public home page.
// Why: only admin-approved stories may appear as public social proof.
// How: filters approved status and returns newest-first safe DTOs.
export async function listApprovedReviews(): Promise<ReviewResponse[]> {
  const docs = await reviews()
    .find({ status: "approved" })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .toArray();
  return docs.map(toReviewResponse);
}

// What: lists reviews for the admin-only moderation queue.
// Why: admins need to see pending submissions before they can be published.
// How: applies optional status filter with newest-first pagination.
export async function listModerationReviews(
  query: ListModerationReviewsQuery,
): Promise<{ items: ReviewResponse[]; meta: ApiMeta }> {
  const filter: Filter<Review> = {};
  if (query.status) filter.status = query.status;

  const [docs, total] = await Promise.all([
    reviews()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    reviews().countDocuments(filter),
  ]);

  return {
    items: docs.map(toReviewResponse),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Approves or rejects a review and records the moderation action for audit.
export async function moderateReview(
  context: AuthContext,
  reviewId: string,
  input: ModerateReviewInput,
): Promise<ReviewResponse> {
  const now = new Date();
  const updated = await reviews().findOneAndUpdate(
    { _id: new ObjectId(reviewId) },
    {
      $set: {
        status: input.status,
        moderatedByUserId: context.userId,
        moderatedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) throw reviewNotFound();

  await recordAuditLog({
    actorUserId: context.userId,
    action: "review.moderate",
    targetType: "review",
    targetId: reviewId,
    metadata: { status: input.status },
  });

  return toReviewResponse(updated);
}
