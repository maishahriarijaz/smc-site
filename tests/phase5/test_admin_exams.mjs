// behaviour test of admin/mcq/index.html against a fake Supabase backend (jsdom).
// Drives the REAL page: tabs, exam list/status, audience filter, create/edit validation, publish confirm,
// delete guard, results download (xlsx + csv), error messages. Needs: node >= 22 and `npm i jsdom` (set JSDOM_PATH
// to a node_modules folder if jsdom is installed elsewhere).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { bundleHtml } from './_loader.mjs';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
let JSDOM;
try { ({ JSDOM } = createRequire(process.env.JSDOM_PATH ? path.join(process.env.JSDOM_PATH, 'x.js') : import.meta.url)('jsdom')); }
catch (e) { console.log('SKIPPED test_admin_exams: jsdom is not installed (npm i jsdom, or set JSDOM_PATH). ' + e.message); process.exit(0); }
const XLSXLIB = createRequire(import.meta.url)(path.join(ROOT, 'smc-site/admin/mcq/xlsx.full.min.js'));

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const dir = path.join(ROOT, 'smc-site/admin/mcq');
const html = bundleHtml(path.join(dir, 'index.html'));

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
let mockQuestions = [], mockSubjects = [], slowRpcMs = 0, failResNext = false, captureNewExam = false, mockEpV2 = false;
const json = (b, st = 200) => ({ ok: st < 300, status: st, text: async () => JSON.stringify(b) });
async function fakeFetch(url, opt = {}) {
  const u = new URL(url), p = u.pathname + u.search, m = (opt.method || 'GET').toUpperCase();
  const body = opt.body ? JSON.parse(opt.body) : null;
  calls.push({ m, p, body });
  if (slowRpcMs && p.includes('/rpc/admin_save_question')) await sleep(slowRpcMs);
  if (failNext && m !== 'GET' && !p.includes('/rpc/')) { const f = failNext; failNext = null; return json({ message: f }, 400); }
  if (p.includes('/rpc/admin_whoami')) return json({ ok: true, role: 'admin' });
  if (p.includes('/rpc/admin_exam_list')) return json({
    ep_v2: mockEpV2,
    portal: { name: 'Shafik Math Care', notice: 'পরীক্ষা চলছে', tab_limit: 3, instant_result: false, require_roll: false },
    server_now: new Date().toISOString(), exams: EXAMS, courses: COURSES
  });
  if (p.includes('/rpc/admin_duplicate_exam')) return json({ ok: true, id: 'x_dup', copied_questions: 2 });
  if (p.includes('/rpc/admin_bulk_copy_questions')) return json({ ok: true, copied: (body && body.p_ids || []).length });
  if (p.includes('/rpc/admin_bulk_delete_questions')) return json({ ok: true, deleted: (body && body.p_ids || []).length });
  if (p.includes('/rpc/admin_save_mcq_portal')) return json({ ok: true, portal: body && body.p_portal });
  if (p.includes('/rpc/admin_preview_exam')) return json({
    ok: true,
    exam: EXAMS[0],
    questions: [
      { id: 'pq1', pos: 1, qtype: 'poly', stmts: ['x > 0', 'x² > 0', 'x < 0'], q: 'নিচের কোনটি?', options: ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii'], correct: 0, marks: 2, neg_mark: 0.5, explanation: 'x ধনাত্মক হলে i ও ii সঠিক' },
      { id: 'pq2', pos: 2, qtype: 'stem', stem: 'উদ্দীপক: p = 3, q = 2।', q: 'p² - q² কত?', options: ['৪', '৫', '৬', '৯'], correct: 1, marks: 1, neg_mark: null, explanation: '9 - 4 = 5' }
    ]
  });
  if (p.includes('/rpc/admin_list_students')) return json({ ok: true, students: [] });
  if (p.includes('/rpc/admin_exam_results')) {
    if (failResNext) { failResNext = false; return json({ message: 'network_error_test' }, 500); }
    return json(RESULTS);
  }
  if (p.includes('/rpc/admin_exam_question_stats')) return json(STATS);
  if (p.includes('/rpc/admin_save_question') || p.includes('/rpc/admin_regrade_exam')) return json({ ok: true, changed: 1 });
  if (p.includes('/mcq_classes') && m === 'GET') return json([{ id: 'k1', name: 'Class 9', sort: 1 }]);
  if (p.includes('/mcq_subjects') && m === 'GET') return json(mockSubjects);
  if (p.includes('/mcq_questions') && m === 'GET') return json(mockQuestions);
  if (captureNewExam && m === 'POST' && p.includes('/rest/v1/mcq_exams')) {
    const row = Object.assign(mkExam('x_new', body.title || 'New'), body);
    EXAMS.unshift(row);
    return json([row], 201);
  }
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

// UX & UI regressions verified
ok(!!d.querySelector('#top a.navm[href="../"]') && !!d.querySelector('#top [data-a="x_out"]'), 'mobile header exposes Back-to-Admin link and Logout button');
ok(/button,\s*input,\s*textarea,\s*select\s*\{\s*font:\s*inherit;\s*color:\s*inherit;?\s*\}/.test(html), 'CSS sets font/color inheritance on <select>');
ok(/@media\s*\(max-width:\s*760px\)\s*\{[\s\S]*#nav button span\s*\{\s*display:\s*block/.test(html), 'mobile bottom nav keeps tab text labels visible');
ok(/\.rm\.wrap b,\s*\.rm\.wrap small\s*\{\s*white-space:\s*normal/.test(html), 'exam & result rows wrap titles cleanly without slicing audience badges');

// 1) question modal: rm_opt shifts correct answer index and does not resurrect stale text on add_opt
click(byAct('nq')); await sleep(20);
setv('f_o0', '১০'); setv('f_o1', '২০'); setv('f_o2', '৩০'); setv('f_o3', '৪০');
click(d.querySelector('[data-a="ca"][data-j="2"]')); // mark C ('৩০') correct
click(d.querySelector('[data-a="rm_opt"][data-j="1"]')); // delete B ('২০') -> '৩০' shifts to index 1
ok($('f_o1').value === '৩০' && d.querySelector('[data-a="ca"][data-j="1"]').classList.contains('on'), 'rm_opt shifts correct answer index with option text');
click(d.querySelector('[data-a="rm_opt"][data-j="2"]')); // delete '৪০'
click(d.querySelector('[data-a="add_opt"]'));
ok($('f_o2').value === '', 'add_opt creates blank input instead of resurrecting deleted option text');

// 2) inline modal error + Save & Add Another + double-submit protection
setv('f_q', '');
click($('sv_q_next')); await sleep(20);
ok($('m_err') && !$('m_err').hidden && $('m_err').textContent.includes('প্রশ্ন লিখুন'), 'validation failure shows inline error alert inside open modal');
setv('f_q', 'একটি নতুন প্রশ্ন'); setv('f_o2', '৫০');
slowRpcMs = 80;
const saveCallsBefore = calls.filter(c => c.p.includes('/rpc/admin_save_question')).length;
click($('sv_q_next'));
click($('sv_q_next')); // rapid second click while in-flight
await sleep(140);
slowRpcMs = 0;
ok(calls.filter(c => c.p.includes('/rpc/admin_save_question')).length === saveCallsBefore + 1, 'withBusy blocks duplicate question submission on rapid double-click');
ok($('ov').classList.contains('on') && $('f_q') && $('f_q').value === '', '"Save & Add Another" keeps modal open with clean form for next question');
click(byAct('cm')); await sleep(20);

// 3) search preserves #srch input DOM identity (does not break Bengali IME composition)
mockQuestions = [
  { id: 'q1', exam_id: 'x3', pos: 1, q: 'প্রথম প্রশ্ন কী', options: ['ক', 'খ'], explanation: '', topic: 'বীজগণিত', mcq_answer_keys: [{ correct: 0 }] },
  { id: 'q2', exam_id: 'x3', pos: 2, q: 'দ্বিতীয় প্রশ্ন কী', options: ['গ', 'ঘ'], explanation: '', topic: 'জ্যামিতি', mcq_answer_keys: [{ correct: 1 }] }
];
setv('sel_ex', 'x3'); await sleep(60);
const srchNode = $('srch');
setv('srch', 'দ্বিতীয়');
ok($('srch') === srchNode && d.querySelectorAll('#ql .qc').length === 1 && /দ্বিতীয়/.test(d.querySelector('#ql').textContent), 'question search filters list in-place without recreating #srch input DOM node');

// 4) destructive actions require confirmation (dq, dc, ds, r_rg)
const delBefore = calls.filter(c => c.m === 'DELETE').length;
click(byAct('dq', 'q2')); await sleep(20);
ok(calls.filter(c => c.m === 'DELETE').length === delBefore && !!byAct('dq_ok', 'q2'), 'deleting a question asks for confirmation before sending DELETE');
click(byAct('dq_ok', 'q2')); await sleep(60);
ok(calls.filter(c => c.m === 'DELETE').length === delBefore + 1, 'confirming question delete sends DELETE');

// subject + class delete confirm
mockSubjects = [{ id: 's1', class_id: 'k1', name: 'উচ্চতর গণিত', sort: 1 }];
captureNewExam = true;
click(d.querySelector('#nav [data-t="exm"]')); await sleep(20);
click(byAct('ne')); await sleep(20);
setv('e_title', 'Brand New Created Exam');
click(byAct('save_exam')); await sleep(80);
captureNewExam = false;
click(d.querySelector('#nav [data-t="qs"]')); await sleep(60);
ok($('sel_ex') && $('sel_ex').value === 'x_new', 'creating a new exam automatically selects it in Question Bank');
const subDelBefore = calls.filter(c => c.m === 'DELETE').length;
click(d.querySelector('[data-a="dc"][data-id="k1"]')); await sleep(20);
ok(calls.filter(c => c.m === 'DELETE').length === subDelBefore && !!byAct('dc_ok', 'k1'), 'deleting a class asks for confirmation');
click(byAct('cm')); await sleep(20);
click(d.querySelector('[data-a="ds"][data-id="s1"]')); await sleep(20);
ok(calls.filter(c => c.m === 'DELETE').length === subDelBefore && !!byAct('ds_ok', 's1'), 'deleting a subject asks for confirmation');
click(byAct('cm')); await sleep(20);

// 6) Results tab shows error + retry UI on failure instead of fake "no results yet"
click(d.querySelector('#nav [data-t="res"]')); await sleep(60);
failResNext = true;
setv('sel_rex', 'x_new'); await sleep(60);
ok(/ফলাফল লোড করা যায়নি/.test(d.querySelector('#res_list_wrap').textContent) && !!byAct('r_ref'), 'results fetch error shows retry banner instead of fake empty state');
click(byAct('r_ref')); await sleep(60);
ok(d.querySelector('#res_list_wrap .rr .rm.wrap'), 'retry loads results with wrap-enabled student rows');

// regrade asks confirmation
const rgBefore = calls.filter(c => c.p.includes('/rpc/admin_regrade_exam')).length;
click(byAct('r_rg')); await sleep(20);
ok(calls.filter(c => c.p.includes('/rpc/admin_regrade_exam')).length === rgBefore && !!byAct('r_rg_ok'), 'regrade asks confirmation before recalculating');
click(byAct('r_rg_ok')); await sleep(60);
ok(calls.filter(c => c.p.includes('/rpc/admin_regrade_exam')).length === rgBefore + 1, 'confirmed regrade calls admin_regrade_exam');

// 7) ExamPulse v2 features (poly/stem question patterns, duplicate, preview simulator, bulk ops, portal settings)
mockEpV2 = true;
click(d.querySelector('#nav [data-t="exm"]')); await sleep(20);
click(byAct('pub', 'x2')); await sleep(60); // triggers loadAll() -> admin_exam_list() returns ep_v2: true
mockQuestions = [
  { id: 'qp1', exam_id: 'x3', pos: 1, qtype: 'poly', stmts: ['বিবৃতি ১', 'বিবৃতি ২', 'বিবৃতি ৩'], marks: 2, neg_mark: 0.5, q: 'বহুপদী প্রশ্ন?', options: ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii'], mcq_answer_keys: [{ correct: 0 }] },
  { id: 'qs1', exam_id: 'x3', pos: 2, qtype: 'stem', stem: 'উদ্দীপক তথ্য', marks: 1.5, neg_mark: null, q: 'উদ্দীপক প্রশ্ন?', options: ['১০', '২০', '৩০', '৪০'], mcq_answer_keys: [{ correct: 1 }] }
];
click(byAct('dup_ex', 'x3')); await sleep(60);
ok(calls.some(c => c.p.includes('/rpc/admin_duplicate_exam') && c.body.p_exam === 'x3'), 'duplicate exam button invokes admin_duplicate_exam RPC');

// Interactive student simulator modal
click(byAct('pv_ex', 'x3')); await sleep(60);
ok(calls.some(c => c.p.includes('/rpc/admin_preview_exam') && c.body.p_exam === 'x3') && /i\./.test(text()) && !!d.querySelector('#pv_tm'), 'simulator modal loads preview questions, displays poly statements and countdown timer');
click(d.querySelector('[data-pv="0"]')); // select right option (+2)
click($('pvn'));
click(d.querySelector('[data-pv="0"]')); // select wrong option (-0.25 exam neg)
click($('pvsub')); await sleep(20);
ok(/সিমুলেশন ফলাফল/.test(text()) && /নেগেটিভ কাটা/.test(text()), 'simulator calculates weighted score and negative mark deductions');
click(byAct('cm')); await sleep(20);

// Question Bank: poly & stem display, poly creation with auto-options & bulk ops
click(d.querySelector('#nav [data-t="qs"]')); await sleep(60);
setv('sel_ex', 'x3'); await sleep(60);
ok(!!d.querySelector('#ql .q-stmts') && !!d.querySelector('#ql .q-stem'), 'QBank displays Bangladesh pattern poly statements (.q-stmts) and stem (.q-stem)');
click(byAct('nq')); await sleep(20);
setv('f_qtype', 'poly'); await sleep(20);
ok($('f_o0').value === 'i ও ii' && $('f_st0') && /নিচের কোনটি সঠিক/.test($('f_q').value), 'switching question pattern to poly auto-fills i/ii/iii statements & BD combination options');
setv('f_st0', 'প্রথম শর্ত'); setv('f_st1', 'দ্বিতীয় শর্ত'); setv('f_mk', '2'); setv('f_neg', '0.5');
click($('sv_q')); await sleep(60);
const svPolyCall = calls.filter(c => c.p.includes('/rpc/admin_save_question')).pop();
ok(svPolyCall && svPolyCall.body.p_qtype === 'poly' && svPolyCall.body.p_marks === 2 && svPolyCall.body.p_neg_mark === 0.5 && svPolyCall.body.p_stmts.length === 2, 'ep_v2 admin_save_question sends qtype, stmts, per-question marks & neg_mark');

const chkBoxes = [...d.querySelectorAll('.qchk')];
chkBoxes[0].checked = true; chkBoxes[0].dispatchEvent(new w.Event('change', { bubbles: true }));
chkBoxes[1].checked = true; chkBoxes[1].dispatchEvent(new w.Event('change', { bubbles: true }));
ok(!!d.querySelector('.bulk') && $('bulk_ex'), 'selecting questions opens ExamPulse bulk action bar');
setv('bulk_ex', 'x5');
click(byAct('bulk_add')); await sleep(60);
ok(calls.some(c => c.p.includes('/rpc/admin_bulk_copy_questions') && c.body.p_ids.length === 2 && c.body.p_target_exam === 'x5'), 'bulk add invokes admin_bulk_copy_questions with selected IDs and target exam');

// Portal Settings view
click(byAct('go_set')); await sleep(30);
ok($('st_name') && $('st_tab') && byAct('exp_json'), 'Portal Settings view renders portal form and JSON backup');
setv('st_tab', '5');
click(byAct('save_portal')); await sleep(60);
ok(calls.some(c => c.p.includes('/rpc/admin_save_mcq_portal') && c.body.p_portal.tab_limit === 5), 'save_portal invokes admin_save_mcq_portal with tab_limit');

// 8) Shafik Math Care theme alignment & Class-wise / Exam-wise organization + Results UX
ok(/--primary:\s*#df2232/i.test(html) && /Outfit/.test(html), 'IjazMCQ stylesheet matches Shafik Math Care crimson red (#df2232) and Outfit typography');
click(d.querySelector('#nav [data-t="exm"]')); await sleep(30);
ok(d.querySelectorAll('#ex_list_wrap .cls-group').length >= 2 && !!d.querySelector('[data-a="clsf"]'), 'Exams view groups cards by Class / Course and exposes Class filter tabs');
click(d.querySelector('#nav [data-t="res"]')); await sleep(60);
ok(!!d.querySelector('#sel_rex optgroup') && !!d.querySelector('[data-a="r_clsf"]') && !!d.querySelector('.ex-pill[data-a="r_pick"]'), 'Results view organizes selector with <optgroup>, Class filter strip, and clickable Exam pills');
click(byAct('r_pick', 'x3')); await sleep(60);
ok(!!d.querySelector('[data-a="rsf"]') && !!$('res_sort'), 'Results view provides flagged-student filter and result sorting controls');
click(byAct('rsf')); await sleep(20);
ok(d.querySelectorAll('#res_list_wrap .rr').length === 2 && d.querySelector('[data-a="rsf"]').classList.contains('on'), 'Flagged filter activates and retains warning/flagged submissions');
click(byAct('rsf')); await sleep(20);
setv('res_sort', 'time_asc'); await sleep(20);
ok(/সঠিক ৫/.test(d.querySelector('#res_list_wrap .rr').textContent), 'Sorting by fastest time puts lowest-seconds submission first');
click(d.querySelector('[data-a="r_stu"]')); await sleep(20);
ok(/শিক্ষার্থীর ফলাফল বিবরণ/.test(text()), 'Clicking student details opens full submission scorecard modal');
click(byAct('cm')); await sleep(20);
click(byAct('r_ov')); await sleep(20);
ok(d.querySelectorAll('#res_list_wrap .cls-group table').length >= 2, 'All-Exams Comparison mode renders Class-wise -> Exam-wise summary tables');

console.log(`\nadmin exams page: ${pass} passed, ${fail} failed`);
w.close(); process.exit(fail ? 1 : 0);
