import { userProfiles } from "./collections.js";

// Creates the indexes the profile queries depend on. Safe to run on every boot:
// MongoDB ignores an index that already exists with the same definition.
export async function ensureIndexes(): Promise<void> {
  // Earlier builds kept role/status on the profile; drop that outdated index so
  // the updated key pattern can be created on existing databases.
  try {
    await userProfiles().dropIndex("donor_search");
  } catch {
    // Missing on a fresh database.
  }

  await userProfiles().createIndexes([
    { key: { userId: 1 }, name: "userId_unique", unique: true },
    {
      key: {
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
