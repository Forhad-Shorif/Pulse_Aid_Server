import { z } from "zod";

import {
  ACCOUNT_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_TRANSACTION_STATUSES,
  USER_ROLES,
} from "../../db/collections.js";

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const userIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid user id");

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = (fallback: number) =>
  z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.coerce.number().int().min(1).max(50).default(fallback),
  );

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.enum(values).optional(),
  );

// Admin user list allow-list: status, backend role value, name/email search
// and bounded pagination only.
export const adminListUsersQuerySchema = z.object({
  status: optionalEnum(ACCOUNT_STATUSES),
  role: optionalEnum(USER_ROLES),
  search: optionalText(80),
  page: pageParam,
  limit: limitParam(8),
});

// Block/unblock status body.
export const updateUserStatusSchema = z.object({
  status: z.enum(ACCOUNT_STATUSES),
});

// Role assignment body uses the same backend role enum stored on auth users.
export const updateUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
});

// Safe payment operational list filters; no arbitrary field/sort input.
export const adminListPaymentsQuerySchema = z.object({
  status: optionalEnum(PAYMENT_TRANSACTION_STATUSES),
  provider: optionalEnum(PAYMENT_PROVIDERS),
  page: pageParam,
  limit: limitParam(20),
});

// Audit log reader filters.
export const adminListAuditLogsQuerySchema = z.object({
  action: optionalText(80),
  targetType: optionalText(50),
  page: pageParam,
  limit: limitParam(20),
});

export type AdminListUsersQuery = z.infer<typeof adminListUsersQuerySchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
export type AdminListPaymentsQuery = z.infer<
  typeof adminListPaymentsQuerySchema
>;
export type AdminListAuditLogsQuery = z.infer<
  typeof adminListAuditLogsQuerySchema
>;
