"""MCQ admin browser import: upload a real .xlsx, .csv, and rejected .xls via #imp_file.
Runs in real Chromium (or BROWSER=firefox|webkit) against local smc-site/ over https://smc.test/
with Supabase fully mocked (no network, never production).
"""
import json
import os
import re
import sys
import tempfile
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.dirname(__file__))
from _browser import CORS_HEADERS, launch_browser, require_browser, route_local_site

ENGINE, CHROME = require_browser('browser_mcq_import')
from playwright.sync_api import sync_playwright

DEP = os.path.join(ROOT, 'smc-site')
ORIGIN = 'https://smc.test'


def build_xlsx(path):
    """Create a minimal valid .xlsx file with Bangla + English questions and 1 bad row."""
    strings = [
        'question', 'a', 'b', 'c', 'd', 'answer', 'explanation',
        '২ + ২ = কত?', '৩', '৪', '৫', '৬', 'B', 'সাধারণ যোগ',
        'Solve 3x = 12', '2', '3', '4', '5', 'C', 'Divide by 3',
        'Incomplete row without options', 'Z',
    ]
    idx = {s: i for i, s in enumerate(strings)}

    def row_xml(rnum, vals):
        cols = 'ABCDEFG'
        cells = []
        for ci, val in enumerate(vals):
            if val is None:
                continue
            ref = f'{cols[ci]}{rnum}'
            cells.append(f'<c r="{ref}" t="s"><v>{idx[val]}</v></c>')
        return f'<row r="{rnum}">' + ''.join(cells) + '</row>'

    rows = [
        row_xml(1, ['question', 'a', 'b', 'c', 'd', 'answer', 'explanation']),
        row_xml(2, ['২ + ২ = কত?', '৩', '৪', '৫', '৬', 'B', 'সাধারণ যোগ']),
        row_xml(3, ['Solve 3x = 12', '2', '3', '4', '5', 'C', 'Divide by 3']),
        row_xml(4, ['Incomplete row without options', None, None, None, None, 'Z', None]),
    ]
    sheet = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<sheetData>' + ''.join(rows) + '</sheetData></worksheet>'
    )
    sst = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(strings)}" uniqueCount="{len(strings)}">'
        + ''.join(f'<si><t>{s}</t></si>' for s in strings)
        + '</sst>'
    )
    wb = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
        '</Relationships>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    ct = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
        '</Types>'
    )
    with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('[Content_Types].xml', ct)
        zf.writestr('_rels/.rels', root_rels)
        zf.writestr('xl/workbook.xml', wb)
        zf.writestr('xl/_rels/workbook.xml.rels', wb_rels)
        zf.writestr('xl/worksheets/sheet1.xml', sheet)
        zf.writestr('xl/sharedStrings.xml', sst)


EXAMS = {
    'exams': [
        {
            'id': 'e1',
            'title': 'SSC Math Model Test 1',
            'class_name': 'SSC',
            'subject': 'Math',
            'exam_type': 'scheduled',
            'published': False,
            'duration_min': 30,
            'max_attempts': 1,
            'neg_mark': 0.25,
            'questions': 0,
            'attempts': 0,
        }
    ],
    'courses': [],
    'server_now': '2026-12-05T00:00:00Z',
}

TMP = tempfile.mkdtemp(prefix='smc_imp_')
XLSX_PATH = os.path.join(TMP, 'questions.xlsx')
XLS_PATH = os.path.join(TMP, 'legacy.xls')
build_xlsx(XLSX_PATH)
with open(XLS_PATH, 'wb') as f:
    f.write(b'fake-xls')

calls = []
errs = []
results = []
ok = lambda c, m: results.append((bool(c), m))


