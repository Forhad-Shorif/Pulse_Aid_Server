import { APIError } from "better-auth/api";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { betterAuth } from "better-auth";

import { getMongoClient } from "../db/client.js";
import { BLOOD_GROUPS, type BloodGroup, userProfiles } from "../db/collections.js";
import { env, trustedOrigins } from "./env.js";

const mongoClient = getMongoClient();

// Single Better Auth instance for the whole backend. Identity, password,
// sessions and session-visible user fields stay here; role/status are server-owned
// fields and are never accepted from a client claim.
export const auth = betterAuth({
  appName: "PulseAid",
  baseURL: env.BETTER_AUTH_URL,
  basePath: "/api/auth",
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins,
  // Vercel frontend and backend live on different origins, so production
  // cookies must be Secure + SameSite=None; local HTTP stays Lax.
  advanced: {
    defaultCookieAttributes:
      env.NODE_ENV === "production"
        ? { sameSite: "none", secure: true }
        : { sameSite: "lax", secure: false },
  },
  database: mongodbAdapter(mongoClient.db(env.MONGODB_DB_NAME), {
    client: mongoClient,
    // Standalone local MongoDB has no replica set, so multi-document transactions
    // stay off until the deployment supports them.
    transaction: false,
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  user: {
    // Every session returns these fields with the user automatically. Signup-only
    // fields are writable inputs; role/status belong to the server.
    additionalFields: {
      bloodGroup: { type: "string", required: true, input: true },
      district: { type: "string", required: true, input: true },
      upazila: { type: "string", required: true, input: true },
      role: {
        type: "string",
        required: false,
        input: false,
        defaultValue: "donors",
      },
      status: {
        type: "string",
        required: false,
        input: false,
        defaultValue: "active",
      },
      phone: {
        type: "string",
        required: false,
        input: true,
        defaultValue: null,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Rejects malformed location/blood data before any account is stored.
        before: async (user) => {
          const bloodGroup = user.bloodGroup;
          if ( typeof bloodGroup !== "string" || !BLOOD_GROUPS.includes(bloodGroup as BloodGroup)) {
            throw new APIError("BAD_REQUEST", {
              message: "Please choose a valid blood group.",
            });
          }
          if (typeof user.district !== "string" || !user.district.trim()) {
            throw new APIError("BAD_REQUEST", {
              message: "Please choose your district.",
            });
          }
          if (typeof user.upazila !== "string" || !user.upazila.trim()) {
            throw new APIError("BAD_REQUEST", {
              message: "Please choose your upazila.",
            });
          }
        },
        // Creates the donor profile once per account. The upsert keeps repeated
        // hook runs from producing a duplicate or throwing.
        after: async (user) => {
          const now = new Date();
          await userProfiles().updateOne(
            { userId: user.id },
            {
              $setOnInsert: {
                userId: user.id,
                bloodGroup: user.bloodGroup as BloodGroup,
                district: String(user.district).trim(),
                upazila: String(user.upazila).trim(),
                donorSearchConsent: false,
                createdAt: now,
                updatedAt: now,
              },
            },
            { upsert: true },
          );
        },
      },
    },
  },
});
