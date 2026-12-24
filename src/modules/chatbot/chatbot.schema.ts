import { z } from "zod";

import { env } from "../../config/env.js";

// Browser history is capped exactly like the frontend so a public caller cannot
// send an unbounded transcript to the provider.
const chatHistoryItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z
    .string()
    .trim()
    .min(1, "History message cannot be empty.")
    .max(2000, "Each history message must be 2000 characters or fewer."),
});

// Validates one public chatbot turn; extra fields are stripped by Zod.
export const chatMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Please enter a question.")
    .max(
      env.CHATBOT_MAX_INPUT_CHARS,
      `Message must be ${env.CHATBOT_MAX_INPUT_CHARS} characters or fewer.`,
    ),
  locale: z.enum(["en", "bn"]).default("en"),
  history: z
    .array(chatHistoryItemSchema)
    .max(12, "Conversation history is too long.")
    .default([]),
});

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;
