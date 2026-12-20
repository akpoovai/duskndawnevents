# API and Firestore performance audit

Checkpoint 25E is a read-only audit of API request volume and Firestore read efficiency. Checkpoint 25E1 then removed the duplicate Client gallery GET on open. Checkpoints 25E2 and 25E3 then stopped Show More from reloading already displayed thumbnails and batched gallery preview metadata reads. Checkpoint 25E4 then scoped Client home and folder gallery Firestore queries. Checkpoint 25E5 then bounded notification list queries and stopped Studio navigation from refetching manage-clients on every route change. Checkpoint 25F is a read-only audit of remaining image and video delivery. Checkpoint 25F1 then added authorised album-page previews so Client, Owner, and Staff album viewers no longer download every original page on open. Checkpoint 25F2 then stopped gallery video cards from loading original video files for thumbnails. Checkpoint 25F3 then deferred hidden homepage hero slides. Checkpoint 25F4 then verified the public site, galleries, albums, video playback, and download restrictions. Checkpoint 26 then verified Firestore rules, indexes, portal permissions, and the mocked Admin upload to Client gallery workflow. Checkpoint 27 then tested the Owner, Staff, and Client website workflows end to end. Checkpoint 28 then added an Owner-only Staff assignment screen, prepared mocked R2 upload verification, and reviewed production configuration without contacting live services. Checkpoint 29 then verified production Firebase and Cloudflare R2, attempted Firestore index deployment, and stopped before website deployment. Pending Git work was left untouched. Isolated measurements used `http://127.0.0.1:3100` and the `dusk-dawn-test` emulators. Port 3000 was not used. Secret values were not printed.

Checkpoints 25A–25D reduced image bytes. They did not reduce the number of authenticated gallery requests or the Firestore documents those requests read.

## Checkpoint 25F. Remaining image optimisation audit

This checkpoint inspected album pages, video cards, and leftover image requests. Application code was not changed. Download permissions, Final Photograph restrictions, and original-file storage were not changed.

Mocked R2 cannot return album-page or video bytes. Isolated album and video URLs are `http://127.0.0.1:0/...`, so those requests were counted, but transfer size and decoded dimensions could not be measured from storage. Public photographs were measured from disk and from `/_next/image` responses. Gallery preview placeholders were measured from the existing preview APIs.

### Fixture

The isolated fixture held one gallery with 1 JPEG and 1 MP4, plus one 8-page album. Each album page was recorded as 12,000,000 bytes. The video was recorded as 8,000,000 bytes. Album uploads allow up to 80 MB. Gallery images allow up to 50 MB. Gallery videos allow up to 20 GB.

| Check | Result |
| --- | --- |
| Client `GET /api/client/albums/{id}` | 200, 8 signed or mocked original URLs |
| Other client, same album | 403 |
| Owner `GET /api/admin/albums/{id}` | 200, 8 pages |
| Staff `GET /api/admin/albums/{id}` | 200, 8 pages |
| `GET /api/media/{albumId}?preview=1&w=240` | 404. Album pages are not `uploadAssets`. |
| `GET /api/media/{videoId}?preview=1&w=240` | 400, `This file cannot be previewed as a photograph.` |
| Photograph preview `w=240` | 200, JPEG placeholder, 460 bytes |
| Photograph preview `w=1280` | 200, JPEG placeholder, 4,167 bytes |

### F1. Album viewer loads every page original on open

**File/component and endpoint:** `app/components/panel/album-viewer.tsx`, `app/client/(portal)/albums/[albumId]/page.tsx`, `app/admin/(studio)/albums/[albumId]/page.tsx`, `GET /api/client/albums/{albumId}`, `GET /api/admin/albums/{albumId}`, `albumPageImageUrl` in `app/lib/studio/album-projects.ts`.

**Current request behaviour:** The album GET signs every page object and returns those original URLs. The viewer then renders the current page and a thumbnail for every page from the same URL. Opening the Client album, the Owner album, and the Staff album each requested 8 unique original page URLs. No `/api/media` preview or `/api/media/previews` request was made. The current page uses the original in both the main frame and the thumbnail strip. The browser issued one request per unique URL on open. Clicking Next requested the second page original again after the mocked first request had failed. Fullscreen and zoom reuse the current original URL. Album list pages do not load page images.

**Approximate dimensions and transfer size:** Thumbnail CSS is 72×56, with the image drawn at 60×56. At DPR 3 that is about 180×168 device pixels. The main frame allows `max-height: min(70vh, 720px)`, about 560 CSS px on a 1280×800 viewport and about 591 CSS px on a 390×844 viewport. Mocked images did not decode, so the measured `<img>` box collapsed to the broken-image placeholder. Transfer size from R2 was not measurable. If each stored page were 12 MB, opening this 8-page album would request about 96 MB of originals to fill 60×56 thumbnails and one review frame. Production pages may be larger, up to 80 MB each.

**Proposed optimisation:** Add an authorised album-page preview that resizes in memory, similar to gallery previews. Serve a small thumbnail for the strip and a larger preview for the current page, fullscreen, and zoom. Load originals only if a later download action is added. Keep stored originals unchanged.

**Potential impact and risks:** This is the largest remaining authenticated image cost. An 8-page album currently requests every original before the client reviews page 1. Preview quality must stay high enough for album approval. A too-small main preview would hide crop, colour, or text problems. Authorisation must keep `requireClientSession` plus `requireClientAlbum`, and `requireStaffSession` for Studio. Another client must still receive 403. Existing gallery preview routes cannot be reused without a new album-page lookup, because album keys are not `uploadAssets`.

### F2. Album reloads re-sign every page URL

**File/component and endpoint:** Client approve, request changes, and final approval call `load()` again. Studio replace, reorder, delete, and review actions also reload `GET /api/admin/albums/{albumId}`.

**Current request behaviour:** After the Client approved a page, the album GET ran again. Mocked URLs stayed the same, so no extra original request was counted. In production, `getSignedUrl(..., { expiresIn: 600 })` creates a new URL on every album GET. Those new URLs would make the browser download every page original again after each review action.

**Approximate dimensions and transfer size:** Same as F1. The extra cost is another full set of originals, not a smaller refresh.

**Proposed optimisation:** Serve previews from a stable authenticated application URL, or keep previously issued URLs until they expire. Reloading review status should not mint a new original URL for every page.

**Potential impact and risks:** Review actions are frequent. Re-signing originals multiplies F1. Preview URLs must still expire or re-check the session, and must not become public.

### F3. Video cards download the original video to show a thumbnail

**File/component and endpoint:** `app/components/panel/media-grid.tsx`. Video items skip the preview batch and call `GET /api/media/{assetId}` with no `preview=1`. The card then sets `<video src={original} muted>`. Client gallery, Owner gallery, and Staff gallery all did this. The existing preview routes reject video.

**Current request behaviour:** Photograph cards used `POST /api/media/previews` and a blob URL. The video card requested `GET /api/media/{videoId}`, then requested the mocked original MP4. The card video has no `poster`, and the browser default `preload` was `metadata`. Opening the lightbox reused the same original URL with `controls` and `autoPlay`, and issued a second original request after the mocked file failed. Playback itself needs the original file. The card does not.

**Approximate dimensions and transfer size:** Studio cards were 266×333 CSS px. The photograph card on the Client gallery was 381×478. The Client video card collapsed to 381×150 because Client gallery CSS uses `aspect-ratio: auto` and the mocked video never decoded. The fixture video was recorded as 8 MB. Production videos may be far larger, up to 20 GB. `preload="metadata"` still fetches the start of the file, and some browsers fetch more to paint the first frame. Transfer bytes from R2 were not measurable here.

**Proposed optimisation:** Store or generate a lightweight poster still at upload completion, or extract one frame on the server. Render the card as an image poster. Keep the original viewing URL for lightbox playback. Do not change download permission checks.

**Potential impact and risks:** A gallery page with several videos can start several large original downloads before anyone presses play. Poster generation must handle MP4 and MOV. If poster generation fails, the card still needs a safe fallback that does not silently grant download. Client isolation and gallery lock checks must stay on the media route. Lightbox playback should continue to use the original viewing URL.

### F4. Existing preview APIs can be reused for gallery photographs, not for albums or videos

**File/component and endpoint:** `GET /api/media/{assetId}?preview=1&w=`, `POST /api/media/previews`, `app/lib/studio/media-preview.ts`.

**Current request behaviour:** Photograph gallery cards and lightboxes already use these routes. Video preview returns 400. An album id returns 404. Album pages are stored under `album-projects/` and are not gallery assets.

**Approximate dimensions and transfer size:** Isolated photograph previews are generated placeholders: 460 bytes at width 240, 4,167 bytes at width 1280. Production previews would be resized from the stored original.

**Proposed optimisation:** Reuse the gallery preview helpers for resize, auth, and cache headers. Add a separate album-page preview entry point. Add a video poster path rather than sending video through the photograph preview route.

**Potential impact and risks:** Reusing the photograph route for albums would either 404 or require weakening the current asset lookup. Keep gallery, album, and video authorisation separate.

### F5. Later homepage hero slides still load on first paint

**File/component and endpoint:** `app/components/hero-slider.tsx`. All four slides render `next/image` with `sizes="100vw"`. Only the first slide is `priority`.

**Current request behaviour:** The homepage requested optimised derivatives, not the original `/images/client-hero/*.jpg` files. It still requested all four slides during the first load.

**Approximate dimensions and transfer size:** Originals on disk are 12.9–22.0 MB and about 5625×7030 for Hero-1. Desktop 1280×800 requested `w=1920`: Hero-1 155,238 bytes, Hero-2 100,428, Hero-3 45,570, Hero-4 151,126. That is 452,362 bytes for slides that are not yet visible. Phone 390×844 DPR 3 requested `w=1200`: 75,692, 42,948, 23,100, and 77,102 bytes, 218,842 bytes together.

**Proposed optimisation:** Load the first slide immediately. Load the next slide shortly before it is shown. Keep `sizes="100vw"`.

**Potential impact and risks:** First paint currently pays for three hidden hero images. Deferring them must not flash an empty slide during autoplay. Original hero files should stay unchanged.

### F6. Remaining public photographs already use resized delivery, with a few leftovers

**File/component and endpoint:** `works-masonry.tsx`, `folio-gallery.tsx`, `lightbox-image.tsx`, `about/page.tsx`, `packages-and-services/page.tsx`, `home-sections.tsx`, `site-header.tsx`, `contact/page.tsx`.

**Current request behaviour:** Homepage, About, Packages, Portfolio, and Contact requested `/_next/image` for photographs. The only original `/images` request on those pages was `/images/l/logo-1920.png` (83,508 bytes, 1920×1280, immutable). Contact reused that cached logo for the header and panel. Opening the first selected work on a 390×844 phone requested `/_next/image?...a1.jpg&w=1080&q=75`, 75,848 bytes WebP, displayed at 354×442. The original `a1.jpg` is 15,804,069 bytes and 5625×7030. No original public photograph was requested on that lightbox open. `LightboxImage` still falls back to the original `<img>` if the optimiser fails. `connect.image` still points at `/images/hero-2.jpg`, but no current page requested that file. Instagram video posts already prefer `thumbnail_url`. Live Instagram was not contacted; the isolated footer used local fallback tiles through `next/image`.

**Approximate dimensions and transfer size:** Desktop homepage `/_next/image` totalled 901,372 bytes across 20 requests, including the four hero slides. Phone homepage totalled 1,082,202 bytes across 27 requests. About desktop was 137,468 bytes. Packages desktop was 410,700 bytes. Portfolio desktop was 287,224 bytes. Phone portfolio was 837,974 bytes.

**Proposed optimisation:** Leave the current public `next/image` path in place. After album and video work, consider deferring hidden hero slides. Keep the lightbox fallback, but treat an original fallback as a failure path, not the normal path. `quality={90}` on folio and packages still renders as `q=75`.

**Potential impact and risks:** Public originals remain reachable if a URL is typed or if the optimiser fails. Changing public cache lifetimes is a separate decision from this checkpoint. Do not replace stored originals.

### F7. Gallery photograph fallbacks and album-design links still reach originals

**File/component and endpoint:** `media-grid.tsx` falls back to `GET /api/media/{assetId}` if a photograph preview fails. Client gallery `View album design` opens `designUrl` from `GET /api/client/events/{eventId}/album`.

**Current request behaviour:** Successful photograph cards did not request originals. The fallback path still signs the original viewing URL. The album-design control is a full-file link, not a thumbnail. This fixture had no uploaded design file.

**Approximate dimensions and transfer size:** Design files may be images or PDFs up to 80 MB. Opening the link downloads that original.

**Proposed optimisation:** Keep the photograph fallback so a failed preview still shows the picture. If album designs need an in-page preview later, use a resized image preview and keep PDF viewing on the original file.

**Potential impact and risks:** Removing the photograph fallback would hide images when preview generation fails. Album-design viewing is an intentional full-file open, not a grid thumbnail.

### Security notes for a later implementation

- Derive identity from the verified session. Do not accept a client id from the browser.
- Client album previews must use the same ownership and `visibleToClient` checks as `GET /api/client/albums/{albumId}`.
- Studio album previews must stay on `requireStaffSession`. Owner and Staff both need access. Clients must not read another album.
- Video posters and playback URLs must keep the current gallery viewing rules, including client isolation and locked-gallery checks.
- Do not change `?download=1`, Final Photograph restrictions, or original object keys.
- Do not introduce a shared cache of signed URLs across users.

### Suggested implementation order, waiting for approval

1. Album page thumbnails and current-page previews, including stable URLs across review reloads.
2. Video card posters, with original files reserved for playback.
3. Defer hidden homepage hero slides.

Each step should be measured on the isolated 3100 server. Album and video byte measurements will still be limited while R2 is mocked, unless a later isolated fixture can serve real image and video bytes without leaving the test environment.

### Limitations

- Mocked R2 cannot supply album-page or video bytes, so original transfer size and decoded album dimensions were not measured.
- Album main-image display size is taken from CSS because the mocked originals failed to decode.
- Production signed-URL regeneration after album reload is inferred from `getSignedUrl`, not observed against live R2.
- Live Instagram images were not requested.
- No application code, tests, indexes, or storage objects were changed in this checkpoint.

Checkpoint 25F is a read-only audit. Waiting for approval before implementation.

## Checkpoint 25F1. Album page preview optimisation

Opening a Client, Owner, or Staff album viewer now loads resized previews for the visible thumbnail strip and the current review frame. Original album-page files stay in storage. There is still no album-page download route. Gallery original downloads and Final Photograph restrictions were not changed. Video handling and homepage hero loading were not changed.

### Before

Measured on the isolated 3100 server with one 8-page album. Each page was recorded as 12,000,000 bytes.

| Check | Result |
| --- | --- |
| Client, Owner, and Staff album GET | 200, 8 pages |
| Other client, same album | 403 |
| Unauthenticated album GET | 401 |
| Viewer GET page fields | included `imageKey` and original `imageUrl` |
| `GET .../pages/{pageId}/preview?w=240` | 404. The route did not exist. |
| Client, Owner, and Staff viewer open | 8 unique original `127.0.0.1:0/album-projects/` requests, 0 preview requests |
| After Next, then thumbnail 4 | original request count rose to 9, then 10, because mocked originals failed and the browser retried |
| Refresh | 18 original requests, still 8 unique originals |
| Original transfer bytes | 0. Mocked R2 cannot return album-page bytes. |

If those originals had been served, opening the album would have requested about 96 MB to fill 60×56 thumbnails and one review frame.

### Implementation

- `GET /api/client/albums/{albumId}` and `GET /api/admin/albums/{albumId}` now return viewer pages with `hasImage`. They no longer return `imageKey` or `imageUrl`.
- `GET /api/admin/albums/{albumId}/pages` uses the same viewer page shape.
- New routes: `GET /api/client/albums/{albumId}/pages/{pageId}/preview?w=` and `GET /api/admin/albums/{albumId}/pages/{pageId}/preview?w=`.
- Client previews use `requireClientSession` and `requireClientAlbum`, including ownership and `visibleToClient`.
- Studio previews use `requireStaffSession`. Owner and Staff keep album access. A client cannot use the Studio preview route.
- The server loads `imageKey` from Firestore, resizes in memory with Sharp, and returns image bytes. It does not return a storage key or signed original URL.
- Preview width uses the existing `parsePreviewWidth` clamp of 160–3840. Responses use `Cache-Control: private, no-store`.
- Mocked R2 still cannot return album bytes, so isolated previews are beige placeholders after `HeadObject`, matching gallery preview tests.
- If preview generation fails, the route returns an error. The viewer shows that error and does not fall back to the original file. Navigation and review controls stay available.
- `AlbumViewer` fetches previews with the session token, keeps blob URLs, and revokes them on unmount. Thumbnail width is derived from the 72px strip and capped at 240. The review frame uses the rendered frame size. Zoom and fullscreen request a viewport-sized preview.
- Visible thumbnails load through `IntersectionObserver`. The current page loads one review preview. Later pages load a review preview only when opened.
- Stored originals, page order, approval, request-changes, final approval, and owner reopen were left in place.

