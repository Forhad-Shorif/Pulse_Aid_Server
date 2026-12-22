import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  createContactMessage,
  deleteContactMessage,
  listContactMessages,
  reviewContactMessage,
} from "./contact-messages.service.js";
import {
  contactMessageIdSchema,
  createContactMessageSchema,
  listContactMessagesQuerySchema,
  reviewContactMessageSchema,
} from "./contact-messages.validation.js";

// POST /api/v1/contact-messages — public home-page contact submission.
export async function createContactMessageController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createContactMessageSchema.parse(req.body);
  const created = await createContactMessage(input);
  sendSuccess(res, created, {
    status: 201,
    message: "Message received. Our coordinator will reply shortly.",
  });
}

// GET /api/v1/contact-messages — volunteer/admin public inquiry queue.
export async function listContactMessagesController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listContactMessagesQuerySchema.parse(req.query);
  const { items, meta } = await listContactMessages(getAuth(req), query);
  sendSuccess(res, items, { message: "Contact messages loaded", meta });
}

// PATCH /api/v1/contact-messages/:id/review — mark inquiry reviewed.
export async function reviewContactMessageController(
  req: Request,
  res: Response,
): Promise<void> {
  const contactMessageId = contactMessageIdSchema.parse(req.params.id);
  const input = reviewContactMessageSchema.parse(req.body ?? {});
  const updated = await reviewContactMessage(
    getAuth(req),
    contactMessageId,
    input,
  );
  sendSuccess(res, updated, { message: "Contact message marked reviewed" });
}

// DELETE /api/v1/contact-messages/:id — volunteer/admin soft delete.
export async function deleteContactMessageController(
  req: Request,
  res: Response,
): Promise<void> {
  const contactMessageId = contactMessageIdSchema.parse(req.params.id);
  const result = await deleteContactMessage(getAuth(req), contactMessageId);
  sendSuccess(res, result, { message: "Contact message removed" });
}
