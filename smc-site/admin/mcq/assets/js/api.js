// MCQ Admin Supabase API client & shared state (ES Module)
/* Supabase Auth & Server API Layer (reuses smc_admin_sess from main Admin Panel) */
let SESS_KEY = "smc_admin_sess";
let CFG = window.SMC_CONFIG || {};
let BASE = String(CFG.url || "").replace(/\/+$/, "");
let KEY = CFG.anonKey || "";
let SS = null;

function loadSess() {
  try {
    let r = sessionStorage.getItem(SESS_KEY);
    SS = r ? JSON.parse(r) : null;
  } catch (e) { SS = null; }
}
function saveSess() {
  try {
    if (SS) sessionStorage.setItem(SESS_KEY, JSON.stringify(SS));
    else sessionStorage.removeItem(SESS_KEY);
  } catch (e) {}
}
function rawReq(m, path, body, t, pref) {
  let h = { apikey: KEY, "Content-Type": "application/json" };
  if (t) h.Authorization = "Bearer " + t;
  else if (/^eyJ/.test(KEY)) h.Authorization = "Bearer " + KEY;
  if (pref) h.Prefer = pref;
  return fetch(BASE + path, {
    method: m,
    headers: h,
    body: body == null ? undefined : JSON.stringify(body)
  }).then(function(r) {
    return r.text().then(function(txt) {
      let d = null;
      try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = null; }
      if (!r.ok) {
        let err = new Error((d && (d.message || d.msg || d.error_description)) || ("HTTP " + r.status));
        err.status = r.status;
        throw err;
      }
      return d;
    });
  });
}
function getTok() {
  loadSess();
  if (!SS || !SS.t) return Promise.reject(new Error("no_session"));
  if ((SS.exp || 0) - Date.now() > 60000) return Promise.resolve(SS.t);
  if (!SS.r) return Promise.resolve(SS.t);
  return rawReq("POST", "/auth/v1/token?grant_type=refresh_token", { refresh_token: SS.r }).then(function(d) {
    SS.t = d.access_token;
    SS.r = d.refresh_token;
    SS.exp = Date.now() + (d.expires_in || 3600) * 1000;
    saveSess();
    return SS.t;
  }).catch(function(e) {
    SS = null;
    saveSess();
    location.replace("../");
    throw e;
  });
}
function api(m, path, body, pref) {
  return getTok().then(function(t) { return rawReq(m, path, body, t, pref); });
}
function rpc(fn, args) {
  return api("POST", "/rest/v1/rpc/" + fn, args || {});
}
function trErr(e) {
  let m = String((e && e.message) || e || "");
  if (/Could not find the table.*mcq_classes|step38/i.test(m)) return "আগে Supabase-এ sql/step38_mcq_v2.sql চালান";
  if (/Could not find the function.*admin_exam_list|column.*audience|step47/i.test(m)) return "আগে Supabase-এ sql/step47_v35_scheduled_exams.sql চালান";
  if (/step56|Could not find the function.*admin_(?:duplicate_exam|bulk_|preview_exam|save_mcq_portal)|qtype_mode|stmts/i.test(m)) {
    return "এই ফিচারটি ব্যবহার করতে Supabase-এ sql/step56_exampulse_upgrade.sql চালান";
  }
  if (/Cannot publish: set the start time and end time/i.test(m)) return "পাবলিশ করতে আগে শুরু ও শেষের সময় ঠিক করুন";
  if (/Cannot publish: the end time must leave room/i.test(m)) return "শেষের সময় অবশ্যই শুরুর সময় + পরীক্ষার সময়কালের পরে হতে হবে";
  if (/Cannot publish: the end time is already in the past/i.test(m)) return "শেষের সময় পেরিয়ে গেছে — নতুন সময় দিন";
  if (/Course exam needs a course/i.test(m)) return "কোর্সভিত্তিক পরীক্ষার জন্য একটি কোর্স বেছে নিন";
  if (/Cannot change the start time or duration/i.test(m)) return "শিক্ষার্থীরা পরীক্ষা শুরু করে ফেলেছে — শুরুর সময় ও সময়কাল বদলানো যাবে না (শেষের সময় বাড়ানো যাবে)";
  if (/Cannot delete: this exam already has submitted results/i.test(m)) return "এই পরীক্ষায় শিক্ষার্থীর ফলাফল আছে, তাই মুছে ফেলা যাবে না — আনপাবলিশ করুন";
  if (/Cannot delete: one or more questions belong/i.test(m)) return "নির্বাচিত প্রশ্নের পরীক্ষায় শিক্ষার্থীর ফলাফল আছে — তাই বাল্ক ডিলিট করা যাবে না";
  if (/Cannot publish: the exam has no questions/i.test(m)) return "প্রশ্ন ছাড়া পরীক্ষা পাবলিশ করা যাবে না";
  if (/Cannot publish:.*no correct answer/i.test(m)) return "সব প্রশ্নের সঠিক উত্তর সেট না করে পাবলিশ করা যাবে না";
  if (/stem text is required/i.test(m)) return "উদ্দীপকভিত্তিক প্রশ্নের জন্য উদ্দীপক অনুচ্ছেদ লিখুন";
  if (/বহুপদী প্রশ্নে বিবৃতি আবশ্যক/i.test(m)) return "বহুপদী সমাপ্তিসূচক প্রশ্নে বিবৃতি দিন";
  if (/mcq_attempts_exam_id_fkey|violates foreign key/i.test(m)) return "এই পরীক্ষায় শিক্ষার্থীর ফলাফল আছে, তাই মুছে ফেলা যাবে না";
  if (/duplicate key/i.test(m)) return "এই নামটি আগেই আছে";
  if (/mcq_exams_v2_chk|mcq_exams_qtype_mode_chk|mcq_questions_ep_chk/i.test(m)) return "পরীক্ষার সময় বা সেটিংস সঠিক নয় (শেষের সময় শুরুর পরে হতে হবে)";
  if (/not allowed|42501/i.test(m)) return "অ্যাডমিন অনুমতি নেই";
  return m;
}

/* State (in-memory only, synced with Supabase; zero localStorage) */
let STATE = {
  ready: false,
  epV2: false,
  err: "",
  admin: null,
  portal: {
    name: "IjazMCQ — Shafik Math Care",
    notice: "সব বোর্ড ও ভর্তি পরীক্ষার বহুনির্বাচনি (ক, খ, গ, ঘ) প্রশ্নের সমাধান পরীক্ষা শেষে দেখা যাবে।",
    tab_limit: 3,
    instant_result: false,
    require_roll: false
  },
  classes: [],
  subjects: [],
  exams: [],
  courses: [],
  skew: 0,
  audFilter: "*",
  exClassFilter: "*",
  statusFilter: "all",
  examSearch: "",
  qbType: "all",
  selQ: [],
  questionsByExam: {},
  allQuestions: null,
  resultsByExam: {},
  statsByExam: {},
  resLoading: {},
  resErr: {},
  clsOpen: false,
  students: [],
  activeExamId: "",
  qSearch: "",
  resExamId: "",
  resClassFilter: "*",
  resStuClass: "*",
  resStuFlag: "all",
  resSort: "score_desc",
  resGroupStu: false,
  resOverview: false,
  resTab: "res",
  importRows: [],
  importBad: []
};

export function getSess() {
  return SS;
}

export function clearSess() {
  SS = null;
  saveSess();
}

export { SESS_KEY, loadSess, saveSess, rawReq, getTok, api, rpc, trErr, STATE };
