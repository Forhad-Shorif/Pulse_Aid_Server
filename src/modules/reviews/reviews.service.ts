import { ObjectId, type Filter } from "mongodb";

import {
  reviews,
  type BloodGroup,
  type Review,
  type ReviewRole,
  type ReviewStatus,
} from "../../db/collections.js";
import { recordAuditLog } from "../../lib/audit/audit-log.js";
import { findPage } from "../../lib/db/pagination.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateReviewInput,
  ListApprovedReviewsQuery,
  ListModerationReviewsQuery,
  ModerateReviewInput,
} from "./reviews.validation.js";

// Safe review shape shared by public review pages and volunteer/admin moderation.
export type ReviewResponse = {
  id: string;
  name: string;
  role: ReviewRole;
  district: string;
  bloodGroup: BloodGroup;
  rating: number;
  review: string;
  status: ReviewStatus;
  likeCount: number;
  liked: boolean;
  // Server-computed so the UI only renders delete for allowed callers.
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ReviewLikeResponse = {
  reviewId: string;
  liked: boolean;
  likeCount: number;
};

// Shared 404 so missing reviews answer consistently.
function reviewNotFound(): AppError {
  return new AppError(404, "REVIEW_NOT_FOUND", "This review is no longer available.");
}

// Maps a stored review to the API DTO, exposing counts but never liker keys.
function toReviewResponse(
  doc: Review,
  options: { likerKey?: string | null; canDelete?: boolean } = {},
): ReviewResponse {
  const likedBy = doc.likedBy ?? [];
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    role: doc.role,
    district: doc.district,
    bloodGroup: doc.bloodGroup,
    rating: doc.rating,
    review: doc.review,
    status: doc.status,
    likeCount: likedBy.length,
    liked: options.likerKey ? likedBy.includes(options.likerKey) : false,
    canDelete: options.canDelete === true,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Creates a pending review; public visibility waits for moderation approval.
// Signed-in authors are remembered so they can delete their own review later.
export async function createReview(
  input: CreateReviewInput,
  authorUserId: string | null = null,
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
    authorUserId,
    likedBy: [],
    moderatedByUserId: null,
    moderatedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await reviews().insertOne(doc);
  return toReviewResponse(doc, { canDelete: Boolean(authorUserId) });
}

// What: returns paginated approved reviews for the home and /reviews pages.
// Why: only moderated stories may appear publicly and pages need bounded pages.
// How: filters approved status plus optional role, sorts newest-first, and adds
// page count and average rating metadata for honest public summaries.
export async function listApprovedReviews(
  query: ListApprovedReviewsQuery,
  likerKey?: string | null,
  viewerUserId?: string | null,
): Promise<{ items: ReviewResponse[]; meta: ApiMeta }> {
  const filter: Filter<Review> = { status: "approved" };
  if (query.role) filter.role = query.role;

  const [{ docs, meta }, ratingStats] = await Promise.all([
    findPage(
      reviews(),
      filter,
      query,
      { createdAt: -1, _id: -1 },
    ),
    reviews()
      .aggregate<{ average: number }>([
        { $match: { ...filter, rating: { $gt: 0 } } },
        { $group: { _id: null, average: { $avg: "$rating" } } },
      ])
      .toArray(),
  ]);

  const total = meta.total ?? docs.length;
  const average = ratingStats[0]?.average;

  return {
    items: docs.map((doc) =>
      toReviewResponse(doc, {
        likerKey,
        // Public pages only show delete to the review's own author.
        canDelete: Boolean(
          viewerUserId &&
            doc.authorUserId &&
            doc.authorUserId === viewerUserId,
        ),
      }),
    ),
    meta: {
      ...meta,
      totalPages: Math.ceil(total / query.limit),
      averageRating:
        typeof average === "number" ? Number(average.toFixed(1)) : null,
    },
  };
}

// What: lists reviews for the volunteer/admin moderation queue.
// Why: volunteers need to see pending submissions before they can be published.
// How: applies optional status filter with newest-first pagination.
export async function listModerationReviews(
  query: ListModerationReviewsQuery,
): Promise<{ items: ReviewResponse[]; meta: ApiMeta }> {
  const filter: Filter<Review> = {};
  if (query.status) filter.status = query.status;

  const { docs, meta } = await findPage(
    reviews(),
    filter,
    query,
    { createdAt: -1, _id: -1 },
  );

  const total = meta.total ?? docs.length;
  return {
    // Queue access is already staff-only, so every row is deletable there.
    items: docs.map((doc) => toReviewResponse(doc, { canDelete: true })),
    meta: {
      ...meta,
      totalPages: Math.ceil(total / query.limit),
    },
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

  return toReviewResponse(updated, { canDelete: true });
}

// What: permanently deletes a review for its author or staff moderation.
// Why: authors may remove their own story and volunteers/admins can remove
// abusive or unwanted entries from the queue.
// How: loads the row, allows owner or volunteer/admin roles, deletes it, and
// records an audit entry with whether it was a staff action.
export async function deleteReview(
  context: AuthContext,
  reviewId: string,
): Promise<{ id: string }> {
  const existing = await reviews().findOne({ _id: new ObjectId(reviewId) });
  if (!existing) throw reviewNotFound();

  const isStaff = context.role === "volunteers" || context.role === "admin";
  const isOwner =
    Boolean(existing.authorUserId) &&
    existing.authorUserId === context.userId;
  if (!isStaff && !isOwner) {
    throw new AppError(403, "FORBIDDEN", "You can only delete your own review.");
  }

  const result = await reviews().deleteOne({ _id: existing._id });
  if (result.deletedCount === 0) throw reviewNotFound();

  await recordAuditLog({
    actorUserId: context.userId,
    action: "review.delete",
    targetType: "review",
    targetId: reviewId,
    metadata: {
      byStaff: isStaff,
      byOwner: isOwner,
      status: existing.status,
    },
  });

  return { id: reviewId };
}

// What: toggles one public review like for a signed-in user or browser visitor.
// Why: counts must persist server-side and stay stable across refreshes.
// How: atomically adds/removes the liker key and returns the fresh count/state.
export async function toggleReviewLike(
  reviewId: string,
  likerKey: string,
): Promise<ReviewLikeResponse> {
  const existing = await reviews().findOne({
    _id: new ObjectId(reviewId),
    status: "approved",
  });
  if (!existing) throw reviewNotFound();

  const liked = (existing.likedBy ?? []).includes(likerKey);
  const update = liked
    ? { $pull: { likedBy: likerKey } }
    : { $addToSet: { likedBy: likerKey } };
  const updated = await reviews().findOneAndUpdate(
    { _id: existing._id, status: "approved" },
    update,
    { returnDocument: "after" },
  );
  if (!updated) throw reviewNotFound();

  const likedBy = updated.likedBy ?? [];
  return {
    reviewId,
    liked: likedBy.includes(likerKey),
    likeCount: likedBy.length,
  };
}
