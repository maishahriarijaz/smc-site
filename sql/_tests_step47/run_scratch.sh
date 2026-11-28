#!/usr/bin/env bash
# Builds a throw-away Postgres database with a Supabase-like stub, applies sql/step1..step47 and runs the step47 tests.
# Needs a local PostgreSQL server you can create databases on (psql on PATH). Example:
#   PGHOST=/tmp PGPORT=5544 PGUSER=postgres ./run_scratch.sh
# Never point it at a real project: it DROPs and recreates the database named below.
set -uo pipefail
DB=${SCRATCH_DB:-smc_step47_scratch}
HERE="$(cd "$(dirname "$0")" && pwd)"; SQL="$(dirname "$HERE")"
P="psql -q -v ON_ERROR_STOP=0"
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
$P -d postgres -c "create database $DB" || exit 1
$P -d "$DB" -f "$HERE/00_supabase_stub.sql" >/dev/null
cd "$SQL"
files=$(python3 - <<'PY'
import re, os
fs = []
for f in os.listdir('.'):
    m = re.match(r'step(\d+)([a-z]?)_', f)
    if m: fs.append((int(m.group(1)), m.group(2), f))
print(' '.join(f for _, _, f in sorted(fs)))
PY
)
for f in $files; do
  out=$($P -d "$DB" -f "$f" 2>&1 | grep -i "error" | head -2)
  # step24 (needs Supabase storage) are expected to complain on a plain Postgres
  [ -n "$out" ] && echo "note: $f: $out"
done
echo "=== step47 tests ==="
$P -d "$DB" -v ON_ERROR_STOP=1 -f "$HERE/01_scheduled_audience.sql" 2>&1 | grep -E "PASS|FAIL|ERROR" | sed 's/^psql:[^ ]* //'
rc=${PIPESTATUS[0]}
echo "=== idempotency: apply step47 a second time ==="
$P -d "$DB" -v ON_ERROR_STOP=1 -f "$SQL/step47_v35_scheduled_exams.sql" >/dev/null 2>&1 && echo "PASS: step47 re-run is clean" || { echo "FAIL: step47 re-run"; rc=1; }
exit $rc
