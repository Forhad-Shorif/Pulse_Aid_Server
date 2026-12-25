import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  getAdminUser,
  listAdminUsers,
  updateUserRole,
  updateUserStatus,
} from "./admin-users.service.js";
import {
  adminListUsersQuerySchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdSchema,
} from "./admin.validation.js";

// All admin user endpoints below are reached only through adminRoutes, which
// applies authenticate + requireRole("admin"). Services add lockout/audit guards.

// GET /api/v1/admin/users — paginated safe user directory with filters.
export async function listAdminUsersController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminListUsersQuerySchema.parse(req.query);
  const { items, meta } = await listAdminUsers(query);
  sendSuccess(res, items, { message: "Users loaded", meta });
}

// GET /api/v1/admin/users/:userId — read-only detail for admins only.
export async function getAdminUserController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = userIdSchema.parse(req.params.userId);
  const user = await getAdminUser(userId);
  sendSuccess(res, user, { message: "User details loaded" });
}

// PATCH /api/v1/admin/users/:userId/status — block/unblock with audit.
export async function updateUserStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = userIdSchema.parse(req.params.userId);
  const input = updateUserStatusSchema.parse(req.body);
  const updated = await updateUserStatus(getAuth(req), userId, input);
  sendSuccess(res, updated, { message: "User status updated" });
}

// PATCH /api/v1/admin/users/:userId/role — guarded role update with audit.
export async function updateUserRoleController(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = userIdSchema.parse(req.params.userId);
  const input = updateUserRoleSchema.parse(req.body);
  const updated = await updateUserRole(getAuth(req), userId, input);
  sendSuccess(res, updated, { message: "User role updated" });
}