### After

Measured on the rebuilt isolated 3100 server with a new 8-page album. Viewport 1280×800.

| Check | Result |
| --- | --- |
| Client, Owner, and Staff album GET | 200, 8 pages, `hasImage: true`, no `imageKey`, no `imageUrl` |
| Other client album GET and preview | 403 |
| Unauthenticated preview | 401 |
| Client token on Studio preview | 403 |
| Client, Owner, and Staff `preview?w=240` | 200, `image/jpeg`, `X-Album-Preview: resized`, 460 bytes |
| Client viewer open | 0 original requests, 9 preview requests, 6,681 bytes. Eight thumbnails at `w=160`, current page at `w=1178`. |
| Owner viewer open | 0 original requests, 9 preview requests, 5,222 bytes. Eight thumbnails at `w=160`, current page at `w=870`. |
| Staff viewer open | 0 original requests, 9 preview requests, 5,222 bytes. Same widths as Owner. |
| After Next | 10 preview requests. Only the newly opened page requested a review preview. |
| After thumbnail 4 | 11 preview requests. |
| Refresh | 20 preview requests, 11 unique preview URLs, 0 original requests. In-memory blob URLs are discarded on reload, so the visible previews are fetched again. |
| Hidden album, before send for review | Client GET and preview 403. Owner preview 200. |

Placeholder bytes are smaller than production Sharp output from a real 12 MB page. The request-count change is the measurable result in this mocked environment: opening no longer requests 8 originals.

### Tests

- `npx vitest run tests/unit/album-preview.test.ts tests/unit/gallery-thumbnail.test.ts tests/unit/lightbox-preview.test.ts tests/api/album-preview.test.ts tests/api/portal-workflows.test.ts tests/api/album-approval-protection.test.ts tests/api/production-workflow.test.ts tests/api/final-download-restriction.test.ts tests/api/final-photographs.test.ts` — 9 files, 50 tests, all passed.
- `npx playwright test tests/e2e/album-previews.spec.ts tests/e2e/admin-portal-ui.spec.ts` — 8 tests, all passed. Client navigation, thumbnail selection, approval, request changes, and refresh used blob previews and made no original album-page requests. Owner and Staff viewers did the same. The existing client revision-validation path still worked.
- `npx tsc --noEmit` — passed.
- Isolated `next build` through `scripts/start-test-server.mjs` — passed. The rebuilt server listened on 3100.
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Limitations

- Mocked R2 cannot supply album-page bytes, so production preview size from a real original was not measured.
- Isolated preview bytes are generated placeholders.
- Staff upload completion and reorder responses still return internal page records, including `imageKey`. Viewer GET responses no longer do.
- There is still no authorised album-page original download route. Originals remain stored for later production use.
- A failed preview does not show the original page. Review can continue, but that page image stays unavailable until the preview succeeds.
- Video card originals and later homepage hero slides were left for later checkpoints.

## Checkpoint 25F2. Video thumbnail optimisation

Client, Owner, and Staff gallery cards now load a lightweight video poster. The original video URL is requested only when the lightbox opens for playback. Photograph previews, download permission checks, Final Photograph restrictions, album viewers, and homepage hero loading were not changed.

### Before

Measured on the isolated 3100 server with one JPEG and one MP4. The video was recorded as 8,000,000 bytes.

| Check | Result |
| --- | --- |
| Client, Owner, and Staff `GET /api/media/{videoId}` | 200, mocked original viewing URL |
| Other client | 404 |
| Unauthenticated viewing | 401 |
| `GET /api/media/{videoId}?preview=1&w=240` | 400, `This file cannot be previewed as a photograph.` |
| `GET /api/media/{videoId}?poster=1&w=240` | 200 JSON with the original viewing URL. The poster flag was ignored. |
| Client download | 403, download permission not approved |
| Owner download | 200, original URL |
| Client, Owner, and Staff gallery open | 1 card `<video>`, 1 original MP4 request, 1 `GET /api/media/{videoId}`, 0 poster requests |
| Original transfer bytes | 0. Mocked R2 cannot return video bytes. |

The card used `<video src={original} muted>` with no poster. Opening the gallery therefore asked the browser to load the original file for a thumbnail.

### Implementation

- New query: `GET /api/media/{assetId}?poster=1&w=`.
- Poster requests reuse the existing media session, client isolation, and locked-gallery checks.
- Photograph `preview=1` still rejects video with 400.
- The server confirms the stored object, then returns a JPEG poster. Width uses the existing preview clamp.
- Isolated mocked R2 cannot supply video bytes, so posters are generated placeholders after `HeadObject`.
- When R2 is live, the server tries `ffmpeg` against a short-lived signed URL and falls back to a generated poster if extraction fails. The signed URL is not returned to the browser.
- If poster generation fails, the card shows an error and does not fall back to the original video.
- `MediaGrid` renders the poster as an image. Lightbox playback calls `GET /api/media/{assetId}` and then loads the original URL.
- Download still uses `?download=1` and the existing permission checks.

### After

Measured on the rebuilt isolated 3100 server with a new JPEG and MP4 fixture. Viewport 1280×800.

| Check | Result |
| --- | --- |
| Client, Owner, and Staff poster `w=240` | 200, `image/jpeg`, 855 bytes |
| Other client poster | 404 |
| Unauthenticated poster | 401 |
| Original viewing URL | unchanged for Client, Owner, and Staff |
| Client download | still 403 without permission |
| Owner download | still 200 with the original URL |
| Client gallery open | 0 original requests, 1 poster request at `w=382`, 1,134 bytes, 2 card images, 0 card videos |
| Owner gallery open | 0 original requests, 1 poster request at `w=269`, 906 bytes |
| Staff gallery open | 0 original requests, 1 poster request at `w=269`, 906 bytes |
| After opening the video | lightbox `<video>` present; original viewing URL requested for playback only |

### Tests

- `npx vitest run tests/api/video-poster.test.ts tests/api/gallery-thumbnail.test.ts tests/api/lightbox-preview.test.ts tests/api/media-preview-batch.test.ts tests/api/final-download-restriction.test.ts tests/api/final-photographs.test.ts` — 6 files, 28 tests, all passed. MP4 and MOV posters were covered. Photograph preview, viewing, and download behaviour stayed the same.
- `npx playwright test tests/e2e/video-posters.spec.ts tests/e2e/gallery-thumbnails.spec.ts` — 6 tests, all passed. Client, Owner, and Staff galleries showed poster images and made no original MP4 request on open. Client playback then requested the original viewing URL. Photograph thumbnails still used previews.
- `npx tsc --noEmit` — passed.
- Isolated `next build` through `scripts/start-test-server.mjs` — passed. The rebuilt server listened on 3100.
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Limitations

- Mocked R2 cannot supply video bytes, so production posters extracted from a real MP4 or MOV were not measured.
- Isolated posters are generated placeholders, not frames from the uploaded file.
- This machine has no `ffmpeg`, so live frame extraction was not exercised here. If `ffmpeg` is missing or extraction fails, the gallery still shows a generated poster.
- A failed poster does not show the original video on the card. Playback can still be attempted from the lightbox.
- Later homepage hero slides were left for a later checkpoint.

## Checkpoint 25F3. Homepage hero optimisation

The homepage now loads the first hero slide immediately. Hidden later slides are deferred until they are needed. The first slide remains preloaded. `sizes="100vw"`, `object-fit: cover`, each slide’s `object-position`, the 600 ms opacity transition, arrows, swipe, and autoplay were left in place. Original files under `public/images/client-hero` were not modified. Gallery, album, and video delivery were not changed in this checkpoint.

### Before

Measured on the isolated 3100 server before the hero change. Fresh Playwright contexts. The homepage waited 2.5 seconds after the heading appeared.

| Check | Result |
| --- | --- |
| Desktop 1280×800 | All four slides requested at `w=1920`. Hero-1 155,238 bytes; Hero-2 100,428; Hero-3 45,570; Hero-4 151,126. Hero total 452,362 bytes. Homepage `/_next/image` total 20 requests, 901,372 bytes. |
| Phone 390×844, DPR 3 | All four slides requested at `w=1200`. Hero-1 75,692 bytes; Hero-2 42,948; Hero-3 23,100; Hero-4 77,102. Hero total 218,842 bytes. Homepage `/_next/image` total 27 requests, 1,082,202 bytes. |
| Original `/images/client-hero/*.jpg` | none |
| Other original public photograph | none. The only original `/images` request was `/images/l/logo-1920.png`, 83,508 bytes. |

All four slides occupy the hero viewport, so native lazy loading still requested every slide on first paint.

### Implementation

- Only the first slide is mounted on the server and on first client render.
- The first slide uses `preload` and `fetchPriority="high"`. Next.js 16 deprecates `priority`; `preload` keeps the same first-slide hint.
- After the visible slide loads, the next slide is mounted so autoplay and the next arrow do not wait on an empty frame.
- Clicking, swiping, or autoplaying to a slide mounts that slide immediately if it is not already present.
- Previously shown slides stay mounted, so returning to them does not download them again.
- Later slides keep `sizes="100vw"` and the existing crop.

### After

Measured on the rebuilt isolated 3100 server. The first HTML response contained one hero image and a preload for Hero-1 only.

| Check | Result |
| --- | --- |
| Desktop first settled load | Hero-1 and the prefetched Hero-2 only. Hero-3 and Hero-4 were not requested. Hero total 255,666 bytes. Homepage `/_next/image` total 18 requests, 704,676 bytes. |
| Phone first settled load | Hero-1 `w=1200` 75,692 bytes and Hero-2 `w=1200` 42,948 bytes. Hero total 118,640 bytes. Homepage `/_next/image` total 25 requests, 982,000 bytes. |
| Desktop saving on first settled load | 196,696 hero bytes and 196,696 homepage optimised bytes versus the four-slide first load. |
| Phone saving on first settled load | 100,202 hero bytes and 100,202 homepage optimised bytes. |
| After Next | Hero-2 displayed at the same width and crop. Hero-3 was then requested. |
| Later navigation | Hero-4 loaded when it was reached. Returning to Hero-1 and Hero-2 did not request those files again. |
| Original hero files | unchanged and still served if requested directly. No original hero request on homepage open. |

The first slide still loads immediately. The next slide is requested after the first slide has loaded, which is why the settled first-load measurement includes Hero-2. Hero-3 and Hero-4 stay deferred until navigation approaches them.

### Tests

- `npx playwright test tests/e2e/hero-images.spec.ts` — 3 passed, covering phone DPR 3, desktop 1280, deferred Hero-3 and Hero-4 on first load, navigation through every slide, and unchanged original hero files.
- Regression included later in Checkpoint 25F4.

### Limitations

- The next slide is prefetched after the visible slide loads, so a visitor who never leaves the first slide still downloads Hero-2.
- `sizes="100vw"` describes the layout width. It does not request extra source pixels for `object-fit: cover` cropping on a tall phone.
- A returning browser may reuse a larger cached candidate from an earlier desktop visit.
- Autoplay can advance a slide while a measurement script is clicking Next, so a recorded navigation step may land two slides ahead. The displayed slide still used a loaded optimised image.

## Checkpoint 25F4. Final performance verification

This checkpoint verified the public homepage and portfolio, Admin, Staff, and Client galleries, album page previews, video posters and playback, photograph downloads, and Final Photograph restrictions. No further performance regression needed a code change after 25F3. Download permissions, Final Photograph rules, original storage, and production services were not changed.

### Public pages

| Check | Result |
| --- | --- |
| Homepage desktop | 18 `/_next/image` requests, 704,676 bytes. Hero-3 and Hero-4 deferred. No original hero or selected-work photograph. |
| Homepage phone | 25 `/_next/image` requests, 982,000 bytes. Same deferred hero behaviour at `w=1200`. |
| Portfolio `/portfolio/wedding` | 12 `/_next/image` requests. No original portfolio photograph. |
| Portfolio lightbox | `/_next/image?...44.jpg&w=1920&q=75`. Original file was not requested. |
| Remaining public original | `/images/l/logo-1920.png`, 83,508 bytes, immutable. |

### Authenticated galleries, albums, and video

Measured on the isolated 3100 server with two JPEGs, one MP4, and one 8-page album. Mocked R2 cannot return original photograph, album, or video bytes.

| Check | Result |
| --- | --- |
| Client, Owner, and Staff gallery open | 3 card images, 0 card videos, 1 poster request, 0 original photograph requests, 0 original video requests. |
| After opening the video | lightbox `<video>` present. Original viewing URL requested for playback only. |
| Client, Owner, and Staff album open | 9 preview requests, 0 album-page original requests. Album GET returned `hasImage` and no `imageUrl` or `imageKey`. |
| Other client photograph or poster | 404 |
| Other client album | 403 |
| Unauthenticated album preview | 401 |
| Client poster `w=240` | 200, JPEG, 855 bytes |
| Owner and Staff poster `w=240` | 200, JPEG, 855 bytes |

### Downloads and Final Photograph restrictions

| Check | Result |
| --- | --- |
| Client photograph download before permission | 403 |
| Client video download before permission | 403 |
| Owner photograph download | 200 |
| Staff photograph download | 200 |
| After permission approval and Final Photograph inclusion, client download of the approved photograph | 200 |
| Client download of a photograph that is not a Final Photograph | 403, `This photograph is not approved for download.` |

### Remaining original-image and video requests

These remaining original requests are intentional or fallback paths:

- Authorised gallery downloads still use `?download=1` and the original object URL.
- Video lightbox playback still requests the original viewing URL.
- Photograph cards still fall back to the original viewing URL if a preview fails.
- Public lightboxes still fall back to the original photograph if `/_next/image` fails.
- The public logo file `/images/l/logo-1920.png` is still requested as an original optimised asset.
- Album-design viewing, when a design file exists, remains a full-file open.
- There is still no album-page original download route.

Successful gallery opens, album opens, homepage loads, and portfolio loads did not request those original photograph, album-page, or video files.

### Tests

- `npx vitest run tests/api/album-preview.test.ts tests/api/video-poster.test.ts tests/api/gallery-thumbnail.test.ts tests/api/lightbox-preview.test.ts tests/api/media-preview-batch.test.ts tests/api/final-download-restriction.test.ts tests/api/final-photographs.test.ts tests/api/portal-workflows.test.ts tests/api/album-approval-protection.test.ts` — 9 files, 49 tests, all passed.
- `npx playwright test tests/e2e/hero-images.spec.ts tests/e2e/navigation.spec.ts tests/e2e/lightbox-images.spec.ts tests/e2e/logo-caching.spec.ts tests/e2e/gallery-thumbnails.spec.ts tests/e2e/video-posters.spec.ts tests/e2e/album-previews.spec.ts tests/e2e/portal-workflows.spec.ts` — 25 tests, all passed.
- `npx playwright test tests/e2e/hero-images.spec.ts` after the lint-fix rebuild — 3 passed.
- `npx tsc --noEmit` — passed.
- Isolated production `next build` through `scripts/start-test-server.mjs` — passed. The rebuilt server listened on 3100. `npm run build` was not run against production credentials.
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Limitations

- Mocked R2 cannot supply original photograph, album-page, or video bytes, so production transfer sizes from storage were not measured.
- Isolated album previews and video posters are generated placeholders.
- This machine has no `ffmpeg`, so live video frame extraction was not exercised.
- Live Instagram images were not requested.
- The complete Vitest and Playwright suites were not rerun; the relevant public, gallery, album, video, download, and workflow tests listed above were run.
- Photograph and lightbox original fallbacks remain in place for failed previews.

Checkpoint 25F3 and 25F4 are complete. Waiting for review.

## Checkpoint 26. Database and Cloudflare verification

This checkpoint reviewed Firestore indexes and security rules, Owner/Staff/Client API permissions, and the Admin upload to Client gallery path. Isolated Firebase emulators and mocked R2 were used. Production Firebase, Cloudflare R2, and Instagram were not accessed. Indexes were recorded and not deployed. Existing albums and galleries were left in place.

### Firestore rules

`firestore.rules` denies every client SDK read and write. The running emulator enforced that file:

| Check | Result |
| --- | --- |
| Unauthenticated REST list of `users` | 403, `PERMISSION_DENIED` |
| Client token REST read of the verification gallery | 403 |
| Staff token REST create on `events` | 403 |

Portal data is read and written only through Admin SDK API routes. `getClientFirestore()` is defined and unused by the current UI.

### Indexes

The emulator accepted the current queries without deployed indexes. Production still needs the composite indexes below. They are recorded in `firestore.indexes.json` and were **not deployed**.

Already recorded before this checkpoint:

- `assets`: `status` ascending, `subGalleryId` ascending
- `clientPortalNotifications`: `clientId` ascending, `createdAt` descending

Added in this checkpoint because the queries use two fields:

