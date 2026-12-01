#!/usr/bin/env bash
# The production-like stack on this machine, never on the server (M1c): build the images, migrate, create the roles,
# seed the dev company with a password made for this run (never printed), run converge against the containers, take
# one backup to repo1 and repo2 and run a restore drill from each. repo2 is a local MinIO over TLS (smoke-s3.yaml), so a
# restore from an S3 repo has run before it runs on the server (M1c-2 review I9). Usage, from anywhere in the repo:
#   bash infra/server/smoke.sh [local|ci]
# Leaves nothing running: the stack and its volumes go at the end, and the logs stay in $OUT.
set -euo pipefail
MODE=${1:-local}
ROOT=$(git rev-parse --show-toplevel)
OUT=${ENGAZ_SMOKE_OUT:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/engaz-smoke}
PROJECT=engaz-smoke
ENV_FILE="$OUT/server.env"
cd "$ROOT"

# Review m11: the web checks serve the web build on :8081; a Metro (or anything else) there would be tested instead.
port_busy() { (exec 3<>"/dev/tcp/$1/$2") 2>/dev/null; }
if port_busy 127.0.0.1 8081 || port_busy ::1 8081; then
  echo 'FAIL smoke: port 8081 is in use (a Metro or a web server?): stop it first'
  exit 1
fi
# Review m11: after a run on Linux the backup repo belongs to the container's postgres user (uid 999). Only a folder this
# smoke made is removed: it holds the marker file this smoke writes (an ENGAZ_SMOKE_OUT pointing at
# someone's own folder is never wiped).
if [ -d "$OUT" ]; then
  if [ -e "$OUT/.engaz-smoke" ]; then
    if [ "$(uname -s)" = Linux ]; then sudo rm -rf "$OUT"; else rm -rf "$OUT"; fi
  else
    echo "FAIL smoke: $OUT exists and was not made by this smoke (no .engaz-smoke marker): choose another ENGAZ_SMOKE_OUT"
    exit 1
  fi
fi
mkdir -p "$OUT/pgbackrest" "$OUT/s3-certs"
touch "$OUT/.engaz-smoke"
compose() { docker compose -p "$PROJECT" -f infra/server/docker-compose.yaml -f infra/server/smoke-s3.yaml --env-file "$ENV_FILE" "$@"; }
WEB_PID=''
cleanup() {
  status=$?
  if [ -n "$WEB_PID" ]; then kill "$WEB_PID" 2>/dev/null || true; fi
  compose --profile tools --profile monitoring logs --no-color >"$OUT/stack.log" 2>&1 || true
  compose --profile tools --profile monitoring down -v --remove-orphans >/dev/null 2>&1 || true
  docker rm -f "$PROJECT-restore-drill" >/dev/null 2>&1 || true
  docker volume rm -f "$PROJECT-restore-drill" >/dev/null 2>&1 || true
  if [ "$status" -eq 0 ]; then echo "PASS smoke ($MODE)"; else echo "FAIL smoke ($MODE): logs in $OUT"; fi
}
trap cleanup EXIT

# 1. Secrets for this run only. The backup repo must belong to the container's postgres user (uid 999) on Linux.
bash infra/server/make-env.sh new "$ENV_FILE" --backup-dir "$OUT/pgbackrest" --cors "http://localhost:8081,http://127.0.0.1:40031" --rate-limit 1000 >/dev/null
# repo2 for this run: a local MinIO with a throwaway key pair and certificate (pgBackRest talks to S3 over TLS only).
S3_KEY="smoke-$(openssl rand -hex 4)"
S3_SECRET=$(openssl rand -hex 16)
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=minio -addext 'subjectAltName=DNS:minio,DNS:localhost' -keyout "$OUT/s3-certs/private.key" -out "$OUT/s3-certs/public.crt" 2>/dev/null
chmod 644 "$OUT/s3-certs/private.key" "$OUT/s3-certs/public.crt"
printf 'SMOKE_S3_KEY=%s\nSMOKE_S3_SECRET=%s\nSMOKE_S3_CERTS=%s\n' "$S3_KEY" "$S3_SECRET" "$OUT/s3-certs" >>"$ENV_FILE"
printf '%s\n' PGBACKREST_REPO2_TYPE=s3 PGBACKREST_REPO2_S3_ENDPOINT=minio PGBACKREST_REPO2_STORAGE_PORT=9000 \
  PGBACKREST_REPO2_STORAGE_VERIFY_TLS=n PGBACKREST_REPO2_S3_BUCKET=engaz-smoke PGBACKREST_REPO2_S3_REGION=us-east-1 \
  PGBACKREST_REPO2_S3_URI_STYLE=path PGBACKREST_REPO2_PATH=/engaz-smoke PGBACKREST_REPO2_CIPHER_TYPE=aes-256-cbc \
  PGBACKREST_REPO2_RETENTION_FULL=2 >>"$ENV_FILE.pgbackrest"
