import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import {
  getProfileController,
  updateProfileController,
} from "./user.controller.js";

export const userRoutes = Router();

// Every `/users` route is private: the session is checked before the handler.
userRoutes.use(authenticate);

// `/me` is the documented path; `/me/profile` is what the dashboard client calls.
userRoutes.get("/me", getProfileController);
userRoutes.get("/me/profile", getProfileController);
userRoutes.patch("/me", updateProfileController);
userRoutes.patch("/me/profile", updateProfileController);
