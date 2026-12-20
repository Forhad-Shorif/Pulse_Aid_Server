import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  createAvailability,
  deleteAvailability,
  getPublicAvailability,
  listMyAvailability,
  listPublicAvailability,
  updateAvailability,
} from "./availability.service.js";
import {
  availabilityIdSchema,
  createAvailabilitySchema,
  listPublicAvailabilityQuerySchema,
  updateAvailabilitySchema,
} from "./availability.validation.js";

// GET /api/v1/availability/my — the signed-in donor's own posts.
export async function listMyAvailabilityController(
  req: Request,
  res: Response,
): Promise<void> {
  const items = await listMyAvailability(getAuth(req));
  sendSuccess(res, items, { message: "Availability posts loaded" });
}

// POST /api/v1/availability — publishes a new active availability post.
export async function createAvailabilityController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createAvailabilitySchema.parse(req.body);
  const created = await createAvailability(getAuth(req), input);
  sendSuccess(res, created, {
    status: 201,
    message: "Availability post published",
  });
}

// PATCH /api/v1/availability/:id — owner-only edit or pause/resume.
export async function updateAvailabilityController(
  req: Request,
  res: Response,
): Promise<void> {
  const availabilityId = availabilityIdSchema.parse(req.params.id);
  const input = updateAvailabilitySchema.parse(req.body);
  const updated = await updateAvailability(getAuth(req), availabilityId, input);
  sendSuccess(res, updated, { message: "Availability post updated" });
}

// DELETE /api/v1/availability/:id — owner-only post removal.
export async function deleteAvailabilityController(
  req: Request,
  res: Response,
): Promise<void> {
  const availabilityId = availabilityIdSchema.parse(req.params.id);
  const result = await deleteAvailability(getAuth(req), availabilityId);
  sendSuccess(res, result, { message: "Availability post removed" });
}

// GET /api/v1/availability — public active, consent-shared directory.
export async function listPublicAvailabilityController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listPublicAvailabilityQuerySchema.parse(req.query);
  const { items, meta } = await listPublicAvailability(query);
  sendSuccess(res, items, { message: "Availability posts loaded", meta });
}

// GET /api/v1/availability/:id — public detail for one active consent post.
export async function getPublicAvailabilityController(
  req: Request,
  res: Response,
): Promise<void> {
  const availabilityId = availabilityIdSchema.parse(req.params.id);
  const detail = await getPublicAvailability(availabilityId);
  sendSuccess(res, detail, { message: "Availability post loaded" });
}
