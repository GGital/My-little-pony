# Requirements-to-Features Traceability

Project: **TCG Event Hub** · Document version: v0.13 — Sprint 3 release records `v1.0.0` (S3-09); v0.12 Sprint 2 release records (S2-08), with Lab 7 CH-13 merged in (v0.8 reviewed in PR #76: Sprint 2 and 3 contracts, CH-11, CH-12); v0.1 approved in PR #1; CH-10 in PR 2; Sprint 1 results in I-12
Inputs: [`docs/srs.md`](srs.md) v0.9 · [`docs/features.md`](features.md) v0.7 · Diagrams: [`docs/diagrams/`](diagrams/README.md)

This is step 3 of the course design process. Every requirement is followed through four links, so anyone can
answer "where is this built, when, and how do we know it works?":

```
 Stakeholder problem ─► Requirement ─► Feature / SR ─► Sprint ─► Acceptance criterion ─► Test ─► Result
   (SRS §1.1)          (FR/BR/NFR)    (features.md)  (plan)    (Sprint contract, E)    (STS)   (STS §6)
                        └──────────────── this document ───────────────┘
```

- **Sprint 1** requirements already have **planned acceptance-criterion IDs** (`AC-<feature>-nn`). The Sprint 1
  feature contracts define each one fully, and the Software Test Specification gives each a test with the same
  number (`AC-G-02` → `TEST-G-02`).
- **Sprint 2 and 3** requirements now carry their AC and planned test IDs from the Sprint 2 and Sprint 3
  contracts (v0.5). Their status stays **Planned** until a test has actually run on a release commit: a planned
  test is never shown as done (Deliverable 2 §3.4).
- A requirement shared by several features is **established** in one sprint, by the first feature listed, and
  **re-verified** (rerun as a regression test) in the later sprints shown.

Verification levels: **U** unit test · **I** API + database integration test (real PostgreSQL) · **E** UI/end-to-end
test (component test or Playwright) · **M** manual check with recorded evidence.

---

## 1. Stakeholder problems → requirements

| Problem (SRS §1.1) | Requirements that solve it | Features | Sprint |
|---|---|---|---|
| P-01 Seats counted by hand → overbooking | BR-05, BR-07, FR-15 | Feature-G | 1 |
| P-02 Same player listed twice | BR-06, FR-01 | Feature-G, Feature-A | 1 |
| P-03 Players can't see if seats are left | FR-11, FR-12, FR-13 | Feature-F, Feature-J | 1, 2 |
| P-04 Paper check-in, no-shows unknown | FR-21, FR-22, BR-18, BR-19, BR-20 | Feature-P, Feature-Q | 3 |
| P-05 No attendance view across events | FR-23, FR-24 | Feature-Q, Feature-R | 3 |
| P-06 Event game unclear (CH-11) | FR-29, FR-30 | Feature-U | 2 |
| P-07 Stores look alike in the list (CH-11) | FR-30, FR-31 | Feature-U, Feature-V | 2, 3 |
| P-08 Rounds paired and added up by hand (CH-12) | FR-32 … FR-37, BR-21 … BR-24 | Feature-W, Feature-X | 3 |

---

## 2. Traceability matrix

### 2.1 Functional requirements

| Req. | What it requires (short) | Feature / SR | Established | Planned verification | Re-verified |
|---|---|---|---|---|---|
| FR-01 | Sign in, session with role | Feature-A | Sprint 1 | AC-A-01 · I, E → **Pass**: TEST-A-01 | 2, 3 |
| FR-02 | One generic message for bad credentials | Feature-A | Sprint 1 | AC-A-02 · I → **Pass**: TEST-A-02 | 3 (Feature-T: TEST-T-03 **Pass**, a locked unknown email answers like a known one; `4f61f77`) |
| FR-03 | Current-user request | Feature-A | Sprint 1 | AC-A-03 · I → **Pass**: TEST-A-03 | 2, 3 |
| FR-04 | Sign-out ends the session | Feature-A | Sprint 1 | AC-A-04 · I, E → **Pass**: TEST-A-04 | 2, 3 |
| FR-05 | Role navigation; protected pages redirect | Feature-C | Sprint 1 | AC-C-01, AC-C-02 · E → **Pass**: TEST-C-01, TEST-C-02 | 2, 3 |
| FR-06 | Create and publish an event; owner recorded | Feature-D | Sprint 1 | AC-D-01 · I, E → **Pass**: TEST-D-01, JRN-01. Sprint 2 re-verification (S2-09) **Pass**: TEST-U-01 (E-06 with and without `game`; the create form requires one) | 2 |
| FR-07 | Organizer's own events with counts | Feature-E, Feature-Y | Sprint 1 | AC-E-01 · I, E → **Pass**: TEST-E-01 | 2, 3 (Feature-Y, S3-12: E-07 `phase`, Dashboard filters, AC-Y-01 … 03 → **Pass**: TEST-Y-01 … 03, red `04f7c46`, green `5cc284e`) |
| FR-08 | Draft events | Feature-K | Sprint 2 | AC-K-01 … 05 · I, C, E → **Pass**: TEST-K-01 … 05 (red `47b3838`, green `40f5687`), JRN-03 (S2-08) | 3 |
| FR-09 | Edit event, capacity, deadline | Feature-L, Feature-M | Sprint 2 | AC-L-01 … 06, AC-M-01 … 04 · U, I, C, E → **Pass**: TEST-L-01 … 06 (red `0906f89`, green `9f71b81`), TEST-M-01 … 03 (red `d348686`, green `3886e35`), TEST-M-04 (S2-07, green `62db165`), JRN-03 (S2-08) | 3 |
| FR-10 | Cancel event with reason, cascade | Feature-O | Sprint 2 | AC-O-01 … 03 · I, C, E → **Pass**: TEST-O-01 … 03 (red `47e1cee`, green `c2e0238`) | 3 |
| FR-11 | Public list of upcoming events with counts | Feature-F | Sprint 1 | AC-F-01 · I, E → **Pass**: TEST-F-01 | 2 (with filters) |
| FR-12 | Event detail with server-decided action; not found | Feature-F | Sprint 1 | AC-F-02, AC-F-03 · I, E → **Pass**: TEST-F-02, TEST-F-03 | 2, 3 |
| FR-13 | Search, filters, paging | Feature-J | Sprint 2 | AC-J-01 … 03, AC-J-05 · U, I, C, E → **Pass**: TEST-J-01 … 03, TEST-J-05 (red `82b7aa9`, green `2c5e075`). Sprint 2 re-verification (S2-09) **Pass**: TEST-U-02 (`game` filter with `q`, JRN-04) | 3 (NFR-12) |
| FR-14 | Past/cancelled only on request, never registrable | Feature-J | Sprint 2 | AC-J-04, AC-O-02 · I, E → TEST-J-04 **Pass** (`2c5e075`); TEST-O-02 **Pass** (red `47e1cee`, green `c2e0238`) | 3 |
| FR-15 | Register → `REGISTERED` record returned | Feature-G | Sprint 1 | AC-G-01 · I, E → **Pass**: TEST-G-01, JRN-01 | 2, 3 |
| FR-16 | Rejections store nothing and give a reason | Feature-G, SR-02 | Sprint 1 | AC-G-02 … AC-G-05 · I, E → **Pass**: TEST-G-02, TEST-G-03, TEST-G-04, TEST-G-05 | 2 (deadline) |
| FR-17 | My Events: own registrations | Feature-H | Sprint 1 | AC-H-01 · I, E → **Pass**: TEST-H-01, JRN-01 | 2 (statuses) |
| FR-18 | Organizer's registration list for own event | Feature-I | Sprint 1 | AC-I-01 · I, E → **Pass**: TEST-I-01, JRN-01 | 3 (check-in) |
| FR-19 | Participant cancels before deadline | Feature-N | Sprint 2 | AC-N-01, AC-N-04, AC-N-05 · I, C, E → **Pass**: TEST-N-01, TEST-N-04, TEST-N-05 (red `95d8e69`, green `62db165`) | 3 |
| FR-20 | Re-register after cancelling | Feature-N | Sprint 2 | AC-N-02, AC-N-03 · I → **Pass**: TEST-N-02, TEST-N-03 (red `95d8e69`, green `62db165`) | 3 |
| FR-21 | Check in during window | Feature-P | Sprint 3 | AC-P-01, AC-P-02, AC-P-05 · U, I, C, E → **Pass** (`b908ca1`): TEST-P-01, TEST-P-02, TEST-P-05 (Sprint 3 STS; red `89e0f29`, green `b908ca1`) | — |
| FR-22 | Undo check-in | Feature-P | Sprint 3 | AC-P-03 · I, C → **Pass** (`b908ca1`): TEST-P-03 (Sprint 3 STS; red `89e0f29`, green `b908ca1`) | — |
| FR-23 | Per-event attendance report | Feature-Q | Sprint 3 | AC-Q-01 … 05 · U, I, C, E → **Pass** (`5000cbc`): TEST-Q-01 … 05 (Sprint 3 STS; red `e44e45a`, green `5000cbc`) | — |
| FR-24 | Organizer summary over a date range | Feature-R, Feature-Y | Sprint 3 | AC-R-01 … 05 · U, I, C, E → **Pass** (`5b123bc`): TEST-R-01 … 05 (Sprint 3 STS; red `15b2d0b`, green `5b123bc`) | 3 (Feature-Y, S3-12: Summary tiles, AC-Y-04 → **Pass**: TEST-Y-04, green `5cc284e`, CSS `4adea8d`) |
| FR-25 | Participant event history | Feature-S | Sprint 3 | AC-S-01 … 05 · I, C, E → **Pass** (`b2c14a1`): TEST-S-01 … 05 (Sprint 3 STS; red `dd2d772`, green `b2c14a1`) | — |
| FR-26 | Sign in, then return to the same event | Feature-C | Sprint 1 | AC-C-03 · E → **Pass**: TEST-C-03 | 2, 3 |
| FR-27 | Header shows name, role, sign-out | Feature-C | Sprint 1 | AC-C-04 · E → **Pass**: TEST-C-04 | 2, 3 |
| FR-28 | Who and when for every state change | SR-08 (Feature-L, N, O, P) | Sprint 2 | AC-SR8-01 … 04, AC-L-01, AC-N-01, AC-O-01 (Sprint 2); AC-P-01, AC-P-03 (Sprint 3) · I → AC-O-01 via TEST-O-01 **Pass** (red `47e1cee`, green `c2e0238`); AC-N-01 via TEST-N-01 **Pass** (red `95d8e69`, green `62db165`); TEST-SR8-01 … 04 **Pass** (red `7c3ad62`, green `dc987f9` + `dfa124f`; TEST-SR8-01 capacity step `9f71b81`, deadline step `3886e35`), JRN-03 (S2-08); AC-P-01, AC-P-03 via TEST-P-01, TEST-P-03 **Pass** (S3-01, green `b908ca1`), JRN-05 (S3-09) | 3 (check-in) |
| FR-29 | Game of each event; filter by game (CH-11) | Feature-U | Sprint 2 | AC-U-01, AC-U-02 · U, I, C, E → **Pass**: TEST-U-01, TEST-U-02, TEST-U-06 (red `9f3b967`, green `19bd097`; review 2 green `7af6773`) | 3 |
| FR-30 | Store profile: games and contact (Sprint 2), logo (Sprint 3) (CH-11) | Feature-U, Feature-V | Sprint 2 | AC-U-03, AC-U-04, AC-U-05 · U, I, C → **Pass**: TEST-U-03, TEST-U-04, TEST-U-05, TEST-U-07, TEST-U-08 (red `9f3b967`, green `19bd097`; review 2 green `7af6773`); logo AC-V-01 → TEST-V-01 **Pass** (S3-06; red `b03009c`, green `4a98485`) | 3 |
| FR-31 | Event banner, playmat fallback (CH-11) | Feature-V | Sprint 3 | AC-V-02 … 07 · U, I, C, E, M → **Pass**: TEST-V-02 … 05, TEST-V-07 (S3-06; red `b03009c`, green `4a98485`); TEST-V-06 (manual, deployed, `V-06-64a63a3.txt`) | — |
| FR-32 | Start a tournament from checked-in players (CH-12) | Feature-W | Sprint 3 | AC-W-01, AC-W-02 · I, C → **Pass** (`b03cf4e`): TEST-W-01, TEST-W-02 (Sprint 3 STS; red `a9eac53`, green `fc8146b`) | — |
| FR-33 | Swiss pairing each round, no rematch, byes (CH-12) | Feature-W | Sprint 3 | AC-W-03, AC-W-04, AC-W-06 · U (property), I → **Pass** (`b03cf4e`): TEST-W-03, TEST-W-04, TEST-W-06 (Sprint 3 STS; red `a9eac53`, green `fc8146b`) | — |
| FR-34 | Record and correct match results (CH-12) | Feature-X | Sprint 3 | AC-X-01, AC-X-02 · U, I → **Pass** (S3-11, `432c98d`): TEST-X-01, TEST-X-02 (Sprint 3 STS) | — |
| FR-35 | Standings with tiebreakers; finish; winner (CH-12) | Feature-X | Sprint 3 | AC-X-03, AC-X-04, AC-X-06 · U, I, C → **Pass** (S3-11, `432c98d`): TEST-X-03, TEST-X-04, TEST-X-06 (Sprint 3 STS) | — |
| FR-36 | Player sees own table, opponent, record, placing (CH-12) | Feature-X, Feature-S | Sprint 3 | AC-X-05, AC-X-04 · I, C → **Pass** (S3-11, `432c98d`): TEST-X-05, TEST-X-04 (Sprint 3 STS) | — |
| FR-37 | Drop a player between rounds (CH-12) | Feature-W | Sprint 3 | AC-W-04 · I → **Pass** (`b03cf4e`): TEST-W-04 (Sprint 3 STS; red `a9eac53`, green `fc8146b`) | — |

### 2.2 Business rules

| Req. | Rule (short) | Feature / SR | Established | Planned verification | Re-verified |
|---|---|---|---|---|---|
| BR-01 | Capacity 1–256 whole number | Feature-D | Sprint 1 | AC-D-02 · U, I → **Pass**: TEST-D-02, TEST-SR1-03 | 2 (Feature-L) |
| BR-02 | Start ≥ 60 min after creation (CH-13); end after start, ≤ 24 h | Feature-D, SR-03 | Sprint 1 (revised in Lab 7) | AC-D-03 (v2) · U, I, E2E → **Pass** (`72ae022`, red on `f41f52f`): TEST-D-03 (v2), TEST-L7-01, L7-02 (changed), TEST-L7-03, L7-04 (preserved); **Pass**: TEST-SR1-04 | 2 |
| BR-03 | Required fields and lengths | Feature-D | Sprint 1 | AC-D-04 · U, I → **Pass**: TEST-D-04 | 2 |
| BR-04 | Visibility (published/cancelled public, drafts owner-only); only open events accept registrations | Feature-F, Feature-G | Sprint 1 | AC-F-04, AC-G-04 · I → **Pass**: TEST-F-04, TEST-G-04 | 2 (drafts, cancelled, deadline) |
| BR-05 | Active registrations never exceed capacity | Feature-G, SR-01 | Sprint 1 | AC-G-02 · U, I → **Pass**: TEST-G-02 | 2, 3 |
| BR-06 | One active registration per participant per event | Feature-G, SR-01 | Sprint 1 | AC-G-03 · I → **Pass**: TEST-G-03. Sprint 2 re-verification (S2-07) **Pass**: TEST-N-02, TEST-N-03 | 2 (re-register) |
| BR-07 | Exactly one winner for the last seat | Feature-G | Sprint 1 | AC-G-06 · I → **Pass**: TEST-G-06, JRN-02 | 2, 3 |
| BR-08 | Registration deadline | Feature-M, SR-03 | Sprint 2 | AC-M-01 … 04, AC-SR8-03 · U, I → **Pass**: TEST-M-01 … 03 (green `3886e35`), TEST-M-04 (green `62db165`), TEST-SR8-03 (green `dc987f9`) | 3 |
| BR-09 | Capacity up to max; down only to active count | Feature-L | Sprint 2 | AC-L-02, AC-L-03 · U, I → **Pass**: TEST-L-02, TEST-L-03 (20 rounds; red `0906f89`, green `9f71b81`) | 3 |
| BR-10 | Only participants register | Feature-G, Feature-B | Sprint 1 | AC-G-05 · I → **Pass**: TEST-G-05 | 2, 3 |
| BR-11 | Cancel own, `REGISTERED`, before deadline | Feature-N | Sprint 2 | AC-N-04, AC-N-05 · U, I → **Pass**: TEST-N-04, TEST-N-05 (red `95d8e69`, green `62db165`) | 3 |
| BR-12 | Event cancel: not started, reason, cascade, final | Feature-O | Sprint 2 | AC-O-01 … 06 · U, I → **Pass**: TEST-O-01 … 06 (red `47e1cee`, green `c2e0238`) | 3 |
| BR-13 | Only organizers create events | Feature-B, Feature-D | Sprint 1 | AC-D-05 · I → **Pass**: TEST-D-05 | 2 |
| BR-14 | Organizers manage only their own events | Feature-B, Feature-E, Feature-I | Sprint 1 | AC-E-02, AC-I-02 · I → **Pass**: TEST-E-02, TEST-I-02 | 2, 3 |
| BR-15 | Frozen fields once started | Feature-L | Sprint 2 | AC-L-05 · U, I, C → **Pass**: TEST-L-05 (red `0906f89`, green `9f71b81`) | 3 |
| BR-16 | Own registrations only; public sees counts; organizers see display names | Feature-B, F, H, I | Sprint 1 | AC-F-05, AC-H-02, AC-I-03 · I → **Pass**: TEST-F-05, TEST-H-02, TEST-I-03 | 2, 3 |
| BR-17 | Identity only from the session | Feature-B | Sprint 1 | AC-B-01 · I → **Pass**: TEST-B-01 | 2, 3 |
| BR-18 | Check-in: registered, owner, window | Feature-P, SR-03 | Sprint 3 | AC-P-02, AC-P-04, AC-P-05 · U, I → **Pass** (`b908ca1`): TEST-P-02, TEST-P-04, TEST-P-05 (Sprint 3 STS; red `89e0f29`, green `b908ca1`) | — |
| BR-19 | Check in once; undo in window | Feature-P | Sprint 3 | AC-P-03, AC-P-04, AC-P-06 · I → **Pass** (`b908ca1`): TEST-P-03, TEST-P-04, TEST-P-06 (Sprint 3 STS; red `89e0f29`, green `b908ca1`) | — |
| BR-20 | No-show and attendance-rate rule | Feature-Q, R, S | Sprint 3 | AC-Q-01 … 03, AC-R-01, AC-S-01 … 03 · U, I → Features Q and R **Pass** (`5000cbc`, `5b123bc`): TEST-Q-01 … 03 (red `e44e45a`, green `5000cbc`), TEST-R-01 (red `15b2d0b`, green `5b123bc`); Feature-S **Pass** (`b2c14a1`): TEST-S-01 … 03 (red `dd2d772`, green `b2c14a1`) | — |
| BR-21 | Tournament start: TOURNAMENT, in progress, ≥ 2 checked in, once; rounds cap | Feature-W | Sprint 3 | AC-W-01, AC-W-02 · U, I → **Pass** (`b03cf4e`): TEST-W-01, TEST-W-02 (Sprint 3 STS; red `a9eac53`, green `fc8146b`) | — |
| BR-22 | Swiss pairing: no rematch, one bye at most, round must be complete | Feature-W | Sprint 3 | AC-W-03, AC-W-04, AC-W-06, AC-W-07 · U, I → **Pass** (`b03cf4e`): TEST-W-03, TEST-W-04, TEST-W-06, TEST-W-07 (Sprint 3 STS; red `a9eac53`, green `fc8146b`) | — |
| BR-23 | Results 0–3 each, total 1–5; 3/1/0 points; lock after next round or finish | Feature-X | Sprint 3 | AC-X-01, AC-X-02, AC-X-04 · U, I → **Pass** (S3-11, `432c98d`): TEST-X-01, TEST-X-02, TEST-X-04 (Sprint 3 STS) | — |
| BR-24 | Standings order: points, OMW%, GW%, OGW% (1/3 floor), registration | Feature-X | Sprint 3 | AC-X-03 · U, I → **Pass** (S3-11, `432c98d`): TEST-X-03 (Sprint 3 STS) | — |

### 2.3 Non-functional requirements

| Req. | Quality target (short) | Feature / SR | Established | Planned verification | Re-verified |
|---|---|---|---|---|---|
| NFR-01 | 401 without a valid session, no private data | Feature-B, Feature-A | Sprint 1 | AC-B-02 · I → **Pass**: TEST-B-02 | 2, 3 (each new endpoint) |
| NFR-02 | 403 wrong role, 404 not owner; fixed check order | Feature-B, SR-02 | Sprint 1 | AC-B-03 · I → **Pass**: TEST-B-03 | 2, 3 |
| NFR-03 | scrypt hash, no password in data or responses | Feature-A | Sprint 1 | AC-A-05 · U, I → **Pass**: TEST-A-05 | — |
| NFR-04 | HttpOnly SameSite cookie, 8 h absolute, dead after sign-out | Feature-A | Sprint 1 | AC-A-04, AC-A-06 · U, I → **Pass**: TEST-A-04, TEST-A-06 | Lab 5 (deployed) |
| NFR-05 | 20 simultaneous requests → exactly 1 wins | Feature-G | Sprint 1 | AC-G-06 · I → **Pass**: TEST-G-06, JRN-02. Sprint 2 re-verification (S2-07) **Pass**: TEST-N-06 (20 rounds). Sprint 3 (S3-01) **Pass** (`b908ca1`): TEST-P-06 (20 rounds) | 2 (with cancel), 3 (check-in) |
| NFR-06 | Data survives restart; migrations only; seed reproducible | SR-01 | Sprint 1 | AC-SR1-01, AC-SR1-02 · I, M → **Pass**: TEST-SR1-01, TEST-SR1-02 | 2, 3, Lab 5 |
| NFR-07 | One safe error shape | SR-02 | Sprint 1 | AC-SR2-01 · I → **Pass**: TEST-SR2-01, TEST-SR2-04 | 2, 3 |
| NFR-08 | No horizontal scroll at 390 / 768 / 1440 px | SR-05, Feature-C | Sprint 1 (Sprint 1 screens) | AC-SR5-01 · E → **Pass**: TEST-SR5-01 | 2 (TEST-SR5-05 and the theme check TEST-C-08, Sprint 2 STS §2.9–2.10), 3 (all screens: AC-SR5-03 → TEST-SR5-03) |
| NFR-09 | Loading, empty, error, field-validation states | Feature-C | Sprint 1 | AC-C-05 · E → **Pass**: TEST-C-05 | 2, 3 |
| NFR-10 | Keyboard, labels, contrast, 0 serious axe issues | SR-05 | Sprint 3 | AC-SR5-02, AC-SR5-04, AC-Q-05, AC-R-05, AC-Y-05, AC-X-07 · E (axe), M (keyboard) → **Pass**: TEST-SR5-02 (S3-07, `2bbecbc`), TEST-SR5-04 (S3-07, `9357c33`); TEST-Q-05 (S3-02, `5000cbc`), TEST-R-05 (S3-03, `5b123bc`), TEST-Y-05 (S3-12, `5cc284e`), TEST-X-07 (S3-11, `432c98d`; flake fixed in `d593c15`) (Sprint 3 STS) | 2 (theme contrast: AC-C-08 → **Pass**: TEST-C-08, red `ec3e8a0`, green `e671f38`; S2-08 adds edit, store profile and past and cancelled cards) |
| NFR-11 | UTC storage, Bangkok display, server clock | SR-03 | Sprint 1 | AC-SR3-01 · U → **Pass**: TEST-SR3-01, TEST-SR3-02 | 2, 3 |
| NFR-12 | < 500 ms p95 with 500 events / 5,000 registrations | SR-06 | Sprint 3 | AC-SR6-01, AC-SR6-02 · M (autocannon, recorded) → **Pass**: TEST-SR6-01, TEST-SR6-02 (red `9e78e87`, green `5e9e26f`; `evidence/perf-5e9e26f.txt`) | — |
| NFR-13 | Environment config, no secrets, health check, Docker-ready | SR-04 | Sprint 1 (design) | AC-SR4-01 · I, M → **Pass**: TEST-SR4-01 | Lab 5 (Docker, CI/CD, GCP) |
| NFR-14 | Every AC linked to a test; every BR has a negative test | SR-07 | Sprint 1 | AC-SR7-01 · M (traceability review) → **Pass**: TEST-SR7-01 | 2, 3 (at `v1.0.0`: AC-SR7-02 → **Pass**: TEST-SR7-02 on the release candidate `58a6225`, S3-09: `sts:check` for Sprints 1, 2 and 3 with every AC recorded and every BR rejected; this matrix reviewed row by row) |
| NFR-15 | Schema validation, no state change by GET, text shown as text | SR-02, Feature-C | Sprint 1 | AC-SR2-02, AC-SR2-03, AC-C-06 · I, E → **Pass**: TEST-SR2-02, TEST-SR2-03, TEST-SR2-05, TEST-C-06 | 2, 3 |
| NFR-16 | 5 failed sign-ins in 10 min → 429 | Feature-T | Sprint 3 | AC-T-01 … 05 · U, I, C → **Pass**: TEST-T-01 … 06 (Sprint 3 STS; red `cf56d8d`, green `b7e2447`; release candidate `4f61f77`; live S3-T01 on `v0.3.0`) | — |
| NFR-17 | Safe image uploads (CH-11) | Feature-V, SR-04 | Sprint 3 | AC-V-01, AC-V-03, AC-V-06 · U, I, M → **Pass**: TEST-V-01, TEST-V-03 (S3-06; red `b03009c`, green `4a98485`); TEST-V-06 (manual, deployed, `V-06-64a63a3.txt`) | — |
| NFR-18 | Pairing 256 entries < 1 s; no rematch in 1,000 tournaments (CH-12) | Feature-W | Sprint 3 | AC-W-03, AC-W-07 · U (property, benchmark) → **Pass** (`b03cf4e`): TEST-W-03, TEST-W-07 (Sprint 3 STS; red `a9eac53`, green `fc8146b`) | — |

### 2.4 Allocation summary

| Sprint | FR | BR | NFR established | Total |
|---|---|---|---|---|
| Sprint 1 | 15 | 12 | 13 | 40 |
| Sprint 2 | 10 | 5 | 0 | 15 |
| Sprint 3 | 12 | 7 | 5 | 24 |
| **All** | **37** | **24** | **18** | **79** |

### 2.5 Shared requirements: who establishes, who re-verifies

The matrix names the feature that **first proves** a requirement. These requirements are also relied on by later
features, which must rerun or extend the same checks. Each later feature's contract repeats the requirement in its
own acceptance criteria.

| Req. | Established by (sprint) | Also relied on by (sprint) | What the later feature must re-check | Result on the `v1.0.0` candidate `58a6225` |
|---|---|---|---|---|
| FR-02 | Feature-A (1) | Feature-T (3) | The lock-out message stays as generic as the bad-password message | TEST-T-03 (an unknown email gets a `429` body identical to a real one) **Pass** |
| BR-01 | Feature-D (1) | Feature-L (2) | Capacity edits respect 1–256 | TEST-L-02 **Pass** |
| BR-04 | Feature-F, Feature-G (1) | Feature-J, Feature-K, Feature-O (2) | Drafts hidden from others; cancelled shown but closed; filters never return drafts | TEST-K-02, TEST-J-04, TEST-O-02 **Pass** |
| BR-06 | Feature-G, SR-01 (1) | Feature-N (2) | After a cancel, one new active registration is allowed, and never two | TEST-N-02, TEST-N-06 **Pass** |
| BR-13 | Feature-B, Feature-D (1) | Feature-K (2) | Only organizers create drafts | TEST-K-05 **Pass** |
| NFR-02 | Feature-B, SR-02 (1) | Feature-E, H, I (1); Feature-K, O (2); Feature-S (3) | Each new endpoint is added to the permission-matrix test | TEST-B-03 rows E-13 … E-32 (Sprint 2 and 3 STS; each in its feature's API file) **Pass** |
| NFR-07 | SR-02 (1) | Feature-D, Feature-G (1) | Their rejections use the shared error shape | TEST-SR2-03, 04 rows added in Sprints 2 and 3 **Pass** |
| NFR-08 | SR-05 (1) | Feature-C, Feature-F (1); every later screen | Each new screen is added to the three-width check | TEST-SR5-05 (Sprint 2); TEST-SR5-03 (14 screens × 3 widths) and the width checks of TEST-Q-05, R-05, V-07, X-07, Y-04 (Sprint 3) **Pass** |
| NFR-09 | Feature-C (1) | Feature-H (1); every later screen | Each new list or form has loading, empty and error states | the component tests of each new page, for example TEST-S-05 (History) and TEST-Y-03 (no matching events) **Pass** |
| NFR-10 | SR-05 (3) | Feature-Q, R, X (3) | Report, summary and tournament tables are readable by screen readers and keyboard (AC-Q-05, AC-R-05, AC-X-07) | TEST-SR5-02, TEST-Q-05, TEST-R-05, TEST-X-07, TEST-Y-05 **Pass** |
| NFR-11 | SR-03 (1) | Feature-D, F (1); Feature-L, M (2); Feature-P (3) | Every time boundary is tested with a fixed clock | fixed-clock unit and API tests of each feature, for example TEST-P-02, TEST-P-04 (check-in window edges) **Pass** |
| NFR-12 | SR-06 (3) | Feature-J (2), Feature-R (3) | Filtered list and summary meet the 500 ms target | TEST-SR6-01, 02 **Pass** (`evidence/perf-58a6225.txt`: p95 16.1 / 30.3 / 12.2 / 18.6 ms) |
| BR-14 | Feature-B, E, I (1) | Feature-K, L, O (2); Feature-P, Q, R, V, W, X (3) | Every new owner-only endpoint answers 404 to another organizer (TEST-B-03 rows; AC-W-05, AC-X-06) | TEST-Q-04, TEST-R-02, TEST-V-04, TEST-W-05, TEST-X-06 and the TEST-B-03 rows **Pass** |
| BR-17 | Feature-B (1) | Feature-U (2); Feature-V (3) | Store profile and uploads use the session identity only | TEST-V-04 **Pass** |
| BR-16 | Feature-B, F, H, I (1) | Feature-X (3), with the D-32 exception | A player sees only their own opponent's display name; no standings, no other names (TEST-X-05) | TEST-S-04, TEST-X-05 **Pass** |
| NFR-05 | Feature-G (1) | Feature-L, N, O (2); Feature-P (3) | Every write that takes the event lock has a 20-round race test (SDS §4.3a); cancel and re-register at the same time as others still never exceed capacity | TEST-L-03, TEST-N-06, TEST-O-06 (Sprint 2); TEST-P-06, TEST-W-06, 20 rounds each (Sprint 3) **Pass** |

---

## 3. Sprint 1 acceptance criteria catalogue (planned)

The one-line expected outcome below is what the feature contract must make precise (inputs, exact status codes,
response shapes). Each AC gets a test in the Software Test Specification with the same number.

| AC | Feature | Expected outcome (summary) | Traces to |
|---|---|---|---|
| AC-A-01 | A | A seeded user with the right password is signed in; the response and `GET /me` show their id, name and role | FR-01 |
| AC-A-02 | A | Wrong password and unknown email both give 401 with the same message; no session is created | FR-02 |
| AC-A-03 | A | `GET /me` with a valid session returns the user; without one returns 401 | FR-03 |
| AC-A-04 | A | After sign-out, the old cookie gets 401 on every protected endpoint | FR-04, NFR-04 |
| AC-A-05 | A | Stored passwords are scrypt hashes in the `scrypt$N$r$p$salt$hash` format with N = 2^15; no response contains `password` or `passwordHash` | NFR-03 |
| AC-A-06 | A | Cookie is HttpOnly and SameSite=Lax; a session older than 8 hours gets 401 (fixed clock) | NFR-04 |
| AC-B-01 | B | A `userId`, `role` or `organizerId` sent by the client is ignored; records belong to the session user | BR-17 |
| AC-B-02 | B | Every protected endpoint answers 401 without a session, with no private data in the body | NFR-01 |
| AC-B-03 | B | The permission matrix holds for every role/endpoint pair (403 wrong role, 404 not owner), in the order 401 → 403 → 404 | NFR-02 |
| AC-C-01 | C | Navigation shows only the links for the signed-in role | FR-05 |
| AC-C-02 | C | Opening a protected page while signed out goes to sign-in; a wrong-role page shows "Not available" | FR-05 |
| AC-C-03 | C | A visitor who clicks Register signs in and lands back on the same event | FR-26 |
| AC-C-04 | C | The header shows display name and role with Sign out; signed out, it shows Sign in | FR-27 |
| AC-C-05 | C | Lists show loading, empty and error states; forms show field errors and disable submit while saving | NFR-09 |
| AC-C-06 | C | An event description containing `<script>` is shown as plain text | NFR-15 |
| AC-D-01 | D | An organizer's valid event is saved as `PUBLISHED`, owned by that organizer, and appears in the public list | FR-06 |
| AC-D-02 | D | Capacity 0, −1, 1.5 and 257 are rejected; 1 and 256 are accepted | BR-01 |
| AC-D-03 | D | Start less than 60 minutes from now (v2, CH-13), end not after start, or end more than 24 h after start are rejected; start = now + 60 min is accepted | BR-02 |
| AC-D-04 | D | Missing required fields and over-length text are rejected with field details | BR-03 |
| AC-D-05 | D | A participant gets 403 and a visitor 401 when creating an event; nothing is stored | BR-13 |
| AC-E-01 | E | The dashboard lists the organizer's events with status, capacity, active count and seats left | FR-07 |
| AC-E-02 | E | The dashboard never includes another organizer's events | BR-14 |
| AC-F-01 | F | The list shows only upcoming published events, earliest first, with registered/capacity, to visitors too | FR-11 |
| AC-F-02 | F | The detail shows all public fields and the correct action for visitor, participant, registered participant, organizer and owner | FR-12 |
| AC-F-03 | F | An unknown event id answers "not found" | FR-12 |
| AC-F-04 | F | A started event is not in the upcoming list, and its detail shows registration closed | BR-04 |
| AC-F-05 | F | Public list and detail responses contain no participant names or emails | BR-16 |
| AC-G-01 | G | A participant registers for an open event with seats → 201, `REGISTERED`, seats left drop by one | FR-15 |
| AC-G-02 | G | Registering for a full event → 409 full; nothing stored | BR-05, FR-16 |
| AC-G-03 | G | Registering twice for the same event → 409 duplicate; still one record | BR-06, FR-16 |
| AC-G-04 | G | Registering for an event that has started → 409 closed; nothing stored | BR-04, FR-16 |
| AC-G-05 | G | An organizer trying to register → 403; nothing stored | BR-10, FR-16 |
| AC-G-06 | G | 20 simultaneous participants for 1 seat → exactly one 201; 5 simultaneous requests by one participant → at most one record | BR-07, NFR-05 |
| AC-H-01 | H | My Events lists only the signed-in participant's registrations, with event and status | FR-17 |
| AC-H-02 | H | Asking for another participant's registration answers 404 with no data | BR-16 |
| AC-I-01 | I | The owner sees the registrations for their event: display name, time, status, count vs capacity | FR-18 |
| AC-I-02 | I | Another organizer asking for that list gets 404 | BR-14 |
| AC-I-03 | I | A participant asking for any registration list gets 403; no email appears in the owner's list | BR-16 |
| AC-SR1-01 | SR-01 | A saved event and registration are read back through a new connection and after a server restart | NFR-06 |
| AC-SR1-02 | SR-01 | Running the seed twice creates no duplicates; it provides ≥ 2 organizers and ≥ 3 participants | NFR-06 |
| AC-SR2-01 | SR-02 | Every error (400/401/403/404/409/500) uses the shared shape, with no stack trace or SQL | NFR-07 |
| AC-SR2-02 | SR-02 | Wrong types, out-of-range values and unknown fields → 400 with field details | NFR-15 |
| AC-SR2-03 | SR-02 | No GET request changes stored data | NFR-15 |
| AC-SR3-01 | SR-03 | "Upcoming" and "started" are decided by the server clock at exact, −1 min and +1 min boundaries; times leave the API in UTC and show in Bangkok time | NFR-11 |
| AC-SR4-01 | SR-04 | `.env.example` lists every variable; the secret scan finds nothing; `/api/health` is 200 with the database and 503 without | NFR-13 |
| AC-SR5-01 | SR-05 | Every Sprint 1 screen has no horizontal scroll at 390, 768 and 1440 px | NFR-08 |
| AC-SR7-01 | SR-07 | Every Sprint 1 AC has a test in the STS, every Sprint 1 BR has a negative test, and the release results table is complete | NFR-14 |

47 planned acceptance criteria for Sprint 1. Each Sprint 1 BR (BR-01 … BR-07, BR-10, BR-13, BR-14, BR-16, BR-17)
has at least one rejection criterion, so NFR-14's "negative test for every BR" holds for Sprint 1.

---

## 4. Coverage gaps and approved changes

### 4.1 Gaps

| Check | Result |
|---|---|
| Every FR, BR and NFR in SRS v0.10 appears in the matrix (no requirement changes since v0.7) | 79 / 79 — no gaps |
| Every Sprint 2 requirement has at least one planned AC | 15 / 15 (44 ACs in the Sprint 2 contracts) |
| Every Sprint 3 requirement has at least one planned AC | 24 / 24 (58 ACs in the Sprint 3 contracts: 53, plus AC-Y-01 … 05 of Feature-Y, which extends FR-07 and FR-24) |
| Requirements implemented but not yet verified | Sprint 2: none, 15 / 15 **Pass** on the release candidate `2075544` (S2-08, 27 Nov 2026; FR-28 Pass for its Sprint 2 ACs). Sprint 3: none, 24 / 24 **Pass** from their Issues' green commits and rerun on the release candidate `58a6225` (S3-09, 7 Dec 2026) |
| Every Sprint 1 requirement has at least one planned AC | 40 / 40 |
| Every planned AC traces back to a requirement | 47 / 47 |
| Matrix owners agree with the feature inventory | yes. Differences are the later users listed in §2.5 |
| Requirements without a sprint | none |
| Requirements waiting on the TA | none blocked. Q-01 (public list) and Q-02 (TCG context) affect wording only |

These checks are run by a script against the documents, not counted by hand.

### 4.2 Approved changes since the first SRS draft

A review pass on 4 Nov 2026 compared the SRS, the feature inventory and the diagrams line by line. These changes were
made. They were approved in the spec Pull Requests (PR #1 for Sprint 1, PR #76 for Sprints 2 and 3).

| Change | What changed | Why | Affects |
|---|---|---|---|
| CH-01 | BR-04 rewritten: cancelled events stay visible, drafts are owner-only | The old wording hid cancelled events, which contradicted FR-14 and broke the "My Events → open event" link in FR-17 | Feature-F, J, K, O |
| CH-02 | FR-28 added: who and when for every state change (SR-08) | No requirement recorded who cancelled or checked in, but reports and disputes need it (compare the lecture POS "Audit Trail") | Feature-L, N, O, P |
| CH-03 | NFR-15 added: input validation, no state change by GET, text shown as text | Common web attacks (bad input, forged requests, script injection) had no measurable requirement | SR-02, Feature-C |
| CH-04 | NFR-16 added: sign-in throttling (Feature-T, Sprint 3) | Password guessing was not limited | Feature-A, T |
| CH-05 | "Upcoming" defined; FR-12 states the action button and "not found"; FR-13 paging; FR-17 opens the event detail | The words were used but not defined, so they could not be tested | Feature-F, H, J |
| CH-06 | BR-08 deadline cannot be set in the past; BR-09 capacity respects BR-01; BR-12 needs a reason of 5–200 characters; BR-15 lists every frozen field | Boundary cases had no defined answer | Feature-L, M, O |
| CH-07 | BR-16 and D-14: organizers see display names, not emails | Data minimisation; email is not needed for check-in | Feature-I |
| CH-08 | NFR-02 check order 401 → 403 → 404 → 409/422; NFR-04 8 h is absolute; NFR-13 health check | Makes the expected status code unambiguous and prepares Lab 5 | Feature-A, B, SR-02, SR-04 |
| CH-09 | A-06 seed has ≥ 2 organizers and ≥ 3 participants; C-06 supported browsers; Q-08, Q-09 overlap questions resolved; X-08 reference fixed | Ownership tests need two users of each role; scope questions answered before building | SR-01 |
| CH-10 | NFR-03 hashing changed from bcrypt to scrypt (D-15) | Chosen while writing the SDS: reuses reviewed TokTickIT code and avoids a native dependency in Docker | Feature-A, AC-A-05 |
| CH-11 | Store identity and game: FR-29 … FR-31 (FR-30 includes the store's public contact details, D-37), NFR-17, X-01 and X-08 revised, X-14 added (SRS v0.6, 21 Nov 2026). Split by D-24: game in Sprint 2, images in Sprint 3 | Players need to know which card game an event is for, and stores asked to be recognisable in the list | Feature-U, Feature-V (new); Feature-D, J, L (re-verified) |
| CH-12 | Swiss tournaments: FR-32 … FR-37, BR-21 … BR-24, NFR-18, X-05 narrowed, BR-16 exception D-32 (SRS v0.7, 21 Nov 2026), Sprint 3 (D-36) | Stores run tournaments and need pairings, results and a winner; the brief's "organizer management" covers it once check-in exists | Feature-W, Feature-X (new); Feature-P, S (re-verified) |
| CH-13 | BR-02: a new event must start at least 60 minutes after it is created (D-39; Lab 7, Issue #77; released in `v0.1.2`, synced into Sprint 2 by #92) | Registration closes at the start, so an event starting minutes after it is published cannot realistically be found, joined and travelled to | Feature-D, Feature-K, Feature-L |

No requirement was withdrawn and no ID was renumbered. CH-11 is a scope addition, approved in the Sprint 2 contracts PR #76 (S2-00) under the course's approved-scope rule. CH-13
was approved by the TA before any code (D-39).

---

## 5. How this document is maintained

- A Pull Request that adds or changes a requirement, feature, AC or test updates this matrix in the same PR.
- At each sprint release, the "Planned verification" column gains the **actual test file/name and result**
  (each sprint's STS §6). A requirement is "verified" only when its tests ran on the release commit. A **Pass** written
  without a commit was recorded from that sprint's release candidate: Sprint 1 `fc429d9` (`v0.1.0`), Sprint 2 `2075544`
  (`v0.2.0`); every Sprint 1 and 2 test passes again on the `v0.3.0` candidate `4f61f77`.
- When a later sprint's contract is written, its rows gain AC IDs in the same `AC-<feature>-nn` form.
- **Sprint 1 release (8 Nov 2026):** all 40 Sprint 1 rows show their tests and **Pass**, from the runs on `fc429d9`. The file and test names for each ID are in the STS §2, and the commands and counts in the STS §6.

## 6. Change log

| Version | Date | Change | Author |
|---|---|---|---|
| v0.1 | 4 Nov 2026 | First matrix: 64 requirements (40 in Sprint 1), 47 planned Sprint 1 ACs, shared-requirement table, problem trace, gaps and approved changes CH-01 … CH-09 | Team (AI-assisted) |
| v0.2 | 4 Nov 2026 | CH-10: scrypt instead of bcrypt (NFR-03, AC-A-05) | Team (AI-assisted) |
| v0.3 | 7 Nov 2026 | Sprint 1 results: every Sprint 1 row names its tests and their result (I-12, STS §6) | Team (AI-assisted) |
| v0.4 | 7 Nov 2026 | §4.1 coverage checked against SRS v0.5 (64 / 64, same IDs as v0.4); input features v0.3; v0.3 date corrected (7 Nov) | Team (AI-assisted) |
| v0.5 | 21 Nov 2026 | Inputs SRS v0.6 and features v0.4. Sprint 2 and 3 rows carry AC and planned test IDs from the Sprint 2 (v0.3) and Sprint 3 (v0.1) contracts, status **Planned**; FR-29 … FR-31 and NFR-17 rows (CH-11); P-06, P-07; allocation 68 (Sprint 2: 15, Sprint 3: 13); BR-14, BR-17, NFR-05 re-verification rows; §4.1 checks for Sprint 2 and 3; CH-11 | Team (AI-assisted) |
| v0.6 | 21 Nov 2026 | CH-12: FR-32 … FR-37, BR-21 … BR-24, NFR-18 rows with AC and planned test IDs (Sprint 3 contracts v0.2), status **Planned**; P-08; allocation 79 (Sprint 3: 24); BR-16 re-verification with the D-32 exception; CH-12 | Team (AI-assisted) |
| v0.7 | 21 Nov 2026 | FR-30 row gains store contact (AC-U-04, AC-U-05); Sprint 2 has 42 ACs | Team (AI-assisted) |
| v0.8 | 21 Nov 2026 | D-38 theme: NFR-10 re-verified in Sprint 2 by AC-C-08; NFR-08 points at TEST-C-08; Sprint 2 has 44 ACs | Team (AI-assisted) |
| v0.4.1 | 23 Nov 2026 | Lab 7 change CH-13 (Issue #77): BR-02 and AC-D-03 rows describe the 60-minute lead time; TEST-D-03 (v2) and TEST-L7-01 … 04 Planned until the CH-13 run | Team (AI-assisted) |
| v0.4.2 | 24 Nov 2026 | Lab 7 CH-13: BR-02 row Pass (red `f41f52f`, green `72ae022`) | Team (AI-assisted) |
| v0.9 | 25 Nov 2026 | Lab 7 CH-13 rows (v0.4.1, v0.4.2, Sprint 1 line) merged into the Sprint 2 line: BR-02 Pass with red `f41f52f`, green `72ae022`; Sprint 2 rows unchanged | Team (AI-assisted) |
| v0.10 | 26 Nov 2026 | S2-03: FR-13 Pass (TEST-J-01 … 03, 05) and FR-14 TEST-J-04 Pass; TEST-O-02 stays Planned | Team (AI-assisted) |
| v0.11 | 26 Nov 2026 | S2-05: FR-10, FR-14 (TEST-O-02), FR-28 (AC-O-01) and BR-12 Pass | Team (AI-assisted) |
| S2-07 | 26 Nov 2026 | FR-19, FR-20 and BR-11 Pass (TEST-N-01 … 05); FR-28 (AC-N-01), BR-06 (TEST-N-02, N-03) and NFR-05 (TEST-N-06) re-verified | Team (AI-assisted) |
| S2-09 | 26 Nov 2026 | FR-29 and FR-30 Pass (TEST-U-01 … 05; red `9f3b967`, green `19bd097`); FR-06 (TEST-U-01) and FR-13 (TEST-U-02) re-verified | Team (AI-assisted) |
| S2-09 | 26 Nov 2026 | Review 2 of [#113](https://github.com/GGital/My-little-pony/pull/113) (D-41): FR-29 and FR-30 also covered by TEST-U-06 … 08 (green `7af6773`) | Team (AI-assisted) |
| v0.12 | 27 Nov 2026 | S2-08 release records: covers the S2-07 and S2-09 rows above. FR-08, FR-09, FR-28 (Sprint 2 ACs), BR-08, BR-09, BR-15 and NFR-10 (AC-C-08) Pass from their Issues' green commits, rerun on the release candidate `2075544`; JRN-03 added to FR-08, FR-09 and FR-28; all 15 Sprint 2 requirements Pass; NFR-08 names TEST-SR5-05 (renumbered from TEST-SR5-02, which is Sprint 3's axe scan) | Team (AI-assisted) |
| #118 | 27 Nov 2026 | Deliverable 2 check of the Sprint 3 rows: AC-X-07 added to NFR-10 and AC-SR7-02 to NFR-14, so all 53 Sprint 3 ACs are traced; §2.5 BR-14 adds Feature-W and X (AC-W-05, AC-X-06), NFR-10 adds R and X; the duplicated NFR-05 row and two pasted matrix cells removed. No status changes | Team (AI-assisted) |
| S3-01 | 28 Nov 2026 | FR-21, FR-22, BR-18 and BR-19 Pass from S3-01 (red `89e0f29`, green `b908ca1`); NFR-05 Sprint 3 re-verification TEST-P-06 | Team (AI-assisted) |
| #122 | 29 Nov 2026 | NFR-16 Pass: TEST-T-01 … 06 on the v0.3.0 release candidate and live S3-T01 | Team (AI-assisted) |
| #122 | 29 Nov 2026 | §4.2 gains the CH-13 row; approval wording brought up to date; §5 says which release candidate a Pass without a commit comes from; FR-02 re-verified by Feature-T | Team (AI-assisted) |
| #122 | 29 Nov 2026 | Inputs line and the coverage check name SRS v0.9 and features v0.7 | Team (AI-assisted) |
| S3-02 | 3 Dec 2026 | FR-23 Pass from S3-02 (red `e44e45a`, green `5000cbc`); BR-20 Pass for Feature-Q (TEST-Q-01 … 03), still Planned for R and S | Team (AI-assisted) |
| S3-03 | 4 Dec 2026 | FR-24 Pass from S3-03 (red `15b2d0b`, green `5b123bc`); BR-20 Pass for Feature-R (TEST-R-01), still Planned for S | Team (AI-assisted) |
| S3-10 | 4 Dec 2026 | FR-32, FR-33, FR-37, BR-21, BR-22 and NFR-18 Pass from S3-10 (red `a9eac53`, green `fc8146b`) | Team (AI-assisted) |
| S3-04 | 5 Dec 2026 | FR-25 and BR-20 (Feature-S) Pass from S3-04 (red `dd2d772`, green `b2c14a1`) | Team (AI-assisted) |
| S3-06 | 5 Dec 2026 | FR-30 logo and FR-31 Pass from S3-06 (TEST-V-01 … 05, 07; red `b03009c`, green `4a98485`); NFR-17 Pass for the server rules (TEST-V-01, TEST-V-03); TEST-V-06 Pass on the deployed service (manual, `V-06-64a63a3.txt`) | Team (AI-assisted) |
| S3-08 | 6 Dec 2026 | NFR-12 Pass from S3-08 (red `9e78e87`, green `5e9e26f`) | Team (AI-assisted) |
| S3-11 | 7 Dec 2026 | FR-34, FR-35, FR-36, BR-23, BR-24 and the AC-X-07 part of NFR-10 Pass from S3-11 (red `5238671`, green `432c98d`) | Team (AI-assisted) |
| v0.13 | 7 Dec 2026 | S3-09 release records: covers the #118, S3-01, #122, S3-02, S3-03, S3-10, S3-04, S3-06, S3-08 and S3-11 rows above. FR-28 (AC-P-01, AC-P-03, JRN-05), NFR-10 (TEST-Q-05, R-05, Y-05) and NFR-14 (TEST-SR7-02) Pass; Feature-Y added to FR-07 and FR-24; §2.5 gains the result of each re-check; §4: all 24 Sprint 3 requirements Pass, rerun on the release candidate `58a6225`, so all 79 requirements Pass | Team (AI-assisted) |
