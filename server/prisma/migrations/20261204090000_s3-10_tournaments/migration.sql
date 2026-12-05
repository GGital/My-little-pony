-- Sprint 3, S3-10 Feature-W Swiss pairings (Sprint 3 contracts §7 Data, SDS §4.1 and §4.3; CH-12).
-- The contract named this folder 0007_tournaments; AGENTS.md §4 gives every new folder a timestamp prefix.

CREATE TYPE "TournamentStatus" AS ENUM ('NOT_STARTED', 'RUNNING', 'FINISHED');

-- The Event tournament fields. tournamentStatus is set only on TOURNAMENT events; rounds at the start, finishedAt at the finish.
ALTER TABLE "Event" ADD COLUMN "tournamentStatus" "TournamentStatus",
                    ADD COLUMN "tournamentRounds" INTEGER,
                    ADD COLUMN "tournamentFinishedAt" TIMESTAMPTZ(3);

-- Tournaments created before this migration have not started.
UPDATE "Event" SET "tournamentStatus" = 'NOT_STARTED' WHERE "type" = 'TOURNAMENT';

-- CH-12: tournamentStatus is null if and only if the type is not TOURNAMENT; the rounds, when set, are 1 … 128.
ALTER TABLE "Event" ADD CONSTRAINT event_tournament_status CHECK (("type" = 'TOURNAMENT') = ("tournamentStatus" IS NOT NULL));
ALTER TABLE "Event" ADD CONSTRAINT event_tournament_rounds CHECK ("tournamentRounds" IS NULL OR "tournamentRounds" BETWEEN 1 AND 128);

-- Every writer of an Event (E-06, E-13, the seed, tests) gets the status that goes with the type without knowing about it:
-- a TOURNAMENT starts NOT_STARTED, anything else has none. A tournament that has started cannot change type (E-13 refuses
-- edits once an event has started), so this never resets a running one.
CREATE FUNCTION event_tournament_status_sync() RETURNS trigger AS $$
BEGIN
  IF NEW."type" = 'TOURNAMENT' THEN
    NEW."tournamentStatus" := COALESCE(NEW."tournamentStatus", 'NOT_STARTED');
  ELSE
    NEW."tournamentStatus" := NULL;
    NEW."tournamentRounds" := NULL;
    NEW."tournamentFinishedAt" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER event_tournament_status_sync BEFORE INSERT OR UPDATE OF "type" ON "Event"
  FOR EACH ROW EXECUTE FUNCTION event_tournament_status_sync();

-- One entry per CHECKED_IN registration when round 1 is paired (BR-21, D-31). A drop sets both fields (FR-37).
CREATE TABLE "TournamentEntry" (
  "id" SERIAL PRIMARY KEY,
  "eventId" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "registrationId" INTEGER NOT NULL UNIQUE REFERENCES "Registration"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "droppedAt" TIMESTAMPTZ(3),
  "droppedAfterRound" INTEGER,
  CONSTRAINT entry_drop_fields CHECK (("droppedAt" IS NULL) = ("droppedAfterRound" IS NULL))
);
CREATE INDEX "TournamentEntry_eventId_idx" ON "TournamentEntry"("eventId");

-- One round of pairings; the seed makes the pairing reproducible (D-35).
CREATE TABLE "TournamentRound" (
  "id" SERIAL PRIMARY KEY,
  "eventId" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "number" INTEGER NOT NULL,
  "seed" INTEGER NOT NULL,
  "pairedAt" TIMESTAMPTZ(3) NOT NULL,
  "pairedById" INTEGER NOT NULL REFERENCES "User"("id") ON UPDATE CASCADE,
  CONSTRAINT round_number_positive CHECK ("number" >= 1)
);
CREATE UNIQUE INDEX "TournamentRound_eventId_number_key" ON "TournamentRound"("eventId", "number");

-- A table of a round. entryBId null is a bye, stored as a 2–0–0 win for A when paired (BR-22).
CREATE TABLE "Match" (
  "id" SERIAL PRIMARY KEY,
  "roundId" INTEGER NOT NULL REFERENCES "TournamentRound"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "table" INTEGER NOT NULL,
  "entryAId" INTEGER NOT NULL REFERENCES "TournamentEntry"("id") ON UPDATE CASCADE,
  "entryBId" INTEGER REFERENCES "TournamentEntry"("id") ON UPDATE CASCADE,
  "aWins" SMALLINT,
  "bWins" SMALLINT,
  "draws" SMALLINT,
  "reportedAt" TIMESTAMPTZ(3),
  "reportedById" INTEGER REFERENCES "User"("id") ON UPDATE CASCADE,
  CONSTRAINT match_table_positive CHECK ("table" >= 1),
  CONSTRAINT match_not_against_self CHECK ("entryBId" IS NULL OR "entryBId" <> "entryAId"),
  -- BR-23: each count 0–3 and the three together 1–5, or none reported yet.
  CONSTRAINT match_result_range CHECK (
    ("aWins" IS NULL AND "bWins" IS NULL AND "draws" IS NULL)
    OR ("aWins" BETWEEN 0 AND 3 AND "bWins" BETWEEN 0 AND 3 AND "draws" BETWEEN 0 AND 3 AND "aWins" + "bWins" + "draws" BETWEEN 1 AND 5)),
  -- A bye is always a 2–0 win.
  CONSTRAINT match_bye_result CHECK ("entryBId" IS NOT NULL OR ("aWins" = 2 AND "bWins" = 0 AND "draws" = 0))
);
-- An entry plays at most one table per round (as A or as B).
CREATE UNIQUE INDEX "Match_roundId_table_key" ON "Match"("roundId", "table");
CREATE UNIQUE INDEX "Match_roundId_entryAId_key" ON "Match"("roundId", "entryAId");
CREATE UNIQUE INDEX "Match_roundId_entryBId_key" ON "Match"("roundId", "entryBId");
CREATE INDEX "Match_entryAId_idx" ON "Match"("entryAId");
CREATE INDEX "Match_entryBId_idx" ON "Match"("entryBId");
