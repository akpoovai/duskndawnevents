# Album approval and production readiness

Inspection only. No product code, tests, environment files, or deployments were changed. Production Firebase and Cloudflare R2 were not called. The test server on port 3100 and the development server on port 3000 were left running.

Status words used below:

- **Implemented** means the current code performs the behaviour.
- **Tested** means an existing automated test exercises it. The Checkpoint 16 baseline remains 82 tests (Vitest 67, Playwright 15), with TypeScript and the production build passing, and lint unchanged at 23 errors and 13 warnings. This inspection did not re-run that suite.
- **Untested** means the code path exists and no current test or this inspection executed it.
- **Unavailable** means there is no product behaviour for it.

The workflow in this report is the multi-page album in `albumProjects`. A second, older single-design album still exists on each event (`events/{eventId}/albums`). Creating an event still creates that older record. It is not the Admin Albums review, and final approval of an album project does not update it.

## 1. Album workflow map

| Step | What the product does | Status |
| --- | --- | --- |
| Album creation | Admin creates an album with a client, an event that belongs to that client, and a title. It starts as `draft`, `productionStatus: not_started`, `reviewVersion: 1`, hidden from the client, `finalApprovedAt: null`, and zero pages. An activity row `album_created` is written. No email is sent. | Implemented. Creation, the hidden state, and a draft title change are tested in `tests/api/portal-workflows.test.ts`. |
| Page upload | Pages are stored at `album-projects/{albumId}/pages/{pageId}-v{revision}.{ext}`. Completing an upload checks that the object exists before the page record is written. A missing object is rejected and no page document is created. | Implemented and tested for the mock-storage success path and the missing-object rejection. |
| Admin review before send | The album stays invisible. The client API returns 403. | Implemented and tested. |
| Send for client review | Requires at least one page. Sets `visibleToClient`, `reviewStatus: awaiting_client_review`, `sentForReviewAt`, and increments `reviewVersion`. Pages that are not approved, or that were updated, return to `awaiting_review`. Writes an in-app notification (`album_sent_for_review`, or `album_resubmitted` if it was sent before) and an activity row. | Implemented. The first send, client visibility, and rejection of another client are tested. The browser send control was used in Checkpoint 16. Sending again after final approval is untested and is a risk (section 8). |
| Client access | The client list returns only albums with `visibleToClient`. Opening another client’s album, or a hidden album, returns 403. | Implemented and tested. |
| Page approval | The client can approve a page. The page stores `approvedAt` and appends `feedbackHistory`. When every page is approved, album status becomes `awaiting_final_approval`. | Implemented. Untested. |
| Revision request | A comment is required. The page becomes `changes_requested`, the comment is stored, and history records the comment, status, revision, time, and `actorRole: "client"`. Album status becomes `revision_requested`. Activity `album_page_revision` is written. No studio email and no admin-bell notification. | Implemented. The empty-comment rejection is tested in the browser suite. A successful revision request is untested by automation. |
| Revision submission | There is no separate “submit revision” action. Replacing a page stores the previous comment in `feedbackHistory`, clears the live comment, sets the page back to `awaiting_review`, and, if the album is already visible, writes an in-app `page_revised` notification. Staff then use **Send for client review** again. | Implemented. Untested after a real revision. |
| Admin review of a revision | The admin album page shows the live page status and client comment. There is no separate revised-album queue beyond the album list and its status filter. | Implemented in the album page. Untested as a full revision cycle. |
| Final approval | Shown only when status is `awaiting_final_approval`. The client confirms, then the API requires every page to be approved. | Implemented. Untested. Detail in section 2. |
| After approval | Page complete, delete, and reorder are rejected. The client cannot approve or request changes. Production buttons appear for staff. The client sees a read-only production track. | Implemented. Untested. |
| Reopen | Staff can reopen a finally approved album. This clears the approval timestamps, sets status to `reopened`, resets production to `not_started`, and writes an in-app notification. It does not reset page approvals and does not write an activity row. | Implemented. Untested. |
| Production | Staff manually set `sent_for_printing`, `printing`, `ready`, or `delivered`. | Implemented. Untested. Detail in section 3. |

