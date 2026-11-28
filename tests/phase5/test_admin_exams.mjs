// behaviour test of admin/mcq/index.html against a fake Supabase backend (jsdom).
// Drives the REAL page: tabs, exam list/status, audience filter, create/edit validation, publish confirm,
// delete guard, results download (xlsx + csv), error messages. Needs: node >= 22 and `npm i jsdom` (set JSDOM_PATH
// to a node_modules folder if jsdom is installed elsewhere).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
let JSDOM;
try { ({ JSDOM } = createRequire(process.env.JSDOM_PATH ? path.join(process.env.JSDOM_PATH, 'x.js') : import.meta.url)('jsdom')); }
catch (e) { console.log('SKIPPED test_admin_exams: jsdom is not installed (npm i jsdom, or set JSDOM_PATH). ' + e.message); process.exit(0); }
const XLSXLIB = createRequire(import.meta.url)(path.join(ROOT, 'smc-site/admin/mcq/xlsx.full.min.js'));

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const dir = path.join(ROOT, 'smc-site/admin/mcq');
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const lib = fs.readFileSync(path.join(dir, 'xlsx.full.min.js'), 'utf8');
html = html.replace('<script src="xlsx.full.min.js"></script>', () => '<script>' + lib.replace(/<\/script/gi, '<\\/script') + '</script>');   // function form: the library contains $ sequences

// fake backend 
const MIN = 60000, now = Date.now(), iso = ms => new Date(now + ms).toISOString();
const mkExam = (id, title, o) => Object.assign({ id, title, audience: 'public', course_id: null, course_title: null, class_name: null, subject: null, topic: null,
  duration_min: 30, max_attempts: 1, neg_mark: 0.25, pre_minutes: 2, review_mode: 'after_submit', shuffle_q: true, shuffle_opts: true, floor_zero: true,
  published: true, starts_at: null, ends_at: null, question_count: 5, submitted_count: 0, created_at: iso(-id.length * 1000) }, o);
