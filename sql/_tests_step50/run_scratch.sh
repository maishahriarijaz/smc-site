#!/usr/bin/env bash
# Builds a throw-away Postgres database with a Supabase-like stub, applies sql/step1..step50 and runs the payment tests
# (step39 split, step42 flows, step50 hardening). Needs a local PostgreSQL server you can create databases on. Example:
#   PGHOST=/tmp PGPORT=5544 PGUSER=postgres sql/_tests_step50/run_scratch.sh
# Never point it at a real project: it DROPs and recreates the database named below.
set -uo pipefail
DB=${SCRATCH_DB:-smc_step50_scratch}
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
echo "=== step39 payment/order split ==="
$P -d "$DB" -f "$HERE/../_tests_step39/test_payment_order_split.sql" 2>&1 | grep -E "ALL STEP 39 TESTS PASSED" >/dev/null && echo "PASS: step39 tests" || { echo "FAIL: step39 tests"; rc=1; }
echo "=== step50 payment hardening ==="
res=$($P -d "$DB" -f "$HERE/01_payment_hardening.sql" 2>&1 | grep -E " (PASS|FAIL) ")
echo "$res"
echo "$res" | grep -q " FAIL " && rc=1
[ "$(echo "$res" | grep -c ' PASS ')" -ge 17 ] || { echo "FAIL: fewer than 17 step50 checks passed"; rc=1; }
echo "=== idempotency: apply step50 a second time ==="
$P -d "$DB" -v ON_ERROR_STOP=1 -f "$SQL/step50_payment_hardening.sql" >/dev/null 2>&1 && echo "PASS: step50 re-run is clean" || { echo "FAIL: step50 re-run"; rc=1; }
exit $rc
