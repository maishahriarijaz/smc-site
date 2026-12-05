// Comprehensive SQL, security, headers, assets, dashboard XSS, and admin panel behaviour tests.
// Pure Node + jsdom (runs identically on Windows, macOS, and Linux with no Python/Postgres needed).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { bundleHtml } from './_loader.mjs';

const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
const { JSDOM, VirtualConsole } = createRequire(import.meta.url)('jsdom');

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const rd = (...a) => fs.readFileSync(path.join(ROOT, ...a), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 
// 1. SQL static safety across step45 .. step54
// 
console.log('[1] SQL static safety (step45..step54)');
const sqlFiles = [
  'step45_v33_security_hardening.sql',
  'step46_v33_2_exam_integrity.sql',
  'step47_v35_scheduled_exams.sql',
  'step48_cleanup_dead_rpcs.sql',
  'step50_payment_hardening.sql',
  'step51_exam_hardening.sql',
  'step52_order_abuse_guards.sql',
  'step53_audit_and_integrity_fixes.sql',
  'step54_advisor_security_and_perf.sql',
  'step56_exampulse_upgrade.sql',
];
const funcsOf = s => [...s.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(/gi)].map(m => m[1]);

for (const fn of sqlFiles) {
  const s = rd('sql', fn);
  const fns = funcsOf(s);
  ok(fns.length === new Set(fns).size, `${fn}: no duplicate function definitions (${fns.length} functions)`);
  const dollarCount = (s.match(/\$\$/g) || []).length;
  ok(dollarCount % 2 === 0, `${fn}: $$ dollar quotes balanced`);
  const stripped = s.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''");
  const opens = (stripped.match(/\(/g) || []).length, closes = (stripped.match(/\)/g) || []).length;
  ok(opens === closes, `${fn}: parentheses balanced`);

 // Every SECURITY DEFINER function pins search_path
  const headers = [...s.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)[\s\S]*?\b(?:as\s+\$|as\s+\$function\$)/gi)];
  const missingSp = headers.filter(m => /security\s+definer/i.test(m[0]) && !/set\s+search_path/i.test(m[0])).map(m => m[1]);
  ok(!missingSp.length, `${fn}: every SECURITY DEFINER pins search_path` + (missingSp.length ? ` (bad: ${missingSp})` : ''));
}

const s53 = rd('sql', 'step53_audit_and_integrity_fixes.sql');
const logWarn = s53.slice(s53.indexOf('function public.log_exam_warning'), s53.indexOf('revoke all on function public.log_exam_warning'));
ok(/public\.is_onboarded\(\)/.test(logWarn) && /public\.is_student_blocked\(\)/.test(logWarn) &&
   /v_dl\s*:=\s*public\.mcq_deadline\(e,\s*a\)/.test(logWarn) && /now\(\)\s*>\s*v_dl\s*\+\s*interval\s+'3 seconds'/.test(logWarn),
  'step53 log_exam_warning enforces onboarding, blocked check, and deadline + 3s guard');
