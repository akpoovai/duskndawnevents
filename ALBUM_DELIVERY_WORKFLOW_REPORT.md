# Album delivery workflow

Inspection and design only. No code, tests, or database records were changed. Production Firebase and Cloudflare R2 were not called. The isolated server remains on port 3100. The development server on port 3000 was left running.

The request ended in the middle of the failure section. This report covers the stages that were named, then the missing-file and upload cases that sentence had started, together with the integrity issues already visible on that same path.

Album approval and album delivery are separate. Final approval records that the client accepted the spreads. It does not print the album, and it does not release photographs for download.

## 1. What happens today

Album projects live in `albumProjects/{albumId}`. Page files live at `album-projects/{albumId}/pages/{pageId}-v{revision}.{ext}`. Gallery photographs are a different set of files, under `events/{eventId}/originals/`.

### Every page approved

The client approves one page at a time. Each approval writes `pageStatus: approved`, `approvedAt`, clears the live comment, and appends `feedbackHistory`. When the last page is approved, `deriveReviewStatus` sets the album to `awaiting_final_approval`. Production stays `not_started`. The client sees “Awaiting final approval” and the Final album approval button. No email is sent. An activity row `album_page_approved` is written. The client can already view each page inline.

### Final approval

`clientFinalAlbumApproval` requires every page to be approved. It writes:

- `reviewStatus: finally_approved`
- `productionStatus: not_started`
- `finalApprovedAt`
- `finalApprovedVersion` equal to the current `reviewVersion`
- `updatedAt`

It writes an in-app notification, type `final_approval_recorded`, and an activity row `album_finally_approved`. It does not copy files, change `downloadsEnabled`, change `downloadPermissionStatus`, or mark the album delivered.

The client sees “Approved” and a production track. None of Sent for printing, Printing, Ready, or Delivered is highlighted, because production is still `not_started`. Page images remain inline previews. Send for client review is hidden and the API rejects it. Only an owner can reopen.

### Production clicks

`updateProductionStatus` accepts a change only when `reviewStatus` is `finally_approved`. Staff and owner can both call it. Any of the four statuses can be chosen in any order, including Delivered immediately after approval. There is no activity row.

Each click writes:

- `productionStatus` to the chosen value
- one more `{ status, at }` entry on `productionHistory`
- `updatedAt`
- one in-app notification

Nothing else changes. Files stay where they are. Download permission stays as it was.

| Click | Firestore `productionStatus` | In-app notification type | Client sees |
| --- | --- | --- | --- |
| Sent for printing | `sent_for_printing` | `production_status`, message “sent for printing” | That step highlighted. Earlier steps are not marked complete. |
| Printing | `printing` | `production_status`, message “printing” | Printing highlighted. |
| Ready | `ready` | `album_ready`, message “ready” | Ready highlighted. The label is “Ready”, not “Ready for delivery”. |
| Delivered | `delivered` | `album_delivered`, message “delivered” | Delivered highlighted. Downloads are unchanged. |

The client production track is display-only. It appears only while the album is `finally_approved`. The client cannot click these steps.

Reopening, which only an owner can do, sets production back to `not_started`, clears final approval, and resets page approvals. It keeps `productionHistory`. It does not revoke a gallery download permission that was granted separately.

## 2. Recommended sequence

Keep the statuses the application already stores. Add labels, not a second state machine.

| Proposed step | Existing record | Change worth making later |
| --- | --- | --- |
| Awaiting client review | `awaiting_client_review`, and also `revision_requested` or `awaiting_final_approval` while the client is still working | Keep these. They are review states, not production states. |
| Final client approval | `finally_approved`, `finalApprovedAt`, `finalApprovedVersion` | Keep the lock from Checkpoint 18. |
| Ready for production | `finally_approved` and `productionStatus: not_started` | Relabel `not_started` as “Ready for production” after approval. Do not add another status. Today the client track hides this step and the admin label says “Not started”. |
| Sent for printing | `sent_for_printing` | Keep. Require this to follow ready-for-production. |
| Printing | `printing` | Keep. Require the previous step. |
| Ready for delivery | `ready` | Keep the value. Change the label from “Ready” to “Ready for delivery”. |
| Delivered | `delivered` | Keep. This means the studio says the physical album was handed over. |
| Final photographs available | Event `downloadsEnabled` and `downloadPermissionStatus: approved` | Leave this off the album production enum. Do not set it from Delivered or from final approval. |