printf 'PGBACKREST_REPO2_S3_KEY=%s\nPGBACKREST_REPO2_S3_KEY_SECRET=%s\nPGBACKREST_REPO2_CIPHER_PASS=%s\n' "$S3_KEY" "$S3_SECRET" "$(openssl rand -hex 32)" >>"$ENV_FILE.pgbackrest"
if [ "$(uname -s)" = Linux ]; then sudo chown 999:999 "$OUT/pgbackrest"; fi
set -a
# shellcheck source=/dev/null
. "$ENV_FILE"
set +a

# 2. repo2's bucket first (the WAL goes to both repos from the start), then the images, the database, its roles and the rest.
# The MinIO image (built from pinned source, smoke-s3/minio.Dockerfile) has no shell: mc takes its alias from MC_HOST_smoke.
compose up -d --build minio
bucket() { compose exec -T minio mc --insecure mb --ignore-existing smoke/engaz-smoke >/dev/null 2>&1; }
for _ in $(seq 1 60); do
  if bucket; then break; fi
  sleep 2
done
bucket || { echo 'FAIL smoke: the local S3 (MinIO) did not come up'; exit 1; }
compose build
compose up -d --wait pg-db pg-storage
compose run --rm migrate
compose exec -T pg-db psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -f /engaz/server-roles.sql >/dev/null
# The sync role decodes WAL only through pgoutput (held to the publication): the image has no test_decoding, so a slot
# of its own cannot stream the unpublished tables' changes (Task 3 review, Important 2). That closes this one route
# only: REPLICATION still allows BASE_BACKUP (a copy of the whole cluster), so the PowerSync password is as sensitive as
# the owner's, and only the pepper keeps a password hash in such a copy safe from offline cracking: every hash made with
# it, which on the server is all of them (Task 19, decision D-T3). Local socket, no password.
if compose exec -T pg-db psql -X -U engaz_powersync -d "$PG_DB" -tAc \
  "select pg_create_logical_replication_slot('engaz_probe', 'test_decoding')" >"$OUT/decoding-probe.log" 2>&1; then
  compose exec -T pg-db psql -X -U "$PG_USER" -d "$PG_DB" -tAc "select pg_drop_replication_slot('engaz_probe')" >/dev/null
  echo "FAIL: engaz_powersync created a test_decoding slot"
  exit 1
fi
grep -q 'could not access file' "$OUT/decoding-probe.log" || { cat "$OUT/decoding-probe.log"; echo "FAIL: unexpected decoding probe result"; exit 1; }
echo "PASS no test_decoding for the sync role"
compose up -d --wait powersync api backup

# 3. The dev company with this run's password, then converge against the API and PowerSync containers.
OWNER_URL="postgres://$PG_USER:$PG_PASSWORD@127.0.0.1:$ENGAZ_PG_PORT/$PG_DB"
DEV_SEED_PASSWORD=$(openssl rand -hex 16)
export DEV_SEED_PASSWORD
DATABASE_URL="$OWNER_URL" pnpm --filter @engaz/api exec tsx scripts/seed-dev.ts
if ! SPIKE_API_URL="http://127.0.0.1:$ENGAZ_API_PORT" POWERSYNC_URL="http://127.0.0.1:$ENGAZ_POWERSYNC_PORT" DATABASE_URL="$OWNER_URL" \
  pnpm --filter @engaz/spike exec tsx src/converge.ts >"$OUT/converge.log" 2>&1; then
  tail -n 60 "$OUT/converge.log"
  exit 1
fi
grep -E '^36/36 PASS$' "$OUT/converge.log"
# Second review N3: master-key.sh drop trusts master-keys.mjs, so the bundled CLI runs for real here, not first on a server.
# The dev devices hold the current master key: its check must refuse and say so; an id nobody holds must be clean, with
# the all-clear line drop requires; and end-sessions on that id must find no device.
CURRENT_ID=$(bash infra/server/master-key.sh ids "$ENV_FILE" | sed -n 's/^current //p')
if compose --profile tools run --rm -T migrate node dist/master-keys.mjs devices-on "$CURRENT_ID" >"$OUT/master-key-busy.log" 2>&1; then
  echo 'FAIL smoke: the master-key check passed while devices hold the current key'
  exit 1
fi
grep -E 'device\(s\) still need master key' "$OUT/master-key-busy.log"
compose --profile tools run --rm -T migrate node dist/master-keys.mjs devices-on 0000000000000000 | grep -Fx 'no device needs master key 0000000000000000'
compose --profile tools run --rm -T migrate node dist/master-keys.mjs end-sessions 0000000000000000 | grep -F 'ended the sessions of 0 web or desktop device(s)'

