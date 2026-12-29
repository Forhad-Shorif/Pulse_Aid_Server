import { z } from "zod";

import {
  BLOOD_GROUPS,
  REVIEW_ROLES,
  REVIEW_STATUSES,
} from "../../db/collections.js";
import {
  emptyToUndefined,
  objectIdSchema,
  optionalQueryEnum,
  paginationQueryFields,
} from "../../lib/validation/common.js";

// Browser visitor ids are random UUID-like tokens used only for guest likes.
const visitorIdSchema = z
  .string()
  .trim()
  .min(8, "Invalid visitor id.")
  .max(64, "Invalid visitor id.")
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid visitor id.");

// What: validates public review submissions before moderation.
// Why: home-page reviews are public writes and must be bounded server-side.
// How: mirrors the form fields, allows an optional 0-5 rating, and trims text.
export const createReviewSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter your name.")
    .max(120, "Keep your name within 120 characters."),
  role: z.enum(REVIEW_ROLES),
  district: z
    .string()
    .trim()
    .min(2, "Please enter your district.")
    .max(120, "Keep your district within 120 characters."),
  bloodGroup: z.enum(BLOOD_GROUPS),
  rating: z.coerce.number().int().min(0).max(5).optional().default(0),
  review: z
    .string()
    .trim()
    .min(10, "Please share at least 10 characters about your experience.")
    .max(2000, "Keep your review within 2000 characters."),
});

// Public approved reviews: newest-first pagination plus optional role filter.
export const listApprovedReviewsQuerySchema = z.object({
  ...paginationQueryFields(20),
  role: optionalQueryEnum(REVIEW_ROLES),
  visitorId: z.preprocess(emptyToUndefined, visitorIdSchema.optional()),
});

// Public like toggle: signed-in users use auth; guests send their browser id.
export const toggleReviewLikeSchema = z.object({
  visitorId: visitorIdSchema.optional(),
});

// Volunteer/admin moderation queue: pagination plus optional status filter.
export const listModerationReviewsQuerySchema = z.object({
  ...paginationQueryFields(20),
  status: optionalQueryEnum(REVIEW_STATUSES),
});

// Admin moderation decision: only approve or reject pending/other reviews.
export const moderateReviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const reviewIdSchema = objectIdSchema("Invalid review id");

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type ListApprovedReviewsQuery = z.infer<
  typeof listApprovedReviewsQuerySchema
>;
export type ListModerationReviewsQuery = z.infer<
  typeof listModerationReviewsQuerySchema
>;
export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;
