# Sprint 3 Software Test Specification (STS)

Project: **TCG Event Hub** · Sprint 3 · Document version: v0.4 — Sprint 3 results on the `v1.0.0` release candidate `58a6225` (S3-09); v0.3 approved in PR #76; Feature-P and Feature-T results recorded at `v0.3.0` (changes in §8)
Contracts: [`feature-contracts.md`](feature-contracts.md) v0.2 · Issues and Definition of Done: [`README.md`](README.md) ·
Earlier STS: [`../sprint-1/sts.md`](../sprint-1/sts.md), [`../sprint-2/sts.md`](../sprint-2/sts.md)

This document turns every Sprint 3 acceptance criterion into planned tests, **before** the code exists, with the
same method as Sprints 1 and 2: Spec DD → Test DD → TDD.

---

## 1. Test strategy

### 1.1 Rules

Sprint 1 STS §1.1 and Sprint 2 STS §1.1 apply unchanged:
- tests come first;
- the server is the authority;
- counts are checked independently;
- persistence is never mocked;
- nothing is weakened;
- the earlier suites are the regression suite;
- every state change is read back from the database;
- every new row lock gets a race test.

Sprint 3 adds:

1. **Every number in a report is checked against an independent SQL count** written in the test (TEST-Q-01,
   R-01). A report that agrees with itself proves nothing.
2. **Every time boundary is tested at, 1 minute before, and 1 minute after** with `clock.setNow()`. This covers the
   check-in window, the event end for no-shows, Bangkok midnight in the summary, and the throttling window.
3. **Manual checks must leave a file.** M rows (SR-05 keyboard, SR-06 load run, V-06 deploy) count only with
   their evidence file in `docs/sprints/sprint-3/evidence/`, named with the commit.

### 1.2 Levels and tooling

These are the same as Sprint 1 STS §1.2, under `server/tests/sprint-3/`, `client/tests/sprint-3/` and
`e2e/sprint-3/`, plus:

| Tool | Used for |
|---|---|
| `@axe-core/playwright` | TEST-SR5-02 accessibility scan |
| `autocannon` (dev dependency) | TEST-SR6-01, 02 load runs |
| `sharp` (also used by the app) | Building test images and reading back stored ones (TEST-V-*) |
| The `local` `MediaStore` driver in a temp folder | Every V test except V-06, which runs against the real bucket |

### 1.3 Test data

- Factories from Sprints 1–2, plus `checkIn(reg, at)`, `endEvent(event)` (moves the clock past `endAt`) and
  `failSignIn(email, n)`.
- Since CH-13 (Lab 7), E-06 accepts only a start at least 60 minutes ahead. Fixtures that need an event starting
  sooner (check-in window, in progress, ended) are written with `makeEvent()` straight to the database, or created
  earlier on the fixed clock and then reached by moving the clock (`setNow`).
- E2E: the seed with EV-4 (check-in window open after seeding) and EV-10 (ended, with a check-in, a no-show and a
  cancellation).
- Images are generated in the test (`sharp({ create: … })`), so no binary fixtures are committed. The EXIF test
  writes GPS metadata with `sharp().withMetadata()`.
- **Tournament standings fixture (TEST-X-03, BR-24).** 5 players, registered in the order A, B, C, D, E; D drops
  after round 2. Results are games won A–B–drawn:

  | Round | Matches |
  |---|---|
  | 1 | A–B 2–0 · C–D 1–1–1 (draw) · E bye |
  | 2 | A–E 2–1 · C–B 2–0 · D bye |
  | 3 | A–C 0–2 · E–B 2–1 (D dropped) |

  Expected standings, computed by hand with exact fractions (byes left out of opponents; 1/3 floor):

  | Rank | Player | Points | W–L–D | OMW% | GW% | OGW% | Why this rank |
  |---|---|---|---|---|---|---|---|
  | 1 | C | 7 | 2–0–1 | 55.5556 | 76.1905 | 52.3810 | most points |
  | 2 | A | 6 | 2–1–0 | 59.2593 | 57.1429 | 57.3413 | ties E on points, wins on OMW% |
  | 3 | E | 6 | 2–1–0 | 50.0000 | 62.5000 | 45.2381 | E's opponent B is floored to 33.33% |
  | 4 | D (dropped) | 4 | 1–0–1 | 77.7778 | 66.6667 | 76.1905 | a dropped player keeps their place |
  | 5 | B | 0 | 0–3–0 | 70.3704 | 33.3333 | 65.2778 | GW% floored from 3/21 to 1/3 |

  The fixture is computed by a short script in the test (exact fractions) and also written out here, so a reviewer
  can check it by hand.

### 1.4 Concurrency simulation

| Test | Set-up | Sent at the same time | Invariant, every round (20 rounds) |
|---|---|---|---|
| TEST-P-06a | Mint `REGISTERED`, window open | 2 × E-18 for Mint | one `200`, one `409 ALREADY_CHECKED_IN`; one change row |
| TEST-P-06b | Mint `REGISTERED`, window open, before the deadline | E-18 (owner) + E-16 (Mint) | final status is exactly one of `CHECKED_IN` or `CANCELLED`; never both timestamps; the loser got the matching 409 |
| TEST-W-06 | a running tournament, round 1 complete | 2 × E-27 | exactly one round 2; one `201`, one `409`; every entry paired once |

**Mutation check at review:** remove `FOR UPDATE` from E-18 and from E-27. Round (b) of TEST-P-06 and TEST-W-06 must
fail at least once. Record this in §5.

### 1.5 Definition of a passing Sprint 3 suite

The suite passes when:
- every §2 row is green on the `v1.0.0` commit, with M rows carrying their evidence files;
- every Sprint 3 AC appears in §3, and §4 has a rejection test for each Sprint 3 BR;
- the Sprint 1 and Sprint 2 suites are fully green;
- JRN-01 … JRN-08 pass;
- §6 records the commit, the commands, the counts and any exceptions.

---

## 2. Planned tests

Legend for **Result**: `Pending` = planned and not yet run. It changes to `Pass` or `Fail` **only from real
output**, with the commit id in §6. The work status of each feature (planned, in progress, implemented, tested,
accepted) is kept in the README §3 table, so a test result is never used as a feature status.

### 2.1 Feature-P — check-in and undo

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-P-01 | I, C, E2E | AC-P-01, FR-21, FR-28 | O1 owns X (start T + 30 min); Mint `REGISTERED`; clock T | E-18; E-08; read the Registration and EventChange rows. (C) Door check-in with E-18 stubbed. (E2E, JRN-05) on EV-4 | `200 CHECKED_IN`, `checkedInAt T`, `checkedInById` O1; 1 `attendance` change row with the registration id; `counts.checkedIn 1`; `registeredCount` unchanged. (C) "Checking in…" with `aria-busy`, then "Checked in 17:02", Undo, live-region text | `server/tests/sprint-3/checkin.api.test.ts`, `client/tests/sprint-3/DoorCheckIn.test.tsx`, `e2e/sprint-3/journey.spec.ts` | **Pass** (`b908ca1`) |
| TEST-P-02 | U, I | AC-P-02, BR-18, NFR-11, D-26 | X start S, end E | (U) `isCheckInOpen` at S − 61, S − 60, E − 1, E (minutes); (I) E-18 at the same times; E-19 at E; E-08 `checkIn.open` | (U) false, true, true, false. (I) `409 NOT_IN_CHECK_IN_WINDOW`, `200`, `200`, `409`; undo `409`; `open` false/true/true/false | `server/tests/sprint-3/unit/attendance-rules.unit.test.ts`, `server/tests/sprint-3/checkin.api.test.ts` | **Pass** (`b908ca1`) |
| TEST-P-03 | I, C | AC-P-03, FR-22, BR-19 | Mint checked in at T | E-19 at T + 5 min; E-08. (C) press Undo | `200 REGISTERED`, both check-in fields null; 1 change row CHECKED_IN → REGISTERED; count − 1. (C) the row shows CHECK IN | `server/tests/sprint-3/checkin.api.test.ts`, `client/tests/sprint-3/DoorCheckIn.test.tsx` | **Pass** (`b908ca1`) |
| TEST-P-04 | U, I | AC-P-04, BR-18, BR-19 | Mint `CHECKED_IN`, Ploy `CANCELLED`, Boss `EVENT_CANCELLED`, Nok `REGISTERED` | (U) `decideCheckIn` / `decideUndo` per status; (I) E-18 Mint, Ploy, Boss; E-19 Nok | `409 ALREADY_CHECKED_IN`; `409 REGISTRATION_NOT_ACTIVE` ×2; `409 NOT_CHECKED_IN`; row and change-row counts unchanged | `server/tests/sprint-3/unit/attendance-rules.unit.test.ts`, `server/tests/sprint-3/checkin.api.test.ts` | **Pass** (`b908ca1`) |
| TEST-P-05 | I | AC-P-05, BR-14, NFR-02 | Mint's registration on O1's event | E-18 and E-19 by O2, Mint, visitor, foreign Origin; 999999 and `abc` by O1 | `404` (equal to the 999999 body), `403`, `401`, `403`, `404 REGISTRATION_NOT_FOUND`, `400`; nothing changes | `server/tests/sprint-3/checkin.api.test.ts` | **Pass** (`b908ca1`) |
| TEST-P-06 | I | AC-P-06, BR-19, NFR-05 | §1.4 | §1.4, 20 rounds each | §1.4 invariants | `server/tests/sprint-3/checkin.concurrency.api.test.ts` | **Pass** (`b908ca1`) |

