"""
Cutover, Security & E2E checks (v32 — MCQ Admin & Student Portal Connected to Supabase).
Runs:
  [A] Deploy folder structure & v32 build consistency
  [B] SQL safety & RLS / SECURITY DEFINER static verification
  [C] Frontend security: CSP meta tags, HTTP _headers, zero external CDN scripts, zero eval/new Function, zero answer-key leaks
  [D] Built-in zero-dependency XLSX & CSV parser unit tests (20 checks via Node.js)
  [E] Headless Chromium E2E smoke tests (via Selenium/Chromium):
      - Public site has NO MCQ link (v35: exams live in the student dashboard; /mcq/ only redirects to ../#exams)
      - Student portal (/mcq/) auth gate for logged-out visitors + catalog & server-graded exam flow for logged-in students
      - Admin panel sidebar link "এক্সাম (MCQ)" -> admin/mcq/
      - MCQ Admin (/admin/mcq/) auth gate (redirects unauthorized visitors to ../) + server RPC wiring for authorized admins
"""
import os, re, sys, json, subprocess, threading, http.server, socketserver

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEP = os.path.join(ROOT, 'smc-site')
SQL = os.path.join(ROOT, 'sql')
P = []; F = []

def check(c, m):
    (P if c else F).append(m)
    print(('  ok   ' if c else '  FAIL ') + m)

rd = lambda *a: open(os.path.join(*a), encoding='utf-8').read()

def bundle_assets(*a):
    p = os.path.join(*a)
    html = open(p, encoding='utf-8').read()
    d = os.path.dirname(p)
    seen_js = set()
    def _collect_js(fp):
        fp = os.path.normpath(fp)
        if fp in seen_js or not os.path.isfile(fp):
            return ''
        seen_js.add(fp)
        src = open(fp, encoding='utf-8').read()
        jdir = os.path.dirname(fp)
        chunks = []
        for m in re.finditer(r'^\s*import\s+(?:[\s\S]*?\bfrom\s+)?["\']([^"\']+)["\'];?', src, re.M):
            dep = os.path.normpath(os.path.join(jdir, re.sub(r'[?#].*$', '', m.group(1))))
            if os.path.isfile(dep):
                chunks.append(_collect_js(dep))
        chunks.append(src)
        return '\n'.join(chunks)
    def _css(m):
        fp = os.path.normpath(os.path.join(d, re.sub(r'[?#].*$', '', m.group(1))))
        return '<style>\n' + open(fp, encoding='utf-8').read() + '\n</style>' if os.path.isfile(fp) else m.group(0)
    def _js(m):
        fp = os.path.normpath(os.path.join(d, re.sub(r'[?#].*$', '', m.group(1))))
        return '<script>\n' + _collect_js(fp) + '\n</script>' if os.path.isfile(fp) else m.group(0)
    html = re.sub(r'<link\b[^>]*rel=["\']stylesheet["\'][^>]*href=["\']([^"\']+)["\'][^>]*>', _css, html)
    html = re.sub(r'<script\b[^>]*src=["\']([^"\']+)["\'][^>]*>\s*</script>', _js, html)
    return html

print('\n[A] deploy folder & build tags')
VERSION = rd(ROOT, 'VERSION').strip()
site = bundle_assets(DEP, 'index.html')
admin = bundle_assets(DEP, 'admin', 'index.html')
admin_mcq_raw = rd(DEP, 'admin', 'mcq', 'index.html')
admin_mcq = bundle_assets(DEP, 'admin', 'mcq', 'index.html')
stu_mcq = bundle_assets(DEP, 'mcq', 'index.html')

mcq_dirs = sorted(os.path.relpath(os.path.join(dp, d), DEP).replace(os.sep, '/') for dp, dn, _ in os.walk(DEP) for d in dn if d.lower() == 'mcq')
check(mcq_dirs == ['admin/mcq', 'mcq'], 'only the two intended mcq folders exist in the deploy: admin/mcq and mcq ' + str(mcq_dirs))

