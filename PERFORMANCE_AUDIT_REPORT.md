# Performance audit

Checkpoint 25 was a read-only audit of the Dusk & Dawn Events website. Checkpoint 25A implemented lightbox image delivery. Checkpoint 25B implemented Client and Studio gallery thumbnails. Checkpoint 25C corrected homepage hero `sizes`. Checkpoint 25D optimised the public-site logo and public image caching. Measurements used the isolated server at `http://127.0.0.1:3100`. Port 3000 was not used. Production Firebase, Cloudflare R2, and Instagram were not accessed.

Verified findings come from source inspection plus runtime checks on that isolated server. Potential improvements are labelled separately. Gallery and album file sizes were not measured against live R2 objects, because this environment uses mocked storage.

## Checkpoint 25D. Logo and public image caching

The public site now uses a 1920×1280 transparent PNG logo instead of the 3600×2400 original. The original file remains in `public/images/l`. The versioned logo is cached as immutable. Other `/images` files keep a revalidating cache because their URLs can stay the same when the file changes.

### Findings before the change

`app/content/site.ts` pointed at `/images/l/white logo.png` (181,282 bytes, 3600×2400, RGBA). The header and contact page rendered that file with a raw `<img>` and the original intrinsic size. The existing CSS crop still depends on the original canvas composition: the image is scaled and translated inside a 2352×893 window.

Measured display sizes before the change:

| Surface | Viewport | Crop | Drawn image |
| --- | --- | --- | --- |
| Header | Desktop 1280×800, DPR 1 | 136×51.63 | 208.16×138.77 |
| Header | Phone 390×844, DPR 3 | 120×45.55 | 183.67×122.44 |
| Contact panel | Desktop 1280×800, DPR 1 | 418.92×159.05 | 641.20×427.47 |
| Contact panel | Phone 390×844, DPR 3 | 294×111.63 | 449.98×299.98 |

Public files under `/images` were served with `Cache-Control: public, max-age=0`. Those filenames are stable and can be replaced in place. Next.js documents that `public/` files cannot be treated as immutable for that reason.

### Implementation

A new file, `public/images/l/logo-1920.png`, was generated from the original with Lanczos resampling. It keeps the 3:2 canvas, transparency, and white artwork. Palette quantisation was rejected because it changed edge pixels. The public site now references `/images/l/logo-1920.png` with width 1920 and height 1280. Header and contact CSS were not changed, so the crop and layout stay the same. `public/images/l/white logo.png` was left intact.

`next.config.ts` now sets:

- `/images/l/logo-1920.png`: `Cache-Control: public, max-age=31536000, immutable`
- other `/images/:path*`: `Cache-Control: public, max-age=0, must-revalidate`

A later logo change should use a new filename. Replacing a photograph in place still revalidates through ETag and Last-Modified.

### Runtime evidence

Isolated server, port 3100.

| Check | Result |
| --- | --- |
| Optimised logo | 1920×1280 PNG, 83,508 bytes, alpha preserved. `Content-Type: image/png`. `Cache-Control: public, max-age=31536000, immutable`. |
| Original logo | Still 3600×2400, 181,282 bytes, `image/png`. `Cache-Control: public, max-age=0, must-revalidate`. |
| Homepage and contact | Requested `/images/l/logo-1920.png` only. Contact reused the same cached request for the header and panel logos. |
| Display sizes after the change | Header and contact crop and drawn sizes matched the pre-change measurements. |
| Visual | Desktop and phone header logos, and the contact panel logo, kept the same white mark, crop, and placement. |
| Replaceable photographs | `Hero-1.jpg` remained `image/jpeg`, 12,871,445 bytes, `must-revalidate`, not immutable. `a1.jpg` remained `image/jpeg`, 15,804,069 bytes. |
| Optimised hero | `/_next/image` still returned `Cache-Control: public, max-age=14400, must-revalidate`. |

1920 px covers the largest measured draw, 641 CSS px on the desktop contact panel, including a 3× device pixel ratio.

### Tests

Targeted, then regression, on the isolated server:

- `npx playwright test tests/e2e/logo-caching.spec.ts` — 3 passed
- Regression: `tests/e2e/navigation.spec.ts`, `tests/e2e/hero-images.spec.ts`, and `tests/e2e/lightbox-images.spec.ts` — 9 passed
- Full Vitest — 21 files, 103 tests passed
- Full Playwright — 28 passed
- `npx tsc --noEmit` — passed
- `npm run build` — passed

`npx eslint` reported 23 errors and 11 warnings. Those existing errors were not suppressed. Exit code 1.

### Remaining limitations

- The logo is still a raster PNG, not an SVG.
- Header and contact logos still use a raw `<img>` so the existing crop CSS stays intact.
- Replaceable `/images` files still revalidate on each use. They were not given a long-lived cache because the URL does not change when the file changes.
- The original 3600×2400 logo remains reachable at its old URL.
- Album originals, video cards, later hero slides loading on first paint, and Firestore reads were not changed.

### Files changed for 25D

- `public/images/l/logo-1920.png` (added)
- `app/content/site.ts`
- `app/components/site-header.tsx`
- `app/(site)/contact/page.tsx`
- `next.config.ts`
- `tests/e2e/logo-caching.spec.ts` (added)
- `PERFORMANCE_AUDIT_REPORT.md`

No files were staged, committed, reverted, or discarded. Nothing was deployed.

## Checkpoint 25C. Homepage hero images

The four homepage hero slides now request images sized for the rendered viewport. Mobile no longer requests 3840 px derivatives because of an incorrect `sizes` value. Desktop still requests the same 1920 px candidates as before. Original files under `public/images/client-hero` were not modified.

### Findings before the change

