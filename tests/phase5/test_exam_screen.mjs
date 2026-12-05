// behaviour test of the exam screen inside the student dashboard (smc-site/index.html) against a fake Supabase backend (jsdom).
// Covers: start / resume, one-tap answer lock, shuffled options mapped back to the real option index, autosave with versions,
// silent tab-switch counting (3rd = auto submit), submit with confirmation, time-up auto submit, network failure + retry,
// result + answer review, start failures, and that the exam cannot be closed by accident.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { bundleHtml } from './_loader.mjs';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(process.env.JSDOM_PATH ? path.join(process.env.JSDOM_PATH, 'x.js') : import.meta.url)('jsdom')); }
catch (e) { console.log('SKIPPED test_exam_screen: jsdom is not installed (npm i jsdom, or set JSDOM_PATH). ' + e.message); process.exit(0); }

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const html = bundleHtml(path.join(ROOT, 'smc-site/index.html'));
const text = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

// fake backend 
let calls, srv;
const fresh = o => { calls = []; srv = Object.assign({ draft: {}, ver: 0, warns: 0, submitted: false, secondsLeft: 600, shuffle: true, resumed: false, startFail: null,
  submitNet: 0, saveNet: 0, saveStale: 0, review: { ok: true, available: true, title: 'Exam A', score: 3, correct: 3, wrong: 1, skipped: 1, total: 5, items: [] } }, o || {}); };
const QS = [0, 1, 2, 3, 4].map(i => ({ id: 'q' + i, q: 'প্রশ্ন ' + i + ' <b>x</b>', options: ['a', 'b', 'c', 'd'].map(t => t + i) }));
const LAST = () => ({ attempt: 'att-1', score: 3, correct: 3, wrong: 1, skipped: 1, total: 5, submitted_at: new Date().toISOString() });
const json = (b, st = 200) => ({ ok: st < 300, status: st, text: async () => (b === undefined ? '' : JSON.stringify(b)) });
function catalog() {
  const now = Date.now(), s = now - 5 * 60e3, e = now + 55 * 60e3;
  return [{ id: 'e1', title: 'Exam A', audience: 'public', course_id: null, course_title: null, subject: null, topic: null, exam_type: 'scheduled', duration_min: 10, max_attempts: 1, neg_mark: 0.25,
    starts_at: new Date(s).toISOString(), ends_at: new Date(e).toISOString(), pre_minutes: 2, state: 'open', seconds_to_start: null, seconds_to_end: 3300, questions: 5,
    my_attempts: srv.submitted ? 1 : 0, in_progress: srv.attempted && !srv.submitted ? 'att-1' : null, my_last: srv.submitted ? LAST() : null,
    can_start: !srv.submitted, server_now: new Date(now).toISOString() }];
}
const DASH = { profile: { name: 'রহিম', phone: '01712345678', division: 'ঢাকা', dist: 'ঢাকা', cls: 'SSC 2027', school: 'ক', created_at: '2026-01-01T00:00:00Z', streak: 1 },
  courses: [], routine: [], banners: [], announcements: [], orders: [], results: [], exams: [] };
