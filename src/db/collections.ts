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

// Donor-specific application data. Identity, role, status and phone live on the
// Better Auth user document (additionalFields); this collection holds the rest.
export interface UserProfile {
  _id: ObjectId;
  userId: string;
  bloodGroup: BloodGroup;
  district: string;
  upazila: string;
  donorSearchConsent: boolean;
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
