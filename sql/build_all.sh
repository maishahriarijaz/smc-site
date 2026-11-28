#!/usr/bin/env bash
# Joins the numbered SQL steps, in the right order, into ONE file you can paste into the Supabase SQL editor.
#   ./sql/build_all.sh                  -> deploy/ALL_STEPS.sql  (fresh install)
#   ./sql/build_all.sh --with-cleanup   -> also step17 + step49 (a database that once loaded the old demo seed)
# Every step is idempotent, so re-running the result is safe. Test folders are never included.
set -euo pipefail
cd "$(dirname "$0")"
OUT="../deploy/ALL_STEPS.sql"
mkdir -p "$(dirname "$OUT")"
CLEAN=0; [ "${1:-}" = "--with-cleanup" ] && CLEAN=1
: > "$OUT"
for f in $(ls step*.sql | sort -V); do
  case "$f" in
    step17_*|step49_*) [ "$CLEAN" = 1 ] || continue ;;
  esac
  printf '\n-- ======== %s ========\n' "$f" >> "$OUT"
  cat "$f" >> "$OUT"
  # step32 inserts the footer text defaults; step13 must be re-run after it (see step32 header)
  if [ "$f" = step32_public_content_defaults.sql ]; then
    printf '\n-- ======== step13_footer_defaults.sql (re-run after step32) ========\n' >> "$OUT"
    cat step13_footer_defaults.sql >> "$OUT"
  fi
done
echo "wrote $OUT ($(wc -c < "$OUT") bytes)"
