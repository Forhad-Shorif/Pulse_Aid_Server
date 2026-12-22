import { z } from "zod";

import { BLOOD_GROUPS, REQUEST_STATUSES } from "../../db/collections.js";
import {
  dateStringSchema,
  objectIdSchema,
  optionalQueryEnum,
  optionalQueryText,
  paginationQueryFields,
  timeStringSchema,
  underscoreStatusQuery,
} from "../../lib/validation/common.js";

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
  donationDate: dateStringSchema("Choose a valid date"),
  donationTime: timeStringSchema("Choose a valid time"),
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

// Shared list query for the public directory and the donor's own list.
export const listRequestsQuerySchema = z.object({
  status: underscoreStatusQuery(REQUEST_STATUSES),
  bloodGroup: optionalQueryEnum(BLOOD_GROUPS),
  district: optionalQueryText(60),
  search: optionalQueryText(80),
  ...paginationQueryFields(8),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const requestIdSchema = objectIdSchema("Invalid request id");

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type UpdateRequestInput = z.infer<typeof updateRequestSchema>;
export type AdminUpdateRequestInput = z.infer<
  typeof adminUpdateRequestSchema
>;
export type UpdateRequestStatusInput = z.infer<
  typeof updateRequestStatusSchema
>;
export type ListRequestsQuery = z.infer<typeof listRequestsQuerySchema>;
