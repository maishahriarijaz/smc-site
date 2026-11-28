"""Payments + Orders screens: numbers, contact, TrxID, why, copy, search, order cards.  python3 ui_pay.py"""
import re, sys, json, datetime
from playwright.sync_api import sync_playwright
import e2e_admin as E

PASS, FAIL = [], []
def check(c, label):
    (PASS if c else FAIL).append(label); print(('  ok   ' if c else '  FAIL ') + label)

now = datetime.datetime.utcnow()
def ago(m): return (now - datetime.timedelta(minutes=m)).strftime('%Y-%m-%dT%H:%M:%S+00:00')

def payments(with_no):
    base = [
      dict(id='p3', ref='R3', kind='book',   order_id='BK-9',  method='Nagad', trx='NG77PQ', amount=450,  status='pending',  created_at=ago(10),  student_name='করিম আহমেদ', phone='01811111111', item='বই অর্ডার (1টি)', order_status='pending', payment_status='unpaid'),
      dict(id='p2', ref='R2', kind='course', order_id='ORD-2', method='bKash', trx='9K3L2X8Q', amount=3000, status='verified', created_at=ago(300), student_name='সুমি আক্তার', phone='01922222222', item='Geometry Crash', order_status='success', payment_status='paid', verified_at=ago(200), verifier='admin@x.com'),
      dict(id='p1', ref='R1', kind='course', order_id='ORD-1', method='bKash', trx='AB12CD34', amount=2200, status='pending',  created_at=ago(1500), student_name='রহিম উদ্দিন', phone='01712345678', item='Math Master SSC', order_status='pending', payment_status='unpaid'),
    ]
    if with_no:
        for r, n in zip(base, (31, 30, 29)): r['pay_no'] = n
    return base

ORDERS = [
  dict(id='ORD-1', type='course', item='Math Master SSC', student_name='রহিম উদ্দিন', phone='01712345678', address='ঢাকা', method='bKash', amount=2200, created_at=ago(1500), status='pending', payment_status='unpaid'),
  dict(id='ORD-2', type='course', item='Geometry Crash', student_name='সুমি আক্তার', phone='01922222222', address='কুমিল্লা', method='bKash', amount=3000, created_at=ago(300), status='success', payment_status='paid'),
]

