import { ObjectId, type Filter, type Sort } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  donationRequests,
  donations,
  type BloodGroup,
  type DonationRequest,
  type RequestStatus,
} from "../../db/collections.js";
import { recordAuditLog } from "../../lib/audit/audit-log.js";
import { findPage } from "../../lib/db/pagination.js";
import { toDhakaDateKey } from "../../lib/dates.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import { escapeRegex } from "../../lib/text.js";
import { loadUserIdentities } from "../../lib/users.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  AdminUpdateRequestInput,
  CreateRequestInput,
  ListRequestsQuery,
  UpdateRequestInput,
  UpdateRequestStatusInput,
} from "./request.validation.js";

// API shape for a request. Flattened so the dashboard and public directory can
// render it directly without knowing the stored nested structure.
export type RequestResponse = {
  id: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string;
  recipientName: string;
  bloodGroup: BloodGroup;
  recipientDistrict: string;
  recipientUpazila: string;
  hospitalName: string;
  fullAddress: string;
  donationDate: string;
  donationTime: string;
  requestMessage: string;
  status: string;
  donorName: string;
  donorEmail: string;
  donorPhone: string;
  createdAt: string;
  updatedAt: string;
};

// Stored `inprogress` becomes `in_progress` for the dashboard tabs.
function toApiStatus(status: RequestStatus): string {
  return status === "inprogress" ? "in_progress" : status;
}

// Combines date-only and `HH:mm` into the UTC instant of that Dhaka local time.
function toDonationDate(date: string, time: string): Date {
  const combined = new Date(`${date}T${time}:00+06:00`);
  if (Number.isNaN(combined.getTime())) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Choose a valid donation date and time.",
    );
  }
  return combined;
}

// Rejects past dates using the Dhaka calendar, matching the form's `min` date.
function assertNotPast(date: string): void {
  const today = toDhakaDateKey(new Date());
  if (date < today) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Donation date cannot be in the past.",
    );
  }
}

// Reads the accepted donor's safe identity from the Better Auth user record.
// Requester/donor snapshots never duplicate this data.
async function loadDonorIdentity(userId: string | null): Promise<{
  name: string;
  email: string;
  phone: string;
} | null> {
  if (!userId) return null;
  const identity = (await loadUserIdentities([userId])).get(userId);
  if (!identity) return null;
  return {
    name: identity.name,
    email: identity.email,
    phone: identity.phone,
  };
}

