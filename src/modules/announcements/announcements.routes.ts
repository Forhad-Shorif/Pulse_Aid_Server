import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  createAnnouncementController,
  deleteAnnouncementController,
  listMyAnnouncementsController,
  listPublicAnnouncementsController,
  updateAnnouncementController,
} from "./announcements.controller.js";

export const announcementRoutes = Router();

// Public donor feed; `/mine` is declared first so it is never parsed as an id.
announcementRoutes.get("/", listPublicAnnouncementsController);
announcementRoutes.get(
  "/mine",
  authenticate,
  requireRole("volunteers"),
  listMyAnnouncementsController,
);

// Active volunteer-only writes; ownership is enforced in the service.
announcementRoutes.post(
  "/",
  authenticate,
  requireRole("volunteers"),
  createAnnouncementController,
);
announcementRoutes.patch(
  "/:id",
  authenticate,
  requireRole("volunteers"),
  updateAnnouncementController,
);
announcementRoutes.delete(
  "/:id",
  authenticate,
  requireRole("volunteers"),
  deleteAnnouncementController,
);