`app/components/hero-slider.tsx` set `sizes="(max-width: 800px) 1400px, 100vw"` on every slide. The hero is full-bleed (`position: absolute; inset: 0`), so the rendered width is the viewport. On a 390 px viewport at DPR 3, `1400px` selected the 3840w candidate.

Measured on that viewport before the change:

| Slide | Requested width | Transfer bytes |
| --- | --- | --- |
| Hero-1 | 3840 | 469,662 |
| Hero-2 | 3840 | 411,688 |
| Hero-3 | 3840 | 142,572 |
| Hero-4 | 3840 | 382,704 |

Desktop at 1280×800 DPR 1 already used `100vw` and requested `w=1920`.

### Implementation

All four slides now use `sizes="100vw"`. The browser multiplies that CSS width by device pixel ratio and chooses a `/_next/image` candidate from the existing `srcset`. No extra image files were added. `object-fit: cover`, each slide’s `object-position`, the 600 ms opacity transition, arrows, and autoplay were left unchanged. Unrelated homepage sections were not edited.

### Runtime evidence

Isolated server, port 3100. Fresh Playwright contexts.

| Check | Result |
| --- | --- |
| Phone 390×844, DPR 3 | All four slides used `sizes="100vw"` and requested `w=1200`. Decoded Hero-1 1200×1500. Hero-2/3/4 decoded 1200×800. Transfer bytes: Hero-1 75,692; Hero-2 42,948; Hero-3 23,100; Hero-4 77,102. No 3840 request. No original `/images/client-hero/*.jpg` request. |
| Desktop 1280×800, DPR 1 | All four slides used `sizes="100vw"` and requested `w=1920`, matching the pre-change desktop requests. Transfer bytes: Hero-1 155,238; Hero-2 100,428; Hero-3 45,570; Hero-4 151,126. |
| Visual | Desktop and phone both showed all four slides with the existing crop, overlay, copy, and arrows. |
| Originals | `Hero-1.jpg` 12,871,445 bytes; `Hero-2.jpg` 22,047,587; `Hero-3.jpg` 14,767,916; `Hero-4.jpg` 14,865,083. Files were not rewritten. |

390 CSS px × DPR 3 = 1,170, so the browser selected the 1200w candidate. 1280 CSS px × DPR 1 selected 1920w.

### Tests

Targeted, then regression, on the isolated server:

- `npx playwright test tests/e2e/hero-images.spec.ts` — 3 passed, covering phone DPR 3, desktop 1280, and unchanged original hero files
- Regression: `tests/e2e/navigation.spec.ts` and `tests/e2e/lightbox-images.spec.ts` — 6 passed
- Full Playwright — 25 passed
- Full Vitest — 21 files, 103 tests passed
- `npx tsc --noEmit` — passed
- `npm run build` — passed

`npx eslint` reported 23 errors and 11 warnings. Those existing errors were not suppressed. Exit code 1.

### Remaining limitations

- All four slides still occupy the hero viewport, so later slides still load on first paint.
- The generated `srcset` still lists a 3840w candidate. The measured phone and desktop views did not select it.
- `sizes="100vw"` describes the layout width. It does not request extra source pixels for `object-fit: cover` cropping on a tall phone.
- A returning browser may reuse a larger cached candidate from an earlier desktop visit.
- Logo weight and public cache lifetimes were still unchanged at the end of 25C. Checkpoint 25D addressed those. Album originals, video cards, and Firestore reads were not changed.

### Files changed for 25C

- `app/components/hero-slider.tsx`
- `tests/e2e/hero-images.spec.ts` (added)
- `PERFORMANCE_AUDIT_REPORT.md`

No files were staged, committed, reverted, or discarded. Nothing was deployed.

## Checkpoint 25B. Gallery thumbnails

Client and Studio gallery grids now request resized thumbnail images. They no longer download original viewing URLs just to render a photograph card. Original files stay unchanged in storage. Original downloads, Final Photograph permissions, and studio download URLs remain on `GET /api/media/{id}` and `?download=1`.

### Findings before the change

`MediaGrid` fetched `/api/media/{assetId}` for every visible item and rendered the returned original URL. Mocked viewing URLs are `http://127.0.0.1:0/events/…`. In production those URLs are signed originals. Checkpoint 25 recorded this as C2.

### Implementation

Gallery thumbnails reuse the 25A preview endpoint. `app/components/panel/media-grid.tsx` measures the rendered `.photo-card` width, multiplies by `devicePixelRatio`, and fetches `GET /api/media/{assetId}?preview=1&w=…` with the current ID token. `app/lib/gallery-thumbnail.ts` clamps that width to 160–1280. The response is shown as a blob URL. `next/image` is not used here because the preview request must send an Authorization header, and signed R2 URLs are not local optimizer sources.

`mediaPreview` now accepts widths from 160 to 3840 so a thumbnail request is not forced up to the lightbox minimum of 320. Resizing still uses `fit: "inside"` and `withoutEnlargement: true`. JPEG sources stay JPEG quality 82. PNG and WebP sources become WebP quality 82. No second copy of the original is stored.

If thumbnail generation or loading fails, the grid falls back to the existing original viewing URL. Video cards still request the original viewing URL, because a video thumbnail derivative was not part of this checkpoint. Opening a photograph still uses the larger 25A lightbox preview.

The isolated mock still cannot return real R2 bytes, so thumbnail responses in this environment are generated placeholder JPEGs at the requested width.

### Runtime evidence

Isolated server, port 3100. Mocked R2.

