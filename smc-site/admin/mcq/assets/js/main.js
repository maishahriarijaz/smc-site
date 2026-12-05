// IjazMCQ x Shafik Math Care — MCQ Admin Application (ES Module, Real Supabase Backend)
import {
  $, LET, ROM, POLY_DEF_OPTS, QTYPE_LBL, QTYPE_SHORT, bn, esc, setSafeHtml, ic,
  paintThemeIco, toggleTheme, toast, setOnModalClose, modal, modalErr, clearModalErr,
  withBusy, closeM, head, renderSkeleton, installMcqUx
} from "./ui.js";
import {
  csvCell, dlSave, mqParseCsv, mqReadXlsx, mqRowsToQuestions,
  mqResultRows, mqStatRows, mqSafeName
} from "./xlsx-parser.js";
import {
  loadSess, getSess, clearSess, rawReq, api, rpc, trErr, STATE
} from "./api.js";

setSafeHtml($("nav_set"), ic("settings") + "<span>পোর্টাল সেটিংস</span>");
setSafeHtml($("ex"), ic("ext") + "<span>মূল অ্যাডমিন</span>");
setSafeHtml($("out"), ic("out") + "<span>লগ আউট</span>");
installMcqUx();

let V = "dash";
const TABS = [
  ["dash", "ড্যাশবোর্ড", "home", "সক্রিয় পরীক্ষা, প্রশ্ন ও মেধাতালিকার সংক্ষিপ্ত চিত্র"],
  ["exm", "পরীক্ষা ও পাবলিশ", "exams", "পরীক্ষা তৈরি, নেগেটিভ মার্ক ও প্রশ্নের ধরন সেট করে পাবলিশ করুন"],
  ["qs", "প্রশ্ন ব্যাংক", "bank", "বাংলাদেশি বোর্ড প্যাটার্নে (সাধারণ, বহুপদী, উদ্দীপক) প্রশ্ন তৈরি ও ইমপোর্ট"],
  ["res", "ফলাফল ও বিশ্লেষণ", "analytics", "মেধাতালিকা, নম্বরের বণ্টন চার্ট, পুনর্মূল্যায়ন ও Excel/CSV রিপোর্ট"]
];
const VIEW_META = {
  dash: { title: "ড্যাশবোর্ড", sub: "সার্ভারে সংরক্ষিত সব পরীক্ষা, প্রশ্ন ব্যাংক ও ফলাফলের সারসংক্ষেপ।" },
  exm: { title: "পরীক্ষা ও পাবলিশ", sub: "ফ্রি পাবলিক বা কোর্সভিত্তিক পরীক্ষা তৈরি করুন, সময়সূচি ও নিয়ম ঠিক করে পাবলিশ করুন।" },
  qs: { title: "প্রশ্ন ব্যাংক", sub: "সাধারণ (ক-ঘ), বহুপদী (i, ii, iii) এবং উদ্দীপকভিত্তিক প্রশ্ন তৈরি বা স্প্রেডশিট ইমপোর্ট করুন।" },
  res: { title: "ফলাফল ও বিশ্লেষণ", sub: "শিক্ষার্থীদের মেধাতালিকা, নম্বরের বণ্টন, ট্যাব সতর্কতা ও Excel/CSV রিপোর্ট।" },
  set: { title: "পোর্টাল সেটিংস ও ব্যাচ", sub: "প্রতিষ্ঠানের পরিচিতি, অ্যান্টি-চিট ট্যাব সীমা, ব্যাচ-বিষয় ও পূর্ণাঙ্গ JSON ব্যাকআপ।" }
};

function greet() {
  const h = new Date().getHours();
  return "শুভ " + (h < 5 ? "রাত্রি" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকেল" : h < 20 ? "সন্ধ্যা" : "রাত্রি");
}
function nowMs() { return Date.now() + (STATE.skew || 0); }

function examStatus(e) {
  const s0 = e.starts_at ? Date.parse(e.starts_at) : NaN;
  const en = e.ends_at ? Date.parse(e.ends_at) : NaN;
  if (!e.published || isNaN(s0) || isNaN(en)) return "draft";
  const n = nowMs();
  if (n < s0) return "scheduled";
  if (n < en) return "running";
  return "finished";
}
const LB = { draft: "ড্রাফট", scheduled: "আসন্ন", running: "চলছে", finished: "শেষ" };
const CHIP = { draft: "draft", scheduled: "soon", running: "open", finished: "closed" };
function chip(st) { return '<span class="chip ' + CHIP[st] + '">' + LB[st] + "</span>"; }
function audLabel(e) {
  return e.audience === "course" ? "কোর্স: " + (e.course_title || "(কোর্স মুছে ফেলা হয়েছে)") : "ফ্রি পাবলিক";
}
function audTag(e) {
  return '<span class="aud ' + (e.audience === "course" ? "c" : "p") + '">' + (e.audience === "course" ? "কোর্স" : "ফ্রি") + "</span>";
}
function getExam(id) {
  return STATE.exams.filter(function(e) { return e.id === id; })[0] || null;
}
function qCountOf(e) {
  if (!e) return 0;
  if (STATE.questionsByExam[e.id]) return STATE.questionsByExam[e.id].length;
  if (e.question_count != null) return +e.question_count || 0;
  if (Array.isArray(e.mcq_questions) && e.mcq_questions[0] && e.mcq_questions[0].count != null) return +e.mcq_questions[0].count || 0;
  return 0;
}
function examMaxMarks(e) {
  if (!e) return 0;
  const qs = STATE.questionsByExam[e.id];
  if (qs) return Math.round(qs.reduce(function(s, q) { return s + (Number(q.marks) || 1); }, 0) * 100) / 100;
  if (e.total_marks != null) return Number(e.total_marks) || 0;
  return qCountOf(e);
}
function qTypeSummary(e) {
  if (!e) return "প্রশ্ন নেই";
  const qs = STATE.questionsByExam[e.id];
  let c = { simple: 0, poly: 0, stem: 0 };
  if (qs) {
    if (!qs.length) return "প্রশ্ন নেই";
    qs.forEach(function(q) { const k = q.qtype || "simple"; c[k] = (c[k] || 0) + 1; });
  } else if (e.qtypes && typeof e.qtypes === "object") {
    c.simple = +e.qtypes.simple || 0;
    c.poly = +e.qtypes.poly || 0;
    c.stem = +e.qtypes.stem || 0;
    if (!c.simple && !c.poly && !c.stem) return qCountOf(e) ? "সাধারণ: " + bn(qCountOf(e)) : "প্রশ্ন নেই";
  } else {
    return qCountOf(e) ? bn(qCountOf(e)) + "টি প্রশ্ন" : "প্রশ্ন নেই";
  }
  return Object.keys(c).filter(function(k) { return c[k] > 0; }).map(function(k) { return QTYPE_SHORT[k] + ": " + bn(c[k]); }).join(" · ") || "প্রশ্ন নেই";
}
function examOptLabel(e) {
  return e.title + " — " + audLabel(e) + (e.subject ? " · " + e.subject : "") + " (" + bn(qCountOf(e)) + "টি প্রশ্ন)";
}
function examGroupMeta(e) {
  if (e && e.audience === "course") {
    return {
      key: "course:" + (e.course_id || "__other__"),
      label: "কোর্স: " + (e.course_title || "কোর্সভিত্তিক"),
      short: e.course_title || "কোর্স",
      order: 2
    };
  }
  if (e && e.class_name && String(e.class_name).trim()) {
    const cn = String(e.class_name).trim();
    return { key: "cls:" + cn, label: cn, short: cn, order: 1 };
  }
  return { key: "cls:__none__", label: "সাধারণ (সব ক্লাস)", short: "সাধারণ", order: 3 };
}
function collectExamGroups(list) {
  const map = {};
  (list || []).forEach(function(e) {
    const m = examGroupMeta(e);
    if (!map[m.key]) map[m.key] = { key: m.key, label: m.label, short: m.short, order: m.order, exams: [], subs: 0 };
    map[m.key].exams.push(e);
    map[m.key].subs += (+e.submitted_count || 0);
  });
  return Object.keys(map).map(function(k) { return map[k]; }).sort(function(a, b) {
    if (a.order !== b.order) return a.order - b.order;
    return a.label.localeCompare(b.label, "bn");
  });
}
function groupedExamOptionsHtml(exams, selectedId, mode) {
  return collectExamGroups(exams).map(function(g) {
    return '<optgroup label="' + esc(g.label) + '">' + g.exams.map(function(e) {
      const sub = +e.submitted_count || 0;
      const lbl = mode === "res"
        ? (e.title + " — " + (sub ? bn(sub) + " জন জমা" : "০ জমা") + (e.subject ? " · " + e.subject : ""))
        : examOptLabel(e);
      return '<option value="' + esc(e.id) + '"' + (e.id === selectedId ? " selected" : "") + ">" + esc(lbl) + "</option>";
    }).join("") + "</optgroup>";
  }).join("");
}
function fmtDur(sec) {
  const s = Math.max(0, Math.round(+sec || 0));
  if (!s) return "";
  const m = Math.floor(s / 60), rem = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60), rm = m % 60;
    return bn(h) + " ঘ." + (rm ? " " + bn(rm) + " মি." : "");
  }
  return (m ? bn(m) + " মি." : "") + (rem ? (m ? " " : "") + bn(rem) + " সে." : "");
}
function qNegOf(q, ex) {
  if (q && q.neg_mark !== null && q.neg_mark !== undefined && q.neg_mark !== "") return Number(q.neg_mark) || 0;
  return ex && ex.neg_mark != null ? Number(ex.neg_mark) || 0 : 0;
}
function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = function(n) { return ("0" + n).slice(-2); };
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}
function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString("bn-BD", { dateStyle: "medium", timeStyle: "short" });
}
function numFmt(n) { return bn(Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })); }

function applyExamListPayload(xl) {
  xl = xl || {};
  STATE.epV2 = !!xl.ep_v2 || (Array.isArray(xl.exams) && xl.exams.some(function(ex) { return "qtype_mode" in ex; }));
  if (xl.portal && typeof xl.portal === "object") {
    STATE.portal = Object.assign({}, STATE.portal, xl.portal);
  }
  STATE.exams = Array.isArray(xl.exams) ? xl.exams : [];
  STATE.courses = Array.isArray(xl.courses) ? xl.courses : [];
  STATE.skew = xl.server_now ? Date.parse(xl.server_now) - Date.now() : 0;
  if (!STATE.activeExamId && STATE.exams.length) STATE.activeExamId = STATE.exams[0].id;
  if (STATE.activeExamId && STATE.activeExamId !== "__all__" && !getExam(STATE.activeExamId)) {
    STATE.activeExamId = STATE.exams[0] ? STATE.exams[0].id : "";
  }
  const firstWithRes = STATE.exams.find(function(e) { return +e.submitted_count > 0; });
  if (!STATE.resExamId && STATE.exams.length) STATE.resExamId = (firstWithRes || STATE.exams[0]).id;
  if (STATE.resExamId && !getExam(STATE.resExamId)) STATE.resExamId = (firstWithRes || STATE.exams[0] || {}).id || "";
}

function mapQuestionRow(r) {
  const k = r.mcq_answer_keys;
  const corr = Array.isArray(k) ? (k[0] && k[0].correct) : (k && k.correct);
  return {
    id: r.id,
    exam_id: r.exam_id,
    pos: r.pos || 1,
    qtype: r.qtype || "simple",
    stem: r.stem || "",
    stmts: Array.isArray(r.stmts) ? r.stmts : [],
    marks: r.marks != null ? Number(r.marks) : 1,
    neg_mark: r.neg_mark !== undefined && r.neg_mark !== null && r.neg_mark !== "" ? Number(r.neg_mark) : null,
    q: r.q || "",
    options: Array.isArray(r.options) ? r.options : [],
    correct: corr != null ? +corr : 0,
    explanation: r.explanation || "",
    topic: r.topic || ""
  };
}

function loadAll() {
  return Promise.all([
    api("GET", "/rest/v1/mcq_classes?select=*&order=sort.asc,name.asc"),
    api("GET", "/rest/v1/mcq_subjects?select=*&order=sort.asc,name.asc"),
    rpc("admin_exam_list", {}),
    rpc("admin_list_students", { p_limit: 200, p_offset: 0, p_search: null }).catch(function() { return { ok: true, students: [] }; })
  ]).then(function(res) {
    STATE.classes = Array.isArray(res[0]) ? res[0] : [];
    STATE.subjects = Array.isArray(res[1]) ? res[1] : [];
    applyExamListPayload(res[2]);
    STATE.students = (res[3] && Array.isArray(res[3].students)) ? res[3].students : [];
    STATE.ready = true;
    STATE.err = "";
    if (STATE.activeExamId) return loadQuestions(STATE.activeExamId);
  }).catch(function(e) {
    STATE.err = trErr(e);
    toast(STATE.err, "err");
  }).then(function() {
    render();
  });
}

function refreshActiveQuestions() {
  return Promise.all([
    rpc("admin_exam_list", {}),
    STATE.activeExamId ? loadQuestions(STATE.activeExamId) : Promise.resolve([])
  ]).then(function(res) {
    applyExamListPayload(res[0]);
  });
}

function loadQuestions(examId) {
  if (!examId) return Promise.resolve([]);
  const isAll = examId === "__all__";
  const path = "/rest/v1/mcq_questions?" + (isAll ? "" : "exam_id=eq." + encodeURIComponent(examId) + "&") +
    "select=*,mcq_answer_keys(correct)&order=pos.asc,id.asc";
  return api("GET", path).then(function(rows) {
    const list = (Array.isArray(rows) ? rows : []).map(mapQuestionRow);
    if (isAll) {
      STATE.allQuestions = list;
      const byEx = {};
      list.forEach(function(item) {
        if (!byEx[item.exam_id]) byEx[item.exam_id] = [];
        byEx[item.exam_id].push(item);
      });
      STATE.exams.forEach(function(e) { STATE.questionsByExam[e.id] = byEx[e.id] || []; });
    } else {
      STATE.questionsByExam[examId] = list;
    }
    return list;
  });
}

function loadResults(examId, silent) {
  if (!examId) return Promise.resolve();
  STATE.resLoading[examId] = true;
  delete STATE.resErr[examId];
  if (!silent && V === "res") render();
  return Promise.all([
    rpc("admin_exam_results", { p_exam: examId }),
    rpc("admin_exam_question_stats", { p_exam: examId })
  ]).then(function(res) {
    STATE.resultsByExam[examId] = Array.isArray(res[0]) ? res[0] : [];
    STATE.statsByExam[examId] = Array.isArray(res[1]) ? res[1] : [];
    delete STATE.resErr[examId];
  }).catch(function(e) {
    const msg = trErr(e);
    STATE.resErr[examId] = msg;
    toast(msg, "err");
  }).then(function() {
    STATE.resLoading[examId] = false;
    if (V === "res" && STATE.resExamId === examId) render();
  });
}

function empty(i, t, d, a) {
  return '<div class="card"><div class="em">' + ic(i) + "<h2>" + t + '</h2><p class="mu">' + d + '</p><div class="row" style="justify-content:center;margin-top:16px">' + (a || "") + "</div></div></div>";
}

function renderQExtraHtml(q) {
  let h = "";
  if (q.qtype === "stem" && q.stem) h += '<div class="q-stem">' + esc(q.stem) + "</div>";
  if (q.qtype === "poly" && Array.isArray(q.stmts) && q.stmts.length) {
    h += '<div class="q-stmts">' + q.stmts.map(function(st, idx) {
      return "<div><b>" + (ROM[idx] || (idx + 1) + ".") + "</b> " + esc(st) + "</div>";
    }).join("") + "</div>";
  }
  return h;
}

function bulkBarHtml() {
  if (!STATE.selQ.length) return "";
  return '<div class="bulk"><span><b>' + bn(STATE.selQ.length) + 'টি প্রশ্ন নির্বাচিত</b></span><div class="row">' +
    '<select id="bulk_ex"><option value="">— অন্য পরীক্ষায় কপি করুন —</option>' + STATE.exams.map(function(e) {
      return '<option value="' + esc(e.id) + '">' + esc(e.title) + "</option>";
    }).join("") + '</select>' +
    '<button type="button" class="btn sm" data-a="bulk_add">পরীক্ষায় যুক্ত</button>' +
    '<button type="button" class="btn danger sm" data-a="bulk_del">মুছুন</button>' +
    '<button type="button" class="btn sec sm" data-a="bulk_clr">বাতিল</button></div></div>';
}

function updateBulkBar() {
  const bw = $("bulk_wrap");
  if (bw) bw.innerHTML = bulkBarHtml();
  else updateSearchList();
}

function qListInner() {
  const isAll = STATE.activeExamId === "__all__";
  const curExam = isAll ? null : (getExam(STATE.activeExamId) || STATE.exams[0]);
  let rawList = isAll ? (STATE.allQuestions || []) : (curExam ? (STATE.questionsByExam[curExam.id] || []) : []);
  const qf = STATE.qSearch.toLowerCase();
  const tf = STATE.qbType || "all";
  const filtered = rawList.filter(function(x) {
    if (tf !== "all" && (x.qtype || "simple") !== tf) return false;
    if (qf && ((x.q || "") + " " + (x.stem || "") + " " + (x.topic || "")).toLowerCase().indexOf(qf) < 0) return false;
    return true;
  });

  return '<div id="bulk_wrap">' + bulkBarHtml() + '</div><div class="card" id="ql">' +
    (filtered.length ? filtered.map(function(x, idx) {
      const ex = curExam || getExam(x.exam_id);
      const chk = STATE.selQ.indexOf(x.id) >= 0 ? " checked" : "";
      const hasCustomNeg = x.neg_mark !== null && x.neg_mark !== undefined && x.neg_mark !== "";
      const negVal = hasCustomNeg ? x.neg_mark : (ex ? ex.neg_mark : 0);
      const negBadge = hasCustomNeg ? ("−" + numFmt(negVal) + " নেগেটিভ") : ("পরীক্ষার নিয়ম (−" + numFmt(negVal) + ")");
      const qt = x.qtype || "simple";
      return '<div class="qc">' +
        '<input type="checkbox" class="qchk" data-id="' + esc(x.id) + '"' + chk + ' style="margin-top:4px;width:17px;height:17px;accent-color:var(--primary)" aria-label="প্রশ্ন নির্বাচন">' +
        '<div class="qn">' + bn(isAll ? (idx + 1) : (x.pos || (idx + 1))) + "</div>" +
        '<div class="qb">' +
        '<div class="row" style="gap:6px;margin-bottom:8px">' +
        '<span class="badge soon">' + (QTYPE_SHORT[qt] || QTYPE_SHORT.simple) + "</span>" +
        '<span class="badge live">+' + numFmt(x.marks || 1) + " নম্বর</span>" +
        '<span class="badge ' + (hasCustomNeg ? "warn" : "draft") + '">' + negBadge + "</span>" +
        (isAll && ex ? '<span class="badge draft">' + esc(ex.title) + "</span>" : "") +
        (x.topic ? '<span class="badge draft">' + esc(x.topic) + "</span>" : "") +
        "</div>" +
        renderQExtraHtml(x) +
        '<p style="margin:0 0 8px;font-weight:600">' + esc(x.q) + "</p>" +
        '<div class="ch q-opts">' + x.options.map(function(o, j) {
          const isOk = j === x.correct;
          return '<span class="q-opt' + (isOk ? " ok" : "") + '"><b class="bb q-let' + (isOk ? " ok" : "") + '">' + (LET[j] || bn(j + 1)) + "</b><span>" + esc(o) + "</span></span>";
        }).join("") + "</div>" +
        (x.explanation ? '<div class="q-exp"><b>ব্যাখ্যা:</b> ' + esc(x.explanation) + "</div>" : "") +
        '</div><div class="ac">' +
        '<button type="button" class="ibtn" data-a="eq" data-id="' + esc(x.id) + '" data-eid="' + esc(x.exam_id) + '" title="সম্পাদনা" aria-label="প্রশ্ন সম্পাদনা">' + ic("edit") + "</button>" +
        '<button type="button" class="ibtn d" data-a="dq" data-id="' + esc(x.id) + '" data-eid="' + esc(x.exam_id) + '" title="মুছুন" aria-label="প্রশ্ন মুছুন">' + ic("tr") + "</button>" +
        "</div></div>";
    }).join("") : '<div class="em"><p class="mu">কোনো প্রশ্ন মেলেনি।</p></div>') + "</div>";
}

