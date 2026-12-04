// MCQ Admin main application module (ES Module)
import {
  $, LET, bn, esc, setSafeHtml, ic, isD, paintThemeIco, toggleTheme,
  toast, modal, modalErr, clearModalErr, withBusy, closeM, head, renderSkeleton, installMcqUx
} from './ui.js';
import {
  toEnNum, csvCell, dlSave, mqParseCsv, mqReadXlsx, mqRowsToQuestions,
  mqResultRows, mqStatRows, mqSafeName
} from './xlsx-parser.js';
import {
  loadSess, saveSess, getSess, clearSess, api, rpc, trErr, STATE
} from './api.js';

const asideEl = document.querySelector("aside");
if (asideEl) asideEl.insertAdjacentHTML("afterbegin", '<i id="ind"></i>');
setSafeHtml($("ex"), ic("ext") + "<span>অ্যাডমিন প্যানেলে ফিরুন</span>");
setSafeHtml($("out"), ic("out") + "<span>লগ আউট</span>");
installMcqUx();

  let V = "dash";
  let TABS = [
    ["dash", "হোম", "home", "হোম"],
    ["exm", "পরীক্ষা", "clock", "পরীক্ষা"],
    ["qs", "প্রশ্ন", "list", "প্রশ্ন ও ক্লাস"],
    ["res", "ফলাফল", "chart", "ফলাফল"]
  ];
  let TT2 = {
    dash: "হোম",
    exm: "পরীক্ষা ও শিডিউল",
    qs: "প্রশ্ন ও ক্লাস",
    res: "ফলাফল ও বিশ্লেষণ"
  };
  let SUB = {
    dash: "সার্ভারে সংরক্ষিত সব পরীক্ষা, প্রশ্ন ও ফলাফলের সারসংক্ষেপ।",
    exm: "ফ্রি পাবলিক বা কোর্সভিত্তিক পরীক্ষা তৈরি করুন, শুরু ও শেষের সময় ঠিক করে পাবলিশ করুন।",
    qs: "পরীক্ষার প্রশ্ন টাইপ করে যোগ করুন বা স্প্রেডশিট (.xlsx/.csv) ইমপোর্ট করুন; ক্লাস ও বিষয় সাজান।",
    res: "শিক্ষার্থীদের ফলাফল, ট্যাব-সুইচ সতর্কতা ও প্রশ্নভিত্তিক বিশ্লেষণ — Excel ও CSV ডাউনলোডসহ।"
  };

  function greet() {
    let h = new Date().getHours();
    return "শুভ " + (h < 5 ? "রাত্রি" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকেল" : h < 20 ? "সন্ধ্যা" : "রাত্রি");
  }

  /* Status = mcq_exam_status() of step47, evaluated on the SERVER clock (skew-corrected):
     draft (not published, or no schedule) | scheduled | running | finished */
  function nowMs() { return Date.now() + (STATE.skew || 0); }
  function examStatus(e) {
    let s0 = e.starts_at ? Date.parse(e.starts_at) : NaN, en = e.ends_at ? Date.parse(e.ends_at) : NaN;
    if (!e.published || isNaN(s0) || isNaN(en)) return "draft";
    let n = nowMs();
    if (n < s0) return "scheduled";
    if (n < en) return "running";
    return "finished";
  }
  let LB = { draft: "ড্রাফট", scheduled: "আসন্ন", running: "চলছে", finished: "শেষ" };
  let CHIP = { draft: "draft", scheduled: "soon", running: "open", finished: "closed" };   // existing chip colours
  function chip(st) { return '<span class="chip ' + CHIP[st] + '">' + LB[st] + "</span>"; }
  function audLabel(e) {
    return e.audience === "course" ? "কোর্স: " + (e.course_title || "(কোর্স মুছে ফেলা হয়েছে)") : "ফ্রি পাবলিক";
  }
  function audTag(e) {
    return '<span class="aud ' + (e.audience === "course" ? "c" : "p") + '">' + (e.audience === "course" ? "কোর্স" : "ফ্রি") + "</span>";
  }
  function examOptLabel(e) {
    return e.title + " — " + audLabel(e) + (e.subject ? " · " + e.subject : "") + " (" + bn(qCountOf(e)) + "টি প্রশ্ন)";
  }

  function getExam(id) {
    return STATE.exams.filter(function(e) { return e.id === id; })[0] || null;
  }
  function qCountOf(e) {
    if (STATE.questionsByExam[e.id]) return STATE.questionsByExam[e.id].length;
    if (e.question_count != null) return +e.question_count || 0;
    if (Array.isArray(e.mcq_questions) && e.mcq_questions[0] && e.mcq_questions[0].count != null) return +e.mcq_questions[0].count || 0;
    return 0;
  }
  function toLocalInput(iso) {
    if (!iso) return "";
    let d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    let p = function(n) { return ("0" + n).slice(-2); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function fmtDate(iso) {
    if (!iso) return "—";
    let d = new Date(iso);
    return isNaN(d.getTime()) ? "—" : d.toLocaleString("bn-BD", { dateStyle: "medium", timeStyle: "short" });
  }

  function applyExamListPayload(xl) {
    xl = xl || {};
    STATE.exams = Array.isArray(xl.exams) ? xl.exams : [];
    STATE.courses = Array.isArray(xl.courses) ? xl.courses : [];
    STATE.skew = xl.server_now ? Date.parse(xl.server_now) - Date.now() : 0;
    if (!STATE.activeExamId && STATE.exams.length) STATE.activeExamId = STATE.exams[0].id;
    if (STATE.activeExamId && !getExam(STATE.activeExamId)) STATE.activeExamId = STATE.exams[0] ? STATE.exams[0].id : "";
    if (!STATE.resExamId && STATE.exams.length) STATE.resExamId = STATE.exams[0].id;
    if (STATE.resExamId && !getExam(STATE.resExamId)) STATE.resExamId = STATE.exams[0] ? STATE.exams[0].id : "";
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
      toast(STATE.err);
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
    return api("GET", "/rest/v1/mcq_questions?exam_id=eq." + encodeURIComponent(examId) + "&select=id,exam_id,pos,q,options,explanation,topic,mcq_answer_keys(correct)&order=pos.asc,id.asc").then(function(rows) {
      let list = (Array.isArray(rows) ? rows : []).map(function(r) {
        let k = r.mcq_answer_keys;
        let corr = (Array.isArray(k) ? (k[0] && k[0].correct) : (k && k.correct));
        return {
          id: r.id,
          exam_id: r.exam_id,
          pos: r.pos || 1,
          q: r.q || "",
          options: Array.isArray(r.options) ? r.options : [],
          correct: corr != null ? +corr : 0,
          explanation: r.explanation || "",
          topic: r.topic || ""
        };
      });
      STATE.questionsByExam[examId] = list;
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
      let msg = trErr(e);
      STATE.resErr[examId] = msg;
      toast(msg);
    }).then(function() {
      STATE.resLoading[examId] = false;
      if (V === "res" && STATE.resExamId === examId) render();
    });
  }

  function empty(i, t, d, a) {
    return '<div class="sf2"><div class="em">' + ic(i) + "<h2>" + t + '</h2><p class="mu">' + d + '</p><div class="row" style="justify-content:center">' + (a || "") + "</div></div></div>";
  }
  function tile(i, v, l) {
    return '<div class="tile"><span class="ti">' + ic(i) + "</span><div><b>" + v + "</b><small>" + l + "</small></div></div>";
  }

  function qListInner(curExam) {
    let qs = STATE.questionsByExam[curExam.id] || [];
    let qf = STATE.qSearch.toLowerCase();
    let filtered = qs.filter(function(x) { return !qf || x.q.toLowerCase().indexOf(qf) >= 0 || (x.topic || "").toLowerCase().indexOf(qf) >= 0; });
    return '<div class="sf2" id="ql">' +
      (filtered.length ? filtered.map(function(x, idx) {
        return '<div class="qc"><div class="qn">' + bn(x.pos || (idx + 1)) + '</div><div class="qb"><p>' + esc(x.q) + '</p>' +
          (x.topic ? '<div class="mu" style="margin:-4px 0 8px;font-size:.82rem">টপিক: ' + esc(x.topic) + "</div>" : "") +
          '<div class="ch">' + x.options.map(function(o, j) {
            let isOk = j === x.correct;
            return '<span' + (isOk ? ' class="ok"' : '') + '><b class="bb' + (isOk ? ' ok' : '') + '">' + LET[j] + "</b><span>" + esc(o) + "</span></span>";
          }).join("") + "</div>" +
          (x.explanation ? '<div class="pe6">ব্যাখ্যা: ' + esc(x.explanation) + "</div>" : "") +
          '</div><div class="ac"><button class="ib" data-a="eq" data-id="' + esc(x.id) + '" title="সম্পাদনা" aria-label="প্রশ্ন সম্পাদনা">' + ic("edit") + '</button><button class="ib d" data-a="dq" data-id="' + esc(x.id) + '" title="মুছুন" aria-label="প্রশ্ন মুছুন">' + ic("tr") + "</button></div></div>";
      }).join("") : '<div class="em"><p class="mu">কোনো প্রশ্ন মেলেনি।</p></div>') + "</div>";
  }

  function resListInner(curExam) {
    let R = STATE.resultsByExam[curExam.id];
    let QST = STATE.statsByExam[curExam.id] || [];
    let loading = !!STATE.resLoading[curExam.id];
    let err = STATE.resErr[curExam.id];
    if (R === undefined) {
      if (err) {
        return empty("chart", "ফলাফল লোড করা যায়নি", esc(err), '<button class="bt" data-a="r_ref">আবার চেষ্টা করুন</button>');
      }
      return empty("clock", loading ? "ফলাফল লোড হচ্ছে..." : "ফলাফল আনা হচ্ছে...", "অনুগ্রহ করে একটু অপেক্ষা করুন।", "");
    }
    if (STATE.resTab === "q") {
      return QST.length ? '<div class="sf2">' + QST.map(function(s) {
        let p = Math.round(+s.pct_right || 0);
        return '<div class="qstat-row"><div class="rm wrap"><b>প্রশ্ন ' + bn(s.pos) + ": " + esc(s.q) + "</b><small>সঠিক: " + bn(s.right_n) + " · ভুল: " + bn(s.wrong_n) + " · বাদ: " + bn(s.skipped_n) + '</small></div><div class="rs ' + (p < 40 ? "lo" : p < 70 ? "md" : "") + '"><b>' + bn(s.pct_right) + '% সঠিক</b><div class="pb"><i style="width:' + p + '%"></i></div></div></div>';
      }).join("") + "</div>" : empty("chart", "কোনো পরিসংখ্যান নেই", "শিক্ষার্থীরা পরীক্ষা জমা দিলে প্রতিটি প্রশ্নের সঠিকের হার দেখা যাবে।", "");
    }
    let qf = STATE.qSearch.toLowerCase();
    let filtered = R.filter(function(r) {
      return !qf || ((r.name || "") + " " + (r.roll || "") + " " + (r.email || "") + " " + (r.class_name || "")).toLowerCase().indexOf(qf) >= 0;
    });
    return filtered.length ? '<div class="sf2">' + filtered.map(function(r, idx) {
      let tot = +r.total || 1;
      let p = Math.round(Math.max(0, +r.score || 0) / tot * 100);
      return '<div class="rr"><span class="bb">' + bn(idx + 1) + '</span><div class="rm wrap"><b>' + esc(r.name || "শিক্ষার্থী") + (r.roll ? " (রোল " + esc(r.roll) + ")" : "") + "</b><small>" +
        esc(r.class_name || "") + (r.email ? " · " + esc(r.email) : "") + " · সঠিক " + bn(r.correct) + ", ভুল " + bn(r.wrong) + ", বাকি " + bn(r.skipped) +
        (r.warns > 0 ? " · সতর্কতা " + bn(r.warns) + "বার" : "") + (r.auto_closed ? " · অটো-ক্লোজ" : "") +
        '</small></div><div class="rs ' + (p < 40 ? "lo" : p < 70 ? "md" : "") + '"><b>' + bn(r.score) + "/" + bn(r.total) + '</b><div class="pb"><i style="width:' + p + '%"></i></div></div></div>';
    }).join("") + "</div>" : empty("chart", R.length ? "কোনো শিক্ষার্থী মেলেনি" : "এখনো কোনো ফলাফল নেই", R.length ? "অন্য নাম, রোল বা ইমেইল দিয়ে খুঁজুন।" : "শিক্ষার্থীরা পরীক্ষা জমা দিলে এখানে মেধাতালিকা দেখা যাবে।", "");
  }

  function updateSearchList() {
    if (V === "qs") {
      let curExam = getExam(STATE.activeExamId) || STATE.exams[0];
      let w = $("q_list_wrap");
      if (w && curExam) w.innerHTML = qListInner(curExam);
    } else if (V === "res") {
      let rExam = getExam(STATE.resExamId) || STATE.exams[0];
      let rw = $("res_list_wrap");
      if (rw && rExam) rw.innerHTML = resListInner(rExam);
    }
  }

  let VIEWS = {
    dash: function() {
      if (STATE.err) {
        return '<div class="pv"><h2>সার্ভার সংযোগ বার্তা</h2><p class="mu">' + esc(STATE.err) + '</p><button class="bt" data-a="reload">আবার চেষ্টা করুন</button></div>';
      }
      let totalQ = STATE.exams.reduce(function(a, e) { return a + qCountOf(e); }, 0);
      let cnt = function(k) { return STATE.exams.filter(function(e) { return examStatus(e) === k; }).length; };
      let withQ = STATE.exams.filter(function(e) { return qCountOf(e) > 0; }).length;
      let live = cnt("running") + cnt("scheduled") + cnt("finished");
      let steps = [
        [STATE.exams.length > 0, "১. পরীক্ষা তৈরি করুন", "ফ্রি পাবলিক না কোর্সভিত্তিক — বেছে নিয়ে নাম দিন", "exm"],
        [withQ > 0, "২. প্রশ্ন যোগ করুন", "টাইপ করে অথবা Excel (.xlsx/.csv) ইমপোর্ট করুন", "qs"],
        [live > 0, "৩. সময় ঠিক করে পাবলিশ করুন", "শুরু, শেষ ও সময়কাল দিন — পাবলিশ করলে শিক্ষার্থীরা ড্যাশবোর্ডের পরীক্ষা পাতায় দেখবে", "exm"]
      ];
      let dn = steps.filter(function(s) { return s[0]; }).length;
      let up = STATE.exams.slice(0, 6);
      return '<div class="tl">' +
        tile("clock", bn(STATE.exams.length), "মোট পরীক্ষা") +
        tile("live", bn(cnt("running") + cnt("scheduled")), "চলছে / আসন্ন") +
        tile("list", bn(totalQ), "মোট প্রশ্ন") +
        tile("users", bn(STATE.students.length), "নিবন্ধিত শিক্ষার্থী") +
        '</div><div class="g2"><div>' +
        '<div class="sf2"><div class="pd"><h2>কাজের ধারা</h2><p class="mu" style="margin:0">' + bn(dn) + '/৩ ধাপ সম্পন্ন</p><div class="pb"><i style="width:' + (dn / 3 * 100) + '%"></i></div></div>' +
        steps.map(function(s, i) {
          return '<button type="button" class="stp' + (s[0] ? " dn" : "") + '" data-t="' + s[3] + '"><span class="bb' + (s[0] ? " ok" : "") + '">' + (s[0] ? "✓" : bn(i + 1)) + "</span><div><b>" + s[1] + '</b><div class="mu">' + s[2] + "</div></div>" + ic("ext") + "</button>";
        }).join("") + "</div>" +
        (up.length ? '<div class="sf2"><div class="pd"><h2>সাম্প্রতিক পরীক্ষা</h2></div>' + up.map(function(e) {
          return '<button type="button" class="rr rr-btn" data-a="qbank" data-id="' + esc(e.id) + '" title="প্রশ্ন ও সেটিংস দেখুন"><div class="rm wrap"><b>' + esc(e.title) + audTag(e) + "</b><small>" + esc(audLabel(e)) + (e.subject ? " · " + esc(e.subject) : "") + " · " + bn(qCountOf(e)) + " প্রশ্ন · " + bn(e.duration_min) + " মিনিট</small><small>" +
            (e.starts_at && e.ends_at ? fmtDate(e.starts_at) : "সময় নির্ধারণ করা হয়নি") + "</small></div>" + chip(examStatus(e)) + "</button>";
        }).join("") + "</div>" : "") +
        '</div><div class="stk"><div class="pv"><h2>সার্ভার নিরাপত্তা চালু ✓</h2><ul>' +
        "<li>উত্তরপত্র (<code>mcq_answer_keys</code>) কখনোই শিক্ষার্থীর ব্রাউজারে যায় না</li>" +
        "<li>শুরুর সময়, টাইমার ও নম্বর সার্ভার ঘড়ি অনুযায়ী — ফোনের সময় বদলে লাভ নেই</li>" +
        "<li>কোর্সভিত্তিক পরীক্ষা শুধু ওই কোর্সে ভর্তি শিক্ষার্থীরাই দেখতে ও দিতে পারে</li>" +
        "</ul></div></div></div>";
    },

    qs: function() {
      let clsOpen = (STATE.clsOpen || !STATE.exams.length) ? " open" : "";
      let clsHtml = '<details class="sf2 cls-acc" id="cls_acc"' + clsOpen + '><summary><div><h2 style="margin:0">ক্লাস ও বিষয় তালিকা</h2><span class="mu">' + bn(STATE.classes.length) + 'টি ক্লাস · মূল সাইটের ব্যাচ থেকে সিঙ্ককৃত (ক্লিক করে দেখুন)</span></div>' + '<svg class="ic cls-chv" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>' + '</summary><div class="cls-body">' +
        '<div class="row" style="justify-content:space-between;align-items:center;padding-top:14px"><span class="mu" style="font-size:.84rem">শিক্ষার্থীদের প্রোফাইলের ব্যাচ তালিকার সাথে মিল রেখে ক্লাস রাখুন।</span><button type="button" class="bt g" data-a="nc">' + ic("plus") + 'নতুন ক্লাস</button></div>';
      if (STATE.classes.length) {
        clsHtml += '<div class="subg" style="margin-top:14px">' + STATE.classes.map(function(c) {
          let subs = STATE.subjects.filter(function(s) { return s.class_id === c.id; });
          return '<div class="sb"><div class="sbh"><b>' + esc(c.name) + '</b><button type="button" class="ib d" data-a="dc" data-id="' + esc(c.id) + '" data-nm="' + esc(c.name) + '" title="ক্লাস মুছুন" aria-label="ক্লাস মুছুন">' + ic("tr") + '</button></div>' +
            '<div class="sg" style="margin:4px 0">' + subs.map(function(s) {
              return '<span class="sub-chip"><span>' + esc(s.name) + '</span><button type="button" data-a="ds" data-id="' + esc(s.id) + '" data-nm="' + esc(s.name) + '" title="বিষয় মুছুন" aria-label="' + esc(s.name) + ' মুছুন">✕</button></span>';
            }).join("") + '<button type="button" class="on" data-a="ns" data-cid="' + esc(c.id) + '">+ বিষয়</button></div></div>';
        }).join("") + "</div>";
      } else {
        clsHtml += '<p class="mu" style="margin:12px 0 0">এখনো কোনো ক্লাস তৈরি করা হয়নি।</p>';
      }
      clsHtml += "</div></details>";

      if (!STATE.exams.length) {
        return empty("list", "প্রশ্ন যোগ করতে আগে একটি পরীক্ষা তৈরি করুন", "প্রতিটি প্রশ্ন একটি নির্দিষ্ট পরীক্ষার অধীনে সার্ভারে সংরক্ষিত থাকে।", '<button type="button" class="bt" data-a="ne">' + ic("plus") + "নতুন পরীক্ষা তৈরি করুন</button>") + clsHtml;
      }

      let curExam = getExam(STATE.activeExamId) || STATE.exams[0];
      STATE.activeExamId = curExam.id;
      let qs = STATE.questionsByExam[curExam.id] || [];

      let examSel = '<div class="sf2"><div class="pd"><div class="row" style="justify-content:space-between;align-items:center"><div style="flex:1;min-width:220px"><label class="l" for="sel_ex" style="margin-top:0">কোন পরীক্ষার প্রশ্ন দেখছেন?</label><select id="sel_ex">' +
        STATE.exams.map(function(e) {
          return '<option value="' + esc(e.id) + '"' + (e.id === curExam.id ? " selected" : "") + ">" + esc(examOptLabel(e)) + "</option>";
        }).join("") +
        '</select></div>' +
        (qs.length ? '<div class="row" style="align-self:flex-end"><button type="button" class="bt g" data-a="im">' + ic("up") + '<span>Excel / CSV ইমপোর্ট</span></button><button type="button" class="bt" data-a="nq">' + ic("plus") + "<span>নতুন প্রশ্ন</span></button></div>" : "") +
        "</div></div></div>";

      let listHtml = "";
      if (!qs.length) {
        listHtml = empty("list", "এই পরীক্ষায় এখনো কোনো প্রশ্ন নেই", "নতুন প্রশ্ন যোগ করুন অথবা Excel (.xlsx) বা CSV ফাইল থেকে একসাথে ইমপোর্ট করুন।", '<button type="button" class="bt" data-a="nq">' + ic("plus") + 'নতুন প্রশ্ন</button><button type="button" class="bt g" data-a="im">' + ic("up") + "Excel / CSV ইমপোর্ট</button>");
      } else {
        listHtml = '<div class="tools"><div class="sr">' + ic("sr") + '<input id="srch" type="text" placeholder="প্রশ্ন বা টপিক খুঁজুন" value="' + esc(STATE.qSearch) + '"></div><span class="mu cnt">' + bn(qs.length) + 'টি প্রশ্ন</span></div><div id="q_list_wrap">' + qListInner(curExam) + "</div>";
      }
      let stNow = examStatus(curExam);
      let warn = (stNow === "running" || stNow === "finished" || +curExam.submitted_count > 0)
        ? '<div class="wrn">এই পরীক্ষা ' + (stNow === "running" ? "এখন চলছে" : "শুরু হয়ে গেছে") + ' — প্রশ্ন বা উত্তর বদলালে শিক্ষার্থীদের ফল ও রিভিউয়ে প্রভাব পড়তে পারে। ভুল উত্তর ঠিক করলে ফলাফল ট্যাবে “পুনর্মূল্যায়ন” চালান।</div>' : "";
      return examSel + warn + listHtml + clsHtml;
    },

    exm: function() {
      if (!STATE.exams.length) {
        return empty("clock", "এখনো কোনো পরীক্ষা তৈরি করা হয়নি", "ফ্রি পাবলিক বা কোর্সভিত্তিক পরীক্ষা তৈরি করে প্রশ্ন যোগ করুন, তারপর সময় ঠিক করে পাবলিশ করুন।", '<button type="button" class="bt" data-a="ne">' + ic("plus") + "নতুন পরীক্ষা</button>");
      }
      let seen = {}, courseChips = [];
      STATE.exams.forEach(function(e) {
        if (e.audience === "course" && e.course_id && !seen[e.course_id]) { seen[e.course_id] = 1; courseChips.push({ id: e.course_id, title: e.course_title || e.course_id }); }
      });
      let nPub = STATE.exams.filter(function(e) { return e.audience !== "course"; }).length;
      let f = STATE.audFilter;
      function chipBtn(v, label, n) { return '<button type="button" data-a="ef" data-c="' + esc(v) + '"' + (f === v ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + ">" + esc(label) + " (" + bn(n) + ")</button>"; }
      let filterBar = '<div class="sg" style="margin-top:0">' + chipBtn("*", "সব", STATE.exams.length) + chipBtn("public", "ফ্রি পাবলিক", nPub) +
        chipBtn("course", "কোর্সভিত্তিক", STATE.exams.length - nPub) +
        courseChips.map(function(c) { return chipBtn("c:" + c.id, c.title, STATE.exams.filter(function(e) { return e.course_id === c.id; }).length); }).join("") + "</div>";

      let list = STATE.exams.filter(function(e) {
        if (f === "*") return true;
        if (f === "public") return e.audience !== "course";
        if (f === "course") return e.audience === "course";
        return f === "c:" + e.course_id;
      });
      let cnt = function(k) { return list.filter(function(e) { return examStatus(e) === k; }).length; };
      let summary = '<p class="sm2">মোট ' + bn(list.length) + " · চলছে " + bn(cnt("running")) + " · আসন্ন " + bn(cnt("scheduled")) + " · ড্রাফট " + bn(cnt("draft")) + " · শেষ " + bn(cnt("finished")) + "</p>";
      if (!list.length) return filterBar + summary + empty("clock", "এই ফিল্টারে কোনো পরীক্ষা নেই", "অন্য ফিল্টার বেছে নিন বা নতুন পরীক্ষা তৈরি করুন।", "");

      return filterBar + summary + '<div class="sf2">' + list.map(function(e) {
        let st = examStatus(e), qc = qCountOf(e), sub = +e.submitted_count || 0;
        let sched = e.starts_at && e.ends_at ? fmtDate(e.starts_at) + " → " + fmtDate(e.ends_at) : "• শুরু ও শেষের সময় এখনো ঠিক করা হয়নি";
        return '<div class="rr" style="flex-wrap:wrap"><div class="rm wrap" style="min-width:220px"><b>' + esc(e.title) + audTag(e) + "</b><small>" +
          esc(audLabel(e)) + (e.audience !== "course" && e.class_name ? " · " + esc(e.class_name) : "") + (e.subject ? " · " + esc(e.subject) : "") + (e.topic ? " · " + esc(e.topic) : "") +
          " · " + bn(qc) + "টি প্রশ্ন · " + bn(e.duration_min) + " মিনিট" + (e.neg_mark > 0 ? " · −" + bn(e.neg_mark) : "") + "</small><small>" + sched +
          (sub ? " · " + bn(sub) + " জন জমা দিয়েছে" : "") + "</small></div>" + chip(st) + '<div class="row ex-acts">' +
          '<button type="button" class="bt g" data-a="qbank" data-id="' + esc(e.id) + '">' + ic("list") + "প্রশ্ন (" + bn(qc) + ")</button>" +
          (sub || st === "running" || st === "finished" ? '<button type="button" class="bt g" data-a="gores" data-id="' + esc(e.id) + '">' + ic("chart") + "ফলাফল</button>" : "") +
          '<button type="button" class="bt' + (e.published ? " g" : "") + '" data-a="pub" data-id="' + esc(e.id) + '">' + (e.published ? "আনপাবলিশ" : "পাবলিশ করুন") + "</button>" +
          '<button type="button" class="ib" data-a="ee" data-id="' + esc(e.id) + '" title="সম্পাদনা" aria-label="সম্পাদনা">' + ic("edit") + "</button>" +
          '<button type="button" class="ib d" data-a="de" data-id="' + esc(e.id) + '" title="মুছুন" aria-label="মুছুন">' + ic("tr") + "</button></div></div>";
      }).join("") + "</div>";
    },

    res: function() {
      if (!STATE.exams.length) {
        return empty("chart", "এখনো কোনো পরীক্ষা নেই", "পরীক্ষা তৈরি ও নেওয়ার পর এখানে ফলাফল দেখা যাবে।", "");
      }
      let curExam = getExam(STATE.resExamId) || STATE.exams[0];
      STATE.resExamId = curExam.id;
      let R = STATE.resultsByExam[curExam.id];
      let QST = STATE.statsByExam[curExam.id] || [];
      if (R === undefined && !STATE.resLoading[curExam.id] && !STATE.resErr[curExam.id]) {
        loadResults(curExam.id, true);
      }
      let rArr = Array.isArray(R) ? R : [];
      let avg = rArr.length ? Math.round(rArr.reduce(function(a, r) { return a + (r.total ? Math.max(0, +r.score) / r.total * 100 : 0); }, 0) / rArr.length) : 0;
      let hi = rArr.length ? Math.round(Math.max.apply(null, rArr.map(function(r) { return r.total ? Math.max(0, +r.score) / r.total * 100 : 0; }))) : 0;
      let warnCnt = rArr.filter(function(r) { return (+r.warns || 0) > 0 || r.flagged; }).length;

      let topSel = '<div class="sf2"><div class="pd"><div class="row" style="justify-content:space-between;align-items:center"><div style="flex:1;min-width:220px"><label class="l" for="sel_rex" style="margin-top:0">পরীক্ষা বেছে নিন</label><select id="sel_rex">' +
        STATE.exams.map(function(e) {
          return '<option value="' + esc(e.id) + '"' + (e.id === curExam.id ? " selected" : "") + ">" + esc(e.title) + " — " + esc(audLabel(e)) + "</option>";
        }).join("") +
        '</select></div><div class="row" style="align-self:flex-end"><button type="button" class="bt g" data-a="r_ref">' + ic("clock") + 'রিফ্রেশ</button><button type="button" class="bt g" data-a="r_rg">' + ic("set") + 'পুনর্মূল্যায়ন (Regrade)</button><button type="button" class="bt g" data-a="r_csv">' + ic("dl") + 'CSV</button><button type="button" class="bt" data-a="r_xlsx">' + ic("dl") + "Excel ডাউনলোড</button></div></div></div></div>";

      let summaryTiles = '<div class="tl">' +
        tile("users", R === undefined ? "…" : bn(rArr.length), "জমা দিয়েছে") +
        tile("chart", R === undefined ? "…" : bn(avg) + "%", "গড় স্কোর") +
        tile("star", R === undefined ? "…" : bn(hi) + "%", "সর্বোচ্চ স্কোর") +
        tile("live", R === undefined ? "…" : bn(warnCnt), "ট্যাব-সুইচ সতর্কতা") +
        "</div>";

      let modeTabs = '<div class="tools"><div class="sr">' + ic("sr") + '<input id="srch" type="text" placeholder="শিক্ষার্থী খুঁজুন (নাম, রোল, ইমেইল)" value="' + esc(STATE.qSearch) + '"></div><div class="sg" style="margin:0"><button type="button" data-a="rtab" data-v="res"' + (STATE.resTab === "res" ? ' class="on"' : "") + '>মেধাতালিকা (' + bn(rArr.length) + ')</button><button type="button" data-a="rtab" data-v="q"' + (STATE.resTab === "q" ? ' class="on"' : "") + ">প্রশ্ন বিশ্লেষণ (" + bn(QST.length) + ")</button></div></div>";

      return topSel + summaryTiles + modeTabs + '<div id="res_list_wrap">' + resListInner(curExam) + "</div>";
    }
  };

  function syncRailIndicator() {
    let b = document.querySelector("#nav button.on"), i = $("ind");
    if (!b || !i) return;
    i.style.width = b.offsetWidth + "px";
    i.style.height = b.offsetHeight + "px";
    i.style.transform = "translate(" + b.offsetLeft + "px," + b.offsetTop + "px)";
  }
  window.addEventListener("resize", function() { requestAnimationFrame(syncRailIndicator); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function() { requestAnimationFrame(syncRailIndicator); });

  function render() {
    TT2.dash = greet();
    $("nav").innerHTML = TABS.map(function(t) {
      return '<button type="button" data-t="' + t[0] + '" data-tip="' + (t[3] || t[1]) + '"' + (t[0] === V ? ' class="on" aria-current="page"' : "") + ">" + ic(t[2]) + "<span>" + t[1] + "</span></button>";
    }).join("");
    let topActions = "";
    if (V === "exm" && STATE.exams.length) topActions = '<button type="button" class="bt" data-a="ne">' + ic("plus") + "<span>নতুন পরীক্ষা</span></button>";
    $("top").innerHTML = '<div><h1>' + TT2[V] + '</h1><p class="hd">' + SUB[V] + '</p></div><div class="row">' + topActions +
      '<button type="button" class="ib thm2" data-a="x_th" aria-label="থিম বদলান" title="থিম বদলান"><span class="thmi"></span></button>' +
      '<a class="ib navm" href="../" aria-label="অ্যাডমিন প্যানেলে ফিরুন" title="অ্যাডমিন প্যানেলে ফিরুন">' + ic("ext") + '</a>' +
      '<button type="button" class="ib navm" data-a="x_out" aria-label="লগ আউট" title="লগ আউট">' + ic("out") + '</button></div>';
    $("main").innerHTML = VIEWS[V]();
    let ca = $("cls_acc");
    if (ca) ca.addEventListener("toggle", function() { STATE.clsOpen = ca.open; });
    paintThemeIco();
    syncRailIndicator();
  }

 /* Modals: Exam Editor, Question Editor, Import, Class/Subject */
  function openExamModal(examId) {
    let e = examId ? getExam(examId) : null;
    let d = e || {
      title: "", audience: "public", course_id: "", class_name: "", subject: "", topic: "",
      duration_min: 30, max_attempts: 1, neg_mark: 0.25, pre_minutes: 2, review_mode: "after_end",
      shuffle_q: true, shuffle_opts: true, floor_zero: true, starts_at: "", ends_at: ""
    };
    let isCourse = d.audience === "course";
    let started = !!(e && e.published && e.starts_at && Date.parse(e.starts_at) <= nowMs() && (+e.submitted_count > 0 || examStatus(e) !== "scheduled"));
    let courseOpts = '<option value="">— কোর্স বেছে নিন —</option>' + STATE.courses.map(function(c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === d.course_id ? " selected" : "") + ">" + esc(c.title) + (c.status === "draft" ? " (ড্রাফট কোর্স)" : "") + "</option>";
    }).join("");
    let clsOpts = '<option value="">সব ক্লাস</option>' + STATE.classes.map(function(c) {
      return '<option value="' + esc(c.name) + '"' + (c.name === d.class_name ? " selected" : "") + ">" + esc(c.name) + "</option>";
    }).join("");
    let subDl = '<datalist id="dl_subs">' + STATE.subjects.map(function(s) { return '<option value="' + esc(s.name) + '">'; }).join("") + "</datalist>";
    let lock = started ? " disabled" : "";
    let lockMsg = started
      ? (+e.submitted_count > 0 ? " শিক্ষার্থীরা ইতিমধ্যে জমা দিয়েছে, তাই শুরুর সময় ও সময়কাল বদলানো যাবে না (শেষের সময় বাড়ানো যাবে)।" : " পরীক্ষার শুরুর সময় পেরিয়ে গেছে — কেউ পরীক্ষা চালু করে থাকতে পারে, তাই শুরুর সময় ও সময়কাল বদলানো যাবে না (শেষের সময় বাড়ানো যাবে)।")
      : "";

    modal(
      head(e ? "পরীক্ষা সম্পাদনা" : "নতুন পরীক্ষা তৈরি") +
      '<label class="l" for="e_title">পরীক্ষার নাম</label><input id="e_title" type="text" placeholder="মডেল টেস্ট ১" value="' + esc(d.title) + '">' +
      '<label class="l" for="e_aud">কারা দিতে পারবে?</label><select id="e_aud">' +
      '<option value="public"' + (!isCourse ? " selected" : "") + '>ফ্রি পাবলিক — সাইন-ইন করা যেকোনো শিক্ষার্থী</option>' +
      '<option value="course"' + (isCourse ? " selected" : "") + '>কোর্সভিত্তিক — শুধু ওই কোর্সে ভর্তি শিক্ষার্থী</option></select>' +
      '<div id="e_course_row"' + (isCourse ? "" : ' style="display:none"') + '><label class="l" for="e_course">কোর্স</label><select id="e_course">' + courseOpts + "</select></div>" +
      '<div class="row fx"><div id="e_cls_row"' + (isCourse ? ' style="display:none"' : "") + '><label class="l" for="e_cls">ক্লাস <small>(ঐচ্ছিক — নির্দিষ্ট ক্লাসের জন্য)</small></label><select id="e_cls">' + clsOpts + "</select></div>" +
      '<div><label class="l" for="e_sub">বিষয় / প্রশ্নপত্র <small>(ঐচ্ছিক)</small></label><input id="e_sub" type="text" list="dl_subs" value="' + esc(d.subject || "") + '">' + subDl + "</div></div>" +
      '<label class="l" for="e_top">টপিক / অধ্যায় <small>(ঐচ্ছিক)</small></label><input id="e_top" type="text" value="' + esc(d.topic || "") + '">' +
      '<div class="row fx"><div><label class="l" for="e_st">শুরুর সময়</label><input id="e_st" type="datetime-local" value="' + esc(toLocalInput(d.starts_at)) + '"' + lock + "></div>" +
      '<div><label class="l" for="e_dur">সময়কাল (মিনিট)</label><input id="e_dur" type="number" min="1" max="600" value="' + (d.duration_min || 30) + '"' + lock + "></div></div>" +
      '<label class="l" for="e_en">শেষের সময় <small>(এর পরে কেউ শুরু করতে পারবে না)</small></label><input id="e_en" type="datetime-local" value="' + esc(toLocalInput(d.ends_at)) + '">' +
      '<div id="e_hint"></div>' +
      '<div class="nt">পরীক্ষা শুরুর সময় নিজে থেকে খুলবে — শিক্ষক “শুরু” চাপার দরকার নেই। শুরুর আগে শিক্ষার্থীরা কাউন্টডাউন দেখবে। সময়কাল প্রতিজনের নিজের টাইমার; দেরিতে ঢুকলে টাইমার শেষের সময়ে থেমে যাবে।' + lockMsg + "</div>" +
      '<div class="row fx"><div><label class="l" for="e_neg">নেগেটিভ মার্কিং</label><input id="e_neg" type="number" step="0.05" min="0" max="5" value="' + (d.neg_mark != null ? d.neg_mark : 0.25) + '"></div>' +
      '<div><label class="l" for="e_max">সর্বোচ্চ চেষ্টা</label><input id="e_max" type="number" min="1" max="50" value="' + (d.max_attempts || 1) + '"></div></div>' +
      '<div class="row fx"><div><label class="l" for="e_pre">অপেক্ষা কক্ষ (মিনিট আগে)</label><input id="e_pre" type="number" min="0" max="120" value="' + (d.pre_minutes != null ? d.pre_minutes : 2) + '"></div>' +
      '<div><label class="l" for="e_rev">উত্তর ও ব্যাখ্যা রিভিউ</label><select id="e_rev">' +
      '<option value="after_submit"' + (d.review_mode === "after_submit" ? " selected" : "") + ">জমা দেওয়ার সাথে সাথে (চলাকালে অন্যদের কাছে উত্তর ফাঁস হতে পারে)</option>" +
      '<option value="after_end"' + (d.review_mode === "after_end" ? " selected" : "") + ">পরীক্ষার সময় শেষ হলে</option>" +
      '<option value="never"' + (d.review_mode === "never" ? " selected" : "") + ">কখনোই না</option></select></div></div>" +
      '<label class="tg"><span><b>প্রশ্ন এলোমেলো করুন</b><small>প্রতি শিক্ষার্থীর জন্য প্রশ্নের ক্রম আলাদা হবে</small></span><input type="checkbox" id="e_shq"' + (d.shuffle_q ? " checked" : "") + "><i></i></label>" +
      '<label class="tg"><span><b>অপশন এলোমেলো করুন</b><small>A, B, C, D অপশনগুলো এলোমেলো দেখাবে</small></span><input type="checkbox" id="e_sho"' + (d.shuffle_opts ? " checked" : "") + "><i></i></label>" +
      '<label class="tg"><span><b>স্কোর ০-এর নিচে নামবে না</b><small>নেগেটিভ মার্কিংয়ে মোট স্কোর ঋণাত্মক হবে না</small></span><input type="checkbox" id="e_fz"' + (d.floor_zero ? " checked" : "") + "><i></i></label>" +
      '<div class="m-err" id="m_err" role="alert" hidden></div>' +
      '<div class="mf"><button type="button" class="bt g" data-a="cm">বাতিল</button><button type="button" class="bt" data-a="save_exam" data-id="' + esc(e ? e.id : "") + '">সংরক্ষণ করুন</button></div>'
    );

    let endAuto = !(e && e.ends_at);
    function calcEnd() {
      let sv = $("e_st").value, m = parseInt($("e_dur").value, 10) || 0;
      if (!sv) { $("e_en").value = ""; return; }
      if (m < 1) return;
      let dt = new Date(sv);
      if (isNaN(dt.getTime())) return;
      dt.setMinutes(dt.getMinutes() + m);
      $("e_en").value = toLocalInput(dt.toISOString());
    }
    function hint() {
      let sv = $("e_st").value, ev = $("e_en").value, m = parseInt($("e_dur").value, 10) || 0, h = $("e_hint");
      if (!sv || !ev || m < 1) { h.innerHTML = ""; return; }
      let w = (Date.parse(ev) - Date.parse(sv)) / 60000;
      if (w < m) h.innerHTML = '<div class="wrn">শেষের সময় শুরুর সময় + ' + bn(m) + " মিনিটের আগে — এভাবে পাবলিশ করা যাবে না।</div>";
      else if (w === m) h.innerHTML = '<div class="nt">জানালা ' + bn(m) + " মিনিট: শুরুর পরে ঢুকলে শিক্ষার্থী কম সময় পাবে।</div>";
      else h.innerHTML = '<div class="nt">শুরুর পর আরও ' + bn(Math.round(w - m)) + " মিনিট পর্যন্ত নতুন করে শুরু করা যাবে।</div>";
    }
    $("e_st").oninput = $("e_dur").oninput = function() { if (endAuto) calcEnd(); clearModalErr(); hint(); };
    $("e_en").oninput = function() { endAuto = false; clearModalErr(); hint(); };
    $("e_aud").onchange = function() {
      let c = this.value === "course";
      $("e_course_row").style.display = c ? "" : "none";
      $("e_cls_row").style.display = c ? "none" : "";
      clearModalErr();
    };
    hint();
  }

  let Q_EDIT = { id: null, correct: 0, opts: ["", "", "", ""] };
  function syncEditOpts() {
    for (let k = 0; k < Q_EDIT.opts.length; k++) {
      let el = $("f_o" + k);
      if (el) Q_EDIT.opts[k] = el.value;
    }
  }
  function openQuestionModal(qId) {
    let curExam = getExam(STATE.activeExamId) || STATE.exams[0];
    if (!curExam) { toast("আগে একটি পরীক্ষা তৈরি করুন"); return; }
    let qs = STATE.questionsByExam[curExam.id] || [];
    let q = qId ? qs.filter(function(x) { return x.id === qId; })[0] : null;
    Q_EDIT.id = q ? q.id : null;
    Q_EDIT.correct = q ? q.correct : 0;
    let opts = q ? q.options.slice() : ["", "", "", ""];
    while (opts.length < 2) opts.push("");
    Q_EDIT.opts = opts;
    if (Q_EDIT.correct < 0 || Q_EDIT.correct >= Q_EDIT.opts.length) Q_EDIT.correct = 0;

    function renderOptRows() {
      let wrap = $("q_opts_wrap");
      if (!wrap) return;
      wrap.innerHTML = Q_EDIT.opts.map(function(val, j) {
        return '<div class="or"><button type="button" class="bb big' + (Q_EDIT.correct === j ? " on" : "") + '" data-a="ca" data-j="' + j + '" aria-label="সঠিক উত্তর ' + LET[j] + '">' + LET[j] + '</button><input id="f_o' + j + '" type="text" placeholder="অপশন ' + LET[j] + '" value="' + esc(val || "") + '">' +
          (Q_EDIT.opts.length > 2 ? '<button type="button" class="ib d" data-a="rm_opt" data-j="' + j + '" title="অপশন মুছুন" aria-label="অপশন ' + LET[j] + ' মুছুন">' + ic("x") + "</button>" : "") + "</div>";
      }).join("") + (Q_EDIT.opts.length < 6 ? '<button type="button" class="bt g" data-a="add_opt" style="padding:6px 14px;min-height:36px">+ অপশন যোগ করুন</button>' : "");
    }

    modal(
      head(q ? "প্রশ্ন সম্পাদনা" : "নতুন প্রশ্ন (" + esc(curExam.title) + ")") +
      '<label class="l" for="f_q">প্রশ্ন</label><textarea id="f_q" rows="3" placeholder="প্রশ্ন লিখুন">' + esc(q ? q.q : "") + "</textarea>" +
      '<label class="l">অপশন <small>— সঠিক উত্তরের বৃত্তে (A/B/C/D) ট্যাপ করুন</small></label><div id="q_opts_wrap"></div>' +
      '<div class="row fx"><div><label class="l" for="f_top">টপিক <small>(ঐচ্ছিক)</small></label><input id="f_top" type="text" value="' + esc(q ? q.topic : (curExam.topic || "")) + '"></div>' +
      '<div><label class="l" for="f_pos">ক্রম (Position)</label><input id="f_pos" type="number" min="1" value="' + (q ? q.pos : (qs.length + 1)) + '"></div></div>' +
      '<label class="l" for="f_e">ব্যাখ্যা <small>(ঐচ্ছিক, রিভিউতে দেখানো হবে)</small></label><textarea id="f_e" rows="2">' + esc(q ? q.explanation : "") + "</textarea>" +
      '<div class="m-err" id="m_err" role="alert" hidden></div>' +
      '<div class="mf"><button type="button" class="bt g" data-a="cm">বাতিল</button>' +
      (!q ? '<button type="button" class="bt g" id="sv_q_next" data-a="sq" data-next="1">সংরক্ষণ ও আরেকটি</button>' : "") +
      '<button type="button" class="bt" id="sv_q" data-a="sq">সংরক্ষণ করুন</button></div>'
    );
    renderOptRows();
    window._renderOptRows = renderOptRows;
  }

  function openImportModal() {
    let curExam = getExam(STATE.activeExamId) || STATE.exams[0];
    if (!curExam) { toast("আগে একটি পরীক্ষা তৈরি করুন"); return; }
    STATE.importRows = [];
    STATE.importBad = [];
    modal(
      head("স্প্রেডশিট (.xlsx / .csv) থেকে প্রশ্ন ইমপোর্ট") +
      '<p class="mu" style="margin-top:0">পরীক্ষা: <b>' + esc(curExam.title) + "</b> · কলাম: Question, A, B, C, D, Answer, Explanation, Topic</p>" +
      '<div class="row" style="margin-bottom:12px"><button type="button" class="bt g" data-a="dl_tpl">' + ic("dl") + "নমুনা CSV ডাউনলোড</button></div>" +
      '<label class="dz" for="imp_file">Excel (.xlsx) বা CSV ফাইল বেছে নিন</label><input id="imp_file" type="file" accept=".xlsx,.xls,.csv" hidden>' +
      '<div id="imp_pv" class="mu" style="margin-top:12px">ফাইল বেছে নিলে এখানে প্রিভিউ দেখা যাবে।</div>' +
      '<div class="m-err" id="m_err" role="alert" hidden></div>' +
      '<div class="mf"><button type="button" class="bt g" data-a="cm">বাতিল</button><button type="button" class="bt" id="imp_go" data-a="do_import" disabled>ইমপোর্ট করুন</button></div>'
    );
  }

  function confirmBox(title, msg, action, id, label, danger) {
    modal(head(title) + '<p class="mu" style="margin-top:0">' + msg + "</p>" +
      '<div class="mf"><button type="button" class="bt g" data-a="cm">বাতিল</button><button type="button" class="bt"' + (danger ? ' style="background:var(--er);color:#fff"' : "") +
      ' data-a="' + action + '" data-id="' + esc(id) + '">' + esc(label) + "</button></div>");
  }
  function setPublished(id, on) {
    return api("PATCH", "/rest/v1/mcq_exams?id=eq." + encodeURIComponent(id), { published: !!on }).then(function() {
      toast(on ? "পরীক্ষা পাবলিশ হয়েছে ✓" : "পরীক্ষা ড্রাফটে ফিরেছে"); return loadAll();
    }).catch(function(err) { toast(trErr(err)); });
  }
  function doLogout() {
    loadSess();
    let t = SS && SS.t;
    if (t) rawReq("POST", "/auth/v1/logout", null, t).catch(function() {});
    clearSess();
    location.replace("../");
  }

 /* Event Delegation */
  document.addEventListener("click", function(e) {
    if (e.target.id === "ov") { closeM(); return; }
    let tb = e.target.closest("[data-t]");
    if (tb) {
      V = tb.dataset.t;
      STATE.qSearch = "";
      render();
      if (V === "res" && STATE.resExamId && !STATE.resLoading[STATE.resExamId]) loadResults(STATE.resExamId, true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    let b = e.target.closest("[data-a]");
    if (!b) return;
    let a = b.dataset.a;

    if (a === "cm") return closeM();
    if (a === "reload") { loadAll(); return; }
    if (a === "x_out") { doLogout(); return; }
    if (a === "x_th") {
      let nx = isD() ? "light" : "dark";
      H.dataset.theme = nx;
      try { sessionStorage.setItem("smc_mcq_theme", nx); } catch (err) {}
      paintThemeIco();
      return;
    }
    if (a === "nc") {
      modal(head("নতুন ক্লাস") + '<label class="l" for="c_nm">ক্লাসের নাম</label><input id="c_nm" type="text" placeholder="SSC 2027">' +
        '<div class="nt">টিপস: শিক্ষার্থীরা যেন প্রোফাইলে এই ক্লাসটি বেছে নিতে পারে, সেজন্য মূল অ্যাডমিন প্যানেল → কনটেন্ট → ব্যাচ তালিকা-তেও ঠিক একই নামে ব্যাচ রাখুন।</div>' +
        '<div class="m-err" id="m_err" role="alert" hidden></div>' +
        '<div class="mf"><button type="button" class="bt g" data-a="cm">বাতিল</button><button type="button" class="bt" data-a="save_cls">সংরক্ষণ</button></div>');
      return;
    }
    if (a === "save_cls") {
      let nm = ($("c_nm") && $("c_nm").value || "").trim();
      if (!nm) return modalErr("ক্লাসের নাম লিখুন");
      clearModalErr();
      withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
        return api("POST", "/rest/v1/mcq_classes", { name: nm, sort: STATE.classes.length + 1 }).then(function() {
          closeM(); toast("ক্লাস যোগ হয়েছে ✓"); return loadAll();
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "dc") {
      let cnm = b.dataset.nm || "এই ক্লাস";
      confirmBox("ক্লাসটি মুছবেন?", "“" + esc(cnm) + "” এবং এর অধীনের সব বিষয় মুছে যাবে। আগে তৈরি করা পরীক্ষায় লেখা থাকলে সেটি থেকে যাবে।", "dc_ok", b.dataset.id, "মুছুন", true);
      return;
    }
    if (a === "dc_ok") {
      let dcid = b.dataset.id;
      withBusy(b, "মুছছে...", function() {
        return api("DELETE", "/rest/v1/mcq_classes?id=eq." + encodeURIComponent(dcid)).then(function() {
          closeM(); toast("ক্লাস মুছে ফেলা হয়েছে"); return loadAll();
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "ns") {
      let scid = b.dataset.cid;
      modal(head("নতুন বিষয় / প্রশ্নপত্র") + '<label class="l" for="s_nm">বিষয়ের নাম</label><input id="s_nm" type="text" placeholder="বীজগণিত">' +
        '<div class="m-err" id="m_err" role="alert" hidden></div>' +
        '<div class="mf"><button type="button" class="bt g" data-a="cm">বাতিল</button><button type="button" class="bt" data-a="save_sub" data-cid="' + esc(scid) + '">সংরক্ষণ</button></div>');
      return;
    }
    if (a === "save_sub") {
      let snm = ($("s_nm") && $("s_nm").value || "").trim();
      if (!snm) return modalErr("বিষয়ের নাম লিখুন");
      clearModalErr();
      let scid2 = b.dataset.cid;
      withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
        return api("POST", "/rest/v1/mcq_subjects", { class_id: scid2, name: snm, sort: STATE.subjects.length + 1 }).then(function() {
          closeM(); toast("বিষয় যোগ হয়েছে ✓"); return loadAll();
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "ds") {
      confirmBox("বিষয়টি মুছবেন?", "“" + esc(b.dataset.nm || "এই বিষয়") + "” তালিকা থেকে মুছে যাবে।", "ds_ok", b.dataset.id, "মুছুন", true);
      return;
    }
    if (a === "ds_ok") {
      let dsid = b.dataset.id;
      withBusy(b, "মুছছে...", function() {
        return api("DELETE", "/rest/v1/mcq_subjects?id=eq." + encodeURIComponent(dsid)).then(function() {
          closeM(); toast("বিষয় মুছে ফেলা হয়েছে"); return loadAll();
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "ne") return openExamModal(null);
    if (a === "ee") return openExamModal(b.dataset.id);
    if (a === "save_exam") {
      let title = ($("e_title") && $("e_title").value || "").trim();
      if (!title) return modalErr("পরীক্ষার নাম দিন");
      let aud = $("e_aud").value === "course" ? "course" : "public";
      let courseId = aud === "course" ? $("e_course").value : "";
      if (aud === "course" && !courseId) return modalErr("কোর্সভিত্তিক পরীক্ষার জন্য একটি কোর্স বেছে নিন");
      let dur = parseInt($("e_dur").value, 10) || 0;
      if (dur < 1 || dur > 600) return modalErr("সময়কাল ১ থেকে ৬০০ মিনিটের মধ্যে দিন");
      let neg = Math.max(0, Math.min(5, parseFloat($("e_neg").value) || 0));
      let maxAtt = Math.max(1, Math.min(50, parseInt($("e_max").value, 10) || 1));
      let preMin = Math.max(0, Math.min(120, parseInt($("e_pre").value, 10) || 0));
      let stVal = $("e_st").value, enVal = $("e_en").value, stIso = null, enIso = null;
      if (enVal && !stVal) return modalErr("শুরুর সময় দিন");
      if (stVal) {
        let sd = new Date(stVal);
        if (isNaN(sd.getTime())) return modalErr("শুরুর সময় সঠিক নয়");
        stIso = sd.toISOString();
        let ed = enVal ? new Date(enVal) : new Date(sd.getTime() + dur * 60000);
        if (isNaN(ed.getTime())) return modalErr("শেষের সময় সঠিক নয়");
        enIso = ed.toISOString();
        if (ed.getTime() < sd.getTime() + dur * 60000) return modalErr("শেষের সময় শুরুর সময় + সময়কালের পরে হতে হবে");
      }
      let payload = {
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
      let eid = b.dataset.id;
 // a locked schedule (students already started) keeps the stored start/duration: do not resend them
      let cur = eid ? getExam(eid) : null;
      if (cur && $("e_st").disabled) { delete payload.starts_at; delete payload.duration_min; }
      clearModalErr();
      withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
        let prevIds = {};
        if (!eid) STATE.exams.forEach(function(ex) { prevIds[ex.id] = 1; });
        let p = eid
          ? api("PATCH", "/rest/v1/mcq_exams?id=eq." + encodeURIComponent(eid), payload)
          : api("POST", "/rest/v1/mcq_exams", Object.assign({ published: false }, payload), "return=representation");
        return p.then(function(ret) {
          let created = (!eid && Array.isArray(ret) && ret[0] && ret[0].id) ? ret[0].id : (!eid && ret && ret.id ? ret.id : "");
          if (created) STATE.activeExamId = created;
          closeM(); toast("পরীক্ষা সংরক্ষিত হয়েছে ✓");
          return loadAll().then(function() {
            if (!eid && !created) {
              let added = STATE.exams.filter(function(ex) { return !prevIds[ex.id] && ex.title === title; })[0];
              if (added) { STATE.activeExamId = added.id; render(); }
            }
          });
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "pub") {
      let ex = getExam(b.dataset.id);
      if (!ex) return;
      if (ex.published) {
        if (examStatus(ex) === "running") {
          confirmBox("চলমান পরীক্ষা আনপাবলিশ করবেন?", "আনপাবলিশ করলে নতুন কোনো শিক্ষার্থী পরীক্ষা শুরু করতে পারবে না। যারা এখন দিচ্ছে তারা শেষ করতে পারবে।", "unpub_ok", ex.id, "আনপাবলিশ করুন", true);
        } else {
          setPublished(ex.id, false);
        }
        return;
      }
      if (!qCountOf(ex)) return toast("প্রশ্ন ছাড়া পাবলিশ করা যাবে না — আগে প্রশ্ন যোগ করুন");
      if (!ex.starts_at || !ex.ends_at) { toast("পাবলিশ করতে আগে শুরু ও শেষের সময় ঠিক করুন"); return openExamModal(ex.id); }
      if (ex.audience === "course" && !ex.course_id) { toast("কোর্সভিত্তিক পরীক্ষার জন্য একটি কোর্স বেছে নিন"); return openExamModal(ex.id); }
      if (Date.parse(ex.ends_at) <= nowMs()) { toast("শেষের সময় পেরিয়ে গেছে — নতুন সময় দিন"); return openExamModal(ex.id); }
      let whoTxt = ex.audience === "course"
        ? "“" + esc(ex.course_title || "") + "” কোর্সের ভর্তি শিক্ষার্থীরা"
        : (ex.class_name ? "শুধু <b>“" + esc(ex.class_name) + "”</b> ক্লাসের সাইন-ইন করা শিক্ষার্থীরা" : "সাইন-ইন করা সব ক্লাসের শিক্ষার্থীরা");
      modal(head("পরীক্ষা পাবলিশ করবেন?") +
        '<p class="mu" style="margin-top:0">পাবলিশ করলে ' + whoTxt + " ড্যাশবোর্ডের পরীক্ষা পাতায় এটি দেখতে পাবে।</p>" +
        '<dl class="cf"><dt>পরীক্ষা</dt><dd>' + esc(ex.title) + "</dd>" +
        '<dt>কারা দেবে</dt><dd>' + (ex.audience === "course" ? esc(ex.course_title || "কোর্স এক্সাম") : (ex.class_name ? "পাবলিক · শুধু " + esc(ex.class_name) : "পাবলিক · সব ক্লাস")) + "</dd>" +
        "<dt>প্রশ্ন</dt><dd>" + bn(qCountOf(ex)) + "টি</dd><dt>শুরু</dt><dd>" + fmtDate(ex.starts_at) + "</dd><dt>শেষ</dt><dd>" + fmtDate(ex.ends_at) +
        "</dd><dt>সময়কাল</dt><dd>" + bn(ex.duration_min) + " মিনিট</dd></dl>" +
        '<div class="mf"><button type="button" class="bt g" data-a="cm">বাতিল</button><button type="button" class="bt" data-a="pub_ok" data-id="' + esc(ex.id) + '">পাবলিশ করুন</button></div>');
      return;
    }
    if (a === "pub_ok") { closeM(); setPublished(b.dataset.id, true); return; }
    if (a === "unpub_ok") { closeM(); setPublished(b.dataset.id, false); return; }
    if (a === "de") {
      let dx = getExam(b.dataset.id);
      if (!dx) return;
      let nSub = +dx.submitted_count || 0;
      if (nSub > 0) {
        modal(head("মুছে ফেলা যাবে না") + '<p class="mu" style="margin-top:0">এই পরীক্ষায় ' + bn(nSub) + " জনের ফলাফল আছে, তাই মুছে ফেলা যাবে না। চাইলে এটি আনপাবলিশ করে রাখুন।</p>" +
          '<div class="mf"><button type="button" class="bt" data-a="cm">ঠিক আছে</button></div>');
      } else {
        confirmBox("পরীক্ষাটি মুছবেন?", "“" + esc(dx.title) + "” এবং এর সব প্রশ্ন মুছে যাবে। এটি ফেরানো যাবে না।", "de_ok", dx.id, "মুছুন", true);
      }
      return;
    }
    if (a === "de_ok") {
      let did = b.dataset.id;
      withBusy(b, "মুছছে...", function() {
        return api("DELETE", "/rest/v1/mcq_exams?id=eq." + encodeURIComponent(did)).then(function() {
          closeM(); toast("পরীক্ষা মুছে ফেলা হয়েছে"); return loadAll();
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "gores") {
      STATE.resExamId = b.dataset.id;
      STATE.resTab = "res";
      STATE.qSearch = "";
      V = "res";
      render();
      loadResults(STATE.resExamId, true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (a === "ef") {
      STATE.audFilter = b.dataset.c;
      render();
      return;
    }
    if (a === "qbank") {
      STATE.activeExamId = b.dataset.id;
      STATE.qSearch = "";
      V = "qs";
      loadQuestions(STATE.activeExamId).then(render);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (a === "nq") return openQuestionModal(null);
    if (a === "eq") return openQuestionModal(b.dataset.id);
    if (a === "ca") {
      Q_EDIT.correct = +b.dataset.j;
      document.querySelectorAll("[data-a=ca]").forEach(function(el, idx) { el.classList.toggle("on", idx === Q_EDIT.correct); });
      clearModalErr();
      return;
    }
    if (a === "add_opt") {
      syncEditOpts();
      if (Q_EDIT.opts.length < 6) {
        Q_EDIT.opts.push("");
        if (window._renderOptRows) window._renderOptRows();
      }
      return;
    }
    if (a === "rm_opt") {
      let rj = +b.dataset.j;
      syncEditOpts();
      if (Q_EDIT.opts.length > 2 && rj >= 0 && rj < Q_EDIT.opts.length) {
        Q_EDIT.opts.splice(rj, 1);
        if (rj < Q_EDIT.correct) Q_EDIT.correct--;
        else if (rj === Q_EDIT.correct) {
          Q_EDIT.correct = 0;
          toast("চিহ্নিত সঠিক উত্তরটি মুছে গেছে — অনুগ্রহ করে সঠিক উত্তরটি আবার বেছে নিন");
        }
        if (Q_EDIT.correct >= Q_EDIT.opts.length) Q_EDIT.correct = 0;
        if (window._renderOptRows) window._renderOptRows();
      }
      return;
    }
    if (a === "sq") {
      syncEditOpts();
      let qTxt = ($("f_q") && $("f_q").value || "").trim();
      if (!qTxt) return modalErr("প্রশ্ন লিখুন");
      let opts = [];
      for (let j = 0; j < Q_EDIT.opts.length; j++) {
        let ov = String(Q_EDIT.opts[j] || "").trim();
        if (!ov) return modalErr("সব অপশন পূরণ করুন");
        opts.push(ov);
      }
      if (Q_EDIT.correct < 0 || Q_EDIT.correct >= opts.length) return modalErr("সঠিক উত্তর বেছে নিন");
      let addNext = b.dataset.next === "1";
      clearModalErr();
      withBusy(b, "সংরক্ষণ হচ্ছে...", function() {
        return rpc("admin_save_question", {
          p_exam: STATE.activeExamId,
          p_id: Q_EDIT.id,
          p_q: qTxt,
          p_options: opts,
          p_correct: Q_EDIT.correct,
          p_explanation: ($("f_e") && $("f_e").value || "").trim() || null,
          p_topic: ($("f_top") && $("f_top").value || "").trim() || null,
          p_pos: parseInt($("f_pos").value, 10) || null
        }).then(function() {
          return refreshActiveQuestions().then(function() {
            render();
            if (addNext) {
              toast("প্রশ্ন সংরক্ষিত হয়েছে ✓ — পরের প্রশ্ন লিখুন");
              openQuestionModal(null);
            } else {
              closeM();
              toast("প্রশ্ন সংরক্ষিত হয়েছে ✓");
            }
          });
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "dq") {
      let qid = b.dataset.id;
      let curQs = STATE.questionsByExam[STATE.activeExamId] || [];
      let qObj = curQs.filter(function(x) { return x.id === qid; })[0];
      confirmBox("প্রশ্নটি মুছবেন?", (qObj ? "“" + esc(qObj.q.slice(0, 90)) + (qObj.q.length > 90 ? "…" : "") + "” স্থায়ীভাবে মুছে যাবে।" : "এই প্রশ্নটি স্থায়ীভাবে মুছে যাবে।"), "dq_ok", qid, "মুছুন", true);
      return;
    }
    if (a === "dq_ok") {
      let dqid = b.dataset.id;
      withBusy(b, "মুছছে...", function() {
        return api("DELETE", "/rest/v1/mcq_questions?id=eq." + encodeURIComponent(dqid)).then(function() {
          closeM(); toast("প্রশ্ন মুছে ফেলা হয়েছে");
          return refreshActiveQuestions().then(render);
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "im") return openImportModal();
    if (a === "dl_tpl") {
      dlSave("mcq-template.csv", "\ufeffQuestion,A,B,C,D,Answer,Explanation,Topic\nবাংলাদেশের রাজধানী কোনটি?,ঢাকা,চট্টগ্রাম,সিলেট,খুলনা,A,ঢাকা বাংলাদেশের রাজধানী,সাধারণ জ্ঞান\n", "text/csv;charset=utf-8");
      return;
    }
    if (a === "do_import") {
      if (!STATE.importRows.length) return;
      clearModalErr();
      withBusy(b, "ইমপোর্ট হচ্ছে...", function() {
        return rpc("admin_import_questions", {
          p_exam: STATE.activeExamId,
          p_rows: STATE.importRows.map(function(r) {
            return { q: r.q, options: r.options, correct: r.correct, explanation: r.explanation || null, topic: r.topic || null };
          })
        }).then(function(res) {
          if (!res || res.ok === false) {
            modalErr((res && res.msg) || "ইমপোর্ট ব্যর্থ হয়েছে");
            return;
          }
          closeM();
          let impN = res.imported != null ? res.imported : STATE.importRows.length;
          let skipN = res.skipped || 0;
          toast(bn(impN) + "টি প্রশ্ন ইমপোর্ট হয়েছে ✓" + (skipN ? " (" + bn(skipN) + "টি বাদ পড়েছে)" : ""));
          return refreshActiveQuestions().then(render);
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "rtab") {
      STATE.resTab = b.dataset.v;
      render();
      return;
    }
    if (a === "r_ref") {
      loadResults(STATE.resExamId);
      return;
    }
    if (a === "r_rg") {
      confirmBox("উত্তরপত্র পুনর্মূল্যায়ন করবেন?", "কোনো প্রশ্নের সঠিক উত্তর সংশোধন করলে, সব শিক্ষার্থীর নম্বর নতুন উত্তর অনুযায়ী আবার হিসাব করা হবে।", "r_rg_ok", STATE.resExamId, "পুনর্মূল্যায়ন চালান", false);
      return;
    }
    if (a === "r_rg_ok") {
      let rexId = b.dataset.id || STATE.resExamId;
      withBusy(b, "হিসাব হচ্ছে...", function() {
        return rpc("admin_regrade_exam", { p_exam: rexId }).then(function(res) {
          closeM();
          toast("পুনর্মূল্যায়ন সম্পন্ন — " + bn((res && res.changed) || 0) + "টির স্কোর বদলেছে");
          return loadResults(rexId);
        }).catch(function(err) { modalErr(trErr(err)); });
      });
      return;
    }
    if (a === "r_csv" || a === "r_xlsx") {
      let R = STATE.resultsByExam[STATE.resExamId] || [];
      if (!R.length) return toast("ডাউনলোড করার মতো ফলাফল নেই");
      let rex = getExam(STATE.resExamId);
      let base = mqSafeName((rex ? rex.title : "exam") + "-results");
      if (a === "r_xlsx") {
        if (typeof XLSX === "undefined") { toast("Excel লাইব্রেরি লোড হয়নি — CSV ডাউনলোড করুন"); return; }
        try {
          let wb = XLSX.utils.book_new();
          let ws1 = XLSX.utils.aoa_to_sheet(mqResultRows(R));
          ws1["!cols"] = [{ wch: 6 }, { wch: 26 }, { wch: 10 }, { wch: 14 }, { wch: 28 }, { wch: 8 }, { wch: 9 }, { wch: 7 }, { wch: 9 }, { wch: 7 }, { wch: 9 }, { wch: 12 }, { wch: 11 }, { wch: 17 }];
          XLSX.utils.book_append_sheet(wb, ws1, "Results");
          let QS = STATE.statsByExam[STATE.resExamId] || [];
          if (QS.length) {
            let ws2 = XLSX.utils.aoa_to_sheet(mqStatRows(QS));
            ws2["!cols"] = [{ wch: 6 }, { wch: 70 }, { wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 9 }];
            XLSX.utils.book_append_sheet(wb, ws2, "Question stats");
          }
          dlSave(base + ".xlsx", XLSX.write(wb, { bookType: "xlsx", type: "array" }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
          toast("Excel ডাউনলোড হয়েছে ✓");
        } catch (err) { toast("Excel তৈরি করা যায়নি — CSV ডাউনলোড করুন"); }
        return;
      }
      let lines = mqResultRows(R).map(function(row, idx) {
        return row.map(function(c) { return idx === 0 || typeof c === "number" ? String(c) : csvCell(c); }).join(",");
      });
      dlSave(base + ".csv", "\ufeff" + lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8");
      toast("CSV ডাউনলোড হয়েছে ✓");
      return;
    }
  });

  document.addEventListener("change", function(e) {
    let t = e.target;
    if (t.id === "sel_ex") {
      STATE.activeExamId = t.value;
      STATE.qSearch = "";
      loadQuestions(STATE.activeExamId).then(render);
    } else if (t.id === "sel_rex") {
      STATE.resExamId = t.value;
      STATE.qSearch = "";
      loadResults(STATE.resExamId);
    } else if (t.id === "imp_file" && t.files && t.files[0]) {
      let f = t.files[0];
      let pv = $("imp_pv"), go = $("imp_go");
      clearModalErr();
      if (/\.xls$/i.test(f.name)) {
        pv.innerHTML = '<span style="color:var(--er);font-weight:600">পুরোনো .xls ফরম্যাট সমর্থিত নয় — Excel-এ ফাইলটি .xlsx বা .csv হিসেবে সেভ করে আপলোড করুন।</span>';
        go.disabled = true;
        return;
      }
      let isCsv = /\.csv$/i.test(f.name);
      let reader = new FileReader();
      reader.onload = function() {
        let p;
        if (isCsv) {
          let rawBytes = new Uint8Array(reader.result);
          let txt = new TextDecoder("utf-8", { fatal: false }).decode(rawBytes);
          if (txt.indexOf("\ufffd") >= 0) {
            pv.innerHTML = '<span style="color:var(--er);font-weight:600">ফাইলটিতে অপঠনযোগ্য অক্ষর আছে — UTF-8 CSV হিসেবে সেভ করুন।</span>';
            go.disabled = true;
            return;
          }
          p = Promise.resolve(mqParseCsv(txt));
        } else {
          p = mqReadXlsx(reader.result);
        }
        p.then(function(rows) {
          let res = mqRowsToQuestions(rows);
          STATE.importRows = res.good;
          STATE.importBad = res.bad;
          let msg = "<b>" + bn(res.good.length) + "টি প্রশ্ন ঠিক আছে</b>";
          if (res.bad.length) {
            msg += " · <span style='color:var(--wa)'>" + bn(res.bad.length) + "টি সারি বাদ যাবে (" +
              res.bad.slice(0, 4).map(function(b) { return "সারি " + bn(b.row) + ": " + esc(b.why); }).join("; ") + ")</span>";
          }
          pv.innerHTML = msg;
          go.disabled = !res.good.length;
          if (res.good.length) go.textContent = bn(res.good.length) + "টি প্রশ্ন ইমপোর্ট করুন";
        }).catch(function(err) {
          pv.innerHTML = '<span style="color:var(--er);font-weight:600">' + esc(err.message || "ফাইল পড়া যায়নি") + "</span>";
          go.disabled = true;
        });
      };
      reader.readAsArrayBuffer(f);
    }
  });

  document.addEventListener("input", function(e) {
    if (e.target.id === "srch") {
      STATE.qSearch = e.target.value;
      updateSearchList();
    }
  });

  let lastSig = "";
  setInterval(function() {
    if (!STATE.ready || (V !== "dash" && V !== "exm")) return;
    let sig = STATE.exams.map(function(e) { return e.id + examStatus(e); }).join("|");
    let busy = $("ov").className.indexOf("on") >= 0 || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
    if (!busy) {
      if (lastSig && sig !== lastSig) render();
      lastSig = sig;
    }
  }, 15000);

  $("out").onclick = doLogout;

 /* Boot & Authorization Gate */
  function boot() {
    loadSess();
 /* Clear any legacy localStorage prototype keys so no stale browser data remains */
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
