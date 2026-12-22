import { z } from "zod";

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

// Reply body matches the documented `messages` contract.
export const sendMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Write a reply")
    .max(2000, "Keep the reply within 2000 characters"),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const threadIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid thread id");

export const messageIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid message id");

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).max(50).default(20),
);

// Thread list and message-history pagination.
export const listThreadsQuerySchema = z.object({
  page: pageParam,
  limit: limitParam,
});

export type CreateThreadInput = z.infer<typeof createThreadSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type ListThreadsQuery = z.infer<typeof listThreadsQuerySchema>;
