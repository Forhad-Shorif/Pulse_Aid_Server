# 03 — Chatbot API Route

## Endpoint

| Method | Path | Access |
|---|---|---|
| POST | `/api/v1/chatbot/messages` | Public, rate-limited |

Login is not required. Public access is still protected by the existing CORS policy, request-size limit, rate limiter and Zod validation.

## Request

```json
{
  "message": "রক্তদানের আগে কীভাবে প্রস্তুতি নেব?",
  "locale": "bn",
  "history": []
}
```

## Success data

```json
{
  "message": { "role": "assistant", "content": "..." },
  "requestId": "..."
}
```

Use the existing global response envelope; do not create a chatbot-specific envelope.

## Errors

| HTTP | Meaning | Client action |
|---:|---|---|
| 400 | Invalid input | Keep draft and show validation message |
| 413 | Payload too large | Reduce context |
| 429 | Rate limited | Show wait/retry message |
| 503 | Provider unavailable/disabled | Show temporary unavailable message |
| 504 | Provider timeout | Preserve user message and allow retry |

No endpoint for transcript CRUD, provider configuration or conversation listing.