function resOverviewHtml() {
  const groups = collectExamGroups(STATE.exams);
  const totalSubs = STATE.exams.reduce(function(a, e) { return a + (+e.submitted_count || 0); }, 0);
  const withSubs = STATE.exams.filter(function(e) { return +e.submitted_count > 0; });
  const topEx = withSubs.slice().sort(function(a, b) { return (+b.submitted_count || 0) - (+a.submitted_count || 0); })[0];
  const kpis = '<div class="kpi-grid">' +
    '<div class="kpi"><div class="kpi-top"><span>মোট শ্রেণি / গ্রুপ</span>' + ic("bank") + '</div><div class="kpi-val">' + bn(groups.length) + '</div><div class="kpi-sub">মোট ' + bn(STATE.exams.length) + 'টি পরীক্ষা</div></div>' +
    '<div class="kpi em"><div class="kpi-top"><span>মোট উত্তরপত্র</span>' + ic("users") + '</div><div class="kpi-val">' + bn(totalSubs) + '</div><div class="kpi-sub">' + bn(withSubs.length) + 'টি পরীক্ষায় অংশগ্রহণ</div></div>' +
    '<div class="kpi am"><div class="kpi-top"><span>সর্বোচ্চ অংশগ্রহণ</span>' + ic("star") + '</div><div class="kpi-val">' + (topEx ? bn(+topEx.submitted_count || 0) : "০") + '</div><div class="kpi-sub">' + esc(topEx ? topEx.title : "এখনো জমা নেই") + '</div></div>' +
    '<div class="kpi rs"><div class="kpi-top"><span>অপেক্ষমাণ / খালি</span>' + ic("clock") + '</div><div class="kpi-val">' + bn(STATE.exams.length - withSubs.length) + '</div><div class="kpi-sub">এখনো কেউ জমা দেয়নি</div></div>' +
    "</div>";

  const secs = groups.map(function(g) {
    const rows = g.exams.map(function(e) {
      const st = examStatus(e), sub = +e.submitted_count || 0, qc = qCountOf(e), maxM = examMaxMarks(e);
      return '<tr><td><b>' + esc(e.title) + '</b><div class="hint" style="margin:2px 0 0">' + esc(audLabel(e)) + (e.subject ? " · " + esc(e.subject) : "") + (e.topic ? " · " + esc(e.topic) : "") + "</div></td>" +
        '<td>' + chip(st) + "</td>" +
        '<td style="font-variant-numeric:tabular-nums">' + bn(qc) + "টি (" + numFmt(maxM) + ")</td>" +
        '<td style="font-variant-numeric:tabular-nums"><span class="badge ' + (sub ? "live" : "draft") + '">' + bn(sub) + " জন</span></td>" +
        '<td><button type="button" class="btn sm ' + (sub ? "" : "sec") + '" data-a="gores" data-id="' + esc(e.id) + '">' + ic("analytics") + "ফলাফল দেখুন</button></td></tr>";
    }).join("");
    return '<section class="cls-group"><div class="cls-group-hd"><div class="cls-group-ttl"><b>' + esc(g.label) + '</b><span class="badge soon">' + bn(g.exams.length) + 'টি পরীক্ষা</span></div><small class="mu">মোট জমা: ' + bn(g.subs) + ' জন</small></div>' +
      '<div class="card" style="margin-bottom:0"><div class="tbl-wrap"><table><thead><tr><th>পরীক্ষা ও বিষয়</th><th>অবস্থা</th><th>প্রশ্ন / নম্বর</th><th>অংশগ্রহণ</th><th>অ্যাকশন</th></tr></thead><tbody>' + rows + "</tbody></table></div></div></section>";
  }).join("");

  return kpis + secs;
}

function collectStuClasses(R) {
  const map = {};
  (R || []).forEach(function(r) {
    const k = r.class_name && String(r.class_name).trim() ? String(r.class_name).trim() : "__none__";
    if (!map[k]) map[k] = { key: k, label: k === "__none__" ? "ক্লাস উল্লেখ নেই" : k, count: 0 };
    map[k].count++;
  });
  return Object.keys(map).map(function(k) { return map[k]; }).sort(function(a, b) {
    if (a.key === "__none__") return 1;
    if (b.key === "__none__") return -1;
    return a.label.localeCompare(b.label, "bn");
  });
}

function renderResultRowHtml(r, rank, curExam) {
  const den = +r.max_score || +r.total || 1;
  const p = Math.round(Math.max(0, +r.score || 0) / den * 100);
  const rankCls = rank === 1 ? " gold" : rank === 2 ? " silver" : rank === 3 ? " bronze" : "";
  const dur = fmtDur(r.seconds);
  const stuCls = r.class_name && String(r.class_name).trim();
  const isFlagged = (+r.warns || 0) > 0 || r.flagged;
  return '<div class="rr">' +
    '<span class="bb' + rankCls + '">' + bn(rank) + "</span>" +
    '<div class="rm wrap">' +
    '<div class="rr-head"><b>' + esc(r.name || "শিক্ষার্থী") + "</b>" +
    (r.roll ? '<span class="badge draft">রোল ' + esc(r.roll) + "</span>" : "") +
    (stuCls ? '<span class="badge soon">' + esc(stuCls) + "</span>" : "") +
    (r.warns > 0 ? '<span class="badge warn">সতর্কতা ' + bn(r.warns) + "বার</span>" : "") +
    (r.auto_closed ? '<span class="badge hard">অটো-ক্লোজ</span>' : "") +
    "</div>" +
    (r.email ? '<div class="rr-email">' + esc(r.email) + "</div>" : "") +
    '<div class="rr-stats">' +
    '<span class="rchip ok">✓ সঠিক ' + bn(r.correct) + "</span>" +
    '<span class="rchip bad">✕ ভুল ' + bn(r.wrong) + "</span>" +
    '<span class="rchip">○ বাকি ' + bn(r.skipped) + "</span>" +
    (dur ? '<span class="rchip tm">⏱ ' + dur + "</span>" : "") +
    '<button type="button" class="btn sec sm" style="min-height:24px;padding:2px 9px;font-size:0.74rem" data-a="r_stu" data-aid="' + esc(r.attempt_id || r.user_id || "") + '">বিস্তারিত</button>' +
    "</div><small hidden>" + (stuCls ? esc(stuCls) + " · " : "") + "সঠিক " + bn(r.correct) + ", ভুল " + bn(r.wrong) + (isFlagged ? " · ফ্ল্যাগড" : "") + "</small></div>" +
    '<div class="rs ' + (p < 40 ? "lo" : p < 70 ? "md" : "") + '"><b>' + numFmt(r.score) + "/" + numFmt(r.max_score || r.total) + " (" + bn(p) + '%)</b><div class="pb"><i style="width:' + p + '%"></i></div></div></div>';
}

function getFilteredSortedResults(curExam) {
  const R = STATE.resultsByExam[curExam.id] || [];
  const rankMap = {};
  R.slice().sort(function(a, b) {
    const ds = (+b.score || 0) - (+a.score || 0);
    return ds !== 0 ? ds : ((+a.seconds || 9e9) - (+b.seconds || 9e9));
  }).forEach(function(r, i) { rankMap[r.attempt_id || r.user_id || ("idx_" + i)] = i + 1; });

  const qf = STATE.qSearch.toLowerCase();
  const sc = STATE.resStuClass || "*";
  const fl = STATE.resStuFlag || "all";
  const list = R.filter(function(r) {
    if (qf && ((r.name || "") + " " + (r.roll || "") + " " + (r.email || "") + " " + (r.class_name || "")).toLowerCase().indexOf(qf) < 0) return false;
    if (sc !== "*") {
      const k = r.class_name && String(r.class_name).trim() ? String(r.class_name).trim() : "__none__";
      if (k !== sc) return false;
    }
    if (fl === "warn" && !((+r.warns || 0) > 0 || r.flagged || r.auto_closed)) return false;
    return true;
  });

  const srt = STATE.resSort || "score_desc";
  list.sort(function(a, b) {
    if (srt === "time_asc") return ((+a.seconds || 9e9) - (+b.seconds || 9e9)) || ((+b.score || 0) - (+a.score || 0));
    if (srt === "score_asc") return ((+a.score || 0) - (+b.score || 0));
    const d = (+b.score || 0) - (+a.score || 0);
    return d !== 0 ? d : ((+a.seconds || 9e9) - (+b.seconds || 9e9));
  });
  return { R: R, list: list, rankMap: rankMap };
}

function resListInner(curExam) {
  if (STATE.resOverview) return resOverviewHtml();
  const R = STATE.resultsByExam[curExam.id];
  const QST = STATE.statsByExam[curExam.id] || [];
  const loading = !!STATE.resLoading[curExam.id];
  const err = STATE.resErr[curExam.id];
  if (R === undefined) {
    if (err) return empty("chart", "ফলাফল লোড করা যায়নি", esc(err), '<button type="button" class="btn" data-a="r_ref">আবার চেষ্টা করুন</button>');
    return empty("clock", loading ? "ফলাফল লোড হচ্ছে..." : "ফলাফল আনা হচ্ছে...", "অনুগ্রহ করে একটু অপেক্ষা করুন।", "");
  }
  if (STATE.resTab === "q") {
    if (!QST.length) return empty("chart", "কোনো পরিসংখ্যান নেই", "শিক্ষার্থীরা পরীক্ষা জমা দিলে প্রতিটি প্রশ্নের সঠিকের হার দেখা যাবে।", "");
    const easy = QST.filter(function(s) { return (+s.pct_right || 0) >= 70; }).length;
    const mid = QST.filter(function(s) { const p = +s.pct_right || 0; return p >= 40 && p < 70; }).length;
    const hard = QST.filter(function(s) { return (+s.pct_right || 0) < 40; }).length;
    const qSum = '<div class="qstat-sum">' +
      '<span class="badge live">সহজ (≥৭০%): ' + bn(easy) + 'টি</span>' +
      '<span class="badge warn">মাঝারি (৪০–৬৯%): ' + bn(mid) + 'টি</span>' +
      '<span class="badge hard">কঠিন (<৪০%): ' + bn(hard) + 'টি</span></div>';
    return '<div class="card">' + qSum + QST.map(function(s) {
      const p = Math.round(+s.pct_right || 0);
      return '<div class="qstat-row"><div class="rm wrap"><b>প্রশ্ন ' + bn(s.pos) + ": " + esc(s.q) + "</b><small>সঠিক: " + bn(s.right_n) + " · ভুল: " + bn(s.wrong_n) + " · বাদ: " + bn(s.skipped_n) + "</small></div>" +
        '<div class="rs ' + (p < 40 ? "lo" : p < 70 ? "md" : "") + '"><b>' + bn(s.pct_right) + '% সঠিক</b><div class="pb"><i style="width:' + p + '%"></i></div></div></div>';
    }).join("") + "</div>";
  }

  const rsData = getFilteredSortedResults(curExam);
  const filtered = rsData.list, rankMap = rsData.rankMap;

  // Grade distribution chart (IjazMCQ signature aligned with Shafik Math Care theme)
  const buckets = [0, 0, 0, 0];
  filtered.forEach(function(r) {
    const den = +r.max_score || +r.total || 1;
    const p = Math.max(0, (+r.score || 0) / den) * 100;
    if (p >= 80) buckets[0]++;
    else if (p >= 60) buckets[1]++;
    else if (p >= 40) buckets[2]++;
    else buckets[3]++;
  });
  const maxB = Math.max(1, ...buckets);
  const chartCard = '<div class="card"><div class="card-hd"><div><h2>নম্বরের বণ্টন চার্ট</h2><small>' + (filtered.length !== R.length ? "ফিল্টারকৃত " + bn(filtered.length) + "/" + bn(R.length) : "মোট " + bn(R.length)) + ' জন পরীক্ষার্থী · নেগেটিভ −' + numFmt(curExam.neg_mark) + '</small></div></div><div class="card-bd"><div class="vchart">' +
    [["৮০–১০০%", buckets[0], "var(--emerald)"], ["৬০–৭৯%", buckets[1], "var(--info)"], ["৪০–৫৯%", buckets[2], "var(--amber)"], ["<৪০%", buckets[3], "var(--rose)"]].map(function(b) {
      const h = Math.round((b[1] / maxB) * 100);
      return '<div class="vbar-col"><span class="vbar-val">' + bn(b[1]) + '</span><div class="vbar" style="height:' + Math.max(6, h) + "%;background:" + b[2] + '"></div><span class="vbar-lbl">' + b[0] + "</span></div>";
    }).join("") + "</div></div></div>";

  let listCard = "";
  if (!filtered.length) {
    listCard = empty("chart", R.length ? "কোনো শিক্ষার্থী মেলেনি" : "এখনো কোনো ফলাফল নেই", R.length ? "অন্য ক্লাস ফিল্টার, নাম, রোল বা ইমেইল দিয়ে খুঁজুন।" : "শিক্ষার্থীরা পরীক্ষা জমা দিলে এখানে মেধাতালিকা দেখা যাবে।", "");
  } else if (STATE.resGroupStu && STATE.resStuClass === "*") {
    const stuGrps = {};
    filtered.forEach(function(r) {
      const k = r.class_name && String(r.class_name).trim() ? String(r.class_name).trim() : "__none__";
      if (!stuGrps[k]) stuGrps[k] = { key: k, label: k === "__none__" ? "ক্লাস উল্লেখ নেই" : k, rows: [] };
      stuGrps[k].rows.push(r);
    });
    listCard = Object.keys(stuGrps).sort(function(a, b) {
      if (a === "__none__") return 1;
      if (b === "__none__") return -1;
      return stuGrps[a].label.localeCompare(stuGrps[b].label, "bn");
    }).map(function(k) {
      const g = stuGrps[k];
      const gAvg = Math.round(g.rows.reduce(function(acc, r) {
        const den = +r.max_score || +r.total || 1;
        return acc + Math.max(0, +r.score || 0) / den * 100;
      }, 0) / g.rows.length);
      return '<section class="cls-group"><div class="cls-group-hd"><div class="cls-group-ttl"><b>' + esc(g.label) + '</b><span class="badge soon">' + bn(g.rows.length) + ' জন</span></div><small class="mu">ক্লাস গড়: ' + bn(gAvg) + '%</small></div>' +
        '<div class="card" style="margin-bottom:0">' + g.rows.map(function(r, idx) {
          return renderResultRowHtml(r, idx + 1, curExam);
        }).join("") + "</div></section>";
    }).join("");
  } else {
    listCard = '<div class="card">' + filtered.map(function(r, idx) {
      const rk = rankMap[r.attempt_id || r.user_id || ("idx_" + idx)] || (idx + 1);
      return renderResultRowHtml(r, rk, curExam);
    }).join("") + "</div>";
  }

  return R.length ? '<div class="split"><div>' + listCard + "</div><div>" + chartCard + "</div></div>" : listCard;
}

function renderExamCardHtml(e) {
  const st = examStatus(e), qc = qCountOf(e), sub = +e.submitted_count || 0, maxM = examMaxMarks(e);
  const sched = e.starts_at && e.ends_at ? fmtDate(e.starts_at) + " → " + fmtDate(e.ends_at) : "• শুরু ও শেষের সময় এখনো ঠিক করা হয়নি";
  const readyTxt = !qc ? "কমপক্ষে ১টি প্রশ্ন যোগ করুন" : e.published ? "শিক্ষার্থীদের জন্য উন্মুক্ত ✓" : "পাবলিশের জন্য প্রস্তুত";
  return '<div class="ex-card rr">' +
    '<div class="row" style="justify-content:space-between">' + chip(st) + '<div class="row" style="gap:4px">' + (e.audience !== "course" && e.class_name ? '<span class="badge soon">' + esc(e.class_name) + "</span>" : "") + audTag(e) + "</div></div>" +
    '<div class="rm wrap"><b style="font-size:1.03rem;margin-bottom:4px">' + esc(e.title) + "</b>" +
    "<small>" + esc(audLabel(e)) + (e.audience !== "course" && e.class_name ? " · " + esc(e.class_name) : "") +
    (e.subject ? " · " + esc(e.subject) : "") + (e.topic ? " · " + esc(e.topic) : "") + "</small>" +
    "<small>" + sched + (sub ? " · " + bn(sub) + " জন জমা দিয়েছে" : "") + "</small></div>" +
    '<div class="ex-meta"><div><span>প্রশ্ন / নম্বর</span><b>' + bn(qc) + "টি (" + numFmt(maxM) + ')</b></div><div><span>সময়কাল</span><b>' + bn(e.duration_min) + ' মি.</b></div><div><span>নেগেটিভ মার্ক</span><b>' + (e.neg_mark > 0 ? "−" + numFmt(e.neg_mark) : "নেই") + "</b></div></div>" +
    '<div class="ex-ready"><span>' + readyTxt + '</span><span class="badge soon">' + esc(qTypeSummary(e)) + "</span></div>" +
    '<div class="ex-card-ft"><div class="row" style="gap:6px">' +
    '<button type="button" class="btn sec sm" data-a="qbank" data-id="' + esc(e.id) + '">' + ic("list") + "প্রশ্ন (" + bn(qc) + ")</button>" +
    '<button type="button" class="btn sec sm" data-a="pv_ex" data-id="' + esc(e.id) + '">টেস্ট</button>' +
    (sub || st === "running" || st === "finished" ? '<button type="button" class="btn sec sm" data-a="gores" data-id="' + esc(e.id) + '">' + ic("chart") + "ফলাফল</button>" : "") +
    '<button type="button" class="btn sm ' + (e.published ? "sec" : "ok") + '" data-a="pub" data-id="' + esc(e.id) + '">' + (e.published ? "আনপাবলিশ" : "পাবলিশ করুন") + "</button>" +
    '</div><div class="row" style="gap:4px">' +
    '<button type="button" class="ibtn" data-a="dup_ex" data-id="' + esc(e.id) + '" title="পরীক্ষা কপি করুন" aria-label="পরীক্ষা কপি করুন">' + ic("copy") + "</button>" +
    '<button type="button" class="ibtn" data-a="ee" data-id="' + esc(e.id) + '" title="সম্পাদনা" aria-label="সম্পাদনা">' + ic("edit") + "</button>" +
    '<button type="button" class="ibtn d" data-a="de" data-id="' + esc(e.id) + '" title="মুছুন" aria-label="মুছুন">' + ic("tr") + "</button>" +
    "</div></div></div>";
}

