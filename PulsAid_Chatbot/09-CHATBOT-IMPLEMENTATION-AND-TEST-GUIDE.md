# 09 — Chatbot Implementation & Test Guide

## Prerequisites
Backend API envelope, Zod, global error handler and rate limiter are ready. Frontend design tokens, shadcn/ui setup and shared API client are ready. Provider and medical content have explicit approval.

## Implementation order
1. Add backend environment validation and feature flag.
2. Add request Zod schema and public rate-limited route.
3. Add one approved provider adapter and timeout/output limit.
4. Add the server-owned prompt and medical safety rules.
5. Connect controller/service to the existing API envelope.
6. Build the Stitch UI with shadcn/ui; keep state minimal and session history local.
7. Test bilingual flow, errors, safety, privacy and responsive layout.

## Required tests
- English and Bangla messages return normalized assistant text.
- Empty/oversized message and oversized history are rejected.
- Rate-limited requests do not call the provider.
- Disabled provider and timeout return safe 503/504 errors.
- Client cannot change provider, model or system prompt.
- Medical diagnosis/eligibility requests receive safe limits; emergency cues receive urgent referral.
- Logs contain no message, answer, prompt or secret.
- Chat opens/closes, sends, shows pending state, copies reply and clears session history.
- Storage failure does not crash the widget; mobile layout fits viewport.

## Done when
- Stitch drawer/opened-chat hierarchy and controls match; no new page or feature invented.
- shadcn/ui + Tailwind styling follows PulseAid tokens.
- Real approved AI provider is connected; no fake static production reply.
- Visible disclaimer and safety checks are verified.
- No transcript collection, global state store or unnecessary abstraction added.
