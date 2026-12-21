import { ObjectId, type Filter } from "mongodb";

import {
  bloodCamps,
  type BloodCamp,
  type BloodGroup,
  type CampStatus,
} from "../../db/collections.js";
import { recordAuditLog } from "../../lib/audit/audit-log.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  AdminUpdateCampStatusInput,
  CampStatusFilter,
  CreateCampInput,
  ListMyCampsQuery,
  ListPublicCampsQuery,
  UpdateCampInput,
} from "./blood-camps.validation.js";

const DHAKA_TZ = "Asia/Dhaka";

// Dashboard/public shape for one blood camp.
export type BloodCampResponse = {
  id: string;
  title: string;
  district: string;
  upazila: string;
  venue: string;
  priorityGroups: BloodGroup[] | "all";
  targetGroups: string;
  date: string;
  startTime: string;
  endTime: string;
  instructions: string;
  status: CampStatus;
  createdAt: string;
  updatedAt: string;
};

// Formats an instant as the Bangladesh calendar date key (YYYY-MM-DD).
function dhakaDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Converts a YYYY-MM-DD form date into the Dhaka midnight instant; invalid
// calendar dates such as 2026-02-31 are rejected instead of rolling over.
function parseEventDate(date: string): Date {
  const parsed = new Date(`${date}T00:00:00+06:00`);
  if (Number.isNaN(parsed.getTime()) || dhakaDateKey(parsed) !== date) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Choose a valid camp date.",
    );
  }
  return parsed;
}

