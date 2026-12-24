import { rateLimit } from "express-rate-limit";

import { sendFailure } from "../lib/http/response.js";

// What: builds an in-memory per-IP rate limiter with the standard failure shape.
// Why: public endpoints need abuse protection without extra packages.
// How: caps requests inside a time window and returns the shared 429 envelope.
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  message: string;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.maxRequests,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      sendFailure(res, 429, "RATE_LIMITED", options.message);
    },
  });
}

// What: shared limiter for public contact/review forms.
// Why: keeps the existing submission limits and message in one place.
// How: converts the usual minute-based window to milliseconds.
export function createPublicFormLimiter(options: {
  windowMinutes: number;
  maxRequests: number;
}) {
  return createRateLimiter({
    windowMs: options.windowMinutes * 60 * 1000,
    maxRequests: options.maxRequests,
    message: "Too many submissions. Please wait a few minutes and try again.",
  });
}
