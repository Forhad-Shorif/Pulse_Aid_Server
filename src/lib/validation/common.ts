import { z } from "zod";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// Empty query params (`?page=`, `?status=`) behave like omitted values so
// schema defaults and optional fields keep working from every client.
export function emptyToUndefined(value: unknown): unknown {
  return value === "" || value === undefined || value === null ? undefined : value;
}

// MongoDB ObjectIds arrive as 24-char hex strings; anything else is invalid.
export function objectIdSchema(message: string) {
  return z.string().regex(/^[0-9a-fA-F]{24}$/, message);
}

// Shared page/limit query fields; each module picks its own default page size.
export function paginationQueryFields(defaultLimit = 20) {
  return {
    page: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).default(defaultLimit),
    ),
  };
}

// Optional trimmed text filter bounded to a maximum length.
export function optionalQueryText(max: number) {
  return z.preprocess(
    emptyToUndefined,
    z.string().trim().max(max).optional(),
  );
}

// Optional enum filter where blank query values mean "no filter".
export function optionalQueryEnum<T extends readonly [string, ...string[]]>(
  values: T,
) {
  return z.preprocess(emptyToUndefined, z.enum(values).optional());
}

// Accepts boolean query strings like `?flag=true`, `1`, `false` or `0`.
export function optionalQueryBoolean() {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    if (value === true || value === "true" || value === "1") return true;
    if (value === false || value === "false" || value === "0") return false;
    return value;
  }, z.boolean().optional());
}

// Status filters accept the dashboard spelling (`in_progress`) while the
// database stores `inprogress`.
export function underscoreStatusQuery<T extends readonly [string, ...string[]]>(
  values: T,
) {
  return z.preprocess((value) => {
    const cleaned = emptyToUndefined(value);
    return typeof cleaned === "string" ? cleaned.replace(/_/g, "") : cleaned;
  }, z.enum(values).optional());
}

// Shared body fields for YYYY-MM-DD dates and HH:mm times.
export function dateStringSchema(message: string) {
  return z.string().trim().regex(DATE_PATTERN, message);
}

export function timeStringSchema(message: string) {
  return z.string().trim().regex(TIME_PATTERN, message);
}
