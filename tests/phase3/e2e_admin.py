"""
SHARED TEST HARNESS (fake Supabase backend) used by ui_pay.py, ui_phone.py and ui_simple.py.

RETIRED in v30/v31: the end-to-end scenario below (run()) tested the in-panel Exam Portal, which no longer exists - the MCQ admin is now
the standalone page smc-site/admin/mcq/ (restored from archive/mcq-legacy/admin). Running this file directly therefore does nothing.
Keep the file: Backend / HTML / ORIGIN / SB are imported by the ui_*.py tests.

(original description) End-to-end test of the Phase 3 admin Exam Portal (smc-site/admin/index.html).

The REAL admin page is loaded in Chromium. Supabase is replaced by a small stateful fake that enforces the
same rules as sql/step38_mcq_v2.sql (publish guard, key range, all-or-nothing import, FK on delete).
This proves the front end; it does NOT prove the real database - run sql/_tests_step47 through sql/_tests_step54 and a staging check for that.

  pip install playwright openpyxl && playwright install chromium
  python3 make_fixtures.py && python3 e2e_admin.py
"""
import json, os, re, sys, uuid
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ADMIN = os.path.join(HERE, '..', '..', 'smc-site', 'admin', 'index.html')
FX = os.path.join(HERE, 'fixtures')
HTML = open(ADMIN, encoding='utf-8').read()
SB = 'your-project.supabase.co'
ORIGIN = 'https://admin.test'

def uid(): return str(uuid.uuid4())

