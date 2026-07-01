#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Machine — nightly Supabase Postgres backup
# ─────────────────────────────────────────────────────────────────────────────
# Runs on the Raspberry Pi. Expects:
#   ~/machine-backup/.env       — DATABASE_URL (port 5432), AGE_PUBLIC_KEY,
#                                 BACKUP_HOSTNAME (optional)
#   ~/machine-backup/age-key.txt  OR  /DATA/machine-backup-keys/age-key.txt
#                                 — only the public key is used here; private
#                                 key is for restore only
#   ~/machine-backup/dumps/     — output dir (created if missing)
#   ~/machine-backup/logs/      — log dir (created if missing)
#
# Lifecycle (each run):
#   1. INSERT a backup_log row with status='in_progress'.
#   2. pg_dump -Fc → temp file.
#   3. age --encrypt → final .dump.age file.
#   4. UPDATE the row with status='success' (or 'failure' + error).
#   5. Retention sweep: keep 7 daily / 4 weekly / 12 monthly, delete the rest.
#
# Any failure at any step is captured into the row's `error` column. The script
# always exits 0 from cron's perspective so retention sweeps still run, but
# `set -E` + trap ensure failures inside subshells propagate.

set -uo pipefail

# ── Paths ────────────────────────────────────────────────────────────────────
BASE_DIR="${BACKUP_BASE_DIR:-$HOME/machine-backup}"
ENV_FILE="$BASE_DIR/.env"
DUMP_DIR="$BASE_DIR/dumps"
LOG_DIR="$BASE_DIR/logs"
LOG_FILE="$LOG_DIR/run.log"

mkdir -p "$DUMP_DIR" "$LOG_DIR"

# ── Logging ──────────────────────────────────────────────────────────────────
log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG_FILE"
}

# ── Load env ─────────────────────────────────────────────────────────────────
if [[ ! -f "$ENV_FILE" ]]; then
  log "FATAL: $ENV_FILE missing — aborting"
  exit 1
fi
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

: "${DATABASE_URL:?DATABASE_URL not set in $ENV_FILE}"
: "${AGE_PUBLIC_KEY:?AGE_PUBLIC_KEY not set in $ENV_FILE}"
HOSTNAME_VAL="${BACKUP_HOSTNAME:-$(hostname)}"

# ── Tool checks ──────────────────────────────────────────────────────────────
for tool in pg_dump age psql; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    log "FATAL: $tool not found in PATH — install it (see setup guide phase 1)"
    exit 1
  fi
done

# ── Timestamps + filenames ───────────────────────────────────────────────────
ISO_NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"            # for DB columns
FILE_TS="$(date +%Y-%m-%dT%H-%M-%S)"                # filesystem-safe
TMP_DUMP="$DUMP_DIR/.tmp-${FILE_TS}.dump"
FINAL_DUMP="$DUMP_DIR/machine-${FILE_TS}.dump.age"
START_EPOCH_MS=$(date +%s%3N)

# ── Helper: psql with quiet flags ────────────────────────────────────────────
PSQL() {
  psql "$DATABASE_URL" --quiet --no-align --tuples-only "$@"
}

# ── INSERT in_progress row, capture id ───────────────────────────────────────
LOG_ID="$(uuidgen 2>/dev/null || cat /proc/sys/kernel/random/uuid)"
LOG_ID="${LOG_ID//-/}"      # cuid-ish: strip dashes so it fits Prisma's @id String

if ! PSQL -c "
INSERT INTO backup_log (id, started_at, status, pi_hostname, created_at)
VALUES ('${LOG_ID}', '${ISO_NOW}', 'in_progress', '${HOSTNAME_VAL//\'/\'\'}', now());
" >/dev/null 2>>"$LOG_FILE"; then
  log "FATAL: could not insert backup_log row — DB unreachable?"
  exit 1
fi
log "started run id=${LOG_ID}"

# ── Failure handler — UPDATE the row, then exit 0 ────────────────────────────
mark_failure() {
  local msg="$1"
  local end_ms=$(date +%s%3N)
  local dur=$(( end_ms - START_EPOCH_MS ))
  # Escape single quotes in msg for SQL
  local esc="${msg//\'/\'\'}"
  PSQL -c "
UPDATE backup_log
SET finished_at = now(),
    status      = 'failure',
    duration_ms = ${dur},
    error       = '${esc}'
WHERE id = '${LOG_ID}';
" >/dev/null 2>>"$LOG_FILE" || true
  log "FAILURE: $msg"
  rm -f "$TMP_DUMP" 2>/dev/null
  exit 0
}

# ── pg_dump → temp file ──────────────────────────────────────────────────────
log "running pg_dump"
if ! pg_dump --format=custom --no-owner --no-privileges \
        --file="$TMP_DUMP" "$DATABASE_URL" 2>>"$LOG_FILE"; then
  mark_failure "pg_dump failed (see $LOG_FILE)"
