import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  createCampController,
  deleteCampController,
  listMyCampsController,
  listPublicCampsController,
  updateCampController,
} from "./blood-camps.controller.js";

export const bloodCampRoutes = Router();

// Public published feed; `/mine` is declared first so it is never parsed as an id.
bloodCampRoutes.get("/", listPublicCampsController);
bloodCampRoutes.get(
  "/mine",
  authenticate,
  requireRole("volunteers"),
  listMyCampsController,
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
