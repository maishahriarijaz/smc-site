"""Phone-first checks: live preview, sticky Save bar, scroll kept after re-render, sort picker on phones.  python3 ui_phone.py"""
import re, sys
from playwright.sync_api import sync_playwright
import e2e_admin as E

PASS, FAIL = [], []
def check(c, label):
    (PASS if c else FAIL).append(label); print(('  ok   ' if c else '  FAIL ') + label)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Dhaka', has_touch=True, is_mobile=True)
    ctx.add_init_script("sessionStorage.setItem('smc_admin_sess', JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000}));")
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    be = E.Backend()
    ctx.route(re.compile(r'^https://admin\.test/.*'), lambda r, q: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=E.HTML))
    ctx.route(re.compile(r'^https://' + re.escape(E.SB) + r'/.*'), be.handle)
    ctx.route(re.compile(r'^https://(?!admin\.test|' + re.escape(E.SB) + r').*'), lambda r, q: r.abort())

    def close_sheet():
        pg.evaluate("document.getElementById('sh-x').click()")
        pg.wait_for_timeout(250)
        if pg.locator('#cfm-ov').count() and pg.locator('#cfm-ov').is_visible():
            pg.click('#cfm-ov >> text=বন্ধ করুন'); pg.wait_for_timeout(250)

    print('\n[Live preview - course]')
    pg.goto(E.ORIGIN + '/admin/index.html#overview'); pg.wait_for_selector('#adm-pg [data-act=new-course]', timeout=15000)
    pg.click('#adm-pg [data-act=new-course]'); pg.wait_for_selector('#shb #lv-pv', timeout=8000)
    check('নাম লিখুন' in pg.inner_text('#lv-pv .lv-t'), 'empty title shows a hint')
    pg.fill('#shb [name=title]', 'Math Master SSC')
    pg.fill('#shb [name=old]', '3500'); pg.fill('#shb [name=price]', '2200')
    t = pg.inner_text('#lv-pv').replace(',', '')
    check('Math Master SSC' in t and '২২০০' in t and '৩৫০০' in t, 'title and both prices appear as you type')
    pg.fill('#shb [name=thumbnail]', 'https://example.com/x.jpg')
    check('example.com/x.jpg' in pg.evaluate("document.querySelector('#lv-pv .lv-im').style.backgroundImage"), 'picture link shows in the preview')
    pg.fill('#shb [name=thumbnail]', 'javascript:alert(1)')
    check(pg.evaluate("document.querySelector('#lv-pv .lv-im').style.backgroundImage") in ('', 'none'), 'unsafe picture link is ignored')

    print('\n[Sticky save bar]')
    pg.evaluate("document.querySelector('#sh').scrollTop = 0")
    box = pg.locator('#shb .sh-act').bounding_box(); vh = 844
    check(box is not None and box['y'] + box['height'] <= vh + 2, 'Save button is on screen without scrolling')
    pg.screenshot(path='/tmp/course_form_phone.png')

    print('\n[Book form preview]')
    close_sheet()
    pg.evaluate("location.hash='#books'"); pg.wait_for_selector('#adm-pg [data-act=new-book]')
    pg.click('#adm-pg [data-act=new-book]'); pg.wait_for_selector('#shb #lv-pv')
    pg.fill('#shb [name=t]', 'SSC Math'); pg.fill('#shb [name=p]', '450')
    check('SSC Math' in pg.inner_text('#lv-pv') and '৪৫০' in pg.inner_text('#lv-pv').replace(',', ''), 'book preview follows title and price')

    print('\n[Sort picker on phones]')
    close_sheet()
    pg.evaluate("location.hash='#exams'"); pg.wait_for_selector('.adm-tbl tbody tr', timeout=8000)
    sel = pg.locator('select.tbl-sort')
    check(sel.count() >= 1 and sel.first.is_visible(), 'sort picker visible on a phone')
    first_before = pg.inner_text('.adm-tbl tbody tr >> nth=0')
    opts = sel.first.locator('option').all_inner_texts()
    sel.first.select_option(index=1)
    sel.first.select_option(index=2)
    check(len(opts) > 2, 'picker lists the columns (' + str(len(opts) - 1) + ' options)')

    print('\n[Scroll kept after saving]')
    pg.evaluate("location.hash='#overview'"); pg.wait_for_selector('#adm-pg .tk-card')
    pg.evaluate("window.scrollTo(0, 400)")
    pg.evaluate("window.dispatchEvent(new Event('scroll'))")
    y0 = pg.evaluate("window.scrollY")
    pg.evaluate("document.querySelector('[data-ch=\"7d\"]').click()"); pg.wait_for_timeout(200)   # re-renders this same page
    check(abs(pg.evaluate("window.scrollY") - y0) < 5 and y0 > 100, f'same-page re-render keeps your place (y={y0})')

    check(not errors, 'no JS errors: ' + str(errors)[:200])
    br.close()
print(f'\n{len(PASS)} passed, {len(FAIL)} failed'); sys.exit(1 if FAIL else 0)