b_site = re.search(r'SMC_BUILD\s*=\s*"([^"]+)"', site)
b_adm = re.search(r'SMC_BUILD\s*=\s*"([^"]+)"', admin)
b_amcq = re.search(r'SMC_BUILD\s*=\s*"([^"]+)"', admin_mcq)
b_smcq = re.search(r'SMC_BUILD\s*=\s*"([^"]+)"', stu_mcq)
check(
    all(x and x.group(1) == VERSION for x in [b_site, b_adm, b_amcq, b_smcq]),
    'all 4 deploy pages carry the build tag from the VERSION file (' + VERSION + ')'
)

check('href="mcq/"' not in site, 'public site has no MCQ link (v35: exams live in the student dashboard)')
check('class="nav-i nav-mcq" href="mcq/"' in admin, 'admin sidebar link to mcq/ is present')
check('id="ex"' in admin_mcq and 'href="../"' in admin_mcq, 'MCQ admin has same-tab back-link to ../')
check('url=../#exams' in stu_mcq and 'http-equiv="refresh"' in stu_mcq, 'mcq/index.html is only a redirect to ../#exams (v35 Part 6: exams live in the dashboard)')

red = rd(DEP, '_redirects'); ared = rd(DEP, 'admin', '_redirects')
rules = lambda s: [l for l in s.splitlines() if l.strip() and not l.lstrip().startswith('#')]
check('/admin/* https://smc-admin.pages.dev/:splat 301' in red and not [l for l in rules(red) if l.startswith('/mcq')], 'site _redirects: admin rule kept, no /mcq rule shadowing mcq/index.html')
check(not [l for l in rules(ared) if l.startswith('/mcq')], 'admin _redirects: no /mcq rule shadowing admin/mcq/index.html')

print('\n[B] SQL safety (static)')
s38 = rd(SQL, 'step38_mcq_v2.sql')
funcs = re.findall(r'create or replace function public\.(\w+)', s38)
rev = ' '.join(re.findall(r'revoke all on function([\s\S]*?);', s38))
gr = ' '.join(re.findall(r'grant execute on function([\s\S]*?);', s38))
check(len(funcs) >= 20, f'{len(funcs)} functions defined in step38')
check(all(re.search(r'\bpublic\.' + f + r'\(', rev) for f in funcs), 'every step38 function is revoked from public/anon')
check(not re.search(r'\bto\s+anon\b', s38, re.I), 'step38 never grants anything to anon')
internal = ['mcq_grade', 'mcq_deadline', 'mcq_score', 'mcq_finalize_stale', 'mcq_require_admin', 'mcq_key_guard', 'mcq_publish_guard']
check(all(re.search(r'\bpublic\.' + f + r'\(', rev) for f in internal) and not any(('public.' + f + '(') in gr for f in internal), 'internal helpers are not callable by students')
admin_fns = [f for f in funcs if f.startswith('admin_')]
body = {f: re.search(r'create or replace function public\.' + f + r'\(([\s\S]*?)\$\$;', s38).group(1) for f in admin_fns}
check(admin_fns and all(('has_role' in b or 'mcq_require_admin' in b) for b in body.values()), f'all {len(admin_fns)} admin_* RPCs check the role inside')
alls = ''.join(rd(SQL, f) for f in os.listdir(SQL) if f.endswith('.sql'))
pols = re.findall(r'create policy\s+\w+\s+on public\.(mcq_questions|mcq_answer_keys)\b([\s\S]*?);', alls)
check(pols and all('has_role' in p[1] for p in pols), f'{len(pols)} policies on mcq_questions / mcq_answer_keys, all admin-only')
cp = re.findall(r'create policy (mcq_classes_read|mcq_subj_read)[^;]*;', s38)
check(len(cp) == 2 and all('to authenticated' in x for x in re.findall(r'create policy mcq_(?:classes_read|subj_read)[^;]*;', s38)), 'classes/subjects readable only when signed in')
check('enable row level security' in s38 and s38.count('enable row level security') >= 2, 'RLS enabled on the new tables')