def run(with_no):
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Dhaka', has_touch=True, is_mobile=True)
        ctx.add_init_script("sessionStorage.setItem('smc_admin_sess', JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000}));")
        ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=E.ORIGIN)
        pg = ctx.new_page(); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        be = E.Backend()
        ctx.route(re.compile(r'^https://admin\.test/.*'), lambda r, q: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=E.HTML))
        ctx.route(re.compile(r'^https://' + re.escape(E.SB) + r'/.*'), be.handle)
        ctx.route(re.compile(r'^https://(?!admin\.test|' + re.escape(E.SB) + r').*'), lambda r, q: r.abort())
        j = lambda body: dict(status=200, content_type='application/json', body=json.dumps(body))
        ctx.route(re.compile(r'.*/rest/v1/rpc/gw_admin_payments.*'), lambda r, q: r.fulfill(**j({'ok': True, 'payments': payments(with_no)})))
        ctx.route(re.compile(r'.*/rest/v1/orders\?.*'), lambda r, q: r.fulfill(**j(ORDERS)))
        BOOKS = [dict(id='BKD1A2B3C4', name='রাফি আহমেদ', phone='01711223344', district='ঢাকা', address='ধানমন্ডি', items=[dict(id='a', title='SSC Math', price=450, qty=2)], subtotal=900, shipping=60, total=960, method='bKash', trx_id='8N7A6D5E4C', sender='01711223344', status='pending', pay_verified=False, created_at=ago(40))]
        ctx.route(re.compile(r'.*/rest/v1/book_orders.*'), lambda r, q: r.fulfill(**j(BOOKS)))
        pg.goto(E.ORIGIN + '/admin/index.html#payments')
        pg.wait_for_selector('.pc', timeout=15000)

        tag = 'server pay_no' if with_no else 'computed numbers'
        print(f'\n[Payments — {tag}]')
        pg.screenshot(path=f'/tmp/pay_{int(with_no)}.png'); cards = pg.locator('.pc'); check(cards.count() == 3, 'three payment cards')
        nos = [t.strip() for t in pg.locator('.pc .pc-no').all_inner_texts()]
        check(nos == (['#31', '#30', '#29'] if with_no else ['#03', '#02', '#01']), f'running numbers {nos}')
        c1 = pg.locator('.pc', has_text='রহিম উদ্দিন').first.inner_text()
        for want in ('রহিম উদ্দিন', '01712345678', 'AB12CD34', 'bKash', 'Math Master SSC', 'কোর্স'):
            check(want in c1, f'card shows “{want}”')
        check('বই' in pg.locator('.pc', has_text='করিম').first.inner_text(), 'book payment is tagged বই')
        check(pg.locator('.pc a[href="tel:01712345678"]').count() == 1, 'phone is a tap-to-call link')
        pg.locator('.pc', has_text='রহিম উদ্দিন').locator('[data-copy="AB12CD34"]').click()
        check(pg.evaluate("navigator.clipboard.readText()") == 'AB12CD34', 'copy button copies the TrxID')
        pg.fill('#p-srch', '#02' if not with_no else '#30'); pg.wait_for_timeout(300)
        check(pg.locator('.pc').count() == 1 and 'সুমি' in pg.inner_text('.pc'), 'search by payment number works')
        pg.fill('#p-srch', '01811'); pg.wait_for_timeout(300)
        check(pg.locator('.pc').count() == 1 and 'করিম' in pg.inner_text('.pc'), 'search by phone works')
        pg.fill('#p-srch', ''); pg.wait_for_timeout(300)
        check(pg.locator('.pc [data-gwact=verify]').count() == 2 and pg.locator('.pc [data-gwact=reject]').count() == 3, 'verify only on unverified, reject on all but rejected')

        print(f'\n[Course orders]')
        pg.evaluate("location.hash='#orders'"); pg.wait_for_selector('.oc', timeout=8000)
        pg.wait_for_timeout(900); pg.screenshot(path=f'/tmp/ord_{int(with_no)}.png'); check(pg.locator('.oc').count() == 2, 'two order cards')
        o1 = pg.locator('.oc', has_text='ORD-1').inner_text()
        check('রহিম উদ্দিন' in o1 and '01712345678' in o1 and 'Math Master SSC' in o1 and 'কোর্স' in o1, 'order card shows name, phone, item, type')
        check(('#' + ('29' if with_no else '01')) in o1 and 'AB12CD34' in o1, 'order card links to its payment number and TrxID')
        check(pg.locator('.oc', has_text='ORD-1').locator('[data-act=verify-order]').is_disabled(), 'cannot confirm before the payment is verified')
        check('আগে' in o1, 'hint says verify the payment first')
        check(pg.locator('.oc', has_text='ORD-2').locator('[data-act=verify-order]').count() == 0, 'confirmed order has no confirm button')
        print('\n[Book orders]')
        pg.evaluate("location.hash='#bookorders'"); pg.wait_for_selector('.oc.bo-row', timeout=8000); pg.wait_for_timeout(700)
        b = pg.locator('.oc.bo-row').first.inner_text()
        check('রাফি আহমেদ' in b and '01711223344' in b and 'SSC Math' in b and '8N7A6D5E4C' in b, 'book order card shows name, phone, books, TrxID')
        pg.locator('.oc.bo-row [data-bo=open]').last.click(); pg.wait_for_selector('#bo-det', timeout=5000)
        check(True, 'বিস্তারিত opens the order details')
        pg.screenshot(path=f'/tmp/bo_{int(with_no)}.png')
        check(not errors, 'no JS errors: ' + str(errors)[:200])
        br.close()

run(True); run(False)
print(f'\n{len(PASS)} passed, {len(FAIL)} failed'); sys.exit(1 if FAIL else 0)
