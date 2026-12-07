# Complete Feature Inventory

Project: **TCG Event Hub** — Event Registration and Attendance System
Document version: v0.8 — Sprint 3 release `v1.0.0` (S3-09); v0.7 approved in PR #76 (CH-11 incl. store contact, CH-12, D-38 theme); v0.2 approved in PR #1 (4 Nov 2026)
Source of requirements: [`docs/srs.md`](srs.md) v0.10 (no requirement changes since v0.7) · Next document: `docs/traceability.md`

This is step 2 of the course design process. The whole product is split into **features**: pieces small enough to
specify, build, test and review on their own, yet large enough to give a user something they can see. Each feature
has a stable ID (`Feature-A` … `Feature-Y`) that never changes meaning. A withdrawn feature keeps its ID and is
marked *Withdrawn*.

Some requirements belong to **no single screen**, such as the database, the error format, or deployment. They are
listed as **system responsibilities** (`SR-01` … `SR-08`). Each one names the sprint that **establishes** it and the
sprints that **re-verify** it.

How the pieces connect:

```
  SRS requirement (FR / BR / NFR)  ──►  Feature or SR  ──►  Sprint  ──►  Feature contract: AC + tests (Sprint docs)
        "what must be true"            "which piece"        "when"          "how we prove it"
```

---

## 1. Features

| ID | Feature | Feature scope | Sprint |
|---|---|---|---|
| **Feature-A** | User Authentication and Session | Sign-in with email and password for seeded accounts, one generic error for bad credentials, password hashing, server-side session cookie with 8-hour expiry, current-user retrieval, and sign-out that invalidates the session. | 1 |
| **Feature-B** | Role and Ownership Access Control | Backend enforcement of the two roles (Participant, Organizer) and of record ownership: role guards (403), ownership checks that hide other users' records (404), and identity taken only from the session, never from the client. | 1 |
| **Feature-C** | Application Shell and Role Navigation | Header with account menu (display name, role badge, sign-out), navigation per role, protected routes, sign-in-then-return to the original page, "Not available" and "Not found" pages, and the shared loading, empty, error and form-validation states in the product theme (Arcane Ink in Sprint 1; Deep Lagoon with Inter and Manrope from Sprint 2, D-38). | 1 (theme revised in 2) |
| **Feature-D** | Event Creation and Publication | Organizer form to create and publish an event (title, type, format, venue, address, city, start/end, capacity, fee label, structure note, contact, description), server validation of every field, and recording of the organizer as owner. | 1 |
| **Feature-E** | Organizer Event Dashboard | The organizer's list of their own events with status, capacity, active registrations and seats remaining, and links to each event's registrations. | 1 |
| **Feature-F** | Event Discovery List and Detail | Public list of upcoming published events as cards (date badge, time, title, type · format, venue, fee chip, seats chip) ordered by start time, and the detail page with all public fields and a server-decided action button state; unknown or hidden events answer "not found". | 1 |
| **Feature-G** | Event Registration | A participant registers for a published, upcoming event, with the capacity rule, one active registration per participant per event, and a single winner for the last seat under simultaneous requests; rejections give a specific reason and store nothing. | 1 |
| **Feature-H** | My Events (Participant Registrations) | The participant's own registrations with event, date/time, venue and status, and no access to anyone else's. | 1 |
| **Feature-I** | Event Registration List | The owning organizer's list of registrations for one event (participant display name — never email — registration time, status, count vs capacity); other organizers and all participants are refused. | 1 |
| **Feature-J** | Event Search and Filters | Text search (title, venue, city) and filters for event type, format, date range and "seats available only"; paging 20 results at a time; past and cancelled events shown only when explicitly requested and never registrable. | 2 |
| **Feature-K** | Draft Events | Saving an event as a draft that only its owner can see, and publishing it later. | 2 |
| **Feature-L** | Event Editing and Capacity Change | The owner edits event details; capacity may rise at any time before start and fall only to the current active count; start time, capacity and deadline are frozen once the event starts. | 2 |
| **Feature-M** | Registration Deadline | A per-event registration deadline (default = start time, never later), enforced for registration and participant cancellation. | 2 |
| **Feature-N** | Registration Cancellation and Re-registration | A participant cancels their own active registration before the deadline, freeing the seat, and may register again later as a new record. | 2 |
| **Feature-O** | Event Cancellation | The owner cancels an upcoming event with a reason; all active registrations become `EVENT_CANCELLED` and the event stops accepting registrations, permanently. | 2 |
| **Feature-P** | Check-in and Undo | The owner checks in registered participants during the check-in window (60 min before start to end), records who and when, and can undo a mistaken check-in in the same window. | 3 |
| **Feature-Q** | Event Attendance Report | Per-event report: capacity, registrations, cancellations, checked-in, no-shows and attendance rate, with "—" when no rate can be calculated. | 3 |
| **Feature-R** | Organizer Attendance Summary | Summary across the organizer's events in a chosen date range: number of events, registrations, check-ins, average fill rate and attendance rate, within the performance target. | 3 |
| **Feature-S** | Participant Event History | The participant's past events with final status: attended, no-show, cancelled or event cancelled. | 3 |
| **Feature-T** | Sign-in Throttling | Temporary lock-out (429 for 10 minutes) after 5 failed sign-ins for one email within 10 minutes, with a generic message that reveals nothing about the account. | 3 |
| **Feature-U** | Game per Event and Store Profile *(CH-11)* | The game of each event (fixed list, shown by name only), the organizer's store profile with the games the store runs and its public contact details (phone, email, website, LINE), shown on every event of the store, and a filter by game in event search. | 2 |
| **Feature-V** | Store Logo and Event Banner *(CH-11)* | Upload, replace and remove a store logo and a per-event banner (PNG, JPEG or WebP, re-encoded on the server, stored in a GCS bucket), with initials and a playmat pattern as fallbacks. | 3 |
| **Feature-W** | Swiss Pairings and Rounds *(CH-12)* | Start the tournament of a `TOURNAMENT` event from its checked-in players, choose the number of rounds, pair round 1 from a stored random seed and each later round by the Swiss method with no rematches and at most one bye per player, and drop players between rounds. | 3 |
| **Feature-X** | Match Results, Standings and Winner *(CH-12)* | Record and correct match results for the current round, standings with OMW% / GW% / OGW% tiebreakers, finishing the tournament with the winner and final placings, and each player's own view of their table, opponent, record and placing. | 3 |
| **Feature-Y** | Organizer Dashboard Filters and a Readable Summary *(team enhancement, S3-12)* | On the organizer Dashboard: search, filters (status and phase, game, event type, Bangkok date range with presets), sort, a result count, active-filter chips and Clear all, kept in the URL; E-07 items carry their `phase` on the server clock. The Summary page shows its figures as tiles. Extends Feature-E (FR-07) and Feature-R (FR-24); no new requirement. | 3 |

