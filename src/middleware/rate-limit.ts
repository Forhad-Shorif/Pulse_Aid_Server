import { rateLimit } from "express-rate-limit";

import { sendFailure } from "../lib/http/response.js";

// What: builds a small in-memory rate limiter for public write endpoints.
// Why: public contact/review forms need abuse protection without new packages.
// How: caps requests per IP window and answers with the standard failure shape.
export function createPublicFormLimiter(options: {
  windowMinutes: number;
  maxRequests: number;
}) {
  return rateLimit({
    windowMs: options.windowMinutes * 60 * 1000,
    limit: options.maxRequests,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      sendFailure(
        res,
        429,
        "RATE_LIMITED",
        "Too many submissions. Please wait a few minutes and try again.",
      );
    },
  });
}
