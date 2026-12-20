# Admin Portal UI Verification Report

Checkpoint 16. Browser inspection of the admin screens that had previously been covered mainly by API tests. Disposable emulator data only. Cloudflare R2 stayed mocked. Production Firebase and production R2 were not used. Nothing was deployed.

Test project: `dusk-dawn-test`. Test server: `http://127.0.0.1:3100`. Port 3000 was not used.

## Screens inspected

- Enquiries list and enquiry detail
- Packages
- Album list, album creation, album review, and the client album view
- Client Records, including the global clear dialog
- Gallery photo deletion
- Staff and client login, including a disabled account

## Browser workflows tested

**Enquiries.** The list showed the disposable enquiry. A search for `no-such-enquiry-zz` showed “No matching enquiries.” The detail page loaded with “Loading enquiry…”, then the saved fields. Status was set to Contacted, internal notes to “Called the couple.”, and follow-up to “Send the package list.” Saving showed “Enquiry updated.” Those values were still there after a reload. A missing enquiry id originally stayed on “Request failed.”

**Packages.** The empty state was “No packages yet.” Submitting an empty form focused the required name field and did not create a package. Saving “UI16 Evening Package” at ₹25,000, with duration “8 hours”, showed “Saving…”, reset the form, and added the card. There is no edit control, no delete control, and no separate success message. The new card is the success feedback.

**Albums.** The list showed one draft album and the workflow counts. A search for `no-such-album-zz` showed “No matching albums.” Creating “UI16 Created Album” from the form redirected to the new album. Sending a draft with no pages showed “Upload at least one page before sending for review.” Choosing a file in the browser showed “FAILED · NETWORK ERROR.” and a Retry control, because the emulator upload address is `http://127.0.0.1:0`. Completing a page through the API, which records the mocked object without that browser PUT, showed page 1, the approval progress, and Replace, Up, Down, and Delete. Delete asked “Delete this page?” and cancelling left the page in place. Sending that album for review changed the status to “Awaiting client review”. A page whose storage object was missing made the album request return “The album image could not be opened.” The page originally stayed on “Loading album…”.

**Client album visibility.** Before review, the client list did not include the draft. After review, the client saw “UI16 Created Album”, “Awaiting client review”, and the page. Requesting changes with the note “Please lighten the cover.” changed the status to “Revision requested”. Requesting changes with an empty note originally failed without any message on the page. A missing client album originally stayed on “Opening album…”. The client list also flashed “No albums yet.” while the list was still loading.

**Clear Client Records.** The owner saw “1 record”, then “2 records” after a second disposable record was added. “Clear every record” opened a dialog whose text was “This removes all 1 saved client record” and “Type CLEAR 1 to confirm.” `CLEAR` and `clear 1` left the confirm button disabled. After the second record existed, the dialog still asked for `CLEAR 1`. Submitting that stale phrase closed the dialog and showed “Type CLEAR and the current record count to clear every client record.” Both records remained. The matching phrase was not submitted. Staff saw the records and did not see “Clear every record.” A staff API call returned 403 “Owner access is required.”

**Photo deletion.** The owner saw Delete on each photo. Keep file closed the dialog and left the photo. Deleting a stored photo showed “Photo deleted.” and removed it. Deleting a photo whose storage object was already missing also showed “Photo deleted.” and removed the gallery record. That matches the existing missing-object rule: a missing file is a successful delete. Deleting a photo whose mocked storage fails showed “The photo file could not be removed. The gallery record was kept.” and the photo stayed. That failure was also an unhandled browser rejection. Cancelling the extra confirmation for a favourited photo showed “This photo is favourited. Confirm forced delete.” as if the delete had failed. A storage failure on one photo also left the other photos on “Loading” with no explanation. Staff who could open the gallery saw Download and Replace, and no Delete. A staff delete request returned 403 “Owner access is required.”