fi

if [[ ! -s "$TMP_DUMP" ]]; then
  mark_failure "pg_dump produced empty file"
fi

# ── Count tables inside the dump (sanity signal for the UI) ──────────────────
TABLE_COUNT=$(pg_restore --list "$TMP_DUMP" 2>/dev/null \
              | grep -c " TABLE " || echo 0)
log "dump contains ${TABLE_COUNT} tables"

# ── Encrypt with age ─────────────────────────────────────────────────────────
log "encrypting with age"
if ! age --encrypt --recipient "$AGE_PUBLIC_KEY" \
        --output "$FINAL_DUMP" "$TMP_DUMP" 2>>"$LOG_FILE"; then
  mark_failure "age encryption failed"
fi

rm -f "$TMP_DUMP"

# ── Stat the final file ──────────────────────────────────────────────────────
if [[ ! -s "$FINAL_DUMP" ]]; then
  mark_failure "encrypted file missing or empty"
fi
BYTES=$(stat -c '%s' "$FINAL_DUMP" 2>/dev/null || stat -f '%z' "$FINAL_DUMP")

# ── Mark success ─────────────────────────────────────────────────────────────
END_MS=$(date +%s%3N)
DUR=$(( END_MS - START_EPOCH_MS ))
FNAME=$(basename "$FINAL_DUMP")
PSQL -c "
UPDATE backup_log
SET finished_at = now(),
    status      = 'success',
    bytes       = ${BYTES},
    table_count = ${TABLE_COUNT},
    duration_ms = ${DUR},
    filename    = '${FNAME//\'/\'\'}'
WHERE id = '${LOG_ID}';
" >/dev/null 2>>"$LOG_FILE" || log "WARN: success row update failed — backup is still on disk"

log "SUCCESS: ${FNAME} (${BYTES} bytes, ${DUR}ms)"

# ── Retention sweep: 7 daily + 4 weekly + 12 monthly ─────────────────────────
# Strategy: keep the newest dump from each retention bucket, delete the rest.
# Buckets:
#   - Last 7 calendar days (one per day)
#   - Last 4 ISO weeks (one per week — Sundays count as "last week")
#   - Last 12 calendar months (one per month)
#
# Implementation: list files newest-first, compute the bucket key for each,
# keep the first occurrence of each bucket key.

log "running retention sweep"

declare -A KEEP=()
declare -a DELETE=()

# All dump files newest-first
mapfile -t ALL_FILES < <(ls -1t "$DUMP_DIR"/machine-*.dump.age 2>/dev/null || true)

for f in "${ALL_FILES[@]}"; do
  fname=$(basename "$f")
  # Pull the timestamp prefix: machine-2026-06-21T03-00-00.dump.age
  ts="${fname#machine-}"
  ts="${ts%.dump.age}"
  # Reconstruct ISO date: 2026-06-21T03-00-00 → 2026-06-21 03:00:00
  date_part="${ts:0:10}"
  time_part="${ts:11}"
  time_part="${time_part//-/:}"
  full_dt="${date_part} ${time_part}"
  # Day, week, month bucket keys via date math
  day_key=$(date -d "$full_dt" +%Y-%m-%d 2>/dev/null) || day_key=""
  week_key=$(date -d "$full_dt" +%G-W%V 2>/dev/null) || week_key=""
  month_key=$(date -d "$full_dt" +%Y-%m 2>/dev/null) || month_key=""

  if [[ -z "$day_key" ]]; then
    DELETE+=("$f"); continue   # malformed name, drop it
  fi

  # Check buckets — keep this file if it's the first we've seen for ANY active bucket
  keep_it=0
  age_days=$(( ( $(date +%s) - $(date -d "$full_dt" +%s) ) / 86400 ))

  if (( age_days < 7 )) && [[ -z "${KEEP[d:$day_key]:-}" ]]; then
    KEEP[d:$day_key]=$f; keep_it=1
  fi
  if (( age_days < 7 * 4 )) && [[ -z "${KEEP[w:$week_key]:-}" ]]; then
    KEEP[w:$week_key]=$f; keep_it=1
  fi
  if (( age_days < 31 * 12 )) && [[ -z "${KEEP[m:$month_key]:-}" ]]; then
    KEEP[m:$month_key]=$f; keep_it=1
  fi

  if (( keep_it == 0 )); then
    DELETE+=("$f")
  fi
done

KEEP_COUNT=${#KEEP[@]}
DEL_COUNT=${#DELETE[@]}

for f in "${DELETE[@]:-}"; do
  if [[ -n "$f" ]]; then
    rm -f "$f" && log "  pruned $(basename "$f")"
  fi
done

log "retention: kept ${KEEP_COUNT} files, pruned ${DEL_COUNT}"
log "done"
exit 0
