// Behaviour test for supabase/functions/imgbb-upload/index.ts: runs the REAL handler in Node
// with Deno, supabase-js, and upstream ImgBB fetch stubbed (no network required).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
const src = fs.readFileSync(path.join(ROOT, 'supabase/functions/imgbb-upload/index.ts'), 'utf8')
  .replace(/^import \{ createClient \} from [^\n]+\n/m, 'const createClient = globalThis.__createClient;\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-'));
let n = 0, pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };

const origFetch = globalThis.fetch;
async function load(env, opts = {}) {
  const upstreamCalls = [];
  globalThis.fetch = async (url, init) => {
    upstreamCalls.push({ url: String(url), method: init?.method, hasSignal: !!init?.signal });
    return new Response(JSON.stringify({ success: true, data: { url: 'https://i.ibb.co/test/img.png' } }), { status: 200 });
  };
  globalThis.__createClient = (_url, _key, o) => {
    const token = o?.global?.headers?.Authorization;
    return {
      auth: { getUser: async () => ({ data: { user: token === 'Bearer admin' || token === 'Bearer student' ? { id: 'u1' } : null } }) },
      rpc: async (fn) => {
        if (fn !== 'admin_whoami') return { data: null, error: { message: 'bad rpc' } };
        return token === 'Bearer admin' && opts.isAdmin !== false
          ? { data: { ok: true, role: 'admin' }, error: null }
          : { data: { ok: false, role: 'student' }, error: null };
      },
    };
  };
  let handler;
  globalThis.Deno = { env: { get: k => env[k] }, serve: h => { handler = h; } };
  const f = path.join(tmp, `u${n++}.ts`); fs.writeFileSync(f, src);
  await import(pathToFileURL(f).href);
  return {
    call: (init = {}) => handler(new Request('https://fn.test/imgbb-upload', {
      method: init.method || 'POST', headers: init.headers || {}, body: init.body,
    })),
    upstreamCalls,
  };
}

const A = 'https://smc-admin.pages.dev';
const env = { ALLOWED_ORIGIN: A, IMGBB_API_KEY: 'secret-key-123', SUPABASE_URL: 'x', SUPABASE_ANON_KEY: 'y' };

let m = await load({});
let r = await m.call({ headers: { Origin: A } });
ok(r.status === 500 && (await r.json()).error === 'misconfigured_origin', 'ALLOWED_ORIGIN unset -> 500 fail closed');

m = await load({ ALLOWED_ORIGIN: A, SUPABASE_URL: 'x', SUPABASE_ANON_KEY: 'y' });
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer admin' } });
ok(r.status === 500 && (await r.json()).error === 'misconfigured_key', 'IMGBB_API_KEY unset -> 500 fail closed');

m = await load(env);
r = await m.call({ headers: { Origin: 'https://evil.example' } });
ok(r.status === 403 && !r.headers.get('Access-Control-Allow-Origin'), 'unknown origin -> 403, no CORS allow');

r = await m.call({ method: 'OPTIONS', headers: { Origin: A } });
ok(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === A, 'preflight from allowed origin -> 200');

r = await m.call({ method: 'GET', headers: { Origin: A, Authorization: 'Bearer admin' } });
ok(r.status === 405 && (await r.json()).error === 'method', 'GET -> 405 method not allowed');

r = await m.call({ headers: { Origin: A } });
ok(r.status === 401 && (await r.json()).error === 'no_session', 'missing Authorization -> 401');

r = await m.call({ headers: { Origin: A, Authorization: 'Bearer student' } });
ok(r.status === 403 && (await r.json()).error === 'not_admin', 'non-admin user -> 403 not_admin');

let fd = new FormData();
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer admin' }, body: fd });
ok(r.status === 400 && (await r.json()).error === 'no_image', 'empty FormData -> 400 no_image');

fd = new FormData();
fd.append('image', new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'x.html');
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer admin' }, body: fd });
ok(r.status === 400 && (await r.json()).error === 'bad_type', 'non-image MIME type (text/html) -> 400 bad_type');

fd = new FormData();
fd.append('image', 'a'.repeat(12 * 1024 * 1024));
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer admin' }, body: fd });
ok(r.status === 413 && (await r.json()).error === 'too_large', 'oversized base64 string -> 413 too_large');

fd = new FormData();
fd.append('image', new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), 'logo.png');
r = await m.call({ headers: { Origin: A, Authorization: 'Bearer admin' }, body: fd });
const j = await r.json();
ok(r.status === 200 && j.success === true && j.data.url === 'https://i.ibb.co/test/img.png', 'valid admin PNG upload -> 200 proxied response');
ok(m.upstreamCalls.length === 1 && m.upstreamCalls[0].url.includes('secret-key-123') && m.upstreamCalls[0].hasSignal, 'upstream call uses server-side key + timeout signal');

globalThis.fetch = origFetch;
console.log(`\nimgbb-upload: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