class Backend:
    def __init__(self):
        self.log = []
        self.missing_step38 = False
        self.exams = {}; self.qs = {}; self.classes = {}; self.subjects = {}
        self.attempts_for = set()
        self.results = {}
        self.add_exam(id='ex-A', title='Scheduled A', class_name='SSC 2027', exam_type='scheduled', published=False)
        self.add_exam(id='ex-B', title='Live B', class_name='HSC 2027', exam_type='live', published=True)
        for i in range(2): self.add_q('ex-B', i + 1, f'B-question {i+1}', ['a', 'b', 'c', 'd'], i)
        self.attempts_for.add('ex-B')
        self.results['ex-B'] = [
            dict(attempt_id=uid(), user_id=uid(), name="=HYPERLINK(\"http://x\")", email='evil@x.com', class_name='HSC', roll='7', score=9.5, correct=10, wrong=1, skipped=0, total=11, seconds=300, warns=2, flagged=True, auto_closed=False, submitted_at='2026-11-13T05:00:00Z'),
            dict(attempt_id=uid(), user_id=uid(), name='রহিম', email='r@x.com', class_name=None, roll=None, score=7, correct=7, wrong=0, skipped=4, total=11, seconds=410, warns=0, flagged=False, auto_closed=True, submitted_at='2026-11-13T05:10:00Z'),
            dict(attempt_id=uid(), user_id=uid(), name='করিম', email='k@x.com', class_name='HSC', roll='9', score=3, correct=4, wrong=1, skipped=6, total=11, seconds=500, warns=0, flagged=False, auto_closed=False, submitted_at='2026-11-13T05:20:00Z')]
    def add_exam(self, **k):
        e = dict(id=uid(), title='', class_name=None, subject=None, topic=None, exam_type='scheduled', duration_min=30, max_attempts=1, neg_mark=0,
                 pre_minutes=2, review_mode='after_end', shuffle_q=False, shuffle_opts=False, floor_zero=False, published=False,
                 starts_at=None, ends_at=None, live_state='idle', live_started_at=None, created_at='2026-11-01T00:00:00Z')
        e.update(k); self.exams[e['id']] = e; return e
    def add_q(self, ex, pos, q, opts, key, expl=None, topic=None):
        i = uid(); self.qs[i] = dict(id=i, exam_id=ex, pos=pos, q=q, options=opts, explanation=expl, topic=topic, key=key); return i
    def qcount(self, ex): return len([q for q in self.qs.values() if q['exam_id'] == ex])
    def guard(self, ex_id):
        n = self.qcount(ex_id)
        if n == 0: return err('Cannot publish: the exam has no questions')
    # ---- http
    def handle(self, route, request):
        url = request.url; m = request.method
        body = None
        try: body = json.loads(request.post_data) if request.post_data else None
        except Exception: body = None
        path = url.split(SB, 1)[1]
        self.log.append((m, path, body))
        def ok(data, status=200): return route.fulfill(status=status, content_type='application/json', body=json.dumps(data))
        def bad(msg, status=400): return route.fulfill(status=status, content_type='application/json', body=json.dumps({'message': msg}))
        if path.startswith('/rest/v1/rpc/'):
            fn = path.split('/rpc/')[1].split('?')[0]
            return self.rpc(fn, body or {}, ok, bad)
        if path.startswith('/rest/v1/mcq_classes') or path.startswith('/rest/v1/mcq_subjects'):
            if self.missing_step38:
                return bad("Could not find the table 'public.mcq_classes' in the schema cache", 404)
            tbl = 'classes' if 'mcq_classes' in path else 'subjects'; store = getattr(self, tbl)
            if m == 'GET': return ok(list(store.values()))
            if m == 'POST':
                if any(r['name'] == body['name'] and r.get('class_id') == body.get('class_id') for r in store.values()):
                    return bad('duplicate key value violates unique constraint', 409)
                r = dict(body); r['id'] = uid(); store[r['id']] = r; return ok([], 201)
            if m == 'DELETE':
                i = re.search(r'id=eq\.([^&]+)', path).group(1); store.pop(i, None)
                if tbl == 'classes':
                    for k in [k for k, s in self.subjects.items() if s['class_id'] == i]: self.subjects.pop(k)
                return ok([], 204)
        if path.startswith('/rest/v1/mcq_exams'):
            if m == 'GET':
                rows = []
                for e in sorted(self.exams.values(), key=lambda x: x['title']):
                    r = dict(e); r['mcq_questions'] = [{'count': self.qcount(e['id'])}]; rows.append(r)
                return ok(rows)
            if m == 'POST':
                if body.get('published') and (g := None) is None and False: pass
                e = self.add_exam(**body); return route.fulfill(status=201, body='')
            if m == 'PATCH':
                i = re.search(r'id=eq\.([^&]+)', path).group(1); e = self.exams[i]
                if body.get('published') and not e['published'] and self.qcount(i) == 0: return bad('Cannot publish: the exam has no questions')
                if body.get('published') and not e['published']:
                    nk = [q for q in self.qs.values() if q['exam_id'] == i and q['key'] is None]
                    if nk: return bad(f'Cannot publish: {len(nk)} question(s) have no correct answer set')
                if body.get('starts_at') and body.get('ends_at') and body['ends_at'] <= body['starts_at']: return bad('violates check constraint "mcq_exams_v2_chk"')
                e.update(body); return route.fulfill(status=204, body='')
            if m == 'DELETE':
                i = re.search(r'id=eq\.([^&]+)', path).group(1)
                if i in self.attempts_for: return bad('update or delete on table "mcq_exams" violates foreign key constraint "mcq_attempts_exam_id_fkey"', 409)
                self.exams.pop(i, None)
                for k in [k for k, q in self.qs.items() if q['exam_id'] == i]: self.qs.pop(k)
                return route.fulfill(status=204, body='')
        if path.startswith('/rest/v1/mcq_questions'):
            if m == 'GET':
                i = re.search(r'exam_id=eq\.([^&]+)', path).group(1)
                rows = [dict(q, mcq_answer_keys=({'correct': q['key']} if q['key'] is not None else None)) for q in sorted(self.qs.values(), key=lambda x: x['pos']) if q['exam_id'] == i]
                for r in rows: r.pop('key', None)
                return ok(rows)
            if m == 'DELETE':
                i = re.search(r'id=eq\.([^&]+)', path).group(1); self.qs.pop(i, None); return route.fulfill(status=204, body='')
        if path.startswith('/auth/v1/logout'): return ok({})
        if m == 'GET': return ok([])
        return ok({})
    def rpc(self, fn, a, ok, bad):
        if fn == 'admin_whoami': return ok({'ok': True, 'uid': 'u1', 'name': 'Admin', 'email': 'a@x.com'})
        if fn == 'admin_save_question':
            if not (a.get('p_q') or '').strip(): return bad('question text is required')
            o = a['p_options']
            if not isinstance(o, list) or not 2 <= len(o) <= 6: return bad('a question needs 2 to 6 options')
            if a.get('p_correct') is None or not 0 <= a['p_correct'] < len(o): return bad('choose the correct option')
            if a.get('p_exam') not in self.exams: return bad('exam not found')
            qid = a.get('p_id')
            if qid:
                q = self.qs[qid]; q.update(q=a['p_q'].strip(), options=o, key=a['p_correct'], explanation=a.get('p_explanation'), topic=a.get('p_topic'))
                if a.get('p_pos') is not None: q['pos'] = a['p_pos']
            else:
                pos = a.get('p_pos') or (max([q['pos'] for q in self.qs.values() if q['exam_id'] == a['p_exam']] or [0]) + 1)
                qid = self.add_q(a['p_exam'], pos, a['p_q'].strip(), o, a['p_correct'], a.get('p_explanation'), a.get('p_topic'))
            return ok(qid)
        if fn == 'admin_import_questions':
            rows = a['p_rows']; staged = []
            if not rows: return bad('no rows to import')
            if len(rows) > 1000: return bad('at most 1000 questions per import')
            base = max([q['pos'] for q in self.qs.values() if q['exam_id'] == a['p_exam']] or [0])
            for i, r in enumerate(rows, 1):
                if not 0 <= int(r['correct']) < len(r['options']): return bad(f'row {i}: choose the correct option')
                staged.append((base + i, r))
            for pos, r in staged: self.add_q(a['p_exam'], pos, r['q'], r['options'], int(r['correct']), r.get('explanation'), r.get('topic'))
            return ok({'ok': True, 'imported': len(staged)})
        if fn == 'admin_exam_results': return ok(self.results.get(a['p_exam'], []))
        if fn == 'admin_exam_question_stats':
            return ok([dict(question_id=q['id'], pos=q['pos'], q=q['q'], right_n=2, wrong_n=1, skipped_n=0, pct_right=66.7) for q in self.qs.values() if q['exam_id'] == a['p_exam']])
        if fn == 'admin_regrade_exam': return ok({'ok': True, 'attempts': 3, 'changed': 1})
        if fn in ('admin_live_start', 'admin_live_end', 'admin_live_reset'):
            e = self.exams.get(a['p_exam'])
            if not e or e['exam_type'] != 'live': return bad('not a live exam')
            if fn == 'admin_live_start':
                if not e['published']: return bad('publish the exam first')
                import datetime
                e.update(live_state='running', live_started_at=datetime.datetime.now(datetime.timezone.utc).isoformat())
            elif fn == 'admin_live_end': e['live_state'] = 'ended'
            else: e.update(live_state='idle', live_started_at=None)
            return ok({'ok': True})
        return ok({})