- `clientPortalNotifications`: `clientId` ascending, `dedupeKey` ascending
- `clientPortalNotifications`: `clientId` ascending, `read` ascending
- `adminNotifications`: `reminderId` ascending, `notifyAt` ascending

Single-field queries such as `events.clientId`, `albumProjects.clientId`, `uploadAssets.eventId`, and `adminNotifications.createdAt` use automatic indexes.

The emulator ran the folder query, client notification list, dedupe lookup, unread count, and reminder lookup successfully.

### Owner, Staff, and Client permissions

| Check | Result |
| --- | --- |
| Owner `GET /api/admin/events/{id}` | 200 |
| Assigned Staff `GET /api/admin/events/{id}` | 200 |
| Unassigned Staff `GET /api/admin/events/{id}` | 200. Studio event reads are available to active staff. |
| Client `GET /api/admin/events/{id}` | 403 |
| Owning Client `GET /api/client/events/{id}` | 200 |
| Other Client `GET /api/client/events/{id}` | 404 |
| Owner `GET /api/client/events/{id}` | 403 |
| Unassigned Staff upload | 403 |
| Client upload | 403 |
| Other Client media and preview | 404 |
| Staff delete photograph | 403, owner only |

No permission regression was found. Staff upload remains membership-gated. Client isolation remains in place.

### Mocked R2 upload workflow

The isolated server records uploaded objects in memory after a successful single-file presign. It does not receive a real PUT body.

| Check | Result |
| --- | --- |
| Existing completed photograph | remained in the gallery after later uploads |
| Staff uploaded three photographs | completed, listed for the owning client, no duplicate asset ids |
| Repeat of the same idempotency key | returned the same asset id |
| Client preview `w=240` | 200 JPEG |
| Client viewing URL | mocked `http://127.0.0.1:0/events/...` |
| Client download before permission | 403 |
| Owner download | 200 |
| 50 MB image declaration | accepted as a single upload and completed |
| 50 MB + 1 image | 400, `File exceeds the maximum upload size.` |
| `missing-photo.jpg` complete | 400, file not uploaded yet; asset stayed `uploading` and hidden from the client |
| `fail-photo.jpg` complete | 400; asset marked `failed` and hidden from the client |
| Retry of the failed idempotency key | returned the same failed asset |
| New retry upload | completed and appeared in the client gallery |
| Abort before complete | later complete returned 409; aborted file stayed hidden |
| 101 MB `video/mp4` start | 502, `Could not start the upload.` Mocked R2 does not implement multipart create/list/complete. |

The uploader UI still tracks per-file and overall progress, shows Retry after failure, and can Cancel an in-flight upload. Those browser PUT and progress events were not exercised here because the mocked upload URL is `http://127.0.0.1:0/...`.

### Reliability

Completed uploads created one `events/{id}/assets/{assetId}` row and one `uploadAssets/{assetId}` lookup. Failed, missing, and aborted uploads did not appear in the client gallery. The original photograph remained after the later uploads. Album preview tests still passed, so existing album viewers were unaffected.

### Tests

- `npx vitest run tests/api/database-r2-verification.test.ts tests/api/authorization.test.ts tests/api/staff-upload.test.ts tests/api/portal-workflows.test.ts tests/api/gallery-thumbnail.test.ts tests/api/lightbox-preview.test.ts tests/api/video-poster.test.ts tests/api/final-download-restriction.test.ts tests/api/final-photographs.test.ts tests/api/album-preview.test.ts tests/api/notification-queries.test.ts tests/api/client-home-folder-queries.test.ts tests/api/media-preview-batch.test.ts` — 13 files, 68 tests, all passed.
- `npx playwright test tests/e2e/portal-workflows.spec.ts tests/e2e/gallery-thumbnails.spec.ts tests/e2e/video-posters.spec.ts tests/e2e/album-previews.spec.ts tests/e2e/admin-portal-ui.spec.ts` — 18 tests, all passed.
- `npx tsc --noEmit` — passed.
- Isolated production `next build` through `scripts/start-test-server.mjs` — passed. The rebuilt server listened on 3100. `npm run build` was not run against production credentials.
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Still requires real Cloudflare verification

- Actual browser or studio PUT of photograph and video bytes to R2
- Signed URL retrieval of stored originals
- Multipart upload, part listing, complete, and abort for videos larger than 100 MB
- R2 timeout, 5xx, and missing-object behaviour against the live bucket
- Production preview resizing from real stored photographs
- Deploying the recorded Firestore indexes and confirming the live ruleset

### Limitations

- Mocked R2 cannot store or return original bytes.
- Isolated complete succeeds from the in-memory object recorded at presign, not from a received file.
- Upload progress, network retry, and CORS against Cloudflare were not measured.
- Live Instagram was not contacted.
- The complete Vitest and Playwright suites were not rerun.

Checkpoint 26 is complete. Waiting for review.

## Checkpoint 27. End-to-end website workflow testing

This checkpoint tested the existing website as Owner, Staff, and Client. Isolated Firebase emulators and mocked R2 were used. Production Firebase, Cloudflare R2, and Instagram were not accessed. Existing tests were reused. One browser workflow file was added for paths the earlier suites did not cover. Application code was not changed. Pending Git work was left unstaged.

### Website workflow coverage

| Area | Result |
| --- | --- |
| Owner login, reload, and logout | PASS |
| Owner creates a client and gallery in the Studio | PASS |
| Owner adds a gallery folder, creates an event, and creates an album | PASS |
| Owner assigns Staff | PASS through `PUT /api/admin/events/{id}/members/{uid}`. The Studio has no assign-Staff screen. |
| Staff login and assigned gallery | PASS |
| Staff includes a photograph in the final set and cannot delete photographs | PASS |
| Staff browser upload against mocked R2 | PASS for failure and Retry. The mocked PUT URL is `http://127.0.0.1:0/...`, so the file cannot complete in the browser. |
| Successful Staff and Owner uploads | PASS through the upload API |
| Client login, gallery view, favourite, and album selection | PASS |
| Client selection survives refresh | PASS |
| Client download before approval | PASS. No photograph download control is shown. |
| Client requests download permission, Owner approves, Client sees the approval notification | PASS |
| Client downloads the authorised final photograph | PASS. `GET /api/media/{id}?download=1` returned 200. The other photograph stayed 403. |
| Client album page approval and final album approval | PASS |
| Other Client blocked from the gallery | PASS |
| Notifications for Owner, Staff, and Client | PASS |
| Video poster and Client playback | PASS |
| Phone layout for Owner, Staff, and Client portals | PASS |
| Failed, missing, aborted, and retried uploads | PASS |
| Missing records and validation errors | PASS |

### Unresolved issues

- The Studio has no Owner screen for assigning Staff. Assignment works through the members API and was used by the tests.
- Mocked R2 cannot receive a browser PUT or return original bytes. Browser upload therefore stops at failure and Retry. Successful upload, complete, and retry were verified through the API.
- An authorised download returns a mocked `http://127.0.0.1:0/...` URL. The download API succeeded. The file itself cannot be retrieved from mocked storage.
- A 101 MB video start still returns 502 because mocked R2 does not implement multipart create.
- `npx eslint` still reports the existing 22 errors and 11 warnings. Those findings were not suppressed.
- Live Cloudflare R2, production Firebase, and the recorded Firestore indexes were not used or deployed.

### Checks

- `npx vitest run` — 28 files, 128 tests, all passed.
- `npx playwright test` — 49 tests, all passed.
- `npx tsc --noEmit` — passed.
- Isolated production `next build` through `scripts/start-test-server.mjs` — passed. The rebuilt server listened on 3100. Port 3000 was not used. `npm run build` was not run against production credentials.
- `npx eslint` — 22 errors and 11 warnings. Exit code 1.

### Vitest

| Test | Result |
| --- | --- |
| portal authentication › rejects a signed-out request, a wrong password, and an inactive account | PASS |
| portal authentication › keeps a session across refresh and revokes it on logout | PASS |
| admin and client workflows › creates, views, and edits a client without changing another client | PASS |
| admin and client workflows › assigns one gallery, edits the event, and rejects a duplicate event | PASS |
| admin and client workflows › uploads several photos and does not report a failed or missing upload as success | PASS |
| admin and client workflows › separates owner and staff permissions | PASS |
| admin and client workflows › lets the owning client use the gallery and blocks the other client | PASS |
| admin and client workflows › stores a document and rejects a missing document without creating a record | PASS |
| admin and client workflows › creates an album, sends it for review, and hides it from the other client | PASS |
| admin and client workflows › records one enquiry, lists packages, and keeps the clear confirmation from deleting records | PASS |
| final photographs › lets an owner include a photograph and remove it without deleting the file | PASS |
| final photographs › lets staff include and remove a photograph | PASS |
| final photographs › rejects a client, including one adding their own photograph | PASS |
| final photographs › rejects a signed-out caller | PASS |
| final photographs › does not create a second reference when the same photograph is included again | PASS |
| final photographs › rejects an invalid id, another client's photograph, an unfinished upload, and a missing file | PASS |
| final photographs › invalidates a final photograph when replacement starts and keeps it excluded if that replacement is aborted | PASS |
| final photographs › keeps a failed replacement out of the final set | PASS |
| final photographs › requires the replacement to be included again after it succeeds | PASS |
| final photographs › removes the reference only after the gallery photo is deleted | PASS |
| final photographs › keeps the reference when storage deletion fails | PASS |
| final photographs › keeps the reference when a photograph moves between folders | PASS |
| final photographs › leaves gallery selection, album listing, and download permission alone | PASS |
| final photograph downloads › denies a client download before the owner approves permission | PASS |
| final photograph downloads › downloads only the eligible final photograph after owner approval | PASS |
| final photograph downloads › rejects another client | PASS |
| final photograph downloads › returns no files for an empty final set, including after album delivery | PASS |
| final photograph downloads › excludes a stale reference and a replaced photograph until it is included again | PASS |
| final photograph downloads › excludes a missing stored file and fails closed when storage times out | PASS |
| final photograph downloads › blocks new links after permission is revoked without erasing an issued link | PASS |
| client home and folder gallery queries › lists only the signed-in client's visible galleries in date order | PASS |
| client home and folder gallery queries › returns unfiltered completed media and folder-scoped media in createdAt order | PASS |
| client home and folder gallery queries › blocks another client from the gallery and folder | PASS |
| permanent client deletion › rejects signed-out, staff, and client callers | PASS |
| permanent client deletion › rejects a confirmation that does not match the client | PASS |
| permanent client deletion › keeps the client when storage fails or times out | PASS |
| permanent client deletion › retries after the storage failure and still keeps payments, documents, and activity | PASS |
| permanent client deletion › lets the owner delete a disposable client and leaves another client untouched | PASS |
| event deletion › lets an owner delete an event, its files, and its child records while keeping payment history | PASS |
| event deletion › keeps the event when storage deletion fails and does not report success | PASS |
| event deletion › keeps the event when storage deletion times out | PASS |
| event deletion › retries a partial cleanup without removing retained payments or unrelated records | PASS |
| event deletion › rejects staff and unauthenticated event deletion | PASS |
| database and mocked R2 verification › records the composite indexes required by current queries | PASS |
| database and mocked R2 verification › denies client SDK Firestore reads and writes | PASS |
| database and mocked R2 verification › runs the composite notification and folder queries on the emulator | PASS |
| database and mocked R2 verification › keeps Owner, Staff, and Client gallery permissions separate | PASS |
| database and mocked R2 verification › uploads multiple photographs into the existing gallery without duplicates | PASS |
| database and mocked R2 verification › accepts a maximum-size image declaration and rejects an oversized file | PASS |
| database and mocked R2 verification › keeps failed uploads out of the gallery and allows a later retry | PASS |
| final album approval protection › rejects final approval while a page is still unapproved | PASS |
| final album approval protection › records final approval only after every page is approved | PASS |
| final album approval protection › rejects send for review after final approval without clearing it | PASS |
| final album approval protection › keeps staff, clients, and anonymous callers from changing the locked approval | PASS |
| final album approval protection › lets an owner reopen approval and reset every page without deleting history | PASS |
| final album approval protection › shows the client an album awaiting review and allows a new approval | PASS |
| logout token revocation › rejects a copied admin token after logout | PASS |
| logout token revocation › rejects a copied client token after logout | PASS |
| logout token revocation › leaves every session unchanged when logout has no token | PASS |
| logout token revocation › revokes only the authenticated account | PASS |
| logout token revocation › does not report success when revocation fails | PASS |
| logout token revocation › accepts a new login after logout | PASS |
| album production sequence › rejects skips, backward moves, duplicates, and unauthorized production changes | PASS |
| album production sequence › records the next stage once, with the actor and timestamp | PASS |
| album production sequence › continues one stage at a time and blocks delivery when a page or its file is missing | PASS |
| album page preview delivery › returns viewer pages without storage keys or original URLs | PASS |
| album page preview delivery › returns resized previews to the owning client, owner, and staff | PASS |
| album page preview delivery › rejects another client, unauthenticated requests, and the wrong portal | PASS |
| album page preview delivery › hides previews until the album is sent for client review | PASS |
| album page preview delivery › keeps the stored original after a preview request | PASS |
| video poster delivery › returns a lightweight poster to the owning client, owner, and staff | PASS |
| video poster delivery › keeps original viewing and download URLs unchanged | PASS |
| video poster delivery › rejects another client, unauthenticated requests, and missing videos | PASS |
| batched gallery previews › returns authorised previews and hides another client's photograph | PASS |
| batched gallery previews › keeps individual preview, viewing, and download routes unchanged | PASS |
| staff upload authorization › lets an owner upload without a membership document | PASS |
| staff upload authorization › lets assigned staff upload and keeps an existing assignment working | PASS |
| staff upload authorization › does not grant upload permission when a staff member opens an event | PASS |
| staff upload authorization › rejects an unassigned staff upload to another event | PASS |
| staff upload authorization › stops staff from assigning themselves | PASS |
| staff upload authorization › lets an owner assign staff and then that staff can upload | PASS |
| staff upload authorization › rejects client and unauthenticated uploads | PASS |
| staff upload authorization › keeps upload access for the staff member who creates an event | PASS |
| bounded notification queries › returns the newest admin notifications and a full unread count for owner and staff | PASS |
| bounded notification queries › returns only the signed-in client's newest notifications | PASS |
| bounded notification queries › marks one notification read and keeps unread counts accurate | PASS |
| authorization › rejects unauthenticated requests | PASS |
| authorization › lets a client open only that client's gallery | PASS |
| authorization › lets staff read studio records and blocks owner-only deletion | PASS |
| authorization › lets the owner delete disposable records and issue a reset link | PASS |
| lightbox preview delivery › returns a resized preview without changing the original download URL | PASS |
| lightbox preview delivery › rejects a preview request from another client | PASS |
| clear every client record › rejects a missing or wrong confirmation and leaves every record in place | PASS |
| clear every client record › lets an owner clear every saved record and keeps accounts, galleries, and payments | PASS |
| clear every client record › does not let a stale confirmation remove a record added later | PASS |
| clear every client record › rejects staff and unauthenticated clears | PASS |
| gallery thumbnail delivery › returns a resized thumbnail without changing original viewing or download URLs | PASS |
| enquiry API › stores a valid enquiry | PASS |
| enquiry API › rejects a missing required field without storing a record | PASS |
| enquiry API › rejects an invalid email without storing a record | PASS |
| enquiry API › rejects malformed requests without storing a record | PASS |
| enquiry API › accepts a honeypot submission without storing an enquiry | PASS |
| enquiry API › accepts a duplicate enquiry without a second record | PASS |
| enquiry API › rate limits a fourth different enquiry from the same email | PASS |
| photo deletion › recognises a missing storage object and rejects an outage | PASS |
| photo deletion › lets an owner delete a photo after the storage object is removed | PASS |
| photo deletion › lets an owner delete a photo whose storage object is already missing | PASS |
| photo deletion › keeps the photo record when storage fails | PASS |
| photo deletion › keeps the photo record when storage times out | PASS |
| photo deletion › rejects staff and unauthenticated deletes without changing the photo | PASS |
| admin portal missing records › returns a not-found enquiry instead of a generic failure | PASS |
| admin portal missing records › returns a not-found album and gallery | PASS |
| client record clear › builds the confirmation from the current count | PASS |
| client record clear › does not report complete success when a batch fails | PASS |
| client record clear › returns the removed count only after every batch commits | PASS |
| gallery folder selection › clears the previous folder immediately and drops its late response | PASS |
| create gallery › loads a gallery once when the client name is stored for the same event | PASS |
| create gallery › accepts one create submission at a time | PASS |
| event form phone › keeps a typed phone when stored client data reloads | PASS |
| album preview sizing › sizes thumbnail previews from the 72px strip and device pixel ratio | PASS |
| album preview sizing › sizes the review frame from the rendered box, and uses the viewport when enlarged | PASS |
| session revocation clock › does not wait once the sign-in second has passed | PASS |
| session revocation clock › waits until the next whole second after sign-in | PASS |
| session revocation clock › caps a future sign-in clock so logout cannot hang | PASS |
| gallery thumbnail sizing › uses rendered thumbnail size and device pixel ratio | PASS |
| gallery thumbnail sizing › clamps thumbnail and preview widths | PASS |
| lightbox preview sizing › uses viewport size and device pixel ratio | PASS |
| lightbox preview sizing › clamps preview widths to a safe range | PASS |

