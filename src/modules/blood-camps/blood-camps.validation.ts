import { z } from "zod";

import {
  BLOOD_GROUPS,
  CAMP_STATUSES,
  type CampStatus,
} from "../../db/collections.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// "all" means every blood group; otherwise an explicit non-empty group list.
const priorityGroupsSchema = z.union([
  z.literal("all"),
  z.array(z.enum(BLOOD_GROUPS)).min(1, "Choose at least one blood group").max(8),
]);

// Fields shared by camp create/edit forms.
const campFields = {
  title: z.string().trim().min(3, "Enter a camp title").max(120),
  district: z.string().trim().min(1, "Choose a district").max(60),
  upazila: z.string().trim().min(1, "Choose an upazila").max(60),
  venue: z.string().trim().min(2, "Enter the hospital or venue").max(160),
  priorityGroups: priorityGroupsSchema,
  date: z.string().trim().regex(DATE_PATTERN, "Choose a valid date"),
  startTime: z
    .string()
    .trim()
    .regex(TIME_PATTERN, "Choose a valid start time"),
  endTime: z.string().trim().regex(TIME_PATTERN, "Choose a valid end time"),
  instructions: z.string().trim().max(1000).optional().default(""),
};

// Create body: new camps default to published unless the volunteer drafts them.
export const createCampSchema = z
  .object({
    ...campFields,
    status: z.enum(["draft", "published"]).optional().default("published"),
  })
  .refine((value) => value.endTime > value.startTime, {
    path: ["endTime"],
    message: "End time must be later than start time.",
  });

// Edit body: partial update; the service validates merged times and dates.
export const updateCampSchema = z
  .object({
    ...campFields,
    instructions: z.string().trim().max(1000),
    status: z.enum(CAMP_STATUSES),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

// Admin moderation changes only the camp lifecycle status.
export const adminUpdateCampStatusSchema = z.object({
  status: z.enum(CAMP_STATUSES),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const campIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid camp id");

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).max(50).default(12),
);

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const bloodGroupFilter = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.enum(BLOOD_GROUPS).optional(),
);

// Public published-camp list filters.
export const listPublicCampsQuerySchema = z.object({
  district: optionalText(60),
  upazila: optionalText(60),
  bloodGroup: bloodGroupFilter,
  page: pageParam,
  limit: limitParam,
});

// Owner's camp list; the dashboard tabs send all/upcoming/completed, while
// explicit stored statuses also work for management views.
export const listMyCampsQuerySchema = z.object({
  status: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum([
      "draft",
      "published",
      "completed",
      "canceled",
      "all",
      "upcoming",
    ]).default("all"),
  ),
  page: pageParam,
  limit: limitParam,
});

export type CreateCampInput = z.infer<typeof createCampSchema>;
export type UpdateCampInput = z.infer<typeof updateCampSchema>;
export type AdminUpdateCampStatusInput = z.infer<
  typeof adminUpdateCampStatusSchema
>;
export type ListPublicCampsQuery = z.infer<typeof listPublicCampsQuerySchema>;
export type ListMyCampsQuery = z.infer<typeof listMyCampsQuerySchema>;
export type CampStatusFilter = CampStatus | "all" | "upcoming";