// Maps a stored camp into the API DTO.
function toCampResponse(doc: BloodCamp): BloodCampResponse {
  const groups = doc.priorityGroups;
  return {
    id: doc._id.toHexString(),
    title: doc.title,
    district: doc.district,
    upazila: doc.upazila,
    venue: doc.venue,
    priorityGroups: groups,
    targetGroups: groups === "all" ? "All Groups" : groups.join(", "),
    date: dhakaDateKey(doc.eventDate),
    startTime: doc.startTime,
    endTime: doc.endTime,
    instructions: doc.instructions ?? "",
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Shared 404 so missing and foreign camps answer identically.
function campNotFound(): AppError {
  return new AppError(
    404,
    "CAMP_NOT_FOUND",
    "This blood camp announcement is no longer available.",
  );
}

// Lists published camps for the public donor feed, newest upcoming date first.
export async function listPublicCamps(
  query: ListPublicCampsQuery,
): Promise<{ items: BloodCampResponse[]; meta: ApiMeta }> {
  const filter: Filter<BloodCamp> = { status: "published" };
  if (query.district) filter.district = query.district;
  if (query.upazila) filter.upazila = query.upazila;
  if (query.bloodGroup) {
    filter.$or = [
      { priorityGroups: "all" },
      { priorityGroups: query.bloodGroup },
    ];
  }

  const [docs, total] = await Promise.all([
    bloodCamps()
      .find(filter)
      .sort({ eventDate: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    bloodCamps().countDocuments(filter),
  ]);

  return {
    items: docs.map(toCampResponse),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Lists the signed-in volunteer's own camps with dashboard tab filters.
export async function listMyCamps(
  context: AuthContext,
  query: ListMyCampsQuery,
): Promise<{ items: BloodCampResponse[]; meta: ApiMeta }> {
  const filter: Filter<BloodCamp> = { createdByUserId: context.userId };
  const status = query.status as CampStatusFilter;
  const startOfToday = new Date(
    `${dhakaDateKey(new Date())}T00:00:00+06:00`,
  );

  if (status === "upcoming") {
    filter.status = { $in: ["draft", "published"] };
    filter.eventDate = { $gte: startOfToday };
  } else if (status === "completed") {
    filter.$or = [
      { status: "completed" },
      { status: "published", eventDate: { $lt: startOfToday } },
    ];
  } else if (status !== "all") {
    filter.status = status;
  }

  const [docs, total] = await Promise.all([
    bloodCamps()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    bloodCamps().countDocuments(filter),
  ]);

  return {
    items: docs.map(toCampResponse),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Creates a camp owned by the active volunteer. `createdByUserId` is always
// taken from the session and never from the request body.
export async function createCamp(
  context: AuthContext,
  input: CreateCampInput,
): Promise<BloodCampResponse> {
  const eventDate = parseEventDate(input.date);
  if (input.date < dhakaDateKey(new Date())) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Camp date cannot be in the past.",
    );
  }

  const now = new Date();
  const doc: BloodCamp = {
    _id: new ObjectId(),
    createdByUserId: context.userId,
    title: input.title,
    district: input.district,
    upazila: input.upazila,
    venue: input.venue,
    priorityGroups: input.priorityGroups,
    eventDate,
    startTime: input.startTime,
    endTime: input.endTime,
    instructions: input.instructions || null,
    status: input.status,
    createdAt: now,
    updatedAt: now,
  };
  await bloodCamps().insertOne(doc);
  return toCampResponse(doc);
}

// Updates only the owner's camp. Missing/foreign ids answer 404.
export async function updateCamp(
  context: AuthContext,
  campId: string,
  input: UpdateCampInput,
): Promise<BloodCampResponse> {
  const existing = await bloodCamps().findOne({
    _id: new ObjectId(campId),
    createdByUserId: context.userId,
  });
  if (!existing) throw campNotFound();

  const startTime = input.startTime ?? existing.startTime;
  const endTime = input.endTime ?? existing.endTime;
  if (endTime <= startTime) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "End time must be later than start time.",
    );
  }

  const update: Partial<BloodCamp> = { updatedAt: new Date() };
  if (input.title !== undefined) update.title = input.title;
  if (input.district !== undefined) update.district = input.district;
  if (input.upazila !== undefined) update.upazila = input.upazila;
  if (input.venue !== undefined) update.venue = input.venue;
  if (input.priorityGroups !== undefined) {
    update.priorityGroups = input.priorityGroups;
  }
  if (input.date !== undefined) update.eventDate = parseEventDate(input.date);
  if (input.startTime !== undefined) update.startTime = input.startTime;
  if (input.endTime !== undefined) update.endTime = input.endTime;
  if (input.instructions !== undefined) {
    update.instructions = input.instructions || null;
  }
  if (input.status !== undefined) update.status = input.status;

  const updated = await bloodCamps().findOneAndUpdate(
    { _id: existing._id, createdByUserId: context.userId },
    { $set: update },
    { returnDocument: "after" },
  );
  if (!updated) throw campNotFound();
  return toCampResponse(updated);
}

// Removes the owner's camp so it disappears from every dashboard and the
// public feed. Hard delete matches the "cannot be undone" archive warning.
export async function deleteCamp(
  context: AuthContext,
  campId: string,
): Promise<{ id: string; deleted: true }> {
  const result = await bloodCamps().deleteOne({
    _id: new ObjectId(campId),
    createdByUserId: context.userId,
  });
  if (result.deletedCount === 0) throw campNotFound();
  return { id: campId, deleted: true };
}

// Admin moderation changes only a camp's lifecycle status and records an audit
// entry; owner-only edits/deletes stay guarded by session user checks.
export async function updateCampStatusByAdmin(
  context: AuthContext,
  campId: string,
  input: AdminUpdateCampStatusInput,
): Promise<BloodCampResponse> {
  const existing = await bloodCamps().findOne({
    _id: new ObjectId(campId),
  });
  if (!existing) throw campNotFound();
  if (existing.status === input.status) return toCampResponse(existing);

  const updated = await bloodCamps().findOneAndUpdate(
    { _id: existing._id },
    { $set: { status: input.status, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw campNotFound();

  await recordAuditLog({
    actorUserId: context.userId,
    action: "camp.status.update",
    targetType: "bloodCamp",
    targetId: campId,
    metadata: { fromStatus: existing.status, toStatus: input.status },
  });
  return toCampResponse(updated);
}
