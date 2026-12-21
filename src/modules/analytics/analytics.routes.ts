import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  getAdminAnalyticsController,
  getVolunteerAnalyticsController,
} from "./analytics.controller.js";

export const analyticsRoutes = Router();

// Volunteer dashboard totals/chart; blocked accounts are denied by requireRole.
analyticsRoutes.get(
  "/volunteer",
  authenticate,
  requireRole("volunteers"),
  getVolunteerAnalyticsController,
);

// Admin dashboard KPI/chart aggregate; admin accounts only.
analyticsRoutes.get(
  "/admin",
  authenticate,
  requireRole("admin"),
  getAdminAnalyticsController,
);
