# Admin and Client Portal Workflow Test Report

Checkpoint 15. Disposable Firebase Auth and Firestore emulator data only. Project `dusk-dawn-test`. Server `http://127.0.0.1:3100`. Cloudflare R2 was mocked. Production Firebase, production R2, and real client accounts were not used. Port 3000 was not used. Nothing was deployed.

## Result

Every workflow below passed after four workflow fixes. The fixes are limited to mocked storage, document and album completion, and a disabled-account session error.

- New tests: 14 passed (10 API, 4 browser).
- Full regression: 75 passed, 0 failed. Vitest 65. Playwright 10.
- TypeScript: passed (`tsc --noEmit`, exit 0). The production build also typechecked.
- Production build: passed. Next.js 16.5.2, 64 static pages.
- Lint: 23 errors and 13 warnings, unchanged. No lint rules were suppressed. The changed files add no new lint findings. `app/lib/platform.ts` still has its existing unused-import warning.
- Port check: the suite talked to `127.0.0.1:3100` (listener pid 44907). The existing dev server on port 3000 (pid 34769) was left running.

## Fixes made so the workflows could be tested

1. Mocked photo upload could not be completed. Gallery keys are `events/{eventId}/originals/{assetId}.ext`. The disabled R2 client treated those keys as unavailable, and a successful mock head did not return a size, so `verifyStoredObject` always rejected the file. The disabled client now remembers an object when a single upload is prepared, returns that size and type on head, and returns not-found when the filename starts with `missing-`. A filename starting with `fail-` fails the head. The production S3 client is unchanged. Files: `app/lib/r2.ts`, `app/lib/uploads.ts`.

2. Document download, album-page viewing, and photo viewing called the real URL signer. That signer cannot run while R2 is disabled. Those three reads now head the mocked object and return `http://127.0.0.1:0/{key}` only when the object is present. A missing object returns 404. A storage failure returns 503. Production signing is unchanged. Files: `app/lib/platform.ts`, `app/lib/studio/documents.ts`, `app/lib/studio/album-projects.ts`.

3. Completing a document or album page wrote the database row even when no file existed. Completion now heads the object first. A missing file returns 400, "The file has not been uploaded yet.", and does not write the row. Files: `app/lib/studio/documents.ts`, `app/lib/studio/album-projects.ts`.

4. A token that had already been issued for an account later marked inactive returned HTTP 500, "Request failed." Firebase reports `auth/user-disabled`, and that code was not mapped. It now returns 403, "This account is inactive." File: `app/lib/auth-server.ts`.

Each fix is covered by the new workflow tests.

## 1. Authentication

| Scenario | Result |
| --- | --- |
| Admin login with the disposable owner password | Passed in the browser. Lands on `/admin/create-gallery`. |
| Client login with the password returned when the client was created | Passed in the browser. Lands on `/client`. |
| Wrong password for an existing admin | Passed. The form stays on `/admin/login` and shows "The email or password is incorrect." The Auth emulator also rejects the password. |
| Wrong password for an existing client | Passed. Same message, stays on `/client/login`. |
| Inactive account, token issued before deactivation | Passed after the fix. `GET /api/session` and `GET /api/client/home` return 403, "This account is inactive." |
| Inactive account, password login | Passed. The Auth emulator rejects the disabled user. The login form shows "The email or password is incorrect." It does not show the inactive sentence, because the client SDK fails before the session API runs. |
| Same token used twice | Passed. |
| Refresh token exchanged for a new ID token | Passed. The new token opens `/api/session`. |
| Logout | Passed. The API returns `{ revoked: true }`. The old token and the refreshed token then receive 401. A new password login works. The browser returns to the matching login page. |
| Protected page after logout, and while signed out | Passed. `/admin/create-gallery` returns to `/admin/login`. `/client` and a client gallery URL return to `/client/login`. |
| Reload while the admin is signed in | Passed. Log out remains available. |
| Signed-out API calls | Passed. `/api/session`, `/api/admin/clients`, and `/api/client/home` return 401. |
| Client token on an admin route | Passed. 403. |

## 2. Admin workflows

