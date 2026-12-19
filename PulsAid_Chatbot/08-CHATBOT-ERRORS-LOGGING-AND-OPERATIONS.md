# 08 — Errors, Logging & Operations

| Condition | Backend | UI |
|---|---|---|
| Invalid input | 400 | Keep draft; show concise message |
| Rate limit | 429 | Show wait message; do not auto-loop retry |
| Provider timeout | 504 | Preserve user message; allow manual retry |
| Provider unavailable/disabled | 503 | Show temporary unavailable state |
| Storage unavailable | Continue in memory | Chat remains usable |
| Clipboard unavailable | No backend action | Show small feedback or safely no-op |

## Logging
Use existing Pino logger. Log request ID, route, status, duration and safe provider error category only. Never log message text, history, answer, prompt, credentials, cookies or personal health details.

## Operations
- `CHATBOT_ENABLED` can disable the feature without affecting the rest of PulseAid.
- Keep provider timeout, input/output limits and rate limits bounded.
- Rotate provider credentials through deployment secrets.
- No Redis, queue, circuit breaker or chatbot-specific monitoring stack in the first release.