async function fakeFetch(url, opt = {}) {
  const u = new URL(url), p = u.pathname, body = opt.body ? JSON.parse(opt.body) : null;
  calls.push({ p, body });
  if (p.includes('/auth/v1/user')) return json({ id: 'u1', email: 's@t.l', email_confirmed_at: '2026-01-01', app_metadata: { provider: 'google' } });
  if (p.includes('/rpc/get_my_dashboard')) return json(DASH);
  if (p.includes('/rest/v1/profiles')) return json([{ onboarded_at: '2026-01-02T00:00:00Z' }]);
  if (p.includes('/rpc/get_my_curriculum')) return json({});
  if (p.includes('/rpc/get_mcq_catalog')) return json(catalog());
  if (p.includes('/rpc/start_exam')) {
    if (srv.startFail) return json(srv.startFail);
    srv.attempted = true;
    return json({ ok: true, resumed: srv.resumed, attempt: 'att-1', title: 'Exam A', duration_min: 10, deadline: new Date(Date.now() + srv.secondsLeft * 1000).toISOString(),
      seconds_left: srv.secondsLeft, late_join: !!srv.late, draft: srv.draft, draft_version: srv.ver, shuffle_opts: srv.shuffle, neg_mark: 0.25, exam_type: 'scheduled', questions: QS });
  }
  if (p.includes('/rpc/save_exam_progress')) {
    if (srv.saveNet > 0) { srv.saveNet--; throw new TypeError('offline'); }
    if (srv.saveStale > 0) { srv.saveStale--; srv.ver += 5; return json({ ok: false, code: 'stale_draft', draft_version: srv.ver }); }
    if (body.p_version <= srv.ver) return json({ ok: false, code: 'stale_draft', draft_version: srv.ver });
    srv.draft = Object.assign({}, body.p_answers, srv.draft); srv.ver = body.p_version;   // locked keys win, like the real function
    return json({ ok: true, draft_version: srv.ver });
  }
  if (p.includes('/rpc/log_exam_warning')) {
    srv.warns++; srv.draft = Object.assign({}, body.p_answers || {}, srv.draft); srv.ver = Math.max(srv.ver, body.p_version || 0);
    const auto = srv.warns >= 3; if (auto) srv.submitted = true;
    return json({ ok: true, warns: srv.warns, auto_submitted: auto, draft_version: srv.ver });
  }
  if (p.includes('/rpc/submit_exam')) {
    if (srv.submitNet > 0) { srv.submitNet--; throw new TypeError('offline'); }
    if (srv.submitted) return json({ ok: false, msg: 'চেষ্টা পাওয়া যায়নি' });
    srv.submitted = true; return json({ ok: true, score: 3, correct: 3, wrong: 1, skipped: 1, total: 5, late: false });
  }
  if (p.includes('/rpc/exam_review')) return json(srv.review);
  return opt.method === 'POST' ? json(null) : json([]);
}
async function boot() {
  const errs = [], vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(String(e.message || e).slice(0, 200)));
  const dom = new JSDOM(html, { url: 'https://site.test/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = fakeFetch; w.scrollTo = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }; w.HTMLElement.prototype.scrollIntoView = function() {};
      w.localStorage.setItem('smc.sb', JSON.stringify({ access_token: 'tok', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1e3) + 3600, user: { id: 'u1' } }));
    } });
  const w = dom.window, d = w.document;
  for (let i = 0; i < 100 && !(w.acct && w.acct.sb); i++) await sleep(50);
  w.pfOpen('ex');
  for (let i = 0; i < 100 && !d.querySelector('#ds-pg .mx-tabs'); i++) await sleep(50);
  const S = { w, d, errs, q: s => d.querySelector(s), qa: s => [...d.querySelectorAll(s)], called: n => calls.filter(c => c.p.includes('/rpc/' + n)) };
  S.hide = async v => { Object.defineProperty(d, 'hidden', { configurable: true, get: () => v }); d.dispatchEvent(new w.Event('visibilitychange')); await sleep(80); };
  S.start = async () => { S.q('#ds-pg [data-xid="e1"] [data-xa="start"]').click(); for (let i = 0; i < 60 && !S.q('#mx-ov .ex-q'); i++) await sleep(50); };
  S.tap = async (qi, oi) => { S.q(`#exq${qi} .ex-op[data-o="${oi}"]`).click(); await sleep(0); };
  return S;
}
const orig = t => t.charCodeAt(0) - 97;   // option text "c3" -> original index 2

