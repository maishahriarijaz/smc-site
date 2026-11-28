// behaviour test of the student dashboard Exams page (smc-site/index.html) against a fake Supabase backend (jsdom).
// Drives the REAL page: sign-in restore -> #exams -> tabs, countdown cards, waiting room, answer review, course page exams tab.
// Needs: node >= 22 and `npm i jsdom` (set JSDOM_PATH to a node_modules folder if jsdom is installed elsewhere); skips with a notice otherwise.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { bundleHtml } from './_loader.mjs';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(process.env.JSDOM_PATH ? path.join(process.env.JSDOM_PATH, 'x.js') : import.meta.url)('jsdom')); }
catch (e) { console.log('SKIPPED test_student_exams: jsdom is not installed (npm i jsdom, or set JSDOM_PATH). ' + e.message); process.exit(0); }

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const html = bundleHtml(path.join(ROOT, 'smc-site/index.html'));
const MIN = 60000;

// fake backend 
const T0 = Date.now();
const spec = (id, title, o) => Object.assign({ id, title, audience: 'public', course_id: null, course_title: null, subject: null, topic: null,
  duration_min: 30, max_attempts: 1, neg_mark: 0.25, pre_minutes: 2, questions: 20, mine: null, in_progress: null, startAt: T0, endAt: T0 + 60 * MIN }, o);
let EXAMS;
const calls = []; let catalogFail = false, review = null;
function catalog() {
  const now = Date.now();
  return EXAMS.map(e => {
    const state = now < e.startAt ? 'upcoming' : now < e.endAt ? 'open' : 'finished';
    return { id: e.id, title: e.title, audience: e.audience, course_id: e.course_id, course_title: e.course_title, subject: e.subject, topic: e.topic,
      exam_type: 'scheduled', duration_min: e.duration_min, max_attempts: e.max_attempts, neg_mark: e.neg_mark,
      starts_at: new Date(e.startAt).toISOString(), ends_at: new Date(e.endAt).toISOString(), pre_minutes: e.pre_minutes, state,
      seconds_to_start: state === 'upcoming' ? Math.ceil((e.startAt - now) / 1000) : null,
      seconds_to_end: state === 'open' ? Math.floor((e.endAt - now) / 1000) : null,
      questions: e.questions, my_attempts: e.mine ? 1 : 0, in_progress: e.in_progress, my_last: e.mine,
      can_start: state === 'open' && (!!e.in_progress || !e.mine), server_now: new Date(now).toISOString() };
  });
}
const json = (b, st = 200) => ({ ok: st < 300, status: st, text: async () => (b === undefined ? '' : JSON.stringify(b)) });
const DASH = { profile: { name: 'রহিম', phone: '01712345678', division: 'ঢাকা', dist: 'ঢাকা', cls: 'SSC 2027', school: 'ক স্কুল', created_at: '2026-01-01T00:00:00Z', streak: 1 },
  courses: [{ id: 'c1', title: 'HSC Physics', short_title: 'Physics', theme: 'navy', done: 0, total: 0, mentors: [] }],
  routine: [], banners: [], announcements: [], orders: [], results: [{ title: 'পুরনো এক্সাম', score: 30, total: 40, taken_at: '2026-10-01T00:00:00Z' }],
  exams: [{ kind: 'public', title: 'লিংক এক্সাম', exam_url: 'https://example.org/x', questions: 10, mins: 20 }] };
async function fakeFetch(url, opt = {}) {
  const u = new URL(url), p = u.pathname + u.search, m = (opt.method || 'GET').toUpperCase();
  const body = opt.body ? JSON.parse(opt.body) : null;
  calls.push({ m, p, body });
  if (p.includes('/auth/v1/user')) return json({ id: 'u1', email: 's@t.l', email_confirmed_at: '2026-01-01', app_metadata: { provider: 'google' } });
  if (p.includes('/rpc/get_my_dashboard')) return json(DASH);
  if (p.includes('/rest/v1/profiles')) return json([{ onboarded_at: '2026-01-02T00:00:00Z' }]);
  if (p.includes('/rpc/get_my_curriculum')) return json({});
  if (p.includes('/rpc/get_mcq_catalog')) return catalogFail ? json({ message: 'boom' }, 500) : json(catalog());
  if (p.includes('/rpc/exam_review')) return json(review);
  if (p.includes('/rpc/start_exam')) return json({ ok: true });
  if (m === 'POST') return json(null);
  return json([]);
}

