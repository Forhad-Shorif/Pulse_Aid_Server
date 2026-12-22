import { z } from "zod";

import { CONTACT_MESSAGE_STATUSES } from "../../db/collections.js";
import {
  objectIdSchema,
  optionalQueryEnum,
  paginationQueryFields,
} from "../../lib/validation/common.js";

// Email shape matches the frontend contact form so server and UI agree.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// What: validates public contact submissions.
// Why: public writes are unauthenticated, so every field is bounded server-side.
// How: trims inputs and enforces the same minimum lengths and limits as the UI.
export const createContactMessageSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter your full name.")
    .max(120, "Keep your name within 120 characters."),
  email: z
    .string()
    .trim()
    .max(254, "Keep your email within 254 characters.")
    .regex(EMAIL_PATTERN, "Please enter a valid email address."),
  message: z
    .string()
    .trim()
    .min(10, "Please describe your message in at least 10 characters.")
    .max(2000, "Keep your message within 2000 characters."),
});

// Review desk query: pagination plus optional moderation status filter.
export const listContactMessagesQuerySchema = z.object({
  ...paginationQueryFields(20),
  status: optionalQueryEnum(CONTACT_MESSAGE_STATUSES),
});

// Mark-reviewed body keeps the transition explicit for the UI/API caller.
export const reviewContactMessageSchema = z.object({
  status: z.literal("reviewed"),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const contactMessageIdSchema = objectIdSchema(
  "Invalid contact message id",
);

export type CreateContactMessageInput = z.infer<
  typeof createContactMessageSchema
>;
export type ListContactMessagesQuery = z.infer<
  typeof listContactMessagesQuerySchema
>;
export type ReviewContactMessageInput = z.infer<
  typeof reviewContactMessageSchema
>;
