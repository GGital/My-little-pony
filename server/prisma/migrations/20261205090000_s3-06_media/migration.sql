-- Sprint 3, S3-06 Feature-V store logo and event banner (Sprint 3 contracts §6 Data, SDS §4.1).
-- The contract named this folder 0006_media; AGENTS.md §4 gives every new folder a timestamp prefix.

-- The storage key of the re-encoded logo (`logos/<uuid>.webp`) and banner (`banners/<uuid>.webp`), null = none.
-- The key is stored, never a URL: the base URL belongs to the environment (MEDIA_BASE_URL), so a bucket can move.
ALTER TABLE "User" ADD COLUMN "logoKey" VARCHAR(80);
ALTER TABLE "Event" ADD COLUMN "bannerKey" VARCHAR(80);
