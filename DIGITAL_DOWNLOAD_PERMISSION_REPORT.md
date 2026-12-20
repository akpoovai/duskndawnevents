# Digital photograph download permissions

Inspection only. No code, tests, or records were changed. Production Firebase and Cloudflare R2 were not called. The isolated server remains on port 3100. The development server on port 3000 was left running.

This checkpoint stops before any download release. The gallery cannot tell an original upload from a finished photograph, and the request forbids inventing a selection rule or releasing every gallery file.

## Why this stops

Every gallery upload is stored at `events/{eventId}/originals/{assetId}.{ext}`. The completed asset record keeps the storage key, content type, size, folder, and the browser’s `originalFilename`. It does not keep a role such as original, proof, select, or final edit.

A replacement uses the same asset id and still writes under `originals/`. While the replacement is uploading, the record may carry `replacesAsset` and `previousStorageKey`. Completing the upload deletes both fields and deletes the previous object. A finished asset therefore looks the same whether the studio uploaded a camera file, a proof, or a retouched file.

Folders have names and an `allowDownload` flag. Nothing marks a folder as the final set. Client selections and favourites record what the client picked, not what the studio finished. Album pages live at `album-projects/{albumId}/pages/` and are print spreads, not the individual wedding photographs. There is no link from a gallery asset to an album page.

Approving downloads today would sign every completed asset in the event, or the selected subset, or one folder. That set mixes whatever was uploaded. This checkpoint does not add a flag, a finished-file collection, or a rule that treats any of those sets as the final photographs.

## What already exists

Permission is independent of album approval and production status. `clientDownloadPermitted` is true only when `downloadsEnabled` is true and `downloadPermissionStatus` is `approved`. Album `reviewStatus` and `productionStatus` are not read. Delivered does not set either download field. Final approval does not set them.

The stored permission values are `none`, `pending`, `approved`, and `rejected`.

1. The client asks from their own gallery while selection is still open. `POST /api/client/events/{eventId}/download-request` sets `downloadPermissionStatus` to `pending` and `downloadsEnabled` to false. It writes an in-app admin notification and an activity row. A second request while pending, or while already approved, is rejected.
2. Staff or an owner opens Manage Clients and uses Approve downloads or Decline request. `staffResolveDownload` accepts either role through `requireStaff`. It only runs while the status is `pending`.
3. Approval sets `downloadPermissionStatus` to `approved` and `downloadsEnabled` to true, then writes an in-app client notification. Rejection sets `rejected` and `downloadsEnabled` to false.
4. After both fields allow it, the client can request a single file with `GET /api/media/{assetId}?download=1`, or a manifest from `POST /api/client/events/{eventId}/downloads`.

There is no Revoke action. Event settings, which any staff member who can open the event may save, can turn `downloadsEnabled` off. While it is off, new download links are refused even if the status is still `approved`. Turning that checkbox back on releases the same gallery again without a new request. The checkbox alone does not grant downloads while the status is `none`, `pending`, or `rejected`.

The admin gallery page already shows the status as Not requested, Request pending, Approved, or Declined, and shows Approve downloads and Decline request only while a request is pending. No new control was added.

## Access checks already in place

A client download is refused unless the asset’s event belongs to that client. Another client receives 404, “Media was not found.” A client without an approved permission receives 403. Staff and owner can still open a file for the studio without that client permission.

Single-file and bulk routes both check permission before signing. Objects are not given a public ACL. When R2 is enabled, the URL is a signed GetObject. In the emulator the URL is the disabled-storage address `http://127.0.0.1:0/...`, and the mock confirms the object exists first. A missing object is 404. Any other storage failure is 503, “The photo file could not be opened.” No download record is the success path in that failure, because the error is thrown before the URL is returned. The count is incremented before that storage check, so a failed open can still consume one count when a limit is set.

Bulk download is not a ZIP. `createDownloadJob` writes a manifest of signed attachment URLs. Above 500 files the job is still stored and its error text says to download in batches. Full-gallery manifests also require `allowGalleryZip`. Video downloads also require `allowVideoDownloads`. A folder can set `allowDownload` to false.

## Signed URL limits

These expiries are not changed.

| Use | Signature lifetime | What stays behind |
| --- | --- | --- |
| View or download one gallery file | 10 minutes | Permission is checked when the URL is created. A URL already issued keeps working until it expires. |
| Each file in a download job | 1 hour | The job document’s `expiresAt` is 24 hours. The record can outlive the links inside it. Nothing rechecks permission when a saved link is opened. |
| Album page preview | 10 minutes, inline | This is not a photograph download. |

Revoking or turning downloads off stops new links. It does not invalidate a link that was already signed. There is no test here of an expired signature against live R2, because this checkpoint does not call R2.

## What was not done

- No owner-only approve, reject, or revoke was added. The current resolver explicitly allows staff. Tightening that role would still leave an approval able to release every file under `originals/`.
- No client download of a “final” set was added.
- Album approval and Delivered still do not enable downloads.
- No email or other external message was added.
- The 91-test baseline was not rerun, because no application code changed. Lint remains the previously recorded 23 errors and 12 warnings.

## What has to exist before a safe release

A later change needs a stored set of finished photographs that is not inferred from the upload path, the filename, a replacement, a client selection, or the album spreads. Until that set exists, download approval must not be treated as permission to take the final wedding photographs.

Owner-only approval, an explicit revoke, and matching the 1-hour links to the 24-hour job record can be done after that set exists. They should not be used to publish the current gallery.
