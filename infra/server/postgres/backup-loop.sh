#!/bin/sh
# The backup service (spec 11): every day at ENGAZ_BACKUP_AT (Cairo time, default 01:30) a full backup on Friday and a
# differential on the other days, to repo1 and, when it is set, repo2; then a check, then the monitor's heartbeat.
#   engaz-backup-loop          run forever
#   engaz-backup-loop --now    one backup now, then exit (the smoke run and the restore drill use it)
#   engaz-backup-loop --guarded  one backup the way the daily loop runs it: failure is logged and reported down
set -eu
SELF=/usr/local/bin/engaz-backup-loop
STANZA=engaz
RUN_AT=${ENGAZ_BACKUP_AT:-01:30}

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
# The push URL holds the monitor's token: curl reads it from a config on stdin (printf is a shell builtin), so the token
# never shows on a command line (ps).
heartbeat() {
  if [ -n "${ENGAZ_BACKUP_PUSH_URL:-}" ]; then
    printf 'url = "%s?status=%s&msg=%s"\n' "$ENGAZ_BACKUP_PUSH_URL" "$1" "$2" | curl -fsS -m 10 -K - >/dev/null || log 'the monitor did not take the heartbeat'
  fi
}
repos() { if [ -n "${PGBACKREST_REPO2_TYPE:-}" ]; then echo '1 2'; else echo 1; fi; }

backup_once() {
  type='diff'
  if [ "$(TZ=Africa/Cairo date +%u)" = 5 ]; then type='full'; fi
  for repo in $(repos); do
    log "backup repo$repo type=$type"
    pgbackrest --stanza="$STANZA" --repo="$repo" --type="$type" backup
  done
  pgbackrest --stanza="$STANZA" check
  heartbeat up backup-ok
  log 'backup done'
}

# The tested path runs as its own process: inside "backup_once || ..." the shell ignores set -e for the whole function
# (POSIX), so a failed backup or check would still reach the up heartbeat. The child starts with set -eu and stops at the
# first failure; the monitor is told at once, not only when its heartbeat stops.
guarded() {
  if "$SELF" --now; then return 0; fi
  log 'backup FAILED'
  heartbeat down backup-failed
  return 1
}

until pg_isready -q -h /var/run/postgresql -U "${PGBACKREST_PG1_USER:-postgres}" -d postgres; do sleep 5; done
# Idempotent: creates the stanza the first time, checks it afterwards. Until it exists, archive_command keeps the WAL.
pgbackrest --stanza="$STANZA" stanza-create
if [ "${1:-}" = --now ]; then
  backup_once
  exit 0
fi
if [ "${1:-}" = --guarded ]; then
  guarded
  exit $?
fi
while true; do
  now=$(date +%s)
  next=$(TZ=Africa/Cairo date -d "today $RUN_AT" +%s)
  if [ "$next" -le "$now" ]; then next=$(TZ=Africa/Cairo date -d "tomorrow $RUN_AT" +%s); fi
  log "next backup at $(TZ=Africa/Cairo date -d "@$next" '+%Y-%m-%d %H:%M') Cairo time"
  sleep $((next - now))
  # A failed run is logged and reported down; the loop goes on to the next day.
  guarded || true
done
