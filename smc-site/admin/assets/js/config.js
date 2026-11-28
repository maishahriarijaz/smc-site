/* ===== Supabase connection — moved to <head> for the CFG-01 guard =====
       Paste from Supabase > Project Settings > API:
         url     = Project URL, e.g. "https://abcdxyz.supabase.co"
         anonKey = the anon / publishable key (never paste a service_role key here)
       There is no demo mode: the panel needs this config and shows only what the server holds. With it missing
       the panel refuses to run (CFG-01). */
    window.SMC_CONFIG = {
      url: "https://smydddymqgurntcgnuds.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNteWRkZHltcWd1cm50Y2dudWRzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyMDMzMzIsImV4cCI6MjEwOTc3OTMzMn0.zyM17prJsMm4dgQpICJooTfFwX6ZQ7gooNqzspa2kKs",
      /* uploadProxy: false = the admin types the ImgBB key into this browser (old way).
         true  = images go through the "imgbb-upload" edge function; the ImgBB key lives only on the server.
         Deploy supabase/functions/imgbb-upload first, then set true. */
      uploadProxy: false
    };
var SMC = window.SMC_CONFIG || {};
function isSupabaseConfigured(c) {
  return !!(c && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(String(c.url || "").trim()) && c.anonKey && !/YOUR-PROJECT-REF|YOUR_SUPABASE_ANON_KEY/i.test(String(c.url) + String(c.anonKey)));
}
(function () {
  if (isSupabaseConfigured(SMC)) return; /* configured: normal admin panel */
  window.stop();
  document.documentElement.innerHTML = `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>কনফিগারেশন দরকার — Admin</title><style>body{font-family:system-ui,'Segoe UI',sans-serif;background:#f5f5f8;color:#18181b;display:grid;place-items:center;min-height:100vh;margin:0;padding:1.5rem;text-align:center}div{max-width:34rem}h1{font-size:1.35rem;margin:0 0 .75rem}p{line-height:1.8;color:#52525b;margin:0 0 .6rem}code{background:#e9e9ef;padding:.15rem .4rem;border-radius:.35rem}</style></head><body><div><h1>অ্যাডমিন প্যানেল কনফিগার করা হয়নি</h1><p>admin/index.html ফাইলের <code>window.SMC_CONFIG</code> এ Supabase <b>Project URL</b> ও <b>anon key</b> বসানো হয়নি। প্যানেল শুধু সার্ভারের তথ্য দেখায়।</p></div></body>`;
  throw new Error("SMC admin: missing SMC_CONFIG (Supabase url/anonKey) — CFG-01");
})();
    /* SEC-03: clickjacking guard — the panel has one-click money actions, so it must never run
       inside someone else's iframe. (A header CSP "frame-ancestors 'none'" is even better; see README.) */
    (function () {
      try {
        if (window.top !== window.self) window.top.location.replace(window.self.location.href);
      } catch (e) {
        document.documentElement.style.display = "none";
        try { window.stop(); } catch (e2) { }
        throw new Error("SMC admin: framing blocked (SEC-03)");
      }
    })();
