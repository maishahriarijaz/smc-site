/* ===== Payment gateway — the #pay page (full copy of the standalone gateway page, embedded) =====
   Opened from the payment buttons: the bKash / Nagad / Rocket buttons in the course purchase
   sheet and in the book checkout. The page itself is the complete payments.html page, stored
   in the #gw-page-src template below and shown in a same-origin iframe, so its styles and
   scripts never touch the store. Only two lines of the copied page were adapted:
     1. window.SUPABASE_URL / SUPABASE_ANON_KEY now come from window.SMC_CONFIG (this site's
        Supabase project, where the new gateway database from sql/step21_payment_gateway.sql lives);
     2. the link parameters (?ref=&amount=&return_url=&shop=&lang=) are passed in by this
        controller, because an embedded page has no query string of its own.
   All settings - numbers, enabled methods, rate, test mode - are managed from the admin
   "পেমেন্ট গেটওয়ে নম্বর" section and served by gw_public_config(). Nothing is edited here. */
(function () {
"use strict";
var TPL = document.getElementById("gw-page-src");
var BOX = document.getElementById("gwp"), FR = document.getElementById("gwp-f"), X = document.getElementById("gwp-x");
var CUR = null; /* current payment: { kind, orderId, amount, method, qs, prev, done } */
var CFG = null, CFGP = null;
var SSKEY = "smc.gwpay";
var NUMKEY = { bKash: "bkash", Nagad: "nagad", Rocket: "rocket" }; /* Binance retired - courses are bKash / Nagad / Rocket only */

function base() { var C = window.SMC_CONFIG || {}; return String(C.url || "").replace(/\/+$/, ""); }
function rpc(name, body) {
  var C = window.SMC_CONFIG || {}, h = { apikey: C.anonKey, "Content-Type": "application/json" };
  if (/^eyJ/.test(C.anonKey)) h.Authorization = "Bearer " + C.anonKey;
  return fetch(base() + "/rest/v1/rpc/" + name, { method: "POST", headers: h, body: JSON.stringify(body || {}), cache: "no-store" })
    .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { if (!r.ok) throw new Error("HTTP " + r.status); return d; }); });
}

/* v21 FIX: gw_create_intent for a COURSE order is owner-only (step25 PAY-05: orders.user_id must equal auth.uid()).
   The anon-only rpc() above sent no student token, so auth.uid() was NULL, the server answered order_not_found,
   open() threw, and the sheet silently fell back to "waiting for admin" - the gateway never opened.
   rpcAuth() goes through the site's own session-aware SMC_RPC (user token, auto refresh) and only falls back to
   the anonymous call for a guest (book checkout has no login). */
function rpcAuth(name, body) {
  var f = window.SMC_RPC;
  if (typeof f !== "function") return rpc(name, body);
  return f(name, body || {}).catch(function (e) {
    if (e && /no session/i.test(String(e.message || ""))) return rpc(name, body);
    throw e;
  });
}

/* gateway config (numbers / enabled methods / test mode), fetched once */
function config() {
  if (CFG) return Promise.resolve(CFG);
  if (CFGP) return CFGP;
  if (!base()) return Promise.reject(new Error("no server configured"));
  CFGP = rpc("gw_public_config").then(function (c) {
    if (!c || c.ok === false) throw new Error("gw config");
    CFG = c; CFGP = null;
    try { document.dispatchEvent(new Event("smc-gw-config")); } catch (e) {}
    paintNote();
    return CFG;
  }).catch(function (e) { CFGP = null; throw e; });
  return CFGP;
}
/* a method is offered through the gateway when it is enabled and has a real number
   (gw_public_config serves numbers keyed by method name; older lowercase keys tolerated) */
function methodOn(k) {
  if (!CFG || !NUMKEY[k]) return false;
  if (CFG.enabled && CFG.enabled[k] === false) return false;
  var n = CFG.numbers || {};
  var v = String(n[k] != null ? n[k] : n[NUMKEY[k]] || "").trim();
  return !!v && !/X{3,}/i.test(v) && !/^(\d)\1{5,}$/.test(v.replace(/[\s-]/g, ""));
}
/* footer payment strip — v19: the single renderer for the whole strip. Tiles = gateway methods that
   really work (C-10: enabled in gw_settings AND a real number) UNION methods with a manual number in
   pub.payment (book checkout). Nothing configured → the strip and the note stay hidden. */
