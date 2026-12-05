#!/usr/bin/env bash
# Builds a throw-away Postgres database, applies sql/step1..step54 and runs the step54 advisor tests.
# Needs a scratch PostgreSQL server (psql on PATH). Example:
#   PGHOST=/tmp PGPORT=5544 PGUSER=postgres sql/_tests_step54/run_scratch.sh
# Never point it at a real project: it DROPs and recreates the database named below.
set -uo pipefail
DB=${SCRATCH_DB:-smc_step54_scratch}
HERE="$(cd "$(dirname "$0")" && pwd)"; SQL="$(dirname "$HERE")"
P="psql -q -v ON_ERROR_STOP=0"
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
$P -d postgres -c "create database $DB" || exit 1
$P -d "$DB" -f "$SQL/_tests_step47/00_supabase_stub.sql" >/dev/null 2>&1
cd "$SQL"
for f in $(ls step*.sql | sort -V); do
  out=$($P -d "$DB" -f "$f" 2>&1 | grep -i "error" | head -2)
  # step24 needs Supabase storage; it complains on a plain Postgres
  [ -n "$out" ] && [ "$f" != step24_content_protection.sql ] && echo "note: $f: $out"
done
rc=0
echo "=== step54 advisor security & performance ==="
res=$($P -d "$DB" -f "$HERE/01_advisor_fixes.sql" 2>&1 | grep -E "PASS|FAIL" | sed 's/^psql:[^ ]* NOTICE:  //')
echo "$res"
echo "$res" | grep -q "FAIL" && rc=1
[ "$(echo "$res" | grep -c 'PASS')" -eq 6 ] || { echo "FAIL: expected 6 step54 checks to pass"; rc=1; }
echo "=== idempotency: apply step54 a second time, then re-check ==="
$P -d "$DB" -v ON_ERROR_STOP=1 -f "$SQL/step54_advisor_security_and_perf.sql" >/dev/null 2>&1 && echo "PASS: step54 re-run is clean" || { echo "FAIL: step54 re-run"; rc=1; }
res2=$($P -d "$DB" -f "$HERE/01_advisor_fixes.sql" 2>&1 | grep -E "PASS|FAIL")
[ "$(echo "$res2" | grep -c 'PASS')" -eq 6 ] && ! echo "$res2" | grep -q FAIL && echo "PASS: all 6 checks still hold after re-run" || { echo "FAIL: checks after re-run"; rc=1; }
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
exit $rc
