import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import { requestIdSchema } from "../requests/request.validation.js";
import {
  acceptRequest,
  cancelDonation,
  listMyDonations,
} from "./donation.service.js";
import {
  cancelDonationSchema,
  donationIdSchema,
  listDonationsQuerySchema,
} from "./donation.validation.js";

// POST /api/v1/requests/:id/accept — active donor claims a pending request.
export async function acceptRequestController(
  req: Request,
  res: Response,
): Promise<void> {
  const requestId = requestIdSchema.parse(req.params.id);
  const accepted = await acceptRequest(getAuth(req), requestId);
  sendSuccess(res, accepted, { message: "Donation accepted" });
}

// GET /api/v1/donations/mine — the signed-in donor's own commitments.
export async function listMyDonationsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listDonationsQuerySchema.parse(req.query);
  const { items, meta } = await listMyDonations(getAuth(req), query);
  sendSuccess(res, items, { message: "Donations loaded", meta });
}

// PATCH /api/v1/donations/:id/cancel — releases the owner's commitment.
export async function cancelDonationController(
  req: Request,
  res: Response,
): Promise<void> {
  const donationId = donationIdSchema.parse(req.params.id);
  const result = await cancelDonation(getAuth(req), donationId);
  sendSuccess(res, result, { message: "Donation commitment canceled" });
}

// PATCH /api/v1/donations/:id/status — alias used by the dashboard client;
// only `{ status: "canceled" }` is accepted.
export async function cancelDonationStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  cancelDonationSchema.parse(req.body ?? {});
  await cancelDonationController(req, res);
}
