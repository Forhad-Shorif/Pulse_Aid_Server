import { ObjectId, type Filter, type Sort } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  BLOOD_GROUPS,
  donorAvailability,
  type AvailabilityStatus,
  type BloodGroup,
  type DonorAvailability,
} from "../../db/collections.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateAvailabilityInput,
  ListPublicAvailabilityQuery,
  UpdateAvailabilityInput,
} from "./availability.validation.js";

// Dashboard shape for one donor's own availability post. Stored field names
// are flattened to the same names the form submits.
export type AvailabilityResponse = {
  id: string;
  bloodGroup: BloodGroup;
  availableTime: string;
  district: string;
  upazila: string;
  area: string;
  phone: string;
  email: string;
  note: string;
  status: AvailabilityStatus;
  consentToShowContact: boolean;
  createdAt: string;
  updatedAt: string;
};

// Public-safe projection for active posts whose donor opted into contact
// sharing and still has an active donor account.
export type PublicAvailabilityResponse = {
  id: string;
  name: string;
  bloodGroup: BloodGroup;
  availableTime: string;
  district: string;
  upazila: string;
  area: string;
  phone: string;
  email: string;
  note: string;
  status: "active";
  createdAt: string;
  updatedAt: string;
};

// Which donor groups can give red cells to each patient group. Kept on the
// server so the compatible-donor toggle can't be overridden by client input.
const COMPATIBLE_DONOR_GROUPS: Record<BloodGroup, BloodGroup[]> = {
  "O+": ["O+", "O-"],
  "O-": ["O-"],
  "A+": ["O+", "O-", "A+", "A-"],
  "A-": ["O-", "A-"],
  "B+": ["O+", "O-", "B+", "B-"],
  "B-": ["O-", "B-"],
  "AB+": [...BLOOD_GROUPS],
  "AB-": ["O-", "A-", "B-", "AB-"],
};

// Shared 404 so missing posts and other donors' posts answer identically.
function availabilityNotFound(): AppError {
  return new AppError(
    404,
    "AVAILABILITY_NOT_FOUND",
    "This availability post is no longer available.",
  );
}