| Check | Result |
| --- | --- |
| Client gallery, desktop 1280×800, DPR 1 | Card width 381 CSS px. Requested `?preview=1&w=382`. Decoded thumbnail 305×382, 687 bytes. Image `src` was a blob URL. No original `/api/media/{id}` or `127.0.0.1:0` request. |
| Client gallery, phone 390×844, DPR 3 | Card width 354 CSS px. Requested `?preview=1&w=1062`. Decoded thumbnail 849×1062, 3,040 bytes. No original request. |
| Client lightbox after thumbnail | Additional preview request `w=2532`, matching viewport 844 × DPR 3. |
| Studio gallery, desktop 1280×800, DPR 1 | Card width 268 CSS px. Requested `?preview=1&w=269`. Decoded thumbnail 215×269, 503 bytes. No original request. Download control remained visible. |
| Studio gallery, phone 390×844, DPR 3 | Card width 260 CSS px. Requested `?preview=1&w=780`. Decoded thumbnail 624×780, 1,762 bytes. No original request. |
| Thumbnail API | Authenticated `?preview=1&w=240` returned 200, `image/*`, `X-Lightbox-Preview: resized`, `X-Lightbox-Width: 240`. |
| Viewing URL | `GET /api/media/{id}` still returned `http://127.0.0.1:0/events/…` and did not include `preview=1`. |
| Client download before approval | `GET /api/media/{id}?download=1` still returned 403. |
| Studio download | `GET /api/media/{id}?download=1` still returned the original mocked object URL. |

Placeholder byte sizes are small because mocked storage cannot supply a real photograph. The request path, requested width, and decoded dimensions are the verified results.

### Tests

Targeted, then regression, on the isolated server:

- `npx vitest run tests/unit/gallery-thumbnail.test.ts tests/api/gallery-thumbnail.test.ts tests/api/lightbox-preview.test.ts` — 5 passed
- `npx playwright test tests/e2e/gallery-thumbnails.spec.ts` — 3 passed, covering client desktop, client phone DPR 3, and studio desktop
- Download-path regression: `tests/api/final-download-restriction.test.ts`, `tests/api/portal-workflows.test.ts`, `tests/api/final-photographs.test.ts`, `tests/api/lightbox-preview.test.ts` — 32 passed
- Full Vitest — 21 files, 103 tests passed
- Full Playwright — 22 passed
- `npx tsc --noEmit` — passed
- `npm run build` — passed

`npx eslint` reported 23 errors and 11 warnings. Those existing errors were not suppressed. Exit code 1.

### Remaining limitations

- Album viewer pages still use original signed URLs.
- Video gallery cards still request the original viewing URL.
- Thumbnails are resized on each gallery view. They are not stored as extra objects.
- Preview and thumbnail responses are `private, no-store`.
- Mocked R2 cannot supply real photograph bytes, so isolated thumbnail tests exercise the placeholder generator rather than a resized client original.
- If thumbnail generation fails, the fallback path still requests the original viewing URL.
- Gallery cards still size themselves from the loaded image. A reserved aspect ratio was not added.
- Hero `sizes` were still incorrect at the end of 25B. Checkpoint 25C addressed that. Logo weight and public cache lifetimes were addressed in Checkpoint 25D. Firestore reads and the other remaining Checkpoint 25 items were not changed.

### Files changed for 25B

- `app/lib/gallery-thumbnail.ts` (added)
- `app/lib/studio/media-preview.ts`
- `app/components/panel/media-grid.tsx`
- `tests/unit/gallery-thumbnail.test.ts` (added)
- `tests/api/gallery-thumbnail.test.ts` (added)
- `tests/e2e/gallery-thumbnails.spec.ts` (added)
- `PERFORMANCE_AUDIT_REPORT.md`

No files were staged, committed, reverted, or discarded. Nothing was deployed.

## Checkpoint 25A. Lightbox image delivery

Opening a public or gallery lightbox now requests a resized viewing image. The stored original is unchanged. Original downloads, Final Photograph permissions, and studio download behaviour were left on the existing `/api/media/{id}` and `?download=1` path.

### Implementation

Public homepage and portfolio lightboxes use `app/components/lightbox-image.tsx`. That component renders `next/image` with the photograph’s intrinsic width and height, `sizes="(max-width: 767px) calc(100vw - 36px), calc(100vw - 176px)"`, and `loading="eager"`. The browser chooses a `/_next/image` candidate from viewport size and device pixel ratio. Aspect ratio is preserved by the optimizer and by the existing lightbox CSS (`width: auto; height: auto; max-width: 100%; max-height: 100%; object-fit: contain`). Selected-work and portfolio records in `app/content/site.ts` now include the original pixel dimensions required by `next/image`. No extra derivative files were written under `public/images`.

If the resized public image fails to load, `LightboxImage` falls back to the original `<img>` so the photograph still appears.

Client and studio gallery lightboxes cannot put a signed R2 URL through `next/image`, and an `<img>` cannot send an Authorization header. `app/components/panel/media-grid.tsx` therefore fetches `GET /api/media/{assetId}?preview=1&w=…` with the current ID token. The requested width is `max(viewport width, viewport height) × devicePixelRatio`, clamped to 320–3840 by `app/lib/lightbox-preview.ts`. The response is shown as a blob URL. If that request fails, the lightbox falls back to the existing viewing URL.

`app/lib/studio/media-preview.ts` authorises preview with the same viewing rules as gallery display. It does not require Final Photograph approval and does not increment the download count. In production it reads the original object, rotates it, and resizes it in memory with `fit: "inside"` and `withoutEnlargement: true`. JPEG sources become JPEG quality 82; PNG and WebP sources become WebP quality 82. The original object is not rewritten. If resizing fails, the original bytes are returned with `X-Lightbox-Preview: fallback`. Preview responses use `Cache-Control: private, no-store`.

This isolated environment disables R2, and mocked `GetObject` does not return image bytes. Preview generation therefore builds a placeholder JPEG or WebP at the requested width after confirming the object exists. That path is only for emulator testing.

`GET /api/media/{assetId}` without `preview=1` still returns the existing signed or mocked original URL. `?download=1` is unchanged.

### Runtime evidence