### Playwright

| Test | Result |
| --- | --- |
| client gallery thumbnails use resized previews on desktop | PASS |
| opening a client gallery makes one gallery GET and still loads the album | PASS |
| client album viewer uses previews and keeps review working | PASS |
| missing admin records show their error instead of a permanent loading message | PASS |
| client gallery batches thumbnails and does not reload them on Show More | PASS |
| favourite refresh and folder changes retrieve updated gallery data | PASS |
| client gallery thumbnails use resized previews on a phone | PASS |
| owner album viewer uses previews rather than originals | PASS |
| a failed photo stays visible and a storage failure does not discard the record | PASS |
| studio gallery batches thumbnails and does not reload them on Show More | PASS |
| staff album viewer uses previews rather than originals | PASS |
| studio gallery thumbnails use resized previews rather than originals | PASS |
| another client cannot open the gallery | PASS |
| homepage hero requests a viewport-sized image on a high-DPI phone | PASS |
| homepage lightbox uses a resized image on desktop | PASS |
| staff can open the gallery and records without owner-only controls | PASS |
| homepage lightbox uses a resized image on a high-DPI phone | PASS |
| homepage hero keeps desktop image quality at 1280 px | PASS |
| portfolio lightbox uses a resized image rather than the original | PASS |
| public pages request the optimised logo rather than the original PNG | PASS |
| admin logout clears the browser session and rejects the copied token | PASS |
| the original public photograph remains available unchanged | PASS |
| the client album list shows a loading state before the empty state | PASS |
| the original hero photographs remain available unchanged | PASS |
| public pages load and the main navigation reaches them | PASS |
| the versioned logo is cached immutably and replaceable images revalidate | PASS |
| an updated replaceable image is not marked immutable | PASS |
| the delete dialog says payments, activity, and documents stay | PASS |
| signed-out visits to protected pages return to the matching login | PASS |
| invalid and inactive credentials stay on the login page | PASS |
| owner studio navigation reuses manage-clients data and opening the bell does not refetch | PASS |
| an admin session survives reload and logout returns to the login page | PASS |
| a client sees a missing album error and a revision validation message | PASS |
| client logout clears the browser session and rejects the copied token | PASS |
| staff studio navigation reuses manage-clients data and opening the bell does not refetch | PASS |
| a client sees an empty dashboard, then their own gallery, and not another client's gallery | PASS |
| client gallery uses a video poster and loads the original only for playback | PASS |
| owner gallery uses a video poster rather than the original file | PASS |
| client opening the notification bell does not refetch immediately | PASS |
| staff gallery uses a video poster rather than the original file | PASS |
| manage-clients refresh shows a newly created client | PASS |
| a failed revocation keeps the admin signed in | PASS |
| owner creates a client, gallery folder, event, and album in the studio | PASS |
| portfolio categories and the portfolio redirect load | PASS |
| staff opens assigned work, manages a photograph, and retries a failed upload | PASS |
| client views the gallery, keeps a selection after refresh, and cannot download before approval | PASS |
| owner approves downloads and the client downloads only the authorised photograph | PASS |
| client approves the album and records final approval | PASS |
| owner, staff, and client portals stay usable on a phone | PASS |

Checkpoint 27 is complete. Waiting for review.

## Checkpoint 28. Staff management, Cloudflare R2, and production preparation

This checkpoint added an Owner-only Staff assignment screen in the Studio gallery, kept the existing membership upload rules, and prepared isolated upload verification against mocked R2. Production Firebase, Cloudflare R2, and Instagram were not accessed. Secret values were not printed. Pending Git work was left unstaged. Isolated tests used `http://127.0.0.1:3100` and the `dusk-dawn-test` emulators. Port 3000 was not used.

### Staff management

The Studio gallery now shows **Staff assignment** only when the signed-in account is an Owner. The Owner can list assigned members, assign an active Staff account as an editor, and remove a member after confirmation. Staff, Client, and signed-out callers still receive 403 or 401 from `GET /api/admin/events/{eventId}/members`. Assign and remove remain Owner-only on `PUT` and `DELETE /api/admin/events/{eventId}/members/{uid}`. Staff upload still requires event membership. Owner upload still works without membership. Creating a gallery still records the creating Owner as a member.

| Check | Result |
| --- | --- |
| Owner lists Staff and assigns or removes a Staff account | PASS |
| Assigned Staff can upload; removed Staff cannot | PASS |
| Staff cannot list, assign, or remove members | PASS |
| Client and signed-out callers cannot list members | PASS |
| Assigning a Client account is rejected | PASS |
| Owner browser assign and remove | PASS |
| Staff browser gallery hides Staff assignment controls | PASS |

### Cloudflare R2

Upload configuration was verified against mocked R2. JPEG, PNG, WEBP, HEIC, HEIF, MP4, and MOV starts under 100 MB returned a single mocked PUT URL. PDF and an oversized photograph were rejected. A 101 MB film start returned 502 because mocked R2 does not implement multipart create. Upload responses did not include storage credentials. The uploader still reports per-file and overall progress, keeps a failed file visible, and offers Retry. Failed uploads stay out of the gallery and can be retried. Browser PUT against mocked storage still stops at failure and Retry because the mocked URL is `http://127.0.0.1:0/...`. Successful complete and retry were verified through the upload API. Live R2 upload and retrieval were not run.

### Production preparation

`scripts/verify-production-readiness.mjs` reviewed `.env.local` and `firestore.indexes.json` without printing secret values. Live Firebase, live R2, and index deployment were skipped.

| Check | Result |
| --- | --- |
| `.env.local` present | Yes |
| Required Firebase client and Admin variables | SET |
| Required R2 variables | SET |
| Firebase project IDs match and are not `dusk-dawn-test` | Yes |
| Firebase private key looks like a PEM | Yes |
| R2 endpoint uses HTTPS and matches the account id | Yes |
| Emulator mode unset in `.env.local` | Yes |
| Composite indexes recorded in `firestore.indexes.json` | All 5 recorded |
| Firestore client SDK rules | Deny all reads and writes |
| `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM`, `STUDIO_NOTIFICATION_EMAIL` | UNSET |
| `STUDIO_OWNER_EMAIL` | UNSET |
| Instagram variables | UNSET |
| WhatsApp and Razorpay variables | UNSET |
| `ffmpeg` / `ffprobe` | Missing. `sharp` is present. Video posters fall back to a generated JPEG. |

### Remaining blockers before a safe production deployment

- The five recorded composite indexes have not been deployed to production Firestore.
- Live Cloudflare R2 upload and retrieval have not been verified.
- Live Firebase has not been contacted.
- Email notifications will record a failure while `RESEND_API_KEY` is unset.
- The public Instagram feed cannot load live posts while the Instagram variables are unset.
- `ffmpeg` and `ffprobe` are missing, so video posters use the generated JPEG fallback.
- Mocked R2 still cannot receive a browser PUT, return original bytes, or create a multipart upload.
- `npx eslint` still reports the existing 22 errors and 11 warnings. Those findings were not suppressed.
- Pending Git work is still uncommitted and was left unstaged.

### Checks

- `npx vitest run` — 30 files, 134 tests, all passed.
- `npx playwright test` — 51 tests, all passed.
- After the isolated rebuild, Staff assignment and Owner, Staff, and Client workflow Playwright tests were run again — 17 tests, all passed.
- `npx tsc --noEmit` — passed.
- Isolated production `next build` through `scripts/start-test-server.mjs` — passed. The rebuilt server listened on 3100. Port 3000 was not used. `npm run build` was not run against production credentials.
- `npx eslint` — 22 errors and 11 warnings. Exit code 1.

### Vitest

| Test | Result |
| --- | --- |
| portal authentication › rejects a signed-out request, a wrong password, and an inactive account | PASS |
| portal authentication › keeps a session across refresh and revokes it on logout | PASS |
| admin and client workflows › creates, views, and edits a client without changing another client | PASS |
| admin and client workflows › assigns one gallery, edits the event, and rejects a duplicate event | PASS |
| admin and client workflows › uploads several photos and does not report a failed or missing upload as success | PASS |
| admin and client workflows › separates owner and staff permissions | PASS |
| admin and client workflows › lets the owning client use the gallery and blocks the other client | PASS |
| admin and client workflows › stores a document and rejects a missing document without creating a record | PASS |
| admin and client workflows › creates an album, sends it for review, and hides it from the other client | PASS |
| admin and client workflows › records one enquiry, lists packages, and keeps the clear confirmation from deleting records | PASS |
| final photographs › lets an owner include a photograph and remove it without deleting the file | PASS |
| final photographs › lets staff include and remove a photograph | PASS |
| final photographs › rejects a client, including one adding their own photograph | PASS |
| final photographs › rejects a signed-out caller | PASS |
| final photographs › does not create a second reference when the same photograph is included again | PASS |
| final photographs › rejects an invalid id, another client's photograph, an unfinished upload, and a missing file | PASS |
| final photographs › invalidates a final photograph when replacement starts and keeps it excluded if that replacement is aborted | PASS |
| final photographs › keeps a failed replacement out of the final set | PASS |
| final photographs › requires the replacement to be included again after it succeeds | PASS |
| final photographs › removes the reference only after the gallery photo is deleted | PASS |
| final photographs › keeps the reference when storage deletion fails | PASS |
| final photographs › keeps the reference when a photograph moves between folders | PASS |
| final photographs › leaves gallery selection, album listing, and download permission alone | PASS |
| final photograph downloads › denies a client download before the owner approves permission | PASS |
| final photograph downloads › downloads only the eligible final photograph after owner approval | PASS |
| final photograph downloads › rejects another client | PASS |
| final photograph downloads › returns no files for an empty final set, including after album delivery | PASS |
| final photograph downloads › excludes a stale reference and a replaced photograph until it is included again | PASS |
| final photograph downloads › excludes a missing stored file and fails closed when storage times out | PASS |
| final photograph downloads › blocks new links after permission is revoked without erasing an issued link | PASS |
| client home and folder gallery queries › lists only the signed-in client's visible galleries in date order | PASS |
| client home and folder gallery queries › returns unfiltered completed media and folder-scoped media in createdAt order | PASS |
| client home and folder gallery queries › blocks another client from the gallery and folder | PASS |
| permanent client deletion › rejects signed-out, staff, and client callers | PASS |
| permanent client deletion › rejects a confirmation that does not match the client | PASS |
| permanent client deletion › keeps the client when storage fails or times out | PASS |
| permanent client deletion › retries after the storage failure and still keeps payments, documents, and activity | PASS |
| permanent client deletion › lets the owner delete a disposable client and leaves another client untouched | PASS |
| event deletion › lets an owner delete an event, its files, and its child records while keeping payment history | PASS |
| event deletion › keeps the event when storage deletion fails and does not report success | PASS |
| event deletion › keeps the event when storage deletion times out | PASS |
| event deletion › retries a partial cleanup without removing retained payments or unrelated records | PASS |
| event deletion › rejects staff and unauthenticated event deletion | PASS |
| database and mocked R2 verification › records the composite indexes required by current queries | PASS |
| database and mocked R2 verification › denies client SDK Firestore reads and writes | PASS |
| database and mocked R2 verification › runs the composite notification and folder queries on the emulator | PASS |
| database and mocked R2 verification › keeps Owner, Staff, and Client gallery permissions separate | PASS |
| database and mocked R2 verification › uploads multiple photographs into the existing gallery without duplicates | PASS |
| database and mocked R2 verification › accepts a maximum-size image declaration and rejects an oversized file | PASS |
| database and mocked R2 verification › keeps failed uploads out of the gallery and allows a later retry | PASS |
| owner staff assignment › lets the owner list staff and keeps staff, clients, and signed-out callers out | PASS |
| owner staff assignment › lets the owner assign and remove staff without changing upload rules | PASS |
| owner staff assignment › rejects assigning a client account | PASS |
| isolated image and video upload configuration › accepts the configured photograph and film types as single uploads under 100 MB | PASS |
| isolated image and video upload configuration › rejects an unsupported file type and an oversized photograph | PASS |
| isolated image and video upload configuration › uses multipart for a film larger than 100 MB and does not expose storage credentials | PASS |
| final album approval protection › rejects final approval while a page is still unapproved | PASS |
| final album approval protection › records final approval only after every page is approved | PASS |
| final album approval protection › rejects send for review after final approval without clearing it | PASS |
| final album approval protection › keeps staff, clients, and anonymous callers from changing the locked approval | PASS |
| final album approval protection › lets an owner reopen approval and reset every page without deleting history | PASS |
| final album approval protection › shows the client an album awaiting review and allows a new approval | PASS |
| logout token revocation › rejects a copied admin token after logout | PASS |
| logout token revocation › rejects a copied client token after logout | PASS |
| logout token revocation › leaves every session unchanged when logout has no token | PASS |
| logout token revocation › revokes only the authenticated account | PASS |
| logout token revocation › does not report success when revocation fails | PASS |
| logout token revocation › accepts a new login after logout | PASS |
| album production sequence › rejects skips, backward moves, duplicates, and unauthorized production changes | PASS |
| album production sequence › records the next stage once, with the actor and timestamp | PASS |
| album production sequence › continues one stage at a time and blocks delivery when a page or its file is missing | PASS |
| album page preview delivery › returns viewer pages without storage keys or original URLs | PASS |
| album page preview delivery › returns resized previews to the owning client, owner, and staff | PASS |
| album page preview delivery › rejects another client, unauthenticated requests, and the wrong portal | PASS |
| album page preview delivery › hides previews until the album is sent for client review | PASS |
| album page preview delivery › keeps the stored original after a preview request | PASS |
| video poster delivery › returns a lightweight poster to the owning client, owner, and staff | PASS |
| video poster delivery › keeps original viewing and download URLs unchanged | PASS |
| video poster delivery › rejects another client, unauthenticated requests, and missing videos | PASS |
| batched gallery previews › returns authorised previews and hides another client's photograph | PASS |
| batched gallery previews › keeps individual preview, viewing, and download routes unchanged | PASS |
| staff upload authorization › lets an owner upload without a membership document | PASS |
| staff upload authorization › lets assigned staff upload and keeps an existing assignment working | PASS |
| staff upload authorization › does not grant upload permission when a staff member opens an event | PASS |
| staff upload authorization › rejects an unassigned staff upload to another event | PASS |
| staff upload authorization › stops staff from assigning themselves | PASS |
| staff upload authorization › lets an owner assign staff and then that staff can upload | PASS |
| staff upload authorization › rejects client and unauthenticated uploads | PASS |
| staff upload authorization › keeps upload access for the staff member who creates an event | PASS |
| bounded notification queries › returns the newest admin notifications and a full unread count for owner and staff | PASS |
| bounded notification queries › returns only the signed-in client's newest notifications | PASS |
| bounded notification queries › marks one notification read and keeps unread counts accurate | PASS |
| authorization › rejects unauthenticated requests | PASS |
| authorization › lets a client open only that client's gallery | PASS |
| authorization › lets staff read studio records and blocks owner-only deletion | PASS |
| authorization › lets the owner delete disposable records and issue a reset link | PASS |
| lightbox preview delivery › returns a resized preview without changing the original download URL | PASS |
| lightbox preview delivery › rejects a preview request from another client | PASS |
| clear every client record › rejects a missing or wrong confirmation and leaves every record in place | PASS |
| clear every client record › lets an owner clear every saved record and keeps accounts, galleries, and payments | PASS |
| clear every client record › does not let a stale confirmation remove a record added later | PASS |
| clear every client record › rejects staff and unauthenticated clears | PASS |
| gallery thumbnail delivery › returns a resized thumbnail without changing original viewing or download URLs | PASS |
| enquiry API › stores a valid enquiry | PASS |
| enquiry API › rejects a missing required field without storing a record | PASS |
| enquiry API › rejects an invalid email without storing a record | PASS |
| enquiry API › rejects malformed requests without storing a record | PASS |
| enquiry API › accepts a honeypot submission without storing an enquiry | PASS |
| enquiry API › accepts a duplicate enquiry without a second record | PASS |
| enquiry API › rate limits a fourth different enquiry from the same email | PASS |
| photo deletion › recognises a missing storage object and rejects an outage | PASS |
| photo deletion › lets an owner delete a photo after the storage object is removed | PASS |
| photo deletion › lets an owner delete a photo whose storage object is already missing | PASS |
| photo deletion › keeps the photo record when storage fails | PASS |
| photo deletion › keeps the photo record when storage times out | PASS |
| photo deletion › rejects staff and unauthenticated deletes without changing the photo | PASS |
| admin portal missing records › returns a not-found enquiry instead of a generic failure | PASS |
| admin portal missing records › returns a not-found album and gallery | PASS |
| client record clear › builds the confirmation from the current count | PASS |
| client record clear › does not report complete success when a batch fails | PASS |
| client record clear › returns the removed count only after every batch commits | PASS |
| gallery folder selection › clears the previous folder immediately and drops its late response | PASS |
| create gallery › loads a gallery once when the client name is stored for the same event | PASS |
| create gallery › accepts one create submission at a time | PASS |
| event form phone › keeps a typed phone when stored client data reloads | PASS |
| album preview sizing › sizes thumbnail previews from the 72px strip and device pixel ratio | PASS |
| album preview sizing › sizes the review frame from the rendered box, and uses the viewport when enlarged | PASS |
| session revocation clock › does not wait once the sign-in second has passed | PASS |
| session revocation clock › waits until the next whole second after sign-in | PASS |
| session revocation clock › caps a future sign-in clock so logout cannot hang | PASS |
| gallery thumbnail sizing › uses rendered thumbnail size and device pixel ratio | PASS |
| gallery thumbnail sizing › clamps thumbnail and preview widths | PASS |
| lightbox preview sizing › uses viewport size and device pixel ratio | PASS |
| lightbox preview sizing › clamps preview widths to a safe range | PASS |

