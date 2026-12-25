import { z } from "zod";

import { BLOOD_GROUPS } from "../../db/collections.js";

// Admin can fill Personal & Additional Details from the profile dialog; these
// stay private to the owner and are read-only visible to admins via info view.
const personalDetailsSchema = z.object({
  profession: z.string().trim().min(1).max(80),
  organization: z.string().trim().max(120),
  dateOfBirth: z.string().trim().min(1).max(20),
  gender: z.string().trim().max(40),
  emergencyContact: z.string().trim().min(1).max(30),
  nationalId: z.string().trim().max(40),
  presentAddress: z.string().trim().min(1).max(200),
  permanentAddress: z.string().trim().max(200),
  bio: z.string().trim().max(500),
});

// Only self-editable fields are accepted. Email, password and role stay
// server-owned and are stripped if a client sends them.
export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80)
    .optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  district: z.string().trim().min(1).max(60).optional(),
  upazila: z.string().trim().min(1).max(60).optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  avatarUrl: z.string().trim().max(500).optional(),
  donorSearchConsent: z.boolean().optional(),
  personalDetails: personalDetailsSchema.optional(),

  // Sent by the current profile form but not stored here yet: last donation
  // date comes from the donations history and availability from donorAvailability.
  lastDonationDate: z.string().trim().max(40).optional(),
  donorAvailability: z.string().trim().max(500).optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
