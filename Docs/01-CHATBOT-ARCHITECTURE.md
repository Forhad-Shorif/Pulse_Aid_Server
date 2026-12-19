# 01 — Chatbot Architecture

## Purpose and UI scope
PulseAid public site-এ Stitch অনুযায়ী floating chatbot drawer ও opened chat view থাকবে। Stitch-এর layout, content hierarchy ও interaction অপরিবর্তিত থাকবে; frontend styling shadcn/ui + Tailwind দিয়ে হবে।

Supported topics: eligibility, preparation, donation process, aftercare, 90-day gap এবং blood compatibility। English ও বাংলা response support থাকবে। Chatbot medical diagnosis, personal clearance বা emergency service নয়।

## Minimal architecture

```text
Stitch UI (Next.js)
  → TanStack Query mutation
  → Express POST /api/v1/chatbot/messages
  → rate limit + Zod validation
  → chatbot service + safety rules
  → approved AI provider
  → normalized response
```

- Frontend: display, local session history, message draft, open/close, copy and clear action।
- Backend: validate, apply safety rules, call provider and return safe response।
- Provider key and prompt stay server-side।
- No chatbot MongoDB collection; session history stays in browser `sessionStorage`.

## Not included
No voice, file/image upload, streaming, WebSocket, live-agent handoff, long-term memory, server transcript history, chatbot admin page or content editor.

## Safety boundary
General educational information only. No diagnosis, prescription or guarantee of donor eligibility. Emergency symptoms require immediate local emergency/hospital/qualified clinician referral.
