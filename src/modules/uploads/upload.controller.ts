import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";

import { auth } from "../../config/auth.js";
import { sendSuccess } from "../../lib/http/response.js";
import {
  uploadAvatarToImageBB,
  uploadFundingImageToImageBB,
  validateAvatarFile,
  validateFundingImageFile,
} from "./upload.service.js";

// POST /api/v1/uploads/avatar — receives the raw image body, validates it,
// uploads to ImageBB and stores the returned URL on the signed-in user.
export async function uploadAvatarController(req: Request, res: Response): Promise<void> {
  const contentType = req.headers["content-type"] ?? "";
  const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  validateAvatarFile(buffer, contentType);

  const url = await uploadAvatarToImageBB(buffer);
  await auth.api.updateUser({
    body: { image: url },
    headers: fromNodeHeaders(req.headers),
  });

  sendSuccess(res, { url }, { message: "Avatar uploaded" });
}

// POST /api/v1/uploads/funding-image — public guest checkout photo upload.
// Optional for guests, so it validates bytes, uploads to ImageBB and returns
// only the hosted URL; no user record is touched.
export async function uploadFundingImageController(
  req: Request,
  res: Response,
): Promise<void> {
  const contentType = req.headers["content-type"] ?? "";
  const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  validateFundingImageFile(buffer, contentType);

  const url = await uploadFundingImageToImageBB(buffer);
  sendSuccess(res, { url }, { status: 201, message: "Funding image uploaded" });
}