function paintNote() {
  var on = ["bKash", "Nagad", "Rocket"].filter(function (k) { return methodOn(k); });
  var el = document.getElementById("pay-note");
  var strip = el && el.parentElement && el.parentElement.querySelector(".pay");
  if (!strip) return;
  var COL = { bKash: "#e2136e", Nagad: "#f6921e", Rocket: "#8c3494" };
  var pub = (window.SMC_PUBLIC && window.SMC_PUBLIC.settings) || {};
  var pay = pub.payment || {};
  function manNum(k) { var v = String(pay[k.toLowerCase()] != null ? pay[k.toLowerCase()] : "").trim(); return v && !/X{3,}/i.test(v) ? v : ""; }
  var man = ["bKash", "Nagad", "Rocket"].filter(function (k) { return manNum(k) && on.indexOf(k) < 0; });
  var all = on.concat(man);
  strip.innerHTML = all.map(function (m) { return '<span class="pl" data-m="' + smcEsc(m) + '"><img src="assets/pay-' + encodeURIComponent(m) + '.webp" alt="" width="28" height="28" loading="lazy" decoding="async"><b>' + smcEsc(m) + "</b></span>"; }).join("");
  [].forEach.call(strip.querySelectorAll("span.pl"), function (b) {
    var live = on.indexOf(b.getAttribute("data-m")) > -1;
    b.classList.toggle("soon", !live);
    if (live) b.removeAttribute("title"); else b.setAttribute("title", "বই অর্ডারে ম্যানুয়াল পেমেন্ট নম্বর");
  });
  var notes = [];
  if (on.length) notes.push(on.join(", ") + " পেমেন্ট এখন চালু — পেমেন্ট বাটনে চাপলেই নিরাপদ পেমেন্ট পেজ খুলবে।");
  var man2 = ["bKash", "Nagad", "Rocket"].map(function (k) { var v = manNum(k); return v ? k + ": " + v : ""; }).filter(Boolean);
  if (man2.length) notes.push("ম্যানুয়াল পেমেন্ট: " + man2.join(" · "));
  strip.style.display = all.length ? "" : "none";
  if (el) { el.textContent = notes.join(" "); el.style.display = notes.length ? "" : "none"; }
}

function returnUrl() {
  try { return location.origin + location.pathname; } catch (e) { return String(location.href).split("#")[0].split("?")[0]; }
}
/* the embedded page has no query string, so this controller hands it the parameters */
function boot() {
  var C = window.SMC_CONFIG || {};
  var j = function (v) { return JSON.stringify(v).replace(/</g, "\\u003c"); };
  return "<script>window.SMC_CONFIG=" + j({ url: C.url || "", anonKey: C.anonKey || "" })
    + ";window.SZ_PARAMS=new URLSearchParams(" + j(CUR && CUR.qs || "") + ")"
    + ";window.SZ_SELF=" + j(returnUrl()) /* v21: the store address that built this link (the server already validated it in gw_create_intent) */
    + ";<\/script>";
}
function tpl() {
  var raw = TPL.textContent || TPL.data || "";
  return raw.split("<\\/script>").join("<\/script>");
}
function draw() {
  var doc = tpl(), i = doc.indexOf("<head>");
  FR.srcdoc = i < 0 ? boot() + doc : doc.slice(0, i + 6) + boot() + doc.slice(i + 6);
  BOX.hidden = false;
  document.body.classList.add("gwp-open");
}

/* ---- open the gateway for a pending order (called from the payment buttons) ----
   opts: { kind: "course"|"book", orderId, amount, method, done(status) } - done gets "submitted"|"cancel" */
