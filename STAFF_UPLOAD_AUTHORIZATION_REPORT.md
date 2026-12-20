# Checkpoint 12 – Staff upload authorization

Opening an event no longer grants upload permission. A studio owner can upload to any event. A staff account can upload only when that event already has a membership for them.

## Original permission behaviour

`ownedEvent` runs for event viewing and management. It called `ensureStaffMember`, which wrote `events/{eventId}/members/{uid}` with role `owner` the first time any active staff or studio owner opened the event. `requireEventUploadAccess` then allowed the upload because that membership existed. Clients were already rejected. The event `team` list stores job labels and names, not staff accounts, so it was not an assignment control.

## New authorization behaviour

Every upload request still goes through `requireEventUploadAccess`.

- An active studio owner can upload without a membership document.
- An active staff account can upload only when `events/{eventId}/members/{uid}` exists with role `editor` or `owner`.
- Opening or managing an event does not create that document.
- A client receives 403. A missing or invalid token receives 401.
- An unassigned staff upload to any event, including a second event, receives 403 and does not create a photo record.
- The staff member who creates an event is still written as a member of that event, so they can upload to the event they created.
- Converting an enquiry still records the staff member who performed the conversion. That path was not an “open event” grant and was left in place.

In the emulator, a prepared single-file upload returns a local mock URL. The file is not sent to Cloudflare.

## Files and functions changed

- `app/lib/platform.ts` — `ownedEvent` no longer calls `ensureStaffMember`. `createEvent` still does.
- `app/lib/auth-server.ts` — `requireEventUploadAccess`
- `app/lib/uploads.ts` — `presignSingle` returns a local mock URL only when R2 is already disabled
- `app/lib/studio/event-members.ts` — added `assignEventMember` and `removeEventMember`
- `app/api/admin/events/[eventId]/members/[uid]/route.ts` — owner-only `PUT` and `DELETE`
- `tests/api/staff-upload.test.ts` — added
- `package.json` — added `test:upload`

Logout token handling and permanent client deletion were not changed.

## Assignment mechanism

The existing `events/{eventId}/members/{uid}` documents are the assignment. An owner assigns an active staff or owner account with `PUT /api/admin/events/{eventId}/members/{uid}` and `{ "role": "editor" }` or `{ "role": "owner" }`. `DELETE` on that route removes it. Staff who call either route receive 403, including when the target is their own account. A client account cannot be assigned. There is no new assignment screen.

## Tests and results

`tests/api/staff-upload.test.ts`: **8 passed, 0 failed.**

- Owner upload succeeds and does not create a membership
- An existing editor assignment can upload
- Opening an event does not create a membership, and the upload then returns 403
- An unassigned staff upload to another event returns 403 and stores no photo
- Staff cannot assign themselves
- An owner can assign and remove a staff member, and upload follows that membership
- Client upload returns 403 and a signed-out upload returns 401
- The staff member who creates an event can upload to it; another unassigned staff member cannot

## Total regression results

| Suite | Result |
| --- | --- |
| New upload authorization | 8 passed, 0 failed |
| Existing photo, behaviour, enquiry, authorization, event, records, navigation | 35 passed, 0 failed |
| Total | 43 passed, 0 failed |

## TypeScript, build, and lint

- TypeScript: `tsc --noEmit` passed
- Production build: `npm run build` passed on Next.js 16.5.2
- Lint: exit 1, **23 errors and 13 warnings**

The findings are the same 22 `react-hooks/set-state-in-effect` errors, the same `react-hooks/refs` error, and the same 13 warnings. None were added or hidden. Rules were not suppressed.

## Remaining risks

- Assignment is an API. The event settings screen does not yet list or edit staff members.
- A staff member who creates an event, or who converts an enquiry, still receives membership for that event.
- Membership documents created before this change still allow upload. They were not removed.
- Gallery viewing and event editing remain available to any active staff member. This change limits upload, not viewing.
- Multipart upload setup still calls storage. The emulator mock covers the single-file upload URL used by the tests.
- Production Firebase and production R2 were not accessed. Preflight reported project `dusk-dawn-test`, no S3 client, and that port 3000 was not used. Tests used http://127.0.0.1:3100. Nothing was deployed.