Isolated server, port 3100.

| Check | Result |
| --- | --- |
| Desktop homepage lightbox, 1280×800, DPR 1 | `currentSrc` was `/_next/image?url=…a1.jpg&w=1200&q=75`. Decoded size 1104×1380. Transfer 94,278 bytes. Displayed 525×656. Original `a1.jpg` was not requested. |
| High-DPI phone homepage lightbox, 390×844, DPR 3 | `currentSrc` was `/_next/image?url=…a1.jpg&w=1200&q=75`. Decoded bitmap 1200×1500, 117,052 bytes. Displayed 354×442. Original `a1.jpg` was not requested. |
| High-DPI phone portfolio lightbox, 390×844, DPR 3 | `currentSrc` was `/_next/image?url=…44.jpg&w=1080&q=75`. Decoded bitmap 1080×1350, 163,487 bytes. Original `44.jpg` was not requested. |
| Original public file | `GET /images/selected works img/a1.jpg` still returned `image/jpeg`, `Content-Length: 15804069`, `Cache-Control: public, max-age=0`. |
| Gallery preview API | Authenticated `?preview=1&w=640` returned 200, `image/*`, `X-Lightbox-Preview: resized`, `X-Lightbox-Width: 640`. |
| Viewing URL | `GET /api/media/{id}` still returned `http://127.0.0.1:0/events/…` and did not include `preview=1`. |
| Client download before approval | `GET /api/media/{id}?download=1` still returned 403. |
| Studio download | `GET /api/media/{id}?download=1` still returned the original mocked object URL. |
| Other client preview | 404. |
| Unauthenticated preview | 401. |

Checkpoint 25 recorded 15,804,369 bytes transferred when the same homepage lightbox opened `a1.jpg` on a 390×844 viewport. After 25A, that lightbox requested a 1,200 px derivative instead.

### Tests

Targeted, then regression, on the isolated server:

- `npx vitest run tests/unit/lightbox-preview.test.ts tests/api/lightbox-preview.test.ts` — 4 passed
- `npx playwright test tests/e2e/lightbox-images.spec.ts` — 4 passed, including desktop, high-DPI phone, portfolio, and unchanged original `a1.jpg`
- Download-path regression: `tests/api/final-download-restriction.test.ts`, `tests/api/portal-workflows.test.ts`, `tests/api/final-photographs.test.ts` — 30 passed
- Full Vitest — 19 files, 100 tests passed
- Full Playwright — 19 passed
- `npx tsc --noEmit` — passed
- `npm run build` — passed

`npx eslint` reported 23 errors and 11 warnings. Those existing errors were not suppressed. Exit code 1.

### Remaining limitations

- Gallery grid thumbnails were still original viewing URLs at the end of 25A. Checkpoint 25B addressed that.
- Album viewer pages still use original signed URLs.
- Gallery preview resizes on each lightbox open. It does not store a second file, so the first open of a large original still pays a server-side decode and resize cost.
- Preview responses are `private, no-store`, so a client who reopens the same photograph fetches the preview again.
- Mocked R2 cannot supply real photograph bytes, so isolated gallery preview tests exercise the placeholder generator rather than a resized client original.
- Public originals under `/images` still use `Cache-Control: public, max-age=0`. The fallback path can still download that original if the optimizer fails.
- The Next.js image optimizer still lists a 3840w candidate in `srcset`. The browser did not select it in the measured desktop or high-DPI phone lightboxes.
- Hero `sizes` were still incorrect at the end of 25A. Checkpoint 25C addressed that. Logo weight and public cache lifetimes were addressed in Checkpoint 25D. Firestore reads and the other Checkpoint 25 items were not changed.

### Files changed for 25A

- `app/components/lightbox-image.tsx` (added)
- `app/lib/lightbox-preview.ts` (added)
- `app/lib/studio/media-preview.ts` (added)
- `app/api/media/[assetId]/route.ts`
- `app/components/works-masonry.tsx`
- `app/components/folio-gallery.tsx`
- `app/components/panel/media-grid.tsx`
- `app/content/site.ts`
- `tests/unit/lightbox-preview.test.ts` (added)
- `tests/api/lightbox-preview.test.ts` (added)
- `tests/e2e/lightbox-images.spec.ts` (added)
- `PERFORMANCE_AUDIT_REPORT.md`

No files were staged, committed, reverted, or discarded. Nothing was deployed.

---

Checkpoint 25. Read-only audit of the Dusk & Dawn Events website. Application source was not changed during that audit. Measurements used the isolated server at `http://127.0.0.1:3100`. Port 3000 was not used. Production Firebase, Cloudflare R2, and Instagram were not accessed.

Verified findings come from source inspection plus runtime checks on that isolated server. Potential improvements are labelled separately. Gallery and album file sizes were not measured against live R2 objects, because this environment uses mocked storage.

## Scope and method

Inspected:

1. Image optimisation, sizing, formats, and lazy loading
2. Video loading and playback
3. Page loading, JavaScript bundles, and client-side rendering
4. Caching and static asset delivery
5. Firestore query efficiency and repeated requests
6. Mobile performance and layout stability
7. Existing Next.js performance configuration

Runtime checks on port 3100 included public-page HTML, cache headers, the Next.js image optimizer, gzip transfer sizes, a 390×844 mobile viewport at device pixel ratio 3, and opening one homepage lightbox.

## What is already implemented correctly

### Public image pipeline

Most public photographs use `next/image` with `fill`, `sizes`, and the default lazy loading. The isolated homepage HTML contained `/_next/image` URLs rather than the original multi-megabyte JPEGs for those components.

The image optimizer is working. With `Accept: image/webp`, `Hero-1.jpg` at width 640 was served as WebP, 29,190 bytes. The original file is 12,871,445 bytes. Optimized responses used `Cache-Control: public, max-age=14400, must-revalidate`.

