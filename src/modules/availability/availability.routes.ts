import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  createAvailabilityController,
  deleteAvailabilityController,
  getPublicAvailabilityController,
  listMyAvailabilityController,
  listPublicAvailabilityController,
  updateAvailabilityController,
} from "./availability.controller.js";

export const availabilityRoutes = Router();

// Own list is declared before `/:id` so "my" is not parsed as an ObjectId.
availabilityRoutes.get(
  "/my",
  authenticate,
  requireRole("donors"),
  listMyAvailabilityController,
);

// Public directory/detail; consent and active status are enforced in service.
availabilityRoutes.get("/", listPublicAvailabilityController);
availabilityRoutes.get("/:id", getPublicAvailabilityController);

// Active donor-only writes; `requireRole` also rejects blocked accounts.
availabilityRoutes.post(
  "/",
  authenticate,
  requireRole("donors"),
  createAvailabilityController,
);
availabilityRoutes.patch(
  "/:id",
  authenticate,
  requireRole("donors"),
  updateAvailabilityController,
);
availabilityRoutes.delete(
  "/:id",
  authenticate,
  requireRole("donors"),
  deleteAvailabilityController,
);
