# Checkpoint 14 – Permanent client deletion

Owner deletion now removes the login, profile, galleries, photos, albums, and portal notifications. Payments, receipt files, activity logs, and client documents stay. A failed or timed-out storage delete keeps the database rows so the same request can be retried.

The retention choice was confirmed before this change: keep the ledger that event deletion already keeps. The Client Record still does not store amounts, so it is not a substitute for the payment documents.

## Original behaviour

`permanentlyDeleteClient` disabled the Auth user, then deleted every collected storage key, including payment `receiptKey` values and client-document keys. Any storage error stopped the database phase, but the response was HTTP 200 with `success: false`. A missing object was not treated as success, and a timeout was not distinguished from a refused delete.

After storage reported success, the function deleted event subcollections, including `payments`, plus documents, communications, staff notes, and `activityLogs`. It then removed the client even when a later database step had failed. A retry then returned “Client was not found” while events or files could remain. Album revisions and the per-client activity copy were outside that cleanup.

The dialog did not mention payments, receipts, activity, or documents. The saved Client Record stores the name, bride, groom, email, phone, wedding date, status, and former client id. It does not store an amount, method, reference, or receipt number.

## New deletion behaviour

Only an active studio owner can call `DELETE /api/admin/clients/{clientId}/permanent`. The body must repeat the client name. Staff, clients, and missing tokens are rejected before any delete.

The account is disabled first. If that disable fails for a reason other than the Auth user already being gone, nothing else is deleted.

Storage is removed before database rows. The keys are the profile photo, gallery files, album designs, album revisions, album-page images, and upload objects for that client’s events. `deleteStoredObject` treats a missing object as success. Any other storage error, including a timeout, returns **503** with “The client files could not be removed. The client and its records were kept.” The profile, galleries, payments, documents, and activity stay. The account remains disabled, and the client id still exists, so the same confirmation can be sent again.

Database cleanup runs only after storage succeeds. It removes galleries, album projects, download jobs, upload rows, portal notifications, admin alerts for those events, staff notes, and communications. It does not remove:

- `events/{id}/payments`, including amount, method, reference, receipt number, and any `receiptKey`
- receipt files
- `clients/{id}/documents`, including invoices, agreements, and stored receipts
- `activityLogs` and `clients/{id}/activity`
- `clientRecords`
- `enquiries`, including rows linked by `convertedClientId`
- `adminReminders`, which have no client id

If a database step fails, the response is **503** with “Client cleanup did not finish. The client was kept so it can be deleted again.” The profile is still there, so a retry continues. Storage keys that are already gone count as missing.

When that cleanup finishes, one Client Record is saved or updated, the Auth user and `users/{id}` are removed, and the client profile document is deleted last. Subcollections that were kept, including documents, activity, and payments, remain after the parent document is gone. Success is HTTP 200 with `success: true` and does not claim that payments or documents were removed.

Queries are limited to this client id or this client’s event ids. Another client’s profile, events, and files are not selected.

The delete dialog now says that payments, receipt files, activity, and client documents stay on record. That sentence was checked in the browser on port 3100: the owner opened the dialog, the sentence was visible, and Cancel closed it without deleting the client.

## Files and functions changed

- `app/lib/studio/permanent-delete.ts` — `permanentlyDeleteClient`, `storagePlan`, `removeOperationalRecords`
- `app/components/panel/delete-client-dialog.tsx` — retention sentence
- `tests/api/permanent-client-deletion.test.ts` — added
- `tests/e2e/permanent-dialog.spec.ts` — added
- `package.json` — added `test:permanent`

Logout and the earlier event-deletion payment rule were not changed.

## Tests and results

| Test | Result |
| --- | --- |
| Signed-out request is 401; staff and client requests are 403; the client remains | Passed |
| A mismatched name is 400 and deletes nothing | Passed |
| Storage failure and timeout return 503, do not report success, and keep the client, photo, and payment | Passed |
| Retry after the failed storage delete removes the gallery and keeps the payment, receipt key, document, activity, and enquiry | Passed |
| Owner delete removes the login, profile, gallery, album, and portal notification, keeps the payment, document, and activity, and leaves another client in place | Passed |
| Delete dialog states the retained records and Cancel closes it | Passed |

New tests: 6 passed, 0 failed.

## Total regression results

| Suite | Result |
| --- | --- |
| New permanent-deletion tests | 6 passed |
| Existing API, unit, navigation, and logout tests | 55 passed |
| Total | 61 passed, 0 failed |

Preflight reported that the server on port 3100 accepted an Auth emulator token for `dusk-dawn-test`, that R2 did not create an S3 client, and that port 3000 was not used. Storage calls in the tests used the local mock prefixes. Nothing was deployed.

## TypeScript, build, and lint

- TypeScript `tsc --noEmit`: passed
- Production build (`next build`, Next.js 16.5.2): passed
- Lint: exit 1, 23 errors and 13 warnings

The lint totals are unchanged: 22 `react-hooks/set-state-in-effect` errors, 1 `react-hooks/refs` error, and 13 warnings. The deletion files added no findings. No rule was suppressed.

## Remaining limitations

A storage timeout can mean the file was removed while the database row is kept. The next attempt treats a missing object as success and continues.

The Auth user is disabled before storage cleanup. A failed attempt leaves that person unable to sign in until a later attempt finishes, or until an owner re-enables the account.

Payments and documents remain in their original locations after the parent client or event document is gone. There is still no separate ledger screen for a deleted client. Receipt HTML is generated from the payment document. A `receiptKey`, when one is stored, is left in storage.

Staff notes and communications are removed with the profile. They are not part of the retained ledger. Linked enquiries stay.

If the final profile delete fails after the Auth user is already gone, the client document is still present and the same request can be sent again.