# 4. The web and desktop checks against this stack: a web build that talks to it, served on :8081 (CORS allows it). The build
# goes to its own folder, so the app's dist/ (a developer's own export) is never written over.
EXPO_PUBLIC_API_URL="http://localhost:$ENGAZ_API_PORT" EXPO_PUBLIC_POWERSYNC_URL="http://localhost:$ENGAZ_POWERSYNC_PORT" \
  pnpm --filter @engaz/app export:web --output-dir "$OUT/web" >"$OUT/export-web.log" 2>&1 || { tail -n 40 "$OUT/export-web.log"; exit 1; }
pnpm --filter @engaz/desktop build >"$OUT/desktop-build.log" 2>&1 || { tail -n 40 "$OUT/desktop-build.log"; exit 1; }
node e2e/serve-web.mjs "$OUT/web" 8081 >"$OUT/serve-web.log" 2>&1 &
WEB_PID=$!
web_up() { [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:8081/)" = 200 ]; }
for _ in $(seq 1 30); do
  if web_up; then break; fi
  sleep 1
done
web_up || { cat "$OUT/serve-web.log"; echo 'FAIL smoke: the web build was not served on 127.0.0.1:8081'; exit 1; }
export E2E_WEB_URL=http://localhost:8081 E2E_API_URL="http://localhost:$ENGAZ_API_PORT" E2E_COMPOSE_PROJECT="$PROJECT" E2E_OUT="$OUT/e2e" ENGAZ_WEB_DIR="$OUT/web"
export ENGAZ_CONNECT_ORIGINS="http://localhost:$ENGAZ_API_PORT http://localhost:$ENGAZ_POWERSYNC_PORT ws://localhost:$ENGAZ_POWERSYNC_PORT"
node e2e/web/six-roles.mjs
node e2e/web/c1-paused-sync.mjs
node e2e/web/sign-out-export-wipe.mjs
desktop() { if [ "$MODE" = ci ]; then xvfb-run -a node "$@"; else node "$@"; fi; }
desktop e2e/desktop/six-roles.mjs
desktop e2e/desktop/keychain-lost.mjs

# 5. One backup to repo1 and repo2, then a restore drill from each into a throwaway volume.
compose exec -T backup engaz-backup-loop --now >"$OUT/backup.log" 2>&1 || { tail -n 40 "$OUT/backup.log"; exit 1; }
grep -E 'backup repo2 type=' "$OUT/backup.log"
# Nothing writes after the backup here, so the drill requires equal counts.
ENGAZ_DRILL_EXACT=1 bash infra/server/postgres/restore-drill.sh "$PROJECT" 1
ENGAZ_DRILL_EXACT=1 bash infra/server/postgres/restore-drill.sh "$PROJECT" 2

# 6. (Review I1) a failed backup never reports ok. A run the way the daily loop runs it (--guarded), with a backup that
# must fail (backup-standby needs a standby that does not exist; stanza-create ignores it, so the failure happens
# inside backup_once, the path the old "backup_once || log" ran with set -e switched off), a throwaway push URL and a
# curl stand-in that records the config it reads on stdin. Expected: non-zero exit, "backup FAILED" logged, a down
# heartbeat, and no up heartbeat.
compose exec -T backup sh -c 'rm -rf /tmp/fakebin && mkdir -p /tmp/fakebin && printf "#!/bin/sh\ncat >>/tmp/fakebin/heartbeats\n" >/tmp/fakebin/curl && chmod +x /tmp/fakebin/curl'
if compose exec -T -e PATH="/tmp/fakebin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" -e PGBACKREST_BACKUP_STANDBY=y \
  -e ENGAZ_BACKUP_PUSH_URL=http://kuma.invalid/api/push/smoke-token backup engaz-backup-loop --guarded >"$OUT/backup-fail.log" 2>&1; then
  echo 'FAIL smoke: a failed backup exited 0'
  exit 1
fi
grep -q 'backup FAILED' "$OUT/backup-fail.log" || { tail -n 20 "$OUT/backup-fail.log"; echo 'FAIL smoke: a failed backup was not logged'; exit 1; }
if grep -q 'backup done' "$OUT/backup-fail.log"; then echo 'FAIL smoke: a failed backup logged "backup done"'; exit 1; fi
compose exec -T backup cat /tmp/fakebin/heartbeats >"$OUT/heartbeats.log"
grep -q 'status=down&msg=backup-failed' "$OUT/heartbeats.log" || { echo 'FAIL smoke: no down heartbeat after a failed backup'; exit 1; }
if grep -q 'status=up' "$OUT/heartbeats.log"; then echo 'FAIL smoke: an up heartbeat after a failed backup'; exit 1; fi
echo 'PASS a failed backup reports down, never ok'

# 7. (Review I2) pgBackRest's async archive process must not have crashed the live Postgres at any point of the run.
compose logs --no-color pg-db >"$OUT/pg-db.log" 2>&1
if grep -E 'untracked child process|terminating any other active server processes' "$OUT/pg-db.log"; then
  echo 'FAIL smoke: pg-db crash-restarted (an unreaped pgBackRest child)'
  exit 1
fi
echo 'PASS pg-db never crash-restarted'