The first hero slide is preloaded. Below-the-fold public photographs use `loading="lazy"`.

Reserved aspect ratios exist for the hero, about photographs, selected-works frames, portfolio frames, and the logo crop. That reduces layout shift for those frames once the correct layout is in place.

### Page delivery

`next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true`. Public pages on port 3100 returned `x-nextjs-prerender: 1` and `x-nextjs-cache: HIT`. Homepage HTML used `Cache-Control: s-maxage=3600, stale-while-revalidate=82800` and gzip.

Hashed JavaScript and CSS used `Cache-Control: public, max-age=31536000, immutable`. Font files used the same immutable caching.

Homepage transfer on the isolated server was about 11.6 KB gzip HTML, 193 KB gzip JavaScript, and 11 KB gzip CSS. That public-site JavaScript cost is moderate.

`next/font/google` self-hosts the four families with `display: "swap"`. Nine font files were preloaded, totalling 188,112 bytes.

Instagram footer loading is a server function with `"use cache"` and `cacheLife("hours")`. On this isolated server the footer used the local fallback photographs.

Portfolio category pages declare `generateStaticParams()`. The contact form is wrapped in `Suspense`.

Private API helpers return `Cache-Control: no-store`, which is appropriate for authenticated gallery data.

### Gallery UI limits

`MediaGrid` shows 24 items at a time and requests more only after “Show more photographs”. That limits how many original files a gallery view requests at once. It does not change the fact that each requested file is the original.

Hero and testimonial autoplay pause when the document is hidden. Reduced-motion preferences disable autoplay and the testimonial transition.

### Next.js configuration that helps

`serverExternalPackages: ["firebase-admin"]` keeps the Admin SDK out of the client bundle. Public pages do not import Firebase. Client login does, which is expected.

## Issues found

Severity is ranked for visitor impact on this photography site: public pages first, then client and studio galleries.

### Critical

#### C1. Public lightboxes download the original photograph

Verified during Checkpoint 25. Addressed in Checkpoint 25A. See the implementation section above.

`app/components/works-masonry.tsx` lines 205–211 and `app/components/folio-gallery.tsx` lines 193–195 render a raw `<img>` pointing at the original file. The comment says the original is shown so the photograph keeps its real proportions.

On the 390×844 homepage, opening the first selected work requested `/images/selected works img/a1.jpg`. The browser recorded 15,804,369 bytes transferred. The displayed lightbox image was 354×442. The file is 5625×7030. The same original is served with `Cache-Control: public, max-age=0`.

Other selected-work originals on disk are typically 8–18 MB. A portfolio lightbox has the same original-file path.

Recommended fix: keep a large but bounded lightbox derivative, for example a `next/image` or pre-generated WebP/JPEG around 1600–2400 px on the long edge. Keep the original for download only if a download action is added later.

Verification: open each public lightbox on a mobile viewport and confirm the requested image is a resized derivative, not the multi-megabyte original. Record transfer size and natural dimensions.

#### C2. Client and studio galleries use original files as thumbnails

Verified during Checkpoint 25. Photograph thumbnails were addressed in Checkpoint 25B. Video cards and album pages still use original viewing URLs.

`app/components/panel/media-grid.tsx` lines 58–84 fetch `/api/media/{assetId}` for every visible item, then render `<img src={urls[item.assetId]}>` or `<video src={urls[item.assetId]} muted>`. `mediaUrl` in `app/lib/platform.ts` lines 1064–1141 signs the stored object. There is no thumbnail key, resize step, or `next/image` usage.

Upload limits in `app/lib/uploads.ts` lines 25–26 allow images up to 50 MB and videos up to 20 GB. A gallery page of 24 photographs can therefore request 24 original files. The client gallery CSS at `app/client/(portal)/events/[eventId]/gallery.css` lines 432–439 sets `aspect-ratio: auto` and `height: auto`, so each original also determines card height after it loads.

The same original URL was reused in the lightbox at `media-grid.tsx` lines 277–280 during Checkpoint 25. Checkpoint 25A changed the gallery lightbox to request a resized preview. Checkpoint 25B changed photograph grid cards to request a resized thumbnail.

Recommended fix: generate a gallery thumbnail and a larger preview at upload completion. Sign those derivatives for grid and lightbox viewing. Keep the original for approved downloads only. Give gallery cards a reserved aspect ratio until the thumbnail loads.

Verification: with a disposable emulator gallery of large JPEGs, open the client gallery and record request count, bytes, and layout shift for the first 24 items. Repeat for a video item. Confirm originals are not requested until an approved download.

### High

#### H1. Mobile hero `sizes` requests a 3840 px image, and all four slides load

Verified.

`app/components/hero-slider.tsx` line 94 sets `sizes="(max-width: 800px) 1400px, 100vw"`. On a 390 px viewport at DPR 3, 1400 CSS pixels selects the 3840w candidate.

Measured on that viewport:

| Slide | Requested URL width | Decoded bytes |
| --- | --- | --- |
| Hero-1 | 3840 | 469,662 |
| Hero-2 | 3840 | 411,688 |
| Hero-3 | 3840 | 142,572 |
| Hero-4 | 3840 | 382,704 |

The same Hero-1 WebP at width 1200 was 75,692 bytes. All four slides occupy the hero viewport (`position: absolute; inset: 0`), so the lazy slides still load immediately. The first slide is correctly preloaded; the other three should not compete with it.

Recommended fix: use a real mobile size such as `100vw`. Preload only the first slide. Load the next slide just before it is shown, or keep later slides unloaded until the first interaction or autoplay step.

Verification: on a 390 px DPR 3 viewport, confirm the first hero request is near 1080–1200w, later slides are not requested on first paint, and LCP still uses the first slide.

