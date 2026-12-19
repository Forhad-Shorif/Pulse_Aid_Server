import express, { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { uploadAvatarController } from "./upload.controller.js";
import { MAX_AVATAR_BYTES } from "./upload.service.js";

export const uploadRoutes = Router();

// Reads the raw image body for this route only; the byte limit matches the
// maximum avatar size, so oversized files fail before the controller runs.
const avatarBody = express.raw({
  type: () => true,
  limit: MAX_AVATAR_BYTES,
});

// Avatar upload is for signed-in, active accounts only.
uploadRoutes.post("/avatar", authenticate, requireRole(), avatarBody, uploadAvatarController);