function open(opts) {
  if (!opts || !opts.orderId) return Promise.reject(new Error("no order"));
  if (CUR) finish("", true); /* v22: silent - no cancel callback for the previous order */
 /* the shop name / language come from the config - make sure it is loaded before the link is built */
  var pre = base() && !CFG ? config().catch(function () { return null; }) : Promise.resolve(null);
  return pre.then(function () {
    return rpcAuth("gw_create_intent", { p_kind: opts.kind === "book" ? "book" : "course", p_order_id: String(opts.orderId), p_return_url: returnUrl(), p_phone: opts.kind === "book" ? String(opts.phone || "") : null });
  }).then(function (r) {
      if (!r || !r.ok) { var er = new Error((r && r.error) || "intent"); er.code = (r && r.error) || "intent"; throw er; }
      var q = new URLSearchParams();
      q.set("ref", r.ref); q.set("amount", String(r.amount)); q.set("return_url", returnUrl());
      if (CFG && CFG.shop) q.set("shop", CFG.shop);
      if (CFG && CFG.lang) q.set("lang", CFG.lang);
      CUR = { kind: opts.kind === "book" ? "book" : "course", orderId: String(opts.orderId), amount: r.amount,
              method: opts.method || "", qs: q.toString(), prev: location.hash || "#home", done: opts.done || null };
      try { sessionStorage.setItem(SSKEY, JSON.stringify({ qs: CUR.qs, kind: CUR.kind, orderId: CUR.orderId, amount: CUR.amount, method: CUR.method, prev: CUR.prev })); } catch (e) {}
      draw();
      if (location.hash !== "#pay") { try { history.pushState({ gwp: 1 }, "", "#pay"); } catch (e) { location.hash = "pay"; } }
      return r;
    });
}

/* ---- close + return handling ----
   v22: the silent flag - when open() closes a STILL-OPEN previous overlay it must not fire that
   order's done("cancel") callback, or the buy sheet underneath opens the "payment incomplete"
   view while the new gateway is already covering it. */
function finish(status, silent) {
  var cur = CUR; CUR = null;
  BOX.hidden = true; FR.srcdoc = "";
  document.body.classList.remove("gwp-open");
  try { sessionStorage.removeItem(SSKEY); } catch (e) {}
  var prev = (cur && cur.prev) || "#home";
  try { history.replaceState(null, "", location.pathname + location.search + prev); } catch (e) {}
  if (!silent && cur && typeof cur.done === "function") { try { cur.done(status === "submitted" ? "submitted" : "cancel"); } catch (e) {} }
}
/* the gateway page ends by navigating to the store return_url with ?wm_status=... —
   the iframe load of that address is the "payment finished" signal */
FR.addEventListener("load", function () {
  if (!CUR) return;
  var w, href = "";
  try { w = FR.contentWindow; } catch (e) { return; }
  if (!w || !w.location) return;
  try { href = String(w.location.href); } catch (e) { return; } /* cross-origin: ignore */
  if (href.indexOf("about:") === 0) return; /* the initial srcdoc paint */
  finish(/wm_status=submitted/i.test(href) ? "submitted" : "cancel");
});
X.onclick = function () { finish("cancel"); };
addEventListener("popstate", function () { if (CUR && location.hash !== "#pay") finish("cancel"); });
addEventListener("hashchange", function () { if (CUR && location.hash !== "#pay") finish("cancel"); });

/* ---- reload on #pay: restore the payment page from the saved link ----
   A #pay without a saved link has nothing to pay for: it just goes back (real payments always start from the payment buttons). */
function restore() {
  if (location.hash !== "#pay" || CUR) return;
  var s = null;
  try { s = JSON.parse(sessionStorage.getItem(SSKEY) || "null"); } catch (e) {}
  if (s && s.qs) {
    CUR = { kind: s.kind, orderId: s.orderId, amount: s.amount, method: s.method || "", qs: s.qs, prev: s.prev || "#home", done: null };
  } else {
    location.hash = PREV_HASH && PREV_HASH !== "#pay" ? PREV_HASH : "#home";
    return;
  }
  draw();
}
var PREV_HASH = "";
addEventListener("hashchange", function () {
  if (location.hash !== "#pay") { if (!CUR) PREV_HASH = location.hash || "#home"; return; }
  restore();
});
addEventListener("popstate", function () { if (location.hash !== "#pay" && !CUR) PREV_HASH = location.hash || "#home"; });
if (document.readyState === "complete") setTimeout(restore, 0);
else addEventListener("load", function () { setTimeout(restore, 0); });

