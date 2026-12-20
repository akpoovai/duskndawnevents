# Final photograph selection

Inspection and design only. No code, tests, or database records were changed. Production Firebase and Cloudflare R2 were not called. The isolated server remains on port 3100. The development server on port 3000 was left running.

Download release is not part of this design’s implementation. The gallery still cannot tell a camera file from a finished photograph, so this checkpoint only defines an explicit set the studio would choose later.

The request ended while describing removal in the admin interface. Removal is included, because that sentence had started. No further interface was specified.

## 1. How a gallery file is kept today

A staff upload creates `events/{eventId}/assets/{assetId}` and a lookup at `uploadAssets/{assetId}`. The stored object is `events/{eventId}/originals/{assetId}.{ext}`. The asset id is a new UUID. The completed record keeps the key, content type, size, folder id, browser filename, `createdAt`, and `completedAt`. It does not keep a role.

Folders are `events/{eventId}/subGalleries/{id}`. A folder has a name, date, sort order, `allowSelection`, and `allowDownload`. Moving a photo changes only `subGalleryId`. The asset id and the storage key stay the same. A folder cannot be deleted while it still has photos. Deleting an empty folder does not touch selections.

Client album picks are `events/{eventId}/selections/{assetId}`. Favourites are `events/{eventId}/favourites/{assetId}`. Both use the asset id as the document id. They record the client’s choice, not a studio delivery decision. Submitting the selection locks the gallery. It does not copy files and does not mark anything final.

Album spreads are `albumProjects/{albumId}/pages/{pageId}` with their own `imageKey` under `album-projects/`. A page does not store a gallery asset id. Deleting a gallery photo does not change a spread. A missing spread file does not change the gallery. There is nothing to keep in sync.

`deleteMedia` is owner-only. If the photo is selected or favourited, the first call returns 409 and asks for a forced delete. A successful delete removes the object, then the asset, the upload lookup, the selection, the favourite, and that asset’s download history. If storage deletion fails, the gallery record is kept and the response is 503.

Download jobs read completed assets. The type `gallery` uses all of them, `selected` uses the client picks, and `sub_gallery` uses one folder. There is no final-photo filter. Permission is still `downloadsEnabled` plus `downloadPermissionStatus: approved`. Staff and owner can both approve a pending request. There is no revoke action. Event settings can turn `downloadsEnabled` off, which blocks new links, and turn it back on without a new request. Signed single-file links last 10 minutes. Manifest links last 1 hour. The job document lasts 24 hours. A link already issued is not cancelled.

### What a replacement preserves

Starting a replacement reuses the asset id and overwrites that asset document before the new bytes are stored. The new key is `events/{eventId}/originals/{assetId}.{new extension}`. The folder and `createdAt` are copied from the old record. `replacesAsset` and `previousStorageKey` exist only until completion. Completion deletes those two fields and sets a new `completedAt`.

The asset id survives. The storage path survives only when the new file has the same extension. The same path does not mean the same bytes: the upload writes that key before completion. If the extension changes, the old object is deleted only after the new upload completes. If verification fails, the new key is deleted and the asset is marked `failed`. On a same-extension replacement that failure deletes the key the previous file used. An aborted replacement leaves the asset `aborted` rather than restoring the completed record.

Until completion, the gallery list hides the photo, because only `completed` assets are shown. A failed or aborted replacement does not put the previous completed record back.

## 2. Final photographs

Add a reference collection, not a second copy of the files:

`events/{eventId}/finalPhotographs/{assetId}`

| Field | Purpose |
| --- | --- |
| `assetId` | The existing gallery asset. The document id is the same id. |
| `state` | `current` or `needs_review`. |
| `approvedKey` | Storage key at the moment it was included. |
| `approvedCompletedAt` | That asset’s `completedAt` at inclusion. |
| `approvedSize` | Size at inclusion. |
| `approvedContentType` | Type at inclusion. |
| `filename` | Display name copied at inclusion. Not a match key. |
| `includedAt` | When this version was accepted. |
| `includedBy` | Uid of the owner or staff member who accepted it. |

A photo is in the deliverable set only when all of these are true: the reference exists, `state` is `current`, the asset still exists, its status is `completed`, and its current key, `completedAt`, size, and content type equal the stored approval. Anything else is not downloadable.

