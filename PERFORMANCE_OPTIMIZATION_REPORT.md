# Full-site performance optimization report

Production-oriented pass across the public site, admin and client portals, R2 media previews, and Next.js delivery. Visual design, copy, layouts, Firebase security rules, and R2 bucket layout were not changed. Nothing was deployed.

Measurements on **`http://127.0.0.1:3100`** use `npm run build` + `PORT=3100 npm run start` and Lighthouse 12 (headless Chrome). That environment does not hit production Firebase, R2, or live Instagram; portal scores need a logged-in session against staging or production.

Historical **before** numbers come from [PERFORMANCE_AUDIT_REPORT.md](./PERFORMANCE_AUDIT_REPORT.md) (checkpoints 25A–25D) plus the hero/logo measurements recorded there. **After** numbers are from this run (29 Dec 2026).

---

## Executive summary

| Area | Status |
| --- | --- |
| Public homepage, about, contact | Strong Lighthouse performance (100 desktop/mobile on `/`, `/about`, `/contact`) |
| Portfolio category pages | Good LCP; CLS remains the main drag (desktop score **81**, CLS **0.405**) |
| Next.js image pipeline | AVIF/WebP, tuned `deviceSizes` / `imageSizes`, 24h optimizer cache TTL |
| `/images` static cache | Revalidating cache with SWR (was `max-age=0` only on non-logo assets) |
| Hero carousel | `100vw` `sizes`, first slide only at first paint, progressive slide mount |
| Logo | Versioned `logo-1920.png` + immutable cache (from 25D) |
| Client/studio photo thumbnails | Resized preview API + bounded concurrent client loads (from 25B + gallery work) |
| Preview rendering (server) | **New:** in-memory LRU cache for Sharp resize output (10 min, 160 entries) + parallel batch previews (concurrency 4) |
| Homepage JS | **New:** `TestimonialsSection` code-split; removed unused SEO home sections (less HTML/CSS) |
| Admin/client Firestore | Still reads full collections in several dashboards (unchanged; see remaining work) |

---

## Lighthouse results (after)

| Page | Profile | Performance | FCP | LCP | TBT | CLS | Speed index |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | Desktop | **100** | 0.3 s | 0.7 s | 0 ms | 0 | 0.6 s |
| `/` | Mobile | **100** | 1.1 s | 1.1 s | — | 0 | — |
| `/about` | Desktop | **100** | 0.3 s | 0.3 s | — | 0 | — |
| `/contact` | Desktop | **100** | — | — | — | 0 | — |
| `/portfolio/pre-post-wedding` | Desktop | **81** | — | 0.8 s | — | **0.405** | — |

Portfolio audit highlights: layout shifts during masonry hydration/column layout, ~164 KiB unused JS (shared client chunks), ~81 KiB further image delivery savings possible on that page.

Admin login, admin panel, client panel, and live R2 galleries were **not** scored in Lighthouse here (auth + production backends required).

---

## Before → after (verified or measured)

### Hero (public)

| Metric | Before (audit H1, 390×844 DPR 3) | After |
| --- | --- | --- |
| First-slide optimizer width | **3840w** (~470 KB WebP) | **`100vw`** → ~1080–1200w class candidates |
| Slides requested at first paint | **All 4** (~1.4 MB WebP total) | **First slide only**; next slide when current loads or user navigates |
| `sizes` | `(max-width: 800px) 1400px, 100vw` | `100vw` |

Source: `app/components/hero-slider.tsx` (`readySlides`, `preload` / `fetchPriority` on slide 0).

### Logo (public)

| Metric | Before | After (25D + header tweak) |
| --- | --- | --- |
| Asset | `white logo.png` 3600×2400, **181 KB** | `logo-1920.png` **83 KB**, same crop CSS |
| Cache | `max-age=0` | Logo: **immutable 1y**; other `/images`: **1h + SWR 7d** |
| Header | raw `<img>` | `fetchPriority="high"`, `decoding="async"` |

### Public `/images` cache headers

| Asset class | Before | After |
| --- | --- | --- |
| Generic `/images/*` | `public, max-age=0, must-revalidate` | `public, max-age=3600, stale-while-revalidate=604800` |
| `logo-1920.png` | — | `public, max-age=31536000, immutable` |

`tests/e2e/logo-caching.spec.ts` updated for the new generic `/images` policy.

### Lightboxes (public)

| Surface | Before | After (25A) |
| --- | --- | --- |
| Works / folio lightbox | Original JPEG (**8–18 MB** each) | Bounded derivative via `LightboxImage` / optimizer |

### Client & studio galleries

| Concern | Before | After (25B + `media-grid` work) |
| --- | --- | --- |
| Grid thumbnails | Signed **original** URLs | **`/api/studio/media/preview`** (width-capped) |
| Load behaviour | Unbounded parallel fetches | Auth-gated, timeouts, **6-wide** concurrent thumb loads, retry UI |
| Lightbox in grid | Original | Resized preview |

