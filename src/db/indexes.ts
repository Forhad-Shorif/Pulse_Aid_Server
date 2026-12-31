import {
  announcements,
  auditLogs,
  bloodCamps,
  campInterests,
  contactMessages,
  donationRequests,
  donations,
  donorAvailability,
  fundings,
  messageThreads,
  messages,
  paymentTransactions,
  reports,
  reviews,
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

  // Blood camps: public schedule reads published camps, owners manage their own.
  await bloodCamps().createIndexes([
    { key: { status: 1, eventDate: 1 }, name: "public_schedule" },
    { key: { createdByUserId: 1, createdAt: -1 }, name: "owner_recent" },
  ]);
  // One interest per donor per camp; donor history reads newest first.
  await campInterests().createIndexes([
    { key: { campId: 1, donorUserId: 1 }, name: "camp_donor_unique", unique: true },
    { key: { donorUserId: 1, createdAt: -1 }, name: "donor_recent" },
  ]);

  // Announcements: public feed filters published + audience, owners read own.
  await announcements().createIndexes([
    { key: { status: 1, audience: 1, publishAt: -1 }, name: "feed" },
    { key: { createdByUserId: 1, createdAt: -1 }, name: "owner_recent" },
  ]);

  // Messages: participant-scoped threads and message history per thread.
  await messageThreads().createIndexes([
    { key: { participantIds: 1, lastMessageAt: -1 }, name: "participant_recent" },
  ]);
  await messages().createIndexes([
    { key: { threadId: 1, createdAt: 1 }, name: "thread_history" },
  ]);

  // Public contact inquiries and community reviews feed their review queues.
  await contactMessages().createIndexes([
    { key: { status: 1, createdAt: -1 }, name: "status_recent" },
    { key: { createdAt: -1, _id: -1 }, name: "created_recent" },
  ]);
  await reviews().createIndexes([
    { key: { status: 1, createdAt: -1 }, name: "status_recent" },
    { key: { createdAt: -1, _id: -1 }, name: "created_recent" },
    { key: { authorUserId: 1, createdAt: -1 }, name: "author_recent" },
  ]);

  // Reports: own history, moderation queue, and assigned volunteer scope.
  await reports().createIndexes([
    { key: { reporterUserId: 1, createdAt: -1 }, name: "reporter_recent" },
    { key: { status: 1, createdAt: -1 }, name: "status_recent" },
    {
      key: { assignedVolunteerId: 1, status: 1, createdAt: -1 },
      name: "assignee_status_recent",
    },
  ]);

  // Safe payment metadata and verified funding ledger operational queries.
  await paymentTransactions().createIndexes([
    {
      key: { provider: 1, providerTransactionId: 1 },
      name: "provider_transaction_unique",
      unique: true,
    },
    { key: { userId: 1, createdAt: -1 }, name: "user_recent" },
  ]);
  await fundings().createIndexes([
    { key: { userId: 1, createdAt: -1 }, name: "user_recent" },
    {
      key: { paymentTransactionId: 1 },
      name: "payment_transaction_unique",
      unique: true,
    },
    { key: { status: 1, createdAt: -1 }, name: "status_recent" },
    {
      key: { status: 1, gateway: 1, createdAt: -1 },
      name: "status_gateway_recent",
    },
  ]);

  // Append-only audit history is read newest first by actor/target/action.
  await auditLogs().createIndexes([
    { key: { actorUserId: 1, createdAt: -1 }, name: "actor_recent" },
    {
      key: { targetType: 1, targetId: 1, createdAt: -1 },
      name: "target_recent",
    },
    { key: { action: 1, createdAt: -1 }, name: "action_recent" },
  ]);

  console.log("Database indexes are ready");
}