A later implementation should reject a production click that skips backward or jumps ahead, except an owner correction that appends history rather than erasing it. Today any staff member can jump straight to Delivered.

Do not treat album page files as the digital delivery set. They are the print spreads. The client can view them as soon as the album is sent for review, which is earlier than final approval, and that viewing is not a download release.

## 3. Download security

### Where files are

| Kind | Location | What it is |
| --- | --- | --- |
| Gallery photograph | `events/{eventId}/originals/{assetId}.{ext}` | One stored object per completed upload. The field `originalFilename` is the name the browser sent. There is no edited-file flag, no derivative, and no link from a gallery asset to an album page. |
| Album spread | `album-projects/{albumId}/pages/{pageId}-v{revision}.{ext}` | The page image used in the album viewer. Replacing a page writes a new key and deletes the previous object. `feedbackHistory` keeps comments, not the old file. |
| Older single-design album | `events/{eventId}/albums/{id}-rev{n}.{ext}` | A separate feature. Final approval of an album project does not read or publish it. |

Original and edited photographs are not distinguishable. A download of the gallery includes every completed asset in that event, or the selected subset, with no way to tell a proof from a finished file.

### Privacy and URLs

Firestore rules deny every client SDK read and write. Objects are reached through server-signed URLs.

- Album pages: signed for 10 minutes, `ResponseContentDisposition: inline`. There is no album download route and no zip. A client who can open the album can still save the image from the browser. That starts when the album is sent for review, before final approval.
- Single gallery file: signed for 10 minutes. Inline for viewing. `attachment` only when `download=1` and `clientDownloadPermitted` is true.
- Gallery download job: each file is signed for 1 hour with `attachment`. The job document’s `expiresAt` is 24 hours, so the record outlives the URLs.

In the test environment those URLs are the disabled-storage address `http://127.0.0.1:0/...`. They are not real R2 links.

### What controls a download

`clientDownloadPermitted` is true only when `downloadsEnabled` is true and `downloadPermissionStatus` is `approved`. Album review status is not read.

A client may request download access for a gallery that is not selection-locked. That sets `downloadPermissionStatus: pending` and `downloadsEnabled: false`, and writes an admin-bell item. Any staff member who can open the event can approve or reject that request. Approval sets both fields. It does not look at the album.

Event settings also let staff set `downloadsEnabled` directly. The checkbox alone does not grant downloads while the permission status is still `none`, `pending`, or `rejected`. Once status is `approved`, turning the checkbox back on releases the gallery again without a new request.

So an existing download approval can release gallery photographs with no album approval, including before the client has approved the album. It cannot release album-project files, because those files have no download API. Marking the album Delivered does not create this permission, and revoking it is not tied to reopening the album.

### Safe release

Release the gallery assets the studio intends, through the existing permission, as a separate decision from print production.

- Keep album spreads inline and private. Do not add a spread zip as the “final photographs” unless the studio decides the spreads are the digital product.
- Before a download can mean “final photographs”, store a marker the current gallery does not have, such as a finished set or a flag on the assets that are allowed out. Until then, an approved gallery download includes proofs and selects together.
- Do not flip `downloadsEnabled` from `delivered` or from `finally_approved`.
- If the studio wants album acceptance to gate digital files, block `staffResolveDownload` until the related album project is `finally_approved`. That is a gate, not an automatic release.
- Keep signed URLs short. If a job record says 24 hours, the URLs inside it should not die at 1 hour, or the job expiry should match the URL expiry.

## 4. Roles

Preserve the Checkpoint 18 rule: only an owner can reopen a finally approved album, and send-for-review cannot clear that approval.

