#!/usr/bin/env bash
# Offline regression checks: every gcloud and openssl call is a local stub.
# ==============================================================================
# WHAT THIS TEST DOES (no real GCP calls, no cost)
#   Puts fake `gcloud` / `openssl` first on PATH and runs deploy/deploy.sh in
#   these scenarios, asserting on the recorded commands:
#     first_run : nothing exists      -> everything is created
#     rerun     : everything exists   -> nothing replaced (credentials kept)
#     partial   : DB secret missing   -> DB user password reset + secret created
#     job-fail  : migration fails     -> script exits 1, service NOT deployed
#   S3-06 (Feature-V, store logos and event banners): every scenario also checks the media bucket: Storage API on,
#   bucket created once (uniform access, in the region), public read for objects, the runtime account objectAdmin on
#   THAT bucket only (never project-wide), and MEDIA_DRIVER / MEDIA_BUCKET / MEDIA_BASE_URL on the service.
#   Adapted for TCG Event Hub (#33): one seed secret instead of admin/demo, APP_ORIGIN with both service URLs.
#   It also checks: `--edition=enterprise`, no project-wide secretAccessor role, SEED_PASSWORD given to the
#   migration job only, APP_ORIGIN = deterministic URL then both URLs, an unknown argument is refused,
#   DB password == password inside DATABASE_URL, and that no password/secret
#   value leaks into the output. Finally DRY_RUN=1 must make zero gcloud calls.
#
# HOW TO RUN (repo root, needs bash):  bash deploy/tests/test_deploy_stub.sh
#   Prints `PASS: <scenario>` per scenario; any `FAIL ...` exits non-zero.
#   CI runs it too (.github/workflows/ci-docker.yml).
#
# If you rename resources in deploy/deploy.sh (secrets tcg-event-hub-database-url / -seed-password, DB user
# tcg_event_hub), update the matching strings below.
# ==============================================================================
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_SCRIPT="${SCRIPT_DIR}/../deploy.sh"
export TEST_STATE_DIR
TEST_STATE_DIR="$(mktemp -d)"
trap 'rm -rf "$TEST_STATE_DIR"' EXIT
mkdir -p "$TEST_STATE_DIR/bin"

# --- Fake `openssl` (deterministic "random" values) ---------------------------
cat > "$TEST_STATE_DIR/bin/openssl" <<'STUB'
#!/usr/bin/env bash
if [ "$2" = "-hex" ]; then
  printf '%s\n' '0123456789abcdef0123456789abcdef0123456789abcdef'
else
  printf '%s\n' 'TESTONLYGENERATEDPASSWORD'
fi
STUB

# --- Fake `gcloud`: logs each call (password redacted), answers per $STUB_MODE
cat > "$TEST_STATE_DIR/bin/gcloud" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
redacted=()
for arg in "$@"; do
  case "$arg" in
    --password=*)
      printf '%s' "${arg#--password=}" > "$TEST_STATE_DIR/sql-pass"
      redacted+=("--password=<REDACTED>") ;;
    *) redacted+=("$arg") ;;
  esac
done
printf '%s\n' "${redacted[*]}" >> "$GCLOUD_LOG"
if [ "${1:-} ${2:-}" = 'projects describe' ]; then
  echo 123456789012
  exit 0
fi
if [ "${1:-} ${2:-}" = 'config get-value' ]; then
  echo stub-gcp-project
  exit 0
fi
if [ "${1:-} ${2:-} ${3:-}" = 'run services describe' ]; then
  echo https://tcg-event-hub-abc123-as.a.run.app
  exit 0
fi
if [ "${1:-} ${2:-} ${3:-}" = 'run jobs execute' ]; then
  [ "$STUB_MODE" != job-fail ]
  exit $?
fi
if [ "${1:-} ${2:-} ${3:-}" = 'secrets versions add' ]; then
  cat > "$TEST_STATE_DIR/payload-${4}"
  exit 0
fi
if [ "${1:-} ${2:-} ${3:-}" = 'sql users list' ]; then
  if [ "$STUB_MODE" = first_run ]; then
    echo postgres
  else
    printf 'postgres\ntcg_event_hub\n'
  fi
  exit 0
