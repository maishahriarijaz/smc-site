# tests/phase3 - retired UI harness (NOT part of the gate)

`e2e_admin.py` is only a shared fake-Supabase harness. `ui_simple.py`, `ui_phone.py` and `ui_pay.py` import it and
load `smc-site/admin/index.html` as ONE inlined document. The admin page is now split into modules (`config.js`, imports
with `?v=` cache-busters), so those scripts time out waiting for a page that never finishes loading.

They are **not run by `run_tests.sh` and must not be counted as coverage.** Real phone-size and flow coverage needs a
new harness that serves the whole `smc-site/` folder (not just index.html) and mocks `/rest/v1/rpc` and `/auth/v1`.
