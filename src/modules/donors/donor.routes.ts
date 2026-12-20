import { Router } from "express";

import { searchDonorsController } from "./donor.controller.js";

export const donorRoutes = Router();

// Public registered donor directory; consent and active-account checks live
// in the service so this endpoint never leaks private profile fields.
donorRoutes.get("/search", searchDonorsController);
