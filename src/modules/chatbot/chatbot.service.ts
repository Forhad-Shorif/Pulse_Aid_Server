import { randomUUID } from "node:crypto";

import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors/app-error.js";
import {
  buildChatSystemPrompt,
  emergencyReply,
  isEmergencyMessage,
} from "./chatbot.prompt.js";
import { findQuickReply } from "./chatbot.quick-replies.js";
import {
  ChatProviderTimeoutError,
  generateChatReply,
} from "./chatbot.provider.js";
import type { ChatMessageInput } from "./chatbot.schema.js";

export type ChatReplyResult = {
  message: { role: "assistant"; content: string };
  requestId: string;
};

// All provider settings must be present before any public question is handled;
// missing config is reported as a controlled 503 instead of a crash.
function isChatbotConfigured(): boolean {
  return (
    env.CHATBOT_ENABLED &&
    env.CHATBOT_PROVIDER === "google" &&
    Boolean(env.CHATBOT_API_KEY) &&
    Boolean(env.CHATBOT_MODEL)
  );
}

// Safe operational log: request id, outcome category and duration only, never
// user text, health details or provider bodies.
function logChatEvent(
  requestId: string,
  status: "ok" | "quick" | "timeout" | "unavailable" | "emergency",
  startedAt: number,
): void {
  console.info(
    JSON.stringify({
      scope: "chatbot",
      requestId,
      status,
      durationMs: Date.now() - startedAt,
    }),
  );
}

// Orchestrates one protected turn: config guard, emergency safety shortcut,
// provider call, then normalized response or safe AppError.
export async function createChatReply(
  input: ChatMessageInput,
): Promise<ChatReplyResult> {
  const requestId = randomUUID();
  const startedAt = Date.now();

  if (!isChatbotConfigured()) {
    logChatEvent(requestId, "unavailable", startedAt);
    throw new AppError(
      503,
      "CHATBOT_UNAVAILABLE",
      "The assistant is temporarily unavailable. Please try again shortly.",
    );
  }

  if (isEmergencyMessage(input.message)) {
    logChatEvent(requestId, "emergency", startedAt);
    return {
      message: { role: "assistant", content: emergencyReply(input.locale) },
      requestId,
    };
  }

  // Quick-topic chips and keyword searches get the same fixed answer every
  // time, without waiting on the AI provider.
  const quickReply = findQuickReply(input.message, input.locale);
  if (quickReply) {
    logChatEvent(requestId, "quick", startedAt);
    return {
      message: { role: "assistant", content: quickReply.content },
      requestId,
    };
  }

  try {
    const content = await generateChatReply({
      message: input.message,
      systemInstruction: buildChatSystemPrompt(input.locale),
      history: input.history,
    });
    logChatEvent(requestId, "ok", startedAt);
    return { message: { role: "assistant", content }, requestId };
  } catch (error) {
    if (error instanceof ChatProviderTimeoutError) {
      logChatEvent(requestId, "timeout", startedAt);
      throw new AppError(
        504,
        "CHATBOT_TIMEOUT",
        "The assistant took too long to respond. Please try again.",
      );
    }
    logChatEvent(requestId, "unavailable", startedAt);
    throw new AppError(
      503,
      "CHATBOT_UNAVAILABLE",
      "The assistant is temporarily unavailable. Please try again shortly.",
    );
  }
}
