import { ObjectId } from "mongodb";

import { getDb } from "../db/client.js";

// Safe user fields loaded from Better Auth's `user` collection for display and
// ownership lookups; secrets/password/session fields are never selected.
export type UserIdentity = {
  name: string;
  email: string;
  phone: string;
  image: string | null;
  role: string;
  district: string;
};

export type ActiveDonorIdentity = {
  name: string;
  image: string | null;
};

// Converts raw Mongo ids (ObjectId or string) into the 24-char string key used
// by every in-memory lookup map.
function toIdString(value: unknown): string {
  return value instanceof ObjectId ? value.toHexString() : String(value);
}

// Loads safe identities for a batch of user ids in one query so list modules
// never issue per-row user lookups or read auth secrets.
export async function loadUserIdentities(
  userIds: string[],
): Promise<Map<string, UserIdentity>> {
  const objectIds = [...new Set(userIds)]
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (objectIds.length === 0) return new Map();

  const users = await getDb()
    .collection("user")
    .find(
      { _id: { $in: objectIds } },
      {
        projection: {
          _id: 1,
          name: 1,
          email: 1,
          phone: 1,
          image: 1,
          role: 1,
          district: 1,
        },
      },
    )
    .toArray();

  const byId = new Map<string, UserIdentity>();
  for (const user of users) {
    byId.set(toIdString(user._id), {
      name: typeof user.name === "string" ? user.name : "",
      email: typeof user.email === "string" ? user.email : "",
      phone: typeof user.phone === "string" ? user.phone : "",
      image: typeof user.image === "string" && user.image ? user.image : null,
      role: typeof user.role === "string" ? user.role : "donors",
      district: typeof user.district === "string" ? user.district : "",
    });
  }
  return byId;
}

// Loads only display names for modules that just label records.
export async function loadUserNames(
  userIds: string[],
): Promise<Map<string, string>> {
  const identities = await loadUserIdentities(userIds);
  const names = new Map<string, string>();
  for (const [id, identity] of identities) {
    names.set(id, identity.name);
  }
  return names;
}

// Loads every active donor account once, so public lists can exclude blocked
// or non-donor accounts before querying profiles/availability with pagination.
export async function loadActiveDonors(): Promise<
  Map<string, ActiveDonorIdentity>
> {
  const donors = await getDb()
    .collection("user")
    .find(
      { role: "donors", status: "active" },
      { projection: { _id: 1, name: 1, image: 1 } },
    )
    .toArray();

  const byId = new Map<string, ActiveDonorIdentity>();
  for (const donor of donors) {
    byId.set(toIdString(donor._id), {
      name: typeof donor.name === "string" ? donor.name : "",
      image: typeof donor.image === "string" && donor.image ? donor.image : null,
    });
  }
  return byId;
}

// Lists ids of active accounts for one backend role; used to fan out threads
// to every active recipient matching a routing policy.
export async function loadActiveUserIdsByRole(role: string): Promise<string[]> {
  const users = await getDb()
    .collection("user")
    .find({ role, status: "active" }, { projection: { _id: 1 } })
    .toArray();
  return users.map((user) => toIdString(user._id));
}

// Reads one active donor identity for public detail pages; null means the
// account is missing, blocked, or not a donor.
export async function loadActiveDonor(
  userId: string,
): Promise<ActiveDonorIdentity | null> {
  if (!ObjectId.isValid(userId)) return null;
  const donor = await getDb()
    .collection("user")
    .findOne(
      { _id: new ObjectId(userId), role: "donors", status: "active" },
      { projection: { _id: 1, name: 1, image: 1 } },
    );
  if (!donor) return null;
  return {
    name: typeof donor.name === "string" ? donor.name : "",
    image: typeof donor.image === "string" && donor.image ? donor.image : null,
  };
}
