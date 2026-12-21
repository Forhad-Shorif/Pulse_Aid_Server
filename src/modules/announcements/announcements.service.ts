import { ObjectId, type Filter } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  announcements,
  type Announcement,
  type AnnouncementAudience,
  type AnnouncementCategory,
  type AnnouncementPriority,
  type AnnouncementStatus,
} from "../../db/collections.js";
import { recordAuditLog } from "../../lib/audit/audit-log.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  AdminUpdateAnnouncementStatusInput,
  CreateAnnouncementInput,
  ListPublicAnnouncementsQuery,
  UpdateAnnouncementInput,
} from "./announcements.validation.js";

// Dashboard/public shape for one important notice.
export type AnnouncementResponse = {
  id: string;
  title: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  body: string;
  audience: AnnouncementAudience;
  status: AnnouncementStatus;
  publishAt: string;
  expiresAt: string | null;
  authorName: string;
  createdAt: string;
  updatedAt: string;
};

// Parses an optional ISO publish/expiry value; invalid values fail validation.
function parseOptionalDate(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose a valid date and time.");
  }
  return parsed;
}

// Maps a stored notice to the API DTO.
function toAnnouncementResponse(
  doc: Announcement,
  authorName: string,
): AnnouncementResponse {
  return {
    id: doc._id.toHexString(),
    title: doc.title,
    category: doc.category,
    priority: doc.priority,
    body: doc.body,
    audience: doc.audience,
    status: doc.status,
    publishAt: doc.publishAt.toISOString(),
    expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null,
    authorName,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Loads author display names for a batch of notices without exposing emails.
async function loadAuthorNames(userIds: string[]): Promise<Map<string, string>> {
  const objectIds = userIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (objectIds.length === 0) return new Map();

  const users = await getDb()
    .collection("user")
    .find(
      { _id: { $in: objectIds } },
      { projection: { _id: 1, name: 1 } },
    )
    .toArray();
  const byId = new Map<string, string>();
  for (const user of users) {
    const id =
      user._id instanceof ObjectId
        ? user._id.toHexString()
        : String(user._id);
    byId.set(id, typeof user.name === "string" ? user.name : "");
  }
  return byId;
}

// Loads one author name for a mutation response.
async function loadAuthorName(userId: string): Promise<string> {
  return (await loadAuthorNames([userId])).get(userId) ?? "";
}

// Shared 404 so missing and foreign notices answer identically.
function announcementNotFound(): AppError {
  return new AppError(
    404,
    "ANNOUNCEMENT_NOT_FOUND",
    "This announcement is no longer available.",
  );
}

// Public donor feed: published, not expired, and audience is all/donor.
export async function listPublicAnnouncements(
  query: ListPublicAnnouncementsQuery,
): Promise<{ items: AnnouncementResponse[]; meta: ApiMeta }> {
  const now = new Date();
  const filter: Filter<Announcement> = {
    status: "published",
    audience: { $in: ["all", "donor"] },
    publishAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  };

  const [docs, total] = await Promise.all([
    announcements()
      .find(filter)
      .sort({ publishAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    announcements().countDocuments(filter),
  ]);

  const authors = await loadAuthorNames([
    ...new Set(docs.map((doc) => doc.createdByUserId)),
  ]);
  return {
    items: docs.map((doc) =>
      toAnnouncementResponse(doc, authors.get(doc.createdByUserId) ?? ""),
    ),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Owner list: all own notices except archived ones, newest first.
export async function listMyAnnouncements(
  context: AuthContext,
): Promise<AnnouncementResponse[]> {
  const docs = await announcements()
    .find({ createdByUserId: context.userId, status: { $ne: "archived" } })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .toArray();
  return docs.map((doc) => toAnnouncementResponse(doc, context.name));
}

// Creates an owned notice; `createdByUserId` always comes from the session.
export async function createAnnouncement(
  context: AuthContext,
  input: CreateAnnouncementInput,
): Promise<AnnouncementResponse> {
  const now = new Date();
  const publishAt = parseOptionalDate(input.publishAt) ?? now;
  const expiresAt = parseOptionalDate(input.expiresAt ?? undefined);
  if (expiresAt && expiresAt <= publishAt) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Expiry time must be later than the publish time.",
    );
  }

  const doc: Announcement = {
    _id: new ObjectId(),
    createdByUserId: context.userId,
    title: input.title,
    category: input.category,
    priority: input.priority,
    body: input.body,
    audience: input.audience,
    status: input.status,
    publishAt,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  };
  await announcements().insertOne(doc);
  return toAnnouncementResponse(doc, context.name);
}

// Updates only the owner's notice; foreign ids answer 404.
export async function updateAnnouncement(
  context: AuthContext,
  announcementId: string,
  input: UpdateAnnouncementInput,
): Promise<AnnouncementResponse> {
  const existing = await announcements().findOne({
    _id: new ObjectId(announcementId),
    createdByUserId: context.userId,
  });
  if (!existing) throw announcementNotFound();

  const update: Partial<Announcement> = { updatedAt: new Date() };
  if (input.title !== undefined) update.title = input.title;
  if (input.category !== undefined) update.category = input.category;
  if (input.priority !== undefined) update.priority = input.priority;
  if (input.body !== undefined) update.body = input.body;
  if (input.audience !== undefined) update.audience = input.audience;
  if (input.status !== undefined) update.status = input.status;
  if (input.publishAt !== undefined) {
    update.publishAt = parseOptionalDate(input.publishAt) ?? existing.publishAt;
  }
  if (input.expiresAt !== undefined) {
    update.expiresAt = parseOptionalDate(input.expiresAt ?? undefined);
  }
  const nextPublishAt = update.publishAt ?? existing.publishAt;
  const nextExpiresAt =
    update.expiresAt === undefined ? existing.expiresAt : update.expiresAt;
  if (nextExpiresAt && nextExpiresAt <= nextPublishAt) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Expiry time must be later than the publish time.",
    );
  }

  const updated = await announcements().findOneAndUpdate(
    { _id: existing._id, createdByUserId: context.userId },
    { $set: update },
    { returnDocument: "after" },
  );
  if (!updated) throw announcementNotFound();
  return toAnnouncementResponse(updated, context.name);
}

// Archives the owner's notice so it disappears from the donor feed and the
// volunteer management list while keeping an audit-friendly record.
export async function deleteAnnouncement(
  context: AuthContext,
  announcementId: string,
): Promise<{ id: string; status: "archived" }> {
  const updated = await announcements().findOneAndUpdate(
    {
      _id: new ObjectId(announcementId),
      createdByUserId: context.userId,
      status: { $ne: "archived" },
    },
    { $set: { status: "archived", updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw announcementNotFound();
  return { id: announcementId, status: "archived" };
}

// Admin moderation changes only a notice's lifecycle status and records an
// audit entry; owner-only content edits stay on the volunteer routes.
export async function updateAnnouncementStatusByAdmin(
  context: AuthContext,
  announcementId: string,
  input: AdminUpdateAnnouncementStatusInput,
): Promise<AnnouncementResponse> {
  const existing = await announcements().findOne({
    _id: new ObjectId(announcementId),
  });
  if (!existing) throw announcementNotFound();
  if (existing.status === input.status) {
    return toAnnouncementResponse(
      existing,
      await loadAuthorName(existing.createdByUserId),
    );
  }

  const updated = await announcements().findOneAndUpdate(
    { _id: existing._id },
    { $set: { status: input.status, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw announcementNotFound();

  await recordAuditLog({
    actorUserId: context.userId,
    action: "announcement.status.update",
    targetType: "announcement",
    targetId: announcementId,
    metadata: { fromStatus: existing.status, toStatus: input.status },
  });
  return toAnnouncementResponse(
    updated,
    await loadAuthorName(updated.createdByUserId),
  );
}
