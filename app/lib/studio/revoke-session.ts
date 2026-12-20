import "server-only";

import { requireAuthenticatedUser } from "../auth-server";
import { adminAuth } from "../firebase-admin";
import { PlatformError } from "../platform";
import { revocationWaitMs, SESSION_REVOCATION_FAILED } from "../session-revocation";

export async function revokeAuthenticatedSession(
  request: Request,
  revoke: (uid: string) => Promise<void> = (uid) => adminAuth.revokeRefreshTokens(uid),
) {
  const user = await requireAuthenticatedUser(request);
  const wait = revocationWaitMs(user.authTime);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  try {
    await revoke(user.uid);
  } catch {
    throw new PlatformError(503, SESSION_REVOCATION_FAILED);
  }
  return { revoked: true as const };
}
