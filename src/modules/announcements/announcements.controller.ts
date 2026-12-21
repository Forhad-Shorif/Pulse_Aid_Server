import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  createAnnouncement,
  deleteAnnouncement,
  listMyAnnouncements,
  listPublicAnnouncements,
  updateAnnouncement,
  updateAnnouncementStatusByAdmin,
} from "./announcements.service.js";
import {
  adminUpdateAnnouncementStatusSchema,
  announcementIdSchema,
  createAnnouncementSchema,
  listPublicAnnouncementsQuerySchema,
  updateAnnouncementSchema,
} from "./announcements.validation.js";

// GET /api/v1/announcements — public published donor feed.
export async function listPublicAnnouncementsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listPublicAnnouncementsQuerySchema.parse(req.query);
  const { items, meta } = await listPublicAnnouncements(query);
  sendSuccess(res, items, { message: "Announcements loaded", meta });
}

// GET /api/v1/announcements/mine — the volunteer's own notices.
export async function listMyAnnouncementsController(
  req: Request,
  res: Response,
): Promise<void> {
  const items = await listMyAnnouncements(getAuth(req));
  sendSuccess(res, items, { message: "Your announcements loaded" });
}

// POST /api/v1/announcements — active volunteer publishes a notice.
export async function createAnnouncementController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createAnnouncementSchema.parse(req.body);
  const created = await createAnnouncement(getAuth(req), input);
  sendSuccess(res, created, {
    status: 201,
    message: "Announcement published",
  });
}

// PATCH /api/v1/announcements/:id — owner-only notice edit.
export async function updateAnnouncementController(
  req: Request,
  res: Response,
): Promise<void> {
  const announcementId = announcementIdSchema.parse(req.params.id);
  const input = updateAnnouncementSchema.parse(req.body);
  const updated = await updateAnnouncement(
    getAuth(req),
    announcementId,
    input,
  );
  sendSuccess(res, updated, { message: "Announcement updated" });
}

// DELETE /api/v1/announcements/:id — owner-only archive.
export async function deleteAnnouncementController(
  req: Request,
  res: Response,
): Promise<void> {
  const announcementId = announcementIdSchema.parse(req.params.id);
  const result = await deleteAnnouncement(getAuth(req), announcementId);
  sendSuccess(res, result, { message: "Announcement archived" });
}

// PATCH /api/v1/admin/announcements/:id/status — admin moderation status only.
export async function updateAdminAnnouncementStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const announcementId = announcementIdSchema.parse(req.params.id);
  const input = adminUpdateAnnouncementStatusSchema.parse(req.body);
  const updated = await updateAnnouncementStatusByAdmin(
    getAuth(req),
    announcementId,
    input,
  );
  sendSuccess(res, updated, { message: "Announcement status updated" });
}