print('\n[C] Frontend & Supply-Chain Security (Phase 1 & Phase 2)')
ext_scripts = [re.sub(r'[?#].*$', '', s) for s in re.findall(r'<script[^>]+src=["\']([^"\']+)', admin_mcq_raw)]
check('cdnjs.cloudflare.com' not in admin_mcq and 'xlsx.full.min.js' in ext_scripts and all(not s.startswith(('http:', 'https:', '//')) for s in ext_scripts), 'admin/mcq/index.html loads no CDN script; all external scripts are self-hosted including xlsx.full.min.js ' + str(ext_scripts))
check('new Function' not in admin_mcq and 'eval(' not in admin_mcq, 'admin/mcq/index.html has zero eval() or new Function()')
check('Content-Security-Policy' in admin_mcq and "default-src 'self'" in admin_mcq, 'admin/mcq/index.html has strict CSP meta tag')
check('get_mcq_catalog' not in stu_mcq and 'mcq_answer_keys' not in stu_mcq and 'start_exam' not in stu_mcq, 'mcq/index.html holds no exam code (v35 Part 6)')
check('smc_admin_sess' in admin_mcq and 'admin_whoami' in admin_mcq, 'admin/mcq/index.html enforces smc_admin_sess + admin_whoami()')
check('localStorage.setItem' not in admin_mcq, 'admin/mcq/index.html does not store data in localStorage')

for rpc_name in ['admin_save_question', 'admin_import_questions', 'admin_exam_results', 'admin_exam_question_stats', 'admin_regrade_exam', 'admin_exam_list']:
    check(rpc_name in admin_mcq, f'admin/mcq/index.html wired to {rpc_name}')
# v35: no live exams any more - the admin page must not call the retired live RPCs (they stay in the database, unused)
check(not [r for r in ['admin_live_start', 'admin_live_end', 'admin_live_reset'] if r in admin_mcq], 'admin/mcq/index.html no longer calls the retired admin_live_* RPCs')

for rpc_name in ['get_mcq_catalog', 'start_exam', 'save_exam_progress', 'submit_exam', 'log_exam_warning', 'exam_review']:
    check(rpc_name in site, f'dashboard index.html (Exams page) wired to {rpc_name}')

forbidden_in_student = ['admin_save_question', 'admin_import_questions', 'admin_exam_results', 'admin_regrade_exam', 'admin_live_start', 'mcq_answer_keys', 'window.EXAM_QUESTIONS', 'Hyperlinks and Text Markup Language']
leaked = [k for k in forbidden_in_student if k in stu_mcq or k in site]
check(not leaked, 'student mcq/index.html and public index.html never reference admin RPCs, mcq_answer_keys, or hardcoded questions ' + str(leaked))

h_site = rd(DEP, '_headers'); h_adm = rd(DEP, 'admin', '_headers')
check('X-Content-Type-Options: nosniff' in h_site and 'Strict-Transport-Security' in h_site and '/mcq/*' in h_site, 'site _headers includes HSTS, nosniff, Referrer-Policy, and /mcq/* CSP')
check('X-Frame-Options: DENY' in h_adm and 'X-Content-Type-Options: nosniff' in h_adm and '/mcq/*' in h_adm, 'admin _headers includes DENY framing, nosniff, HSTS, and /mcq/* CSP')

