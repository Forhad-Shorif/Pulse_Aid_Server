import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { searchRegisteredDonors } from "./donor.service.js";
import { searchDonorsQuerySchema } from "./donor.validation.js";

// GET /api/v1/donors/search — public consent-safe registered donor search.
export async function searchDonorsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = searchDonorsQuerySchema.parse(req.query);
  const { items, meta } = await searchRegisteredDonors(query);
  sendSuccess(res, items, { message: "Registered donors loaded", meta });
}
