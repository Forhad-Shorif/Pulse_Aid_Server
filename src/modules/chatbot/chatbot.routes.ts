import { Router } from "express";

import { env } from "../../config/env.js";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import { chatMessageController } from "./chatbot.controller.js";

export const chatRoutes = Router();

// Public chatbot stays open to guests but limited per IP from server config.
const chatLimiter = createRateLimiter({
  windowMs: env.CHATBOT_RATE_LIMIT_WINDOW_MS,
  maxRequests: env.CHATBOT_RATE_LIMIT_MAX,
  message: "Too many assistant requests. Please wait a moment and try again.",
});

chatRoutes.post("/messages", chatLimiter, chatMessageController);
