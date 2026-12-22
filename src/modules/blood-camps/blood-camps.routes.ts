import { Router } from "express";

import {
  authenticate,
  optionalAuthenticate,
  requireRole,
} from "../../middleware/authenticate.js";
import {
  addCampInterestController,
  createCampController,
  deleteCampController,
  listMyCampsController,
  listPublicCampsController,
  removeCampInterestController,
  updateCampController,
} from "./blood-camps.controller.js";

export const bloodCampRoutes = Router();

// Public published feed with optional session so donors see their own interest.
bloodCampRoutes.get("/", optionalAuthenticate, listPublicCampsController);
bloodCampRoutes.get(
  "/mine",
  authenticate,
  requireRole("volunteers"),
  listMyCampsController,
);

// Active donors can mark/remove interest in a published camp.
bloodCampRoutes.post(
  "/:id/interest",
  authenticate,
  requireRole("donors"),
  addCampInterestController,
);
bloodCampRoutes.delete(
  "/:id/interest",
  authenticate,
  requireRole("donors"),
  removeCampInterestController,
);

// Active volunteer-only writes; ownership is enforced in the service.
bloodCampRoutes.post(
  "/",
  authenticate,
  requireRole("volunteers"),
  createCampController,
);
bloodCampRoutes.patch(
  "/:id",
  authenticate,
  requireRole("volunteers"),
  updateCampController,
);
bloodCampRoutes.delete(
  "/:id",
  authenticate,
  requireRole("volunteers"),
  deleteCampController,
);
