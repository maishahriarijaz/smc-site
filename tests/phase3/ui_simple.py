"""Smoke test of the simplified admin UX (Today first, short menu, short course form, book pictures).
Uses the same fake backend as e2e_admin.py.   python3 ui_simple.py"""
import re, sys
from playwright.sync_api import sync_playwright
import e2e_admin as E

PASS, FAIL = [], []
def check(c, label):
    (PASS if c else FAIL).append(label); print(('  ok   ' if c else '  FAIL ') + label)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Dhaka')
    ctx.add_init_script("sessionStorage.setItem('smc_admin_sess', JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000}));")
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    be = E.Backend()
    ctx.route(re.compile(r'^https://admin\.test/.*'), lambda r, q: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=E.HTML))
    ctx.route(re.compile(r'^https://' + re.escape(E.SB) + r'/.*'), be.handle)
    ctx.route(re.compile(r'^https://(?!admin\.test|' + re.escape(E.SB) + r').*'), lambda r, q: r.abort())
    pg.goto(E.ORIGIN + '/admin/index.html#overview')
    pg.wait_for_selector('#adm-pg .tk-card', timeout=15000)

    print('\n[Today first]')
    first = pg.evaluate("document.querySelector('#adm-pg').firstElementChild.className")
    check('tk-card' in first, 'first block on the dashboard is the Today card')
    check(pg.locator('#adm-pg .q-card').count() == 4, 'four quick-add buttons')
    check('সংখ্যা ও হিসাব' in pg.inner_text('#adm-pg'), 'numbers/analytics come after, under their own heading')
    check(pg.inner_text('#top-title') == 'আজকের কাজ', 'page title is "আজকের কাজ"')

    print('\n[Top bar]')
    pg.evaluate("window.scrollTo(0, 600)"); pg.wait_for_timeout(200)
    check(pg.evaluate("['::before','::after'].every(function(p){ return getComputedStyle(document.getElementById('adm-top'), p).content === 'none'; })"), 'no line / progress effect under the top bar')

    print('\n[Short menu]')
    pg.evaluate("document.getElementById('btn-menu').click()")
    n = pg.locator('#sb-nav .nav-i[data-nav]').count()
    check(n <= 9, f'menu shows {n} items (not the old 15+)')
    check(pg.locator('#sb-nav .sb-more').count() == 0, 'rare pages hidden at first')
    pg.click('#sb-nav .sb-more-t')
    check(pg.locator('#sb-nav .sb-more .nav-i').count() >= 5, 'আরও দেখুন reveals the rest')
    pg.click('#sb-nav .sb-more [data-nav=settings]')
    check(pg.locator('#sb-nav .sb-more .nav-i.on').count() == 1, 'current page inside "more" stays open')

    print('\n[Course form]')
    pg.evaluate("location.hash='#overview'"); pg.wait_for_selector('#adm-pg .q-card')
    pg.click('#adm-pg [data-act=new-course]')
    pg.wait_for_selector('#shb form, #shb input[name=price]', timeout=8000)
    vis = lambda n: pg.locator(f'#shb [name={n}]').first.is_visible()
    check(vis('title') and vis('price') and vis('old') and vis('buyUrl'), 'name, prices, buy link visible at once')
    check(not vis('teacher') and not vis('lectures') and not vis('inc'), 'teacher/lectures/lists hidden until "আরও অপশন"')
    for gone in ('h1', 'h2', 'chips', 'theme'):
        check(pg.locator(f'#shb [name={gone}]').count() == 0, f'banner box "{gone}" removed')
    check(pg.locator('#shb [name=inc]').input_value() == '', 'new course has no pre-written "what is included" text')
    pg.click('#shb .more-opt summary')
    check(vis('teacher') and vis('inc'), 'আরও অপশন opens the rest')

    print('\n[Book form]')
    pg.evaluate("document.getElementById('sh-x').click()")
    pg.evaluate("location.hash='#books'"); pg.wait_for_selector('#adm-pg [data-act=new-book]')
    pg.click('#adm-pg [data-act=new-book]')
    pg.wait_for_selector('#shb input[name=cover]', timeout=8000)
    check(all(pg.locator(f'#shb input[name=g{i}]').count() == 1 for i in range(1, 5)), 'book form has 4 extra picture slots')

    check(not errors, 'no JS errors: ' + str(errors)[:200])
    br.close()
print(f'\n{len(PASS)} passed, {len(FAIL)} failed'); sys.exit(1 if FAIL else 0)