#### H2. The logo is an unoptimized 3600×2400 PNG on every public page

Verified.

`app/content/site.ts` lines 26–28 point at `/images/l/white logo.png` (181,282 bytes, 3600×2400). `app/components/site-header.tsx` lines 78–81 render a raw `<img>` with those intrinsic dimensions. The contact page repeats the same raw image at `app/(site)/contact/page.tsx` line 17.

On the mobile homepage the logo displayed at 184×122 and still used the original PNG. The homepage response preloaded `/images/l/white%20logo.png`. The file is served with `Cache-Control: public, max-age=0`. The contact page requested the logo twice, once in the header and once in the contact panel.

Recommended fix: export a logo sized for the displayed crop, preferably SVG or a small WebP/PNG. Render it with `next/image` or a plain image that matches the displayed size. Stop preloading a 3600 px PNG.

Verification: public pages should request a logo near the displayed size, and the contact page should not download two full logo originals.

#### H3. Original public images are served with `Cache-Control: public, max-age=0`

Verified.

On port 3100, `/images/client-hero/Hero-1.jpg`, `/images/l/white%20logo.png`, and `/images/selected works img/a1.jpg` all returned `Cache-Control: public, max-age=0`. Lightbox and logo requests therefore revalidate on every visit. Optimized `/_next/image` responses cache for 4 hours. Hashed `/_next/static` assets cache for one year.

This header is the Next.js default for files in `public/` when no custom header is set. `next.config.ts` does not add a longer cache for `/images/:path*`.

Recommended fix: after the original-file lightboxes are removed, give remaining public images a long cache lifetime, or serve them only through the optimizer. If originals must stay reachable, fingerprint the filenames.

Verification: repeat requests for public images and confirm a cacheable `Cache-Control` header. Confirm a content change still updates the URL or hash.

#### H4. Gallery viewing makes one authenticated request per photograph

Verified in source.

`MediaGrid` issues `Promise.all` over the current page of asset IDs and calls `/api/media/{assetId}` for each one. Each `mediaUrl` call reads `uploadAssets`, the event, and the asset, then heads or signs storage. Twenty-four visible photographs therefore create 24 API round trips before the images themselves load.

The client gallery page adds more round trips. `app/client/(portal)/events/[eventId]/page.tsx` lines 96–112 first fetch `/api/client/events/{eventId}` to discover folders, then fetch the same gallery again with `subGalleryId`, then fetch the album.

Recommended fix: return signed thumbnail URLs with the gallery payload, or add one batch media-URL endpoint. Load the first folder in a single gallery request.

Verification: open a client gallery with at least 24 photographs and count `/api/media` requests. The first paint should not need one request per thumbnail.

#### H5. Several Firestore reads load whole collections and filter in memory

Verified in source.

| Location | Behaviour |
| --- | --- |
| `app/lib/platform.ts` `listEvents` lines 366–368 | Reads every event document. |
| `app/lib/platform.ts` `clientHome` lines 837–841 | Calls `listEvents()`, then keeps the current client’s events. |
| `app/lib/platform.ts` `eventMedia` lines 732–748 | Reads every asset in the event, then filters by folder and completed status. |
| `app/lib/platform.ts` `dashboard` lines 384–392 | Reads all clients, all events, and the enquiries collection three times. |
| `app/lib/studio/gallery-management.ts` `listManageClientsEnhanced` lines 34–35 | Reads all clients and all events. |
| `app/lib/studio/client-hub.ts` `getClientDirectory` lines 68–70 and 88 | Reads all clients, events, and album projects, plus the latest 500 activity logs. |
| `app/lib/studio/album-projects.ts` `listAlbumProjects` lines 235–247 | Reads every album project, then filters in memory. |
| `app/lib/studio/enquiries.ts` `listEnquiries` lines 82–88 | Reads matching or all enquiries, then searches in memory and slices to 200. |
| `app/lib/studio/admin-notifications.ts` `listAdminNotifications` lines 112–118 | Reads every admin notification, then keeps 40. |
| `app/lib/studio/client-portal-notifications.ts` lines 72–77 | Reads every notification for the client, then keeps 50. |
| `app/lib/studio/final-photographs.ts` lines 92–97 and 195–215 | Reads each final-photograph reference, then reads the matching asset one by one. |

These queries work while the studio is small. They become slower and more expensive as events, photographs, and notifications grow. `eventMedia` is on the client gallery path, so a folder view still reads the whole event asset collection.

Recommended fix: query by `clientId`, `subGalleryId`, and status; add `limit` to list endpoints; use `getAll` or batched reads for final-photograph assets; stop reading the full enquiries collection three times on the dashboard.

Verification: with emulator data larger than one page, log documents read per gallery, client home, dashboard, and notification poll. Folder views should not read assets from other folders.

### Medium

#### M1. Homepage and portfolio layouts hydrate from desktop defaults

Verified.

`WorksMasonry` starts with `columns = 4` and `sizes="25vw"`, then switches to 2 columns and `46vw` below 768 px (`works-masonry.tsx` lines 38 and 52–57). The server HTML for the homepage used `sizes="25vw"`. After mobile hydration the grid had 2 columns.

`FolioGallery` starts with 2 columns and `sizes="46vw"`, then switches to 1 column below 700 px (`folio-gallery.tsx` lines 32 and 42–47). The wedding portfolio HTML used `sizes="46vw"`.

`TestimonialSlider` starts with `perPage = 3`, then switches to 1 below 900 px (`testimonial-slider.tsx` lines 29 and 36–40). After mobile hydration the homepage had 6 quote pages, which matches one quote per page.

The masonry frames keep an aspect ratio, so the shift is a reflow of columns and a possible second image request, not an empty hole. On the mobile homepage, several selected-work images were requested again at width 640 after the first 384-wide request.