ok(/least\(greatest\(0,\s*extract\(epoch/.test(logWarn) && /duration_min\s*\*\s*60/.test(logWarn),
  'step53 log_exam_warning caps recorded seconds at duration_min * 60');
ok(/revoke all on function public\.is_student_blocked\(uuid\) from public, anon, authenticated;/.test(s53) &&
   !/grant execute on function public\.is_student_blocked/i.test(s53),
  'step53 is_student_blocked() internal helper is revoked from all API roles');
for (const fnName of ['get_my_curriculum', 'create_course_order', 'get_my_dashboard', 'save_exam_progress', 'submit_exam', 'log_exam_warning', 'get_mcq_catalog', 'create_book_order']) {
  const start = s53.indexOf(`function public.${fnName}(`);
  const end = s53.indexOf('revoke all on function public.' + fnName, start);
  const body = start >= 0 && end > start ? s53.slice(start, end) : '';
  ok(/is_student_blocked\(\)/.test(body), `step53 ${fnName}() enforces student_flags.blocked`);
}
const gwAdm = s53.slice(s53.indexOf('function public.gw_admin_set_payment'), s53.indexOf('revoke all on function public.gw_admin_set_payment'));
ok(/'order_closed'/.test(gwAdm) && /v_ost\s*=\s*'failed'/.test(gwAdm) && /v_ost\s*=\s*'cancelled'/.test(gwAdm),
  'step53 gw_admin_set_payment refuses verifying payment on cancelled course/book orders');
const coreCo = s53.slice(s53.indexOf('function public.create_course_order__core'), s53.indexOf('revoke all on function public.create_course_order__core'));
ok(/order by cu\.id desc limit 1/.test(coreCo) && /update public\.gw_intents set status = 'cancelled'/.test(coreCo),
  'step53 create_course_order__core refunds only 1 coupon_uses row and cancels superseded intents');
const compOnb = s53.slice(s53.indexOf('function public.complete_onboarding'), s53.indexOf('revoke all on function public.complete_onboarding'));
ok((compOnb.match(/set_config\('smc\.onb',\s*'',\s*true\)/g) || []).length >= 2,
  'step53 complete_onboarding restores smc.onb transaction-local reset on normal & exception paths');
const trk = s53.slice(s53.indexOf('function public.track_book_order'), s53.indexOf('revoke all on function public.track_book_order'));
ok(/delete from public\.abuse_log where at < now\(\) - interval '2 days'/.test(trk),
  'step53 track_book_order includes probabilistic abuse_log cleanup');

const s54 = rd('sql', 'step54_advisor_security_and_perf.sql');
for (const fnName of ['_lt_fail', '_lt_locked', 'courses_touch_updated_at', 'gw_origin_of', 'gw_request_origin', 'mcq_deadline', 'mcq_exam_status', 'mcq_score']) {
  ok(new RegExp(`alter\\s+function\\s+public\\.${fnName}\\b[\\s\\S]*?set\\s+search_path\\s*=\\s*public`, 'i').test(s54),
    `step54 locks search_path on ${fnName}()`);
}
ok(/revoke all on function public\.gw_origin_allowed\(text\) from public, anon, authenticated;/.test(s54),
  'step54 revokes public/anon/authenticated EXECUTE on internal helper gw_origin_allowed');
ok(/audit_log_archive_pkey/.test(s54), 'step54 adds primary key on audit_log_archive');
ok((s54.match(/create index if not exists \w+_idx on public\./g) || []).length === 14,
  'step54 creates all 14 covering foreign-key indexes');
ok(/\(select auth\.uid\(\)\)/.test(s54) && !/[^(\s]auth\.uid\(\)/.test(s54.replace(/--[^\n]*/g, '')),
  'step54 wraps auth.uid() as (select auth.uid()) for RLS initPlan performance');

const s56 = rd('sql', 'step56_exampulse_upgrade.sql');
ok(/revoke all on function public\.mcq_portal_tab_limit\(\),\s*public\.mcq_grade_full\(public\.mcq_exams,\s*jsonb\),\s*public\.mcq_finalize_stale\(uuid\) from public, anon, authenticated;/i.test(s56),
  'step56 revokes internal grading & limit helpers from public/anon/authenticated');
for (const fnName of ['get_mcq_catalog', 'start_exam', 'submit_exam', 'log_exam_warning', 'exam_review']) {
  const idx = s56.indexOf(`function public.${fnName}(`);
  const end = s56.indexOf('revoke all on function public.' + fnName, idx);
  const body = idx >= 0 && end > idx ? s56.slice(idx, end) : '';
  ok(/is_student_blocked\(\)/.test(body) && /is_onboarded\(\)/.test(body), `step56 ${fnName}() enforces onboarding & student_flags.blocked`);
}

// 
// 2. Headers, Admin Assets, and Version Parity
// 
console.log('[2] Headers, admin assets, and VERSION parity');
const ver = rd('VERSION').trim();
const pages = [['index.html'], ['admin', 'index.html'], ['mcq', 'index.html'], ['admin', 'mcq', 'index.html']];
const tags = pages.map(p => (bundleHtml(path.join(ROOT, 'smc-site', ...p)).match(/SMC_BUILD\s*=\s*"([^"]+)"/) || [])[1]);
ok(tags.every(t => t === ver), `VERSION (${ver}) matches SMC_BUILD in all 4 deployed pages`);

const hAdm = rd('smc-site', 'admin', '_headers');
ok(/X-Frame-Options:\s*DENY/.test(hAdm) && /frame-ancestors 'none'/.test(hAdm), 'admin _headers blocks framing');
ok(/\/mcq\/xlsx\.full\.min\.js\r?\n\s+Cache-Control:\s*public,\s*max-age=604800/.test(hAdm), 'admin _headers caches 882KB xlsx.full.min.js');
ok(/\/assets\/\*\r?\n\s+Cache-Control:\s*public,\s*max-age=604800/.test(hAdm), 'admin _headers caches admin /assets/*');

for (const asset of ['favicon.png', 'logo.png', 'logo-stacked-light.png']) {
  const p = path.join(ROOT, 'smc-site', 'admin', 'assets', asset);
  const exists = fs.existsSync(p);
  const sig = exists ? fs.readFileSync(p).subarray(0, 4).toString('hex') : '';
  ok(exists && sig === '89504e47', `smc-site/admin/assets/${asset} exists and has valid PNG signature`);
}
const admShell = rd('smc-site', 'admin', 'index.html');
const admHtml = bundleHtml(path.join(ROOT, 'smc-site', 'admin', 'index.html'));
ok(!/data:image\/png;base64/.test(admHtml), 'smc-site/admin/index.html has zero inline base64 PNG bloat');
ok(admShell.includes('assets/favicon.png') && admShell.includes('assets/logo.png') && admShell.includes('assets/logo-stacked-light.png'),
  'smc-site/admin/index.html references external cached admin/assets/*.png');

// 
// 3. Real jsdom Dashboard XSS Escaping & Blocked-User Guard (smc-site/index.html)
// 
console.log('[3] Student dashboard XSS escaping & blocked-student guard (jsdom)');
{
  const siteHtml = bundleHtml(path.join(ROOT, 'smc-site', 'index.html'));
  const XSS = `<img src=x onerror="window.__xss=(window.__xss||0)+1">`;
  const json = (b, st = 200) => ({ ok: st < 300, status: st, text: async () => (b === undefined ? '' : JSON.stringify(b)) });

  const runDash = async (blocked) => {
    const calls = [];
    const vc = new VirtualConsole(); const errs = [];
    vc.on('jsdomError', e => errs.push(String(e.message || e).slice(0, 160)));
    const DASH = {
      profile: { name: `User ${XSS}`, phone: '01712345678', division: 'ঢাকা', dist: 'ঢাকা', cls: `SSC ${XSS}`, school: `School ${XSS}`, created_at: '2026-01-01T00:00:00Z', streak: 2, blocked },
      courses: blocked ? [] : [{ id: 'c1', title: `Course ${XSS}`, short_title: `Short ${XSS}`, theme: 'navy', batch: `Batch ${XSS}`, done: 1, total: 2, mentors: [`Mentor ${XSS}`] }],
      routine: blocked ? [] : [{ day: 0, time: `8pm ${XSS}`, subject: `Subj ${XSS}`, kind: `Live ${XSS}`, teacher: `Tchr ${XSS}` }],
      banners: [],
      announcements: blocked ? [] : [{ id: 'n1', text: `Notice ${XSS}`, created_at: '2026-01-01T00:00:00Z' }],
      orders: [{ id: `TRX${XSS}`, type: 'course', item: `Item ${XSS}`, amount: 1000, method: `bKash ${XSS}`, status: 'success', payment_status: 'paid', created_at: '2026-01-01T00:00:00Z' }],
      results: [{ title: `Res ${XSS}`, score: 10, total: 20, taken_at: '2026-01-01T00:00:00Z' }],
      exams: [],
    };
    const dom = new JSDOM(siteHtml, {
      url: 'https://site.test/#dashboard', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) {
        w.fetch = async (url, opt = {}) => {
          const p = new URL(url).pathname + new URL(url).search;
          calls.push(p);
          if (p.includes('/auth/v1/user')) return json({ id: 'u1', email: 's@t.l', email_confirmed_at: '2026-01-01', app_metadata: { provider: 'google' } });
          if (p.includes('/rpc/get_my_dashboard')) return json(DASH);
          if (p.includes('/rest/v1/profiles')) return json([{ onboarded_at: '2026-01-02T00:00:00Z' }]);
          if (p.includes('/rpc/get_my_curriculum')) return json({ c1: [{ id: 's1', title: `Sub ${XSS}`, chapters: [{ id: 'ch1', title: `Ch ${XSS}`, lectures: [{ id: 'l1', title: `Lec ${XSS}`, notes: `Note ${XSS}` }] }] }] });
          if (p.includes('/rpc/get_mcq_catalog')) return json([]);
          if (p.includes('/rpc/get_public_site')) return json({ settings: {}, batches: [{ id: 'b1', name: `Batch ${XSS}` }], teachers: [], courses: [], routine: [], marathons: [], books: [], testimonials: [], mcq_exams: [] });
          return json((opt.method || 'GET').toUpperCase() === 'POST' ? null : []);
        };
        w.scrollTo = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
        w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
        w.HTMLElement.prototype.scrollIntoView = function () {};
        w.localStorage.setItem('smc.sb', JSON.stringify({ access_token: 'tok', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1e3) + 3600, user: { id: 'u1' } }));
      },
    });
    const w = dom.window, d = w.document;
    for (let i = 0; i < 100 && !(w.acct && w.acct.sb); i++) await sleep(40);
    await sleep(200);
    return { w, d, errs, calls };
  };

  const r1 = await runDash(false);
  ok(r1.errs.length === 0, 'dashboard boots cleanly with hostile XSS payloads' + (r1.errs.length ? ` — ${r1.errs[0]}` : ''));
  for (const pg of ['dash', 'cr', 'od', 'pr']) {
    r1.w.pfGo(pg); await sleep(30);
    const badImgs = r1.d.querySelectorAll('#ds-pg img[src="x"]');
    ok(badImgs.length === 0 && !r1.w.__xss, `dashboard page "${pg}" escapes all server fields (no injected <img src=x>)`);
  }
 // Drill into enrolled course tabs (subjects, announcements, routine, exams) + chapter + lecture
  r1.w.crv = { l: 1, c: 0, tb: 's' }; r1.w.pfGo('cr'); r1.w.pfRender();
  for (const tb of ['s', 'n', 'r', 'e']) {
    r1.w.crv = { l: 1, c: 0, tb }; r1.w.pfRender();
    ok(r1.d.querySelectorAll('#ds-pg img[src="x"]').length === 0 && !r1.w.__xss, `enrolled course tab "${tb}" escapes all titles/notices/routine/results`);
  }
  r1.w.crv = { l: 2, c: 0, s: 0 }; r1.w.pfRender();
  ok(r1.d.querySelectorAll('#ds-pg img[src="x"]').length === 0 && !r1.w.__xss, 'course drill-down level 2 (chapters) escapes all fields');
  r1.w.crv = { l: 3, c: 0, s: 0, h: 0 }; r1.w.pfRender();
  ok(r1.d.querySelectorAll('#ds-pg img[src="x"]').length === 0 && !r1.w.__xss, 'course drill-down level 3 (lectures) escapes all fields');

  const rBlk = await runDash(true);
  ok(rBlk.w.acct && rBlk.w.acct.blocked === true && !rBlk.calls.some(p => p.includes('get_my_curriculum')),
    'blocked student skips get_my_curriculum() and sets acct.blocked=true');
}

// 
// 4. Real jsdom Admin Panel Auth Gate & Boot Test (smc-site/admin/index.html)
// 
console.log('[4] Admin panel boot & auth gate (jsdom)');
{
  const json = (b, st = 200) => ({ ok: st < 300, status: st, text: async () => (b === undefined ? '' : JSON.stringify(b)) });
  const bootAdmin = async (roleOk) => {
    const vc = new VirtualConsole(); const errs = [];
    vc.on('jsdomError', e => errs.push(String(e.message || e).slice(0, 160)));
    const calls = [];
    const dom = new JSDOM(admHtml, {
      url: 'https://smc-admin.test/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) {
        w.fetch = async (url, opt = {}) => {
          const p = new URL(url).pathname + new URL(url).search;
          calls.push(p);
          if (p.includes('/rpc/admin_whoami')) return json(roleOk ? { ok: true, role: 'admin', name: 'Boss', email: 'a@t.l', uid: 'adm1' } : { ok: false, role: 'student' });
          if (p.includes('/rpc/admin_overview_stats')) return json({ ok: true, revenue: 0, orders: 0, pending: 0, students: 0 });
          if (p.includes('/rpc/admin_list_students')) return json({ ok: true, students: [] });
          if (p.includes('/rpc/gw_admin_payments')) return json({ ok: true, payments: [] });
          return json((opt.method || 'GET').toUpperCase() === 'POST' ? null : []);
        };
        w.scrollTo = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
        w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
        w.HTMLCanvasElement.prototype.getContext = () => ({
          clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
          closePath() {}, fillText() {}, measureText: () => ({ width: 0 }), setLineDash() {}, save() {}, restore() {},
          scale() {}, translate() {}, createLinearGradient: () => ({ addColorStop() {} }),
        });
        w.sessionStorage.setItem('smc_admin_sess', JSON.stringify({ t: 'tok', r: 'ref', exp: Date.now() + 3600e3 }));
      },
    });
    await sleep(450);
    return { w: dom.window, d: dom.window.document, errs, calls };
  };

  const nonAdm = await bootAdmin(false);
  ok(nonAdm.errs.length === 0, 'admin panel boots without script errors for non-admin' + (nonAdm.errs.length ? ` — ${nonAdm.errs[0]}` : ''));
  ok(nonAdm.calls.some(p => p.includes('admin_whoami')), 'admin panel calls admin_whoami() on session restore');
  ok(!nonAdm.d.getElementById('lock-ov').hidden, 'non-admin stays locked behind #lock-ov');
  ok(nonAdm.d.getElementById('fab-add')?.hasAttribute('inert') && nonAdm.d.querySelector('.to-top')?.hasAttribute('inert'),
    'floating #fab-add and .to-top are inert while #lock-ov is active');

  const adm = await bootAdmin(true);
  ok(adm.errs.length === 0, 'admin panel boots without script errors for verified admin' + (adm.errs.length ? ` — ${adm.errs[0]}` : ''));
  ok(adm.d.getElementById('lock-ov').hidden, 'verified admin unlocks the panel (#lock-ov hidden)');
  ok(!adm.d.getElementById('fab-add')?.hasAttribute('inert') && !adm.d.querySelector('.to-top')?.hasAttribute('inert'),
    'floating #fab-add and .to-top remove inert once verified admin unlocks');
  ok(!!adm.d.querySelector('#sb-nav a.nav-mcq[href="mcq/"]'), 'verified admin sees sidebar link to mcq/');
}

// 
// 5. UI & UX Regressions (v38: responsive overflow, contrast, covers, exam UX)
// 
console.log('[5] UI & UX guards (v38)');
{
  const siteHtml = bundleHtml(path.join(ROOT, 'smc-site', 'index.html'));
  const mcqAdmHtml = bundleHtml(path.join(ROOT, 'smc-site', 'admin', 'mcq', 'index.html'));
  ok(/html,body\{max-width:100%;overflow-x:clip\}/.test(siteHtml), 'public site locks html & body horizontal overflow');
  ok(/@media \(min-width:40em\)\{(?:[^{}]*\{[^{}]*\})*?[^{}]*\.cg\{grid-template-columns:repeat\(auto-fill/.test(siteHtml), 'course grid uses auto-fill from 40em+ so 1 card does not stretch full-bleed');
  ok(/\.pbt \.rb\.o\{[^}]*color:#b81428/.test(siteHtml), 'book detail Add-to-Cart outline button has high-contrast foreground');
  ok(/#ckp \.ckf select\{[^}]*background-image:none/.test(siteHtml) && /#ckp \.ckf select\{[^}]*appearance:auto/.test(siteHtml), 'checkout <select> uses single native dropdown arrow without duplicate SVG chevron');
  ok(/b\.cv\s*\?\s*'<img src="/.test(siteHtml) && /x\.cv\s*\?\s*'<img src="/.test(siteHtml), 'cart drawer and checkout render real book cover images when available');
  ok(/: " \+ ডেলিভারি"/.test(siteHtml) && /\b(?:const|let|var) ship = S\.dist \?/.test(siteHtml), 'checkout does not silently add ৳60 shipping to total before district selection');
  ok(/MX\.userTab/.test(siteHtml), 'student exams auto-switches away from an empty default tab unless manually chosen');
  ok(/শুধু <b>“" \+ esc\(ex\.class_name\) \+ "”<\/b> ক্লাসের/.test(mcqAdmHtml), 'MCQ admin publish confirmation explicitly warns when an exam is restricted to one class');
  ok(fs.existsSync(path.join(ROOT, 'docs', 'ci-workflow.yml')), 'GitHub Actions CI workflow template (docs/ci-workflow.yml) exists');
}

console.log(`\nsecurity_and_sql: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
