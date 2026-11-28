"""Browser smoke test (v35 Part 6), run with Playwright instead of Selenium.

Same checks as section [E] of check_cutover.py, which needs a chromedriver. Use this when Selenium is not set up.
  CHROME_BIN=/path/to/chromium python3 tests/phase4/browser_check.py
If CHROME_BIN is not set, or Playwright is not installed, the script prints SKIP and exits 0 (no false failure).
Never run against production: it serves the local smc-site/ folder on 127.0.0.1.
"""
import http.server, threading, sys, os, re
from functools import partial

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEP = os.path.join(ROOT, 'smc-site')
VERSION = open(os.path.join(ROOT, 'VERSION'), encoding='utf-8').read().strip()
CHROME = os.environ.get('CHROME_BIN', '')

try:
    from playwright.sync_api import sync_playwright
except Exception as e:
    print('SKIP browser_check: Playwright is not installed (pip install playwright). ' + str(e)); sys.exit(0)
if not CHROME or not os.path.exists(CHROME):
    print('SKIP browser_check: set CHROME_BIN to a Chromium binary to run it.'); sys.exit(0)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=DEP))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = f'http://smc.test:{httpd.server_address[1]}'
results = []
def check(c, m):
    results.append(bool(c)); print(('  ok   ' if c else '  FAIL ') + m, flush=True)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True, args=[
        '--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP smc.test 127.0.0.1'])
    pg = b.new_page(viewport={'width': 1280, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    pg.route(re.compile(r'^https://(fonts\.(googleapis|gstatic)\.com|.*supabase\.co)/.*'), lambda r: r.abort())

    pg.goto(base + '/index.html', wait_until='load')
    check(pg.evaluate('window.SMC_BUILD') == VERSION, f'browser: public site SMC_BUILD is {VERSION}')
    check(pg.locator('a[href="mcq/"], a[href="mcq/index.html"]').count() == 0,
          'browser: public site has no MCQ link anywhere (exams are only in the student dashboard)')

    pg.goto(base + '/mcq/index.html', wait_until='load')
    pg.wait_for_url(re.compile(r'/#(exams|login)$'), timeout=5000)
    check(pg.url.endswith('/#exams') or pg.url.endswith('/#login'),
          f'browser: /mcq/ redirects to the dashboard (url={pg.url})')

    pg.goto(base + '/admin/index.html?demo=1', wait_until='load')
    pg.evaluate("var l = document.getElementById('lock-ov'); if (l) l.hidden = true;")
    lk = pg.locator('#sb-nav a.nav-mcq')
    lk.wait_for(state='visible', timeout=5000)
    check(lk.evaluate('a => a.href').endswith('/admin/mcq/'), 'browser: admin sidebar shows visible link "এক্সাম (MCQ)" -> admin/mcq/')
    lk.click()
    pg.wait_for_timeout(1500)
    check('/admin/mcq' not in pg.url and pg.url.endswith('/admin/'),
          f'browser: unsigned /admin/mcq/ goes to the /admin/ login gate (url={pg.url})')

    pg.goto(base + '/admin/mcq/index.html?demo=1', wait_until='load')
    pg.wait_for_timeout(1500)
    check('/admin/mcq' not in pg.url and pg.url.endswith('/admin/'),
          'browser: /admin/mcq/index.html?demo=1 on the configured page still needs an admin sign-in (no demo bypass)')
    check(not errs, 'browser: no uncaught JavaScript errors' + (f' — {errs[:2]}' if errs else ''))
    b.close()
httpd.shutdown()
ok = sum(results)
print(f'browser: {ok} passed, {len(results) - ok} failed')
sys.exit(0 if ok == len(results) else 1)
