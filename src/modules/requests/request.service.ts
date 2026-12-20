import { ObjectId, type Filter, type Sort } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  donationRequests,
  donations,
  type BloodGroup,
  type DonationRequest,
  type RequestStatus,
} from "../../db/collections.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateRequestInput,
  ListRequestsQuery,
  UpdateRequestInput,
  UpdateRequestStatusInput,
} from "./request.validation.js";

const DHAKA_TZ = "Asia/Dhaka";

// API shape for a request. Flattened so the dashboard and public directory can
// render it directly without knowing the stored nested structure.
export type RequestResponse = {
  id: string;
  requesterName: string;
  requesterEmail: string;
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

// Formats a stored instant as the Bangladesh calendar date the user entered.
export function toDhakaDateString(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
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
  const today = toDhakaDateString(new Date());
  if (date < today) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Donation date cannot be in the past.",
    );
  }
}

// Escapes user search text before it is used inside a regular expression.
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Reads the accepted donor's safe identity from the Better Auth user record.
// Requester/donor snapshots never duplicate this data.
async function loadDonorIdentity(userId: string | null): Promise<{
  name: string;
  email: string;
  phone: string;
} | null> {
  if (!userId || !ObjectId.isValid(userId)) return null;

  const user = await getDb()
    .collection("user")
    .findOne(
      { _id: new ObjectId(userId) },
      { projection: { name: 1, email: 1, phone: 1 } },
    );
  if (!user) return null;

  return {
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    phone: typeof user.phone === "string" ? user.phone : "",
  };
}

// Builds the response DTO. Requester email and donor identity are only exposed
// to a signed-in viewer; guests get the public-safe summary.
export async function toRequestResponse(
  doc: DonationRequest,
  viewer: AuthContext | null,
): Promise<RequestResponse> {
  const donor = viewer
    ? await loadDonorIdentity(doc.acceptedDonorUserId)
    : null;

  return {
    id: doc._id.toHexString(),
    requesterName: doc.requesterNameSnapshot,
    requesterEmail: viewer ? doc.requesterEmailSnapshot : "",
    recipientName: doc.recipient.name,
    bloodGroup: doc.recipient.bloodGroup,
    recipientDistrict: doc.recipient.district,
    recipientUpazila: doc.recipient.upazila,
    hospitalName: doc.hospital.name,
    fullAddress: doc.hospital.address,
    donationDate: toDhakaDateString(doc.donationDate),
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
  return toRequestResponse(doc, context);}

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
    filter.$or = [
      { "recipient.name": pattern },
      { "hospital.name": pattern },
      { "hospital.address": pattern },
    ];
  }

  const sort = (
    options.ownerUserId || options.staff
      ? { createdAt: -1, _id: -1 }
      : { donationDate: 1, _id: 1 }
  ) as Sort;

  const [docs, total] = await Promise.all([
    donationRequests()
      .find(filter as Filter<DonationRequest>)
      .sort(sort)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    donationRequests().countDocuments(filter as Filter<DonationRequest>),
  ]);

  const items = await Promise.all(
    docs.map((doc) => toRequestResponse(doc, options.viewer)),
  );

  return {
    items,
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Loads one non-deleted request. Guests receive the public-safe summary.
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
  return toRequestResponse(doc, viewer);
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
    const nextDate = input.donationDate ?? toDhakaDateString(existing.donationDate);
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