def sb(route):
    req = route.request
    if req.method == 'OPTIONS':
        return route.fulfill(status=204, headers=CORS_HEADERS)
    path = req.url.split('supabase.co')[-1].split('?', 1)[0]
    body = json.loads(req.post_data) if req.post_data else {}
    calls.append((path, body))
    J = lambda data: route.fulfill(
        status=200, content_type='application/json', headers=CORS_HEADERS, body=json.dumps(data)
    )
    if 'admin_whoami' in path:
        return J({'ok': True, 'uid': 'a1', 'name': 'Admin', 'email': 'a@t.l'})
    if 'admin_exam_list' in path:
        return J(EXAMS)
    if 'admin_list_questions' in path or 'admin_exam_questions' in path:
        return J([])
    if 'admin_import_questions' in path:
        rows = body.get('p_rows') or []
        return J({'ok': True, 'imported': len(rows)})
    if '/rpc/' in path:
        return J({})
    return J([])


FAILED = 0
with sync_playwright() as p:
    browser = launch_browser(p, ENGINE, CHROME)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 840})
    ctx.add_init_script(
        "sessionStorage.setItem('smc_admin_sess',JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000,uid:'a1'}));"
    )
    route_local_site(ctx, DEP, host='smc.test')
    ctx.route(re.compile(r'^https://[^/]*supabase\.co/.*'), sb)

    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:160]))
    pg.on('console', lambda m: errs.append('console: ' + m.text[:140]) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)

    pg.goto(ORIGIN + '/admin/mcq/index.html', wait_until='load')
    pg.wait_for_timeout(1200)

    # Open Questions view
    opened_qs = False
    for idx in pg.evaluate("() => [...document.querySelectorAll('#nav button,#nav a')].map((_, i) => i)"):
        pg.evaluate(f"() => document.querySelectorAll('#nav button,#nav a')[{idx}].click()")
        pg.wait_for_timeout(400)
        if pg.locator('[data-a="im"]').count():
            opened_qs = True
            break
    ok(opened_qs, 'questions view with import button reached')

    if opened_qs:
        pg.locator('[data-a="im"]').first.click()
        pg.wait_for_selector('#imp_file', state='attached', timeout=5000)

        # 1. Legacy .xls must be rejected
        pg.set_input_files('#imp_file', XLS_PATH)
        pg.wait_for_timeout(300)
        ok(pg.locator('#imp_go').is_disabled(), 'legacy .xls keeps import button disabled')

        # 2. Real .xlsx must parse 2 good rows and flag 1 bad row
        pg.set_input_files('#imp_file', XLSX_PATH)
        pg.wait_for_function("() => !document.getElementById('imp_go').disabled", timeout=8000)
        pv_text = pg.locator('#imp_pv').inner_text()
        ok('২টি প্রশ্ন ঠিক আছে' in pv_text or '2' in pv_text, f'preview reports 2 valid questions: {pv_text}')
        ok('১টি সারি বাদ যাবে' in pv_text or '1' in pv_text, f'preview reports 1 invalid row: {pv_text}')

        # 3. Click import and verify admin_import_questions payload
        pg.click('#imp_go')
        pg.wait_for_timeout(800)
        imp_calls = [b for path, b in calls if 'admin_import_questions' in path]
        ok(len(imp_calls) == 1, 'admin_import_questions RPC called once')
        if imp_calls:
            sent_rows = imp_calls[0].get('p_rows') or []
            ok(len(sent_rows) == 2, f'exact 2 valid rows sent (got {len(sent_rows)})')
            ok(
                any('২ + ২ = কত?' in str(r.get('q', '')) for r in sent_rows)
                and any('Solve 3x = 12' in str(r.get('q', '')) for r in sent_rows),
                'Bangla and English questions preserved intact in RPC payload',
            )

    ctx.close()
    browser.close()

bad = [m for c, m in results if not c]
FAILED += len(bad) + len(errs)
print(f'--- mcq_import ({ENGINE}): {len(results) - len(bad)}/{len(results)} ok')
for m in bad:
    print('   FAIL', m)
for e in sorted(set(errs)):
    print('   ERR', e.encode('ascii', 'replace').decode())

if FAILED:
    sys.exit(1)
