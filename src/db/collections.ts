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

// Typed accessors keep collection names in one place, so modules never repeat
// string literals and a rename only touches this file.
// The physical collection is `User_Profile` (created and maintained in Compass).
export function userProfiles() {
  return getDb().collection<UserProfile>("User_Profile");
}
