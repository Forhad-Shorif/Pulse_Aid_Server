import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import { getMyProfile, updateMyProfile } from "./user.service.js";
import { updateProfileSchema } from "./user.validation.js";

// GET /api/v1/users/me — returns the signed-in user's profile.
export function getProfileController(req: Request, res: Response): void {
  const profile = getMyProfile(getAuth(req));
  sendSuccess(res, profile, { message: "Profile loaded" });
}

// PATCH /api/v1/users/me — validates the body, then applies the allowed edits.
export async function updateProfileController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = updateProfileSchema.parse(req.body);
  const profile = await updateMyProfile(
    getAuth(req),
    input,
    fromNodeHeaders(req.headers),
  );
  sendSuccess(res, profile, { message: "Profile updated" });
}
