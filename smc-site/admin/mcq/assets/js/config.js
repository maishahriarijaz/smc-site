/* Build tag & Supabase connection for MCQ Admin (CFG-01 + SEC-03 guards) */
window.SMC_BUILD = "sites_v38-ui-ux-polished";
window.SMC_CONFIG = { url: "https://smydddymqgurntcgnuds.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNteWRkZHltcWd1cm50Y2dudWRzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyMDMzMzIsImV4cCI6MjEwOTc3OTMzMn0.zyM17prJsMm4dgQpICJooTfFwX6ZQ7gooNqzspa2kKs" };
const SMC = window.SMC_CONFIG || {};
function isSupabaseConfigured(c) {
  return !!(c && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(String(c.url || "").trim()) && c.anonKey && !/YOUR-PROJECT-REF|YOUR_SUPABASE_ANON_KEY/i.test(String(c.url) + String(c.anonKey)));
}
(function () {
  if (isSupabaseConfigured(SMC)) return; /* configured: normal MCQ admin */
  window.stop();
  document.documentElement.innerHTML = '<head><meta charset="utf-8"><title>কনফিগারেশন নেই</title></head><body style="font-family:system-ui;padding:32px;max-width:520px;margin:auto"><h1>MCQ অ্যাডমিন কনফিগার করা হয়নি</h1><p>admin/mcq/assets/js/config.js ফাইলের <code>window.SMC_CONFIG</code>-এ আসল Supabase URL ও anonKey বসানো হয়নি।</p></body>';
  throw new Error("SMC MCQ admin: missing SMC_CONFIG (Supabase url/anonKey) — CFG-01");
})();
(function () {
  try {
    if (window.top !== window.self) window.top.location.replace(window.self.location.href);
  } catch (e) {
    document.documentElement.style.display = "none";
    throw new Error("SMC MCQ admin: framing blocked (SEC-03)");
  }
})();
