import { Router } from "express";

import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { createPublicFormLimiter } from "../../middleware/rate-limit.js";
import {
  createContactMessageController,
  deleteContactMessageController,
  listContactMessagesController,
  reviewContactMessageController,
} from "./contact-messages.controller.js";

export const contactMessageRoutes = Router();

// Public contact form stays open to guests but limited per IP.
const contactLimiter = createPublicFormLimiter({
  windowMinutes: 10,
  maxRequests: 5,
});

contactMessageRoutes.post("/", contactLimiter, createContactMessageController);

// The review desk is volunteer/admin only; no donor access to public inquiries.
contactMessageRoutes.get(
  "/",
  authenticate,
  requireRole("volunteers", "admin"),
  listContactMessagesController,
);
contactMessageRoutes.patch(
  "/:id/review",
  authenticate,
  requireRole("volunteers", "admin"),
  reviewContactMessageController,
);
contactMessageRoutes.delete(
  "/:id",
  authenticate,
  requireRole("volunteers", "admin"),
  deleteContactMessageController,
);
