"""Checkout & payment screens: course purchase + coupon + gateway iframe + book checkout + tracking.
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

ENGINE, CHROME = require_browser('browser_checkout')
from playwright.sync_api import sync_playwright

DEP = os.path.join(ROOT, 'smc-site')
ORIGIN = 'https://smc.test'

PUBLIC_SITE = {
    'settings': {
        'contact': {'shipInside': 60, 'shipOutside': 120},
        'payment': {'bkash': '01711223344', 'nagad': '01811223344'},
    },
    'books': [
        {
            'id': 'bk-math-1',
            'title': 'SSC Higher Math Guide',
            'subtitle': 'অধ্যায়ভিত্তিক সমাধান',
            'price': 450,
            'old_price': 550,
            'status': 'pub',
            'cover': '',
            'color_a': '#ea3a49',
            'color_b': '#6e1a2a',
            'symbol': '∑',
        }
    ],
    'courses': [],
    'routine': [],
}

GW_CONFIG = {
    'ok': True,
    'shop': 'Shafik Math Care',
    'lang': 'bn',
    'fx': 123,
    'enabled': {'bKash': True, 'Nagad': True, 'Rocket': False},
    'numbers': {'bKash': '01711223344', 'Nagad': '01811223344'},
    'origins': [ORIGIN],
}

DASH = {
    'profile': {
        'name': 'Test Student',
        'phone': '01712345678',
        'division': 'ঢাকা',
        'dist': 'ঢাকা',
        'cls': 'SSC 2027',
        'school': 'Model High School',
        'created_at': '2026-01-01T00:00:00Z',
        'streak': 2,
    },
    'courses': [],
    'routine': [],
    'banners': [],
    'announcements': [],
    'orders': [],
    'results': [],
    'exams': [],
}


def run_viewport(browser, width):
    calls = []
    errs = []
    results = []

    def ok(cond, msg):
        results.append((bool(cond), msg))

    def sb(route):
        req = route.request
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS_HEADERS)
        path = re.sub(r'^https://[^/]+', '', req.url).split('?', 1)[0]
        body = json.loads(req.post_data) if req.post_data else {}
        calls.append((path, body))
        J = lambda data: route.fulfill(
            status=200, content_type='application/json', headers=CORS_HEADERS, body=json.dumps(data)
        )
        if '/auth/v1/user' in path:
            return J({'id': 'u1', 'email': 's@t.l', 'email_confirmed_at': '2026-01-01', 'app_metadata': {'provider': 'google'}})
        if 'get_my_dashboard' in path:
            return J(DASH)
        if '/rest/v1/profiles' in path:
            return J([{'onboarded_at': '2026-01-02T00:00:00Z'}])
        if 'get_public_site' in path:
            return J(PUBLIC_SITE)
        if 'gw_public_config' in path:
            return J(GW_CONFIG)
        if 'validate_coupon' in path:
            code = str(body.get('p_code') or '').upper()
            if code == 'SAVE500':
                return J({'ok': True, 'discount': 500, 'msg': 'কুপন প্রয়োগ হয়েছে'})
            if code == 'FREE100':
                return J({'ok': True, 'discount': int(body.get('p_price') or 0), 'msg': '১০০% ছাড়'})
            return J({'ok': False, 'discount': 0, 'msg': 'কুপন সঠিক নয়'})
        if 'create_course_order' in path:
            if body.get('p_code') == 'FREE100':
                return J({'ok': True, 'id': 'ORD-FREE-1', 'amount': 0, 'free': True})
            return J({'ok': True, 'id': 'ORD-COURSE-1', 'amount': 1700, 'free': False})
        if 'gw_create_intent' in path:
            amt = 1700 if body.get('p_kind') == 'course' else 510
            return J({'ok': True, 'ref': 'AMTEST123456', 'amount': amt})
        if 'gw_get_intent' in path:
            return J({'ok': True, 'ref': body.get('p_ref'), 'amount': body.get('p_amount') or 1700})
        if 'gw_submit_payment' in path:
            return J({'ok': True})
        if 'create_book_order' in path:
            return J({'ok': True, 'id': 'BK9F2A11CD', 'total': 510})
        if 'track_book_order' in path:
            return J({
                'ok': True,
                'id': 'BK9F2A11CD',
                'status': 'confirmed',
                'date': '2026-12-01T10:00:00Z',
                'confirmed_at': '2026-12-01T11:00:00Z',
                'courier': 'Steadfast',
                'tracking': 'SF-998877',
                'total': 510,
                'items': [{'title': 'SSC Higher Math Guide', 'qty': 1, 'price': 450}],
            })
        return J(None if req.method == 'POST' else [])

    ctx = browser.new_context(viewport={'width': width, 'height': 844})
    ctx.add_init_script(
        "localStorage.setItem('smc.sb',JSON.stringify({access_token:'tok',refresh_token:'r',expires_at:Math.floor(Date.now()/1e3)+3600,user:{id:'u1'}}));"
    )
    route_local_site(ctx, DEP, host='smc.test')
    ctx.route(re.compile(r'^https://[^/]*supabase\.co/.*'), sb)

    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:160]))
    pg.on('console', lambda m: errs.append('console: ' + m.text[:140]) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)

    pg.goto(ORIGIN + '/index.html', wait_until='load')
    pg.wait_for_function('() => !!(window.acct && window.acct.sb && window.SMC_BUY_COURSE && window.SMC_CHECKOUT)', timeout=10000)

    # 1. Course purchase + coupon + gateway iframe submit
    pg.evaluate("window.SMC_BUY_COURSE({id:'c-math-1', title:'SSC Math Master', price:2200, old_price:3000})")
    pg.wait_for_selector('#cu', timeout=5000)
    pg.fill('#cu', 'SAVE500')
    pg.click('#ca')
    pg.wait_for_function("() => (document.getElementById('ssum')?.textContent || '').includes('১,৭০০') || (document.getElementById('ssum')?.textContent || '').includes('1,700')", timeout=5000)
    ok(any('validate_coupon' in p for p, _ in calls), 'course coupon validated via RPC')

    pg.click('#pay')
    pg.wait_for_function("() => !document.getElementById('gwp').hidden", timeout=8000)
    ok(any('create_course_order' in p and b.get('p_code') == 'SAVE500' for p, b in calls), 'create_course_order sent with coupon code')
    ok(any('gw_create_intent' in p and b.get('p_kind') == 'course' for p, b in calls), 'gw_create_intent called for course')

    frame = pg.frame_locator('#gwp-f')
    frame.locator('[data-m="bKash"]').wait_for(timeout=8000)
    frame.locator('[data-m="bKash"]').click()
    frame.locator('#wmt').wait_for(timeout=5000)

    # Invalid TrxID must be blocked client-side before RPC
    frame.locator('#wmt').fill('BAD')
    frame.locator('#vb').click()
    ok(frame.locator('#wmte').inner_text().strip() != '', 'gateway rejects short invalid TrxID')

    # Valid TrxID submits and closes gateway overlay back to store
    frame.locator('#wmt').fill('9K3L2X8Q1A')
    frame.locator('#vb').click()
    pg.wait_for_function("() => document.getElementById('gwp').hidden", timeout=8000)
    sub_calls = [b for p, b in calls if 'gw_submit_payment' in p]
    ok(len(sub_calls) >= 1 and sub_calls[-1].get('p_payload', {}).get('trx') == '9K3L2X8Q1A', 'gw_submit_payment sent exact TrxID')
    ov1 = pg.evaluate(OVERFLOW_JS)
    ok(ov1['sw'] <= ov1['W'] + 1 and not ov1['off'], f'course checkout done screen has no overflow {ov1 if ov1["off"] else ""}')

    # 2. 100%-discount coupon enrolls directly without opening gateway
    pg.evaluate("window.SMC_BUY_COURSE({id:'c-free-1', title:'Free Crash Course', price:1000, old_price:1500})")
    pg.wait_for_selector('#cu', timeout=5000)
    pg.fill('#cu', 'FREE100')
    pg.click('#ca')
    pg.wait_for_timeout(300)
    pg.click('#pay')
    pg.wait_for_timeout(500)
    ok(pg.evaluate("() => document.getElementById('gwp').hidden"), '100% coupon skips gateway and enrolls directly')

    # 3. Book checkout (COD) + order confirmation + order tracking
    pg.evaluate("window.SMC_CHECKOUT([{id:'bk-math-1', t:'SSC Higher Math Guide', s:'অধ্যায়ভিত্তিক সমাধান', p:450, o:550, qty:1}], false)")
    pg.wait_for_selector('#n1', timeout=5000)
    pg.fill('#n1', 'রহিম উদ্দিন')
    pg.fill('#p1', '01712345678')
    pg.select_option('#dv', 'ঢাকা')
    pg.select_option('#dz', 'ঢাকা')
    pg.select_option('#up', 'ধানমন্ডি')
    pg.fill('#a1', 'বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা')
    ov2 = pg.evaluate(OVERFLOW_JS)
    ok(ov2['sw'] <= ov2['W'] + 1 and not ov2['off'], f'book checkout form has no overflow {ov2 if ov2["off"] else ""}')

    pg.click('#go')
    pg.wait_for_selector('#d-trk', timeout=8000)
    bk_calls = [b for p, b in calls if 'create_book_order' in p]
    ok(len(bk_calls) == 1 and bk_calls[0].get('p_method') == 'COD' and bk_calls[0].get('p_district') == 'ঢাকা', 'create_book_order sent exact COD payload')

    pg.click('#d-trk')
    pg.wait_for_selector('#t-res .cktl', timeout=8000)
    ok(any('track_book_order' in p and b.get('p_id') == 'BK9F2A11CD' for p, b in calls), 'track_book_order loaded tracking timeline')

    ctx.close()
    return results, sorted(set(errs))


FAILED = 0
with sync_playwright() as p:
    browser = launch_browser(p, ENGINE, CHROME)
    for w in (360, 1280):
        res, errs = run_viewport(browser, w)
        bad = [m for c, m in res if not c]
        FAILED += len(bad) + len(errs)
        print(f'--- checkout ({ENGINE}) {w}px: {len(res) - len(bad)}/{len(res)} ok')
        for m in bad:
            print('   FAIL', m)
        for e in errs:
            print('   ERR', e.encode('ascii', 'replace').decode())
    browser.close()

if FAILED:
    sys.exit(1)
