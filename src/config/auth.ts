import { APIError } from "better-auth/api";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { betterAuth } from "better-auth";
import { customSession } from "better-auth/plugins";

import { getMongoClient } from "../db/client.js";
import {
  BLOOD_GROUPS,
  type BloodGroup,
  userProfiles,
} from "../db/collections.js";
import { env, trustedOrigins } from "./env.js";

const mongoClient = getMongoClient();

// Single Better Auth instance for the whole backend. Identity, password and
// sessions stay here; role/status live in `userProfiles` and are never trusted
// from a client token.
export const auth = betterAuth({
  appName: "PulseAid",
  baseURL: env.BETTER_AUTH_URL,
  basePath: "/api/auth",
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins,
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
    // Extra registration fields travel with the sign-up request so the create
    // hook below can build the donor profile in the same call.
    additionalFields: {
      bloodGroup: { type: "string", required: true, input: true },
      district: { type: "string", required: true, input: true },
      upazila: { type: "string", required: true, input: true },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Rejects malformed location/blood data before any account is stored.
        before: async (user) => {
          const bloodGroup = user.bloodGroup;
          if (
            typeof bloodGroup !== "string" ||
            !BLOOD_GROUPS.includes(bloodGroup as BloodGroup)
          ) {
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
                role: "donor",
                status: "active",
                bloodGroup: user.bloodGroup as BloodGroup,
                district: String(user.district).trim(),
                upazila: String(user.upazila).trim(),
                phone: null,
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
  plugins: [
    // Official Better Auth plugin: adds the saved profile fields to every session
    // response, so the frontend `useSession()` already has role, blood group and
    // location without an extra API call.
    customSession(async ({ user, session }) => {
      const profile = await userProfiles().findOne({ userId: user.id });
      return {
        user: {
          ...user,
          role: profile?.role ?? "donor",
          status: profile?.status ?? "active",
          bloodGroup: profile?.bloodGroup ?? null,
          district: profile?.district ?? null,
          upazila: profile?.upazila ?? null,
          phone: profile?.phone ?? null,
          donorSearchConsent: profile?.donorSearchConsent ?? false,
        },
        session,
      };
    }),
  ],
});
