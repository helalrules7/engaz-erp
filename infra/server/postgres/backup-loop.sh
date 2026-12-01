#!/bin/sh
# The backup service (spec 11): every day at ENGAZ_BACKUP_AT (Cairo time, default 01:30) a full backup on Friday and a
# differential on the other days, to repo1 and, when it is set, repo2; then a check, then the monitor's heartbeat.
#   engaz-backup-loop          run forever
#   engaz-backup-loop --now    one backup now, then exit (the smoke run and the restore drill use it)
set -eu
STANZA=engaz
RUN_AT=${ENGAZ_BACKUP_AT:-01:30}

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
repos() { if [ -n "${PGBACKREST_REPO2_TYPE:-}" ]; then echo '1 2'; else echo 1; fi; }

backup_once() {
  type='diff'
  if [ "$(TZ=Africa/Cairo date +%u)" = 5 ]; then type='full'; fi
  for repo in $(repos); do
    log "backup repo$repo type=$type"
    pgbackrest --stanza="$STANZA" --repo="$repo" --type="$type" backup
  done
  pgbackrest --stanza="$STANZA" check
  if [ -n "${ENGAZ_BACKUP_PUSH_URL:-}" ]; then
    # The push URL holds the monitor's token: curl reads it from a config on stdin (printf is a shell builtin), so the
    # token never shows on a command line (ps).
    printf 'url = "%s?status=up&msg=backup-ok"\n' "$ENGAZ_BACKUP_PUSH_URL" | curl -fsS -m 10 -K - >/dev/null || log 'the monitor did not take the heartbeat'
  fi
  log 'backup done'
}

until pg_isready -q -h /var/run/postgresql; do sleep 5; done
# Idempotent: creates the stanza the first time, checks it afterwards. Until it exists, archive_command keeps the WAL.
pgbackrest --stanza="$STANZA" stanza-create
if [ "${1:-}" = --now ]; then
  backup_once
  exit 0
fi
while true; do
  now=$(date +%s)
  next=$(TZ=Africa/Cairo date -d "today $RUN_AT" +%s)
  if [ "$next" -le "$now" ]; then next=$(TZ=Africa/Cairo date -d "tomorrow $RUN_AT" +%s); fi
  log "next backup at $(TZ=Africa/Cairo date -d "@$next" '+%Y-%m-%d %H:%M') Cairo time"
  sleep $((next - now))
  # A failed run is logged; the monitor alerts when its heartbeat stops.
  backup_once || log 'backup FAILED'
done