window.SMC_GATEWAY = {
  config: config,
  methodOn: methodOn,
  open: open,
 /* called by the embedded payment page itself when the student submits a TrxID / cancels (same-origin srcdoc iframe) */
  finishFromFrame: function (status) { setTimeout(function () { if (CUR) finish(status === "submitted" ? "submitted" : "cancel"); }, 0); },
  close: function () { if (CUR) finish("cancel"); }
};
config().catch(function () {});
})();

/* v23: "not set in admin" => not on the page. Runs after every data render (smc:public) and once at load. */
(function () {
  "use strict";
  var $ = function (q, r) { return (r || document).querySelector(q); }, $$ = function (q, r) { return [].slice.call((r || document).querySelectorAll(q)); };
  function hide(el, on) { if (el) el.classList.toggle("v23-hide", !!on); }
  function blank(el) { return !el || !String(el.textContent || "").trim() && !el.querySelector("img,svg,input,button"); }
 /* teachers / testimonials on the About page are drawn from the server only: start empty */
  ["#about .ab-tc", "#about .ab-rv"].forEach(function (q) { var e = $(q); if (e) e.innerHTML = ""; });
  function sync() {
    var D = window.SMC_PUBLIC || null;
    var failed = !D && /লোড করা যায়নি/.test(($("#h-title") || {}).textContent || "");
    var S = (D && D.settings) || {};
 /* hero: nothing set -> no blank block (loading / error cards keep their text) */
    var hero = $("#home .h-hero");
    if (hero && !hero.hasAttribute("aria-busy")) hero.classList.toggle("is-empty", blank($("#h-title")) && blank($("#h-sub")));
 /* home sections whose body is empty lose their heading too */
    [["#hbk"], ["#hw"], ["#hs"], ["#ht2"], ["#hq"], ["#hcat"]].forEach(function (a) {
      var el = $(a[0]); if (!el) return; var sec = el.closest("section");
      if (sec && (D || failed)) hide(sec, blank(el));
    });
 /* "today" strip only when a routine exists */
    var strip = $(".h-today");
    if (strip) hide(strip, !(D && D.routine && D.routine.length));
    var rtt = $("#rt-today"); if (rtt) hide(rtt, !(D && D.routine && D.routine.length)); /* routine page: today card only when a routine exists */
 /* footer: a "যোগাযোগ" heading with no contact row under it */
    var ft = $$("footer .ct"), anyCt = ft.some(function (a) { return a.style.display !== "none"; });
    $$("footer .fcol > div").forEach(function (col) {
      var h = $("h4", col); if (h && /যোগাযোগ/.test(h.textContent) && $(".ct", col)) hide(h, !anyCt);
    });
 /* footer brand blurb / quick links stay; legal links: Bengali labels, and only when the policy text exists */
    var names = { privacy: "গোপনীয়তা নীতি", terms: "শর্তাবলি", refund: "রিফান্ড নীতি" };
    $$("footer .lg2 a").forEach(function (a) {
      var m = /#policy-(\w+)/.exec(a.getAttribute("href") || ""); if (!m) return;
      a.textContent = names[m[1]] || a.textContent;
      if (D) hide(a, !(window.SMC_INFO && SMC_INFO[m[1]]));
    });
    var lg2 = $("footer .lg2"); if (lg2) hide(lg2, $$("a", lg2).every(function (a) { return a.classList.contains("v23-hide"); }));
 /* "কল করুন" buttons that are not wired to a number */
    var ph = String((window.SMC_PH && SMC_PH.phone) || "").replace(/[\s()-]/g, "");
    $$(".h-end .h-cta a.hb, #routine .h-cta a.hb").forEach(function (a) {
      if (!/কল করুন/.test(a.textContent)) return;
      if (ph) { a.href = "tel:" + ph; a.removeAttribute("target"); } else hide(a, true);
    });
 /* About page: static story / stats / quote / teachers are only for sites that set them in admin */
    var Dx = D || (failed ? { settings: {}, books: [], routine: [] } : null); /* offline with no saved copy: treat as "nothing known" */
    if (Dx) {
      D = Dx; S = Dx.settings || {};
      var ab = $("#about");
      if (ab) {
        var has = function (e) { return !!e && !!String(e.textContent || "").trim(); };
 /* every block shows only when the server gave it text; an empty block takes its heading with it */
        hide($(".ab-hero p", ab), !has($(".ab-hero p", ab)));
        hide($(".ab-stats", ab), !has($(".ab-stats", ab)));
        hide($(".ab-q", ab), !has($(".ab-q p", ab)));
        $$(".ab-mv .ab-c", ab).forEach(function (c) { hide(c, !has($("h3", c)) && !has($("p", c))); });
        $$("section", ab).forEach(function (sec) {
          if (sec.classList.contains("ab-hero") || $(".ab-ct", sec)) return;
          var body = $(".ab-two,.ab-mv,.h-why,ol.h-st,.ab-tc,.ab-rv", sec);
          hide(sec, !has(body));
        });
 /* contact block: only when an address / phone / email exists */
        var ct = $(".ab-ct", ab), anyRow = ["#ab-addr", "#ab-ph", "#ab-ml"].some(function (q) { var e = $(q, ab); return e && e.style.display !== "none"; });
        if (ct) hide(ct.closest("section"), !anyRow);
      }
 /* Routine page: generic "class types" / "good to know" texts name subjects and times -> only the schedule from admin shows */
      $$("#routine section").forEach(function (sec) {
        var t = ($("h2", sec) || {}).textContent || "";
                if (/ম্যারাথন/.test(t)) hide(sec, blank($(".rt-mr", sec)));
      });
      var rw = $("#rt-wk"); if (rw) { var sec2 = rw.closest("section"); hide(sec2, blank(rw)); }
 /* Books page: nothing published -> one honest message instead of search + tabs + "০টি বই" */
      var books = (D.books || []).length;
      ["#bk-n", "#bk-tabs", ".bk-s", "#bk-ch"].forEach(function (q) { hide($(q), !books); });
 /* delivery card follows Admin → Website Settings (shipInside / shipOutside); hidden until both are set */
      var inf = $(".bk-inf > div:first-child"), C = S.contact || {}, si = Number(C.shipInside), so = Number(C.shipOutside), okN = function (n) { return isFinite(n) && n >= 0 && C.shipInside !== "" && C.shipInside != null && C.shipOutside !== "" && C.shipOutside != null; };
      if (inf && !inf.getAttribute("data-v23")) {
        inf.setAttribute("data-v23", "1");
        if (okN(si) && okN(so) && window.bn) { var pp2 = $("p", inf); if (pp2) pp2.innerHTML = "<b>ডেলিভারি চার্জ</b>ঢাকায় ৳" + bn(si) + ", ঢাকার বাইরে ৳" + bn(so) + "।"; }
        else hide(inf, true);
      }
      var be = $("#bk-e"); if (be && !books) { var b = $("b", be), pp = $("p", be); if (b) b.textContent = failed ? "বই লোড করা যায়নি" : "এখনো কোনো বই যোগ করা হয়নি"; if (pp) pp.textContent = ""; hide($("#bk-r"), true); }
    }
 /* floating contact button: also when settings.contact is missing */
    var fab = $("#fab"); if (fab && D) { var any = $$("#fabm a").some(function (a) { return a.style.display !== "none" && a.getAttribute("href"); }); fab.style.display = any ? "" : "none"; }
  }
  document.addEventListener("smc:public", function () { setTimeout(sync, 0); });
  addEventListener("load", function () { setTimeout(sync, 400); setTimeout(sync, 2500); setTimeout(sync, 10000); });
})();
