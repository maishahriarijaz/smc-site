// the public exam entry points.
// 1. smc-site/mcq/index.html is only a redirect to the dashboard Exams page (../#exams) and holds no exam code.
// 2. The public header and drawer have no MCQ link.
// 3. Opening /#exams by itself (no button click) opens the Exams page for a signed-in student.
// 4. A logged-out visitor opening /#exams gets the sign-in sheet and NO exam data is requested.
// Needs jsdom: `npm i` in the repo root (see package.json). Fails loudly if it is missing; never silently skips.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { bundleHtml } from './_loader.mjs';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(import.meta.url)('jsdom')); }
catch (e) { console.error('FAIL test_mcq_redirect: jsdom is not installed. Run `npm i` in the repo root.'); process.exit(1); }

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const site = bundleHtml(path.join(ROOT, 'smc-site/index.html'));
const redir = bundleHtml(path.join(ROOT, 'smc-site/mcq/index.html'));
const redirRaw = read('smc-site/mcq/index.html');

console.log('Static: public entry points');
ok(/<meta http-equiv="refresh" content="0;url=\.\.\/#exams">/.test(redirRaw), 'mcq/index.html redirects (meta refresh) to ../#exams');
ok(!/SMC_CONFIG|get_mcq_catalog|start_exam|save_exam_progress|mcq_answer_keys|exam_review/i.test(redir) && !/<script(?![^>]*src=["']build\.js["'])/i.test(redirRaw), 'the redirect page holds no config, no RPC, no exam code (only its external build tag script)');
ok(redirRaw.length < 2000, 'the redirect page is small (' + redirRaw.length + ' bytes)');
ok(!/href="mcq\/?"/.test(site) && !/<(a|button)\b[^>]*>[^<]*MCQ/.test(site), 'public header and drawer have no MCQ link or label (the MCQ words that remain are inside the dashboard Exams page)');
ok(/PG = \{[^}]*ex: \["Exams", "exams", "exam"\]/.test(site), 'dashboard route #exams maps to the Exams page');

// fake backend 
const calls = [];
const json = (b, st = 200) => ({ ok: st < 300, status: st, text: async () => (b === undefined ? '' : JSON.stringify(b)) });
const DASH = { profile: { name: 'রহিম', phone: '01712345678', division: 'ঢাকা', dist: 'ঢাকা', cls: 'SSC 2027', school: 'ক স্কুল', created_at: '2026-01-01T00:00:00Z', streak: 1 },
  courses: [], routine: [], banners: [], announcements: [], orders: [], results: [], exams: [] };
async function fakeFetch(url, opt = {}) {
  const u = new URL(url), p = u.pathname + u.search;
  calls.push(p);
  if (p.includes('/auth/v1/user')) return json({ id: 'u1', email: 's@t.l', email_confirmed_at: '2026-01-01', app_metadata: { provider: 'google' } });
  if (p.includes('/rpc/get_my_dashboard')) return json(DASH);
  if (p.includes('/rest/v1/profiles')) return json([{ onboarded_at: '2026-01-02T00:00:00Z' }]);
  if (p.includes('/rpc/get_my_curriculum')) return json({});
  if (p.includes('/rpc/get_mcq_catalog')) return json([]);
  if ((opt.method || 'GET').toUpperCase() === 'POST') return json(null);
  return json([]);
}

async function boot({ signedIn }) {
  calls.length = 0;
  const vc = new VirtualConsole(); const errs = [];
  vc.on('jsdomError', e => errs.push(String(e.message || e).slice(0, 160)));
  const dom = new JSDOM(site, { url: 'https://site.test/#exams', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = fakeFetch; w.scrollTo = () => {};
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
      w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.HTMLElement.prototype.scrollIntoView = function () {};
      if (signedIn) w.localStorage.setItem('smc.sb', JSON.stringify({ access_token: 'tok', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1e3) + 3600, user: { id: 'u1' } }));
    } });
  const w = dom.window, d = w.document;
 // The page is opened on #exams and is NOT told to open anything: the hash alone must do it.
  for (let i = 0; i < 100 && !(w.acct && w.acct.sb) && signedIn; i++) await sleep(50);
  await sleep(600);
  return { w, d, errs };
}

console.log('Signed-in student: /#exams opens the Exams page by itself');
{
  const { d, errs } = await boot({ signedIn: true });
  for (let i = 0; i < 100 && !d.querySelector('#ds-pg .mx-tabs'); i++) await sleep(50);
  ok(errs.length === 0, 'page boots on #exams without script errors' + (errs.length ? ' — ' + errs[0] : ''));
  ok(!!d.querySelector('#ds-pg .mx-tabs'), 'the Exams page with its tabs opened from the hash alone');
  ok(calls.some(p => p.includes('/rpc/get_mcq_catalog')), 'the exam list is requested once the Exams page is open');
}

console.log('Logged-out visitor: /#exams asks to sign in and requests no exam data');
{
  const { d, errs } = await boot({ signedIn: false });
  ok(errs.length === 0, 'logged-out page boots without script errors' + (errs.length ? ' — ' + errs[0] : ''));
  ok(!calls.some(p => p.includes('/rpc/get_mcq_catalog') || p.includes('/rpc/start_exam') || p.includes('/rpc/exam_review')),
     'no exam RPC (catalog, start, review) is called before sign-in');
  ok(!d.querySelector('#ds-pg .mx-tabs'), 'the exam list is not drawn for a visitor who is not signed in');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
