# Checkpoint 11 – Clear client records audit

The clear action stays a global maintenance operation. It now requires the owner to type the current record count, and it reports failure if a batch stops early. It was not changed into a one-client delete.

## 1. Original behaviour

`DELETE /api/admin/client-records` required an owner and then deleted every document in `clientRecords`. The page had no selected client. Search and status only changed the list. The dialog said the action removes every saved record. A later batch failure left the earlier batches deleted. There was no per-record delete.

## 2. Intended scope and evidence

The existing product behaviour is global. The dialog named every saved record, the control is page-level, and the route took no target id. Each row also has `formerClientId`, because permanent client deletion writes one preserved record per former client, but the page never selects a client or a row.

That made a silent change to one-client deletion the wrong fix. The approved scope is to keep the global wipe and make that meaning explicit: show the count, require the typed phrase `CLEAR {count}`, and do not let a search narrow the delete.

## 3. Files and functions changed

- `app/lib/studio/client-record-clear.ts` — added `clientRecordClearPhrase`, `commitDeletes`, and `ClientRecordClearError`
- `app/lib/studio/client-records.ts` — `clearClientRecords`
- `app/admin/(studio)/client-records/page.tsx` — the owner control and confirmation dialog
- `app/admin/(studio)/client-records/archive.css` — confirmation field
- `tests/api/client-records.test.ts` — added
- `tests/unit/client-record-clear.test.ts` — added
- `tests/api/authorization.test.ts` — the owner clear now sends the typed confirmation
- `package.json` — added `test:records`

Staff upload membership, logout token handling, and permanent client deletion were not changed.

## 4. Exact deletion scope

An authenticated owner must send `{ confirm: "CLEAR N" }`, where N is the number of `clientRecords` documents at that moment. Any other confirmation, including a missing body or a count that no longer matches, deletes nothing and returns **400**.

On a match, only those `clientRecords` documents are deleted, in batches of 400. A `clientId` in the body does not limit the delete. Search text is not part of the request. The response is `{ cleared: N }`.

If a batch fails, earlier batches stay deleted, the rest stay in place, and the response is **503**: “Cleared {count} client records before the operation stopped. The remaining records were kept.” That response does not report a completed clear. A retry must use the new count, so an old confirmation cannot remove records added later.

## 5. Data explicitly preserved

The operation reads and writes only `clientRecords`. These stay in place:

- Client accounts and user profiles
- Events, photos, folders, and other gallery records
- Payments and receipt fields
- Client documents
- Album projects and storage objects

Storage is not contacted.

## 6. New test results

**7 passed, 0 failed.**

- Missing, wrong, and too-small confirmations delete nothing
- An owner clear removes every saved record and returns that count
- Client, user, event, photo, payment, and document records remain
- A stale confirmation does not remove a record added afterward; the matching confirmation does
- Staff receive 403 and signed-out requests receive 401
- A failed batch reports the partial count and does not report complete success

## 7. Total regression results

| Suite | Result |
| --- | --- |
| New clear-records tests | 7 passed, 0 failed |
| Existing photo, behaviour, enquiry, authorization, event, navigation | 28 passed, 0 failed |
| Total | 35 passed, 0 failed |

## 8. TypeScript, build, and lint

- TypeScript: `tsc --noEmit` passed
- Production build: `npm run build` passed on Next.js 16.5.2
- Lint: exit 1, **23 errors and 13 warnings**

The findings are the same 22 `react-hooks/set-state-in-effect` errors, the same `react-hooks/refs` error, and the same 13 warnings. The client-records effect moved from line 60 to line 63 because new dialog state was added above it. No finding was added or hidden. Rules were not suppressed.

## 9. Remaining risks

- A correct confirmation still deletes every preserved client record. That is the approved meaning.
- A failed batch cannot be rolled back. The records already removed stay removed, and the error says how many.
- There is still no action that deletes one former client’s preserved record.
- The batch-failure path was verified with a unit test. The emulator batch commit does not fail on demand, so that path was not driven through the API.

## 10. Verification status

The safer global clear is fixed and verified. R2 stayed mocked and unused. Preflight reported project `dusk-dawn-test`, no S3 client, and that port 3000 was not used. Tests used http://127.0.0.1:3100.

A disposable emulator owner opened Client Records on that server. The dialog named every saved record and asked for `CLEAR 1`. An incomplete phrase left the confirm button disabled. The exact phrase cleared that emulator record and showed “Cleared 1 client record.” Nothing was deployed.
