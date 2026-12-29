# Final cleanup — deletion proposal (approval required)

**Project:** `duskndawnevents-6d0d9` · **R2:** `duskndawnevents-media`  
**Generated:** 2026-12-29 (read-only audit; **nothing deleted yet**)

---

## Protected (will NOT be deleted)

| Item | ID / detail |
| --- | --- |
| Studio admin login | Auth `qfCQobOf8VTROYQvN53Wv1Vs5092` · `duskndawnevents@gmail.com` · role **staff** |
| Firebase / R2 credentials | `.env.local` and hosting config — untouched |
| Security rules | Unchanged |
| Public site content config | `siteContent/portfolioGallery`, `siteContent/covers` (documents kept; optional R2 cover files listed below) |
| Client archive collection | `clientRecords` — **0 documents** today |

There is **no** separate `owner` role account in Auth today; only the staff account above.

---

## Group A — Confirmed stale / test operational data

Leftovers from deleted test galleries and admin testing. **Safe to remove** for a clean dashboard.

| # | Target | Count | IDs / notes |
| --- | --- | ---: | --- |
| A1 | `galleryDeletionJobs` (+ subcollections) | 2 | `20209ad8-3e57-43c0-9a5c-9e6fcf67069c` (completed, deleted event `d70452af-…`); `5bf721a0-3786-4044-a873-5c23b5de1cc7` (**stuck running**, deleted event `c53be55d-…`) |
| A2 | `adminNotifications` (all) | 6 | Download-permission reminders + “WEDD” reminders for removed galleries |
| A3 | `activityLogs` (all) | 206 | Admin activity feed history from testing |
| A4 | `notificationDispatches` (all) | 217 | Email/dispatch dedupe rows |
| A5 | `notificationDispatchLogs` (all) | 428 | Dispatch audit rows |
| A6 | `downloadJobs` | 0 | None |
| A7 | `clientPortalNotifications` | 0 | None |

---

## Group B — Rehearsal client / gallery / enquiry (manual confirmation)

Not flagged by automated test-email rules, but **matches a pre-handover rehearsal**: one client created today, **86** asset rows with **54** stuck `uploading`, **28** `aborted`, **4** `completed`; only **4** files in R2.

| # | Target | Count | IDs |
| --- | --- | ---: | --- |
| B1 | Client + Auth user | 1 | Client `TSFRs6wjHUS0L66kzqut5qT8FLC2` · Poovai AK · `akpoovai@gmail.com` |
| B2 | Event / gallery | 1 | `b4431f66-2f49-4706-b261-298bf8d0a7c5` (title: Poovai AK) |
| B3 | Event subcollections | ~86+ | `assets`, `uploadAssets` index, selections (0), etc. — removed via **permanent client delete** API logic |
| B4 | Website enquiry | 1 | `c4b3cd5fadfb80d7f730f5334518bf3c` (same name/email, status `new`, 2026-12-29) |
| B5 | `enquiryGuards` | 2 | Tied to enquiry traffic — remove if B4 approved |

**If B1 is deleted:** Client Panel login for that email will be removed; admin client list shows **0** clients until you create a real one.

---

## Group C — Cloudflare R2

Current bucket: **8 objects**.

| # | Key | Proposal |
| --- | --- | --- |
| C1 | `events/b4431f66-…/originals/*.jpg` (×4) | Delete **only if B1/B2 approved** (rehearsal gallery media) |
| C2 | `site-covers/package-wedding-photography/upload-1798287181647.jpg` | **Verified temp** — delete |
| C3 | `site-covers/portfolio-wedding/upload-1798287301713.jpg` | **Verified temp** — delete |
| C4 | `site-covers/package-wedding-photography.jpg` | Orphan (`siteContent/covers` empty) — delete for clean bucket **or keep** if you plan custom covers |
| C5 | `site-covers/portfolio-wedding.jpg` | Same as C4 |

No other R2 prefixes contain objects today.

---

## Expected state after full approval (A + B + C2–C3)

| Surface | State |
| --- | --- |
| Admin dashboard | No stale notifications; empty/minimal activity |
| Enquiries | 0 |
| Clients | 0 |
| Events / galleries | 0 |
| Download requests | 0 pending (already 0) |
| Client Panel | Only staff login remains; no client accounts |
| R2 | Empty or only C4/C5 if you keep cover JPGs |

---

## Execution plan (after you approve)

1. Delete Group A via controlled Firestore batch deletes (jobs, notifications, logs).
2. If Group B approved: `permanentlyDeleteClient` for `TSFRs6wjHUS0L66kzqut5qT8FLC2` (events, R2 keys, Auth, `users`/`clients`).
3. Delete enquiry `c4b3cd5fadfb80d7f730f5334518bf3c` + related `enquiryGuards`.
4. Delete approved R2 keys (temps + gallery originals if B approved).
5. Re-run `DUSK_PRODUCTION_AUDIT=1 node scripts/production-data-audit.mjs` and write **PRODUCTION_DATA_CLEANUP_COMPLETE.md**.

**No deletions run until you reply with approval.**