function exListInner() {
  const f = STATE.audFilter, cf = STATE.exClassFilter || "*", stf = STATE.statusFilter || "all", sq = (STATE.examSearch || "").toLowerCase();
  const list = STATE.exams.filter(function(e) {
    if (f === "public" && e.audience === "course") return false;
    if (f === "course" && e.audience !== "course") return false;
    if (f.indexOf("c:") === 0 && f !== "c:" + e.course_id) return false;
    if (cf !== "*" && examGroupMeta(e).key !== cf) return false;
    if (stf !== "all" && examStatus(e) !== stf) return false;
    if (sq && ((e.title || "") + " " + (e.subject || "") + " " + (e.class_name || "") + " " + (e.course_title || "")).toLowerCase().indexOf(sq) < 0) return false;
    return true;
  });
  const cnt = function(k) { return list.filter(function(e) { return examStatus(e) === k; }).length; };
  const summary = '<p class="sm2">মোট ' + bn(list.length) + " · চলছে " + bn(cnt("running")) + " · আসন্ন " + bn(cnt("scheduled")) + " · ড্রাফট " + bn(cnt("draft")) + " · শেষ " + bn(cnt("finished")) + "</p>";
  if (!list.length) return summary + empty("clock", "এই ফিল্টারে কোনো পরীক্ষা নেই", "অন্য ফিল্টার বেছে নিন বা নতুন পরীক্ষা তৈরি করুন।", "");

  const groups = collectExamGroups(list);
  if (cf === "*" && groups.length > 1) {
    return summary + groups.map(function(g) {
      return '<section class="cls-group"><div class="cls-group-hd"><div class="cls-group-ttl"><b>' + esc(g.label) + '</b><span class="badge soon">' + bn(g.exams.length) + 'টি পরীক্ষা</span></div>' +
        '<small class="mu">' + (g.subs ? bn(g.subs) + " জন জমা দিয়েছে" : "এখনো জমা হয়নি") + '</small></div>' +
        '<div class="exam-cards">' + g.exams.map(renderExamCardHtml).join("") + "</div></section>";
    }).join("");
  }
  return summary + '<div class="exam-cards">' + list.map(renderExamCardHtml).join("") + "</div>";
}

function updateSearchList() {
  if (V === "qs") {
    const w = $("q_list_wrap");
    if (w) w.innerHTML = qListInner();
  } else if (V === "exm") {
    const ew = $("ex_list_wrap");
    if (ew) ew.innerHTML = exListInner();
  } else if (V === "res") {
    const rExam = getExam(STATE.resExamId) || STATE.exams[0];
    const rw = $("res_list_wrap");
    if (rw && rExam) rw.innerHTML = resListInner(rExam);
  }
}

function classesAccordionHtml(defaultOpen) {
  const clsOpen = (defaultOpen || STATE.clsOpen || !STATE.exams.length) ? " open" : "";
  let h = '<details class="card cls-acc" id="cls_acc"' + clsOpen + '><summary><div><h2 style="margin:0">ক্লাস ও বিষয় তালিকা</h2><span class="mu">' + bn(STATE.classes.length) + 'টি ক্লাস · মূল সাইটের ব্যাচ থেকে সিঙ্ককৃত</span></div>' +
    '<svg class="ic cls-chv" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></summary><div class="cls-body">' +
    '<div class="row" style="justify-content:space-between;padding-top:14px"><span class="mu" style="font-size:.84rem">শিক্ষার্থীদের প্রোফাইলের ব্যাচ তালিকার সাথে মিল রেখে ক্লাস রাখুন।</span><button type="button" class="btn sec sm" data-a="nc">' + ic("plus") + "নতুন ক্লাস</button></div>";
  if (STATE.classes.length) {
    h += '<div style="margin-top:14px;display:grid;gap:12px">' + STATE.classes.map(function(c) {
      const subs = STATE.subjects.filter(function(s) { return s.class_id === c.id; });
      return '<div style="padding:12px;border:1px solid var(--border);border-radius:10px"><div class="row" style="justify-content:space-between;margin-bottom:8px"><b>' + esc(c.name) + '</b><button type="button" class="ibtn d" data-a="dc" data-id="' + esc(c.id) + '" data-nm="' + esc(c.name) + '" title="ক্লাস মুছুন" aria-label="ক্লাস মুছুন">' + ic("tr") + "</button></div>" +
        '<div class="row" style="gap:6px">' + subs.map(function(s) {
          return '<span class="sub-chip"><span>' + esc(s.name) + '</span><button type="button" data-a="ds" data-id="' + esc(s.id) + '" data-nm="' + esc(s.name) + '" title="বিষয় মুছুন" aria-label="' + esc(s.name) + ' মুছুন">✕</button></span>';
        }).join("") + '<button type="button" class="btn sec sm" data-a="ns" data-cid="' + esc(c.id) + '">+ বিষয়</button></div></div>';
    }).join("") + "</div>";
  } else {
    h += '<p class="mu" style="margin:12px 0 0">এখনো কোনো ক্লাস তৈরি করা হয়নি।</p>';
  }
  return h + "</div></details>";
}