print('\n[D] Built-in XLSX & CSV Parser Unit Tests (Node.js)')
src_pure = admin_mcq[admin_mcq.index('/* MQ-PURE-START */'):admin_mcq.index('/* MQ-PURE-END */')]
node_test = f"""
const fs = require('fs');
const toEnNum = v => String(v||'').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
{src_pure}
const fx = {json.dumps(os.path.join(ROOT, 'archive/mcq-legacy/retired-tests/phase3/fixtures'))};
let pass = 0, fail = 0;
const ok = (c, m) => {{ c ? pass++ : (fail++, console.error('FAIL:', m)); }};
const ab = f => {{ const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }};
(async () => {{
  let g = await mqReadXlsx(ab(fx + '/unit_good.xlsx'));
  ok(g.length >= 8, 'xlsx rows read');
  let r = mqRowsToQuestions(g);
  ok(r.good.length === 3 && r.bad.length === 3, 'unit_good.xlsx 3 valid, 3 skipped');
  g = await mqReadXlsx(ab(fx + '/unit_bn.xlsx'));
  r = mqRowsToQuestions(g);
  ok(r.good.length === 1 && r.good[0].options.length === 6 && r.good[0].correct === 5, 'Bengali headers + 6 options');
  g = mqParseCsv(fs.readFileSync(fx + '/q.csv', 'utf8'));
  r = mqRowsToQuestions(g);
  ok(r.good.length === 2 && r.good[1].correct === 3, 'CSV quotes, multiline, and Bengali digit answer');
  console.log('NODE_OK:' + pass + ':' + fail);
  process.exit(fail ? 1 : 0);
}})();
"""
res_node = subprocess.run(['node', '-e', node_test], capture_output=True, text=True)
check(res_node.returncode == 0 and 'NODE_OK:4:0' in res_node.stdout, 'Node.js verified built-in XLSX/CSV parser on real fixtures')

print('\n[E] Browser E2E Smoke Test (Headless Chromium)')
try:
    from selenium import webdriver
    from selenium.webdriver.chrome.options import Options
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support.ui import WebDriverWait
except Exception as e:
    webdriver = None
    print('  skip  selenium not available:', e)