async function boot() {
  const errs = [], vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(String(e.message || e).slice(0, 160)));
  const dom = new JSDOM(html, { url: 'https://site.test/#exams', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = fakeFetch; w.scrollTo = () => {}; w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
      w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.HTMLElement.prototype.scrollIntoView = function() {};
      w.localStorage.setItem('smc.sb', JSON.stringify({ access_token: 'tok', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1e3) + 3600, user: { id: 'u1' } }));
    } });
  const w = dom.window, d = w.document;
  for (let i = 0; i < 100 && !(w.acct && w.acct.sb); i++) await sleep(50);   // the saved session is restored
 // the page is opened on #exams and must open the Exams page by itself (no pfOpen call from the test);
 // an extra pfOpen here re-rendered the list and detached the card nodes the countdown test holds.
  for (let i = 0; i < 100 && !d.querySelector('#ds-pg .mx-tabs, #ds-pg .pf-em'); i++) await sleep(50);
  return { w, d, errs, q: s => d.querySelector(s), qa: s => [...d.querySelectorAll(s)], page: () => d.querySelector('#ds-pg') };
}
const text = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
const cards = S => S.qa('#ds-pg .mx-c');
const cardOf = (S, id) => S.q(`#ds-pg .mx-c[data-xid="${id}"]`);