### 2.2 Feature-Q — attendance report

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-Q-01 | U, I, C | AC-Q-01, FR-23, BR-20, D-28 | the AC data; clock after the end | (U) `attendanceRate(16, 5)`, `formatRate(16/21)`, `formatRate(0.875)`; (I) E-20; independent SQL counts. (C) the report table | (U) 0.7619…, "76%", "88%". (I) `ENDED`, `active 21`, `checkedIn 16`, `noShow 5`, `cancelled 3`, rates as in the AC, all equal to the SQL counts. (C) caption, row headers, the values | `server/tests/sprint-3/unit/attendance-rules.unit.test.ts`, `server/tests/sprint-3/attendance.api.test.ts`, `client/tests/sprint-3/AttendanceReport.test.tsx` | **Pass** (`5000cbc`) |
| TEST-Q-02 | U, I, C | AC-Q-02, BR-20, NFR-11 | the same event | (U) `eventPhase` at S − 1 min, S, E − 1 min, E; (I) E-20 at `endAt − 1 min` and at `endAt`. (C) the in-progress response | `IN_PROGRESS` with `noShow null` and `attendanceRate null`, then `ENDED`. (C) "After the event ends" | `server/tests/sprint-3/unit/attendance-rules.unit.test.ts`, `server/tests/sprint-3/attendance.api.test.ts`, `client/tests/sprint-3/AttendanceReport.test.tsx` | **Pass** (`5000cbc`) |
| TEST-Q-03 | U, I | AC-Q-03, BR-20 | the three events in the AC | (U) `attendanceRate(0, 0)`; (I) E-20 on each | `null`; three `200`s with rate `null`; cancelled: `CANCELLED`, `eventCancelled 3`, the reason | `server/tests/sprint-3/unit/attendance-rules.unit.test.ts`, `server/tests/sprint-3/attendance.api.test.ts` | **Pass** (`5000cbc`) |
| TEST-Q-04 | I | AC-Q-04, BR-14, NFR-02 | O1's event | E-20 by O2, Mint, visitor; 999999; `abc` | `404` (byte-identical), `403`, `401`, `404`, `400` | `server/tests/sprint-3/attendance.api.test.ts` | **Pass** (`5000cbc`) |
| TEST-Q-05 | E2E | AC-Q-05, NFR-08, NFR-10 | seed; EV-10 report | axe scan; Tab through the page; three widths | 0 serious or critical issues; caption and headers present; `scrollWidth ≤ innerWidth` | `e2e/sprint-3/a11y.spec.ts` | **Pass** (`5000cbc`) |

### 2.3 Feature-R — organizer summary

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-R-01 | U, I | AC-R-01, FR-24, BR-20 | the AC events for O1 | (U) `summarise(rows)`; (I) E-21 November; independent SQL | `events 4`, `cancelledEvents 1`, no draft; `averageFillRate 0.625`; `attendanceRate 11/15`; counts equal SQL; 4 rows in order | `server/tests/sprint-3/unit/summary.unit.test.ts`, `server/tests/sprint-3/summary.api.test.ts` | **Pass** (`5b123bc`) |
| TEST-R-02 | I | AC-R-02, D-22, BR-14 | events at 23:30 on 30 Nov and 00:30 on 1 Dec (Bangkok); O2 events | E-21 `to=2026-11-30` as O1 | 23:30 included; 00:30 excluded; no O2 id | `server/tests/sprint-3/summary.api.test.ts` | **Pass** (`5b123bc`) |
| TEST-R-03 | U, I | AC-R-03, D-30 | O1 | the five bad queries; an empty range | `400` ×5 naming the key; `200` with zeros and `null` rates | `server/tests/sprint-3/unit/summary.unit.test.ts`, `server/tests/sprint-3/summary.api.test.ts` | **Pass** (`5b123bc`) |
| TEST-R-04 | I | AC-R-04, NFR-01, NFR-02 | — | E-21 by Mint, by a visitor | `403`, `401` | `server/tests/sprint-3/summary.api.test.ts` | **Pass** (`5b123bc`) |
| TEST-R-05 | C, E2E | AC-R-05, NFR-08, NFR-10 | seed (EV-10 in the default range) | (C) the default dates, submit, URL; (E2E) three widths, axe | last 30 days by default; URL `from`/`to`; captions; no page scroll; 0 serious issues | `client/tests/sprint-3/Summary.test.tsx`, `e2e/sprint-3/a11y.spec.ts` | **Pass** (`5b123bc`) |

### 2.4 Feature-S — participant history

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-S-01 | I, C | AC-S-01, FR-25, BR-20 | Mint's four registrations | E-22. (C) the History tab | 4 items in the AC order, with the final statuses and `cancelReason`. (C) chips with words and icons | `server/tests/sprint-3/history.api.test.ts`, `client/tests/sprint-3/History.test.tsx` | Pass |
| TEST-S-02 | I | AC-S-02, D-28 | Mint cancelled, re-registered and was checked in on Y; Y ended | E-22 | one Y item, `ATTENDED` | `server/tests/sprint-3/history.api.test.ts` | Pass |
| TEST-S-03 | I | AC-S-03, NFR-11 | upcoming and in-progress registrations | E-22 before, then at the in-progress event's `endAt` | absent, then `ATTENDED` | `server/tests/sprint-3/history.api.test.ts` | Pass |
| TEST-S-04 | I | AC-S-04, BR-16, NFR-02 | Ploy also has history | E-22 as Mint (stringify), O1, visitor; `page=0` | only Mint's; no Ploy name or id; `403`; `401`; `400` | `server/tests/sprint-3/history.api.test.ts` | Pass |
| TEST-S-05 | C, E2E | AC-S-05, NFR-09 | Nok empty; Mint 25 items | (C) both. (E2E, JRN-05) Mint's History after EV-4 ends | the empty state with Find an Event; 20 + Next "21–25 of 25". (E2E) EV-4 **Attended** | `client/tests/sprint-3/History.test.tsx`, `e2e/sprint-3/journey.spec.ts` | Pass |

