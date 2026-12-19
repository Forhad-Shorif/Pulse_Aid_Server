import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";

import { auth } from "../config/auth.js";
import {
  isAccountStatus,
  isUserRole,
  userProfiles,
  type UserRole,
} from "../db/collections.js";
import { AppError } from "../lib/errors/app-error.js";
import type { AuthContext } from "../types/auth.js";

// Verifies the Better Auth session cookie and loads the caller's profile.
// Role and account status come from the session's DB-backed user document,
// never from client input.
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!session) {
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "Please log in again to continue.",
      );
    }

    const profile = await userProfiles().findOne({ userId: session.user.id });
    if (!profile) {
      throw new AppError(
        403,
        "PROFILE_MISSING",
        "Your account setup is incomplete. Please contact support.",
      );
    }

    const user = session.user as typeof session.user & {
      role?: unknown;
      status?: unknown;
      phone?: unknown;
    };

    req.auth = {
      userId: session.user.id,
      email: session.user.email,
      name: session.user.name,
      image: session.user.image ?? null,
      // Unknown values fail closed: donor is the lowest role, blocked denies writes.
      role: isUserRole(user.role) ? user.role : "donors",
      status: isAccountStatus(user.status) ? user.status : "blocked",
      phone: typeof user.phone === "string" && user.phone ? user.phone : null,
      profile,
    };
    next();
  } catch (error) {
    next(error);
  }
}

// Guards a route to the listed roles and blocks every write from a blocked
// account. Calling it with no roles means "any active signed-in user".
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const context = req.auth;
    if (!context) {
      next(new AppError(401, "UNAUTHORIZED", "Please log in again to continue."));
      return;
    }
    if (context.status === "blocked") {
      next(
        new AppError(
          403,
          "ACCOUNT_BLOCKED",
          "Your account is blocked. Please contact support.",
        ),
      );
      return;
    }
    if (roles.length > 0 && !roles.includes(context.role)) {
      next(
        new AppError(
          403,
          "FORBIDDEN",
          "You are not allowed to perform this action.",
        ),
      );
      return;
    }
    next();
  };
}

// Narrowing helper so controllers can read `req.auth` without repeating the
// non-null check on every handler.
export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Please log in again to continue.");
  }
  return req.auth;
}
