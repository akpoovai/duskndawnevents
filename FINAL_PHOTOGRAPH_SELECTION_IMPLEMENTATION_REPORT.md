# Final photograph selection

Final photographs are an explicit set of references. Including one does not copy the file, and it does not release a download. Album approval and production status still do not grant download permission.

## Data model

Each choice is stored at `events/{eventId}/finalPhotographs/{assetId}`.

| Field | Meaning |
| --- | --- |
| `assetId` | The gallery asset. The document id is the same id. |
| `storageKey` | Storage key at the moment it was included. |
| `completionTime` | That asset’s `completedAt`. |
| `fileSize` | Size at inclusion. |
| `fileType` | Content type at inclusion. |
| `state` | `current` or `needs_review`. |
| `filename` | Display name copied from the asset. |
| `includedAt` | When this version was accepted. |
| `includedBy` | Uid of the owner or staff member. |

A reference is deliverable only when `state` is `current`, the asset still exists, its status is `completed`, and its key, completion time, size, and type equal the stored values. The list used by the admin page applies that check. Download routes do not read this collection yet.

## Files and functions

- `includeFinalPhotograph`, `removeFinalPhotograph`, and `listFinalPhotographs` in `app/lib/studio/final-photographs.ts`.
- `GET /api/admin/events/{eventId}/final-photographs`.
- `POST` and `DELETE /api/admin/events/{eventId}/final-photographs/{assetId}`.
- `reserveAsset` in `app/lib/uploads.ts`. Starting a replacement sets an existing reference to `needs_review` in the same transaction. Completion, failure, and abort do not put it back.
- `deleteMedia` in `app/lib/platform.ts`. A final photograph asks for the same forced confirmation as a selection. The reference is deleted only after the gallery record is deleted. A storage failure returns 503 and leaves both.
- `moveMediaAsset` is unchanged and does not touch the reference.
- Event and permanent client deletion now also remove `finalPhotographs`.
- `staffResolveDownload` now requires an owner. Staff receive 403, “Owner access is required.”
- The gallery page at Manage Clients has a Final photographs tab. Photos can be included or removed there and from the photo grid.

## Admin UI

Staff and owner see the tab beside Album Picks. The count is the number of references that still match. A reference that no longer matches is labelled Needs review and is not counted as ready. Include is offered only for a completed photograph. Remove asks for confirmation and deletes the reference. The gallery file stays.

Checked on the isolated gallery: Include changed the photo’s action to Remove from final photographs, the tab read “1 final photograph” for `portrait.jpg`, and Remove left “No final photographs yet.” The asset document was still there. `downloadsEnabled` stayed false and `downloadPermissionStatus` stayed `none`.

Approve downloads and Decline request are shown only to an owner, and only while a request is pending. Staff see “An owner reviews download requests.”

## Permissions

Active staff and owner can list, include, and remove references for an event. A client, including the client who owns the gallery, receives 403. A signed-out caller receives 401. An invalid id is 400. An asset that is not in that event is 404, so one client’s photograph cannot be attached to another client’s gallery. An unfinished upload is 400. A missing stored object is 400. If storage cannot be checked, the response is 503 and no reference is written. Including the same matching photograph again does not write a second document or change `includedAt`.

Download approval is a separate owner action. Including a final photograph does not approve it.

## Replacement and deletion

When replacement starts, the reference immediately becomes `needs_review`. Its stored key, time, size, and type stay as they were. After the new file succeeds, the reference stays out until someone includes that completed photograph again, which records the new key and completion time. If the replacement is aborted or fails, it also stays out. A failed or aborted asset is not completed, so Include is rejected.

Deleting the gallery photo removes the reference only after that delete succeeds. If the stored object cannot be removed, the photo and the reference both remain. Moving the photo to another folder changes `subGalleryId` only. Other photographs are left as they were. Album pages are not updated, because they do not point at gallery assets.

## Tests and checks

`tests/api/final-photographs.test.ts` added 13 tests. They cover owner and staff inclusion and removal, client and signed-out rejection, a duplicate include, a cross-client id, an invalid id, an unfinished upload, a missing file, a storage timeout, replacement invalidation, an aborted replacement, a failed replacement, a successful replacement that must be included again, deletion cleanup, a storage failure that keeps the reference, folder movement, and a client selection that does not create a reference or approve downloads. Staff cannot approve a pending download request. Records were disposable emulator data. R2 was the mock.

- Vitest: 89 passed (16 files). The previous count was 76.
- Playwright: 15 passed.
- Total: 104 passed. The previous total was 91.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed. Next.js 16.5.2, 64 static pages. This was a local build, not a deploy.
- Lint: 23 errors and 12 warnings. The counts are unchanged. No rule was suppressed.

Preflight passed: emulators on `127.0.0.1`, project `dusk-dawn-test`, R2 disabled, port 3100, and port 3000 not used by the tests. The development server on port 3000 was left running. Production Firebase and Cloudflare R2 were not called.

## Remaining limitations

- Client download still uses the old manifest. After an owner approves permission, a download can still sign every completed gallery file, the client’s album picks, or one folder. It does not yet limit itself to deliverable final photographs. That release was intentionally left for a later checkpoint.
- Event settings can still let staff turn `downloadsEnabled` back on after an owner has approved. The approve and decline actions themselves are owner-only.
- There is still no separate revoke action. Turning downloads off, or declining a pending request, is what blocks new links. A link already signed lasts until its existing expiry.
- A replacement with the same file extension overwrites the stored object before the upload is finished. The final reference is withdrawn first, and the previous completed record is not restored if the upload fails. That replacement behaviour was left as it was.
- No email was added.
