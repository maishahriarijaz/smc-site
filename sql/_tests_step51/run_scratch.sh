#!/usr/bin/env bash
# Builds a throw-away Postgres database with a Supabase-like stub, applies sql/step1..step51 and runs the exam-engine tests.
# Needs a local PostgreSQL server you can create databases on. Example:
#   PGHOST=/tmp PGPORT=5544 PGUSER=postgres sql/_tests_step51/run_scratch.sh
# Never point it at a real project: it DROPs and recreates the database named below.
set -uo pipefail
DB=${SCRATCH_DB:-smc_step51_scratch}
HERE="$(cd "$(dirname "$0")" && pwd)"; SQL="$(dirname "$HERE")"
P="psql -q -v ON_ERROR_STOP=0"
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
$P -d postgres -c "create database $DB" || exit 1
$P -d "$DB" -f "$SQL/_tests_step47/00_supabase_stub.sql" >/dev/null 2>&1
cd "$SQL"
for f in $(ls step*.sql | sort -V); do
  out=$($P -d "$DB" -f "$f" 2>&1 | grep -i "error" | head -2)
  # step24 needs Supabase storage and is expected to complain on a plain Postgres
  [ -n "$out" ] && [ "$f" != step24_content_protection.sql ] && echo "note: $f: $out"
done
rc=0
echo "=== step51 exam engine ==="
res=$($P -d "$DB" -f "$HERE/01_exam_hardening.sql" 2>&1 | grep -E " (PASS|FAIL) ")
echo "$res"
echo "$res" | grep -q " FAIL " && rc=1
[ "$(echo "$res" | grep -c ' PASS ')" -ge 11 ] || { echo "FAIL: fewer than 11 step51 checks passed"; rc=1; }
echo "=== idempotency: apply step51 a second time ==="
$P -d "$DB" -v ON_ERROR_STOP=1 -f "$SQL/step51_exam_hardening.sql" >/dev/null 2>&1 && echo "PASS: step51 re-run is clean" || { echo "FAIL: step51 re-run"; rc=1; }
exit $rc
