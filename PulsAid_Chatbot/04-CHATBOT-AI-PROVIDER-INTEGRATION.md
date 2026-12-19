# 04 — AI Provider Integration

## Provider selection
Stitch does not specify an AI provider. Do not choose or install an SDK until the project owner approves a provider after reviewing current pricing, privacy, data retention and availability.

## Minimal integration
Use one small provider adapter so the service receives a normalized assistant text response. Do not build a multi-provider router, plugin system or provider registry for a single-provider release.

- API key and model config stay in backend environment variables.
- Set server-side input/output limits and request timeout.
- Do not accept provider/model/prompt/URL/token settings from the browser.
- No streaming or automatic repeated retries.
- Provider failure returns a safe generic error; PulseAid core API remains available.

## Environment keys

```dotenv
CHATBOT_ENABLED=
CHATBOT_PROVIDER=
CHATBOT_API_KEY=
CHATBOT_MODEL=
CHATBOT_TIMEOUT_MS=
CHATBOT_MAX_OUTPUT_TOKENS=
CHATBOT_MAX_INPUT_CHARS=
CHATBOT_RATE_LIMIT_WINDOW_MS=
CHATBOT_RATE_LIMIT_MAX=
```

Add provider-specific optional keys only after provider approval. `.env.example` contains keys only, no values. If disabled or unconfigured, endpoint returns controlled `503`; server startup must not depend on AI credentials.