// Builds the response DTO. Requester email stays hidden from guests in list
// views; the public detail view opts into requester contact details so guests
// can reach the requester directly, while donor identity still needs a viewer.
export async function toRequestResponse(
  doc: DonationRequest,
  viewer: AuthContext | null,
  options: { includeRequesterContact?: boolean } = {},
): Promise<RequestResponse> {
  const donor = viewer
    ? await loadDonorIdentity(doc.acceptedDonorUserId)
    : null;
  const requester = options.includeRequesterContact
    ? await loadDonorIdentity(doc.requesterUserId)
    : null;
  const showRequesterEmail =
    Boolean(viewer) || options.includeRequesterContact === true;

  return {
    id: doc._id.toHexString(),
    requesterName: doc.requesterNameSnapshot,
    requesterEmail: showRequesterEmail ? doc.requesterEmailSnapshot : "",
    requesterPhone: requester?.phone ?? "",
    recipientName: doc.recipient.name,
    bloodGroup: doc.recipient.bloodGroup,
    recipientDistrict: doc.recipient.district,
    recipientUpazila: doc.recipient.upazila,
    hospitalName: doc.hospital.name,
    fullAddress: doc.hospital.address,
    donationDate: toDhakaDateKey(doc.donationDate),
    donationTime: doc.donationTime,
    requestMessage: doc.message,
    status: toApiStatus(doc.status),
    donorName: donor?.name ?? "",
    donorEmail: donor?.email ?? "",
    donorPhone: donor?.phone ?? "",
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Creates a pending request owned by the signed-in donor. Identity snapshots
// come from the session, never from the request body.
export async function createRequest(
  context: AuthContext,
  input: CreateRequestInput,
): Promise<RequestResponse> {
  assertNotPast(input.donationDate);

  const now = new Date();
  const doc: DonationRequest = {
    _id: new ObjectId(),
    requesterUserId: context.userId,
    requesterNameSnapshot: context.name,
    requesterEmailSnapshot: context.email,
    recipient: {
      name: input.recipientName,
      bloodGroup: input.bloodGroup,
      district: input.recipientDistrict,
      upazila: input.recipientUpazila,
    },
    hospital: {
      name: input.hospitalName,
      address: input.fullAddress,
    },
    donationDate: toDonationDate(input.donationDate, input.donationTime),
    donationTime: input.donationTime,
    message: input.requestMessage,
    status: "pending",
    acceptedDonorUserId: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  await donationRequests().insertOne(doc);
  return toRequestResponse(doc, context);
}

// Lists requests for the public pending directory or for one owner.
// The owner list may filter by any status; the public list is always pending.
export async function listRequests(
  query: ListRequestsQuery,
  options: { viewer: AuthContext | null; ownerUserId?: string; staff?: boolean },
): Promise<{ items: RequestResponse[]; meta: ApiMeta }> {
  const filter: Record<string, unknown> = { deletedAt: null };

  if (options.ownerUserId) {
    filter.requesterUserId = options.ownerUserId;
    if (query.status) filter.status = query.status;
  } else if (options.staff) {
    // Volunteers and admins operate the full queue and may filter any status.
    if (query.status) filter.status = query.status;
  } else {
    filter.status = "pending";
  }

  if (query.bloodGroup) filter["recipient.bloodGroup"] = query.bloodGroup;
  if (query.district) filter["recipient.district"] = query.district;

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    const clauses: Record<string, unknown>[] = [
      { "recipient.name": pattern },
      { "hospital.name": pattern },
      { "hospital.address": pattern },
    ];
    // Staff/admin search may also match the request location fields.
    if (options.staff) {
      clauses.push(
        { "recipient.district": pattern },
        { "recipient.upazila": pattern },
      );
    }
    filter.$or = clauses;
  }

  const sort: Sort =
    options.ownerUserId || options.staff
      ? { createdAt: -1, _id: -1 }
      : { donationDate: 1, _id: 1 };

  // Public guests and owners get the same pagination contract; the shared
  // helper keeps skip/limit/count logic identical to every other module.
  const { docs, meta } = await findPage(
    donationRequests(),
    filter as Filter<DonationRequest>,
    query,
    sort,
  );

  const items = await Promise.all(
    docs.map((doc) => toRequestResponse(doc, options.viewer)),
  );

  return { items, meta };
}

// Loads one non-deleted request. Detail responses opt into requester contact
// details (email + phone) so guests can reach the requester directly; donor
// identity still appears only for signed-in viewers.
export async function getRequestDetail(
  requestId: string,
  viewer: AuthContext | null,
): Promise<RequestResponse> {
  const doc = await donationRequests().findOne({
    _id: new ObjectId(requestId),
    deletedAt: null,
  });
  if (!doc) {
    throw new AppError(
      404,
      "REQUEST_NOT_FOUND",
      "This donation request is no longer available.",
    );
  }
  return toRequestResponse(doc, viewer, { includeRequesterContact: true });
}

// Updates the owner's pending request. Other owners and non-pending requests
// are rejected before any write happens.
export async function updateRequest(
  context: AuthContext,
  requestId: string,
  input: UpdateRequestInput,
): Promise<RequestResponse> {
  const existing = await donationRequests().findOne({
    _id: new ObjectId(requestId),
    deletedAt: null,
  });
  if (!existing || existing.requesterUserId !== context.userId) {
    throw new AppError(
      404,
      "REQUEST_NOT_FOUND",
      "This donation request is no longer available.",
    );
  }
  if (existing.status !== "pending") {
    throw new AppError(
      409,
      "REQUEST_STATUS_CHANGED",
      "This request can no longer be edited.",
    );
  }

  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (input.recipientName !== undefined) {
    set["recipient.name"] = input.recipientName;
  }
  if (input.bloodGroup !== undefined) {
    set["recipient.bloodGroup"] = input.bloodGroup;
  }
  if (input.recipientDistrict !== undefined) {
    set["recipient.district"] = input.recipientDistrict;
  }
  if (input.recipientUpazila !== undefined) {
    set["recipient.upazila"] = input.recipientUpazila;
  }
  if (input.hospitalName !== undefined) {
    set["hospital.name"] = input.hospitalName;
  }
  if (input.fullAddress !== undefined) {
    set["hospital.address"] = input.fullAddress;
  }
  if (input.requestMessage !== undefined) {
    set.message = input.requestMessage;
  }
  if (input.donationDate !== undefined || input.donationTime !== undefined) {
    const nextDate = input.donationDate ?? toDhakaDateKey(existing.donationDate);
    const nextTime = input.donationTime ?? existing.donationTime;
    assertNotPast(nextDate);
    set.donationDate = toDonationDate(nextDate, nextTime);
    set.donationTime = nextTime;
  }

  const updated = await donationRequests().findOneAndUpdate(
    {
      _id: existing._id,
      requesterUserId: context.userId,
      status: "pending",
      deletedAt: null,
    },
    { $set: set },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new AppError(
      409,
      "REQUEST_STATUS_CHANGED",
      "This request changed. Reload and try again.",
    );
  }

  return toRequestResponse(updated, context);
}

// Volunteer status workflow: only an in-progress request can move to done or
// canceled. The conditional update plus commitment update run together so the
// request state and donor history never drift apart.
export async function updateRequestStatus(
  context: AuthContext,
  requestId: string,
  input: UpdateRequestStatusInput,
): Promise<RequestResponse> {
  const targetStatus: RequestStatus =
    input.status === "in_progress" ? "inprogress" : input.status;
  if (targetStatus !== "done" && targetStatus !== "canceled") {
    throw new AppError(
      400,
      "INVALID_STATUS_TRANSITION",
      "Volunteers can only complete or cancel an in-progress request.",
    );
  }

  const requestObjectId = new ObjectId(requestId);
  const session = getDb().client.startSession();
  let updated: DonationRequest | null = null;

  try {
    await session.withTransaction(async () => {
      const existing = await donationRequests().findOne(
        { _id: requestObjectId, deletedAt: null },
        { session },
      );
      if (!existing) {
        throw new AppError(
          404,
          "REQUEST_NOT_FOUND",
          "This donation request is no longer available.",
        );
      }
      if (existing.status !== "inprogress") {
        throw new AppError(
          409,
          "INVALID_STATUS_TRANSITION",
          "Only an in-progress request can be completed or canceled.",
        );
      }

      const now = new Date();
      updated = await donationRequests().findOneAndUpdate(
        {
          _id: requestObjectId,
          status: "inprogress",
          deletedAt: null,
        },
        { $set: { status: targetStatus, updatedAt: now } },
        { returnDocument: "after", session },
      );
      if (!updated) {
        throw new AppError(
          409,
          "REQUEST_STATUS_CHANGED",
          "This request changed. Reload and try again.",
        );
      }

      // Keep the donor's commitment history aligned with the final request state.
      await donations().updateOne(
        { requestId: requestObjectId, status: "inprogress" },
        {
          $set: {
            status: targetStatus,
            ...(targetStatus === "done"
              ? { completedAt: now, canceledAt: null }
              : { canceledAt: now, completedAt: null }),
            updatedAt: now,
          },
        },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  if (!updated) {
    throw new AppError(
      409,
      "REQUEST_STATUS_CHANGED",
      "This request changed. Reload and try again.",
    );
  }
  return toRequestResponse(updated, context);
}

// Soft-deletes the owner's pending request. In-progress or finished requests
// cannot be removed.
export async function deleteRequest(
  context: AuthContext,
  requestId: string,
): Promise<{ id: string }> {
  const existing = await donationRequests().findOne({
    _id: new ObjectId(requestId),
    deletedAt: null,
  });
  if (!existing || existing.requesterUserId !== context.userId) {
    throw new AppError(
      404,
      "REQUEST_NOT_FOUND",
      "This donation request is no longer available.",
    );
  }
  if (existing.status !== "pending") {
    throw new AppError(
      409,
      "REQUEST_STATUS_CHANGED",
      "Only pending requests can be canceled.",
    );
  }

  const now = new Date();
  const result = await donationRequests().updateOne(
    {
      _id: existing._id,
      requesterUserId: context.userId,
      status: "pending",
      deletedAt: null,
    },
    { $set: { status: "canceled", deletedAt: now, updatedAt: now } },
  );
  if (result.modifiedCount === 0) {
    throw new AppError(
      409,
      "REQUEST_STATUS_CHANGED",
      "This request changed. Reload and try again.",
    );
  }

  return { id: existing._id.toHexString() };
}

// Compares an admin edit against the stored request and returns the Mongo $set
// plus changed field names used in audit metadata, keeping the two in sync.
function buildAdminRequestUpdate(
  existing: DonationRequest,
  input: AdminUpdateRequestInput,
): {
  set: Record<string, unknown>;
  changedFields: string[];
  nextStatus: RequestStatus | undefined;
} {
  const set: Record<string, unknown> = {};
  const changedFields: string[] = [];

  const fieldChanges: {
    key: keyof AdminUpdateRequestInput;
    path: string;
    current: unknown;
  }[] = [
    {
      key: "recipientName",
      path: "recipient.name",
      current: existing.recipient.name,
    },
    {
      key: "bloodGroup",
      path: "recipient.bloodGroup",
      current: existing.recipient.bloodGroup,
    },
    {
      key: "recipientDistrict",
      path: "recipient.district",
      current: existing.recipient.district,
    },
    {
      key: "recipientUpazila",
      path: "recipient.upazila",
      current: existing.recipient.upazila,
    },
    {
      key: "hospitalName",
      path: "hospital.name",
      current: existing.hospital.name,
    },
    {
      key: "fullAddress",
      path: "hospital.address",
      current: existing.hospital.address,
    },
    {
      key: "requestMessage",
      path: "message",
      current: existing.message,
    },
  ];

  for (const field of fieldChanges) {
    const value = input[field.key];
    if (value === undefined || value === field.current) continue;
    set[field.path] = value;
    changedFields.push(String(field.key));
  }

  if (input.donationDate !== undefined || input.donationTime !== undefined) {
    const currentDate = toDhakaDateKey(existing.donationDate);
    const nextDate = input.donationDate ?? currentDate;
    const nextTime = input.donationTime ?? existing.donationTime;
    if (nextDate !== currentDate || nextTime !== existing.donationTime) {
      assertNotPast(nextDate);
      set.donationDate = toDonationDate(nextDate, nextTime);
      set.donationTime = nextTime;
      if (nextDate !== currentDate) changedFields.push("donationDate");
      if (nextTime !== existing.donationTime) {
        changedFields.push("donationTime");
      }
    }
  }

  const nextStatus: RequestStatus | undefined =
    input.status === "in_progress" ? "inprogress" : input.status;
  if (nextStatus && nextStatus !== existing.status) {
    set.status = nextStatus;
    changedFields.push("status");
    if (nextStatus === "pending" && existing.acceptedDonorUserId) {
      set.acceptedDonorUserId = null;
    }
  }

  return { set, changedFields, nextStatus };
}

// Admin request update: allow-listed field edits and status moves recorded in
// audit metadata without logging personal field values. Terminal done/canceled
// requests stay closed; active donations follow status changes transactionally.
export async function adminUpdateRequest(
  context: AuthContext,
  requestId: string,
  input: AdminUpdateRequestInput,
): Promise<RequestResponse> {
  const existing = await donationRequests().findOne({
    _id: new ObjectId(requestId),
    deletedAt: null,
  });
  if (!existing) {
    throw new AppError(
      404,
      "REQUEST_NOT_FOUND",
      "This donation request is no longer available.",
    );
  }

  const nextStatus: RequestStatus | undefined =
    input.status === "in_progress" ? "inprogress" : input.status;
  if (
    (existing.status === "done" || existing.status === "canceled") &&
    nextStatus &&
    nextStatus !== existing.status
  ) {
    throw new AppError(
      409,
      "REQUEST_REOPEN_FORBIDDEN",
      "Completed or canceled requests cannot be reopened.",
    );
  }

  const { set, changedFields } = buildAdminRequestUpdate(existing, input);

  if (changedFields.length === 0) {
    return toRequestResponse(existing, context);
  }

  const session = getDb().client.startSession();
  let updated: DonationRequest | null = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      updated = await donationRequests().findOneAndUpdate(
        { _id: existing._id, status: existing.status, deletedAt: null },
        { $set: { ...set, updatedAt: now } },
        { returnDocument: "after", session },
      );
      if (!updated) {
        throw new AppError(
          409,
          "REQUEST_STATUS_CHANGED",
          "This request changed. Reload and try again.",
        );
      }

      // Keep active donor commitments aligned with the admin status decision.
      if (nextStatus && nextStatus !== existing.status) {
        if (nextStatus === "done" || nextStatus === "canceled") {
          await donations().updateMany(
            { requestId: existing._id, status: "inprogress" },
            {
              $set: {
                status: nextStatus,
                ...(nextStatus === "done"
                  ? { completedAt: now, canceledAt: null }
                  : { canceledAt: now, completedAt: null }),
                updatedAt: now,
              },
            },
            { session },
          );
        } else if (nextStatus === "pending") {
          await donations().updateMany(
            { requestId: existing._id, status: "inprogress" },
            {
              $set: {
                status: "canceled",
                canceledAt: now,
                completedAt: null,
                updatedAt: now,
              },
            },
            { session },
          );
        }
      }
    });
  } finally {
    await session.endSession();
  }

  if (!updated) {
    throw new AppError(
      409,
      "REQUEST_STATUS_CHANGED",
      "This request changed. Reload and try again.",
    );
  }

  const metadata: Record<string, unknown> = { changedFields };
  if (nextStatus && nextStatus !== existing.status) {
    metadata.fromStatus = existing.status;
    metadata.toStatus = nextStatus;
  }
  await recordAuditLog({
    actorUserId: context.userId,
    action: "request.update",
    targetType: "request",
    targetId: requestId,
    metadata,
  });

  return toRequestResponse(updated, context);
}

// Admin soft delete: hides the request from lists while preserving history and
// canceling any still-active commitment atomically. Recorded in audit logs.
export async function adminDeleteRequest(
  context: AuthContext,
  requestId: string,
): Promise<{ id: string; deleted: true }> {
  const existing = await donationRequests().findOne({
    _id: new ObjectId(requestId),
    deletedAt: null,
  });
  if (!existing) {
    throw new AppError(
      404,
      "REQUEST_NOT_FOUND",
      "This donation request is no longer available.",
    );
  }

  const isActive =
    existing.status === "pending" || existing.status === "inprogress";
  const session = getDb().client.startSession();

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const result = await donationRequests().updateOne(
        { _id: existing._id, deletedAt: null },
        {
          $set: {
            deletedAt: now,
            updatedAt: now,
            ...(isActive ? { status: "canceled" } : {}),
          },
        },
        { session },
      );
      if (result.modifiedCount === 0) {
        throw new AppError(
          409,
          "REQUEST_STATUS_CHANGED",
          "This request changed. Reload and try again.",
        );
      }

      if (isActive) {
        await donations().updateMany(
          { requestId: existing._id, status: "inprogress" },
          {
            $set: {
              status: "canceled",
              canceledAt: now,
              completedAt: null,
              updatedAt: now,
            },
          },
          { session },
        );
      }
    });
  } finally {
    await session.endSession();
  }

  await recordAuditLog({
    actorUserId: context.userId,
    action: "request.delete",
    targetType: "request",
    targetId: requestId,
    metadata: { fromStatus: existing.status, softDeleted: true },
  });

  return { id: requestId, deleted: true };
}