const EXAMS = [
  mkExam('x1', 'Draft course exam', { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', published: false, question_count: 3 }),
  mkExam('x2', 'Scheduled public', { starts_at: iso(120 * MIN), ends_at: iso(180 * MIN) }),
  mkExam('x3', 'Running course exam', { audience: 'course', course_id: 'c1', course_title: 'HSC Physics', starts_at: iso(-10 * MIN), ends_at: iso(60 * MIN), submitted_count: 3 }),
  mkExam('x4', 'Finished public', { starts_at: iso(-3000 * MIN), ends_at: iso(-2940 * MIN), submitted_count: 2 }),
  mkExam('x5', 'Ready draft', { published: false, starts_at: iso(300 * MIN), ends_at: iso(360 * MIN), question_count: 4 }),
  mkExam('x6', 'Empty draft', { published: false, question_count: 0 }),
];
const COURSES = [{ id: 'c1', title: 'HSC Physics', status: 'published' }, { id: 'c2', title: 'SSC Math', status: 'draft' }];
const RESULTS = [
  { attempt_id: 'a1', user_id: 'u1', name: '=cmd|calc', email: 'a@t.l', class_name: 'Class 9', roll: '5', score: 4.5, correct: 5, wrong: 2, skipped: 1, total: 8, seconds: 600, warns: 1, flagged: false, auto_closed: false, submitted_at: iso(-3 * MIN) },
  { attempt_id: 'a2', user_id: 'u2', name: 'বিথী', email: 'b@t.l', class_name: 'Class 9', roll: null, score: 3, correct: 3, wrong: 0, skipped: 5, total: 8, seconds: 900, warns: 3, flagged: true, auto_closed: true, submitted_at: iso(-2 * MIN) },
];
const STATS = [{ question_id: 'q1', pos: 1, q: 'Q one?', right_n: 2, wrong_n: 0, skipped_n: 0, pct_right: 100 }];
const calls = []; let failNext = null;
const json = (b, st = 200) => ({ ok: st < 300, status: st, text: async () => JSON.stringify(b) });
async function fakeFetch(url, opt = {}) {
  const u = new URL(url), p = u.pathname + u.search, m = (opt.method || 'GET').toUpperCase();
  const body = opt.body ? JSON.parse(opt.body) : null;
  calls.push({ m, p, body });
  if (failNext && m !== 'GET' && !p.includes('/rpc/')) { const f = failNext; failNext = null; return json({ message: f }, 400); }
  if (p.includes('/rpc/admin_whoami')) return json({ ok: true, role: 'admin' });
  if (p.includes('/rpc/admin_exam_list')) return json({ server_now: new Date().toISOString(), exams: EXAMS, courses: COURSES });
  if (p.includes('/rpc/admin_list_students')) return json({ ok: true, students: [] });
  if (p.includes('/rpc/admin_exam_results')) return json(RESULTS);
  if (p.includes('/rpc/admin_exam_question_stats')) return json(STATS);
  if (p.includes('/mcq_classes')) return json([{ id: 'k1', name: 'Class 9', sort: 1 }]);
  if (p.includes('/mcq_subjects')) return json([]);
  if (p.includes('/mcq_questions')) return json([]);
  if (m === 'POST' || m === 'PATCH' || m === 'DELETE') return json(null, 204);
  return json([]);
}

// boot the page 
const blobs = [];
const dom = new JSDOM(html, {
  url: 'https://smc-admin.test/mcq/', runScripts: 'dangerously', pretendToBeVisual: true,
  beforeParse(w) {
    w.fetch = fakeFetch;
    w.sessionStorage.setItem('smc_admin_sess', JSON.stringify({ t: 'tok', r: 'ref', exp: Date.now() + 3600e3 }));
    w.URL.createObjectURL = b => { blobs.push(b); return 'blob:test'; };
    w.URL.revokeObjectURL = () => {};
    w.HTMLAnchorElement.prototype.click = function() {};
    w.scrollTo = () => {};
    w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
  }
});
const w = dom.window, d = w.document, $ = id => d.getElementById(id);
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const byAct = (a, id) => [...d.querySelectorAll('[data-a="' + a + '"]')].find(e => !id || e.dataset.id === id);
const text = () => d.body.textContent;
const toast = () => $('ts').textContent;
const setv = (id, v) => { const e = $(id); e.value = v; e.dispatchEvent(new w.Event('input', { bubbles: true })); e.dispatchEvent(new w.Event('change', { bubbles: true })); };
const readBlob = b => new Promise(r => { const fr = new w.FileReader(); fr.onload = () => r(fr.result); b.type.includes('text') ? fr.readAsText(b) : fr.readAsArrayBuffer(b); });
const local = ms => { const x = new Date(ms), z = n => ('0' + n).slice(-2); return x.getFullYear() + '-' + z(x.getMonth() + 1) + '-' + z(x.getDate()) + 'T' + z(x.getHours()) + ':' + z(x.getMinutes()); };

await sleep(400);
ok(calls.some(c => c.p.includes('admin_whoami')) && calls.some(c => c.p.includes('admin_exam_list')), 'boot: admin_whoami + admin_exam_list are called (exams come from one server call)');
ok(!calls.some(c => c.p.includes('/rest/v1/mcq_exams')), 'boot: no direct mcq_exams table read any more');
const tabs = [...d.querySelectorAll('#nav button')].map(b => b.dataset.t);
ok(tabs.join() === 'dash,exm,qs,res', 'tabs are home, exams, questions, results; the Live tab is gone (' + tabs + ')');
ok(!/লাইভ পরীক্ষা|শিক্ষক শুরু করবেন/.test(text()), 'no live-exam wording on the home screen');

// exam list 
click(d.querySelector('#nav [data-t="exm"]')); await sleep(30);
const rows = [...d.querySelectorAll('#main .rr')];
ok(rows.length === 6, 'exam tab lists all 6 exams');
const chipOf = t => rows.find(r => r.textContent.includes(t)).querySelector('.chip').textContent;
ok(chipOf('Draft course exam') === 'ড্রাফট' && chipOf('Scheduled public') === 'আসন্ন' && chipOf('Running course exam') === 'চলছে' && chipOf('Finished public') === 'শেষ',
  'plain statuses: Draft / Scheduled / Running / Finished');
ok(chipOf('Ready draft') === 'ড্রাফট', 'an unpublished exam with a schedule is still a draft');
ok(rows.find(r => r.textContent.includes('Running course exam')).textContent.includes('কোর্স: HSC Physics') && rows.find(r => r.textContent.includes('Scheduled public')).textContent.includes('ফ্রি পাবলিক'),
  'each row shows its audience (course name or free public)');
ok(rows.find(r => r.textContent.includes('Draft course exam')).textContent.includes('শুরু ও শেষের সময় এখনো ঠিক করা হয়নি'), 'an exam without a schedule shows a clear warning');
ok(rows.find(r => r.textContent.includes('Running course exam')).textContent.includes('৩ জন জমা দিয়েছে'), 'submitted count is shown');

click(byAct('ef').parentElement.querySelector('[data-c="course"]')); await sleep(30);
ok([...d.querySelectorAll('#main .rr')].length === 2, 'filter: course exams only (2)');
click(d.querySelector('[data-a="ef"][data-c="public"]')); await sleep(30);
ok([...d.querySelectorAll('#main .rr')].length === 4, 'filter: free public exams only (4)');
click(d.querySelector('[data-a="ef"][data-c="*"]')); await sleep(30);

// create: audience / course / schedule validation 
click(byAct('ne')); await sleep(30);
ok(!$('e_type') && $('e_aud') && $('e_st') && $('e_dur') && $('e_en'), 'new exam form: no exam-type choice; has audience, start, duration and end');
ok($('e_rev').value === 'after_end', 'review defaults to "when the exam time ends" (answers are not shown while others are still writing)');
ok($('e_course_row').style.display === 'none', 'course picker is hidden for a free public exam');
setv('e_aud', 'course');
ok($('e_course_row').style.display === '' && $('e_cls_row').style.display === 'none', 'choosing "course" shows the course picker and hides the class filter');
ok([...$('e_course').options].map(o => o.textContent).join('|').includes('SSC Math (ড্রাফট কোর্স)'), 'course picker lists the courses');
setv('e_title', 'Physics ch1'); const before = calls.length;
click(byAct('save_exam')); await sleep(30);
ok(calls.length === before && toast().includes('একটি কোর্স বেছে নিন'), 'course exam without a course is stopped before sending');
setv('e_course', 'c1');
const st = now + 24 * 60 * MIN; setv('e_st', local(st)); setv('e_dur', '45');
ok($('e_en').value === local(st + 45 * MIN), 'end time auto-fills as start + duration');
setv('e_en', local(st + 30 * MIN));
ok(d.querySelector('#e_hint .wrn'), 'an end time before start + duration shows a warning');
click(byAct('save_exam')); await sleep(30);
ok(calls.length === before && toast().includes('শেষের সময় শুরুর সময়'), 'end before start + duration is refused before sending');
setv('e_en', local(st + 90 * MIN));
ok(/৪৫ মিনিট পর্যন্ত নতুন করে শুরু করা যাবে/.test($('e_hint').textContent) || /আরও/.test($('e_hint').textContent), 'a longer window explains late starting');
click(byAct('save_exam')); await sleep(80);
const post = calls.filter(c => c.m === 'POST' && c.p.includes('/rest/v1/mcq_exams')).pop();
ok(post && post.body.audience === 'course' && post.body.course_id === 'c1' && post.body.class_name === null && post.body.published === false && !('exam_type' in post.body),
  'POST: audience course, course id, no class, draft, no exam_type');
ok(post && post.body.starts_at === new Date(local(st)).toISOString() && post.body.ends_at === new Date(local(st + 90 * MIN)).toISOString() && post.body.duration_min === 45, 'POST: start / end / duration are sent as ISO times');

click(byAct('ne')); await sleep(30);
setv('e_title', 'Free quiz'); setv('e_cls', 'Class 9');
click(byAct('save_exam')); await sleep(80);
const post2 = calls.filter(c => c.m === 'POST' && c.p.includes('/rest/v1/mcq_exams')).pop();
ok(post2.body.audience === 'public' && post2.body.course_id === null && post2.body.class_name === 'Class 9' && post2.body.starts_at === null,
  'free public exam: class filter kept, no course, a draft may be saved without a schedule');

// edit of a started exam locks start + duration 
click(byAct('ee', 'x3')); await sleep(30);
ok($('e_st').disabled && $('e_dur').disabled && !$('e_en').disabled, 'a running exam with results: start and duration are locked, end time can be extended');
ok($('e_aud').value === 'course' && $('e_course').value === 'c1', 'edit form shows the stored audience and course');
click(byAct('save_exam', 'x3')); await sleep(80);
const patch = calls.filter(c => c.m === 'PATCH').pop();
ok(patch.p.includes('id=eq.x3') && !('starts_at' in patch.body) && !('duration_min' in patch.body) && 'ends_at' in patch.body, 'saving a locked exam does not resend start or duration');

// publish 
let nPatch = calls.filter(c => c.m === 'PATCH').length;
click(byAct('pub', 'x6')); await sleep(30);
ok(calls.filter(c => c.m === 'PATCH').length === nPatch && toast().includes('প্রশ্ন ছাড়া'), 'publishing an exam with no questions is refused with a clear message');
click(byAct('pub', 'x1')); await sleep(30);
ok(calls.filter(c => c.m === 'PATCH').length === nPatch && $('e_st'), 'publishing an unscheduled exam opens the edit form instead');
click(byAct('cm')); await sleep(10);
click(byAct('pub', 'x5')); await sleep(30);
ok(calls.filter(c => c.m === 'PATCH').length === nPatch && /পাবলিশ করবেন/.test(text()) && byAct('pub_ok', 'x5'), 'publishing a scheduled draft asks for confirmation first');
click(byAct('pub_ok', 'x5')); await sleep(60);
const pub = calls.filter(c => c.m === 'PATCH').pop();
ok(pub.p.includes('id=eq.x5') && pub.body.published === true && Object.keys(pub.body).length === 1, 'confirm sends only {published: true}');
failNext = 'Cannot publish: the end time is already in the past';
click(byAct('pub', 'x5')); await sleep(10);
// x5 is still "draft" in the fake list, so the confirm box shows again
click(byAct('pub_ok', 'x5')); await sleep(60);
ok(toast().includes('শেষের সময় পেরিয়ে গেছে'), 'a server refusal is shown in Bangla (end time in the past)');
failNext = 'Cannot publish: set the start time and end time';
click(byAct('pub', 'x5')); await sleep(10); click(byAct('pub_ok', 'x5')); await sleep(60);
ok(toast().includes('শুরু ও শেষের সময় ঠিক করুন'), 'server refusal: no schedule');
nPatch = calls.filter(c => c.m === 'PATCH').length;
click(byAct('pub', 'x2')); await sleep(60);
ok(calls.filter(c => c.m === 'PATCH').length === nPatch + 1 && calls.filter(c => c.m === 'PATCH').pop().body.published === false, 'a scheduled exam unpublishes straight away');
click(byAct('pub', 'x3')); await sleep(30);
ok(/আনপাবলিশ করবেন/.test(text()) && byAct('unpub_ok', 'x3'), 'unpublishing a RUNNING exam asks for confirmation');
click(byAct('cm')); await sleep(10);

// delete 
let nDel = calls.filter(c => c.m === 'DELETE').length;
click(byAct('de', 'x4')); await sleep(30);
ok(calls.filter(c => c.m === 'DELETE').length === nDel && /মুছে ফেলা যাবে না/.test(text()) && !byAct('de_ok', 'x4'), 'an exam with results cannot be deleted (no delete button, no request)');
click(byAct('cm')); await sleep(10);
click(byAct('de', 'x6')); await sleep(30);
ok(calls.filter(c => c.m === 'DELETE').length === nDel && byAct('de_ok', 'x6'), 'deleting an exam asks for confirmation');
click(byAct('de_ok', 'x6')); await sleep(60);
ok(calls.filter(c => c.m === 'DELETE').pop().p.includes('/mcq_exams?id=eq.x6'), 'confirmed delete sends DELETE');

// results + downloads 
click(byAct('gores', 'x3')); await sleep(120);
ok(d.querySelector('#nav button.on').dataset.t === 'res' && $('sel_rex').value === 'x3', '"ফলাফল" on an exam row opens the results tab for that exam');
ok(byAct('r_xlsx') && byAct('r_csv'), 'results have both Excel and CSV download buttons');
click(byAct('r_xlsx')); await sleep(60);
const xb = blobs.pop();
ok(xb && xb.size > 500, 'Excel download produced a file');
const buf = Buffer.from(await readBlob(xb));
ok(buf.slice(0, 2).toString() === 'PK', 'the file is a real .xlsx (zip) file');
const wb = XLSXLIB.read(buf, { type: 'buffer' });
const sh = XLSXLIB.utils.sheet_to_json(wb.Sheets['Results'], { header: 1 });
ok(wb.SheetNames.join() === 'Results,Question stats', 'workbook has Results and Question stats sheets');
ok(sh[0][1] === 'Name' && sh.length === 3 && sh[1][5] === 4.5 && sh[2][1] === 'বিথী' && sh[2][12] === 'yes', 'Results sheet: header, 2 students, numeric score, Bangla name, auto-closed flag');
ok(sh[1][1] === '=cmd|calc' && wb.Sheets['Results']['B2'].t === 's' && !wb.Sheets['Results']['B2'].f, 'a name starting with "=" is stored as plain text, not a formula');
click(byAct('r_csv')); await sleep(60);
const cb = blobs.pop(); const cbytes = Buffer.from(await new Promise(r => { const fr = new w.FileReader(); fr.onload = () => r(fr.result); fr.readAsArrayBuffer(cb); }));
const csv = cbytes.toString('utf8');
ok(cbytes[0] === 0xEF && cbytes[1] === 0xBB && cbytes[2] === 0xBF, 'CSV starts with a UTF-8 BOM (so Excel reads Bangla correctly)');
ok(csv.slice(1).startsWith('Rank,Name,Roll') && csv.includes('"\'=cmd|calc"') && csv.includes('বিথী'), 'CSV: header row, Bangla name intact, formula-looking name is neutralised');

// questions tab 
click(d.querySelector('#nav [data-t="qs"]')); await sleep(60);
ok($('sel_ex') && [...$('sel_ex').options].some(o => o.textContent.includes('কোর্স: HSC Physics')), 'question tab labels each exam with its audience');
ok(!d.querySelector('#main .wrn'), 'question tab: no warning for a draft exam');
setv('sel_ex', 'x3'); await sleep(80);
ok(d.querySelector('#main .wrn') && /পুনর্মূল্যায়ন/.test(d.querySelector('#main .wrn').textContent), 'question tab: a running exam shows the "already started, regrade after fixing an answer" warning');

console.log(`\nadmin exams page: ${pass} passed, ${fail} failed`);
w.close(); process.exit(fail ? 1 : 0);
