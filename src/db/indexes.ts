import { userProfiles } from "./collections.js";

// Creates the indexes the profile queries depend on. Safe to run on every boot:
// MongoDB ignores an index that already exists with the same definition.
export async function ensureIndexes(): Promise<void> {
  await userProfiles().createIndexes([
    { key: { userId: 1 }, name: "userId_unique", unique: true },
    {
      key: {
        role: 1,
        status: 1,
        donorSearchConsent: 1,
        bloodGroup: 1,
        district: 1,
        upazila: 1,
      },
      name: "donor_search",
    },
  ]);

  console.log("Database indexes are ready");
}
