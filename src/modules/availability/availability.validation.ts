import { z } from "zod";

import { AVAILABILITY_STATUSES, BLOOD_GROUPS } from "../../db/collections.js";

const PHONE_PATTERN = /^[+\d][\d\s-]{5,19}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Fields shared by create and edit. Contact details are optional in the body
// but required by the form; visibility stays off until the donor opts in.
const availabilityFields = {
  bloodGroup: z.enum(BLOOD_GROUPS),
  availableTime: z
    .string()
    .trim()
    .min(2, "Tell patients when you are available.")
    .max(120),
  district: z.string().trim().min(1, "Choose a district.").max(60),
  upazila: z.string().trim().min(1, "Choose an upazila.").max(60),
  area: z
    .string()
    .trim()
    .min(2, "Enter a nearby area or landmark.")
    .max(200),
  phone: z
    .string()
    .trim()
    .regex(PHONE_PATTERN, "Enter a valid phone or WhatsApp number."),
  email: z
    .string()
    .trim()
    .max(120)
    .regex(EMAIL_PATTERN, "Enter a valid email address."),
  note: z.string().trim().max(500, "Keep the note within 500 characters."),
  consentToShowContact: z.boolean(),
};

// Create body: status is server-owned (`active`) and contact sharing defaults
// to private when the donor does not explicitly opt in.
export const createAvailabilitySchema = z.object({
  ...availabilityFields,
  note: availabilityFields.note.optional().default(""),
  consentToShowContact: availabilityFields.consentToShowContact
    .optional()
    .default(false),
});

// Edit/pause body: only changed fields are sent; at least one is required.
export const updateAvailabilitySchema = z
  .object({
    ...availabilityFields,
    status: z.enum(AVAILABILITY_STATUSES),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const availabilityIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid availability id");

const pageParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).default(1),
);

const limitParam = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().min(1).max(50).default(12),
);

const bloodGroupFilter = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.enum(BLOOD_GROUPS).optional(),
);

const textFilter = (max: number) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const booleanFlag = z.preprocess((value) => {
  if (value === "" || value === undefined || value === null) return undefined;
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  return value;
}, z.boolean().optional());

// Public live availability filters; active status and contact consent are
// always enforced server-side, never taken from the client.
export const listPublicAvailabilityQuerySchema = z.object({
  bloodGroup: bloodGroupFilter,
  district: textFilter(60),
  upazila: textFilter(60),
  includeCompatible: booleanFlag,
  page: pageParam,
  limit: limitParam,
});

export type CreateAvailabilityInput = z.infer<
  typeof createAvailabilitySchema
>;
export type UpdateAvailabilityInput = z.infer<
  typeof updateAvailabilitySchema
>;
export type ListPublicAvailabilityQuery = z.infer<
  typeof listPublicAvailabilityQuerySchema
>;