| Action | Owner | Staff | Client |
| --- | --- | --- | --- |
| Send for review before approval | Yes | Yes | No |
| Send for review after final approval | No | No | No |
| Approve a page or request changes | No | No | Yes, until final approval |
| Final album approval | No | No | Yes, when every page is approved |
| Reopen final approval | Yes, with a reason | No | No |
| Set Sent for printing, Printing, Ready, Delivered | Yes, after final approval | Yes, after final approval | No |
| Request gallery download permission | No | No | Yes, for their own gallery |
| Approve or reject that request | Yes | Yes | No |
| Turn on gallery downloads without an album approval | Yes, by the existing event settings and request flow | Yes, same | No |

Production clicks should stay with staff and owner. They are studio work. They should not become a way to reopen the album or to publish files.

## 5. Notifications

Album stages write `clientPortalNotifications` only. The client bell reads those rows. They are not emails.

Already implemented in the portal bell:

- Album sent or resubmitted for review
- A visible page was replaced
- Final approval recorded, to the client who approved
- Each production click, including ready and delivered
- Download permission approved or declined, also only in the portal bell

Not implemented:

- An admin-bell item when the client requests changes or gives final approval. The studio only gets an activity row.
- Email for any album or production step. Album code never calls `notifyClient`.
- WhatsApp for those steps.

Resend is implemented for enquiry mail in `sendEmailNotification`. On this machine `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM`, and `STUDIO_NOTIFICATION_EMAIL` are empty. WhatsApp credentials are empty. Even after Resend is filled in, album approval and delivery will not send mail until album code calls that function. A portal notification must not be described as email.

Later, if mail is wanted, send it only for the steps a client would otherwise miss: album ready to review, ready for delivery, delivered, and download permission approved. Do not email every production click. Studio mail for final approval is a separate decision. The in-app admin bell is the smaller change and does not depend on Resend.

## 6. Failure and data integrity

The written request stopped at “R2 upload”. These are the behaviours already in the code, and the safe rules for the delivery path.

### Missing photographs

Completing an album page checks that the object exists before the page document is written. A missing object returns 400 and leaves no page. Opening a page whose key later disappears returns 404 for that image. Gallery media does the same: a missing object is 404, and a photo delete treats a missing object as success and removes the gallery record.

Production status does not perform that check. Staff can mark Delivered while a page key is missing. A later delivery step should refuse Ready and Delivered when any current page has no object, and should say which page failed. It should not delete the album or the approval.

### R2 upload

Presign and complete are separate. If the browser never finishes the upload, complete fails and no page is stored. If storage cannot be verified, complete returns 503 and still does not write the page. Replacing a page deletes the previous object only after the new page record is written. A failed replace leaves the previous page in place.

A delivery design should keep that order: verify the object, then write Firestore, then delete the old key. Do not mark a production step complete in the same write as an upload.

### Related gaps on this path

- Signed album URLs last 10 minutes. A refresh asks for a new one. A saved URL stops working. That is the right privacy behaviour.
- A gallery download job claims 24 hours and signs URLs for 1 hour. Clients can receive a manifest of dead links. Those expiries should match before a public release.
- Reopen during printing clears the current production status and the approval, but leaves `productionHistory` and any gallery download grant. The grant should stay until someone revokes it. The history should stay.
- Jumping to Delivered does not prove printing happened. Sequence checks belong in the next implementation, not in this inspection.
- There is still no test that walks Sent for printing, Printing, Ready, and Delivered. The 88-test baseline covers the approval lock, not this production path.

## Suggested next checkpoint

Checkpoint 20 should implement only the sequence and the labels, after this design is accepted.

1. After final approval, show “Ready for production” for `not_started`.
2. Allow production to move only one step forward: ready for production, sent for printing, printing, ready for delivery, delivered.
3. Refuse Ready and Delivered when a current page file is missing.
4. Leave download permission untouched.
5. Add regression tests for that sequence, for the owner reopen already shipped, and for a gallery download that still works only when its own permission is approved.

Do not add email, a spread zip, or an automatic download release in that checkpoint.
