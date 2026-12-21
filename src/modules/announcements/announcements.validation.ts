import { z } from "zod";

import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_PRIORITIES,
  ANNOUNCEMENT_STATUSES,
} from "../../db/collections.js";

const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

// Notice content shared by create/edit. UI forms send title/category/priority/
// body; audience and publish controls stay backend policy defaults.
const announcementFields = {
  title: z.string().trim().min(3, "Enter a notice title").max(140),
  category: z.enum(ANNOUNCEMENT_CATEGORIES),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES),
  body: z
    .string()
    .trim()
    .min(10, "Write the announcement in at least 10 characters")
    .max(2000),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES),
  publishAt: z.string().trim().regex(DATE_TIME_PATTERN, "Choose a valid publish time"),
  expiresAt: z
    .string()
    .trim()
    .regex(DATE_TIME_PATTERN, "Choose a valid expiry time")
    .nullable(),
};

// Create body: immediate publish to all donors unless explicitly drafted.
export const createAnnouncementSchema = z.object({
  ...announcementFields,
  audience: announcementFields.audience.optional().default("all"),
  status: z.enum(["draft", "published"]).optional().default("published"),
  publishAt: announcementFields.publishAt.optional(),
  expiresAt: announcementFields.expiresAt.optional().default(null),
});

// Edit body: owner may change content or move between draft/published/archived.
export const updateAnnouncementSchema = z
  .object({
    ...announcementFields,
    status: z.enum(ANNOUNCEMENT_STATUSES),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

// Admin moderation changes only the notice lifecycle status.
export const adminUpdateAnnouncementStatusSchema = z.object({
  status: z.enum(ANNOUNCEMENT_STATUSES),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const announcementIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid announcement id");

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).max(50).default(20),
);

// Public notice feed pagination.
export const listPublicAnnouncementsQuerySchema = z.object({
  page: pageParam,
  limit: limitParam,
});

export type CreateAnnouncementInput = z.infer<
  typeof createAnnouncementSchema
>;
export type UpdateAnnouncementInput = z.infer<
  typeof updateAnnouncementSchema
>;
export type AdminUpdateAnnouncementStatusInput = z.infer<
  typeof adminUpdateAnnouncementStatusSchema
>;
export type ListPublicAnnouncementsQuery = z.infer<
  typeof listPublicAnnouncementsQuerySchema
>;