A PerformanceObserver was not installed before navigation, so a numeric CLS score was not recorded. The column and `sizes` change is verified from HTML, source, and the hydrated mobile DOM.

Recommended fix: render the mobile column count from CSS, or send a device hint, so the first HTML matches the phone layout. Keep `sizes` aligned with the first layout.

Verification: load `/` and `/portfolio/wedding` at 390 px with JavaScript disabled and enabled. The first HTML column count and `sizes` should match the phone layout. Record CLS.

#### M2. Four font families are loaded on every route

Verified.

`app/layout.tsx` loads Cormorant Garamond, Inter, Spectral, and Lato for the whole site. Public pages mainly use Spectral, Cormorant, and Lato. Inter is used by portal and login CSS. The homepage still preloaded 9 font files, 188,112 bytes.

Recommended fix: load Inter only on portal and login layouts. Drop unused weights if a later pass confirms they are unused.

Verification: compare font requests on `/` and `/client/login`. The public homepage should not download Inter unless a public rule still uses it.

#### M3. Public pages ship interactive client components for header, hero, masonry, and testimonials

Verified.

These files are client components: `site-header.tsx`, `hero-slider.tsx`, `works-masonry.tsx`, `folio-gallery.tsx`, `testimonial-slider.tsx`, and `enquiry-form.tsx`. The public pages themselves are server components. Homepage JavaScript was about 193 KB gzip, which is acceptable, but the masonry and header still hydrate on every public page because the site layout includes `SiteHeader`.

Recommended fix: keep the interactive islands, and avoid turning more of the public layout into client components. A later pass can split the mobile menu from the desktop header if hydration cost shows up in a CPU profile.

Verification: Lighthouse or a Chrome performance trace on `/` at 390 px, comparing hydration time before and after any split.

#### M4. Album viewer loads every page image for the thumbnail strip

Verified in source.

`app/components/panel/album-viewer.tsx` lines 162–174 render an `<img>` for every page URL. `albumPageImageUrl` in `app/lib/studio/album-projects.ts` lines 175–190 signs the stored album page object. There is no smaller album thumbnail.

Recommended fix: store or generate album-page thumbnails and load the full page image only for the current page and its neighbours.

Verification: open an album with many pages and count image requests and bytes before any page turn.

#### M5. Notification bells poll every 60 seconds and read more than they display

Verified in source.

`app/components/panel/admin-notifications.tsx` lines 52–58 and `app/components/panel/client-notifications.tsx` lines 28–32 poll every 60 seconds. The list helpers then read the full notification collections described in H5.

Recommended fix: query unread counts with an aggregation or a limited unread query, and list only the newest page.

Verification: with more than 50 notifications in the emulator, confirm each poll reads a bounded number of documents.

#### M6. Client gallery views write an activity log on every load

Verified in source.

`clientGallery` in `app/lib/platform.ts` lines 876–883 calls `logActivity({ type: "gallery_viewed", ... })` on every successful gallery read. Folder changes and reloads therefore add writes as well as reads.

Recommended fix: record a view once per session or debounce repeated views of the same folder.

Verification: reload a client gallery twice and confirm the second load does not add another `gallery_viewed` row, if that product rule is accepted.

#### M7. `quality={90}` is ignored by the current Next.js image defaults

Verified.

`folio-gallery.tsx` line 139 and `packages-and-services/page.tsx` line 28 set `quality={90}`. Next.js 16.5.2 documents the default `qualities` list as `[75]`. The rendered homepage and other public HTML used `q=75`. The higher quality setting currently has no effect.

Recommended fix: either accept quality 75, or add 90 to `images.qualities` if those pages need it, then remeasure bytes.

Verification: request one portfolio image and confirm the served `q` matches the intended setting.

#### M8. Client login downloads the Firebase client SDK

Verified.

`/client/login` JavaScript on port 3100 totalled 1,103,117 bytes uncompressed. One chunk, `3x3hwryhhl3g3.js`, was 502,826 bytes. That is expected for Firebase Auth in the browser, and it does not affect the public marketing pages.

Recommended fix: leave this unless login performance becomes a complaint. If it does, confirm the chunk is cached as immutable, which hashed static files already are.

Verification: measure gzip login JavaScript and cache headers. No public-page regression.

### Low

#### L1. Unused and duplicate public images increase deploy size

Verified on disk. These files are not requested by the current public pages, so they do not affect page load unless something starts linking them.

`public/images` contains 366 MB across 48 files. About 38 MB is unused by current `app/` references, excluding the logo, which is referenced with an encoded space. Duplicates include `public/images/hero images/*` versus `public/images/client-hero/*`, and two copies of `DusknDawn-1227.jpg`.

Recommended fix: remove unused files after confirming no external link depends on them. Do not delete pending public-site assets without approval.

Verification: search the built site and content files for each removed path. Public pages should still render.

#### L2. Selected-works includes empty frames

Verified.

`app/content/site.ts` lines 326–373 insert several `landscape()` frames with no `src`. `WorksMasonry` still renders those figures. They reserve space and add empty cells to the homepage grid.

Recommended fix: remove empty frames or replace them with photographs.

Verification: the homepage selected-works grid should contain only photographs that have a source.

#### L3. No blur or colour placeholder is used

Verified. No `placeholder` or `blurDataURL` is set on public `next/image` components. Frames already reserve aspect ratio, so this is a perceived-performance improvement rather than a layout bug.

Recommended fix: add a lightweight placeholder for the hero and above-the-fold photographs if a later visual pass wants it.

Verification: throttle the network and confirm the reserved frame is visible before the photograph arrives.

#### L4. `priority` is deprecated in Next.js 16

Verified from source and the installed Next.js image documentation. `hero-slider.tsx` line 93 still uses `priority={slideIndex === 0}`. The isolated homepage still emitted a preload for Hero-1, so the current behaviour works. The documented replacement is `preload`, optionally with `fetchPriority="high"`.

