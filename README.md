# TCG Event Hub — Event Registration and Attendance System

CPE 334 group project (Theme 3: Event Registration and Attendance System), Semester 1/2026.

A full-stack application where trading-card-game (TCG) stores and organizers publish events with limited seats,
players find and register for them, and organizers record attendance.

Engineering documents live in [`docs/`](docs/): start with the [SRS](docs/srs.md), the
[feature inventory](docs/features.md), the [System-Level SDS](docs/system-sds.md) and the
[traceability matrix](docs/traceability.md). Each sprint has a package with its feature contracts, STS and plan:
[Sprint 1](docs/sprints/sprint-1/README.md), [Sprint 2](docs/sprints/sprint-2/README.md),
[Sprint 3](docs/sprints/sprint-3/README.md). Who did what is in the [contribution table](docs/contributions.md);
AI assistance is in the [AI-use declaration](docs/ai-use.md). Rules for every contributor and coding agent are in
[`AGENTS.md`](AGENTS.md).

## Prerequisites

- Node.js 22 or later, npm 10 or later
- PostgreSQL 16, with **two** databases: one for development and one for tests

## Server setup

```bash
cd server
npm install
npm run db:generate
cp .env.example .env
```

`npm run db:generate` builds the Prisma client. npm 11 blocks Prisma's install script, so without it the seed
fails with `@prisma/client did not initialize yet`.

Edit `server/.env` with your own values (it is git-ignored). `DATABASE_URL_TEST` must point at a separate test
database: the tests empty every table in it.

Apply the migrations and load the demo data:

```bash
npm run db:deploy
npm run db:seed
```

The seed is safe to run again (it creates nothing the second time). It adds the accounts and events listed in
[Sprint 1 contracts §0.3](docs/sprints/sprint-1/feature-contracts.md). Every demo account uses the password you put
in `SEED_PASSWORD`:

| Role | Emails |
|---|---|
| Organizer | `quantum@organizer.example`, `dragon@organizer.example` |
| Participant | `mint@player.example`, `ploy@player.example`, `boss@player.example`, `nok@player.example` |

Sprints 2 and 3 add events to the same seed (EV-7 … EV-11, including EV-10, an ended event with check-ins, and EV-11
"Swiss Demo Cup", a tournament ready to start); see [Sprint 3 contracts §0.3](docs/sprints/sprint-3/feature-contracts.md).

Store logos and event banners (Feature-V) are saved on the local disk by default (`MEDIA_DRIVER="local"`, served
from `MEDIA_BASE_URL`); the deployed service uses a private Cloud Storage bucket (`MEDIA_DRIVER="gcs"`,
`MEDIA_BUCKET`). Both are described in `server/.env.example`.

## Run the API

```bash
npm run dev
```

The API listens on `http://localhost:3000` (set `PORT` to change it). Check it with
`curl http://localhost:3000/api/health`, which answers `{"status":"ok"}`, or `503 {"status":"unavailable"}` when
the database is down.

The server checks `server/.env` when it starts and stops with a one-line message naming any missing or malformed
variable. Every variable is described in `server/.env.example` and in the
[SDS §9.1](docs/system-sds.md). `DATABASE_URL` and `APP_ORIGIN` are required; the others have defaults.

## Run the app (API + client)

In one terminal, `cd server && npm run dev`. In a second one:

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite dev server forwards `/api` to the API on port 3000, so the session cookie
is same-origin. **Sign in** with a demo account above and the `SEED_PASSWORD` you chose. The session lasts 8 hours
from sign-in; **Sign out** in the header menu ends it on the server.

## Tests

Prepare the test database (applies migrations only, never deletes data), then run the suite:

```bash
npm run db:migrate:test
npm test
```

To rebuild the test database from scratch, run `npm run db:reset:test` (this **deletes all data in the test
database**). Both commands refuse to run when `DATABASE_URL_TEST` is missing or equal to `DATABASE_URL`.

Type check: `npm run typecheck`.

Client tests and build: `cd client && npm test && npm run build`.

## End-to-end tests (Playwright)

From the repository root, once:

```bash
npm install
npx playwright install chromium
```

Then run the suite (`server/.env` must be set up as above, and the server suite must not be running at the same
time, because both use the test database):

```bash
npm run e2e
```

It starts its own API on port 3100 and client on port 5174 against the **test** database, loads a fresh demo seed
before each file, and signs in with your `SEED_PASSWORD`. It covers the journeys of all three sprints (JRN-01 …
JRN-08), the end-to-end halves of the feature tests, the axe scans and the three-width checks. A plain run writes no
files into `docs/`; the evidence specs write screenshots only when their variable is set (`EVIDENCE=1`, `S2_SIDE`,
`S3_SIDE`, `L7_SIDE`; see [`AGENTS.md`](AGENTS.md) §5). Open the report of the last run with
`npx playwright show-report`.

## Run with Docker

The same image that is deployed runs locally with PostgreSQL 16 (`docker-compose.yml`): a one-off `migrate` service
applies the migrations and the seed, then `app` serves the API and the built client on port 8080.

```bash
GIT_SHA=$(git rev-parse HEAD) docker compose up --build
```

Open `http://localhost:8080`; the footer and `GET /api/version` show the commit. `SEED_PASSWORD` comes from
`server/.env`. The data lives in the `tcg_db` volume, so it survives `docker compose restart` and `down`/`up`
(remove the volume with `docker compose down -v` to start again).

## Deployment (Google Cloud)

Nobody deploys by hand. A merge into `main` runs **Deploy demo** (`.github/workflows/deploy.yml`): the test job,
then a keyless sign-in, `docker build` with the commit as `GIT_SHA`, the migration job, Cloud Run with 100% of the
traffic, and `deploy/smoke_test.py`, which checks health, readiness, the page, the events list and that
`/api/version` equals the released commit. Rollback is the same workflow run by hand with an earlier image's SHA.
The GCP resources, environment variables, release procedure and persistence check are in
[`docs/labs/lab05/deployment.md`](docs/labs/lab05/deployment.md); `deploy/deploy.sh` creates the resources once.

## Performance run (SR-06)

```bash
npm --prefix server run seed:perf
node scripts/perf.mjs events report summary
```

The seed fills a **separate** perf database (`DATABASE_URL_PERF`, which must name a perf database or schema) with
500 events and 5,000 registrations; the runner builds the server, loads E-04, E-20 and E-21 with autocannon, checks
p95 < 500 ms and records the query plans in `docs/sprints/sprint-3/evidence/perf-<commit>.txt`.

## Release checks

```bash
npm run sts:check -- sprint-1
npm run sts:check -- sprint-2
npm run sts:check -- sprint-3
```

checks that every acceptance criterion of that sprint has a test with a recorded result in its STS
([Sprint 1](docs/sprints/sprint-1/sts.md), [Sprint 2](docs/sprints/sprint-2/sts.md),
[Sprint 3](docs/sprints/sprint-3/sts.md)), and that every business rule has a rejection test.

```bash
npm run secret:scan
```

searches every commit and the evidence files for your local secret values and common key shapes, printing only
where something was found, never the value. The release results are in each STS §6; the final `v1.0.0` results
are in [Sprint 3 STS §6](docs/sprints/sprint-3/sts.md).