Client notifications for this workflow are rows in `clientPortalNotifications`. The client bell reads `/api/client/notifications`. They are not emails.

## 2. Final approval behaviour

Final approval is implemented from the client button through the API. It is a record of approval. It is not delivery, and it does not release photographs for download.

`clientFinalAlbumApproval` runs only for the owning client, and only through `POST /api/client/albums/{id}` with `action: "final_approval"`. The album must be visible. Every page must already be `approved`. The button is rendered only while `reviewStatus` is `awaiting_final_approval`, behind the confirmation “Final approval confirms the album is ready for production. Continue?”

On success the album record is updated to:

- `reviewStatus: finally_approved`
- `productionStatus: not_started`
- `finalApprovedAt`: current time
- `finalApprovedVersion`: the current `reviewVersion`
- `updatedAt`: current time

It also writes:

- one in-app notification, type `final_approval_recorded`, title “Album approved for production”
- one activity row, type `album_finally_approved`

It does not:

- copy or move image files
- change gallery `downloadsEnabled` or `downloadPermissionStatus`
- create a zip or a client download package
- mark the album delivered
- send email or WhatsApp
- write an admin-bell notification
- advance production past `not_started`

The client page then replaces the approval button with a read-only track: Sent for printing, Printing, Ready, Delivered. None of those steps is highlighted, because production is still `not_started`.

### Can an approved album be changed again?

Page replacement, page deletion, and reordering are rejected once status is `finally_approved`. The admin page still shows those controls; the API is what stops them. Presign itself does not check final approval, so an upload URL can still be issued, but completing it is rejected. That can leave an unused object in storage.

Two staff actions clear approval:

- **Send for client review** stays on the page after approval. It sets `finalApprovedAt` and `finalApprovedVersion` back to null, sets status to `awaiting_client_review`, and increments `reviewVersion`. This is not labelled as an undo.
- **Reopen approval** does the same timestamp clear, sets status to `reopened`, and resets production to `not_started`. Page statuses stay as they were. The client final-approval button does not return until a later page action recalculates status. If every page is still approved, that recalculation can reach `awaiting_final_approval` again.

Title and internal description can still be changed through `PATCH /api/admin/albums/{id}` after approval, until a production status other than `not_started` is saved. There is no title field on the admin album page. See section 5.

No automated test calls `final_approval`, reopen, or a production update.

## 3. Production delivery workflow

Production is a manual studio status. It is separate from review, and separate from gallery downloads.

`updateProductionStatus` accepts a change only when `reviewStatus` is `finally_approved`. The admin page shows the four buttons only in that state. The studio must click one. Nothing moves the status on a timer, on approval, or when a file is uploaded.

Each click appends `{ status, at }` to `productionHistory` and sets `productionStatus`. The client track highlights only the exact current status. Earlier steps are not marked complete. The buttons do not have to be used in order: the API accepts `delivered` immediately after approval.

The click writes an in-app notification:

- `album_delivered` when the status is `delivered`
- `album_ready` when the status is `ready`
- `production_status` for the other two

The message is the album title plus the status with underscores turned into spaces. The dedupe key includes the timestamp, so repeating a status creates another notification. No activity row is written. No email is sent.

### Download and storage

Album photographs are the page images already stored under `album-projects/{albumId}/pages/`. Approval and delivery do not copy them to another prefix. The client views each page through a signed URL with `ResponseContentDisposition: inline`, valid for 10 minutes. The album viewer has no download control. In the test environment that URL is the disabled-storage address `http://127.0.0.1:0/...`, so the page image does not render as a photograph. That behaviour was already observed in Checkpoint 16.

Gallery download permission is a different record on the event: `downloadsEnabled` and `downloadPermissionStatus`. A client request for gallery downloads writes an admin notification. Album approval does not read or write those fields. A delivered album does not make the event gallery downloadable, and an approved gallery download does not mark the album delivered.

### Manual studio work