## 2. System responsibilities (cross-cutting)

| ID | Responsibility | Scope | Established | Re-verified |
|---|---|---|---|---|
| **SR-01** | Persistence, Migrations and Seed Data | PostgreSQL schema created only by versioned migrations; database constraints that back the rules (unique active registration, capacity check); idempotent seed with demo organizers, participants and events; data survives restart. | 1 | 2, 3, Lab 5 |
| **SR-02** | API Conventions, Input Validation and Safe Errors | Schema validation of every request (types, ranges, unknown fields), one JSON error shape `{ error: { code, message, details? } }` with field details, a fixed check order (401 → 403 → 404 → 409/422), state changes only through POST/PATCH/DELETE, and no stack traces or other users' data in any response. | 1 | 2, 3 |
| **SR-03** | Time Handling | UTC storage, Asia/Bangkok display, and every "upcoming", deadline and check-in decision made with the server clock; clock injectable in tests. | 1 | 2, 3 |
| **SR-04** | Configuration, Secrets and Deployability | Environment-variable configuration with `.env.example`, no secrets in Git or client code, a `/api/health` check that tests the database, design suitable for Docker and GCP; actual container, CI/CD and deployment in Lab 5. | 1 (design) | Lab 5 |
| **SR-05** | Responsive Layout and Accessibility | 390 / 768 / 1440 px without horizontal scroll for each sprint's screens; keyboard use, visible labels, 4.5:1 contrast and a zero-serious-issue accessibility scan for the whole product. | 1 (layout) | 3 (full) |
| **SR-06** | Performance | Event list and organizer report under 500 ms (95th percentile) with 500 events and 5,000 registrations seeded. | 3 | — |
| **SR-07** | Verification and Traceability | Every acceptance criterion linked to an automated test or a justified manual check; every BR has a negative test; traceability reviewed at each release. | 1 | 2, 3 |
| **SR-08** | Record Keeping | Who and when for every state change of an event or registration (created, cancelled with reason, capacity or deadline changed, checked in, undone), stored on the records themselves, never deleted, and shown to the owning organizer. | 2 | 3 |

## 3. Requirements and dependencies per feature

"Depends on" means the other feature or responsibility must exist first.

