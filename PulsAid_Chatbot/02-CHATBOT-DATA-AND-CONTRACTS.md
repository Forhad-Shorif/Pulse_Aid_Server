# 02 — Chatbot Data & Contracts

## Persistence
No MongoDB collection. Store only the current browser session transcript in `sessionStorage` under `pulseaid_chat_history`. Clear action removes it. If storage is unavailable, keep the conversation in memory without crashing.

## Request DTO

```ts
{
  message: string;
  locale: "en" | "bn";
  history: Array<{ role: "user" | "assistant"; content: string }>;
}
```

Limits: trimmed message required; message max 2,000 characters; history max 12 entries; each history item max 2,000 characters. Server validates all client-supplied context and treats it as untrusted conversation text.

## Response DTO

```ts
{
  message: { role: "assistant"; content: string };
  requestId: string;
}
```

Wrap it in the existing backend response envelope. Never expose provider details, system prompt, credentials or internal reasoning.

## Validation
Use the project's existing Zod setup. Do not add a second validation library or a separate chatbot persistence model.
