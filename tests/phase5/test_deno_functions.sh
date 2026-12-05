#!/usr/bin/env bash
# Type-check & syntax-check the Supabase Edge Functions under real Deno (not Node).
# Prints SKIP and exits 0 if deno is not installed.
set -euo pipefail
cd "$(dirname "$0")/../.."

if ! command -v deno >/dev/null 2>&1; then
  echo "SKIP deno edge functions: deno is not installed in PATH"
  exit 0
fi

echo "=== Deno check: supabase/functions/ ==="
deno check --no-lock supabase/functions/media-sign/index.ts
deno check --no-lock supabase/functions/imgbb-upload/index.ts
echo "  ok   media-sign & imgbb-upload passed deno check"