Only a completed asset in that event can be added. The server loads the asset and copies those four match fields. It does not accept a key or a filename from the browser. Adding the same asset again while it is already `current` and still matches is a no-op: no second document and no second history.

Nothing adds a photo by itself. Uploading, finishing a replacement, locking client picks, favouriting, approving an album, or marking an album delivered does not write this collection. Client picks and album spreads stay what they are.

Owner and staff can add and remove references. The app has no narrower staff grant than the staff role, so this design uses that existing role for curation. It does not add a new role. Approving the client’s right to download is a different action and stays with the owner, as section 4 describes.

An empty collection is valid. It means no final photographs.

## 3. Replacement, deletion, and missing files

| Event | Final reference |
| --- | --- |
| Replacement starts | If a reference exists, set `needs_review` immediately. Do not update `approvedKey` or `approvedCompletedAt`. The new bytes are not final. |
| Replacement completes | Leave `needs_review`. The new `completedAt` will not match. Someone must include that photo again, which writes a new approval of the new key and time. |
| Replacement fails or is aborted | Leave `needs_review`. Do not restore `current`. The previous completed record is already gone, and a same-extension failure can delete the old object. |
| New upload fails | No asset was completed, so nothing can have been included. The final set is unchanged. |
| Photo is deleted | After the gallery delete succeeds, delete the final reference in the same action. If storage deletion fails, the photo and the reference both stay. |
| Forced delete of a final photo | Keep today’s 409 for selections and favourites, and use the same confirmation when a final reference exists. The reference is removed only with the photo. |
| Object is missing while the asset remains | The reference stays, but it fails the download check. Do not mark it `current` again and do not tell the client the set was delivered. |
| Photo moves to another folder | Keep the reference. A folder is not the approval. `allowDownload` on a folder does not add or remove a final photograph. |
| Album spread is removed, or its file is missing | No gallery change. Pages do not point at asset ids. |
| Gallery photo is removed while an album still exists | The spread stays. This set does not edit album pages. |

`needs_review` is visible and is not a deliverable state. Removing it from the set deletes the reference. Including it again is a new explicit choice after the asset is `completed`.

## 4. Download, later

Do not change the download routes in the implementation of this design until the collection exists. When that work is done, a client download may include only references that pass the match in section 2.

The client manifest type becomes `final`. It does not fall back to every completed file, the client’s album picks, or a folder. If the set is empty, the response says there are no final photographs and signs nothing. If any `current` reference is missing its object, or storage times out, the job is refused and no partial manifest is stored as ready.

`GET /api/media/{assetId}?download=1` for a client uses the same match. Inline viewing of the gallery can stay as it is. Viewing is not the delivery release.

The owner approves, rejects, or revokes download permission. Staff do not gain that right. Revoke sets `downloadsEnabled` to false and a non-approved status, so `clientDownloadPermitted` is false. A later request can be approved again. It still releases only the current matching finals.

A client can download only their own event. Another client receives 404. Permission is checked before any URL is signed. Revocation blocks new signatures. A URL already issued lasts until its existing expiry: 10 minutes for one file, 1 hour for a manifest entry. The 24-hour job record can outlive those links. This design does not lengthen them.

Album approval and production status still do not set the permission.

## 5. Admin interface

Use the gallery that already exists at Manage Clients, on the event. Add one tab, Final photographs, beside Photos, Favourites, and Album Picks. Do not add a separate uploader or a new visual system.

On Photos, each completed image gets one quiet control: Include in final photographs, or Remove from final photographs when it is already current. A photo in `needs_review` shows that label and the include control, not a checkmark. The tab lists only photos with a reference, with the same preview the grid already loads, a count, and the same remove control. Removal asks for confirmation and deletes the reference. It does not delete the gallery file.

The existing download panel can later say that approval releases this set, and its approve, decline, and revoke actions can be hidden from staff. That copy and those role checks belong to the download checkpoint, not to a redesign of this page.

## Suggested next checkpoint

Implement the collection, the include and remove actions, the replacement withdrawal, and the tab. Leave client download behaviour as it is until a following checkpoint can point it at this set and restrict approval to the owner.
