#!/usr/bin/env bash
# Release gate (v35 Part 6). Needs: node >= 22, python3, and jsdom: run `npm install` once in this folder.
#  1. jsdom must be installed. A missing jsdom FAILS the gate here; the behaviour tests never skip silently.
#  2. Behaviour tests: they run the real code (edge function, dashboard exam page and exam screen, admin exam page,
#     XLSX importer, page guards, redirect) in Node + jsdom, and static SQL/header checks in Python. No network.
#  3. Cutover and static checks (tests/phase4/check_cutover.py). It re-runs part 2 as its section G, and its
#     Selenium browser section is skipped when selenium is not installed.
#  3b. Browser smoke with Playwright (tests/phase4/browser_check.py), only when CHROME_BIN is set.
#  4. SQL: sql/_tests_step47, sql/_tests_step50 (payments) and sql/_tests_step51 (exam engine) on a scratch PostgreSQL, only when PGHOST is set. Never point it at production.
set -euo pipefail
cd "$(dirname "$0")"

if ! node -e "require.resolve('jsdom')" >/dev/null 2>&1; then
  echo "FAIL: jsdom is not installed. Run 'npm install' in $(pwd), then run this again."
  exit 1
fi

echo "=== behaviour tests (Node + jsdom + Python, no network) ==="
node --no-warnings tests/phase5/test_media_sign.mjs
node --no-warnings tests/phase5/test_imgbb_upload.mjs
node --no-warnings tests/phase5/test_admin_xlsx.mjs
node --no-warnings tests/phase5/test_pages.mjs
node --no-warnings tests/phase5/test_student_exams.mjs
node --no-warnings tests/phase5/test_exam_screen.mjs
node --no-warnings tests/phase5/test_admin_exams.mjs
node --no-warnings tests/phase5/test_mcq_redirect.mjs
node --no-warnings tests/phase5/test_security_and_sql.mjs
python3 tests/phase5/test_static.py

echo "=== cutover & static checks (also re-runs the behaviour tests as section G) ==="
python3 tests/phase4/check_cutover.py

if [ -n "${CHROME_BIN:-}" ]; then
  echo "=== browser smoke (Playwright, Chromium at CHROME_BIN) ==="
  python3 tests/phase4/browser_check.py
else
  echo "SKIP browser smoke: set CHROME_BIN to a Chromium binary to run tests/phase4/browser_check.py"
fi

if [ -n "${PGHOST:-}" ]; then
  echo "=== SQL: step47 on a scratch database ==="
  sql/_tests_step47/run_scratch.sh
  echo "=== SQL: step50 payment hardening on a scratch database ==="
  sql/_tests_step50/run_scratch.sh
  echo "=== SQL: step51 exam engine on a scratch database ==="
  sql/_tests_step51/run_scratch.sh
  echo "=== SQL: step52 order abuse guards on a scratch database ==="
  sql/_tests_step52/run_scratch.sh
  echo "=== SQL: step53 audit & integrity fixes on a scratch database ==="
  sql/_tests_step53/run_scratch.sh
  echo "=== SQL: step54 advisor security & performance cleanup on a scratch database ==="
  sql/_tests_step54/run_scratch.sh
else
  echo "SKIP SQL: set PGHOST / PGPORT / PGUSER to a scratch PostgreSQL to run sql/_tests_step47, step50, step51, step52, step53, and step54"
fi

echo "=== All automated checks passed! ==="
