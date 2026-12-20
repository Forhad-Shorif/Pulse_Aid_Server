import { z } from "zod";

// Dashboard trend range. Daily = last 7 days, weekly = last 8 weeks,
// monthly = last 6 months; unknown values fall back to the weekly view.
export const analyticsQuerySchema = z.object({
  range: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.enum(["day", "week", "month"]).default("week"),
  ),
});

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
