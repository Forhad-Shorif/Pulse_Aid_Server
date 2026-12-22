import { z } from "zod";

import { BLOOD_GROUPS } from "../../db/collections.js";
import {
  optionalQueryBoolean,
  optionalQueryEnum,
  optionalQueryText,
  paginationQueryFields,
} from "../../lib/validation/common.js";

// Public registered donor search. At least one location/blood filter is
// required so a bare request can never dump the whole consented directory.
export const searchDonorsQuerySchema = z
  .object({
    bloodGroup: optionalQueryEnum(BLOOD_GROUPS),
    district: optionalQueryText(60),
    upazila: optionalQueryText(60),
    includeCompatible: optionalQueryBoolean(),
    ...paginationQueryFields(12),
  })
  .refine(
    (query) => Boolean(query.bloodGroup || query.district || query.upazila),
    {
      message: "Choose a blood group, district, or upazila to search donors.",
    },
  );

export type SearchDonorsQuery = z.infer<typeof searchDonorsQuerySchema>;
