import "server-only";

import { currentSession } from "../platform";
import { ForbiddenError } from "../auth-server";

export async function requireStaffSession(request: Request) {
  const session = await currentSession(request);
  if (session.role !== "staff" && session.role !== "owner") throw new ForbiddenError("Active staff access is required.");
  return session;
}

export async function requireClientSession(request: Request) {
  const session = await currentSession(request);
  if (session.role !== "client") throw new ForbiddenError("Client access is required.");
  return session;
}