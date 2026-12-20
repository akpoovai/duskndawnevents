# Album final approval protection

Final approval is now a locked state. Send for client review cannot undo it. Only an owner can reopen it, and a reopen clears the approval and every page approval so the client has to review the album again.

No delivery, download, email, or printing work was added. Nothing was deployed. Tests used the local emulators, project `dusk-dawn-test`, and port 3100. Production Firebase and Cloudflare R2 were not called. The development server on port 3000 was left running.

## Files and functions changed

- `sendAlbumForClientReview` in `app/lib/studio/album-projects.ts`. Rejects a finally approved album before any write. The send update no longer sets `finalApprovedAt` or `finalApprovedVersion`.
- `reopenAlbumApproval` in the same file. Owner-only at the route. Requires a finally approved album and a reason. Clears the approval fields, sets review back to `awaiting_client_review`, resets every page to `awaiting_review`, and writes an `album_reopened` activity row. Page image keys, revision numbers, and `feedbackHistory` are not rewritten.
- `POST /api/admin/albums/[albumId]/actions`. Staff may still send an album that is not finally approved, and may still set a production status. Reopen requires `session.role === "owner"`. An unknown action returns 400.
- `POST /api/client/albums/[albumId]`. An unknown action returns 400 instead of a generic server failure. Final approval and page actions are otherwise unchanged.
- `app/admin/(studio)/albums/[albumId]/page.tsx`. Hides Send for client review while the album is finally approved. Shows Reopen approval only to an owner. Shows “Final approval is locked. Only an owner can reopen it.”
- `ACTIVITY_COPY` in `app/lib/studio/client-hub.ts`. Adds the label for `album_reopened`.
- `tests/api/album-approval-protection.test.ts`. New API coverage.

## Approval-state behaviour

These are the routes that can change album review status:

| Route | Who | Effect |
| --- | --- | --- |
| `POST /api/admin/albums/{id}/actions` `send_for_review` | Staff or owner | Sends a draft or in-review album to the client. Refuses a finally approved album. |
| `POST /api/admin/albums/{id}/actions` `reopen` | Owner only | Clears final approval and resets page approvals. |
| `POST /api/client/albums/{id}` `approve` or `request_changes` | Owning client | Updates one page and derives the album status. Refuses a finally approved album. |
| `POST /api/client/albums/{id}` `final_approval` | Owning client | Sets `finally_approved` only when every page is approved. |
| `POST /api/admin/albums/{id}/pages` `complete` | Staff or owner | Can change page and review status before approval. Refuses a finally approved album. |
| `DELETE /api/admin/albums/{id}/pages/{pageId}` and page reorder | Staff or owner | Refuses a finally approved album. |

`PATCH /api/admin/albums/{id}` still edits the title and internal description. It does not change review status or the approval timestamps. `production` still requires final approval and does not clear it.

### Before

Send for client review was available after approval. It set `finalApprovedAt` and `finalApprovedVersion` back to null and returned the album to `awaiting_client_review`. Any staff member could call reopen. Reopen set the status to `reopened` and cleared the album timestamps, but left each page `approved`, so the client did not have a fresh review.

### After

A finally approved album, or an album that still has `finalApprovedAt`, cannot be sent for review. The error is “This album is finally approved. An owner must reopen it before it can be sent for review.” The rejected call does not change `finalApprovedAt`, `finalApprovedVersion`, `reviewVersion`, or page status.

Final approval still requires every page to be `approved`. It records `reviewStatus: finally_approved`, `finalApprovedAt`, `finalApprovedVersion` equal to the current `reviewVersion`, and `productionStatus: not_started`. It does not change gallery download permission.

An authorized reopen:

- requires the album to be `finally_approved`
- requires a non-empty reason
- sets `reviewStatus` to `awaiting_client_review`
- clears `finalApprovedAt` and `finalApprovedVersion`
- stores `reopenedAt` and `reopenReason`
- sets `productionStatus` back to `not_started` and keeps `productionHistory`
- sets every page to `awaiting_review`, with `approvedAt` and `changesRequestedAt` cleared
- keeps the title, internal description, `reviewVersion`, `sentForReviewAt`, image keys, page revision numbers, and `feedbackHistory`
- keeps existing activity rows and adds `album_reopened`
- notifies the client in the portal bell that the album was reopened for review

The client then sees “Awaiting client review”, with every page awaiting review. Approving every page again reaches `awaiting_final_approval`, and final approval can be recorded again.

Checked in the isolated admin UI on port 3100: an owner sees the lock message and Reopen approval, and does not see Send for client review. A staff member sees the lock message and does not see Reopen or Send. After the owner reopens the album, staff see “Awaiting client review” and Send for client review returns. The disposable album used for that check was removed from the emulator.

## Owner and staff permissions

- Staff and owner can send an album that is not finally approved.
- Staff and owner receive the same 400 if they send a finally approved album. Neither call clears the timestamps.
- Staff reopen returns 403 “Owner access is required.”
- Owner reopen succeeds when a reason is present. A blank reason returns 400 and leaves the approval in place.
- A client, another client, or a signed-out caller cannot call the admin action route. A client action named `reopen` on the client route returns 400 “Unknown action.” and does not change the album.
- A client cannot approve or request changes on a page while the album is finally approved.
- Another client cannot give final approval.

## New tests and results

`tests/api/album-approval-protection.test.ts` added 6 tests:

- Final approval is rejected while a page is unapproved, and the approval fields stay empty.
- Final approval is recorded only after every page is approved, including `finalApprovedAt` and `finalApprovedVersion`.
- Staff and owner send-for-review calls are rejected after approval and do not clear the timestamps or page approvals.
- Signed-out callers, clients, staff, and an empty owner reason cannot change the locked approval.
- An owner reopen resets every page, keeps the revision comment, image, revision number, title, description, and the original `album_finally_approved` activity row.
- The client reads `awaiting_client_review`, approves the pages again, and can record final approval again. The original revision comment is still in `feedbackHistory`.

All 6 passed.

## Regression results

Isolated preflight passed: Auth and Firestore emulators on `127.0.0.1`, project `dusk-dawn-test`, R2 disabled, and port 3000 not used by the test runner.

- Vitest: 73 passed (14 files), including the previous 67 and the 6 new tests.
- Playwright: 15 passed.
- Total: 88 passed. The previous baseline was 82.

## TypeScript, build, and lint

- `npx tsc --noEmit`: passed.
- `npm run build`: passed. Next.js 16.5.2, 64 static pages. This was a local build, not a deploy.
- Lint: 23 errors and 12 warnings. The error count is unchanged. The warning count dropped by one because the unused `reopenReason` state was removed with the reopen button. No lint rule was suppressed.

## Remaining limitations

- After approval, the admin page still shows page upload, replace, reorder, and delete. Completing, deleting, or reordering is still rejected by the API. Presign is not rejected, so an unused upload URL can still be issued.
- Staff can still click the production statuses after approval. Those clicks do not undo approval, release downloads, or send email.
- Reopen is the only way back from final approval. It asks for a reason and does not keep the old status name `reopened`; the client-facing status is “Awaiting client review”.
- The older single-design album on each event is unchanged and is not this approval lock.
- Album events still use the in-app portal bell. They do not send email.
