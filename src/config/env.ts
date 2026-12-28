import "dotenv/config";
import { z } from "zod";

// Values left blank in the env template (`KEY=`) must behave like "not set",
// otherwise the defaults below would never apply.
const blankToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema);

// Reads the database name from the MongoDB URI path (`.../dbname?opts`).
// Missing means the driver's own default database is used, exactly like a plain
// Better Auth MongoDB setup.
function databaseNameFromUri(uri: string): string | null {
  const match = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

const envSchema = z
  .object({
    NODE_ENV: blankToUndefined(
      z.enum(["development", "test", "production"]).default("development"),
    ),
    PORT: blankToUndefined(z.coerce.number().int().positive().default(8000)),

    // Frontend origin used for CORS and Better Auth trusted origins.
    NEXT_PUBLIC_APP_BASE_URL: blankToUndefined(
      z.string().url().default("http://localhost:3000"),
    ),

    MONGODB_CONNECTION_STRING: z
      .string()
      .min(1, "MONGODB_CONNECTION_STRING is required"),

    // Server-side ImageBB key (named NEXT_PUBLIC_ in the env template). It is
    // only ever read on the server and never forwarded to the browser.
    NEXT_PUBLIC_IMGBB_API_KEY: blankToUndefined(z.string().optional()),

    // Payment gateway settings stay optional so incomplete payment config only
    // disables checkout at request time instead of breaking unrelated routes.
    PAYMENT_PROVIDER: blankToUndefined(
      z
        .string()
        .default("sslcommerz")
        .transform((value) => value.trim().toLowerCase()),
    ),
    PAYMENT_STORE_ID: blankToUndefined(z.string().optional()),
    PAYMENT_STORE_PASSWORD: blankToUndefined(z.string().optional()),
    PAYMENT_SUCCESS_URL: blankToUndefined(z.string().url().optional()),
    PAYMENT_FAIL_URL: blankToUndefined(z.string().url().optional()),
    PAYMENT_CANCEL_URL: blankToUndefined(z.string().url().optional()),
    PAYMENT_IPN_URL: blankToUndefined(z.string().url().optional()),
    PAYMENT_IS_LIVE: blankToUndefined(
      z
        .enum(["true", "false"])
        .transform((value) => value === "true")
        .default(false),
    ),
    // Stripe stays optional so SSLCommerz keeps working when Stripe is unset.
    STRIPE_SECRET_KEY: blankToUndefined(z.string().optional()),
    STRIPE_WEBHOOK_SECRET: blankToUndefined(z.string().optional()),

    BETTER_AUTH_SECRET: blankToUndefined(z.string().optional()),
    BETTER_AUTH_URL: blankToUndefined(
      z.string().url().default("http://localhost:8000"),
    ),
    BETTER_AUTH_TRUSTED_ORIGINS: blankToUndefined(z.string().default("")),

    JWT_ISSUER: blankToUndefined(z.string().optional()),
    JWT_AUDIENCE: blankToUndefined(z.string().optional()),

    LOG_LEVEL: blankToUndefined(z.string().default("info")),

    // Public chatbot stays off until explicitly enabled; missing provider
    // settings never stop the API from starting.
    CHATBOT_ENABLED: blankToUndefined(
      z.enum(["true", "false"]).transform((value) => value === "true").default(false),
    ),
    CHATBOT_PROVIDER: blankToUndefined(z.string().default("google")),
    CHATBOT_API_KEY: blankToUndefined(z.string().optional()),
    CHATBOT_MODEL: blankToUndefined(z.string().optional()),
    CHATBOT_API_BASE_URL: blankToUndefined(z.string().optional()),
    CHATBOT_TIMEOUT_MS: blankToUndefined(
      z.coerce.number().int().positive().max(120000).default(45000),
    ),
    CHATBOT_MAX_OUTPUT_TOKENS: blankToUndefined(
      z.coerce.number().int().positive().max(4096).default(512),
    ),
    CHATBOT_MAX_INPUT_CHARS: blankToUndefined(
      z.coerce.number().int().min(1).max(4000).default(2000),
    ),
    CHATBOT_RATE_LIMIT_WINDOW_MS: blankToUndefined(
      z.coerce.number().int().positive().default(60000),
    ),
    CHATBOT_RATE_LIMIT_MAX: blankToUndefined(
      z.coerce.number().int().positive().default(10),
    ),
  })
  .superRefine((value, ctx) => {
    // Production must never fall back to Better Auth's throwaway development secret.
    if (value.NODE_ENV === "production" && !value.BETTER_AUTH_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "BETTER_AUTH_SECRET is required in production",
      });
    }
  });

// Parses process.env once and stops the process with readable messages when invalid.
function loadEnv() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error("Invalid environment configuration:");
    console.error(
      result.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("\n"),
    );
    process.exit(1);
  }
  return result.data;
}

const parsed = loadEnv();

export const env = {
  ...parsed,
  // URI database name wins; otherwise the fixed application database is used so
  // Better Auth creates its collections inside it on first write.
  MONGODB_DB_NAME: databaseNameFromUri(parsed.MONGODB_CONNECTION_STRING) ?? "Pulse_Aid",
};

// Extra origins (comma separated) are merged with the frontend origin for CORS
// and Better Auth's trusted-origin check, so both always stay in sync.
export const trustedOrigins = [
  ...new Set(
    [env.NEXT_PUBLIC_APP_BASE_URL, ...env.BETTER_AUTH_TRUSTED_ORIGINS.split(",")]
      .map((origin) => origin.trim())
      .filter(Boolean),
  ),
];
