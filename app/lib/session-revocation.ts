export const SESSION_REVOCATION_FAILED =
  "Sign-out could not revoke this account's server sessions. You are still signed in.";

const MAX_REVOCATION_WAIT_MS = 2000;

export function revocationWaitMs(authTimeSeconds: number, now = Date.now()) {
  if (!Number.isFinite(authTimeSeconds)) return 0;
  const readyAt = (Math.floor(authTimeSeconds) + 1) * 1000;
  return Math.min(MAX_REVOCATION_WAIT_MS, Math.max(0, readyAt - now));
}