// A: start, lock, autosave, shuffle 
console.log('A: start, one-tap lock, autosave');
fresh(); let S = await boot();
ok(S.errs.length === 0, 'page boots without script errors');
await S.start();
ok(S.called('start_exam').length === 1 && S.called('start_exam')[0].body.p_exam === 'e1', 'Start asks the server (start_exam) for exam e1');
ok(S.qa('#mx-ov .ex-q').length === 5 && /০৯:৫|১০:০/.test(text(S.q('#ex-tm'))) && /০\/৫ উত্তর/.test(text(S.q('#ex-ct'))), 'full-screen exam: 5 questions, timer from the server (about 10:00), 0/5 answered');
ok(!S.q('#mx-ov [data-xa="close"]') && !!S.q('#mx-ov [data-xa="ex-submit"]'), 'no back button during the exam; a submit button is there');
ok(/একবার ট্যাপ করলেই উত্তর লক/.test(text(S.q('#mx-ov'))) && /−০\.২৫/.test(text(S.q('#mx-ov'))), 'rules note: one tap locks, wrong answers cost 0.25');
ok(!S.q('#mx-ov .ex-q b') && /<b>x<\/b>/.test(S.q('#exq0 .mx-qt').textContent), 'question markup is shown as plain text (escaped)');
const orders = [0, 1, 2, 3, 4].map(i => S.qa(`#exq${i} .ex-op span`).map(s => text(s)).join(','));
ok(orders.some((o, i) => o !== ['a', 'b', 'c', 'd'].map(t => t + i).join(',')) && orders.every((o, i) => o.split(',').sort().join() === ['a', 'b', 'c', 'd'].map(t => t + i).join()), 'options are shuffled, and all four are still there');
const t0 = text(S.q('#exq0 .ex-op[data-o="2"] span'));
await S.tap(0, 2);
ok(S.q('#exq0 .ex-op[data-o="2"]').classList.contains('on') && S.qa('#exq0 .ex-op.dim').length === 3 && !S.q('#exq0 .ex-lk').hidden, 'tap locks the answer: chosen option marked, the others dimmed, "locked" shown');
await S.tap(0, 1);
ok(!S.q('#exq0 .ex-op[data-o="1"]').classList.contains('on') && S.q('#exq0 .ex-op[data-o="2"]').classList.contains('on'), 'a second tap on another option does nothing (locked)');
await S.tap(3, 0); const t3 = text(S.q('#exq3 .ex-op[data-o="0"] span'));
ok(/২\/৫ উত্তর/.test(text(S.q('#ex-ct'))) && S.q('#ex-pg').style.width === '40%', 'counter and progress bar follow: 2/5, 40%');
await sleep(1100);
const sv = S.called('save_exam_progress');
ok(sv.length === 1 && sv[0].body.p_attempt === 'att-1' && sv[0].body.p_version === 1, 'autosave: one save_exam_progress with the attempt id and version 1 (taps are batched)');
ok(sv[0].body.p_answers.q0 === orig(t0) && sv[0].body.p_answers.q3 === orig(t3) && Object.keys(sv[0].body.p_answers).length === 2, 'saved answers use the REAL option index even though the options are shuffled');
ok(/সেভ হয়েছে/.test(text(S.q('#ex-sv'))), 'status says "saved"');
for (const k of ['contextmenu', 'copy', 'paste']) { const ev = new S.w.Event(k, { bubbles: true, cancelable: true }); S.q('#exq1').dispatchEvent(ev); ok(ev.defaultPrevented, `${k} is blocked during the exam`); }
S.d.dispatchEvent(new S.w.KeyboardEvent('keydown', { key: 'Escape' }));
ok(!!S.q('#mx-ov .ex-q'), 'Escape does not close a running exam');

