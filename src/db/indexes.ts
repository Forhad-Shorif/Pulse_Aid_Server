import {
  donationRequests,
  donations,
  donorAvailability,
  userProfiles,
} from "./collections.js";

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
        createdAt: -1,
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

  // Donation history is read by donor (newest first), protected by one
  // commitment per donor per request, and queried by request owner status.
  await donations().createIndexes([
    {
      key: { donorUserId: 1, createdAt: -1, _id: -1 },
      name: "donor_recent",
    },
    {
      key: { requestId: 1, donorUserId: 1 },
      name: "request_donor_unique",
      unique: true,
    },
    {
      key: { requestOwnerUserId: 1, status: 1, createdAt: -1 },
      name: "owner_status_recent",
    },
  ]);

  // Availability posts are read by owner and by the public directory, which
  // only considers active posts that explicitly opted into contact sharing.
  await donorAvailability().createIndexes([
    { key: { donorUserId: 1, createdAt: -1 }, name: "donor_recent" },
    {
      key: {
        status: 1,
        consentToShowContact: 1,
        bloodGroup: 1,
        district: 1,
        upazila: 1,
        createdAt: -1,
      },
      name: "public_active_consent",
    },
  ]);

  console.log("Database indexes are ready");
}
