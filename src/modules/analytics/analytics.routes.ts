import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { getVolunteerAnalyticsController } from "./analytics.controller.js";

export const analyticsRoutes = Router();

// Volunteer dashboard totals/chart; blocked accounts are denied by requireRole.
analyticsRoutes.get(
  "/volunteer",
  authenticate,
  requireRole("volunteers"),
  getVolunteerAnalyticsController,
);
