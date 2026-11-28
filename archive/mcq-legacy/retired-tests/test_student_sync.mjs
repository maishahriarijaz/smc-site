// RETIRED in v35 Part 6: this tested the old live student page (smc-site/mcq/index.html), which is now a redirect.
// Its autosave behaviour is covered by tests/phase5/test_exam_screen.mjs on the real dashboard exam screen.
// Behaviour test for the student exam page auto-save (setSaveState + syncDraftToServer),
// taken straight out of mcq/index.html and run with a fake server (rpc) and fake timers.
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
const html = fs.readFileSync(path.join(ROOT, 'smc-site/mcq/index.html'), 'utf8');
const a = html.indexOf('function setSaveState'); const s0 = html.indexOf('function syncDraftToServer');
let i = html.indexOf('{', s0), d = 0, e = i;
for (; e < html.length; e++) { if (html[e] === '{') d++; else if (html[e] === '}' && --d === 0) break; }
const code = html.slice(a, e + 1);
let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const SAVED = 'সেভ হয়েছে ✓';

function run(responses, { answersVersion = 5 } = {}) {
  const calls = [], states = [], timers = [];
  const el = { textContent: '', style: {} };
  const ctx = { S: { running: true, attempt: 'att1', answers: { q1: 2 }, draftVersion: answersVersion, saving: false, pendingSave: false },
    $: () => el, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    rpc: (name, args) => { calls.push({ name, args: JSON.parse(JSON.stringify(args)) }); const r = responses[Math.min(calls.length - 1, responses.length - 1)];
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r); } };
  vm.createContext(ctx); vm.runInContext(code, ctx);
  const origSet = ctx.setSaveState; ctx.setSaveState = (t, c) => { states.push({ t, c }); return origSet(t, c); };
  const settle = async () => { for (let k = 0; k < 50; k++) await new Promise(r => setImmediate(r)); };
  return { ctx, calls, states, timers, el, settle };
}

let t = run([{ ok: true, draft_version: 5 }]);
t.ctx.syncDraftToServer(1); await t.settle();
ok(t.calls.length === 1 && t.calls[0].name === 'save_exam_progress' && t.calls[0].args.p_version === 5 && t.calls[0].args.p_answers.q1 === 2, 'normal save sends attempt, answers and current version');
ok(t.el.textContent === SAVED && t.states.at(-1).c === 'ok', 'normal save shows "saved"');

t = run([{ ok: false, code: 'stale_draft', draft_version: 9 }, { ok: true, draft_version: 10 }]);
t.ctx.syncDraftToServer(1); await t.settle();
ok(t.calls.length === 2 && t.calls[1].args.p_version === 10, 'stale draft -> resent once with a version above the server\'s (9 -> 10)');
ok(t.states.filter(x => x.t === SAVED).length === 1 && t.states.at(-1).t === SAVED, '"saved" is shown only after the resend really succeeds');

t = run([{ ok: false, code: 'stale_draft', draft_version: 9 }]);
t.ctx.syncDraftToServer(1); await t.settle();
ok(t.calls.length <= 3, 'stale draft forever -> gives up after at most 3 calls (got ' + t.calls.length + ')');
ok(!t.states.some(x => x.t === SAVED) && t.states.at(-1).c === 'err', 'stale draft forever -> never claims "saved", ends in an error state');

t = run([{ ok: false, code: 'ended' }]);
t.ctx.syncDraftToServer(1); await t.settle();
ok(t.calls.length === 1 && t.timers.length === 0 && t.states.at(-1).c === 'err', 'exam ended -> no retry, error state shown');

t = run([new Error('network')]);
t.ctx.syncDraftToServer(1); await t.settle();
ok(t.calls.length === 1 && t.timers.length === 1 && t.timers[0].ms === 2000, 'network error -> retry scheduled in 2 s');
t.timers.shift().f(); await t.settle();
ok(t.calls.length === 2 && t.timers[0].ms === 4000, 'second failure -> next retry in 4 s (backoff)');
t.timers.shift().f(); await t.settle();
ok(t.calls.length === 3 && t.timers.length === 0 && /অফলাইন/.test(t.el.textContent), 'third failure -> stops and says it is kept offline');

t = run([{ ok: true }]);
t.ctx.S.saving = true; t.ctx.syncDraftToServer(1);
ok(t.calls.length === 0 && t.ctx.S.pendingSave === true, 'a save already in flight -> the new one is queued, not sent in parallel');

console.log(`\nstudent sync: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