### Playwright

| Test | Result |
| --- | --- |
| client gallery thumbnails use resized previews on desktop | PASS |
| opening a client gallery makes one gallery GET and still loads the album | PASS |
| client album viewer uses previews and keeps review working | PASS |
| missing admin records show their error instead of a permanent loading message | PASS |
| client gallery batches thumbnails and does not reload them on Show More | PASS |
| favourite refresh and folder changes retrieve updated gallery data | PASS |
| client gallery thumbnails use resized previews on a phone | PASS |
| owner album viewer uses previews rather than originals | PASS |
| a failed photo stays visible and a storage failure does not discard the record | PASS |
| studio gallery batches thumbnails and does not reload them on Show More | PASS |
| staff album viewer uses previews rather than originals | PASS |
| studio gallery thumbnails use resized previews rather than originals | PASS |
| another client cannot open the gallery | PASS |
| homepage hero requests a viewport-sized image on a high-DPI phone | PASS |
| homepage lightbox uses a resized image on desktop | PASS |
| staff can open the gallery and records without owner-only controls | PASS |
| homepage lightbox uses a resized image on a high-DPI phone | PASS |
| homepage hero keeps desktop image quality at 1280 px | PASS |
| portfolio lightbox uses a resized image rather than the original | PASS |
| public pages request the optimised logo rather than the original PNG | PASS |
| admin logout clears the browser session and rejects the copied token | PASS |
| the original public photograph remains available unchanged | PASS |
| the client album list shows a loading state before the empty state | PASS |
| the original hero photographs remain available unchanged | PASS |
| public pages load and the main navigation reaches them | PASS |
| the versioned logo is cached immutably and replaceable images revalidate | PASS |
| an updated replaceable image is not marked immutable | PASS |
| the delete dialog says payments, activity, and documents stay | PASS |
| signed-out visits to protected pages return to the matching login | PASS |
| invalid and inactive credentials stay on the login page | PASS |
| owner studio navigation reuses manage-clients data and opening the bell does not refetch | PASS |
| an admin session survives reload and logout returns to the login page | PASS |
| a client sees a missing album error and a revision validation message | PASS |
| client logout clears the browser session and rejects the copied token | PASS |
| staff studio navigation reuses manage-clients data and opening the bell does not refetch | PASS |
| a client sees an empty dashboard, then their own gallery, and not another client's gallery | PASS |
| client gallery uses a video poster and loads the original only for playback | PASS |
| owner gallery uses a video poster rather than the original file | PASS |
| client opening the notification bell does not refetch immediately | PASS |
| staff gallery uses a video poster rather than the original file | PASS |
| manage-clients refresh shows a newly created client | PASS |
| a failed revocation keeps the admin signed in | PASS |
| owner creates a client, gallery folder, event, and album in the studio | PASS |
| owner can assign and remove staff from the gallery | PASS |
| staff cannot open the owner staff assignment controls | PASS |
| portfolio categories and the portfolio redirect load | PASS |
| staff opens assigned work, manages a photograph, and retries a failed upload | PASS |
| client views the gallery, keeps a selection after refresh, and cannot download before approval | PASS |
| owner approves downloads and the client downloads only the authorised photograph | PASS |
| client approves the album and records final approval | PASS |
| owner, staff, and client portals stay usable on a phone | PASS |

Checkpoint 28 is complete. Waiting for review.

## Checkpoint 29. Production verification

This checkpoint verified production Firebase and Cloudflare R2. The website was not deployed. Existing client data was not modified. Temporary R2 objects were created only under `checkpoint-29-verification/` and then deleted. Pending Git work was left unstaged. Secret values were not printed.

### Firebase

| Check | Result |
| --- | --- |
| Required Firebase variables present, project IDs match, project is not `dusk-dawn-test` | PASS |
| Production Firebase Admin Firestore connection | PASS |
| Production Firebase Authentication connection | PASS |
| Production Firestore collection count | 0 |
| Production Authentication user count | 0 |
| Client SDK read of `users` denied | PASS. HTTP 403. |
| Client SDK create denied | PASS. HTTP 403. |
| Unauthenticated Firestore list denied | PASS. HTTP 403. |
| Deployed production rules deny client SDK read and write | PASS |
| Deployed production rules match local `firestore.rules` source | FAIL. Production rules deny all access. The local file is longer because it includes comments. |
| Five composite indexes deployed | FAIL. Firebase CLI is not logged in. The Admin service account received 403 when creating indexes. Deployed composite index count remains 0. |
| Production query readiness for the five composite queries | FAIL. The empty production queries returned successfully, but the required composite indexes are still undeployed. |

### Cloudflare R2

A 277-byte JPEG was uploaded under `checkpoint-29-verification/{stamp}/`. Client prefixes `events/`, `clients/`, and `album-projects/` were not listed, read, or deleted.

| Check | Result |
| --- | --- |
| R2 configuration uses HTTPS and matches the account | PASS |
| R2 connection and test-prefix listing | PASS. Initial test-prefix object count was 0. |
| Image upload of the test JPEG | PASS |
| Stored file metadata | PASS. 277 bytes, `image/jpeg`. |
| Original retrieval through GetObject | PASS. 277 bytes, hash matched the uploaded file. |
| Signed download retrieval | PASS. HTTP 200, 277 bytes, hash matched. |
| Signed URL did not expose storage credentials | PASS |
| Preview generated from the retrieved original | PASS. Width 24, 272 bytes. |
| Retrieval of a missing test object fails | PASS |
| Aborted multipart upload leaves no object | PASS |
| Retry upload after the failed path | PASS |
| Cleanup deleted only the two test objects | PASS. Remaining test-prefix objects: 0. |
| Existing client files modified | PASS. No client keys were touched. |

### Complete workflow

| Check | Result |
| --- | --- |
| Isolated Admin → Upload → gallery → view → select → download | PASS. Website workflow Playwright tests passed on port 3100. |
| Isolated Owner, Staff, and Client permissions | PASS. Authorization, Staff assignment, Staff upload, and final download tests passed. |
| Production Admin → Upload → Cloudflare R2 → Client Gallery → View → Select → Download | FAIL. The website is not deployed. Production Authentication has 0 users. Production Firestore has 0 collections. `STUDIO_OWNER_EMAIL` is unset. |

### Production readiness

| Check | Result |
| --- | --- |
| Required Firebase and R2 variables | PASS. All SET. |
| Emulator mode unset in `.env.local` | PASS |
| Firebase connectivity | PASS |
| R2 connectivity | PASS |
| `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM`, `STUDIO_NOTIFICATION_EMAIL` | FAIL. UNSET. |
| `STUDIO_OWNER_EMAIL` | FAIL. UNSET. |
| Instagram variables | FAIL. UNSET. |
| WhatsApp and Razorpay variables | UNSET. Optional. |
| `ffmpeg` / `ffprobe` | FAIL. Missing. Video posters fall back to a generated JPEG. |
| Public site `duskndawnevents.com` | FAIL. The domain returned HTTP 500. The website was not deployed in this checkpoint. |
| Website deployment | Not started. |

### Remaining blockers

- The five composite Firestore indexes are not deployed. The current Admin service account cannot create them, and Firebase CLI is not logged in.
- Production query readiness is not confirmed while those indexes remain undeployed.
- Production Authentication has no users, and `STUDIO_OWNER_EMAIL` is unset, so Owner, Staff, and Client production logins cannot be verified.
- Production Firestore has no portal collections.
- The production Admin → Client download workflow cannot run until the website is deployed and portal accounts exist.
- Email notifications will not send while `RESEND_API_KEY` is unset.
- The public Instagram feed cannot load live posts while the Instagram variables are unset.
- `ffmpeg` and `ffprobe` are missing.
- `duskndawnevents.com` returned HTTP 500.
- Pending Git work is still uncommitted and was left unstaged.
- The website has not been deployed.

### Checks

- Production Firebase Admin and Auth connection — PASS.
- Production Firestore rules client-SDK denial — PASS.
- Production composite index deployment — FAIL.
- Live R2 upload, retrieval, preview, signed download, failure, retry, and test-prefix cleanup — PASS.
- Isolated Vitest permission files — 4 files, 22 tests, all passed.
- Isolated Playwright workflow files — 12 tests, all passed.
- Isolated server on 3100 remained HTTP 200. Port 3000 was not used.

Checkpoint 29 is complete. Waiting for review before website deployment.

## Checkpoint 25E1. Duplicate Client gallery requests

Opening a Client gallery now uses the first successful gallery response. The album request stays separate. Favourite, selection, download, album actions, and folder changes still refresh gallery data.

### Loading flow before the change

`app/client/(portal)/events/[eventId]/page.tsx` made these gallery requests on open:

1. `GET /api/client/events/{eventId}` with no folder, used only to read `subGalleries[0]`.
2. The same unfiltered GET again, because setting `subGalleryId` retriggered the discovery effect.
3. `GET /api/client/events/{eventId}?subGalleryId={firstFolder}` from `load()`.
4. `GET /api/client/events/{eventId}/album`.

The first response already contained folders and every completed asset. The page discarded that media and fetched again.

Measured on port 3100 before the change, with one photograph in `main`:

| Request | Count |
| --- | --- |
| Gallery GET | 3 |
| Album GET | 1 |

The three gallery URLs were `/api/client/events/{id}`, `/api/client/events/{id}` again, and `/api/client/events/{id}?subGalleryId=main`.

### Implementation

The opening effect now keeps the first successful gallery payload. It selects the first folder from that payload, shows that folder’s photographs, and then loads the album. A ref skips the follow-up `load()` that used to repeat the gallery GET after `subGalleryId` was set.

`load()` is unchanged for later refreshes. Favourite, selection, download, album approve/revision, and folder changes still call `GET /api/client/events/{eventId}?subGalleryId=…` and the album route. Locked-gallery handling still uses `/api/client/home` for the locked screen. Authentication, event ownership, and client isolation stay on the existing API routes. The reused payload lives only in that page’s React state for the signed-in session. It is not shared across clients.

Displayed folder order still comes from `foldersForClientPortal`. The first folder’s photographs are the same completed assets the previous folder GET returned, in the same `createdAt` order.

### Request counts after the change

Measured with `tests/e2e/client-gallery-requests.spec.ts` on port 3100:

| Action | Gallery GET before | Gallery GET after | Album GET after |
| --- | --- | --- | --- |
| Open gallery | 3 | 1 (`/api/client/events/{id}`) | 1 |
| Favourite a photograph | refresh GET | 1 folder GET | 1 |
| Switch folder | folder GET | 1 folder GET | 1 |

Opening the gallery now shows only the first folder’s photographs. Another client still sees `Event was not found.`

### Tests

- `npx playwright test tests/e2e/client-gallery-requests.spec.ts` — 3 passed
- Regression: `tests/e2e/gallery-thumbnails.spec.ts` and `tests/e2e/portal-workflows.spec.ts` — 7 passed
- `npx vitest run tests/api/authorization.test.ts tests/api/portal-workflows.test.ts tests/api/gallery-thumbnail.test.ts` — 15 passed
- `npx tsc --noEmit` — passed
- Isolated `next build` through `scripts/start-test-server.mjs` — passed
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Files changed for 25E1

- `app/client/(portal)/events/[eventId]/page.tsx`
- `tests/e2e/client-gallery-requests.spec.ts`
- `API_FIRESTORE_PERFORMANCE_AUDIT.md`

### Remaining limitations

- Opening still reads every completed asset in the event, then keeps the first folder in the browser.
- Folder changes still refetch that folder from the API.
- Thumbnail request fan-out was left for 25E2 and 25E3.
- Other 25E findings were not changed.

## Checkpoint 25E4. Client home and folder gallery queries

Client home now reads only the signed-in client’s events. Folder gallery requests now read only completed assets in the selected folder. Unfiltered gallery requests still return every completed asset in the event, in the same `createdAt` order.

### Measurements before the change

Measured on the pre-change isolated server at port 3100. The fixture held 5 events: 4 belonging to the signed-in client, including one cancelled and one archived, and 1 belonging to another client. The primary gallery held 14 asset documents: 8 completed Reception photographs, 5 completed Ceremony photographs, and 1 incomplete Reception upload.

| Request | Documents read | Result |
| --- | --- | --- |
| `GET /api/client/home` | 5 event documents | 2 galleries: `E4 Later Event` (`2026-12-28`), then `E4 Client` (`2026-12-20`) |
| Unfiltered gallery GET | 14 asset documents | 13 completed photographs, Ceremony then Reception, `createdAt` descending |
| Reception folder GET | 14 asset documents | 8 Reception photographs, `reception-07.jpg` through `reception-00.jpg` |
| Ceremony folder GET | 14 asset documents | 5 Ceremony photographs, `ceremony-04.jpg` through `ceremony-00.jpg` |

The Firestore emulator does not expose billed-read counters. These counts are the documents returned by the queries those routes ran. Cancelled and archived galleries stayed hidden. The other client’s home listed only that client’s gallery. Another client opening the primary gallery received `404`. Staff `GET /api/admin/events/{id}` still returned 13 completed assets.

### Implementation

`clientHome` now queries `events` where `clientId == session.uid`. The uid comes from `requireClient`, which uses the verified session. The same cancelled/archived filter and the same date descending, then `createdAt` descending, sort stay in memory. A single-field `clientId` index is enough for that query. Cancelled and archived rows for that client are still read, then dropped, so missing `archived` fields keep the previous visibility rule.

`eventMedia` now queries completed assets only. When `subGalleryId` is present, it also filters `subGalleryId` in Firestore. Unfiltered calls, including staff `getEvent`, still return every completed asset in the event. Ordering stays `createdAt` descending in memory. Gallery APIs still return the full matching set; `MediaGrid` still windows 24 photographs at a time.

`listEvents()` is unchanged for staff dashboards, calendars, and studio lists.

### Index requirements

No `firestore.indexes.json` existed before this checkpoint. The emulator accepted the new folder query without a deployed index.

Production needs this composite index, which was recorded in `firestore.indexes.json` and **not deployed**:

- Collection group: `assets`
- Query scope: `COLLECTION`
- Fields: `status` ascending, `subGalleryId` ascending

Client home uses only `clientId == session.uid`, which does not need a composite index. Deploy the `assets` index separately before relying on folder queries in production. This checkpoint did not deploy indexes or any other production change.

### Measurements after the change

The same fixture shape was measured again on the rebuilt isolated server:

| Request | Documents read before | Documents read after | Result after |
| --- | --- | --- | --- |
| `GET /api/client/home` | 5 events | 4 events | Same 2 galleries, same order |
| Unfiltered gallery GET | 14 assets | 13 completed assets | Same 13 photographs, same order |
| Reception folder GET | 14 assets | 8 completed Reception assets | Same 8 photographs, same order |
| Ceremony folder GET | 14 assets | 5 completed Ceremony assets | Same 5 photographs, same order |

The other client still saw only that client’s gallery. Another client still received `404` for the primary gallery and folder. Unauthenticated home remained `401`. Staff home remained `403`. Staff event detail still returned 13 completed assets.

### Tests

- `npx vitest run tests/api/client-home-folder-queries.test.ts` — 3 passed. That fixture used 4 client events and 3 other-client events, both folders, unfiltered media, sorting, cancelled/archived hiding, and cross-client denial.
- Regression: `npx vitest run tests/api/authorization.test.ts tests/api/portal-workflows.test.ts tests/api/gallery-thumbnail.test.ts tests/api/media-preview-batch.test.ts` — 17 passed
- Regression: `npx playwright test tests/e2e/client-gallery-requests.spec.ts tests/e2e/gallery-show-more.spec.ts tests/e2e/gallery-thumbnails.spec.ts tests/e2e/portal-workflows.spec.ts` — 12 passed. Show More pagination still displayed 24 photographs, then 30.
- `npx tsc --noEmit` — passed
- Isolated `next build` through `scripts/start-test-server.mjs` — passed
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Files changed for 25E4

