#!/usr/bin/env bash
# Builds a throw-away Postgres database, applies sql/step1..step53 and runs the step53 audit/integrity tests.
# Example: PGHOST=/tmp PGPORT=5544 PGUSER=postgres sql/_tests_step53/run_scratch.sh
set -uo pipefail
DB=${SCRATCH_DB:-smc_step53_scratch}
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
echo "=== step53 audit & integrity ==="
res=$($P -d "$DB" -f "$HERE/01_audit_integrity.sql" 2>&1 | grep -E "(PASS|FAIL)")
echo "$res"
echo "$res" | grep -q "FAIL" && rc=1
[ "$(echo "$res" | grep -c 'PASS')" -ge 8 ] || { echo "FAIL: fewer than 8 step53 checks passed"; rc=1; }
echo "=== idempotency: apply step53 a second time ==="
$P -d "$DB" -v ON_ERROR_STOP=1 -f "$SQL/step53_audit_and_integrity_fixes.sql" >/dev/null 2>&1 && echo "PASS: step53 re-run is clean" || { echo "FAIL: step53 re-run"; rc=1; }
exit $rc
