import { z } from "zod";

import { BLOOD_GROUPS, REQUEST_STATUSES } from "../../db/collections.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// Body sent by the create form. Requester identity and status are intentionally
// absent: the server takes them from the session and defaults.
export const createRequestSchema = z.object({
  recipientName: z
    .string()
    .trim()
    .min(2, "Recipient name must be at least 2 characters")
    .max(80),
  bloodGroup: z.enum(BLOOD_GROUPS),
  recipientDistrict: z.string().trim().min(1, "Choose a district").max(60),
  recipientUpazila: z.string().trim().min(1, "Choose an upazila").max(60),
  hospitalName: z
    .string()
    .trim()
    .min(2, "Hospital name must be at least 2 characters")
    .max(120),
  fullAddress: z
    .string()
    .trim()
    .min(6, "Enter the full hospital address")
    .max(200),
  donationDate: z.string().trim().regex(DATE_PATTERN, "Choose a valid date"),
  donationTime: z.string().trim().regex(TIME_PATTERN, "Choose a valid time"),
  requestMessage: z
    .string()
    .trim()
    .min(10, "Describe the request in at least 10 characters")
    .max(1000),
});

// Edit form sends only the fields it changed; at least one is required.
export const updateRequestSchema = createRequestSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

// Admin may edit allow-listed request fields or apply an audited status
// transition. Reopening terminal requests is not part of this schema.
export const adminUpdateRequestSchema = createRequestSchema
  .partial()
  .extend({
    status: z
      .enum(["pending", "in_progress", "inprogress", "done", "canceled"])
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

// Volunteer status workflow: stored states are pending/inprogress/done/canceled;
// dashboards send `in_progress`, which normalizes to the stored `inprogress`.
export const updateRequestStatusSchema = z.object({
  status: z.enum(["done", "canceled", "in_progress", "inprogress"]),
});

// Accepts both `in_progress` (dashboard tab value) and `inprogress` (stored).
const statusFilter = z.preprocess(
  (value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    return typeof value === "string" ? value.replace(/_/g, "") : value;
  },
  z.enum(REQUEST_STATUSES).optional(),
);

const bloodGroupFilter = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.enum(BLOOD_GROUPS).optional(),
);

const textFilter = (max: number) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).max(50).default(8),
);

// Shared list query for the public directory and the donor's own list.
export const listRequestsQuerySchema = z.object({
  status: statusFilter,
  bloodGroup: bloodGroupFilter,
  district: textFilter(60),
  search: textFilter(80),
  page: pageParam,
  limit: limitParam,
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const requestIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid request id");

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type UpdateRequestInput = z.infer<typeof updateRequestSchema>;
export type AdminUpdateRequestInput = z.infer<
  typeof adminUpdateRequestSchema
>;
export type UpdateRequestStatusInput = z.infer<
  typeof updateRequestStatusSchema
>;
export type ListRequestsQuery = z.infer<typeof listRequestsQuerySchema>;
