#!/usr/bin/env bash
# Restore drill (spec 11: one every month). Restores the newest backup of repo N into a throwaway volume, starts
# Postgres on it with archiving off and no published port, and compares its row counts with the live database. The
# live stack is only read, and repo1 is mounted read-only.
#   bash infra/server/postgres/restore-drill.sh <compose-project> [repo]
set -euo pipefail
PROJECT=${1:?usage: restore-drill.sh <compose-project> [repo]}
REPO=${2:-1}
LIVE="$PROJECT-pg-db-1"
DRILL="$PROJECT-restore-drill"
IMAGE=$(docker inspect -f '{{.Config.Image}}' "$LIVE")
REPO_DIR=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/pgbackrest"}}{{.Source}}{{end}}{{end}}' "$LIVE")
PG_USER=$(docker exec "$LIVE" printenv POSTGRES_USER)
PG_DB=$(docker exec "$LIVE" printenv POSTGRES_DB)
SECRETS=$(mktemp)
cleanup() {
  docker rm -f "$DRILL" >/dev/null 2>&1 || true
  docker volume rm -f "$DRILL" >/dev/null 2>&1 || true
  rm -f "$SECRETS"
}
trap cleanup EXIT

# The cipher pass (and repo2's settings) exactly as the live container has them; never printed.
docker exec "$LIVE" sh -c 'env | grep "^PGBACKREST_"' >"$SECRETS"
# Repo 1 is a folder on this host: its restore and its recovery run with no network at all. Another repo (S3: Cloudflare
# R2 on the server, MinIO in the smoke run) is read over the network by the restore AND by the recovery, because the
# restore_command pgBackRest writes keeps --repo (M1c-2 review I9): the recovery fetches its WAL from that repo too.
# Both then run on the live stack's network; neither publishes a port, and archiving stays off.
NETWORK=none
if [ "$REPO" != 1 ]; then
  NETWORK=$(docker inspect -f '{{range $name, $net := .NetworkSettings.Networks}}{{$name}} {{end}}' "$LIVE" | awk '{ print $1 }')
fi
docker volume create "$DRILL" >/dev/null
docker run --rm --network "$NETWORK" --user postgres --env-file "$SECRETS" \
  -v "$DRILL:/var/lib/postgresql" -v "$REPO_DIR:/var/lib/pgbackrest:ro" "$IMAGE" \
  sh -c "install -d -m 0700 /var/lib/postgresql/18/docker && pgbackrest --stanza=engaz --repo=$REPO --pg1-path=/var/lib/postgresql/18/docker --archive-mode=off restore"
docker run -d --name "$DRILL" --network "$NETWORK" --user postgres --env-file "$SECRETS" -e PGDATA=/var/lib/postgresql/18/docker \
  -v "$DRILL:/var/lib/postgresql" -v "$REPO_DIR:/var/lib/pgbackrest:ro" "$IMAGE" postgres -c archive_mode=off >/dev/null

recovered() { [ "$(docker exec "$DRILL" psql -U "$PG_USER" -d "$PG_DB" -tAc 'select pg_is_in_recovery()' 2>/dev/null || true)" = f ]; }
for _ in $(seq 1 90); do
  if recovered; then break; fi
  sleep 2
done
recovered || { echo "FAIL restore drill repo$REPO: the restored database did not finish recovery"; docker logs --tail 40 "$DRILL"; exit 1; }

count() { docker exec "$1" psql -U "$PG_USER" -d "$PG_DB" -tAc "select count(*) from $2"; }
for table in companies users devices payment_vouchers journal_entries audit_log drizzle.__drizzle_migrations; do
  live=$(count "$LIVE" "$table")
  restored=$(count "$DRILL" "$table")
  echo "$table live=$live restored=$restored"
  [ "$restored" -le "$live" ] || { echo "FAIL restore drill repo$REPO: $table has more rows restored than live"; exit 1; }
done
[ "$(count "$DRILL" companies)" -gt 0 ] || { echo "FAIL restore drill repo$REPO: no company was restored"; exit 1; }
[ "$(count "$DRILL" drizzle.__drizzle_migrations)" = "$(count "$LIVE" drizzle.__drizzle_migrations)" ] || { echo "FAIL restore drill repo$REPO: the restored schema is not the live one"; exit 1; }
echo "PASS restore drill repo$REPO"