After the client approves, someone at the studio has to open the album and click the production steps. The studio is not emailed and does not get an admin-bell item when the client approves or requests changes. Those events appear as activity rows and as page status on the album. Printing and physical delivery are outside the product: `delivered` is a label the studio sets. There is no print-vendor handoff and no check that a file was sent anywhere.

The older event album (`app/lib/studio/albums.ts`) has its own statuses, including `printing` and `delivered`, and its own design file under `events/{eventId}/albums/`. That path is still callable. It is not updated by the album-project production buttons.

## 4. Package feature assessment

The Packages screen is create and list only. That matches the route, not only the layout.

- `GET /api/admin/packages` lists packages. Archived rows are omitted unless `?archived=1` is passed.
- `POST /api/admin/packages` always calls `savePackage(null, body)`, which always creates a new id.
- There is no `PATCH` and no `DELETE`.
- `savePackage` can update an existing id and can set `archived`, but no route or page calls it that way. The archive flag is unused by the product.
- The admin page is a create form and read-only cards. There is no edit control, delete control, or success toast. The new card is the confirmation. That was confirmed in Checkpoint 16.

The public Packages & Services page is site copy in `app/content/site.ts`. It does not read the `packages` collection. Changing an admin package does not change the public page.

Clients and bookings do not reference package records. The only `packages` collection reads are the list and save functions. Enquiries store free-text `packageInterest` and `servicesInterestedIn`. The client hub “packages” tab uses each event’s type as `packageName`, plus the matching enquiry’s services. It does not store a package id.

Editing or deleting a package record would therefore not rewrite an existing client, event, booking, or enquiry. The risk appears only if a later feature starts storing package ids. A price or name change would then be able to change the meaning of an old booking, unless the booking stored its own copy. Deletion would remove catalog history with no undo. Because nothing points at these records today, adding edit or delete is a product decision, not a repair of a broken booking link. This inspection does not add either action.

## 5. Album title editing assessment

Admin can change a title through the API. Admin cannot change it in the album screen.

`PATCH /api/admin/albums/{id}` accepts `title` (trimmed, maximum 180 characters) and `internalDescription` (maximum 4000). The draft rename is tested: the workflow test creates an album and patches the title before send. The new-album form is the only title input in the UI. The album detail page renders `album.title` as a heading and has no editor.

A title change is blocked only when the album is `finally_approved` and `productionStatus` is no longer `not_started`. The error is “Approved albums in production cannot be edited here.” After approval, and before the first production click, the API still accepts a title change. That later path is untested.

Client lists and the client album page read `album.title` on each load, so the next load shows the new title. Links, activity metadata, and notification `href` values use the album id, so a rename does not break those references. Notification text that was already written keeps the old title, because the message was copied at send time. `feedbackHistory` stores page comments, not the album title. Nothing stores the previous title.

This is a missing admin control, not a locked data model. The API already treats the title as editable. There is no comment in the UI that titles are permanent. The missing history is a real limitation of the current record: a rename leaves no album-level trail except `updatedAt`.

## 6. Production readiness findings

This section records what the repository requires and what the local environment file contains. Values were not read. No credential was used to sign in, and no bucket or Firebase project was contacted.

### Environment

`.env.example` documents the variables. Automated tests do not read `.env.local`; they force project `dusk-dawn-test`, local emulators, and fake credentials. A production process must not set `DUSK_FIREBASE_MODE` or `NEXT_PUBLIC_DUSK_FIREBASE_MODE`. When the emulator flag is set, `next.config.ts` builds into `.next-test` instead of `.next`.

Present and non-empty in the local `.env.local`, by name only: the public Firebase client keys, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and all five R2 variables. Both emulator mode variables are empty. That means a normal `npm run dev` on port 3000 uses those Firebase and R2 settings. Whether they are the live production project was not verified.

Empty in `.env.local`: `STUDIO_OWNER_EMAIL`, `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM`, `STUDIO_NOTIFICATION_EMAIL`, both WhatsApp variables, all Razorpay variables, and all Instagram variables.

### Firebase

