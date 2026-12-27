import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  listMyFundingsController,
  listRecentFundingsController,
} from "./fundings.controller.js";

export const fundingRoutes = Router();

// Public verified ledger; own history requires any active signed-in account.
fundingRoutes.get("/recent", listRecentFundingsController);
fundingRoutes.get("/my", authenticate, requireRole(), listMyFundingsController);