| ID | Functional requirements | Business rules | Non-functional | Depends on |
|---|---|---|---|---|
| Feature-A | FR-01, FR-02, FR-03, FR-04 | — | NFR-01, NFR-03, NFR-04 | SR-01, SR-02 |
| Feature-B | — | BR-10 (role part), BR-13, BR-14, BR-16, BR-17 | NFR-01, NFR-02 | Feature-A |
| Feature-C | FR-05, FR-26, FR-27 | — | NFR-08, NFR-09, NFR-15 (text shown as text) | Feature-A, Feature-B |
| Feature-D | FR-06 | BR-01, BR-02, BR-03, BR-13 | NFR-07, NFR-11 | Feature-B, SR-01, SR-03 |
| Feature-E | FR-07 | BR-14 | NFR-02 | Feature-D |
| Feature-F | FR-11, FR-12 | BR-04, BR-16 (public sees counts only) | NFR-08, NFR-11 | SR-01, SR-03 |
| Feature-G | FR-15, FR-16 | BR-04, BR-05, BR-06, BR-07, BR-10 | NFR-05, NFR-07 | Feature-B, Feature-F, SR-01 |
| Feature-H | FR-17 | BR-16 | NFR-02, NFR-09 | Feature-G |
| Feature-I | FR-18 | BR-14, BR-16 (display names only) | NFR-02 | Feature-E, Feature-G |
| Feature-J | FR-13, FR-14 | BR-04 | NFR-12 | Feature-F |
| Feature-K | FR-08 | BR-04, BR-13 | NFR-02 | Feature-D |
| Feature-L | FR-09, FR-28 (capacity/deadline changes) | BR-01, BR-09, BR-15 | NFR-11 | Feature-D, Feature-G, SR-08 |
| Feature-M | FR-09 (deadline field) | BR-08 | NFR-11 | Feature-L, Feature-G |
| Feature-N | FR-19, FR-20, FR-28 (cancellation) | BR-06, BR-11 | NFR-05 | Feature-G, Feature-M, SR-08 |
| Feature-O | FR-10, FR-28 (cancellation reason) | BR-04 (cancelled stays visible), BR-12 | NFR-02 | Feature-D, Feature-G, SR-08 |
| Feature-P | FR-21, FR-22, FR-28 (check-in, undo) | BR-18, BR-19 | NFR-11 | Feature-I, SR-08 |
| Feature-Q | FR-23 | BR-20 | NFR-10 | Feature-P |
| Feature-R | FR-24 | BR-20 | NFR-12 | Feature-Q |
| Feature-S | FR-25 | BR-20 | NFR-02 | Feature-H, Feature-P |
| Feature-T | FR-02 (generic message kept) | — | NFR-16 | Feature-A, SR-03 |
| Feature-U | FR-29, FR-30 (games, contact) | BR-14, BR-17 | NFR-02, NFR-15 | Feature-D, Feature-J, Feature-L, SR-01 |
| Feature-V | FR-30 (logo), FR-31 | BR-14, BR-17 | NFR-17, NFR-13 | Feature-U, SR-04 |
| Feature-W | FR-32, FR-33, FR-37 | BR-21, BR-22, BR-14 | NFR-18, NFR-05 | Feature-P, SR-08 |
| Feature-X | FR-34, FR-35, FR-36 | BR-23, BR-24, BR-16 (D-32 exception) | NFR-02 | Feature-W, Feature-S |
| Feature-Y | FR-07, FR-24 (extends them) | BR-14 | NFR-08, NFR-10, NFR-11 | Feature-E, Feature-R |
| SR-01 | — | BR-05, BR-06 (database constraints) | NFR-06 | — |
| SR-02 | FR-16 (error reasons) | — | NFR-02 (check order), NFR-07, NFR-15 | — |
| SR-03 | — | BR-02, BR-08, BR-18 (time boundaries) | NFR-11 | — |
| SR-04 | — | — | NFR-13, NFR-17 (bucket and deploy settings, Sprint 3) | SR-01 |
| SR-05 | — | — | NFR-08, NFR-10 | Feature-C |
| SR-06 | — | — | NFR-12 | Feature-J, Feature-R |
| SR-07 | — | — | NFR-14 | — |
| SR-08 | FR-28 | X-11 (records never deleted) | — | SR-01 |

## 4. Coverage check

Every SRS requirement must belong to at least one feature or responsibility. Checked against SRS v0.7 (a script compares every ID in the SRS with section 3):

| Group | IDs in the SRS | Covered | Not covered |
|---|---|---|---|
| Functional requirements | FR-01 … FR-37 | 37 / 37 | none |
| Business rules | BR-01 … BR-24 | 24 / 24 | none |
| Non-functional requirements | NFR-01 … NFR-18 | 18 / 18 | none |

