# 07 — Chatbot Service Flow & File Map

## Request flow

```text
Route → rate limit → Zod validation → controller
      → chatbot service → safety rules + system prompt
      → approved provider → normalized response
```

## Backend files

```text
src/modules/chatbot/
├── chatbot.routes.ts       # endpoint and middleware
├── chatbot.controller.ts  # HTTP input/output
├── chatbot.service.ts     # prompt, safety and provider orchestration
├── chatbot.schema.ts      # request validation
└── chatbot.provider.ts    # one approved provider adapter
```

Keep prompt constants in the service or a small `chatbot.prompt.ts` only if it improves readability. Do not split every small helper into its own file.

## Frontend files

```text
src/features/chatbot/
├── api.ts                 # send message request
├── types.ts               # message/request types
└── components/            # Stitch drawer and chat view
```

Use shared `components/ui` shadcn primitives. Do not create a chatbot-specific global store or custom hook unless actual reuse requires it.

## State ownership
- TanStack Query mutation: request pending/error/success.
- Local React state: open/close, draft and message list.
- `sessionStorage`: restore current session transcript.
- AlertDialog: clear confirmation.
Do not duplicate the same state in multiple places.
