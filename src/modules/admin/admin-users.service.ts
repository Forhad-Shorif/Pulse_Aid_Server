import { ObjectId, type Filter } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  isAccountStatus,
  isUserRole,
  userProfiles,
  type AccountStatus,
  type UserProfile,
  type UserRole,
} from "../../db/collections.js";
import { recordAuditLog } from "../../lib/audit/audit-log.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  AdminListUsersQuery,
  UpdateUserRoleInput,
  UpdateUserStatusInput,
} from "./admin.validation.js";

// Safe admin user row: identity comes from Better Auth's `user` collection,
// application profile fields come from `User_Profile` without auth secrets.
export type AdminUserResponse = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  bloodGroup: string;
  district: string;
  upazila: string;
  role: UserRole;
  status: AccountStatus;
};

type AuthUserDocument = {
  _id: ObjectId;
  name?: unknown;
  email?: unknown;
  image?: unknown;
  role?: unknown;
  status?: unknown;
  bloodGroup?: unknown;
  district?: unknown;
  upazila?: unknown;
  createdAt?: unknown;
};

// Better Auth owns the `user` collection; we only read/update safe fields for
// admin user management and never touch password/account/session documents.
function authUsers() {
  return getDb().collection<AuthUserDocument>("user");
}

// Reads a string field safely from a raw auth document.
function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

// Escapes search text before using it inside a regular expression.
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Shared 404 so missing user ids answer consistently.
function userNotFound(): AppError {
  return new AppError(404, "USER_NOT_FOUND", "This user account was not found.");
}

// Maps a raw user plus optional profile row into the safe admin DTO.
function toAdminUserResponse(
  doc: AuthUserDocument,
  profile?: UserProfile,
): AdminUserResponse {
  return {
    id: doc._id.toHexString(),
    name: stringField(doc.name),
    email: stringField(doc.email),
    image:
      typeof doc.image === "string" && doc.image ? doc.image : null,
    bloodGroup: profile?.bloodGroup || stringField(doc.bloodGroup),
    district: profile?.district || stringField(doc.district),
    upazila: profile?.upazila || stringField(doc.upazila),
    // Unknown stored values fail closed to the lowest role / blocked account.
    role: isUserRole(doc.role) ? doc.role : "donors",
    status: isAccountStatus(doc.status) ? doc.status : "blocked",
  };
}

// Loads profile rows for one page of users in a single query.
async function loadProfiles(userIds: string[]): Promise<Map<string, UserProfile>> {
  if (userIds.length === 0) return new Map();
  const docs = await userProfiles()
    .find({ userId: { $in: userIds } })
    .toArray();
  return new Map(docs.map((profile) => [profile.userId, profile]));
}

// Counts active admins for last-admin lockout protection.
async function countActiveAdmins(): Promise<number> {
  return authUsers().countDocuments({ role: "admin", status: "active" });
}

// Paginated user list using only allow-listed status/role/search filters.
export async function listAdminUsers(
  query: AdminListUsersQuery,
): Promise<{ items: AdminUserResponse[]; meta: ApiMeta }> {
  const filter: Filter<AuthUserDocument> = {};
  if (query.status) filter.status = query.status;
  if (query.role) filter.role = query.role;
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const [docs, total] = await Promise.all([
    authUsers()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    authUsers().countDocuments(filter),
  ]);

  const profiles = await loadProfiles(docs.map((doc) => doc._id.toHexString()));
  return {
    items: docs.map((doc) =>
      toAdminUserResponse(doc, profiles.get(doc._id.toHexString())),
    ),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Blocks or unblocks a user. Self-block and last-active-admin block are denied;
// each real change is appended to auditLogs.
export async function updateUserStatus(
  context: AuthContext,
  userId: string,
  input: UpdateUserStatusInput,
): Promise<AdminUserResponse> {
  const target = await authUsers().findOne({ _id: new ObjectId(userId) });
  if (!target) throw userNotFound();

  const targetId = target._id.toHexString();
  const currentStatus: AccountStatus = isAccountStatus(target.status)
    ? target.status
    : "blocked";
  const currentRole: UserRole = isUserRole(target.role) ? target.role : "donors";

  if (input.status === "blocked") {
    if (targetId === context.userId) {
      throw new AppError(
        403,
        "SELF_BLOCK_FORBIDDEN",
        "You cannot block your own admin account.",
      );
    }
    if (currentRole === "admin" && currentStatus === "active") {
      const activeAdmins = await countActiveAdmins();
      if (activeAdmins <= 1) {
        throw new AppError(
          403,
          "LAST_ADMIN_PROTECTED",
          "At least one active admin account must remain.",
        );
      }
    }
  }

  if (currentStatus === input.status) {
    const profile = await userProfiles().findOne({ userId: targetId });
    return toAdminUserResponse(target, profile ?? undefined);
  }

  const updated = await authUsers().findOneAndUpdate(
    { _id: target._id },
    { $set: { status: input.status, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw userNotFound();

  await recordAuditLog({
    actorUserId: context.userId,
    action: "user.status.update",
    targetType: "user",
    targetId,
    metadata: { fromStatus: currentStatus, toStatus: input.status },
  });

  const profile = await userProfiles().findOne({ userId: targetId });
  return toAdminUserResponse(updated, profile ?? undefined);
}

// Changes a user's backend role with self-demotion and last-admin guards.
// Downstream protected requests re-read role/status from the user document.
export async function updateUserRole(
  context: AuthContext,
  userId: string,
  input: UpdateUserRoleInput,
): Promise<AdminUserResponse> {
  const target = await authUsers().findOne({ _id: new ObjectId(userId) });
  if (!target) throw userNotFound();

  const targetId = target._id.toHexString();
  const currentStatus: AccountStatus = isAccountStatus(target.status)
    ? target.status
    : "blocked";
  const currentRole: UserRole = isUserRole(target.role) ? target.role : "donors";

  if (targetId === context.userId && input.role !== "admin") {
    throw new AppError(
      403,
      "SELF_DEMOTION_FORBIDDEN",
      "You cannot remove your own admin role.",
    );
  }
  if (
    currentRole === "admin" &&
    currentStatus === "active" &&
    input.role !== "admin"
  ) {
    const activeAdmins = await countActiveAdmins();
    if (activeAdmins <= 1) {
      throw new AppError(
        403,
        "LAST_ADMIN_PROTECTED",
        "At least one active admin account must remain.",
      );
    }
  }

  if (currentRole === input.role) {
    const profile = await userProfiles().findOne({ userId: targetId });
    return toAdminUserResponse(target, profile ?? undefined);
  }

  const updated = await authUsers().findOneAndUpdate(
    { _id: target._id },
    { $set: { role: input.role, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw userNotFound();

  await recordAuditLog({
    actorUserId: context.userId,
    action: "user.role.update",
    targetType: "user",
    targetId,
    metadata: { fromRole: currentRole, toRole: input.role },
  });

  const profile = await userProfiles().findOne({ userId: targetId });
  return toAdminUserResponse(updated, profile ?? undefined);
}
