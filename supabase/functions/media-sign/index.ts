// 
// Shafik Math Care - Edge Function "media-sign" (, patched in v33.1)
// Exchanges curriculum media paths for 60-minute signed URLs.
//
// Deploy once (Supabase CLI, from the project root):
// supabase secrets set ALLOWED_ORIGIN="https://shafikmathcare.com,https://smc-admin.pages.dev"
// supabase functions deploy media-sign
//
// The student page sends "storage://course-media/<course_id>/<file>" (the form stored in the
// database). The plain "course-media/<course_id>/<file>" form is accepted too.
// Bucket path convention: course-media/<course_id>/<file>
// Access rule: the caller must be enrolled in <course_id> (courses must be published).
// 
// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const BUCKET = "course-media";
const TTL = 3600; // seconds — signed links stay valid for 60 minutes
const MAX_PATHS = 100;

const RAW_ORIGINS = (Deno.env.get("ALLOWED_ORIGIN") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function corsHeaders(req: Request): Record<string, string> {
  const reqOrigin = req.headers.get("Origin") || "";
  const allowed = RAW_ORIGINS.includes(reqOrigin) ? reqOrigin : "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  if (allowed) headers["Access-Control-Allow-Origin"] = allowed;
  return headers;
}

// Returns { course, object } for a valid path, otherwise null.
// "storage://course-media/<course>/<file...>" or "course-media/<course>/<file...>"
// object = "<course>/<file...>" - exactly what is signed AND what the enrollment check used.
function parsePath(raw) {
  let p = String(raw ?? "");
  if (p.startsWith("storage://")) p = p.slice("storage://".length);
  if (!p.startsWith(BUCKET + "/")) return null;
  const object = p.slice(BUCKET.length + 1);
  if (!object || object.length > 500) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(object)) return null; // control chars, backslash
  if (/%(2e|2f|5c|00)/i.test(object)) return null; // encoded "." "/" "\" NUL
  const parts = object.split("/");
  if (parts.length < 2) return null; // needs <course>/<file>
  for (const seg of parts) {
    if (seg === "" || seg === "." || seg === "..") return null; // no "..", "//", trailing "/"
  }
  return { course: parts[0], object };
}

Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (!RAW_ORIGINS.length) {
    return new Response(JSON.stringify({ error: "misconfigured_origin" }), { status: 500, headers });
  }
  const reqOrigin = req.headers.get("Origin") || "";
  if (reqOrigin && !RAW_ORIGINS.includes(reqOrigin)) {
    return new Response(JSON.stringify({ error: "origin_not_allowed" }), { status: 403, headers });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers });

  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });

  if (req.method !== "POST") return json({ error: "method" }, 405);

  try {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "no_session" }, 401);

 // service client: reads enrollments + signs URLs (server-side only)
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
 // user client: validates the caller's session with the given token
    const user = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: auth } } },
    );
    const { data: s } = await user.auth.getUser();
    const uid = s?.user?.id;
    if (!uid) return json({ error: "no_session" }, 401);

 // blocked students must not receive signed private course media
    const { data: flag, error: fErr } = await admin
      .from("student_flags")
      .select("blocked")
      .eq("user_id", uid)
      .maybeSingle();
    if (fErr) return json({ error: "db" }, 500);
    if (flag?.blocked) return json({ error: "account_blocked" }, 403);

    const body = await req.json().catch(() => ({}));
    const paths = Array.isArray(body?.paths) ? body.paths : [];
    if (!paths.length) return json({ links: {} });
    if (paths.length > MAX_PATHS) return json({ error: "too_many" }, 400);

 // parse every path once; the same result is used for the check and for signing
    const parsed = [];
    const courseIds = new Set();
    for (const p of paths) {
      const r = parsePath(p);
      if (r) {
        parsed.push({ key: String(p), ...r });
        courseIds.add(r.course);
      }
    }
    if (!courseIds.size) return json({ error: "bad_path" }, 400);

 // which of those courses does the caller actually own?
    const { data: enrolled, error } = await admin
      .from("enrollments")
      .select("course_id, courses!inner(status)")
      .in("course_id", [...courseIds])
      .eq("user_id", uid);
    if (error) return json({ error: "db" }, 500);
    const ok = new Set(
      (enrolled ?? [])
        .filter((e) => e.courses?.status === "published")
        .map((e) => e.course_id),
    );

 // sign only the paths the caller is entitled to; the object signed is "<course>/<file>"
    const links = {};
    for (const r of parsed) {
      if (!ok.has(r.course)) continue;
      const { data } = await admin.storage.from(BUCKET).createSignedUrl(r.object, TTL);
      if (data?.signedUrl) links[r.key] = data.signedUrl; // keyed by the path the client sent
    }
    return json({ links, ttl: TTL });
  } catch (_e) {
    return json({ error: "failed" }, 500);
  }
});