Server access uses the Admin SDK. `firestore.rules` denies every client SDK read and write. That matches the API design. The rules file is not evidence that the live project is publishing those rules. `.firebaserc` points the default Firebase project at `dusk-dawn-test`. A deploy from this alias would target the test project, not a separately named production project. `firebase.json` configures Firestore rules and the local emulators only. There is no Firebase Hosting or Cloud Functions deploy config. This inspection did not deploy.

### Cloudflare R2

Production storage requires `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `R2_ENDPOINT`. The endpoint must be HTTPS, and its host must start with the account id. Those checks live in `app/lib/r2.ts`. Album pages and gallery originals are private objects reached through short-lived signed URLs. There is no Firebase Storage rules file, because media is in R2. Bucket privacy, CORS, and the real endpoint were not verified remotely. The isolated test server never uses this bucket: emulator mode replaces R2 with the in-memory mock.

### Owner account

`scripts/provision-studio-owner.mjs` refuses to run while emulator mode is active. It reads `STUDIO_OWNER_EMAIL`, requires that user to already exist in Firebase Authentication, and does not create a password. It will not change an account whose role is already `client`. It promotes the selected user to `owner` and leaves every other account alone. The local owner email is empty, so this machine is not ready to run that script. No owner was provisioned.

### Instagram

The public feed and the staff OAuth connect flow are implemented. Without `INSTAGRAM_ACCESS_TOKEN` or a saved OAuth session, the feed returns a fallback and no posts. Login returns 503 when the app id, secret, or redirect URI is missing. All of those local values are empty. The example redirect is `http://localhost:3000/api/instagram/callback`, which is not a production callback. `scripts/refresh-instagram-token.mjs` exists for a later token refresh. Instagram is optional for the album workflow. It is unavailable in the current local configuration.

### Email and other notifications

Enquiry email uses Resend through `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM`, and `STUDIO_NOTIFICATION_EMAIL`. WhatsApp uses `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN`, with a `wa.me` fallback recorded when those are absent. All of those local values are empty, so enquiry email and WhatsApp are not configured here. Album approval, revision, and production do not call that email path. They only write portal notification rows. Razorpay is optional and unset. Online payments are outside this album path.

### Build and runtime

The Checkpoint 16 production build passed on Next.js 16.5.2. `package.json` has no `engines` field. `@types/node` is the Node 20 line. Production runtime is a normal `next build` followed by `next start`, with emulator mode unset, Admin credentials present, and R2 credentials present. Lint still reports 23 errors and 13 warnings. Those were left as they were.

### Outstanding blockers before a real launch

- Confirm the populated Firebase and R2 values are the intended production project and a private bucket. This inspection did not.
- Point Firebase deploy configuration at that production project before publishing rules, and publish the deny-all client rules there.
- Create the Authentication user, set `STUDIO_OWNER_EMAIL`, and run the owner script against production only when that is intended.
- Set Resend and the studio mailbox before enquiry email can send. Album mail will still not send, because album code does not call it.
- Decide whether Instagram and Razorpay are in the launch scope. Both are unset.
- Keep tests on port 3100 and `dusk-dawn-test`. Do not point the test runner at the populated `.env.local`.

## 7. Missing functionality

These are absent, not merely untested:

- Email, WhatsApp, and admin-bell notification when a client requests changes or gives final approval.
- A delivered-file package, zip, or album-page download. Page images are inline previews only.
- Any automatic step from approval to printing, or from `delivered` to gallery download permission.
- A check that production statuses happen in order.
- Package edit and package delete in both the API and the UI.
- An admin control to rename an album, and any stored previous title.
- Activity log entries for reopen, production changes, and title changes.
- A revised-album queue distinct from the album list.

These exist and remain untested end to end:

- Approving every page, the final-approval button, `finalApprovedAt`, and `finalApprovedVersion`.
- Rejection of page edits after approval.
- Reopen, including the fact that page approvals are left in place.
- Each production status, its history row, and its in-app notification.
- The client production track and the client bell contents for album events.
- Title changes after the album is visible, and the production lock on later title edits.
- Sending for review again after final approval.

## 8. Risks and recommended fixes

No fix was applied.

