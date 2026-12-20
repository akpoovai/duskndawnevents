# Checkpoint 13 – Secure logout and Firebase token revocation

Admin and Client logout now revoke the signed-in account’s Firebase refresh tokens before the browser treats sign-out as complete. A copied ID token is rejected by protected server routes after that revocation. The issue is fixed and verified on the Firebase emulators.

## Original logout behaviour

Both portals called `signOut` on the browser Firebase Auth instance. That cleared the local browser session and sent the user to the matching login page. It did not call Firebase Admin revocation.

Protected routes already verified bearer tokens with `verifyIdToken(token, true)`. That check can reject a revoked token, but logout never revoked anything, so a copied ID token stayed usable until it expired, about one hour.

Admin and Client login both use `signInPortal` and `GET /api/session`. There is no Next.js middleware. Admin routes, client routes, and uploads all reach `requireAuthenticatedUser` in `app/lib/auth-server.ts`, either directly or through `currentSession`, `requireStaff`, `requireOwner`, `requireClient`, or `requireEventUploadAccess`. Both portals therefore already shared one verification mechanism. They did not share a revocation step, because revocation was not invoked.

## New logout and revocation flow

Log out still starts in the portal shell. The browser takes the current account’s ID token and sends `POST /api/session/logout` with that bearer token. The server verifies the token and uses only the uid inside it. A uid in the body or query is ignored.

`revokeAuthenticatedSession` then calls `adminAuth.revokeRefreshTokens` for that account. Firebase applies this to every session for the account, including other devices. The success body is `{ "revoked": true }` and does not include the token, the uid, or Firebase credentials. The browser calls `signOut` only after that response, then replaces the page with `/admin/login` or `/client/login`.

If revocation throws, the route returns 503 and `Sign-out could not revoke this account's server sessions. You are still signed in.` The browser stays on the protected page, leaves the Log out button usable, and shows that sentence. It does not claim that server-side revocation succeeded.

If the logout request itself is 401, the token is already missing, invalid, or revoked. This browser still clears its local Firebase user, because that token cannot be used here. The response is not treated as a new successful revocation. A request with no token returns 401 and does not revoke any account.

Every later protected request still uses `verifyIdToken(token, true)`. The Admin SDK compares the token’s `auth_time` with the account’s `tokensValidAfterTime` and rejects tokens issued for a sign-in that started before revocation.

Signing in to the wrong portal still only signs out locally. A staff account that opens the client login is not revoked. Normal login through `signInPortal` is unchanged. A new sign-in after a successful logout receives a new token and works.

## Admin and Client session handling

Both shells call the same `logout` function in `app/components/panel/portal.tsx`, and that function calls the same route. The account id always comes from the verified token, so a client cannot revoke a staff session and a staff member cannot revoke another account. The existing back-button flags in session storage are unchanged: they are set before the request and cleared if revocation fails.

Revocation covers the whole account. Another browser that is still open for the same account is rejected on its next server request. That other browser can keep a local Firebase user on screen until that request, or until someone logs out there.

## Files and functions changed

- `app/lib/auth-server.ts` — `requireAuthenticatedUser` still calls `verifyIdToken(token, true)` and now also returns `authTime`
- `app/lib/session-revocation.ts` — `SESSION_REVOCATION_FAILED`, `revocationWaitMs`
- `app/lib/studio/revoke-session.ts` — `revokeAuthenticatedSession`
- `app/api/session/logout/route.ts` — `POST`
- `app/components/panel/portal.tsx` — `logout`
- `app/admin/(studio)/shell.tsx` — admin `logOut`
- `app/client/(portal)/shell.tsx` — client `logOut`
- `playwright.config.ts` — browser tests receive the isolated emulator environment
- `package.json` — added `test:logout`; `test:navigation` stays on the original navigation file
- `tests/api/logout-revocation.test.ts` — added
- `tests/unit/session-revocation.test.ts` — added
- `tests/e2e/logout.spec.ts` — added

Permanent client deletion was not changed. Login, password reset, and role checks were not redesigned.

## Token revocation test results

| Test | Result |
| --- | --- |
| Copied admin token is rejected after logout | Passed |
| Copied client token is rejected after logout | Passed |
| Logout without a token returns 401 and leaves another account signed in | Passed |
| A body or query uid cannot revoke a different account | Passed |
| Failed revocation returns 503, does not report `revoked: true`, and leaves the token usable | Passed |
| A new owner login works after logout, and the old token stays rejected | Passed |
| Revocation waits until the next whole second, and caps that wait | Passed, 3 unit tests |
| Admin logout clears the browser Firebase user, returns to admin login, and the copied token gets 401 | Passed |
| Client logout clears the browser Firebase user, returns to client login, and the copied token gets 401 | Passed |
| A failed admin revocation stays on the studio page with the local user intact | Passed |

New tests: 12 passed, 0 failed.

## Total regression results

| Suite | Result |
| --- | --- |
| New logout tests | 12 passed |
| Existing API and unit tests | 41 passed |
| Existing navigation tests | 2 passed |
| Total | 55 passed, 0 failed |

Preflight on these runs reported that the server on port 3100 accepted an Auth emulator token for `dusk-dawn-test`, that R2 did not create an S3 client, and that port 3000 was not used. The existing process on port 3000 was left running. Nothing was deployed.

## TypeScript, build, and lint

- TypeScript `tsc --noEmit`: passed
- Production build (`next build`, Next.js 16.5.2): passed, including `/api/session/logout`
- Lint: exit 1, 23 errors and 13 warnings

The lint totals are unchanged: 22 `react-hooks/set-state-in-effect` errors, 1 `react-hooks/refs` error, and 13 warnings. No rule was suppressed. The logout files added no findings. The existing admin shell `react-hooks/exhaustive-deps` warning is now reported at `app/admin/(studio)/shell.tsx:113` because the logout error state was inserted above that effect.

## Remaining limitations

Firebase stores the revocation time in whole seconds. A token is rejected only when its `auth_time` is strictly earlier than that second. Logout waits until the next second when the current sign-in is still inside the revocation second, and that wait is capped at 2 seconds. A sign-in clock more than 2 seconds ahead of the server could survive one logout. Ordinary sessions are older than that and are covered immediately.

`revokeRefreshTokens` revokes every session for the account. Firebase Admin does not offer a separate call that revokes only the current device. Other open browsers are rejected on the server immediately, but their on-screen session remains until the next request.

`verifyIdToken` with the revocation check loads the account from Auth on each protected request. The JWT public-key cache does not skip that check, and this app does not cache the revocation time. A copied token can still be a well-formed JWT until it expires. Any verifier that omitted the revocation check would still accept it. The routes in this app do not omit it.

A failed revocation leaves the local session in place on purpose. Clearing only the browser would hide a token that still works.

## Verdict

The issue is fully fixed and verified for Admin and Client logout. A copied token stops working on protected server routes after a successful logout, a new login works, and a failed revocation is not reported as success. Production Firebase and Cloudflare R2 were not used by the tests. Nothing was deployed.