### 2.5 Feature-T — sign-in throttling

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-T-01 | I | AC-T-01, NFR-16, FR-02 | Mint; clock fixed | 5 wrong passwords, then the right one | 5 × `401`; `429 TOO_MANY_ATTEMPTS`, the message, `Retry-After: 600`; no Session row and no `Set-Cookie`; 5 failure rows | `server/tests/sprint-3/throttle.api.test.ts` | **Pass** (release candidate `4f61f77` = `v0.3.0`; S3-05 green `b7e2447`) |
| TEST-T-02 | U, I | AC-T-02, D-29, NFR-11 | 5th failure at F | (U) `lockedUntil(failures)`; (I) right password at F + 9:59; 20 attempts during the lock; right password at F + 10:00 | `429`; 20 × `429`, row count unchanged; `200` with a cookie | `server/tests/sprint-3/unit/throttle.unit.test.ts`, `server/tests/sprint-3/throttle.api.test.ts` | **Pass** (release candidate `4f61f77` = `v0.3.0`; S3-05 green `b7e2447`) |
| TEST-T-03 | I | AC-T-03, D-27, FR-02 | unknown `ghost@…`; Mint | 6 attempts for ghost; failures as `MINT@…` and ` mint@… `; compare bodies and mean timing over 20 tries | ghost `429` with a body identical to Mint's `429`; timing difference < 50 ms; variants share one counter | `server/tests/sprint-3/throttle.api.test.ts` | **Pass** (release candidate `4f61f77` = `v0.3.0`; S3-05 green `b7e2447`) |
| TEST-T-04 | I | AC-T-04, NFR-16 | Mint locked | Ploy signs in; Mint at F + 10 min right, then wrong | Ploy `200`; Mint `200`, then `401` | `server/tests/sprint-3/throttle.api.test.ts` | **Pass** (release candidate `4f61f77` = `v0.3.0`; S3-05 green `b7e2447`) |
| TEST-T-05 | I, C | AC-T-05, NFR-06, NFR-07 | 5 failures | new Prisma client and new app instance, E-01; scan all route-table bodies. (C) the sign-in page with a 429 stub | still `429`; no `LoginAttempt` or `attemptedAt` in any body. (C) the alert text, email kept, password cleared | `server/tests/sprint-3/throttle.api.test.ts`, `client/tests/sprint-3/SignIn.throttle.test.tsx` | **Pass** (release candidate `4f61f77` = `v0.3.0`; S3-05 green `b7e2447`) |
| TEST-T-06 | I | AC-T-01, NFR-16, NFR-05 | Mint; no failures yet | 10 wrong-password sign-ins sent at the same time | 5 × `401` and 5 × `429`; exactly 5 failure rows (the per-email advisory lock serialises them) | `server/tests/sprint-3/throttle.api.test.ts` | **Pass** (release candidate `4f61f77` = `v0.3.0`; S3-05 green `b7e2447`) |

