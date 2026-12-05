"""Stress test: 55 courses, 30 books, odd/HTML Bangla names, null fields, and slow/failing RPCs.
Runs in real Chromium (or BROWSER=firefox|webkit) against local smc-site/ over https://smc.test/
with Supabase fully mocked (no network, never production).
"""
import json
import os
import re
import sys
import time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.dirname(__file__))
from _browser import CORS_HEADERS, OVERFLOW_JS, launch_browser, require_browser, route_local_site

ENGINE, CHROME = require_browser('browser_stress')
from playwright.sync_api import sync_playwright

DEP = os.path.join(ROOT, 'smc-site')
ORIGIN = 'https://smc.test'

ODD_NAMES = [
    'SSC 2027 গণিত <img src=x onerror="window.__xss=1"> "স্পেশাল" & ব্যাচ',
    'অতি দীর্ঘ কোর্সের নাম — অধ্যায় ১ থেকে অধ্যায় ১৭ পর্যন্ত সম্পূর্ণ বোর্ড প্রশ্ন সমাধান ও মডেল টেস্ট সিরিজ ২০২৭',
    "HSC'27 Physics & Higher Math (বাংলা + English) / 100% Live",
]

COURSES = [
    {
        'id': f'c-{i}',
        'title': ODD_NAMES[i % len(ODD_NAMES)] + f' #{i + 1}',
        'cat': 'SSC 2027' if i % 2 == 0 else 'HSC 2027',
        'price': 0 if i % 10 == 0 else 1500 + (i * 50),
        'old_price': 3000 + (i * 50),
        'lectures': 40 + i,
        'duration': '৬ মাস' if i % 3 else None,
        'teacher': None if i % 7 == 0 else 'Shafik Sir <script>window.__xss=2</script>',
        'status': 'published',
    }
    for i in range(55)
]

BOOKS = [
    {
        'id': f'bk-{i}',
        'title': ODD_NAMES[i % len(ODD_NAMES)] + f' বই #{i + 1}',
        'subtitle': None if i % 4 == 0 else 'সংক্ষিপ্ত গাইড ও অনুশীলনী',
        'price': 350 + (i * 10),
        'old_price': 500 + (i * 10),
        'status': 'pub',
        'cover': '',
        'color_a': '#ea3a49',
        'color_b': '#6e1a2a',
        'symbol': '∑',
    }
    for i in range(30)
]

PUBLIC_SITE = {
    'settings': {'contact': {'shipInside': 60, 'shipOutside': 120}, 'payment': {}},
    'courses': COURSES,
    'books': BOOKS,
    'routine': [],
}


def run_stress(browser, width):
    errs = []
    results = []
    ok = lambda c, m: results.append((bool(c), m))

    def sb(route):
        req = route.request
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS_HEADERS)
        path = re.sub(r'^https://[^/]+', '', req.url).split('?', 1)[0]
        # Simulate slow mobile network (350ms)
        time.sleep(0.35)
        J = lambda data, st=200: route.fulfill(
            status=st, content_type='application/json', headers=CORS_HEADERS, body=json.dumps(data)
        )
        if 'get_public_site' in path:
            return J(PUBLIC_SITE)
        if 'gw_public_config' in path:
            return J({'error': 'upstream_timeout'}, st=500)
        return J([])

    ctx = browser.new_context(viewport={'width': width, 'height': 844})
    route_local_site(ctx, DEP, host='smc.test')
    ctx.route(re.compile(r'^https://[^/]*supabase\.co/.*'), sb)

    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:160]))
    pg.on('console', lambda m: errs.append('console: ' + m.text[:140]) if m.type == 'error' and 'ERR_FAILED' not in m.text and '500' not in m.text else None)

    pg.goto(ORIGIN + '/index.html', wait_until='load')
    pg.wait_for_timeout(1600)

    xss = pg.evaluate('() => Boolean(window.__xss)')
    ok(not xss, 'zero XSS execution with HTML/script payloads in 55 courses & 30 books')

    ov = pg.evaluate(OVERFLOW_JS)
    ok(ov['sw'] <= ov['W'] + 1 and not ov['off'], f'no horizontal overflow under long Bangla names {ov if ov["off"] else ""}')

    # Navigate to #courses and #books to render full lists
    for h in ('#courses', '#books'):
        pg.evaluate(f"location.hash='{h}'")
        pg.wait_for_timeout(500)
        ov_h = pg.evaluate(OVERFLOW_JS)
        ok(ov_h['sw'] <= ov_h['W'] + 1 and not ov_h['off'], f'{h} has no overflow with 55 courses / 30 books {ov_h if ov_h["off"] else ""}')

    ctx.close()
    return results, sorted(set(errs))


FAILED = 0
with sync_playwright() as p:
    browser = launch_browser(p, ENGINE, CHROME)
    for w in (360, 1280):
        res, errs = run_stress(browser, w)
        bad = [m for c, m in res if not c]
        FAILED += len(bad) + len(errs)
        print(f'--- stress ({ENGINE}) {w}px: {len(res) - len(bad)}/{len(res)} ok')
        for m in bad:
            print('   FAIL', m)
        for e in errs:
            print('   ERR', e.encode('ascii', 'replace').decode())
    browser.close()

if FAILED:
    sys.exit(1)
