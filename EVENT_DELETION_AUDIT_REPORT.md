# Checkpoint 10 – Event deletion audit report

Event deletion is fixed and verified for event-owned gallery data. Payment records are retained, not deleted, because they hold financial history and the product has no separate payment archive.

## 1. Files changed and functions modified

- `app/lib/studio/event-deletion.ts` — added `deleteOwnedEventData`, `EventCleanupError`, `abortOpenUpload`, `deleteRefs`, `rememberOpenUpload`
- `app/lib/platform.ts` — `deleteEvent` now calls `deleteOwnedEventData` and returns success only after that cleanup finishes
- `app/admin/(studio)/events/[eventId]/settings/page.tsx` — the owner Delete confirmation shows the API error and does not leave the page when cleanup fails
- `tests/api/event-deletion.test.ts` — added
- `tests/api/authorization.test.ts` — owner event deletion of a non-mock storage key now expects failure and the event to remain
- `package.json` — added `test:event`

Clear-records, staff upload membership, logout token handling, and permanent client deletion were not changed. Photo deletion was not changed.

## 2. Event data relationships

Owner deletion is `DELETE /api/admin/events/[eventId]`, handled by `deleteEvent`. The settings screen asks the owner to confirm, then calls that route. Staff do not see the button. The server still requires an authenticated owner and an existing event.

An event document lives in `events/{eventId}` and points at `clientId`. These records belong to that event:

| Record | Where it lives | Storage |
| --- | --- | --- |
| Photos | `events/{id}/assets` | R2 object `key`; an unfinished multipart upload also has `uploadId` |
| Upload lookup | `uploadAssets` where `eventId` matches | R2 object `key` |
| Selections | `events/{id}/selections` | none |
| Favourites | `events/{id}/favourites` | none |
| Folders | `events/{id}/subGalleries` | none |
| Members | `events/{id}/members` | none |
| Download history | `events/{id}/downloadHistory` | none |
| Idempotency | `events/{id}/uploadIdempotency` | none |
| Album proof | `events/{id}/albums` | R2 object `designKey` when present |
| Album revisions | `events/{id}/albumRevisions` | R2 object `key` |
| Album projects | `albumProjects` where `eventId` matches, plus `pages` | R2 object `imageKey` on each page |
| Download jobs | `downloadJobs` where `eventId` matches | signed URLs only, no stored file |
| Event notices | `adminNotifications` with this `eventId`, or `reminderId` plus a link to `/events/{id}` | none |
| Album notices | `clientPortalNotifications` whose `albumId` is this event or one of its album projects | none |

These records can mention an event but are not deleted with it:

| Record | Why it stays |
| --- | --- |
| `events/{id}/payments` | Amount, method, reference, receipt number, and who recorded it. Receipt HTML is generated from the record. A `receiptKey`, when present, is also left in storage. |
| `activityLogs` | Studio audit history. No retention rule says to remove it with the gallery. |
| `notifications` and `clients/{id}/communications` | Outbound message log. |
| `clients/{id}/documents` | Client files. An optional `eventId` only tags the document. |
| `clients`, `users`, `clientRecords` | The client account and preserved business record. |
| `adminReminders` | Studio reminders. They are not event documents. |
| Other events, their galleries, album projects, and download jobs | Not owned by the deleted event. |

Permanent client deletion uses a separate path and was not changed.

## 3. Deleted, preserved, or archived

Deleted after storage cleanup succeeds:

- The event document
- Assets, selections, favourites, folders, members, download history, album proofs, album revisions, and upload idempotency
- Upload lookups, download jobs, and album projects with their pages for this event only
- Admin and client-portal notices that point at this event or its album projects
- The R2 objects and unfinished multipart uploads named by those gallery, album, and upload records

Preserved:

- Payment documents, under `events/{id}/payments`, including after the parent event document is gone. Firestore keeps that subcollection. They were not copied into a new archive collection because none exists.
- Payment receipt files
- Activity logs, outbound notifications, client communications, and client documents
- The client, other events, and unrelated galleries

Nothing is archived into a new collection. Payment deletion is waiting for approval if a different retention rule is wanted.

## 4. Storage failures and timeouts

Cleanup lists the event-owned keys, aborts an unfinished multipart upload when one is recorded, then deletes each object with the same missing-object check used for photos. A missing object counts as removed. Any other storage error, including a timeout, stops the operation before Firestore records are removed. The response is **503** with “The event files could not be removed. The event and its records were kept.” The response does not contain `deleted: true`.

## 5. Partial failure and retry

Firestore and R2 cannot commit together. Storage is finished first. Database records are removed only after that, and the event document is removed last. Payments are never part of the delete list.

If a database delete fails after storage succeeded, the event document stays and the response is **503** with “Event cleanup did not finish. The event was kept so it can be deleted again.” A retry treats keys that are already gone as missing, skips records that are already gone, and still refuses to delete payments or any record whose `eventId` is different. Queries are limited to this event. Entire collections are not cleared.

## 6. New tests and results

`tests/api/event-deletion.test.ts`: **5 passed, 0 failed.**

- Owner delete removes the event and the confirmed child records, including a photo whose file is already missing
- Storage failure keeps the event, photo, favourite, and payment, and does not report success
- Storage timeout keeps the event, photo, and album
- A failed attempt followed by a retry cleans up the rest without removing the payment or an unrelated event
- Staff receive 403 and signed-out requests receive 401

## 7. Total regression results

| Suite | Result |
| --- | --- |
| New event deletion | 5 passed, 0 failed |
| Existing photo deletion | 6 passed, 0 failed |
| Existing behaviour | 4 passed, 0 failed |
| Existing enquiry | 7 passed, 0 failed |
| Existing authorization | 4 passed, 0 failed |
| Existing navigation | 2 passed, 0 failed |
| Total | 28 passed, 0 failed |

The existing owner authorization event used a storage key outside the test mock. That delete now correctly returns 503 and leaves the event in place. The test expectation was updated to match.

## 8. TypeScript, build, and lint

- TypeScript: `tsc --noEmit` passed
- Production build: `npm run build` passed on Next.js 16.5.2
- Lint: exit 1, **23 errors and 13 warnings**

The 23 errors are the same findings as before this checkpoint: 22 `react-hooks/set-state-in-effect` and 1 `react-hooks/refs`. No new lint finding was added and none were hidden. Rules were not suppressed.

## 9. Remaining risks and limitations

- Payment rows stay under the deleted event id. They are not moved to a ledger collection. Deleting or exporting them needs a separate decision.
- Activity logs, message logs, and client documents that mention the event also stay. Their files are not removed.
- A timeout can mean the file was already removed while the database record is kept. The next successful delete removes the record once storage reports the file missing.
- A file uploaded after the key list is collected, during the same delete, can be left behind. The event is still removed only after the keys collected for that attempt are removed.
- Permanent client deletion still has its own storage cleanup and was not part of this change.
- The delete button was checked through the API. A signed-in browser click of the confirmation was not run.
- The production build wrote `.next` while the development server on port 3000 stayed running.

## 10. Verification status

Event-owned gallery cleanup is fully fixed and verified in the isolated environment. Payment history is intentionally retained.

R2 was mocked. Preflight reported that no S3 client was created, the project was `dusk-dawn-test`, and port 3000 was not used. Production Firebase and production R2 were not accessed. The test server at http://127.0.0.1:3100 served the tests. Nothing was deployed.
