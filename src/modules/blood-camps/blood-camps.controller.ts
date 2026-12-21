import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  createCamp,
  deleteCamp,
  listMyCamps,
  listPublicCamps,
  updateCamp,
  updateCampStatusByAdmin,
} from "./blood-camps.service.js";
import {
  adminUpdateCampStatusSchema,
  campIdSchema,
  createCampSchema,
  listMyCampsQuerySchema,
  listPublicCampsQuerySchema,
  updateCampSchema,
} from "./blood-camps.validation.js";

// GET /api/v1/blood-camps — public published camps only.
export async function listPublicCampsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listPublicCampsQuerySchema.parse(req.query);
  const { items, meta } = await listPublicCamps(query);
  sendSuccess(res, items, { message: "Blood camps loaded", meta });
}

// GET /api/v1/blood-camps/mine — the signed-in volunteer's own camps.
export async function listMyCampsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listMyCampsQuerySchema.parse(req.query);
  const { items, meta } = await listMyCamps(getAuth(req), query);
  sendSuccess(res, items, { message: "Your blood camps loaded", meta });
}

// POST /api/v1/blood-camps — active volunteer creates an owned camp.
export async function createCampController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createCampSchema.parse(req.body);
  const created = await createCamp(getAuth(req), input);
  sendSuccess(res, created, {
    status: 201,
    message: "Blood camp announcement saved",
  });
}

// PATCH /api/v1/blood-camps/:id — owner-only camp edit.
export async function updateCampController(
  req: Request,
  res: Response,
): Promise<void> {
  const campId = campIdSchema.parse(req.params.id);
  const input = updateCampSchema.parse(req.body);
  const updated = await updateCamp(getAuth(req), campId, input);
  sendSuccess(res, updated, { message: "Blood camp announcement updated" });
}

// DELETE /api/v1/blood-camps/:id — owner-only camp removal.
export async function deleteCampController(
  req: Request,
  res: Response,
): Promise<void> {
  const campId = campIdSchema.parse(req.params.id);
  const result = await deleteCamp(getAuth(req), campId);
  sendSuccess(res, result, { message: "Blood camp announcement removed" });
}

// PATCH /api/v1/admin/blood-camps/:id/status — admin moderation status only.
export async function updateAdminCampStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const campId = campIdSchema.parse(req.params.id);
  const input = adminUpdateCampStatusSchema.parse(req.body);
  const updated = await updateCampStatusByAdmin(getAuth(req), campId, input);
  sendSuccess(res, updated, { message: "Blood camp status updated" });
}
