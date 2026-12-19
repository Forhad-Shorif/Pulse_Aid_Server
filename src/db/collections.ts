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
export type UserRole = "donor" | "volunteer" | "admin";
export type AccountStatus = "active" | "blocked";

// Application profile for every user. Better Auth owns identity (name/email/image),
// this document owns role, status and donor-specific fields.
export interface UserProfile {
  _id: ObjectId;
  userId: string;
  role: UserRole;
  status: AccountStatus;
  bloodGroup: BloodGroup;
  district: string;
  upazila: string;
  phone: string | null;
  donorSearchConsent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Typed accessors keep collection names in one place, so modules never repeat
// string literals and a rename only touches this file.
export function userProfiles() {
  return getDb().collection<UserProfile>("userProfiles");
}
