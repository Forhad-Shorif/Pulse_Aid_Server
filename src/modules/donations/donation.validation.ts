import { z } from "zod";

import { DONATION_STATUSES } from "../../db/collections.js";

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const donationIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid donation id");

// Dashboard tabs send `in_progress` while the database stores `inprogress`.
const statusFilter = z.preprocess((value) => {
  if (value === "" || value === undefined || value === null) return undefined;
  return typeof value === "string" ? value.replace(/_/g, "") : value;
}, z.enum(DONATION_STATUSES).optional());

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).max(50).default(8),
);

// Own donation history filters.
export const listDonationsQuerySchema = z.object({
  status: statusFilter,
  page: pageParam,
  limit: limitParam,
});

// The `/status` alias only accepts a cancel request; completion is reserved for
// the donation workflow, not a free-form client status change.
export const cancelDonationSchema = z
  .object({
    status: z.literal("canceled"),
  })
  .strict();

export type ListDonationsQuery = z.infer<typeof listDonationsQuerySchema>;
