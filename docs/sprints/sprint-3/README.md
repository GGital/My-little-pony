# Sprint 3: engineering contracts, tests and Definition of Done

Project: **TCG Event Hub** · Sprint 3 (23 Nov – 13 Dec 2026) · Version v0.4 — Sprint 3 release `v1.0.0` (S3-09); v0.3 approved in PR #76; Feature-P and Feature-T released in `v0.3.0` (changes in §6)

| Document | What it is |
|---|---|
| [`feature-contracts.md`](feature-contracts.md) | One contract each for Feature-P, Q, R, S, T, V, W, X and SR-05, SR-06, SR-07: design, UI/API/data, 53 acceptance criteria |
| [`sts.md`](sts.md) | Software Test Specification: planned tests, AC → test map, BR rejection map, TDD record, results |
| This file | Sprint goal, Issue plan, remaining-work table, Definition of Done |

**Sprint goal** ([`../plan.md`](../plan.md) §4): organizers check players in at the door and see real attendance;
players see their history; stores show their logo and banners; tournament events run Swiss rounds with results,
standings and a winner (CH-12); the product is hardened for accessibility,
performance and sign-in abuse, and released as `v1.0.0` by 13 Dec.

---

## 1. How the documents connect

This is the same chain as Sprint 1 README §1 and Sprint 2 README §1. `AC-P-04` → `TEST-P-04` → a test named
`TEST-P-04 …` in `checkin.api.test.ts`.

## 2. Issue plan

