# SR5-04 keyboard-only walk-through (TEST-SR5-04, AC-SR5-04, NFR-10)

Commit tested: `9357c33` (branch `feature/s3-07-accessibility`). Browser: Chromium (Playwright, fresh §0.3 seed, test
database). After sign-in, **no mouse**: every step is Tab, Shift+Tab, Enter or typing. At each step the focused element
was read from `document.activeElement` and its focus indicator from its computed outline / box-shadow. Screenshots:
`S3-07-keyboard-J<journey>-<step>-*.png` in this folder.

| Journey | Account · page | Result |
|---|---|---|
| J1 Register | Fern · `/events/1` | Finished |
| J2 Cancel that registration in My Events | Fern · `/me/registrations` | Finished |
| J3 Check a player in and undo | Dragon's Den · `/organizer/events/4/registrations` | Finished |
| J4 Cancel an event | Quantum Cards · `/events/2` | Finished |

## Focus at each step

| Step | Focused element | Focus indicator visible | Focus lost? |
|---|---|---|---|
| J1 Tab reaches REGISTER | button "REGISTER" | yes | no |
| J1 after Enter | heading "You're in." (programmatic target, announced) | n/a (not a control) | no |
| J2 Tab reaches Cancel registration | button "Cancel registration" | yes | no |
| J2 dialog opens | button "Keep my seat", inside the dialog | yes | no |
| J2 Tab reaches the confirm button | button "Cancel registration", inside the dialog | yes | no |
| J2 dialog closes after Enter | notice "Your registration is cancelled." (`tabindex="-1"`) | yes | no |
| J3 Tab reaches CHECK IN | button "Check in Mint" | yes | no |
| J3 after Enter | button "Undo check-in for Mint" | yes | no |
| J3 after Undo | button "Check in Mint" | yes | no |
| J4 Tab reaches Cancel event | button "Cancel event" | yes | no |
| J4 dialog opens | the Reason field, inside the dialog | yes | no |
| J4 Tab reaches CANCEL EVENT | button "CANCEL EVENT", inside the dialog | yes | no |
| J4 dialog closes after Enter | notice "Cancelled by the organizer: …" (`tabindex="-1"`) | yes | no |

Both dialogs held focus in this run. For the Cancel event dialog, TEST-O-02 (Sprint 2, still green) also checks that Tab never leaves it and that Escape returns focus to the opener.

## Findings and fixes

| # | Finding | Fix | Commit |
|---|---|---|---|
| 1 | After a confirmed Cancel registration, focus was not on the result notice (contracts §9 Behaviour 2) | My Events focuses the notice | `cc47a6c` |
| 2 | J4: after the owner confirmed Cancel event, focus fell to `<body>` (first walk-through run, commit `c15cff7`) | Event page focuses the "Cancelled by the organizer" notice, only after the owner's own action | `9357c33` (red test `027b399`) |

The walk-through was driven by a script that was not committed: it is a record of one run, not a test. Not covered
here: screen-reader announcements (only focus was checked), and the History tab and Summary page (not on staging yet).