// B: silent tab switching 
console.log('B: tab switching is counted silently');
await S.hide(true); await S.hide(false);
ok(S.called('log_exam_warning').length === 1 && S.called('log_exam_warning')[0].body.p_attempt === 'att-1', 'leaving the tab is reported to the server once');
ok(!/সতর্ক|ওয়ার্নিং|warning|ট্যাব|অ্যাপ বদল/i.test(text(S.q('#mx-ov'))) && !S.q('#ex-md .ex-box') && !S.q('.toast.on, #ts.on'), 'no popup, banner or message about it');
ok(S.called('log_exam_warning')[0].body.p_answers.q0 === orig(t0), 'the warning call also carries the latest answers');
await S.hide(true); await S.hide(false);
ok(!!S.q('#mx-ov .ex-q'), '2nd switch: still in the exam');
await S.hide(true);
for (let i = 0; i < 40 && !S.q('#mx-ov .ex-rs'); i++) await sleep(100);
ok(S.called('log_exam_warning').length === 3 && !!S.q('#mx-ov .ex-rs') && /৬০%/.test(text(S.q('#mx-ov .ex-ring'))), '3rd switch: the server submitted it, the result screen opens (3/5 = 60%)');
ok(/সঠিক ৩/.test(text(S.q('#mx-ov .mx-sc'))) && /ভুল ১/.test(text(S.q('#mx-ov .mx-sc'))) && /বাদ ১/.test(text(S.q('#mx-ov .mx-sc'))), 'result shows correct / wrong / skipped');
ok(S.called('submit_exam').length === 0, 'no extra submit call after a server-side auto submit');
await S.hide(false);

// C: submit with confirmation, result, review 
console.log('C: submit, result, answer review');
fresh(); S = await boot(); await S.start(); await S.tap(1, 3);
S.q('#mx-ov .ex-bar [data-xa="ex-submit"]').click();
ok(/জমা দিতে চান/.test(text(S.q('#ex-md'))) && /৪টি প্রশ্নের উত্তর এখনো বাকি/.test(text(S.q('#ex-md'))), 'submit asks first and says how many questions are unanswered');
S.q('#ex-md [data-xa="ex-no"]').click();
ok(!text(S.q('#ex-md')) && S.called('submit_exam').length === 0, '"না" goes back to the exam; nothing was sent');
S.q('#mx-ov .ex-bar [data-xa="ex-submit"]').click(); S.q('#ex-md [data-xa="ex-yes"]').click();
for (let i = 0; i < 40 && !S.q('#mx-ov .ex-rs'); i++) await sleep(50);
const sb = S.called('submit_exam');
ok(sb.length === 1 && sb[0].body.p_attempt === 'att-1' && Object.keys(sb[0].body.p_answers).length === 1, 'submit_exam is called once with the attempt and the locked answers');
ok(!!S.q('#mx-ov .ex-rs') && /৬০%/.test(text(S.q('#mx-ov .ex-ring'))) && /অসাধারণ|ভালো হয়েছে|আরও চেষ্টা/.test(text(S.q('#mx-ov .ex-rs'))), 'result screen: percent ring, message, score chips');
ok(S.called('get_mcq_catalog').length >= 2, 'the exam list is refreshed after the result');
S.q('#mx-ov [data-xa="review"]').click(); await sleep(150);
ok(S.called('exam_review').length === 1 && S.called('exam_review')[0].body.p_attempt === 'att-1', 'the review button opens the answer review for this attempt');
S.q('#mx-ov [data-xa="close"]').click();
ok(!S.q('#mx-ov'), 'back closes the layer');
await sleep(150);
ok(/অংশ|চেষ্টার লিমিট শেষ|উত্তর দেখুন/.test(text(S.q('#ds-pg'))), 'the list now shows the finished attempt');