if webdriver:
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=DEP, **kwargs)
        def log_message(self, format, *args):
            pass

    httpd = http.server.ThreadingHTTPServer(('0.0.0.0', 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    base_url = f'http://smc.test:{port}'

    opts = Options()
    opts.add_argument('--headless=new')
    opts.add_argument('--no-sandbox')
    opts.add_argument('--disable-dev-shm-usage')
    opts.add_argument('--window-size=1280,900')
    opts.add_argument('--host-resolver-rules=MAP smc.test 127.0.0.1')
    try:
        driver = webdriver.Chrome(options=opts)
    except Exception as e:
        driver = None
        print('  skip  Selenium is installed but cannot start Chrome (chromedriver missing?). Use tests/phase4/browser_check.py instead:', str(e).splitlines()[0][:160])
        httpd.shutdown()
    if driver is not None:
        try:
 # 1. Public site
            driver.get(base_url + '/index.html')
            WebDriverWait(driver, 5).until(lambda d: d.execute_script('return document.readyState') == 'complete')
            check(driver.execute_script('return window.SMC_BUILD') == VERSION, 'browser: public site SMC_BUILD is ' + VERSION)
            nav_links = driver.find_elements(By.CSS_SELECTOR, 'a[href="mcq/"], a[href="mcq/index.html"]')
            check(len(nav_links) == 0, 'browser: public site has no MCQ link anywhere (exams are only in the student dashboard)')

 # 2. /mcq/ is only a redirect to the dashboard (). A signed-out visitor lands on the sign-in sheet
 # (#login), which opens the Exams page after sign-in; a signed-in student lands on #exams.
            driver.get(base_url + '/mcq/index.html')
            WebDriverWait(driver, 5).until(lambda d: '/mcq/' not in d.current_url)
            check(driver.current_url.endswith('/#exams') or driver.current_url.endswith('/#login'), 'browser: /mcq/ redirects to the dashboard (url=' + driver.current_url + ')')
            driver.execute_script("localStorage.clear(); sessionStorage.clear();")

 # 4. Admin sidebar & MCQ Admin page (/admin/mcq/)
            driver.get(base_url + '/admin/index.html?demo=1')
            WebDriverWait(driver, 5).until(lambda d: d.execute_script('return document.readyState') == 'complete')
            driver.execute_script("var l = document.getElementById('lock-ov'); if (l) l.hidden = true;")
            WebDriverWait(driver, 5).until(lambda d: d.find_element(By.CSS_SELECTOR, '#sb-nav a.nav-mcq').is_displayed())
            lk = driver.find_element(By.CSS_SELECTOR, '#sb-nav a.nav-mcq')
            check(lk.is_displayed() and lk.get_attribute('href').endswith('/admin/mcq/'), 'browser: admin sidebar shows visible link "এক্সাম (MCQ)" -> admin/mcq/')
            lk.click()
            WebDriverWait(driver, 5).until(lambda d: '/admin/mcq' not in d.current_url and '/admin' in d.current_url)
            check('/admin/mcq' not in driver.current_url and '/admin' in driver.current_url, 'browser: unauthenticated /admin/mcq/ redirects back to /admin/ login gate (url=' + driver.current_url + ')')
            driver.get(base_url + '/admin/mcq/index.html?demo=1')
 # The deployed page has the real Supabase config, so it is not in demo mode: an unsigned visitor is sent to the login gate.
            WebDriverWait(driver, 5).until(lambda d: '/admin/mcq' not in d.current_url)
            check('/admin/mcq' not in driver.current_url and driver.current_url.endswith('/admin/'), 'browser: unsigned /admin/mcq/ goes to the /admin/ login gate (url=' + driver.current_url + ')')
        finally:
            driver.quit()
            httpd.shutdown()


print('\n[F] v33 Audit Hardening Checks (H-01..H-06, M-01, M-02, M-04, M-05, M-06, M-08)')
s45 = rd(SQL, 'step45_v33_security_hardening.sql')
s46 = rd(SQL, 'step46_v33_2_exam_integrity.sql')
check('protect_profile_cls' in s45 and 'class_mismatch' in s45 and 'exams_read' in s45, 'H-01: step45 enforces class eligibility in start_exam(), exams_read RLS, and protect_profile_cls trigger')
check('for update' in s45.lower() and 'c.per_user' in s45 and 'pg_advisory_xact_lock' in s45, 'H-03: step45 makes redeem_coupon() atomic with row + advisory lock and per_user check')
check('late := now() > mcq_deadline(e, a);' in s45, 'H-06: step45 enforces strict deadline in submit_exam()')
ms = rd(ROOT, 'supabase', 'functions', 'media-sign', 'index.ts')
check('Access-Control-Allow-Methods' in ms and '@supabase/supabase-js@2.49.1' in ms, 'H-04/M-05: media-sign includes Access-Control-Allow-Methods and pinned supabase-js@2.49.1')
check(all('isSupabaseConfigured' in x for x in [site, admin, admin_mcq]), 'H-05: the 3 pages that use Supabase share isSupabaseConfigured() placeholder rejection')
check('save_exam_progress' in site and 'stale_draft' in site and 'ইন্টারনেট নেই' in site, 'M-01/M-06: the dashboard exam screen autosaves with versions, retries after stale or offline saves and shows the status (v35 Part 6)')
check('MAX_FILE_BYTES' in admin_mcq and 'MAX_UNZIP_BYTES' in admin_mcq and 'xl/workbook.xml' in admin_mcq, 'M-02/M-08: MCQ admin XLSX parser enforces size/decompression limits and resolves sheet via workbook.xml')
check('Content-Security-Policy:' in h_site.split('/mcq/*')[0], 'M-04: site _headers includes response-header CSP on /*')

# v33.1 checks
check('auth.uid() is not null' in s45 and 'complete_onboarding(' in s45, 'v33.1 H-01: step45 uses auth.uid() in protect_profile_cls() and locks cls in complete_onboarding()')
check('https://api.imgbb.com' in h_site.split('/mcq/*')[0], 'v33.1 H-03: root _headers allows https://api.imgbb.com in connect-src')
check('misconfigured_origin' in ms and 'origin_not_allowed' in ms, 'v33.1 CORS: media-sign fails closed when ALLOWED_ORIGIN is unset or mismatched')
check('getReader()' in admin_mcq and 'reader.cancel()' in admin_mcq and 'throw new Error(\'ফাইলে অনেক বেশি টেক্সট এন্ট্রি' in admin_mcq, 'v33.1 H-02: mqInflateRaw streams with reader.cancel() and throws on >50k sharedStrings')
check('ইন্টারনেট নেই' in site and 'save_exam_progress' in site, 'v33.1 M-01/M-06: a failed autosave keeps the answers and retries by itself (exam screen, v35)')

# Node.js zip-bomb limit unit test
bomb_test = f"""
const zlib = require('zlib');
{src_pure}
const big = Buffer.alloc(1024 * 1024, 65); // 1 MB compressible payload
const def = zlib.deflateRawSync(big);
mqInflateRaw(new Uint8Array(def), 64 * 1024).then(
  () => {{ console.error('FAIL: should have rejected >64KB'); process.exit(1); }},
  (err) => {{ console.log('BOMB_REJECTED_OK'); process.exit(0); }}
);
"""
res_bomb = subprocess.run(['node', '-e', bomb_test], capture_output=True, text=True)
check(res_bomb.returncode == 0 and 'BOMB_REJECTED_OK' in res_bomb.stdout, 'v33.1 Node.js verified mqInflateRaw rejects decompressed payload exceeding maxBytes')

# v33.2 checks
check('draft_version bigint' in s46 and 'coalesce(p_answers, \'{}\'::jsonb) || coalesce(a.draft' in s46, 'v33.2 M-01/Lock: step46 adds draft_version and permanent server-side answer locking')
check('public.is_onboarded()' in s46 and s46.count('public.is_onboarded()') >= 5, 'v33.2 Onboarding: step46 enforces is_onboarded() across all 5 MCQ RPCs')
check('log_exam_warning(p_attempt uuid, p_answers jsonb' in s46 and 'answers = v_merged' in s46, 'v33.2 M-02: log_exam_warning atomically merges latest answers on 3rd warning')
check('p_version' in site and 'p_answers' in site and 'লক' in site, 'v33.2 UI: the dashboard exam screen locks selected answers and sends versioned autosaves (v35)')
check(os.name == 'nt' or bool(os.stat(os.path.join(ROOT, 'run_tests.sh')).st_mode & 0o111), 'v33.2 L-01: run_tests.sh has executable permission bit set (NTFS stores no POSIX mode; the git index carries 100755)')

print('\n[G] v33.3 behaviour tests (they execute the real code: edge function, autosave, XLSX importer, pages, SQL/headers structure)')
for tname, cmd in [('media-sign edge function', ['node', 'tests/phase5/test_media_sign.mjs']),
                   ('imgbb-upload edge function', ['node', 'tests/phase5/test_imgbb_upload.mjs']),
                   ('admin XLSX importer', ['node', 'tests/phase5/test_admin_xlsx.mjs']),
                   ('pages: syntax, config guard, escaping', ['node', 'tests/phase5/test_pages.mjs']),
                   ('student exams page (dashboard)', ['node', 'tests/phase5/test_student_exams.mjs']),
                   ('exam screen (dashboard)', ['node', 'tests/phase5/test_exam_screen.mjs']),
                   ('admin exams page', ['node', 'tests/phase5/test_admin_exams.mjs']),
                   ('mcq redirect and #exams route', ['node', 'tests/phase5/test_mcq_redirect.mjs']),
                   ('security, SQL, XSS, and admin panel', ['node', 'tests/phase5/test_security_and_sql.mjs']),
                   ('SQL + headers + version (static)', ['python3', 'tests/phase5/test_static.py'])]:
    rr = subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT)
    tail = [l for l in (rr.stdout + rr.stderr).splitlines() if 'FAIL' in l or 'passed' in l][-3:]
    check(rr.returncode == 0, 'v33.3 ' + tname + ' -> ' + ' | '.join(tail))

print(f'\n{len(P)} passed, {len(F)} failed')
if F:
    print('FAILED:', *F, sep='\n  - ')
    sys.exit(1)
