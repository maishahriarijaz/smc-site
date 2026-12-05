// Scheduled MCQ Exams catalog, monotonic countdowns, waiting room, and full-screen exam runner (ES Module)
export function initExamsFeature() {
  const ctx = window.__SMC_DASH_CTX;
  if (!ctx) return;
  const { api, rpc, X, ST, S, A, okUrl, dt, ago, bn, esc, toast, $, $$, load, prep, wrap, why, getSession } = ctx;
  const { PUB, pfPct } = window;

  // Keyboard accessibility: allow 1-4 keys on focused exam question card without breaking locked answers
    /* ======================= v35 Part 4: the Exams page inside the dashboard =======================
     Tabs: my course exams / free public exams / results. Every card follows the SERVER state from get_mcq_catalog():
     upcoming (countdown) -> open (start) -> finished (result + answer review).
     Countdowns run on a monotonic clock (performance.now) from the server's seconds_to_start, so changing the phone's
     date or time gains nothing; at zero the page asks the server again and only then opens the exam.
     Hand-off to Part 5: window.SMC_EXAM_RUN(examId, ctx) is the exam screen (Part 5 defines it). Part 4 never calls
     start_exam, so no attempt is used up before the exam screen exists. */
  let MX = { list: null, at: 0, tab: "", userTab: false, loading: null, err: "", uid: "", gen: 0, seq: 0, rfAt: 0, timer: 0, wr: null, ov: null, run: null };
  let MX_LT = ["ক", "খ", "গ", "ঘ", "ঙ", "চ"];
  function mxSync() { /* a different student (or a logout) never sees the previous student's list */
    const sess = getSession();
    let u = (sess && sess.user && sess.user.id) || "";
    if (MX.uid === u) return;
    mxCloseOv(true); MX.list = null; MX.at = 0; MX.err = ""; MX.tab = ""; MX.userTab = false; MX.loading = null; MX.gen++; MX.uid = u;
  }
  function mxLoad(force) {
    mxSync();
    if (!getSession()) return Promise.resolve();
    if (MX.loading && !force) return MX.loading;
    let gen = MX.gen, seq = ++MX.seq;
    let p = rpc("get_mcq_catalog").then(function(r) {
      if (gen !== MX.gen || seq !== MX.seq) return; /* a newer request (or another student) replaced this one */
      let t0 = performance.now(); /* taken when the answer arrives: a slow network can only make the countdown longer, never shorter */
      MX.list = (Array.isArray(r) ? r : []).map(function(x) {
        x._s = x.seconds_to_start == null ? null : t0 + x.seconds_to_start * 1000;
        x._e = x.seconds_to_end == null ? null : t0 + x.seconds_to_end * 1000;
        return x;
      });
      MX.err = "";
    }, function(e) { if (gen === MX.gen && seq === MX.seq) MX.err = why(e); }).then(function() {
      if (gen !== MX.gen || seq !== MX.seq) return;
      MX.at = Date.now(); MX.loading = null; mxPaint();
    });
    MX.loading = p;
    return p;
  }
  function mxNeed() { /* load on first use, and again when the data is older than 30 s (8 s after a failure) */
    mxSync();
    if (!getSession() || MX.loading) return;
    let age = Date.now() - MX.at;
    if (MX.list == null ? age > 8000 : age > 30000) mxLoad();
  }
  function mxPaint() {
    if (!document.body.classList.contains("pf")) return;
    if (window.pfPg === "ex" || window.pfPg === "dash" || (window.pfPg === "cr" && window.crv && window.crv.l === 1 && window.crv.tb === "e")) window.pfRender();
    mxWrSync();
  }
  function mxFind(id) { return (MX.list || []).filter(function(x) { return x.id === id; })[0]; }
  function pad2(n) { return (n < 10 ? "০" : "") + bn(n); }
  function cdFmt(sec) {
    sec = Math.max(0, sec | 0);
    let d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return (d ? bn(d) + " দিন " : "") + pad2(h) + ":" + pad2(m) + ":" + pad2(s);
  }
  function secLeft(t) { return t == null ? 0 : Math.max(0, Math.ceil((t - performance.now()) / 1000)); }
  function fdt(x) { /* "১৬ নভেম্বর, রাত ৮:০০" - Bangla day-part words instead of AM/PM */
    let d = new Date(x); if (isNaN(d)) return "";
    let h = d.getHours(), p = h < 4 ? "রাত" : h < 6 ? "ভোর" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
    return d.toLocaleDateString("bn-BD", { day: "numeric", month: "long" }) + ", " + p + " " + bn(h % 12 || 12) + ":" + pad2(d.getMinutes());
  }
  function num(n) { return Number(n || 0).toLocaleString("bn-BD", { maximumFractionDigits: 2 }); }
  function mxMeta(x) {
    let p = [];
    if (+x.questions) p.push(bn(x.questions) + "টি প্রশ্ন");
    if (+x.duration_min) p.push(bn(x.duration_min) + " মিনিট");
    if (+x.neg_mark) p.push("ভুল উত্তরে −" + num(x.neg_mark));
    let l = [S(x.subject), S(x.topic)].filter(Boolean).join(" · ");
    return p.join(" · ") + (l ? " · " + l : "");
  }
  function mxAud(x) { return x.audience === "course" ? (S(x.course_title) || "কোর্স এক্সাম") : "ফ্রি পাবলিক"; }
  function mxScore(l) {
    let den = +l.max_score || +l.total || 0;
    return "<div class='mx-sc'><span class='mx-sn'>স্কোর <b>" + num(l.score) + (l.max_score != null && +l.max_score !== +l.total ? "/" + num(l.max_score) : "") + "</b></span><span>সঠিক " + bn(l.correct || 0) + "</span><span>ভুল " + bn(l.wrong || 0) +
      "</span><span>বাদ " + bn(l.skipped || 0) + "</span><span>মোট " + bn(l.total || 0) + "টি</span></div>";
  }
  function mxCard(x, o) {
    o = o || {};
    let id = esc(x.id), st = x.state, l = x.my_last, pre = (+x.pre_minutes || 0) * 60;
    let bd = st === "open" ? ["op", "চলছে"] : st === "upcoming" ? ["up", "আসন্ন"] : ["fn", "শেষ"];
    let h = "<div class='mx-c' data-xid='" + id + "'><div class='mx-top'><h4>" + esc(x.title) + "</h4><span class='mx-st " + bd[0] + "'>" + bd[1] + "</span></div>" +
      "<p class='mx-m'>" + (o.aud ? esc(mxAud(x)) + " · " : "") + esc(mxMeta(x)) + "</p>" +
      "<p class='mx-m'>শুরু: " + esc(fdt(x.starts_at)) + " · শেষ: " + esc(fdt(x.ends_at)) + "</p>";
    if (st === "upcoming") {
      let s = secLeft(x._s), can = s > 0 && s <= pre;
      h += "<div class='mx-cd'><span>শুরু হতে</span><b data-cd='" + id + "'>" + cdFmt(s) + "</b></div>" +
        "<button class='mx-b' type='button' data-xa='wait' data-id='" + id + "' data-xb='" + id + "'" + (can ? "" : " disabled") + ">" + (can ? "ওয়েটিং রুমে ঢুকুন" : "এখনো শুরু হয়নি") + "</button>" +
        (pre ? "<p class='mx-m mx-h' data-xh='1'" + (can ? " hidden" : "") + ">ওয়েটিং রুম শুরুর " + bn(x.pre_minutes) + " মিনিট আগে খুলবে।</p>" : "");
    } else if (st === "open") {
      h += "<div class='mx-cd'><span>শেষ হতে</span><b data-ce='" + id + "'>" + cdFmt(secLeft(x._e)) + "</b></div>";
      if (l) h += mxScore(l);
      if (x.in_progress) h += "<button class='mx-b' type='button' data-xa='start' data-id='" + id + "'>পরীক্ষা চালিয়ে যান</button>";
      else if (x.can_start) {
        h += "<button class='mx-b' type='button' data-xa='start' data-id='" + id + "'>পরীক্ষা শুরু করুন</button>";
        if (secLeft(x._e) < (+x.duration_min || 0) * 60) h += "<p class='mx-m'>দেরিতে শুরু করলেও পরীক্ষা নির্ধারিত শেষ সময়েই বন্ধ হবে।</p>";
      } else h += "<button class='mx-b' type='button' disabled>চেষ্টার লিমিট শেষ</button>";
      if (l) h += "<button class='mx-b o' type='button' data-xa='review' data-at='" + esc(l.attempt) + "'>উত্তর দেখুন</button>";
    } else {
      h += l ? mxScore(l) + "<button class='mx-b o' type='button' data-xa='review' data-at='" + esc(l.attempt) + "'>উত্তর দেখুন</button>" : "<p class='mx-m'>আপনি এই পরীক্ষায় অংশ নেননি।</p>";
    }
    return h + "</div>";
  }
  function mxGroups(arr) {
    let g = [], ix = {};
    arr.forEach(function(x) {
      let k = x.course_id || "";
      if (!(k in ix)) { ix[k] = g.length; g.push({ t: S(x.course_title) || "কোর্স এক্সাম", a: [] }); }
      g[ix[k]].a.push(x);
    });
    return g;
  }
  function mxTabCourse(L, D) {
    let ex = L.filter(function(x) { return x.audience === "course"; });
    if (!ex.length) return "<div class='pf-c'>" + (D.courses.length ? window.pfEmpty("এখনো কোনো কোর্স এক্সাম নেই", "আপনার কোর্সের পরীক্ষা নির্ধারিত হলে এখানে দেখা যাবে।") : window.pfEmpty("কোনো কোর্সে ভর্তি নেই", "কোর্সে ভর্তি হলে সেই কোর্সের পরীক্ষা এখানে দেখা যাবে।", "কোর্স দেখুন", "browse")) + "</div>";
    return mxGroups(ex).map(function(g) { return "<h3 class='mx-gh'>" + esc(g.t) + "</h3>" + g.a.map(function(x) { return mxCard(x); }).join(""); }).join("");
  }
  function mxTabPublic(L) {
    let ex = L.filter(function(x) { return x.audience !== "course"; });
    let h = ex.length ? ex.map(function(x) { return mxCard(x); }).join("") : "<div class='pf-c'>" + window.pfEmpty("এখনো কোনো ফ্রি পরীক্ষা নেই", "নতুন ফ্রি পরীক্ষা যুক্ত হলে এখানে দেখা যাবে।") + "</div>";
    if (PUB.length) h += "<div class='pf-c'><h3>অন্যান্য এক্সাম (লিংক)</h3>" + PUB.map(function(x) {
      let u = okUrl(x[2]);
      return "<div style='margin:0.625rem 0'><b style='font-weight:500'>" + esc(x[0]) + "</b><small style='display:block;color:#52525b;font-size:0.875rem'>" + esc(x[1]) + "</small>" +
        (u ? "<a class='pf-b p' href='" + esc(u) + "' target='_blank' rel='noopener noreferrer' style='display:inline-block;margin-top:0.5rem'>পরীক্ষায় যান ↗</a>" : "<small style='display:block;color:#52525b;margin-top:0.25rem'>লিংক শীঘ্রই যুক্ত হবে</small>") + "</div>";
    }).join("") + "</div>";
    return h;
  }
  function mxTabResults(L, D) {
    let rs = L.filter(function(x) { return x.my_last; }).sort(function(a, b) { return new Date(b.my_last.submitted_at) - new Date(a.my_last.submitted_at); });
    let h = rs.length ? rs.map(function(x) { return mxCard(x, { aud: true }); }).join("") : "<div class='pf-c'>" + window.pfEmpty("এখনো কোনো ফলাফল নেই", "পরীক্ষায় অংশ নিলে ফলাফল এখানে দেখা যাবে।") + "</div>";
    if (D.results.length) {
      let avg = Math.round(D.results.reduce(function(s, r) { return s + (r[2] ? r[1] / r[2] : 0) * 100; }, 0) / D.results.length);
      h += "<div class='pf-c'><h3>আগের কোর্স এক্সামের রেজাল্ট</h3>" + D.results.map(function(r) {
        return "<div class='pf-row' style='display:block'><div style='display:flex;justify-content:space-between;gap:0.75rem;margin-bottom:0.5rem'><span>" + esc(r[0]) + "<small>" + esc(r[3]) + "</small></span><b>" + bn(r[1]) + "/" + bn(r[2]) + "</b></div><div class='pf-bar'><i style='width:" + pfPct(r[1], r[2]) + "%'></i></div></div>";
      }).join("") + "<div class='pf-row'><span>গড় নম্বর</span><b>" + bn(avg) + "%</b></div></div>";
    }
    return h;
  }
  const MX_RM = ["i.", "ii.", "iii."];
  function mxQExtraHtml(q) {
    let h = "";
    if (q.qtype === "stem" && q.stem) h += "<div class='mx-stem'>" + esc(q.stem) + "</div>";
    if (q.qtype === "poly" && Array.isArray(q.stmts) && q.stmts.length) {
      h += "<div class='mx-stmts'>" + q.stmts.map(function(st, k) {
        return "<div><span class='mx-rm'>" + (MX_RM[k] || bn(k + 1) + ".") + "</span> <span>" + esc(st) + "</span></div>";
      }).join("") + "</div>";
    }
    return h;
  }
  window.pgEx = function(D) {
    mxNeed(); mxStart();
    let L = MX.list, portalNotice = S(L && L[0] && L[0].portal_notice) || S(window.SMC_SITE && window.SMC_SITE.settings && window.SMC_SITE.settings.mcq_portal && window.SMC_SITE.settings.mcq_portal.notice);
    let h = "<h2 class='ds-h'>Exams</h2><p class='ds-sub'>নির্ধারিত সময়ের MCQ পরীক্ষা এখানেই দিন — শুরুর আগে কাউন্টডাউন দেখা যাবে।</p>" +
      (L && portalNotice ? "<p class='ex-nt' style='margin:0 0 0.875rem'>" + esc(portalNotice) + "</p>" : "");
    if (L == null) {
      return h + (MX.err ? "<div class='pf-c'><div class='pf-em'><b>পরীক্ষার তালিকা লোড করা যায়নি</b>" + esc(MX.err) + "<br><button class='mx-b' type='button' data-xa='reload'>আবার চেষ্টা করুন</button></div></div>"
        : "<div class='pf-c mx-ld'>পরীক্ষার তালিকা লোড হচ্ছে…</div>");
    }
    let nc = L.filter(function(x) { return x.audience === "course"; }).length, np = L.filter(function(x) { return x.audience !== "course"; }).length, nr = L.filter(function(x) { return x.my_last; }).length;
    if (!MX.tab || (!MX.userTab && ((MX.tab === "c" && !nc && np) || (MX.tab === "p" && !np && nc)))) MX.tab = nc ? "c" : "p";
    h += "<div class='mx-tabs' role='tablist'>" + [["c", "আমার কোর্সের এক্সাম", nc], ["p", "ফ্রি পাবলিক এক্সাম", np], ["r", "ফলাফল", nr]].map(function(t) {
      return "<button type='button' role='tab' aria-selected='" + (MX.tab === t[0]) + "' class='" + (MX.tab === t[0] ? "on" : "") + "' data-xa='tab' data-t='" + t[0] + "'>" + t[1] + (t[2] ? "<em>" + bn(t[2]) + "</em>" : "") + "</button>";
    }).join("") + "</div>";
    return h + (MX.tab === "c" ? mxTabCourse(L, D) : MX.tab === "r" ? mxTabResults(L, D) : mxTabPublic(L));
  };
  wrap("pgDash", function(h) { /* the overview card counts the exams that are open or coming up */
    mxNeed();
    let n = (MX.list ? MX.list.filter(function(x) { return x.state !== "finished"; }).length : 0) + PUB.length;
    return h.replace(/(<button class='ds-card' data-a='go' data-p='ex'[^>]*><div class='ds-ci'>.*?<\/div><b>)[^<]*(<\/b><span>)[^<]*(<\/span>)/, "$1" + bn(n) + "$2Exams$3");
  });

 /* clock: one 1-second timer updates the countdown text in place (no re-render) */
  function mxStart() { if (!MX.timer) MX.timer = setInterval(mxTick, 1000); }
  function mxTick() {
    let now = performance.now(), els = document.querySelectorAll("[data-cd],[data-ce],[data-xb]"), due = false;
    if (!els.length && !MX.wr) { clearInterval(MX.timer); MX.timer = 0; return; }
    [].forEach.call(els, function(el) {
      let x = mxFind(el.getAttribute("data-cd") || el.getAttribute("data-ce") || el.getAttribute("data-xb"));
      if (!x) return;
      let s;
      if (el.hasAttribute("data-cd")) { s = secLeft(x._s); el.textContent = cdFmt(s); }
      else if (el.hasAttribute("data-ce")) { s = secLeft(x._e); el.textContent = cdFmt(s); }
      else {
        s = secLeft(x._s);
        let can = s > 0 && s <= (+x.pre_minutes || 0) * 60;
        el.disabled = !can; el.textContent = can ? "ওয়েটিং রুমে ঢুকুন" : "এখনো শুরু হয়নি";
        let hn = el.nextElementSibling; if (hn && hn.hasAttribute("data-xh")) hn.hidden = can;
      }
      if (s <= 0) due = true;
    });
    if (MX.wr) mxWrTick(now);
    if (due && !MX.loading && Date.now() - MX.rfAt > 2000) { MX.rfAt = Date.now(); mxLoad(); } /* zero reached: ask the server, it decides */
  }
  document.addEventListener("visibilitychange", function() { /* a sleeping phone may have paused the clock: trust the server again */
    if (!document.hidden && MX.list && (MX.timer || MX.wr)) mxLoad();
  });

 /* full-screen layer: waiting room and answer review */
  let mxLastFocus = null;
  function mxOv() {
    if (!MX.ov) {
      mxLastFocus = document.activeElement;
      const o = MX.ov = document.createElement("div");
      o.id = "mx-ov"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true");
      o.tabIndex = -1;
      o.addEventListener("click", mxClick);
      document.body.appendChild(o);
    }
    return MX.ov;
  }
  function mxCloseOv(force) {
    if (MX.run && !force) return;
    if (MX.run) exStop();
    MX.wr = null;
    if (MX.ov) { MX.ov.remove(); MX.ov = null; }
    if (mxLastFocus && document.contains(mxLastFocus)) { try { mxLastFocus.focus({ preventScroll: true }); } catch (_) {} }
    mxLastFocus = null;
  }
  document.addEventListener("keydown", function(e) {
    if (!MX.ov) return;
    if (e.key === "Escape") { mxCloseOv(); return; }
    const active = document.activeElement;
    if (!active || !MX.ov.contains(active)) return;
    const op = active.closest && active.closest(".ex-op");
    if (op) {
      const qBox = op.closest(".ex-q");
      if (qBox) {
        const ops = [].slice.call(qBox.querySelectorAll(".ex-op"));
        const idx = ops.indexOf(op);
        if (e.key === "ArrowDown" || e.key === "ArrowRight") {
          e.preventDefault();
          const next = ops[(idx + 1) % ops.length];
          if (next) next.focus({ preventScroll: true });
        } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
          e.preventDefault();
          const prev = ops[(idx - 1 + ops.length) % ops.length];
          if (prev) prev.focus({ preventScroll: true });
        }
      }
    }
  });
  function mxShell(t, b) {
    return "<div class='mx-ovh'><button type='button' class='mx-bk' data-xa='close'>← ফিরে যান</button><b>" + esc(t) + "</b></div><div class='mx-ovb'>" + b + "</div>";
  }
  function mxFocus() {
    setTimeout(function() {
      if (!MX.ov) return;
      const target = MX.ov.querySelector(".mx-bk, .ex-op, .mx-b") || MX.ov;
      try { target.focus({ preventScroll: true }); } catch (_) {}
    }, 0);
  }
  function mxWrHtml(x, mode, msg) {
    let b;
    if (!x) b = "<div class='pf-c'>" + window.pfEmpty("পরীক্ষাটি পাওয়া যাচ্ছে না", S(msg)) + "</div>";
    else {
      b = "<small class='mx-k'>" + esc(mxAud(x)) + "</small><h2 class='mx-t'>" + esc(x.title) + "</h2><p class='mx-m'>" + esc(mxMeta(x)) + "</p>";
      if (mode === "wait") b += "<div class='mx-big'><span>পরীক্ষা শুরু হতে</span><b id='mx-wc'>" + cdFmt(secLeft(x._s)) + "</b></div>" +
        "<p class='mx-m' id='mx-ws' aria-live='polite'>সময় হলে পরীক্ষা নিজে থেকেই শুরু হবে — এই পাতা খোলা রাখুন।</p>" +
        "<div class='pf-c'><h3>শুরুর আগে</h3><ul class='mx-rl'><li>শুরুর সময়: " + esc(fdt(x.starts_at)) + "</li><li>পরীক্ষার সময়: " + bn(x.duration_min) + " মিনিট</li><li>শেষ সময়: " + esc(fdt(x.ends_at)) + " — এর মধ্যেই জমা দিতে হবে</li><li>ইন্টারনেট সংযোগ ও ফোনের চার্জ ঠিক আছে কিনা দেখে নিন</li><li>শুরু হলে টাইমার থামানো যায় না</li></ul></div>";
      else if (mode === "start") b += "<div class='mx-big'><span id='mx-ws' aria-live='polite'>পরীক্ষা শুরু হচ্ছে…</span></div>";
      else if (mode === "open") b += "<div class='mx-big'><span aria-live='polite'>পরীক্ষা শুরু হয়েছে</span></div><button class='mx-b' type='button' data-xa='start' data-id='" + esc(x.id) + "'>পরীক্ষা শুরু করুন</button>";
      else b += "<div class='mx-big'><span aria-live='polite'>" + esc(S(msg)) + "</span></div>";
    }
    return mxShell("ওয়েটিং রুম", b);
  }
  function mxWrShow(mode, x, msg) {
    let w = MX.wr; if (!w || !MX.ov) return;
    w.mode = mode; w.sync = performance.now();
    MX.ov.innerHTML = mxWrHtml(x, mode, msg);
    mxFocus();
  }
  function mxWait(id) {
    let x = mxFind(id); if (!x) return;
    if (x.state === "upcoming" && secLeft(x._s) > (+x.pre_minutes || 0) * 60) return toast("ওয়েটিং রুম শুরুর " + bn(x.pre_minutes) + " মিনিট আগে খুলবে");
    mxOv(); MX.wr = { id: id, mode: "", sync: performance.now(), goAt: 0 };
    mxWrSync(); mxStart();
  }
  function mxRun(id) {
    let x = mxFind(id);
    if (typeof window.SMC_EXAM_RUN === "function") { mxCloseOv(); window.SMC_EXAM_RUN(id, { title: x && x.title }); return; }
    toast("পরীক্ষার স্ক্রিন শীঘ্রই চালু হবে");
  }
  function mxWrSync() { /* the server's latest answer decides what the waiting room shows */
    let w = MX.wr; if (!w || !MX.ov) return;
    let x = mxFind(w.id);
    if (!x) return mxWrShow("stop", x, "পরীক্ষাটি আর তালিকায় নেই।");
    if (x.state === "upcoming") { if (w.mode !== "wait") mxWrShow("wait", x); return; }
    if (x.state === "open" && (x.in_progress || x.can_start)) {
      if (typeof window.SMC_EXAM_RUN === "function") return mxRun(x.id);
      return mxWrShow("open", x);
    }
    mxWrShow("stop", x, x.state === "open" ? "এই পরীক্ষায় আপনার চেষ্টা শেষ।" : "এই পরীক্ষার সময় শেষ হয়ে গেছে।");
  }
  function mxWrTick(now) {
    let w = MX.wr; if (!w || w.mode !== "wait") return;
    let x = mxFind(w.id);
    if (!x || x.state !== "upcoming") return mxWrSync();
    let s = secLeft(x._s), c = $("#mx-wc");
    if (c) c.textContent = cdFmt(s);
    if (s <= 0) { /* zero: show "starting", ask the server; the answer opens the exam (or keeps counting if the server is a moment behind) */
      if (Date.now() - w.goAt < 1500) return;
      w.goAt = Date.now(); w.mode = "start";
      let st = $("#mx-ws"); if (st) st.textContent = "পরীক্ষা শুরু হচ্ছে…";
      mxLoad(true);
    } else if (now - w.sync > 20000) { w.sync = now; mxLoad(); } /* pick up a schedule change made by the admin */
  }

 /* answer review (server decides whether it may be shown yet) */
  function mxReview(attempt) {
    let o = mxOv(); MX.wr = null;
    o.innerHTML = mxShell("উত্তর রিভিউ", "<div class='pf-c mx-ld'>লোড হচ্ছে…</div>"); mxFocus();
    rpc("exam_review", { p_attempt: attempt }).then(function(r) {
      if (MX.ov !== o) return;
      let b;
      if (!r || !r.ok) b = "<div class='pf-c'>" + window.pfEmpty("উত্তর দেখা যাচ্ছে না", S(r && r.msg) || "একটু পরে আবার চেষ্টা করুন।") + "</div>";
      else if (!r.available) b = "<div class='pf-c'>" + window.pfEmpty("এখনো উত্তর দেখা যাবে না",
        r.review_mode === "never" ? "এই পরীক্ষার উত্তর দেখানো হয় না।" : r.review_mode === "after_end" ? "পরীক্ষার সময় শেষ হলে (" + fdt(r.ends_at) + ") উত্তর দেখতে পারবেন।" : "সব চেষ্টা শেষ হলে বা পরীক্ষার সময় শেষ হলে উত্তর দেখতে পারবেন।") + "</div>";
      else b = "<h2 class='mx-t'>" + esc(r.title) + "</h2>" + mxScore(r) + (r.items || []).map(mxReviewItem).join("");
      o.innerHTML = mxShell("উত্তর রিভিউ", b); mxFocus();
    }, function(e) {
      if (MX.ov !== o) return;
      o.innerHTML = mxShell("উত্তর রিভিউ", "<div class='pf-c'>" + window.pfEmpty("লোড করা যায়নি", why(e)) + "</div>"); mxFocus();
    });
  }
  function mxReviewItem(it, i) {
    let g = it.given, c = it.correct, st = g == null ? "mx-skip" : g === c ? "mx-ok" : "mx-bad";
    return "<div class='mx-q " + st + "'><div class='mx-top'><b>প্রশ্ন " + bn(i + 1) + (it.marks != null && +it.marks !== 1 ? " · +" + num(it.marks) : "") + "</b><span class='mx-st " + (st === "mx-ok" ? "op" : st === "mx-bad" ? "bd" : "fn") + "'>" + (st === "mx-ok" ? "সঠিক" : st === "mx-bad" ? "ভুল" : "উত্তর দেননি") + "</span></div>" +
      mxQExtraHtml(it) +
      "<p class='mx-qt'>" + esc(it.q) + "</p>" + (Array.isArray(it.options) ? it.options : []).map(function(t, j) {
        return "<div class='mx-o" + (j === c ? " mx-ok" : j === g ? " mx-bad" : "") + "'><i>" + (MX_LT[j] || bn(j + 1)) + "</i><span>" + esc(S(t)) + "</span>" + (j === c ? "<b>✓ সঠিক</b>" : j === g ? "<b>✕ আপনার উত্তর</b>" : "") + "</div>";
      }).join("") + (it.explanation ? "<p class='mx-ex'><b>ব্যাখ্যা:</b> " + esc(it.explanation) + "</p>" : "") + "</div>";
  }

 /* taps */
  function mxClick(e) {
    let b = e.target.closest && e.target.closest("[data-xa]");
    if (!b || b.disabled) return;
    let a = b.getAttribute("data-xa");
    if (a === "tab") { MX.tab = b.getAttribute("data-t"); MX.userTab = true; window.pfRender(); }
    else if (a === "reload") { MX.err = ""; MX.list = null; MX.at = Date.now(); window.pfRender(); mxLoad(); }
    else if (a === "wait") mxWait(b.getAttribute("data-id"));
    else if (a === "start") mxRun(b.getAttribute("data-id"));
    else if (a === "review") mxReview(b.getAttribute("data-at"));
    else if (a === "close") mxCloseOv();
    else if (a.indexOf("ex-") === 0) exClick(a, b);
  }
  $("#pf").addEventListener("click", mxClick, true);
  let _pc = window.pfClose;
  window.pfClose = function() { mxCloseOv(true); return _pc.apply(this, arguments); };
  window.SMC_EXAMS = { load: mxLoad, find: mxFind, review: mxReview, close: mxCloseOv };

  /* ======================= v35 Part 5: the exam screen (full-screen, inside the dashboard) =======================
     start_exam() (resumes a running attempt, so a refresh never burns another) -> one scrolling page of questions. A tap on an
     option LOCKS the answer (the server keeps locked answers permanently too). Autosave = save_exam_progress() with a growing
     version. Timer = server seconds_left on the phone's monotonic clock (and never longer than the wall clock says), so changing
     the phone's time cannot add minutes. Leaving the tab/app is counted silently (log_exam_warning): no popup, no banner; the 3rd
     time the server submits the attempt and the result screen opens. Time up -> submit_exam() automatically. */
  function exHash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function exRand(seed) { return function() { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function exOrder(n, seed) { /* the same shuffle for the same attempt, so a refresh shows the options in the same order */
    let a = [], i, j, k, r = exRand(seed);
    for (i = 0; i < n; i++) a.push(i);
    for (i = n - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); k = a[i]; a[i] = a[j]; a[j] = k; }
    return a;
  }
  function exCopy(o) { let c = {}; for (let k in o) c[k] = o[k]; return c; }
  function exFmt(s) { s = Math.max(0, s | 0); return s >= 3600 ? cdFmt(s) : pad2(Math.floor(s / 60)) + ":" + pad2(s % 60); }
  function exLeft(R) { return Math.max(0, Math.ceil(Math.min(R.dlMono - performance.now(), R.dlWall - Date.now()) / 1000)); }
  function exStop() { let R = MX.run; if (R) { clearInterval(R.tk); clearTimeout(R.st); clearTimeout(R.rt); } MX.run = null; }
  function exCount(R) { let n = 0; R.qs.forEach(function(q) { if (R.ans[q.id] !== undefined) n++; }); return n; }

  window.SMC_EXAM_RUN = function(id) {
    if (MX.run) return;
    let o = mxOv(); MX.wr = null; o.classList.add("ex-live");
    MX.run = { id: id, tries: 0, done: false, submitting: false, dirty: false, saving: false, warnQ: 0, warnBusy: false, tried: 0, subAt: 0 };
    o.innerHTML = "<div class='mx-ovb'><div class='mx-big'><span aria-live='polite'>পরীক্ষা শুরু হচ্ছে…</span></div></div>";
    exCall(MX.run);
  };
  function exCall(R) {
    rpc("start_exam", { p_exam: R.id }).then(function(r) {
      if (MX.run !== R) return;
      if (r && r.ok) return exBegin(R, r);
      if (r && r.code === "not_started" && R.tries++ < 6) { R.rt = setTimeout(function() { if (MX.run === R) exCall(R); }, 1000); return; } /* the server clock is a moment behind: try again */
      exFail(R.id, S(r && r.msg) || "পরীক্ষা শুরু করা যায়নি।", false);
    }, function(e) { if (MX.run === R) exFail(R.id, why(e), true); });
  }
  function exFail(id, msg, retry) {
    exStop(); mxLoad(true);
    mxOv().classList.remove("ex-live");
    mxOv().innerHTML = mxShell("পরীক্ষা", "<div class='pf-c'>" + window.pfEmpty("পরীক্ষা শুরু করা যায়নি", msg) + (retry ? "<button class='mx-b' type='button' data-xa='ex-again' data-id='" + esc(id) + "'>আবার চেষ্টা করুন</button>" : "") + "</div>");
  }
  function exBegin(R, r) {
    let shuf = !!r.shuffle_opts, d = r.draft || {};
    R.attempt = r.attempt; R.title = S(r.title); R.neg = +r.neg_mark || 0; R.ans = {}; R.ver = +r.draft_version || 0;
    R.dlMono = performance.now() + (+r.seconds_left || 0) * 1000; R.dlWall = Date.now() + (+r.seconds_left || 0) * 1000;
    R.qs = (r.questions || []).map(function(q) {
      let op = (Array.isArray(q.options) ? q.options : []).map(function(t, i) { return { o: i, t: S(t) }; });
      if (shuf) op = exOrder(op.length, exHash(r.attempt + ":" + q.id)).map(function(i) { return op[i]; });
      let g = d[q.id]; if (g != null && /^\d{1,2}$/.test(String(g)) && +g < op.length) R.ans[q.id] = +g;
      return {
        id: q.id, q: S(q.q), opts: op,
        qtype: q.qtype || "simple", stem: S(q.stem),
        stmts: Array.isArray(q.stmts) ? q.stmts : [],
        marks: q.marks != null ? +q.marks : 1,
        neg_mark: q.neg_mark !== undefined && q.neg_mark !== null ? +q.neg_mark : null
      };
    });
    let n = R.qs.length, notes = "<p class='ex-nt'>অপশনে একবার ট্যাপ করলেই উত্তর লক হয়ে যাবে — পরে বদলানো যাবে না।" + (R.neg ? " ভুল উত্তরে −" + num(R.neg) + " নম্বর কাটা যাবে।" : "") + "</p>";
    if (r.late_join) notes += "<p class='ex-nt'>আপনি দেরিতে শুরু করেছেন, তাই পরীক্ষা " + esc(fdt(r.deadline)) + " এর মধ্যেই শেষ হবে।</p>";
    if (r.resumed && exCount(R)) notes += "<p class='ex-nt'>আগের " + bn(exCount(R)) + "টি উত্তর ফিরে এসেছে।</p>";
    mxOv().innerHTML = "<div class='ex-bar'><div class='ex-row'><b class='ex-tm' id='ex-tm'>" + exFmt(exLeft(R)) + "</b><span class='ex-ct' id='ex-ct'></span><button class='mx-b ex-sb' type='button' data-xa='ex-submit'>জমা দিন</button></div>" +
      "<div class='ex-pg'><i id='ex-pg'></i></div><small class='ex-sv' id='ex-sv' aria-live='polite'></small></div>" +
      "<div class='mx-ovb'><h2 class='mx-t'>" + esc(R.title) + "</h2>" + notes + R.qs.map(function(q, i) {
        let qMeta = (q.marks && q.marks !== 1 ? " · +" + num(q.marks) + " নম্বর" : "") + (q.neg_mark !== null ? " · ভুল −" + num(q.neg_mark) : "");
        return "<div class='ex-q' id='exq" + i + "'><div class='ex-qh'><span>প্রশ্ন " + bn(i + 1) + " / " + bn(n) + qMeta + "</span><span class='ex-lk' hidden>✓ লক</span></div>" + mxQExtraHtml(q) + "<p class='mx-qt'>" + esc(q.q) + "</p>" +
          q.opts.map(function(p, j) { return "<button type='button' class='ex-op' data-xa='ex-ans' data-q='" + i + "' data-o='" + j + "'><i>" + (MX_LT[j] || bn(j + 1)) + "</i><span>" + esc(p.t) + "</span></button>"; }).join("") + "</div>";
      }).join("") + "<button class='mx-b' type='button' data-xa='ex-submit'>জমা দিন</button></div><div id='ex-md'></div>";
    R.qs.forEach(function(q, i) { if (R.ans[q.id] !== undefined) exMark(R, i); });
    exCountUi(R); exStatus("");
    R.tk = setInterval(exTick, 500); exTick();
    mxFocus();
  }
  function exMark(R, i) {
    let q = R.qs[i], c = $("#exq" + i); if (!c) return;
    [].forEach.call(c.querySelectorAll(".ex-op"), function(b, j) { b.classList.add(q.opts[j].o === R.ans[q.id] ? "on" : "dim"); });
    c.classList.add("done"); c.querySelector(".ex-lk").hidden = false;
  }
  function exCountUi(R) {
    let n = exCount(R), c = $("#ex-ct"), p = $("#ex-pg");
    if (c) c.textContent = bn(n) + "/" + bn(R.qs.length) + " উত্তর";
    if (p) p.style.width = (R.qs.length ? n / R.qs.length * 100 : 0) + "%";
  }
  function exStatus(k) {
    let s = $("#ex-sv"); if (!s) return;
    s.textContent = k === "ok" ? "সেভ হয়েছে ✓" : k === "busy" ? "সেভ হচ্ছে…" : k === "err" ? "ইন্টারনেট নেই — আবার চেষ্টা করছি" : "";
    s.className = "ex-sv" + (k === "err" ? " bad" : "");
  }
  function exAnswer(i, j) {
    let R = MX.run; if (!R || R.done || R.submitting || !R.qs) return;
    let q = R.qs[i]; if (!q || !q.opts[j] || R.ans[q.id] !== undefined) return; /* locked: a second tap does nothing */
    R.ans[q.id] = q.opts[j].o; R.dirty = true;
    exMark(R, i); exCountUi(R);
    clearTimeout(R.st); R.st = setTimeout(function() { exSave(R); }, 700);
  }
  function exSave(R) {
    if (MX.run !== R || R.done || R.saving || !R.dirty) return;
    R.saving = true; R.dirty = false; R.tried = Date.now(); exStatus("busy");
    let v = ++R.ver;
    rpc("save_exam_progress", { p_attempt: R.attempt, p_answers: exCopy(R.ans), p_version: v }).then(function(r) {
      R.saving = false; if (MX.run !== R) return;
      if (r && r.ok) { exStatus("ok"); if (R.dirty) exSave(R); return; }
      if (r && r.code === "stale_draft") { R.ver = Math.max(R.ver, +r.draft_version || 0); R.dirty = true; return exSave(R); }
      if (r && r.code === "blocked") { exStop(); mxOv().classList.remove("ex-live"); mxOv().innerHTML = mxShell(R.title, "<div class='pf-c'>" + window.pfEmpty("অ্যাকাউন্ট ব্লক করা আছে", "সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।") + "</div>"); return; }
      if (r && (r.code === "closed" || r.code === "ended")) return exSubmit(true); /* time is over, or it was already closed: the server has the final say */
      R.dirty = true; exStatus("err");
    }, function() { R.saving = false; if (MX.run !== R) return; R.dirty = true; exStatus("err"); });
  }
  function exTick() {
    let R = MX.run; if (!R || R.done || !R.qs) return;
    let left = exLeft(R), tm = $("#ex-tm");
    if (tm) { tm.textContent = exFmt(left); tm.classList.toggle("low", left <= 60); }
    if (R.dirty && !R.saving && Date.now() - R.tried > 4000) exSave(R);
    if (R.warnQ && !R.warnBusy) exWarnFlush(R);
    if (left <= 0 && !R.submitting) exSubmit(true);
  }

 /* leaving the tab/app: counted silently on the server (3rd time = submitted) */
  document.addEventListener("visibilitychange", function() {
    let R = MX.run; if (!R || R.done || !R.attempt || !document.hidden) return;
    R.warnQ++; exWarnFlush(R);
  });
  function exWarnFlush(R) {
    if (MX.run !== R || R.done || R.warnBusy || !R.warnQ) return;
    R.warnBusy = true;
    rpc("log_exam_warning", { p_attempt: R.attempt, p_answers: exCopy(R.ans), p_version: ++R.ver }).then(function(r) {
      R.warnBusy = false; if (MX.run !== R) return;
      if (r && r.ok) { R.warnQ--; if (r.draft_version != null) R.ver = Math.max(R.ver, +r.draft_version || 0); if (r.auto_submitted) exLoadResult(R); }
      else if (r && r.code === "blocked") { R.warnQ = 0; exStop(); mxOv().classList.remove("ex-live"); mxOv().innerHTML = mxShell(R.title, "<div class='pf-c'>" + window.pfEmpty("অ্যাকাউন্ট ব্লক করা আছে", "সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।") + "</div>"); }
      else { R.warnQ = 0; exLoadResult(R); } /* the attempt is already closed or ended */
    }, function() { R.warnBusy = false; }); /* offline: stays queued, retried by the timer */
  }

 /* submit */
  function exModal(h) { let m = $("#ex-md"); if (m) m.innerHTML = h ? "<div class='ex-ov'><div class='ex-box'>" + h + "</div></div>" : ""; }
  function exAsk(R) {
    let left = R.qs.length - exCount(R);
    exModal("<h3>জমা দিতে চান?</h3><p>" + (left ? bn(left) + "টি প্রশ্নের উত্তর এখনো বাকি আছে।" : "সব প্রশ্নের উত্তর দেওয়া হয়েছে।") + " জমা দিলে আর বদলানো যাবে না।</p><button class='mx-b' type='button' data-xa='ex-yes'>হ্যাঁ, জমা দিন</button><button class='mx-b o' type='button' data-xa='ex-no'>না, ফিরে যাই</button>");
  }
  function exSubmit(auto) {
    let R = MX.run; if (!R || R.done || R.submitting || !R.attempt) return;
    if (auto && Date.now() - R.subAt < 3000) return;
    R.subAt = Date.now(); R.submitting = true; R.auto = R.auto || !!auto; clearTimeout(R.st);
    exModal("<h3>" + (R.auto ? "সময় শেষ!" : "জমা হচ্ছে…") + "</h3><p aria-live='polite'>আপনার উত্তর জমা হচ্ছে — একটু অপেক্ষা করুন।</p>");
    rpc("submit_exam", { p_attempt: R.attempt, p_answers: exCopy(R.ans) }).then(function(r) {
      if (MX.run !== R) return;
      if (r && r.ok) exResult(r); else exLoadResult(R); /* already closed (for example by the 3rd warning): read the stored result */
    }, function() {
      if (MX.run !== R) return;
      R.submitting = false;
      exModal("<h3>জমা হয়নি</h3><p>ইন্টারনেট সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন — আপনার উত্তর ফোনে সংরক্ষিত আছে।</p><button class='mx-b' type='button' data-xa='ex-yes'>আবার চেষ্টা করুন</button>");
    });
  }
  function exLoadResult(R) {
    if (MX.run !== R) return;
    R.done = true; clearInterval(R.tk); clearTimeout(R.st);
    exModal("<h3>পরীক্ষা শেষ</h3><p aria-live='polite'>ফলাফল আনা হচ্ছে…</p>");
    mxLoad(true).then(function() {
      if (MX.run !== R) return;
      let x = mxFind(R.id);
      if (x && x.my_last) exResult(x.my_last, true);
      else { let t = R.title; exStop(); mxOv().classList.remove("ex-live"); mxOv().innerHTML = mxShell(t, "<div class='pf-c'>" + window.pfEmpty("পরীক্ষা শেষ হয়েছে", "আপনার ফলাফল “ফলাফল” ট্যাবে দেখতে পারবেন।") + "</div>"); }
    });
  }
  function exResult(r, quiet) {
    let R = MX.run; if (!R) return;
    let title = R.title, at = R.attempt, auto = R.auto && !quiet, total = +r.max_score || +r.total || 0, p = total ? Math.round(Math.max(0, +r.score || 0) / total * 100) : 0;
    exStop(); mxLoad(true);
    let tier = p >= 80 ? ["#10b981", "অসাধারণ!", "চমৎকার ফলাফল, এভাবেই চালিয়ে যান।"] : p >= 50 ? ["#f59e0b", "ভালো হয়েছে", "আরেকটু অনুশীলনে আরও ভালো করবেন।"] : ["#f43f5e", "আরও চেষ্টা করুন", "উত্তরগুলো দেখে নিন, পরেরবার ভালো হবে।"];
    let o = mxOv(); o.classList.remove("ex-live");
    o.innerHTML = mxShell(title, "<div class='ex-rs'><div class='ex-ring' style='--p:" + p + ";--c:" + tier[0] + "'><span>" + bn(p) + "%</span></div><h2 class='mx-t'>" + tier[1] + "</h2><p class='mx-m'>" + tier[2] + "</p>" +
      (auto ? "<p class='mx-m'>সময় শেষ হওয়ায় উত্তর নিজে থেকেই জমা হয়েছে।</p>" : "") + mxScore(r) +
      (at ? "<button class='mx-b' type='button' data-xa='review' data-at='" + esc(at) + "'>উত্তর ও ব্যাখ্যা দেখুন</button>" : "") +
      "<button class='mx-b o' type='button' data-xa='close'>তালিকায় ফিরুন</button></div>");
    o.scrollTop = 0;
  }
  function exClick(a, b) {
    let R = MX.run;
    if (a === "ex-ans") exAnswer(+b.getAttribute("data-q"), +b.getAttribute("data-o"));
    else if (a === "ex-submit") { if (R && R.qs && !R.submitting && !R.done) exAsk(R); }
    else if (a === "ex-no") { if (R && !R.submitting) exModal(""); }
    else if (a === "ex-yes") { if (R) exSubmit(false); }
    else if (a === "ex-again") { mxCloseOv(true); window.SMC_EXAM_RUN(b.getAttribute("data-id")); }
  }
  ["contextmenu", "copy", "cut", "paste", "dragstart", "selectstart"].forEach(function(ev) {
    document.addEventListener(ev, function(e) { if (MX.run && !MX.run.done) e.preventDefault(); });
  });
 /* the one-submit result of a just-finished attempt is also what Part 4's list shows (get_mcq_catalog -> my_last) */
  window.__SMC_EXAMS_API = { mxNeed, mxStart, mxCard, getList: () => MX.list, getErr: () => MX.err };
}