There is one GitHub Issue per row (label `sprint-3`, milestone "Sprint 3 · Final delivery"; created 25 Nov 2026).
Branches start from `sprint-3-staging`, named `feature/s3-<n>-<slug>` and created with `--no-track`.
`sprint-3-staging` was cut on 25 Nov from `sprint-2-staging` `4d75208` (S2-01 and the CH-13 sync merged), and took
the rest of `sprint-2-staging` on 27 Nov, after `v0.2.0` was released (PR #117). The contracts (S3-00) were reviewed
and merged with the Sprint 2 contracts in PR #76 (21 Nov). Deliverable 2 asks for the Sprint 3 specification documents
to be complete, as they were for Sprints 1 and 2 before their code, and not for Sprint 3 code. So no Sprint 3 feature
branch was to start before **30 Nov** (team decision 27 Nov); that evening the team built S3-01 and S3-05 for the
Deliverable 2 candidate after all, and both were released in `v0.3.0` (see §3 and the version history).

| Issue | GitHub | Title | Contract | Tests it must make pass | Depends on | Student | Target |
|---|---|---|---|---|---|---|---|
| S3-00 | PR #76, #118 | Sprint 3 contracts and STS (this folder); Deliverable 2 check | all | — (documents) | — | both | Sun 22 Nov · 29 Nov |
| S3-01 | [#96](https://github.com/GGital/My-little-pony/issues/96) | Feature-P: check-in and undo (+ seed EV-10) | §1 | TEST-P-01 … 06 | `v0.2.0` | 1 (Phattaratorn) | 30 Nov – Tue 1 Dec |
| S3-05 | [#97](https://github.com/GGital/My-little-pony/issues/97) | Feature-T: sign-in throttling | §5 | TEST-T-01 … 05 | `v0.2.0` | 2 (Praewa) | 30 Nov – Tue 1 Dec |
| S3-02 | [#98](https://github.com/GGital/My-little-pony/issues/98) | Feature-Q: attendance report | §2 | TEST-Q-01 … 05 | S3-01 | 1 (Phattaratorn) | Wed 2 Dec |
| S3-06 | [#99](https://github.com/GGital/My-little-pony/issues/99) | Feature-V: store logo and event banner (bucket, API, UI) | §6 | TEST-V-01 … 07 | S2-09 | 2 (Praewa) | 30 Nov (API) · 8 Dec (UI) |
| S3-03 | [#100](https://github.com/GGital/My-little-pony/issues/100) | Feature-R: organizer summary | §3 | TEST-R-01 … 05 | S3-02 | 1 (Phattaratorn) | Thu 3 Dec |
| S3-04 | [#101](https://github.com/GGital/My-little-pony/issues/101) | Feature-S: participant history | §4 | TEST-S-01 … 05 | S3-01 | 2 (Praewa) | Fri 4 Dec |
| S3-10 | [#102](https://github.com/GGital/My-little-pony/issues/102) | Feature-W: Swiss pairing engine, start, rounds, drops | §7 | TEST-W-01 … 07 | S3-01 | 1 (Phattaratorn) | 5 Dec (engine) · Tue 8 Dec |
| S3-11 | [#103](https://github.com/GGital/My-little-pony/issues/103) | Feature-X: results, standings, finish, player view | §8 | TEST-X-01 … 07 | S3-10, S3-04 | 2 (Praewa) | Thu 10 Dec |
| S3-07 | [#104](https://github.com/GGital/My-little-pony/issues/104) | SR-05: accessibility scan, keyboard walk-through, fixes | §9 | TEST-SR5-02 … 04 | all screens | 1 (Phattaratorn) | Fri 11 Dec |
| S3-08 | [#105](https://github.com/GGital/My-little-pony/issues/105) | SR-06: performance seed and load run | §10 | TEST-SR6-01, 02 | S3-03 | 2 (Praewa) | Thu 10 Dec |
| S3-09 | [#106](https://github.com/GGital/My-little-pony/issues/106) | Integration, UAT re-tests, release `v1.0.0`, video | §11 … §13 | JRN-05 … 08, TEST-SR7-02, regression | all | both | Sun 13 Dec |
| S3-12 | [#131](https://github.com/GGital/My-little-pony/issues/131) | Feature-Y: organizer Dashboard filters and a readable Summary (added 5 Dec) | §8a | TEST-Y-01 … 05 | S3-03 | 1 (Phattaratorn) | 5 Dec |

### 2.1 UX enhancements in Sprint 3 scope

As in Sprint 2 (Sprint 2 README §4), these come from the contracts' UI lines, so each one has an AC and a test. No new
AC was added for them.

| # | Enhancement | Feature / AC |
|---|---|---|
| UX-18 | Store logo overlapping the event banner, the upload box with four states, a logo-safe area in the preview; "Resized from …" and a confirmation before Remove (allocated to Sprint 3 in the Sprint 2 README) | V · AC-V-07 |
| UX-21 | Door check-in: a 44 px CHECK IN pill showing "Checking in…", the result read out ("Mint checked in."), a text Undo, focus kept on the row's new control, the count updated in place | P · AC-P-01, AC-P-03 |
| UX-22 | Attendance report as a captioned table with row headers and tabular digits, not tiles; "After the event ends" until the end; a link back to Door check-in | Q · AC-Q-02, AC-Q-05 |
| UX-23 | Organizer summary: labelled native date fields, the last 30 days by default, the range kept in the URL, the per-event table scrolling inside its own box on phones | R · AC-R-05 |
| UX-24 | History tab: status chips with text as well as colour, "No past events yet" with **Find an Event**, "21–25 of 25" paging | S · AC-S-01, AC-S-05 |
| UX-25 | Sign-in lock: the 429 message in the existing alert, the email kept, focus on the alert, no countdown | T · AC-T-05 |
| UX-26 | Pairings table with the table number first in large tabular digits; START and PAIR busy states; "Round 2 paired: 8 tables, 1 bye" read out | W · AC-W-01 (TEST-W-01, C) |
| UX-27 | Result quick buttons with a busy state, the standings as a captioned table, "Winner: …", and the player's own table and opponent | X · AC-X-05, AC-X-07 |
| UX-28 | After a confirmed Cancel registration, focus moves to the "Your registration is cancelled." notice (the Sprint 2 known limitation) | SR-05 · AC-SR5-04 |

The ideas UX-P1 … UX-P5 (Sprint 2 README §4) were not approved and are not Sprint 3 work. They stay ideas for after
`v1.0.0`.

The exam period runs 1–11 Dec. Issues in that window are small and independent, and none of them changes the
seat or registration rules. The tournament Issues (S3-10, S3-11) are the exception in size: the plan's tournament
risk note sets 8 Dec as the date to decide on a smaller fallback if S3-10 is late.

## 3. Remaining work (Deliverable 2 checkpoint, 29 Nov; updated by S3-09 on 7 Dec)

Deliverable 2 §3.3 asks for each remaining item's current status (achieved AC and tested commit), the missing AC,
verification or fix, and the owner with a date before the final submission. It is filled from real runs on the
submitted candidate and never says more than the evidence shows.

**Status words** (one per row, the furthest one reached):

| Status | Meaning |
|---|---|
| **Planned** | contract, AC and STS rows exist; no code |
| **In progress** | the Issue's branch exists; the tests-only commit ran red |
| **Implemented** | the implementation commit ran green on the branch; PR open |
| **Tested** | merged into `sprint-3-staging`; the Sprint 1–3 suites pass on the merge commit |
| **Accepted** | released on `main` in a tag and deployed; post-deploy check recorded |

| Feature / defect | Issue | Current status | Achieved AC · tested commit | Remaining action | Depends on | Owner, target |
|---|---|---|---|---|---|---|
| Feature-P check-in and undo (AC-P-01 … 06) | [#96](https://github.com/GGital/My-little-pony/issues/96) | Accepted | AC-P-01 … 06 · tested on `4f61f77`, released in `v0.3.0` (`424eb6f`), live S3-D01 Pass | JRN-05 with Q and S (S3-09); rerun on the release candidate `58a6225`: Pass (S3-09); released again in `v1.0.0` (`55c5106`); live check-in smoke test Pass (V100) | `v0.2.0` | Phattaratorn; merged 28 Nov (#119) |
| Feature-T sign-in throttling (AC-T-01 … 05) | [#97](https://github.com/GGital/My-little-pony/issues/97) | Accepted | AC-T-01 … 05 (TEST-T-01 … 06) · tested on `4f61f77`, released in `v0.3.0` (`424eb6f`), live S3-T01 Pass | JRN-06 (S3-09); rerun on the release candidate `58a6225`: Pass (S3-09); released again in `v1.0.0` (`55c5106`); live check-in smoke test Pass (V100) | `v0.2.0` | Praewa; merged 28 Nov (#120) |
| Feature-Q attendance report (AC-Q-01 … 05) | [#98](https://github.com/GGital/My-little-pony/issues/98) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-Q-01 … 05 · tested `5000cbc`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S3-01 | Phattaratorn, 2 – 3 Dec |
| Feature-V logo and banner (AC-V-01 … 07) | [#99](https://github.com/GGital/My-little-pony/issues/99) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-V-01 … 05, 07 · tested `4a98485`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S2-09 | Praewa, 8 Dec |
| Feature-R organizer summary (AC-R-01 … 05) | [#100](https://github.com/GGital/My-little-pony/issues/100) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-R-01 … 05 · tested `5b123bc`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S3-02 | Phattaratorn, 3 – 4 Dec |
| Feature-S participant history (AC-S-01 … 05) | [#101](https://github.com/GGital/My-little-pony/issues/101) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-S-01 … 05 · tested `b2c14a1`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S3-01 | Praewa, 5 Dec |
| Feature-W Swiss pairings (AC-W-01 … 07) | [#102](https://github.com/GGital/My-little-pony/issues/102) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-W-01 … 07 · tested `b03cf4e`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S3-01 | Phattaratorn, 4 – 5 Dec (engine and screen), 8 Dec |
| Feature-X results and standings (AC-X-01 … 07) | [#103](https://github.com/GGital/My-little-pony/issues/103) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-X-01 … 07 · tested `8e78a22`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S3-10, S3-04 | Praewa, 10 Dec |
| Feature-Y organizer filters and Summary tiles (AC-Y-01 … 05) | [#131](https://github.com/GGital/My-little-pony/issues/131) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-Y-01 … 05 · tested `4adea8d`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S3-03 | Phattaratorn, 5 Dec |
| SR-05 accessibility (AC-SR5-02 … 04) | [#104](https://github.com/GGital/My-little-pony/issues/104) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-SR5-02 … 04 · tested `2bbecbc`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | all screens | Praewa, 11 Dec |
| SR-06 performance (AC-SR6-01, 02) | [#105](https://github.com/GGital/My-little-pony/issues/105) | Accepted (released in `v1.0.0` = `55c5106`, deployed as `tcg-event-hub-00025-cp7`) | AC-SR6-01, 02 · tested `5e9e26f`; Sprint 1–3 suites pass on the release candidate `58a6225` (S3-09) | Lab 6 UAT re-tests on `v1.0.0` (Team 1 KitLoop) | S3-03 | Praewa, 10 Dec |
| SR-07, journeys, release (AC-SR7-02, JRN-05 … 08) | [#106](https://github.com/GGital/My-little-pony/issues/106) | Accepted (merged #135, `c51f103`; released in `v1.0.0` = `55c5106`) | AC-SR7-02, JRN-05 … 08 · tested `58a6225` | Lab 6 UAT re-tests by Team 1 KitLoop on `v1.0.0`; demo video | all | Both, 12–13 Dec |

One defect is open on 29 Nov 2026, S2-FOCUS (the Lab 6 findings are closed; #64 is delivered by S2-04). This known limitation
comes from the Sprint 2 release (Sprint 2 `sts.md` §6): where focus goes after a confirmed Cancel registration is not
yet tested. AC-SR5-04 now specifies it (UX-28), and S3-07 ([#104](https://github.com/GGital/My-little-pony/issues/104))
builds and tests it. Sprint 2 rows are tracked in the Sprint 2 README and `sts.md` §5; they are not repeated here.

## 4. Test-driven workflow

This is the same as Sprint 1 README §3: a tests-only commit runs **red**, then the implementation runs **green**,
both recorded in `sts.md` §5. A teammate reviews the PR on the real database with at least one specific finding.
The PR merges into `sprint-3-staging`. M rows add their evidence file in the same PR.

## 5. Definition of Done

Sprint 1 README §4 (DoD-1 … DoD-10), with the Sprint 2 changes (Sprint 2 README §5), applies to every Sprint 3
Issue. Sprint 3 adds:

| # | Change for Sprint 3 |
|---|---|
| DoD-2 | TEST-P-06 passes 20 rounds, and the `FOR UPDATE` mutation check is recorded |
| DoD-4 | Sprint 1, 2 **and** 3 suites green on the merge commit |
| DoD-6 | New endpoints E-18 … E-22, E-24 … E-32 are rows of TEST-B-03 |
| DoD-7 | No bucket key or service-account JSON in Git: the service account is attached to Cloud Run (SDS §9.3) |
| DoD-11 | **New:** every M row has its evidence file, named with the commit, in `docs/sprints/sprint-3/evidence/` |
| DoD-10 | **Final release:** release PR `sprint-3-staging` → `main` reviewed and merged; tag **`v1.0.0`**; deployed; `/api/version` equals the tag commit; smoke test of check-in and of persistence after a restart; demo video; final traceability with every requirement → test → result |

## 6. Version history

| Version | Date | Change | Author |
|---|---|---|---|
| v0.1 | 21 Nov 2026 | First Sprint 3 package: contracts v0.1, STS v0.1, Issue plan S3-00 … S3-09, remaining-work table for Deliverable 2, DoD additions | Team (AI-assisted) |
| v0.2 | 21 Nov 2026 | CH-12: S3-10 Feature-W and S3-11 Feature-X with targets; remaining-work rows; S3-03 moved to 1 Dec; DoD-6 endpoints; contract section numbers follow contracts v0.2 | Team (AI-assisted) |
| #118 | 25 Nov 2026 | Deliverable 2 check: §2 links the GitHub Issues #96 … #106 and names the students, says where `sprint-3-staging` was cut and that S3-00 merged in PR #76; §3 uses the Deliverable 2 columns (status words, achieved AC and tested commit, missing work, dependencies, owner by name and date). No defect is open on 25 Nov | Team (AI-assisted) |
| #118 | 27 Nov 2026 | §2: `sprint-3-staging` took Sprint 2 after `v0.2.0` (PR #117); Deliverable 2 asks for complete Sprint 3 specifications, not code, so no feature starts before 30 Nov (team decision 27 Nov). New targets: S3-01 and S3-05 30 Nov – 1 Dec, S3-02 2 Dec, S3-03 3 Dec; the other dates are unchanged. §3: status as of 27 Nov, the same targets, and the focus limitation carried from Sprint 2 to S3-07 | Team (AI-assisted) |
| #118 | 27 Nov 2026 | §2.1 UX enhancements in Sprint 3 scope: UX-18 and UX-21 … UX-28, each tied to an existing AC; UX-P1 … P5 not approved. §3: the focus limitation is now specified by AC-SR5-04 (UX-28) | Team (AI-assisted) |
| S3-01 | 28 Nov 2026 | §3 (28 Nov): Feature-P is Implemented, AC-P-01 … 06 tested on `b908ca1`. Team decision 27 Nov (evening): the Deliverable 2 brief still asks for one Sprint 3 rule built and tested, so S3-01 (Phattaratorn) and S3-05 (Praewa) are built before 29 Nov after all; the 30 Nov dates of the #118 rows above are kept as history | Team (AI-assisted) |
| S3-05 | 28 Nov 2026 | §3: Feature-T row, status and tested commit | Team (AI-assisted) |
| #122 | 29 Nov 2026 | §3: Feature-P and Feature-T are Accepted: released in `v0.3.0` (PR #121, `424eb6f`), deployed 29 Nov as revision tcg-event-hub-00020-qqz, live checks S3-D01, S3-T01 and S3-D02 Pass | Team (AI-assisted) |
| v0.3 | 29 Nov 2026 | `v0.3.0` release records (#122): covers the #118, S3-01, S3-05 and #122 rows above; out of draft (approved in PR #76) | Team (AI-assisted) |
| #122 | 29 Nov 2026 | Team decision 29 Nov: W, X and SR-05 no longer share 10 Dec. S3-10 W endpoints and screen Tue 8 Dec (with the fallback decision), S3-11 X Thu 10 Dec after W, S3-07 SR-05 Fri 11 Dec after all screens; §3 names S2-FOCUS as the one open defect | Team (AI-assisted) |
| S3-02 | 3 Dec 2026 | §3: Feature-Q row, status and tested commit | Team (AI-assisted) |
| S3-03 | 4 Dec 2026 | §3: Feature-R row, status and tested commit | Team (AI-assisted) |
| S3-10 | 4 Dec 2026 | §3: Feature-W row, status and tested commit | Team (AI-assisted) |
| S3-04 | 5 Dec 2026 | §3: Feature-S row, status and tested commit | Team (AI-assisted) |
| S3-07 | 5 Dec 2026 | §3: SR-05 row, status and tested commit | Team (AI-assisted) |
| S3-12 | 5 Dec 2026 | §2 and §3: S3-12 Feature-Y rows | Team (AI-assisted) |
| S3-06 | 5 Dec 2026 | §3: Feature-V row, status and tested commit | Team (AI-assisted) |
| S3-08 | 6 Dec 2026 | §3: SR-06 row, status and tested commit | Team (AI-assisted) |
| S3-11 | 7 Dec 2026 | §3: Feature-X row, status and tested commit | Team (AI-assisted) |
| v0.4 | 7 Dec 2026 | S3-09 release records: covers the S3-01 … S3-11 rows above. §3: each merged feature is Tested (merge commit, release candidate `58a6225`); the S3-09 row is Implemented | Team (AI-assisted) |
| S3-09 | 8 Dec 2026 | §3: every released row is Accepted (`v1.0.0` = `55c5106`, revision `tcg-event-hub-00025-cp7`, live checks V100) | Team (AI-assisted) |
