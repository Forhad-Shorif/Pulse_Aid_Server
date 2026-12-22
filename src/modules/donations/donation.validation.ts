import { z } from "zod";

import { DONATION_STATUSES } from "../../db/collections.js";
import {
  objectIdSchema,
  paginationQueryFields,
  underscoreStatusQuery,
} from "../../lib/validation/common.js";

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const donationIdSchema = objectIdSchema("Invalid donation id");

// Own donation history filters.
export const listDonationsQuerySchema = z.object({
  status: underscoreStatusQuery(DONATION_STATUSES),
  ...paginationQueryFields(8),
});

// The `/status` alias only accepts a cancel request; completion is reserved for
// the donation workflow, not a free-form client status change.
export const cancelDonationSchema = z
  .object({
    status: z.literal("canceled"),
  })
  .strict();

export type ListDonationsQuery = z.infer<typeof listDonationsQuerySchema>;