### 2.6 Feature-V — store logo and event banner

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-V-01 | I | AC-V-01, FR-30, NFR-17 | O1; a 600 × 600 PNG with GPS EXIF (made in the test) | E-24; read the stored file with `sharp().metadata()`; E-05 and E-04; upload again | `200 logoUrl`; WebP 512 × 512, `exif` undefined; same URL in E-05 and E-04; the first file is gone | `server/tests/sprint-3/media.api.test.ts` | **Pass** (`4a98485`) |
| TEST-V-02 | I | AC-V-02, FR-31 | O1 owns X | E-25 with a 2400 × 800 JPEG; E-05 as a visitor | `200 bannerUrl`; WebP 1600 × 533; E-05 `bannerUrl` | `server/tests/sprint-3/media.api.test.ts` | **Pass** (`4a98485`) |
| TEST-V-03 | U, I | AC-V-03, NFR-17 | — | (U) `sniffImageType(bytes)` on PNG, JPEG, WebP, GIF, SVG and text; (I) the six AC uploads | (U) png, jpeg, webp, null ×3. (I) `413`; `200`; `415`; `415`; `422 IMAGE_TOO_SMALL`; `400 IMAGE_UNREADABLE`; the media folder is unchanged after each failure | `server/tests/sprint-3/unit/image.unit.test.ts`, `server/tests/sprint-3/media.api.test.ts` | **Pass** (`4a98485`) |
| TEST-V-04 | I | AC-V-04, BR-14, BR-17 | X (O1), C cancelled | the AC calls | `404`, `403`, `401`, `403`; `409 ALREADY_CANCELLED`; `403`; no file written | `server/tests/sprint-3/media.api.test.ts` | **Pass** (`4a98485`) |
| TEST-V-05 | I, C | AC-V-05 | a logo and a banner | `DELETE` ×2; E-05. (C) the event page with `null` URLs | `204` ×2; `null` URLs; files gone. (C) initials and the playmat; banner and logo `aria-hidden` | `server/tests/sprint-3/media.api.test.ts`, `client/tests/sprint-3/EventBranding.test.tsx` | **Pass** (`4a98485`) |
| TEST-V-06 | M | AC-V-06, NFR-13, NFR-17 | the deployed candidate | upload a banner; `curl -I` its URL (the service's `/media/banners/<uuid>.webp`); deploy a new revision; `curl -I` again; list the bucket | `200`, `image/webp`, `nosniff`, twice; the object listed in the private bucket | `docs/sprints/sprint-3/evidence/V-06-<commit>.txt`; `server/tests/sprint-3/media.route.api.test.ts` and `unit/gcs-store.unit.test.ts` (the route and the GCS driver, automated) | **Pass** (`64a63a3`, manual, 5 and 6 Dec: the first deployed check found no `nosniff` on a bucket URL; after the fix both the logo and the banner pass on revisions `00023` and `banner-check`, `V-06-64a63a3.txt`) |
| TEST-V-07 | C, E2E | AC-V-07, NFR-09, NFR-10 | the store profile and banner box | (C) resize path with a 7 MB canvas image; a GIF; the remove-logo confirmation. (E2E) three widths | "Resized from …"; the alert names the file with focus on the input; Keep it changes nothing; the strips are shaded; no page scroll | `client/tests/sprint-3/StoreMedia.test.tsx`, `e2e/sprint-3/branding.spec.ts` | **Pass** (`4a98485`) |

### 2.7 Feature-W — Swiss pairings and rounds

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-W-01 | I, C | AC-W-01, FR-32, BR-21, D-31, D-35 | O2's `TOURNAMENT` in progress; 5 `CHECKED_IN`, 2 `REGISTERED` | E-26 `{}`; read entries, round, matches; call `pairRound` again with the stored seed. (C) the start screen and the round-1 table | `201`; 5 entries = the checked-in ids; rounds 3; 3 matches incl. one bye stored 2–0–0; each entry once; same pairings from the seed; 1 change row. (C) caption, table numbers, Bye | `server/tests/sprint-3/tournament.api.test.ts`, `client/tests/sprint-3/Tournament.test.tsx` | **Pass** (`b03cf4e`) |
| TEST-W-02 | U, I | AC-W-02, BR-21 | the six events in the AC | (U) `decideStart` per case and `maxRounds(4) = 2`; (I) E-26 on each, `rounds` 0 / 3 / 2 | the five 409 codes; `422` ×2 and `201`; table counts unchanged after each rejection | `server/tests/sprint-3/unit/tournament-rules.unit.test.ts`, `server/tests/sprint-3/tournament.api.test.ts` | **Pass** (`b03cf4e`) |
| TEST-W-03 | U | AC-W-03, BR-22, SD-14 | fixed seed 20261121 | 1,000 generated tournaments (2–64 entries, random results, random drops, every allowed round count) | no rematch; ≤ 1 bye per entry; each active entry once per round; pairs respect score groups with float-downs | `server/tests/sprint-3/unit/pairing.property.unit.test.ts` | **Pass** (`b03cf4e`) |
| TEST-W-04 | I | AC-W-04, FR-33, FR-37 | running 6-player tournament | E-27 with a missing result; complete; E-27; E-29; E-27 after the final round | `409 ROUND_NOT_COMPLETE`; `201` round 2 by points, no rematch; drop `200`, absent from round 3, present in standings; `409 NO_ROUNDS_LEFT` | `server/tests/sprint-3/tournament.api.test.ts` | **Pass** (`b03cf4e`) |
| TEST-W-05 | I | AC-W-05, BR-14, NFR-02 | O2's tournament | E-26, E-27, E-29, E-31 by O1, Mint, visitor, foreign Origin | `404` (byte-identical), `403`, `401`, `403`; nothing changes | `server/tests/sprint-3/tournament.api.test.ts` | **Pass** (`b03cf4e`) |
| TEST-W-06 | I | AC-W-06, NFR-05 | §1.4 | §1.4, 20 rounds | §1.4 invariant | `server/tests/sprint-3/tournament.concurrency.api.test.ts` | **Pass** (`b03cf4e`) |
| TEST-W-07 | U | AC-W-07, NFR-18 | 256 entries, 8 rounds of history, seed fixed | time `pairRound` for round 9, 20 runs | median and max < 1 s; valid pairing | `server/tests/sprint-3/unit/pairing.bench.unit.test.ts` | **Pass** (`b03cf4e`) |

### 2.8 Feature-X — results, standings and winner

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-X-01 | U, I | AC-X-01, FR-34, BR-23 | round 1 running | (U) `validateResult` and `matchPoints`; (I) the AC bodies on E-28, and on the bye | `200` ×3 with 3/0, 0/3, 1/1 points; `400` ×4 naming the field; bye `409 ROUND_LOCKED`; `reportedById` = owner | `server/tests/sprint-3/unit/tournament-rules.unit.test.ts`, `server/tests/sprint-3/results.api.test.ts` | **Pass** (`432c98d`, S3-11) |
| TEST-X-02 | I | AC-X-02, BR-23 | round 2 paired | E-28 on a round-1 match; twice on a round-2 match | `409 ROUND_LOCKED`, unchanged; `200` ×2, the last value stored | `server/tests/sprint-3/results.api.test.ts` | **Pass** (`432c98d`, S3-11) |
| TEST-X-03 | U, I | AC-X-03, BR-24, D-34 | the §1.3 fixture | (U) `standings(matches)` with exact fractions; (I) the fixture entered through E-26 … E-29 with fixed pairings, then E-31 | the §1.3 table to 4 decimal places: order C, A, E, D, B | `server/tests/sprint-3/unit/standings.unit.test.ts`, `server/tests/sprint-3/results.api.test.ts` | **Pass** (`432c98d`, S3-11) |
| TEST-X-04 | I, C | AC-X-04, FR-35, FR-36 | final round complete | E-30; E-28, E-27, E-29, E-26; E-31; E-22 as Ploy. (C) the finished page | `200 FINISHED`, `winner` = rank 1; `409` ×4; standings unchanged; Ploy's history `placing`. (C) "Winner: …" | `server/tests/sprint-3/results.api.test.ts`, `client/tests/sprint-3/Tournament.test.tsx` | **Pass** (`432c98d`, S3-11) |
| TEST-X-05 | I, C | AC-X-05, FR-36, BR-16, D-32 | Mint v Ploy, table 2, round 2 | E-32 on Mint's registration id as Mint, then the same id as Ploy, as O1 and as a visitor; stringify Mint's body. (C) the player view | Mint: table 2, opponent "Ploy", own record, points, rank; Ploy `404`; `403`; `401`; no other name, no `standings`, no email. (C) "Round 2 · Table 2 · You play Ploy" | `server/tests/sprint-3/results.api.test.ts`, `client/tests/sprint-3/MyTournament.test.tsx` | **Pass** (`432c98d`, S3-11) |
| TEST-X-06 | I | AC-X-06, BR-14 | finished / unfinished tournaments | E-30 by O1, participant, visitor; before the final round | `404`, `403`, `401`; `409 ROUND_NOT_COMPLETE` | `server/tests/sprint-3/results.api.test.ts` | **Pass** (`432c98d`, S3-11) |
| TEST-X-07 | C, E2E | AC-X-07, NFR-08, NFR-10 | the seed, EV-11 | (E2E, JRN-08) quick buttons, finish, axe, three widths, print view | busy state and live region; Winner shown; 0 serious issues; captions; no page scroll; print columns | `e2e/sprint-3/tournament.spec.ts` | **Pass** (`8e78a22`, S3-11; flake fixed in `d593c15`) |

### 2.9 SR-05, SR-06, SR-07, regression and journeys

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-SR5-02 | E2E | AC-SR5-02, NFR-10 | the seed; three sessions | axe on the 14 screens | 0 serious and 0 critical; moderate ones listed in §6 | `e2e/sprint-3/a11y.spec.ts` | Pass `2bbecbc` (13 screens; History joins with S3-04) |
| TEST-SR5-03 | E2E | AC-SR5-03, NFR-08 | the seed | the 14 screens × 390 / 768 / 1440 | 42 / 42 without page scroll; screenshots | `e2e/sprint-3/responsive.spec.ts` | Pass `2bbecbc` (39 / 39 on the 13 screens); the 39 screenshots are left out of the repository on purpose: `S3_SIDE=after` regenerates them and the reviewer checked them written, so only the 14 keyboard and fix screenshots are committed |
| TEST-SR5-04 | M | AC-SR5-04, NFR-10 | keyboard only | the four journeys of AC-SR5-04 | each finishes; focus visible; focus on the cancel notice after Cancel registration; recorded | `docs/sprints/sprint-3/evidence/SR5-04-keyboard-<commit>.md` | Pass `9357c33`; E2E part for the two focus moves, M record in `evidence/SR5-04-keyboard-9357c33.md` |
| TEST-SR6-01 | M | AC-SR6-01, NFR-12 | the perf database, production build | `node scripts/perf.mjs events report` | p95 < 500 ms for E-04 ×2 and E-20 | `docs/sprints/sprint-3/evidence/perf-<commit>.txt` | Pass `3401963` (p95 13.3 / 38.7 / 14.3 ms; the filtered page 3 returns 20 items) |
| TEST-SR6-02 | M | AC-SR6-02, NFR-12 | the same | `node scripts/perf.mjs summary`; `EXPLAIN ANALYZE` | p95 < 500 ms; plans recorded | `docs/sprints/sprint-3/evidence/perf-<commit>.txt` | Pass `3401963` (E-21 p95 29.4 ms; plans recorded; E-04 plan names `Event_status_startAt_idx`) |
| TEST-SR7-02 | M | AC-SR7-02, NFR-14 | the `v1.0.0` candidate | `npm run sts:check -- sprint-1/2/3`; traceability review | all ACs with results; every BR with a rejection; every matrix row with a test and a result | this file §6 | **Pass** (release candidate `58a6225`, S3-09): `sts:check` Sprint 1 59 / 59, Sprint 2 55 / 55, Sprint 3 65 / 65, every BR with a rejection test (12, 5, 7); every FR, BR and NFR row of `traceability.md` names its test and result |
| TEST-B-03 (rows added) | I | AC-B-03, NFR-02 | — | rows for E-18 … E-22, E-24 … E-32 | matrix statuses | `server/tests/sprint-1/authorization.api.test.ts` (E-01 … E-11); new rows in each feature's API file (AGENTS.md §4): `checkin` (E-18, E-19), `attendance` (E-20), `summary` (E-21), `history` (E-22), `media` (E-24, E-25), `tournament` (E-26, E-27, E-29, E-31), `results` (E-28, E-30, E-32) | **Pass** (release candidate `58a6225`, S3-09; each row green in its Issue) |
| TEST-SR1-02 (revised) | I | AC-SR1-02 | — | the seed twice | 11 events with EV-10 and EV-11 as in contracts §0.3; second run adds 0 | `server/tests/sprint-1/seed.api.test.ts` | **Pass** (`b03cf4e`, S3-10) |
| TEST-SR2-03, 04 (rows added) | I, U | AC-SR2-03, NFR-07 | — | new routes and codes | GET on POST/PUT/DELETE paths → 404; codes map to their status | `server/tests/sprint-1/validation.api.test.ts` (routes E-18 … E-32 in `server/tests/helpers/routes.ts`), `server/tests/sprint-1/unit/errors.unit.test.ts` (`NOT_IN_CHECK_IN_WINDOW`, `TOO_MANY_ATTEMPTS`, `ROUND_LOCKED` and the other Sprint 3 codes) | **Pass** (release candidate `58a6225`, S3-09) |
| JRN-05 | E2E | P, Q, S | contracts §13 | the seed; EV-4 in its check-in window | Dragon's Den checks Mint in, undoes it, checks her in again (TEST-P-01); EV-4 is moved past its end; the report (UI table and E-20) shows 1 checked in, 0 no-shows; Mint's History shows **Attended** (TEST-S-05) | `e2e/sprint-3/journey.spec.ts` (TEST-P-01, TEST-S-05, `JRN-05 — …`) | **Pass** (release candidate `58a6225`, S3-09) |
| JRN-06 | E2E | T | contracts §13 | five wrong passwords for Nok, then the right one; the attempts are moved 11 minutes back (`server/scripts/e2e-age-sign-in.ts`), then the right password | five "Email or password is incorrect."; the sixth (right password) "Too many sign-in attempts. Try again in 10 minutes." and no session; after the window, signed in | `e2e/sprint-3/journey.spec.ts` (`JRN-06 — …`) | **Pass** (release candidate `58a6225`, S3-09) |
| JRN-07 | E2E | V, U | contracts §13 | Quantum Cards uploads a logo and a banner (earlier tests in the file); a visitor opens EV-1, then searches for it | the banner and logo load on the event; the logo loads on EV-1's card in the search result | `e2e/sprint-3/branding.spec.ts` (`JRN-07 — …`) | **Pass** (release candidate `58a6225`, S3-09) |
| JRN-08 | E2E | W, X, S | contracts §13 | the seed, EV-11 | start with 1 round … finish; the player view and History placing (TEST-X-07) | `e2e/sprint-3/tournament.spec.ts` (TEST-X-07) | **Pass** (release candidate `58a6225`, S3-09; S3-11 green `432c98d`, flake fixed `d593c15`) |

### 2.10 Feature-Y — organizer filters and Summary tiles

| Test ID | Level | AC / Req | Precondition / input | Action | Expected result | File | Result |
|---|---|---|---|---|---|---|---|
| TEST-Y-01 | I | AC-Y-01, FR-07, NFR-11 | O1: draft, upcoming, in progress, ended, cancelled; O2 event; clock at `startAt` and `endAt` | E-07 as O1 | `phase` per item; `IN_PROGRESS` at `startAt`, `ENDED` at `endAt`; order and other fields as before; no O2 id | `server/tests/sprint-3/organizer-phase.api.test.ts` | **Pass** (`4adea8d`) |
| TEST-Y-02 | U | AC-Y-02, D-22 | a list of 9 events covering every status, phase, game, type and a 23:30 / 00:30 pair | `filterEvents`, `sortEvents`, `presetRange`, `readFilters` | only the matching events, in the order asked; Bangkok-day boundaries; unknown URL values ignored | `client/tests/sprint-3/dashboardFilters.unit.test.ts` | **Pass** (`4adea8d`) |
| TEST-Y-03 | C | AC-Y-03, FR-07, NFR-09, NFR-10 | E-07 stubbed | choose, type, remove a chip, Clear all, match nothing, From after To, open with URL, Publish under Draft | count, chips, list, empty states, URL and focus as AC-Y-03 | `client/tests/sprint-3/Dashboard.filters.test.tsx` | **Pass** (`4adea8d`) |
| TEST-Y-04 | C, E2E | AC-Y-04, FR-24, NFR-08 | seed (EV-10 in the default range); three widths | (C) the figures are in tiles, each with its label; (E2E) the value is under its label at three widths | label and value in one tile; 2 tiles per row at 390 px; per-event table not stretched | `client/tests/sprint-3/Summary.tiles.test.tsx`, `e2e/sprint-3/s3-12-layout.spec.ts` | **Pass** (`4adea8d`) |
| TEST-Y-05 | E2E | AC-Y-05, NFR-08, NFR-10 | seed, Quantum Cards | axe on the dashboard with filters on and on the Summary; Tab through the filters; three widths | 0 serious or critical; no page scroll | `e2e/sprint-3/s3-12-layout.spec.ts` | **Pass** (`4adea8d`) |

**Totals:** 53 planned test rows that carry an AC number, 3 regression rows and 4 new journeys. The Sprint 1 and
Sprint 2 suites run unchanged.

---

## 3. Acceptance criterion → tests

| AC | Tests | AC | Tests | AC | Tests |
|---|---|---|---|---|---|
| AC-P-01 | TEST-P-01, JRN-05 | AC-R-01 | TEST-R-01 | AC-V-01 | TEST-V-01, JRN-07 |
| AC-P-02 | TEST-P-02 | AC-R-02 | TEST-R-02 | AC-V-02 | TEST-V-02, JRN-07 |
| AC-P-03 | TEST-P-03, JRN-05 | AC-R-03 | TEST-R-03 | AC-V-03 | TEST-V-03 |
| AC-P-04 | TEST-P-04 | AC-R-04 | TEST-R-04, TEST-B-03 | AC-V-04 | TEST-V-04, TEST-B-03 |
| AC-P-05 | TEST-P-05, TEST-B-03 | AC-R-05 | TEST-R-05 | AC-V-05 | TEST-V-05 |
| AC-P-06 | TEST-P-06 | AC-S-01 | TEST-S-01 | AC-V-06 | TEST-V-06 |
| AC-Q-01 | TEST-Q-01, JRN-05 | AC-S-02 | TEST-S-02 | AC-V-07 | TEST-V-07 |
| AC-Q-02 | TEST-Q-02 | AC-S-03 | TEST-S-03 | AC-SR5-02 | TEST-SR5-02 |
| AC-Q-03 | TEST-Q-03 | AC-S-04 | TEST-S-04, TEST-B-03 | AC-SR5-03 | TEST-SR5-03 |
| AC-Q-04 | TEST-Q-04, TEST-B-03 | AC-S-05 | TEST-S-05, JRN-05 | AC-SR5-04 | TEST-SR5-04 |
| AC-Q-05 | TEST-Q-05 | AC-T-01 | TEST-T-01, JRN-06 | AC-SR6-01 | TEST-SR6-01 |
| | | AC-T-02 | TEST-T-02, JRN-06 | AC-SR6-02 | TEST-SR6-02 |
| | | AC-T-03 | TEST-T-03 | AC-SR7-02 | TEST-SR7-02 |
| | | AC-T-04 | TEST-T-04 | | |
| | | AC-T-05 | TEST-T-05 | | |
| AC-W-01 | TEST-W-01, JRN-08 | AC-X-01 | TEST-X-01, JRN-08 | | |
| AC-W-02 | TEST-W-02 | AC-X-02 | TEST-X-02 | | |
| AC-W-03 | TEST-W-03 | AC-X-03 | TEST-X-03 | | |
| AC-W-04 | TEST-W-04, JRN-08 | AC-X-04 | TEST-X-04, JRN-08 | | |
| AC-W-05 | TEST-W-05, TEST-B-03 | AC-X-05 | TEST-X-05, TEST-B-03 | | |
| AC-W-06 | TEST-W-06 | AC-X-06 | TEST-X-06, TEST-B-03 | | |
| AC-W-07 | TEST-W-07 | AC-X-07 | TEST-X-07 | | |
| AC-Y-01 | TEST-Y-01 | AC-Y-02 | TEST-Y-02 | AC-Y-03 | TEST-Y-03 |
| AC-Y-04 | TEST-Y-04 | AC-Y-05 | TEST-Y-05 | | |

S3-12 adds AC-Y-01 … 05, each with a test (§2.10).

53 / 53 Sprint 3 ACs have at least one test. No authorization AC is proven by a UI test alone. M rows count only
with their evidence file.

## 4. Business rules with rejection (negative) tests

| BR | Rejection tested by | What is rejected |
|---|---|---|
| BR-18 | TEST-P-02, TEST-P-04, TEST-P-05 | Check-in outside the window; check-in of a cancelled registration; check-in by another organizer |
| BR-19 | TEST-P-04, TEST-P-06, TEST-P-02 | A second check-in (also when simultaneous); undo of a registration that is not checked in; undo after the window |
| BR-20 | TEST-Q-02, TEST-Q-03, TEST-S-03 | Counting no-shows or rates before the end; a rate with a zero divisor; history before the end |
| BR-14 (re-verified) | TEST-Q-04, TEST-R-02, TEST-V-04 | Another organizer's report, summary rows and banner |
| BR-16 (re-verified) | TEST-S-04 | Another participant's history |
| BR-17 (re-verified) | TEST-V-04 | Uploading a logo for another account |
| BR-21 | TEST-W-02 | Starting a non-tournament, a cancelled, a not-started, a one-player or an already started event; rounds over the cap |
| BR-22 | TEST-W-03, TEST-W-04, TEST-W-06 | Any rematch or second bye; pairing before the round is complete; a second round from a double click |
| BR-23 | TEST-X-01, TEST-X-02, TEST-X-04 | Out-of-range results; changing a bye or a closed round; any change after finishing |
| BR-24 | TEST-X-03 | A wrong tiebreak order (A must rank above E on OMW%) |

7 / 7 Sprint 3 BRs have a rejection test.

---

## 5. TDD record

Fill this table from the real runs (Sprint 1 README §3). P and T are built in the Deliverable 2 week, so their rows
are the Sprint 3 TDD evidence in the 29 Nov PDF.

| Issue | Tests written first | Red commit | Red run (failed / total) | Green commit | Green run (passed / total) |
|---|---|---|---|---|---|
| S3-01 Feature-P check-in | TEST-P-01 … 06, TEST-SR1-02 (revised), TEST-B-03 (E-18, E-19 rows); then a cross-feature test (E-15 after a check-in) | `89e0f29` (+ clock fix `07a2aa9`); `71745a0` for E-15; `00c535c` for the History panel | server 25 / 58 failed; client 6 / 11; E2E 1 / 1. The API file signed in before fixing the clock (all 401), fixed in `07a2aa9` with no assertion change. `71745a0`: 2 / 93 failed (TEST-O-01 and the new cross-feature test: E-15 kept the check-in fields, the new CHECK refused it with a 500). `00c535c`: client 1 / 1 failed (the edit page's History showed a check-in as "published the event") | `b908ca1` (+ History fix `94d964d`) | server 581 / 581; client 231 / 231 (232 / 232 on `94d964d`); E2E 110 / 110 (112 / 112 on `94d964d`, with the two evidence tests); both builds OK; TEST-P-06 a and b 20 rounds green. Mutation check: without `FOR UPDATE OF e` in E-18, P-06a fails in round 2 (two 200s) and P-06b fails too (`evidence/S3-01-mutation-no-lock.txt`) |
| S3-02 Feature-Q report | TEST-Q-01 … 05 (+ TEST-B-03 row E-20, TEST-SR2-03 route E-20) | `e44e45a` (type-only fix `81cd832`) | unit 19 / 20 new failed (stubs return NaN, '' and CANCELLED; 1 passed by coincidence); API 14 / 16 (the 2 that passed: the test-data check and the other-organizer draft 404, which equal the catch-all 404 until E-20 exists); client 9 / 9; E2E 6 / 6. The API file did not compile under `noUncheckedIndexedAccess`; fixed in `81cd832` with non-null markers only, no assertion changed | `5000cbc` | server 630 / 630; client 242 / 242; E2E 118 / 118 (6 new, plus 3 evidence tests that write nothing without `S3_SIDE`); both builds OK; `npm run sts:check` and `npm run secret:scan` clean. Contract change: E-20 gains `cancelReason` (contracts §15, S3-02) |
| S3-04 Feature-S history | TEST-S-01 … 05 (+ TEST-B-03 row E-22, TEST-SR2-03 route E-22) | `dd2d772` | server history.api 13 / 13 failed (E-22 answers 404); client History 7 / 7 failed (stub renders nothing); E2E TEST-S-05 1 / 1 failed (the new test; TEST-P-01 in the same file passes). Every failure is an assertion, no compile error. Test fix `ff1475b`: the E2E helper that ends EV-4 failed to run (inline `tsx --eval`), now a script file; no assertion changed | `b2c14a1` | server 643 / 643; client 249 / 249; E2E 122 / 122; client build and server `typecheck` OK; `npm run sts:check` clean. `npm run secret:scan` reports the same 3 findings as clean `sprint-3-staging` (the shared test password; none from this Issue). Mutation checks: without the latest-per-event pick, TEST-S-02 fails; with `<` instead of `<=` at `endAt`, TEST-S-03 fails (`evidence/S3-04-mutation-*.txt`). No contract change |
| S3-03 Feature-R summary | TEST-R-01 … 05 (+ TEST-B-03 row E-21, TEST-SR2-03 route E-21) | `15b2d0b` (fixes in their own commits: `64a2237` the unit helper read an unknown key as "undefined"; `59bcedc` the Sprint 1 AppShell test lists the new Summary link; `400dee9` a player gets the not-available page in place, not a redirect) | unit 27 / 31 new failed (4 passed: the stub echoes the range, returns the empty summary, and accepts a range and a leap day); API 24 / 26 failed (E-21 answered 404; the 2 that passed are the test-data check and "a bad query writes nothing"); client 14 / 14; E2E 9 / 9. Server total 51 / 57 failed | `5b123bc` | server 687 / 687; client 256 / 256; E2E 133 / 133 (9 new, plus 3 evidence tests that write nothing without `S3_SIDE`); client build OK, both packages typecheck clean. Contract change: range length counts both end days, default range today − 29 … today, AC-R-01 Given re-split (contracts §15, S3-03). The tablet header wraps its links below 900 px so the fourth organizer link fits at 768 px |
| S3-05 Feature-T throttling | TEST-T-01 … 06 | cf56d8d (T-06: 7822b0d) | server 8 / 11, client 1 / 1 (T-06: 1 / 1 failed) | b7e2447 (T-06: ea04319) | server 594 / 594, client 233 / 233 |
| S3-06 Feature-V media | TEST-V-01 … 05, 07 (+ TEST-B-03 rows E-24 and E-25, TEST-SR2-03 routes, config and error-catalogue rows); TEST-V-06 is the manual deployed check (Pass, `V-06-64a63a3.txt`) | `b03009c` (four test fixes before green: `7907c83`, `0d9f99d`, `019a046`, `64ccd86`) | server 45 / 686 failed (the media API and unit tests, the config and error-catalogue rows, the games shape; 641 passed); client 40 / 284 failed (StoreMedia, EventBranding; 244 passed); E2E branding 1 / 9 failed and the other 8 skipped after it (serial file); the evidence for the red run is in `S3-06-red-*.txt`. The first server run showed two of my checks measuring the wrong thing (a body that is an echo of the public URL; a 5 MB body to a server that answers 401 resets the socket), fixed with the reasons in their own commits | `4a98485` | server 688 / 688; client 284 / 284; E2E 138 / 138 (9 new in `branding.spec.ts`, 8 in the evidence spec that writes nothing without `S3_SIDE`); both builds OK; `deploy/tests/test_deploy_stub.sh` and the release stub pass; `npm run sts:check` and `npm run secret:scan` clean. Test changes after green, each in its own commit with its reason: `125b4d4`, `a36e66e`, `ed4f016` (the rebuilt event page: label and value for the deadline, the title container, the host line). TEST-V-06 was run on the deployed service on 5 and 6 Dec and **passes** (`V-06-64a63a3.txt`). **The first deployed check (5 Dec, revision `00022`) found that a bucket URL answers `200 image/webp` but with no `x-content-type-options: nosniff`, which GCS cannot add.** Fix (the user chose to serve pictures through the app): red `3975cf1` (11 server tests and 1 client test failing; the `PUT`/`DELETE` and top-bar participant cases already held), test changes `3b54e73` (TEST-U-07 and the deploy stub test) and `dab21a3` (TEST-C-01), green `7acf5ac`: server 880 / 880, client 324 / 324, E2E 153 / 153, client build, `npm run sts:check`, `npm run secret:scan` and the deploy stub test pass. `GcsMediaStore.read` is tested with the Google client replaced; the real bucket is exercised by the deployed check, which read the logo and the banner back through the app after a new revision |
| S3-07 SR-05 accessibility | TEST-SR5-02 … 04 (E2E part) | `eb5fed6`; `027b399` for Cancel event focus | E2E 2 / 55 failed (49 new tests + the 6 TEST-Q-05 tests already in the file): axe on Door check-in (serious `label-content-name-mismatch`, `a[aria-label="View Friday Night Constructed"]`) and the cancel-notice focus (focus not on a `tabindex="-1"` notice). The other 10 axe screens and all 36 width checks pass already. The sweep covers the 13 screens on staging; Summary (S3-03) joined `sr5-screens.ts` after the staging merge; History (S3-04) joins when it merges | `cc47a6c`; `9357c33` | server 630 / 630; client 242 / 242; E2E 170 / 170 (55 / 55 in the two SR-05 files); client build and both type-checks clean; `npm run sts:check` clean. `npm run secret:scan` reports 3 findings in Git history, none in this branch's commits (`git log -S` finds the values only in older commits). Fixes: Door check-in "View event" link name, focus on the cancel notice in My Events. Walk-through finding: focus fell to `<body>` after Cancel event. `027b399`: E2E 1 / 1 failed (no `tabindex="-1"` notice); fixed in `9357c33`: client 242 / 242, E2E 171 / 171 (all suites). TEST-SR5-04 evidence: `evidence/SR5-04-keyboard-9357c33.md` |
| S3-08 SR-06 performance | TEST-SR6-01, 02 | `9e78e87` | `perf.mjs` against an empty perf database, `seed:perf` a stub: 7 / 13 checks failed (no events or registrations, no organizer to sign in as, no event for E-20, E-21 not reached, no plans); the 6 that passed are the server start and E-04 ×2 on an empty table | `5e9e26f`, review fixes `14464bd` and `3401963` | 14 / 14 checks at `3401963` (13 / 13 at `5e9e26f`); p95 13.3 ms (E-04), 38.7 ms (E-04 filtered, page 3, now 20 items), 14.3 ms (E-20), 29.4 ms (E-21, 366 days) against 500 ms (`evidence/perf-3401963.txt`; the `5e9e26f` file stays as the first run). Review of PR #133 fixed: the perf guard now parses the URLs, refuses a repeated `schema` parameter and needs "perf" in the database name or schema (`perf-guard.unit.test.ts`, 5 tests); the seed gives at least 41 filter matches. Red for the guard: the previous review's finding, the old guard accepted a `perfuser` user and `application_name=perf` URL. Server run, client and E2E counts above are from `5e9e26f`; the full suites are rerun after the staging merge. Server 897 / 897; client 374 / 374; E2E 227 / 227 (225 in the full run; TEST-C-06 and JRN-02 failed there on a database race, a 401 on sign-in and a foreign-key error in `e2e-seed.ts`, and passed 6 / 6 on their own); both builds OK, both packages typecheck clean; `npm run sts:check` clean. `npm run secret:scan` reports the same 3 findings as `sprint-3-staging` (none in this Issue's changes). No new index: the plans use `Event_status_startAt_idx` (E-04) and `Event_organizerId_idx` (E-21) |
| S3-10 Feature-W pairings | TEST-W-01 … 07 (engine tests W-03, W-07 first; + TEST-B-03 rows E-26, E-27, E-29, E-31, TEST-SR2-03 routes E-26 … E-31, TEST-SR1-02 revised) | `a9eac53` (fixes in their own commits: `9e1ad4a` the pinned error catalogue; `16955ea` E-08's event carries its type, 2 TEST-I-01 checks red; `df82016` a client query that matched two cells; `a6e3322` the Sprint 1 My Events E2E follows the seed with EV-11) | 118 tests in the new and revised server files: 103 failed, 15 passed (stub coincidences: `pairRound` returns none, empty standings, the default ≤ the maximum, the `decideStart` OK cases; and the seed checks EV-11 does not change); client 22 / 22 failed | `fc8146b` | server 753 / 753; client 264 / 264; E2E 124 / 124 (the two My Events specs follow the seed; 3 evidence tests write nothing without `S3_SIDE`); client build OK, both packages typecheck clean. A throwaway axe run of the page at 390 px then found `scrollable-region-focusable` (serious) on the table scroll boxes: test `4415c8b` (2 failed), fix `b03cf4e`; client 266 / 266, and axe 0 violations with no sideways scroll at 390, 768 and 1440 px on the start screen, a running round and the print view; `npm run sts:check` and `npm run secret:scan` clean. **`FOR UPDATE` mutation check:** with the lock removed from the shared event lock (E-26, E-27, E-29), TEST-W-06 fails in round 1 of 20 (one of the two E-27 calls does not answer `201` / `409 ROUND_NOT_COMPLETE`); with the lock restored it passes 20 / 20. The property test (1,000 tournaments, seed 20261121) asserts it exercised more than 2,000 rounds, 50 tournaments with drops, 300 odd fields and 300 exhaustive gap checks (rounds of up to 10 entries). TEST-W-07 measured on the author's machine: round 9 with 256 entries, median 8.1 ms and maximum 9.1 ms over 20 runs (255 entries: 8.1 and 8.9 ms), against the 1 s limit. Contract changes in contracts §15, S3-10 |
| S3-11 Feature-X results and standings | TEST-X-01 … 07 (+ TEST-B-03 rows E-28, E-30, E-32, TEST-SR2-03 routes) | `5238671` (existing tests that pin exact lists changed in their own commits: `8fd03f8`, `15970f7`, `801739f`) | server 30 / 929 failed (all new), client 19 / 395 failed | `432c98d` | server 930 / 930; client 395 / 395; tournament E2E 5 / 5; client build OK. **Review of PR #134 (`72ebf62`):** full E2E 231 / 232, TEST-X-07 flaky (StrictMode's second GET reset Rounds); fixed in `d593c15` (a stale load is ignored), a Sprint 3 S3-10 page behaviour fix in its own commit; `837dde1` removes a stray file; `e0a1003` gives a missing E-28 count the field message and links the player view from the event page (test added); server 930 / 930 (one new assertion), client 397 / 397 after the fixes |
| S3-09 Integration and release `v1.0.0` | JRN-05 … 08, TEST-SR7-02, TEST-B-03 and TEST-SR2-03/04 rows, regression | `a4504dd` (JRN-05 report step, JRN-06, JRN-07 search logo), `58a6225` (JRN-08 two rounds) | No red run: every journey covers behaviour already merged, so each passed first time (13 / 13 and 6 / 6). Mutation checks instead, each on a committed tree and restored with `git checkout`: throttle limit 5 → 6 (JRN-06 fails: no lock message); failures never expire (JRN-06 fails: still locked after the window); no logo on cards (JRN-07 fails: the logo never loads); check-ins counted as cancellations (JRN-05 fails: Checked in 0); History placing removed (JRN-08 fails: no placing chip). A rematch mutation is not exercised by JRN-08 (2–0 results pair winners with winners); TEST-W-03 (1,000 generated tournaments) and TEST-W-04 cover rematches | `58a6225` (release candidate; records after it are docs only) | server **935 / 935** (69 files), client **397 / 397** (53 files), E2E **235 / 235**, 0 failed, 0 skipped; both packages typecheck clean; client build OK; `sts:check` Sprint 1 59 / 59, Sprint 2 55 / 55, Sprint 3 65 / 65; `secret:scan` 0 findings; perf 14 / 14 (`evidence/perf-58a6225.txt`) |
| S3-12 Feature-Y filters and tiles | TEST-Y-01 … 05 | `04f7c46` (a test fix in its own commit `e036740`: the Tab expectation could not match a date input's three Tab stops and CSS-uppercased labels; no assertion weakened) | server organizer-phase 4 / 4 failed (E-07 sent no phase); client 20 of 24 failed (4 passed: the empty-list and unknown-value cases and the two Summary cases that already held); E2E layout spec 8 of 9 failed (the Summary axe check already passed) | `5cc284e` (CSS in `4adea8d`) | server 814 / 814, client 323 / 323, E2E 150 / 151 (the one failure, TEST-C-07 in `e2e/sprint-2/theme.spec.ts`, the Thai font on EV-6, fails the same way on staging `8e7f330`; the new layout spec passes 9 / 9) |

## 6. Results (filled at release)

| Item | Value |
|---|---|
| Interim release `v0.3.0` (Deliverable 2) | `424eb6f`, release candidate `4f61f77`: server **594 / 594**, client **233 / 233**, E2E **112 / 112**, 0 failed, 0 skipped; TEST-P-06 20 rounds; live S3-D01, S3-T01, S3-D02 and S2-F01 Pass on revision `tcg-event-hub-00020-qqz` (`evidence/V030-*`, `S3-D0*`, `S3-T01`, `S2-F01`) |
| Release candidate | `58a6225` on `feature/s3-09-release-v1` (S3-09, 7 Dec 2026); the S3-09 records commit after it changes docs only |
| Release commit / tag | **`v1.0.0` = `55c5106`**, the merge of release PR #136 (`sprint-3-staging` at `c51f103`, its tree equal to the release candidate's code), approved by Phattaratorn and merged 8 Dec 2026 18:05 Bangkok. Deploy demo run 48046267534: test job, image `tcg-event-hub:55c5106…`, migration job (both Sprint 3 migrations were already applied by the TEST-V-06 deploys, so nothing to apply), Cloud Run revision **`tcg-event-hub-00025-cp7`** at 100%, smoke test Pass (health, ready, page, events, `/api/version` = `55c5106`) |
| Live post-deploy checks (`v1.0.0`) | **Pass**, 8 Dec 2026, revision `tcg-event-hub-00025-cp7`. Check-in smoke test (`evidence/V100-checkin.txt`, `V100-01` … `05`): Dragon's Den published event 100, Mint registered, the owner checked her in at the door; after a reload she is still checked in, E-08 answers `CHECKED_IN` by Dragon's Den with counts 1 / 1, the report counts 1, and the History panel records the check-in. Persistence across the redeploy (`evidence/V100-persistence.txt`): event 88 and its banner (written 6 Dec on revision `00023-2kk`) and the store logo (5 Dec) are still served by `v1.0.0`; `deploy/persistence_check.py` Pass. The tester signed in by hand; no password is in the evidence |
| Server / client / E2E counts (passed / failed / skipped) | on `58a6225`: server **935 / 0 / 0**, client **397 / 0 / 0**, E2E **235 / 0 / 0** (9.1 min); `tsc --noEmit` clean in both packages; client build OK. Commands: `npm --prefix server test`, `npm --prefix client test`, `npm --prefix client run build`, `npm run e2e` |
| Concurrency: TEST-P-06 and TEST-W-06, 20 rounds | Pass on `58a6225` (inside the server run): TEST-P-06 20 / 20 rounds, TEST-W-06 20 / 20 rounds; also TEST-T-06 (10 simultaneous wrong passwords: 5 × 401, 5 × 429, exactly 5 rows) |
| Sprint 1 and 2 regression | Pass on `58a6225`: every Sprint 1 and Sprint 2 server, client and E2E test is in the counts above (JRN-01 … 04 included); `sts:check -- sprint-1` 59 / 59, `-- sprint-2` 55 / 55 |
| Accessibility scan (serious / critical / moderate) | 0 / 0 / 0 on the 14 SR-05 screens (TEST-SR5-02, rerun on `58a6225`; no moderate or minor finding printed), and 0 serious or critical in the axe checks of TEST-Q-05, R-05, V-07, X-07, Y-05 |
| Load run p95 per endpoint | `58a6225`, perf database (500 events, 5,000 registrations), 30 s × 10 connections each: E-04 16.1 ms, E-04 filtered (page 3, 20 items) 30.3 ms, E-20 12.2 ms, E-21 (366 days) 18.6 ms, all against 500 ms; 14 / 14 checks; plans use `Event_status_startAt_idx` (`evidence/perf-58a6225.txt`) |
| Coverage (`npm run sts:check` for all three sprints) | Sprint 1 59 / 59 rows and 12 BRs, Sprint 2 55 / 55 and 5 BRs, Sprint 3 65 / 65 and 7 BRs, every BR with a rejection test (TEST-SR7-02) |
| Failed / skipped tests and known limitations | None failed or skipped on `58a6225`. Limitations: the E2E clock is real, so JRN-05, JRN-06 and JRN-08 move stored times with test-only scripts (`e2e-end-event.ts`, `e2e-age-sign-in.ts`) instead of a fixed clock; the query plans are of mirror SQL (S3-08); E-32 has no event title (S3-11 follow-up); the Lab 6 UAT re-tests on `v1.0.0` and the demo video are still to come |
| E-21 index decision (S3-08, AC-SR6-02) | No new index. The E-21 plan reads the organizer's events with `Event_organizerId_idx` (147 of 500 rows for the busiest organizer, 0.07 ms) and `Registration` with a Seq Scan (5,000 rows, 0.3 ms); the whole request has p95 29.4 ms against 500 ms. An index on `(status, startAt)` would not narrow an organizer's rows, so the AC's "or a recorded new index" is met by this recorded decision. Limitation: the plans are hand-mirrored SQL, not the Prisma statements |
| SR-05 moderate and minor axe findings (S3-07) | None: the axe sweep of the 13 screens reported no moderate or minor violation, so no decision is needed. The History screen is scanned when S3-04 merges |
| Contract gap found by S3-11 | AC-X-03 in contracts §8 said 6 players; the §1.3 fixture has 5 (A to E). The tests use the §1.3 fixture. **Corrected by S3-09** (contracts v0.4: 5 players, two byes). Also optional for a follow-up: E-32 has no event title, so the player view cannot say which tournament it is |

## 7. Test commands

These are the same as Sprint 1 STS §7, plus:

```bash
npm --prefix server run seed:perf
```

```bash
node scripts/perf.mjs events report summary
```

`npm run e2e` includes `e2e/sprint-3/`. The accessibility and responsive specs need the seed.

## 8. Version history

| Version | Date | Change | Author |
|---|---|---|---|
| v0.1 | 21 Nov 2026 | First draft: strategy additions (independent counts, boundaries, M evidence), tools, concurrency plan, 39 AC tests, 3 regression rows, JRN-05 … 07, AC map, BR rejection map, empty TDD and results tables | Team (AI-assisted) |
| v0.2 | 21 Nov 2026 | CH-12: §1.3 hand-computed standings fixture, TEST-W-06 race, §2.7 Feature-W and §2.8 Feature-X (14 tests incl. the 1,000-tournament property test and the 256-entry benchmark), JRN-08, AC map, BR-21 … BR-24 rejections, TDD rows S3-10, S3-11; 53 AC tests | Team (AI-assisted) |
| #118 | 25 Nov 2026 | With the contracts' #118 row. §1.3: fixtures under CH-13 (events starting within 60 minutes are written directly or reached by moving the clock); §2 points the work status to README §3. No test changes | Team (AI-assisted) |
| #118 | 27 Nov 2026 | TEST-SR5-04 follows AC-SR5-04: four journeys, with focus on the cancel notice after Cancel registration | Team (AI-assisted) |
| S3-01 | 28 Nov 2026 | TEST-P-01 … 06 Pass on `b908ca1` (red `89e0f29`, `71745a0`); §5 S3-01 row with the red and green runs and the `FOR UPDATE` mutation check | Team (AI-assisted) |
| #122 | 29 Nov 2026 | TEST-T-01 … 05 Pass from the v0.3.0 release-candidate run (`4f61f77`, server 594 / 594); TEST-T-06, added by S3-05 (#120) and in its §5 row, gets its §2 row | Team (AI-assisted) |
| v0.3 | 29 Nov 2026 | `v0.3.0` release records (#122): covers the #118, S3-01, S3-05 and #122 rows above; out of draft (approved in PR #76); §6 gains the interim `v0.3.0` row | Team (AI-assisted) |
| #122 | 29 Nov 2026 | TEST-B-03: the E-18 and E-19 rows pass on the release candidate; the row stays Pending until every Sprint 3 endpoint has its cells | Team (AI-assisted) |
| S3-02 | 3 Dec 2026 | TEST-Q-01 … 05 Pass on `5000cbc` (red `e44e45a`); §2.2 TEST-Q-02 gains the unit level (`eventPhase`); §5 S3-02 row with the red and green runs | Team (AI-assisted) |
| S3-03 | 4 Dec 2026 | TEST-R-01 … 05 Pass on `5b123bc` (red `15b2d0b`); §5 S3-03 row with the red and green runs | Team (AI-assisted) |
| S3-10 | 4 Dec 2026 | TEST-W-01 … 07 and TEST-SR1-02 (revised) Pass on `fc8146b` (red `a9eac53`); §5 S3-10 row with the red and green runs and the `FOR UPDATE` mutation check | Team (AI-assisted) |
| S3-04 | 5 Dec 2026 | TEST-S-01 … 05 Pass on `b2c14a1` (red `dd2d772`); §5 S3-04 row with the red and green runs and two mutation checks | Team (AI-assisted) |
| S3-07 | 5 Dec 2026 | TEST-SR5-02 … 04 Pass on `9357c33` (red `eb5fed6`, `027b399`); §5 S3-07 row; §6 SR-05 moderate findings row | Team (AI-assisted) |
| S3-12 | 5 Dec 2026 | §2.10 Feature-Y: TEST-Y-01 … 05 Pass on `4adea8d` (red `04f7c46`); AC map rows; §5 S3-12 row with the red and green runs | Team (AI-assisted) |
| S3-06 | 5 Dec 2026 | TEST-V-01 … 05, 07 Pass on `4a98485` (red `b03009c`); TEST-V-06 Pass on the deployed service (manual, `64a63a3`); §5 S3-06 row with the red and green runs | Team (AI-assisted) |
| S3-08 | 6 Dec 2026 | TEST-SR6-01, 02 Pass on `5e9e26f` (red `9e78e87`); §5 S3-08 row | Team (AI-assisted) |
| S3-08 | 7 Dec 2026 | Review of PR #133: TEST-SR6-01, 02 rerun on `3401963` (14 / 14); §5 S3-08 row; §6 E-21 index decision | Team (AI-assisted) |
| S3-11 | 7 Dec 2026 | TEST-X-01 … 07 Pass on `432c98d` (red `5238671`); §5 S3-11 row; §6 AC-X-03 gap note | Team (AI-assisted) |
| v0.4 | 7 Dec 2026 | S3-09 release records: covers the S3-01 … S3-11 rows above. §3: TEST-SR7-02, the TEST-B-03 and TEST-SR2-03/04 rows and JRN-05 … 08 Pass on `58a6225`; §5 S3-09 row (mutation checks); §6 release-candidate results; the AC-X-03 gap is closed | Team (AI-assisted) |
| S3-09 | 8 Dec 2026 | §6: release commit and tag `v1.0.0` = `55c5106`, deploy, live checks V100 | Team (AI-assisted) |
