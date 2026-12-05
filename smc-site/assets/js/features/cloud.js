// Public site Supabase loader & Google-only auth UI (ES Module)
import { escapeHtml, safeUrl } from '../utils/dom.js?v=40';
/* ===== Step 2 · Public site data (Supabase) =====
   One request (RPC get_public_site) fills the public pages: hero, courses, books,
   teachers, routine, FAQ, About, contact. Last good copy is cached in this browser,
   so repeat visits are instant and the site still works if Supabase is unreachable.
   There is no built-in sample site: what the server returns is what is shown. */
(function() {
  "use strict";
  const { SMC_BATCHES, smcRenderBatches, BOOKS, BKCATS, PUB, PF_RT, qa, items, rtBuild, bkRender, AU_T, esc, bn } = window;

  let CFG = window.SMC_CONFIG || {};

  let CACHE = "smc.pub.v1";
  let DAY = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি"];
  let CT = {};

 /* helpers (every DB string is escaped or validated before it reaches the page) */
  function S(x) { return x == null ? "" : String(x); }
  function A(x) { return Array.isArray(x) ? x : []; }
  function E(x) { return esc(S(x)); }
  function Q(sel, root) { return (root || document).querySelector(sel); }
  function QA(sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); }
  function T(s) { return S(s).replace(/\{(phone|hours|email|address)\}/g, function(_, k) { return CT[k] || ""; }); }
  function url(u) { u = S(u).trim(); return /^(https?:\/\/|tel:|mailto:)/i.test(u) ? u : ""; }
  function css(c) { c = S(c); return /^[#\w\s%.,()\-]+$/.test(c) && !/url|expression|import/i.test(c) ? c : ""; }
  function icon(n) { n = S(n); return /^[\w-]+$/.test(n) && document.getElementById(n) ? n : "mi-star"; }
  function slug(id) { return /^[a-z0-9-]+$/i.test(S(id)); }
  function dec1(n) { return Number(n).toLocaleString("bn-BD", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function P(n) { return "৳" + bn(n); }
  function first(name) { let a = Array.from(S(name).trim()); return (a[0] || "S").toUpperCase(); }
  function setText(el, v) { if (el && v != null && v !== "") el.textContent = v; }
  function setHtml(sel, html) { let el = Q(sel); if (el) el.innerHTML = html; return el; }
  function safe(name, fn) { try { fn(); } catch (e) { if (window.console) console.warn("[smc] " + name + ":", e); } }

 /* batches */
  function batches(D) {
    let n = A(D.batches).map(function(b) { return S(b.name); }).filter(Boolean);
    if (!n.length) return;
    SMC_BATCHES.splice.apply(SMC_BATCHES, [0, SMC_BATCHES.length].concat(n));
    window.smcRenderBatches(); /* v19: home chips + drawer submenu + every class dropdown, one source */
  }

 /* teachers */
  function teachers(D) {
    if (!Array.isArray(D.teachers)) return;
    let t = D.teachers, sec = Q("#teachers");
    if (sec) sec.hidden = !t.length;
    [].forEach.call(document.querySelectorAll('header.hd a[href="#teachers"], footer a[href="#teachers"]'), function(a) {
      a.hidden = !t.length;
    });
 /* PF-A2: render the teacher's uploaded photo (avatar_url) when set; fall back to the letter circle */
    function tav(x) {
      let u = S(x.avatar).trim();
      return /^https:\/\/\S+$/i.test(u)
        ? '<img src="' + E(u) + '" alt="' + E(x.name) + '" loading="lazy" referrerpolicy="no-referrer">'
        : E(first(x.name));
    }
    setHtml("#ht2", t.map(function(x) {
      return "<div><i>" + tav(x) + "</i><b>" + E(x.name) + "</b><span>" + E(x.role) + "</span></div>";
    }).join(""));
    setHtml("#about .ab-tc", t.map(function(x) {
      return "<div><i>" + tav(x) + "</i><b>" + E(x.name) + "</b><em>" + E(x.role) + "</em><p>" + E(x.bio) + "</p></div>";
    }).join(""));
    if (window.info && info.teachers) info.teachers[1] = rows(t.map(function(x) { return [E(x.name), E(x.role)]; }));
  }

 /* books */
  function books(D) {
  window.SMC_PAY = (D.settings && D.settings.payment) || {};
 /* v17.2: chat texts + the three policy pages are admin-managed now */
  try {
    let _st = (D.settings || {}), _e2 = function (s2) { return String(s2).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
    if (window.SMC_CHAT) { if (_st.chat_welcome) SMC_CHAT.welcome = String(_st.chat_welcome); if (_st.chat_fallback) SMC_CHAT.fallback = String(_st.chat_fallback); }
    ["privacy", "terms", "refund"].forEach(function (k2) {
      let v2 = _st[k2];
      if (v2 && window.SMC_INFO) SMC_INFO[k2] = String(v2).split(/\n+/).filter(Boolean).map(function (p2) { return "<p class='tx2'>" + _e2(p2) + "</p>"; }).join("");
    });
  } catch (e2b) {}
    if (!Array.isArray(D.books)) return;
    let list = D.books.filter(function(b) { return slug(b.id); }).map(function(b) {
      return {
        id: S(b.id), t: S(b.title), s: S(b.subtitle), au: S(b.author), cat: S(b.cat), st: b.status === "pub" ? "pub" : "soon",
        p: Number(b.price) || 0, o: Number(b.old_price) || Number(b.price) || 0, pg: Number(b.pages) || 0,
        rt: Number(b.rating) || 0, rv: Number(b.reviews) || 0, tag: E(b.tag),
        cv: /^https?:\/\//i.test(S(b.cover)) ? S(b.cover) : "", /* B-01: real cover image from the books table */
        gal: A(b.gallery).map(S).filter(function(u) { return /^https?:\/\//i.test(u); }).slice(0, 4), /* step43: extra pictures */
        a: /^#[0-9a-f]{3,8}$/i.test(S(b.color_a)) ? b.color_a : "#ea3a49", b: /^#[0-9a-f]{3,8}$/i.test(S(b.color_b)) ? b.color_b : "#6e1a2a",
        sym: E(b.symbol || "∑"), d: S(b.description), f: A(b.features).map(S)
      };
    });
    BOOKS.splice.apply(BOOKS, [0, BOOKS.length].concat(list));
    let cats = SMC_BATCHES.slice(); /* v20: class list = the batches table, then any other book category */
    list.forEach(function(b) { if (b.cat && cats.indexOf(b.cat) < 0) cats.push(b.cat); });
    BKCATS.splice.apply(BKCATS, [0, BKCATS.length, "সব"].concat(cats.map(E)));
    setHtml("#hbk", list.filter(function(b) { return b.st === "pub"; }).slice(0, 4).map(bkCard).join(""));
    if (document.body.classList.contains("bkp")) bkRender();
    if (/^#book-/.test(location.hash)) window.dispatchEvent(new Event("hashchange"));
    if (window.info && info.books) info.books[1] = rows(list.slice(0, 4).map(function(b) { return [E(b.t), b.st === "pub" ? P(b.p) : "আসন্ন"]; }));
  }

 /* routine + marathons */
  let todayRow = null;
  function routine(D) {
    if (!Array.isArray(D.routine)) return;
    let order = [6, 0, 1, 2, 3, 4, 5];
    let rs = D.routine.filter(function(r) { return r.day >= 0 && r.day <= 6; }).sort(function(a, b) { return order.indexOf(a.day) - order.indexOf(b.day); });
    PF_RT.splice.apply(PF_RT, [0, PF_RT.length].concat(rs.map(function(r) { return [r.day, DAY[r.day], E(r.time), E(r.subject), E(r.kind)]; })));
    todayRow = rs.filter(function(r) { return r.day === (new Date()).getDay() && r.kind !== "বিরতি"; })[0] || null;
    setText(Q("#htx"), todayRow ? S(todayRow.time) + " — " + S(todayRow.subject) : "আজ লাইভ ক্লাস নেই।");
    if (window.info && info.routine) info.routine[1] = rows(PF_RT.map(function(r) { return [r[1], r[2] + " — " + r[3]]; }));
    if (document.body.classList.contains("rtn")) rtBuild();
  }
  function marathons(D) {
    if (!Array.isArray(D.marathons)) return;
    setHtml("#routine .rt-mr", D.marathons.map(function(m) {
      return '<div class="ab-c"><h3>' + E(m.title) + "</h3><p>" + E(m.descr) + (m.when ? " · " + E(m.when) : "") + "</p></div>";
    }).join(""));
    if (window.info && info.marathon) info.marathon[1] = rows(D.marathons.map(function(m) { return [E(m.title), E(m.descr)]; }));
  }

 /* home + about */
  function whyHtml(a) {
    return A(a).map(function(w) {
      return '<div><i><svg><use href="#' + icon(w.icon) + '"/></svg></i><p><b>' + E(w.title) + "</b>" + E(w.text) + "</p></div>";
    }).join("");
  }
  function stepsHtml(a) {
    return A(a).map(function(x, i) { return "<li><em>" + bn(i + 1) + "</em><p><b>" + E(x.title) + "</b>" + E(x.text) + "</p></li>"; }).join("");
  }
  function faqHtml(a) {
    return A(a).map(function(q) { return "<details><summary>" + E(q[0]) + "</summary><p>" + E(T(q[1])) + "</p></details>"; }).join("");
  }
  function home(D) {
    let s = D.settings || {};
 /* hero + popular courses + the courses for the detail page: one call, from data.settings.home and data.courses */
    if (window.renderHome) renderHome(s.home, D.courses, { faqGeneral: s.faq_general });
    if (Array.isArray(s.why)) setHtml("#hw", whyHtml(s.why));
    if (Array.isArray(s.steps)) setHtml("#hs", stepsHtml(s.steps));
    if (Array.isArray(s.home_faq)) setHtml("#hq", faqHtml(s.home_faq));
  }
  function about(D) {
    let s = D.settings || {}, X = s.about, ab = Q("#about");
    if (!ab) return;
    if (X) {
      setText(Q(".ab-hero h1", ab), X.heroTitle); setText(Q(".ab-hero p", ab), X.heroSub);
      if (A(X.story).length) setHtml("#about .ab-tx", X.story.map(function(p) { return "<p>" + E(p) + "</p>"; }).join("\n"));
      if (X.quote) { setText(Q(".ab-q p", ab), "“" + S(X.quote.text) + "”"); setText(Q(".ab-q cite", ab), "— " + S(X.quote.cite)); }
      else { let abq = Q(".ab-q", ab); if (abq) abq.style.display = "none"; } /* v19: no quote set in admin → the sample quote must not show */
      let mv = QA(".ab-mv .ab-c", ab);
      [X.mission, X.vision].forEach(function(m, i) { if (m && mv[i]) { setText(Q("h3", mv[i]), m.title); setText(Q("p", mv[i]), m.text); } });
      if (A(X.offers).length) setHtml("#about .h-why", whyHtml(X.offers));
      if (A(X.how).length) setHtml("#about ol.h-st", stepsHtml(X.how));
    }
    let st = A((s.home || {}).stats).filter(function(x) { return x && S(x.v) !== "" && S(x.l) !== ""; }), tn = A(D.teachers).length;
    setHtml("#about .ab-stats", st.map(function(x) { return "<div><b>" + E(x.v) + "</b><span>" + E(x.l) + "</span></div>"; }).join("") +
      (tn ? "<div><b>" + bn(tn) + " জন</b><span>অভিজ্ঞ শিক্ষক</span></div>" : ""));
    if (Array.isArray(D.testimonials)) setHtml("#about .ab-rv", D.testimonials.map(function(t) {
      return "<figure><p>“" + E(t.quote) + "”</p><figcaption><b>" + E(t.name) + "</b><span>" + E(t.badge) + "</span></figcaption></figure>";
    }).join(""));
  }

 /* contact, chat answers, search */
  function contact(D) {
    let C = (D.settings || {}).contact;
    window.renderContact(C || {}, (D.settings || {}).payment);   /* v23: also when nothing is set, so the floating button / footer headings hide themselves */ /* footer, About rows, social, app and chat links: one renderer */
  }
  function chat(D) {
    Object.keys(qa).forEach(function(k) { delete qa[k]; }); /* the server list replaces whatever was there */
    A((D.settings || {}).chat_qa).forEach(function(p) { if (p && p[0]) qa[S(p[0])] = T(p[1]); });
    if (window.qrBuild) window.qrBuild();
  }
  function search(D) {
    let api = window.SMC_COURSES, it = [];
    if (!api || !window.items) return;
    api.OR.forEach(function(id) {
      let c = api.CD[id];
      it.push([c.title, P(c.price), /^HSC/.test(c.chips[0] || "") ? "mi-cap" : "mi-sigma", "c"]);
      (c.bn || []).forEach(function(b) { it.push([b[1], "Bundle", "mi-calc", "b"]); });
    });
    BOOKS.filter(function(b) { return b.st === "pub"; }).forEach(function(b) { it.push([E(b.t), P(b.p), "mi-book", "bk:" + b.id]); });
    it.push(["ক্লাস রুটিন", "পেজ", "mi-cal", "routine"], ["বইসমূহ", "পেজ", "mi-books", "books"], ["আমাদের শিক্ষকরা", "পেজ", "mi-board", "teachers"]);
    items.splice.apply(items, [0, items.length].concat(it));
  }

 /* run */
  function run(text) {
    let D = JSON.parse(text);
    if (!D || typeof D !== "object" || !D.settings) throw new Error("unexpected response");
    let C = (D.settings || {}).contact || {};
    CT = { phone: S(C.phone), hours: S(C.hours), email: S(C.email), address: S(C.address) };
    safe("batches", function() { batches(D); });
    safe("teachers", function() { teachers(D); });
    safe("books", function() { books(D); });
    safe("routine", function() { routine(D); });
    safe("marathons", function() { marathons(D); });
    safe("home", function() { home(D); });
    safe("about", function() { about(D); });
    safe("contact", function() { contact(D); });
    safe("chat", function() { chat(D); });
    safe("search", function() { search(D); });
    window.SMC_PUBLIC = D;
    document.dispatchEvent(new CustomEvent("smc:public", { detail: D }));
  }
  function fetchSite(done) {
    let ac = "AbortController" in window ? new AbortController() : null, to = setTimeout(function() { if (ac) ac.abort(); }, 9000);
    let h = { apikey: CFG.anonKey, "Content-Type": "application/json" };
    if (/^eyJ/.test(CFG.anonKey)) h.Authorization = "Bearer " + CFG.anonKey;
    fetch(String(CFG.url).replace(/\/+$/, "") + "/rest/v1/rpc/get_public_site", { method: "POST", headers: h, body: "{}", cache: "no-store", signal: ac ? ac.signal : undefined })
      .then(function(r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(function(t) { clearTimeout(to); done(null, t); })
      .catch(function(e) { clearTimeout(to); done(e); });
  }

  let shown = "";
  try {
    let c = JSON.parse(localStorage.getItem(CACHE) || "null");
    if (c && typeof c.raw === "string") { run(c.raw); shown = c.raw; }
  } catch (e) { shown = ""; }
  function loadPublicSite() {
  fetchSite(function(err, text) {
    if (err) {
      if (window.console) console.warn("[smc] could not load site data" + (shown ? ", showing the saved copy" : "") + ":", err);
      if (!shown && window.SMC_COURSES) SMC_COURSES.fail();
      return;
    }
    if (text === shown) return;
    try { run(text); shown = text; } catch (e) { if (window.console) console.warn("[smc] bad site data:", e); return; }
    try { localStorage.setItem(CACHE, JSON.stringify({ raw: text, at: Date.now() })); } catch (e) {}
  });
  }
  window.SMC_RETRY_SITE = loadPublicSite;
  document.addEventListener("click", (e) => { const b = e.target?.closest?.('[data-smc-retry="site"]'); if (b) { b.disabled = true; b.textContent = "লোড হচ্ছে…"; loadPublicSite(); } });
  loadPublicSite();
})();

/* ===== v18: Google-only auth UI =====
   The password login / registration / forgot-password forms, the login tabs and the fake
   demo-account box are removed from the sheet wherever this page runs, so no password-style
   login UI can appear anywhere. Only the Google button + the onboarding form remain.
   (The Supabase module below re-applies the same overrides plus its OAuth redirect when
   SMC_CONFIG is filled in.) */
(function() {
  "use strict";
  let $ = function(s) { return document.querySelector(s); };
  ["#au-tabs", "#au-or", "#au-in", "#au-up", "#au-fg"].forEach(function(q) {
    let n = $(q); if (n && n.parentNode) n.parentNode.removeChild(n);
  });
  if (window.AU_T) {
    AU_T["in"] = ["স্বাগতম", "কোর্স, পরীক্ষা ও অর্ডার দেখতে আপনার Google অ্যাকাউন্ট দিয়ে প্রবেশ করুন।"];
    AU_T.cp = ["প্রোফাইল সম্পূর্ণ করুন", "অ্যাপ ব্যবহারের আগে নিচের সব তথ্য দেওয়া আবশ্যক"];
  }
  window.auH = { login: "in", register: "in", forgot: "in" };
  window.auSet = function(m) {
    m = m === "cp" ? "cp" : "in"; window.auMode = m;
    let cp = $("#au-cp"), gb = $("#au-gb"), t = $("#au-t"), s = $("#au-s"), main = $("#au-main"), ok = $("#au-ok");
    if (cp) cp.hidden = m !== "cp";
    if (gb) gb.hidden = m === "cp";
    if (t && window.AU_T) t.textContent = AU_T[m][0];
    if (s && window.AU_T) s.textContent = AU_T[m][1];
    if (main) main.hidden = false;
    if (ok) ok.hidden = true;
    let au = $("#au"), fn = $("#au-fn"); /* polish: the footnote belongs to the Google step only; data-m lets CSS shrink the header on the profile step */
    if (au) au.dataset.m = m;
    if (fn) fn.hidden = m === "cp";
    document.querySelectorAll("#au .au-f.err").forEach(function(f) { f.classList.remove("err"); });
  };
  window.auSw = function(m) { window.auFxEnd(); window.auSet(m); };
  let _auGo = window.auGo;
  window.auGo = function() { return _auGo("in"); }; /* old "register" / "forgot" links land on login */
  if (document.body.classList.contains("au")) window.auSet(window.auMode); /* polish: /#login opened before this block ran kept the old title and sentence */
})();