- `app/lib/platform.ts`
- `firebase.json`
- `firestore.indexes.json`
- `tests/api/client-home-folder-queries.test.ts`
- `API_FIRESTORE_PERFORMANCE_AUDIT.md`

### Remaining limitations

- Opening a Client gallery still uses the unfiltered GET, so it still reads every completed asset in the event before the browser keeps the first folder.
- Studio folder screens still load the full event media list and filter in the browser.
- Folder queries match stored `subGalleryId`. Current uploads always write that field.
- Gallery APIs still return every matching photograph; only the browser paginates.
- The production `assets` composite index has not been deployed.
- Other 25E findings were not changed.

## Checkpoint 25E5. Notification polling and Studio navigation

Admin and Client notification lists now read only the newest displayed page. Unread counts still cover every unread notification. The 60-second poll remains. Opening the bell no longer repeats a request that already succeeded. Studio navigation reuses the manage-clients badge load until the Manage Clients section is opened again.

### Measurements before the change

Measured on the pre-change isolated server at port 3100. The fixture stored 68 admin notifications and 70 notifications for the signed-in client.

| Check | Stored | List documents read | Displayed | Unread |
| --- | --- | --- | --- | --- |
| Admin notifications | 68 | 68 | 40 | 65 |
| Client notifications | 70 | 70 | 50 | 52 |

Owner and Staff both received the same newest 40 admin items. The client list was `E5 Client 00` through `E5 Client 49`, newest first. Another client saw only that client’s 3 notifications.

Studio navigation, Owner:

| After login | Clients | Albums | Enquiries |
| --- | --- | --- | --- |
| 1 manage-clients call | 2 | 3 | 4 |

Staff made 3 manage-clients calls across create-gallery, Clients, and Packages. Opening the admin or client bell added a second notification GET immediately after login.

### Implementation

`listAdminNotifications` now queries `adminNotifications` ordered by `createdAt` descending with `limit(40)`. `listClientPortalNotifications` now queries `clientId == session.uid`, ordered by `createdAt` descending, with `limit(50)`. The client id still comes from `requireClientSession`. Unread counts still use the existing unread queries, so older unread rows outside the displayed page still count. Mark-read, mark-all-read, and read/unread styling are unchanged. There is no separate dismiss action.

Admin `GET /api/admin/notifications` now runs `processDueReminders` once, then loads the bounded list and unread count. The 60-second interval is unchanged. Opening the bell reloads only if the first load has not succeeded.

The studio shell keeps the manage-clients badge result in that signed-in session’s React state. Unrelated route changes reuse it. Entering `/admin/manage-clients` refreshes the badge. The manage-clients page still loads its own list, including loading and error states. Nothing is stored in `localStorage` or shared across users.

### Index requirements

Admin `orderBy("createdAt")` uses the automatic single-field index. Client lists now need this composite index, recorded in `firestore.indexes.json` and **not deployed**:

- Collection group: `clientPortalNotifications`
- Query scope: `COLLECTION`
- Fields: `clientId` ascending, `createdAt` descending

The emulator accepted the query without a production index deployment.

### Measurements after the change

The same fixture shape was measured again on the rebuilt isolated server:

| Check | List documents read before | List documents read after | Displayed | Unread |
| --- | --- | --- | --- | --- |
| Admin notifications | 68 | 40 | 40 | 65 |
| Client notifications | 70 | 50 | 50 | 52 |

Ordering, Owner/Staff results, and cross-client isolation stayed the same. Owner manage-clients calls stayed at 1 across login, Clients, Albums, and Enquiries. Staff made 1 manage-clients call across three routes. Opening either bell left the notification GET count at 1. After Mark all read, both bells issued one refresh GET. After 61 seconds, both bells issued the next 60-second poll GET.

A newly created client appeared on Manage Clients after reload.

### Tests

- `npx vitest run tests/api/notification-queries.test.ts` — 3 passed
- `npx playwright test tests/e2e/studio-navigation-notifications.spec.ts` — 4 passed
- Regression: `npx vitest run tests/api/authorization.test.ts tests/api/portal-workflows.test.ts tests/api/client-home-folder-queries.test.ts` — 17 passed
- Regression: `npx playwright test tests/e2e/portal-workflows.spec.ts tests/e2e/admin-portal-ui.spec.ts tests/e2e/logout.spec.ts` — 12 passed
- `npx tsc --noEmit` — passed
- Isolated `next build` through `scripts/start-test-server.mjs` — passed
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Files changed for 25E5

- `app/lib/studio/admin-notifications.ts`
- `app/lib/studio/client-portal-notifications.ts`
- `app/api/admin/notifications/route.ts`
- `app/components/panel/admin-notifications.tsx`
- `app/components/panel/client-notifications.tsx`
- `app/admin/(studio)/shell.tsx`
- `firestore.indexes.json`
- `tests/api/notification-queries.test.ts`
- `tests/e2e/studio-navigation-notifications.spec.ts`
- `API_FIRESTORE_PERFORMANCE_AUDIT.md`

### Remaining limitations

- Unread counts still read every unread notification document.
- `/api/admin/manage-clients` still reads every client and every event when it does run.
- The shell badge refreshes when Manage Clients is opened, not after every gallery mutation on another page.
- The production `clientPortalNotifications` composite index has not been deployed.
- Other 25E findings were not changed.

## Checkpoints 25E2 and 25E3. Gallery media request optimisation

Show More now requests thumbnails only for photographs that are not already on screen. Visible gallery photographs now load through one batched preview request per page of up to 24 images. Individual `GET /api/media/{id}` preview, viewing, and download routes stay in place for lightbox, fallback, video, and download.

### Measurements before the change

Measured on the pre-change isolated server at port 3100 with a 30-photograph gallery in `main`:

| Gallery | Open | After Show More | Added by Show More |
| --- | --- | --- | --- |
| Client | 24 `GET /api/media/{id}?preview=1` | 54 preview GETs | 30 |
| Studio | 24 `GET /api/media/{id}?preview=1` | 54 preview GETs | 30 |

Show More added 30 requests because the first 24 photographs were requested again and the remaining 6 were requested once. No batch preview route existed.

The Firestore emulator does not expose billed-read counters. Each individual preview reads `users/{uid}`, `uploadAssets/{assetId}`, `events/{eventId}`, and `events/{eventId}/assets/{assetId}`. The first page of 24 previews was therefore 96 document reads. After Show More, 54 preview calls were 216 document reads.

### Implementation

`MediaGrid` still shows 24 items, then adds 24 more. `pageKey` still changes when Show More expands the window, but the load effect now skips any asset id that already has a URL in `urlsRef`. Already rendered blob URLs stay until the grid unmounts. Newly shown photographs still request thumbnails. Ordering, the 24-item window, and `thumbnailPixelWidth` sizing are unchanged.

Image thumbnails now `POST /api/media/previews` with the missing asset ids and the measured width. The route is `app/api/media/previews/route.ts`. Work lives in `mediaPreviewBatch` in `app/lib/studio/media-preview.ts`. A batch accepts at most 24 unique ids. The handler:

1. Calls `currentSession` once, including token verification and the `users/{uid}` read.
2. `getAll`s the requested `uploadAssets` documents.
3. `getAll`s the unique event documents.
4. Checks client ownership and gallery lock for every asset independently.
5. `getAll`s only the authorised asset documents.
6. Returns resized preview bytes keyed by asset id.

The response uses `Cache-Control: private, no-store`. It does not return storage keys, event ids, filenames, or other private asset metadata. A forbidden, missing, or other-client asset returns `{ assetId, error: "Media was not found." }` and does not leak another photograph. Session, event, and asset reads are shared only inside that one request. Nothing is cached across clients or later requests.

If a batch item fails, the grid falls back to the existing individual preview request, then to the original viewing URL. Videos still use `GET /api/media/{id}`. Lightbox still uses `GET /api/media/{id}?preview=1&w=…`. Download still uses `GET /api/media/{id}?download=1`. Final Photograph download checks were not changed.

### Measurements after the change

Measured on the rebuilt isolated server at port 3100 with the same 30-photograph fixture shape:

| Gallery | Open | After Show More | Added by Show More |
| --- | --- | --- | --- |
| Client | 24 images, 1 batch, 0 individual previews | 30 images, 2 batches, 0 individual previews | 1 batch |
| Studio | 24 images, 1 batch, 0 individual previews | 30 images, 2 batches, 0 individual previews | 1 batch |

The visible client order after Show More was `e2-after-29.jpg` through `e2-after-00.jpg`, matching `createdAt` descending. Opening a photograph still issued one individual `preview=1` lightbox request.

Derived Firestore reads for the same fixture:

| Action | Before | After |
| --- | --- | --- |
| First page of 24 | 96 reads (24 × user, uploadAssets, event, asset) | 50 reads (1 user + 24 uploadAssets + 1 event + 24 assets) |
| Show More remaining 6 | 120 additional reads from 30 repeated preview calls | 14 reads (1 user + 6 uploadAssets + 1 event + 6 assets) |
| Open plus Show More | 216 reads | 64 reads |

A 24-id batch returned 24 previews. The remaining 6-id batch returned 6 previews. Neither payload contained `events/` or `uploadAssets`.

### Security checks

Measured against the same isolated fixture and `tests/api/media-preview-batch.test.ts`:

- Unauthenticated `POST /api/media/previews` returned `401`.
- Another client requesting the first client’s photograph received `Media was not found.`
- A mixed batch returned the owning client’s preview and `Media was not found.` for the other client’s photograph and for `missing-asset-id`.
- Individual `GET /api/media/{id}?preview=1&w=640` still returned `200`.
- Individual viewing still returned a mocked R2 URL.
- Client `GET /api/media/{id}?download=1` still returned `403` when the photograph was not an approved Final Photograph download.
- Studio download still returned `200` and a mocked R2 URL.

### Tests

- `npx playwright test tests/e2e/gallery-show-more.spec.ts tests/e2e/gallery-thumbnails.spec.ts` — 5 passed
- `npx vitest run tests/api/media-preview-batch.test.ts` — 2 passed
- Regression: `npx vitest run tests/api/authorization.test.ts tests/api/portal-workflows.test.ts tests/api/gallery-thumbnail.test.ts tests/api/lightbox-preview.test.ts tests/api/final-download-restriction.test.ts` — 24 passed
- Regression: `npx playwright test tests/e2e/client-gallery-requests.spec.ts tests/e2e/portal-workflows.spec.ts` — 7 passed
- `npx tsc --noEmit` — passed
- Isolated `next build` through `scripts/start-test-server.mjs` — passed
- `npx eslint` — 22 errors and 11 warnings. Those existing findings were not suppressed. Exit code 1.

### Files changed for 25E2 and 25E3

- `app/components/panel/media-grid.tsx`
- `app/lib/studio/media-preview.ts`
- `app/api/media/previews/route.ts`
- `tests/e2e/gallery-thumbnails.spec.ts`
- `tests/e2e/gallery-show-more.spec.ts`
- `tests/api/media-preview-batch.test.ts`
- `API_FIRESTORE_PERFORMANCE_AUDIT.md`

### Remaining limitations

- Firestore billed-read counters are still unavailable on the emulator. After counts are derived from the batch read path and the measured request counts.
- Lightbox, preview-failure fallback, and video cards still use individual `/api/media` requests.
- The batch response carries base64 preview bytes. Request count and repeated metadata reads fell; payload encoding was not separately optimised.
- A batch is limited to 24 photographs, matching the current gallery page size.
- Gallery JSON still returns every completed photograph in the event or folder. Other 25E findings were not changed.

## Method

Source inspection covered gallery media loading, client home, folder galleries, studio lists, notification polling, and portal refetching. Runtime checks then used a temporary isolated fixture:

- 1 client gallery with 26 photographs in `main` and 8 in a second folder
- 4 extra events belonging to another client
- 20 extra admin notifications on top of 48 leftover emulator rows
- 70 client notifications for the fixture client

The fixture was deleted afterwards. Emulator counts returned to 0 events, 0 users, 48 admin notifications, 50 client notifications, 11 album projects, and 598 activity logs.

Firestore billed-read counters were not available on the emulator. Document-read estimates below come from the query code plus the fixture sizes. HTTP status, payload size, and request counts were measured directly.

## Runtime evidence

| Check | Result |
| --- | --- |
| Client home | `200`. Returned 1 gallery while the emulator held 5 events. Payload 501 bytes. |
| Client gallery without `subGalleryId` | `200`. Returned all 34 completed assets. Payload 12,465 bytes. |
| Client gallery `?subGalleryId=main` | `200`. Returned 26 assets. Payload 9,753 bytes. |
| Client album | `200`. |
| First gallery page previews | 24 `GET /api/media/{id}?preview=1&w=382` requests, all `200`, 16,488 bytes total, 54 ms wall time on mocked storage. |
| Other client opening the same gallery | `404` `Event was not found.` |
| Client notifications | 70 stored for the client, 50 listed, unread count 52. |
| Admin notifications | 68 stored, 40 listed, unread count 61. |
| Studio event detail | `200`. Returned all 34 assets. |
| Studio workspace | `200`. `photoCount` 34. |
| Album list and summary | Both `200`. Both reported 11 projects. |

Opening one client gallery currently costs: session check, two full gallery GETs, one album GET, then one preview request per visible photograph. The first gallery GET already returns every completed asset in the event.

## Constraints for any later change

- Keep authentication, role checks, event ownership, gallery lock, download approval, and Final Photograph rules.
- Keep current result sets and sort order unless a later checkpoint explicitly changes them.
- Do not share cached gallery, media, or notification payloads across clients or staff sessions.
- Query by `clientId` only after the session identity is known. A client query must use `session.uid`, never a caller-supplied client id.
- A batch media endpoint must authorise every asset independently. One forbidden asset must not leak another client’s file.
- Private media and portal JSON should stay uncached by shared CDNs.

---

## 1. Gallery media loading

### 1.1 One authenticated preview request per visible photograph

**File and function:** `app/components/panel/media-grid.tsx` `MediaGrid` (`previewBlob`, `originalUrl`, page `useEffect` around lines 73–145). Route: `app/api/media/[assetId]/route.ts` `GET`. Preview work: `app/lib/studio/media-preview.ts` `mediaPreview` and `previewSource`. Viewing URL: `app/lib/platform.ts` `mediaUrl`.

**Current behaviour:** The grid shows 24 items at a time. Each photograph triggers `GET /api/media/{assetId}?preview=1&w=…` with a Bearer token and `cache: "no-store"`. Each video triggers `GET /api/media/{assetId}` for an original URL. The isolated fixture issued 24 preview requests for the first page.

**Why it is inefficient:** Each preview is a separate HTTP round trip, token verification, and storage read. Twenty-four visible photographs therefore create 24 API calls before the cards can paint. Checkpoint 25B reduced bytes per card; the request count stayed one per photograph.

**Recommended optimisation:** Return authorised preview URLs, or preview bytes keyed by asset id, with the gallery payload. Alternatively add one batch preview endpoint that accepts the current page of asset ids. Keep the existing per-asset route for lightbox fallback, video, and download.

**Security and permission implications:** A batch must call the same session, ownership, lock, and completed-status checks as `previewSource` for every id. Do not accept a client-supplied event id as proof of access. Do not put preview responses in a shared cache. Keep `Cache-Control: private, no-store` unless a later design uses unguessable, short-lived, per-user URLs.

**How to measure:** Open a client or studio gallery with at least 24 photographs. Count `/api/media` requests before first paint. After a batch change, the first page should need one gallery request plus at most one batch media request, and a second client must still receive 404 for the first client’s assets.

**25E3 status:** Implemented. The first page now uses one `POST /api/media/previews` request. Individual preview URLs remain for lightbox and fallback.

### 1.2 Each media request repeats the same Firestore lookups

**File and function:** `app/lib/platform.ts` `currentSession` and `mediaUrl`. `app/lib/studio/media-preview.ts` `previewSource`. `app/lib/auth-server.ts` `requireAuthenticatedUser`.

**Current behaviour:** Every `/api/media/{id}` call verifies the ID token with revocation checking, reads `users/{uid}`, reads `uploadAssets/{assetId}`, reads `events/{eventId}`, then reads `events/{eventId}/assets/{assetId}`. A client download also runs `prepareFinalDownloadSet`, which reads every Final Photograph and then each matching asset.

**Why it is inefficient:** The first page of 24 previews repeats the user and event reads 24 times. The event document is identical for every photograph in that gallery. Final Photograph download preparation is repeated per download request.

**Recommended optimisation:** After the session is established, load the event once per batch. Keep the per-asset `uploadAssets` and asset reads, or replace them with `getAll` for the requested ids. For downloads, prepare the Final Photograph set once per request, not once per file inside a loop of separate HTTP calls.

