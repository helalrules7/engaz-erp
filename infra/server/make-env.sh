#!/usr/bin/env bash
# Writes the server stack's .env and its pgBackRest secrets file (<env>.pgbackrest), mode 600. Never prints a value,
# only key names. On the server it runs there, so no secret travels.
#   make-env.sh new <env-file> --backup-dir <dir> [--cors <origins>] [--rate-limit <n>]
#   make-env.sh upgrade <old-env> <env-file> [--backup-dir <dir>] [--cors <origins>] [--rate-limit <n>]
#                       [--rotate-master-key] [--rotate-jwt]
# upgrade keeps every value of <old-env> and <old-env>.pgbackrest (the database passwords its volumes were made with,
# the master key, the JWT secret, the backup cipher pass, repo2) and only adds the keys that are missing (review I3).
# A rotation is a flag: --rotate-master-key puts the old SYNC_FILE_KEY_HEX first in SYNC_FILE_KEY_PREVIOUS_HEX (D1),
# where it stays until master-key.sh drop finds no device that needs it (RUNBOOK.md); --rotate-jwt makes a new
# PS_JWT_SECRET_B64URL. Neither file is ever overwritten.
# If <old-env>.pgbackrest is missing but <old-env> names a pgBackRest file (ENGAZ_PGBACKREST_ENV: an env file copied or
# renamed without its pair), that file is read; if it is missing too, upgrade refuses with exit 2 and writes nothing,
# because a new backup cipher pass cannot read the repo that exists (second review N2). Only an old file that names no
# pgBackRest file (M0) gets a new pass.
set -euo pipefail
umask 077

usage() {
  sed -n '2,11p' "$0" >&2
  exit 2
}
hex() { openssl rand -hex "$1"; }
b64url() { openssl rand -base64 "$1" | tr '+/' '-_' | tr -d '=\n'; }
has_key() { grep -qE "^$1=" "$2"; }
value_of() { grep -E "^$1=" "$2" | tail -n 1 | cut -d= -f2-; }

KEYS='PG_USER PG_PASSWORD PG_DB PG_STORAGE_USER PG_STORAGE_PASSWORD PG_STORAGE_DB ENGAZ_API_DB_PASSWORD
ENGAZ_POWERSYNC_DB_PASSWORD PS_JWT_SECRET_B64URL SYNC_FILE_KEY_HEX SYNC_FILE_KEY_PREVIOUS_HEX CORS_ORIGINS
AUTH_RATE_LIMIT_PER_MINUTE ENGAZ_BACKUP_DIR ENGAZ_PGBACKREST_ENV ENGAZ_BACKUP_PUSH_URL ENGAZ_API_PORT
ENGAZ_POWERSYNC_PORT ENGAZ_PG_PORT ENGAZ_KUMA_PORT'

# The value a key gets when the old file does not have it.
fresh() {
  case $1 in
    PG_USER | PG_DB) echo engaz ;;
    PG_STORAGE_USER | PG_STORAGE_DB) echo powersync_storage ;;
    PG_PASSWORD | PG_STORAGE_PASSWORD | ENGAZ_API_DB_PASSWORD | ENGAZ_POWERSYNC_DB_PASSWORD) hex 24 ;;
    PS_JWT_SECRET_B64URL) b64url 32 ;;
    SYNC_FILE_KEY_HEX) hex 32 ;;
    CORS_ORIGINS) echo 'https://fin.ahmedhelal.dev,http://127.0.0.1:40031' ;;
    AUTH_RATE_LIMIT_PER_MINUTE) echo 10 ;;
    ENGAZ_API_PORT) echo 3110 ;;
    ENGAZ_POWERSYNC_PORT) echo 8110 ;;
    ENGAZ_PG_PORT) echo 5442 ;;
    ENGAZ_KUMA_PORT) echo 3410 ;;
    *) echo '' ;;
  esac
}

mode=${1:-}
[ "$mode" = new ] || [ "$mode" = upgrade ] || usage
shift
old=''
if [ "$mode" = upgrade ]; then
  old=${1:-}
  [ -f "$old" ] || { echo "no such file: $old" >&2; exit 2; }
  shift
fi
out=${1:-}
[ -n "$out" ] || usage
shift
backup_dir='' cors='' rate='' rotate_master=0 rotate_jwt=0
while [ $# -gt 0 ]; do
  case $1 in
    --backup-dir) backup_dir=${2:?}; shift 2 ;;
    --cors) cors=${2:?}; shift 2 ;;
    --rate-limit) rate=${2:?}; shift 2 ;;
    --rotate-master-key) rotate_master=1; shift ;;
    --rotate-jwt) rotate_jwt=1; shift ;;
    *) usage ;;
  esac