Recommended fix: replace `priority` with `preload` when the hero is next edited.

Verification: the first hero image remains preloaded, and later slides are not.

#### L5. Root metadata still uses the old studio name

Verified. `app/layout.tsx` lines 34–37 set the default title to “Santa Antonio Photography”. Inner pages override this. This is not a loading-speed issue.

Recommended fix: change the default title in a content pass, not as part of a performance fix.

Verification: view the homepage document title.

## Potential improvements that are not verified defects

- A CDN in front of `/_next/image` and `/images` would help production traffic. This audit did not inspect production hosting.
- Pre-generating WebP or AVIF files at known widths would avoid first-request optimizer work on 12–23 MB sources. Cached optimizer responses on port 3100 were already fast; cold production optimisation of those originals was not measured.
- `images.formats` is unset, so Next.js defaults apply. WebP negotiation was verified. AVIF was not separately measured.
- Public HTML caching of one hour is already present. Whether that matches the intended Instagram refresh interval was not evaluated beyond the existing hourly Instagram cache.
- Admin and client portals are fully client-rendered after login. That is a reasonable authenticated-app pattern. The cost is extra API waterfalls, covered above, rather than missing server HTML for private data.

## Recommended implementation order

Checkpoint 25A completed item 1. Checkpoint 25B completed photograph gallery thumbnails. Checkpoint 25C corrected hero `sizes`. Checkpoint 25D replaced the public logo and set public image cache headers. Wait for approval before the remaining changes.

1. **Stop public lightboxes from downloading originals (C1).** Done in Checkpoint 25A.
2. **Add gallery and album thumbnails, and stop using originals in grids (C2, M4).** Photograph gallery thumbnails were done in Checkpoint 25B. Album pages and video cards still use original viewing URLs.
3. **Correct hero `sizes`, and do not load hidden slides on first paint (H1).** Hero `sizes` were corrected in Checkpoint 25C. Later slides still load on first paint.
4. **Replace the 3600 px logo PNG (H2) and give remaining public images a real cache lifetime (H3).** Done in Checkpoint 25D. The versioned logo is immutable. Replaceable `/images` files revalidate instead of using a long-lived cache.
5. **Return gallery thumbnail URLs in one payload, and collapse the double gallery fetch (H4).**
6. **Make the mobile first layout match the phone layout (M1).**
7. **Narrow Firestore reads on gallery, client home, dashboard, and notifications (H5, M5).**
8. **Load Inter only where portal CSS needs it (M2).**
9. **Then consider placeholders, empty frames, unused files, and the deprecated `priority` prop (L1–L4).**

Do not combine thumbnail generation with download-permission changes. Checkpoint 24 download rules should stay intact: clients still download only approved final photographs, and viewing a gallery file remains separate from downloading it.

## Measurements still needed after fixes

- Lighthouse or WebPageTest on `/`, `/portfolio/wedding`, `/packages-and-services`, and `/contact` at mobile and desktop sizes
- LCP, CLS, and INP on the homepage after the hero and masonry changes
- Lightbox and gallery byte totals with real photograph dimensions
- Firestore documents read for client gallery, client home, dashboard, and notification polls
- Confirmation that approved downloads still return originals, and that unapproved gallery views do not

## Files inspected

Public site: `next.config.ts`, `app/layout.tsx`, `app/(site)/layout.tsx`, `app/(site)/page.tsx`, `app/(site)/about/page.tsx`, `app/(site)/contact/page.tsx`, `app/(site)/packages-and-services/page.tsx`, `app/(site)/portfolio/[category]/page.tsx`, `app/components/hero-slider.tsx`, `app/components/home-sections.tsx`, `app/components/site-header.tsx`, `app/components/works-masonry.tsx`, `app/components/folio-gallery.tsx`, `app/components/testimonial-slider.tsx`, `app/components/floating-contact.tsx`, `app/content/site.ts`, `app/content/services.ts`, `app/lib/instagram.ts`, `app/home.css`, `app/pages.css`, `app/globals.css`.

Galleries and data: `app/components/panel/media-grid.tsx`, `app/components/panel/album-viewer.tsx`, `app/components/panel/portal.tsx`, `app/client/(portal)/events/[eventId]/page.tsx`, `app/lib/platform.ts`, `app/lib/uploads.ts`, `app/lib/r2.ts`, `app/lib/studio/gallery-management.ts`, `app/lib/studio/album-projects.ts`, `app/lib/studio/client-hub.ts`, `app/lib/studio/final-photographs.ts`, `app/lib/studio/enquiries.ts`, `app/lib/studio/admin-notifications.ts`, `app/lib/studio/client-portal-notifications.ts`.

## Exact files changed

Checkpoint 25 added only `PERFORMANCE_AUDIT_REPORT.md`. Checkpoint 25A changed the lightbox files listed in the 25A section. Checkpoint 25B changed the gallery thumbnail files listed in the 25B section. Checkpoint 25C changed the hero files listed in the 25C section. Checkpoint 25D changed the logo and caching files listed in the 25D section.

No files were reverted, staged, committed, or discarded. Nothing was deployed. Port 3000 was not used.

## Readiness

The public site already uses Next.js image optimisation, prerendering, and cached static assets. Checkpoint 25A stopped public and gallery lightboxes from downloading originals for viewing. Checkpoint 25B stopped Client and Studio photograph grids from downloading originals for thumbnails. Checkpoint 25C stopped mobile hero slides from requesting 3840 px images. Checkpoint 25D replaced the public logo with a 1920 px PNG and set cache headers for versioned and replaceable public images. Remaining verified problems include album page originals, video gallery originals, later hero slides loading on first paint, and collection-wide Firestore reads.

Waiting for approval before any further implementation.