**Security and permission implications:** Token revocation checks and the active-user read must stay on every request. Event ownership and lock checks must stay. Caching the event document is safe only inside one request, keyed by the authenticated uid and event id.

**How to measure:** Log Firestore document reads for one 24-thumbnail page. Today that page is about 24 × (user + uploadAssets + event + asset) reads, plus token checks. After batching, user and event reads should occur once per page request.

**25E3 status:** Implemented for gallery thumbnail batches. One page request now reads the user once and each unique event once. Individual preview, viewing, and download routes still perform the original per-request reads.

### 1.3 “Show more photographs” reloads thumbnails that are already on screen

**File and function:** `app/components/panel/media-grid.tsx` `MediaGrid` (`visible`, `pageKey`, `shown`, “Show more photographs” around lines 60–63 and 420–421).

**Current behaviour:** `pageKey` is built from every currently shown item. Clicking “Show more photographs” raises `visible` from 24 to 48, which changes `pageKey` and reruns `Promise.all` for all 48 items. Existing blob URLs are revoked and replaced.

**Why it is inefficient:** The second page re-requests the first 24 previews. A 72-photograph folder would request 24 + 48 + 72 preview calls instead of 24 + 24 + 24.

**Recommended optimisation:** Request previews only for asset ids that do not already have a URL. Keep already rendered blob URLs until the grid unmounts or the folder changes.

**Security and permission implications:** Reusing an in-memory blob URL for the same signed-in session is safe. Do not persist those blobs to `localStorage` or a shared cache. A folder change or logout must drop them.

**How to measure:** Open a folder with more than 24 photographs, count preview requests, click “Show more photographs”, and count again. The second page should add about 24 requests, not 48.

**25E2 status:** Implemented. Show More now requests only photographs that do not already have a thumbnail URL.

### 1.4 Lightbox and preview failure add extra media requests

**File and function:** `app/components/panel/media-grid.tsx` `MediaGrid` lightbox `useEffect` (lines 168–189) and image `onError` fallback (lines 211–220).

**Current behaviour:** Opening a photograph fetches another preview at lightbox width. If the card preview fails, the grid requests the original viewing URL. If the lightbox preview fails, it also falls back to the original URL.

**Why it is inefficient:** The opened photograph is fetched twice: once as a thumbnail and once at lightbox size. Failures double the work again. This is smaller than the per-card fan-out, but it still repeats the four Firestore reads from finding 1.2.

**Recommended optimisation:** Keep a separate lightbox size. Reuse the already authorised asset metadata from the gallery payload so the lightbox request does not need a new ownership discovery path. Keep the original-URL fallback for genuine preview failures.

**Security and permission implications:** Lightbox and fallback routes must keep the same auth checks. Do not fall back to an original URL for a client who is not allowed to view that gallery.

**How to measure:** Open one photograph and count `/api/media` calls. Confirm a failed preview still cannot open another client’s original.

### 1.5 Studio and client galleries both pay the per-photograph cost

**File and function:** `MediaGrid` is used by `app/client/(portal)/events/[eventId]/page.tsx`, `app/admin/(studio)/create-gallery/page.tsx`, `app/admin/(studio)/events/[eventId]/page.tsx`, `app/admin/(studio)/manage-clients/[clientId]/events/[eventId]/page.tsx`, and `app/admin/(studio)/manage-clients/[clientId]/events/[eventId]/folders/[subGalleryId]/page.tsx`.

**Current behaviour:** Every one of those screens renders `MediaGrid`, so each visible photograph still makes its own `/api/media` request after the gallery JSON has already listed the assets.

**Why it is inefficient:** The gallery payload already knows the asset ids, filenames, and folder. The browser then rediscovers and re-authorises each file.

**Recommended optimisation:** Apply the same batching or payload-URL change to every `MediaGrid` caller. Studio downloads can keep using `GET /api/media/{id}?download=1`.

**Security and permission implications:** Staff and client responses must stay separate. A staff batch may include unpublished workflow fields; a client batch must not.

**How to measure:** Repeat the 24-photograph request count on the client gallery, create-gallery folder view, event folder view, and manage-clients gallery.

---

## 2. Firestore queries

### 2.1 Client home reads every event, then keeps one client’s rows

**File and function:** `app/lib/platform.ts` `clientHome` (lines 837–841) and `listEvents` (lines 366–368). Page: `app/client/(portal)/page.tsx` loads `/api/client/home` and `/api/client/documents` together.

**Current behaviour:** `clientHome` calls `listEvents()`, which reads the entire `events` collection, then filters `clientId === session.uid`, drops cancelled and archived rows, and sorts by date. In the fixture, home returned 1 gallery while 5 events existed.

**Why it is inefficient:** Read cost grows with every studio event, including other clients’ events. The home page only needs the signed-in client’s galleries.

**Recommended optimisation:** Query `events` where `clientId == session.uid`. Apply the same cancelled/archived filter and the same date/`createdAt` sort. Add a composite index if the sort requires it. Keep the documents query scoped to `clients/{session.uid}/documents`.

**Security and permission implications:** The query must use `session.uid` from `requireClient`. Do not accept a client id from the query string. Filtering in the query is stricter than filtering after a full scan, as long as the existing cancelled/archived rules stay in the returned set.

**How to measure:** Seed events for two clients. Load client home and count event documents read. The home request should read only that client’s events, and the gallery cards should stay in the current order.

**25E4 status:** Implemented. Client home now queries `clientId == session.uid`, then applies the existing cancelled/archived filter and date/`createdAt` sort.

### 2.2 Folder gallery loading reads every asset in the event

**File and function:** `app/lib/platform.ts` `eventMedia` (lines 732–748) and `clientGallery` (lines 861–904). Route: `app/api/client/events/[eventId]/route.ts` `GET`.

**Current behaviour:** `eventMedia` reads `events/{eventId}/assets` with no `where` or `limit`, then keeps `status === "completed"` and, when present, the requested `subGalleryId`. It sorts by `createdAt` descending. The fixture gallery without a folder returned 34 assets; `subGalleryId=main` returned 26, after the same full asset read.

**Why it is inefficient:** A folder view still reads photographs from every other folder, plus incomplete uploads. Read cost grows with the whole event, not the open folder.

**Recommended optimisation:** Query completed assets for the event, and when a folder is requested also filter `subGalleryId`. Keep the current `createdAt` descending sort. If a composite index is required, add it without changing the returned order. Keep a separate unfiltered completed-asset query only where the product still needs every folder’s media in one payload.

**Security and permission implications:** `clientEvent` must still prove the event belongs to `session.uid` before any asset query. Folder ids must be checked against that event’s folders. Do not return another client’s assets if a folder id is guessed.

**How to measure:** Open one folder in an event that has photographs in two folders. Count asset documents read. The folder view should not read the other folder’s assets, and the visible photographs and order should match today’s filtered list.

**25E4 status:** Implemented for gallery requests that pass `subGalleryId`. Unfiltered gallery requests now read completed assets only. Opening a Client gallery still uses the unfiltered request.

### 2.3 Client gallery repeats whole-subcollection reads

**File and function:** `app/lib/platform.ts` `clientGallery`, `selectedIds`, `favouriteIds`, `downloadedIds`. `app/lib/studio/final-photographs.ts` `finalPhotographDownloadIds`. `app/lib/studio/albums.ts` `getOrCreateAlbum`. `app/lib/studio/sub-galleries.ts` `listSubGalleries`.

**Current behaviour:** After the asset scan, `clientGallery` reads all selections, all favourites, all download-history rows for the client, all folders, the album, and every Final Photograph. `finalPhotographDownloadIds` then reads the matching asset one document at a time.

**Why it is inefficient:** These collections are smaller than `assets`, but they are unbounded and repeated on every gallery GET, including the extra discovery GET in finding 4.1. Final Photograph matching is an N+1 read.

**Recommended optimisation:** Keep the ownership checks. Replace per-id asset reads with `getAll`. Read download history with the existing `clientId` filter. Avoid repeating this whole bundle when the page only needs folder names.

**Security and permission implications:** Selection, favourite, and download flags are private to the event’s client. `finalPhotographDownloadIds` must keep matching storage key, completion time, size, and type so a replaced file cannot become downloadable by accident.

**How to measure:** Count documents read by one gallery GET with a known number of selections, favourites, and Final Photographs. After batching, Final Photograph asset reads should be one `getAll` rather than one read per photograph, and the downloadable flags should stay the same.

### 2.4 Studio event and folder screens load every asset, then filter in the browser

**File and function:** `app/lib/platform.ts` `getEvent` and `eventMedia`. Pages: `app/admin/(studio)/events/[eventId]/page.tsx` `load`, `app/admin/(studio)/create-gallery/page.tsx` `loadGallery` and `folderMedia`, `app/admin/(studio)/manage-clients/[clientId]/events/[eventId]/page.tsx` `load`.

**Current behaviour:** `GET /api/admin/events/{eventId}` returns every completed asset in the event. The folder screens then keep `media.filter(item => item.subGalleryId === openFolderId)`. Create-gallery also loads `/api/admin/clients` for the picker. The fixture event detail returned all 34 assets.

**Why it is inefficient:** Opening one folder still downloads and later thumbnail-loads from a full-event media list. The manage-clients gallery does this in addition to the workspace request in finding 4.2.

**Recommended optimisation:** Add an optional `subGalleryId` to the staff event payload, or return folder counts separately from the open folder’s media. Keep the current completed-only set and `createdAt` order for the open folder. Continue returning the full list only on screens that truly need every folder at once.

**Security and permission implications:** `ownedEvent` / staff checks must stay. Staff may see incomplete workflow state that clients cannot. Do not reuse a client gallery payload for staff, or a staff payload for clients.

**How to measure:** Open one studio folder in a two-folder event. Count assets in the JSON and asset documents read. The folder screen should receive that folder’s media, in the current order.

### 2.5 Manage-clients workspace and folder selection scan completed assets

**File and function:** `app/lib/studio/gallery-management.ts` `getGalleryWorkspace`. `app/lib/studio/manage-clients.ts` `getManageClient`, `folderStats`, and `getManageFolderSelections`. Pages: manage-clients client page and folder selections page.

**Current behaviour:** The workspace reads every completed asset to build selected and favourite lists. `getManageClient` reads every event, then for each of that client’s events reads folders, selections, and every completed asset. `getManageFolderSelections` reads every completed asset in the event, then keeps selected photographs in one folder.

**Why it is inefficient:** Selected and favourite photographs are already stored as id collections. Reading every completed asset is unnecessary for those lists. Folder selection view reads other folders’ photographs only to throw them away.

**Recommended optimisation:** Load selected and favourite ids first, then `getAll` those asset documents. For folder selections, query completed assets in that folder, then keep selected ids. Keep filename sort on the folder selection page.

**Security and permission implications:** Staff-only. Still verify the event belongs to the client id in the URL, as `requireClientEvent` does today. Do not return assets from another client’s event.

**How to measure:** Open a manage-clients gallery and a folder selection page. Count asset reads against selected count and folder size. The selection page should not read unselected photographs from other folders, and the filename order should stay the same.

### 2.6 Dashboard reads whole collections and scans enquiries three times

**File and function:** `app/lib/platform.ts` `dashboard` (lines 384–392). Route: `app/api/admin/dashboard/route.ts`.

**Current behaviour:** The dashboard reads all clients, all events, enquiries with `status == "new"`, enquiries with `status == "follow_up"`, and the entire `enquiries` collection. It then counts statuses in memory. Recent activity is already limited to 8 rows.

**Why it is inefficient:** Totals and status counts do not need every enquiry document three times. Client and event totals currently require full collection reads because the counts are derived in memory.

**Recommended optimisation:** Use aggregation counts for totals and status buckets, or one enquiry read grouped in memory. Keep the same displayed numbers. Leave the 8-row activity query as it is.

**Security and permission implications:** Staff-only. Aggregations must still run on the server after `requireStaff`. Do not expose raw enquiry documents to the browser just to compute counts.

**How to measure:** Record enquiry documents read by one dashboard load. The three current enquiry queries should become one bounded read or count queries, and the dashboard figures should match the current totals.

### 2.7 Manage-clients list and studio shell read all clients and events

**File and function:** `app/lib/studio/gallery-management.ts` `listManageClientsEnhanced`. Route: `app/api/admin/manage-clients/route.ts`. Shell: `app/admin/(studio)/shell.tsx` `Frame` (lines 104–113). Page: `app/admin/(studio)/manage-clients/page.tsx`.

**Current behaviour:** The list reads every client and every event, then filters in memory. The studio shell calls `/api/admin/manage-clients` on every pathname change solely to read `unseenCompletions`. The manage-clients page calls the same endpoint again.

**Why it is inefficient:** Navigation through the studio repeats a full client-and-event scan for a badge count. The list itself has no pagination.

**Recommended optimisation:** Compute the unseen-completion badge with a narrower query, such as locked galleries without `selectionCompletionAckAt`. Load the full manage-clients list only on that page. Add pagination later without changing name sort for the current page contract, or keep the full list until the studio is large enough to need pages.

**Security and permission implications:** Staff-only. A badge query must not return client emails or gallery details the shell does not display. Keep owner/staff checks.

**How to measure:** Navigate across three studio pages and count `/api/admin/manage-clients` calls and documents read. The shell badge should not rescan every client and event on each route change. The manage-clients page should still show the same rows and unseen counts.

**25E5 status:** The shell now reuses the manage-clients response across unrelated route changes and refreshes it when Manage Clients is opened. The list endpoint itself still reads every client and event.

### 2.8 Client directory, client hub, albums, enquiries, and records load whole collections

**File and function:**

- `app/lib/studio/client-hub.ts` `getClientDirectory` and `getClientHub`
- `app/lib/studio/album-projects.ts` `listAlbumProjects` and `albumDashboardSummary`
- `app/lib/studio/enquiries.ts` `listEnquiries`
- `app/lib/studio/client-records.ts` `listClientRecords`
- `app/lib/platform.ts` `getEvents` and `getClients`
- `app/lib/studio/admin-reminders.ts` `listAdminReminders`

**Current behaviour:**

- Directory reads all clients, all events, all album projects, and the latest 500 activity logs.
- Hub reads one client, then all events, all album projects filtered in memory, and `listEnquiries()` with no status, which reads every enquiry and keeps 200.
- Album list reads every `albumProjects` document, then filters. Summary calls `listAlbumProjects()` again.
- Enquiries read the matching status or the whole collection, search in memory, and slice to 200.
- Client records, events, and clients read the whole collection and search in memory.
- Reminders read the whole `adminReminders` collection, then optionally filter by month.

**Why it is inefficient:** These screens work while the studio is small. Search, filters, and summaries currently scale with collection size rather than page size. Album list and summary double the same full read.

**Recommended optimisation:** Query albums by `clientId`, `eventId`, or `reviewStatus` when those filters are present. Compute album summary with counts. Query hub events by `clientId`. Search can stay in memory until a dedicated search index is justified, but list endpoints should gain a `limit` once the UI can page. Keep current sort: albums and records by `updatedAt`/`createdAt` descending, events by date then `createdAt`, clients by `createdAt` descending, directory by the selected sort.

**Security and permission implications:** Staff-only except `listClientAlbums`, which already queries `clientId == session.uid` and then hides albums that are not visible. Keep that visibility filter. Do not let a client pass another client’s id.

**How to measure:** With more rows than one screen, log documents read by directory, hub, albums, enquiries, and records. Filtered album requests should not read unrelated clients’ projects. Displayed order and filter results should match the current lists.

### 2.9 Final Photograph lists read each asset separately

**File and function:** `app/lib/studio/final-photographs.ts` `listFinalPhotographs`, `finalPhotographDownloadIds`, and `prepareFinalDownloadSet`. Route used by manage-clients: `GET /api/admin/events/{eventId}/final-photographs`.

**Current behaviour:** Each helper reads the `finalPhotographs` collection, then `assetDoc(eventId, doc.id).get()` for every row. Download preparation also heads storage for each remaining file.

**Why it is inefficient:** This is an N+1 read. The manage-clients gallery calls the list on every `load()`, including folder changes.

**Recommended optimisation:** Collect asset ids and use `getAll`. Keep the same deliverable/stale matching rules and the same `includedAt` then filename sort.

**Security and permission implications:** Matching stored key, completion time, size, and type is a download-security rule. Batching reads must not skip that comparison. Client download must still refuse photographs that are not in the prepared Final Photograph set.

**How to measure:** Include a known number of Final Photographs, open the manage-clients gallery, and count asset reads. Reads should be proportional to one batched fetch, and the ready/review counts should stay the same.

### 2.10 Client documents read hidden rows, then filter

**File and function:** `app/lib/studio/documents.ts` `listClientDocuments`. Routes: `app/api/client/documents/route.ts`, and the client download path that lists documents again to find one id.

**Current behaviour:** The helper reads every document in `clients/{clientId}/documents`, then drops rows that are not `visibleToClient` unless `staffView` is true. Download looks up the id by listing the same collection again.