**Inactive accounts.** A disabled account on both `/client/login` and `/admin/login` showed “The email or password is incorrect.” The word “inactive” was not shown. The server still rejects a disabled session with 403 “This account is inactive.” The public form was not changed.

**Layout and console.** At a 390px width, Enquiries, Packages, Albums, and Client Records stayed within the page width. The studio navigation stacks above the page. Gallery stats and section tabs scroll sideways on a narrow screen; that scroll is already in the layout. The storage-failure delete produced an unhandled rejection before the fix. After the fix, the new browser tests record no page errors for that delete or for an empty revision request.

## Bugs found and fixes

| Bug | Fix |
| --- | --- |
| A missing enquiry returned HTTP 500 “Request failed.” | `getEnquiry` and `updateEnquiry` now return 404 “Enquiry not found.” The detail page already displays that message. |
| A failed album, gallery, or client-album load stayed on “Loading…” or “Opening album…”. | Those screens now show the load error. |
| Photo deletion showed the error and then rejected the click. Declining the favourited-photo confirmation was shown as an error. | The message stays on the page. Declining the confirmation leaves the photo in place and does not show an error. |
| One photo that could not be opened left every thumbnail on “Loading”. | Each photo loads on its own. A failure shows that photo’s message, and the other photos still open. |
| The client album list showed “No albums yet.” before the request finished. | It shows “Loading albums…” until the request finishes. |
| An empty revision note failed with no message on the page. | The page shows “Please describe the changes you need.” |
| The photo delete confirmation was not exposed as a dialog. | It now has `role="dialog"`. |

## Screens that passed

- Enquiry list, empty search, detail, save, and reload
- Package validation, create, and list
- Album list, empty search, create, empty-review validation, page confirmation, and send for review
- Client visibility of a sent album, and a revision with a note
- Clear-records count, incomplete phrase, stale phrase, and owner-only control
- Owner photo delete for a stored file, a missing file, and a storage failure
- Staff gallery without Delete, and staff records without Clear
- Disabled-account login on both public forms
- Narrow layouts for the five admin areas, with no page-level horizontal overflow

## Screens that need further work

- Packages can be created and listed. There is no edit or delete action, and the API has no update or delete route.
- Album review can send, replace, reorder, and delete pages. There is no form for the album title, although an update API exists.
- Final album approval and the production steps were not clicked. Those controls appear only after every page is approved.
- A browser upload of an album page cannot finish while R2 is mocked, because the upload address is `http://127.0.0.1:0`. The failure is visible. The same mock address means a completed page does not render its pixels in the browser.
- An empty client-record collection shows both “0 records” and “No client records yet.”

## New and total test results

New tests: 7.

- `tests/api/admin-portal-ui.test.ts`: 2 passed
- `tests/e2e/admin-portal-ui.spec.ts`: 5 passed

Final run:

- Vitest: 67 passed, 13 files
- Playwright: 15 passed
- Total: 82 passed, 0 failed

The previous checkpoint was 75 passed (Vitest 65, Playwright 10).

## TypeScript, build, and lint

- TypeScript: passed, exit 0
- Production build: passed, exit 0, Next.js 16.5.2, 64 static pages
- Lint: 23 errors, 13 warnings

Lint findings were not suppressed and were not changed. They are the same `react-hooks/set-state-in-effect` errors and the same warnings as the previous checkpoint.

## Remaining limitations

- The global clear was not submitted with a matching phrase. The existing client-records suite still performs its own confirmed wipe inside that suite.
- A missing photo file is still a successful delete. A storage failure keeps the gallery record.
- Mocked storage does not serve image bytes to the browser.
- The disposable enquiry, package, albums, gallery, client records, and login accounts created for this inspection were removed from the emulator afterward.
- Port 3000 was left running. Production data was not changed.

## Recommended next checkpoint

Checkpoint 17 should finish the album path in the browser: approve every page, record final approval, and step through production. It should also decide whether packages need edit and delete, and whether the album title should be editable on the review screen.
