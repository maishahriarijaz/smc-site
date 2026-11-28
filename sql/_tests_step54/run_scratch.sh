#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${PGDATABASE:-smc_scratch_54}"
dropdb --if-exists "$DB"
createdb "$DB"
export PGDATABASE="$DB"
./sql/build_all.sh | psql -v ON_ERROR_STOP=1 -q
psql -v ON_ERROR_STOP=1 -f sql/_tests_step54/01_advisor_fixes.sql
# Re-run step54 to prove idempotence
psql -v ON_ERROR_STOP=1 -q -f sql/step54_advisor_security_and_perf.sql
psql -v ON_ERROR_STOP=1 -f sql/_tests_step54/01_advisor_fixes.sql
dropdb --if-exists "$DB"