| Scenario | Result |
| --- | --- |
| Create a client | Passed. Staff can create the client. A second create with the same email returns 409. |
| View and edit client details | Passed. Phone and address updates are visible to the owner. The other client's phone stays unchanged. |
| Create a gallery and assign it to that client | Passed through `/api/admin/gallery-workflow`. The first call creates the gallery. The second call returns the same gallery with `created: false`. |
| Create and edit an event | Passed. Location and venue update to "Chapel Garden". A second event with the same client, name, and date returns 409, "This client already has an event with that name on this date." The other client's event is unchanged. |
| Upload several photos with mocked storage | Passed. Two owner photos and one staff photo complete. The presigned URL is `http://127.0.0.1:0/events/...`. Repeating the same idempotency key returns the same photo and does not increase the photo count. |
| Failed upload | Passed. `fail-photo.jpg` returns 400, "Uploaded file does not match the authorized upload." The asset status is `failed`. The photo count does not increase. A later good upload still completes. |
| Missing upload | Passed. `missing-photo.jpg` returns 400, "The file has not been uploaded yet." It is not marked completed. |
| View photos | Passed. Admin event detail and the client gallery list the completed photos. A completed record whose file was never stored returns 404, "Media was not found." |
| Delete a photo | Passed. Staff delete returns 403, "Owner access is required.", and the photo remains. Owner delete returns `{ deleted: true }`, removes that photo, and leaves the other photo in place. |
| Assign staff membership | Passed. Staff cannot assign themselves. An owner cannot assign a client: 400, "Choose an active staff account." The owner can assign the staff member as `editor`. That staff member can then upload. The staff member who creates an event is already a member and can upload to that event without a separate assignment. |
| Albums | Passed. Staff create an album, rename it, prepare one page, and send it for review. Before review the client receives 403. After review the client can open the page image URL. A missing page file returns 400 and does not create a page. |
| Enquiries | Passed. Two identical public submissions store one enquiry. Admin search finds it. Staff can mark it contacted and save an internal note. A client token receives 403. |
| Packages | Passed. Staff can create a package and see it in the list. A client token receives 403. |
| Client Records and global clear confirmation | Passed without clearing records. The owner can find the disposable record. Staff delete returns 403. Owner delete with confirm `CLEAR nope` returns 400, "Type CLEAR and the current record count to clear every client record." The record remains. The existing client-records suite still performs a real confirmed clear on emulator records only. |
| Owner versus staff | Passed. Staff can create and edit clients, create events, upload to an event they created or were assigned, manage albums, enquiries, and packages. Staff cannot delete a photo, assign membership, or clear client records. |

There is still no staff-assignment control in the event settings screen. Assignment remains the owner-only API added in Checkpoint 12.

## 3. Client workflows

| Scenario | Result |
| --- | --- |
| Login and dashboard | Passed in the browser. The client sees "Welcome" and the assigned gallery card. |
| Empty dashboard | Passed in the browser. A client with no gallery sees "No galleries yet." The API returns an empty gallery list. |
| Assigned galleries | Passed. The home list contains this client's two events, including the edited location "Chapel Garden", and does not contain the other client's event. |
| Albums and photographs | Passed in the API and in the browser. The gallery page shows the event name and the uploaded photo, not "Your Gallery Is Being Prepared". The reviewed album page returns a mocked image URL. |
| Favourites | Passed in the API and in the browser. On, off, and on again. The admin event detail shows the favourite. |
| Photo selection | Passed in the API and in the browser. Select, clear, and select again. The admin selection count is 1. Completing with confirm text `COMPLETE SELECTION` locks the gallery. A later selection change returns 403 and does not add the photo. |
| Documents | Passed. The client lists and downloads the agreement. The URL is the mocked local URL. The other client receives 404 for that download. |
| Download request | Passed. The request becomes pending. The owner approves it. A download before approval returns 403, "Download permission has not been approved for this gallery." The approved download returns the mocked URL. |
| Event details | Passed. The client gallery payload includes the edited location. The admin client page in the browser shows the client name. |
| One client cannot open another client's data | Passed in the API and in the browser. The other client receives 404, "Event was not found.", for the gallery and the photo, 403 for the album, and 404 for the document. Their own home list contains only their event, with selection count still 0. |
| Logout and revoked session | Passed in the API and in the browser. After logout, the old token is 401 and the protected gallery URL returns to `/client/login`. |

