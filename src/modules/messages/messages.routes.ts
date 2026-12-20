import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import {
  closeThreadController,
  createThreadController,
  getThreadController,
  listThreadMessagesController,
  listThreadsController,
  sendMessageController,
} from "./messages.controller.js";

export const messageRoutes = Router();

// Every route requires an active signed-in user; participant membership is
// checked again in the service for each thread.
messageRoutes.get(
  "/threads",
  authenticate,
  requireRole(),
  listThreadsController,
);
messageRoutes.post(
  "/threads",
  authenticate,
  requireRole(),
  createThreadController,
);
messageRoutes.get(
  "/threads/:id",
  authenticate,
  requireRole(),
  getThreadController,
);
messageRoutes.get(
  "/threads/:id/messages",
  authenticate,
  requireRole(),
  listThreadMessagesController,
);
messageRoutes.post(
  "/threads/:id/messages",
  authenticate,
  requireRole(),
  sendMessageController,
);
messageRoutes.patch(
  "/threads/:id/close",
  authenticate,
  requireRole("volunteers", "admin"),
  closeThreadController,
);