**Why it is inefficient:** Hidden staff documents are read on every client home load. Download pays for the full list to fetch one file.

**Recommended optimisation:** For the client view, query `visibleToClient == true` and keep `createdAt` descending. For download, read the one document and then apply the same visibility check.

**Security and permission implications:** The visibility check is the permission boundary. A direct document read must still confirm `visibleToClient` and that the document belongs to `session.uid`. Staff listing can keep seeing hidden rows.

**How to measure:** Store visible and hidden documents for one client. Load client home and download one visible file. The client list should not return hidden rows, and a hidden id should still 404.

### 2.11 `listManageClients` is unused, but it would multiply event reads

**File and function:** `app/lib/studio/manage-clients.ts` `listManageClients` and `weddingDateForClient`.

**Current behaviour:** No current route calls `listManageClients`. If it were used, it would read all clients and all events, then for each client call `weddingDateForClient`, which reads all events again and lists folders for each of that client’s events.

**Why it is inefficient:** That is an N+1 scan on top of the full collection reads. The live route uses `listManageClientsEnhanced` instead.

**Recommended optimisation:** Leave the unused helper unused, or rewrite it to the same bounded queries as the live list before any future route uses it.

**Security and permission implications:** Staff-only. No change until a route calls it.

**How to measure:** Confirm `/api/admin/manage-clients` still uses `listManageClientsEnhanced`. If the unused helper is revived, count event reads against client count.

---

## 3. Notification polling

### 3.1 Admin bell reads every notification, then shows 40

**File and function:** `app/lib/studio/admin-notifications.ts` `listAdminNotifications`, `unreadNotificationCount`, and `processDueReminders`. Route: `app/api/admin/notifications/route.ts` `GET`. UI: `app/components/panel/admin-notifications.tsx` `AdminNotificationBell`.

**Current behaviour:** Each poll runs `processDueReminders` twice, once in the list helper and once in the unread helper. The list reads the entire `adminNotifications` collection, sorts by `createdAt` descending, and keeps 40. Unread count reads every document with `read == false`. The fixture stored 68 admin notifications and returned 40 items with unread 61.

**Why it is inefficient:** Display cost is capped at 40, but read cost grows with every historical notification. Unread count reads unread documents only to return a number. Due-reminder processing also reads every active reminder and then queries notifications per due reminder.

**Recommended optimisation:** Query notifications ordered by `createdAt` descending with `limit(40)`. Use an aggregation count for unread, or a limited unread query if the badge only needs “99+”. Run `processDueReminders` once per request. Keep the current newest-first order.

**Security and permission implications:** Staff-only. Admin notifications are studio-wide, not client-scoped. Do not cache that list in a place a client session can read. Reminder processing must stay on the server.

**How to measure:** Store more than 40 admin notifications. Poll once and count documents read. The response should still contain the newest 40 in the current order, and unread should match the current badge. Documents read should stay close to 40 plus the unread count query, not the full history.

**25E5 status:** Implemented for the list query and a single reminder-processing pass. Unread count still reads every unread document.

### 3.2 Client bell reads every notification for that client, then shows 50

**File and function:** `app/lib/studio/client-portal-notifications.ts` `listClientPortalNotifications` and `unreadClientPortalCount`. Route: `app/api/client/notifications/route.ts` `GET`. UI: `app/components/panel/client-notifications.tsx` `ClientNotificationBell`.

**Current behaviour:** The list queries `clientId == session.uid`, reads every matching document, sorts by `createdAt` descending, and keeps 50. Unread count reads every unread row for that client. The fixture stored 70 client notifications, returned 50 items, and reported unread 52.

**Why it is inefficient:** The query is correctly scoped to the client, but it still over-fetches. A client with a long album history pays for every old notification on every poll.

**Recommended optimisation:** Add `orderBy("createdAt", "desc")` and `limit(50)` to the list query. Count unread with an aggregation. Keep the current newest-first order and the existing `clientId` ownership check on mark-read.

**Security and permission implications:** Keep `requireClientSession` and `where("clientId", "==", session.uid)`. Mark-read already rejects another client’s notification id. Do not switch this list to a studio-wide collection scan.

**How to measure:** Store more than 50 notifications for one client and some for another. Poll as the first client. The response should contain that client’s newest 50 only. The second client’s rows must not appear. Documents read should be about 50 plus the unread count.

**25E5 status:** Implemented. The list query now uses `clientId`, `createdAt` descending, and `limit(50)`.

### 3.3 Bells poll every 60 seconds and refetch when opened

**File and function:** `app/components/panel/admin-notifications.tsx` lines 52–58 and 85–87. `app/components/panel/client-notifications.tsx` lines 28–32 and 42–44.

**Current behaviour:** Each bell loads on mount, again every 60 seconds, and again when the panel opens. `call()` uses `cache: "no-store"`. A studio session left open for an hour therefore issues about 60 notification GETs, each doing the full reads in 3.1. A client session does the same with 3.2.

**Why it is inefficient:** The badge only needs the unread count while the panel is closed. Opening the panel immediately repeats the request that just ran on the timer. Hidden tabs still poll.

**Recommended optimisation:** Poll a cheap unread-count endpoint while the panel is closed. Load the newest page when the panel opens, or when the unread count changes. Pause polling when `document.visibilityState` is hidden. Keep a 60-second interval if product wants that freshness, but stop sending the full list on every tick.

**Security and permission implications:** Count and list endpoints must keep the same staff or client checks. Do not use a shared in-memory cache of unread counts across users. `no-store` on the browser fetch is appropriate for private notifications.

**How to measure:** Sign in, leave the portal open for two minutes, and count notification requests. Then open the bell and count again. A later change should reduce full-list polls while the badge and panel contents stay accurate for that signed-in user.

**25E5 status:** The 60-second interval remains. Opening the bell no longer repeats a successful load. Polls now use the bounded list queries.

---

## 4. Client and Studio portal refetching

### 4.1 Client gallery loads the full event twice, then the album

**File and function:** `app/client/(portal)/events/[eventId]/page.tsx` discovery `useEffect` (lines 96–107) and `load` (lines 68–94).

**Current behaviour:** On open, the page calls `GET /api/client/events/{eventId}` with no folder, uses only `subGalleries[0]`, then `load()` calls the same route again with `subGalleryId` and then `GET /api/client/events/{eventId}/album`. Each gallery GET runs the full `clientGallery` bundle, including the whole asset scan and a `gallery_viewed` activity write.

**Why it is inefficient:** The first response already contains folders and every completed asset. The page throws that media away and fetches again. The fixture’s unfiltered gallery response was 12,465 bytes for 34 assets; the folder response was 9,753 bytes for 26 assets. Both ran the same class of reads.

**Recommended optimisation:** Load folders and the first folder’s media in one gallery request. Keep the album request, or include album metadata in that same payload if the page needs it immediately. Preserve folder order from `listSubGalleries` / `foldersForClientPortal`.

**25E1 status:** Implemented for the opening request. The page now reuses the first gallery response and still loads the album separately. Folder changes and gallery mutations still refresh through `load()`.

**25E2 / 25E3 status:** Show More no longer reloads already displayed thumbnails. Visible photographs now load through `POST /api/media/previews`, which shares the session and event reads inside one request and still authorises every asset independently.

**Security and permission implications:** Both current requests already go through `clientEvent`. Combining them must keep the lock and expiry checks. Do not return another client’s folders. Activity logging can stay, but the duplicate view write from the discovery call should not be required for correctness.

**How to measure:** Open a client gallery and count `/api/client/events/{id}` calls before photographs appear. The page should reach the first folder with one gallery GET. Folder changes should still return that folder’s photographs in the current order.

### 4.2 Manage-clients gallery load makes three API calls and two full media reads

**File and function:** `app/admin/(studio)/manage-clients/[clientId]/events/[eventId]/page.tsx` `load` (lines 104–154) and `selectFolder` (lines 156–163).

**Current behaviour:** `load()` calls the workspace endpoint, then `GET /api/admin/events/{eventId}` and `GET /api/admin/events/{eventId}/final-photographs`. Folder counts are computed from the full event media list. Changing folder calls `load()` again, which repeats all three requests. `MediaGrid` then requests a preview for each visible photograph.

**Why it is inefficient:** Workspace already read every completed asset. Event detail reads every asset again. Final Photographs add the N+1 reads from finding 2.9. A folder click repeats that bundle even though the page already has the media in memory.

**Recommended optimisation:** Return folder counts, selected media, and Final Photograph state from one staff gallery payload, or keep the three endpoints but stop refetching the full event when only the folder changes. Request Final Photographs once per gallery visit unless a Final Photograph mutation occurs.

**Security and permission implications:** Keep staff checks and the client/event ownership check. Final Photograph include/remove must still refresh deliverable state after a mutation.

**How to measure:** Open a manage-clients gallery, count API calls, switch folder, and count again. A folder switch should not repeat the full event media read and Final Photograph N+1 unless the data changed. Visible photographs and Final Photograph badges should stay the same.

### 4.3 Studio shell refetches manage-clients on every navigation

**File and function:** `app/admin/(studio)/shell.tsx` `Frame` `useEffect` depending on `pathname` (lines 104–113).

**Current behaviour:** Every studio route change calls `/api/admin/manage-clients`. Finding 2.7 describes the Firestore cost. The manage-clients page then calls the same endpoint for the table.

**Why it is inefficient:** The shell only needs `unseenCompletions`. Navigation is frequent, so this is a repeated full scan.

**Recommended optimisation:** Fetch the badge from a dedicated count, or reuse the manage-clients page response while that page is open. Refresh the badge after gallery-completion actions rather than on every pathname change.

**Security and permission implications:** Staff-only. Do not put the full client list into a long-lived browser cache that survives logout.

**How to measure:** Click through studio navigation and count `/api/admin/manage-clients` requests. The badge should stay correct after a client completes selection.

**25E5 status:** Implemented. Unrelated studio route changes reuse the in-memory badge result for that signed-in session.

### 4.4 Albums page reads the album collection twice

**File and function:** `app/admin/(studio)/albums/page.tsx` `load` (lines 72–80). `app/api/admin/albums/route.ts` `GET`. `app/lib/studio/album-projects.ts` `listAlbumProjects` and `albumDashboardSummary`.

**Current behaviour:** The page calls `/api/admin/albums` and `/api/admin/albums?summary=1` together. Both currently read every album project. The fixture returned 11 projects from both calls.

**Why it is inefficient:** Summary numbers can be derived from the same list the page already requested, or from count queries. Two full collection reads return overlapping data.

**Recommended optimisation:** Compute summary from the list response, or make summary use counts. Keep current album sort by `updatedAt` descending and the current filters.

**Security and permission implications:** Staff-only. Client album lists must keep using `listClientAlbums(session.uid)`.

**How to measure:** Open the albums page and count album documents read. One page load should not read the full `albumProjects` collection twice. Totals should match the current summary cards.

### 4.5 Other portal screens refetch whole lists after local actions

**File and function:**

- `app/admin/(studio)/clients/[clientId]/page.tsx` `load` waits for the hub, then notes and documents.
- `app/admin/(studio)/events/page.tsx` `load` fetches all events and all clients.
- `app/admin/(studio)/events/[eventId]/settings/page.tsx` fetches event detail and all clients.
- `app/admin/(studio)/albums/new/page.tsx` fetches all clients and all events.
- `app/admin/(studio)/client-records/page.tsx` loads `/api/admin/client-records?q=` on mount.
- `app/client/(portal)/albums/[albumId]/page.tsx` reloads the full album, with signed URLs for every page, after each approve or change request.
- `app/components/panel/portal.tsx` `call` always uses `cache: "no-store"`.

**Current behaviour:** These screens refetch complete collections after mount or after a small mutation. Album review re-signs every page image after one page action. `no-store` prevents the browser from reusing private JSON, which is correct, but it also means every remount hits the API again.

**Why it is inefficient:** A page-status change does not need new signed URLs for every album page. Event settings do not need the full client directory if the current client is already known. Hub notes and documents could load in parallel with the hub.

**Recommended optimisation:** Parallelise independent GETs. After an album page action, update that page’s status locally or reload metadata without re-signing unchanged pages. Keep `no-store` for private portal JSON. Add picker search or limits when client and event lists grow.

**Security and permission implications:** Album signed URLs must still be issued only after `requireClientAlbum` or staff checks. A local status update must not skip the server permission check on the mutation itself. Do not cache signed album URLs across users.

**How to measure:** Approve one album page and count album GETs and image URL regenerations. Change an event setting and count `/api/admin/clients` calls. The mutation should still fail for the wrong role, and the visible album page should stay the same.

### 4.6 Gallery and list endpoints have no pagination

**File and function:** `eventMedia`, `getEvent`, `clientGallery`, `listEvents`, `listClientProfiles`, `listAlbumProjects`, `listClientRecords`, `listEnquiries` (slice 200 after a full read), `MediaGrid` client-side window of 24.

**Current behaviour:** Gallery APIs return every completed photograph in the event or folder. `MediaGrid` then windows the already downloaded array to 24. List APIs return every client, event, album, or record, except enquiries, which still read everything before slicing to 200.

**Why it is inefficient:** JSON size and later thumbnail fan-out grow with the folder. The browser already knows how to show 24 cards at a time, but the API does not.

**Recommended optimisation:** Keep the current sort. Add `limit` and a cursor for gallery media and large studio lists when the UI can request the next page. Until then, folder-scoped queries from findings 2.2 and 2.4 are the first reduction. Do not change the first-page order.

**Security and permission implications:** Cursors must be scoped to the same event and caller. A cursor from one client’s gallery must not continue into another event. Staff and client limits can differ, but neither may skip ownership checks.

**How to measure:** Open a folder with more than 24 photographs. Record JSON bytes and asset documents read. After pagination, the first response should contain one page, the photographs should match today’s first 24 in the same order, and “Show more” should fetch the next page only.

### 4.7 Every portal API call repeats session document reads

**File and function:** `app/lib/platform.ts` `currentSession`, `requireStaff`, `requireClient`. `app/lib/auth-server.ts` `requireAuthenticatedUser` (`verifyIdToken(token, true)`). `app/components/panel/portal.tsx` session bootstrap `/api/session` and `call`.

**Current behaviour:** Each portal request verifies the token, including revocation, then reads `users/{uid}` to confirm role and active status. Gallery thumbnail fan-out multiplies that read by the number of photographs.

**Why it is inefficient:** The user document rarely changes during a page view. The cost is acceptable for a handful of portal GETs and expensive when multiplied by finding 1.1.

**Recommended optimisation:** Keep revocation checking and the active-user read. Reduce how often they run by cutting duplicate gallery calls and batching media. Do not skip session checks to save reads.

**Security and permission implications:** This check is the portal permission boundary. Weakening it would allow inactive or revoked sessions to keep reading galleries. Any later request-local memo must be keyed by the verified uid and must not survive the request.

**How to measure:** Count `users/{uid}` reads during one gallery first paint. After media batching, those reads should fall with the number of `/api/media` calls. A revoked session must still receive 401.

---

## Suggested order for a later implementation checkpoint

1. Collapse the client gallery double fetch (4.1) and stop reloading already shown thumbnails (1.3). **25E1 and 25E2 completed these.**
2. Batch or payload-authorise gallery previews (1.1, 1.2, 1.5). **25E3 completed the batch preview path.**
3. Query client home by `session.uid` and folder media by folder (2.1, 2.2, 2.4). **25E4 completed 2.1 and 2.2. Studio folder screens in 2.4 still load the full event media list.**
4. Bound notification lists and stop polling the full list every 60 seconds (3.1–3.3). **25E5 bounded the lists and kept the 60-second interval.**
5. Stop the studio shell from rescanning manage-clients on every route (2.7, 4.3). **25E5 stopped the per-route shell refetch. The manage-clients list query is unchanged.**
6. Batch Final Photograph asset reads and stop the manage-clients triple fetch (2.9, 4.2).
7. Narrow dashboard, album, directory, and document queries (2.6, 2.8, 2.10, 4.4).

Each step should keep the current auth checks, result sets, and sort order, and should be measured with the isolated 3100 server.

## Out of scope for this audit

- Checkpoint 25E itself did not change application code. Checkpoint 25E1 changed only the Client gallery opening flow. Checkpoints 25E2 and 25E3 changed gallery thumbnail loading and added a request-scoped preview batch. Checkpoint 25E4 scoped Client home and folder gallery queries. Checkpoint 25E5 bounded notification lists and reused Studio navigation badge data.
- The `assets` and `clientPortalNotifications` composite indexes were recorded and not deployed.
- No shared caching layer was introduced.
- Production data was not read.
- Album thumbnail bytes and public-site images were covered by earlier Checkpoint 25 items, not by 25E.
- Checkpoint 25F audited remaining album, video, and public image requests and did not change application code.

Checkpoint 25F is a read-only audit. Waiting for approval before implementation.
