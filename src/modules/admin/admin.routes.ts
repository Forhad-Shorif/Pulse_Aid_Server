import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  updateAdminAnnouncementStatusController,
} from "../announcements/announcements.controller.js";
import { updateAdminCampStatusController } from "../blood-camps/blood-camps.controller.js";
import {
  createAdminVolunteerThreadController,
  listAdminThreadsController,
} from "../messages/messages.controller.js";
import {
  deleteReviewController,
  listModerationReviewsController,
  moderateReviewController,
} from "../reviews/reviews.controller.js";
import {
  deleteAdminRequestController,
  listAdminRequestsController,
  updateAdminRequestController,
} from "../requests/request.controller.js";
import {
  listAdminAuditLogsController,
  listAdminPaymentsController,
} from "./admin.controller.js";
import {
  getAdminUserController,
  listAdminUsersController,
  updateUserRoleController,
  updateUserStatusController,
} from "./admin-users.controller.js";

export const adminRoutes = Router();

// Every admin route requires an active signed-in admin; blocked accounts and
// donor/volunteer roles are rejected before reaching any controller.
adminRoutes.use(authenticate, requireRole("admin"));

// Safe user directory, block/unblock and role changes.
adminRoutes.get("/users", listAdminUsersController);
adminRoutes.get("/users/:userId", getAdminUserController);
adminRoutes.patch("/users/:userId/status", updateUserStatusController);
adminRoutes.patch("/users/:userId/role", updateUserRoleController);

// All-request moderation, audited edits and soft delete.
adminRoutes.get("/requests", listAdminRequestsController);
adminRoutes.patch("/requests/:id", updateAdminRequestController);
adminRoutes.delete("/requests/:id", deleteAdminRequestController);

// Camp/announcement status moderation.
adminRoutes.patch(
  "/blood-camps/:id/status",
  updateAdminCampStatusController,
);
adminRoutes.patch(
  "/announcements/:id/status",
  updateAdminAnnouncementStatusController,
);

// Admin review moderation remains supported alongside the volunteer queue UI.
adminRoutes.get("/reviews", listModerationReviewsController);
adminRoutes.patch("/reviews/:id/status", moderateReviewController);
adminRoutes.delete("/reviews/:id", deleteReviewController);

// Admin-directed inbox, admin-started volunteer chats and operations.
adminRoutes.get("/messages", listAdminThreadsController);
adminRoutes.post("/messages/threads", createAdminVolunteerThreadController);
adminRoutes.get("/payments", listAdminPaymentsController);
adminRoutes.get("/audit-logs", listAdminAuditLogsController);
