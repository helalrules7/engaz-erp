#!/usr/bin/env bash
# Restore drill (spec 11: one every month). Restores the newest backup of repo N into a throwaway volume, starts
# Postgres on it with archiving off and no published port, and compares its row counts with the live database
# (live counts first, then a WAL switch archived to every repo, then the restore: the restored append-only audit_log must
# hold at least the rows that existed before the switch, the other tables at most the live ones; the newest backup on
# the repo must be under 26 hours old). The drill does a WAL switch and a pgbackrest check on the live stack before the restore and touches nothing else there; repo1 is mounted read-only (repo1 only).
#   bash infra/server/postgres/restore-drill.sh <compose-project> [repo]
# ENGAZ_DRILL_EXACT=1 (the smoke run, where nothing writes after the backup) requires equal counts instead.
set -euo pipefail
PROJECT=${1:?usage: restore-drill.sh <compose-project> [repo]}
REPO=${2:-1}
LIVE="$PROJECT-pg-db-1"
BACKUP="$PROJECT-backup-1"
DRILL="$PROJECT-restore-drill"
# The image the live container really runs (not the tag, which a rebuild may have moved).
IMAGE=$(docker inspect -f '{{.Image}}' "$LIVE")
REPO_DIR=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/pgbackrest"}}{{.Source}}{{end}}{{end}}' "$LIVE")
PG_USER=$(docker exec "$LIVE" printenv POSTGRES_USER)
PG_DB=$(docker exec "$LIVE" printenv POSTGRES_DB)
TABLES=(companies users devices payment_vouchers journal_entries audit_log drizzle.__drizzle_migrations)
APPEND_ONLY=audit_log
cleanup() {
  docker rm -f "$DRILL" >/dev/null 2>&1 || true
  docker volume rm -f "$DRILL" >/dev/null 2>&1 || true
}
cleanup # a leftover of an earlier, interrupted drill
trap cleanup EXIT

count() { docker exec "$1" psql -U "$PG_USER" -d "$PG_DB" -tAc "select count(*) from $2"; }
fail() { echo "FAIL restore drill repo$REPO: $*"; exit 1; }

# 1. The live counts first, then a WAL switch that every repo has archived (check waits for it), so the restore can reach it.
PRE=()
for table in "${TABLES[@]}"; do PRE+=("$(count "$LIVE" "$table")"); done
docker exec "$LIVE" psql -U "$PG_USER" -d "$PG_DB" -tAc 'select pg_switch_wal()' >/dev/null
docker exec "$BACKUP" pgbackrest --stanza=engaz check

# 2. The newest backup on this repo is recent (a daily backup; 26 hours leaves room for a late run).
NEWEST=$(docker exec "$BACKUP" pgbackrest --stanza=engaz --repo="$REPO" info --output=json | { grep -o '"stop":[0-9]*' || true; } | cut -d: -f2 | sort -n | tail -n 1)
[ -n "$NEWEST" ] || fail "repo$REPO has no backup"
AGE=$(( $(date +%s) - NEWEST ))
[ "$AGE" -le 93600 ] || fail "the newest backup on repo$REPO is $((AGE / 3600)) hours old"

# 3. Restore. The cipher pass (and repo2's settings) exactly as the live container has them, through a process
# substitution (no file on this host); never printed.
live_env() { docker exec "$LIVE" sh -c 'env | grep "^PGBACKREST_"'; }
# Repo 1 is a folder on this host: its restore and its recovery run with no network at all. Another repo (S3: Cloudflare
# R2 on the server, MinIO in the smoke run) is read over the network by the restore AND by the recovery, because the
# restore_command pgBackRest writes keeps --repo (M1c-2 review I9): the recovery fetches its WAL from that repo too.
# Both then run on the live stack's network; neither publishes a port, and archiving stays off. Repo 1's folder is
# mounted only when repo 1 is the one restored.
NETWORK=none
MOUNT=()
if [ "$REPO" = 1 ]; then
  MOUNT=(-v "$REPO_DIR:/var/lib/pgbackrest:ro")
else
  NETWORK=$(docker inspect -f '{{range $name, $net := .NetworkSettings.Networks}}{{$name}} {{end}}' "$LIVE" | awk '{ print $1 }')
fi
live_env >/dev/null || fail "cannot read the live pgBackRest settings"
docker volume create "$DRILL" >/dev/null
docker run --rm --init --network "$NETWORK" --user postgres --env-file <(live_env) \
  -v "$DRILL:/var/lib/postgresql" ${MOUNT[@]+"${MOUNT[@]}"} "$IMAGE" \
  sh -c "install -d -m 0700 /var/lib/postgresql/18/docker && pgbackrest --stanza=engaz --repo=$REPO --pg1-path=/var/lib/postgresql/18/docker --archive-mode=off restore"
docker run -d --init --name "$DRILL" --network "$NETWORK" --user postgres --env-file <(live_env) -e PGDATA=/var/lib/postgresql/18/docker \
  -v "$DRILL:/var/lib/postgresql" ${MOUNT[@]+"${MOUNT[@]}"} "$IMAGE" postgres -c archive_mode=off >/dev/null

recovered() { [ "$(docker exec "$DRILL" psql -U "$PG_USER" -d "$PG_DB" -tAc 'select pg_is_in_recovery()' 2>/dev/null || true)" = f ]; }
for _ in $(seq 1 90); do
  if recovered; then break; fi
  sleep 2
done
recovered || { echo "FAIL restore drill repo$REPO: the restored database did not finish recovery"; docker logs --tail 40 "$DRILL"; exit 1; }

# 4. Compare both ways.
i=0
for table in "${TABLES[@]}"; do
  before=${PRE[$i]}
  live=$(count "$LIVE" "$table")
  restored=$(count "$DRILL" "$table")
  echo "$table before=$before live=$live restored=$restored"
  if [ "${ENGAZ_DRILL_EXACT:-}" = 1 ]; then
    [ "$restored" = "$live" ] && [ "$restored" = "$before" ] || fail "$table restored=$restored differs from live=$live / before=$before"
  elif [ "$table" = "$APPEND_ONLY" ]; then
    [ "$restored" -ge "$before" ] || fail "$table lost rows: restored=$restored, before the restore=$before"
  else
    [ "$restored" -le "$live" ] || fail "$table has more rows restored ($restored) than live ($live)"
  fi
  i=$((i + 1))
done
[ "$(count "$DRILL" companies)" -gt 0 ] || fail "no company was restored"
[ "$(count "$DRILL" drizzle.__drizzle_migrations)" = "$(count "$LIVE" drizzle.__drizzle_migrations)" ] || fail "the restored schema is not the live one"
echo "PASS restore drill repo$REPO"
