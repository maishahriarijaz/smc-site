// Page-level checks that actually execute code: every inline script must parse, the shared
// config check and escape helper must behave, and the missing-config guards must hold (no demo mode).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm'; import { spawnSync } from 'node:child_process';
import { readPageAssets } from './_loader.mjs';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
const PAGES = { site: 'smc-site/index.html', admin: 'smc-site/admin/index.html', mcq: 'smc-site/mcq/index.html', amcq: 'smc-site/admin/mcq/index.html' };
const loaded = Object.fromEntries(Object.entries(PAGES).map(([k, p]) => [k, readPageAssets(path.join(ROOT, p))]));
const src = Object.fromEntries(Object.entries(loaded).map(([k, v]) => [k, v.combined]));
let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-'));

// 1) every inline and extracted <script> parses
for (const [k, v] of Object.entries(loaded)) {
  let n = 0, bad = [];
  for (const s of v.scripts) {
    const f = path.join(tmp, `${k}-${n++}.${s.isModule ? 'mjs' : 'js'}`); fs.writeFileSync(f, s.code);
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (r.status !== 0) bad.push(s.name + ': ' + (r.stderr.split('\n').slice(0, 4).join(' | ')));
  }
  ok(n > 0 && !bad.length, `${PAGES[k]}: ${n} scripts parse` + (bad.length ? ' — ' + bad[0] : ''));
}

// 2) isSupabaseConfigured: same text in every page that talks to Supabase, and correct answers.
// (mcq/index.html is now only a redirect with no config, so it is not in this list.)
const fnRe = /function isSupabaseConfigured\(c\) \{[\s\S]*?\n\}/;
const cfgPages = ['site', 'admin', 'amcq'];
const fns = cfgPages.map(k => (src[k].match(fnRe) || [''])[0]);
ok(fns.every(f => f && f === fns[0]), 'isSupabaseConfigured() is identical in the 3 pages that use Supabase (site, admin, admin/mcq)');
ok(!/isSupabaseConfigured|SMC_CONFIG\s*=/.test(src.mcq), 'mcq/index.html (redirect) has no Supabase config of its own');
const isCfg = vm.runInNewContext(fns[0] + '; isSupabaseConfigured');
const good = { url: 'https://abcdefghij.supabase.co', anonKey: 'eyJ.real.key' };
ok(isCfg(good) === true, 'real https supabase URL + key -> configured');
ok(!isCfg({ url: 'http://abcdefghij.supabase.co', anonKey: 'k' }), 'http:// URL -> not configured');
ok(!isCfg({ url: 'https://abcdefghij.supabase.co/rest/v1', anonKey: 'k' }), 'URL with a path -> not configured');
ok(!isCfg({ url: 'https://evil.example.com', anonKey: 'k' }), 'non-supabase host -> not configured');
ok(!isCfg({ url: 'https://YOUR-PROJECT-REF.supabase.co', anonKey: 'k' }), 'placeholder project ref -> not configured');
ok(!isCfg({ url: good.url, anonKey: 'YOUR_SUPABASE_ANON_KEY' }) && !isCfg({ url: good.url, anonKey: '' }) && !isCfg({}) && !isCfg(null), 'placeholder / empty key, empty or null config -> not configured');

// 3) smcEsc (main site) neutralises markup
const esc = vm.runInNewContext((src.site.match(/window\.smcEsc = function[^\n]+/) || [''])[0] + '; window.smcEsc', { window: {} });
ok(typeof esc === 'function', 'main site defines smcEsc()');
const evil = `"><img src=x onerror=alert(1)>'&`;
const E = typeof esc === 'function' ? esc : () => evil;
const out = E(evil);
ok(!/[<>"']/.test(out) && out.includes('&amp;') && E(null) === '' && E(5) === '5', 'smcEsc removes < > " \' and handles null/number');

// 4) missing-config guard: public site, admin and admin MCQ all REFUSE to run unconfigured, on every host.
// v36: there is no demo mode, no ?demo=1 bypass and no dev-host exception any more.
const GUARDS = { 'public site': src.site, 'admin': src.admin, 'admin MCQ': src.amcq };
function guardOf(text) { return text.match(/\(function \(\) \{\n  if \(isSupabaseConfigured\(SMC\)\) return;[\s\S]*?\n\}\)\(\);/); }
function runGuard(g, { configured, host = 'admin.shafikmathcare.com', search = '', hash = '', protocol = 'https:' }) {
  let stopped = false, threw = false;
  const ctx = { isSupabaseConfigured: () => configured, SMC: {}, location: { hostname: host, search, hash, protocol }, window: { stop() { stopped = true; } },
    document: { documentElement: { set innerHTML(v) {} } } };
  try { vm.runInNewContext(g[0], ctx); } catch (e) { threw = /missing SMC_CONFIG/.test(e.message); }
  return { stopped, threw };
}
for (const [name, text] of Object.entries(GUARDS)) {
  const g = guardOf(text);
  ok(!!g, `${name}: has the missing-config guard`);
  if (!g) continue;
  let r = runGuard(g, { configured: false }); ok(r.stopped && r.threw, `${name}: unconfigured on a live host -> page is stopped`);
  r = runGuard(g, { configured: false, search: '?demo=1' }); ok(r.stopped && r.threw, `${name}: ?demo=1 does not bypass the guard`);
  r = runGuard(g, { configured: false, hash: '#demo=1' }); ok(r.stopped && r.threw, `${name}: #demo=1 does not bypass the guard`);
  for (const h of ['localhost', '127.0.0.1', 'smc.test', 'my-mac.local']) { r = runGuard(g, { configured: false, host: h }); ok(r.stopped && r.threw, `${name}: unconfigured on ${h} -> still stopped (no dev/demo mode)`); }
  r = runGuard(g, { configured: false, host: '', protocol: 'file:' }); ok(r.stopped && r.threw, `${name}: unconfigured on file:// -> still stopped`);
  r = runGuard(g, { configured: true }); ok(!r.stopped && !r.threw, `${name}: configured -> runs normally`);
}

// 5) no demo mode and no sample / placeholder data anywhere in the shipped pages
const BANNED = [[/\bIS_DEMO\b/, 'IS_DEMO flag'], [/SMC_DEMO/, 'SMC_DEMO_* sample data'], [/demo123/, 'demo password'], [/demoAcc|pfDemo|demoOrder|demoCfg|demoSubmit|mockBackend/, 'demo functions'],
  [/017XXXXXXXXX|8801700000000|01700000000/, 'placeholder phone number'], [/example\.com/, 'example.com sample link'], [/\bMATH10\b/, 'hardcoded sample coupon'],
  [/smc\.demo\.gw|smc\.demoorders|smc_admin_mode.{0,20}demo/, 'demo browser storage'], [/ডেমো/, 'demo wording (Bengali)'], [/getInitialState\(\)\s*\{\s*return \{\s*site:/, 'built-in admin seed'],
  [/dQw4w9WgXcQ/, 'placeholder YouTube video'], [/\bvar MK\s*=/, 'dead admin MK preview store'], [/Algebra Master|Geometry Master/, 'hardcoded sample subjects']];
for (const [k, h] of Object.entries(src)) {
  const hits = BANNED.filter(([re]) => re.test(h.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''))).map(([, n]) => n);
  ok(!hits.length, `${PAGES[k]}: no demo mode / sample data` + (hits.length ? ' — found: ' + hits.join(', ') : ''));
}

console.log(`\npages: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
