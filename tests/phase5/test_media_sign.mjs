// Behaviour test for supabase/functions/media-sign/index.ts: the REAL handler runs in Node with
// Deno + supabase-js replaced by small stubs (no network, no Supabase project needed).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
const src = fs.readFileSync(path.join(ROOT, 'supabase/functions/media-sign/index.ts'), 'utf8')
  .replace(/^import \{ createClient \} from [^\n]+\n/m, 'const createClient = globalThis.__createClient;\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ms-'));
let n = 0, pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };

async function load(env, db = {}) {
  const signed = [];
  globalThis.__createClient = (url, key, opts) => {
    const token = opts?.global?.headers?.Authorization;
    return {
      auth: { getUser: async () => ({ data: { user: token === 'Bearer good' ? { id: 'u1' } : null } }) },
      from: (tbl) => tbl === 'student_flags'
        ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.blocked ? { blocked: true } : null, error: null }) }) }) }
        : { select: () => ({ in: (_c, ids) => ({ eq: async () => ({
            data: (db.enrollments || []).filter(e => ids.includes(e.course_id)), error: null }) }) }) },
      storage: { from: () => ({ createSignedUrl: async (obj) => { signed.push(obj); return { data: { signedUrl: 'https://signed/' + obj } }; } }) },
    };
  };
  let handler;
  globalThis.Deno = { env: { get: k => env[k] }, serve: h => { handler = h; } };
  const f = path.join(tmp, `m${n++}.ts`); fs.writeFileSync(f, src);
  await import(pathToFileURL(f).href);
  return { call: (init = {}, body) => handler(new Request('https://fn.test/media-sign', {
    method: init.method || 'POST', headers: init.headers || {}, body: body === undefined ? undefined : JSON.stringify(body) })), signed };
}
const A = 'https://shafikmathcare.com', B = 'https://smc-admin.pages.dev';
const env = { ALLOWED_ORIGIN: `${A}, ${B}`, SUPABASE_URL: 'x', SUPABASE_ANON_KEY: 'y', SUPABASE_SERVICE_ROLE_KEY: 'z' };
const enrol = (course, status = 'published') => ({ course_id: course, courses: { status } });

let m = await load({});
let r = await m.call({ headers: { Origin: A } }, {});
ok(r.status === 500 && (await r.json()).error === 'misconfigured_origin', 'ALLOWED_ORIGIN unset -> fails closed (500)');

m = await load(env);
r = await m.call({ headers: { Origin: 'https://evil.example' } }, { paths: [] });
ok(r.status === 403 && !r.headers.get('Access-Control-Allow-Origin'), 'unknown origin -> 403 and no CORS allow header');
r = await m.call({ method: 'OPTIONS', headers: { Origin: A } });
ok(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === A && /POST/.test(r.headers.get('Access-Control-Allow-Methods')), 'preflight from allowed origin -> 200 + exact origin echoed');
r = await m.call({ method: 'OPTIONS', headers: { Origin: B } });
ok(r.headers.get('Access-Control-Allow-Origin') === B, 'second origin in the list is echoed alone (not the whole list)');
r = await m.call({ headers: { Origin: A } }, { paths: ['course-media/c1/a.mp4'] });
ok(r.status === 401 && r.headers.get('Access-Control-Allow-Origin') === A, 'no Authorization header -> 401 (CORS header still present so the browser can read it)');
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer bad' } }, { paths: ['course-media/c1/a.mp4'] });
ok(r.status === 401, 'invalid token -> 401');

m = await load(env, { enrollments: [enrol('c1')] });
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer good' } }, { paths: [
  'storage://course-media/c1/v.mp4', 'course-media/c2/secret.mp4', 'course-media/c1/../c2/x.mp4',
  'course-media/c1/%2e%2e/c2/x.mp4', 'course-media/c1//x.mp4', 'course-media/c1\\..\\c2\\x.mp4', 'other-bucket/c1/v.mp4'] });
let j = await r.json();
ok(r.status === 200 && Object.keys(j.links).join() === 'storage://course-media/c1/v.mp4', 'only the enrolled course path is signed; other course / traversal / bad paths are not');
ok(m.signed.join() === 'c1/v.mp4', 'the object that is signed is exactly "<course>/<file>" (the one that was authorised)');

m = await load(env, { enrollments: [enrol('c1', 'draft')] });
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer good' } }, { paths: ['course-media/c1/v.mp4'] });
ok(Object.keys((await r.json()).links).length === 0, 'enrolled in an unpublished course -> nothing signed');
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer good' } }, { paths: Array.from({ length: 101 }, (_, i) => `course-media/c1/${i}.mp4`) });
ok(r.status === 400, 'more than 100 paths -> 400');
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer good' } }, { paths: ['nonsense'] });
ok(r.status === 400, 'only invalid paths -> 400 bad_path');

m = await load(env, { enrollments: [enrol('c1')] });
r = await m.call({ headers: { Authorization: 'Bearer good' } }, { paths: ['course-media/c1/v.mp4'] });
ok(r.status === 200 && !r.headers.get('Access-Control-Allow-Origin'), 'request without Origin (server-to-server) still works, gets no CORS header');

r = await m.call({ method: 'GET', headers: { Origin: A, Authorization: 'Bearer good' } });
ok(r.status === 405 && (await r.json()).error === 'method', 'non-POST method -> 405');

m = await load(env, { enrollments: [enrol('c1')], blocked: true });
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer good' } }, { paths: ['course-media/c1/v.mp4'] });
ok(r.status === 403 && (await r.json()).error === 'account_blocked' && m.signed.length === 0, 'blocked student -> 403 account_blocked and nothing signed');

console.log(`\nmedia-sign: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
