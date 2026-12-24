import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

import { AppError } from "../lib/errors/app-error.js";
import { sendFailure } from "../lib/http/response.js";

// Unknown routes answer with the same JSON envelope instead of Express HTML.
export function notFoundHandler(req: Request, res: Response): void {
  sendFailure(
    res,
    404,
    "NOT_FOUND",
    `Route not found: ${req.method} ${req.originalUrl}`,
  );
}

// Central error handler: expected AppErrors keep their status/code, Zod failures
// become a readable 400, and anything else is logged and reported as a generic 500.
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof AppError) {
    sendFailure(res, error.status, error.code, error.message, error.details);
    return;
  }

  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      field: issue.path.join(".") || "body",
      message: issue.message,
    }));
    sendFailure(
      res,
      400,
      "VALIDATION_ERROR",
      "Please check the highlighted fields and try again.",
      details,
    );
    return;
  }

  // Body-parser rejects oversized uploads before the controller runs.
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: string }).type === "entity.too.large"
  ) {
    sendFailure(
      res,
      413,
      "PAYLOAD_TOO_LARGE",
      "Request payload is too large. Please reduce the content and try again.",
    );
    return;
  }

  console.error(error);
  sendFailure(
    res,
    500,
    "INTERNAL_SERVER_ERROR",
    "Something went wrong on the server. Please try again.",
  );
}
