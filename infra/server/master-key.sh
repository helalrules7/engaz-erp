#!/usr/bin/env bash
# The master key after a rotation (D1, review I2). The API keeps every key of SYNC_FILE_KEY_PREVIOUS_HEX (newest first)
# for sync-file import and escrow copies, and a key may leave that list only when no device needs it any more.
#   master-key.sh ids <env-file>                                         the id of the current key, then of each previous
#   master-key.sh end-sessions <env-file> <key-id> --project <project>   ends the sessions of web and desktop devices still on that key (D-R1)
#   master-key.sh drop <env-file> <key-id> --project <project>           takes that previous key out, after the check
# A key is named by its id, never printed: the first 16 hex of SHA-256 over "engaz-master-key-id-v1:<key>", as
# apps/api/src/master-keys.ts. end-sessions and drop run master-keys.mjs in the stack's migrate service (the database
# owner). drop refuses unless the check prints "no device needs master key <id>" (an exit code alone is not enough,
# review N3) and while any device still needs the key (RUNBOOK.md). Restart the API after a drop.
set -euo pipefail
unset CDPATH
umask 077
HERE=$(cd "$(dirname "$0")" && pwd)

usage() {
  sed -n '2,10p' "$0" >&2
  exit 2
}
value_of() { grep -E "^$1=" "$2" | tail -n 1 | cut -d= -f2-; }
# printf is a shell builtin: a key reaches openssl on stdin, never on a command line.
key_id() { printf 'engaz-master-key-id-v1:%s' "$1" | tr 'A-F' 'a-f' | openssl dgst -sha256 -r | cut -c1-16; }

mode=${1:-}
[ "$mode" = ids ] || [ "$mode" = end-sessions ] || [ "$mode" = drop ] || usage
shift
env_file=${1:-}
[ -f "$env_file" ] || { echo "no such file: $env_file" >&2; exit 2; }
shift
previous=''
if grep -qE '^SYNC_FILE_KEY_PREVIOUS_HEX=' "$env_file"; then previous=$(value_of SYNC_FILE_KEY_PREVIOUS_HEX "$env_file" | tr ',' ' '); fi

if [ "$mode" = ids ]; then
  echo "current $(key_id "$(value_of SYNC_FILE_KEY_HEX "$env_file")")"
  for key in $previous; do echo "previous $(key_id "$key")"; done
  exit 0
fi

id=${1:-}
[ -n "$id" ] || usage
shift
project=''
while [ $# -gt 0 ]; do
  case $1 in
    --project) project=${2:?}; shift 2 ;;
    *) usage ;;
  esac
done
[ -n "$project" ] || { echo '--project is required' >&2; exit 2; }
keep='' found=0
for key in $previous; do
  if [ "$(key_id "$key")" = "$id" ]; then found=1; else keep=${keep:+$keep,}$key; fi
done
[ "$found" = 1 ] || { echo "SYNC_FILE_KEY_PREVIOUS_HEX in $env_file holds no key with id $id (see: master-key.sh ids)" >&2; exit 2; }
cli() {
  docker compose -p "$project" -f "$HERE/docker-compose.yaml" --env-file "$env_file" --profile tools \
    run --rm --no-deps -T migrate node dist/master-keys.mjs "$@"
}

if [ "$mode" = end-sessions ]; then
  # D-R1 (review N1): an active web or desktop device never meets a password login while its session works, so end its
  # refresh sessions with the quiet reason of a user disable. The env file stays as it is.
  cli end-sessions "$id"
  echo "each of those devices shows the paused banner once; after its owner signs in with the password it leaves the check"
  echo "the key stays until: master-key.sh drop $env_file $id --project $project (RUNBOOK.md, step 3a)"
  exit 0
fi

# The check (review N3): the all-clear is the exact line the CLI prints, not only an exit code, so a CLI that never ran
# (exit 0 and no output) can never drop a key. Any other answer keeps the key.
rc=0
checked=$(cli devices-on "$id") || rc=$?
checked=$(printf '%s\n' "$checked" | tr -d '\r')
printf '%s\n' "$checked"
if [ "$rc" -ne 0 ] || ! printf '%s\n' "$checked" | grep -qxF "no device needs master key $id"; then
  echo "kept: master key $id stays in SYNC_FILE_KEY_PREVIOUS_HEX until no device needs it (RUNBOOK.md)" >&2
  exit 1
fi
tmp=$(mktemp "$(dirname "$env_file")/.master-key.XXXXXX")
trap 'rm -f "$tmp"' EXIT
while IFS= read -r line || [ -n "$line" ]; do
  case $line in
    SYNC_FILE_KEY_PREVIOUS_HEX=*) printf 'SYNC_FILE_KEY_PREVIOUS_HEX=%s\n' "$keep" ;;
    *) printf '%s\n' "$line" ;;
  esac
done <"$env_file" >"$tmp"
sync
mv "$tmp" "$env_file"
echo "master key $id left SYNC_FILE_KEY_PREVIOUS_HEX; restart the API so it reads the list again:"
echo "  docker compose -p $project -f $HERE/docker-compose.yaml --env-file $env_file up -d api"
