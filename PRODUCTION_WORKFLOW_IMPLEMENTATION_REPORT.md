# Production workflow implementation

Production now moves one stage at a time, and Delivered is refused unless every album page file can be verified. Final approval still does not print the album or release downloads.

The required pages are the documents in `albumProjects/{albumId}/pages`. That is the album the client approved. Gallery originals are a separate set and are not part of this check. An album with no pages cannot be marked delivered.

## Files and functions changed

- `updateProductionStatus` and `verifyAlbumPagesForDelivery` in `app/lib/studio/album-projects.ts`. The status action now takes the staff or owner id. Each successful step appends `{ status, at, actorUid }` to `productionHistory`. Older history rows without an actor still load.
- `POST /api/admin/albums/[albumId]/actions`. The production action passes the signed-in staff or owner id. Clients still cannot call this route.
- `ALBUM_PRODUCTION_STATUS_LABELS` in `app/lib/panel-constants.ts`. `not_started` is “Ready for production”. `ready` is “Ready for delivery”.
- Admin album page and client album page. The track lists every stage. Only the next stage is a button. The client track is read-only and includes Ready for production.
- `app/lib/r2.ts`. In the test mock, a `dusk-r2-mock/timeout/` key now times out on Head as well as Delete. Production R2 is unchanged. Existing deletion tests still receive a storage failure and keep the records.

No email, WhatsApp, or download-permission code was added.

## Behaviour

The stored values are unchanged: `not_started`, `sent_for_printing`, `printing`, `ready`, `delivered`.

A finally approved album starts at Ready for production. Staff or an owner may advance only to the next value:

Ready for production → Sent for printing → Printing → Ready for delivery → Delivered

Skipping a stage or moving backward returns 400, “Production can only move to the next stage.” Repeating the current stage returns 400, “The album is already at this production stage.” Neither call writes history or a notification. A signed-out caller receives 401. A client receives 403.

A successful step records the time and the actor id, then writes one in-app notification. The message uses the display label. Sent for printing and Printing use `production_status`. Ready for delivery uses `album_ready`. Delivered uses `album_delivered`.

Before Delivered, the server lists the album’s pages and checks storage for each `imageKey`:

- No pages, or a page with no image key: 400, and the status stays Ready for delivery.
- The object is missing: 400, “could not be found in storage.”
- Storage times out or returns another error: 503, “The album images could not be verified.” The status is not changed.
- Every current page object exists: the album becomes Delivered.

`downloadsEnabled` and `downloadPermissionStatus` are not written. `finalApprovedAt` and `finally_approved` stay as they were. Reopening remains owner-only and still resets production to Ready for production.

Checked on the isolated admin page: after approval the heading reads “Approved · Ready for production”, and the only production button is “Sent for printing”. After that click the heading reads “Approved · Sent for printing”, the history line uses that label, and the only button is “Printing”.

## Tests and results

`tests/api/production-workflow.test.ts` added 3 tests. They cover the requested cases: the forward sequence, skipped and backward stages, a signed-out caller and a client, a duplicate submission, actor and timestamp, a page with no image, a missing stored file, a storage timeout, a verified delivery, unchanged download fields, and an intact final approval. R2 is the emulator mock. Records are disposable and removed afterward.

Isolated preflight passed: emulators on `127.0.0.1`, project `dusk-dawn-test`, R2 disabled, port 3100, and port 3000 not used by the tests.

- Vitest: 76 passed (15 files), including the previous 73 and these 3.
- Playwright: 15 passed.
- Total: 91 passed. The previous baseline was 88.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed. Next.js 16.5.2, 64 static pages. This was a local build, not a deploy.
- Lint: 23 errors and 12 warnings. The counts are unchanged. No rule was suppressed.

Production Firebase and Cloudflare R2 were not called.

## Remaining limitations

- There is no normal action to move production backward. An owner reopen clears the approval and sets production back to Ready for production. History from the earlier pass remains.
- File verification runs only on the Delivered step. Ready for delivery can be set while a later storage check would fail.
- Album spreads can still be viewed inline before delivery. That is not a gallery download.
- Gallery download permission is still a separate decision. Delivered does not grant it, and an already approved gallery download is not revoked.
- History written before this change has a time and no actor id.
- Album notifications are still in-app only.
