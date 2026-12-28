import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  closeThread,
  createAdminVolunteerThread,
  createThread,
  deleteMessage,
  deleteThread,
  getThread,
  listAdminThreads,
  listThreadMessages,
  listThreads,
  sendMessage,
} from "./messages.service.js";
import {
  createAdminVolunteerThreadSchema,
  createThreadSchema,
  listThreadsQuerySchema,
  messageIdSchema,
  sendMessageSchema,
  threadIdSchema,
} from "./messages.validation.js";

// GET /api/v1/messages/threads — participant-scoped inbox.
export async function listThreadsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listThreadsQuerySchema.parse(req.query);
  const { items, meta } = await listThreads(getAuth(req), query);
  sendSuccess(res, items, { message: "Message threads loaded", meta });
}

// GET /api/v1/messages/threads/:id — participant-only thread detail.
export async function getThreadController(
  req: Request,
  res: Response,
): Promise<void> {
  const threadId = threadIdSchema.parse(req.params.id);
  const thread = await getThread(getAuth(req), threadId);
  sendSuccess(res, thread, { message: "Message thread loaded" });
}

// GET /api/v1/messages/threads/:id/messages — participant-only history.
export async function listThreadMessagesController(
  req: Request,
  res: Response,
): Promise<void> {
  const threadId = threadIdSchema.parse(req.params.id);
  const query = listThreadsQuerySchema.parse(req.query);
  const { items, meta } = await listThreadMessages(
    getAuth(req),
    threadId,
    query,
  );
  sendSuccess(res, items, { message: "Thread messages loaded", meta });
}

// POST /api/v1/messages/threads — routed conversation creation.
export async function createThreadController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createThreadSchema.parse(req.body);
  const thread = await createThread(getAuth(req), input);
  sendSuccess(res, thread, {
    status: 201,
    message: "Message sent",
  });
}

// POST /api/v1/messages/threads/:id/messages — participant reply.
export async function sendMessageController(
  req: Request,
  res: Response,
): Promise<void> {
  const threadId = threadIdSchema.parse(req.params.id);
  const input = sendMessageSchema.parse(req.body);
  const message = await sendMessage(getAuth(req), threadId, input);
  sendSuccess(res, message, {
    status: 201,
    message: "Reply sent",
  });
}

// PATCH /api/v1/messages/threads/:id/close — volunteer/admin review action.
export async function closeThreadController(
  req: Request,
  res: Response,
): Promise<void> {
  const threadId = threadIdSchema.parse(req.params.id);
  const thread = await closeThread(getAuth(req), threadId);
  sendSuccess(res, thread, { message: "Thread marked as reviewed" });
}

// DELETE /api/v1/messages/threads/:id/messages/:messageId — sender-only delete.
export async function deleteMessageController(
  req: Request,
  res: Response,
): Promise<void> {
  const threadId = threadIdSchema.parse(req.params.id);
  const messageId = messageIdSchema.parse(req.params.messageId);
  const result = await deleteMessage(getAuth(req), threadId, messageId);
  sendSuccess(res, result, { message: "Message deleted" });
}

// DELETE /api/v1/messages/threads/:id — participant deletes whole conversation.
export async function deleteThreadController(
  req: Request,
  res: Response,
): Promise<void> {
  const threadId = threadIdSchema.parse(req.params.id);
  const result = await deleteThread(getAuth(req), threadId);
  sendSuccess(res, result, { message: "Conversation deleted" });
}

// POST /api/v1/admin/messages/threads — admin starts a volunteer conversation.
export async function createAdminVolunteerThreadController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createAdminVolunteerThreadSchema.parse(req.body);
  const thread = await createAdminVolunteerThread(getAuth(req), input);
  sendSuccess(res, thread, {
    status: 201,
    message: "Message sent",
  });
}

// GET /api/v1/admin/messages — admin-directed inbox threads only.
export async function listAdminThreadsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listThreadsQuerySchema.parse(req.query);
  const { items, meta } = await listAdminThreads(getAuth(req), query);
  sendSuccess(res, items, { message: "Admin message threads loaded", meta });
}
