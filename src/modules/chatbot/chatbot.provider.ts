import { GoogleGenAI } from "@google/genai";

import { env } from "../../config/env.js";
import type { ChatMessageInput } from "./chatbot.schema.js";

export type ChatHistoryItem = ChatMessageInput["history"][number];

// Stable internal errors so the service can map provider failures to 503/504
// without exposing SDK messages to the browser.
export class ChatProviderTimeoutError extends Error {
  constructor() {
    super("Chat provider timeout");
    this.name = "ChatProviderTimeoutError";
  }
}

export class ChatProviderUnavailableError extends Error {
  constructor() {
    super("Chat provider unavailable");
    this.name = "ChatProviderUnavailableError";
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = "";

// Reuses one SDK client per process for faster provider calls; recreates it
// only if the configured key changes.
function getProviderClient(apiKey: string): GoogleGenAI {
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      ...(env.CHATBOT_API_BASE_URL
        ? { httpOptions: { baseUrl: env.CHATBOT_API_BASE_URL } }
        : {}),
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

// Provider timeouts surface under a few SDK-specific names, so match both the
// error name and the message rather than relying on one class.
function isTimeoutFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (/timeout|aborted|continuationinterrupted/i.test(error.name)) return true;
  return /timed out|timeout|aborted/i.test(error.message);
}

// Converts the browser history plus current question into the provider's
// interaction steps so the model sees only text, never tools or metadata.
function buildInteractionInput(
  history: ChatHistoryItem[],
  message: string,
) {
  const steps = history.map((item) =>
    item.role === "user"
      ? {
          type: "user_input" as const,
          content: [{ type: "text" as const, text: item.content }],
        }
      : {
          type: "model_output" as const,
          content: [{ type: "text" as const, text: item.content }],
        },
  );
  steps.push({
    type: "user_input" as const,
    content: [{ type: "text" as const, text: message }],
  });
  return steps;
}

// Calls the approved Gemini provider once with bounded input/output, no
// storage, no automatic retries and a hard server-side timeout.
export async function generateChatReply(input: {
  message: string;
  systemInstruction: string;
  history: ChatHistoryItem[];
}): Promise<string> {
  const apiKey = env.CHATBOT_API_KEY;
  const model = env.CHATBOT_MODEL;
  if (!apiKey || !model || env.CHATBOT_PROVIDER !== "google") {
    throw new ChatProviderUnavailableError();
  }

  try {
    const response = await getProviderClient(apiKey).interactions.create(
      {
        model,
        store: false,
        system_instruction: input.systemInstruction,
        input: buildInteractionInput(input.history, input.message),
        generation_config: {
          max_output_tokens: env.CHATBOT_MAX_OUTPUT_TOKENS,
        },
      },
      {
        timeout_ms: env.CHATBOT_TIMEOUT_MS,
        retries: { strategy: "none" },
      },
    );

    const text = response.output_text?.trim();
    if (!text) throw new ChatProviderUnavailableError();
    return text;
  } catch (error) {
    if (error instanceof ChatProviderUnavailableError) throw error;
    if (isTimeoutFailure(error)) throw new ChatProviderTimeoutError();
    throw new ChatProviderUnavailableError();
  }
}