Requirements shared by several features, such as BR-04, BR-16 and NFR-02, are **established** by the first feature
listed in the sprint plan and **re-tested** by each later feature that relies on them. The traceability matrix
(`docs/traceability.md`) gives each one a single "established in" sprint.

## 5. Sprint 1 feature bundle (preview of step 5)

Sprint 1 must deliver a thin, complete slice: sign in, publish, find, register, and see the result, with real
permissions. That slice needs **Feature-A to Feature-I** plus **SR-01, SR-02 and SR-03**, with SR-04, SR-05 and
SR-07 established at their Sprint 1 level.

![Sprint 1 feature dependency graph](diagrams/dep-sprint1.png)

Source: [`diagrams/dep-sprint1.html`](diagrams/dep-sprint1.html). Every arrow points to the feature that must exist
first. *Access control* (Feature-B) is needed by three features, so it is built straight after authentication.
*Event discovery* (Feature-F) needs no other feature, so it can be built in parallel. SR-01 (database) sits under
everything and is not drawn.

A suggested build order for the two of us. Each row becomes one or more GitHub Issues, each on its own branch from
`sprint-1-staging`:

| Order | Student 1 | Student 2 | Why this order |
|---|---|---|---|
| 1 | SR-01 schema, migrations, seed · SR-02 error format | SR-03 clock helper · client project and Feature-C shell skeleton | Everything else needs the database and the error format |
| 2 | Feature-A sign-in, session, sign-out | Feature-F event list and detail (read-only, seeded events) | Feature-F needs no login, so both can work at once |
| 3 | Feature-B role and ownership guards | Feature-D create and publish | Feature-D needs Feature-B's organizer guard |
| 4 | Feature-G registration (rules + concurrency) | Feature-E organizer dashboard | Feature-G is the riskiest rule work, so it gets the most time |
| 5 | Feature-H My Events | Feature-I registration list | Both read what Feature-G writes |
| 6 | Integration on staging, E2E journeys, evidence | Integration on staging, E2E journeys, evidence | Step 10 of the process |

Both students review each other's Pull Requests, so each student reads and approves the other half of the system.

---

## 6. Change log

| Version | Date | Change | Author |
|---|---|---|---|
| v0.1 | 4 Nov 2026 | First complete inventory: Feature-A … Feature-S, SR-01 … SR-07, coverage check, Sprint 1 bundle and dependency graph | Team (AI-assisted) |
| v0.2 | 4 Nov 2026 | Follows SRS v0.4: added Feature-T (NFR-16) and SR-08 (FR-28); SR-02 now owns NFR-15 and the check order; FR-28 linked to Feature-L, N, O, P; scope wording for F, I, J | Team (AI-assisted) |
| v0.3 | 7 Nov 2026 | Source and §4 coverage check point at SRS v0.5 (D-15 changed NFR-03 wording only; all 64 IDs still covered) | Team (AI-assisted) |
| v0.4 | 21 Nov 2026 | CH-11: Feature-U (Sprint 2) and Feature-V (Sprint 3) added with their requirements and dependencies; SR-04 also carries NFR-17's bucket settings; §4 coverage against SRS v0.6 (31 FR, 20 BR, 17 NFR = 68 IDs) | Team (AI-assisted) |
| v0.5 | 21 Nov 2026 | CH-12: Feature-W (Swiss pairings and rounds) and Feature-X (results, standings, winner), Sprint 3; coverage against SRS v0.7 (37 FR, 24 BR, 18 NFR = 79 IDs) | Team (AI-assisted) |
| v0.6 | 21 Nov 2026 | Feature-U scope gains the store's public contact details (FR-30, D-37) | Team (AI-assisted) |
| v0.7 | 21 Nov 2026 | Feature-C: theme revised in Sprint 2 (D-38, Deep Lagoon, Inter, Manrope) | Team (AI-assisted) |
| #122 | 29 Nov 2026 | Header: v0.7 was approved in PR #76 (it still said "draft for team review") | Team (AI-assisted) |
| #122 | 29 Nov 2026 | Source line names SRS v0.9 | Team (AI-assisted) |
| v0.8 | 7 Dec 2026 | S3-09 release records: covers the two #122 rows above. Feature-Y (S3-12, organizer Dashboard filters and Summary tiles) added to §1 and §3: built in Sprint 3 as a team enhancement that extends Feature-E (FR-07) and Feature-R (FR-24); it was in the Sprint 3 contracts (§8a) but missing here | Team (AI-assisted) |
