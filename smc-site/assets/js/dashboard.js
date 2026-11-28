/* ===== Step 3: student accounts + dashboard on Supabase =====
   Needs SMC_CONFIG (url + anonKey) and step3_student_dashboard.sql. There is no demo mode. */
(function() {
  "use strict";
  var CFG = window.SMC_CONFIG || {};
  var BASE = String(CFG.url).replace(/\/+$/, ""), KEY = CFG.anonKey, SK = "smc.sb";
  var SS = null, LS = true, DASH = null, lastLoad = 0, nT = 0;
  var CUR = null, PRG = {}, inflight = 0, Q = Promise.resolve(); /* curriculum, done-lectures per course, pending saves */
  var DN = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি"];
  var GR = { crimson: "#b81d29,#df2232", navy: "#0f2a7a,#2b5bd6", magenta: "#7a0a45,#d61f7a", emerald: "#06623f,#35c28a", amber: "#7a5200,#d89a10" };

 /* tiny helpers */
  function J(x) { try { return JSON.parse(x); } catch (e) { return null; } }
  function S(x) { return x == null ? "" : String(x); }
  function ST() { return (window.SMC_PUBLIC && SMC_PUBLIC.settings) || {}; }
  function grad(t) { return GR[t] || GR.crimson; }
  function tag(c) { return S(c.short_title || c.title).split(" ")[0].slice(0, 10).toUpperCase(); }
  function dt(x) { return new Date(x).toLocaleDateString("bn-BD", { day: "numeric", month: "long", year: "numeric" }); }
  function ago(x) {
    var m = Math.max(0, Math.round((Date.now() - new Date(x).getTime()) / 6e4));
    if (m < 2) return "এইমাত্র";
    if (m < 60) return bn(m) + " মিনিট আগে";
    if (m < 1440) return bn(Math.round(m / 60)) + " ঘণ্টা আগে";
    return bn(Math.round(m / 1440)) + " দিন আগে";
  }
  function okUrl(u) { return /^https?:\/\//i.test(S(u)) ? S(u) : ""; }

 /* session + requests */
  function ld() {
    var r = null;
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
    var h = { apikey: KEY, "Content-Type": "application/json" };
    if (t) h.Authorization = "Bearer " + t; else if (/^eyJ/.test(KEY)) h.Authorization = "Bearer " + KEY;
    return fetch(BASE + p, { method: m, headers: h, body: b == null ? undefined : JSON.stringify(b) }).then(function(r) {
      return r.text().then(function(x) {
        var d = J(x);
        if (!r.ok) {
          var e = new Error((d && (d.msg || d.message || d.error_description || d.error)) || "HTTP " + r.status);
          e.status = r.status; e.code = d && (d.error_code || d.code) || ""; throw e;
        }
        return d;
      });
    });
  }
  var refreshP = null; /* single-flight refresh - N concurrent api calls share ONE refresh */
  function tok() {
    if (!SS) return Promise.reject(new Error("no session"));
    if (SS.expires_at * 1e3 - Date.now() > 6e4) return Promise.resolve(SS.access_token);
    if (refreshP) return refreshP;
    var rt = SS.refresh_token; /* the token THIS refresh is responsible for */
    refreshP = req("POST", "/auth/v1/token?grant_type=refresh_token", { refresh_token: rt }).then(function(d) {
      var u = SS.user; sv(norm(d)); if (!SS.user) SS.user = u;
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
    return load().then(function() { if (document.body.classList.contains("pf") && pfPg !== "pr") pfRender(); }).catch(function() {});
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
      var put = !inflight; /* while a save is in flight, keep the local ticks */
      CUR = r || {};
      Object.keys(CUR).forEach(function(cid) {
        var m = PRG[cid] || (PRG[cid] = {});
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
    var paths = [], k, c;
    for (k in CXL) { c = CXL[k];
      if (c.pdfPath && paths.indexOf(c.pdfPath) < 0) paths.push(c.pdfPath);
      if (c.vidPath && paths.indexOf(c.vidPath) < 0) paths.push(c.vidPath);
    }
    if (!paths.length || !SS) return Promise.resolve();
    return req("POST", "/functions/v1/media-sign", { paths: paths }, SS.access_token).then(function(d) {
      var m = (d && d.links) || {};
      for (k in CXL) { c = CXL[k];
        if (c.pdfPath && m[c.pdfPath]) c.pdf = m[c.pdfPath];
        if (c.vidPath && m[c.vidPath]) c.vid = m[c.vidPath];
      }
    }).catch(function() {});
  }
  /* v18 (Google-only): the password-session "enter" helper is gone — the OAuth return path and the
     session restore below are the only ways a session is established. */
  function leave() {
    var t = SS && SS.access_token;
    if (t) req("POST", "/auth/v1/logout", null, t).catch(function() {});
    sv(null); DASH = null; CUR = null; PRG = {}; crv = { l: 0, t: "a" };
    Object.keys(CXL).forEach(function(k) { delete CXL[k]; });
  }
  function patchP(o) {
    return api("PATCH", "/rest/v1/profiles?id=eq." + encodeURIComponent(SS.user.id), o);
  }

 /* the old browser-only accounts/sessions are dropped (they were never real accounts) */
  try {
    if (acct && !acct.sb) { acct = null; user = null; uname = ""; pfP = null; setLb("লগইন"); }
    SMC_DB.accts = []; SMC_DB.sess = null; SMC_DB.own = {}; SMC_DB.bo = {}; pfOwnM = SMC_DB.own; reindex(); dbSave();
    sessionStorage.removeItem("smc.s");
  } catch (e) {}

 /* these old local-storage hooks must not touch Supabase accounts */
  window.sessSave = function() {};
  window.sessRestore = function() {};
  var _sc = window.sessClear;
  window.sessClear = function() { try { _sc(); } catch (e) {} leave(); };
  window.acctSave = function(a) { /* only used by the notification switches now */
    if (!a || a !== acct || !SS) return;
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
    var f = e.target;
    if (!f || !f.matches || !f.matches(id)) return;
    e.preventDefault(); e.stopImmediatePropagation(); fn(f);
  }
  function fail(f, el, m) { auBusy(f, false); auMsg(el, m); auBad(el, true); el.focus(); }

  function onCp(f) { /* v17: the mandatory onboarding step; the server re-validates everything */
    auMsg(f.ph);
    var E = [auBad(f.nm, f.nm.value.trim().length < 2), auBad(f.ph, !auPhone(f.ph.value)), auBad(f.dv, !f.dv.value), auBad(f.di, !f.di.value), auBad(f.cl, !f.cl.value), auBad(f.tc, !f.tc.checked)], i = E.indexOf(true);
    if (i > -1) { [f.nm, f.ph, f.dv, f.di, f.cl, f.tc][i].focus(); return; }
    auBusy(f, true);
    rpc("complete_onboarding", { p_name: f.nm.value.trim(), p_phone: auEn(f.ph.value).trim(), p_division: f.dv.value, p_dist: f.di.value.trim(), p_cls: f.cl.value, p_terms: true })
      .then(load).then(function(d) {
        acct = mk(d.profile, SS.user); uname = acct.name; pfP = null; user = acct.phone || acct.email || acct.uid; hdAv(); auBusy(f, false);
        window.SMC_LOCK = 0; document.body.classList.remove("au-lock");
        $("#au-main").hidden = true; $("#au-ok").hidden = false;
        $("#au-okt").textContent = "প্রোফাইল সম্পন্ন হয়েছে";
        $("#au-okp").textContent = "স্বাগতম, " + auFirst(acct.name) + "! এখন ড্যাশবোর্ডে আপনার কোর্স ও পরীক্ষা দেখতে পারবেন।";
        var ob = document.querySelector("#au-okb span"); if (ob) ob.textContent = "ড্যাশবোর্ডে যান";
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
  var gb = $("#au-gb");
  if (gb) {
    gb.onclick = null;
    gb.addEventListener("click", function(e) {
      e.stopImmediatePropagation(); e.preventDefault();
      gb.disabled = true; gb.classList.add("is-load"); gb.setAttribute("aria-busy", "true");
      var gt = $("#au-gt"); if (gt) { gt.dataset.t = gt.textContent; gt.textContent = "অপেক্ষা করুন…"; }
      location.href = BASE + "/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=" +
        encodeURIComponent(location.origin + location.pathname);
    }, true);
  }


 /* dashboard: server data in the shapes the old pages already draw */
  function X() { return DASH || { profile: {}, courses: [], routine: [], banners: [], announcements: [], exams: [], results: [], orders: [] }; }
  window.pfData0 = function() {
    var d = X();
    return {
      streak: (d.profile && d.profile.streak) || 0,
      courses: d.courses.map(function(c) { return [S(c.short_title), tag(c), +c.done || 0, +c.total || 0, grad(c.theme), S(c.title), c.id, okUrl(c.thumbnail)]; }),
      results: d.results.map(function(r) { return [S(r.title), +r.score, +r.total, dt(r.taken_at)]; }),
      pays: d.orders.map(function(o) { return [S(o.item), +o.amount, S(o.method), S(o.id), dt(o.created_at), o.status === "failed" ? "failed" : o.status === "pending" ? "pending" : void 0, o.payment_status || (o.status === "success" ? "paid" : "unpaid")]; }),
      nt: d.announcements.map(function(a) { return [S(a.text), ago(a.created_at)]; })
    };
  };
 /* enrolled course drill-down: real structure + saved progress */
  var _cc = window.cxCur, _cd = window.cxD, _pd = window.pfData, _pg = window.pgCr, _ca = window.cxAct;
  window.cxCur = function(c) {
    if (!(acct && acct.sb)) return _cc.apply(this, arguments);
    return ((CUR && CUR[c[6]]) || []).map(function(s) {
      return { n: esc(s.title), B: okUrl(s.banner), TB: s.chapters.map(function(ch) { return okUrl(ch.banner); }), T: s.chapters.map(function(ch) { return S(ch.title); }),
        PD: s.chapters.map(function(ch) { return ch.lectures.filter(function(l) { return okUrl(l.pdf_url); }).length; }),
        H: s.chapters.map(function(ch) { return ch.lectures.map(function(l) { return l.id; }); }),
        c: s.chapters.reduce(function(a, ch) { return a + ch.lectures.length; }, 0) };
    });
  };
  window.cxD = function(c) {
    if (!(acct && acct.sb)) return _cd.apply(this, arguments);
    return PRG[c[6]] || (PRG[c[6]] = {});
  };
  window.pfData = function() { /* counts come from what the student can actually open */
    var D = _pd.apply(this, arguments);
    if (acct && acct.sb && CUR) D.courses.forEach(function(c) {
      if (!CUR[c[6]]) return;
      var n = 0, d = 0, m = PRG[c[6]] || {};
      CUR[c[6]].forEach(function(s) { s.chapters.forEach(function(ch) { ch.lectures.forEach(function(l) { n++; if (m[l.id]) d++; }); }); });
      c[2] = d; c[3] = n;
    });
    return D;
  };
  window.pgCr = function(D) { /* a lecture may have been removed/locked since the last load: fall back to the course page */
    var v = crv;
    if (acct && acct.sb && v.l > 1 && D.courses[v.c]) {
      var s = cxCur(D.courses[v.c])[v.s];
      if (!s || (v.l > 2 && !s.H[v.h]) || (v.l > 3 && s.H[v.h][v.k] == null)) crv = { l: 1, c: v.c, tb: "s" };
    }
    var h = _pg.apply(this, arguments);
    return acct && acct.sb ? cxFix(h, D) : h;
  };
  function cxTick(on) { /* update the lecture page in place so the embedded video is not reloaded */
    var q = function(s) { return document.querySelector(s); }, b = q("[data-a='cxm']");
    if (b) { b.classList.toggle("ok", on); b.textContent = on ? "✓ Completed" : "Mark complete"; }
    var cur = q("#cxls .cx-li.on"); if (cur) cur.classList.toggle("dn", on);
    var n = document.querySelectorAll("#cxls .cx-li").length, d = document.querySelectorAll("#cxls .cx-li.dn").length, p = pfPct(d, n);
    var pb = q(".cx-plist .cx-ph b"), pm = q(".cx-plist .cx-pm"), br = q(".cx-plist .pf-bar i");
    if (pb) pb.textContent = p + "%"; if (pm) pm.textContent = d + " completed · " + (n - d) + " left"; if (br) br.style.width = p + "%";
  }
  window.cxAct = function(a, b) {
    if (!(acct && acct.sb)) return _ca.apply(this, arguments);
    if (a === "cxrv") return reviewSheet();
    if (a !== "cxm") return _ca.apply(this, arguments);
    var v = crv, c = pfData().courses[v.c], s = c && cxCur(c)[v.s], g = s && s.H[v.h] && s.H[v.h][v.k];
    if (!g) return;
    var m = cxD(c), on = !m[g];
    if (on) m[g] = 1; else delete m[g];
    if (document.querySelector(".cx-vd .cx-fr")) cxTick(on); /* keep the video playing */
    else { pfRender(); auTop(0); }
    inflight++; /* saves go one after another so quick taps cannot arrive out of order */
    Q = Q.then(function() { return rpc("set_lecture_done", { p_lecture: g, p_done: on }); }).then(function() { inflight--; }, function(e) {
      inflight--; toast(why(e));
      return loadCur().then(function() { if (document.body.classList.contains("pf") && pfPg === "cr") pfRender(); });
    });
  };

  window.pfOwned = function(id) { return !!DASH && DASH.courses.some(function(c) { return c.id === id; }); };

  function prep() { /* refill the global lists the old pages read */
    var d = X(), st = ST(), pc = (window.SMC_PUBLIC && SMC_PUBLIC.courses) || [], me = (st.dashboard && st.dashboard.menu) || {};
    var order = [6, 0, 1, 2, 3, 4, 5];
    PF_RT.splice.apply(PF_RT, [0, PF_RT.length].concat(d.routine.filter(function(r) { return r.day >= 0 && r.day <= 6; })
      .sort(function(a, b) { return order.indexOf(a.day) - order.indexOf(b.day); })
      .map(function(r) { return [r.day, DN[r.day], S(r.time), S(r.subject), S(r.kind)]; })));
    PUB.splice.apply(PUB, [0, PUB.length].concat(d.exams.filter(function(x) { return x.kind === "public"; }).map(function(x) {
      return [S(x.title), [x.questions ? bn(x.questions) + "টি প্রশ্ন" : "", x.mins ? bn(x.mins) + " মিনিট" : ""].filter(Boolean).join(" · "), okUrl(x.exam_url)];
    })));
    CAT.splice.apply(CAT, [0, CAT.length].concat(pc.map(function(c) {
      var p = +c.price || 0, o = +c.old_price || p;
      return { id: c.id, t: S(c.title), h: S(c.h1 || c.title), b: S(c.h2), cat: S(c.cat_key), k: S(c.batch) + (c.cat && S(c.cat).trim() !== S(c.batch).trim() ? " · " + S(c.cat) : ""),
        img: okUrl(c.thumbnail),
        p: p, o: o, off: o > p ? Math.round((o - p) / o * 100) : 0, en: +c.enrolled || 0, n: 0,
        l: S((c.chips && c.chips[0]) || tag(c)).toUpperCase(), g: grad(c.theme), buy: okUrl(c.buy_url) };
    })));
    Object.keys(me).forEach(function(k) { if (PG[k] && me[k]) PG[k][0] = S(me[k]); });
    var sp = st.support || {}, ct = st.contact || {};
    if (sp.phone || ct.phone) SMC_PH.phone = S(sp.phone || ct.phone);
  }
  function wrap(name, fn) { var o = window[name]; window[name] = function() { return fn(o.apply(this, arguments), arguments); }; }
  var _pf = window.pfRender;
  window.pfRender = function() { prep(); return _pf.apply(this, arguments); };

  wrap("pgDash", function(h) {
    var d = X(), dd = ST().dashboard || {}, bn2 = (dd.welcome ? [{ body: dd.welcome }] : []).concat(d.banners);
    var b = bn2.map(function(x) {
      var u = okUrl(x.link_url);
      return "<div class='pf-c' style='border-color:rgba(223,34,50,.4)'>" + (x.title ? "<b>" + esc(x.title) + "</b>" : "") +
        "<p class='tx2' style='margin:0.375rem 0 0'>" + esc(x.body) + "</p>" +
        (u ? "<a class='pf-b p' href='" + esc(u) + "' target='_blank' rel='noopener noreferrer' style='display:inline-block;margin-top:0.75rem'>" + esc(x.link_label || "বিস্তারিত") + "</a>" : "") + "</div>";
    }).join("");
    return h.replace("</h2>", "</h2>" + b);
  });
  wrap("pgPr", function(h) {
    var cl = S(acct && acct.cls);
    if (cl && SMC_BATCHES.indexOf(cl) < 0) h = h.replace(/(<select id='pf_cl'[^>]*><option value=''>[^<]*<\/option>)/, "$1<option selected>" + esc(cl) + "</option>");
    return h;
  });
  wrap("pgOd", function(h) { var i = 0; return h.replace(/data-a='inv'/g, function() { return "data-a='inv' data-i='" + (i++) + "'"; }); });

  function invoice(o) {
    var iv = ST().invoice || {}, w = window.open("", "_blank");
    if (!w) { toast("পপ-আপ অনুমতি দিন"); return; }
    try { w.opener = null; } catch (_e) {}
    var logo = okUrl(iv.logo);
    w.document.write("<!doctype html><meta charset='utf-8'><title>Invoice " + esc(o.id) + "</title><body style='font:15px sans-serif;max-width:560px;margin:2rem auto;padding:0 1rem'>" +
      (logo ? "<img src='" + esc(logo) + "' alt='' style='max-height:48px'>" : "") + "<h2>" + esc(iv.name || "Shafik Math Care") + "</h2><p>" + esc(iv.address || "") + "</p><hr>" +
      "<p><b>Invoice / Order:</b> " + esc(o.id) + "<br><b>তারিখ:</b> " + esc(dt(o.created_at)) + "<br><b>নাম:</b> " + esc(acct.name) + "<br><b>মোবাইল:</b> " + esc(acct.phone) + "</p>" +
      "<table style='width:100%;border-collapse:collapse'><tr><td style='padding:.5rem 0;border-bottom:1px solid #ccc'>" + esc(o.item) + "</td><td style='text-align:right;border-bottom:1px solid #ccc'>৳" + esc(o.amount) + "</td></tr></table>" +
      "<p><b>পেমেন্ট:</b> " + esc(o.method || "-") + " · " + esc(o.status) + "</p><script>setTimeout(function(){print()},300)<\/script>");
    w.document.close();
  }

 /* dashboard buttons */
  function onAct(e) {
    var b = e.target.closest && e.target.closest("[data-a]");
    if (!b) return;
    var a = b.dataset.a, stop = function() { e.stopImmediatePropagation(); e.preventDefault(); };
    if (a === "buyc") {
      stop();
      var c = CAT.filter(function(x) { return x.id === b.dataset.i; })[0];
      if (pfOwned(b.dataset.i)) return toast("এই কোর্সটি আগেই কেনা আছে");
      if (c) buySheet(c.t, c.p, c.o, null, c.id); else toast("কোর্সটি পাওয়া যায়নি");
    } else if (a === "call" && (!SMC_PH.phone || /X/.test(SMC_PH.phone))) { stop(); toast("সাপোর্ট নম্বর এখনো যুক্ত হয়নি"); }
    else if (a === "cont") { stop(); pfGo("cr"); }
    else if (a === "inv") { stop(); var o = X().orders[+b.dataset.i]; if (o) invoice(o); }
    /* v18 (Google-only): the e-mail verify (OTP) and password-change actions are gone — Google e-mails are
       verified by Google itself and there is no password to change. */
    else if (a === "savep") { stop(); saveProfile(); }
  }
  $("#pf").addEventListener("click", onAct, true);

  function saveProfile() {
    var nm = $("#pf_nm"), ph = $("#pf_ph"), em = $("#pf_em"), di = $("#pf_di");
    auMsg(ph); auMsg(em);
    var E = [auBad(nm, nm.value.trim().length < 2), auBad(ph, !auPhone(ph.value)), auBad(em, !auMail(em.value)), auBad(di, di.value.trim().length < 2), auBad($("#pf_cl"), !$("#pf_cl").value), auBad($("#pf_dv"), !$("#pf_dv").value)], i = E.indexOf(true);
    if (i > -1) { [nm, ph, em, di, $("#pf_cl"), $("#pf_dv")][i].focus(); return; }
    /* v18 (Google-only): the e-mail is the verified Google e-mail and is never sent to the server here —
       the field is read-only and there is no e-mail-change flow any more. */
    patchP({ name: nm.value.trim(), phone: auEn(ph.value).trim(), cls: $("#pf_cl").value.trim(), school: $("#pf_sc").value.trim(), division: $("#pf_dv").value, dist: di.value.trim() })
      .then(load).then(function(d) {
        acct = mk(d.profile, SS.user); uname = acct.name; pfP = null; pfRender(); auTop(0);
        toast("প্রোফাইল সেভ হয়েছে");
      }).catch(function(e) {
        if (/duplicate|unique|phone/i.test(S(e.message))) { auMsg(ph, "এই নম্বরে অন্য অ্যাকাউন্ট আছে"); auBad(ph, true); ph.focus(); return; }
        toast(why(e));
      });
  }

 /* fresh data each time the dashboard opens (not while the profile form is being edited) */
  var _po = window.pfOpen;
  window.pfOpen = function(pg) {
    _po.apply(this, arguments);
    if (SS && Date.now() - lastLoad > 3e4) load().then(function() { if (document.body.classList.contains("pf") && pfPg !== "pr") pfRender(); }).catch(function() {});
  };

 /* enrolled course page: real mentors, rating, review form, notices, routine, exams */
  function dc(cid) { return X().courses.filter(function(c) { return c.id === cid; })[0] || {}; }
  function pubC(cid) { return (((window.SMC_PUBLIC && SMC_PUBLIC.courses) || []).filter(function(c) { return c.id === cid; })[0]) || {}; }
  function d1(x) { return Number(x).toLocaleString("bn-BD", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function curCid() { var c = pfData().courses[crv.c]; return c ? c[6] : null; }
  function cxFix(h, D) {
    var v = crv; if (v.l !== 1) return h;
    var c = D.courses[v.c]; if (!c) return h;
    var cid = c[6], co = dc(cid), pc = pubC(cid), ms = co.mentors || [], mr = co.my_review;
    var av = ms.slice(0, 3).map(function(n, i) { return "<u style='background:" + ["#7a2a3a", "#2a4a7a", "#2a7a5a"][i] + "'>" + esc(ini(n)) + "</u>"; }).join("");
    h = h.replace(/<div class='cx-av'>.*?<\/div>/, ms.length ? "<div class='cx-av'>" + av + "<span>" + esc(ms.length <= 2 ? ms.join(", ") : bn(ms.length) + " জন মেন্টর") + "</span></div>" : "");
    var rt = pc.rating == null ? null : Number(pc.rating), rc = Number(pc.review_count) || 0;
    var stt = mr ? (mr.status === "approved" ? "আপনার রিভিউ প্রকাশিত" : mr.status === "hidden" ? "আপনার রিভিউ প্রকাশ করা হয়নি" : "আপনার রিভিউ অনুমোদনের অপেক্ষায়") : "আপনার মতামত জানান";
    var lk = "<div class='cx-2'><button class='cx-lk' data-a='cxrv' type='button'><i class='cx-ic'>★ " + (rt ? d1(rt) : "—") + "</i><div><b>" + (mr ? "রিভিউ বদলান" : "রিভিউ দিন") + "</b><br><small>" + (rc ? bn(rc) + "টি রিভিউ" : "এখনো কোনো রিভিউ নেই") + " — " + stt + "</small></div><span>›</span></button></div>";
    h = h.replace(/<div class='cx-2'><button class='cx-lk' data-a='cxrv'.*?<\/button><\/div>/, lk);
    var tb = v.tb || "s";
    if (tb === "n" || tb === "r" || tb === "e") {
      var i0 = h.indexOf("<div class='cx-tabs'>");
      if (i0 > -1) h = h.slice(0, h.indexOf("</div>", i0) + 6) + tabBody(tb, cid, D);
    }
    return h;
  }
  function card(inner) { return "<div class='pf-c' style='margin-bottom:0.625rem'>" + inner + "</div>"; }
 /* v16.2: live link buttons - plays inside the page when the link can be embedded, otherwise an "open link" button */
  function liveBtns(u) {
    if (!u) return "";
    var a = esc(u);
    if (cxEmb(u)) return "<div class='lv-w'><button type='button' class='pf-b p' data-lv='" + a + "'>▶ লাইভ ক্লাস দেখুন</button>"
      + "<a class='pf-b' href='" + a + "' target='_blank' rel='noopener noreferrer'>লিংক খুলুন ↗</a><div class='lv-box' hidden></div></div>";
    return "<div class='lv-w'><a class='pf-b p' href='" + a + "' target='_blank' rel='noopener noreferrer'>লিংক খুলুন ↗</a>"
      + "<small>এই লিংক সাইটের ভেতরে চলবে না — নতুন ট্যাবে বা অ্যাপে খুলবে।</small></div>";
  }
  function tabBody(tb, cid, D) {
    var d = X(), o = "";
    if (tb === "n") {
      o = d.announcements.filter(function(a) { return !a.course_id || a.course_id === cid; }).map(function(a) {
        return card((a.pinned ? "<small style='color:#c8182a'>📌 পিন করা</small><br>" : "") + "<b style='font-weight:500;white-space:pre-wrap'>" + esc(a.text) + "</b><br><small style='color:#52525b'>" + esc(ago(a.created_at)) + "</small>");
      }).join("");
      return o || "<div class='pf-c'>" + pfEmpty("কোনো ঘোষণা নেই", "নতুন ঘোষণা দিলে এখানে দেখা যাবে।") + "</div>";
    }
    if (tb === "r") {
      var order = [6, 0, 1, 2, 3, 4, 5], today = new Date().getDay();
      o = d.routine.filter(function(r) { return r.day >= 0 && r.day <= 6 && (!r.course_id || r.course_id === cid); })
        .sort(function(a, b) { return order.indexOf(a.day) - order.indexOf(b.day); }).map(function(r) {
          var u = okUrl(r.live_url);
          return card("<b>" + esc(DN[r.day]) + " · " + esc(S(r.time)) + (r.day === today ? " · <span style='color:#c8182a'>আজ</span>" : "") + "</b><br><small style='color:#52525b'>" + esc(S(r.subject)) + (r.kind ? " — " + esc(S(r.kind)) : "") + (r.teacher ? " · " + esc(S(r.teacher)) : "") + "</small>" +
            liveBtns(u));
        }).join("");
      return o || "<div class='pf-c'>" + pfEmpty("এখনো কোনো রুটিন নেই", "রুটিন যুক্ত হলে এখানে দেখা যাবে।") + "</div>";
    }
    var ex = d.exams.filter(function(x) { return x.kind === "course" && x.course_id === cid; }).map(function(x) {
      var u = okUrl(x.exam_url), meta = [x.questions ? bn(x.questions) + "টি প্রশ্ন" : "", x.mins ? bn(x.mins) + " মিনিট" : "", x.marks ? bn(x.marks) + " নম্বর" : ""].filter(Boolean).join(" · ");
      return card("<b style='font-weight:500'>" + esc(x.title) + "</b>" + (meta ? "<br><small style='color:#52525b'>" + esc(meta) + "</small>" : "") +
        (u ? "<br><a class='pf-b p' href='" + esc(u) + "' target='_blank' rel='noopener noreferrer' style='display:inline-block;margin-top:0.625rem'>পরীক্ষা দিন ›</a>" : "<br><small style='color:#52525b'>পরীক্ষার লিংক শীঘ্রই যুক্ত হবে</small>"));
    }).join("");
    var mq = ""; /* the course's scheduled MCQ exams (same cards as the Exams page) */
    mxNeed(); mxStart();
    if (MX.list == null) mq = card(MX.err ? esc(MX.err) : "পরীক্ষার তালিকা লোড হচ্ছে…");
    else mq = MX.list.filter(function(x) { return x.audience === "course" && x.course_id === cid; }).map(function(x) { return mxCard(x); }).join("");
    var rs = D.results.map(function(r) { return card("<b style='font-weight:500'>" + esc(r[0]) + "</b><br><small style='color:#52525b'>" + bn(r[1]) + "/" + bn(r[2]) + " · " + esc(r[3]) + "</small>"); }).join("");
    return ((mq || ex) ? "<h3 style='margin:0.875rem 0 0.625rem'>কোর্স এক্সাম</h3>" + mq + ex : "") + (rs ? "<h3 style='margin:0.875rem 0 0.625rem'>আপনার রেজাল্ট</h3>" + rs : "") || "<div class='pf-c'>" + pfEmpty("কোনো এক্সাম নেই", "") + "</div>";
  }
  function reviewSheet() {
    var cid = curCid(), co = dc(cid), mr = co.my_review, rating = mr ? +mr.rating : 0;
    if (!cid) return;
    var starsH = function() { return [1, 2, 3, 4, 5].map(function(n) { return "<button type='button' data-r='" + n + "' aria-label='" + n + " star' style='background:none;border:0;padding:0.125rem 0.25rem;font-size:2rem;cursor:pointer;color:" + (n <= rating ? "#d89a10" : "#c9c3c5") + "'>★</button>"; }).join(""); };
    openSheet(mr ? "রিভিউ বদলান" : "রিভিউ দিন", ptx(esc(co.title || "")) +
      "<div id='rv-st' style='display:flex;margin:0.25rem 0 0.75rem'>" + starsH() + "</div><div class='er' id='rv-er' style='margin:-0.5rem 0 0.5rem'>রেটিং বেছে নিন</div>" +
      "<label class='fld'><span>আপনার মতামত (ঐচ্ছিক)</span><textarea id='rv-b' maxlength='500' rows='4' style='width:100%;border-radius:1rem;border:1px solid var(--ln);background:rgba(24,18,20,0.048);color:var(--tx);font:500 1rem var(--ff);padding:0.75rem;outline:0'></textarea></label>" +
      "<p class='tx2' style='font-size:0.8125rem;margin:0 0 0.75rem'>রিভিউ অনুমোদনের পরে সবাই দেখতে পারবে।</p>" +
      "<button class='rb f' id='rv-go' type='button'><i><svg><use href='#ck'/></svg></i><span>জমা দিন</span></button>", function() {
      $("#rv-b").value = mr ? S(mr.body) : "";
      $("#rv-st").onclick = function(e) {
        var b = e.target.closest("[data-r]"); if (!b) return;
        rating = +b.dataset.r; $("#rv-st").innerHTML = starsH(); $("#rv-er").style.display = "none";
      };
      $("#rv-go").onclick = function() {
        if (!rating) { $("#rv-er").style.display = "block"; return; }
        var b = this, h = b.innerHTML, body = $("#rv-b").value.trim().slice(0, 500); spin(b);
        var p = mr ? api("PATCH", "/rest/v1/reviews?course_id=eq." + encodeURIComponent(cid) + "&user_id=eq." + encodeURIComponent(SS.user.id), { rating: rating, body: body || null, status: "pending" })
          : api("POST", "/rest/v1/reviews", { course_id: cid, user_id: SS.user.id, rating: rating, body: body || null });
        p.then(load).then(function() {
          closeAll(); toast("রিভিউ জমা হয়েছে — অনুমোদনের পরে দেখা যাবে");
          if (document.body.classList.contains("pf") && pfPg === "cr") pfRender();
        }).catch(function(e) { b.innerHTML = h; b.disabled = false; toast(e.status === 403 || e.status === 401 ? "রিভিউ দিতে কোর্সে ভর্তি থাকতে হবে" : why(e)); });
      };
    });
  }

  /* ======================= v35 Part 4: the Exams page inside the dashboard =======================
     Tabs: my course exams / free public exams / results. Every card follows the SERVER state from get_mcq_catalog():
     upcoming (countdown) -> open (start) -> finished (result + answer review).
     Countdowns run on a monotonic clock (performance.now) from the server's seconds_to_start, so changing the phone's
     date or time gains nothing; at zero the page asks the server again and only then opens the exam.
     Hand-off to Part 5: window.SMC_EXAM_RUN(examId, ctx) is the exam screen (Part 5 defines it). Part 4 never calls
     start_exam, so no attempt is used up before the exam screen exists. */
  var MX = { list: null, at: 0, tab: "", userTab: false, loading: null, err: "", uid: "", gen: 0, seq: 0, rfAt: 0, timer: 0, wr: null, ov: null, run: null };
  var MX_LT = ["ক", "খ", "গ", "ঘ", "ঙ", "চ"];
  function mxSync() { /* a different student (or a logout) never sees the previous student's list */
    var u = (SS && SS.user && SS.user.id) || "";
    if (MX.uid === u) return;
    mxCloseOv(true); MX.list = null; MX.at = 0; MX.err = ""; MX.tab = ""; MX.userTab = false; MX.loading = null; MX.gen++; MX.uid = u;
  }
  function mxLoad(force) {
    mxSync();
    if (!SS) return Promise.resolve();
    if (MX.loading && !force) return MX.loading;
    var gen = MX.gen, seq = ++MX.seq;
    var p = rpc("get_mcq_catalog").then(function(r) {
      if (gen !== MX.gen || seq !== MX.seq) return; /* a newer request (or another student) replaced this one */
      var t0 = performance.now(); /* taken when the answer arrives: a slow network can only make the countdown longer, never shorter */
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
    if (!SS || MX.loading) return;
    var age = Date.now() - MX.at;
    if (MX.list == null ? age > 8000 : age > 30000) mxLoad();
  }
  function mxPaint() {
    if (!document.body.classList.contains("pf")) return;
    if (pfPg === "ex" || pfPg === "dash" || (pfPg === "cr" && crv && crv.l === 1 && crv.tb === "e")) pfRender();
    mxWrSync();
  }
  function mxFind(id) { return (MX.list || []).filter(function(x) { return x.id === id; })[0]; }
  function pad2(n) { return (n < 10 ? "০" : "") + bn(n); }
  function cdFmt(sec) {
    sec = Math.max(0, sec | 0);
    var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return (d ? bn(d) + " দিন " : "") + pad2(h) + ":" + pad2(m) + ":" + pad2(s);
  }
  function secLeft(t) { return t == null ? 0 : Math.max(0, Math.ceil((t - performance.now()) / 1000)); }
  function fdt(x) { /* "১৬ নভেম্বর, রাত ৮:০০" - Bangla day-part words instead of AM/PM */
    var d = new Date(x); if (isNaN(d)) return "";
    var h = d.getHours(), p = h < 4 ? "রাত" : h < 6 ? "ভোর" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
    return d.toLocaleDateString("bn-BD", { day: "numeric", month: "long" }) + ", " + p + " " + bn(h % 12 || 12) + ":" + pad2(d.getMinutes());
  }
  function num(n) { return Number(n || 0).toLocaleString("bn-BD", { maximumFractionDigits: 2 }); }
  function mxMeta(x) {
    var p = [];
    if (+x.questions) p.push(bn(x.questions) + "টি প্রশ্ন");
    if (+x.duration_min) p.push(bn(x.duration_min) + " মিনিট");
    if (+x.neg_mark) p.push("ভুল উত্তরে −" + num(x.neg_mark));
    var l = [S(x.subject), S(x.topic)].filter(Boolean).join(" · ");
    return p.join(" · ") + (l ? " · " + l : "");
  }
  function mxAud(x) { return x.audience === "course" ? (S(x.course_title) || "কোর্স এক্সাম") : "ফ্রি পাবলিক"; }
  function mxScore(l) {
    return "<div class='mx-sc'><span class='mx-sn'>স্কোর <b>" + num(l.score) + "</b></span><span>সঠিক " + bn(l.correct || 0) + "</span><span>ভুল " + bn(l.wrong || 0) +
      "</span><span>বাদ " + bn(l.skipped || 0) + "</span><span>মোট " + bn(l.total || 0) + "টি</span></div>";
  }
  function mxCard(x, o) {
    o = o || {};
    var id = esc(x.id), st = x.state, l = x.my_last, pre = (+x.pre_minutes || 0) * 60;
    var bd = st === "open" ? ["op", "চলছে"] : st === "upcoming" ? ["up", "আসন্ন"] : ["fn", "শেষ"];
    var h = "<div class='mx-c' data-xid='" + id + "'><div class='mx-top'><h4>" + esc(x.title) + "</h4><span class='mx-st " + bd[0] + "'>" + bd[1] + "</span></div>" +
      "<p class='mx-m'>" + (o.aud ? esc(mxAud(x)) + " · " : "") + esc(mxMeta(x)) + "</p>" +
      "<p class='mx-m'>শুরু: " + esc(fdt(x.starts_at)) + " · শেষ: " + esc(fdt(x.ends_at)) + "</p>";
    if (st === "upcoming") {
      var s = secLeft(x._s), can = s > 0 && s <= pre;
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
    var g = [], ix = {};
    arr.forEach(function(x) {
      var k = x.course_id || "";
      if (!(k in ix)) { ix[k] = g.length; g.push({ t: S(x.course_title) || "কোর্স এক্সাম", a: [] }); }
      g[ix[k]].a.push(x);
    });
    return g;
  }
  function mxTabCourse(L, D) {
    var ex = L.filter(function(x) { return x.audience === "course"; });
    if (!ex.length) return "<div class='pf-c'>" + (D.courses.length ? pfEmpty("এখনো কোনো কোর্স এক্সাম নেই", "আপনার কোর্সের পরীক্ষা নির্ধারিত হলে এখানে দেখা যাবে।") : pfEmpty("কোনো কোর্সে ভর্তি নেই", "কোর্সে ভর্তি হলে সেই কোর্সের পরীক্ষা এখানে দেখা যাবে।", "কোর্স দেখুন", "browse")) + "</div>";
    return mxGroups(ex).map(function(g) { return "<h3 class='mx-gh'>" + esc(g.t) + "</h3>" + g.a.map(function(x) { return mxCard(x); }).join(""); }).join("");
  }
  function mxTabPublic(L) {
    var ex = L.filter(function(x) { return x.audience !== "course"; });
    var h = ex.length ? ex.map(function(x) { return mxCard(x); }).join("") : "<div class='pf-c'>" + pfEmpty("এখনো কোনো ফ্রি পরীক্ষা নেই", "নতুন ফ্রি পরীক্ষা যুক্ত হলে এখানে দেখা যাবে।") + "</div>";
    if (PUB.length) h += "<div class='pf-c'><h3>অন্যান্য এক্সাম (লিংক)</h3>" + PUB.map(function(x) {
      var u = okUrl(x[2]);
      return "<div style='margin:0.625rem 0'><b style='font-weight:500'>" + esc(x[0]) + "</b><small style='display:block;color:#52525b;font-size:0.875rem'>" + esc(x[1]) + "</small>" +
        (u ? "<a class='pf-b p' href='" + esc(u) + "' target='_blank' rel='noopener noreferrer' style='display:inline-block;margin-top:0.5rem'>পরীক্ষায় যান ↗</a>" : "<small style='display:block;color:#52525b;margin-top:0.25rem'>লিংক শীঘ্রই যুক্ত হবে</small>") + "</div>";
    }).join("") + "</div>";
    return h;
  }
  function mxTabResults(L, D) {
    var rs = L.filter(function(x) { return x.my_last; }).sort(function(a, b) { return new Date(b.my_last.submitted_at) - new Date(a.my_last.submitted_at); });
    var h = rs.length ? rs.map(function(x) { return mxCard(x, { aud: true }); }).join("") : "<div class='pf-c'>" + pfEmpty("এখনো কোনো ফলাফল নেই", "পরীক্ষায় অংশ নিলে ফলাফল এখানে দেখা যাবে।") + "</div>";
    if (D.results.length) {
      var avg = Math.round(D.results.reduce(function(s, r) { return s + (r[2] ? r[1] / r[2] : 0) * 100; }, 0) / D.results.length);
      h += "<div class='pf-c'><h3>আগের কোর্স এক্সামের রেজাল্ট</h3>" + D.results.map(function(r) {
        return "<div class='pf-row' style='display:block'><div style='display:flex;justify-content:space-between;gap:0.75rem;margin-bottom:0.5rem'><span>" + esc(r[0]) + "<small>" + esc(r[3]) + "</small></span><b>" + bn(r[1]) + "/" + bn(r[2]) + "</b></div><div class='pf-bar'><i style='width:" + pfPct(r[1], r[2]) + "%'></i></div></div>";
      }).join("") + "<div class='pf-row'><span>গড় নম্বর</span><b>" + bn(avg) + "%</b></div></div>";
    }
    return h;
  }
  window.pgEx = function(D) {
    mxNeed(); mxStart();
    var L = MX.list, h = "<h2 class='ds-h'>Exams</h2><p class='ds-sub'>নির্ধারিত সময়ের MCQ পরীক্ষা এখানেই দিন — শুরুর আগে কাউন্টডাউন দেখা যাবে।</p>";
    if (L == null) {
      return h + (MX.err ? "<div class='pf-c'><div class='pf-em'><b>পরীক্ষার তালিকা লোড করা যায়নি</b>" + esc(MX.err) + "<br><button class='mx-b' type='button' data-xa='reload'>আবার চেষ্টা করুন</button></div></div>"
        : "<div class='pf-c mx-ld'>পরীক্ষার তালিকা লোড হচ্ছে…</div>");
    }
    var nc = L.filter(function(x) { return x.audience === "course"; }).length, np = L.filter(function(x) { return x.audience !== "course"; }).length, nr = L.filter(function(x) { return x.my_last; }).length;
    if (!MX.tab || (!MX.userTab && ((MX.tab === "c" && !nc && np) || (MX.tab === "p" && !np && nc)))) MX.tab = nc ? "c" : "p";
    h += "<div class='mx-tabs' role='tablist'>" + [["c", "আমার কোর্সের এক্সাম", nc], ["p", "ফ্রি পাবলিক এক্সাম", np], ["r", "ফলাফল", nr]].map(function(t) {
      return "<button type='button' role='tab' aria-selected='" + (MX.tab === t[0]) + "' class='" + (MX.tab === t[0] ? "on" : "") + "' data-xa='tab' data-t='" + t[0] + "'>" + t[1] + (t[2] ? "<em>" + bn(t[2]) + "</em>" : "") + "</button>";
    }).join("") + "</div>";
    return h + (MX.tab === "c" ? mxTabCourse(L, D) : MX.tab === "r" ? mxTabResults(L, D) : mxTabPublic(L));
  };
  wrap("pgDash", function(h) { /* the overview card counts the exams that are open or coming up */
    mxNeed();
    var n = (MX.list ? MX.list.filter(function(x) { return x.state !== "finished"; }).length : 0) + PUB.length;
    return h.replace(/(<button class='ds-card' data-a='go' data-p='ex'[^>]*><div class='ds-ci'>.*?<\/div><b>)[^<]*(<\/b><span>)[^<]*(<\/span>)/, "$1" + bn(n) + "$2Exams$3");
  });

 /* clock: one 1-second timer updates the countdown text in place (no re-render) */
  function mxStart() { if (!MX.timer) MX.timer = setInterval(mxTick, 1000); }
  function mxTick() {
    var now = performance.now(), els = document.querySelectorAll("[data-cd],[data-ce],[data-xb]"), due = false;
    if (!els.length && !MX.wr) { clearInterval(MX.timer); MX.timer = 0; return; }
    [].forEach.call(els, function(el) {
      var x = mxFind(el.getAttribute("data-cd") || el.getAttribute("data-ce") || el.getAttribute("data-xb"));
      if (!x) return;
      var s;
      if (el.hasAttribute("data-cd")) { s = secLeft(x._s); el.textContent = cdFmt(s); }
      else if (el.hasAttribute("data-ce")) { s = secLeft(x._e); el.textContent = cdFmt(s); }
      else {
        s = secLeft(x._s);
        var can = s > 0 && s <= (+x.pre_minutes || 0) * 60;
        el.disabled = !can; el.textContent = can ? "ওয়েটিং রুমে ঢুকুন" : "এখনো শুরু হয়নি";
        var hn = el.nextElementSibling; if (hn && hn.hasAttribute("data-xh")) hn.hidden = can;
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
  function mxOv() {
    if (!MX.ov) {
      var o = MX.ov = document.createElement("div");
      o.id = "mx-ov"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true");
      o.addEventListener("click", mxClick);
      document.body.appendChild(o);
    }
    return MX.ov;
  }
  function mxCloseOv(force) { if (MX.run && !force) return; if (MX.run) exStop(); MX.wr = null; if (MX.ov) { MX.ov.remove(); MX.ov = null; } }
  document.addEventListener("keydown", function(e) { if (e.key === "Escape" && MX.ov) mxCloseOv(); });
  function mxShell(t, b) {
    return "<div class='mx-ovh'><button type='button' class='mx-bk' data-xa='close'>← ফিরে যান</button><b>" + esc(t) + "</b></div><div class='mx-ovb'>" + b + "</div>";
  }
  function mxFocus() { setTimeout(function() { var b = MX.ov && MX.ov.querySelector(".mx-bk"); if (b) b.focus({ preventScroll: true }); }, 0); }
  function mxWrHtml(x, mode, msg) {
    var b;
    if (!x) b = "<div class='pf-c'>" + pfEmpty("পরীক্ষাটি পাওয়া যাচ্ছে না", S(msg)) + "</div>";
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
    var w = MX.wr; if (!w || !MX.ov) return;
    w.mode = mode; w.sync = performance.now();
    MX.ov.innerHTML = mxWrHtml(x, mode, msg);
    mxFocus();
  }
  function mxWait(id) {
    var x = mxFind(id); if (!x) return;
    if (x.state === "upcoming" && secLeft(x._s) > (+x.pre_minutes || 0) * 60) return toast("ওয়েটিং রুম শুরুর " + bn(x.pre_minutes) + " মিনিট আগে খুলবে");
    mxOv(); MX.wr = { id: id, mode: "", sync: performance.now(), goAt: 0 };
    mxWrSync(); mxStart();
  }
  function mxRun(id) {
    var x = mxFind(id);
    if (typeof window.SMC_EXAM_RUN === "function") { mxCloseOv(); window.SMC_EXAM_RUN(id, { title: x && x.title }); return; }
    toast("পরীক্ষার স্ক্রিন শীঘ্রই চালু হবে");
  }
  function mxWrSync() { /* the server's latest answer decides what the waiting room shows */
    var w = MX.wr; if (!w || !MX.ov) return;
    var x = mxFind(w.id);
    if (!x) return mxWrShow("stop", x, "পরীক্ষাটি আর তালিকায় নেই।");
    if (x.state === "upcoming") { if (w.mode !== "wait") mxWrShow("wait", x); return; }
    if (x.state === "open" && (x.in_progress || x.can_start)) {
      if (typeof window.SMC_EXAM_RUN === "function") return mxRun(x.id);
      return mxWrShow("open", x);
    }
    mxWrShow("stop", x, x.state === "open" ? "এই পরীক্ষায় আপনার চেষ্টা শেষ।" : "এই পরীক্ষার সময় শেষ হয়ে গেছে।");
  }
  function mxWrTick(now) {
    var w = MX.wr; if (!w || w.mode !== "wait") return;
    var x = mxFind(w.id);
    if (!x || x.state !== "upcoming") return mxWrSync();
    var s = secLeft(x._s), c = $("#mx-wc");
    if (c) c.textContent = cdFmt(s);
    if (s <= 0) { /* zero: show "starting", ask the server; the answer opens the exam (or keeps counting if the server is a moment behind) */
      if (Date.now() - w.goAt < 1500) return;
      w.goAt = Date.now(); w.mode = "start";
      var st = $("#mx-ws"); if (st) st.textContent = "পরীক্ষা শুরু হচ্ছে…";
      mxLoad(true);
    } else if (now - w.sync > 20000) { w.sync = now; mxLoad(); } /* pick up a schedule change made by the admin */
  }

 /* answer review (server decides whether it may be shown yet) */
  function mxReview(attempt) {
    var o = mxOv(); MX.wr = null;
    o.innerHTML = mxShell("উত্তর রিভিউ", "<div class='pf-c mx-ld'>লোড হচ্ছে…</div>"); mxFocus();
    rpc("exam_review", { p_attempt: attempt }).then(function(r) {
      if (MX.ov !== o) return;
      var b;
      if (!r || !r.ok) b = "<div class='pf-c'>" + pfEmpty("উত্তর দেখা যাচ্ছে না", S(r && r.msg) || "একটু পরে আবার চেষ্টা করুন।") + "</div>";
      else if (!r.available) b = "<div class='pf-c'>" + pfEmpty("এখনো উত্তর দেখা যাবে না",
        r.review_mode === "never" ? "এই পরীক্ষার উত্তর দেখানো হয় না।" : r.review_mode === "after_end" ? "পরীক্ষার সময় শেষ হলে (" + fdt(r.ends_at) + ") উত্তর দেখতে পারবেন।" : "সব চেষ্টা শেষ হলে বা পরীক্ষার সময় শেষ হলে উত্তর দেখতে পারবেন।") + "</div>";
      else b = "<h2 class='mx-t'>" + esc(r.title) + "</h2>" + mxScore(r) + (r.items || []).map(mxReviewItem).join("");
      o.innerHTML = mxShell("উত্তর রিভিউ", b); mxFocus();
    }, function(e) {
      if (MX.ov !== o) return;
      o.innerHTML = mxShell("উত্তর রিভিউ", "<div class='pf-c'>" + pfEmpty("লোড করা যায়নি", why(e)) + "</div>"); mxFocus();
    });
  }
  function mxReviewItem(it, i) {
    var g = it.given, c = it.correct, st = g == null ? "mx-skip" : g === c ? "mx-ok" : "mx-bad";
    return "<div class='mx-q " + st + "'><div class='mx-top'><b>প্রশ্ন " + bn(i + 1) + "</b><span class='mx-st " + (st === "mx-ok" ? "op" : st === "mx-bad" ? "bd" : "fn") + "'>" + (st === "mx-ok" ? "সঠিক" : st === "mx-bad" ? "ভুল" : "উত্তর দেননি") + "</span></div>" +
      "<p class='mx-qt'>" + esc(it.q) + "</p>" + (Array.isArray(it.options) ? it.options : []).map(function(t, j) {
        return "<div class='mx-o" + (j === c ? " mx-ok" : j === g ? " mx-bad" : "") + "'><i>" + (MX_LT[j] || bn(j + 1)) + "</i><span>" + esc(S(t)) + "</span>" + (j === c ? "<b>✓ সঠিক</b>" : j === g ? "<b>✕ আপনার উত্তর</b>" : "") + "</div>";
      }).join("") + (it.explanation ? "<p class='mx-ex'><b>ব্যাখ্যা:</b> " + esc(it.explanation) + "</p>" : "") + "</div>";
  }

 /* taps */
  function mxClick(e) {
    var b = e.target.closest && e.target.closest("[data-xa]");
    if (!b || b.disabled) return;
    var a = b.getAttribute("data-xa");
    if (a === "tab") { MX.tab = b.getAttribute("data-t"); MX.userTab = true; pfRender(); }
    else if (a === "reload") { MX.err = ""; MX.list = null; MX.at = Date.now(); pfRender(); mxLoad(); }
    else if (a === "wait") mxWait(b.getAttribute("data-id"));
    else if (a === "start") mxRun(b.getAttribute("data-id"));
    else if (a === "review") mxReview(b.getAttribute("data-at"));
    else if (a === "close") mxCloseOv();
    else if (a.indexOf("ex-") === 0) exClick(a, b);
  }
  $("#pf").addEventListener("click", mxClick, true);
  var _pc = window.pfClose;
  window.pfClose = function() { mxCloseOv(true); return _pc.apply(this, arguments); };
  window.SMC_EXAMS = { load: mxLoad, find: mxFind, review: mxReview, close: mxCloseOv };

  /* ======================= v35 Part 5: the exam screen (full-screen, inside the dashboard) =======================
     start_exam() (resumes a running attempt, so a refresh never burns another) -> one scrolling page of questions. A tap on an
     option LOCKS the answer (the server keeps locked answers permanently too). Autosave = save_exam_progress() with a growing
     version. Timer = server seconds_left on the phone's monotonic clock (and never longer than the wall clock says), so changing
     the phone's time cannot add minutes. Leaving the tab/app is counted silently (log_exam_warning): no popup, no banner; the 3rd
     time the server submits the attempt and the result screen opens. Time up -> submit_exam() automatically. */
  function exHash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function exRand(seed) { return function() { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function exOrder(n, seed) { /* the same shuffle for the same attempt, so a refresh shows the options in the same order */
    var a = [], i, j, k, r = exRand(seed);
    for (i = 0; i < n; i++) a.push(i);
    for (i = n - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); k = a[i]; a[i] = a[j]; a[j] = k; }
    return a;
  }
  function exCopy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }
  function exFmt(s) { s = Math.max(0, s | 0); return s >= 3600 ? cdFmt(s) : pad2(Math.floor(s / 60)) + ":" + pad2(s % 60); }
  function exLeft(R) { return Math.max(0, Math.ceil(Math.min(R.dlMono - performance.now(), R.dlWall - Date.now()) / 1000)); }
  function exStop() { var R = MX.run; if (R) { clearInterval(R.tk); clearTimeout(R.st); clearTimeout(R.rt); } MX.run = null; }
  function exCount(R) { var n = 0; R.qs.forEach(function(q) { if (R.ans[q.id] !== undefined) n++; }); return n; }

  window.SMC_EXAM_RUN = function(id) {
    if (MX.run) return;
    var o = mxOv(); MX.wr = null; o.classList.add("ex-live");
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
    mxOv().innerHTML = mxShell("পরীক্ষা", "<div class='pf-c'>" + pfEmpty("পরীক্ষা শুরু করা যায়নি", msg) + (retry ? "<button class='mx-b' type='button' data-xa='ex-again' data-id='" + esc(id) + "'>আবার চেষ্টা করুন</button>" : "") + "</div>");
  }
  function exBegin(R, r) {
    var shuf = !!r.shuffle_opts, d = r.draft || {};
    R.attempt = r.attempt; R.title = S(r.title); R.neg = +r.neg_mark || 0; R.ans = {}; R.ver = +r.draft_version || 0;
    R.dlMono = performance.now() + (+r.seconds_left || 0) * 1000; R.dlWall = Date.now() + (+r.seconds_left || 0) * 1000;
    R.qs = (r.questions || []).map(function(q) {
      var op = (Array.isArray(q.options) ? q.options : []).map(function(t, i) { return { o: i, t: S(t) }; });
      if (shuf) op = exOrder(op.length, exHash(r.attempt + ":" + q.id)).map(function(i) { return op[i]; });
      var g = d[q.id]; if (g != null && /^\d{1,2}$/.test(String(g)) && +g < op.length) R.ans[q.id] = +g;
      return { id: q.id, q: S(q.q), opts: op };
    });
    var n = R.qs.length, notes = "<p class='ex-nt'>অপশনে একবার ট্যাপ করলেই উত্তর লক হয়ে যাবে — পরে বদলানো যাবে না।" + (R.neg ? " ভুল উত্তরে −" + num(R.neg) + " নম্বর কাটা যাবে।" : "") + "</p>";
    if (r.late_join) notes += "<p class='ex-nt'>আপনি দেরিতে শুরু করেছেন, তাই পরীক্ষা " + esc(fdt(r.deadline)) + " এর মধ্যেই শেষ হবে।</p>";
    if (r.resumed && exCount(R)) notes += "<p class='ex-nt'>আগের " + bn(exCount(R)) + "টি উত্তর ফিরে এসেছে।</p>";
    mxOv().innerHTML = "<div class='ex-bar'><div class='ex-row'><b class='ex-tm' id='ex-tm'>" + exFmt(exLeft(R)) + "</b><span class='ex-ct' id='ex-ct'></span><button class='mx-b ex-sb' type='button' data-xa='ex-submit'>জমা দিন</button></div>" +
      "<div class='ex-pg'><i id='ex-pg'></i></div><small class='ex-sv' id='ex-sv' aria-live='polite'></small></div>" +
      "<div class='mx-ovb'><h2 class='mx-t'>" + esc(R.title) + "</h2>" + notes + R.qs.map(function(q, i) {
        return "<div class='ex-q' id='exq" + i + "'><div class='ex-qh'><span>প্রশ্ন " + bn(i + 1) + " / " + bn(n) + "</span><span class='ex-lk' hidden>✓ লক</span></div><p class='mx-qt'>" + esc(q.q) + "</p>" +
          q.opts.map(function(p, j) { return "<button type='button' class='ex-op' data-xa='ex-ans' data-q='" + i + "' data-o='" + j + "'><i>" + (MX_LT[j] || bn(j + 1)) + "</i><span>" + esc(p.t) + "</span></button>"; }).join("") + "</div>";
      }).join("") + "<button class='mx-b' type='button' data-xa='ex-submit'>জমা দিন</button></div><div id='ex-md'></div>";
    R.qs.forEach(function(q, i) { if (R.ans[q.id] !== undefined) exMark(R, i); });
    exCountUi(R); exStatus("");
    R.tk = setInterval(exTick, 500); exTick();
    mxFocus();
  }
  function exMark(R, i) {
    var q = R.qs[i], c = $("#exq" + i); if (!c) return;
    [].forEach.call(c.querySelectorAll(".ex-op"), function(b, j) { b.classList.add(q.opts[j].o === R.ans[q.id] ? "on" : "dim"); });
    c.classList.add("done"); c.querySelector(".ex-lk").hidden = false;
  }
  function exCountUi(R) {
    var n = exCount(R), c = $("#ex-ct"), p = $("#ex-pg");
    if (c) c.textContent = bn(n) + "/" + bn(R.qs.length) + " উত্তর";
    if (p) p.style.width = (R.qs.length ? n / R.qs.length * 100 : 0) + "%";
  }
  function exStatus(k) {
    var s = $("#ex-sv"); if (!s) return;
    s.textContent = k === "ok" ? "সেভ হয়েছে ✓" : k === "busy" ? "সেভ হচ্ছে…" : k === "err" ? "ইন্টারনেট নেই — আবার চেষ্টা করছি" : "";
    s.className = "ex-sv" + (k === "err" ? " bad" : "");
  }
  function exAnswer(i, j) {
    var R = MX.run; if (!R || R.done || R.submitting || !R.qs) return;
    var q = R.qs[i]; if (!q || !q.opts[j] || R.ans[q.id] !== undefined) return; /* locked: a second tap does nothing */
    R.ans[q.id] = q.opts[j].o; R.dirty = true;
    exMark(R, i); exCountUi(R);
    clearTimeout(R.st); R.st = setTimeout(function() { exSave(R); }, 700);
  }
  function exSave(R) {
    if (MX.run !== R || R.done || R.saving || !R.dirty) return;
    R.saving = true; R.dirty = false; R.tried = Date.now(); exStatus("busy");
    var v = ++R.ver;
    rpc("save_exam_progress", { p_attempt: R.attempt, p_answers: exCopy(R.ans), p_version: v }).then(function(r) {
      R.saving = false; if (MX.run !== R) return;
      if (r && r.ok) { exStatus("ok"); if (R.dirty) exSave(R); return; }
      if (r && r.code === "stale_draft") { R.ver = Math.max(R.ver, +r.draft_version || 0); R.dirty = true; return exSave(R); }
      if (r && r.code === "blocked") { exStop(); mxOv().classList.remove("ex-live"); mxOv().innerHTML = mxShell(R.title, "<div class='pf-c'>" + pfEmpty("অ্যাকাউন্ট ব্লক করা আছে", "সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।") + "</div>"); return; }
      if (r && (r.code === "closed" || r.code === "ended")) return exSubmit(true); /* time is over, or it was already closed: the server has the final say */
      R.dirty = true; exStatus("err");
    }, function() { R.saving = false; if (MX.run !== R) return; R.dirty = true; exStatus("err"); });
  }
  function exTick() {
    var R = MX.run; if (!R || R.done || !R.qs) return;
    var left = exLeft(R), tm = $("#ex-tm");
    if (tm) { tm.textContent = exFmt(left); tm.classList.toggle("low", left <= 60); }
    if (R.dirty && !R.saving && Date.now() - R.tried > 4000) exSave(R);
    if (R.warnQ && !R.warnBusy) exWarnFlush(R);
    if (left <= 0 && !R.submitting) exSubmit(true);
  }

 /* leaving the tab/app: counted silently on the server (3rd time = submitted) */
  document.addEventListener("visibilitychange", function() {
    var R = MX.run; if (!R || R.done || !R.attempt || !document.hidden) return;
    R.warnQ++; exWarnFlush(R);
  });
  function exWarnFlush(R) {
    if (MX.run !== R || R.done || R.warnBusy || !R.warnQ) return;
    R.warnBusy = true;
    rpc("log_exam_warning", { p_attempt: R.attempt, p_answers: exCopy(R.ans), p_version: ++R.ver }).then(function(r) {
      R.warnBusy = false; if (MX.run !== R) return;
      if (r && r.ok) { R.warnQ--; if (r.draft_version != null) R.ver = Math.max(R.ver, +r.draft_version || 0); if (r.auto_submitted) exLoadResult(R); }
      else if (r && r.code === "blocked") { R.warnQ = 0; exStop(); mxOv().classList.remove("ex-live"); mxOv().innerHTML = mxShell(R.title, "<div class='pf-c'>" + pfEmpty("অ্যাকাউন্ট ব্লক করা আছে", "সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।") + "</div>"); }
      else { R.warnQ = 0; exLoadResult(R); } /* the attempt is already closed or ended */
    }, function() { R.warnBusy = false; }); /* offline: stays queued, retried by the timer */
  }

 /* submit */
  function exModal(h) { var m = $("#ex-md"); if (m) m.innerHTML = h ? "<div class='ex-ov'><div class='ex-box'>" + h + "</div></div>" : ""; }
  function exAsk(R) {
    var left = R.qs.length - exCount(R);
    exModal("<h3>জমা দিতে চান?</h3><p>" + (left ? bn(left) + "টি প্রশ্নের উত্তর এখনো বাকি আছে।" : "সব প্রশ্নের উত্তর দেওয়া হয়েছে।") + " জমা দিলে আর বদলানো যাবে না।</p><button class='mx-b' type='button' data-xa='ex-yes'>হ্যাঁ, জমা দিন</button><button class='mx-b o' type='button' data-xa='ex-no'>না, ফিরে যাই</button>");
  }
  function exSubmit(auto) {
    var R = MX.run; if (!R || R.done || R.submitting || !R.attempt) return;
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
      var x = mxFind(R.id);
      if (x && x.my_last) exResult(x.my_last, true);
      else { var t = R.title; exStop(); mxOv().classList.remove("ex-live"); mxOv().innerHTML = mxShell(t, "<div class='pf-c'>" + pfEmpty("পরীক্ষা শেষ হয়েছে", "আপনার ফলাফল “ফলাফল” ট্যাবে দেখতে পারবেন।") + "</div>"); }
    });
  }
  function exResult(r, quiet) {
    var R = MX.run; if (!R) return;
    var title = R.title, at = R.attempt, auto = R.auto && !quiet, total = +r.total || 0, p = total ? Math.round(Math.max(0, +r.score || 0) / total * 100) : 0;
    exStop(); mxLoad(true);
    var tier = p >= 80 ? ["#10b981", "অসাধারণ!", "চমৎকার ফলাফল, এভাবেই চালিয়ে যান।"] : p >= 50 ? ["#f59e0b", "ভালো হয়েছে", "আরেকটু অনুশীলনে আরও ভালো করবেন।"] : ["#f43f5e", "আরও চেষ্টা করুন", "উত্তরগুলো দেখে নিন, পরেরবার ভালো হবে।"];
    var o = mxOv(); o.classList.remove("ex-live");
    o.innerHTML = mxShell(title, "<div class='ex-rs'><div class='ex-ring' style='--p:" + p + ";--c:" + tier[0] + "'><span>" + bn(p) + "%</span></div><h2 class='mx-t'>" + tier[1] + "</h2><p class='mx-m'>" + tier[2] + "</p>" +
      (auto ? "<p class='mx-m'>সময় শেষ হওয়ায় উত্তর নিজে থেকেই জমা হয়েছে।</p>" : "") + mxScore(r) +
      (at ? "<button class='mx-b' type='button' data-xa='review' data-at='" + esc(at) + "'>উত্তর ও ব্যাখ্যা দেখুন</button>" : "") +
      "<button class='mx-b o' type='button' data-xa='close'>তালিকায় ফিরুন</button></div>");
    o.scrollTop = 0;
  }
  function exClick(a, b) {
    var R = MX.run;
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

/* v17/v18: Google-only sign-in + mandatory onboarding */
  window.SMC_LOCK = 0;
  /* the sheet UI (Google button only + onboarding form) is enforced by the #smc-google-only
     script above in every mode; this module adds the server side of it. */

 /* 2) onboarding lock: while it is on, the sheet cannot be closed and no app page can open */
  var _auHide = window.auHide, _auLeave = window.auLeave;
  window.auHide = function() { if (window.SMC_LOCK) return; return _auHide.apply(this, arguments); };
  window.auLeave = function() { if (window.SMC_LOCK) return; return _auLeave.apply(this, arguments); };
  ["pfOpen", "pfGo", "pfRoute"].forEach(function(n) {
    var o = window[n]; if (typeof o !== "function") return;
    window[n] = function() { if (window.SMC_LOCK) return; return o.apply(this, arguments); };
  });
  window.acctMiss = function() { return !(acct && acct.onb && acct.name && acct.phone && acct.div && acct.dist && acct.cls); };
  var stl = document.createElement("style"); stl.textContent = "body.au-lock #au-bk{display:none!important}"; document.head.appendChild(stl);
  var cpf = $("#au-cp");
  if (cpf && !$("#au-so")) {
    var sow = document.createElement("p"); sow.className = "au-sw";
    var sob = document.createElement("button"); sob.type = "button"; sob.className = "au-l"; sob.id = "au-so";
    sob.textContent = "অন্য Google অ্যাকাউন্টে সাইন ইন করুন";
    sob.onclick = function() { sessClear(); window.SMC_LOCK = 0; setTimeout(function() { location.href = location.pathname; }, 500); };
    sow.appendChild(sob); cpf.appendChild(sow);
  }
  if (cpf && !cpf.tc) { /* the terms checkbox the old sign-up form had, now part of onboarding */
    var tcw = document.createElement("div"); tcw.className = "au-f"; tcw.style.marginBottom = "1.125rem";
    tcw.innerHTML = '<label class="au-chk"><input type="checkbox" name="tc"><i><svg><use href="#au-chk"/></svg></i><span></span></label><small class="au-er"></small>';
    tcw.querySelector("span").textContent = "আমি শর্তাবলি ও প্রাইভেসি পলিসি মেনে নিচ্ছি";
    tcw.querySelector("small").textContent = "চালিয়ে যেতে সম্মতি দিন";
    cpf.insertBefore(tcw, cpf.querySelector(".rb"));
  }
  window.addEventListener("pageshow", function() {
    var g = $("#au-gb"), gt = $("#au-gt");
    if (g) { g.disabled = false; g.classList.remove("is-load"); g.removeAttribute("aria-busy"); }
    if (gt && gt.dataset.t) gt.textContent = gt.dataset.t;
  });
 /* polish: a field's red state clears as soon as the student edits it (it used to stay until the next submit) */
  if (cpf) {
    var clr = function(e) { var x = e.target.closest && e.target.closest(".au-f"); if (x) x.classList.remove("err"); };
    cpf.addEventListener("input", clr); cpf.addEventListener("change", clr);
  } /* back from Google via the browser's back button */
  function onbGate() { /* true = the student still has to finish onboarding (and now sees the form) */
    if (!acct || !acctMiss()) return false;
    window.SMC_LOCK = 1; document.body.classList.add("au-lock");
    document.body.classList.remove("pf"); var pf = $("#pf"); if (pf) pf.hidden = true;
    try { closeAll(); } catch (e) {}
    auShow("cp"); auCp();
    if (cpf && cpf.em) cpf.em.readOnly = true; /* the e-mail is the verified Google e-mail */
    return true;
  }

 /* 3) coming back from Google: Supabase puts the session in the URL fragment (errors may be in ?query) */
  (function() {
    var raw = location.hash.slice(1), q = location.search.slice(1), p = {};
    if (!/(^|&)(access_token|error|error_description)=/.test(raw) && !/(^|&)error(_description)?=/.test(q)) return;
    (raw + "&" + q).split("&").forEach(function(kv) {
      var k = kv.indexOf("="); if (k < 1) return;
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
      acct = mk(d.profile, SS.user); uname = acct.name; pfP = null; user = acct.phone || acct.email || acct.uid; setLb("প্রোফাইল");
      if (onbGate()) return;
      if (window.SMC_OAUTH) { window.SMC_OAUTH = 0; try { closeAll(); } catch (e) {} pfOpen("dash"); return; }
      if (HM[location.hash.slice(1)]) { try { closeAll(); } catch (e) {} pfRoute(); return; }
      /* v18.1 (session-restore fix): init-time pfRoute() runs before this async restore finishes —
         on a reload with a dashboard hash it saw user==null, opened the login sheet and stored a
         UI-03 continuation. The session is valid again now, so a signed-in student must NOT be left
         staring at the Google button: replay the continuation (same path as the #au-okb button),
         or just close the sheet when there is none (e.g. a plain #login URL). */
      if (document.body.classList.contains("au") && !window.SMC_LOCK) {
        /* v35 Part 6: read the continuation BEFORE auLeave(), which clears it (it used to be lost, so a
           reload on #exams landed on the home page instead of the Exams page). */
        var rf = pend && Date.now() - pend.at < 6e4 ? pend.f : null;
        auLeave();
        pend = null;
        if (rf) setTimeout(rf, 120);
      }
    }).catch(function() { if (!SS) setLb("লগইন"); });
  }
})();

/* v17.2: the footer policy links open the real policy sheets - text is managed in Admin → Website Content */
(function() {
  var map = [["privacy policy", "privacy"], ["terms", "terms"], ["refund", "refund"]];
  document.querySelectorAll("footer .lg2 a").forEach(function(a) {
    var t = (a.textContent || "").toLowerCase(), k = "";
    map.forEach(function(m) { if (t.indexOf(m[0]) > -1) k = m[1]; });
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
    var pass = pass2;
    pass2();
    var t;
    new MutationObserver(function() {
      clearTimeout(t);
      t = setTimeout(pass2, 300);
    }).observe(document.body, { childList: true, subtree: true });
  } catch (e) {
  }
})();
/* hover latency: reveal stagger left a permanent transition-delay (up to 360ms) on every card */
try {
  var clr = function(e) {
    var t = e.target;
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