done
if [ "$mode" = new ] && [ "$rotate_master$rotate_jwt" != 00 ]; then usage; fi
if [ -n "$old" ]; then
  for name in PG_USER PG_PASSWORD PG_DB PG_STORAGE_USER PG_STORAGE_PASSWORD PG_STORAGE_DB; do
    if ! has_key "$name" "$old" || [ -z "$(value_of "$name" "$old")" ]; then
      echo "$old has no $name: its database volumes were made with one" >&2
      exit 2
    fi
  done
fi
if [ -z "$backup_dir" ] && { [ -z "$old" ] || ! has_key ENGAZ_BACKUP_DIR "$old" || [ -z "$(value_of ENGAZ_BACKUP_DIR "$old")" ]; }; then
  echo '--backup-dir is required (the old file has no ENGAZ_BACKUP_DIR)' >&2
  exit 2
fi
if [ -e "$out" ] || [ -e "$out.pgbackrest" ]; then
  echo "$out or $out.pgbackrest exists: move it away first (never overwritten)" >&2
  exit 2
fi
# Second review N2: where the backup cipher pass comes from, decided before anything is written. <old>.pgbackrest first;
# else the file <old> names in ENGAZ_PGBACKREST_ENV, and when that is gone too, refuse (has_key first, so set -e never
# stops on a missing key). No source at all (M0, decision C17): a new pass below.
pgbackrest_src=''
if [ -n "$old" ]; then
  if [ -f "$old.pgbackrest" ]; then
    pgbackrest_src="$old.pgbackrest"
  elif has_key ENGAZ_PGBACKREST_ENV "$old" && [ -n "$(value_of ENGAZ_PGBACKREST_ENV "$old")" ]; then
    named=$(value_of ENGAZ_PGBACKREST_ENV "$old")
    if [ ! -f "$named" ]; then
      echo "$old names $named as its pgBackRest file, and neither it nor $old.pgbackrest exists: a new backup cipher pass cannot read the repo that exists. Put the file back and run again" >&2
      exit 2
    fi
    pgbackrest_src=$named
  fi
fi
# Review m12: Compose reads a relative env_file path from infra/server/, not from here, so the path is absolute.
out_abs="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"

old_master=''
for key in $KEYS; do
  if [ -n "$old" ] && has_key "$key" "$old"; then value=$(value_of "$key" "$old"); else value=$(fresh "$key"); fi
  case $key in
    PS_JWT_SECRET_B64URL) if [ "$rotate_jwt" = 1 ]; then value=$(b64url 32); fi ;;
    SYNC_FILE_KEY_HEX) if [ "$rotate_master" = 1 ]; then
      old_master=$value
      value=$(hex 32)
    fi ;;
    SYNC_FILE_KEY_PREVIOUS_HEX) if [ -n "$old_master" ]; then value=$old_master${value:+,$value}; fi ;;
    CORS_ORIGINS) if [ -n "$cors" ]; then value=$cors; fi ;;
    AUTH_RATE_LIMIT_PER_MINUTE) if [ -n "$rate" ]; then value=$rate; fi ;;
    ENGAZ_BACKUP_DIR) if [ -n "$backup_dir" ]; then value=$backup_dir; fi ;;
    ENGAZ_PGBACKREST_ENV) value="$out_abs.pgbackrest" ;;
  esac
  printf '%s=%s\n' "$key" "$value" >>"$out"
done
# Every other key of the old file stays as it was (ENGAZ_RELEASE, a key a later milestone adds, an M0 leftover).
if [ -n "$old" ]; then
  known=" $(printf '%s' "$KEYS" | tr '\n' ' ') "
  (grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$old" || true) | while IFS= read -r line; do
    case $known in
      *" ${line%%=*} "*) ;;
      *) printf '%s\n' "$line" >>"$out" ;;
    esac
  done
fi
# The backup cipher pass and repo2 stay: a new pass cannot read the backups the repo already holds.
if [ -n "$pgbackrest_src" ]; then cat "$pgbackrest_src" >"$out.pgbackrest"; else : >"$out.pgbackrest"; fi
has_key PGBACKREST_REPO1_CIPHER_PASS "$out.pgbackrest" || printf 'PGBACKREST_REPO1_CIPHER_PASS=%s\n' "$(hex 32)" >>"$out.pgbackrest"

echo "wrote $out and $out.pgbackrest (mode 600) with these keys:"
cut -d= -f1 "$out" "$out.pgbackrest" | paste -sd' ' -
if [ "$rotate_master" = 1 ]; then
  echo 'SYNC_FILE_KEY_HEX is new and the old one leads SYNC_FILE_KEY_PREVIOUS_HEX: see the ids with master-key.sh ids (RUNBOOK.md)'
fi
