// 
// Shafik Math Care - Edge Function "imgbb-upload"
// Uploads admin images to ImgBB WITHOUT the ImgBB API key ever reaching a browser.
//
// Deploy once (Supabase CLI, from the project root):
// supabase secrets set IMGBB_API_KEY="<your ImgBB key>"
// supabase secrets set ALLOWED_ORIGIN="https://shafikmathcare.com,https://smc-admin.pages.dev"
// supabase functions deploy imgbb-upload
// Then set uploadProxy: true in window.SMC_CONFIG of smc-site/admin/index.html and re-deploy the admin.
// After that, rotate the old ImgBB key (it was typed into browsers before) and delete it from any
// browser that stored it. The admin page removes its own stored copy as soon as uploadProxy is true.
//
// Who may call it: only a signed-in admin. The caller's JWT is validated and public.admin_whoami
// (security definer, sql/step30) must answer ok:true - the same rule the admin panel itself uses.
// 
// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per image

const RAW_ORIGINS = (Deno.env.get("ALLOWED_ORIGIN") || "")
  .split(",").map((s) => s.trim()).filter(Boolean);

function corsHeaders(req: Request): Record<string, string> {
  const reqOrigin = req.headers.get("Origin") || "";
  const allowed = RAW_ORIGINS.includes(reqOrigin) ? reqOrigin : "";
  const h: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  if (allowed) h["Access-Control-Allow-Origin"] = allowed;
  return h;
}

Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });

  if (!RAW_ORIGINS.length) return json({ error: "misconfigured_origin" }, 500);
  const reqOrigin = req.headers.get("Origin") || "";
  if (reqOrigin && !RAW_ORIGINS.includes(reqOrigin)) return json({ error: "origin_not_allowed" }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  try {
    const key = Deno.env.get("IMGBB_API_KEY");
    if (!key) return json({ error: "misconfigured_key" }, 500);

    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "no_session" }, 401);

    const user = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: auth } } },
    );
    const { data: s } = await user.auth.getUser();
    if (!s?.user?.id) return json({ error: "no_session" }, 401);

 // same server-side rule as the admin unlock: profiles.role = 'admin'
    const { data: who, error: werr } = await user.rpc("admin_whoami");
    if (werr || !who || who.ok !== true) return json({ error: "not_admin" }, 403);

    const len = Number(req.headers.get("content-length") || 0);
    if (len > MAX_BYTES + 64 * 1024) return json({ error: "too_large" }, 413);

    const incoming = await req.formData();
    const img = incoming.get("image");
    if (!img) return json({ error: "no_image" }, 400);
    if (typeof img !== "string") {
      if (img.size > MAX_BYTES) return json({ error: "too_large" }, 413);
      if (img.type && !/^image\/(png|jpe?g|webp|gif|avif)$/i.test(img.type)) {
        return json({ error: "bad_type" }, 400);
      }
    } else if (img.length > MAX_BYTES * 1.4) {
      return json({ error: "too_large" }, 413);
    }

    const out = new FormData();
    out.append("image", img);
    const r = await fetch("https://api.imgbb.com/1/upload?key=" + encodeURIComponent(key), {
      method: "POST",
      body: out,
      signal: AbortSignal.timeout(20000),
    });
    const text = await r.text();
    return new Response(text, { status: r.status, headers });
  } catch (_e) {
    return json({ error: "failed" }, 500);
  }
});
