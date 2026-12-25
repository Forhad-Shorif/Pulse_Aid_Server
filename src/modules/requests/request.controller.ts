import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  adminDeleteRequest,
  adminUpdateRequest,
  createRequest,
  deleteRequest,
  getRequestDetail,
  listRequests,
  updateRequest,
  updateRequestStatus,
} from "./request.service.js";
import {
  adminUpdateRequestSchema,
  createRequestSchema,
  listRequestsQuerySchema,
  requestIdSchema,
  updateRequestSchema,
  updateRequestStatusSchema,
} from "./request.validation.js";

// GET /api/v1/requests — staff receive the full filtered queue; guests get the
// public pending directory with safe fields only.
export async function listPublicRequestsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listRequestsQuerySchema.parse(req.query);
  const context = req.auth;
  const staff =
    context &&
    context.status === "active" &&
    (context.role === "volunteers" || context.role === "admin")
      ? context
      : null;
  const { items, meta } = await listRequests(query, {
    viewer: staff,
    staff: Boolean(staff),
  });
  sendSuccess(res, items, { message: "Donation requests loaded", meta });
}

// GET /api/v1/requests/mine — the signed-in donor's own requests.
export async function listMyRequestsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listRequestsQuerySchema.parse(req.query);
  const context = getAuth(req);
  const { items, meta } = await listRequests(query, {
    viewer: context,
    ownerUserId: context.userId,
  });
  sendSuccess(res, items, { message: "Your donation requests loaded", meta });
}

// GET /api/v1/requests/:id — detail includes requester contact details so
// guests can reach them directly; donor identity still needs a signed-in viewer.
export async function getRequestController(
  req: Request,
  res: Response,
): Promise<void> {
  const requestId = requestIdSchema.parse(req.params.id);
  const detail = await getRequestDetail(requestId, req.auth ?? null);
  sendSuccess(res, detail, { message: "Donation request loaded" });
}

// POST /api/v1/requests — creates a pending request for the active donor.
export async function createRequestController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createRequestSchema.parse(req.body);
  const created = await createRequest(getAuth(req), input);
  sendSuccess(res, created, {
    status: 201,
    message: "Donation request created",
  });
}

// PATCH /api/v1/requests/:id — owner-only edit of an allowed pending request.
export async function updateRequestController(
  req: Request,
  res: Response,
): Promise<void> {
  const requestId = requestIdSchema.parse(req.params.id);
  const input = updateRequestSchema.parse(req.body);
  const updated = await updateRequest(getAuth(req), requestId, input);
  sendSuccess(res, updated, { message: "Donation request updated" });
}

// PATCH /api/v1/requests/:id/status — volunteer-only allowed transition.
export async function updateRequestStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const requestId = requestIdSchema.parse(req.params.id);
  const input = updateRequestStatusSchema.parse(req.body);
  const updated = await updateRequestStatus(getAuth(req), requestId, input);
  sendSuccess(res, updated, { message: "Donation request status updated" });
}

// DELETE /api/v1/requests/:id — soft-cancels the owner's pending request.
export async function deleteRequestController(
  req: Request,
  res: Response,
): Promise<void> {
  const requestId = requestIdSchema.parse(req.params.id);
  const result = await deleteRequest(getAuth(req), requestId);
  sendSuccess(res, result, { message: "Donation request canceled" });
}

// GET /api/v1/admin/requests — admin queue with the same safe filters.
export async function listAdminRequestsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listRequestsQuerySchema.parse(req.query);
  const { items, meta } = await listRequests(query, {
    viewer: getAuth(req),
    staff: true,
  });
  sendSuccess(res, items, { message: "Donation requests loaded", meta });
}

// PATCH /api/v1/admin/requests/:id — audited admin edit/status update.
export async function updateAdminRequestController(
  req: Request,
  res: Response,
): Promise<void> {
  const requestId = requestIdSchema.parse(req.params.id);
  const input = adminUpdateRequestSchema.parse(req.body);
  const updated = await adminUpdateRequest(getAuth(req), requestId, input);
  sendSuccess(res, updated, { message: "Donation request updated" });
}

// DELETE /api/v1/admin/requests/:id — audited soft delete/cancel.
export async function deleteAdminRequestController(
  req: Request,
  res: Response,
): Promise<void> {
  const requestId = requestIdSchema.parse(req.params.id);
  const result = await adminDeleteRequest(getAuth(req), requestId);
  sendSuccess(res, result, { message: "Donation request removed" });
}