const VIEWS = {
  dash: function() {
    if (STATE.err) {
      return '<div class="card"><div class="card-bd"><h2>সার্ভার সংযোগ বার্তা</h2><p class="mu">' + esc(STATE.err) + '</p><button type="button" class="btn" data-a="reload">আবার চেষ্টা করুন</button></div></div>';
    }
    const cnt = function(k) { return STATE.exams.filter(function(e) { return examStatus(e) === k; }).length; };
    const totalQ = STATE.exams.reduce(function(a, e) { return a + qCountOf(e); }, 0);
    const totalSub = STATE.exams.reduce(function(a, e) { return a + (+e.submitted_count || 0); }, 0);
    const liveN = cnt("running"), soonN = cnt("scheduled");
    const withQ = STATE.exams.filter(function(e) { return qCountOf(e) > 0; }).length;
    const steps = [
      [STATE.exams.length > 0, "১. পরীক্ষা তৈরি করুন", "ফ্রি পাবলিক বা কোর্সভিত্তিক পরীক্ষার নাম ও সময়সূচি দিন", "exm"],
      [withQ > 0, "২. প্রশ্ন ব্যাংক সাজান", "সাধারণ (ক-ঘ), বহুপদী (i, ii, iii) বা উদ্দীপক প্রশ্ন যুক্ত করুন", "qs"],
      [(liveN + soonN + cnt("finished")) > 0, "৩. পাবলিশ ও ফলাফল দেখুন", "পাবলিশ করলে শিক্ষার্থীরা ড্যাশবোর্ডে পরীক্ষা দেখতে পাবে", "exm"]
    ];
    const dn = steps.filter(function(s) { return s[0]; }).length;

    const sqlNotice = !STATE.epV2
      ? '<div class="nt" style="margin-bottom:18px;border:1px solid var(--border)"><b>ডাটাবেস আপগ্রেড নির্দেশনা:</b> বহুপদী (i, ii, iii), উদ্দীপক, প্রতি প্রশ্নের আলাদা নম্বর, পরীক্ষা কপি ও পোর্টাল সেটিংস স্থায়ীভাবে সংরক্ষণ করতে Supabase SQL Editor-এ <code>sql/step56_exampulse_upgrade.sql</code> একবার চালান। সাধারণ (ক-ঘ) সব ফিচার এখনই চালু আছে।</div>'
      : "";

    const kpis = '<div class="kpi-grid">' +
      '<div class="kpi em"><div class="kpi-top"><span>সক্রিয় পরীক্ষা</span>' + ic("exams") + '</div><div class="kpi-val">' + bn(liveN + soonN) + '</div><div class="kpi-sub">' + bn(liveN) + "টি চলছে · " + bn(soonN) + 'টি আসন্ন</div></div>' +
      '<div class="kpi"><div class="kpi-top"><span>প্রশ্ন ব্যাংক</span>' + ic("bank") + '</div><div class="kpi-val">' + bn(totalQ) + '</div><div class="kpi-sub">সাধারণ, বহুপদী ও উদ্দীপক</div></div>' +
      '<div class="kpi am"><div class="kpi-top"><span>মোট অংশগ্রহণ</span>' + ic("analytics") + '</div><div class="kpi-val">' + bn(totalSub) + '</div><div class="kpi-sub">শিক্ষার্থীদের জমাকৃত উত্তরপত্র</div></div>' +
      '<div class="kpi rs"><div class="kpi-top"><span>নিবন্ধিত শিক্ষার্থী</span>' + ic("users") + '</div><div class="kpi-val">' + bn(STATE.students.length) + '</div><div class="kpi-sub">মোট ' + bn(STATE.exams.length) + 'টি পরীক্ষা তৈরি হয়েছে</div></div>' +
      "</div>";

    const table = '<div class="card"><div class="card-hd"><div><h2>পরীক্ষা তালিকা ও কুইক অ্যাকশন</h2><small>বোর্ড ও ভর্তি পরীক্ষার ক-খ-গ-ঘ প্যাটার্নে লাইভ টেস্ট বা পাবলিশ</small></div><button type="button" class="btn sec sm" data-t="exm">সব পরীক্ষা</button></div>' +
      (STATE.exams.length ? '<div class="tbl-wrap"><table><thead><tr><th>পরীক্ষা ও নিয়ম</th><th>প্রশ্ন</th><th>অবস্থা</th><th>অ্যাকশন</th></tr></thead><tbody>' +
      STATE.exams.slice(0, 8).map(function(e) {
        const st = examStatus(e);
        return '<tr><td><b>' + esc(e.title) + "</b>" + audTag(e) + '<div class="hint">' + bn(e.duration_min) + " মি. · নেগেটিভ −" + numFmt(e.neg_mark) + " · " + esc(qTypeSummary(e)) + "</div></td>" +
          "<td><b>" + bn(qCountOf(e)) + "টি</b></td>" +
          "<td>" + chip(st) + "</td>" +
          '<td><div class="row" style="gap:6px">' +
          '<button type="button" class="btn sec sm" data-a="pv_ex" data-id="' + esc(e.id) + '">টেস্ট</button>' +
          '<button type="button" class="btn sec sm" data-a="qbank" data-id="' + esc(e.id) + '">প্রশ্ন</button>' +
          (e.published ? '<button type="button" class="btn sec sm" data-a="pub" data-id="' + esc(e.id) + '">বিরতি</button>' : '<button type="button" class="btn ok sm" data-a="pub" data-id="' + esc(e.id) + '">পাবলিশ</button>') +
          "</div></td></tr>";
      }).join("") + "</tbody></table></div>" : '<div class="card-bd"><p class="mu">এখনো কোনো পরীক্ষা তৈরি করা হয়নি। উপরে “নতুন পরীক্ষা” বাটনে ক্লিক করুন।</p></div>') + "</div>";

    const sideCol = '<div class="card"><div class="card-hd"><div><h2>কাজের ধারা (' + bn(dn) + '/৩)</h2><small>সহজ ৩ ধাপে পরীক্ষা চালু করুন</small></div></div><div class="card-bd">' +
      '<div class="pbar" style="margin-bottom:14px"><i style="width:' + Math.round(dn / 3 * 100) + '%"></i></div>' +
      steps.map(function(s, i) {
        return '<button type="button" data-t="' + s[3] + '" style="display:flex;gap:12px;align-items:center;width:100%;padding:10px;border:1px solid var(--border);border-radius:10px;background:var(--surface);text-align:left;margin-bottom:8px">' +
          '<span class="bb' + (s[0] ? " ok" : "") + '">' + (s[0] ? "✓" : bn(i + 1)) + "</span><div><b>" + s[1] + '</b><div class="hint">' + s[2] + "</div></div></button>";
      }).join("") +
      '</div></div><div class="card"><div class="card-hd"><div><h2>সার্ভার নিরাপত্তা চালু ✓</h2><small>অ্যান্টি-চিট ও সার্ভার ভেরিফিকেশন</small></div></div><div class="card-bd" style="font-size:.86rem;color:var(--muted)">' +
      "<ul style='margin:0;padding-left:18px;line-height:1.8'>" +
      "<li>উত্তরপত্র (<code>mcq_answer_keys</code>) কখনো শিক্ষার্থীর ব্রাউজারে যায় না</li>" +
      "<li>টাইমার ও নেগেটিভ মার্কিং সম্পূর্ণ সার্ভার ঘড়িতে হিসাব হয়</li>" +
      "<li>সর্বোচ্চ ট্যাব-সুইচ সীমা: <b>" + bn(STATE.portal.tab_limit || 3) + "বার</b></li>" +
      "</ul></div></div>";

    return sqlNotice + kpis + '<div class="split"><div>' + table + "</div><div>" + sideCol + "</div></div>";
  },

  exm: function() {
    if (!STATE.exams.length) {
      return empty("clock", "এখনো কোনো পরীক্ষা তৈরি করা হয়নি", "ফ্রি পাবলিক বা কোর্সভিত্তিক পরীক্ষা তৈরি করে প্রশ্ন যোগ করুন, তারপর সময় ঠিক করে পাবলিশ করুন।", '<button type="button" class="btn" data-a="ne">' + ic("plus") + "নতুন পরীক্ষা</button>");
    }
    const seen = {}, courseChips = [];
    STATE.exams.forEach(function(e) {
      if (e.audience === "course" && e.course_id && !seen[e.course_id]) { seen[e.course_id] = 1; courseChips.push({ id: e.course_id, title: e.course_title || e.course_id }); }
    });
    const nPub = STATE.exams.filter(function(e) { return e.audience !== "course"; }).length;
    const f = STATE.audFilter, cf = STATE.exClassFilter || "*";
    function chipBtn(v, label, n) {
      return '<button type="button" data-a="ef" data-c="' + esc(v) + '"' + (f === v ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + ">" + esc(label) + " (" + bn(n) + ")</button>";
    }
    const audBar = '<div class="row" style="gap:10px;margin-bottom:10px"><div class="sg">' + chipBtn("*", "সব", STATE.exams.length) + chipBtn("public", "ফ্রি পাবলিক", nPub) +
      chipBtn("course", "কোর্সভিত্তিক", STATE.exams.length - nPub) +
      courseChips.map(function(c) { return chipBtn("c:" + c.id, c.title, STATE.exams.filter(function(e) { return e.course_id === c.id; }).length); }).join("") + "</div></div>";

    const groups = collectExamGroups(STATE.exams);
    const clsBar = groups.length > 1
      ? '<div class="segs" style="margin-bottom:10px">' +
        '<button type="button" data-a="clsf" data-v="*"' + (cf === "*" ? ' class="on"' : "") + ">সব ক্লাস (" + bn(STATE.exams.length) + ")</button>" +
        groups.map(function(g) {
          return '<button type="button" data-a="clsf" data-v="' + esc(g.key) + '"' + (cf === g.key ? ' class="on"' : "") + ">" + esc(g.short) + " (" + bn(g.exams.length) + ")</button>";
        }).join("") + "</div>"
      : "";

    const stf = STATE.statusFilter || "all";
    const statusBar = '<div class="row" style="justify-content:space-between;margin-bottom:14px">' +
      '<div class="segs">' + [["all", "সব অবস্থা"], ["running", "চলছে"], ["scheduled", "আসন্ন"], ["draft", "ড্রাফট"], ["finished", "শেষ"]].map(function(x) {
        return '<button type="button" data-a="esf" data-v="' + x[0] + '"' + (stf === x[0] ? ' class="on"' : "") + ">" + x[1] + "</button>";
      }).join("") + '</div><div style="width:260px;max-width:100%"><input id="ex_srch" type="text" placeholder="পরীক্ষা, বিষয় বা ব্যাচ খুঁজুন..." value="' + esc(STATE.examSearch) + '"></div></div>';

    return audBar + clsBar + statusBar + '<div id="ex_list_wrap">' + exListInner() + "</div>";
  },

  qs: function() {
    const clsHtml = classesAccordionHtml(false);
    if (!STATE.exams.length) {
      return empty("list", "প্রশ্ন যোগ করতে আগে একটি পরীক্ষা তৈরি করুন", "প্রতিটি প্রশ্ন একটি নির্দিষ্ট পরীক্ষার অধীনে সার্ভারে সংরক্ষিত থাকে।", '<button type="button" class="btn" data-a="ne">' + ic("plus") + "নতুন পরীক্ষা তৈরি করুন</button>") + clsHtml;
    }
    const isAll = STATE.activeExamId === "__all__";
    const curExam = isAll ? null : (getExam(STATE.activeExamId) || STATE.exams[0]);
    if (!isAll && curExam) STATE.activeExamId = curExam.id;
    const totalLoaded = isAll ? (STATE.allQuestions || []).length : (curExam ? (STATE.questionsByExam[curExam.id] || []).length : 0);

    const examSel = '<div class="card"><div class="card-bd"><div class="fx">' +
      '<div style="grid-column:span 2"><label class="lbl" for="sel_ex" style="margin-top:0">ক্লাস ও পরীক্ষা বেছে নিন</label><select id="sel_ex">' +
      groupedExamOptionsHtml(STATE.exams, STATE.activeExamId, "qb") +
      '<option value="__all__"' + (isAll ? " selected" : "") + ">সব পরীক্ষার প্রশ্ন (সমন্বিত ব্যাংক)</option></select></div>" +
      '<div><label class="lbl" for="qb_type" style="margin-top:0">বোর্ড প্যাটার্ন ফিল্টার</label><select id="qb_type">' +
      '<option value="all"' + (STATE.qbType === "all" ? " selected" : "") + ">সব ধরন</option>" +
      '<option value="simple"' + (STATE.qbType === "simple" ? " selected" : "") + ">" + QTYPE_LBL.simple + "</option>" +
      '<option value="poly"' + (STATE.qbType === "poly" ? " selected" : "") + ">" + QTYPE_LBL.poly + "</option>" +
      '<option value="stem"' + (STATE.qbType === "stem" ? " selected" : "") + ">" + QTYPE_LBL.stem + "</option></select></div>" +
      '<div style="align-self:end;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sec" style="flex:1" data-a="im">' + ic("up") + 'Excel / CSV</button><button type="button" class="btn" style="flex:1" data-a="nq">' + ic("plus") + "নতুন প্রশ্ন</button></div>" +
      "</div></div></div>";

    let warn = "";
    if (curExam) {
      const stNow = examStatus(curExam);
      if (stNow === "running" || stNow === "finished" || +curExam.submitted_count > 0) {
        warn = '<div class="wrn">এই পরীক্ষা ' + (stNow === "running" ? "এখন চলছে" : "শুরু হয়ে গেছে") + ' — প্রশ্ন বা উত্তর বদলালে শিক্ষার্থীদের ফল ও রিভিউয়ে প্রভাব পড়তে পারে। ভুল উত্তর ঠিক করলে ফলাফল ট্যাবে “পুনর্মূল্যায়ন” চালান।</div>';
      }
    }

    let listHtml = "";
    if (!totalLoaded) {
      listHtml = empty("list", "এই পরীক্ষায় এখনো কোনো প্রশ্ন নেই", "নতুন প্রশ্ন (সাধারণ, বহুপদী বা উদ্দীপক) যোগ করুন অথবা Excel (.xlsx) বা CSV ফাইল থেকে ইমপোর্ট করুন।",
        '<button type="button" class="btn" data-a="nq">' + ic("plus") + 'নতুন প্রশ্ন</button><button type="button" class="btn sec" data-a="im">' + ic("up") + "Excel / CSV ইমপোর্ট</button>");
    } else {
      listHtml = '<div class="tools"><div class="sr">' + ic("sr") + '<input id="srch" type="text" placeholder="প্রশ্ন, উদ্দীপক বা টপিক খুঁজুন" value="' + esc(STATE.qSearch) + '"></div><span class="mu cnt">' + bn(totalLoaded) + 'টি প্রশ্ন</span></div><div id="q_list_wrap">' + qListInner() + "</div>";
    }
    return examSel + warn + listHtml + clsHtml;
  },

  res: function() {
    if (!STATE.exams.length) {
      return empty("chart", "এখনো কোনো পরীক্ষা নেই", "পরীক্ষা তৈরি ও নেওয়ার পর এখানে ফলাফল দেখা যাবে।", "");
    }
    const groups = collectExamGroups(STATE.exams);
    const rcf = STATE.resClassFilter || "*";
    const classExams = rcf === "*" ? STATE.exams : STATE.exams.filter(function(e) { return examGroupMeta(e).key === rcf; });
    const firstClassRes = classExams.find(function(e) { return +e.submitted_count > 0; }) || classExams[0] || STATE.exams[0];
    const curExam = getExam(STATE.resExamId) || firstClassRes;
    STATE.resExamId = curExam.id;

    const R = STATE.resultsByExam[curExam.id];
    const QST = STATE.statsByExam[curExam.id] || [];
    if (!STATE.resOverview && R === undefined && !STATE.resLoading[curExam.id] && !STATE.resErr[curExam.id]) {
      loadResults(curExam.id, true);
    }

    const totalSubsAll = STATE.exams.reduce(function(a, e) { return a + (+e.submitted_count || 0); }, 0);
    const clsTabs = '<div class="row" style="justify-content:space-between;gap:10px;margin-bottom:12px">' +
      '<div><div class="res-sec-lbl">ধাপ ১ · ক্লাস বা গ্রুপ অনুযায়ী বাছাই</div><div class="segs">' +
      '<button type="button" data-a="r_clsf" data-v="*"' + (!STATE.resOverview && rcf === "*" ? ' class="on"' : "") + ">সব ক্লাস (" + bn(STATE.exams.length) + " · " + bn(totalSubsAll) + " জমা)</button>" +
      groups.map(function(g) {
        return '<button type="button" data-a="r_clsf" data-v="' + esc(g.key) + '"' + (!STATE.resOverview && rcf === g.key ? ' class="on"' : "") + ">" + esc(g.short) + " (" + bn(g.exams.length) + " · " + bn(g.subs) + " জমা)</button>";
      }).join("") + "</div></div>" +
      '<button type="button" class="btn sm ' + (STATE.resOverview ? "" : "sec") + '" data-a="r_ov">' + ic("analytics") + (STATE.resOverview ? "একক পরীক্ষার ফলাফল" : "সব পরীক্ষার তুলনা") + "</button></div>";

    const exPills = !STATE.resOverview
      ? '<div style="margin-bottom:14px"><div class="res-sec-lbl">ধাপ ২ · পরীক্ষা বেছে নিন (' + esc(rcf === "*" ? "সব ক্লাস" : ((groups.find(function(g) { return g.key === rcf; }) || {}).short || "")) + ')</div><div class="ex-pills">' +
        classExams.map(function(e) {
          const sub = +e.submitted_count || 0, active = e.id === curExam.id;
          return '<button type="button" class="ex-pill' + (active ? " on" : "") + (sub ? " has" : "") + '" data-a="r_pick" data-id="' + esc(e.id) + '">' +
            '<span>' + esc(e.title) + '</span>' +
            (rcf === "*" && e.class_name && e.audience !== "course" ? '<span class="mu" style="font-size:0.75rem">(' + esc(e.class_name) + ")</span>" : "") +
            '<span class="ep-n">' + bn(sub) + " জন</span></button>";
        }).join("") + "</div></div>"
      : "";

    const topSel = '<div class="card"><div class="res-nav">' + clsTabs + exPills +
      '<div class="row" style="justify-content:space-between;align-items:flex-end;gap:10px;padding-top:10px;border-top:1px solid var(--border)">' +
      '<div style="flex:1;min-width:220px"><label class="lbl" for="sel_rex" style="margin-top:0">পরীক্ষা তালিকা (ক্লাস অনুযায়ী সাজানো)</label><select id="sel_rex">' +
      groupedExamOptionsHtml(STATE.exams, curExam.id, "res") +
      '</select></div><div class="row" style="gap:8px">' +
      '<button type="button" class="btn sec sm" data-a="r_ref">' + ic("reset") + "রিফ্রেশ</button>" +
      '<button type="button" class="btn sec sm" data-a="r_rg">' + ic("set") + "পুনর্মূল্যায়ন (Regrade)</button>" +
      '<button type="button" class="btn sec sm" data-a="r_csv">' + ic("dl") + "CSV</button>" +
      '<button type="button" class="btn sm" data-a="r_xlsx">' + ic("dl") + "Excel ডাউনলোড</button></div></div></div></div>";

    if (STATE.resOverview) {
      return topSel + '<div id="res_list_wrap">' + resListInner(curExam) + "</div>";
    }

    const rArr = Array.isArray(R) ? R : [];
    const curGrp = examGroupMeta(curExam);
    const metaStrip = '<div class="ex-meta-bar">' +
      '<div class="row" style="gap:8px"><b>' + esc(curExam.title) + "</b>" + chip(examStatus(curExam)) + '<span class="badge soon">' + esc(curGrp.label) + "</span>" +
      (curExam.subject ? '<span class="badge draft">' + esc(curExam.subject) + "</span>" : "") + "</div>" +
      '<div class="mu">' + bn(qCountOf(curExam)) + "টি প্রশ্ন (" + numFmt(examMaxMarks(curExam)) + " নম্বর) · " + bn(curExam.duration_min) + " মি. · নেগেটিভ " + (curExam.neg_mark > 0 ? "−" + numFmt(curExam.neg_mark) : "নেই") + "</div></div>";

    const avg = rArr.length ? Math.round(rArr.reduce(function(a, r) {
      const den = +r.max_score || +r.total || 0;
      return a + (den ? Math.max(0, +r.score) / den * 100 : 0);
    }, 0) / rArr.length) : 0;
    const hi = rArr.length ? Math.round(Math.max.apply(null, rArr.map(function(r) {
      const den = +r.max_score || +r.total || 0;
      return den ? Math.max(0, +r.score) / den * 100 : 0;
    }))) : 0;
    const warnCnt = rArr.filter(function(r) { return (+r.warns || 0) > 0 || r.flagged; }).length;

    const kpis = '<div class="kpi-grid">' +
      '<div class="kpi"><div class="kpi-top"><span>জমা দিয়েছে</span>' + ic("users") + '</div><div class="kpi-val">' + (R === undefined ? "…" : bn(rArr.length)) + '</div><div class="kpi-sub">চূড়ান্ত উত্তরপত্র</div></div>' +
      '<div class="kpi em"><div class="kpi-top"><span>গড় স্কোর</span>' + ic("analytics") + '</div><div class="kpi-val">' + (R === undefined ? "…" : bn(avg) + "%") + '</div><div class="kpi-sub">নেগেটিভ মার্কসহ গড়</div></div>' +
      '<div class="kpi am"><div class="kpi-top"><span>সর্বোচ্চ স্কোর</span>' + ic("star") + '</div><div class="kpi-val">' + (R === undefined ? "…" : bn(hi) + "%") + '</div><div class="kpi-sub">শীর্ষ ফলাফল</div></div>' +
      '<div class="kpi rs"><div class="kpi-top"><span>ট্যাব-সুইচ সতর্কতা</span>' + ic("live") + '</div><div class="kpi-val">' + (R === undefined ? "…" : bn(warnCnt)) + '</div><div class="kpi-sub">ফ্ল্যাগড শিক্ষার্থী</div></div>' +
      "</div>";

    const stuClasses = collectStuClasses(rArr);
    const hasStuClsFilter = rArr.length > 0 && (stuClasses.length > 1 || (stuClasses.length === 1 && stuClasses[0].key !== "__none__"));
    const stuTools = (rArr.length && STATE.resTab === "res")
      ? '<div class="row" style="justify-content:space-between;gap:10px;margin-bottom:14px">' +
        '<div class="segs">' +
        '<button type="button" data-a="rsc" data-v="*"' + ((STATE.resStuClass || "*") === "*" && STATE.resStuFlag !== "warn" ? ' class="on"' : "") + ">সব শিক্ষার্থী (" + bn(rArr.length) + ")</button>" +
        (hasStuClsFilter ? stuClasses.map(function(c) {
          return '<button type="button" data-a="rsc" data-v="' + esc(c.key) + '"' + (STATE.resStuClass === c.key ? ' class="on"' : "") + ">" + esc(c.label) + " (" + bn(c.count) + ")</button>";
        }).join("") : "") +
        (warnCnt ? '<button type="button" data-a="rsf"' + (STATE.resStuFlag === "warn" ? ' class="on"' : "") + ">⚠ ফ্ল্যাগড (" + bn(warnCnt) + ")</button>" : "") +
        '</div><div class="row" style="gap:8px">' +
        (hasStuClsFilter ? '<button type="button" class="btn sm ' + (STATE.resGroupStu ? "" : "sec") + '" data-a="rsg">' + ic("list") + (STATE.resGroupStu ? "ক্লাস অনুযায়ী সাজানো ✓" : "ক্লাস অনুযায়ী সাজান") + "</button>" : "") +
        '<select id="res_sort" style="width:auto;min-height:36px;padding:6px 10px;font-size:0.82rem">' +
        '<option value="score_desc"' + ((STATE.resSort || "score_desc") === "score_desc" ? " selected" : "") + ">মেধাক্রম (সেরা স্কোর)</option>" +
        '<option value="time_asc"' + (STATE.resSort === "time_asc" ? " selected" : "") + ">কম সময়ে সেরা</option>" +
        '<option value="score_asc"' + (STATE.resSort === "score_asc" ? " selected" : "") + ">নম্বর কম থেকে বেশি</option>" +
        "</select></div></div>"
      : "";

    const modeTabs = '<div class="tools"><div class="sr">' + ic("sr") + '<input id="srch" type="text" placeholder="শিক্ষার্থী খুঁজুন (নাম, রোল, ইমেইল)" value="' + esc(STATE.qSearch) + '"></div>' +
      '<div class="segs"><button type="button" data-a="rtab" data-v="res"' + (STATE.resTab === "res" ? ' class="on"' : "") + ">মেধাতালিকা (" + bn(rArr.length) + ')</button>' +
      '<button type="button" data-a="rtab" data-v="q"' + (STATE.resTab === "q" ? ' class="on"' : "") + ">প্রশ্ন বিশ্লেষণ (" + bn(QST.length) + ")</button></div></div>";

    return topSel + metaStrip + kpis + modeTabs + stuTools + '<div id="res_list_wrap">' + resListInner(curExam) + "</div>";
  },

  set: function() {
    const p = STATE.portal;
    const org = '<div class="card"><div class="card-hd"><div><h2>প্রতিষ্ঠান ও শিক্ষার্থী নিরাপত্তা</h2><small>পোর্টাল পরিচিতি, ফলাফল প্রদর্শন ও অ্যান্টি-চিট নিয়ম</small></div></div><div class="card-bd">' +
      (!STATE.epV2 ? '<div class="nt" style="margin:0 0 12px">নোট: পোর্টাল সেটিংস সার্ভারে স্থায়ীভাবে সংরক্ষণ করতে Supabase-এ <code>sql/step56_exampulse_upgrade.sql</code> রান করুন।</div>' : "") +
      '<label class="lbl" for="st_name" style="margin-top:0">একাডেমি / পোর্টালের নাম</label><input id="st_name" type="text" value="' + esc(p.name) + '">' +
      '<label class="lbl" for="st_notice">শিক্ষার্থীদের জন্য সাধারণ নোটিশ</label><textarea id="st_notice" rows="2">' + esc(p.notice || "") + "</textarea>" +
      '<label class="lbl" for="st_tab">ট্যাব পরিবর্তনের সর্বোচ্চ সতর্কতা</label><input id="st_tab" type="number" min="1" max="10" value="' + (p.tab_limit || 3) + '"><div class="hint">এর সমান ট্যাব বদলালে পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হবে</div>' +
      '<label class="switch"><div><b>তাৎক্ষণিক সমাধান প্রিফারেন্স</b><small>নতুন পরীক্ষার ডিফল্ট রিভিউ মোড নির্দেশক</small></div><input type="checkbox" id="st_inst"' + (p.instant_result ? " checked" : "") + "><i></i></label>" +
      '<label class="switch"><div><b>রোল নম্বর বাধ্যতামূলক</b><small>প্রোফাইলে রোল নম্বর থাকতে হবে কি না</small></div><input type="checkbox" id="st_roll"' + (p.require_roll ? " checked" : "") + "><i></i></label>" +
      '<div class="row" style="justify-content:space-between;margin-top:16px">' +
      '<button type="button" class="btn sec sm" data-a="exp_json">' + ic("dl") + "ব্যাকআপ (JSON)</button>" +
      '<button type="button" class="btn" data-a="save_portal">সংরক্ষণ করুন</button></div></div></div>';

    const clsCard = classesAccordionHtml(true);
    return '<div class="eq-grid">' + org + "<div>" + clsCard + "</div></div>";
  }
};

function render() {
  const meta = Object.assign({}, VIEW_META[V] || VIEW_META.dash);
  if (V === "dash") meta.title = greet();
  $("nav").innerHTML = TABS.map(function(t) {
    return '<button type="button" class="nav-btn' + (t[0] === V ? " on" : "") + '" data-t="' + t[0] + '" data-tip="' + (t[1] || "") + '"' + (t[0] === V ? ' aria-current="page"' : "") + ">" + ic(t[2]) + "<span>" + t[1] + "</span></button>";
  }).join("");
  if ($("nav_set")) $("nav_set").classList.toggle("on", V === "set");

  const topActions = '<button type="button" class="btn sec sm" data-a="nq">' + ic("plus") + "<span>নতুন প্রশ্ন</span></button>" +
    '<button type="button" class="btn sm" data-a="ne">' + ic("plus") + "<span>নতুন পরীক্ষা</span></button>" +
    '<button type="button" class="ibtn navm" data-a="go_set" aria-label="পোর্টাল সেটিংস" title="পোর্টাল সেটিংস">' + ic("settings") + "</button>" +
    '<button type="button" class="ibtn navm" data-a="x_th" aria-label="থিম বদলান" title="থিম বদলান"><span class="thmi"></span></button>' +
    '<a class="ib navm" href="../" aria-label="অ্যাডমিন প্যানেলে ফিরুন" title="অ্যাডমিন প্যানেলে ফিরুন">' + ic("ext") + "</a>" +
    '<button type="button" class="ibtn navm" data-a="x_out" aria-label="লগ আউট" title="লগ আউট">' + ic("out") + "</button>";

  $("top").innerHTML = '<div class="row" style="gap:10px;min-width:0"><button type="button" class="ibtn mob-only" data-a="sb_tog" aria-label="মেনু">' + ic("menu") + '</button><div class="topbar-title"><h1 id="pg_title">' + esc(meta.title) + '</h1><p id="pg_sub">' + esc(meta.sub) + '</p></div></div><div class="topbar-actions">' + topActions + "</div>";

  const m = $("main");
  m.classList.remove("spa-in");
  m.innerHTML = (VIEWS[V] || VIEWS.dash)();
  void m.offsetWidth;
  m.classList.add("spa-in");

  const ca = $("cls_acc");
  if (ca) ca.addEventListener("toggle", function() { STATE.clsOpen = ca.open; });
  setSide(false);
  paintThemeIco();
}

function setSide(open) {
  const sb = $("sidebar"), bg = $("sb_bg");
  if (sb) sb.classList.toggle("open", !!open);
  if (bg) bg.classList.toggle("on", !!open);
}

/* ===== Modals: Exam Editor, Publish Confirm, Question Editor, Interactive Simulator, Import ===== */
function openExamModal(examId) {
  const e = examId ? getExam(examId) : null;
  const d = e || {
    title: "", audience: "public", course_id: "", class_name: "", subject: "", topic: "",
    qtype_mode: "mixed", duration_min: 30, max_attempts: 1, neg_mark: 0.25, pre_minutes: 2, review_mode: "after_end",
    shuffle_q: true, shuffle_opts: true, floor_zero: true, starts_at: "", ends_at: ""
  };
  const isCourse = d.audience === "course";
  const started = !!(e && e.published && e.starts_at && Date.parse(e.starts_at) <= nowMs() && (+e.submitted_count > 0 || examStatus(e) !== "scheduled"));
  const courseOpts = '<option value="">— কোর্স বেছে নিন —</option>' + STATE.courses.map(function(c) {
    return '<option value="' + esc(c.id) + '"' + (c.id === d.course_id ? " selected" : "") + ">" + esc(c.title) + (c.status === "draft" ? " (ড্রাফট কোর্স)" : "") + "</option>";
  }).join("");
  const clsOpts = '<option value="">সব ক্লাস</option>' + STATE.classes.map(function(c) {
    return '<option value="' + esc(c.name) + '"' + (c.name === d.class_name ? " selected" : "") + ">" + esc(c.name) + "</option>";
  }).join("");
  const subDl = '<datalist id="dl_subs">' + STATE.subjects.map(function(s) { return '<option value="' + esc(s.name) + '">'; }).join("") + "</datalist>";
  const lock = started ? " disabled" : "";
  const lockMsg = started
    ? (+e.submitted_count > 0 ? " শিক্ষার্থীরা ইতিমধ্যে জমা দিয়েছে, তাই শুরুর সময় ও সময়কাল বদলানো যাবে না (শেষের সময় বাড়ানো যাবে)।" : " পরীক্ষার শুরুর সময় পেরিয়ে গেছে — কেউ পরীক্ষা চালু করে থাকতে পারে, তাই শুরুর সময় ও সময়কাল বদলানো যাবে না (শেষের সময় বাড়ানো যাবে)।")
    : "";

  modal(
    head(e ? "পরীক্ষা সম্পাদনা" : "নতুন পরীক্ষা তৈরি") +
    '<label class="l" for="e_title">পরীক্ষার নাম</label><input id="e_title" type="text" placeholder="মডেল টেস্ট ১" value="' + esc(d.title) + '">' +
    '<label class="l" for="e_aud">কারা দিতে পারবে?</label><select id="e_aud">' +
    '<option value="public"' + (!isCourse ? " selected" : "") + ">ফ্রি পাবলিক — সাইন-ইন করা যেকোনো শিক্ষার্থী</option>" +
    '<option value="course"' + (isCourse ? " selected" : "") + ">কোর্সভিত্তিক — শুধু ওই কোর্সে ভর্তি শিক্ষার্থী</option></select>" +
    '<div id="e_course_row"' + (isCourse ? "" : ' style="display:none"') + '><label class="l" for="e_course">কোর্স</label><select id="e_course">' + courseOpts + "</select></div>" +
    '<div class="fx"><div id="e_cls_row"' + (isCourse ? ' style="display:none"' : "") + '><label class="l" for="e_cls">ক্লাস <small>(ঐচ্ছিক)</small></label><select id="e_cls">' + clsOpts + "</select></div>" +
    '<div><label class="l" for="e_sub">বিষয় / প্রশ্নপত্র <small>(ঐচ্ছিক)</small></label><input id="e_sub" type="text" list="dl_subs" value="' + esc(d.subject || "") + '">' + subDl + "</div>" +
    '<div><label class="l" for="e_qt">প্রশ্নের ধরন (প্যাটার্ন)</label><select id="e_qt"><option value="mixed"' + ((d.qtype_mode || "mixed") === "mixed" ? " selected" : "") + '>মিশ্র (সাধারণ + বহুপদী + উদ্দীপক)</option><option value="simple"' + (d.qtype_mode === "simple" ? " selected" : "") + '>শুধু সাধারণ (ক-ঘ)</option><option value="poly"' + (d.qtype_mode === "poly" ? " selected" : "") + '>শুধু বহুপদী (i, ii, iii)</option><option value="stem"' + (d.qtype_mode === "stem" ? " selected" : "") + ">শুধু উদ্দীপকভিত্তিক</option></select></div></div>" +
    '<label class="l" for="e_top">টপিক / অধ্যায় <small>(ঐচ্ছিক)</small></label><input id="e_top" type="text" value="' + esc(d.topic || "") + '">' +
    '<div class="fx"><div><label class="l" for="e_st">শুরুর সময়</label><input id="e_st" type="datetime-local" value="' + esc(toLocalInput(d.starts_at)) + '"' + lock + "></div>" +
    '<div><label class="l" for="e_dur">সময়কাল (মিনিট)</label><input id="e_dur" type="number" min="1" max="600" value="' + (d.duration_min || 30) + '"' + lock + "></div></div>" +
    '<label class="l" for="e_en">শেষের সময় <small>(এর পরে কেউ শুরু করতে পারবে না)</small></label><input id="e_en" type="datetime-local" value="' + esc(toLocalInput(d.ends_at)) + '">' +
    '<div id="e_hint"></div>' +
    '<div class="nt">পরীক্ষা শুরুর সময় নিজে থেকে খুলবে — শিক্ষক “শুরু” চাপার দরকার নেই। দেরিতে ঢুকলে টাইমার শেষের সময়ে থেমে যাবে।' + lockMsg + "</div>" +
    '<div class="fx"><div><label class="l" for="e_neg">নেগেটিভ মার্কিং</label><input id="e_neg" type="number" step="0.05" min="0" max="5" value="' + (d.neg_mark != null ? d.neg_mark : 0.25) + '"><div class="presets">' +
    [0, 0.25, 0.5, 1].map(function(v) {
      return '<button type="button" class="pre-btn' + (Number(d.neg_mark != null ? d.neg_mark : 0.25) === v ? " on" : "") + '" data-a="set_eneg" data-v="' + v + '">' + (v === 0 ? "নেই" : "−" + bn(v)) + "</button>";
    }).join("") + "</div></div>" +
    '<div><label class="l" for="e_max">সর্বোচ্চ চেষ্টা</label><input id="e_max" type="number" min="1" max="50" value="' + (d.max_attempts || 1) + '"></div></div>' +
    '<div class="fx"><div><label class="l" for="e_pre">অপেক্ষা কক্ষ (মিনিট আগে)</label><input id="e_pre" type="number" min="0" max="120" value="' + (d.pre_minutes != null ? d.pre_minutes : 2) + '"></div>' +
    '<div><label class="l" for="e_rev">উত্তর ও ব্যাখ্যা রিভিউ</label><select id="e_rev">' +
    '<option value="after_submit"' + (d.review_mode === "after_submit" ? " selected" : "") + ">জমা দেওয়ার সাথে সাথে (সতর্কতা: অন্যদের কাছে উত্তর ফাঁস হতে পারে)</option>" +
    '<option value="after_end"' + ((!d.review_mode || d.review_mode === "after_end") ? " selected" : "") + ">পরীক্ষার সময় শেষ হলে</option>" +
    '<option value="never"' + (d.review_mode === "never" ? " selected" : "") + ">কখনোই না</option></select></div></div>" +
    '<label class="tg"><span><b>প্রশ্ন এলোমেলো করুন</b><small>প্রতি শিক্ষার্থীর জন্য প্রশ্নের ক্রম আলাদা হবে</small></span><input type="checkbox" id="e_shq"' + (d.shuffle_q ? " checked" : "") + "><i></i></label>" +
    '<label class="tg"><span><b>অপশন এলোমেলো করুন</b><small>ক, খ, গ, ঘ অপশনগুলো এলোমেলো দেখাবে</small></span><input type="checkbox" id="e_sho"' + (d.shuffle_opts ? " checked" : "") + "><i></i></label>" +
    '<label class="tg"><span><b>স্কোর ০-এর নিচে নামবে না</b><small>নেগেটিভ মার্কিংয়ে মোট স্কোর ঋণাত্মক হবে না</small></span><input type="checkbox" id="e_fz"' + (d.floor_zero ? " checked" : "") + "><i></i></label>" +
    '<div class="m-err" id="m_err" role="alert" hidden></div>' +
    '<div class="mf"><button type="button" class="btn sec" data-a="cm">বাতিল</button><button type="button" class="btn" data-a="save_exam" data-id="' + esc(e ? e.id : "") + '">সংরক্ষণ করুন</button></div>'
  );

  let endAuto = !(e && e.ends_at);
  function calcEnd() {
    const sv = $("e_st").value, m = parseInt($("e_dur").value, 10) || 0;
    if (!sv) { $("e_en").value = ""; return; }
    if (m < 1) return;
    const dt = new Date(sv);
    if (isNaN(dt.getTime())) return;
    dt.setMinutes(dt.getMinutes() + m);
    $("e_en").value = toLocalInput(dt.toISOString());
  }
  function hint() {
    const sv = $("e_st").value, ev = $("e_en").value, m = parseInt($("e_dur").value, 10) || 0, h = $("e_hint");
    if (!sv || !ev || m < 1) { h.innerHTML = ""; return; }
    const w = (Date.parse(ev) - Date.parse(sv)) / 60000;
    if (w < m) h.innerHTML = '<div class="wrn">শেষের সময় শুরুর সময় + ' + bn(m) + " মিনিটের আগে — এভাবে পাবলিশ করা যাবে না।</div>";
    else if (w === m) h.innerHTML = '<div class="nt">জানালা ' + bn(m) + " মিনিট: শুরুর পরে ঢুকলে শিক্ষার্থী কম সময় পাবে।</div>";
    else h.innerHTML = '<div class="nt">শুরুর পর আরও ' + bn(Math.round(w - m)) + " মিনিট পর্যন্ত নতুন করে শুরু করা যাবে।</div>";
  }
  $("e_st").oninput = $("e_dur").oninput = function() { if (endAuto) calcEnd(); clearModalErr(); hint(); };
  $("e_en").oninput = function() { endAuto = false; clearModalErr(); hint(); };
  $("e_aud").onchange = function() {
    const c = this.value === "course";
    $("e_course_row").style.display = c ? "" : "none";
    $("e_cls_row").style.display = c ? "none" : "";
    clearModalErr();
  };
  hint();
}

function openPublishConfirm(ex) {
  const whoTxt = ex.audience === "course"
    ? "“" + esc(ex.course_title || "") + "” কোর্সের ভর্তি শিক্ষার্থীরা"
    : (ex.class_name ? "শুধু <b>“" + esc(ex.class_name) + "”</b> ক্লাসের সাইন-ইন করা শিক্ষার্থীরা" : "সাইন-ইন করা সব ক্লাসের শিক্ষার্থীরা");
  modal(
    head("পরীক্ষা পাবলিশ করবেন?") +
    '<div class="pub-box"><h3>' + esc(ex.title) + '</h3>' +
    '<p class="mu" style="margin:4px 0 0">পাবলিশ করলে ' + whoTxt + " ড্যাশবোর্ডের পরীক্ষা পাতায় এটি দেখতে পাবে।</p></div>" +
    '<dl class="cf"><dt>কারা দেবে</dt><dd>' + (ex.audience === "course" ? esc(ex.course_title || "কোর্স এক্সাম") : (ex.class_name ? "পাবলিক · শুধু " + esc(ex.class_name) : "পাবলিক · সব ক্লাস")) + "</dd>" +
    "<dt>প্রশ্ন ও নম্বর</dt><dd>" + bn(qCountOf(ex)) + "টি (" + numFmt(examMaxMarks(ex)) + " নম্বর · " + esc(qTypeSummary(ex)) + ")</dd>" +
    "<dt>শুরু</dt><dd>" + fmtDate(ex.starts_at) + "</dd><dt>শেষ</dt><dd>" + fmtDate(ex.ends_at) + "</dd>" +
    "<dt>সময়কাল</dt><dd>" + bn(ex.duration_min) + " মিনিট · নেগেটিভ " + (ex.neg_mark > 0 ? "−" + numFmt(ex.neg_mark) : "নেই") + "</dd></dl>" +
    '<div class="fx" style="margin-top:12px"><div><label class="l" for="p_neg" style="margin-top:0">নেগেটিভ মার্ক সমন্বয় (ঐচ্ছিক)</label><input id="p_neg" type="number" step="0.05" min="0" max="5" value="' + (ex.neg_mark != null ? ex.neg_mark : 0) + '"><div class="presets">' +
    [0, 0.25, 0.5, 1].map(function(v) {
      return '<button type="button" class="pre-btn' + (Number(ex.neg_mark || 0) === v ? " on" : "") + '" data-a="set_pneg" data-v="' + v + '">' + (v === 0 ? "নেই" : "−" + bn(v)) + "</button>";
    }).join("") + '</div></div><div><label class="l" for="p_shq" style="margin-top:0">অন্যান্য</label>' +
    '<label class="tg" style="padding:6px 0"><span><b>প্রশ্ন এলোমেলো</b></span><input type="checkbox" id="p_shq"' + (ex.shuffle_q ? " checked" : "") + "><i></i></label>" +
    '<label class="tg" style="padding:6px 0"><span><b>ন্যূনতম স্কোর ০</b></span><input type="checkbox" id="p_fz"' + (ex.floor_zero ? " checked" : "") + "><i></i></label></div></div>" +
    '<div class="m-err" id="m_err" role="alert" hidden></div>' +
    '<div class="mf"><button type="button" class="btn sec" data-a="cm">বাতিল</button><button type="button" class="btn ok" data-a="pub_ok" data-id="' + esc(ex.id) + '">' + ic("send") + "পাবলিশ করুন</button></div>"
  );
}

let Q_EDIT = { id: null, exam_id: "", qtype: "simple", marks: 1, neg_mark: "", stem: "", stmts: ["", "", ""], qtext: "", correct: 0, opts: ["", "", "", ""], topic: "", explanation: "", pos: "" };
function syncQModalFields() {
  if ($("f_ex")) Q_EDIT.exam_id = $("f_ex").value;
  if ($("f_qtype")) Q_EDIT.qtype = $("f_qtype").value;
  if ($("f_q")) Q_EDIT.qtext = $("f_q").value;
  if ($("f_mk")) Q_EDIT.marks = $("f_mk").value;
  if ($("f_neg")) Q_EDIT.neg_mark = $("f_neg").value;
  if ($("f_stem")) Q_EDIT.stem = $("f_stem").value;
  if ($("f_st0")) Q_EDIT.stmts = [0, 1, 2].map(function(i) { return $("f_st" + i) ? $("f_st" + i).value : ""; });
  if ($("f_top")) Q_EDIT.topic = $("f_top").value;
  if ($("f_pos")) Q_EDIT.pos = $("f_pos").value;
  if ($("f_e")) Q_EDIT.explanation = $("f_e").value;
  for (let k = 0; k < Q_EDIT.opts.length; k++) {
    const el = $("f_o" + k);
    if (el) Q_EDIT.opts[k] = el.value;
  }
}

function drawQuestionModal(isNew) {
  const examId = Q_EDIT.exam_id || (getExam(STATE.activeExamId) ? STATE.activeExamId : (STATE.exams[0] ? STATE.exams[0].id : ""));
  const curExam = getExam(examId) || STATE.exams[0];
  let extra = "";
  if (Q_EDIT.qtype === "stem") {
    extra = '<label class="l" for="f_stem">উদ্দীপক (অভিন্ন তথ্য / অনুচ্ছেদ)</label><textarea id="f_stem" rows="2" placeholder="যেমন: p - q = 5 এবং pq = 6 দুটি বীজগাণিতিক শর্ত...">' + esc(Q_EDIT.stem) + "</textarea>";
  } else if (Q_EDIT.qtype === "poly") {
    extra = '<label class="l">বিবৃতি (i, ii, iii)</label>' +
      [0, 1, 2].map(function(i) {
        return '<div class="row" style="margin-bottom:6px;flex-wrap:nowrap"><b style="width:26px">' + ROM[i] + '</b><input id="f_st' + i + '" type="text" style="flex:1" placeholder="বিবৃতি ' + ROM[i] + (i === 2 ? ' (ঐচ্ছিক ৩য় বিবৃতি)' : '') + '" value="' + esc(Q_EDIT.stmts[i] || "") + '"></div>';
      }).join("");
  }

  function renderOptRows() {
    const wrap = $("q_opts_wrap");
    if (!wrap) return;
    wrap.innerHTML = Q_EDIT.opts.map(function(val, j) {
      return '<div class="or"><button type="button" class="bb big' + (Q_EDIT.correct === j ? " on" : "") + '" data-a="ca" data-j="' + j + '" aria-label="সঠিক উত্তর ' + (LET[j] || j + 1) + '">' + (LET[j] || bn(j + 1)) + '</button><input id="f_o' + j + '" type="text" placeholder="অপশন ' + (LET[j] || bn(j + 1)) + '" value="' + esc(val || "") + '">' +
        (Q_EDIT.opts.length > 2 ? '<button type="button" class="ibtn d" data-a="rm_opt" data-j="' + j + '" title="অপশন মুছুন" aria-label="অপশন ' + (LET[j] || j + 1) + ' মুছুন">' + ic("x") + "</button>" : "") + "</div>";
    }).join("") + (Q_EDIT.opts.length < 6 ? '<button type="button" class="btn sec sm" data-a="add_opt">+ অপশন যোগ করুন</button>' : "");
  }

  modal(
    head(!isNew ? "প্রশ্ন সম্পাদনা" : "নতুন প্রশ্ন (" + esc(curExam ? curExam.title : "") + ")") +
    '<div class="fx"><div><label class="l" for="f_ex" style="margin-top:0">পরীক্ষা</label><select id="f_ex">' +
    STATE.exams.map(function(e) { return '<option value="' + esc(e.id) + '"' + (e.id === examId ? " selected" : "") + ">" + esc(e.title) + "</option>"; }).join("") +
    '</select></div><div><label class="l" for="f_qtype" style="margin-top:0">প্রশ্নের ধরন (বোর্ড প্যাটার্ন)</label><select id="f_qtype">' +
    '<option value="simple"' + (Q_EDIT.qtype === "simple" ? " selected" : "") + ">" + QTYPE_LBL.simple + "</option>" +
    '<option value="poly"' + (Q_EDIT.qtype === "poly" ? " selected" : "") + ">" + QTYPE_LBL.poly + "</option>" +
    '<option value="stem"' + (Q_EDIT.qtype === "stem" ? " selected" : "") + ">" + QTYPE_LBL.stem + "</option></select></div></div>" +
    '<div class="fx"><div><label class="l" for="f_mk">সঠিক উত্তরে নম্বর</label><input id="f_mk" type="number" min="0.25" max="100" step="0.25" value="' + esc(Q_EDIT.marks) + '"></div>' +
    '<div><label class="l" for="f_neg">এই প্রশ্নের নেগেটিভ (ঐচ্ছিক)</label><input id="f_neg" type="number" min="0" max="50" step="0.05" value="' + esc(Q_EDIT.neg_mark) + '" placeholder="খালি রাখলে পরীক্ষার নিয়ম"></div></div>' +
    extra +
    '<label class="l" for="f_q">প্রশ্ন</label><textarea id="f_q" rows="2" placeholder="' + (Q_EDIT.qtype === "poly" ? "উপরের তথ্য অনুযায়ী নিচের কোনটি সঠিক?" : "প্রশ্ন লিখুন") + '">' + esc(Q_EDIT.qtext) + "</textarea>" +
    '<label class="l">অপশন <small>— সঠিক উত্তরের (ক/খ/গ/ঘ) বাটনে ট্যাপ করুন</small></label><div id="q_opts_wrap"></div>' +
    '<div class="fx"><div><label class="l" for="f_top">টপিক <small>(ঐচ্ছিক)</small></label><input id="f_top" type="text" value="' + esc(Q_EDIT.topic) + '"></div>' +
    '<div><label class="l" for="f_pos">ক্রম (Position)</label><input id="f_pos" type="number" min="1" value="' + esc(Q_EDIT.pos) + '"></div></div>' +
    '<label class="l" for="f_e">ব্যাখ্যা <small>(ঐচ্ছিক, রিভিউতে দেখানো হবে)</small></label><textarea id="f_e" rows="2">' + esc(Q_EDIT.explanation) + "</textarea>" +
    '<div class="m-err" id="m_err" role="alert" hidden></div>' +
    '<div class="mf"><button type="button" class="btn sec" data-a="cm">বাতিল</button>' +
    (isNew ? '<button type="button" class="btn sec" id="sv_q_next" data-a="sq" data-next="1">সংরক্ষণ ও আরেকটি</button>' : "") +
    '<button type="button" class="btn" id="sv_q" data-a="sq">সংরক্ষণ করুন</button></div>'
  );
  renderOptRows();
  window._renderOptRows = renderOptRows;
}

function openQuestionModal(qId, optExamId) {
  let targetExamId = optExamId || (STATE.activeExamId !== "__all__" ? STATE.activeExamId : (STATE.exams[0] ? STATE.exams[0].id : ""));
  if (!targetExamId) { toast("আগে একটি পরীক্ষা তৈরি করুন", "warn"); return; }
  const curExam = getExam(targetExamId) || STATE.exams[0];
  let qs = STATE.questionsByExam[curExam.id] || [];
  let q = qId ? qs.filter(function(x) { return x.id === qId; })[0] : null;
  if (!q && qId && STATE.allQuestions) q = STATE.allQuestions.filter(function(x) { return x.id === qId; })[0] || null;
  const opts = q ? q.options.slice() : ["", "", "", ""];
  while (opts.length < 2) opts.push("");
  let corr = q ? Number(q.correct || 0) : 0;
  if (corr < 0 || corr >= opts.length) corr = 0;

  Q_EDIT = {
    id: q ? q.id : null,
    exam_id: q ? q.exam_id : curExam.id,
    qtype: q ? (q.qtype || "simple") : "simple",
    marks: q && q.marks != null ? String(q.marks) : "1",
    neg_mark: q && q.neg_mark !== null && q.neg_mark !== undefined ? String(q.neg_mark) : "",
    stem: q ? (q.stem || "") : "",
    stmts: q && Array.isArray(q.stmts) && q.stmts.length ? [q.stmts[0] || "", q.stmts[1] || "", q.stmts[2] || ""] : ["", "", ""],
    qtext: q ? (q.q || "") : "",
    correct: corr,
    opts: opts,
    topic: q ? (q.topic || "") : (curExam.topic || ""),
    explanation: q ? (q.explanation || "") : "",
    pos: q ? String(q.pos || 1) : String((STATE.questionsByExam[curExam.id] || []).length + 1)
  };
  drawQuestionModal(!q);
}

/* Interactive Exam Simulator (with Server Questions + Per-Question Negative Marks) */
let pvTimer = 0;
setOnModalClose(function() { clearInterval(pvTimer); pvTimer = 0; });

function openPreview(examId) {
  const ex = getExam(examId);
  if (!ex) return;
  const fetcher = STATE.epV2
    ? rpc("admin_preview_exam", { p_exam: examId }).then(function(r) { return r && Array.isArray(r.questions) ? r.questions : []; })
    : (STATE.questionsByExam[examId] ? Promise.resolve(STATE.questionsByExam[examId]) : loadQuestions(examId));

  fetcher.then(function(qs) {
    if (!qs || !qs.length) { toast("টেস্ট করার জন্য আগে কমপক্ষে ১টি প্রশ্ন যোগ করুন", "warn"); return; }
    let idx = 0, pick = {}, secLeft = (ex.duration_min || 10) * 60, submitted = false;

    function draw() {
      if (submitted) {
        let right = 0, wrong = 0, skip = 0, negDed = 0, raw = 0, maxM = 0;
        qs.forEach(function(q) {
          const m = Number(q.marks) || 1;
          maxM += m;
          const u = pick[q.id];
          if (u === undefined) { skip++; return; }
          if (u === Number(q.correct)) { right++; raw += m; }
          else { wrong++; const n = qNegOf(q, ex); negDed += n; raw -= n; }
        });
        let score = ex.floor_zero ? Math.max(0, raw) : raw;
        score = Math.round(score * 100) / 100;
        negDed = Math.round(negDed * 100) / 100;
        const pct = maxM ? Math.max(0, Math.round(score / maxM * 100)) : 0;

        const reviewHtml = '<div style="text-align:center;padding:16px;background:var(--surface-2);border-radius:12px;margin-bottom:14px">' +
          '<span class="badge soon">সিমুলেশন ফলাফল</span>' +
          '<div style="font-size:1.85rem;font-weight:800;margin:6px 0">' + numFmt(score) + " / " + numFmt(maxM) + " (" + bn(pct) + '%)</div>' +
          '<div class="hint">সঠিক: ' + bn(right) + " · ভুল: " + bn(wrong) + " · বাদ: " + bn(skip) + " · নেগেটিভ কাটা: −" + numFmt(negDed) + "</div></div>" +
          qs.map(function(q, i) {
            const u = pick[q.id], okAns = u === Number(q.correct);
            return '<div style="padding:10px 0;border-bottom:1px solid var(--border);font-size:.88rem"><b>' + bn(i + 1) + ". " + esc(q.q) + "</b>" +
              renderQExtraHtml(q) +
              '<div style="margin-top:4px">সঠিক উত্তর: <b style="color:var(--emerald)">' + (LET[q.correct] || bn(q.correct + 1)) + ". " + esc(q.options[q.correct] || "") + "</b>" +
              (u !== undefined && !okAns ? ' · আপনার উত্তর: <b style="color:var(--rose)">' + (LET[u] || bn(u + 1)) + ". " + esc(q.options[u] || "") + "</b>" : "") + "</div>" +
              (q.explanation ? '<div class="hint">ব্যাখ্যা: ' + esc(q.explanation) + "</div>" : "") + "</div>";
          }).join("");
        modal(head("ফলাফল: " + ex.title) + reviewHtml + '<div class="mf"><button type="button" class="btn" data-a="cm">বন্ধ করুন</button></div>');
        return;
      }

      const q = qs[idx], mm = Math.floor(secLeft / 60), ss = secLeft % 60;
      const pills = '<div class="pv-pills">' + qs.map(function(qq, i) {
        return '<button type="button" class="pv-pill' + (i === idx ? " cur" : "") + (pick[qq.id] !== undefined ? " ans" : "") + '" data-pvi="' + i + '">' + bn(i + 1) + "</button>";
      }).join("") + "</div>";

      modal(
        head("শিক্ষার্থী টেস্ট মোড: " + ex.title) +
        '<div class="row" style="justify-content:space-between;margin-bottom:10px"><div class="row" style="gap:6px">' +
        '<span class="badge soon">প্রশ্ন ' + bn(idx + 1) + "/" + bn(qs.length) + "</span>" +
        '<span class="badge draft">' + (QTYPE_SHORT[q.qtype || "simple"] || "সাধারণ") + "</span>" +
        '<span class="badge live">+' + numFmt(q.marks || 1) + " / −" + numFmt(qNegOf(q, ex)) + "</span></div>" +
        '<span class="badge live" id="pv_tm">' + bn(mm) + ":" + bn(("0" + ss).slice(-2)) + "</span></div>" +
        pills + renderQExtraHtml(q) +
        '<p style="font-weight:700;margin:8px 0 12px">' + esc(q.q) + "</p>" +
        q.options.map(function(o, j) {
          return '<button type="button" class="pv-opt' + (pick[q.id] === j ? " sel" : "") + '" data-pv="' + j + '"><b>' + (LET[j] || bn(j + 1)) + ".</b><span>" + esc(o) + "</span></button>";
        }).join("") +
        '<div class="mf"><button type="button" class="btn sec" id="pvp"' + (idx === 0 ? " disabled" : "") + ">আগের</button>" +
        (idx < qs.length - 1 ? '<button type="button" class="btn sec" id="pvn">পরের</button>' : "") +
        '<button type="button" class="btn ok" id="pvsub">জমা দিন</button></div>'
      );

      document.querySelectorAll("[data-pv]").forEach(function(el) { el.onclick = function() { pick[q.id] = +el.dataset.pv; draw(); }; });
      document.querySelectorAll("[data-pvi]").forEach(function(el) { el.onclick = function() { idx = +el.dataset.pvi; draw(); }; });
      if ($("pvp")) $("pvp").onclick = function() { idx--; draw(); };
      if ($("pvn")) $("pvn").onclick = function() { idx++; draw(); };
      if ($("pvsub")) $("pvsub").onclick = function() { clearInterval(pvTimer); pvTimer = 0; submitted = true; draw(); };
    }
    draw();
    pvTimer = setInterval(function() {
      secLeft = Math.max(0, secLeft - 1);
      const el = $("pv_tm");
      if (el) el.textContent = bn(Math.floor(secLeft / 60)) + ":" + bn(("0" + (secLeft % 60)).slice(-2));
      if (secLeft === 0) { clearInterval(pvTimer); pvTimer = 0; submitted = true; draw(); }
    }, 1000);
  }).catch(function(e) { toast(trErr(e), "err"); });
}

function openImportModal() {
  let curExam = getExam(STATE.activeExamId) || STATE.exams[0];
  if (!curExam) { toast("আগে একটি পরীক্ষা তৈরি করুন", "warn"); return; }
  STATE.importRows = [];
  STATE.importBad = [];
  modal(
    head("স্প্রেডশিট (.xlsx / .csv) থেকে প্রশ্ন ইমপোর্ট") +
    '<div class="pub-box" style="font-size:.82rem;line-height:1.55">' +
    "পরীক্ষা: <b>" + esc(curExam.title) + "</b><br>" +
    "<b>সাধারণ কলাম:</b> <code>Question, A, B, C, D, Answer, Explanation, Topic</code><br>" +
    "<b>৩-প্যাটার্ন কলাম:</b> <code>Type, StemOrStatements, Question, ক, খ, গ, ঘ, Answer, Marks, NegMark, Explanation, Topic</code>" +
    '</div><div class="row" style="margin-bottom:12px">' +
    '<button type="button" class="btn sec sm" data-a="dl_tpl">' + ic("dl") + "নমুনা CSV (৩ ধরন)</button>" +
    '<button type="button" class="btn sec sm" data-a="dl_tpl_simple">' + ic("dl") + "নমুনা CSV (সাধারণ)</button></div>" +
    '<label class="dz" for="imp_file">Excel (.xlsx) বা CSV ফাইল বেছে নিন</label><input id="imp_file" type="file" accept=".xlsx,.xls,.csv" hidden>' +
    '<div id="imp_pv" class="mu" style="margin-top:12px">ফাইল বেছে নিলে এখানে প্রশ্নের ধরনসহ প্রিভিউ দেখা যাবে।</div>' +
    '<div class="m-err" id="m_err" role="alert" hidden></div>' +
    '<div class="mf"><button type="button" class="btn sec" data-a="cm">বাতিল</button><button type="button" class="btn" id="imp_go" data-a="do_import" disabled>ইমপোর্ট করুন</button></div>'
  );
}

function confirmBox(title, msg, action, id, label, danger) {
  modal(head(title) + '<p class="mu" style="margin-top:0">' + msg + "</p>" +
    '<div class="mf"><button type="button" class="btn sec" data-a="cm">বাতিল</button><button type="button" class="btn' + (danger ? " danger" : "") + '"' +
    ' data-a="' + action + '" data-id="' + esc(id) + '">' + esc(label) + "</button></div>");
}

function setPublished(id, on, extraPatch) {
  const body = Object.assign({ published: !!on }, extraPatch || {});
  return api("PATCH", "/rest/v1/mcq_exams?id=eq." + encodeURIComponent(id), body).then(function() {
    toast(on ? "পরীক্ষা পাবলিশ হয়েছে ✓" : "পরীক্ষা ড্রাফটে ফিরেছে", on ? "ok" : "info");
    return loadAll();
  }).catch(function(err) { toast(trErr(err), "err"); });
}

function doLogout() {
  loadSess();
  const sess = getSess();
  const t = sess && sess.t;
  if (t) rawReq("POST", "/auth/v1/logout", null, t).catch(function() {});
  clearSess();
  location.replace("../");
}

/* ===== Event Delegation ===== */
document.addEventListener("click", function(e) {
  if (e.target.id === "ov") { closeM(); return; }
  if (e.target.id === "sb_bg") { setSide(false); return; }

  const tb = e.target.closest("[data-t]");
  if (tb) {
    V = tb.dataset.t;
    STATE.qSearch = "";
    render();
    if (V === "res" && STATE.resExamId && !STATE.resLoading[STATE.resExamId]) loadResults(STATE.resExamId, true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  const b = e.target.closest("[data-a]");
  if (!b) return;
  const a = b.dataset.a;

  if (a === "cm") return closeM();
  if (a === "sb_tog") return setSide(!$("sidebar").classList.contains("open"));
  if (a === "go_set") { V = "set"; render(); return; }
  if (a === "reload") { loadAll(); return; }
  if (a === "x_out") { doLogout(); return; }
  if (a === "x_th") { toggleTheme(); return; }
  if (a === "set_eneg") {
    if ($("e_neg")) $("e_neg").value = b.dataset.v;
    document.querySelectorAll("[data-a=set_eneg]").forEach(function(el) { el.classList.toggle("on", el === b); });
    return;
  }
  if (a === "set_pneg") {
    if ($("p_neg")) $("p_neg").value = b.dataset.v;
    document.querySelectorAll("[data-a=set_pneg]").forEach(function(el) { el.classList.toggle("on", el === b); });
    return;
  }

  // Class & Subject CRUD
  if (a === "nc") {
    modal(head("নতুন ক্লাস / ব্যাচ") + '<label class="l" for="c_nm">ক্লাসের নাম</label><input id="c_nm" type="text" placeholder="SSC 2027">' +
      '<div class="nt">টিপস: শিক্ষার্থীরা যেন প্রোফাইলে এই ক্লাসটি বেছে নিতে পারে, সেজন্য মূল অ্যাডমিন প্যানেলের ব্যাচ তালিকাতেও ঠিক একই নাম রাখুন।</div>' +
      '<div class="m-err" id="m_err" role="alert" hidden></div>' +
      '<div class="mf"><button type="button" class="btn sec" data-a="cm">বাতিল</button><button type="button" class="btn" data-a="save_cls">সংরক্ষণ</button></div>');
    return;
  }
  if (a === "save_cls") {
    const nm = ($("c_nm") && $("c_nm").value || "").trim();
    if (!nm) return modalErr("ক্লাসের নাম লিখুন");
    clearModalErr();
    withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
      return api("POST", "/rest/v1/mcq_classes", { name: nm, sort: STATE.classes.length + 1 }).then(function() {
        closeM(); toast("ক্লাস যোগ হয়েছে ✓", "ok"); return loadAll();
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }
  if (a === "dc") {
    const cnm = b.dataset.nm || "এই ক্লাস";
    confirmBox("ক্লাসটি মুছবেন?", "“" + esc(cnm) + "” এবং এর অধীনের সব বিষয় মুছে যাবে। আগে তৈরি করা পরীক্ষায় লেখা থাকলে সেটি থেকে যাবে।", "dc_ok", b.dataset.id, "মুছুন", true);
    return;
  }
  if (a === "dc_ok") {
    const dcid = b.dataset.id;
    withBusy(b, "মুছছে...", function() {
      return api("DELETE", "/rest/v1/mcq_classes?id=eq." + encodeURIComponent(dcid)).then(function() {
        closeM(); toast("ক্লাস মুছে ফেলা হয়েছে"); return loadAll();
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }
  if (a === "ns") {
    const scid = b.dataset.cid;
    modal(head("নতুন বিষয় / প্রশ্নপত্র") + '<label class="l" for="s_nm">বিষয়ের নাম</label><input id="s_nm" type="text" placeholder="বীজগণিত">' +
      '<div class="m-err" id="m_err" role="alert" hidden></div>' +
      '<div class="mf"><button type="button" class="btn sec" data-a="cm">বাতিল</button><button type="button" class="btn" data-a="save_sub" data-cid="' + esc(scid) + '">সংরক্ষণ</button></div>');
    return;
  }
  if (a === "save_sub") {
    const snm = ($("s_nm") && $("s_nm").value || "").trim();
    if (!snm) return modalErr("বিষয়ের নাম লিখুন");
    clearModalErr();
    const scid2 = b.dataset.cid;
    withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
      return api("POST", "/rest/v1/mcq_subjects", { class_id: scid2, name: snm, sort: STATE.subjects.length + 1 }).then(function() {
        closeM(); toast("বিষয় যোগ হয়েছে ✓", "ok"); return loadAll();
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }
  if (a === "ds") {
    confirmBox("বিষয়টি মুছবেন?", "“" + esc(b.dataset.nm || "এই বিষয়") + "” তালিকা থেকে মুছে যাবে।", "ds_ok", b.dataset.id, "মুছুন", true);
    return;
  }
  if (a === "ds_ok") {
    const dsid = b.dataset.id;
    withBusy(b, "মুছছে...", function() {
      return api("DELETE", "/rest/v1/mcq_subjects?id=eq." + encodeURIComponent(dsid)).then(function() {
        closeM(); toast("বিষয় মুছে ফেলা হয়েছে"); return loadAll();
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }

  // Exam CRUD & Duplicate & Preview & Publish
  if (a === "ne") return openExamModal(null);
  if (a === "ee") return openExamModal(b.dataset.id);
  if (a === "save_exam") {
    const title = ($("e_title") && $("e_title").value || "").trim();
    if (!title) return modalErr("পরীক্ষার নাম দিন");
    const aud = $("e_aud").value === "course" ? "course" : "public";
    const courseId = aud === "course" ? $("e_course").value : "";
    if (aud === "course" && !courseId) return modalErr("কোর্সভিত্তিক পরীক্ষার জন্য একটি কোর্স বেছে নিন");
    const dur = parseInt($("e_dur").value, 10) || 0;
    if (dur < 1 || dur > 600) return modalErr("সময়কাল ১ থেকে ৬০০ মিনিটের মধ্যে দিন");
    const neg = Math.max(0, Math.min(5, parseFloat($("e_neg").value) || 0));
    const maxAtt = Math.max(1, Math.min(50, parseInt($("e_max").value, 10) || 1));
    const preMin = Math.max(0, Math.min(120, parseInt($("e_pre").value, 10) || 0));
    const stVal = $("e_st").value, enVal = $("e_en").value;
    let stIso = null, enIso = null;
    if (enVal && !stVal) return modalErr("শুরুর সময় দিন");
    if (stVal) {
      const sd = new Date(stVal);
      if (isNaN(sd.getTime())) return modalErr("শুরুর সময় সঠিক নয়");
      stIso = sd.toISOString();
      const ed = enVal ? new Date(enVal) : new Date(sd.getTime() + dur * 60000);
      if (isNaN(ed.getTime())) return modalErr("শেষের সময় সঠিক নয়");
      enIso = ed.toISOString();
      if (ed.getTime() < sd.getTime() + dur * 60000) return modalErr("শেষের সময় শুরুর সময় + সময়কালের পরে হতে হবে");
    }
    const payload = {
      title: title,
      audience: aud,
      course_id: aud === "course" ? courseId : null,
      class_name: aud === "public" ? ($("e_cls").value.trim() || null) : null,
      subject: $("e_sub").value.trim() || null,
      topic: $("e_top").value.trim() || null,
      duration_min: dur,
      max_attempts: maxAtt,
      neg_mark: neg,
      pre_minutes: preMin,
      review_mode: $("e_rev").value,
      shuffle_q: $("e_shq").checked,
      shuffle_opts: $("e_sho").checked,
      floor_zero: $("e_fz").checked,
      starts_at: stIso,
      ends_at: enIso
    };
    if (STATE.epV2 && $("e_qt")) payload.qtype_mode = $("e_qt").value;
    const eid = b.dataset.id;
    const cur = eid ? getExam(eid) : null;
    if (cur && $("e_st").disabled) { delete payload.starts_at; delete payload.duration_min; }
    clearModalErr();
    withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
      const prevIds = {};
      if (!eid) STATE.exams.forEach(function(ex) { prevIds[ex.id] = 1; });
      const p = eid
        ? api("PATCH", "/rest/v1/mcq_exams?id=eq." + encodeURIComponent(eid), payload)
        : api("POST", "/rest/v1/mcq_exams", Object.assign({ published: false }, payload), "return=representation");
      return p.then(function(ret) {
        const created = (!eid && Array.isArray(ret) && ret[0] && ret[0].id) ? ret[0].id : (!eid && ret && ret.id ? ret.id : "");
        if (created) STATE.activeExamId = created;
        closeM(); toast("পরীক্ষা সংরক্ষিত হয়েছে ✓", "ok");
        return loadAll().then(function() {
          if (!eid && !created) {
            const added = STATE.exams.filter(function(ex) { return !prevIds[ex.id] && ex.title === title; })[0];
            if (added) { STATE.activeExamId = added.id; render(); }
          }
        });
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }

  if (a === "pub") {
    const ex = getExam(b.dataset.id);
    if (!ex) return;
    if (ex.published) {
      if (examStatus(ex) === "running") {
        confirmBox("চলমান পরীক্ষা আনপাবলিশ করবেন?", "আনপাবলিশ করলে নতুন কোনো শিক্ষার্থী পরীক্ষা শুরু করতে পারবে না। যারা এখন দিচ্ছে তারা শেষ করতে পারবে।", "unpub_ok", ex.id, "আনপাবলিশ করুন", true);
      } else {
        setPublished(ex.id, false);
      }
      return;
    }
    if (!qCountOf(ex)) return toast("প্রশ্ন ছাড়া পাবলিশ করা যাবে না — আগে প্রশ্ন যোগ করুন", "warn");
    if (!ex.starts_at || !ex.ends_at) { toast("পাবলিশ করতে আগে শুরু ও শেষের সময় ঠিক করুন", "warn"); return openExamModal(ex.id); }
    if (ex.audience === "course" && !ex.course_id) { toast("কোর্সভিত্তিক পরীক্ষার জন্য একটি কোর্স বেছে নিন", "warn"); return openExamModal(ex.id); }
    if (Date.parse(ex.ends_at) <= nowMs()) { toast("শেষের সময় পেরিয়ে গেছে — নতুন সময় দিন", "warn"); return openExamModal(ex.id); }
    openPublishConfirm(ex);
    return;
  }
  if (a === "pub_ok") {
    const ex = getExam(b.dataset.id);
    const patch = {};
    if (ex) {
      const pNeg = $("p_neg") ? Math.max(0, Math.min(5, parseFloat($("p_neg").value) || 0)) : ex.neg_mark;
      const pShq = $("p_shq") ? $("p_shq").checked : ex.shuffle_q;
      const pFz = $("p_fz") ? $("p_fz").checked : ex.floor_zero;
      if (pNeg !== Number(ex.neg_mark || 0)) patch.neg_mark = pNeg;
      if (pShq !== !!ex.shuffle_q) patch.shuffle_q = pShq;
      if (pFz !== !!ex.floor_zero) patch.floor_zero = pFz;
    }
    closeM();
    setPublished(b.dataset.id, true, patch);
    return;
  }
  if (a === "unpub_ok") { closeM(); setPublished(b.dataset.id, false); return; }

  if (a === "dup_ex") {
    const src = getExam(b.dataset.id);
    if (!src) return;
    withBusy(b, "কপি হচ্ছে...", function() {
      if (STATE.epV2) {
        return rpc("admin_duplicate_exam", { p_exam: src.id }).then(function(res) {
          if (res && res.id) STATE.activeExamId = res.id;
          toast("পরীক্ষা ও " + bn((res && res.copied_questions) || 0) + "টি প্রশ্ন কপি হয়েছে ✓", "ok");
          return loadAll();
        }).catch(function(err) { toast(trErr(err), "err"); });
      }
      // Fallback before step56: create draft copy + copy questions via REST + admin_import_questions
      const copyBody = {
        title: src.title.slice(0, 180) + " (কপি)",
        audience: src.audience || "public",
        course_id: src.audience === "course" ? src.course_id : null,
        class_name: src.audience !== "course" ? src.class_name : null,
        subject: src.subject || null,
        topic: src.topic || null,
        duration_min: src.duration_min || 30,
        max_attempts: src.max_attempts || 1,
        neg_mark: src.neg_mark != null ? src.neg_mark : 0.25,
        pre_minutes: src.pre_minutes != null ? src.pre_minutes : 2,
        review_mode: src.review_mode || "after_end",
        shuffle_q: !!src.shuffle_q,
        shuffle_opts: !!src.shuffle_opts,
        floor_zero: !!src.floor_zero,
        published: false,
        starts_at: null,
        ends_at: null
      };
      return Promise.all([
        api("POST", "/rest/v1/mcq_exams", copyBody, "return=representation"),
        STATE.questionsByExam[src.id] ? Promise.resolve(STATE.questionsByExam[src.id]) : loadQuestions(src.id)
      ]).then(function(pair) {
        const ret = pair[0], srcQs = pair[1] || [];
        const newId = Array.isArray(ret) && ret[0] ? ret[0].id : (ret && ret.id ? ret.id : "");
        if (!newId) throw new Error("নতুন পরীক্ষা তৈরি করা যায়নি");
        STATE.activeExamId = newId;
        if (!srcQs.length) return { n: 0 };
        return rpc("admin_import_questions", {
          p_exam: newId,
          p_rows: srcQs.map(function(q) {
            return { q: q.q, options: q.options, correct: q.correct, explanation: q.explanation || null, topic: q.topic || null };
          })
        }).then(function() { return { n: srcQs.length }; });
      }).then(function(r) {
        toast("পরীক্ষা ও " + bn(r.n || 0) + "টি প্রশ্ন কপি হয়েছে ✓", "ok");
        return loadAll();
      }).catch(function(err) { toast(trErr(err), "err"); });
    });
    return;
  }

  if (a === "pv_ex") { openPreview(b.dataset.id); return; }

  if (a === "de") {
    const dx = getExam(b.dataset.id);
    if (!dx) return;
    const nSub = +dx.submitted_count || 0;
    if (nSub > 0) {
      modal(head("মুছে ফেলা যাবে না") + '<p class="mu" style="margin-top:0">এই পরীক্ষায় ' + bn(nSub) + " জনের ফলাফল আছে, তাই মুছে ফেলা যাবে না। চাইলে এটি আনপাবলিশ করে রাখুন।</p>" +
        '<div class="mf"><button type="button" class="btn" data-a="cm">ঠিক আছে</button></div>');
    } else {
      confirmBox("পরীক্ষাটি মুছবেন?", "“" + esc(dx.title) + "” এবং এর সব প্রশ্ন মুছে যাবে। এটি ফেরানো যাবে না।", "de_ok", dx.id, "মুছুন", true);
    }
    return;
  }
  if (a === "de_ok") {
    const did = b.dataset.id;
    withBusy(b, "মুছছে...", function() {
      return api("DELETE", "/rest/v1/mcq_exams?id=eq." + encodeURIComponent(did)).then(function() {
        closeM(); toast("পরীক্ষা মুছে ফেলা হয়েছে"); return loadAll();
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }

  if (a === "gores") {
    STATE.resExamId = b.dataset.id;
    STATE.resOverview = false;
    STATE.resTab = "res";
    STATE.resStuClass = "*";
    STATE.resStuFlag = "all";
    STATE.qSearch = "";
    V = "res";
    render();
    loadResults(STATE.resExamId, true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (a === "ef") { STATE.audFilter = b.dataset.c; render(); return; }
  if (a === "clsf") { STATE.exClassFilter = b.dataset.v; render(); return; }
  if (a === "esf") { STATE.statusFilter = b.dataset.v; render(); return; }
  if (a === "qbank") {
    STATE.activeExamId = b.dataset.id;
    STATE.qSearch = "";
    STATE.selQ = [];
    V = "qs";
    loadQuestions(STATE.activeExamId).then(render);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  // Question Modal & Actions
  if (a === "nq") return openQuestionModal(null);
  if (a === "eq") return openQuestionModal(b.dataset.id, b.dataset.eid);
  if (a === "ca") {
    Q_EDIT.correct = +b.dataset.j;
    document.querySelectorAll("[data-a=ca]").forEach(function(el, idx) { el.classList.toggle("on", idx === Q_EDIT.correct); });
    clearModalErr();
    return;
  }
  if (a === "add_opt") {
    syncQModalFields();
    if (Q_EDIT.opts.length < 6) {
      Q_EDIT.opts.push("");
      if (window._renderOptRows) window._renderOptRows();
    }
    return;
  }
  if (a === "rm_opt") {
    const rj = +b.dataset.j;
    syncQModalFields();
    if (Q_EDIT.opts.length > 2 && rj >= 0 && rj < Q_EDIT.opts.length) {
      Q_EDIT.opts.splice(rj, 1);
      if (rj < Q_EDIT.correct) Q_EDIT.correct--;
      else if (rj === Q_EDIT.correct) {
        Q_EDIT.correct = 0;
        toast("চিহ্নিত সঠিক উত্তরটি মুছে গেছে — অনুগ্রহ করে সঠিক উত্তরটি আবার বেছে নিন", "warn");
      }
      if (Q_EDIT.correct >= Q_EDIT.opts.length) Q_EDIT.correct = 0;
      if (window._renderOptRows) window._renderOptRows();
    }
    return;
  }
  if (a === "sq") {
    syncQModalFields();
    const qTxt = (Q_EDIT.qtext || "").trim();
    if (!qTxt) return modalErr("প্রশ্ন লিখুন");
    const opts = [];
    for (let j = 0; j < Q_EDIT.opts.length; j++) {
      const ov = String(Q_EDIT.opts[j] || "").trim();
      if (!ov) return modalErr("সব অপশন পূরণ করুন");
      opts.push(ov);
    }
    if (Q_EDIT.correct < 0 || Q_EDIT.correct >= opts.length) return modalErr("সঠিক উত্তর বেছে নিন");

    const qtype = Q_EDIT.qtype || "simple";
    const stemVal = qtype === "stem" ? (Q_EDIT.stem || "").trim() : "";
    if (qtype === "stem" && !stemVal) return modalErr("উদ্দীপক অনুচ্ছেদ লিখুন");
    const stmtsVal = qtype === "poly" ? Q_EDIT.stmts.map(function(s) { return s.trim(); }).filter(Boolean) : [];
    if (qtype === "poly" && stmtsVal.length < 2) return modalErr("বহুপদী প্রশ্নে কমপক্ষে ২টি বিবৃতি (i, ii) লিখুন");

    const marksVal = Math.max(0.25, Math.min(100, parseFloat(Q_EDIT.marks) || 1));
    const negRaw = String(Q_EDIT.neg_mark || "").trim();
    const negVal = negRaw === "" ? null : Math.max(0, Math.min(50, parseFloat(negRaw) || 0));

    if (!STATE.epV2 && (qtype !== "simple" || marksVal !== 1 || negVal !== null)) {
      return modalErr("বহুপদী/উদ্দীপক বা কাস্টম নম্বর সেভ করতে Supabase SQL Editor-এ sql/step56_exampulse_upgrade.sql চালান (সাধারণ প্রশ্ন এখনই সেভ করা যাবে)");
    }

    const addNext = b.dataset.next === "1";
    const targetExam = Q_EDIT.exam_id || (STATE.activeExamId !== "__all__" ? STATE.activeExamId : (STATE.exams[0] && STATE.exams[0].id));
    clearModalErr();
    withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
      const rpcArgs = {
        p_exam: targetExam,
        p_id: Q_EDIT.id,
        p_q: qTxt,
        p_options: opts,
        p_correct: Q_EDIT.correct,
        p_explanation: (Q_EDIT.explanation || "").trim() || null,
        p_topic: (Q_EDIT.topic || "").trim() || null,
        p_pos: parseInt(Q_EDIT.pos, 10) || null
      };
      if (STATE.epV2) {
        rpcArgs.p_qtype = qtype;
        rpcArgs.p_stem = stemVal || null;
        rpcArgs.p_stmts = stmtsVal;
        rpcArgs.p_marks = marksVal;
        rpcArgs.p_neg_mark = negVal;
      }
      return rpc("admin_save_question", rpcArgs).then(function() {
        return refreshActiveQuestions().then(function() {
          render();
          if (addNext) {
            toast("প্রশ্ন সংরক্ষিত হয়েছে ✓ — পরের প্রশ্ন লিখুন", "ok");
            openQuestionModal(null, targetExam);
          } else {
            closeM();
            toast("প্রশ্ন সংরক্ষিত হয়েছে ✓", "ok");
          }
        });
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }
  if (a === "dq") {
    const qid = b.dataset.id, eid = b.dataset.eid || STATE.activeExamId;
    const pool = (eid && STATE.questionsByExam[eid]) || STATE.allQuestions || [];
    const qObj = pool.filter(function(x) { return x.id === qid; })[0];
    confirmBox("প্রশ্নটি মুছবেন?", (qObj ? "“" + esc(qObj.q.slice(0, 90)) + (qObj.q.length > 90 ? "…" : "") + "” স্থায়ীভাবে মুছে যাবে।" : "এই প্রশ্নটি স্থায়ীভাবে মুছে যাবে।"), "dq_ok", qid, "মুছুন", true);
    return;
  }
  if (a === "dq_ok") {
    const dqid = b.dataset.id;
    withBusy(b, "মুছছে...", function() {
      return api("DELETE", "/rest/v1/mcq_questions?id=eq." + encodeURIComponent(dqid)).then(function() {
        STATE.selQ = STATE.selQ.filter(function(id) { return id !== dqid; });
        closeM(); toast("প্রশ্ন মুছে ফেলা হয়েছে");
        return refreshActiveQuestions().then(render);
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }

  // Bulk Question Operations
  if (a === "bulk_clr") { STATE.selQ = []; document.querySelectorAll(".qchk").forEach(function(c) { c.checked = false; }); updateBulkBar(); return; }
  if (a === "bulk_add") {
    const tid = $("bulk_ex") && $("bulk_ex").value;
    if (!tid) return toast("টার্গেট পরীক্ষা বেছে নিন", "warn");
    withBusy(b, "যুক্ত হচ্ছে...", function() {
      if (STATE.epV2) {
        return rpc("admin_bulk_copy_questions", { p_ids: STATE.selQ.slice(), p_target_exam: tid }).then(function(res) {
          STATE.selQ = [];
          toast(bn((res && res.copied) || 0) + "টি প্রশ্ন পরীক্ষায় যুক্ত হয়েছে ✓", "ok");
          return refreshActiveQuestions().then(render);
        }).catch(function(err) { toast(trErr(err), "err"); });
      }
      const pool = (STATE.activeExamId === "__all__" ? STATE.allQuestions : STATE.questionsByExam[STATE.activeExamId]) || [];
      const chosen = pool.filter(function(q) { return STATE.selQ.indexOf(q.id) >= 0; });
      if (!chosen.length) return Promise.resolve();
      return rpc("admin_import_questions", {
        p_exam: tid,
        p_rows: chosen.map(function(q) {
          return { q: q.q, options: q.options, correct: q.correct, explanation: q.explanation || null, topic: q.topic || null };
        })
      }).then(function() {
        STATE.selQ = [];
        toast(bn(chosen.length) + "টি প্রশ্ন পরীক্ষায় যুক্ত হয়েছে ✓", "ok");
        return refreshActiveQuestions().then(render);
      }).catch(function(err) { toast(trErr(err), "err"); });
    });
    return;
  }
  if (a === "bulk_del") {
    if (!STATE.selQ.length) return;
    confirmBox("নির্বাচিত " + bn(STATE.selQ.length) + "টি প্রশ্ন মুছবেন?", "নির্বাচিত প্রশ্নগুলো স্থায়ীভাবে মুছে যাবে।", "bulk_del_ok", "", "মুছুন", true);
    return;
  }
  if (a === "bulk_del_ok") {
    const ids = STATE.selQ.slice();
    withBusy(b, "মুছছে...", function() {
      const op = STATE.epV2
        ? rpc("admin_bulk_delete_questions", { p_ids: ids })
        : Promise.all(ids.map(function(id) { return api("DELETE", "/rest/v1/mcq_questions?id=eq." + encodeURIComponent(id)); }));
      return op.then(function() {
        STATE.selQ = [];
        closeM();
        toast(bn(ids.length) + "টি প্রশ্ন মুছে ফেলা হয়েছে");
        return refreshActiveQuestions().then(render);
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }

  // Import
  if (a === "im") return openImportModal();
  if (a === "dl_tpl") {
    const csv3 = "\ufeffType,StemOrStatements,Question,ক,খ,গ,ঘ,Answer,Marks,NegMark,Explanation,Topic\n" +
      'simple,,"বাংলাদেশের রাজধানী কোনটি?",ঢাকা,চট্টগ্রাম,সিলেট,খুলনা,ক,1,,ঢাকা বাংলাদেশের রাজধানী,সাধারণ জ্ঞান\n' +
      'poly,"a² - b² = (a + b)(a - b) | (a + b)² = a² + 2ab + b² | (a - b)² = a² - b²","a ও b বাস্তব সংখ্যা হলে নিচের কোনগুলো সঠিক?",i ও ii,i ও iii,ii ও iii,"i, ii ও iii",ক,1,0.25,"(a - b)² = a² - 2ab + b² তাই iii ভুল",বীজগণিত\n' +
      'stem,"উদ্দীপক: একটি সমকোণী ত্রিভুজের ভূমি ৩ সেমি এবং লম্ব ৪ সেমি।","উদ্দীপকের ত্রিভুজটির অতিভুজ কত সেমি?",৫ সেমি,৬ সেমি,৭ সেমি,১২ সেমি,ক,1,,পিথাগোরাসের উপপাদ্য অনুযায়ী √(৩²+৪²) = ৫,জ্যামিতি\n';
    dlSave("mcq-bd-3types-template.csv", csv3, "text/csv;charset=utf-8");
    return;
  }
  if (a === "dl_tpl_simple") {
    dlSave("mcq-template.csv", "\ufeffQuestion,A,B,C,D,Answer,Explanation,Topic\nবাংলাদেশের রাজধানী কোনটি?,ঢাকা,চট্টগ্রাম,সিলেট,খুলনা,A,ঢাকা বাংলাদেশের রাজধানী,সাধারণ জ্ঞান\n", "text/csv;charset=utf-8");
    return;
  }
  if (a === "do_import") {
    if (!STATE.importRows.length) return;
    const targetEx = STATE.activeExamId === "__all__" ? (STATE.exams[0] && STATE.exams[0].id) : STATE.activeExamId;
    if (!targetEx) return modalErr("ইমপোর্ট করার জন্য একটি নির্দিষ্ট পরীক্ষা নির্বাচন করুন");
    if (!STATE.epV2 && STATE.importRows.some(function(r) { return (r.qtype && r.qtype !== "simple") || (r.marks && r.marks !== 1) || r.neg_mark != null; })) {
      return modalErr("বহুপদী/উদ্দীপক ইমপোর্ট করতে Supabase-এ sql/step56_exampulse_upgrade.sql চালান");
    }
    clearModalErr();
    withBusy(b, "ইমপোর্ট হচ্ছে...", function() {
      return rpc("admin_import_questions", {
        p_exam: targetEx,
        p_rows: STATE.importRows.map(function(r) {
          const obj = { q: r.q, options: r.options, correct: r.correct, explanation: r.explanation || null, topic: r.topic || null };
          if (STATE.epV2) {
            obj.qtype = r.qtype || "simple";
            obj.stem = r.stem || null;
            obj.stmts = Array.isArray(r.stmts) ? r.stmts : [];
            obj.marks = r.marks || 1;
            obj.neg_mark = r.neg_mark != null ? r.neg_mark : null;
          }
          return obj;
        })
      }).then(function(res) {
        if (!res || res.ok === false) { modalErr((res && res.msg) || "ইমপোর্ট ব্যর্থ হয়েছে"); return; }
        closeM();
        const impN = res.imported != null ? res.imported : STATE.importRows.length;
        const skipN = res.skipped || 0;
        toast(bn(impN) + "টি প্রশ্ন ইমপোর্ট হয়েছে ✓" + (skipN ? " (" + bn(skipN) + "টি বাদ পড়েছে)" : ""), "ok");
        return refreshActiveQuestions().then(render);
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }

  // Results & Analytics
  if (a === "r_clsf") {
    STATE.resClassFilter = b.dataset.v;
    STATE.resOverview = false;
    STATE.resStuClass = "*";
    STATE.resStuFlag = "all";
    STATE.qSearch = "";
    const filteredEx = STATE.resClassFilter === "*"
      ? STATE.exams
      : STATE.exams.filter(function(ex) { return examGroupMeta(ex).key === STATE.resClassFilter; });
    const pick = filteredEx.find(function(ex) { return +ex.submitted_count > 0; }) || filteredEx[0];
    if (pick) STATE.resExamId = pick.id;
    render();
    if (STATE.resExamId && !STATE.resLoading[STATE.resExamId]) loadResults(STATE.resExamId, true);
    return;
  }
  if (a === "r_pick") {
    STATE.resExamId = b.dataset.id;
    STATE.resOverview = false;
    STATE.resStuClass = "*";
    STATE.resStuFlag = "all";
    STATE.qSearch = "";
    render();
    loadResults(STATE.resExamId, true);
    return;
  }
  if (a === "r_ov") { STATE.resOverview = !STATE.resOverview; render(); return; }
  if (a === "rsc") { STATE.resStuClass = b.dataset.v; STATE.resStuFlag = "all"; render(); return; }
  if (a === "rsf") { STATE.resStuFlag = STATE.resStuFlag === "warn" ? "all" : "warn"; render(); return; }
  if (a === "rsg") { STATE.resGroupStu = !STATE.resGroupStu; render(); return; }
  if (a === "r_stu") {
    const curExam = getExam(STATE.resExamId);
    const rsData = curExam ? getFilteredSortedResults(curExam) : { R: [], rankMap: {} };
    const aid = b.dataset.aid;
    const stu = rsData.R.find(function(x) { return (x.attempt_id || x.user_id || "") === aid; });
    if (!stu || !curExam) return;
    const den = +stu.max_score || +stu.total || 1;
    const pct = Math.round(Math.max(0, +stu.score || 0) / den * 100);
    const rk = rsData.rankMap[aid] || "—";
    const dur = fmtDur(stu.seconds) || "—";
    modal(head("শিক্ষার্থীর ফলাফল বিবরণ") +
      '<div class="pub-box"><h3>' + esc(stu.name || "শিক্ষার্থী") + '</h3><small class="mu">' + [stu.class_name, stu.roll ? "রোল " + stu.roll : "", stu.email].filter(Boolean).map(esc).join(" · ") + "</small></div>" +
      '<dl class="cf">' +
      "<dt>পরীক্ষা</dt><dd>" + esc(curExam.title) + "</dd>" +
      "<dt>মেধাক্রম</dt><dd>#" + bn(rk) + " (মোট " + bn(rsData.R.length) + " জনের মধ্যে)</dd>" +
      "<dt>চূড়ান্ত স্কোর</dt><dd>" + numFmt(stu.score) + " / " + numFmt(stu.max_score || stu.total) + " (" + bn(pct) + "%)</dd>" +
      "<dt>সঠিক / ভুল / বাকি</dt><dd>সঠিক " + bn(stu.correct) + " · ভুল " + bn(stu.wrong) + " · বাকি " + bn(stu.skipped) + "</dd>" +
      "<dt>ব্যয়িত সময়</dt><dd>" + dur + " (বরাদ্দ " + bn(curExam.duration_min) + " মি.)</dd>" +
      "<dt>ট্যাব-সুইচ সতর্কতা</dt><dd>" + (stu.warns > 0 ? bn(stu.warns) + " বার" : "কোনো সতর্কতা নেই") + (stu.auto_closed ? " (সিস্টেম অটো-জমা)" : "") + "</dd>" +
      "<dt>জমা দেওয়ার সময়</dt><dd>" + fmtDate(stu.submitted_at) + "</dd></dl>" +
      '<div class="mf"><button type="button" class="btn" data-a="cm">বন্ধ করুন</button></div>');
    return;
  }
  if (a === "rtab") { STATE.resTab = b.dataset.v; render(); return; }
  if (a === "r_ref") { loadResults(STATE.resExamId); return; }
  if (a === "r_rg") {
    confirmBox("উত্তরপত্র পুনর্মূল্যায়ন করবেন?", "কোনো প্রশ্নের সঠিক উত্তর বা নম্বর সংশোধন করলে, সব শিক্ষার্থীর নম্বর নতুন নিয়ম অনুযায়ী আবার হিসাব করা হবে।", "r_rg_ok", STATE.resExamId, "পুনর্মূল্যায়ন চালান", false);
    return;
  }
  if (a === "r_rg_ok") {
    const rexId = b.dataset.id || STATE.resExamId;
    withBusy(b, "হিসাব হচ্ছে...", function() {
      return rpc("admin_regrade_exam", { p_exam: rexId }).then(function(res) {
        closeM();
        toast("পুনর্মূল্যায়ন সম্পন্ন — " + bn((res && res.changed) || 0) + "টির স্কোর বদলেছে", "ok");
        return loadResults(rexId);
      }).catch(function(err) { modalErr(trErr(err)); });
    });
    return;
  }
  if (a === "r_csv" || a === "r_xlsx") {
    const rex = getExam(STATE.resExamId);
    const R = rex ? getFilteredSortedResults(rex).list : (STATE.resultsByExam[STATE.resExamId] || []);
    if (!R.length) return toast("ডাউনলোড করার মতো ফলাফল নেই", "warn");
    const clsTag = STATE.resStuClass && STATE.resStuClass !== "*" ? "-" + (STATE.resStuClass === "__none__" ? "other" : STATE.resStuClass) : "";
    const base = mqSafeName((rex ? rex.title : "exam") + clsTag + "-results");
    if (a === "r_xlsx") {
      if (typeof XLSX === "undefined") { toast("Excel লাইব্রেরি লোড হয়নি — CSV ডাউনলোড করুন", "warn"); return; }
      try {
        const wb = XLSX.utils.book_new();
        const ws1 = XLSX.utils.aoa_to_sheet(mqResultRows(R));
        ws1["!cols"] = [{ wch: 6 }, { wch: 26 }, { wch: 10 }, { wch: 14 }, { wch: 28 }, { wch: 8 }, { wch: 9 }, { wch: 7 }, { wch: 9 }, { wch: 7 }, { wch: 9 }, { wch: 12 }, { wch: 11 }, { wch: 17 }];
        XLSX.utils.book_append_sheet(wb, ws1, "Results");
        const QS = STATE.statsByExam[STATE.resExamId] || [];
        if (QS.length) {
          const ws2 = XLSX.utils.aoa_to_sheet(mqStatRows(QS));
          ws2["!cols"] = [{ wch: 6 }, { wch: 70 }, { wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 9 }];
          XLSX.utils.book_append_sheet(wb, ws2, "Question stats");
        }
        dlSave(base + ".xlsx", XLSX.write(wb, { bookType: "xlsx", type: "array" }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        toast("Excel ডাউনলোড হয়েছে ✓", "ok");
      } catch (err) { toast("Excel তৈরি করা যায়নি — CSV ডাউনলোড করুন", "err"); }
      return;
    }
    const lines = mqResultRows(R).map(function(row, idx) {
      return row.map(function(c) { return idx === 0 || typeof c === "number" ? String(c) : csvCell(c); }).join(",");
    });
    dlSave(base + ".csv", "\ufeff" + lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8");
    toast("CSV ডাউনলোড হয়েছে ✓", "ok");
    return;
  }

  // Portal Settings & Backup
  if (a === "save_portal") {
    const nextPortal = {
      name: ($("st_name") && $("st_name").value || "").trim() || "IjazMCQ — Shafik Math Care",
      notice: ($("st_notice") && $("st_notice").value || "").trim(),
      tab_limit: Math.max(1, Math.min(10, parseInt($("st_tab") && $("st_tab").value, 10) || 3)),
      instant_result: !!($("st_inst") && $("st_inst").checked),
      require_roll: !!($("st_roll") && $("st_roll").checked)
    };
    withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
      const p = STATE.epV2
        ? rpc("admin_save_mcq_portal", { p_portal: nextPortal })
        : api("POST", "/rest/v1/site_settings?on_conflict=key", { key: "pub.mcq_portal", value: nextPortal }, "resolution=merge-duplicates,return=representation");
      return p.then(function() {
        STATE.portal = nextPortal;
        toast("পোর্টাল সেটিংস সংরক্ষিত হয়েছে ✓", "ok");
      }).catch(function(err) { toast(trErr(err), "err"); });
    });
    return;
  }
  if (a === "exp_json") {
    const dump = {
      exported_at: new Date().toISOString(),
      portal: STATE.portal,
      classes: STATE.classes,
      subjects: STATE.subjects,
      exams: STATE.exams,
      questionsByExam: STATE.questionsByExam
    };
    dlSave("ijazmcq-backup-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(dump, null, 2), "application/json");
    toast("পূর্ণাঙ্গ ব্যাকআপ ডাউনলোড হয়েছে ✓", "ok");
    return;
  }
});

document.addEventListener("change", function(e) {
  const t = e.target;
  if (t.id === "sel_ex") {
    STATE.activeExamId = t.value;
    STATE.qSearch = "";
    STATE.selQ = [];
    loadQuestions(STATE.activeExamId).then(render);
  } else if (t.id === "qb_type") {
    STATE.qbType = t.value;
    updateSearchList();
  } else if (t.id === "sel_rex") {
    STATE.resExamId = t.value;
    STATE.resOverview = false;
    STATE.resStuClass = "*";
    STATE.resStuFlag = "all";
    STATE.qSearch = "";
    loadResults(STATE.resExamId);
  } else if (t.id === "res_sort") {
    STATE.resSort = t.value;
    updateSearchList();
  } else if (t.id === "f_qtype") {
    syncQModalFields();
    Q_EDIT.qtype = t.value;
    if (Q_EDIT.qtype === "poly" && Q_EDIT.opts.every(function(o) { return !o.trim(); })) Q_EDIT.opts = POLY_DEF_OPTS.slice();
    if (Q_EDIT.qtype === "poly" && !Q_EDIT.qtext.trim()) Q_EDIT.qtext = "উপরের তথ্য অনুযায়ী নিচের কোনটি সঠিক?";
    drawQuestionModal(!Q_EDIT.id);
  } else if (t.classList && t.classList.contains("qchk")) {
    const qid = t.dataset.id;
    if (t.checked) { if (STATE.selQ.indexOf(qid) < 0) STATE.selQ.push(qid); }
    else STATE.selQ = STATE.selQ.filter(function(x) { return x !== qid; });
    updateBulkBar();
  } else if (t.id === "imp_file" && t.files && t.files[0]) {
    const f = t.files[0], pv = $("imp_pv"), go = $("imp_go");
    clearModalErr();
    if (/\.xls$/i.test(f.name)) {
      pv.innerHTML = '<span style="color:var(--rose);font-weight:600">পুরোনো .xls ফরম্যাট সমর্থিত নয় — Excel-এ ফাইলটি .xlsx বা .csv হিসেবে সেভ করে আপলোড করুন।</span>';
      go.disabled = true;
      return;
    }
    const isCsv = /\.csv$/i.test(f.name);
    const reader = new FileReader();
    reader.onload = function() {
      let p;
      if (isCsv) {
        const rawBytes = new Uint8Array(reader.result);
        const txt = new TextDecoder("utf-8", { fatal: false }).decode(rawBytes);
        if (txt.indexOf("\ufffd") >= 0) {
          pv.innerHTML = '<span style="color:var(--rose);font-weight:600">ফাইলটিতে অপঠনযোগ্য অক্ষর আছে — UTF-8 CSV হিসেবে সেভ করুন।</span>';
          go.disabled = true;
          return;
        }
        p = Promise.resolve(mqParseCsv(txt));
      } else {
        p = mqReadXlsx(reader.result);
      }
      p.then(function(rows) {
        const res = mqRowsToQuestions(rows);
        STATE.importRows = res.good;
        STATE.importBad = res.bad;
        const c = { simple: 0, poly: 0, stem: 0 };
        res.good.forEach(function(r) { const k = r.qtype || "simple"; c[k] = (c[k] || 0) + 1; });
        let msg = "<b>" + bn(res.good.length) + "টি প্রশ্ন ঠিক আছে</b> — সাধারণ: " + bn(c.simple) + " · বহুপদী: " + bn(c.poly) + " · উদ্দীপক: " + bn(c.stem);
        if (res.bad.length) {
          msg += " · <span style='color:var(--amber)'>" + bn(res.bad.length) + "টি সারি বাদ যাবে (" +
            res.bad.slice(0, 4).map(function(bad) { return "সারি " + bn(bad.row) + ": " + esc(bad.why); }).join("; ") + ")</span>";
        }
        pv.innerHTML = msg;
        go.disabled = !res.good.length;
        if (res.good.length) go.textContent = bn(res.good.length) + "টি প্রশ্ন ইমপোর্ট করুন";
      }).catch(function(err) {
        pv.innerHTML = '<span style="color:var(--rose);font-weight:600">' + esc(err.message || "ফাইল পড়া যায়নি") + "</span>";
        go.disabled = true;
      });
    };
    reader.readAsArrayBuffer(f);
  }
});

document.addEventListener("input", function(e) {
  const t = e.target;
  if (t.id === "srch") {
    STATE.qSearch = t.value;
    updateSearchList();
  } else if (t.id === "ex_srch") {
    STATE.examSearch = t.value;
    updateSearchList();
  }
});

let lastSig = "";
setInterval(function() {
  if (!STATE.ready || (V !== "dash" && V !== "exm")) return;
  const sig = STATE.exams.map(function(e) { return e.id + examStatus(e); }).join("|");
  const busy = $("ov").className.indexOf("on") >= 0 || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
  if (!busy) {
    if (lastSig && sig !== lastSig) render();
    lastSig = sig;
  }
}, 15000);

$("out").onclick = doLogout;

/* Boot & Authorization Gate */
function boot() {
  loadSess();
  try {
    Object.keys(localStorage).forEach(function(k) {
      if (/^(imp_|impd_)/.test(k)) localStorage.removeItem(k);
    });
  } catch (e) {}

  const sess = getSess();
  if (!sess || !sess.t) {
    location.replace("../");
    return;
  }
  rpc("admin_whoami", {}).then(function(w) {
    if (!w || !w.ok) {
      clearSess();
      location.replace("../");
      return;
    }
    STATE.admin = w;
    $("app").hidden = false;
    setSafeHtml($("main"), renderSkeleton(4));
    return loadAll();
  }).catch(function() {
    location.replace("../");
  });
}

boot();
