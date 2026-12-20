import { Router } from "express";

import {
  authenticate,
  optionalAuthenticate,
  requireRole,
} from "../../middleware/authenticate.js";
import { acceptRequestController } from "../donations/donation.controller.js";
import {
  createRequestController,
  deleteRequestController,
  getRequestController,
  listMyRequestsController,
  listPublicRequestsController,
  updateRequestController,
  updateRequestStatusController,
} from "./request.controller.js";

export const requestRoutes = Router();

// Public directory stays open; staff sessions receive the full filtered queue.
// The `/mine` routes are declared before `/:id` so "mine" is never parsed as
// an ObjectId.
requestRoutes.get("/", optionalAuthenticate, listPublicRequestsController);
requestRoutes.get("/mine", authenticate, requireRole("donors"), listMyRequestsController);
requestRoutes.get("/my", authenticate, requireRole("donors"), listMyRequestsController);

// Detail is readable by guests (public summary) and enriched for signed-in users.
requestRoutes.get("/:id", optionalAuthenticate, getRequestController);

// Staff-only status workflow; donor owner edits stay on the routes below.
requestRoutes.patch(
  "/:id/status",
  authenticate,
  requireRole("volunteers"),
  updateRequestStatusController,
);

// Donor-only writes; `requireRole` also rejects blocked accounts.
requestRoutes.post("/", authenticate, requireRole("donors"), createRequestController);
requestRoutes.post("/:id/accept", authenticate, requireRole("donors"), acceptRequestController);
requestRoutes.patch("/:id", authenticate, requireRole("donors"), updateRequestController);
requestRoutes.delete("/:id", authenticate, requireRole("donors"), deleteRequestController);
