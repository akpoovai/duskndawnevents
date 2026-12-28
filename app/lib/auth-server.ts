import "server-only";

import { mapInfrastructureError, ServiceUnavailableError } from "./infrastructure-errors";
import { adminAuth, adminDb } from "./firebase-admin";

export { ServiceUnavailableError } from "./infrastructure-errors";

const UNAUTHORIZED_MESSAGE = "Missing or invalid authorization token.";

const INVALID_TOKEN_CODES = new Set([
  "auth/argument-error",
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/invalid-id-token",
]);

export class UnauthorizedError extends Error {
  readonly status = 401;

  constructor() {
    super(UNAUTHORIZED_MESSAGE);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;

  constructor(message: string) {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class InvalidEventIdError extends Error {
  readonly status = 400;

  constructor() {
    super("Invalid event ID.");
    this.name = "InvalidEventIdError";
  }
}

export type AuthenticatedUser = {
  uid: string;
  email?: string;
  authTime: number;
};

export type EventMembershipRole = "owner" | "editor";

export type EventUploadAccess = {
  user: AuthenticatedUser;
  eventId: string;
  staff: {
    role: "owner" | "staff";
    status: "active";
  };
  membership: {
    role: EventMembershipRole;
  };
};

const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function bearerToken(request: Request): string {
  const match = /^Bearer\s+(\S+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match) {
    throw new UnauthorizedError();
  }
  return match[1];
}

function isInvalidTokenError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  return INVALID_TOKEN_CODES.has(String((error as { code: unknown }).code));
}

export async function requireAuthenticatedUser(request: Request): Promise<AuthenticatedUser> {
  const token = bearerToken(request);

  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    const authTime = Number(decoded.auth_time);
    return {
      uid: decoded.uid,
      email: decoded.email,
      authTime: Number.isFinite(authTime) ? authTime : 0,
    };
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "auth/user-disabled") throw new ForbiddenError("This account is inactive.");
    if (error instanceof UnauthorizedError || isInvalidTokenError(error) || code.startsWith("auth/")) {
      throw new UnauthorizedError();
    }
    throw mapInfrastructureError(error) ?? new ServiceUnavailableError("Authentication is temporarily unavailable.");
  }
}

function assertEventId(eventId: string): asserts eventId is string {
  if (typeof eventId !== "string" || !EVENT_ID_PATTERN.test(eventId)) {
    throw new InvalidEventIdError();
  }
}

function isMembershipRole(role: unknown): role is EventMembershipRole {
  return role === "owner" || role === "editor";
}

export async function requireEventUploadAccess(
  request: Request,
  eventId: string,
): Promise<EventUploadAccess> {
  const user = await requireAuthenticatedUser(request);
  assertEventId(eventId);

  const eventSnapshot = await adminDb.collection("events").doc(eventId).get();
  if (!eventSnapshot.exists) throw new ForbiddenError("Event upload access is required.");

  const [userSnapshot, membershipSnapshot] = await Promise.all([
    adminDb.collection("users").doc(user.uid).get(),
    adminDb.collection("events").doc(eventId).collection("members").doc(user.uid).get(),
  ]);

  const staffRecord = userSnapshot.data();
  if (!userSnapshot.exists || (staffRecord?.role !== "staff" && staffRecord?.role !== "owner") || staffRecord?.status !== "active") {
    throw new ForbiddenError("Active staff access is required.");
  }

  if (staffRecord.role === "owner") {
    return {
      user,
      eventId,
      staff: { role: "owner", status: "active" },
      membership: { role: "owner" },
    };
  }

  const membershipRole = membershipSnapshot.data()?.role;
  if (!membershipSnapshot.exists || !isMembershipRole(membershipRole)) {
    throw new ForbiddenError("Event upload access is required.");
  }

  return {
    user,
    eventId,
    staff: {
      role: staffRecord.role === "owner" ? "owner" : "staff",
      status: "active",
    },
    membership: {
      role: membershipRole,
    },
  };
}
