import { z } from "zod";

import {
  objectIdSchema,
  paginationQueryFields,
} from "../../lib/validation/common.js";

// Supported routing policies; the backend maps them to real participant ids.
export const RECIPIENT_POLICIES = ["volunteer_desk", "admin"] as const;

// New conversation: donor -> Volunteer Desk, volunteer -> Admin.
export const createThreadSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(3, "Enter a subject")
    .max(140, "Keep the subject within 140 characters"),
  message: z
    .string()
    .trim()
    .min(1, "Write a message")
    .max(2000, "Keep the message within 2000 characters"),
  recipientPolicy: z.enum(RECIPIENT_POLICIES),
});

// Admin-started direct conversation with one active volunteer.
export const createAdminVolunteerThreadSchema = z.object({
  volunteerId: objectIdSchema("Invalid volunteer id"),
  subject: z
    .string()
    .trim()
    .min(3, "Enter a subject")
    .max(140, "Keep the subject within 140 characters"),
  message: z
    .string()
    .trim()
    .min(1, "Write a message")
    .max(2000, "Keep the message within 2000 characters"),
});

// Reply body matches the documented `messages` contract.
export const sendMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Write a reply")
    .max(2000, "Keep the reply within 2000 characters"),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const threadIdSchema = objectIdSchema("Invalid thread id");

export const messageIdSchema = objectIdSchema("Invalid message id");

// Thread list and message-history pagination.
export const listThreadsQuerySchema = z.object(paginationQueryFields(20));

export type CreateThreadInput = z.infer<typeof createThreadSchema>;
export type CreateAdminVolunteerThreadInput = z.infer<
  typeof createAdminVolunteerThreadSchema
>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type ListThreadsQuery = z.infer<typeof listThreadsQuerySchema>;