// D: resume + stale version 
console.log('D: resume after refresh, autosave retries');
fresh({ resumed: true, ver: 4, draft: { q0: 2, q2: 1 }, secondsLeft: 300, late: true }); S = await boot(); await S.start();
ok(/২\/৫ উত্তর/.test(text(S.q('#ex-ct'))) && S.qa('#mx-ov .ex-q.done').length === 2 && /আগের ২টি উত্তর ফিরে এসেছে/.test(text(S.q('#mx-ov'))), 'resume: the saved answers come back already locked');
const sel = text(S.q('#exq0 .ex-op.on span')); ok(orig(sel) === 2, 'the restored answer is shown on the right option (shuffle is mapped back)');
ok(/দেরিতে শুরু/.test(text(S.q('#mx-ov'))) && /০৪:[45]|০৫:০/.test(text(S.q('#ex-tm'))), 'late start: told when it ends; timer shows the server\'s time left (about 05:00)');
const firstOrder = S.qa('#exq1 .ex-op span').map(s => text(s)).join(',');
S.w.pfClose(); ok(!S.q('#mx-ov'), 'leaving the dashboard (browser back) tears the exam screen down');
await S.start(); const secondOrder = S.qa('#exq1 .ex-op span').map(s => text(s)).join(',');
ok(firstOrder === secondOrder, 'coming back shows the options in the same shuffled order');
srv.saveStale = 1; await S.tap(4, 1); await sleep(1500);
const sv4 = S.called('save_exam_progress');
ok(sv4.length >= 2 && sv4[1].body.p_version > sv4[0].body.p_version && sv4[1].body.p_version > 9, 'stale version: the next save uses a higher version than the server reported');
const onBefore = text(S.q('#exq2 .ex-op.on span')); const nSaves = S.called('save_exam_progress').length;
const other = [0, 1, 2, 3].find(j => !S.q(`#exq2 .ex-op[data-o="${j}"]`).classList.contains('on')); await S.tap(2, other); await sleep(900);
ok(text(S.q('#exq2 .ex-op.on span')) === onBefore && S.called('save_exam_progress').length === nSaves, 'a restored (locked) answer cannot be changed and triggers no save');
srv.saveNet = 1; await S.tap(3, 0); await sleep(1100);
ok(/ইন্টারনেট নেই/.test(text(S.q('#ex-sv'))), 'offline save: the status says so');
await sleep(4600);
ok(/সেভ হয়েছে/.test(text(S.q('#ex-sv'))) && srv.draft.q3 !== undefined, 'the autosave retries by itself and succeeds when the connection returns');

// E: time up, network failure on submit 
console.log('E: time up and a failing network');
fresh({ secondsLeft: 2, submitNet: 1 }); S = await boot(); await S.start(); await S.tap(0, 0);
ok(/০০:০[০১২]/.test(text(S.q('#ex-tm'))), 'timer starts from the server\'s 2 seconds');
await sleep(2800);
ok(S.called('submit_exam').length >= 1 && /সময় শেষ/.test(text(S.q('#ex-md'))) || /জমা হয়নি/.test(text(S.q('#ex-md'))), 'time up: submitted without asking');
for (let i = 0; i < 30 && !/জমা হয়নি/.test(text(S.q('#ex-md'))); i++) await sleep(100);
ok(/জমা হয়নি/.test(text(S.q('#ex-md'))) && /আপনার উত্তর ফোনে সংরক্ষিত আছে/.test(text(S.q('#ex-md'))), 'network failure on submit: clear message, answers kept');
for (let i = 0; i < 80 && !S.q('#mx-ov .ex-rs'); i++) await sleep(100);
ok(!!S.q('#mx-ov .ex-rs') && /সময় শেষ হওয়ায় উত্তর নিজে থেকেই জমা হয়েছে/.test(text(S.q('#mx-ov'))), 'after time is up it retries on its own and then shows the result with a time-up note');
ok(S.called('submit_exam').length <= 3, 'the retry is paced (not a request storm): ' + S.called('submit_exam').length + ' submit calls');

