import { z } from "zod";

import { emptyToUndefined } from "../../lib/validation/common.js";

// Dashboard trend range. Daily = last 7 days, weekly = last 8 weeks,
// monthly = last 6 months; unknown values fall back to the weekly view.
export const analyticsQuerySchema = z.object({
  range: z.preprocess(
    emptyToUndefined,
    z.enum(["day", "week", "month"]).default("week"),
  ),
});

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
