import { auth } from "../../config/auth.js";
import {
  userProfiles,
  type AccountStatus,
  type BloodGroup,
  type UserProfile,
  type UserRole,
} from "../../db/collections.js";
import type { AuthContext } from "../../types/auth.js";
import type { UpdateProfileInput } from "./user.validation.js";

// Shape returned to the dashboard: profile fields plus safe identity fields
// taken from the Better Auth user, so name/email are never stored twice.
export type ProfileResponse = {
  id: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: AccountStatus;
  isBlocked: boolean;
  bloodGroup: BloodGroup;
  district: string;
  upazila: string;
  phone: string | null;
  donorSearchConsent: boolean;
  lastDonationDate: string | null;
  createdAt: string;
  updatedAt: string;
};

type Identity = {
  name: string;
  email: string;
  image: string | null;
};

// Builds the API response from the stored profile and the auth identity.
function toProfileResponse(
  profile: UserProfile,
  identity: Identity,
): ProfileResponse {
  return {
    id: profile._id.toHexString(),
    userId: profile.userId,
    name: identity.name,
    email: identity.email,
    image: identity.image,
    avatarUrl: identity.image,
    role: profile.role,
    status: profile.status,
    isBlocked: profile.status === "blocked",
    bloodGroup: profile.bloodGroup,
    district: profile.district,
    upazila: profile.upazila,
    phone: profile.phone,
    donorSearchConsent: profile.donorSearchConsent,
    // Derived from the donations history once that module exists.
    lastDonationDate: null,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

// Reads the caller's profile straight from the request context loaded by
// `authenticate`, so no extra database round trip is needed.
export function getMyProfile(context: AuthContext): ProfileResponse {
  return toProfileResponse(context.profile, context);
}

// Updates the editable profile fields. Identity fields (name, image) and the
// signup copies of bloodGroup/district/upazila go through Better Auth so both
// records stay in sync; the rest is a targeted `$set` on the profile document.
export async function updateMyProfile(
  context: AuthContext,
  input: UpdateProfileInput,
  headers: Headers,
): Promise<ProfileResponse> {
  const authUpdate: Record<string, unknown> = {};
  if (input.name !== undefined) authUpdate.name = input.name;
  if (input.avatarUrl !== undefined) authUpdate.image = input.avatarUrl || null;
  if (input.bloodGroup !== undefined) authUpdate.bloodGroup = input.bloodGroup;
  if (input.district !== undefined) authUpdate.district = input.district;
  if (input.upazila !== undefined) authUpdate.upazila = input.upazila;

  if (Object.keys(authUpdate).length > 0) {
    await auth.api.updateUser({ body: authUpdate, headers });
  }

  const profileUpdate: Partial<UserProfile> = {};
  if (input.bloodGroup !== undefined) profileUpdate.bloodGroup = input.bloodGroup;
  if (input.district !== undefined) profileUpdate.district = input.district;
  if (input.upazila !== undefined) profileUpdate.upazila = input.upazila;
  if (input.phone !== undefined) profileUpdate.phone = input.phone;
  if (input.donorSearchConsent !== undefined) {
    profileUpdate.donorSearchConsent = input.donorSearchConsent;
  }

  if (Object.keys(profileUpdate).length > 0) {
    profileUpdate.updatedAt = new Date();
    await userProfiles().updateOne(
      { userId: context.userId },
      { $set: profileUpdate },
    );
  }

  const freshProfile = await userProfiles().findOne({ userId: context.userId });
  const profile = freshProfile ?? context.profile;

  return toProfileResponse(profile, {
    name: input.name ?? context.name,
    email: context.email,
    image:
      input.avatarUrl !== undefined
        ? input.avatarUrl || null
        : context.image,
  });
}
