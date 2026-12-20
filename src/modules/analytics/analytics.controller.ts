import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import { getVolunteerAnalytics } from "./analytics.service.js";
import { analyticsQuerySchema } from "./analytics.validation.js";

// GET /api/v1/analytics/volunteer — role-scoped aggregate only.
export async function getVolunteerAnalyticsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = analyticsQuerySchema.parse(req.query);
  const analytics = await getVolunteerAnalytics(getAuth(req), query);
  sendSuccess(res, analytics, { message: "Volunteer analytics loaded" });
}
