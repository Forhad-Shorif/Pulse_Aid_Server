import { z } from "zod";

import { BLOOD_GROUPS } from "../../db/collections.js";

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).max(50).default(12),
);

const bloodGroupFilter = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.enum(BLOOD_GROUPS).optional(),
);

const textFilter = (max: number) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const booleanFlag = z.preprocess((value) => {
  if (value === "" || value === undefined || value === null) return undefined;
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  return value;
}, z.boolean().optional());

// Public registered donor search. At least one location/blood filter is
// required so a bare request can never dump the whole consented directory.
export const searchDonorsQuerySchema = z
  .object({
    bloodGroup: bloodGroupFilter,
    district: textFilter(60),
    upazila: textFilter(60),
    includeCompatible: booleanFlag,
    page: pageParam,
    limit: limitParam,
  })
  .refine(
    (query) => Boolean(query.bloodGroup || query.district || query.upazila),
    {
      message: "Choose a blood group, district, or upazila to search donors.",
    },
  );

export type SearchDonorsQuery = z.infer<typeof searchDonorsQuerySchema>;