## 4. Data integrity

| Check | Result |
| --- | --- |
| Admin edits appear in the client portal | Passed. Location, selection count, and favourites match on both sides. |
| Unrelated client data | Passed. The other client's phone, event name, event document, and selection count stay unchanged. |
| Duplicate client email | Passed. 409, and no second account is required for the assertion. |
| Duplicate gallery assignment | Passed. The same gallery id is returned and `created` is false. |
| Duplicate event name and date | Passed. 409. The first event remains. |
| Duplicate photo idempotency key | Passed. Same asset id. Photo count stays 1 after the second completion. |
| Duplicate enquiry | Passed. Both responses are HTTP 201 `{ ok: true }`. The database count stays 1. The public response does not reveal that the second submission was ignored. |
| Empty state | Passed. A client with no events sees the empty dashboard. |
| Unauthorized actions | Passed. Signed-out calls are 401. Wrong-role calls are 403. Cross-client gallery and photo reads are 404, so the other client's ids are not confirmed. |
| Partial failure | Passed. A failed photo, a missing photo, a missing document, and a missing album page each return an error. The successful photo, document, and album page remain. The failed document and album page do not create records. A rejected photo delete leaves the photo in place. A wrong clear confirmation deletes nothing. |

## New tests

- `tests/api/portal-workflows.test.ts`: 10 tests. Authentication, client and gallery management, mocked upload success, failure, and missing file, owner and staff permissions, client gallery actions, documents, albums, enquiries, packages, and the clear-records confirmation.
- `tests/e2e/portal-workflows.spec.ts`: 4 tests. Signed-out redirects, invalid and inactive login, admin reload and logout, empty dashboard, client favourite and selection, and cross-client gallery denial.
- `package.json` script `test:workflows` runs those two files.

The previous 61 tests were run again with these 14. Vitest is 65 passed. Playwright is 10 passed. Total 75 passed, 0 failed.

## TypeScript, build, and lint

- `npx tsc --noEmit`: exit 0.
- `npm run build`: exit 0. Next.js 16.5.2. Compiled successfully, TypeScript finished, 64 static pages generated.
- `npx eslint .`: exit 1, 23 errors and 13 warnings. This is the same deferred set: 22 `react-hooks/set-state-in-effect`, 1 `react-hooks/refs`, plus 13 warnings. None of the workflow fixes were used to change those findings.

The production build writes `.next`. The test server uses `.next-test`, so the port 3100 server kept running. If the dev server on port 3000 shows a stale-cache glitch, that build is the reason. It was not stopped.

## Remaining limitations

- The mocked store does not receive file bytes. It records the authorized size and type when a single photo, document, or album page is prepared. Verification then checks that record. This is emulator-only.
- Large multipart uploads are still not mocked. `CreateMultipartUpload` fails closed. The tested photographs use the single-file path.
- Keys that are not under `events/`, `clients/`, or `album-projects/`, and that are not the existing `dusk-r2-mock/` fixtures, still fail with a storage error. Older photo-deletion tests depend on that.
- This workflow did not execute the global client-record wipe. It checked the staff denial and the wrong confirmation phrase. The older client-records tests still run the confirmed wipe against emulator records created by that suite.
- The inactive login screen uses the same incorrect-password message as a wrong password. The session API is the place that returns the specific inactive message.
- A failed photo keeps its idempotency key. A new key can upload successfully, which was tested. Reusing the failed key was not given its own assertion.
- Staff assignment, enquiry editing, package creation, album review, document download, and photo deletion were exercised through the API. The browser pass covered login, redirects, the admin client page, the client dashboard, the client gallery, favourite, selection, logout, and cross-client denial.
- No production data was read or deleted. Disposable emulator users and records created by this run are removed by the test cleanup.

## Recommended next checkpoint

Checkpoint 16 should click through the admin screens that this pass proved through the API: enquiry update, package list, album review, the client-records confirmation dialog, and owner photo deletion. It should also decide whether an inactive login should say "This account is inactive." instead of "The email or password is incorrect."

No further checkpoint was started.
