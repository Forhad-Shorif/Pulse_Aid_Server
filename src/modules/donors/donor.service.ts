import { ObjectId, type Filter } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  userProfiles,
  type BloodGroup,
  type UserProfile,
} from "../../db/collections.js";
import { COMPATIBLE_DONOR_GROUPS } from "../../lib/blood-compatibility.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { SearchDonorsQuery } from "./donor.validation.js";

// Safe public projection for registered donor search. Phone/email are never
// part of this DTO; availability posts own explicit contact sharing instead.
export type PublicRegisteredDonor = {
  id: string;
  name: string;
  bloodGroup: BloodGroup;
  district: string;
  upazila: string;
  image: string | null;
};

type ActiveDonorIdentity = {
  name: string;
  image: string | null;
};

// Loads every active donor account from Better Auth once, so blocked or
// non-donor accounts are excluded before querying profiles/pagination.
async function loadActiveDonorIdentities(): Promise<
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
    const id =
      donor._id instanceof ObjectId
        ? donor._id.toHexString()
        : String(donor._id);
    byId.set(id, {
      name: typeof donor.name === "string" ? donor.name : "",
      image: typeof donor.image === "string" && donor.image ? donor.image : null,
    });
  }
  return byId;
}

// Public registered donor search: only consenting profiles of active donor
// accounts match. Compatibility is expanded server-side with the trusted map.
export async function searchRegisteredDonors(
  query: SearchDonorsQuery,
): Promise<{ items: PublicRegisteredDonor[]; meta: ApiMeta }> {
  const activeDonors = await loadActiveDonorIdentities();
  const activeIds = [...activeDonors.keys()];
  const meta: ApiMeta = {
    page: query.page,
    limit: query.limit,
    total: 0,
  };
  if (activeIds.length === 0) return { items: [], meta };

  const filter: Filter<UserProfile> = {
    donorSearchConsent: true,
    userId: { $in: activeIds },
  };
  if (query.bloodGroup) {
    filter.bloodGroup =
      query.includeCompatible === true
        ? { $in: COMPATIBLE_DONOR_GROUPS[query.bloodGroup] }
        : query.bloodGroup;
  }
  if (query.district) filter.district = query.district;
  if (query.upazila) filter.upazila = query.upazila;

  const [docs, total] = await Promise.all([
    userProfiles()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    userProfiles().countDocuments(filter),
  ]);

  const items = docs.map((profile) => {
    const identity = activeDonors.get(profile.userId);
    return {
      id: profile._id.toHexString(),
      name: identity?.name || "PulseAid donor",
      bloodGroup: profile.bloodGroup,
      district: profile.district,
      upazila: profile.upazila,
      image: identity?.image ?? null,
    };
  });

  return { items, meta: { ...meta, total } };
}
