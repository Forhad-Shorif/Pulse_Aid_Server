import type { AccountStatus, BloodGroup, UserProfile, UserRole } from "../db/collections.js";

// Authenticated request context resolved on the server: Better Auth user fields
// (including the DB-backed role/status) plus the donor profile row.
export type AuthContext = {
  userId: string;
  email: string;
  name: string;
  image: string | null;
  role: UserRole;
  status: AccountStatus;
  phone: string | null;
  profile: UserProfile;
};

export type { AccountStatus, BloodGroup, UserProfile, UserRole };
