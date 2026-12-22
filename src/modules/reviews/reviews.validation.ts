import { z } from "zod";

import {
  BLOOD_GROUPS,
  REVIEW_ROLES,
  REVIEW_STATUSES,
} from "../../db/collections.js";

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

// Admin moderation queue: pagination plus optional status filter.
export const listModerationReviewsQuerySchema = z.object({
  page: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(1).default(1),
  ),
  limit: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(1).max(50).default(20),
  ),
  status: z.enum(REVIEW_STATUSES).optional(),
});

// Admin moderation decision: only approve or reject pending/other reviews.
export const moderateReviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const reviewIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid review id");

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type ListModerationReviewsQuery = z.infer<
  typeof listModerationReviewsQuerySchema
>;
export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;
