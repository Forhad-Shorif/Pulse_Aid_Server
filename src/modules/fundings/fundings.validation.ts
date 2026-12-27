import { z } from "zod";

// Blank query params behave like "not provided", matching the rest of the API.
const emptyToUndefined = (value: unknown) =>
  value === "" || value === undefined ? undefined : value;

// Public recent-contributions filter + safe row cap; contacts never exposed.
export const recentFundingsQuerySchema = z.object({
  gateway: z.preprocess(
    emptyToUndefined,
    z.enum(["sslcommerz", "stripe"]).optional(),
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(50).default(20),
  ),
});

export type RecentFundingsQuery = z.infer<typeof recentFundingsQuerySchema>;
