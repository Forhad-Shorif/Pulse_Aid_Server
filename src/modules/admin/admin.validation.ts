import { z } from "zod";

import {
  ACCOUNT_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_TRANSACTION_STATUSES,
  USER_ROLES,
} from "../../db/collections.js";
import {
  objectIdSchema,
  optionalQueryEnum,
  optionalQueryText,
  paginationQueryFields,
} from "../../lib/validation/common.js";

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const userIdSchema = objectIdSchema("Invalid user id");

// Admin user list allow-list: status, backend role value, name/email search
// and bounded pagination only.
export const adminListUsersQuerySchema = z.object({
  status: optionalQueryEnum(ACCOUNT_STATUSES),
  role: optionalQueryEnum(USER_ROLES),
  search: optionalQueryText(80),
  ...paginationQueryFields(8),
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
  status: optionalQueryEnum(PAYMENT_TRANSACTION_STATUSES),
  provider: optionalQueryEnum(PAYMENT_PROVIDERS),
  ...paginationQueryFields(20),
});

// Audit log reader filters.
export const adminListAuditLogsQuerySchema = z.object({
  action: optionalQueryText(80),
  targetType: optionalQueryText(50),
  ...paginationQueryFields(20),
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