// Maps a raw availability document to the dashboard DTO.
function toAvailabilityResponse(doc: DonorAvailability): AvailabilityResponse {
  return {
    id: doc._id.toHexString(),
    bloodGroup: doc.bloodGroup,
    availableTime: doc.availableText,
    district: doc.district,
    upazila: doc.upazila,
    area: doc.area ?? "",
    phone: doc.contactPhone ?? "",
    email: doc.contactEmail ?? "",
    note: doc.note ?? "",
    status: doc.status,
    consentToShowContact: doc.consentToShowContact,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Reads the donor's display name from the Better Auth user collection so
// public posts never keep a stale duplicate copy.
async function loadActiveDonorName(userId: string): Promise<string | null> {
  if (!ObjectId.isValid(userId)) return null;
  const donor = await getDb()
    .collection("user")
    .findOne(
      { _id: new ObjectId(userId), role: "donors", status: "active" },
      { projection: { name: 1 } },
    );
  if (!donor) return null;
  return typeof donor.name === "string" ? donor.name : "";
}

// Loads every active donor account once for public list queries, so posts
// from blocked or removed accounts are excluded before pagination/counting.
async function loadActiveDonors(): Promise<Map<string, string>> {
  const donors = await getDb()
    .collection("user")
    .find(
      { role: "donors", status: "active" },
      { projection: { _id: 1, name: 1 } },
    )
    .toArray();
  const byId = new Map<string, string>();
  for (const donor of donors) {
    const id =
      donor._id instanceof ObjectId
        ? donor._id.toHexString()
        : String(donor._id);
    byId.set(id, typeof donor.name === "string" ? donor.name : "");
  }
  return byId;
}

// Builds the public DTO from a post that already passed active + consent checks.
function toPublicAvailabilityResponse(
  doc: DonorAvailability,
  donorName: string,
): PublicAvailabilityResponse {
  return {
    id: doc._id.toHexString(),
    name: donorName || "PulseAid donor",
    bloodGroup: doc.bloodGroup,
    availableTime: doc.availableText,
    district: doc.district,
    upazila: doc.upazila,
    area: doc.area ?? "",
    phone: doc.contactPhone ?? "",
    email: doc.contactEmail ?? "",
    note: doc.note ?? "",
    status: "active",
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Lists the signed-in donor's own posts, newest first.
export async function listMyAvailability(
  context: AuthContext,
): Promise<AvailabilityResponse[]> {
  const docs = await donorAvailability()
    .find({ donorUserId: context.userId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .toArray();
  return docs.map(toAvailabilityResponse);
}

// Creates an active post owned by the signed-in donor. The donor can opt in
// to public contact sharing; until then the post stays dashboard-only.
export async function createAvailability(
  context: AuthContext,
  input: CreateAvailabilityInput,
): Promise<AvailabilityResponse> {
  const now = new Date();
  const doc: DonorAvailability = {
    _id: new ObjectId(),
    donorUserId: context.userId,
    bloodGroup: input.bloodGroup,
    availableText: input.availableTime,
    district: input.district,
    upazila: input.upazila,
    area: input.area,
    contactPhone: input.phone,
    contactEmail: input.email,
    note: input.note || null,
    status: "active",
    consentToShowContact: input.consentToShowContact,
    createdAt: now,
    updatedAt: now,
  };
  await donorAvailability().insertOne(doc);
  return toAvailabilityResponse(doc);
}

// Updates/pauses only the owner's post. A missing or foreign id answers 404
// so donors can never probe whether another donor's post exists.
export async function updateAvailability(
  context: AuthContext,
  availabilityId: string,
  input: UpdateAvailabilityInput,
): Promise<AvailabilityResponse> {
  const update: Partial<DonorAvailability> = { updatedAt: new Date() };
  if (input.bloodGroup !== undefined) update.bloodGroup = input.bloodGroup;
  if (input.availableTime !== undefined) {
    update.availableText = input.availableTime;
  }
  if (input.district !== undefined) update.district = input.district;
  if (input.upazila !== undefined) update.upazila = input.upazila;
  if (input.area !== undefined) update.area = input.area;
  if (input.phone !== undefined) update.contactPhone = input.phone;
  if (input.email !== undefined) update.contactEmail = input.email;
  if (input.note !== undefined) update.note = input.note || null;
  if (input.status !== undefined) update.status = input.status;
  if (input.consentToShowContact !== undefined) {
    update.consentToShowContact = input.consentToShowContact;
  }

  const updated = await donorAvailability().findOneAndUpdate(
    { _id: new ObjectId(availabilityId), donorUserId: context.userId },
    { $set: update },
    { returnDocument: "after" },
  );
  if (!updated) throw availabilityNotFound();
  return toAvailabilityResponse(updated);
}

// Removes only the owner's post; the public directory stops returning it
// immediately because it is physically deleted.
export async function deleteAvailability(
  context: AuthContext,
  availabilityId: string,
): Promise<{ id: string; deleted: true }> {
  const result = await donorAvailability().deleteOne({
    _id: new ObjectId(availabilityId),
    donorUserId: context.userId,
  });
  if (result.deletedCount === 0) throw availabilityNotFound();
  return { id: availabilityId, deleted: true };
}

// Public directory: only active, consent-shared posts from active donors.
// Filters are exact values chosen by the client; the compatibility toggle is
// expanded server-side using the trusted matrix above.
export async function listPublicAvailability(
  query: ListPublicAvailabilityQuery,
): Promise<{ items: PublicAvailabilityResponse[]; meta: ApiMeta }> {
  const activeDonors = await loadActiveDonors();
  const activeIds = [...activeDonors.keys()];
  const meta: ApiMeta = {
    page: query.page,
    limit: query.limit,
    total: 0,
  };
  if (activeIds.length === 0) return { items: [], meta };

  const filter: Filter<DonorAvailability> = {
    status: "active",
    consentToShowContact: true,
    donorUserId: { $in: activeIds },
  };
  if (query.bloodGroup) {
    filter.bloodGroup =
      query.includeCompatible === true
        ? { $in: COMPATIBLE_DONOR_GROUPS[query.bloodGroup] }
        : query.bloodGroup;
  }
  if (query.district) filter.district = query.district;
  if (query.upazila) filter.upazila = query.upazila;

  const sort = { createdAt: -1, _id: -1 } as Sort;
  const [docs, total] = await Promise.all([
    donorAvailability()
      .find(filter)
      .sort(sort)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    donorAvailability().countDocuments(filter),
  ]);

  const items = docs.map((doc) =>
    toPublicAvailabilityResponse(doc, activeDonors.get(doc.donorUserId) ?? ""),
  );
  return { items, meta: { ...meta, total } };
}

// Public detail: same active + consent + active-donor checks as the list, so
// a paused, withdrawn, or de-consented post is indistinguishable from missing.
export async function getPublicAvailability(
  availabilityId: string,
): Promise<PublicAvailabilityResponse> {
  const doc = await donorAvailability().findOne({
    _id: new ObjectId(availabilityId),
    status: "active",
    consentToShowContact: true,
  });
  if (!doc) throw availabilityNotFound();

  const donorName = await loadActiveDonorName(doc.donorUserId);
  if (donorName === null) throw availabilityNotFound();
  return toPublicAvailabilityResponse(doc, donorName);
}
