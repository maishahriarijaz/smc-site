#!/usr/bin/env bash
# Release gate (v35 Part 6). Needs: node >= 22, python3, and jsdom: run `npm install` once in this folder.
#  1. jsdom must be installed. A missing jsdom FAILS the gate here; the behaviour tests never skip silently.
#  2. Behaviour tests: they run the real code (edge function, dashboard exam page and exam screen, admin exam page,
#     XLSX importer, page guards, redirect) in Node + jsdom, and static SQL/header checks in Python. No network.
#  3. Cutover and static checks (tests/phase4/check_cutover.py). It re-runs part 2 as its section G, and its
#     Selenium browser section is skipped when selenium is not installed.
#  3b. Browser smoke with Playwright (tests/phase4/browser_check.py) and the mocked-Supabase flows (tests/phase6/),
#      when CHROME_BIN is set (or BROWSER=firefox|webkit).
#  3c. Deno Edge Function check (tests/phase5/test_deno_functions.sh), when deno is in PATH.
#  4. SQL: sql/_tests_step47, step50, step51, step52, step53, and step54 on a scratch PostgreSQL, only when PGHOST is set. Never point it at production.
set -euo pipefail
cd "$(dirname "$0")"

if ! node -e "require.resolve('jsdom')" >/dev/null 2>&1; then
  echo "FAIL: jsdom is not installed. Run 'npm install' in $(pwd), then run this again."
  exit 1
fi

# 0. Line endings: every text file must be LF (CRLF breaks the #! line of the shell scripts). .ps1 and CSV fixtures are exempt.
crlf_files=$(grep -rIl $'\r' . --exclude-dir=node_modules --exclude-dir=.git --exclude='*.ps1' --exclude='*.csv' || true)
if [ -n "$crlf_files" ]; then
  echo "FAIL: CRLF line endings found (convert with: sed -i 's/\r$//' <file>, see .gitattributes):"
  echo "$crlf_files"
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

if [ -n "${CHROME_BIN:-}" ] || [ "${BROWSER:-}" = "firefox" ] || [ "${BROWSER:-}" = "webkit" ]; then
  if [ -n "${CHROME_BIN:-}" ]; then
    echo "=== browser smoke (Playwright, Chromium at CHROME_BIN) ==="
    python3 tests/phase4/browser_check.py
    echo "=== browser flows with a mocked Supabase (student dashboard + exam, admin modules, MCQ export; 360-1280px) ==="
    python3 tests/phase6/browser_student.py
    python3 tests/phase6/browser_admin.py
    python3 tests/phase6/browser_mcq_export.py
  fi
  echo "=== extended browser flows (checkout + payment gateway, admin saves, MCQ xlsx import, stress) ==="
  python3 tests/phase6/browser_checkout.py
  python3 tests/phase6/browser_admin_saves.py
  python3 tests/phase6/browser_mcq_import.py
  python3 tests/phase6/browser_stress.py
else
  echo "SKIP browser smoke: set CHROME_BIN (or BROWSER=firefox|webkit) to run Playwright suites"
fi

./tests/phase5/test_deno_functions.sh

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
