import { z } from "zod";

const PHONE_PATTERN = /^[+\d][\d\s-]{5,19}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Guest checkout image URLs must come from ImageBB (uploaded through our own
// backend proxy); arbitrary remote URLs are rejected before storage.
export function isAllowedFundingImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    return (
      url.hostname === "i.ibb.co" ||
      url.hostname.endsWith(".ibb.co") ||
      url.hostname === "imgbb.com" ||
      url.hostname.endsWith(".imgbb.com")
    );
  } catch {
    return false;
  }
}

// Empty optional form inputs arrive as "" and behave like "not provided".
const optionalPhoneSchema = z
  .string()
  .trim()
  .max(30, "Phone number is too long.")
  .optional()
  .transform((value) => (value ? value : undefined))
  .refine(
    (value) => value === undefined || PHONE_PATTERN.test(value),
    "Enter a valid phone number.",
  );

const optionalImageSchema = z
  .string()
  .trim()
  .max(600, "Image URL is too long.")
  .optional()
  .transform((value) => (value ? value : undefined))
  .refine(
    (value) => value === undefined || isAllowedFundingImageUrl(value),
    "Image URL is invalid.",
  );

// Checkout body: gateway selects the provider (SSLCommerz remains the default
// for older clients), and guest details are only required when there is no
// signed-in session (enforced in the service).
export const fundingCheckoutSchema = z.object({
  amount: z.coerce
    .number()
    .int("Enter a whole amount.")
    .min(100, "The minimum contribution is ৳100.")
    .max(1_000_000, "The maximum contribution is ৳10,00,000."),
  gateway: z.enum(["sslcommerz", "stripe"]).default("sslcommerz"),
  guest: z
    .object({
      name: z
        .string()
        .trim()
        .min(2, "Please enter your full name.")
        .max(80, "Keep your name within 80 characters."),
      email: z
        .string()
        .trim()
        .toLowerCase()
        .max(120, "Email is too long.")
        .regex(EMAIL_PATTERN, "Enter a valid email address."),
      phone: optionalPhoneSchema,
      image: optionalImageSchema,
    })
    .optional(),
});

export type FundingCheckoutInput = z.infer<typeof fundingCheckoutSchema>;