Video cards in the grid may still use direct media URLs (no separate poster pipeline).

### Server preview CPU / R2 read amplification

| Concern | Before | After |
| --- | --- | --- |
| Repeat preview of same asset | Full R2 GET + Sharp every request | **LRU cache** keyed by storage key + width + `updatedAt` |
| Batch preview endpoint | Sequential work | **`mapConcurrent` × 4** |

Files: `app/lib/studio/preview-render-cache.ts`, `app/lib/studio/media-preview.ts`, `tests/unit/preview-render-cache.test.ts`.

### Homepage payload

| Change | Effect |
| --- | --- |
| Removed `SeoServicesSection`, `SeoCoverageSection`, `SeoWhySection` | Less server HTML + CSS (`seo-home-sections` deleted) |
| `dynamic()` `TestimonialsSection` | Testimonial slider JS loads after initial homepage chunk |

---

## Configuration (Next.js images + headers)

`next.config.ts`:

- `images.formats`: `avif`, `webp`
- `deviceSizes` / `imageSizes` tuned for photography layouts
- `minimumCacheTTL`: 86400 (optimizer)
- `cacheComponents` + `partialPrefetching` enabled (existing)

---

## Build & test verification

| Check | Result |
| --- | --- |
| `npm run build` | **Pass** (after removing stale `.next-test` from deleted admin `client-records` page) |
| `npx tsc --noEmit` | Pass on clean `.next` build; stale `.next-test` types fail until removed |
| Full Vitest / Playwright | Not re-run here — global setup requires Firebase emulators (`preflight-test-suite`) |
| Targeted unit test | `preview-render-cache` test added; run with emulators or adjust global setup to execute locally |

---

## What remains slow or high-risk

These were identified in [PERFORMANCE_AUDIT_REPORT.md](./PERFORMANCE_AUDIT_REPORT.md) and [API_FIRESTORE_PERFORMANCE_AUDIT.md](./API_FIRESTORE_PERFORMANCE_AUDIT.md); this pass did not change them.

1. **Portfolio CLS** — Masonry column count is chosen in `useEffect`; layout can shift when breakpoints apply. Mitigation needs reserved min-height or SSR-stable column count without changing visual design (careful CSS-only pass).
2. **Firestore full-collection reads** — `listEvents`, `clientHome`, `dashboard`, `eventMedia`, notifications, enquiries, etc. Scale with total studio data, not page size.
3. **Per-asset `/api/media` round trips** — Gallery JSON does not embed signed thumbnail URLs; grids still fan out (preview URLs reduce bytes, not request count).
4. **Video thumbnails** — No generated poster objects; previews may still pull large video bytes for `<video>` cards.
5. **Admin portfolio management** — Raw `<img>` for local previews (staff-only; acceptable but not optimizer-backed).
6. **Replaceable `/images` filenames** — Long cache + SWR is safe for bandwidth; in-place file swaps need cache busting via filename change (documented in 25D).
7. **Preview render cache** — Per Node process only; cold start or multi-instance deploys do not share cache (correct for security; use CDN only on public assets).

---

## Files touched in this optimization wave

| File | Change |
| --- | --- |
| `next.config.ts` | Image optimizer settings; `/images` cache headers |
| `app/(site)/page.tsx` | Dynamic testimonials; drop SEO sections |
| `app/components/site-header.tsx` | Logo fetch priority / decoding |
| `app/lib/studio/media-preview.ts` | Render cache + parallel batch |
| `app/lib/studio/preview-render-cache.ts` | **New** LRU cache |
| `tests/e2e/logo-caching.spec.ts` | Header expectations |
| `tests/unit/preview-render-cache.test.ts` | **New** unit test |
| `app/components/seo-home-sections.tsx` | **Deleted** (homepage cleanup) |
| `app/pages.css` | Removed unused SEO styles |

Prior checkpoints (already on main): hero `sizes` + lazy slides, lightbox derivatives, logo-1920, gallery thumb loader, `media-grid` concurrency, logo paths in `site.ts` / contact.

---

## Recommended next steps (optional)

1. Re-run Lighthouse on **production** URL for `/`, `/portfolio/wedding`, `/packages-and-services` (mobile + desktop) and compare to the table above.
2. With emulators up: `npm run preflight:tests` then full Vitest + Playwright.
3. Portfolio CLS: prototype SSR `columns` from user-agent or default desktop columns in CSS grid before hydration.
4. Add **signed thumbnail URLs to gallery API responses** to cut `/api/media` fan-out (API change, no security relaxation).
5. Generate **video poster** objects at upload time in R2 (storage addition; keeps originals private).

---

## How to reproduce local measurements

```bash
npm run build
PORT=3100 npm run start
npx lighthouse http://127.0.0.1:3100/ --only-categories=performance --preset=desktop
npx lighthouse http://127.0.0.1:3100/portfolio/pre-post-wedding --only-categories=performance --preset=desktop
```

Use a hard refresh after deploy; verify admin/client galleries with a real account and large albums on staging.