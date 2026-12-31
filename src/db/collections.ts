import { ObjectId } from "mongodb";
import { getDb } from "./client.js";

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const;

export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export const USER_ROLES = ["donors", "volunteers", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = ["active", "blocked"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

// Narrowing guards keep values read from the auth user document inside the
// allowed sets instead of trusting arbitrary database strings.
export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

export function isAccountStatus(value: unknown): value is AccountStatus {
  return (
    typeof value === "string" &&
    (ACCOUNT_STATUSES as readonly string[]).includes(value)
  );
}

// Optional private profile details collected from the donor profile dialog.
export interface PersonalDetails {
  profession: string;
  organization: string;
  dateOfBirth: string;
  gender: string;
  emergencyContact: string;
  nationalId: string;
  presentAddress: string;
  permanentAddress: string;
  bio: string;
}

// Donor-specific application data. Identity, role, status and phone live on the
// Better Auth user document (additionalFields); this collection holds the rest.
export interface UserProfile {
  _id: ObjectId;
  userId: string;
  bloodGroup: BloodGroup;
  district: string;
  upazila: string;
  donorSearchConsent: boolean;
  personalDetails?: PersonalDetails | null;
  createdAt: Date;
  updatedAt: Date;
}

// Lifecycle of a blood request. `inprogress` is stored as one word; API
// responses expose `in_progress` so the dashboard tabs stay readable.
export const REQUEST_STATUSES = [
  "pending",
  "inprogress",
  "done",
  "canceled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

// A donor's blood request. Requester identity is snapshotted for history, while
// the Better Auth user record stays the canonical identity source.
export interface DonationRequest {
  _id: ObjectId;
  requesterUserId: string;
  requesterNameSnapshot: string;
  requesterEmailSnapshot: string;
  recipient: {
    name: string;
    bloodGroup: BloodGroup;
    district: string;
    upazila: string;
  };
  hospital: { name: string; address: string };
  donationDate: Date;
  donationTime: string;
  message: string;
  status: RequestStatus;
  acceptedDonorUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

// Typed accessors keep collection names in one place, so modules never repeat
// string literals and a rename only touches this file.
// The physical collection is `User_Profile` (created and maintained in Compass).
export function userProfiles() {
  return getDb().collection<UserProfile>("User_Profile");
}

// Commitment lifecycle of a donor against one blood request.
export const DONATION_STATUSES = ["inprogress", "done", "canceled"] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

// One donor's commitment to one request. Request details stay in
// `Donations_Request`; this document is the immutable history anchor.
export interface Donation {
  _id: ObjectId;
  requestId: ObjectId;
  donorUserId: string;
  requestOwnerUserId: string;
  status: DonationStatus;
  acceptedAt: Date;
  completedAt: Date | null;
  canceledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// Requests live in the `Donations_Request` collection, matching the database
// naming used in Compass.
export function donationRequests() {
  return getDb().collection<DonationRequest>("Donations_Request");
}

// Commitments/history live in the `Donations` collection.
export function donations() {
  return getDb().collection<Donation>("Donations");
}

export const AVAILABILITY_STATUSES = ["active", "paused"] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

// A donor's voluntary readiness post. Contact details are only public when
// the donor opted in, the post is active, and the donor account is active.
export interface DonorAvailability {
  _id: ObjectId;
  donorUserId: string;
  bloodGroup: BloodGroup;
  availableText: string;
  district: string;
  upazila: string;
  area: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  note: string | null;
  status: AvailabilityStatus;
  consentToShowContact: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Availability posts live in the `Donor_Availability` collection.
export function donorAvailability() {
  return getDb().collection<DonorAvailability>("Donor_Availability");
}

export const CAMP_STATUSES = [
  "draft",
  "published",
  "completed",
  "canceled",
] as const;
export type CampStatus = (typeof CAMP_STATUSES)[number];

// A volunteer-announced blood donation camp. `priorityGroups` is either every
// blood group or an explicit list; the public feed only shows published camps.
export interface BloodCamp {
  _id: ObjectId;
  createdByUserId: string;
  title: string;
  district: string;
  upazila: string;
  venue: string;
  priorityGroups: BloodGroup[] | "all";
  eventDate: Date;
  startTime: string;
  endTime: string;
  instructions: string | null;
  status: CampStatus;
  createdAt: Date;
  updatedAt: Date;
}

// Camps live in the Compass `Blood_Camps` collection.
export function bloodCamps() {
  return getDb().collection<BloodCamp>("Blood_Camps");
}

// One donor's attendance interest in a published blood camp. A unique index on
// `(campId, donorUserId)` keeps repeated clicks idempotent.
export interface CampInterest {
  _id: ObjectId;
  campId: ObjectId;
  donorUserId: string;
  createdAt: Date;
}

// Camp attendance interest lives in `Camp_Interests`.
export function campInterests() {
  return getDb().collection<CampInterest>("Camp_Interests");
}

export const ANNOUNCEMENT_CATEGORIES = [
  "emergency_alert",
  "safety_guideline",
  "hospital_notice",
  "general_update",
] as const;
export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

export const ANNOUNCEMENT_PRIORITIES = ["high", "normal"] as const;
export type AnnouncementPriority = (typeof ANNOUNCEMENT_PRIORITIES)[number];

export const ANNOUNCEMENT_AUDIENCES = ["all", "donor", "volunteer"] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

export const ANNOUNCEMENT_STATUSES = [
  "draft",
  "published",
  "archived",
] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

// Important notice published by a volunteer. Donors only see active,
// published notices matching their audience.
export interface Announcement {
  _id: ObjectId;
  createdByUserId: string;
  title: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  body: string;
  audience: AnnouncementAudience;
  status: AnnouncementStatus;
  publishAt: Date;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// Notices live in the `Announcements` collection.
export function announcements() {
  return getDb().collection<Announcement>("Announcements");
}

export const THREAD_CATEGORIES = [
  "general_help",
  "volunteer_request",
  "camp",
  "report_escalation",
  "verification_request",
  "admin_support",
] as const;
export type ThreadCategory = (typeof THREAD_CATEGORIES)[number];

export const THREAD_STATUSES = ["open", "closed"] as const;
export type ThreadStatus = (typeof THREAD_STATUSES)[number];

// Message conversation thread visible only to its participants. Target
// volunteers/admins are added to `participantIds` when the thread is created.
export interface MessageThread {
  _id: ObjectId;
  participantIds: string[];
  subject: string;
  category: ThreadCategory;
  relatedResource: { type: string; id: ObjectId } | null;
  status: ThreadStatus;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
  deletedByUserId?: string | null;
}

// Individual message inside a thread. `readBy` tracks per-user read state.
export interface Message {
  _id: ObjectId;
  threadId: ObjectId;
  senderUserId: string;
  body: string;
  readBy: { userId: string; readAt: Date }[];
  createdAt: Date;
  deletedAt?: Date | null;
  deletedByUserId?: string | null;
}

// Threads live in `Message_Threads`; messages live in the Compass `Message`.
export function messageThreads() {
  return getDb().collection<MessageThread>("Message_Threads");
}

export function messages() {
  return getDb().collection<Message>("Message");
}

// What: collection/type for public contact form submissions.
// Why: volunteer review desk needs a durable moderation queue separate from chat.
// How: stores trimmed form fields plus review and soft-delete metadata.
export const CONTACT_MESSAGE_STATUSES = ["new", "reviewed"] as const;
export type ContactMessageStatus = (typeof CONTACT_MESSAGE_STATUSES)[number];

export interface ContactMessage {
  _id: ObjectId;
  name: string;
  email: string;
  message: string;
  status: ContactMessageStatus;
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  deletedAt: Date | null;
  deletedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// Public inquiries live in `contactMessages`.
export function contactMessages() {
  return getDb().collection<ContactMessage>("contactMessages");
}

// What: collection/type for public community reviews.
// Why: home page must show only admin-approved stories, never raw submissions.
// How: stores reviewer details, moderation status and audit metadata.
export const REVIEW_ROLES = ["donor", "recipient", "volunteer", "other"] as const;
export type ReviewRole = (typeof REVIEW_ROLES)[number];

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface Review {
  _id: ObjectId;
  name: string;
  role: ReviewRole;
  district: string;
  bloodGroup: BloodGroup;
  rating: number;
  review: string;
  status: ReviewStatus;
  // Signed-in author id for ownership; guest submissions and legacy rows keep null.
  authorUserId: string | null;
  likedBy: string[];
  moderatedByUserId: string | null;
  moderatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// Community reviews live in `reviews`.
export function reviews() {
  return getDb().collection<Review>("reviews");
}

export const REPORT_TARGET_TYPES = [
  "user",
  "donationRequest",
  "bloodCamp",
  "announcement",
  "message",
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_CATEGORIES = [
  "misleading_information",
  "abuse",
  "safety",
  "spam",
  "other",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_STATUSES = [
  "submitted",
  "under_review",
  "escalated",
  "resolved",
  "dismissed",
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

// A community report routed to the volunteer review queue. Volunteers can
// verify/escalate or dismiss; Admin owns final resolution later.
export interface Report {
  _id: ObjectId;
  reporterUserId: string;
  targetType: ReportTargetType;
  targetId: string;
  category: ReportCategory;
  details: string;
  status: ReportStatus;
  assignedVolunteerId: string | null;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
}

// Reports live in the Compass `Reports` collection.
export function reports() {
  return getDb().collection<Report>("Reports");
}

export const PAYMENT_PROVIDERS = ["sslcommerz", "stripe"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_TRANSACTION_STATUSES = [
  "initiated",
  "pending",
  "successful",
  "failed",
  "canceled",
  "refunded",
] as const;
export type PaymentTransactionStatus =
  (typeof PAYMENT_TRANSACTION_STATUSES)[number];

// Donor details captured at checkout. Guest payments keep this verifiable
// snapshot, while user-owned payments also store name/email from the account.
export interface PaymentDonor {
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
}

// Gateway transaction lifecycle only. Card data and raw provider payloads are
// intentionally not part of the stored model or admin DTOs.
export interface PaymentTransaction {
  _id: ObjectId;
  userId: string | null;
  donor: PaymentDonor;
  provider: PaymentProvider;
  providerTransactionId: string;
  amountPoisha: number;
  currency: "BDT";
  status: PaymentTransactionStatus;
  verifiedAt: Date | null;
  providerReference: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// Payment transactions live in `paymentTransactions` per Docs/07.
export function paymentTransactions() {
  return getDb().collection<PaymentTransaction>("paymentTransactions");
}

export const FUNDING_STATUSES = ["successful", "refunded"] as const;
export type FundingStatus = (typeof FUNDING_STATUSES)[number];

// Verified contribution ledger; one entry per successful payment transaction.
// Donor name/image are stored as a public-safe snapshot; contact details stay
// only on the payment transaction and are never exposed in the public ledger.
export interface Funding {
  _id: ObjectId;
  userId: string | null;
  paymentTransactionId: ObjectId;
  gateway: PaymentProvider;
  donorName: string;
  donorImage: string | null;
  amountPoisha: number;
  currency: "BDT";
  status: FundingStatus;
  createdAt: Date;
}

// Verified funding ledger entries live in `fundings` per Docs/07.
export function fundings() {
  return getDb().collection<Funding>("fundings");
}

// Append-only admin/security audit record. Metadata must never contain
// passwords, tokens, secrets or unnecessary personal details.
export interface AuditLog {
  _id: ObjectId;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  requestId: string;
  createdAt: Date;
}

// Audit history lives in `auditLogs`; the module only inserts records.
export function auditLogs() {
  return getDb().collection<AuditLog>("auditLogs");
}
