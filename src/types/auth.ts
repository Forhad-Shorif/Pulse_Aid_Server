import type { AccountStatus, BloodGroup, UserProfile, UserRole } from "../db/collections.js";

// Authenticated request context resolved on the server: Better Auth identity
// plus the authoritative profile row (role/status) from MongoDB.
export type AuthContext = {
  userId: string;
  email: string;
  name: string;
  image: string | null;
  profile: UserProfile;
};

export type { AccountStatus, BloodGroup, UserProfile, UserRole };
