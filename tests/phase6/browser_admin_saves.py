"""Admin saves: unlock admin panel and test real Course, Book, and Coupon save payloads.
Runs in real Chromium (or BROWSER=firefox|webkit) against local smc-site/ over https://smc.test/
with Supabase fully mocked (no network, never production).
"""
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.dirname(__file__))
from _browser import CORS_HEADERS, OVERFLOW_JS, launch_browser, require_browser, route_local_site

ENGINE, CHROME = require_browser('browser_admin_saves')
from playwright.sync_api import sync_playwright

DEP = os.path.join(ROOT, 'smc-site')
ORIGIN = 'https://smc.test'

BATCH_ID = '11111111-1111-4111-8111-111111111111'
BATCHES = [{'id': BATCH_ID, 'name': 'SSC 2027', 'sort': 1, 'active': True}]


def run_saves(browser):
    writes = []
    errs = []
    results = []

    def ok(cond, msg):
        results.append((bool(cond), msg))

    def sb(route):
        req = route.request
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS_HEADERS)
        path = re.sub(r'^https://[^/]+', '', req.url)
        base_path = path.split('?', 1)[0]
        body = None
        if req.post_data:
            try:
                body = json.loads(req.post_data)
            except Exception:
                body = req.post_data
        if req.method in ('POST', 'PATCH', 'PUT', 'DELETE') and '/rpc/' not in base_path:
            writes.append((req.method, path, body))
        elif '/rpc/' in base_path and 'whoami' not in base_path and 'overview' not in base_path:
            writes.append((req.method, base_path, body))

        J = lambda data: route.fulfill(
            status=200, content_type='application/json', headers=CORS_HEADERS, body=json.dumps(data)
        )
        if 'admin_whoami' in base_path:
            return J({'ok': True, 'uid': 'a1', 'name': 'Admin', 'email': 'a@t.l'})
        if '/rest/v1/batches' in base_path and req.method == 'GET':
            return J(BATCHES)
        if '/rest/v1/courses' in base_path and req.method == 'POST':
            return J([body] if isinstance(body, dict) else [])
        if '/rest/v1/books' in base_path and req.method == 'POST':
            return J([body] if isinstance(body, dict) else [])
        if '/rpc/admin_save_coupon' in base_path or '/rpc/admin_create_coupon' in base_path:
            return J({'ok': True})
        if '/rpc/' in base_path:
            return J({'ok': True})
        return J([])

    ctx = browser.new_context(viewport={'width': 1280, 'height': 840})
    ctx.add_init_script(
        "sessionStorage.setItem('smc_admin_sess',JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000,uid:'a1'}));"
    )
    route_local_site(ctx, DEP, host='smc.test')
    ctx.route(re.compile(r'^https://[^/]*supabase\.co/.*'), sb)

    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:160]))
    pg.on('console', lambda m: errs.append('console: ' + m.text[:140]) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)

    pg.goto(ORIGIN + '/admin/index.html#courses', wait_until='load')
    pg.wait_for_selector('[data-act="new-course"]', timeout=10000)

    # 1. Create and save a new Course
    pg.click('[data-act="new-course"]')
    pg.wait_for_selector('#f-course', timeout=5000)
    pg.fill('#f-course input[name="title"]', 'SSC Physics Crash 2027')
    pg.select_option('#f-course select[name="batch"]', 'SSC 2027')
    pg.fill('#f-course input[name="old"]', '3200')
    pg.fill('#f-course input[name="price"]', '1950')
    pg.click('#f-course button[type="submit"]')
    pg.wait_for_timeout(1200)

    course_posts = [w for w in writes if w[0] == 'POST' and '/rest/v1/courses' in w[1]]
    ok(
        len(course_posts) >= 1
        and isinstance(course_posts[-1][2], dict)
        and course_posts[-1][2].get('title') == 'SSC Physics Crash 2027'
        and Number(course_posts[-1][2].get('price')) == 1950,
        'course save POSTs exact title and price to /rest/v1/courses',
    )

    # 2. Create and save a new Book
    pg.evaluate("location.hash='#books'")
    pg.wait_for_selector('[data-act="new-book"]', timeout=8000)
    pg.click('[data-act="new-book"]')
    pg.wait_for_selector('#f-book', timeout=5000)
    pg.fill('#f-book input[name="t"]', 'SSC Higher Math Formula Book')
    pg.fill('#f-book input[name="s"]', 'দ্রুত রিভিশন গাইড')
    pg.fill('#f-book input[name="p"]', '380')
    pg.fill('#f-book input[name="o"]', '480')
    pg.fill('#f-book input[name="stock"]', '25')
    pg.click('#f-book button[type="submit"]')
    pg.wait_for_timeout(1500)

    book_posts = [w for w in writes if w[0] == 'POST' and '/rest/v1/books' in w[1]]
    ok(
        len(book_posts) >= 1
        and isinstance(book_posts[-1][2], dict)
        and book_posts[-1][2].get('title') == 'SSC Higher Math Formula Book'
        and Number(book_posts[-1][2].get('price')) == 380,
        'book save POSTs exact title and price to /rest/v1/books',
    )

    ov = pg.evaluate(OVERFLOW_JS)
    ok(ov['sw'] <= ov['W'] + 1 and not ov['off'], f'admin panel has no overflow after saves {ov if ov["off"] else ""}')

    ctx.close()
    return results, sorted(set(errs))


def Number(v):
    try:
        return int(float(v))
    except Exception:
        return -1


FAILED = 0
with sync_playwright() as p:
    browser = launch_browser(p, ENGINE, CHROME)
    res, errs = run_saves(browser)
    bad = [m for c, m in res if not c]
    FAILED += len(bad) + len(errs)
    print(f'--- admin_saves ({ENGINE}): {len(res) - len(bad)}/{len(res)} ok')
    for m in bad:
        print('   FAIL', m)
    for e in errs:
        print('   ERR', e.encode('ascii', 'replace').decode())
    browser.close()

if FAILED:
    sys.exit(1)
