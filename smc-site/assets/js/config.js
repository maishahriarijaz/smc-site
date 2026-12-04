/* ===== Build tag & Supabase connection =====
   Paste from Supabase > Project Settings > API:
     url     = Project URL, e.g. "https://abcdxyz.supabase.co"
     anonKey = the anon / publishable key (public by design; never paste a service_role key here)
   This site has NO built-in demo and NO sample data: every section is filled from the server, and a section
   the server has nothing for stays empty. With the config missing the page refuses to run (CFG-01). */
window.SMC_BUILD = "sites_v38-ui-ux-polished";
window.SMC_CONFIG = { url: "https://smydddymqgurntcgnuds.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNteWRkZHltcWd1cm50Y2dudWRzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyMDMzMzIsImV4cCI6MjEwOTc3OTMzMn0.zyM17prJsMm4dgQpICJooTfFwX6ZQ7gooNqzspa2kKs" };
const SMC = window.SMC_CONFIG || {};
function isSupabaseConfigured(c) {
  return !!(c && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(String(c.url || "").trim()) && c.anonKey && !/YOUR-PROJECT-REF|YOUR_SUPABASE_ANON_KEY/i.test(String(c.url) + String(c.anonKey)));
}
window.smcEsc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
(function () {
  if (isSupabaseConfigured(SMC)) return; /* configured: normal site */
  window.stop();
  document.documentElement.innerHTML = `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>কনফিগারেশন দরকার — Shafik Math Care</title><style>body{font-family:system-ui,'Segoe UI',sans-serif;background:#faf7f6;color:#1c1917;display:grid;place-items:center;min-height:100vh;margin:0;padding:1.5rem;text-align:center}div{max-width:34rem}h1{font-size:1.35rem;margin:0 0 .75rem}p{line-height:1.8;color:#57534e;margin:0 0 .6rem}code{background:#f1eceb;padding:.15rem .4rem;border-radius:.35rem}</style></head><body><div><h1>সাইট কনফিগার করা হয়নি</h1><p>assets/js/config.js ফাইলের <code>window.SMC_CONFIG</code> এ Supabase <b>Project URL</b> ও <b>anon key</b> বসানো হয়নি। সব তথ্য সার্ভার থেকে আসে।</p></div></body>`;
  throw new Error("SMC: missing SMC_CONFIG (Supabase url/anonKey) — CFG-01");
})();