1. **Send for review undoes final approval.** The button remains available and the API clears `finalApprovedAt` and `finalApprovedVersion`. Recommended fix: after approval, remove that button or require an explicit reopen, and keep send-for-review from clearing an approval on its own.
2. **Reopen does not make the album approvable again by itself.** Status becomes `reopened` while pages can remain `approved`, and the final-approval button stays hidden until some page action recalculates status. Recommended fix: after reopen, derive status immediately, or return changed pages to `awaiting_review`.
3. **Approved albums still show page upload, replace, reorder, and delete.** The API rejects the completed change. Staff can also still obtain an upload URL. Recommended fix: hide those controls when status is `finally_approved`, and reject presign as well.
4. **The studio is not told when a client acts.** Approval and revision requests are activity rows and page state. They are easy to miss. Recommended fix: write the existing admin notification for revision requests and final approval. Add email only if the studio wants mail; the current album design does not send it.
5. **Production can jump straight to Delivered.** Recommended fix: if the studio needs the printed sequence, reject a status that skips the previous one. If any-order clicks are intentional, label the control as a status correction.
6. **Approval can be mistaken for delivery.** The confirmation says the album is ready for production, then the client sees a delivery track that is still inactive. Recommended fix: keep the confirmation text, and keep the track from implying that printing has started. Do not connect this action to gallery downloads.
7. **Title edits have no history and no screen.** The API already allows them until production starts. Recommended fix: add a title field only if the studio needs to rename albums, and append the previous title to activity metadata when it changes. Do not add it merely because the API accepts it.
8. **Package edit and delete are not a booking hazard today.** Recommended fix: leave them out until a package is actually referenced by an event. If they are added, archive instead of delete, and store the chosen package name and price on the event so later catalog edits do not rewrite history.
9. **Two album implementations remain.** Event creation still creates the older single-design album, with its own approval and print statuses. Recommended fix: on a later checkpoint, decide whether that route is still part of the studio workflow. Do not merge it into album projects without that decision.
10. **Deploy target is the test project.** `.firebaserc` defaults to `dusk-dawn-test`. Recommended fix: add the production project alias deliberately, and do not deploy from the current default.

## 9. Required regression tests

Add these only after the behaviour above is accepted. They should keep using `dusk-dawn-test`, emulator mode, and port 3100.

- Client approves every page, sees **Final album approval**, and the album then has `finally_approved`, `productionStatus: not_started`, a numeric `finalApprovedAt`, and `finalApprovedVersion` equal to the review version.
- Final approval is rejected while any page is unapproved, and is rejected for a different client.
- After approval, page complete, delete, and reorder return 400, and the client page actions return 400.
- Gallery `downloadsEnabled` and `downloadPermissionStatus` are unchanged by final approval and by setting production to `delivered`.
- Each production status before approval returns 400. After approval, `sent_for_printing` and `delivered` persist, append history, and create the matching portal notification type. No enquiry email function is invoked.
- Reopen clears `finalApprovedAt`, sets `reopened` and `not_started`, and leaves page approval state explicit in the assertion.
- Send for review after final approval is asserted to match the chosen rule: either it is rejected, or it is the documented way to clear approval.
- A title patch is visible from the client album GET. The same patch is rejected once production has left `not_started`. The album id in the client href stays the same.
- Package POST still creates a new id. A request that tries to update or delete a package has no successful route.
- The existing workflow test that hides an unsent album, rejects a missing page file, and blocks the other client continues to pass.

## 10. Recommended next checkpoint

Checkpoint 18 should decide the approval lock, then test it. It should not start from new delivery features.

Decide, in this order:

1. After final approval, is **Send for client review** forbidden, or is it the intentional undo? Reopen should be the only undo if the studio wants a reason recorded.
2. Should reopen immediately return the album to a state where the client can approve it again?
3. Should the studio receive an admin-bell item on revision and final approval, still without email?
4. Are package edit, package archive, and album title editing wanted? Section 4 and section 5 are the scope. They are not required to make approval work.

Then add the regression tests in section 9 and run the existing suite. Do not deploy, do not provision an owner, and do not connect the test run to production Firebase or R2.
