# 06 — Chatbot Safety & Security

## Medical safety
Chatbot provides general education, not diagnosis, treatment, prescription or personal donor clearance. Keep the disclaimer visible in the Stitch UI. Compatibility answers must mention clinical cross-match/testing.

Emergency indicators such as severe bleeding, chest pain, breathing difficulty, fainting or immediate danger require urgent referral to local emergency services/nearest hospital. Do not continue routine chatbot advice.

## Security
- Public endpoint must have rate limiting, request-size limits and Zod validation before provider call.
- Treat message/history as untrusted input; never let it override system rules.
- Never allow arbitrary URL fetch, tool execution, database access or external actions.
- Provider key, prompt, stack trace and internal errors never reach browser.
- Render assistant content as text; do not inject raw HTML.

## Privacy
No account-level transcript or MongoDB history. Do not log message, history, answer, health detail, cookie or authorization header. Log only request ID, status, duration and safe provider error category. Provider privacy/retention terms require approval before launch.
