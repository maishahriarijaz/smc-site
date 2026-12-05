// Student dashboard & Supabase auth/onboarding controller (ES Module)
import { openPrintableInvoice, safeUrl } from '../utils/dom.js?v=40';

/* ===== Step 3: student accounts + dashboard on Supabase =====
   Needs SMC_CONFIG (url + anonKey) and step3_student_dashboard.sql. There is no demo mode. */
(function() {
  "use strict";
  const { $, $$, SMC_BATCHES, SMC_PH, CAT, BOOKS, PG, PUB, PF_RT, CXL, HM, SMC_DB, reindex, dbSave, showInfo, esc, bn, toast, openSheet, closeAll, setLb, hdAv, buySheet, pfEmpty, pfPct, cxEmb, auEn, auPhone, auMail, auBad, auMsg, auShow, auCp, auBusy, auTop } = window;

  let CFG = window.SMC_CONFIG || {};
  let BASE = String(CFG.url).replace(/\/+$/, ""), KEY = CFG.anonKey, SK = "smc.sb";
  let SS = null, LS = true, DASH = null, lastLoad = 0, nT = 0;
  let CUR = null, PRG = {}, inflight = 0, Q = Promise.resolve(); /* curriculum, done-lectures per course, pending saves */
  let DN = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি"];
  let GR = { crimson: "#b81d29,#df2232", navy: "#0f2a7a,#2b5bd6", magenta: "#7a0a45,#d61f7a", emerald: "#06623f,#35c28a", amber: "#7a5200,#d89a10" };

 /* tiny helpers */
  function J(x) { try { return JSON.parse(x); } catch (e) { return null; } }
  function S(x) { return x == null ? "" : String(x); }
  function A(x) { return Array.isArray(x) ? x : []; }
  function ST() { return (window.SMC_PUBLIC && window.SMC_PUBLIC.settings) || {}; }
  function grad(t) { return GR[t] || GR.crimson; }
  function tag(c) { return S(c.short_title || c.title).split(" ")[0].slice(0, 10).toUpperCase(); }
  function dt(x) { return new Date(x).toLocaleDateString("bn-BD", { day: "numeric", month: "long", year: "numeric" }); }
  function ago(x) {
    let m = Math.max(0, Math.round((Date.now() - new Date(x).getTime()) / 6e4));
    if (m < 2) return "এইমাত্র";
    if (m < 60) return bn(m) + " মিনিট আগে";
    if (m < 1440) return bn(Math.round(m / 60)) + " ঘণ্টা আগে";
    return bn(Math.round(m / 1440)) + " দিন আগে";
  }
  function okUrl(u) { return /^https?:\/\//i.test(S(u)) ? S(u) : ""; }

 /* session + requests */
  function ld() {
    let r = null;
    try { r = localStorage.getItem(SK); LS = true; if (!r) { r = sessionStorage.getItem(SK); LS = false; } } catch (e) {}
    SS = J(r);
  }
  function sv(s, keep) {
    SS = s;
    if (keep != null) LS = keep;
    try {
      localStorage.removeItem(SK); sessionStorage.removeItem(SK);
      if (s) (LS ? localStorage : sessionStorage).setItem(SK, JSON.stringify(s));
    } catch (e) {}
  }
  function norm(d) {
    if (!d.expires_at) d.expires_at = Math.floor(Date.now() / 1e3) + (d.expires_in || 3600);
    return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at, user: d.user };
  }
  function req(m, p, b, t) {
    let h = { apikey: KEY, "Content-Type": "application/json" };
    if (t) h.Authorization = "Bearer " + t; else if (/^eyJ/.test(KEY)) h.Authorization = "Bearer " + KEY;
    return fetch(BASE + p, { method: m, headers: h, body: b == null ? undefined : JSON.stringify(b) }).then(function(r) {
      return r.text().then(function(x) {
        let d = J(x);
        if (!r.ok) {
          let e = new Error((d && (d.msg || d.message || d.error_description || d.error)) || "HTTP " + r.status);
          e.status = r.status; e.code = d && (d.error_code || d.code) || ""; throw e;
        }
        return d;
      });
    });
  }
  let refreshP = null; /* single-flight refresh - N concurrent api calls share ONE refresh */
  function tok() {
    if (!SS) return Promise.reject(new Error("no session"));
    if (SS.expires_at * 1e3 - Date.now() > 6e4) return Promise.resolve(SS.access_token);
    if (refreshP) return refreshP;
    let rt = SS.refresh_token; /* the token THIS refresh is responsible for */
    refreshP = req("POST", "/auth/v1/token?grant_type=refresh_token", { refresh_token: rt }).then(function(d) {
      let u = SS.user; sv(norm(d)); if (!SS.user) SS.user = u;
      refreshP = null;
      return SS.access_token;
    }).catch(function(e) {
      refreshP = null;
      /* SEC-04: log out only when OUR refresh token is the one rejected — a concurrent refresh may
         already have rotated it; nuking that newer session caused the "sudden logout at peak" bug */
      if ((e.status === 400 || e.status === 401) && SS && SS.refresh_token === rt) sv(null);
      throw e;
    });
    return refreshP;
  }
  function api(m, p, b) { return tok().then(function(t) { return req(m, p, b, t); }); }
  function rpc(n, a) { return api("POST", "/rest/v1/rpc/" + n, a || {}); }
  window.SMC_RPC = rpc;
  window.SMC_RELOAD = function() {
    return load().then(function() {
      if (document.body.classList.contains("pf") && window.pfPg !== "pr") window.pfRender();
      try { if (window.SMC_COURSES && window.SMC_COURSES.refresh) window.SMC_COURSES.refresh(); } catch (e) {}
    }).catch(function() {});
  };

 /* sign in: session -> profile -> dashboard data */
  function mk(P, u) {
    return {
      uid: u.id, name: P.name || "", email: u.email || P.email || "", phone: P.phone || "", div: P.division || "",
      dist: P.dist || "", cls: P.cls || "", school: P.school || "", ev: !!u.email_confirmed_at,
      src: u.app_metadata && u.app_metadata.provider === "google" ? "google" : "email",
      onb: !!P.onboarded_at, blocked: !!P.blocked, notif: P.notif || { cls: true, exam: true, offer: false, sms: true }, created: Date.parse(P.created_at) || 0, h: true, sb: true
    };
  }
  function load() {
    rpc("touch_streak").catch(function() {}); /* streak write is fire-and-forget, it no longer serialises the dashboard */
    return rpc("get_my_dashboard").then(function(d) {
      if (!d || !d.profile) throw new Error("no dashboard");
      /* v40: json_agg() yields NULL (not []) for a student with no rows, and a key can be missing —
         every renderer assumes arrays, so a null threw inside pfRender and left a blank portal */
      ["courses", "routine", "banners", "announcements", "exams", "results", "orders"].forEach(function(k) { if (!Array.isArray(d[k])) d[k] = []; });
 /* v17: the onboarding flag lives on profiles and is not part of the dashboard JSON */
      return api("GET", "/rest/v1/profiles?id=eq." + encodeURIComponent(SS.user.id) + "&select=onboarded_at").then(function(r) {
        d.profile.onboarded_at = (r && r[0] && r[0].onboarded_at) || null;
      }, function() { d.profile.onboarded_at = null; }).then(function() {
        DASH = d; lastLoad = Date.now();
        if (!d.profile.onboarded_at || d.profile.blocked) return d; /* not onboarded or blocked: server refuses curriculum anyway */
        return loadCur().then(function() { return d; });
      });
    });
  }
 /* subjects > chapters > lectures + my done flags (needs step3b_course_content.sql); never blocks the dashboard */
  function loadCur() {
    return rpc("get_my_curriculum").then(function(r) {
      let put = !inflight; /* while a save is in flight, keep the local ticks */
      CUR = r || {};
      Object.keys(CUR).forEach(function(cid) {
        let m = PRG[cid] || (PRG[cid] = {});
        if (put) Object.keys(m).forEach(function(k) { delete m[k]; });
        CUR[cid].forEach(function(s) { s.chapters.forEach(function(ch) { ch.lectures.forEach(function(l) {
          CXL[l.id] = { t: S(l.title), pdf: okUrl(l.pdf_url), min: +l.min || 0, vid: okUrl(l.video), notes: S(l.notes), img: okUrl(l.banner),
                        pdfPath: S(l.pdf_path), vidPath: S(l.vid_path) };
          if (put && l.done) m[l.id] = 1;
        }); }); });
      });
        return signPaths();
    }).catch(function() { CUR = null; });
  }
  /* LK-01: exchange "storage://course-media/..." paths for short-lived signed URLs (60 min).
     Needs the media-sign Edge Function (edge-functions/media-sign/index.ts) deployed once;
     plain https links keep working without it. */
  function signPaths() {
    let paths = [], k, c;
    for (k in CXL) { c = CXL[k];
      if (c.pdfPath && paths.indexOf(c.pdfPath) < 0) paths.push(c.pdfPath);
      if (c.vidPath && paths.indexOf(c.vidPath) < 0) paths.push(c.vidPath);
    }
    if (!paths.length || !SS) return Promise.resolve();
    return req("POST", "/functions/v1/media-sign", { paths: paths }, SS.access_token).then(function(d) {
      let m = (d && d.links) || {};
      for (k in CXL) { c = CXL[k];
        if (c.pdfPath && m[c.pdfPath]) c.pdf = m[c.pdfPath];
        if (c.vidPath && m[c.vidPath]) c.vid = m[c.vidPath];
      }
    }).catch(function() {});
  }
  /* v18 (Google-only): the password-session "enter" helper is gone — the OAuth return path and the
     session restore below are the only ways a session is established. */
  function leave() {
    let t = SS && SS.access_token;
    if (t) req("POST", "/auth/v1/logout", null, t).catch(function() {});
    sv(null); DASH = null; CUR = null; PRG = {}; window.crv = { l: 0, t: "a" };
    Object.keys(CXL).forEach(function(k) { delete CXL[k]; });
  }
  function patchP(o) {
    return api("PATCH", "/rest/v1/profiles?id=eq." + encodeURIComponent(SS.user.id), o);
  }

 /* the old browser-only accounts/sessions are dropped (they were never real accounts) */
  try {
    if (window.acct && !window.acct.sb) { window.acct = null; window.user = null; window.uname = ""; window.pfP = null; setLb("লগইন"); }
    SMC_DB.accts = []; SMC_DB.sess = null; SMC_DB.own = {}; SMC_DB.bo = {}; window.pfOwnM = SMC_DB.own; reindex(); dbSave();
    sessionStorage.removeItem("smc.s");
  } catch (e) {}

 /* these old local-storage hooks must not touch Supabase accounts */
  window.sessSave = function() {};
  window.sessRestore = function() {};
  let _sc = window.sessClear;
  window.sessClear = function() { try { _sc(); } catch (e) {} leave(); };
  window.acctSave = function(a) { /* only used by the notification switches now */
    if (!a || a !== window.acct || !SS) return;
    clearTimeout(nT);
    nT = setTimeout(function() { patchP({ notif: a.notif }).catch(function(e) { toast(why(e)); }); }, 600);
  };

 /* error text */
  function why(e) {
    if (e.status === 429 || /rate limit|too many/i.test(e.message)) return "অনেক অনুরোধ হয়েছে — কিছুক্ষণ পরে চেষ্টা করুন";
    if (e.name === "TypeError") return "ইন্টারনেট সংযোগ দেখুন";
    return "কিছু একটা সমস্যা হয়েছে — আবার চেষ্টা করুন";
  }

 /* forms (our handler runs first and stops the old local one) */
  /* v18 (Google-only): the password login / sign-up / forgot-password / e-mail-code flows and their
     handlers were removed. The only way in is the Google redirect below + the onboarding form. */
  function mine(e, id, fn) {
    let f = e.target;
    if (!f || !f.matches || !f.matches(id)) return;
    e.preventDefault(); e.stopImmediatePropagation(); fn(f);
  }
  function fail(f, el, m) { auBusy(f, false); auMsg(el, m); auBad(el, true); el.focus(); }

  function onCp(f) { /* v17: the mandatory onboarding step; the server re-validates everything */
    auMsg(f.ph);
    let E = [auBad(f.nm, f.nm.value.trim().length < 2), auBad(f.ph, !auPhone(f.ph.value)), auBad(f.dv, !f.dv.value), auBad(f.di, !f.di.value), auBad(f.cl, !f.cl.value), auBad(f.tc, !f.tc.checked)], i = E.indexOf(true);
    if (i > -1) { [f.nm, f.ph, f.dv, f.di, f.cl, f.tc][i].focus(); return; }
    auBusy(f, true);
    rpc("complete_onboarding", { p_name: f.nm.value.trim(), p_phone: auEn(f.ph.value).trim(), p_division: f.dv.value, p_dist: f.di.value.trim(), p_cls: f.cl.value, p_terms: true })
      .then(load).then(function(d) {
        window.acct = mk(d.profile, SS.user); window.uname = window.acct.name; window.pfP = null; window.user = window.acct.phone || window.acct.email || window.acct.uid; hdAv(); auBusy(f, false);
        window.SMC_LOCK = 0; document.body.classList.remove("au-lock");
        $("#au-main").hidden = true; $("#au-ok").hidden = false;
        $("#au-okt").textContent = "প্রোফাইল সম্পন্ন হয়েছে";
        $("#au-okp").textContent = "স্বাগতম, " + auFirst(window.acct.name) + "! এখন ড্যাশবোর্ডে আপনার কোর্স ও পরীক্ষা দেখতে পারবেন।";
        let ob = document.querySelector("#au-okb span"); if (ob) ob.textContent = "ড্যাশবোর্ডে যান";
        auTop(0);
      }).catch(function(e) {
        if (/already registered|duplicate|unique/i.test(S(e.message))) return fail(f, f.ph, "এই ফোন নম্বরটি আগেই নিবন্ধিত আছে");
        if (/invalid|required/i.test(S(e.message))) return fail(f, f.nm, "তথ্য সঠিক নয়, আবার দেখুন");
        fail(f, f.nm, why(e));
      });
  }

  document.addEventListener("submit", function(e) {
    mine(e, "#au-cp", onCp);
  }, true);

  /* v17: "Continue with Google" is the ONLY way in. Full-page redirect through Supabase Auth (the CSP
     script-src blocks Google's popup script, and a redirect also works in in-app browsers).
     Needs: Google provider enabled in Supabase + this page's URL in Auth > URL Configuration > Redirect URLs. */
  let gb = $("#au-gb");
  if (gb) {
    gb.onclick = null;
    gb.addEventListener("click", function(e) {
      e.stopImmediatePropagation(); e.preventDefault();
      gb.disabled = true; gb.classList.add("is-load"); gb.setAttribute("aria-busy", "true");
      let gt = $("#au-gt"); if (gt) { gt.dataset.t = gt.textContent; gt.textContent = "অপেক্ষা করুন…"; }
      location.href = BASE + "/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=" +
        encodeURIComponent(location.origin + location.pathname);
    }, true);
  }


 /* dashboard: server data in the shapes the old pages already draw */
  function X() { return DASH || { profile: {}, courses: [], routine: [], banners: [], announcements: [], exams: [], results: [], orders: [] }; }
  window.pfData0 = function() {
    let d = X();
    return {
      streak: (d.profile && d.profile.streak) || 0,
      courses: d.courses.map(function(c) { return [S(c.short_title), tag(c), +c.done || 0, +c.total || 0, grad(c.theme), S(c.title), c.id, okUrl(c.thumbnail)]; }),
      results: d.results.map(function(r) { return [S(r.title), +r.score, +r.total, dt(r.taken_at)]; }),
      pays: d.orders.map(function(o) { return [S(o.item), +o.amount, S(o.method), S(o.id), dt(o.created_at), o.status === "failed" ? "failed" : o.status === "pending" ? "pending" : void 0, o.payment_status || (o.status === "success" ? "paid" : "unpaid")]; }),
      nt: d.announcements.map(function(a) { return [S(a.text), ago(a.created_at)]; })
    };
  };
 /* enrolled course drill-down: real structure + saved progress */
  let _cc = window.cxCur, _cd = window.cxD, _pd = window.pfData, _pg = window.pgCr, _ca = window.cxAct;
  window.cxCur = function(c) {
    if (!(window.acct && window.acct.sb)) return _cc.apply(this, arguments);
    return ((CUR && CUR[c[6]]) || []).map(function(s) {
      return { n: esc(s.title), B: okUrl(s.banner), TB: s.chapters.map(function(ch) { return okUrl(ch.banner); }), T: s.chapters.map(function(ch) { return S(ch.title); }),
        PD: s.chapters.map(function(ch) { return ch.lectures.filter(function(l) { return okUrl(l.pdf_url); }).length; }),
        H: s.chapters.map(function(ch) { return ch.lectures.map(function(l) { return l.id; }); }),
        c: s.chapters.reduce(function(a, ch) { return a + ch.lectures.length; }, 0) };
    });
  };
  window.cxD = function(c) {
    if (!(window.acct && window.acct.sb)) return _cd.apply(this, arguments);
    return PRG[c[6]] || (PRG[c[6]] = {});
  };
  window.pfData = function() { /* counts come from what the student can actually open */
    let D = _pd.apply(this, arguments);
    if (window.acct && window.acct.sb && CUR) D.courses.forEach(function(c) {
      if (!CUR[c[6]]) return;
      let n = 0, d = 0, m = PRG[c[6]] || {};
      CUR[c[6]].forEach(function(s) { s.chapters.forEach(function(ch) { ch.lectures.forEach(function(l) { n++; if (m[l.id]) d++; }); }); });
      c[2] = d; c[3] = n;
    });
    return D;
  };
  window.pgCr = function(D) { /* a lecture may have been removed/locked since the last load: fall back to the course page */
    let v = window.crv;
    if (window.acct && window.acct.sb && v.l > 1 && D.courses[v.c]) {
      let s = window.cxCur(D.courses[v.c])[v.s];
      if (!s || (v.l > 2 && !s.H[v.h]) || (v.l > 3 && s.H[v.h][v.k] == null)) window.crv = { l: 1, c: v.c, tb: "s" };
    }
    let h = _pg.apply(this, arguments);
    return window.acct && window.acct.sb ? cxFix(h, D) : h;
  };
  function cxTick(on) { /* update the lecture page in place so the embedded video is not reloaded */
    let q = function(s) { return document.querySelector(s); }, b = q("[data-a='cxm']");
    if (b) { b.classList.toggle("ok", on); b.textContent = on ? "✓ Completed" : "Mark complete"; }
    let cur = q("#cxls .cx-li.on"); if (cur) cur.classList.toggle("dn", on);
    let n = document.querySelectorAll("#cxls .cx-li").length, d = document.querySelectorAll("#cxls .cx-li.dn").length, p = pfPct(d, n);
    let pb = q(".cx-plist .cx-ph b"), pm = q(".cx-plist .cx-pm"), br = q(".cx-plist .pf-bar i");
    if (pb) pb.textContent = p + "%"; if (pm) pm.textContent = d + " completed · " + (n - d) + " left"; if (br) br.style.width = p + "%";
  }
  window.cxAct = function(a, b) {
    if (!(window.acct && window.acct.sb)) return _ca.apply(this, arguments);
    if (a === "cxrv") return reviewSheet();
    if (a !== "cxm") return _ca.apply(this, arguments);
    let v = window.crv, c = window.pfData().courses[v.c], s = c && window.cxCur(c)[v.s], g = s && s.H[v.h] && s.H[v.h][v.k];
    if (!g) return;
    let m = window.cxD(c), on = !m[g];
    if (on) m[g] = 1; else delete m[g];
    if (document.querySelector(".cx-vd .cx-fr")) cxTick(on); /* keep the video playing */
    else { window.pfRender(); auTop(0); }
    inflight++; /* saves go one after another so quick taps cannot arrive out of order */
    Q = Q.then(function() { return rpc("set_lecture_done", { p_lecture: g, p_done: on }); }).then(function() { inflight--; }, function(e) {
      inflight--; toast(why(e));
      return loadCur().then(function() { if (document.body.classList.contains("pf") && window.pfPg === "cr") window.pfRender(); });
    });
  };

  window.pfOwned = function(id) { return !!DASH && DASH.courses.some(function(c) { return c.id === id; }); };

  function prep() { /* refill the global lists the old pages read */
    let d = X(), st = ST(), pc = (window.SMC_PUBLIC && window.SMC_PUBLIC.courses) || [], me = (st.dashboard && st.dashboard.menu) || {};
    let order = [6, 0, 1, 2, 3, 4, 5];
    PF_RT.splice.apply(PF_RT, [0, PF_RT.length].concat(d.routine.filter(function(r) { return r.day >= 0 && r.day <= 6; })
      .sort(function(a, b) { return order.indexOf(a.day) - order.indexOf(b.day); })
      .map(function(r) { return [r.day, DN[r.day], S(r.time), S(r.subject), S(r.kind)]; })));
    PUB.splice.apply(PUB, [0, PUB.length].concat(d.exams.filter(function(x) { return x.kind === "public"; }).map(function(x) {
      return [S(x.title), [x.questions ? bn(x.questions) + "টি প্রশ্ন" : "", x.mins ? bn(x.mins) + " মিনিট" : ""].filter(Boolean).join(" · "), okUrl(x.exam_url)];
    })));
    CAT.splice.apply(CAT, [0, CAT.length].concat(pc.map(function(c) {
      let p = +c.price || 0, o = +c.old_price || p;
      return { id: c.id, t: S(c.title), h: S(c.h1 || c.title), b: S(c.h2), cat: S(c.cat_key), k: S(c.batch) + (c.cat && S(c.cat).trim() !== S(c.batch).trim() ? " · " + S(c.cat) : ""),
        img: okUrl(c.thumbnail),
        p: p, o: o, off: o > p ? Math.round((o - p) / o * 100) : 0, en: +c.enrolled || 0, n: 0,
        l: S((c.chips && c.chips[0]) || tag(c)).toUpperCase(), g: grad(c.theme), buy: okUrl(c.buy_url) };
    })));
    Object.keys(me).forEach(function(k) { if (PG[k] && me[k]) PG[k][0] = S(me[k]); });
    let sp = st.support || {}, ct = st.contact || {};
    if (sp.phone || ct.phone) SMC_PH.phone = S(sp.phone || ct.phone);
  }
  function wrap(name, fn) { let o = window[name]; window[name] = function() { return fn(o.apply(this, arguments), arguments); }; }
  let _pf = window.pfRender;
  window.pfRender = function() { prep(); return _pf.apply(this, arguments); };

  wrap("pgDash", function(h) {
    let d = X(), dd = ST().dashboard || {}, bn2 = (dd.welcome ? [{ body: dd.welcome }] : []).concat(d.banners);
    let b = bn2.map(function(x) {
      let u = okUrl(x.link_url);
      return "<div class='pf-c' style='border-color:rgba(223,34,50,.4)'>" + (x.title ? "<b>" + esc(x.title) + "</b>" : "") +
        "<p class='tx2' style='margin:0.375rem 0 0'>" + esc(x.body) + "</p>" +
        (u ? "<a class='pf-b p' href='" + esc(u) + "' target='_blank' rel='noopener noreferrer' style='display:inline-block;margin-top:0.75rem'>" + esc(x.link_label || "বিস্তারিত") + "</a>" : "") + "</div>";
    }).join("");
    return h.replace("</h2>", "</h2>" + b);
  });
  wrap("pgPr", function(h) {
    let cl = S(window.acct && window.acct.cls);
    if (cl && SMC_BATCHES.indexOf(cl) < 0) h = h.replace(/(<select id='pf_cl'[^>]*><option value=''>[^<]*<\/option>)/, "$1<option selected>" + esc(cl) + "</option>");
    return h;
  });
  wrap("pgOd", function(h) { let i = 0; return h.replace(/data-a='inv'/g, function() { return "data-a='inv' data-i='" + (i++) + "'"; }); });

  function invPayLbl(o) {
    const f = o.status === "failed";
    const ps = o.payment_status || (o.status === "success" || o.status === "shipped" ? "paid" : "unpaid");
    const stTxt = f ? "বাতিল" : o.status === "pending" ? "অপেক্ষমাণ" : o.status === "shipped" ? "পাঠানো হয়েছে" : "কনফার্মড";
    const payTxt = ps === "paid" ? "পেমেন্ট সম্পন্ন" : ps === "submitted" ? "যাচাই চলছে" : ps === "refunded" ? "রিফান্ডেড" : "অপরিশোধিত";
    return { stTxt: stTxt, payTxt: payTxt };
  }
  function invoice(o) {
    const iv = ST().invoice || {};
    const st = invPayLbl(o);
    const invRows = [
      ["অর্ডার আইডি", o.id],
      ["তারিখ", dt(o.created_at)],
      ["নাম", window.acct?.name || ""],
      ["মোবাইল", window.acct?.phone || ""],
      ["আইটেম", o.item],
      ["পরিমাণ", "৳" + Number(o.amount || 0).toLocaleString("bn-BD")],
      ["পেমেন্ট মাধ্যম", o.method || "—"],
      ["পেমেন্ট অবস্থা", st.payTxt],
      ["অর্ডার অবস্থা", st.stTxt]
    ];
    const ok = openPrintableInvoice({
      title: "রসিদ " + o.id,
      logoUrl: okUrl(iv.logo),
      heading: iv.name || "Shafik Math Care",
      subtitle: iv.address || "",
      rows: invRows
    });
    if (!ok && typeof window.openSheet === "function") {
      window.openSheet("পেমেন্ট রসিদ — " + o.id, "<div class='sum'>" + invRows.map(function (r) {
        return "<div><span>" + esc(r[0]) + "</span><b>" + esc(r[1] || "—") + "</b></div>";
      }).join("") + "</div>");
    } else if (!ok) {
      toast("পপ-আপ অনুমতি দিন");
    }
  }

 /* dashboard buttons */
  function onAct(e) {
    let b = e.target.closest && e.target.closest("[data-a]");
    if (!b) return;
    let a = b.dataset.a, stop = function() { e.stopImmediatePropagation(); e.preventDefault(); };
    if (a === "buyc") {
      stop();
      let c = CAT.filter(function(x) { return x.id === b.dataset.i; })[0];
      if (window.pfOwned(b.dataset.i)) return toast("এই কোর্সটি আগেই কেনা আছে");
      if (c) buySheet(c.t, c.p, c.o, null, c.id); else toast("কোর্সটি পাওয়া যায়নি");
    } else if (a === "call" && (!SMC_PH.phone || /X/.test(SMC_PH.phone))) { stop(); toast("সাপোর্ট নম্বর এখনো যুক্ত হয়নি"); }
    else if (a === "cont") { stop(); window.pfGo("cr"); }
    else if (a === "inv") { stop(); let o = X().orders[+b.dataset.i]; if (o) invoice(o); }
    /* v18 (Google-only): the e-mail verify (OTP) and password-change actions are gone — Google e-mails are
       verified by Google itself and there is no password to change. */
    else if (a === "savep") { stop(); saveProfile(); }
  }
  $("#pf").addEventListener("click", onAct, true);

  function saveProfile() {
    let nm = $("#pf_nm"), ph = $("#pf_ph"), em = $("#pf_em"), di = $("#pf_di");
    auMsg(ph); auMsg(em);
    let E = [auBad(nm, nm.value.trim().length < 2), auBad(ph, !auPhone(ph.value)), auBad(em, !auMail(em.value)), auBad(di, di.value.trim().length < 2), auBad($("#pf_cl"), !$("#pf_cl").value), auBad($("#pf_dv"), !$("#pf_dv").value)], i = E.indexOf(true);
    if (i > -1) { [nm, ph, em, di, $("#pf_cl"), $("#pf_dv")][i].focus(); return; }
    /* v18 (Google-only): the e-mail is the verified Google e-mail and is never sent to the server here —
       the field is read-only and there is no e-mail-change flow any more. */
    patchP({ name: nm.value.trim(), phone: auEn(ph.value).trim(), cls: $("#pf_cl").value.trim(), school: $("#pf_sc").value.trim(), division: $("#pf_dv").value, dist: di.value.trim() })
      .then(load).then(function(d) {
        window.acct = mk(d.profile, SS.user); window.uname = window.acct.name; window.pfP = null; window.pfRender(); auTop(0);
        toast("প্রোফাইল সেভ হয়েছে");
      }).catch(function(e) {
        if (/duplicate|unique|phone/i.test(S(e.message))) { auMsg(ph, "এই নম্বরে অন্য অ্যাকাউন্ট আছে"); auBad(ph, true); ph.focus(); return; }
        toast(why(e));
      });
  }

 /* fresh data each time the dashboard opens (not while the profile form is being edited) */
  let _po = window.pfOpen;
  window.pfOpen = function(pg) {
    _po.apply(this, arguments);
    if (SS && Date.now() - lastLoad > 3e4) load().then(function() { if (document.body.classList.contains("pf") && window.pfPg !== "pr") window.pfRender(); }).catch(function() {});
  };

 /* enrolled course page: real mentors, rating, review form, notices, routine, exams */
  function dc(cid) { return X().courses.filter(function(c) { return c.id === cid; })[0] || {}; }
  function pubC(cid) { return (((window.SMC_PUBLIC && window.SMC_PUBLIC.courses) || []).filter(function(c) { return c.id === cid; })[0]) || {}; }
  function d1(x) { return Number(x).toLocaleString("bn-BD", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function curCid() { let c = window.pfData().courses[window.crv.c]; return c ? c[6] : null; }
  function cxFix(h, D) {
    let v = window.crv; if (v.l !== 1) return h;
    let c = D.courses[v.c]; if (!c) return h;
    let cid = c[6], co = dc(cid), pc = pubC(cid), ms = co.mentors || [], mr = co.my_review;
    let av = ms.slice(0, 3).map(function(n, i) { return "<u style='background:" + ["#7a2a3a", "#2a4a7a", "#2a7a5a"][i] + "'>" + esc(ini(n)) + "</u>"; }).join("");
    h = h.replace(/<div class='cx-av'>.*?<\/div>/, ms.length ? "<div class='cx-av'>" + av + "<span>" + esc(ms.length <= 2 ? ms.join(", ") : bn(ms.length) + " জন মেন্টর") + "</span></div>" : "");
    let rt = pc.rating == null ? null : Number(pc.rating), rc = Number(pc.review_count) || 0;
    let stt = mr ? (mr.status === "approved" ? "আপনার রিভিউ প্রকাশিত" : mr.status === "hidden" ? "আপনার রিভিউ প্রকাশ করা হয়নি" : "আপনার রিভিউ অনুমোদনের অপেক্ষায়") : "আপনার মতামত জানান";
    let lk = "<div class='cx-2'><button class='cx-lk' data-a='cxrv' type='button'><i class='cx-ic'>★ " + (rt ? d1(rt) : "—") + "</i><div><b>" + (mr ? "রিভিউ বদলান" : "রিভিউ দিন") + "</b><br><small>" + (rc ? bn(rc) + "টি রিভিউ" : "এখনো কোনো রিভিউ নেই") + " — " + stt + "</small></div><span>›</span></button></div>";
    h = h.replace(/<div class='cx-2'><button class='cx-lk' data-a='cxrv'.*?<\/button><\/div>/, lk);
    let tb = v.tb || "s";
    if (tb === "n" || tb === "r" || tb === "e") {
      let i0 = h.indexOf("<div class='cx-tabs'>");
      if (i0 > -1) h = h.slice(0, h.indexOf("</div>", i0) + 6) + tabBody(tb, cid, D);
    }
    return h;
  }
  function card(inner) { return "<div class='pf-c' style='margin-bottom:0.625rem'>" + inner + "</div>"; }
 /* v16.2: live link buttons - plays inside the page when the link can be embedded, otherwise an "open link" button */
  function liveBtns(u) {
    if (!u) return "";
    let a = esc(u);
    if (cxEmb(u)) return "<div class='lv-w'><button type='button' class='pf-b p' data-lv='" + a + "'>▶ লাইভ ক্লাস দেখুন</button>"
      + "<a class='pf-b' href='" + a + "' target='_blank' rel='noopener noreferrer'>লিংক খুলুন ↗</a><div class='lv-box' hidden></div></div>";
    return "<div class='lv-w'><a class='pf-b p' href='" + a + "' target='_blank' rel='noopener noreferrer'>লিংক খুলুন ↗</a>"
      + "<small>এই লিংক সাইটের ভেতরে চলবে না — নতুন ট্যাবে বা অ্যাপে খুলবে।</small></div>";
  }
  function tabBody(tb, cid, D) {
    let d = X(), o = "";
    if (tb === "n") {
      o = d.announcements.filter(function(a) { return !a.course_id || a.course_id === cid; }).map(function(a) {
        return card((a.pinned ? "<small style='color:#c8182a'>• পিন করা</small><br>" : "") + "<b style='font-weight:500;white-space:pre-wrap'>" + esc(a.text) + "</b><br><small style='color:#52525b'>" + esc(ago(a.created_at)) + "</small>");
      }).join("");
      return o || "<div class='pf-c'>" + pfEmpty("কোনো ঘোষণা নেই", "নতুন ঘোষণা দিলে এখানে দেখা যাবে।") + "</div>";
    }
    if (tb === "r") {
      let order = [6, 0, 1, 2, 3, 4, 5], today = new Date().getDay();
      o = d.routine.filter(function(r) { return r.day >= 0 && r.day <= 6 && (!r.course_id || r.course_id === cid); })
        .sort(function(a, b) { return order.indexOf(a.day) - order.indexOf(b.day); }).map(function(r) {
          let u = okUrl(r.live_url);
          return card("<b>" + esc(DN[r.day]) + " · " + esc(S(r.time)) + (r.day === today ? " · <span style='color:#c8182a'>আজ</span>" : "") + "</b><br><small style='color:#52525b'>" + esc(S(r.subject)) + (r.kind ? " — " + esc(S(r.kind)) : "") + (r.teacher ? " · " + esc(S(r.teacher)) : "") + "</small>" +
            liveBtns(u));
        }).join("");
      return o || "<div class='pf-c'>" + pfEmpty("এখনো কোনো রুটিন নেই", "রুটিন যুক্ত হলে এখানে দেখা যাবে।") + "</div>";
    }
    let ex = d.exams.filter(function(x) { return x.kind === "course" && x.course_id === cid; }).map(function(x) {
      let u = okUrl(x.exam_url), meta = [x.questions ? bn(x.questions) + "টি প্রশ্ন" : "", x.mins ? bn(x.mins) + " মিনিট" : "", x.marks ? bn(x.marks) + " নম্বর" : ""].filter(Boolean).join(" · ");
      return card("<b style='font-weight:500'>" + esc(x.title) + "</b>" + (meta ? "<br><small style='color:#52525b'>" + esc(meta) + "</small>" : "") +
        (u ? "<br><a class='pf-b p' href='" + esc(u) + "' target='_blank' rel='noopener noreferrer' style='display:inline-block;margin-top:0.625rem'>পরীক্ষা দিন ›</a>" : "<br><small style='color:#52525b'>পরীক্ষার লিংক শীঘ্রই যুক্ত হবে</small>"));
    }).join("");
    let mq = ""; /* the course's scheduled MCQ exams (same cards as the Exams page) */
    let exApi = window.__SMC_EXAMS_API;
    if (exApi) {
      exApi.mxNeed(); exApi.mxStart();
      let list = exApi.getList(), err = exApi.getErr();
      if (list == null) mq = card(err ? esc(err) : "পরীক্ষার তালিকা লোড হচ্ছে…");
      else mq = list.filter(function(x) { return x.audience === "course" && x.course_id === cid; }).map(function(x) { return exApi.mxCard(x); }).join("");
    }
    let rs = D.results.map(function(r) { return card("<b style='font-weight:500'>" + esc(r[0]) + "</b><br><small style='color:#52525b'>" + bn(r[1]) + "/" + bn(r[2]) + " · " + esc(r[3]) + "</small>"); }).join("");
    return ((mq || ex) ? "<h3 style='margin:0.875rem 0 0.625rem'>কোর্স এক্সাম</h3>" + mq + ex : "") + (rs ? "<h3 style='margin:0.875rem 0 0.625rem'>আপনার রেজাল্ট</h3>" + rs : "") || "<div class='pf-c'>" + pfEmpty("কোনো এক্সাম নেই", "") + "</div>";
  }
  function reviewSheet() {
    let cid = curCid(), co = dc(cid), mr = co.my_review, rating = mr ? +mr.rating : 0;
    if (!cid) return;
    let starsH = function() { return [1, 2, 3, 4, 5].map(function(n) { return "<button type='button' data-r='" + n + "' aria-label='" + n + " star' style='background:none;border:0;padding:0.125rem 0.25rem;font-size:2rem;cursor:pointer;color:" + (n <= rating ? "#d89a10" : "#c9c3c5") + "'>★</button>"; }).join(""); };
    openSheet(mr ? "রিভিউ বদলান" : "রিভিউ দিন", ptx(esc(co.title || "")) +
      "<div id='rv-st' style='display:flex;margin:0.25rem 0 0.75rem'>" + starsH() + "</div><div class='er' id='rv-er' style='margin:-0.5rem 0 0.5rem'>রেটিং বেছে নিন</div>" +
      "<label class='fld'><span>আপনার মতামত (ঐচ্ছিক)</span><textarea id='rv-b' maxlength='500' rows='4' style='width:100%;border-radius:1rem;border:1px solid var(--ln);background:rgba(24,18,20,0.048);color:var(--tx);font:500 1rem var(--ff);padding:0.75rem;outline:0'></textarea></label>" +
      "<p class='tx2' style='font-size:0.8125rem;margin:0 0 0.75rem'>রিভিউ অনুমোদনের পরে সবাই দেখতে পারবে।</p>" +
      "<button class='rb f' id='rv-go' type='button'><i><svg><use href='#ck'/></svg></i><span>জমা দিন</span></button>", function() {
      $("#rv-b").value = mr ? S(mr.body) : "";
      $("#rv-st").onclick = function(e) {
        let b = e.target.closest("[data-r]"); if (!b) return;
        rating = +b.dataset.r; $("#rv-st").innerHTML = starsH(); $("#rv-er").style.display = "none";
      };
      $("#rv-go").onclick = function() {
        if (!rating) { $("#rv-er").style.display = "block"; return; }
        let b = this, h = b.innerHTML, body = $("#rv-b").value.trim().slice(0, 500); spin(b);
        let p = mr ? api("PATCH", "/rest/v1/reviews?course_id=eq." + encodeURIComponent(cid) + "&user_id=eq." + encodeURIComponent(SS.user.id), { rating: rating, body: body || null, status: "pending" })
          : api("POST", "/rest/v1/reviews", { course_id: cid, user_id: SS.user.id, rating: rating, body: body || null });
        p.then(load).then(function() {
          closeAll(); toast("রিভিউ জমা হয়েছে — অনুমোদনের পরে দেখা যাবে");
          if (document.body.classList.contains("pf") && window.pfPg === "cr") window.pfRender();
        }).catch(function(e) { b.innerHTML = h; b.disabled = false; toast(e.status === 403 || e.status === 401 ? "রিভিউ দিতে কোর্সে ভর্তি থাকতে হবে" : why(e)); });
      };
    });
  }

  window.__SMC_DASH_CTX = { api, rpc, X, ST, S, A, okUrl, dt, ago, bn, esc, toast, $, $$, load, prep, wrap, why, getSession: () => SS };
/* v17/v18: Google-only sign-in + mandatory onboarding */
  window.SMC_LOCK = 0;
  /* the sheet UI (Google button only + onboarding form) is enforced by the #smc-google-only
     script above in every mode; this module adds the server side of it. */

 /* 2) onboarding lock: while it is on, the sheet cannot be closed and no app page can open */
  let _auHide = window.auHide, _auLeave = window.auLeave;
  window.auHide = function() { if (window.SMC_LOCK) return; return _auHide.apply(this, arguments); };
  window.auLeave = function() { if (window.SMC_LOCK) return; return _auLeave.apply(this, arguments); };
  ["pfOpen", "pfGo", "pfRoute"].forEach(function(n) {
    let o = window[n]; if (typeof o !== "function") return;
    window[n] = function() { if (window.SMC_LOCK) return; return o.apply(this, arguments); };
  });
  window.acctMiss = function() { return !(window.acct && window.acct.onb && window.acct.name && window.acct.phone && window.acct.div && window.acct.dist && window.acct.cls); };
  /* body.au-lock #au-bk styling lives in unified assets/css/site.css */
  let cpf = $("#au-cp");
  if (cpf && !$("#au-so")) {
    let sow = document.createElement("p"); sow.className = "au-sw";
    let sob = document.createElement("button"); sob.type = "button"; sob.className = "au-l"; sob.id = "au-so";
    sob.textContent = "অন্য Google অ্যাকাউন্টে সাইন ইন করুন";
    sob.onclick = function() { window.sessClear(); window.SMC_LOCK = 0; setTimeout(function() { location.href = location.pathname; }, 500); };
    sow.appendChild(sob); cpf.appendChild(sow);
  }
  if (cpf && !cpf.tc) { /* the terms checkbox the old sign-up form had, now part of onboarding */
    let tcw = document.createElement("div"); tcw.className = "au-f"; tcw.style.marginBottom = "1.125rem";
    tcw.innerHTML = '<label class="au-chk"><input type="checkbox" name="tc"><i><svg><use href="#au-chk"/></svg></i><span></span></label><small class="au-er"></small>';
    tcw.querySelector("span").textContent = "আমি শর্তাবলি ও প্রাইভেসি পলিসি মেনে নিচ্ছি";
    tcw.querySelector("small").textContent = "চালিয়ে যেতে সম্মতি দিন";
    cpf.insertBefore(tcw, cpf.querySelector(".rb"));
  }
  window.addEventListener("pageshow", function() {
    let g = $("#au-gb"), gt = $("#au-gt");
    if (g) { g.disabled = false; g.classList.remove("is-load"); g.removeAttribute("aria-busy"); }
    if (gt && gt.dataset.t) gt.textContent = gt.dataset.t;
  });
 /* polish: a field's red state clears as soon as the student edits it (it used to stay until the next submit) */
  if (cpf) {
    let clr = function(e) { let x = e.target.closest && e.target.closest(".au-f"); if (x) x.classList.remove("err"); };
    cpf.addEventListener("input", clr); cpf.addEventListener("change", clr);
  } /* back from Google via the browser's back button */
  function onbGate() { /* true = the student still has to finish onboarding (and now sees the form) */
    if (!window.acct || !window.acctMiss()) return false;
    window.SMC_LOCK = 1; document.body.classList.add("au-lock");
    document.body.classList.remove("pf"); let pf = $("#pf"); if (pf) pf.hidden = true;
    try { closeAll(); } catch (e) {}
    auShow("cp"); auCp();
    if (cpf && cpf.em) cpf.em.readOnly = true; /* the e-mail is the verified Google e-mail */
    return true;
  }

 /* 3) coming back from Google: Supabase puts the session in the URL fragment (errors may be in ?query) */
  (function() {
    let raw = location.hash.slice(1), q = location.search.slice(1), p = {};
    if (!/(^|&)(access_token|error|error_description)=/.test(raw) && !/(^|&)error(_description)?=/.test(q)) return;
    (raw + "&" + q).split("&").forEach(function(kv) {
      let k = kv.indexOf("="); if (k < 1) return;
      try { p[decodeURIComponent(kv.slice(0, k))] = decodeURIComponent(kv.slice(k + 1).replace(/\+/g, " ")); } catch (e) {}
    });
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
    if (p.access_token && p.refresh_token) {
      sv(norm({ access_token: p.access_token, refresh_token: p.refresh_token, expires_in: +p.expires_in || 3600, expires_at: +p.expires_at || 0 }), true);
      window.SMC_OAUTH = 1;
    } else if (p.error || p.error_description) {
      setTimeout(function() { toast("Google দিয়ে সাইন ইন করা যায়নি, আবার চেষ্টা করুন"); }, 700);
    }
  })();

 /* restore the login after a reload */
  ld();
  if (SS) {
    api("GET", "/auth/v1/user").then(function(u) { SS.user = u; sv(SS); return load(); }).then(function(d) {
      window.acct = mk(d.profile, SS.user); window.uname = window.acct.name; window.pfP = null; window.user = window.acct.phone || window.acct.email || window.acct.uid; setLb("প্রোফাইল");
      if (onbGate()) return;
      if (window.SMC_OAUTH) { window.SMC_OAUTH = 0; try { closeAll(); } catch (e) {} window.pfOpen("dash"); return; }
      if (HM[location.hash.slice(1)]) { try { closeAll(); } catch (e) {} window.pfRoute(); return; }
      /* v18.1 (session-restore fix): init-time pfRoute() runs before this async restore finishes —
         on a reload with a dashboard hash it saw user==null, opened the login sheet and stored a
         UI-03 continuation. The session is valid again now, so a signed-in student must NOT be left
         staring at the Google button: replay the continuation (same path as the #au-okb button),
         or just close the sheet when there is none (e.g. a plain #login URL). */
      if (document.body.classList.contains("au") && !window.SMC_LOCK) {
        /* v35 Part 6: read the continuation BEFORE auLeave(), which clears it (it used to be lost, so a
           reload on #exams landed on the home page instead of the Exams page). */
        let rf = window.pend && Date.now() - window.pend.at < 6e4 ? window.pend.f : null;
        window.auLeave();
        window.pend = null;
        if (rf) setTimeout(rf, 120);
      }
    }).catch(function() { if (!SS) setLb("লগইন"); });
  }
})();

/* v17.2: the footer policy links open the real policy sheets - text is managed in Admin → Website Content */
(function() {
  let map = [["privacy policy", "privacy"], ["গোপনীয়তা", "privacy"], ["terms", "terms"], ["শর্তাবলি", "terms"], ["refund", "refund"], ["রিফান্ড", "refund"]];
  document.querySelectorAll("footer .lg2 a").forEach(function(a) {
    let href = a.getAttribute("href") || "", pm = /^#policy-(privacy|terms|refund)$/.exec(href);
    let t = (a.textContent || "").toLowerCase(), k = pm ? pm[1] : "";
    if (!k) map.forEach(function(m) { if (t.indexOf(m[0]) > -1) k = m[1]; });
    if (!k) return;
    a.href = "#policy-" + k;
    a.addEventListener("click", function(e) { e.preventDefault(); if (typeof showInfo === "function") showInfo(k); });
  });
})();

(function() {
  try {
    let pass2 = function() {
      document.querySelectorAll("img:not([alt])").forEach(function(i) {
        i.setAttribute("alt", "");
      });
      document.querySelectorAll("a[target=_blank]").forEach(function(a) {
        a.rel = "noopener noreferrer";
      });
    };
    let pass = pass2;
    pass2();
    let t;
    new MutationObserver(function() {
      clearTimeout(t);
      t = setTimeout(pass2, 300);
    }).observe(document.body, { childList: true, subtree: true });
  } catch (e) {
  }
})();
/* hover latency: reveal stagger left a permanent transition-delay (up to 360ms) on every card */
try {
  let clr = function(e) {
    let t = e.target;
    if (t && t.classList && t.classList.contains("rv") && (e.propertyName === "opacity" || e.propertyName === "translate")) t.style.transitionDelay = "";
  };
  document.addEventListener("transitionend", clr, true);
  setTimeout(function() {
    document.querySelectorAll(".rv.v").forEach(function(e) {
      e.style.transitionDelay = "";
    });
  }, 2500);
  setInterval(function() {
    if (document.hidden) return; /* 15 s and never in a hidden tab (was 3 s forever) */
    document.querySelectorAll('.rv.v[style*="transition-delay"]').forEach(function(e) {
      e.style.transitionDelay = "";
    });
  }, 15e3);
} catch (e) {
}

