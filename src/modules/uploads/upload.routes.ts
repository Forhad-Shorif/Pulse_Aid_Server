import express, { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import {
  uploadAvatarController,
  uploadFundingImageController,
} from "./upload.controller.js";
import {
  MAX_AVATAR_BYTES,
  MAX_FUNDING_IMAGE_BYTES,
} from "./upload.service.js";

export const uploadRoutes = Router();

// Reads the raw image body for this route only; the byte limit matches the
// maximum avatar size, so oversized files fail before the controller runs.
const avatarBody = express.raw({
  type: () => true,
  limit: MAX_AVATAR_BYTES,
});

// Guest funding photos are public but smaller and rate limited, keeping abuse
// and oversized uploads away from ImageBB.
const fundingImageBody = express.raw({
  type: () => true,
  limit: MAX_FUNDING_IMAGE_BYTES,
});
const fundingImageLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 10,
  message: "Too many image uploads. Please wait a few minutes and try again.",
});

// Avatar upload is for signed-in, active accounts only.
uploadRoutes.post("/avatar", authenticate, requireRole(), avatarBody, uploadAvatarController);

// Public guest funding photo upload; optional and never required for payment.
uploadRoutes.post(
  "/funding-image",
  fundingImageLimiter,
  fundingImageBody,
  uploadFundingImageController,
);