fi
for word in "$@"; do
  if [ "$word" = describe ]; then
    case "$STUB_MODE" in
      first_run) exit 1 ;;
      partial)
        if [ "${1:-} ${3:-}" = 'secrets tcg-event-hub-database-url' ]; then
          exit 1
        fi ;;
    esac
  fi
done
STUB
chmod +x "$TEST_STATE_DIR/bin/openssl" "$TEST_STATE_DIR/bin/gcloud"
export PATH="$TEST_STATE_DIR/bin:$PATH"
export PROJECT_ID=stub-gcp-project
export REGION=asia-southeast1
export DRY_RUN=0
# The media bucket is named after the project (bucket names are global): <project>-tcg-event-hub-media.
MEDIA_BUCKET="stub-gcp-project-tcg-event-hub-media"

# --- Run every scenario and assert on what deploy.sh did ------------------------
for MODE in first_run rerun partial job-fail; do
  export STUB_MODE="$MODE"
  export GCLOUD_LOG="$TEST_STATE_DIR/gcloud-$MODE.log"
  rm -f "$TEST_STATE_DIR/sql-pass" "$TEST_STATE_DIR"/payload-*
  result=0
  bash "$DEPLOY_SCRIPT" > "$TEST_STATE_DIR/output" 2>&1 || result=$?
  expected=0
  if [ "$MODE" = job-fail ]; then expected=1; fi
  if [ "$result" -ne "$expected" ]; then
    echo "FAIL $MODE: unexpected exit $result (wanted $expected)"
    exit 1
  fi
  if [ "$MODE" = job-fail ]; then
    if grep -q '^run deploy ' "$GCLOUD_LOG"; then
      echo 'FAIL: service deployed after migration failure'; exit 1
    fi
  else
    grep -q '^run deploy ' "$GCLOUD_LOG"
  fi
  if grep -q '^projects add-iam-policy-binding .*roles/secretmanager.secretAccessor' "$GCLOUD_LOG"; then
    echo 'FAIL: runtime has project-wide secret access'; exit 1
  fi
  for secret in tcg-event-hub-database-url tcg-event-hub-seed-password; do
    grep -q "^secrets add-iam-policy-binding $secret .*roles/secretmanager.secretAccessor" "$GCLOUD_LOG"
  done
  # Media bucket (S3-06): the API is on, the bucket is in the region with uniform access, objects are public to read, and
  # the runtime account may write to this bucket only.
  grep -q '^services enable .*storage.googleapis.com' "$GCLOUD_LOG"
  grep -q "^storage buckets describe gs://${MEDIA_BUCKET}" "$GCLOUD_LOG"
  grep -q "^storage buckets add-iam-policy-binding gs://${MEDIA_BUCKET} .*--member=allUsers .*--role=roles/storage.objectViewer" "$GCLOUD_LOG"
  grep -q "^storage buckets add-iam-policy-binding gs://${MEDIA_BUCKET} .*--member=serviceAccount:tcg-event-hub-runner@stub-gcp-project.iam.gserviceaccount.com .*--role=roles/storage.objectAdmin" "$GCLOUD_LOG"
  if grep -q '^projects add-iam-policy-binding .*roles/storage' "$GCLOUD_LOG"; then
    echo 'FAIL: runtime has project-wide storage access'; exit 1
  fi
  if grep -q 'allUsers' "$GCLOUD_LOG" && grep 'allUsers' "$GCLOUD_LOG" | grep -vq 'roles/storage.objectViewer'; then
    echo 'FAIL: the public member got more than read access'; exit 1
  fi
  # The migration job gets both secrets and runs migrations + seed; the service gets DATABASE_URL only.
  grep -q '^run jobs deploy .*DATABASE_URL=tcg-event-hub-database-url:latest,SEED_PASSWORD=tcg-event-hub-seed-password:latest' "$GCLOUD_LOG"
  grep -q '^run jobs deploy .*npx prisma migrate deploy && npm run db:seed' "$GCLOUD_LOG"
  if [ "$MODE" != job-fail ]; then
    if grep '^run deploy ' "$GCLOUD_LOG" | grep -q 'SEED_PASSWORD'; then
      echo 'FAIL: the service received SEED_PASSWORD'; exit 1
    fi
    grep '^run deploy ' "$GCLOUD_LOG" | grep -qF -- "--set-env-vars ^;^NODE_ENV=production;TZ=Asia/Bangkok;TRUST_PROXY=1;LOG_LEVEL=info;MEDIA_DRIVER=gcs;MEDIA_BUCKET=${MEDIA_BUCKET};MEDIA_BASE_URL=https://storage.googleapis.com/${MEDIA_BUCKET};APP_ORIGIN=https://tcg-event-hub-123456789012.asia-southeast1.run.app"
    grep '^run services update tcg-event-hub ' "$GCLOUD_LOG" | grep -qF -- '--update-env-vars ^;^APP_ORIGIN=https://tcg-event-hub-123456789012.asia-southeast1.run.app,https://tcg-event-hub-abc123-as.a.run.app'
  fi
  case "$MODE" in
    first_run)
      grep -q -- '--edition=enterprise' "$GCLOUD_LOG"
      grep -q '^sql users create ' "$GCLOUD_LOG"
      grep -q "^storage buckets create gs://${MEDIA_BUCKET} .*--location=asia-southeast1 .*--uniform-bucket-level-access" "$GCLOUD_LOG" ;;
    partial) grep -q '^sql users set-password ' "$GCLOUD_LOG" ;;
    rerun)
      if grep -Eq '^(secrets create|sql users (create|set-password)) ' "$GCLOUD_LOG"; then
        echo 'FAIL: rerun replaced existing credentials'; exit 1
      fi
      if grep -q '^storage buckets create ' "$GCLOUD_LOG"; then
        echo 'FAIL: rerun created the media bucket again'; exit 1
      fi ;;
  esac
  if [ -f "$TEST_STATE_DIR/sql-pass" ]; then
    db_pass="$(cat "$TEST_STATE_DIR/sql-pass")"
    db_url="$(cat "$TEST_STATE_DIR/payload-tcg-event-hub-database-url")"
    case "$db_url" in
      "postgresql://tcg_event_hub:${db_pass}@"*) ;;
      *) echo 'FAIL: DB password differs from secret'; exit 1 ;;
    esac
    if grep -Fq "$db_pass" "$TEST_STATE_DIR/output"; then
      echo 'FAIL: DB password leaked to output'; exit 1
    fi
  fi
  for secret_file in "$TEST_STATE_DIR"/payload-*; do
    [ -f "$secret_file" ] || continue
    secret_value="$(cat "$secret_file")"
    if [ -n "$secret_value" ] && grep -Fq "$secret_value" "$TEST_STATE_DIR/output"; then
      echo 'FAIL: secret payload leaked to output'; exit 1
    fi
  done
  echo "PASS: $MODE (exit, migration gate, credential handling, secret redaction)"
done
# --- Dry run must not call gcloud at all ------------------------------------------
export GCLOUD_LOG="$TEST_STATE_DIR/dry-run-calls"
DRY_RUN=1 bash "$DEPLOY_SCRIPT" > "$TEST_STATE_DIR/dry-run-output"
if [ -f "$GCLOUD_LOG" ]; then
  echo 'FAIL: dry run called gcloud'; exit 1
fi
echo 'PASS: dry run makes no gcloud calls'
# --- An unknown argument (such as the kit's old --demo) is refused before any gcloud call -------------------
export GCLOUD_LOG="$TEST_STATE_DIR/arg-calls"
if bash "$DEPLOY_SCRIPT" --demo > /dev/null 2>&1; then
  echo 'FAIL: unknown argument accepted'; exit 1
fi
if [ -f "$GCLOUD_LOG" ]; then
  echo 'FAIL: unknown argument still called gcloud'; exit 1
fi
echo 'PASS: unknown argument refused before any gcloud call'
