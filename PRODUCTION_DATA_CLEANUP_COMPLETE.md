# Production cleanup complete

- Cleanup started 2026-12-29T16:36:15.815Z
- Removed galleryDeletionJobs/20209ad8-3e57-43c0-9a5c-9e6fcf67069c
- Removed galleryDeletionJobs/5bf721a0-3786-4044-a873-5c23b5de1cc7
- Removed adminNotifications: 6
- Removed activityLogs: 206
- Removed notificationDispatches: 217
- Removed notificationDispatchLogs: 428
- Removed event b4431f66-2f49-4706-b261-298bf8d0a7c5 (Firestore + R2 via deleteOwnedEventData)
- Removed client portal login TSFRs6wjHUS0L66kzqut5qT8FLC2
- Enquiry cleanup: {"enquiryRemoved":true,"guardsRemoved":1}
- R2 site-covers/package-wedding-photography/upload-1798287181647.jpg: deleted
- R2 site-covers/portfolio-wedding/upload-1798287301713.jpg: deleted
- Removed 2 duplicate admin reminder notifications created after the main purge (WEDD/BJD)
- Follow-up purge: `notifications` (442), `deletionLogs` (18), `adminReminders` (1)

## Final verified state (post re-audit)

| Store | Count |
| --- | --- |
| Firebase Auth | 1 (staff `duskndawnevents@gmail.com` only) |
| Clients | 0 |
| Events / galleries | 0 |
| Enquiries | 0 |
| Admin notifications | 0 |
| Activity logs | 0 |
| Client portal notifications | 0 |
| Download jobs / pending requests | 0 |
| `clientRecords` | 0 |
| R2 objects | 2 (`site-covers/*.jpg` kept per your approval) |

Re-audit:

```bash
DUSK_PRODUCTION_AUDIT=1 node scripts/production-data-audit.mjs
```
