import type { Response } from "express";

export type ApiMeta = {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  averageRating?: number | null;
  nextCursor?: string | null;
};

type SuccessOptions = {
  status?: number;
  message?: string;
  meta?: ApiMeta;
};

// Sends the standard success envelope `{ success, message, data, meta }`
// so every endpoint speaks the same shape the frontend client unwraps.
export function sendSuccess<T>(
  res: Response,
  data: T,
  options: SuccessOptions = {},
): void {
  res.status(options.status ?? 200).json({
    success: true,
    message: options.message ?? "Request completed",
    data,
    meta: options.meta ?? null,
  });
}

// Sends the standard failure envelope. `message` is duplicated inside `error`
// because the frontend client reads `error.message` directly.
export function sendFailure(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  res.status(status).json({
    success: false,
    message,
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
    },
  });
}