def err(m): return m

# ------------------------------------------------------------------------------------------ runner
PASS = []; FAIL = []
def check(cond, label):
    (PASS if cond else FAIL).append(label)
    print(('  ok   ' if cond else '  FAIL ') + label)

def run():
    be = Backend()
    errors = []
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='Asia/Dhaka', accept_downloads=True)
        ctx.add_init_script("sessionStorage.setItem('smc_admin_sess', JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000}));")
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errors.append('console.error: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text and 'fonts.g' not in m.text else None)
        def serve(route, request):
            if request.url.startswith(ORIGIN) : return route.fulfill(status=200, content_type='text/html; charset=utf-8', body=HTML)
            return route.abort()
        ctx.route(re.compile(r'^https://admin\.test/.*'), serve)
        ctx.route(re.compile(r'^https://' + re.escape(SB) + r'/.*'), be.handle)
        ctx.route(re.compile(r'^https://(?!admin\.test|' + re.escape(SB) + r').*'), lambda r, q: r.abort())

        def toasts(): return pg.eval_on_selector_all('#toasts .t-tx', 'els => els.map(e => e.textContent)')
        def wait_toast(sub, t=4000):
            pg.wait_for_function("s => [...document.querySelectorAll('#toasts .t-tx')].some(e => e.textContent.includes(s))", arg=sub, timeout=t)
        def rpcs(fn): return [b for (m, pth, b) in be.log if pth.startswith('/rest/v1/rpc/' + fn)]
        def reqs(m_, frag): return [b for (m, pth, b) in be.log if m == m_ and frag in pth]
        def sheet_title(): return pg.inner_text('#sht')

        pg.goto(ORIGIN + '/admin/index.html#exams')
        pg.wait_for_selector('text=নতুন MCQ এক্সাম', timeout=15000)
        pg.wait_for_selector('.adm-tbl tbody tr', timeout=8000)

        print('\n[1] list')
        rows = pg.locator('.adm-tbl tbody tr'); check(rows.count() == 2, 'two exams listed')
        txt = pg.inner_text('.adm-tbl')
        check('লাইভ' in txt and 'MCQ' in txt, 'type chips (MCQ / লাইভ) shown')
        check('SSC 2027' in txt and 'HSC 2027' in txt, 'class shown')
        check(pg.locator('button[data-act=live-exam]').count() == 1, 'live button only on the live exam')
        check(pg.locator('button[data-act=mq-filter]').count() == 3, 'class filter chips (all + 2)')
        pg.click('button[data-act=mq-filter][data-id="HSC 2027"]')
        check(pg.locator('.adm-tbl tbody tr').count() == 1 and 'Live B' in pg.inner_text('.adm-tbl'), 'filter narrows list')
        pg.click('button[data-act=mq-filter][data-id="*"]')
        check(pg.locator('.adm-tbl tbody tr').count() == 2, 'filter reset')

        print('\n[2] create exam (live) + validation')
        pg.click('button[data-act=new-exam]'); pg.wait_for_selector('#f-mcx')
        check(pg.locator('#f-mcx select[name=published]').count() == 0, 'create form has no publish switch (always draft)')
        pg.fill('#f-mcx input[name=title]', 'Friday Live Test'); pg.select_option('#f-mcx select[name=exam_type]', 'live')
        check(not pg.is_visible('#mq-sched'), 'schedule fields hidden for live')
        pg.fill('#f-mcx input[name=duration_min]', '0'); pg.click('#f-mcx button[type=submit]')
        wait_toast('সময় ১ থেকে ৬০০'); check(len(reqs('POST', 'mcq_exams')) == 0, 'invalid duration blocked client-side, nothing sent')
        pg.fill('#f-mcx input[name=duration_min]', '20'); pg.fill('#f-mcx input[name=neg_mark]', '0.25')
        pg.fill('#f-mcx input[name=subject]', 'গণিত'); pg.check('#f-mcx input[name=floor_zero]'); pg.check('#f-mcx input[name=shuffle_opts]')
        pg.select_option('#f-mcx select[name=review_mode]', 'after_submit')
        pg.click('#f-mcx button[type=submit]'); pg.wait_for_function("() => document.querySelectorAll('.adm-tbl tbody tr').length === 3")
        b = reqs('POST', 'mcq_exams')[-1]
        check(b['exam_type'] == 'live' and b['published'] is False and b['starts_at'] is None and b['ends_at'] is None, 'POST: live, draft, no window')
        check(b['duration_min'] == 20 and b['neg_mark'] == 0.25 and b['floor_zero'] is True and b['shuffle_opts'] is True and b['shuffle_q'] is False, 'POST: numbers + flags')
        check(b['subject'] == 'গণিত' and b['review_mode'] == 'after_submit', 'POST: subject + review_mode')
        check('mcq_questions' not in b, 'POST body does not leak embedded count field')

        print('\n[3] edit scheduled exam: window validation + time zone round trip')
        pg.click('tr:has-text("Scheduled A") button[data-act=edit-exam]'); pg.wait_for_selector('#f-mcx')
        pg.fill('input[name=starts_at]', '2026-12-01T10:00'); pg.fill('input[name=ends_at]', '2026-12-01T09:00')
        pg.click('#f-mcx button[type=submit]'); wait_toast('শেষের সময় শুরুর পরে')
        check(len(reqs('PATCH', 'mcq_exams')) == 0, 'end before start blocked client-side')
        pg.fill('input[name=ends_at]', '2026-12-01T12:00'); pg.fill('input[name=pre_minutes]', '5')
        pg.click('#f-mcx button[type=submit]'); pg.wait_for_function("() => !document.querySelector('#sh').classList.contains('o')")
        pa = reqs('PATCH', 'mcq_exams')[-1]
        check(pa['starts_at'] == '2026-12-01T04:00:00.000Z' and pa['ends_at'] == '2026-12-01T06:00:00.000Z', 'Dhaka 10:00–12:00 stored as 04:00–06:00Z: ' + str(pa['starts_at']))
        check(pa['pre_minutes'] == 5, 'pre_minutes sent')
        pg.click('tr:has-text("Scheduled A") button[data-act=edit-exam]'); pg.wait_for_selector('#f-mcx')
        check(pg.input_value('input[name=starts_at]') == '2026-12-01T10:00', 'editor re-shows the same local time (old UTC-slice bug fixed)')
        pg.keyboard.press('Escape')

        print('\n[4] publish guard (empty exam)')
        pg.goto(ORIGIN + '/admin/index.html#exams'); pg.wait_for_selector('.adm-tbl tbody tr')
        pg.click('tr:has-text("Scheduled A") button[data-act=pub-exam]'); wait_toast('প্রশ্ন ছাড়া প্রকাশ করা যাবে না')
        check(pg.inner_text('tr:has-text("Scheduled A") button[data-act=pub-exam]').strip() == 'খসড়া', 'exam stays draft; server message translated')

        print('\n[5] question bank: add / validate / edit / options')
        pg.click('tr:has-text("Scheduled A") button[data-act=qbank-exam]'); pg.wait_for_selector('#f-mcqq')
        check(pg.locator('#f-mcqq input[type=radio]').count() == 4, 'starts with 4 options')
        pg.fill('#f-mcqq textarea[name=q]', 'What is 2+2?')
        for i, t in enumerate(['3', '4', '5', '6']): pg.fill(f'#f-mcqq input[name=o{i}]', t)
        pg.click('#f-mcqq button[type=submit]'); wait_toast('সঠিক উত্তর বেছে নিন')
        check(len(rpcs('admin_save_question')) == 0, 'no correct answer chosen -> blocked client-side')
        pg.click('#mq-oadd'); pg.click('#mq-oadd')
        check(pg.locator('#f-mcqq input[type=radio]').count() == 6 and pg.locator('#mq-oadd').count() == 0, 'up to 6 options, add button disappears at 6')
        pg.click('#f-mcqq button[type=submit]'); wait_toast('সব অপশন লিখুন')
        pg.click('[data-orm="5"]'); pg.click('[data-orm="4"]')
        check(pg.locator('#f-mcqq input[type=radio]').count() == 4 and pg.input_value('#f-mcqq input[name=o1]') == '4', 'removing options keeps typed text')
        pg.check('#f-mcqq input[name=correct][value="1"]')
        pg.fill('#f-mcqq textarea[name=explanation]', '2+2 equals 4'); pg.fill('#f-mcqq input[name=topic]', 'Arithmetic')
        pg.click('#f-mcqq button[type=submit]'); pg.wait_for_selector('#mcq-wrap [data-qedit]')
        sq = rpcs('admin_save_question')[-1]
        check(sq['p_id'] is None and sq['p_correct'] == 1 and sq['p_options'] == ['3', '4', '5', '6'] and sq['p_exam'] == 'ex-A', 'RPC payload: create, correct index 1, 4 options')
        check(sq['p_explanation'] == '2+2 equals 4' and sq['p_topic'] == 'Arithmetic' and sq['p_pos'] is None, 'explanation/topic sent; position auto')
        check('✓' in pg.inner_text('#mcq-wrap') and 'ব্যাখ্যা: 2+2 equals 4' in pg.inner_text('#mcq-wrap'), 'list marks the key and shows the explanation')
        check(pg.input_value('#f-mcqq textarea[name=q]') == '', 'form reset for the next question')
        pg.click('[data-qedit]'); pg.wait_for_function("() => document.querySelector('#f-mcqq input[name=correct]:checked')")
        check(pg.input_value('#f-mcqq textarea[name=q]') == 'What is 2+2?' and pg.input_value('#f-mcqq input[name=pos]') == '1', 'edit loads the question + saved key')
        pg.fill('#f-mcqq textarea[name=q]', 'What is two plus two?'); pg.check('#f-mcqq input[name=correct][value="2"]')
        pg.click('#f-mcqq button[type=submit]'); pg.wait_for_selector('#mcq-wrap small:has-text("2+2 equals 4")') if False else pg.wait_for_function("() => document.querySelector('#mcq-wrap [data-qedit]') && document.querySelector('#mcq-wrap').innerText.includes('two plus two')")
        sq = rpcs('admin_save_question')[-1]
        check(sq['p_id'] and sq['p_correct'] == 2 and sq['p_pos'] == 1, 'RPC payload: edit keeps id + position, key changed')

        print('\n[6] Excel / CSV import')
        pg.click('#mq-imp'); pg.wait_for_selector('#mqi-file', state='attached')
        pg.set_input_files('#mqi-file', os.path.join(FX, 'old.xls')); pg.wait_for_selector('#mqi-pv :text(".xls")')
        check(pg.is_disabled('#mqi-go'), '.xls rejected with a clear message')
        pg.set_input_files('#mqi-file', os.path.join(FX, 'badcols.csv')); pg.wait_for_selector('#mqi-pv :text("কলামের নাম মেলেনি")')
        check(pg.is_disabled('#mqi-go'), 'wrong header rejected')
        pg.set_input_files('#mqi-file', os.path.join(FX, 'ansi.csv')); pg.wait_for_selector('#mqi-pv :text("অপঠনযোগ্য")')
        check(True, 'non-UTF-8 CSV warns about encoding')
        pg.set_input_files('#mqi-file', os.path.join(FX, 'q.csv')); pg.wait_for_selector('#mqi-pv :text("ঠিক আছে")')
        check('২টি প্রশ্ন ঠিক আছে' in pg.inner_text('#mqi-pv'), 'CSV: 2 valid (quotes + newline in cell + Bengali digit answer)')
        pg.set_input_files('#mqi-file', os.path.join(FX, 'good.xlsx')); pg.wait_for_selector('#mqi-pv :text("বাদ যাবে")')
        pv = pg.inner_text('#mqi-pv')
        check('৩টি প্রশ্ন ঠিক আছে' in pv and '২টি সারি বাদ যাবে' in pv, 'XLSX read in the browser: 3 valid, 2 skipped: ' + pv[:60].replace('\n', ' '))
        check('সারি ৪' in pv and 'সারি ৭' in pv, 'skipped rows reported by spreadsheet row number')
        check('ঢাকা' in pv, 'Bengali text survives')
        check(pg.inner_text('#mqi-go').strip() == '৩টি প্রশ্ন ইমপোর্ট করুন' and not pg.is_disabled('#mqi-go'), 'import button shows the count')
        pg.click('#mqi-go'); pg.wait_for_selector('#f-mcqq'); wait_toast('৩টি প্রশ্ন ইমপোর্ট হয়েছে')
        ib = rpcs('admin_import_questions')[-1]
        check(len(ib['p_rows']) == 3 and ib['p_exam'] == 'ex-A', 'RPC called once with the 3 valid rows')
        r0 = ib['p_rows'][0]
        check(r0['correct'] == 0 and r0['topic'] == 'ভূগোল' and r0['explanation'] == 'ঢাকা রাজধানী & বৃহত্তম শহর', 'row mapping + HTML entity decoded')
        check(ib['p_rows'][1]['options'] == ['3', '4', '5', '6'] and ib['p_rows'][1]['correct'] == 1, 'numeric cells and numeric answer')
        check(pg.locator('[data-qedit]').count() == 4, 'bank reloads with 1 + 3 questions')
        pg.keyboard.press('Escape')

        print('\n[7] publish now allowed')
        pg.goto(ORIGIN + '/admin/index.html#exams'); pg.wait_for_selector('.adm-tbl tbody tr')
        pg.click('tr:has-text("Scheduled A") button[data-act=pub-exam]'); wait_toast('এক্সাম প্রকাশিত হয়েছে')
        check(be.exams['ex-A']['published'] is True, 'published on the server')

        print('\n[8] results, analysis, CSV export, regrade')
        pg.click('tr:has-text("Live B") button[data-act=results-exam]'); pg.wait_for_selector('#mqr table tbody tr')
        check(pg.locator('#mqr table tbody tr').count() == 3, 'three results')
        t = pg.inner_text('#mqr')
        check('রহিম' in t and 'অটো-ক্লোজ' in t, 'auto-closed attempt marked')
        check('২বার' in t and 'ট্যাব-সুইচ সতর্কতা' in t, 'tab-switch warnings shown + summary')
        check('রোল 7' in t, 'class / roll from the roster shown')
        check(t.index('রহিম') > t.index('HYPERLINK') , 'keeps server ranking order')
        pg.click('[data-t=q]'); pg.wait_for_selector('#mqr :text("সঠিকের হার")'); check('৬৬.৭%' in pg.inner_text('#mqr'), 'question analysis tab')
        pg.click('[data-t=res]')
        with pg.expect_download() as dl: pg.click('#mqr-csv')
        raw = open(dl.value.path(), 'rb').read()
        check(raw[:3] == b'\xef\xbb\xbf', 'CSV has UTF-8 BOM (Bengali opens correctly in Excel)')
        txt = raw.decode('utf-8-sig')
        check("\"'=HYPERLINK" in txt, 'formula-injection guard on a hostile student name')
        check(txt.splitlines()[0].startswith('"Rank","Name"') and 'রহিম' in txt, 'CSV header + Bengali')
        pg.click('#mqr-rg'); pg.wait_for_selector('#mqcf-yes'); pg.click('#mqcf-yes'); wait_toast('১টির স্কোর বদলেছে')
        check(len(rpcs('admin_regrade_exam')) == 1, 'regrade runs only after confirmation')
        pg.wait_for_selector('#mqr table tbody tr')
        pg.click('#mqr-rg'); pg.wait_for_selector('#mqcf-no'); pg.click('#mqcf-no'); pg.wait_for_selector('#mqr table tbody tr')
        check(len(rpcs('admin_regrade_exam')) == 1, 'cancel returns to results without regrading')
        pg.keyboard.press('Escape')

        print('\n[9] live controls')
        pg.click('tr:has-text("Live B") button[data-act=live-exam]'); pg.wait_for_selector('#mql-start')
        check('শুরুর অপেক্ষায়' in pg.inner_text('#mql') and '২০:০০'.replace('২০', '২০') != '', 'idle state shown')
        pg.click('#mql-start'); pg.wait_for_selector('#mql-end'); wait_toast('লাইভ পরীক্ষা শুরু হয়েছে')
        check(len(rpcs('admin_live_start')) == 1 and be.exams['ex-B']['live_state'] == 'running', 'start RPC; state running')
        tm1 = pg.inner_text('#mql-t'); pg.wait_for_timeout(1300); tm2 = pg.inner_text('#mql-t')
        check(tm1 != tm2 and ':' in tm2, 'countdown ticks: ' + tm1 + ' -> ' + tm2)
        pg.click('#mql-end'); pg.wait_for_selector('#mqcf-yes'); pg.click('#mqcf-yes'); pg.wait_for_selector('#mql-reset'); wait_toast('লাইভ পরীক্ষা শেষ হয়েছে')
        check(be.exams['ex-B']['live_state'] == 'ended', 'end RPC after confirm')
        pg.click('#mql-reset'); wait_toast('রিসেট হয়েছে'); pg.wait_for_function("() => !document.querySelector('#mql-reset')"); check(be.exams['ex-B']['live_state'] == 'idle', 'reset RPC')
        pg.keyboard.press('Escape')
        pg.click('tr:has-text("Friday Live Test") button[data-act=live-exam]'); pg.wait_for_selector('#mql-start')
        check(pg.is_disabled('#mql-start'), 'draft / empty live exam cannot be started from the UI')
        pg.keyboard.press('Escape')

        print('\n[10] classes & subjects')
        pg.click('button[data-act=mq-classes]'); pg.wait_for_selector('#mqc-add')
        pg.fill('#mqc-new', 'Class 9'); pg.click('#mqc-add'); pg.wait_for_selector('#mqc :text("Class 9")')
        pg.fill('#mqc-new', 'Class 9'); pg.click('#mqc-add'); wait_toast('এই নামটি আগেই আছে')
        pg.fill('[data-sin]', 'Physics'); pg.click('[data-sadd]'); pg.wait_for_selector('#mqc .mq-tp:has-text("Physics")')
        check(len(be.classes) == 1 and len(be.subjects) == 1, 'class + subject created; duplicate rejected with a Bengali message')
        pg.keyboard.press('Escape')
        pg.click('button[data-act=new-exam]'); pg.wait_for_selector('#f-mcx')
        opts = pg.eval_on_selector_all('#mq-cls-dl option', 'o => o.map(x => x.value)'); sopts = pg.eval_on_selector_all('#mq-sub-dl option', 'o => o.map(x => x.value)')
        check('Class 9' in opts and 'Physics' in sopts, 'editor suggests the managed class and subject')
        pg.keyboard.press('Escape')
        pg.click('button[data-act=mq-classes]'); pg.wait_for_selector('[data-cdel]'); pg.click('[data-cdel]'); pg.wait_for_selector('#mqcf-yes'); pg.click('#mqcf-yes')
        pg.wait_for_function("() => document.querySelector('#mqc') && !document.querySelector('[data-cdel]')")
        check(len(be.classes) == 0 and len(be.subjects) == 0, 'class delete (after confirm) removes its subjects')
        pg.keyboard.press('Escape')

        print('\n[11] delete')
        pg.click('tr:has-text("Live B") button[data-act=del-exam]'); pg.wait_for_selector('#cf-yes'); pg.click('#cf-yes')
        wait_toast('ফলাফল আছে'); check('ex-B' in be.exams, 'exam with student attempts cannot be deleted; reason shown')
        pg.click('tr:has-text("Friday Live Test") button[data-act=del-exam]'); pg.wait_for_selector('#cf-yes'); pg.click('#cf-yes')
        wait_toast('এক্সাম মুছে ফেলা হয়েছে'); check(not any(e['title'] == 'Friday Live Test' for e in be.exams.values()), 'exam without attempts deleted')

        print('\n[12] step38 not installed')
        be.missing_step38 = True
        pg.reload(); pg.wait_for_selector('text=step38_mcq_v2', timeout=10000)
        check(True, 'clear message tells the admin to run step38')

        print('\n[13] hygiene')
        stor = pg.evaluate("() => Object.keys(localStorage).filter(k => /mcq|exam|imp_/i.test(k))")
        check(stor == [], 'no MCQ data in localStorage: ' + str(stor))
        check(not [e for e in errors if 'mq' in e.lower() or 'mcq' in e.lower() or 'is not defined' in e or 'TypeError' in e], 'no JS errors from the portal: ' + str(errors[:3]))
        br.close()
    print(f'\n{len(PASS)} passed, {len(FAIL)} failed')
    if FAIL: print('FAILED:', *FAIL, sep='\n  - '); sys.exit(1)

if __name__ == '__main__':
    print('e2e_admin.run() is retired (the in-panel Exam Portal was removed in v30). Use tests/phase4/check_cutover.py; ui_*.py import this file as a harness.')
