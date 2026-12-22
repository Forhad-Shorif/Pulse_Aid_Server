import type { Filter } from "mongodb";

import {
  userProfiles,
  type BloodGroup,
  type UserProfile,
} from "../../db/collections.js";
import { COMPATIBLE_DONOR_GROUPS } from "../../lib/blood-compatibility.js";
import { findPage } from "../../lib/db/pagination.js";
import type { ApiMeta } from "../../lib/http/response.js";
import { loadActiveDonors } from "../../lib/users.js";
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

// Public registered donor search: only consenting profiles of active donor
// accounts match. Compatibility is expanded server-side with the trusted map.
export async function searchRegisteredDonors(
  query: SearchDonorsQuery,
): Promise<{ items: PublicRegisteredDonor[]; meta: ApiMeta }> {
  const activeDonors = await loadActiveDonors();
  const activeIds = [...activeDonors.keys()];
  if (activeIds.length === 0) {
    return {
      items: [],
      meta: { page: query.page, limit: query.limit, total: 0 },
    };
  }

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

  // Loads one page of consenting profiles plus the total; active donor
  // identity supplies the display name/image without exposing private fields.
  const { docs, meta } = await findPage(
    userProfiles(),
    filter,
    query,
    { createdAt: -1, _id: -1 },
  );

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

  return { items, meta };
}
