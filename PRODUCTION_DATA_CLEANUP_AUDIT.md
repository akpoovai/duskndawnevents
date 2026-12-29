# Production data cleanup — read-only audit

Generated: 2026-12-29T16:37:11.994Z
Firebase project: `duskndawnevents-6d0d9` (read-only; **no deletions performed**)
R2 bucket: `duskndawnevents-media`

## Classification legend

| Tier | Meaning |
| --- | --- |
| **PROTECT_PRODUCTION** | Owner/staff accounts — never delete without explicit instruction |
| **LIKELY_TEST** | Strong automated signals (test email domain, suite names, default test phone) |
| **UNCERTAIN_CLIENT** | Real-looking client — **you must confirm** before any delete |
| **UNCERTAIN** | Could be test or real (e.g. enquiries) — confirm manually |

## Executive summary

| Store | Count |
| --- | --- |
| Firebase Auth users | 1 |
| Firestore `users` | 1 |
| Clients | 0 |
| Events (galleries) | 0 |
| Upload asset index rows | 0 |
| Album projects | 0 |
| Enquiries | 0 |
| Admin notifications | 0 |
| Client portal notifications | 0 |
| Client archive records | 0 |
| Activity logs | 0 |
| Download jobs | 0 |
| Gallery deletion jobs | 0 |
| Enquiry guards | 0 |
| Notification dispatches / logs | 0 / 0 |
| Site content docs | 2 |

### Automated tier counts (Auth)

- PROTECT_PRODUCTION: 1
- LIKELY_TEST: 0
- UNCERTAIN_CLIENT: 0
- UNCERTAIN: 0

- Auth users without Firestore `users` doc: 0
- Firestore `users` without Auth account: 0
- Events with pending download permission: 0
- R2 objects: 2; referenced keys in DB: 0; **orphan candidates**: 2

## Proposed deletions — LIKELY_TEST only (pending your approval)

_Cascading deletes must use existing studio APIs (`gallery-permanent-delete`, `deleteOwnedEventData`, etc.) so R2 and subcollections stay consistent._

### Auth + portal accounts (LIKELY_TEST)

_None._

### Clients (LIKELY_TEST)

_None._

### Events linked to LIKELY_TEST clients or titles

_None._

### Enquiries (LIKELY_TEST)

_None._


## Manual review required — UNCERTAIN clients

Mark each row **KEEP** or **DELETE** before cleanup.

_None._


## All Firebase Auth accounts

| tier | uid | role | email | name | disabled | signals |
| --- | --- | --- | --- | --- | --- | --- |
| PROTECT_PRODUCTION | qfCQobOf8VTROYQvN53Wv1Vs5092 | staff | duskndawnevents@gmail.com |  | no | role:staff |


## All clients

_None._


## All events

_None._


## Pending download permission requests

_None._


## All enquiries

_None._


## Notifications & jobs (inventory)

- Admin notifications: 0 documents
- Client portal notifications: 0 documents
- Activity logs: 0 documents
- Download jobs: 0 documents
- Gallery deletion jobs: 0 documents
- Client archive records (`clientRecords`): 0 documents

## Site content (production — typically KEEP)

- `siteContent/covers`
- `siteContent/portfolioGallery`

## R2 orphan candidates (not referenced in Firestore inventory)

Total orphans: **2**. Orphans may include in-progress uploads, multipart leftovers, or keys not yet indexed — confirm before delete.

```
site-covers/package-wedding-photography.jpg
site-covers/portfolio-wedding.jpg
```

## Next step

Reply with approval listing which tiers to delete (e.g. all **LIKELY_TEST**, plus named **UNCERTAIN** ids). Owner/staff accounts will not be removed unless you explicitly say otherwise.