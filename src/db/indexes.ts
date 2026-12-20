import { donationRequests, userProfiles } from "./collections.js";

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

  // Request indexes cover the three read patterns: owner history, public
  // pending directory by donation date, and status dashboards by newest first.
  await donationRequests().createIndexes([
    {
      key: { requesterUserId: 1, createdAt: -1, _id: -1 },
      name: "requester_recent",
    },
    {
      key: { status: 1, deletedAt: 1, donationDate: 1, _id: 1 },
      name: "public_pending",
    },
    {
      key: { status: 1, createdAt: -1, _id: -1 },
      name: "status_recent",
    },
  ]);

  console.log("Database indexes are ready");
}
