#!/usr/bin/env bash
# Throw-away Postgres: stub + step1..step52, then the abuse-guard tests. Never point at a real project.
#   PGHOST=/tmp PGPORT=5544 PGUSER=postgres sql/_tests_step52/run_scratch.sh
set -uo pipefail
DB=${SCRATCH_DB:-smc_step52_scratch}
HERE="$(cd "$(dirname "$0")" && pwd)"; SQL="$(dirname "$HERE")"
P="psql -q -v ON_ERROR_STOP=0"
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
$P -d postgres -c "create database $DB" || exit 1
$P -d "$DB" -f "$SQL/_tests_step47/00_supabase_stub.sql" >/dev/null 2>&1
cd "$SQL"
for f in $(ls step*.sql | sort -V); do
  out=$($P -d "$DB" -f "$f" 2>&1 | grep -i "error" | head -2)
  [ -n "$out" ] && [ "$f" != step24_content_protection.sql ] && echo "note: $f: $out"
done
rc=0
echo "=== step52 abuse guards ==="
res=$($P -d "$DB" -f "$HERE/01_abuse_guards.sql" 2>&1 | grep -E " (PASS|FAIL) ")
echo "$res"
echo "$res" | grep -q " FAIL " && rc=1
[ "$(echo "$res" | grep -c ' PASS ')" -ge 11 ] || { echo "FAIL: fewer than 11 step52 checks passed"; rc=1; }
echo "=== idempotency: apply step52 a second time, then order + track still work ==="
$P -d "$DB" -v ON_ERROR_STOP=1 -f "$SQL/step52_order_abuse_guards.sql" >/dev/null 2>&1 && echo "PASS: step52 re-run is clean" || { echo "FAIL: step52 re-run"; rc=1; }
exit $rc