// F: refusals and cleanup 
console.log('F: start refused');
fresh({ startFail: { ok: false, code: 'not_enrolled', msg: 'এই পরীক্ষাটি শুধু কোর্সে ভর্তি শিক্ষার্থীদের জন্য' } }); S = await boot(); await S.start();
for (let i = 0; i < 30 && !/শুধু কোর্সে ভর্তি/.test(text(S.q('#mx-ov'))); i++) await sleep(50);
ok(/পরীক্ষা শুরু করা যায়নি/.test(text(S.q('#mx-ov'))) && /শুধু কোর্সে ভর্তি/.test(text(S.q('#mx-ov'))) && !S.q('#mx-ov .ex-q'), 'refused (not enrolled): the server\'s message is shown and no exam opens');
S.q('#mx-ov [data-xa="close"]').click(); ok(!S.q('#mx-ov'), 'and the back button works (nothing is running)');
fresh({ startFail: { ok: false, code: 'limit', msg: 'চেষ্টার লিমিট শেষ' } }); await S.w.SMC_EXAMS.load(); await sleep(50);
S.w.SMC_EXAM_RUN('e1'); await sleep(300);
ok(/চেষ্টার লিমিট শেষ/.test(text(S.q('#mx-ov'))), 'attempt limit reached: plain message');
S.q('#mx-ov [data-xa="close"]').click();

// G: Bangladesh Board 3-Pattern rendering (stem + poly i,ii,iii + per-question marks/neg & XSS safety)
console.log('G: BD 3-pattern questions (stem & poly) + weighted max_score');
QS.length = 0;
QS.push(
  { id: 'qp0', qtype: 'stem', stem: 'উদ্দীপক: <u>safe</u> কিন্তু ট্যাগ এসকেইপড।', marks: 2, neg_mark: 0.5, q: 'উদ্দীপক প্রশ্ন?', options: ['ক', 'খ', 'গ', 'ঘ'] },
  { id: 'qp1', qtype: 'poly', stmts: ['শর্ত ১', 'শর্ত ২', 'শর্ত ৩'], marks: 1.5, neg_mark: null, q: 'নিচের কোনটি সঠিক?', options: ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii'] }
);
fresh({
  shuffle: false,
  review: {
    ok: true, available: true, title: 'Board Pattern Test', score: 3.5, max_score: 3.5, correct: 2, wrong: 0, skipped: 0, total: 2,
    items: [
      { id: 'qp0', qtype: 'stem', stem: 'উদ্দীপক: <u>safe</u>', q: 'উদ্দীপক প্রশ্ন?', options: ['ক', 'খ'], correct: 0, given: 0, marks: 2, explanation: 'ব্যাখ্যা' },
      { id: 'qp1', qtype: 'poly', stmts: ['শর্ত ১', 'শর্ত ২', 'শর্ত ৩'], q: 'নিচের কোনটি?', options: ['i ও ii', 'i ও iii'], correct: 1, given: 1, marks: 1.5 }
    ]
  }
});
S = await boot(); await S.start();
ok(!!S.q('#exq0 .mx-stem') && /<u>safe<\/u>/.test(text(S.q('#exq0 .mx-stem'))) && !S.q('#exq0 .mx-stem u'), 'stem (.mx-stem) renders escaped উদ্দীপক text cleanly');
ok(!!S.q('#exq1 .mx-stmts') && /শর্ত ১/.test(text(S.q('#exq1 .mx-stmts'))) && !S.q('#exq1 b'), 'poly (.mx-stmts) renders i/ii/iii statements without <b> elements inside .ex-q');
ok(/\+২ নম্বর/.test(text(S.q('#exq0 .ex-qh'))) && /ভুল −০\.৫/.test(text(S.q('#exq0 .ex-qh'))), 'per-question custom positive and negative marks show on question header');
await S.tap(0, 0);
S.q('#mx-ov .ex-bar [data-xa="ex-submit"]').click();
S.q('#ex-md [data-xa="ex-yes"]').click();
for (let i = 0; i < 40 && !S.q('#mx-ov .ex-rs'); i++) await sleep(50);
S.q('#mx-ov [data-xa="review"]').click(); await sleep(150);
ok(!!S.q('#mx-ov .mx-stem') && !!S.q('#mx-ov .mx-stmts'), 'answer review also renders উদ্দীপক (.mx-stem) and বহুপদী (.mx-stmts)');
S.q('#mx-ov [data-xa="close"]').click();

S.w.pfOut && S.w.pfOut();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