// scenario 1: the lists 
EXAMS = [
  spec('up-far',  'Course far',    { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', startAt: T0 + 120 * MIN, endAt: T0 + 180 * MIN }),
  spec('up-near', 'Course near',   { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', startAt: T0 + 90 * 1000, endAt: T0 + 70 * MIN }),
  spec('open-c',  'Course open',   { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', startAt: T0 - 5 * MIN, endAt: T0 + 40 * MIN, questions: 30 }),
  spec('open-p',  'Public <b>open</b>', { subject: 'Math', startAt: T0 - 5 * MIN, endAt: T0 + 40 * MIN, in_progress: 'att-live' }),
  spec('fin-p',   'Public finished', { startAt: T0 - 300 * MIN, endAt: T0 - 240 * MIN, mine: { attempt: 'att1', score: 17.5, correct: 18, wrong: 2, skipped: 0, total: 20, submitted_at: new Date(T0 - 250 * MIN).toISOString() } }),
  spec('fin-c',   'Course finished, not taken', { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', startAt: T0 - 300 * MIN, endAt: T0 - 240 * MIN }),
  spec('open-done', 'Open but used', { startAt: T0 - 5 * MIN, endAt: T0 + 40 * MIN, mine: { attempt: 'att2', score: 10, correct: 10, wrong: 5, skipped: 5, total: 20, submitted_at: new Date(T0 - MIN).toISOString() } }),
];
console.log('Scenario 1: Exams page');
let S = await boot();
ok(S.errs.length === 0, 'page boots without script errors' + (S.errs.length ? ' — ' + S.errs[0] : ''));
ok(/^Exams$/.test(text(S.q('#ds-pg h2.ds-h'))) && text(S.q('#ds-t')) === 'Exams', 'page title is "Exams" (not "Public Exams")');
const tabs = S.qa('#ds-pg .mx-tabs button');
ok(tabs.length === 3 && /আমার কোর্সের এক্সাম/.test(tabs[0].textContent) && /ফ্রি পাবলিক এক্সাম/.test(tabs[1].textContent) && /ফলাফল/.test(tabs[2].textContent), 'three tabs: course / free public / results');
ok(tabs[0].classList.contains('on') && /৪/.test(tabs[0].textContent) && /৩/.test(tabs[1].textContent) && /২/.test(tabs[2].textContent), 'course tab is the default and tab counts are right (4 / 3 / 2 in Bangla)');
ok(cards(S).length === 4 && S.qa('#ds-pg .mx-gh').length === 1 && /HSC Physics/.test(text(S.q('#ds-pg .mx-gh'))), 'course tab: 4 course exams under their course heading');
ok(!S.q('#ds-pg [data-xid="open-p"]'), 'course tab shows no public exam');
let far = cardOf(S, 'up-far'), near = cardOf(S, 'up-near'), opn = cardOf(S, 'open-c'), fin = cardOf(S, 'fin-c');
ok(/আসন্ন/.test(text(far)) && /শুরু হতে/.test(text(far)) && /(০২:০০:০|০১:৫৯:৫)[০-৯]/.test(text(far.querySelector('[data-cd]'))), 'upcoming card: badge + live countdown (about 02:00:00 in Bangla numerals)');
ok(far.querySelector('button[data-xb]').disabled && /এখনো শুরু হয়নি/.test(text(far.querySelector('button'))) && /২ মিনিট আগে খুলবে/.test(text(far)), 'far upcoming: button disabled, waiting-room hint shown');
ok(!near.querySelector('button[data-xb]').disabled && /ওয়েটিং রুমে ঢুকুন/.test(text(near.querySelector('button'))), 'upcoming inside the waiting-room window: button enabled');
ok(/চলছে/.test(text(opn)) && /শেষ হতে/.test(text(opn)) && /পরীক্ষা শুরু করুন/.test(text(opn.querySelector('button[data-xa="start"]'))) && /৩০টি প্রশ্ন/.test(text(opn)), 'open card: running badge, time left, Start button, question count');
ok(/শেষ/.test(text(fin.querySelector('.mx-st'))) && /অংশ নেননি/.test(text(fin)) && !fin.querySelector('button'), 'finished + not taken: "did not take part", no button');
ok(/শুরু:/.test(text(far)) && /শেষ:/.test(text(far)), 'cards show start and end time');

// countdown ticks without re-rendering, on a monotonic clock
const cd0 = text(far.querySelector('[data-cd]')); const node0 = far.querySelector('[data-cd]');
const realNow = S.w.Date.now; S.w.Date.now = () => realNow.call(S.w.Date) + 3600e3;   // someone moves the phone clock forward one hour
await sleep(2300);
const cd1 = text(far.querySelector('[data-cd]'));
S.w.Date.now = realNow;   // (the login token check uses the clock too; put it back)
ok(cd1 !== cd0 && far.querySelector('[data-cd]') === node0, 'countdown changes every second and the card is updated in place (not re-rendered)');
const toSec = t => { const m = t.replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c)).match(/(\d+):(\d+):(\d+)/); return +m[1] * 3600 + +m[2] * 60 + +m[3]; };
ok(toSec(cd0) - toSec(cd1) >= 1 && toSec(cd0) - toSec(cd1) <= 4, `moving the phone clock one hour forward does not move the countdown (${cd0} -> ${cd1})`);

// public tab
S.q('#ds-pg .mx-tabs button[data-t="p"]').click();
ok(cards(S).length === 3 && !!S.q('#ds-pg [data-xid="open-p"]') && !S.q('#ds-pg [data-xid="up-far"]'), 'public tab: only the 3 public exams');
const pubOpen = cardOf(S, 'open-p');
ok(!/<b>/.test(pubOpen.innerHTML.replace(/<h4>[\s\S]*?<\/h4>/, '')) || pubOpen.querySelector('h4 b') === null, 'exam title with markup is escaped (no <b> element created)');
ok(/Public <b>open<\/b>/.test(pubOpen.querySelector('h4').textContent), 'the markup is shown as plain text');
ok(/পরীক্ষা চালিয়ে যান/.test(text(pubOpen.querySelector('button'))), 'public exam with a running attempt says "continue"');
const used = cardOf(S, 'open-done');
ok(!!used.querySelector('button[disabled]') && /চেষ্টার লিমিট শেষ/.test(text(used)) && used.querySelector('[data-xa="review"]'), 'open exam with the attempt limit used: disabled, shows result + review');
ok(/অন্যান্য এক্সাম/.test(text(S.page())) && S.q('#ds-pg a[href="https://example.org/x"]'), 'external-link exams are still listed under the public tab');
ok(!/example\.com\/exam/.test(S.page().innerHTML), 'sample placeholder links are not shown on a live site');

// results tab
S.q('#ds-pg .mx-tabs button[data-t="r"]').click();
const rc = cards(S);
ok(rc.length === 2 && S.page().innerHTML.indexOf('open-done') < S.page().innerHTML.indexOf('fin-p'), 'results tab: both taken exams, latest first');
ok(/১৭\.৫/.test(text(cardOf(S, 'fin-p'))) && /সঠিক ১৮/.test(text(cardOf(S, 'fin-p'))) && /ভুল ২/.test(text(cardOf(S, 'fin-p'))) && /মোট ২০টি/.test(text(cardOf(S, 'fin-p'))), 'result card: score 17.5, correct/wrong/skipped/total in Bangla');
ok(/আগের কোর্স এক্সামের রেজাল্ট/.test(text(S.page())) && /৭৫%/.test(text(S.page())), 'older course results + average are kept');

// review
review = { ok: true, available: true, title: 'Public finished', score: 17.5, correct: 1, wrong: 1, skipped: 1, total: 3,
  items: [{ id: 'q1', q: '2+2 = ?', options: ['3', '4', '5'], correct: 1, given: 1, explanation: 'যোগ করুন' },
          { id: 'q2', q: '<img src=x onerror=window.__pwn=1>?', options: ['a', 'b'], correct: 0, given: 1 },
          { id: 'q3', q: 'তৃতীয়', options: ['x', 'y'], correct: 1, given: null }] };
S.q('#ds-pg [data-xid="fin-p"] [data-xa="review"]').click();
await sleep(150);
const ov = S.q('#mx-ov');
ok(!!ov && calls.some(c => c.p.includes('exam_review') && c.body.p_attempt === 'att1'), 'review opens a full-screen layer and asks the server for that attempt');
ok(ov.querySelectorAll('.mx-q').length === 3 && ov.querySelectorAll('.mx-q.mx-ok').length === 1 && ov.querySelectorAll('.mx-q.mx-bad').length === 1 && ov.querySelectorAll('.mx-q.mx-skip').length === 1, 'review: 1 right, 1 wrong, 1 skipped');
ok(ov.querySelectorAll('.mx-o.mx-ok').length === 3 && ov.querySelectorAll('.mx-o.mx-bad').length === 1 && /ব্যাখ্যা: যোগ করুন/.test(text(ov)), 'review: correct options marked, wrong pick marked, explanation shown');
ok(!ov.querySelector('img') && !S.w.__pwn && /<img src=x/.test(ov.textContent), 'review: question text with markup is escaped');
S.q('#mx-ov [data-xa="close"]').click();
ok(!S.q('#mx-ov'), 'the back button closes the review');
review = { ok: true, available: false, review_mode: 'after_end', ends_at: new Date(T0 + 99 * MIN).toISOString() };
S.q('#ds-pg [data-xid="fin-p"] [data-xa="review"]').click(); await sleep(150);
ok(/এখনো উত্তর দেখা যাবে না/.test(text(S.q('#mx-ov'))) && /সময় শেষ হলে/.test(text(S.q('#mx-ov'))), 'review not allowed yet: plain Bangla reason, no answers');
S.d.dispatchEvent(new S.w.KeyboardEvent('keydown', { key: 'Escape' })); ok(!S.q('#mx-ov') || !S.q('#mx-ov').isConnected, 'Escape closes the layer'); 
S.q('#mx-ov') && S.q('#mx-ov [data-xa="close"]').click();

// enrolled course page: the course's exams only
S.w.crv = { l: 1, c: 0, tb: 'e' }; S.w.pfGo('cr'); S.w.crv = { l: 1, c: 0, tb: 'e' }; S.w.pfRender(); await sleep(100);
const cx = S.qa('#ds-pg .mx-c').map(c => c.getAttribute('data-xid'));
ok(cx.length === 4 && cx.every(id => ['up-far', 'up-near', 'open-c', 'fin-c'].includes(id)), 'enrolled course page, Exams tab: that course\'s exams with the same cards (' + cx.join(',') + ')');

// dashboard overview count (open + upcoming MCQ + link exams)
S.w.pfGo('dash'); await sleep(50);
const card = S.q('#ds-pg .ds-card[data-p="ex"]');
ok(card && /Exams/.test(text(card)) && /^৬/.test(text(card.querySelector('b'))), 'dashboard card counts open + upcoming exams plus link exams (5 + 1 = 6)');

// scenario 2: waiting room, auto start 
console.log('Scenario 2: waiting room');
const T1 = Date.now();
EXAMS = [spec('wr1', 'Start soon', { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', startAt: T1 + 3500, endAt: T1 + 60 * MIN }),
         spec('wr2', 'Start soon 2', { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', startAt: T1 + 3500, endAt: T1 + 60 * MIN })];
S = await boot();
delete S.w.SMC_EXAM_RUN;   // Part 4 behaviour without the exam screen (Part 5 is tested in test_exam_screen.mjs)
const n1 = calls.filter(c => c.p.includes('get_mcq_catalog')).length;
S.q('#ds-pg [data-xid="wr1"] [data-xa="wait"]').click();
let wr = S.q('#mx-ov');
ok(!!wr && /ওয়েটিং রুম/.test(text(wr)) && !!wr.querySelector('#mx-wc') && /Start soon/.test(text(wr)), 'waiting room opens with the exam name and a big countdown');
ok(/নিজে থেকেই শুরু হবে/.test(text(wr)) && !/ট্যাব|tab/i.test(text(wr)), 'it says the exam starts by itself (and says nothing about tab switching)');
ok(!calls.some(c => c.p.includes('start_exam')), 'waiting room does not call start_exam early');
await sleep(4600);
ok(calls.filter(c => c.p.includes('get_mcq_catalog')).length > n1, 'at zero the page asks the server again');
wr = S.q('#mx-ov');
ok(!!wr && /পরীক্ষা শুরু হয়েছে/.test(text(wr)) && !!wr.querySelector('[data-xa="start"]'), 'server says open: waiting room shows "exam started" + Start button');
ok(!calls.some(c => c.p.includes('start_exam')), 'Part 4 never calls start_exam (no attempt is used before the exam screen exists)');
wr.querySelector('[data-xa="start"]').click();
ok(!calls.some(c => c.p.includes('start_exam')) && /শীঘ্রই চালু হবে/.test(text(S.q('#ts'))), 'Start without the Part 5 exam screen only shows a notice');
S.q('#mx-ov [data-xa="close"]').click();
ok(/চলছে/.test(text(cardOf(S, 'wr2'))) && !!cardOf(S, 'wr2').querySelector('[data-xa="start"]'), 'the list card of the other exam flipped to "running" by itself at zero');

// auto-start through the Part 5 hook
const T2 = Date.now(); EXAMS[0].startAt = T2 + 3500; EXAMS[0].endAt = T2 + 60 * MIN;
let ran = null; S.w.SMC_EXAM_RUN = (id, ctx) => { ran = { id, ctx }; };
await S.w.SMC_EXAMS.load(); await sleep(50);
S.q('#ds-pg [data-xid="wr1"] [data-xa="wait"]').click();
await sleep(4600);
ok(ran && ran.id === 'wr1' && !S.q('#mx-ov'), 'with the exam screen present, the waiting room hands over at zero by itself and closes');

// too early for the waiting room
EXAMS[1].startAt = Date.now() + 30 * MIN; EXAMS[1].endAt = Date.now() + 90 * MIN;
await S.w.SMC_EXAMS.load(); await sleep(50);
ok(S.q('#ds-pg [data-xid="wr2"] [data-xa="wait"]').disabled, 'a far-away exam cannot enter the waiting room');

// scenario 3: failure and retry 
console.log('Scenario 3: load failure');
catalogFail = true;
S = await boot();
ok(/লোড করা যায়নি/.test(text(S.page())) && !!S.q('#ds-pg [data-xa="reload"]'), 'catalogue failure: plain message and a retry button (no endless spinner)');
catalogFail = false; EXAMS = [spec('p1', 'Free one', { startAt: Date.now() - MIN, endAt: Date.now() + 30 * MIN })];
S.q('#ds-pg [data-xa="reload"]').click(); await sleep(300);
ok(S.qa('#ds-pg .mx-c').length === 1 && /Free one/.test(text(S.page())), 'retry loads the list (the public tab opens when there are no course exams)');
S.w.pfOut && S.w.pfOut();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
