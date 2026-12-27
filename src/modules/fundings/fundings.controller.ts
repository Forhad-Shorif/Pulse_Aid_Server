import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import { listMyFundings, listRecentFundings } from "./fundings.service.js";
import { recentFundingsQuerySchema } from "./fundings.validation.js";

// GET /api/v1/fundings/recent — public verified ledger with optional gateway filter.
export async function listRecentFundingsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = recentFundingsQuerySchema.parse(req.query);
  const items = await listRecentFundings(query);
  sendSuccess(res, items, { message: "Recent contributions loaded" });
}

// GET /api/v1/fundings/my — signed-in donor's own funding history.
export async function listMyFundingsController(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(req);
  const items = await listMyFundings(auth.userId);
  sendSuccess(res, items, { message: "Your funding history loaded" });
}
