import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  cancelDonationController,
  cancelDonationStatusController,
  listMyDonationsController,
} from "./donation.controller.js";

export const donationRoutes = Router();

// Donor-only read of own commitments; `/my` is the documented alias.
donationRoutes.get("/mine", authenticate, requireRole("donors"), listMyDonationsController);
donationRoutes.get("/my", authenticate, requireRole("donors"), listMyDonationsController);

// Cancel/release commitment: documented route plus the dashboard's status alias.
donationRoutes.patch("/:id/cancel", authenticate, requireRole("donors"), cancelDonationController);
donationRoutes.patch("/:id/status", authenticate, requireRole("donors"), cancelDonationStatusController);
