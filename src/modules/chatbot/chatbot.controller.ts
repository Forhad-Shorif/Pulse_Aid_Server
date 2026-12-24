import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { chatMessageSchema } from "./chatbot.schema.js";
import { createChatReply } from "./chatbot.service.js";

// POST /api/v1/chatbot/messages — public, rate-limited chatbot turn.
export async function chatMessageController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = chatMessageSchema.parse(req.body ?? {});
  const result = await createChatReply(input);
  sendSuccess(res, result, { message: "Assistant replied" });
}
