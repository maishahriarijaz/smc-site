// Storefront core module: header, drawer, search, chat, auth UI, courses, books, dashboard shell (ES Module)
import { escapeHtml, safeUrl, safeCssColor, openPrintableInvoice } from '../utils/dom.js?v=40';
import { SMC_BATCHES, smcFillBatches, smcBatchIcon, smcRenderBatches } from './batches.js?v=40';

let dr = document.getElementById("dr"), ov = document.getElementById("ov");
function t(o) {
  dr.classList.toggle("o", o);
  ov.classList.toggle("o", o);
}
document.getElementById("mb").onclick = function() {
  t(true);
};
document.getElementById("cx").onclick = ov.onclick = function() {
  t(false);
};
dr.querySelectorAll(".ah").forEach(function(b) {
  b.onclick = function() {
    let o = b.parentNode.classList.toggle("o");
    b.setAttribute("aria-expanded", o);
  };
});
/* v19: delegated — also closes the drawer for links injected later (the batches submenu is
   filled from the batches table after the data arrives) */
dr.querySelector(".mn").addEventListener("click", function(e) {
  if (e.target.closest("a")) t(false);
});
document.addEventListener("keydown", function(e) {
  if (e.key === "Escape") t(false);
});
let hd = document.querySelector(".hd"), buy = document.getElementById("buy");
function sc() {
  let y = window.scrollY, h = document.documentElement.scrollHeight - innerHeight;
  let lf = hd.classList.contains("lifted");
  if (!lf && y > 24) hd.classList.add("lifted");
  else if (lf && y < 6) hd.classList.remove("lifted");
  hd.style.setProperty("--pn", h > 0 ? Math.min(1, y / h) : 0);
}
addEventListener("scroll", sc, { passive: true });
sc();
let $ = function(s, r) {
  return (r || document).querySelector(s);
}, $$ = function(s, r) {
  return [].slice.call((r || document).querySelectorAll(s));
};
function bn(n) {
  return Number(n).toLocaleString("bn-BD");
}
function n2(s) {
  return Number(String(s).replace(/[০-৯]/g, function(d) {
    return "০১২৩৪৫৬৭৮৯".indexOf(d);
  }).replace(/[^0-9]/g, ""));
}
let tT;
function toast(m) {
  let e = $("#ts");
  e.textContent = m;
  e.classList.add("o");
  clearTimeout(tT);
  tT = setTimeout(function() {
    e.classList.remove("o");
  }, 2400);
}
let shE = $("#sh"), so = $("#so"), shb = $("#shb"), sht = $("#sht"), srE = $("#sr"), si = $("#si"), rs = $("#rs"), user = null, pend = null; /* pend is now { f, at } - a stale continuation older than 60 s is dropped */
function closeAll() {
  shE.classList.remove("o");
  srE.classList.remove("o");
  rs.classList.remove("o");
  so.classList.remove("o");
  document.body.classList.remove("lock");
  si.blur();
}
function openSheet(t2, h, fn) {
  sht.textContent = t2;
  shb.innerHTML = h;
  shE.classList.add("o");
  so.classList.add("o");
  document.body.classList.add("lock");
  shE.scrollTop = 0;
  if (fn) fn();
  let f = $("input", shb);
  if (f) setTimeout(function() {
    f.focus({ preventScroll: true });
  }, 420);
}
$("#sxb").onclick = so.onclick = $("#sc2").onclick = closeAll;
  shb.addEventListener("input", function(e) {
  let f = e.target.closest(".fld");
  if (f) f.classList.remove("err");
});
/* while the sheet is open, Tab cycles inside it instead of falling behind the modal */
document.addEventListener("keydown", function(e) {
  if (e.key !== "Tab" || !shE.classList.contains("o")) return;
  let fs = [].slice.call(shE.querySelectorAll("a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex='-1'])"))
    .filter(function(x) { return x.offsetParent !== null; });
  if (!fs.length) return;
  let first = fs[0], last = fs[fs.length - 1], act = document.activeElement;
  if (e.shiftKey && (act === first || !shE.contains(act))) { last.focus(); e.preventDefault(); }
  else if (!e.shiftKey && (act === last || !shE.contains(act))) { first.focus(); e.preventDefault(); }
});
function fld(id, l, t2, p, e) {
  return `<label class='fld' id='f_${id}'><span>${l}</span><input id='${id}' type='${t2}' placeholder='${p}' autocomplete='off'><div class='er'>${e}</div></label>`;
}
function bad(id) {
  let f = $("#f_" + id);
  f.classList.remove("err");
  void f.offsetWidth;
  f.classList.add("err");
  $("#" + id).focus();
}
function spin(b) {
  b.innerHTML = `<i><span class='spin'></span></i><span>অপেক্ষা করুন…</span>`;
  b.disabled = true;
}
function hdAv() {
  let b = $(".hd .rb");
  if (!b || !user) return;
  let n = pfP && pfP.name || acct && acct.name || uname || "";
  b.classList.add("ava");
  b.setAttribute("aria-label", "প্রোফাইল");
  b.title = "প্রোফাইল";
  b.textContent = "";
  if (n) {
    let sp = document.createElement("span");
    sp.textContent = ini(n);
    b.appendChild(sp);
  } else b.innerHTML = '<svg aria-hidden="true"><use href="#au-user"/></svg>';
}
function setLb(t2) {
  let b = $(".hd .rb");
  if (!b) return;
  if (t2 === "লগইন") {
    b.classList.remove("ava");
    b.removeAttribute("aria-label");
    b.removeAttribute("title");
    b.textContent = t2;
  } else hdAv();
}
function okView(title, msg, btn, fn) {
  sht.textContent = "";
  shb.innerHTML = `<div class='ok'><div class='c'><svg viewBox='0 0 24 24'><path d='M5 12.5l4.5 4.5L19 7'/></svg></div><h3 style='padding:0;margin:0 0 0.375rem'>${esc(title)}</h3><p class='tx2' style='margin:0 0 1.375rem'>${esc(msg)}</p><button class='rb f' id='dn'><i><svg><use href='#ck'/></svg></i><span>${esc(btn)}</span></button></div>`;
  $("#dn").onclick = fn || closeAll;
}
/* Step 8: after a course order is placed - real order ID, waiting for admin approval (never "enrolled" yet) */
function showPending(orderId, amount) {
  sht.textContent = "";
  shb.innerHTML = `<div class='ok'><div class='c'><svg viewBox='0 0 24 24' fill='none'><circle cx='12' cy='12' r='9'/><path d='M12 7v5l3 2'/></svg></div><h3 style='padding:0;margin:0 0 0.375rem'>অ্যাডমিন অনুমোদনের অপেক্ষায়</h3><p class='tx2' style='margin:0 0 1rem'>আপনার অর্ডার জমা হয়েছে। অ্যাডমিন পেমেন্ট যাচাই করলে কোর্সটি চালু হবে।</p><div class='sum' style='margin:0 0 1.375rem'><div><span>অর্ডার আইডি</span><b>${esc(orderId)}</b></div><div><span>পরিমাণ</span><b>৳${bn(amount)}</b></div><div><span>স্ট্যাটাস</span><b>অপেক্ষমাণ</b></div></div><button class='rb f' id='dn'><i><svg><use href='#ck'/></svg></i><span>অর্ডার হিস্ট্রি দেখুন</span></button></div>`;
  $("#dn").onclick = function() {
    closeAll();
    pfGo("od");
  };
}
/* v21: the student closed the payment page without submitting a TrxID — the order exists but is NOT paid.
   (v20 showed "waiting for admin approval" here, which was wrong.) */
function showUnpaid(orderId, amount, retry) {
  sht.textContent = "";
  shb.innerHTML = `<div class='ok'><div class='c'><svg viewBox='0 0 24 24' fill='none'><circle cx='12' cy='12' r='9'/><path d='M12 8v5M12 16.5v.01'/></svg></div><h3 style='padding:0;margin:0 0 0.375rem'>পেমেন্ট সম্পূর্ণ হয়নি</h3><p class='tx2' style='margin:0 0 1rem'>অর্ডারটি তৈরি আছে, কিন্তু ট্রানজেকশন আইডি জমা দেওয়া হয়নি। এখনই আবার পেমেন্ট করতে পারেন।</p><div class='sum' style='margin:0 0 1.375rem'><div><span>অর্ডার আইডি</span><b>${esc(orderId)}</b></div><div><span>পরিমাণ</span><b>৳${bn(amount)}</b></div><div><span>স্ট্যাটাস</span><b>পেমেন্ট বাকি</b></div></div><button class='rb f' id='unpaid-retry' type='button'><i><svg><use href='#ar'/></svg></i><span>আবার পেমেন্ট করুন</span></button><button class='rb' id='unpaid-later' type='button' style='margin-top:0.5rem'><span>পরে করব</span></button></div>`;
  $("#unpaid-retry").onclick = function() { if (typeof retry === "function") retry(); };
  $("#unpaid-later").onclick = function() { closeAll(); };
}
function loginSheet(m) {
  auGo(m === "up" ? "up" : "in");
}
/* ===== Course checkout (v21) — ONE path =====
   The sheet only shows the course, the coupon and the total. bKash / Nagad / Rocket is chosen on the secure #pay
   gateway page. Removed from v20: the method tiles ("শীঘ্রই আসছে"), the "pm" button handlers, the instant fake order
   (setTimeout) and the fallback that showed "waiting for admin approval" when the gateway failed to open. */
let GW_METHODS = ["bKash", "Nagad", "Rocket"];
function gwActiveMethods() {
  let G = window.SMC_GATEWAY;
  return G && G.methodOn ? GW_METHODS.filter(function(k) { return G.methodOn(k); }) : [];
}
function gwFirstMethod(G) {
  return G && G.methodOn ? (GW_METHODS.filter(function(k) { return G.methodOn(k); })[0] || "") : "";
}
function gwBookMethods() {
  let active = gwActiveMethods(), pub = (window.SMC_PUBLIC && window.SMC_PUBLIC.settings) || {}, pay = pub.payment || {};
  return GW_METHODS.filter(function(k) {
    if (active.indexOf(k) >= 0) return true;
    let v = String(pay[k.toLowerCase()] != null ? pay[k.toLowerCase()] : "").trim();
    return !!v && !/X{3,}/i.test(v) && !/^(\d)\1{5,}$/.test(v.replace(/[\s-]/g, ""));
  });
}
function gwErrMsg(e) {
  let c = String(e && (e.code || e.message) || ""), st = e && e.status;
  if (c === "bad_return_url") {
 /* v22: the most common cause of "the gateway never opens" - the site itself is not on https */
    if (!/^https:$/i.test(location.protocol)) return "নিরাপদ পেমেন্টের জন্য সাইটটি https দিয়ে চালু করতে হবে — হোস্টিং সেটিংসে SSL চালু করার পর আবার চেষ্টা করুন।";
    return "পেমেন্ট পেজ খোলা যায়নি — সাইটের ঠিকানা গেটওয়ে সেটিংসে যুক্ত নেই। অ্যাডমিনকে জানান।";
  }
  if (c === "order_not_found") return "অর্ডারটি পাওয়া যায়নি — পেজ রিফ্রেশ করে আবার চেষ্টা করুন";
  if (st === 401 || st === 403 || /JWT|no session/i.test(c)) return "সেশন শেষ — আবার লগইন করে চেষ্টা করুন";
  return "পেমেন্ট পেজ খোলা যায়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন";
}
function buySheet(title, price, old, done, cid) {
  if (!user) {
    pend = { f: function() {
      buySheet(title, price, old, done, cid);
    }, at: Date.now() }; /* timestamped continuation */
    loginSheet("in");
    return;
  }
  let disc = 0, couponCode = "", G0 = window.SMC_GATEWAY;
  if (G0 && G0.config) G0.config().catch(function() {}); /* warm the gateway config while the student reads the sheet */
  let phOk = !!(acct && /^01[3-9][0-9]{8}$/.test(auEn(String(acct.phone || "")).trim()));
  let activeM = gwActiveMethods(), showM = activeM.length ? activeM : GW_METHODS;
  let pmRowHtml = window.SMC_RPC ? "<div class='pmrow' aria-label='" + esc(showM.join(", ")) + "'>" + showM.map(function(m) {
    return "<span><img src='assets/pay-" + encodeURIComponent(m) + ".webp' alt='" + esc(m) + "' width='28' height='28'><b>" + esc(m) + "</b></span>";
  }).join("") + "</div>" : "";
  let pmHint = showM.length === 1
    ? "পরের ধাপে নিরাপদ " + esc(showM[0]) + " পেমেন্ট পেজ খুলবে। অ্যাডমিন যাচাই করার পর কোর্স চালু হবে।"
    : "পরের ধাপে " + esc(showM.join(" / ")) + " বেছে নেবেন। অ্যাডমিন যাচাই করার পর কোর্স চালু হবে।";
  openSheet("কোর্সটি কিনুন", `<div class='sum' style='margin-bottom:0.75rem'><b>${esc(title)}</b></div>${phOk ? "" : fld("pn", "পেমেন্ট নম্বর", "tel", "01XXXXXXXXX", "সঠিক নম্বর দিন")}<div class='cp'><input id='cu' placeholder='কুপন কোড' autocomplete='off'><button id='ca'>প্রয়োগ</button></div><div class='sum' id='ssum'></div><button class='rb f' id='pay'><i><svg><use href='#ar'/></svg></i><span>পেমেন্ট করুন</span></button>${pmRowHtml}<p class='tx2' style='font-size:0.75rem;text-align:center;margin:0.75rem 0 0;opacity:.7'>${pmHint}</p>`, function() {
    function rd() {
      $("#ssum").innerHTML = `<div><span>কোর্স মূল্য</span><span>৳${bn(old)}</span></div><div><span>ডিসকাউন্ট</span><span>−৳${bn(old - price)}</span></div>${disc ? `<div><span>কুপন</span><span>−৳${bn(disc)}</span></div>` : ""}<div class='t'><span>মোট</span><b>৳${bn(price - disc)}</b></div>`;
    }
    rd();
    $("#ca").onclick = function() {
      let code = $("#cu").value.trim().toUpperCase();
 /* coupons are checked by the server only (validate_coupon) - no coupon code is known to this page */
      if (!window.SMC_RPC) { disc = 0; rd(); toast("কুপন যাচাই করা যায়নি"); return; }
      window.SMC_RPC("validate_coupon", { p_code: code, p_price: price }).then(function(r) {
        disc = r && r.ok ? r.discount : 0; couponCode = r && r.ok ? code : "";
        rd(); toast(r && r.msg ? r.msg : "কুপন সঠিক নয়");
      }).catch(function() { disc = 0; rd(); toast("কুপন যাচাই করা যায়নি"); });
    };
    $("#pay").onclick = function() {
      let pnEl = $("#pn"), pnv = pnEl ? auEn(pnEl.value).trim() : auEn(String(acct && acct.phone || "")).trim();
      if (!/^01[3-9][0-9]{8}$/.test(pnv)) return bad("pn");
      let btn = this, btnHtml = btn.innerHTML, total = price - disc, G = window.SMC_GATEWAY;
      spin(btn);
      let reset = function() { btn.innerHTML = btnHtml; btn.disabled = false; };
      let fail = function(msg) { reset(); toast(msg); };
      let orderFail = function(e) { fail(e && e.message && /[\u0980-\u09FF]/.test(e.message) ? e.message : "অর্ডার করা যায়নি — আবার চেষ্টা করুন"); };

 /* a ৳0 course or a coupon that covers the whole price (step26) enrolls directly - no gateway */
      if (window.SMC_RPC && total <= 0) {
        let viaCoupon = price > 0 && !!couponCode;
        (viaCoupon ? window.SMC_RPC("create_course_order", { p_course: cid, p_method: gwFirstMethod(G) || "bKash", p_phone: pnv, p_code: couponCode })
                   : window.SMC_RPC("create_free_enrollment", { p_course: cid })).then(function(r) {
          if (!r || !r.ok) throw new Error(r && r.msg || "");
          if (viaCoupon && !r.free) { /* server still wants a payment (should not happen) - show the normal pending view */
            showPending(r.id, r.amount);
            if (window.SMC_RELOAD) window.SMC_RELOAD();
            return;
          }
          okView("ভর্তি সম্পন্ন", "কোর্সটি এখন আপনার ড্যাশবোর্ডে আছে — শুভকামনা!", "ক্লাস শুরু করুন", function() {
            closeAll();
            pfGo("cr");
          });
          if (window.SMC_RELOAD) window.SMC_RELOAD();
        }).catch(function(e) {
          fail(e && e.message && /[\u0980-\u09FF]/.test(e.message) ? e.message : "ভর্তি করা যায়নি — আবার চেষ্টা করুন");
        });
        return;
      }
      if (!G) return fail("পেমেন্ট সিস্টেম লোড হয়নি — পেজ রিফ্রেশ করুন");

 /* open the secure payment page for an order that already exists; never claims "pending approval" unless a TrxID was really submitted */
      let openGw = function(oid, amt, m) {
        return G.open({ kind: "course", orderId: oid, amount: amt, method: m, done: function(st) {
          if (st === "submitted") {
            if (done) done(oid, amt, m);
            showPending(oid, amt);
          } else {
            showUnpaid(oid, amt, function() {
              openGw(oid, amt, m).catch(function() {});
            });
          }
          if (window.SMC_RELOAD) window.SMC_RELOAD();
        } }).catch(function(e) {
          reset();
          toast(gwErrMsg(e));
        });
      };

      (G.config ? G.config() : Promise.resolve(null)).catch(function() { return null; }).then(function() {
        let m = gwFirstMethod(G);
        if (!m) return fail("পেমেন্ট মাধ্যম এখনো চালু হয়নি — একটু পরে চেষ্টা করুন");
        if (!window.SMC_RPC) return fail("সার্ভারের সাথে সংযোগ নেই — পেজ রিফ্রেশ করুন");
        /* the server creates the pending order, computes the amount and redeems the coupon.
           The method sent here only has to be a valid enabled one - the student picks the real one on the gateway
           page and the order is updated to it when the admin verifies the payment (step25 UI-04). */
        return window.SMC_RPC("create_course_order", { p_course: cid, p_method: m, p_phone: pnv, p_code: couponCode || null }).then(function(r) {
          if (!r || !r.ok) throw new Error(r && r.msg || "");
          return openGw(r.id, r.amount, m);
        }, orderFail);
      });
    };
  });
}
/* Storefront "কোর্সটি কিনুন" buttons (public course pages) open the same in-app
   purchase sheet as the dashboard - login, method choice, then the #pay gateway page. */
window.SMC_BUY_COURSE = function (c) {
  if (!c || !c.id) return false;
  buySheet(String(c.title || ""), Number(c.price) || 0, Number(c.old_price) || 0, null, String(c.id));
  return true;
};
function rows(a) {
  return a.map(function(r) {
    return `<div class='row'><b>${r[0]}</b><span>${r[1]}</span></div>`;
  }).join("");
}
function ptx(t2) {
  return `<p class='tx2'>${t2}</p>`;
}
let infoTitle = { privacy: "Privacy Policy", terms: "Terms & Conditions", refund: "Refund Policy" }; /* the TEXT of each policy comes only from the server (SMC_INFO) */
let keyMap = [["Routine", "routine"], ["রুটিন", "routine"], ["বই", "books"], ["শিক্ষক", "teachers"], ["সম্পর্কে", "about"], ["Privacy", "privacy"], ["Terms", "terms"], ["Refund", "refund"]];
window.SMC_INFO = { privacy: null, terms: null, refund: null }; /* v17.2: policy sheets read the admin-managed text (site_settings pub.privacy / pub.terms / pub.refund) when present */
function showInfo(k) {
  if (k === "about" || k === "routine") {
    abGo("#" + k);
    return;
  }
  if (k === "books") { bkGo("#books"); return; }
  if (k === "teachers") { go("#teachers"); return; }
  let o = infoTitle[k] && window.SMC_INFO && SMC_INFO[k];
  if (o) openSheet(infoTitle[k], o); /* a policy the admin has not written is simply not shown */
}
function go(s) {
  let el = $(s);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}
let items = [["ক্লাস রুটিন", "পেজ", "mi-cal", "routine"], ["বইসমূহ", "পেজ", "mi-books", "books"], ["আমাদের শিক্ষকরা", "পেজ", "mi-board", "teachers"]];
function sf(q) {
  q = q.trim().toLowerCase();
  let r = items.filter(function(i) {
    return !q || i[0].toLowerCase().indexOf(q) > -1;
  });
  rs.innerHTML = r.length ? r.map(function(i) {
    return `<a data-n='${items.indexOf(i)}'><i>${i[2].indexOf("mi-") === 0 ? '<svg><use href="#' + smcEsc(i[2]) + '"/></svg>' : smcEsc(i[2])}</i><div>${smcEsc(i[0])}<small>${smcEsc(i[1])}</small></div></a>`;
  }).join("") : `<p>কিছু পাওয়া যায়নি</p>`;
  rs.classList.add("o");
}
function openSearch() {
  srE.classList.add("o");
  so.classList.add("o");
  document.body.classList.add("lock");
  sf("");
  setTimeout(function() {
    si.focus();
  }, 250);
}
$("#sb").onclick = openSearch;
si.oninput = function() {
  sf(si.value);
};
si.onkeydown = function(e) {
  if (e.key === "Enter") {
    let a = $("a", rs);
    if (a) a.click();
  }
};
rs.onclick = function(e) {
  let a = e.target.closest("a");
  if (!a) return;
  let i = items[a.dataset.n];
  closeAll();
  if (i[3] === "b" || i[3] === "c") goC();
  else if (String(i[3]).indexOf("cr:") === 0) goCourse(i[3].slice(3));
  else if (i[3] === "books") bkGo("#books");
  else if (String(i[3]).indexOf("bk:") === 0) {
    bkGo("#books");
    setTimeout(function() {
      bkDetail(i[3].slice(3));
    }, 60);
  } else showInfo(i[3]);
};
document.addEventListener("click", function(e) {
  let a = e.target.closest("a");
  if (!a) return;
  let h = a.getAttribute("href");
  if (h !== "#top") return;
  e.preventDefault();
  if (a.classList.contains("logo")) {
    if (document.body.classList.contains("pf")) {
      pfClose();
      goHome();
      return;
    }
    if (document.body.classList.contains("au")) {
      pend = null;
      auLeave();
    } else goHome();
    return;
  }
  if (a.matches(".hd .rb")) {
    user ? profile() : loginSheet();
    return;
  }
  let tx2 = a.textContent;
  for (let i = 0; i < keyMap.length; i++) {
    if (tx2.indexOf(keyMap[i][0]) > -1) {
      showInfo(keyMap[i][1]);
      return;
    }
  }
});
document.addEventListener("keydown", function(e) {
  if (e.key === "Escape") closeAll();
});
let RV = ".main h2,.in,.rt,.txt,.bh,.cc,.bi,.sk,.ck li,#home .h-h,#home .h-cat a,#home .h-why div,#home .h-st li,#home .h-tc div,#hq details,.h-today,.bk-c,.co-cd,.cx-cd,.ds-card,.pf-c,.rt-wk>*,.ab-mv>*";
let rmQ = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;
let rvIO = "IntersectionObserver" in window && !rmQ ? new IntersectionObserver(function(es) {
  es.forEach(function(x) {
    if (x.isIntersecting) {
      let el = x.target;
      rvIO.unobserve(el);
      el.classList.add("v");
      setTimeout(function() {
        el.style.transitionDelay = "";
      }, 1100);
    }
  });
}, { threshold: 0, rootMargin: "0px 0px -6% 0px" }) : null;
function rvScan() {
  if (!rvIO) return;
  $$(RV).forEach(function(el) {
    if (el.dataset.rv) return;
    el.dataset.rv = "1";
    let i = el.parentElement ? [].indexOf.call(el.parentElement.children, el) : 0;
    el.classList.add("rv");
    el.style.transitionDelay = Math.min(i, 6) * 60 + "ms";
    rvIO.observe(el);
  });
}
let rvT;
if (rvIO) {
  new MutationObserver(function() {
    cancelAnimationFrame(rvT);
    rvT = requestAnimationFrame(rvScan);
  }).observe(document.body, { childList: true, subtree: true });
  rvScan();
  setTimeout(function() {
    $$(".rv:not(.v)").forEach(function(el) {
      let r = el.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0) {
        el.classList.add("v");
      }
    });
  }, 2500);
 /* safety net: anything the observer skipped (jump links, very fast scroll, page bottom) or that is printed is shown */
  let rvS = 0;
  function rvSweep() {
    rvS = 0;
    let bot = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    $$(".rv:not(.v)").forEach(function(el) {
      let r = el.getBoundingClientRect();
      if (r.bottom <= 0 || (bot && r.top < innerHeight)) el.classList.add("v");
    });
  }
  addEventListener("scroll", function() { if (!rvS) rvS = requestAnimationFrame(rvSweep); }, { passive: true });
  addEventListener("beforeprint", function() { $$(".rv:not(.v)").forEach(function(el) { el.classList.add("v"); }); });
}
/* in-site login page */
/* Google OAuth Web Client ID (v18 sign-in itself goes through the Supabase redirect —
   /auth/v1/authorize?provider=google — which uses this client on the server side.
   It is embedded here for reference only (no client code uses it); keeping it in sync with
   Supabase → Auth → Providers → Google avoids "client mismatch" surprises. */
let GOOGLE_CLIENT_ID = "771936724445-rkjahqukufd15kre407j3hikgp3mprn4.apps.googleusercontent.com";
let AU_T = { in: ["আবার স্বাগতম", "লগইন করে তোমার কোর্সগুলো চালিয়ে যাও।"], up: ["নতুন অ্যাকাউন্ট", "কয়েক সেকেন্ডেই শুরু করো, কোনো ঝামেলা নেই।"], cp: ["প্রোফাইল সম্পূর্ণ করো", "কোর্স কেনা ও ক্লাস করার জন্য এই তথ্যগুলো দরকার।"], fg: ["পাসওয়ার্ড রিসেট", "মোবাইল বা ইমেইল দাও, আমরা রিসেট কোড পাঠাব।"] };
let auMode = "in", auH = { login: "in", register: "up", forgot: "fg" };
function auEn(v) {
  return String(v).replace(/[০-৯]/g, function(d) {
    return "০১২৩৪৫৬৭৮৯".indexOf(d);
  });
}
function auPhone(v) {
  return /^01[3-9][0-9]{8}$/.test(auEn(v).trim());
}
function auMail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}
function auBad(el, c) {
  el.closest(".au-f").classList.toggle("err", c);
  return c;
}
let auSet = function auSet(m) {
  auMode = m;
  let tabs = $("#au-tabs"), or = $("#au-or");
  if (tabs) { if (m === "in" || m === "up") tabs.dataset.m = m; tabs.hidden = true; } /* v19: tabs/or are gone from the markup - Google + onboarding only */
  ["in", "up", "fg", "cp"].forEach(function(k) {
    let f = $("#au-" + k); if (f) f.hidden = k !== m;
  });
  if (or) or.hidden = true;
  if (tabs) $$("#au-tabs button").forEach(function(b) {
    let on = b.dataset.m === m;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on);
  });
  $("#au-t").textContent = AU_T[m][0];
  $("#au-s").textContent = AU_T[m][1];
  $("#au-main").hidden = false;
  $("#au-ok").hidden = true;
  $$("#au .au-f.err").forEach(function(f) {
    f.classList.remove("err");
  });
}
let auFx = null;
function auFxEnd() {
  if (!auFx) return;
  clearTimeout(auFx.t);
  clearTimeout(auFx.t2);
  $$("#au .au-out,#au .au-rise,#au .au-risee").forEach(function(e) {
    e.classList.remove("au-out", "au-rise", "au-risee");
    e.style.animationDelay = "";
  });
  let c = auFx.card;
  c.style.height = "";
  c.style.overflow = "";
  c.style.transition = "";
  c.style.boxSizing = "";
  auFx = null;
}
let auSw = function auSw(m) {
  auFxEnd();
  let rd = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (m === auMode || rd || $("#au-main").hidden) {
    auSet(m);
    return;
  }
  let card = $(".au-card"), tabs = $("#au-tabs"), old = $("#au-" + auMode), h0 = card.getBoundingClientRect().height;
  if (tabs && (m === "in" || m === "up")) {
    tabs.dataset.m = m;
    $$("#au-tabs button").forEach(function(b) {
      b.classList.toggle("on", b.dataset.m === m);
    });
  }
  let els = [old, $("#au-t"), $("#au-s")].filter(function(e) {
    return e && !e.hidden;
  });
  els.forEach(function(e) {
    e.classList.add("au-out");
  });
  let fx = auFx = { card };
  fx.t = setTimeout(function() {
    els.forEach(function(e) {
      e.classList.remove("au-out");
    });
    auSet(m);
    let nf = $("#au-" + m);
    [].forEach.call(nf.children, function(c, i) {
      c.style.setProperty("--i", i + 2);
    });
    nf.classList.add("au-rise");
    ["#au-t", "#au-s"].forEach(function(q, i) {
      let e = $(q);
      if (e && !e.hidden) {
        e.style.animationDelay = i * 45 + "ms";
        e.classList.add("au-risee");
      }
    });
    card.style.height = "";
    let h1 = card.getBoundingClientRect().height;
    if (Math.abs(h1 - h0) > 2) {
      card.style.boxSizing = "border-box";
      card.style.overflow = "hidden";
      card.style.height = h0 + "px";
      void card.offsetHeight;
      card.style.transition = "height .55s cubic-bezier(.22,1,.36,1)";
      card.style.height = h1 + "px";
    }
    fx.t2 = setTimeout(auFxEnd, 950);
  }, 170);
}
let auGo = function auGo(m) {
  let h = { in: "#login", up: "#register", fg: "#forgot" }[m];
  if (document.body.classList.contains("au")) {
    auSw(m);
    try {
      history.replaceState(null, "", h);
    } catch (x) {
    }
  } else {
    auShow(m);
    try {
      location.hash = h;
      auPushed = location.hash === h;
    } catch (x) {
    }
  }
}
let auY = 0, auPushed = false;
function auTop(y) {
  let d = document.documentElement, p = d.style.scrollBehavior;
  d.style.scrollBehavior = "auto";
  window.scrollTo(0, y);
  d.style.scrollBehavior = p;
}
function auShow(m) {
  let b = document.body;
  if (!b.classList.contains("au")) {
    auY = window.scrollY;
    try {
      history.scrollRestoration = "manual";
    } catch (x) {
    }
    try {
      t(false);
    } catch (x) {
    }
    closeAll();
    b.classList.add("au");
    $("#au").hidden = false;
  }
  auSet(m);
  auTop(0);
}
let auHide = function auHide() {
  let b = document.body;
  if (!b.classList.contains("au")) return;
  b.classList.remove("au");
  $("#au").hidden = true;
  auTop(auY);
}
function auRoute() {
  let m = auH[location.hash.slice(1)];
  if (m) {
    if (document.body.classList.contains("au") && auMode === m) return;
    auShow(m);
  } else auHide();
}
let auLeave = function auLeave() {
  auHide();
  pend = null; /* leaving the auth sheet never leaves a stale continuation behind */
  if (auPushed) {
    auPushed = false;
    history.back();
  } else {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (x) {
    }
  }
}
function auBusy(f, on) {
  let b = $(".rb", f);
  if (on) {
    b.dataset.h = b.innerHTML;
    b.innerHTML = "<i><span class='spin'></span></i><span>অপেক্ষা করুন…</span>";
  } else if (b.dataset.h) {
    b.innerHTML = b.dataset.h;
  }
  b.disabled = on;
}
let acct = null, ACCS = {};
/* persistence + auth layer (localStorage; replace with a real backend when you have one) */
let STK = "smc.v2", SMC_DB = { accts: [], sess: null, own: {}, crd: {}, cart: {}, bo: {} }, auRm = true, dbT = 0;
function dbNorm() {
  let D = SMC_DB;
  if (!Array.isArray(D.accts)) D.accts = [];
  ["own", "crd", "cart", "bo"].forEach(function(k) {
    if (!D[k] || typeof D[k] !== "object" || Array.isArray(D[k])) D[k] = {};
  });
  D.accts = D.accts.filter(function(a) {
    return a && typeof a === "object" && a.uid && (a.phone || a.email);
  });
}
function dbLoad() {
  try {
    let r = localStorage.getItem(STK);
    if (r) {
      let o = JSON.parse(r);
      if (o && typeof o === "object") SMC_DB = { accts: o.accts, sess: o.sess || null, own: o.own, crd: o.crd, cart: o.cart, bo: o.bo };
    }
  } catch (x) {
  }
  dbNorm();
}
function dbFlush() {
  clearTimeout(dbT);
  dbT = 0;
  try {
    localStorage.setItem(STK, JSON.stringify(SMC_DB));
  } catch (x) {
  }
}
function dbSave() {
  if (!dbT) dbT = setTimeout(dbFlush, 80);
}
addEventListener("pagehide", dbFlush);
document.addEventListener("visibilitychange", function() {
  if (document.hidden) dbFlush();
});
function reindex() {
  ACCS = {};
  SMC_DB.accts.forEach(function(a) {
    if (a.phone) ACCS[a.phone] = a;
    if (a.email) ACCS[a.email.toLowerCase()] = a;
  });
}
function newUid() {
  return "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
dbLoad();
reindex();
/* password hashing: salted SHA-256 (falls back to a simple hash on non-secure origins) */
function cy(str) {
  let h1 = 3735928559, h2 = 1103547991;
  for (let i = 0, c; i < str.length; i++) {
    c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
  h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
function hx(buf) {
  return [].map.call(new Uint8Array(buf), function(b) {
    return ("0" + b.toString(16)).slice(-2);
  }).join("");
}
function pwHash(pw, salt, force) {
  let s = salt + "|" + pw;
  try {
    if (force !== "c1" && window.crypto && crypto.subtle && window.TextEncoder) return crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function(b) {
      return "s2:" + hx(b);
    });
  } catch (x) {
  }
  return Promise.resolve("c1:" + cy(s) + cy(s.split("").reverse().join("")));
}
function rndHex(n) {
  let a = "";
  for (let i = 0; i < n; i++) a += Math.floor(Math.random() * 16).toString(16);
  return a;
}
function pwMake(pw) {
  let s = rndHex(16);
  return pwHash(pw, s).then(function(h) {
    return { s, h };
  });
}
function pwCheck(a, pw) {
  if (!a || !a.h || !a.s) return Promise.resolve(false);
  return pwHash(pw, a.s, a.h.slice(0, 3) === "c1:" ? "c1" : "").then(function(h) {
    return h === a.h;
  });
}
function slow(p, ms2) {
  return Promise.all([p, new Promise(function(r) {
    setTimeout(r, ms2);
  })]).then(function(x) {
    return x[0];
  });
}
function auMsg(el, m) {
  let s = el && el.closest && el.closest(".au-f");
  s = s && s.querySelector(".au-er");
  if (!s) return;
  if (s.dataset.d === void 0) s.dataset.d = s.textContent;
  s.textContent = m || s.dataset.d;
}
function bd(s) {
  return String(s).replace(/[0-9]/g, function(d) {
    return "০১২৩৪৫৬৭৮৯".charAt(d);
  });
}
function ukey() {
  return acct && acct.uid || user || "guest";
}
function crk(n) {
  return ukey() + "|" + n;
}
function authLogin(id, pw) {
  let k = auEn(id).trim();
  if (auMail(k)) k = k.toLowerCase();
  let a = ACCS[k];
  if (!a) return Promise.resolve({ f: "id", err: "এই নম্বর/ইমেইল দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি — রেজিস্ট্রেশন করুন" });
  if (a.lk && a.lk > Date.now()) return Promise.resolve({ f: "pw", err: "অনেকবার ভুল হয়েছে — " + bd(Math.ceil((a.lk - Date.now()) / 1e3)) + " সেকেন্ড পরে চেষ্টা করুন" });
  if (!a.h) return Promise.resolve({ f: "pw", err: "এই অ্যাকাউন্টে পাসওয়ার্ড সেট করা নেই — Google দিয়ে লগইন করুন বা পাসওয়ার্ড রিসেট করুন" });
  return pwCheck(a, pw).then(function(ok) {
    if (ok) {
      a.fail = 0;
      a.lk = 0;
      a.last = Date.now();
      acctSave(a);
      return { a };
    }
    a.fail = (a.fail || 0) + 1;
    let m = "পাসওয়ার্ড ভুল হয়েছে";
    if (a.fail >= 5) {
      a.lk = Date.now() + 6e4;
      a.fail = 0;
      m = "অনেকবার ভুল হয়েছে — ১ মিনিট পরে চেষ্টা করুন";
    }
    acctSave(a);
    return { f: "pw", err: m };
  });
}
/* session: "remember me" = localStorage (30 days), otherwise this tab only */
let sessSave = function sessSave() {
  if (!acct || !acct.uid) return;
  try {
    sessionStorage.removeItem("smc.s");
  } catch (x) {
  }
  if (auRm) {
    SMC_DB.sess = { u: acct.uid, t: Date.now() };
  } else {
    SMC_DB.sess = null;
    try {
      sessionStorage.setItem("smc.s", acct.uid);
    } catch (x) {
    }
  }
  dbSave();
}
let sessClear = function sessClear() {
  SMC_DB.sess = null;
  try {
    sessionStorage.removeItem("smc.s");
  } catch (x) {
  }
  dbSave();
}
let sessRestore = function sessRestore() {
  let u = null;
  try {
    u = sessionStorage.getItem("smc.s");
  } catch (x) {
  }
  if (!u && SMC_DB.sess && Date.now() - SMC_DB.sess.t < 2592e6) u = SMC_DB.sess.u;
  if (!u) return;
  let a = SMC_DB.accts.filter(function(x) {
    return x.uid === u;
  })[0];
  if (!a) {
    sessClear();
    return;
  }
  acct = a;
  uname = a.name || "";
  user = a.phone || a.email || u;
  pfP = null;
  setLb("প্রোফাইল");
  if (auH[location.hash.slice(1)]) {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (x) {
    }
  }
}
/* PF-A7: the old bkRec() phantom-order recorder was removed — real book orders are created
   server-side by create_book_order() from the #checkout page and appear in the admin panel. */
/* keep several tabs in sync */
addEventListener("storage", function(e) {
  if (e.key !== STK) return;
  dbLoad();
  reindex();
  CRD = SMC_DB.crd;
  pfOwnM = SMC_DB.own;
  let ss = null;
  try {
    ss = sessionStorage.getItem("smc.s");
  } catch (x) {
  }
  if (acct) {
    let a = SMC_DB.accts.filter(function(x) {
      return x.uid === acct.uid;
    })[0];
    if (!a || !ss && !SMC_DB.sess) {
      pfOut();
      return;
    }
    acct = a;
    pfP = null;
  }
  let ae = document.activeElement;
  if (document.body.classList.contains("pf") && !(ae && /INPUT|SELECT|TEXTAREA/.test(ae.tagName))) pfRender();
});
let DIST = "ঢাকা,গাজীপুর,নারায়ণগঞ্জ,নরসিংদী,মানিকগঞ্জ,মুন্সিগঞ্জ,কিশোরগঞ্জ,টাঙ্গাইল,ফরিদপুর,গোপালগঞ্জ,মাদারীপুর,রাজবাড়ী,শরীয়তপুর,চট্টগ্রাম,কক্সবাজার,কুমিল্লা,ফেনী,ব্রাহ্মণবাড়িয়া,চাঁদপুর,নোয়াখালী,লক্ষ্মীপুর,খাগড়াছড়ি,রাঙ্গামাটি,বান্দরবান,রাজশাহী,নাটোর,নওগাঁ,চাঁপাইনবাবগঞ্জ,পাবনা,সিরাজগঞ্জ,বগুড়া,জয়পুরহাট,খুলনা,বাগেরহাট,সাতক্ষীরা,যশোর,ঝিনাইদহ,মাগুরা,নড়াইল,কুষ্টিয়া,চুয়াডাঙ্গা,মেহেরপুর,বরিশাল,পটুয়াখালী,ভোলা,পিরোজপুর,ঝালকাঠি,বরগুনা,সিলেট,মৌলভীবাজার,হবিগঞ্জ,সুনামগঞ্জ,রংপুর,দিনাজপুর,কুড়িগ্রাম,গাইবান্ধা,লালমনিরহাট,নীলফামারী,পঞ্চগড়,ঠাকুরগাঁও,ময়মনসিংহ,জামালপুর,শেরপুর,নেত্রকোণা".split(",");
let DIVS = { "ঢাকা": "ঢাকা,গাজীপুর,নারায়ণগঞ্জ,নরসিংদী,মানিকগঞ্জ,মুন্সিগঞ্জ,কিশোরগঞ্জ,টাঙ্গাইল,ফরিদপুর,গোপালগঞ্জ,মাদারীপুর,রাজবাড়ী,শরীয়তপুর", "চট্টগ্রাম": "চট্টগ্রাম,কক্সবাজার,কুমিল্লা,ফেনী,ব্রাহ্মণবাড়িয়া,চাঁদপুর,নোয়াখালী,লক্ষ্মীপুর,খাগড়াছড়ি,রাঙ্গামাটি,বান্দরবান", "রাজশাহী": "রাজশাহী,নাটোর,নওগাঁ,চাঁপাইনবাবগঞ্জ,পাবনা,সিরাজগঞ্জ,বগুড়া,জয়পুরহাট", "খুলনা": "খুলনা,বাগেরহাট,সাতক্ষীরা,যশোর,ঝিনাইদহ,মাগুরা,নড়াইল,কুষ্টিয়া,চুয়াডাঙ্গা,মেহেরপুর", "বরিশাল": "বরিশাল,পটুয়াখালী,ভোলা,পিরোজপুর,ঝালকাঠি,বরগুনা", "সিলেট": "সিলেট,মৌলভীবাজার,হবিগঞ্জ,সুনামগঞ্জ", "রংপুর": "রংপুর,দিনাজপুর,কুড়িগ্রাম,গাইবান্ধা,লালমনিরহাট,নীলফামারী,পঞ্চগড়,ঠাকুরগাঁও", "ময়মনসিংহ": "ময়মনসিংহ,জামালপুর,শেরপুর,নেত্রকোণা" };
function divOf(d) {
  for (let k in DIVS) if (DIVS[k].split(",").indexOf(d) > -1) return k;
  return "";
}
function distOpts(dv, cur) {
  return (DIVS[dv] ? DIVS[dv].split(",") : []).map(function(d) {
    return "<option" + (d === cur ? " selected" : "") + ">" + d + "</option>";
  }).join("");
}
function distFill(di, dv, cur) {
  if (!di) return;
  di.innerHTML = '<option value="">' + (dv ? "জেলা বেছে নিন" : "আগে বিভাগ বেছে নিন") + "</option>" + distOpts(dv, cur);
  di.value = cur && divOf(cur) === dv ? cur : "";
}
function auGeo(f, dv, di) {
  dv = dv || divOf(di);
  f.dv.value = dv || "";
  distFill(f.di, dv, di);
}
function geoFields(P) {
  let dv = P.div || divOf(P.dist);
  return "<label class='au-f'><span>বিভাগ</span><div class='au-ib'><svg><use href='#pin'/></svg><select id='pf_dv' data-dv autocomplete='off'><option value=''>বিভাগ বেছে নিন</option>" + Object.keys(DIVS).map(function(k) {
    return "<option" + (k === dv ? " selected" : "") + ">" + k + "</option>";
  }).join("") + "</select></div><small class='au-er'></small></label><label class='au-f'><span>জেলা</span><div class='au-ib'><svg><use href='#pin'/></svg><select id='pf_di' data-dep='pf_dv' autocomplete='off'><option value=''>" + (dv ? "জেলা বেছে নিন" : "আগে বিভাগ বেছে নিন") + "</option>" + distOpts(dv, P.dist) + "</select></div><small class='au-er'></small></label>";
}
document.addEventListener("change", function(e) {
  let t2 = e.target;
  if (!t2 || !t2.matches || !t2.matches("select[data-dv]")) return;
  let sc2 = t2.closest("form,.pf-c") || document, di = sc2.querySelector("select[data-dep]");
  distFill(di, t2.value, "");
  if (t2.value && di) setTimeout(function() {
    let o = document.querySelector(".pk-ov.on");
    if (!o && di._b) di._b.click();
  }, 340);
});
let acctSave = function acctSave(a) {
  if (!a.uid) a.uid = newUid();
  if (SMC_DB.accts.indexOf(a) < 0) SMC_DB.accts.push(a);
  reindex();
  dbSave();
}
function acctG(n, e) {
  e = String(e || "").toLowerCase();
  let a = e && ACCS[e];
  if (a) {
    a.ev = true;
    if (!a.name) a.name = n;
  } else a = { uid: newUid(), name: n, email: e, phone: "", dist: "", ev: true, src: "google", created: Date.now() };
  acctSave(a);
  acct = a;
}
let acctMiss = function acctMiss() {
  return !(acct && acct.name && acct.email && acct.phone && acct.dist && acct.cls);
}
function auCp() {
  let f = $("#au-cp"), a = acct, v = $("#au-cpv");
  auSet("cp");
  f.nm.value = a.name || "";
  f.ph.value = a.phone || "";
  f.em.value = a.email || "";
  auGeo(f, a.div, a.dist);
  f.cl.value = a.cls || "";
  f.em.readOnly = !!a.ev;
  v.textContent = a.ev ? "✓ ইমেইল ভেরিফাইড" + (a.src === "google" ? " (Google)" : "") : "";
  v.hidden = !a.ev;
  auTop(0);
}
function auDone(title, msg, id) {
  window.SMC_NEW = 0;
  let ob = document.querySelector("#au-okb span");
  if (ob) ob.textContent = "এগিয়ে যান";
  user = id;
  sessSave();
  setLb("প্রোফাইল");
  if (acctMiss()) {
    auCp();
    return;
  }
  $("#au-main").hidden = true;
  $("#au-ok").hidden = false;
  $("#au-okt").textContent = title;
  $("#au-okp").textContent = msg;
  auTop(0);
}
function auFirst(n) {
  return String(n || "").trim().split(/\s+/)[0] || "";
}
$("#au-okb").onclick = function() {
  auLeave();
  let f = pend && Date.now() - pend.at < 6e4 ? pend.f : null; /* >60 s old continuations are dropped */
  pend = null;
  if (f) setTimeout(f, 120);
  else setTimeout(function() {
    pfOpen("dash");
    if (window.SMC_NEW) {
      window.SMC_NEW = 0;
      pfGo("pr");
    }
  }, 350);
};
$("#au-bk").onclick = function() {
  pend = null;
  auLeave();
};
$$("#au-tabs button").forEach(function(b) {
  b.onclick = function() {
    auGo(b.dataset.m);
  };
});
$$("#au [data-go]").forEach(function(b) {
  b.onclick = function() {
    auGo(b.dataset.go);
  };
});
$$("#au input[type=tel]").forEach(function(i) {
  i.addEventListener("input", function() {
    i.value = auEn(i.value).replace(/\D/g, "").slice(0, 11);
  });
});
$$("#au .au-eye").forEach(function(b) {
  b.onclick = function() {
    let i = b.parentNode.querySelector("input"), sh = i.type === "password";
    i.type = sh ? "text" : "password";
    b.querySelector("use").setAttribute("href", sh ? "#au-eyeoff" : "#au-eye");
    b.setAttribute("aria-label", sh ? "পাসওয়ার্ড লুকান" : "পাসওয়ার্ড দেখান");
  };
});
$$("#au form").forEach(function(f) {
  let c = function(e) {
    let x = e.target.closest(".au-f");
    if (x) x.classList.remove("err");
  };
  f.addEventListener("input", c);
  f.addEventListener("change", c);
});
function auScore(p) {
  let s = 0;
  if (p.length >= 6) s++;
  if (p.length >= 8 && /[a-zA-Z]/.test(p) && /[0-9]/.test(p)) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p) && p.length >= 8) s++;
  if (/[^a-zA-Z0-9]/.test(p) && p.length >= 8) s++;
  return Math.min(4, s);
}
if ($("#au-up [name=pw]")) $("#au-up [name=pw]").addEventListener("input", function(e) {
  let v = e.target.value, s = v ? auScore(v) : 0;
  $("#au-bars").dataset.s = s;
  $("#au-bl").textContent = s ? "পাসওয়ার্ড: " + ["", "দুর্বল", "মোটামুটি", "ভালো", "দারুণ শক্তিশালী"][s] : "";
});
if ($("#au-in")) $("#au-in").addEventListener("submit", function(e) {
  e.preventDefault();
  let f = e.target, id = f.id.value;
  auMsg(f.id);
  auMsg(f.pw);
  let e1 = auBad(f.id, !(auPhone(id) || auMail(id))), e2 = auBad(f.pw, f.pw.value.length < 6);
  if (e1 || e2) {
    (e1 ? f.id : f.pw).focus();
    return;
  }
  let pw = f.pw.value, rm = f.rm ? f.rm.checked : true;
  auBusy(f, true);
  slow(authLogin(id, pw), 800).then(function(r) {
    auBusy(f, false);
    if (r.err) {
      let el = r.f === "id" ? f.id : f.pw;
      auMsg(el, r.err);
      auBad(el, true);
      el.focus();
      return;
    }
    acct = r.a;
    uname = acct.name || "";
    auRm = rm;
    f.pw.value = "";
    auDone("লগইন সফল", "স্বাগতম" + (acct.name ? ", " + auFirst(acct.name) : "") + "! এবার তোমার কোর্সে ফিরে যাও।", acct.phone || acct.email);
  });
});
if ($("#au-up")) $("#au-up").addEventListener("submit", function(e) {
  e.preventDefault();
  let f = e.target;
  auMsg(f.ph);
  auMsg(f.em);
  let E = [auBad(f.nm, f.nm.value.trim().length < 2), auBad(f.ph, !auPhone(f.ph.value)), auBad(f.em, !auMail(f.em.value)), auBad(f.dv, !f.dv.value), auBad(f.di, !f.di.value), auBad(f.cl, !f.cl.value), auBad(f.pw, f.pw.value.length < 6), auBad(f.pw2, !f.pw2.value || f.pw2.value !== f.pw.value), auBad(f.tc, !f.tc.checked)], i = E.indexOf(true);
  if (i > -1) {
    [f.nm, f.ph, f.em, f.dv, f.di, f.cl, f.pw, f.pw2, f.tc][i].focus();
    return;
  }
  let ph0 = auEn(f.ph.value).trim(), em0 = f.em.value.trim().toLowerCase();
  if (ACCS[ph0]) {
    auMsg(f.ph, "এই নম্বরে আগেই অ্যাকাউন্ট আছে — লগইন করুন");
    auBad(f.ph, true);
    f.ph.focus();
    return;
  }
  if (ACCS[em0]) {
    auMsg(f.em, "এই ইমেইলে আগেই অ্যাকাউন্ট আছে — লগইন করুন");
    auBad(f.em, true);
    f.em.focus();
    return;
  }
  auBusy(f, true);
  slow(pwMake(f.pw.value), 900).then(function(p) {
    auBusy(f, false);
    uname = f.nm.value.trim();
    acct = { uid: newUid(), name: uname, email: f.em.value.trim(), phone: ph0, div: f.dv.value, dist: f.di.value.trim(), cls: f.cl.value, ev: false, src: "email", s: p.s, h: p.h, created: Date.now() };
    acctSave(acct);
    auRm = true;
    auDone("অ্যাকাউন্ট তৈরি হয়েছে", "স্বাগতম, " + auFirst(f.nm.value) + "! এবার তোমার প্রোফাইল সম্পূর্ণ করো — স্কুল/কলেজসহ বাকি তথ্য দিলে কোর্স কেনা ও ক্লাসে যুক্ত হওয়া সহজ হবে।", acct.phone);
    window.SMC_NEW = 1;
    let ob = document.querySelector("#au-okb span");
    if (ob) ob.textContent = "প্রোফাইল সম্পূর্ণ করুন";
  });
});
$("#au-cp").addEventListener("submit", function(e) {
  e.preventDefault();
  let f = e.target;
  auMsg(f.ph);
  auMsg(f.em);
  let E = [auBad(f.nm, f.nm.value.trim().length < 2), auBad(f.ph, !auPhone(f.ph.value)), auBad(f.em, !auMail(f.em.value)), auBad(f.dv, !f.dv.value), auBad(f.di, !f.di.value), auBad(f.cl, !f.cl.value)], i = E.indexOf(true);
  if (i > -1) {
    [f.nm, f.ph, f.em, f.dv, f.di, f.cl][i].focus();
    return;
  }
  let ph1 = auEn(f.ph.value).trim(), em1 = f.em.value.trim().toLowerCase(), o1 = ACCS[ph1], o2 = ACCS[em1];
  if (o1 && o1 !== acct) {
    auMsg(f.ph, "এই নম্বরে অন্য অ্যাকাউন্ট আছে");
    auBad(f.ph, true);
    f.ph.focus();
    return;
  }
  if (o2 && o2 !== acct) {
    auMsg(f.em, "এই ইমেইলে অন্য অ্যাকাউন্ট আছে");
    auBad(f.em, true);
    f.em.focus();
    return;
  }
  acct.name = f.nm.value.trim();
  acct.phone = auEn(f.ph.value).trim();
  acct.div = f.dv.value;
  acct.dist = f.di.value.trim();
  acct.cls = f.cl.value;
  if (!acct.ev) acct.email = f.em.value.trim();
  uname = acct.name;
  acctSave(acct);
  pfP = null;
  hdAv();
  $("#au-main").hidden = true;
  $("#au-ok").hidden = false;
  $("#au-okt").textContent = "প্রোফাইল তৈরি হয়েছে";
  $("#au-okp").textContent = "স্বাগতম, " + auFirst(acct.name) + "! এবার কোর্সে এগিয়ে যাও।";
  auTop(0);
});
/* v37: the old Google One-Tap (GIS) loader and its #au-gb handler were removed. The CSP blocks accounts.google.com
   scripts; the only sign-in path is the Supabase redirect installed in the v17 block (/auth/v1/authorize?provider=google). */
/* dashboard (logged-in) */
let uname = "", pfP = null, pfN = null, pfPg = "dash";
let PG = { dash: ["Dashboard", "dashboard", "grid"], co: ["Courses", "all-courses", "book"], cr: ["Enrolled Course", "enrolled", "cap"], ex: ["Exams", "exams", "exam"], od: ["Order History", "orders", "bag"], pr: ["My Profile", "profile", "user"] }, HM = {};
Object.keys(PG).forEach(function(k) {
  HM[PG[k][1]] = k;
});
function esc(s) {
  return String(s).replace(/[&<>"']/g, function(c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function ic(n) {
  return `<svg><use href='#ds-${n}'/></svg>`;
}
function ini(n) {
  let w = String(n).trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0].charAt(0) + w[1].charAt(0) : (w[0] || "S").slice(0, 2)).toUpperCase();
}
function pfInit() {
  if (pfP && pfP.id === user) return;
  let a = acct || {};
  pfP = { id: user, name: a.name || "শিক্ষার্থী", phone: a.phone || "", email: a.email || "", ev: !!a.ev, cls: a.cls || "", school: a.school || "", div: a.div || divOf(a.dist), dist: a.dist || "", joined: new Date(a.created || Date.now()).toLocaleDateString("bn-BD", { month: "long", year: "numeric" }) };
  pfN = a.notif || { cls: true, exam: true, offer: false, sms: true };
}
function pfMiss() {
  let m = [];
  if (!pfP.cls) m.push("ক্লাস / ব্যাচ");
  if (!pfP.school) m.push("স্কুল / কলেজ");
  if (!pfP.phone) m.push("মোবাইল নম্বর");
  if (!pfP.email) m.push("ইমেইল");
  if (!pfP.dist) m.push("জেলা");
  return m.length ? "<div class='pf-c' style='border-color:rgba(255,200,87,.5)'><b>প্রোফাইল অসম্পূর্ণ</b><p class='tx2' style='margin:0.375rem 0 0.75rem'>এখনো বাকি: " + m.join(", ") + "। সম্পূর্ণ করলে কোর্স কেনা ও ক্লাসে যুক্ত হওয়া সহজ হবে।</p><button class='pf-b p' data-a='go' data-p='pr' type='button'>প্রোফাইল সম্পূর্ণ করুন</button></div>" : "";
}
/* PUB = ad-hoc external exams (metadata + link only) and PF_RT = weekly routine rows. Both start EMPTY and are
   filled only from the server (get_public_site / get_my_dashboard); with nothing there the section stays empty. */
let PUB = [];
let PF_RT = [];
let pfData0 = function pfData0() {
  return { courses: [], results: [], pays: [], streak: 0, nt: [] }; /* nothing built in: the real data comes from the server */
}
/* support details for the dashboard cards: ONLY from the server settings (settings.support / settings.contact).
   A value the server does not have is "" and the row / button / card that needs it is simply not drawn. */
function pfSup(pay) {
  let st = (window.SMC_PUBLIC && SMC_PUBLIC.settings) || {}, sp = st.support || {}, ct = st.contact || {};
  let g = function(x) { return x == null ? "" : String(x).trim(); };
  return { phone: g((pay && sp.payment_phone) || sp.phone || ct.phone), email: g(sp.email || ct.email), hours: g(sp.hours || ct.hours), coupon: g((st.dashboard || {}).coupon) };
}
function pfEmpty(t2, m, btn, pg) {
  return `<div class='pf-em'><b>${t2}</b>${m}${btn ? `<br><button class='pf-b p' data-a='go' data-p='${pg === "browse" ? "co" : pg || "cr"}' type='button'>${btn}</button>` : ""}</div>`;
}
function pfPct(a, b) {
  return b ? Math.round(a / b * 100) : 0;
}
let pgDash = function pgDash(D) {
  let tot = 0, dn = 0, today = (new Date()).getDay();
  D.courses.forEach(function(c) {
    dn += c[2];
    tot += c[3];
  });
  let all = pfPct(dn, tot);
  let h = `<h2 class='ds-h'>Dashboard</h2>${pfMiss()}<div class='ds-cards'>` + [["cr", "cap", D.courses.length, "Enrolled Courses"], ["ex", "book", PUB.length, "Exams"], ["od", "clock", D.pays.length, "Order History"]].map(function(c) {
    return `<button class='ds-card' data-a='go' data-p='${c[0]}' type='button'><div class='ds-ci'>${ic(c[1])}</div><b>${c[2]}</b><span>${c[3]}</span></button>`;
  }).join("") + `</div><button class='ds-pb' data-a='go' data-p='co' type='button'>${ic("book")}Browse &amp; Buy Courses</button><button class='ds-pb' data-a='go' data-p='pr' type='button'>${ic("user")}My Profile</button>`;
  h += `<div class='pf-grid two'><div class='pf-c'><h3>সামগ্রিক অগ্রগতি</h3>${D.courses.length ? `<div style='display:flex;align-items:center;gap:1rem;margin-bottom:0.875rem'><div class='pf-big'>${bn(all)}%</div><div style='flex:1'><div class='pf-bar'><i style='width:${all}%'></i></div><small style='color:#52525b;font-size:0.875rem;display:block;margin-top:0.5rem'><svg class='ico'><use href='#i-flame'/></svg>${bn(D.streak)} দিনের স্টাডি স্ট্রিক · ${bn(dn)}/${bn(tot)} ক্লাস</small></div></div><button class='pf-b p' style='width:100%' data-a='cont' type='button'>ক্লাস চালিয়ে যান</button>` : pfEmpty("এখনো কোনো কোর্সে ভর্তি হননি", "প্রথম কোর্স বেছে নিয়ে পড়াশোনা শুরু করুন।", "কোর্স দেখুন", "browse")}</div>
<div class='pf-c'><h3>সাপ্তাহিক ক্লাস রুটিন</h3>${PF_RT.map(function(r) {
    return `<div class='pf-row${r[0] === today ? " today" : ""}'><span><b style='white-space:normal'>${esc(r[3])}</b><small>${esc(r[1])}${r[0] === today ? " · আজ" : ""} · ${esc(r[4])}</small></span><b>${esc(r[2])}</b></div>`;
  }).join("")}<small style='display:block;color:#52525b;font-size:0.8125rem;margin-top:0.625rem'>কোর্সে ভর্তি হলে এই রুটিন আপনার জন্য সক্রিয় হবে।</small></div></div>`;
  return h;
}
/* Enrolled course drill-down: list > course > subject > chapter > lecture */
let crv = { l: 0, t: "a" }, CRD = SMC_DB.crd, CXT = {};
let CXL = {}; /* lecture id -> { t: title, pdf: url, min: minutes } - filled from Supabase */
function cxLt(g, i) {
  return CXL[g] ? esc(CXL[g].t) : "Lecture " + cxP(i + 1);
}
function cxSub(g) {
  let m = CXL[g];
  if (!m) return "ক্লাস নোট";
  return [m.min ? bn(m.min) + " মিনিট" : "", m.pdf ? "PDF নোট" : ""].filter(Boolean).join(" · ");
}
function cxMat(g) {
  let m = CXL[g];
  if (!m) return "<span class='cx-chip'><i>PDF</i>Class notes</span>";
  return m.pdf ? "<a class='cx-chip' style='text-decoration:none' href='" + esc(m.pdf) + "' target='_blank' rel='noopener noreferrer'><i>PDF</i>Class notes</a>" : "<small style='color:#52525b'>এই লেকচারে কোনো ম্যাটেরিয়াল নেই</small>";
}
function cxP(n) {
  return n < 10 ? "0" + n : "" + n;
}
/* banner image on a card thumbnail: class + style fragment (only http/https links reach here) */
function cxImC(u) { return u ? " im" : ""; }
/* v20: real <img> layer for admin-uploaded banners (subject / chapter / lecture / course cards); a broken link just removes itself */
function cxImg(u) { const su = safeUrl(u, { allowDataImage: true }); return su ? "<img class='cx-im' src='" + escapeHtml(su) + "' alt='' loading='lazy' decoding='async' data-fb='rm'>" : ""; }
function cxImS(u) { return u ? ";--im:url(\"" + String(u).replace(/["'()\\\s]/g, function(c) { return "%" + c.charCodeAt(0).toString(16); }) + "\")" : ""; }
/* class video link -> something the page can embed (YouTube, Vimeo, Google Drive preview, direct mp4/webm) */
function cxEmb(u) {
  let x;
  if ((x = u.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i)))
    return { k: "f", u: "https://www.youtube-nocookie.com/embed/" + x[1] + "?rel=0&modestbranding=1&playsinline=1" };
  if ((x = u.match(/^https?:\/\/(?:www\.)?vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?/i)))
    return { k: "f", u: "https://player.vimeo.com/video/" + x[1] + (x[2] ? "?h=" + x[2] : "") };
  if ((x = u.match(/^https?:\/\/drive\.google\.com\/file\/d\/([\w-]+)/i)))
    return { k: "f", u: "https://drive.google.com/file/d/" + x[1] + "/preview" };
 /* v16.2: Facebook video / live (page video link, watch?v=, reel). Short links (fb.watch, /share/) cannot be embedded -> "open link" */
  if ((x = u.match(/^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com(\/[^\/?#\s]+\/videos\/(?:[^\/?#\s]+\/)?\d+)/i)))
    return { k: "f", u: "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent("https://www.facebook.com" + x[1] + "/") + "&show_text=false&t=0" };
  if ((x = u.match(/^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/(?:watch\/?\?(?:[^#\s]*&)?v=|video\.php\?(?:[^#\s]*&)?v=)(\d+)/i)))
    return { k: "f", u: "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent("https://www.facebook.com/watch/?v=" + x[1]) + "&show_text=false&t=0" };
  if ((x = u.match(/^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/reel\/(\d+)/i)))
    return { k: "f", u: "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent("https://www.facebook.com/reel/" + x[1]) + "&show_text=false&t=0" };
  if (/^https?:\/\/[^?#\s]+\.(mp4|webm|ogv|m4v)(\?|#|$)/i.test(u)) return { k: "v", u: u };
  return null;
}
function cxVid(g) {
  let m = CXL[g], e = m && m.vid ? cxEmb(m.vid) : null;
  if (!e) return "<div class='cx-nv'><span>" + (m && m.vid ? "ভিডিওটি এখানে চালানো যাচ্ছে না" : "এই ক্লাসের ভিডিও এখনো যোগ হয়নি") + "</span>"
    + (m && safeUrl(m.vid) ? "<a class='pf-b p' href='" + esc(safeUrl(m.vid)) + "' target='_blank' rel='noopener noreferrer'>ভিডিও খুলুন ↗</a>" : "") + "</div>";
  if (e.k === "f") return "<iframe class='cx-fr' src='" + esc(e.u) + "' title='" + esc(m.t) + "' allow='accelerometer; encrypted-media; picture-in-picture; fullscreen' allowfullscreen referrerpolicy='strict-origin-when-cross-origin'></iframe>";
  return "<video class='cx-fr' src='" + esc(e.u) + "' controls playsinline controlsList='nodownload' preload='metadata'></video>";
}
/* v16.2: live class in the routine tab. Embeddable link (YouTube / Facebook / Vimeo / Drive / mp4) -> player opens inside the page;
   anything else (Zoom, Google Meet, short Facebook links ...) only gets the "open link" button (see liveBtns in tabBody). */
document.addEventListener("click", function(e) {
  let b = e.target && e.target.closest ? e.target.closest("[data-lv]") : null;
  if (!b) return;
  let box = b.parentNode.querySelector(".lv-box");
  if (!box) return;
  if (!box.hidden) { box.hidden = true; box.innerHTML = ""; b.textContent = "▶ লাইভ ক্লাস দেখুন"; return; }
  let u = b.getAttribute("data-lv"), m = /^https?:\/\//i.test(u) ? cxEmb(u) : null;
  if (!m) { window.open(u, "_blank", "noopener,noreferrer"); return; }
  box.innerHTML = m.k === "f"
    ? "<iframe class='lv-fr' src='" + esc(m.u) + "' title='লাইভ ক্লাস' allow='accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen' allowfullscreen referrerpolicy='strict-origin-when-cross-origin'></iframe>"
    : "<video class='lv-fr' src='" + esc(m.u) + "' controls playsinline></video>";
  box.hidden = false; b.textContent = "✕ বন্ধ করুন";
});
let cxD = function cxD(c) {
  let k = crk(c[0]);
  if (!CRD[k]) {
    CRD[k] = {};
    for (let i = 0; i < c[2]; i++) CRD[k][i] = 1;
  }
  return CRD[k];
}
function cxN(o) {
  return Object.keys(o).length;
}
let cxCur = function cxCur(c) {
  let n = c[3], nm = CXT[c[0]] || ["পার্ট ১", "পার্ট ২", "পার্ট ৩", "পার্ট ৪"], S = Math.max(1, Math.min(nm.length, Math.ceil(n / 6))), g = 0, o = [];
  for (let i = 0; i < S; i++) {
    let cnt = Math.floor(n / S) + (i < n % S ? 1 : 0), hc = Math.max(1, Math.ceil(cnt / 3)), H = [];
    for (let j = 0; j < hc; j++) {
      let m = Math.floor(cnt / hc) + (j < cnt % hc ? 1 : 0), L = [];
      for (let k = 0; k < m; k++) L.push(g++);
      H.push(L);
    }
    o.push({ n: nm[i], H, c: cnt });
  }
  return o;
}
function cxBan(k, t2, m, d, n, bg, x, im) {
  let p = pfPct(d, n);
  return `<div class='cx-ban${cxImC(im)}' style='--bg:${bg}'>${cxImg(im)}<small class='cx-k'>${esc(k)}</small><h2>${esc(t2)}</h2><div class='cx-m'>${m}</div><div class='cx-pr'><div class='pf-bar'><i style='width:${p}%'></i></div><b>${bn(d)}/${bn(n)} · ${bn(p)}%</b></div>${x || ""}</div>`;
}
function cxBk() {
  return `<button class='cx-bk' data-a='cxb' type='button'>← Back</button>`;
}
function cxList(C) {
  let t2 = crv.t || "a";
  let rows2 = C.map(function(c, i) {
    let d = cxN(cxD(c)), fin = c[3] > 0 && d >= c[3];
    if (t2 === "a" === fin) return "";
    let p = pfPct(d, c[3]);
    return `<button class='cx-row' data-a='cxo' data-i='${i}' type='button'><div class='cx-th${cxImC(c[7])}' style='--bg:${c[4]}${cxImS(c[7])}'>${cxImg(c[7])}${esc(c[1])}</div><div><span class='cx-og'>${fin ? "Completed" : "Ongoing"}</span><h4 style='margin:0 0 0.25rem;font-size:1.0625rem;line-height:1.4'>${esc(c[5] || c[0])}</h4><small style='color:#52525b'>কোর্স প্রগ্রেস • লেকচার ${bn(d)} / ${bn(c[3])}</small><div class='pf-bar' style='margin-top:0.625rem'><i style='width:${p}%'></i></div></div></button>`;
  }).join("");
  return `<h2 class='ds-h'>My enrolled course</h2><div class='cx-tabs' style='max-width:26.875rem'><button data-a='cxlt' data-t='a' class='${t2 === "a" ? "on" : ""}' type='button'>Active Course</button><button data-a='cxlt' data-t='c' class='${t2 === "c" ? "on" : ""}' type='button'>Completed course</button></div>` + (rows2 || `<div class='pf-c'>${pfEmpty(t2 === "a" ? "কোনো চলমান কোর্স নেই" : "কোনো সম্পন্ন কোর্স নেই", "")}</div>`);
}
let pgCr = function pgCr(D) {
  let C = D.courses;
  if (!C.length) return pgCr0(D);
  let v = crv;
  if (v.l > 0 && !C[v.c]) v = crv = { l: 0, t: "a" };
  if (!v.l) return cxList(C);
  let c = C[v.c], S = cxCur(c), dn = cxD(c), bg = c[4], ttl = c[5] || c[0], tot = c[3], cd = function(L2) {
    return L2.filter(function(g2) {
      return dn[g2];
    }).length;
  };
  if (v.l === 1) {
    let tb = v.tb || "s", av = ["#7a2a3a", "#2a4a7a", "#2a7a5a"].map(function(x, i) {
      return `<u style='background:${x}'>${"SAR"[i]}</u>`;
    }).join("");
    let h = cxBk() + cxBan(c[1], ttl, `<span>${bn(S.length)} বিষয়</span><span>${bn(tot)} লেকচার</span>`, cxN(dn), tot, bg, `<div class='cx-av'>${av}<span>৩ জন মেন্টর</span></div>`, c[7]);
    h += `<div class='cx-2'><button class='cx-lk' data-a='cxrv' type='button'><i class='cx-ic'>★ ৪.৯</i><div><b>রিভিউ দিন</b><br><small>১২০টি রিভিউ — আপনার ও অন্যের</small></div><span>›</span></button></div>`;
    h += `<div class='cx-tabs'>` + [["s", "Subjects"], ["n", "Announcements"], ["r", "Routine"], ["e", "Exams"]].map(function(x) {
      return `<button data-a='cxt' data-t='${x[0]}' class='${tb === x[0] ? "on" : ""}' type='button'>${x[1]}</button>`;
    }).join("") + `</div>`;
    if (tb === "s" || tb === "g") h += (S.length ? "" : `<div class='pf-c'>${pfEmpty("এখনো কোনো বিষয় যুক্ত হয়নি", "কনটেন্ট যুক্ত হলে এখানে দেখা যাবে।")}</div>`) + `<div class='cx-g'>` + S.map(function(s2, i) {
      return `<button class='cx-cd' data-a='cxs' data-i='${i}' type='button'><div class='cx-th${cxImC(s2.B)}' style='--bg:${bg}${cxImS(s2.B)}'>${cxImg(s2.B)}<span class='cx-nb'>${cxP(i + 1)}</span>${esc(s2.n)}</div><div class='cx-bd'><b>${esc(s2.n)}</b><small>${bn(s2.H.length)} অধ্যায় · ${bn(s2.c)} লেকচার</small></div></button>`;
    }).join("") + `</div>`;
    else if (tb === "n") h += D.nt.map(function(n) {
      return `<div class='pf-c' style='margin-bottom:0.625rem'><b style='font-weight:500'>${esc(n[0])}</b><br><small style='color:#52525b'>${esc(n[1])}</small></div>`;
    }).join("") || `<div class='pf-c'>${pfEmpty("কোনো ঘোষণা নেই", "")}</div>`;
    else if (tb === "r") h += PF_RT.map(function(r) {
      return `<div class='pf-c' style='margin-bottom:0.625rem'><b>${esc(r[1])} · ${esc(r[2])}</b><br><small style='color:#52525b'>${esc(r[3])} — ${esc(r[4])}</small></div>`;
    }).join("");
    else if (tb === "e") h += D.results.map(function(r) {
      return `<div class='pf-c' style='margin-bottom:0.625rem'><b style='font-weight:500'>${esc(r[0])}</b><br><small style='color:#52525b'>${bn(r[1])}/${bn(r[2])} · ${esc(r[3])}</small></div>`;
    }).join("") || `<div class='pf-c'>${pfEmpty("কোনো এক্সাম নেই", "")}</div>`;
    return h;
  }
  let s = S[v.s];
  if (v.l === 2) {
    return cxBk() + cxBan(ttl, s.n, `<span>${bn(s.H.length)} অধ্যায়</span><span>${bn(s.c)} লেকচার</span>`, cd([].concat.apply([], s.H)), s.c, bg) + (s.H.length ? "" : `<div class='pf-c'>${pfEmpty("এই বিষয়ে এখনো কোনো অধ্যায় নেই", "")}</div>`) + `<div class='cx-g'>` + s.H.map(function(L2, i) {
      return `<button class='cx-cd' data-a='cxh' data-i='${i}' type='button'><div class='cx-th${cxImC(s.TB && s.TB[i])}' style='--bg:${bg}${cxImS(s.TB && s.TB[i])}'>${cxImg(s.TB && s.TB[i])}<span class='cx-nb'>${cxP(i + 1)}</span>${esc(s.n)}</div><div class='cx-bd'><b>${s.T ? esc(s.T[i]) : "Chapter " + cxP(i + 1)}</b><small>${bn(L2.length)} লেকচার${s.PD ? (s.PD[i] ? " · " + bn(s.PD[i]) + " PDF" : "") : i % 2 ? " · ১ PDF" : ""} · ${bn(cd(L2))}/${bn(L2.length)}</small></div></button>`;
    }).join("") + `</div>`;
  }
  let L = s.H[v.h], cnRaw = s.T ? s.T[v.h] : "Chapter " + cxP(v.h + 1), cn = esc(cnRaw);
  if (v.l === 3) {
    return cxBk() + cxBan(s.n, cnRaw, `<span>${bn(L.length)} লেকচার</span>`, cd(L), L.length, bg) + (L.length ? "" : `<div class='pf-c'>${pfEmpty("এই অধ্যায়ে এখনো কোনো লেকচার নেই", "")}</div>`) + `<div class='cx-g'>` + L.map(function(g2, i) {
      return `<button class='cx-cd' data-a='cxl' data-i='${i}' type='button'><div class='cx-th${cxImC(CXL[g2] && CXL[g2].img)}' style='--bg:${bg}${cxImS(CXL[g2] && CXL[g2].img)}'>${cxImg(CXL[g2] && CXL[g2].img)}<span class='cx-nb'>${cxP(i + 1)}</span>${esc(c[1])}<span class='cx-pl'>▶ ভিডিও</span></div><div class='cx-bd'><b>${cxLt(g2, i)}</b><small>${cxSub(g2)}${dn[g2] ? (cxSub(g2) ? " · " : "") + "✓ সম্পন্ন" : ""}</small></div></button>`;
    }).join("") + `</div>`;
  }
  let g = L[v.k], dd = cd(L), p = pfPct(dd, L.length);
  return cxBk() + `<div class='cx-pw'><div class='cx-main'><div class='cx-vd' style='--bg:${bg}'>${CXL[g] ? cxVid(g) : `<span class='cx-vt'>${esc(c[0])}</span>`}</div>
<div class='pf-c cx-info'><div class='cx-meta'><span>${cn}</span><span>Lecture ${v.k + 1} of ${L.length}</span><span>Video</span></div><h2>${cxLt(g, v.k)}</h2><div class='cx-act'><button class='pf-b ${dn[g] ? "ok" : ""}' data-a='cxm' type='button'>${dn[g] ? "✓ Completed" : "Mark complete"}</button><button class='pf-b p' data-a='cxn' type='button'>Next lecture ›</button></div><div class='cx-mats'><b>Materials</b>${cxMat(g)}</div>${CXL[g] && CXL[g].notes ? `<div class='cx-notes'>${esc(CXL[g].notes)}</div>` : ""}</div></div>
<div class='pf-c cx-plist'><div class='cx-ph'><h3>${cn}</h3><b>${p}%</b></div><div class='cx-pm'>${dd} completed · ${L.length - dd} left</div><div class='pf-bar'><i style='width:${p}%'></i></div><input class='cx-sr' id='cxq' type='search' placeholder='ক্লাস খুঁজুন' aria-label='ক্লাস খুঁজুন'><div id='cxls'>` + L.map(function(x, i) {
    return `<button class='cx-li ${i === v.k ? "on" : ""} ${dn[x] ? "dn" : ""}' data-a='cxl' data-i='${i}' type='button'><span class='d'>${i + 1}</span><b>${cxLt(x, i)}</b>${i === v.k ? `<small>Watching</small>` : ""}</button>`;
  }).join("") + `</div></div></div>`;
}
let cxAct = function cxAct(a, b) {
  let d = b.dataset, v = crv;
  if (a === "cxo") crv = { l: 1, c: +d.i, tb: "s" };
  else if (a === "cxlt") v.t = d.t;
  else if (a === "cxt") v.tb = d.t;
  else if (a === "cxs") crv = { l: 2, c: v.c, s: +d.i };
  else if (a === "cxh") crv = { l: 3, c: v.c, s: v.s, h: +d.i };
  else if (a === "cxl") crv = { l: 4, c: v.c, s: v.s, h: v.h, k: +d.i };
  else if (a === "cxb") {
    if (v.l > 1) v.l--;
    else crv = { l: 0, t: "a" };
    v.pl = false;
  }
  else if (a === "cxrv") {
    toast("রিভিউ দেওয়ার সুবিধা শীঘ্রই চালু হবে");
    return;
  } else if (a === "cxm") {
    let c = pfData().courses[v.c], g = cxCur(c)[v.s].H[v.h][v.k], D = cxD(c);
    if (D[g]) delete D[g];
    else D[g] = 1;
  } else if (a === "cxn") {
    let c2 = pfData().courses[v.c], S = cxCur(c2), H = S[v.s].H;
    if (v.k + 1 < H[v.h].length) v.k++, v.pl = false;
    else if (v.h + 1 < H.length) v.h++, v.k = 0, v.pl = false;
    else if (v.s + 1 < S.length) v.s++, v.h = 0, v.k = 0, v.pl = false;
    else {
      toast("এটি কোর্সের শেষ লেকচার");
      return;
    }
  }
  dbSave();
  pfRender();
  auTop(0);
}
$("#pf").addEventListener("input", function(e) {
  if (e.target.id !== "cxq") return;
  let q = e.target.value.trim().toLowerCase();
  $$("#cxls .cx-li").forEach(function(x) {
    x.hidden = !!q && x.textContent.toLowerCase().indexOf(q) < 0;
  });
});
function pgCr0(D) {
  let h = `<h2 class='ds-h'>Enrolled Course</h2>`;
  return h + (D.courses.length ? `<div class='pf-grid two'>` + D.courses.map(function(c) {
    let p = pfPct(c[2], c[3]);
    return `<div class='pf-c' style='margin:0'><div class='pf-crs'><div class='th' style='background:${c[7] ? "url(\"" + String(c[7]).replace(/["'()\\\s]/g, function(q) { return "%" + q.charCodeAt(0).toString(16); }) + "\") center/cover" : "var(--s1,#f1f1f4)"}'></div><div><h4>${esc(c[5] || c[0])}</h4><div class='pf-bar'><i style='width:${p}%'></i></div><small>${bn(c[2])}/${bn(c[3])} ক্লাস · ${bn(p)}% সম্পন্ন</small><button class='pf-b ${c[2] ? "p" : ""}' data-a='cont' type='button' style='width:100%'>${c[2] ? "ক্লাস চালিয়ে যান" : "শুরু করুন"}</button></div></div></div>`;
  }).join("") + `</div>` : `<div class='pf-c'>${pfEmpty("আপনার কোনো কোর্স নেই", "সব কোর্স দেখুন এবং আজই ভর্তি হোন।", "কোর্স দেখুন", "browse")}</div>`);
}
let pgOd = function pgOd(D) {
  return `<div class='od-c'><h2 class='od-h'>অর্ডার হিস্ট্রি</h2>${D.pays.length ? `<div class='od-w'><table class='od-t'><thead><tr><th>অর্ডার আইডি</th><th>কোর্স</th><th>সময়</th><th>পেমেন্ট</th><th>পরিমাণ</th><th>অবস্থা</th><th>রসিদ</th></tr></thead><tbody>` + D.pays.map(function(x) {
    const f = x[5] === "failed", pd = x[5] === "pending", ps = x[6] || (pd ? "unpaid" : "paid");
    const s1 = "✓ অর্ডার", s2 = ps === "paid" ? "✓ পেমেন্ট যাচাই" : ps === "submitted" ? "◌ পেমেন্ট যাচাই" : ps === "refunded" ? "↺ রিফান্ডেড" : "○ পেমেন্ট যাচাই", s3 = (!f && !pd) ? "✓ কনফার্মড" : f ? "✕ বাতিল" : "○ কনফার্মড";
    const steps = `<div style='font-size:12px;margin-top:4px;color:#52525b'>${s1} → ${s2} → ${s3}</div>`;
    return `<tr><td data-l='অর্ডার আইডি'><b>${esc(x[3])}</b></td><td class='c' data-l='কোর্স'>${esc(x[0])}</td><td data-l='সময়'>${esc(x[4])}</td><td data-l='পেমেন্ট'>${esc(x[2] || "—")}</td><td data-l='পরিমাণ'>৳${bn(x[1])}</td><td data-l='অবস্থা'><span class='od-s ${f ? "f" : ""}'>${f ? "বাতিল" : pd ? (ps === "paid" ? "পেমেন্ট সম্পন্ন" : ps === "submitted" ? "যাচাই চলছে" : "অপেক্ষমাণ") : "কনফার্মড"}</span>${steps}</td><td data-l='রসিদ'><button class='od-d' data-a='inv' data-i='${esc(x[3])}' type='button'>ডাউনলোড ⤓</button></td></tr>`;
  }).join("") + `</tbody></table></div>` : `<div style='padding:1.125rem'>${pfEmpty("কোনো অর্ডার নেই", "কোর্স কিনলে আপনার পেমেন্ট ও রসিদ এখানে থাকবে।", "কোর্স দেখুন", "browse")}</div>`}</div>${pfSup(true).phone ? `<div class='pf-c'><h3>পেমেন্ট সহায়তা</h3><p class='tx2' style='margin:0 0 0.75rem'>টাকা কেটে গেলে ট্রানজেকশন আইডিসহ আমাদের জানান।</p><button class='pf-b p' data-a='call' type='button' style='width:100%'>${esc(pfSup(true).phone)} নম্বরে কল করুন</button></div>` : ""}`;
}
let pgPr = function pgPr(D, P) {
  let f = function(id, l, v, t2, ph, er, ls, ro) {
    return `<label class='au-f'><span>${l}</span><div class='au-ib'><input id='${id}' type='${t2 || "text"}' value='${esc(v)}' placeholder='${ph || ""}' autocomplete='off'${ls ? " list='" + ls + "'" : ""}${ro ? " readonly" : ""}></div><small class='au-er'>${er || ""}</small></label>`;
  }, nt = [["cls", "ক্লাসের রিমাইন্ডার", "লাইভ ক্লাসের আগে নোটিফিকেশন"], ["exam", "এক্সাম আপডেট", "রুটিন ও রেজাল্ট"], ["offer", "অফার ও নতুন কোর্স", "ডিসকাউন্ট ও ঘোষণা"], ["sms", "SMS অ্যালার্ট", "জরুরি নোটিশ মোবাইলে"]], tot = 0, dn = 0;
  D.courses.forEach(function(c) {
    dn += c[2];
    tot += c[3];
  });
  return `<div class='pf-hero'><div class='pf-av' aria-hidden='true'>${esc(ini(P.name))}</div><div class='pf-id'><h1>${esc(P.name)}</h1><p>${esc(P.phone || P.email || user)}${P.phone && P.email ? " · " + esc(P.email) : ""}</p><div class='pf-bd'>${P.ev ? "<span class='vf'>✓ ইমেইল ভেরিফাইড</span>" : ""}<span>${esc(P.cls)}</span><span>সদস্য: ${esc(P.joined)}</span></div></div><div class='pf-act'><button class='pf-b p' data-a='edit' type='button'>প্রোফাইল এডিট</button></div></div>
${pfMiss().replace(/<button.*?<\/button>/, "")}<div class='pf-grid two'><div><div class='pf-c' id='pf-ed'><h3>ব্যক্তিগত তথ্য</h3><div class='pf-2'>${f("pf_nm", "পুরো নাম", P.name, "text", "", "নাম লিখুন")}${f("pf_ph", "মোবাইল নম্বর", P.phone, "tel", "01XXXXXXXXX", "সঠিক মোবাইল নম্বর দিন")}${f("pf_em", "ইমেইল", P.email, "email", "name@email.com", "সঠিক ইমেইল দিন", "", true)}<label class='au-f'><span>ক্লাস / ব্যাচ</span><div class='au-ib'><select id='pf_cl' autocomplete='off'><option value=''>ক্লাস / ব্যাচ বেছে নিন</option>${SMC_BATCHES.map(function(b) {
    return `<option${b === P.cls ? " selected" : ""}>${esc(b)}</option>`;
  }).join("")}</select></div><small class='au-er'></small></label>${f("pf_sc", "স্কুল / কলেজ", P.school, "text", "")}${geoFields(P)}</div><button class='rb f' data-a='savep' type='button'><i><svg><use href='#ck'/></svg></i><span>সেভ করুন</span></button></div>
</div>   <!-- v17: password change removed (Google-only) -->
<div><div class='pf-c'><h3>নোটিফিকেশন</h3>${nt.map(function(n) {
    return `<div class='pf-row'><span>${n[1]}<small>${n[2]}</small></span><label class='pf-sw'><input type='checkbox' data-n='${n[0]}' ${pfN[n[0]] ? "checked" : ""} aria-label='${n[1]}'><i></i></label></div>`;
  }).join("")}</div>
${(pfSup().phone || pfSup().email) ? `<div class='pf-c'><h3>সাপোর্ট</h3>${pfSup().phone ? `<div class='pf-row'><span>কল করুন${pfSup().hours ? `<small>${esc(pfSup().hours)}</small>` : ""}</span><b>${esc(pfSup().phone)}</b></div>` : ""}${pfSup().email ? `<div class='pf-row'><span>ইমেইল</span><b style='white-space:normal;font-size:0.875rem'>${esc(pfSup().email)}</b></div>` : ""}<div class='pf-act' style='margin-top:0.75rem'>${pfSup().phone ? `<button class='pf-b p' data-a='call' type='button'>কল করুন</button>` : ""}${pfSup().email ? `<a class='pf-b' href='mailto:${esc(pfSup().email)}'>ইমেইল করুন</a>` : ""}</div></div>` : ""}
<div class='pf-c' style='border-color:rgba(223,34,50,.4)'><h3>অ্যাকাউন্ট</h3><button class='pf-b' data-a='out' type='button' style='width:100%'>লগআউট করুন</button></div></div></div>`;
}
/* dashboard: Courses (buy) page + sidebar */
let CAT = [];
let dsCat = "all", pfOwnM = SMC_DB.own;
function pfOwn() {
  let k = ukey();
  return pfOwnM[k] || (pfOwnM[k] = []);
}
let pfOwned = function pfOwned(id) {
  return pfOwn().some(function(o) {
    return o.id === id;
  });
}
let pfData = function pfData() {
  let D = pfData0();
  pfOwn().forEach(function(o) {
    let c = CAT.filter(function(x) {
      return x.id === o.id;
    })[0];
    if (!c) return;
    D.courses.push([c.t.split(" – ")[0], c.l, 0, c.n, c.g, c.t]);
    D.pays.push([c.t, o.amt != null ? o.amt : c.p, o.m, o.trx, o.d]);
  });
  D.courses.forEach(function(c) {
    let q = CRD[crk(c[0])];
    if (q) c[2] = Object.keys(q).length;
  });
  (SMC_DB.bo[ukey()] || []).forEach(function(b) {
    D.pays.push([b.t, b.amt, b.m, b.id, b.d, "pending"]);
  });
  return D;
}
function pgCo(D) {
  let FL = [["all", "সব কোর্স"]].concat(SMC_BATCHES.map(function(b) {
    return [b, b];
  })).concat([["own", "আমার কোর্স"]]), mt = function(c, k) {
    return k === "all" || (k === "own" ? pfOwned(c.id) : c.k.indexOf(k) === 0);
  };
  let cnt = function(k) {
    return CAT.filter(function(c) {
      return mt(c, k);
    }).length;
  };
  let list = CAT.filter(function(c) {
    return mt(c, dsCat);
  });
  let sb = `<aside class='co-sb' aria-label='Course filters'><div class='pf-c'><h3>ক্যাটাগরি</h3><div class='co-fl'>` + FL.map(function(f) {
    return `<button type='button' data-a='cat' data-c='${f[0]}' class='${f[0] === dsCat ? "on" : ""}'><span>${f[1]}</span><em>${bn(cnt(f[0]))}</em></button>`;
  }).join("") + `</div></div>${pfSup().coupon ? `<div class='pf-c co-x'><h3>কুপন অফার</h3><p class='tx2' style='margin:0'>${esc(pfSup().coupon)}</p></div>` : ""}${pfSup().phone ? `<div class='pf-c co-x'><h3>সাহায্য লাগবে?</h3>${pfSup().hours ? `<p class='tx2' style='margin:0 0 0.75rem'>${esc(pfSup().hours)}</p>` : ""}<button class='pf-b p' data-a='call' type='button' style='width:100%'>${esc(pfSup().phone)}</button></div>` : ""}</aside>`;
  let cards = list.length ? list.map(function(c) {
    let ow = pfOwned(c.id);
    return `<article class='co-cd'><div class='co-bn${c.img ? " im" : ""}' style='background:linear-gradient(135deg,${c.g})'>${cxImg(c.img)}${ow || !c.off ? "" : `<span class='co-of'>${bn(c.off)}% OFF</span>`}<small>${c.l}</small><h4>${c.h}<b>${c.b}</b></h4></div><div class='co-bd'><small>${c.k}</small><h4>${esc(c.t)}</h4><div class='co-pr'>${ow ? `<span class='pf-tg'>ভর্তি আছে</span>` : `<s>৳${bn(c.o)}</s><b>৳${bn(c.p)}</b>`}<span class='co-en'>${bn(c.en)} জন</span></div>${ow ? `<button class='pf-b p' data-a='cont' type='button'>ক্লাস চালিয়ে যান</button>` : `<button class='pf-b p' data-a='buyc' data-i='${c.id}' type='button'>কোর্সটি কিনুন</button>`}</div></article>`;
  }).join("") : `<div class='pf-c' style='grid-column:1/-1'>${pfEmpty("কোনো কোর্স নেই", "এই ক্যাটাগরিতে এখনো কোনো কোর্স যুক্ত হয়নি।")}</div>`;
  return `<h2 class='ds-h'>Courses</h2><p class='ds-sub'>পছন্দের কোর্স বেছে নিন এবং সরাসরি এখান থেকেই কিনুন।</p><div class='co-lay'>${sb}<div class='co-g'>${cards}</div></div>`;
}
let pfRender = function pfRender() {
  try {
  pfInit();
  let D = pfData(), P = pfP;
  $("#ds-t").textContent = PG[pfPg][0];
  $("#ds-nav").innerHTML = Object.keys(PG).map(function(k) {
    return `<a href='#${PG[k][1]}' data-a='go' data-p='${k}' class='${k === pfPg ? "on" : ""}' ${k === pfPg ? "aria-current='page'" : ""}>${ic(PG[k][2])}<span>${PG[k][0]}</span></a>`;
  }).join("");
  $("#ds-av").textContent = ini(P.name);
  hdAv();
  $("#ds-dot").hidden = !D.nt.length;
  try {
    let _s = $(".hd .logo img").src;
    $("#ds-logo").src = _s;
    $("#ds-tlogo").src = _s;
  } catch (x) {
  }
  $("#ds-pg").innerHTML = { dash: pgDash, co: pgCo, cr: pgCr, ex: function(d, p) { return window.pgEx ? window.pgEx(d, p) : ""; }, od: pgOd, pr: pgPr }[pfPg](D, P);
  try {
    let _on = $("#ds-pg .co-fl .on");
    if (_on && _on.scrollIntoView) _on.scrollIntoView({ block: "nearest", inline: "center" });
  } catch (x) {
  }
  } catch (err) { /* v40: never leave the student on a blank screen (body.pf hides the whole site) */
    try { console.error("pfRender", err); } catch (e) {}
    try { let _l = $(".hd .logo img").src; $("#ds-logo").src = _l; $("#ds-tlogo").src = _l; } catch (e) {}
    try {
      $("#ds-pg").innerHTML = "<div class='pf-c'><h3>ড্যাশবোর্ড লোড করা যায়নি</h3><p class='tx2'>কিছুক্ষণ পরে আবার চেষ্টা করুন।</p><p><a class='rb f' href='./'>হোমে ফিরে যান</a></p></div>";
    } catch (e) {}
  }
}
function dsSide(o) {
  $("#ds-sb").classList.toggle("o", o);
  $("#ds-ov").classList.toggle("o", o);
}
function pfSet(pg) {
  pfPg = PG[pg] ? pg : "dash";
  try {
    let hh = "#" + PG[pfPg][1];
    if (location.hash !== hh) location.hash = PG[pfPg][1];
  } catch (x) {
  }
}
let pfGo = function pfGo(pg) {
  dsSide(false);
  pfPg = PG[pg] ? pg : "dash";
  pfRender();
  auTop(0);
  pfSet(pfPg);
}
let pfOpen = function pfOpen(pg) {
  if (!user) {
    pend = { f: function() {
      pfOpen(pg);
    }, at: Date.now() }; /* timestamped continuation */
    loginSheet("in");
    return;
  }
  let b = document.body;
  pfPg = PG[pg] ? pg : "dash";
  if (!b.classList.contains("pf")) {
    auY = window.scrollY;
    try {
      t(false);
    } catch (x) {
    }
    closeAll();
    b.classList.add("pf");
    $("#pf").hidden = false;
  }
  dsSide(false);
  pfRender();
  auTop(0);
  pfSet(pfPg);
}
let pfClose = function pfClose(skip) {
  let b = document.body;
  if (!b.classList.contains("pf")) return;
  dsSide(false);
  b.classList.remove("pf");
  $("#pf").hidden = true;
  auTop(auY);
  if (!skip) {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (x) {
    }
  }
}
function profile() {
  pfOpen("dash");
}
let pfRoute = function pfRoute() {
  let pg = HM[location.hash.slice(1)];
  if (pg) {
    if (user) {
      if (!document.body.classList.contains("pf")) pfOpen(pg);
      else if (pg !== pfPg) {
        pfPg = pg;
        dsSide(false);
        pfRender();
        auTop(0);
      }
    } else {
      try {
        history.replaceState(null, "", location.pathname + location.search);
      } catch (x) {
      }
      loginSheet("in");
      pend = { f: function() {
        pfOpen(pg);
      }, at: Date.now() }; /* timestamped continuation */
    }
  } else pfClose(true);
}
function pfOut() {
  sessClear();
  crv = { l: 0, t: "a" };
  pend = null;
  user = null;
  uname = "";
  pfP = null;
  acct = null;
  setLb("লগইন");
  pfClose();
  toast("লগআউট হয়েছে");
}
$("#pf").addEventListener("input", function(e) {
  let x = e.target.closest(".au-f");
  if (x) x.classList.remove("err");
  if (e.target.type === "tel") e.target.value = auEn(e.target.value).replace(/\D/g, "").slice(0, 11);
});
$("#pf").addEventListener("change", function(e) {
  let n = e.target.dataset && e.target.dataset.n;
  if (n) {
    pfN[n] = e.target.checked;
    if (acct) {
      acct.notif = pfN;
      acctSave(acct);
    }
    toast("নোটিফিকেশন আপডেট হয়েছে");
  }
});
$("#ds-ov").onclick = function() {
  dsSide(false);
};
document.addEventListener("keydown", function(e) {
  if (e.key === "Escape") dsSide(false);
});
$("#pf").addEventListener("click", function(e) {
  let b = e.target.closest("[data-a]");
  if (!b) return;
  let a = b.dataset.a;
  if (b.tagName === "A") e.preventDefault();
  if (a === "go") {
    if (b.dataset.p === "cr") crv = { l: 0, t: "a" };
    pfGo(b.dataset.p);
  } else if (a.slice(0, 2) === "cx") {
    cxAct(a, b);
  } else if (a === "cat") {
    dsCat = b.dataset.c;
    pfRender();
  } else if (a === "menu") dsSide(true);
  else if (a === "close") dsSide(false);
  else if (a === "prof") pfGo("pr");
  else if (a === "site") {
    pfClose();
    auTop(0);
  } else if (a === "bell") {
    let N = pfData().nt;
    openSheet("Notifications", N.length ? N.map(function(n3) {
 /* notice texts can come from the database - always escape before innerHTML */
      return `<div class='row'><b style='font-weight:500'>${esc(n3[0])}</b><span>${esc(n3[1])}</span></div>`;
    }).join("") : `<p class='tx2'>কোনো নতুন নোটিফিকেশন নেই।</p>`);

  } else if (a === "out") {
    pfOut();
  } else if (a === "browse") {
    pfGo("co");
  } else if (a === "cont") {
    toast("ক্লাস প্লেয়ার শীঘ্রই যুক্ত হবে");
  } else if (a === "exam") {
    toast("এক্সটার্নাল এক্সামের লিংক অ্যাডমিন প্যানেলে যোগ করা হয়");
  } else if (a === "inv") {
    const oid = b && b.getAttribute("data-i");
    const ord = (pfData().pays || []).filter((p) => p[3] === oid)[0];
    if (!ord) return toast("অর্ডার তথ্য পাওয়া যায়নি");
    const ok = openPrintableInvoice({
      title: "Invoice " + ord[3],
      heading: "পেমেন্ট রসিদ / Invoice",
      subtitle: "Order ID: " + ord[3],
      rows: [
        ["আইটেম", ord[0]],
        ["সময়", ord[4]],
        ["মাধ্যম", ord[2] || "—"],
        ["পরিমাণ", "৳" + bn(ord[1])],
        ["পেমেন্ট স্ট্যাটাস", ord[6] === "paid" ? "পেমেন্ট সম্পন্ন" : ord[6] === "submitted" ? "যাচাই চলছে" : ord[6] === "refunded" ? "রিফান্ডেড" : "অপরিশোধিত"],
        ["অর্ডার স্ট্যাটাস", ord[5] === "failed" ? "বাতিল" : ord[5] === "pending" ? "অপেক্ষমাণ" : "কনফার্মড"]
      ]
    });
    if (!ok) return toast("পপ-আপ ব্লক করা আছে — অনুগ্রহ করে অনুমতি দিন");
  } else if (a === "call") {
    if (SMC_PH.phone) location.href = "tel:" + SMC_PH.phone.replace(/[\s()-]/g, "");
    else toast("সাপোর্ট নম্বর এখনো যুক্ত হয়নি");
  } else if (a === "edit") {
    let ed = $("#pf-ed");
    ed.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(function() {
      $("#pf_nm").focus({ preventScroll: true });
    }, 350);
  } else if (a === "savep") {
    auMsg($("#pf_ph"));
    auMsg($("#pf_em"));
    let nm = $("#pf_nm"), ph = $("#pf_ph"), em = $("#pf_em"), E = [auBad(nm, nm.value.trim().length < 2), auBad(ph, !auPhone(ph.value)), auBad(em, !auMail(em.value)), auBad($("#pf_di"), $("#pf_di").value.trim().length < 2)], i = E.indexOf(true);
    if (i > -1) {
      [nm, ph, em, $("#pf_di")][i].focus();
      return;
    }
    let ph2 = auEn(ph.value).trim(), em2 = em.value.trim().toLowerCase(), x1 = ACCS[ph2], x2 = ACCS[em2];
    if (x1 && x1 !== acct) {
      auMsg(ph, "এই নম্বরে অন্য অ্যাকাউন্ট আছে");
      auBad(ph, true);
      ph.focus();
      return;
    }
    if (x2 && x2 !== acct) {
      auMsg(em, "এই ইমেইলে অন্য অ্যাকাউন্ট আছে");
      auBad(em, true);
      em.focus();
      return;
    }
    let oe = (acct && acct.email || "").toLowerCase();
    pfP.name = nm.value.trim();
    pfP.phone = auEn(ph.value).trim();
    pfP.email = em.value.trim();
    pfP.cls = $("#pf_cl").value.trim();
    pfP.school = $("#pf_sc").value.trim();
    pfP.div = $("#pf_dv").value;
    pfP.dist = $("#pf_di").value.trim();
    uname = pfP.name;
    if (acct) {
      if (oe && oe !== em2 && acct.ev) {
        acct.ev = false;
        pfP.ev = false;
      }
      acct.school = pfP.school;
      acct.name = pfP.name;
      acct.phone = pfP.phone;
      acct.email = pfP.email;
      acct.div = pfP.div;
      acct.dist = pfP.dist;
      acct.cls = pfP.cls;
      acctSave(acct);
    }
    pfRender();
    auTop(0);
    toast("প্রোফাইল সেভ হয়েছে");
  } else if (a === "savepw") {
    let o = $("#pw_o"), n = $("#pw_n"), c = $("#pw_c"), hp = !!(acct && acct.h);
    auMsg(o);
    auMsg(n);
    let E2 = [auBad(o, hp && o.value.length < 6), auBad(n, n.value.length < 6), auBad(c, !c.value || c.value !== n.value)], j = E2.indexOf(true);
    if (j > -1) {
      [o, n, c][j].focus();
      return;
    }
    let bt = b;
    bt.disabled = true;
    (hp ? pwCheck(acct, o.value) : Promise.resolve(true)).then(function(ok) {
      if (!ok) {
        bt.disabled = false;
        auMsg(o, "বর্তমান পাসওয়ার্ড ভুল");
        auBad(o, true);
        o.focus();
        return;
      }
      if (hp && n.value === o.value) {
        bt.disabled = false;
        auMsg(n, "নতুন পাসওয়ার্ড আগেরটির মতো হতে পারবে না");
        auBad(n, true);
        n.focus();
        return;
      }
      return pwMake(n.value).then(function(p) {
        acct.s = p.s;
        acct.h = p.h;
        acct.fail = 0;
        acct.lk = 0;
        acctSave(acct);
        bt.disabled = false;
        toast(hp ? "পাসওয়ার্ড পরিবর্তন হয়েছে" : "পাসওয়ার্ড সেট হয়েছে");
        pfRender();
      });
    });
  }
});
$("#dpf").addEventListener("click", function(e) {
  e.preventDefault();
  t(false);
  pfOpen("dash");
});
/* home page + routing */
function navOn() {
  let b = document.body, ck = document.getElementById("ckp");
  let c = (b.classList.contains("au") || b.classList.contains("pf") || (ck && !ck.hidden)) ? "" : b.classList.contains("abt") ? "#about" : b.classList.contains("rtn") ? "#routine" : b.classList.contains("bkp") || b.classList.contains("pdp") ? "#books" : b.classList.contains("cpg") ? "#courses" : (location.hash === "#teachers" || location.hash === "#contact") ? location.hash : "#home";
  $$(".tn a").forEach(function(a) {
    if (c && a.getAttribute("href") === c) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}
function goC() {
  if (location.hash === "#courses") auTop(0);
  else location.hash = "courses";
}
function goHome() {
  let b = document.body;
  if (b.classList.contains("cpg") || b.classList.contains("bkp") || b.classList.contains("abt") || b.classList.contains("rtn") || b.classList.contains("pdp")) {
    try {
      history.pushState(null, "", location.pathname + location.search);
    } catch (x) {
    }
    if (/^#(courses|books|published-books|upcoming-books)$/.test(location.hash)) {
      try {
        history.replaceState(null, "", "#home");
      } catch (x) {
        try {
          location.hash = "home";
        } catch (y) {
        }
      }
    }
    b.classList.remove("cpg");
    b.classList.remove("bkp");
    b.classList.remove("abt");
    b.classList.remove("rtn");
    b.classList.remove("pdp");
    auTop(0);
    navOn();
  } else scrollTo({ top: 0, behavior: "smooth" });
}
function csRoute() {
  let h = location.hash, b = document.body, was = b.classList.contains("cpg"), e;
  if (h === "#courses" || h.indexOf("#course-") === 0) {
    b.classList.add("cpg");
    if (!was) auTop(0);
  } else if (!h || h === "#home" || h === "#top") {
    b.classList.remove("cpg");
    if (was) auTop(0);
  } else if ((e = document.getElementById(h.slice(1))) && $("#home").contains(e)) {
    b.classList.remove("cpg");
    if (was) setTimeout(function() {
      e.scrollIntoView();
    }, 0);
  }
  navOn();
}
(function() {
  let M = function(a, f) {
    return a.map(f).join("");
  }, I = function(n) {
    return '<i><svg><use href="#' + n + '"/></svg></i>';
  };
  window.smcRenderBatches(); /* v19: home chips + drawer submenu + class dropdowns come from one renderer */
    let r = PF_RT.filter(function(x) {
    return x[0] === (new Date()).getDay();
  })[0];
  $("#htx").textContent = r ? r[2] + " — " + r[3] : "আজ লাইভ ক্লাস নেই।";
})();
sessRestore();
addEventListener("hashchange", csRoute);
csRoute();
addEventListener("hashchange", pfRoute);
addEventListener("hashchange", auRoute);
auRoute();
pfRoute();
/* external links: paste your real URLs here (empty = "coming soon" message) */
let EXT = { "Facebook": "", "YouTube": "", "Instagram": "", "TikTok": "", "App Store": "", "Google Play": "" };
$$("footer .so a,footer .apb").forEach(function(a) {
  let k = a.getAttribute("aria-label") || (a.textContent.indexOf("App Store") > -1 ? "App Store" : "Google Play"), u = EXT[k];
  if (u) {
    a.href = u;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  } else if (a.classList.contains("apb")) {
    a.style.display = "none"; /* no store link yet: hide the badge instead of a dead button */
  }
});
(function () {
  let ap = document.querySelector("footer .ap");
  if (ap && ![].some.call(ap.querySelectorAll(".apb"), function (a) { return a.style.display !== "none"; })) {
    ap.style.display = "none";
    let h = ap.previousElementSibling;
    if (h && h.tagName === "H4") h.style.display = "none";
  }
})();
/* contact button is hidden on the gateway page (#pay); transient sheets close on route change */
function fabHash() {
  document.body.classList.toggle("no-fab", /^#pay(?![A-Za-z0-9_-])/.test(location.hash));
  if ((shE && shE.classList.contains("o")) || (srE && srE.classList.contains("o"))) {
    try { closeAll(); } catch (e) {}
  }
}
addEventListener("hashchange", fabHash);
fabHash();
/* logo: top of home scrolls up; drawer logo closes the menu */
$$(".hd .logo").forEach(function(a) {
  a.addEventListener("click", function() {
    if (!document.body.className.trim()) window.scrollTo({ top: 0, behavior: "smooth" });
  });
});
$$("#dr .logo").forEach(function(a) {
  a.addEventListener("click", function() {
    t(false);
  });
});
/* BOOKS PAGE (বইসমূহ) */
/* Edit this list to change books: st 'pub' = published, 'soon' = upcoming. Prices are in Taka. */
let BOOKS = []; /* the book list comes ONLY from the server (get_public_site); none built in */
let BKCATS = ["সব"], bkTab = "all", bkCat = "সব", bkQ = "";
/* categories come from the real books (+ the batches list) - nothing hardcoded */
let BKH = { "#books": "all", "#published-books": "pub", "#upcoming-books": "soon" }, BKT = { all: "#books", pub: "#published-books", soon: "#upcoming-books" };
function BK(id) {
  return BOOKS.filter(function(b) {
    return b.id === id;
  })[0];
}
function bkCover(b) {
 /* B-01: real cover image (Admin → Books → cover upload) when present; gradient fallback otherwise */
  let img = b.cv ? '<img class="bk-img" src="' + esc(b.cv) + '" alt="' + esc(b.t) + '" loading="lazy">' : "";
  return '<div class="bk-cv' + (b.cv ? " has-img" : "") + '" style="--a:' + safeCssColor(b.a) + ";--b:" + safeCssColor(b.b) + '">' + img + '<small>SHAFIK<br>MATH CARE</small><h3>' + esc(b.t) + "<b>" + esc(b.s) + "</b></h3><em>" + b.sym + "</em></div>";
}
function bkCard(b) {
  let soon = b.st === "soon", oos = !soon && b.stk === 0;
  return '<article class="bk-c"><div class="bk-cw" data-open="' + b.id + '" tabindex="0" role="button" aria-label="' + esc(b.t) + ' — বিস্তারিত">' + bkCover(b) + (soon ? '<span class="bk-bd soon">আসন্ন</span>' : oos ? '<span class="bk-bd soon">স্টক শেষ</span>' : b.tag ? '<span class="bk-bd">' + b.tag + "</span>" : "") + '</div><div class="bk-i"><h3 class="bk-t" data-open="' + b.id + '">' + esc(b.t) + '<small class="bk-sub">' + esc(b.s) + '</small></h3><p class="bk-a">' + esc(b.au) + (b.cat ? " · " + esc(b.cat) : "") + "</p>" + (soon ? '<p class="bk-pr"><span class="bk-ss">শীঘ্রই আসছে</span></p>' : (b.rt > 0 ? '<div class="bk-rt">★ ' + bn(b.rt) + " <span>(" + bn(b.rv) + ')</span></div>' : "") + '<p class="bk-pr"><b>৳' + bn(b.p) + "</b>" + (b.o > b.p ? "<s>৳" + bn(b.o) + "</s>" : "") + "</p>") + '</div><button type="button" class="bk-b' + ((soon || oos) ? " o" : "") + '" data-act="' + (soon ? "notify" : oos ? "oos" : "buy") + '" data-id="' + b.id + '"' + (oos ? " disabled" : "") + '>' + (soon ? "প্রকাশ হলে জানাও" : oos ? "স্টক শেষ" : "অর্ডার করুন") + "</button></article>";
}
function bkList() {
  let q = bkQ.trim().toLowerCase();
  return BOOKS.filter(function(b) {
    return (bkTab === "all" || b.st === bkTab) && (bkCat === "সব" || b.cat === bkCat) && (!q || (b.t + " " + b.s + " " + b.au + " " + b.cat).toLowerCase().indexOf(q) > -1);
  });
}
function bkRender() {
  let l = bkList();
  $("#bk-g").innerHTML = l.map(bkCard).join("");
  $("#bk-n").textContent = bn(l.length) + "টি বই";
  $("#bk-e").hidden = l.length > 0;
  $$("#bk-tabs button").forEach(function(b) {
    let on = b.dataset.t === bkTab;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on);
  });
  $("#bk-ch").innerHTML = BKCATS.map(function(c) {
    return '<button type="button" class="' + (c === bkCat ? "on" : "") + '" data-c="' + smcEsc(c) + '" aria-pressed="' + (c === bkCat) + '">' + smcEsc(c) + "</button>";
  }).join("");
}
function bkRoute() {
  let b = document.body, m = BKH[location.hash], was = b.classList.contains("bkp");
  if (m) {
    b.classList.remove("cpg");
    b.classList.add("bkp");
    bkTab = m;
    bkRender();
    if (!was) auTop(0);
  } else {
    b.classList.remove("bkp");
    if (was) {
      let h = location.hash, e = h.length > 1 && document.getElementById(h.slice(1));
      if (e && $("#home").contains(e)) setTimeout(function() {
        e.scrollIntoView();
      }, 0);
      else if (!h || h === "#home" || h === "#top") auTop(0);
    }
  }
  navOn();
}
function bkGo(h) {
  if (location.hash !== h) {
    try {
      history.pushState(null, "", h);
    } catch (x) {
      try {
        location.hash = h;
        return;
      } catch (y) {
      }
    }
  }
  csRoute();
  bkRoute();
  abRoute();
}
$("#bk-tabs").addEventListener("click", function(e) {
  let b = e.target.closest("button");
  if (!b) return;
  bkTab = b.dataset.t;
  try {
    history.replaceState(null, "", BKT[bkTab]);
  } catch (x) {
  }
  bkRender();
});
$("#bk-ch").addEventListener("click", function(e) {
  let b = e.target.closest("button");
  if (!b) return;
  bkCat = b.dataset.c;
  bkRender();
});
$("#bk-q").addEventListener("input", function() {
  bkQ = this.value;
  bkRender();
});
$("#bk-r").onclick = function() {
  bkQ = "";
  bkCat = "সব";
  bkTab = "all";
  $("#bk-q").value = "";
  try {
    history.replaceState(null, "", BKT.all);
  } catch (x) {
  }
  bkRender();
};
$("#bk-g").addEventListener("click", function(e) {
  let a = e.target.closest("[data-act]");
  if (a) {
    a.dataset.act === "buy" ? goBook(a.dataset.id) : bkNotify(a.dataset.id);
    return;
  }
  let o = e.target.closest("[data-open]");
  if (o) bkDetail(o.dataset.open);
});
$("#bk-g").addEventListener("keydown", function(e) {
  if (e.key !== "Enter" && e.key !== " ") return;
  let o = e.target.closest("[data-open]");
  if (o && o === e.target) {
    e.preventDefault();
    bkDetail(o.dataset.open);
  }
});
/* PF-A7: the old in-page detail sheet and the quick-order sheet (bkOrder) were removed.
   bkDetail is the goBook() redirect defined later (window.bkDetail), so every card click now
   opens the real book page, where "এখনই কিনুন" places a REAL order through create_book_order(). */
function bkNotify(id) {
  let b = BK(id);
  if (!b) return;
  let live = (function() { let c = window.SMC_CONFIG || {}; return !!(c.url && c.anonKey); })();
  openSheet(
    "বইটি এলে জানাব",
    '<div class="bk-os"><div class="bk-mini" style="--a:' + b.a + ";--b:" + b.b + '"><em>' + b.sym + "</em></div><div><b>" + esc(b.t) + "</b><small>" + esc(b.s) + '</small><span class="bk-op">শীঘ্রই আসছে</span></div></div>' + ptx("বইটি প্রকাশ হলে সবার আগে তোমাকে জানাব। মোবাইল নম্বর দাও।") + fld("bk-nt", "মোবাইল নম্বর", "tel", "01XXXXXXXXX", "সঠিক নম্বর দিন") + '<button type="button" class="rb f" id="bk-ng"><i><svg><use href="#ar"/></svg></i><span>আমাকে জানাও</span></button>',
    function() {
      let i = $("#bk-nt");
      i.value = acct && acct.phone || "";
      i.addEventListener("input", function() {
        i.value = auEn(i.value).replace(/\D/g, "").slice(0, 11);
      });
      $("#bk-ng").onclick = function() {
        if (!/^01[3-9][0-9]{8}$/.test(i.value.trim())) return bad("bk-nt");
        let ph = i.value.trim(), btn = this, lbl = btn.innerHTML;
        spin(btn);
 /* PF-A6 (live): store the number for real - join_book_waitlist (sql/step27) */
        let c = window.SMC_CONFIG, h = { apikey: c.anonKey, "Content-Type": "application/json" };
        if (/^eyJ/.test(c.anonKey)) h.Authorization = "Bearer " + c.anonKey;
        let ac = "AbortController" in window ? new AbortController() : null, to = setTimeout(function() { if (ac) ac.abort(); }, 15000);
        fetch(String(c.url).replace(/\/+$/, "") + "/rest/v1/rpc/join_book_waitlist", {
          method: "POST", headers: h, body: JSON.stringify({ p_book: id, p_phone: ph }),
          signal: ac ? ac.signal : undefined, cache: "no-store"
        }).then(function(r) {
          clearTimeout(to);
          return r.json().catch(function() { return null; }).then(function(d) { return { ok: r.ok, d: d }; });
        }).catch(function() { clearTimeout(to); return { ok: false, d: null, net: true }; })
          .then(function(res) {
            let d = res && res.d;
            if (res && res.ok && (!d || d.ok !== false)) { /* d.okfalse → server-side rejection (rate limit, bad phone) */
              let dup = d && d.already === true;
              okView(dup ? "আগেই জানিয়েছেন!" : "ধন্যবাদ!", b.t + " প্রকাশ হলে " + (dup ? "এই নম্বরে আগেই জানানো হয়েছে।" : "তোমাকে জানানো হবে।"), "ঠিক আছে");
            } else {
              if (btn) { btn.disabled = false; btn.innerHTML = lbl; }
              let m = (d && (d.message || d.msg)) || "";
              toast(m || (res && res.net ? "ইন্টারনেট সমস্যা, আবার চেষ্টা করুন" : "এখন সম্ভব হচ্ছে না, একটু পরে চেষ্টা করুন"));
            }
          });
      };
    }
  );
}
/* search overlay: books are searchable too */
BOOKS.forEach(function(b) {
  items.push([b.t + " — " + b.s, b.st === "soon" ? "আসন্ন বই" : "বই — ৳" + bn(b.p), "mi-book", "bk:" + b.id]);
});
/* view switching for courses / home / books links, even if the address already matches */
let VW = { "#courses": "cpg", "#books": "bkp", "#published-books": "bkp", "#upcoming-books": "bkp", "#home": "" };
document.addEventListener("click", function(e) {
  let a = e.target.closest("a");
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  let h = a.getAttribute("href");
  if (!(h in VW)) return;
  let b = document.body;
  if (b.classList.contains("au") || b.classList.contains("pf")) return;
  let cur = b.classList.contains("bkp") ? "bkp" : b.classList.contains("cpg") ? "cpg" : "";
  if (cur === VW[h] && (!BKH[h] || BKH[h] === bkTab)) return;
  e.preventDefault();
  bkGo(h);
});
let PGV = { "#about": "abt", "#routine": "rtn" };
function abGo(h) {
  h = h || "#about";
  if (location.hash !== h) {
    try {
      history.pushState(null, "", h);
    } catch (x) {
      try {
        location.hash = h.slice(1);
      } catch (y) {
      }
    }
  }
  abRoute();
}
document.addEventListener("click", function(e) {
  let a = e.target.closest && e.target.closest("a"), h = a && a.getAttribute("href");
  if (!a || !PGV[h] || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  abGo(h);
});
function rtBuild() {
  let td = (new Date()).getDay(), R = PF_RT.some(function(r) {
    return r[0] === 5;
  }) ? PF_RT.slice() : PF_RT.concat([[5, "শুক্র", "লাইভ ক্লাস নেই", "রেকর্ডেড ক্লাস দেখার দিন", "বিরতি"]]), t2 = R.filter(function(r) {
    return r[0] === td;
  })[0];
  $("#rt-wk").innerHTML = R.map(function(r) {
    let on = r[0] === td;
    return '<div class="rt-d' + (on ? " on" : "") + '"><span class="rt-n">' + r[1] + (on ? "<em>আজ</em>" : "") + "</span><b>" + r[3] + "</b><small>" + r[4] + "</small><time>" + r[2] + "</time></div>";
  }).join("");
  $("#rt-today").innerHTML = t2 && td !== 5 ? '<small><i class="rt-dot"></i>আজকের ক্লাস</small><b>' + t2[3] + "</b><span>" + t2[1] + " · " + t2[2] + " · " + t2[4] + "</span>" : "<small>আজকের ক্লাস</small><b>আজ লাইভ ক্লাস নেই</b>";
}
function abRoute() {
  let b = document.body, c = PGV[location.hash], cur = b.classList.contains("abt") ? "abt" : b.classList.contains("rtn") ? "rtn" : "";
  if (c) {
    b.classList.remove("cpg");
    b.classList.remove("bkp");
    if (c !== cur) {
      if (cur) b.classList.remove(cur);
      b.classList.add(c);
      try {
        closeAll();
      } catch (x) {
      }
      auTop(0);
    }
    if (c === "rtn") rtBuild();
  } else if (cur) {
    b.classList.remove(cur);
    let h = location.hash, e = h.length > 1 && document.getElementById(h.slice(1));
    if (e && $("#home").contains(e)) setTimeout(function() {
      e.scrollIntoView();
    }, 0);
    else auTop(0);
  }
  navOn();
}
addEventListener("hashchange", abRoute);
abRoute();
addEventListener("hashchange", bkRoute);
bkRoute();

/* Step 12: footer, About contact rows, call / mail buttons, social + app links and the floating chat links
   are drawn from settings.contact (RPC get_public_site). The page itself holds no
   phone, address, e-mail or footer text: the elements start hidden and appear only when the setting has a value. */
(function() {
  "use strict";
  function S(x) { return x == null ? "" : String(x); }
  function $1(sel) { return document.querySelector(sel); }
  function QA(sel) { return [].slice.call(document.querySelectorAll(sel)); }
  function url(u) { u = S(u).trim(); return /^(https?:\/\/|tel:|mailto:)/i.test(u) ? u : ""; }
  function show(el, on) { if (el) el.style.display = on ? "" : "none"; }
  function put(el, v) { if (el) el.textContent = v; show(el, !!v); }
  function link(el, href, label) {
    if (!el) return;
    if (href) { el.setAttribute("href", href); if (label != null) { let t = el.querySelector("span"); (t || el).textContent = label; } }
    else el.removeAttribute("href");
    show(el, !!href);
  }
  function row(el, label, value) {
    if (!el) return;
    let b = el.querySelector("b"), sp = el.querySelector("span");
    if (b) b.textContent = value;
    if (sp && label) sp.textContent = label;
    show(el, !!value);
  }
  /* v19: (C) = settings.contact, (PAY) = settings.payment — anything not filled in Admin → Website
     Settings simply does not render: no dead #top links, no "coming soon" notes. */
  window.renderContact = function(C, PAY) {
    C = C || {}; PAY = PAY || {};
    let ph = S(C.phone).trim(), tel = ph.replace(/[\s()-]/g, ""), em = S(C.email).trim(), ad = S(C.address).trim(), hr = S(C.hours).trim();
    let digits = S(C.whatsapp).replace(/\D/g, "");
    if (/^01[3-9]\d{8}$/.test(digits)) digits = "88" + digits; /* local 01XXXXXXXXX -> wa.me needs the country code */
    if (digits.length < 10 || digits.length > 15) digits = ""; /* empty or not a plausible number: no WhatsApp button */
    if (window.SMC_PH) { SMC_PH.phone = ph; SMC_PH.hours = hr; }
 /* footer */
    link(document.getElementById("ft-addr"), ad ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(ad) : "", ad);
    link(document.getElementById("ft-ph"), ph ? "tel:" + tel : "", ph + " (Call)");
    link(document.getElementById("ft-ml"), em ? "mailto:" + em : "", em);
    put(document.getElementById("ft-about"), S(C.footerText).trim());
    // Footer copyright line (#ft-cr) is intentionally hardcoded in index.html
 /* About page */
    row(document.getElementById("ab-addr"), "", ad);
    row(document.getElementById("ab-ph"), hr ? "ফোন (" + hr + ")" : "ফোন", ph);
    row(document.getElementById("ab-ml"), "", em);
    link(document.getElementById("ab-call"), ph ? "tel:" + tel : "");
    link(document.getElementById("ab-mail"), em ? "mailto:" + em : "");
    /* social, app stores, floating chat links — v19: unconfigured icons are hidden, and when
       NO social link at all is configured the whole "সোশ্যাল মিডিয়া" block disappears */
    let soc = { Facebook: C.facebook, YouTube: C.youtube, Instagram: C.instagram, TikTok: C.tiktok };
    let socN = 0;
    QA("footer .so a").forEach(function(x) {
      let u = url(soc[x.getAttribute("aria-label")]);
      if (u) { x.href = u; x.target = "_blank"; x.rel = "noopener noreferrer"; x.style.display = ""; socN++; }
      else { x.removeAttribute("href"); x.style.display = "none"; }
    });
    let soWrap = document.querySelector("footer .so");
    if (soWrap) soWrap.style.display = socN ? "" : "none";
    let soH = document.getElementById("ft-so-h");
    if (soH) soH.style.display = socN ? "" : "none";
    let anyApp = false; /* v17.2: dead badges stay hidden until Admin → Website Settings has a real store URL */
    QA("footer .apb").forEach(function(x) { let u = url(x.textContent.indexOf("App Store") > -1 ? C.appStore : C.playStore); if (u) { anyApp = true; x.href = u; x.target = "_blank"; x.rel = "noopener noreferrer"; x.style.display = ""; } else { x.removeAttribute("href"); x.style.display = "none"; } });
    let apWrap = document.querySelector("footer .ap");
    if (apWrap) { let apOn = anyApp ? "" : "none"; apWrap.style.display = apOn; let apH = apWrap.previousElementSibling; if (apH && apH.tagName === "H4") apH.style.display = apOn; }
    QA("#fabm a").forEach(function(x) {
      let l = x.getAttribute("aria-label");
      if (l === "WhatsApp") {
 /* the page holds no number: the button exists only while settings.contact.whatsapp is a real number */
        if (digits) { x.href = "https://wa.me/" + digits; x.style.display = ""; }
        else { x.removeAttribute("href"); x.style.display = "none"; }
      }
 /* PC-4: no hardcoded brand links - the FAB appears only when Admin → Website Settings provides a real URL */
      else if (l === "Telegram") { let t = url(C.telegram); if (t) { x.href = t; x.style.display = ""; } else { x.removeAttribute("href"); x.style.display = "none"; } }
      else if (l === "Facebook Page") { let fbu = url(C.facebook); if (fbu) { x.href = fbu; x.style.display = ""; } else { x.removeAttribute("href"); x.style.display = "none"; } }
    });
 /* v19: the floating contact button is only useful while it has at least one target */
    let fabOn = false;
    QA("#fabm a").forEach(function(x) { if (x.style.display !== "none") fabOn = true; });
    let fab = document.getElementById("fab");
    if (fab) fab.style.display = fabOn ? "" : "none";
    /* v19: the payment strip is owned by the gateway module's paintNote() — it merges the gateway
       methods (gw_settings) with the manual numbers (pub.payment) and hides everything when a
       method has no real number. Trigger it now that settings have arrived. */
    try { if (typeof window.paintNote === "function") window.paintNote(); } catch (e) {}
  };
})();

(function() {
  /* ===== Course cards + course detail page =====
     Everything comes from data.courses[i] (RPC get_public_site).
     renderHome(home, courses) draws the hero + popular courses and hands the same courses to the detail page. */
  let BUY = {}, RAW = {}, STATE = "loading"; /* STATE: loading -> ready | error */
  let EXT = ' target="_blank" rel="noopener noreferrer"';
  let T0 = document.title, G = "linear-gradient(135deg,#b81d29,#df2232)";
  let THEME = {
    navy: "radial-gradient(circle at 50% 30%,rgba(43,91,214,.55),transparent 55%),linear-gradient(160deg,#07122e,#050505)",
    magenta: "radial-gradient(circle at 50% 30%,rgba(214,31,122,.5),transparent 55%),linear-gradient(160deg,#240617,#050505)",
    emerald: "radial-gradient(circle at 50% 30%,rgba(53,194,138,.45),transparent 55%),linear-gradient(160deg,#062118,#050505)",
    amber: "radial-gradient(circle at 50% 30%,rgba(216,154,16,.48),transparent 55%),linear-gradient(160deg,#261a04,#050505)"
  };
  let CD = {};
  let OR = [], M = function(a, f) {
    return a.map(f).join("");
  }, I = function(n) {
    return '<svg><use href="#' + n + '"/></svg>';
  }, P = function(n) {
    return "৳" + bn(n);
  };
 /* data.courses[i] -> the one object the cards and the detail page both draw from (every DB string escaped) */
  function S(x) { return x == null ? "" : String(x); }
  function A(x) { return Array.isArray(x) ? x : []; }
  function E(x) { return esc(S(x)); }
  function url(u) { u = S(u).trim(); return /^(https?:\/\/|tel:|mailto:)/i.test(u) ? u : ""; }
  function css(c) { c = S(c); return /^[#\w\s%.,()\-]+$/.test(c) && !/url|expression|import/i.test(c) ? c : ""; }
  function dec1(n) { return Number(n).toLocaleString("bn-BD", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function first1(name) { let a = Array.from(S(name).trim()); return (a[0] || "S").toUpperCase(); }
 /* v20: admin-uploaded images (ImgBB / any https link) -> a value that is safe inside url('…') */
  function imgU(u) { u = S(u).trim(); return /^https?:\/\/\S+$/i.test(u) ? u.replace(/["'()\\<>\s]/g, function(ch) { return "%" + ch.charCodeAt(0).toString(16); }) : ""; }
  function mapCourse(c, gen) {
    let chips = [];
    if (c.batch) chips.push(S(c.batch));
    A(c.chips).forEach(function(x) { x = S(x); if (x && chips.indexOf(x) < 0) chips.push(x); });
    let price = Number(c.price) || 0, old = Number(c.old_price) || 0, outline = A(c.outline), chCount = 0;
    let md = outline.map(function(s) {
      let ch = A(s.chapters); chCount += ch.length;
      let sub = ch.length ? (S(s.subtitle) || "{n}টি চ্যাপ্টার").replace("{n}", bn(ch.length)) : "শীঘ্রই অধ্যায় যুক্ত হবে";
      return [E(s.title), E(sub), ch.map(E)];
    });
    let bund = A(c.bundles).map(function(b) { return [E(b.code), E(b.name), css(b.grad) || G]; });
    let th = A(c.teachers)[0];
    let rating = c.rating == null ? null : Number(c.rating), rc = Number(c.review_count) || 0, en = Number(c.enrolled) || 0;
    let st = [];
    if (c.duration) st.push([E(c.duration), "কোর্স সময়কাল"]);
    if (bund.length) st.push([bn(bund.length) + "টি", "কোর্স বান্ডেল"]);
    else if (chCount > 0) st.push([bn(chCount) + "টি", "চ্যাপ্টার"]);
    if (en > 0) st.push([bn(en), "শিক্ষার্থী"]);
    if (rating) st.push([dec1(rating), "রেটিং (" + bn(rc) + ")"]);
    let o = {
      cat: E(c.cat), sh: E(c.short_title || c.title), title: E(c.title),
      h: [E(c.h1 || c.title), E(c.h2)], chips: chips.map(E),
      off: old > price && old > 0 ? Math.round((old - price) / old * 100) : 0,
      old: old, price: price, en: en, rate: rating, rtxt: rating ? dec1(rating) + " (" + bn(rc) + ")" : "",
      st: st, inc: A(c.includes).map(E), ab: A(c.about).map(E), md: md, who: A(c.who).map(E),
      tc: th ? [E(first1(th.name)), E(th.name), E(th.role)] : null, tav: th ? imgU(th.avatar) : "", img: imgU(c.thumbnail),
      faq: A(c.faq).map(function(q) { return [E(q[0]), E(q[1])]; }).concat(gen)
    };
    if (bund.length) o.bn = bund;
    if (THEME[c.theme]) o.bg = THEME[c.theme];
    return o;
  }
  function emptyMsg() {
    return STATE === "loading" ? "কোর্স লোড হচ্ছে…" : STATE === "error" ? "কোর্স লোড করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করো।" : "এখন কোনো কোর্স নেই।";
  }
  function isOwned(id) { return !!(window.pfOwned && window.pfOwned(id)); }
  function rebuildSearch() {
    if (!window.items) return;
    let it = [];
    OR.forEach(function(id) {
      let c = CD[id];
      it.push([c.title, P(c.price), /^HSC/.test(c.chips[0] || "") ? "mi-cap" : "mi-sigma", "cr:" + id]);
      (c.bn || []).forEach(function(b) { it.push([b[1], "Bundle", "mi-calc", "cr:" + id]); });
    });
    items.splice.apply(items, [0, items.length].concat(it, items.filter(function(i) { return i[3] !== "c" && i[3] !== "b" && String(i[3]).indexOf("cr:") !== 0; })));
  }
  function setCourses(list, gen) {
    let g = A(gen).map(function(q) { return [E(q[0]), E(q[1])]; }), ids = [], cd = {}, buy = {}, raw = {};
    A(list).forEach(function(c) {
      if (!c || !/^[a-z0-9-]+$/i.test(S(c.id))) return;
      ids.push(c.id); raw[c.id] = c; cd[c.id] = mapCourse(c, g); buy[c.id] = url(c.buy_url) || "#course-" + c.id;
    });
    [CD, BUY, RAW].forEach(function(o) { Object.keys(o).forEach(function(k) { delete o[k]; }); });
    ids.forEach(function(id) { CD[id] = cd[id]; BUY[id] = buy[id]; RAW[id] = raw[id]; });
    OR.splice.apply(OR, [0, OR.length].concat(ids));
    STATE = "ready";
    let h = ids.length ? "#course-" + ids[0] : "#courses";
    $$("#hf .rb").forEach(function(a) { a.setAttribute("href", h); });
    /* v19: the drawer course submenu is the batch list (smcRenderBatches) — its links must keep
       pointing at #courses with a batch pre-filter, so nothing rewrites them here any more. */
    rebuildSearch();
  }
 /* renderHome(data.settings.home, data.courses): hero + popular courses; the same courses feed the detail page */
  function renderHome(home, courses, opts) {
    let H = home || {}, hero = $("#home .h-hero");
    /* v19: keep the share/SEO meta in sync with what the admin has set in Website Settings
       (the <head> keeps its generic fallback for the very first paint) */
    try {
      if (H.heroTitle) {
        let mt = "Shafik Math Care – " + H.heroTitle;
        let ogt = document.querySelector('meta[property="og:title"]'), twt = document.querySelector('meta[name="twitter:title"]');
        if (ogt) ogt.content = mt; if (twt) twt.content = mt;
      }
      if (H.heroSub) {
        let mde = document.querySelector('meta[name="description"]'), ogd = document.querySelector('meta[property="og:description"]');
        if (mde) mde.content = H.heroSub; if (ogd) ogd.content = H.heroSub;
      }
    } catch (e) {}
    if (hero) {
      let set = function(sel, v) { let el = $(sel, hero); if (el) el.textContent = S(v); };
      set("#h-eb", H.eyebrow); set("#h-title", H.heroTitle); set("#h-sub", H.heroSub);
      let cta = $("#h-cta", hero), tr = $("#h-tr", hero);
      if (cta) cta.innerHTML = (H.ctaPrimary ? '<a class="hb p" href="#courses">' + E(H.ctaPrimary) + "</a>" : "") + (H.ctaSecondary ? '<a class="hb" href="#contact">' + E(H.ctaSecondary) + "</a>" : "");
      if (tr) tr.innerHTML = A(H.stats).map(function(x) { return "<li><b>" + E(x.v) + "</b><span>" + E(x.l) + "</span></li>"; }).join("");
      hero.removeAttribute("aria-busy");
    }
    setCourses(courses, (opts || {}).faqGeneral);
    let hc = $("#hc");
    if (hc) hc.innerHTML = OR.length ? OR.slice(0, 4).map(card).join("") : '<p class="tx2" style="grid-column:1/-1;margin:0;padding:.5rem 0">' + emptyMsg() + "</p>";
    last = null;
    render();
  }
 /* no saved copy and the request failed: say so instead of an empty page */
  function loadFailed() {
    if (STATE !== "loading") return;
    STATE = "error";
    let hero = $("#home .h-hero"), t = $("#h-title"), hc = $("#hc");
    if (hero && t && !t.textContent) {
      t.textContent = "সাইটের তথ্য লোড করা যায়নি";
      $("#h-sub").textContent = "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করো।";
      $("#h-cta").innerHTML = '<a class="hb p" href="#" id="h-retry">আবার চেষ্টা করো</a>';
      $("#h-retry").onclick = function(e) { e.preventDefault(); location.reload(); };
      hero.removeAttribute("aria-busy");
    }
    if (hc) hc.innerHTML = '<div class="smc-err-box"><p>' + emptyMsg() + '</p>' + (STATE === "error" ? '<button type="button" class="rb" data-smc-retry="site"><span>আবার চেষ্টা করুন</span></button>' : '') + '</div>';
    last = null;
    render();
  }
  function ban(c, f) {
 /* v20: the banner image the admin uploaded (courses.thumbnail) is the card/detail background; theme gradient is only the fallback */
    let st = c.img ? ' style="background:url(\'' + c.img + '\') center/cover no-repeat"' : "";
    return '<div class="ban' + (c.img ? ' has-img' : "") + '"' + st + '>' + (c.off ? '<span class="off">' + bn(c.off) + '% OFF</span>' : "") + '<span class="tl">SHAFIK MATH CARE</span><h3>' + c.h[0] + "<b>" + c.h[1] + '</b></h3>' + (c.chips.length ? '<div class="chips">' + M(c.chips, function(x) {
      return "<span>" + x + "</span>";
    }) + "</div>" : "") + (f ? '<div class="faces">' + M(["#7a2a3a", "#2a4a7a", "#4a2a7a", "#2a7a5a", "#7a5a2a"], function(x) {
      return '<u style="background:' + x + '">' + I("i-user") + "</u>";
    }) + "</div>" : "") + "</div>";
  }
  function pr(c) {
    return '<div class="pr"><div>' + (c.old > c.price ? "<s>" + P(c.old) + "</s>" : "") + "<b>" + P(c.price) + '</b></div>' + (c.en > 0 ? '<div class="en">' + I("us") + bn(c.en) + "</div>" : "") + "</div>";
  }
  function card(id) {
    let c = CD[id], owned = isOwned(id);
    return '<article class="cc" data-cid="' + id + '">' + ban(c) + pr(c) + '<div class="cat">' + c.cat + '</div><div class="ttl">' + c.title + '</div><div class="star"><b style="margin:0">' + (c.rate ? (c.rtxt || "৪.৯ (১২০)") : "নতুন কোর্স") + '</b></div><button type="button" class="rb f" data-buy="' + id + '"' + "><i>" + I(owned ? "ck" : "rt") + '</i>' + (owned ? 'ক্লাস শুরু করুন' : 'কোর্সটি কিনুন') + '</button><a class="gb" href="#course-' + id + '">বিস্তারিত দেখুন</a></article>';
  }
  function acc(a, o) {
    return '<div class="cda">' + M(a, function(x, i) {
      return "<details" + (o && i === 0 ? " open" : "") + "><summary>" + (x[2] ? "<em>" + bn(i + 1) + "</em>" : "") + "<span>" + x[0] + (x[1] ? "<small>" + x[1] + "</small>" : "") + "</span></summary>" + (x[2] ? (x[2].length ? "<ul>" + M(x[2], function(y) {
        return "<li>" + I("ck") + y + "</li>";
      }) + "</ul>" : "<p class='tx2'>অধ্যায় শীঘ্রই যুক্ত হবে।</p>") : "<p>" + x[3] + "</p>") + "</details>";
    }) + "</div>";
  }
  function detail(id) {
    let c = CD[id], owned = isOwned(id), btnLabel = owned ? "ক্লাস শুরু করুন" : "কোর্সটি কিনুন", btnIc = owned ? "ck" : "rt";
    let st = c.rate ? '<em class="stars" aria-label="5 star rating">' + I("st").repeat(5).replace(/<svg>/g, '<svg class="fi">') + "</em><b>" + (c.rtxt || "৪.৯ (১২০)") + "</b>" : '<b style="margin:0">নতুন কোর্স</b>';
    let hasAb = c.ab.length > 0, abLong = c.ab.join(" ").length > 260, hasAboutSec = hasAb || c.rate || c.bn;
    let others = OR.filter(function(k) { return k !== id; });
    return '<nav class="h-bc" aria-label="Breadcrumb"><a href="#home">হোম</a><span>/</span><a href="#courses">কোর্সসমূহ</a><span>/</span><a href="#course-' + id + '" aria-current="page">' + c.sh + '</a></nav><div class="lay"><aside class="side"><div class="card">' + ban(c, 1) + pr(c) + '<div class="cat">' + c.cat + '</div><h1 class="ttl">' + c.title + '</h1><div class="star">' + st + '</div><button id="buy" type="button" class="rb f" data-buy="' + id + '"' + "><i>" + I(btnIc) + '</i>' + btnLabel + '</button></div></aside><div class="main">'
      + (c.inc.length ? '<section><div class="in"><h4>কোর্সে যা যা থাকছে</h4><ul class="ck">' + M(c.inc, function(x) { return "<li><i>" + I("ck") + "</i>" + x + "</li>"; }) + "</ul></div></section>" : "")
      + (hasAboutSec ? '<section><h2>কোর্স সম্পর্কে</h2>' + (c.rate ? '<div class="rt"><a href="#routine">ক্লাস রুটিন</a></div>' : "") + (hasAb ? '<div class="txt' + (abLong ? '' : ' o') + '" id="tx">' + M(c.ab, function(x) { return "<p>" + x + "</p>"; }) + '</div>' + (abLong ? '<button class="sm" id="sm">আরও দেখুন</button>' : '') : "") + (c.bn ? '<div id="bundle"><div class="bh">এই বান্ডেলে যেসব কোর্স রয়েছে</div><p class="bs">নিচের সব কোর্স এই বান্ডেল কেনার সাথে পাবেন</p><div class="cnt">' + I("ly") + bn(c.bn.length) + "টি কোর্স</div>" + M(c.bn, function(b, i) {
        return '<div class="bi"><div class="th" style="background:' + b[2] + '"><em>' + bn(i + 1) + "</em>" + b[0] + '</div><div><span class="bt">' + I("ck") + "অন্তর্ভুক্ত</span><h5>" + b[1] + '</h5><div class="bp">বান্ডেল কেনার সাথে অন্তর্ভুক্ত</div></div></div>';
      }) + "</div>" : "") + '</section>' : "")
      + (c.st.length ? '<section><h2>এক নজরে</h2><div class="cds">' + M(c.st, function(x) { return "<div><b>" + x[0] + "</b><span>" + x[1] + "</span></div>"; }) + "</div></section>" : "")
      + (c.md.length ? '<section><h2>কারিকুলাম</h2>' + acc(c.md, 1) + '</section>' : "")
      + (c.who.length ? '<section><h2>কারা এই কোর্সটি করবে?</h2><div class="in"><ul class="ck">' + M(c.who, function(x) { return "<li><i>" + I("ck") + "</i>" + x + "</li>"; }) + '</ul></div></section>' : "")
      + (c.tc ? '<section><h2>আমাদের শিক্ষক</h2><div class="cdt"><i>' + (c.tav ? '<img src="' + c.tav + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : c.tc[0]) + "</i><div><b>" + c.tc[1] + "</b><span>" + c.tc[2] + '</span></div><a href="#teachers">সবাইকে দেখুন</a></div></section>' : "")
      + (c.faq.length ? '<section><h2>সাধারণ প্রশ্ন</h2>' + acc(c.faq.map(function(q) { return [q[0], "", 0, q[1]]; })) + '</section>' : "")
      + (others.length ? '<section><h2>আরও কোর্স</h2><div class="cg">' + M(others, card) + '</div></section>' : "")
      + '<section class="h-end"><div><h2>' + P(c.price) + '</h2></div><button id="buy2" type="button" class="hb p" data-buy="' + id + '"' + ">" + btnLabel + '</button></section></div></div>';
  }
  function listBody() {
    let s = window.SMC_BT || "", arr = OR.filter(function(id) {
      return !s || CD[id].chips[0] === s;
    });
    return '<div class="bk-chips" role="group" aria-label="ক্লাস ও ব্যাচ">' + [""].concat(SMC_BATCHES).map(function(b) {
      let eb = esc(b);
      return '<button type="button" data-bt="' + eb + '" class="' + (b === s ? "on" : "") + '" aria-pressed="' + (b === s) + '">' + (eb || "সব ব্যাচ") + "</button>";
    }).join("") + "</div>" + (arr.length ? '<div class="cg">' + M(arr, card) + "</div>" : '<div class="lh"><p>' + (s ? esc(s) + " ব্যাচের কোর্স শীঘ্রই আসছে। অন্য ব্যাচ দেখো।" : emptyMsg()) + "</p></div>");
  }
  function list() {
    return '<nav class="h-bc" aria-label="Breadcrumb"><a href="#home">হোম</a><span>/</span><a href="#courses" aria-current="page">কোর্সসমূহ</a></nav><div class="lh"><h2>সকল কোর্স</h2><p>কোর্স বেছে নাও, বিস্তারিত দেখে তারপর কিনো।</p></div>' + listBody();
  }
  let last = null;
  function render() {
    let b = document.body, top = document.getElementById("top"), bar = document.getElementById("cdb");
    if (!b.classList.contains("cpg")) {
      last = null;
      document.title = T0;
      return;
    }
    let m = location.hash.match(/^#course-(.+)$/), id = m && CD[m[1]] ? m[1] : "", key = id || (m && STATE !== "ready" ? "wait-" + STATE : "list");
    if (key === last) return;
    let first = last === null;
    last = key;
    top.innerHTML = id ? detail(id) : /^wait-/.test(key) ? '<nav class="h-bc" aria-label="Breadcrumb"><a href="#home">হোম</a><span>/</span><a href="#courses">কোর্সসমূহ</a></nav><div class="lh"><p>' + emptyMsg() + "</p></div>" : list();
    if (id) {
      let c = CD[id];
      document.title = c.title + " – Shafik Math Care";
      document.getElementById("cdo").textContent = c.old > c.price ? P(c.old) : "";
      document.getElementById("cdp").textContent = P(c.price);
      let cdbb = document.getElementById("cdbb");
      if (cdbb) { cdbb.dataset.buy = id; cdbb.textContent = isOwned(id) ? "ক্লাস শুরু করুন" : "কোর্সটি কিনুন"; }
      bar.hidden = false;
    } else {
      document.title = T0;
      bar.hidden = true;
    }
    if (!first) auTop(0);
  }
  /* "কোর্সটি কিনুন" on the public course pages opens the same purchase sheet as the
     dashboard (login → payment method → the #pay gateway page). Buying never leaves
     the site: the course's external buy_url is NOT opened, even as a fallback —
     without the bridge the button just goes to the course detail page instead. */
  document.addEventListener("click", function(e) {
    let b = e.target.closest && e.target.closest("[data-buy]");
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation(); /* a buy click must not also open the course detail */
    let id = b.getAttribute("data-buy"), c = CD[id];
    if (isOwned(id) && typeof pfOpen === "function") {
      pfOpen("cr");
      return;
    }
    if (window.SMC_BUY_COURSE && c) {
      window.SMC_BUY_COURSE({ id: id, title: c.title, price: c.price, old_price: c.old });
      return;
    }
    let h = "#course-" + id;
    if (typeof bkGo === "function") bkGo(h);
    else location.hash = h.slice(1);
  });
  document.addEventListener("click", function(e) {
    let b = e.target.closest && e.target.closest("[data-bt]");
    if (!b || !document.body.classList.contains("cpg") || /^#course-/.test(location.hash)) return;
    e.preventDefault();
    window.SMC_BT = b.dataset.bt;
    document.getElementById("top").innerHTML = list();
  }, true);
  window.goCourse = function(id) {
    let h = "#course-" + id;
    if (typeof bkGo === "function") bkGo(h);
    else location.hash = h.slice(1);
    render();
  };
  document.addEventListener("click", function(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    let l = e.target.closest && e.target.closest('a[href^="#course-"]');
    if (!l) return;
    let m = l.getAttribute("href").match(/^#course-(.+)$/);
    if (m && CD[m[1]]) {
      e.preventDefault();
      goCourse(m[1]);
    }
  }, true);
  document.addEventListener("click", function(e) {
    let t = e.target;
    let sm = t.closest && t.closest("#sm");
    if (sm) {
      let x = document.getElementById("tx").classList.toggle("o");
      sm.textContent = x ? "কম দেখুন" : "আরও দেখুন";
      return;
    }
    let cc = t.closest && t.closest(".cc[data-cid]");
    if (cc && !t.closest("a")) goCourse(cc.dataset.cid);
  });
  window.renderHome = renderHome;
  window.SMC_COURSES = { CD: CD, OR: OR, BUY: BUY, card: card, setCourses: setCourses, raw: function(id) { return RAW[id]; }, fail: loadFailed, refresh: function() {
    let hc = $("#hc");
    if (hc && OR.length) hc.innerHTML = OR.slice(0, 4).map(card).join("");
    last = null;
    render();
  } };
  new MutationObserver(render).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  addEventListener("hashchange", render);
  addEventListener("popstate", render);
  render();
})();

(function() {
  let T1 = document.title, CART = (function() {
    let o = {}, s = SMC_DB.cart || {};
    Object.keys(s).forEach(function(k) {
      let b = BK(k), q = Math.floor(+s[k]);
      if (b && b.st === "pub" && q > 0) o[k] = Math.min(10, q);
    });
    return o;
  })(), lastP = null, B = document.body;
  let I = function(n) {
    return '<svg><use href="#' + n + '"/></svg>';
  }, P = function(n) {
    return "৳" + bn(n);
  }, off = function(b) {
    return (b.o > b.p && b.p > 0) ? Math.round((b.o - b.p) / b.o * 100) : 0;
  };
  function goBook(id) {
    let h = "#book-" + id;
    if (typeof bkGo === "function") bkGo(h);
    else location.hash = h.slice(1);
    pdpRoute();
  }
  window.goBook = goBook;
  document.addEventListener("click", function(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    let l = e.target.closest && e.target.closest('a[href^="#book-"]');
    if (!l) return;
    let m = l.getAttribute("href").match(/^#book-(.+)$/);
    if (m && BK(m[1])) {
      e.preventDefault();
      goBook(m[1]);
    }
  }, true);
  window.bkDetail = function(id) {
    goBook(id);
  };
  /* PF-A1: the delivery-charge texts follow the admin's Website Settings (pub.contact.shipInside/shipOutside);
     falls back to 60/120 while the cache is cold or the keys are missing. */
  function ckShip() {
    let n = { inside: 60, outside: 120 };
    try {
      let c = JSON.parse(localStorage.getItem("smc.pub.v1") || "null");
      let ct = c && typeof c.raw === "string" ? (JSON.parse(c.raw).settings || {}).contact || {} : {};
      let a = Number(ct.shipInside), b2 = Number(ct.shipOutside);
      if (isFinite(a) && a >= 0 && a <= 100000) n.inside = a;
      if (isFinite(b2) && b2 >= 0 && b2 <= 100000) n.outside = b2;
    } catch (e) {}
    return n;
  }
  function front(b) {
    return bkCover(b) + (b.st === "soon" ? '<span class="bk-bd soon">আসন্ন</span>' : b.stk === 0 ? '<span class="bk-bd soon">স্টক শেষ</span>' : b.tag ? '<span class="bk-bd">' + b.tag + "</span>" : "");
  }
 /* step43: pictures of a book = front cover + the extra ones the admin uploaded (nothing generated) */
  function bkPics(b) {
    return (b.cv ? [b.cv] : []).concat(b.gal || []);
  }
  function bkView(b, i) {
    let p = bkPics(b);
    if (p[i] && (i > 0 || !b.cv)) return '<div class="bk-cv bk-x has-img" style="--a:' + b.a + ";--b:" + b.b + '"><img class="bk-img" src="' + esc(p[i]) + '" alt="' + esc(b.t) + '" loading="lazy"></div>';
    return front(b);
  }
  function bkThumbs(b) {
    let p = bkPics(b);
    if (p.length < 2) return "";
    return p.map(function(u, i) {
      return '<button type="button"' + (i === 0 ? ' class="on"' : "") + ' data-v="' + i + '" aria-label="ছবি ' + bn(i + 1) + '"><img class="pg-ti" src="' + esc(u) + '" alt="" loading="lazy"></button>';
    }).join("");
  }
  function back(b) {
    return '<div class="pg-bk" style="--a:' + b.a + ";--b:" + b.b + '"><small>SHAFIK MATH CARE</small><ul>' + b.f.map(function(x) {
      return "<li>" + esc(x) + "</li>";
    }).join("") + "</ul><p>লেখক: " + esc(b.au) + "<br>" + esc(b.s) + "</p>" + (b.st === "soon" ? "" : "<b>" + P(b.p) + "</b>") + "</div>";
  }
  function mini(b, c) {
    return '<div class="bk-mini' + (c ? " " + c : "") + '" style="--a:' + b.a + ";--b:" + b.b + '">' + (b.cv ? '<img src="' + esc(b.cv) + '" alt="" loading="lazy">' : "<em>" + b.sym + "</em>") + "</div>";
  }
  function pdp(b) {
    let soon = b.st === "soon", oos = !soon && b.stk === 0, rel = BOOKS.filter(function(x) {
      return x.id !== b.id && x.st === "pub";
    }).slice(0, 4);
    let pct = off(b);
    let priceHtml = soon
      ? '<p class="bk-pr"><span class="bk-ss">শীঘ্রই আসছে</span></p>'
      : (b.rt > 0 ? '<div class="bk-rt" style="font-size:0.9375rem">★ ' + bn(b.rt) + " <span>(" + bn(b.rv) + ' রিভিউ)</span></div>' : "")
        + '<div class="pp"><b>' + P(b.p) + "</b>" + (pct > 0 ? "<s>" + P(b.o) + "</s><em>" + bn(pct) + "% ছাড়</em>" : "") + "</div>"
        + (pct > 0 ? '<div style="color:#0e8a43;font-size:0.875rem">আপনি সাশ্রয় করছেন ' + P(b.o - b.p) + "</div>" : "");
    let actionHtml = soon
      ? '<div class="pbt"><button type="button" class="rb f" data-pa="notify"><i>' + I("ar") + "</i><span>প্রকাশ হলে জানাও</span></button></div>"
      : oos
        ? '<div class="pbt"><button type="button" class="rb f o" disabled><span>স্টক শেষ — আপাতত পাওয়া যাচ্ছে না</span></button></div>'
        : '<div class="pr2"><span class="bk-lbl" style="margin:0">কয়টি কপি?</span><div class="bk-q"><button type="button" data-q="-" aria-label="কমাও">−</button><b id="pq">১</b><button type="button" data-q="+" aria-label="বাড়াও">+</button></div></div><div class="pbt"><button type="button" class="rb f o" data-pa="cart"><i>' + I("cart-i") + '</i><span>কার্টে যোগ করুন</span></button><button type="button" class="rb f" data-pa="buy"><i>' + I("rt") + "</i><span>এখনই কিনুন</span></button></div>";
    let specs = [];
    if (b.au) specs.push(["লেখক", esc(b.au)]);
    if (b.cat) specs.push(["শ্রেণি / লেভেল", esc(b.cat)]);
    if (b.pg > 0) specs.push(["পৃষ্ঠা", "প্রায় " + bn(b.pg)]);
    specs.push(["ভাষা", "বাংলা"], ["প্রকাশনী", "Shafik Math Care"]);
    let bkPay = gwBookMethods(), bkPayTxt = bkPay.length ? bkPay.join(" / ") : "বিকাশ / নগদ / রকেট";
    return '<nav class="h-bc" aria-label="Breadcrumb"><a href="#home">হোম</a><span>/</span><a href="#books">বইসমূহ</a><span>/</span><a href="#book-' + b.id + '" aria-current="page">' + esc(b.t) + '</a></nav><div class="pd"><div class="pg"><div class="pg-m" id="pg-m">' + front(b) + '</div><div class="pg-t">' + bkThumbs(b) + '</div></div><div class="pi"><div class="pc">' + esc(b.cat) + (b.au ? " · " + esc(b.au) : "") + '</div><h1 class="pt">' + esc(b.t) + '<small class="bk-sub">' + esc(b.s) + "</small></h1>" + priceHtml + (b.d ? "<p>" + esc(b.d) + "</p>" : "") + actionHtml + '<div class="ptr"><div>' + I("pin") + "সারা দেশে হোম ডেলিভারি</div><div>" + I("ck2") + "ক্যাশ অন ডেলিভারি</div><div>" + I("ph") + esc(bkPayTxt) + ' পেমেন্ট</div></div><div class="cda">' + (b.f.length ? '<details open><summary><span>বইয়ের বিশেষত্ব</span></summary><ul>' + b.f.map(function(x) {
      return "<li>" + I("ck") + esc(x) + "</li>";
    }).join("") + "</ul></details>" : "") + '<details><summary><span>বিস্তারিত তথ্য</span></summary><div style="padding:0 1.125rem 1rem">' + rows(specs) + '</div></details><details><summary><span>ডেলিভারি ও পেমেন্ট</span></summary><p>' + (function(){ let sp = ckShip(); return "ঢাকার ভেতরে ডেলিভারি চার্জ ৳" + bn(sp.inside) + ", ঢাকার বাইরে ৳" + bn(sp.outside) + "। পেমেন্ট করা যাবে ক্যাশ অন ডেলিভারিতে অথবা " + esc(bkPayTxt) + "-এ (Send Money)।"; })() + "</p></details></div></div></div>" + (rel.length ? '<section class="prl"><h2>আরও বই</h2><div class="bk-g">' + rel.map(bkCard).join("") + "</div></section>" : "");
  }
  let last = null;
  function pdpRoute() {
    let m = location.hash.match(/^#book-(.+)$/), b = m && BK(m[1]), el = document.getElementById("pdp"), bar = document.getElementById("pdb");
    if (b) {
      ["cpg", "bkp", "abt", "rtn"].forEach(function(c) {
        if (B.classList.contains(c)) B.classList.remove(c);
      });
      if (!B.classList.contains("pdp")) B.classList.add("pdp");
      if (last !== b.id) {
        last = b.id;
        el.innerHTML = pdp(b);
        if (b.st === "soon" || b.stk === 0) bar.hidden = true;
        else {
          bar.hidden = false;
          document.getElementById("pdo").textContent = b.o > b.p ? P(b.o) : "";
          document.getElementById("pdq").textContent = P(b.p);
        }
        auTop(0);
      }
      document.title = b.t + " – Shafik Math Care";
      navOn();
    } else if (B.classList.contains("pdp")) {
      B.classList.remove("pdp");
      if (bar) bar.hidden = true;
      last = null;
      document.title = T1;
      let h2 = location.hash, e2 = h2.length > 1 && document.getElementById(h2.slice(1)), hm = document.getElementById("home");
      if (e2 && hm && hm.contains(e2) && !e2.hidden) setTimeout(function() { e2.scrollIntoView(); }, 0);
      navOn();
    }
    cartUI();
  }
  function cartItems() {
    return Object.keys(CART).map(function(k) {
      return [BK(k), CART[k]];
    }).filter(function(x) {
      return x[0] && x[1] > 0 && x[0].stk !== 0;
    });
  }
  function cartUI() {
    SMC_DB.cart = CART;
    dbSave();
    let n = 0;
    cartItems().forEach(function(x) {
      n += x[1];
    });
    let c = document.getElementById("cartp");
    c.hidden = !n;
    document.getElementById("cartn").textContent = bn(n);
  }
  function openCart() {
    let it = cartItems();
    if (!it.length) {
      openSheet("আপনার কার্ট", ptx("কার্ট এখন খালি। পছন্দের বই কার্টে যোগ করো।") + '<button type="button" class="rb f" id="cb-go"><i>' + I("rt") + "</i><span>বই দেখুন</span></button>", function() {
        $("#cb-go").onclick = function() {
          closeAll();
          bkGo("#books");
        };
      });
      return;
    }
    let sub = 0;
    it.forEach(function(x) {
      sub += x[0].p * x[1];
    });
    openSheet("আপনার কার্ট", '<div id="cb">' + it.map(function(x) {
      let b = x[0];
      return '<div class="bk-os" data-id="' + b.id + '">' + mini(b) + '<div style="flex:1;min-width:0"><b>' + esc(b.t) + "</b><small>" + P(b.p) + " × " + bn(x[1]) + '</small><div class="bk-q" style="margin:0.5rem 0 0"><button type="button" data-c="-" aria-label="কমাও">−</button><b>' + bn(x[1]) + '</b><button type="button" data-c="+" aria-label="বাড়াও">+</button></div></div><button type="button" class="cx" data-c="x" aria-label="মুছে ফেলো">×</button></div>';
    }).join("") + '</div><div class="sum"><div class="t"><span>সাবটোটাল</span><b>' + P(sub) + '</b></div></div><button type="button" class="rb f" id="cb-ck"><i>' + I("rt") + "</i><span>অর্ডারে এগিয়ে যান</span></button>", function() {
      shb.onclick = function(e) {
        let x = e.target.closest("[data-c]");
        if (!x) return;
        let id = x.closest("[data-id]").dataset.id, a = x.dataset.c, b = BK(id), maxQ = b && b.stk != null ? Math.min(10, Math.max(1, b.stk)) : 10;
        if (a === "x") delete CART[id];
        else if (a === "+") {
          if (CART[id] < maxQ) CART[id]++;
          else toast(b && b.stk != null && b.stk < 10 ? "স্টকে মাত্র " + bn(b.stk) + "টি আছে" : "একসাথে সর্বোচ্চ ১০টি");
        } else CART[id] = Math.max(0, CART[id] - 1);
        cartUI();
        openCart();
      };
      $("#cb-ck").onclick = function() {
        shb.onclick = null;
        checkout(cartItems(), 1);
      };
    });
  }
 /* Checkout is its own page inside this file (route #checkout, script id="smc-checkout"). */
  function checkout(it, fromCart) {
    let snap = it.map(function(x) { let b = x[0]; return { id: b.id, t: b.t, s: b.s, p: b.p, o: b.o, cv: b.cv || "", a: b.a, b: b.b, sym: b.sym, qty: x[1] }; });
    try { closeAll(); } catch (e) {}
    window.SMC_CHECKOUT(snap, fromCart);
  }
  window.SMC_CK = {
    setCart: function(items) { CART = {}; items.forEach(function(x) { CART[x.id] = x.qty; }); cartUI(); },
    clear: function() { CART = {}; cartUI(); }
  };
  function act(e) {
    let a = e.target.closest("[data-act]");
    if (a) {
      if (a.dataset.act === "buy") goBook(a.dataset.id);
      else if (a.dataset.act === "notify") bkNotify(a.dataset.id);
      return;
    }
    let o = e.target.closest("[data-open]");
    if (o) goBook(o.dataset.open);
  }
  document.getElementById("hbk").innerHTML = BOOKS.filter(function(b) {
    return b.st === "pub";
  }).slice(0, 4).map(bkCard).join("");
  document.getElementById("hbk").addEventListener("click", act);
  document.getElementById("pdp").addEventListener("click", function(e) {
    let t = e.target, id = last, b = id && BK(id);
    let v = t.closest(".pg-t [data-v]");
    if (v) {
      $$(".pg-t button").forEach(function(x) {
        x.classList.toggle("on", x === v);
      });
      document.getElementById("pg-m").innerHTML = bkView(b, +v.dataset.v || 0);
      return;
    }
    let q = t.closest("[data-q]");
    if (q) {
      let maxQ = b && b.stk != null ? Math.min(10, Math.max(1, b.stk)) : 10;
      let n = n2(document.getElementById("pq").textContent) || 1;
      n = q.dataset.q === "+" ? Math.min(maxQ, n + 1) : Math.max(1, n - 1);
      document.getElementById("pq").textContent = bn(n);
      return;
    }
    let pa = t.closest("[data-pa]");
    if (pa && b) {
      if ((pa.dataset.pa === "cart" || pa.dataset.pa === "buy") && b.stk === 0) {
        toast("এই বইটি আপাতত স্টকে নেই");
        return;
      }
      let maxQ = b.stk != null ? Math.min(10, Math.max(1, b.stk)) : 10;
      let n2q = Math.min(maxQ, n2(document.getElementById("pq") ? document.getElementById("pq").textContent : 1) || 1);
      if (pa.dataset.pa === "cart") {
        CART[id] = Math.min(maxQ, (CART[id] || 0) + n2q);
        cartUI();
        toast("কার্টে যোগ হয়েছে");
        return;
      }
      if (pa.dataset.pa === "buy") {
        checkout([[b, n2q]], 0);
        return;
      }
      if (pa.dataset.pa === "notify") {
        bkNotify(id);
        return;
      }
    }
    act(e);
  });
  document.getElementById("pdbb").addEventListener("click", function() {
    let x = document.querySelector("#pdp [data-pa=buy]");
    if (x) x.click();
  });
  document.getElementById("cartp").addEventListener("click", openCart);
  new MutationObserver(pdpRoute).observe(B, { attributes: true, attributeFilter: ["class"] });
  addEventListener("hashchange", pdpRoute);
  addEventListener("popstate", pdpRoute);
  pdpRoute();
})();

/* Motion v3: ripple, cursor glow, tap flash */
(function() {
  let rm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  let BTN = ".rb,.hb,.pf-b,.bk-b,.gb,.cir,.fab,.apb,.au-g,.bk-chips button,.co-fl button,.bk-tabs button,.sub a,.pg-t button";
  let CARD = ".cc,.bk-c,.co-cd,.cx-cd,.bi,#home .h-why div,#home .h-tc div,#home .h-st li,#home .h-cat a,.ds-card";
  document.addEventListener("pointerdown", function(e) {
    if (e.button > 0 || !e.target.closest) return;
    let t = e.target.closest(BTN);
    if (t && !rm) {
      if (getComputedStyle(t).position === "static") t.style.position = "relative";
      let r = t.getBoundingClientRect(), d = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2, s = document.createElement("span");
      s.className = "rp";
      s.style.cssText = "width:" + d + "px;height:" + d + "px;left:" + (e.clientX - r.left - d / 2) + "px;top:" + (e.clientY - r.top - d / 2) + "px";
      t.appendChild(s);
      setTimeout(function() {
        s.remove();
      }, 750);
    }
    let c = e.target.closest(CARD);
    if (c && e.pointerType !== "mouse" && !rm) {
      c.classList.add("tapped");
      setTimeout(function() {
        c.classList.remove("tapped");
      }, 420);
    }
  }, { passive: true });
  let raf = 0, pe = null;
  document.addEventListener("pointermove", function(e) {
    if (e.pointerType !== "mouse") return;
    pe = e;
    if (raf) return;
    raf = requestAnimationFrame(function() {
      raf = 0;
      let c = pe.target.closest && pe.target.closest(CARD);
      if (!c) return;
      let r = c.getBoundingClientRect();
      c.style.setProperty("--mx", pe.clientX - r.left + "px");
      c.style.setProperty("--my", pe.clientY - r.top + "px");
    });
  }, { passive: true });
})();

/* Contact speed-dial */
(function() {
  let f = document.querySelector(".fab"), m = document.getElementById("fabm"), s = document.getElementById("fabs");
  if (!f || !m) return;
  function set(o) {
    [m, s, f].forEach(function(e) {
      e.classList.toggle("open", o);
    });
    f.setAttribute("aria-expanded", o);
    f.setAttribute("aria-label", o ? "Close contact options" : "Contact");
  }
  f.onclick = function(e) {
    e.stopPropagation();
    set(!f.classList.contains("open"));
  };
  s.addEventListener("click", function() {
    set(false);
  });
  m.addEventListener("click", function(e) {
    if (e.target.closest("a")) setTimeout(function() {
      set(false);
    }, 150);
  });
  document.addEventListener("keydown", function(e) {
    if (e.key === "Escape" && f.classList.contains("open")) {
      set(false);
      f.focus();
    }
  });
  addEventListener("hashchange", function() {
    set(false);
  });
})();

/* v8 behavior polish */
document.addEventListener("click", function(e) {
  let a = e.target.closest && e.target.closest("[data-bt-go]");
  if (a) window.SMC_BT = a.dataset.btGo;
}, true);
(function() {
  let T = { "#courses": "সব কোর্স", "#books": "বইসমূহ", "#routine": "ক্লাস রুটিন", "#about": "আমাদের সম্পর্কে", "#login": "লগইন" }, B = " – Shafik Math Care";
  function route() {
    let h = location.hash.split("?")[0];
    if (T[h]) document.title = T[h] + B;
    else if (!h || h === "#home" || h === "#top") document.title = document.querySelector('meta[property="og:title"]').content;
    let m = Array.prototype.find.call(document.querySelectorAll("main h1,main h2"), function(e) {
      return e.offsetParent;
    });
    if (m && !/^#(teachers|faq|contact)$/.test(h)) {
      m.setAttribute("tabindex", "-1");
      m.focus({ preventScroll: true });
    }
  }
  addEventListener("hashchange", function() {
    setTimeout(route, 60);
  });
 /* images: lazy + async decode */
  function lazy(r) {
    (r || document).querySelectorAll("img:not([loading])").forEach(function(i) {
      if (i.closest("header,.hd,.ds-lg")) return;
      i.loading = "lazy";
      i.decoding = "async";
    });
  }
  lazy();
  new MutationObserver(function() {
    lazy();
  }).observe(document.body, { childList: true, subtree: true });
})();

/* v8 themed dropdown */
(function() {
  let D = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value"), ov, cur, lastB;
  function label(sel) {
    let o = sel.options[sel.selectedIndex];
    return o ? o.textContent : "";
  }
  function name(sel) {
    let f = sel.closest(".au-f"), t = f && f.querySelector("span");
    return t ? t.textContent : "";
  }
  function sync(sel) {
    let b = sel._b;
    if (!b) return;
    b.querySelector(".sel-v").textContent = label(sel);
    b.classList.toggle("ph", !D.get.call(sel));
    b.setAttribute("aria-label", name(sel) + ": " + label(sel));
  }
  function pick(sel, v) {
    D.set.call(sel, v);
    sync(sel);
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function close() {
    if (!ov || !ov.classList.contains("on")) return;
    ov.classList.remove("on");
    document.documentElement.style.overflow = "";
    if (lastB) {
      lastB.setAttribute("aria-expanded", "false");
      lastB.focus({ preventScroll: true });
    }
    cur = null;
  }
  function build() {
    ov = document.createElement("div");
    ov.className = "pk-ov";
    ov.innerHTML = '<div class="pk" role="dialog" aria-modal="true" aria-labelledby="pk-t"><div class="pk-g"></div><div class="pk-h"><h3 id="pk-t"></h3><button type="button" class="pk-x" aria-label="বন্ধ করুন"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="pk-b"></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener("click", function(e) {
      let o = e.target.closest(".pk-o");
      if (o && cur) {
        pick(cur, o.dataset.v);
        close();
        return;
      }
      if (e.target === ov || e.target.closest(".pk-x")) close();
    });
    document.addEventListener("keydown", function(e) {
      if (e.key === "Escape" && ov.classList.contains("on")) {
        e.stopPropagation();
        close();
      }
    }, true);
  }
  function open(sel) {
    let dp = sel.dataset.dep;
    if (dp) {
      let pr = sel.closest("form") && sel.closest("form").elements[dp] || document.getElementById(dp);
      if (pr && !pr.value && pr._b) {
        open(pr);
        return;
      }
    }
    if (!ov) build();
    cur = sel;
    lastB = sel._b;
    let cv = D.get.call(sel), g = {}, k = [], opts = [].filter.call(sel.options, function(o) {
      return o.value;
    });
    opts.forEach(function(o) {
      let m = /^([A-Za-z]+) \d+$/.exec(o.textContent.trim()), p = m ? m[1] : "";
      if (!g[p]) {
        g[p] = [];
        k.push(p);
      }
      g[p].push(o);
    });
    let grouped = k.length > 1 && k.indexOf("") < 0;
    function btn(o) {
      return '<button type="button" class="pk-o" role="radio" aria-checked="' + (o.value === cv) + '" data-v="' + smcEsc(o.value) + '">' + smcEsc(o.textContent) + "</button>";
    }
    ov.querySelector(".pk-b").innerHTML = grouped ? k.map(function(p) {
      return "<h4>" + smcEsc(p) + '</h4><div class="pk-l" role="radiogroup" aria-label="' + smcEsc(p) + '">' + g[p].map(btn).join("") + "</div>";
    }).join("") : '<div class="pk-l one" role="radiogroup">' + opts.map(btn).join("") + "</div>";
    ov.querySelector("#pk-t").textContent = name(sel);
    lastB.setAttribute("aria-expanded", "true");
    document.documentElement.style.overflow = "hidden";
    ov.classList.add("on");
    setTimeout(function() {
      let f = ov.querySelector("[aria-checked=true]") || ov.querySelector(".pk-o");
      if (f) f.focus({ preventScroll: true });
    }, 60);
  }
  function enh(sel) {
    if (sel._b) return;
    sel.classList.add("smc-n");
    sel.tabIndex = -1;
    sel.setAttribute("aria-hidden", "true");
    let b = document.createElement("button");
    b.type = "button";
    b.className = "sel-b";
    b.setAttribute("aria-haspopup", "dialog");
    b.setAttribute("aria-expanded", "false");
    b.innerHTML = '<span class="sel-v"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    sel._b = b;
    sel.after(b);
    Object.defineProperty(sel, "value", { get: function() {
      return D.get.call(sel);
    }, set: function(v) {
      D.set.call(sel, v);
      sync(sel);
    }, configurable: true });
    b.addEventListener("click", function() {
      open(sel);
    });
    sel.addEventListener("change", function() {
      sync(sel);
    });
    let lab = sel.closest("label");
    if (lab) lab.addEventListener("click", function(e) {
      if (e.target.closest(".sel-b")) return;
      e.preventDefault();
      open(sel);
    });
    sync(sel);
  }
  let q = false;
  function scan() {
    q = false;
    document.querySelectorAll(".au-ib select:not(.smc-n)").forEach(enh);
  }
  scan();
  new MutationObserver(function() {
    if (!q) {
      q = true;
      requestAnimationFrame(scan);
    }
  }).observe(document.body, { childList: true, subtree: true });
})();

/* universal tab motion: a pill whose leading edge races ahead and trailing edge follows (stretch),
   plus a ghost cross-fade + staggered rise for the content that changes with the tab */
(function() {
  let SEL = ".tabs,.pf-tabs,.cx-tabs,.bk-tabs,.bk-chips,.co-fl,.au-tabs,header.hd .tn,#ds-nav";
  let RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let ST = new WeakMap(), REG = {}, lastClick = -9999;
  function now() {
    return performance.now();
  }
  function kids(c) {
    return [].filter.call(c.children, function(k) {
      return !k.classList.contains("smc-pill");
    });
  }
  function isOn(k) {
    return k.classList.contains("on") || k.hasAttribute("aria-current") && k.getAttribute("aria-current") !== "false" || k.getAttribute("aria-selected") === "true";
  }
  function activeOf(c) {
    return kids(c).filter(isOn)[0] || null;
  }
  function sig(c) {
    let i = [].indexOf.call(document.querySelectorAll(SEL), c);
    return (c.id || c.className.replace(/\b(smc-tp|rdy)\b/g, "").replace(/\s+/g, " ").trim()) + "#" + i;
  }
  function labels(c) {
    return kids(c).map(function(k) {
      return k.textContent.replace(/\s+/g, " ").trim();
    }).join("|");
  }
  function same(a, b) {
    return a && b && Math.abs(a.l - b.l) < 0.5 && Math.abs(a.r - b.r) < 0.5 && Math.abs(a.t - b.t) < 0.5 && Math.abs(a.b - b.b) < 0.5;
  }
  function apply(p, r) {
    p.style.left = r.l + "px";
    p.style.top = r.t + "px";
    p.style.width = Math.max(0, r.r - r.l) + "px";
    p.style.height = Math.max(0, r.b - r.t) + "px";
  }
  let RO = window.ResizeObserver ? new ResizeObserver(function(es) {
    es.forEach(function(en) {
      refresh(en.target._tpc || en.target, true);
    });
  }) : null;
  function run(s, from, T) {
    cancelAnimationFrame(s.raf);
    let FAST = 360, SLOW = 640, DEL = 70, MID = 480, dl, dr, dt, db;
    let dx = T.l + T.r - (from.l + from.r), dy = T.t + T.b - (from.t + from.b);
    if (dx > 1) {
      dr = [FAST, 0];
      dl = [SLOW, DEL];
    } else if (dx < -1) {
      dl = [FAST, 0];
      dr = [SLOW, DEL];
    } else {
      dl = dr = [MID, 0];
    }
    if (dy > 1) {
      db = [FAST, 0];
      dt = [SLOW, DEL];
    } else if (dy < -1) {
      dt = [FAST, 0];
      db = [SLOW, DEL];
    } else {
      dt = db = [MID, 0];
    }
    let t0 = now();
    function v(a, b, sp, n, st) {
      let p = Math.min(1, Math.max(0, (n - sp[1]) / sp[0]));
      if (p < 1) st.done = false;
      return a + (b - a) * (1 - Math.pow(1 - p, 4));
    }
    function frame() {
      let n = now() - t0, st = { done: true };
      let cur = { l: v(from.l, T.l, dl, n, st), r: v(from.r, T.r, dr, n, st), t: v(from.t, T.t, dt, n, st), b: v(from.b, T.b, db, n, st) };
      s.cur = cur;
      apply(s.pill, cur);
      s.raf = st.done ? 0 : requestAnimationFrame(frame);
    }
    frame();
  }
  function refresh(c, snap) {
    if (!c || !c.isConnected || c.closest && c.closest(".sw-ghost")) return;
    if (!c.offsetWidth && !c.offsetHeight) {
      if (RO && !c._tpo) {
        c._tpo = 1;
        RO.observe(c);
      }
      return;
    }
    let s = ST.get(c);
    if (!s) {
      s = { cur: null, tgt: null, raf: 0, pill: null, ro: null };
      ST.set(c, s);
      c.classList.add("smc-tp");
      if (RO && !c._tpo) {
        c._tpo = 1;
        RO.observe(c);
      }
    }
    let p = s.pill;
    if (!p || p.parentNode !== c) {
      p = s.pill = document.createElement("i");
      p.className = "smc-pill";
      p.setAttribute("aria-hidden", "true");
      c.appendChild(p);
    }
    let el = activeOf(c);
    if (!el) {
      p.style.opacity = 0;
      c.classList.remove("rdy");
      s.tgt = null;
      return;
    }
    let T = { l: el.offsetLeft, t: el.offsetTop, r: el.offsetLeft + el.offsetWidth, b: el.offsetTop + el.offsetHeight };
    if (!snap && s.tgt && same(s.tgt, T) && c.classList.contains("rdy")) return;
    p.style.borderRadius = getComputedStyle(el).borderRadius;
    if (RO && s.ro !== el) {
      if (s.ro) RO.unobserve(s.ro);
      s.ro = el;
      el._tpc = c;
      RO.observe(el);
    }
    let from = s.cur, key = sig(c), lab = labels(c), e = REG[key];
    if (!from && e && e.el !== c && !e.el.isConnected && e.lab === lab && now() - lastClick < 900 && !RM) from = e.rect;
    s.tgt = T;
    REG[key] = { el: c, lab, rect: T };
    p.style.opacity = 1;
    c.classList.add("rdy");
    if (!from || snap || RM || same(from, T)) {
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      s.cur = T;
      apply(p, T);
    } else run(s, from, T);
    if (c.scrollWidth > c.clientWidth + 2 && (el.offsetLeft < c.scrollLeft || T.r > c.scrollLeft + c.clientWidth)) {
      try {
        c.scrollTo({ left: Math.max(0, el.offsetLeft - (c.clientWidth - el.offsetWidth) / 2), behavior: RM || !from ? "auto" : "smooth" });
      } catch (x) {
      }
    }
  }
  let mo = new MutationObserver(function(ms) {
    let set = [];
    function add(c) {
      if (c && set.indexOf(c) < 0) set.push(c);
    }
    ms.forEach(function(m) {
      if (m.type === "attributes") {
        let par = m.target.parentElement;
        if (par && par.matches && par.matches(SEL)) add(par);
        return;
      }
      let t = m.target;
      if (t.matches && t.matches(SEL)) {
        let all = [].slice.call(m.addedNodes).concat([].slice.call(m.removedNodes));
        if (all.some(function(n) {
          return !(n.classList && n.classList.contains("smc-pill"));
        })) add(t);
      }
      [].forEach.call(m.addedNodes, function(n) {
        if (n.nodeType !== 1) return;
        if (n.matches(SEL)) add(n);
        [].forEach.call(n.querySelectorAll(SEL), add);
      });
    });
    set.forEach(function(c) {
      refresh(c);
    });
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-current", "aria-selected"] });
  document.addEventListener("click", function(e) {
    let t = e.target;
    if (t && t.closest && t.closest(SEL + ",[data-bt],[data-bt-go]")) lastClick = now();
  }, true);
 /* content zones: old content ghosts out, new content rises in (only right after a tab / filter tap) */
  function swap(zone, removed) {
    if (RM) return;
    let cs = getComputedStyle(zone), w = zone.offsetWidth;
    if (cs.display === "none" || !w) return;
    if (cs.position === "static") zone.style.position = "relative";
    let g = zone.cloneNode(false);
    g.removeAttribute("id");
    g.className = (zone.className.replace(/\bsw-rise\b/g, "") + " sw-ghost").replace(/\s+/g, " ").trim();
    g.setAttribute("aria-hidden", "true");
    g.setAttribute("inert", "");
    g.style.cssText = "position:absolute;left:0;top:0;width:" + w + "px;margin:0;max-width:none;pointer-events:none;z-index:4;box-sizing:border-box";
    removed.forEach(function(n) {
      g.appendChild(n);
    });
    let i = 0;
    [].forEach.call(zone.children, function(c) {
      if (c.classList && c.classList.contains("sw-ghost")) return;
      c.style.setProperty("--i", Math.min(i++, 8));
    });
    zone.appendChild(g);
    zone.classList.add("sw-rise");
    setTimeout(function() {
      if (g.parentNode) g.parentNode.removeChild(g);
    }, 240);
    clearTimeout(zone._swT);
    zone._swT = setTimeout(function() {
      zone.classList.remove("sw-rise");
    }, 1150);
  }
  ["#ds-pg", "#bk-g", "#top"].forEach(function(q) {
    let z = document.querySelector(q);
    if (!z) return;
    new MutationObserver(function(ms) {
      if (now() - lastClick > 900) return;
      ms.forEach(function(m) {
        if (!m.addedNodes.length) return;
        let added = [].filter.call(m.addedNodes, function(n) {
          return !(n.classList && n.classList.contains("sw-ghost"));
        });
        let rem = [].filter.call(m.removedNodes, function(n) {
          return !(n.classList && n.classList.contains("sw-ghost")) && (n.nodeType === 1 || n.nodeType === 3 && n.textContent.trim());
        });
        if (added.length && rem.length) swap(z, rem);
      });
    }).observe(z, { childList: true });
  });
  [].forEach.call(document.querySelectorAll(SEL), function(c) {
    refresh(c, true);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function() {
    [].forEach.call(document.querySelectorAll(SEL), function(c) {
      refresh(c, true);
    });
  });
})();


// Expose live getters/setters on window for cross-module overrides & test hooks (zero stale copies)
Object.defineProperty(window, "acct", { configurable: true, enumerable: true, get() { return acct; }, set(val) { acct = val; } });
Object.defineProperty(window, "crv", { configurable: true, enumerable: true, get() { return crv; }, set(val) { crv = val; } });
Object.defineProperty(window, "uname", { configurable: true, enumerable: true, get() { return uname; }, set(val) { uname = val; } });
Object.defineProperty(window, "user", { configurable: true, enumerable: true, get() { return user; }, set(val) { user = val; } });
Object.defineProperty(window, "pfP", { configurable: true, enumerable: true, get() { return pfP; }, set(val) { pfP = val; } });
Object.defineProperty(window, "pend", { configurable: true, enumerable: true, get() { return pend; }, set(val) { pend = val; } });
Object.defineProperty(window, "auMode", { configurable: true, enumerable: true, get() { return auMode; }, set(val) { auMode = val; } });
Object.defineProperty(window, "pfPg", { configurable: true, enumerable: true, get() { return pfPg; }, set(val) { pfPg = val; } });
Object.defineProperty(window, "pfOwnM", { configurable: true, enumerable: true, get() { return pfOwnM; }, set(val) { pfOwnM = val; } });
Object.defineProperty(window, "SMC_DB", { configurable: true, enumerable: true, get() { return SMC_DB; }, set(val) { SMC_DB = val; } });

Object.defineProperty(window, "sessSave", { configurable: true, enumerable: true, get() { return sessSave; }, set(val) { sessSave = val; } });
Object.defineProperty(window, "sessRestore", { configurable: true, enumerable: true, get() { return sessRestore; }, set(val) { sessRestore = val; } });
Object.defineProperty(window, "sessClear", { configurable: true, enumerable: true, get() { return sessClear; }, set(val) { sessClear = val; } });
Object.defineProperty(window, "acctSave", { configurable: true, enumerable: true, get() { return acctSave; }, set(val) { acctSave = val; } });
Object.defineProperty(window, "pfData0", { configurable: true, enumerable: true, get() { return pfData0; }, set(val) { pfData0 = val; } });
Object.defineProperty(window, "cxCur", { configurable: true, enumerable: true, get() { return cxCur; }, set(val) { cxCur = val; } });
Object.defineProperty(window, "cxD", { configurable: true, enumerable: true, get() { return cxD; }, set(val) { cxD = val; } });
Object.defineProperty(window, "pfData", { configurable: true, enumerable: true, get() { return pfData; }, set(val) { pfData = val; } });
Object.defineProperty(window, "pgCr", { configurable: true, enumerable: true, get() { return pgCr; }, set(val) { pgCr = val; } });
Object.defineProperty(window, "cxAct", { configurable: true, enumerable: true, get() { return cxAct; }, set(val) { cxAct = val; } });
Object.defineProperty(window, "pfOwned", { configurable: true, enumerable: true, get() { return pfOwned; }, set(val) { pfOwned = val; } });
Object.defineProperty(window, "pfRender", { configurable: true, enumerable: true, get() { return pfRender; }, set(val) { pfRender = val; } });
Object.defineProperty(window, "pfOpen", { configurable: true, enumerable: true, get() { return pfOpen; }, set(val) { pfOpen = val; } });
Object.defineProperty(window, "pfClose", { configurable: true, enumerable: true, get() { return pfClose; }, set(val) { pfClose = val; } });
Object.defineProperty(window, "pgDash", { configurable: true, enumerable: true, get() { return pgDash; }, set(val) { pgDash = val; } });
Object.defineProperty(window, "pgPr", { configurable: true, enumerable: true, get() { return pgPr; }, set(val) { pgPr = val; } });
Object.defineProperty(window, "pgOd", { configurable: true, enumerable: true, get() { return pgOd; }, set(val) { pgOd = val; } });
Object.defineProperty(window, "auHide", { configurable: true, enumerable: true, get() { return auHide; }, set(val) { auHide = val; } });
Object.defineProperty(window, "auLeave", { configurable: true, enumerable: true, get() { return auLeave; }, set(val) { auLeave = val; } });
Object.defineProperty(window, "pfGo", { configurable: true, enumerable: true, get() { return pfGo; }, set(val) { pfGo = val; } });
Object.defineProperty(window, "pfRoute", { configurable: true, enumerable: true, get() { return pfRoute; }, set(val) { pfRoute = val; } });
Object.defineProperty(window, "acctMiss", { configurable: true, enumerable: true, get() { return acctMiss; }, set(val) { acctMiss = val; } });
Object.defineProperty(window, "auSet", { configurable: true, enumerable: true, get() { return auSet; }, set(val) { auSet = val; } });
Object.defineProperty(window, "auSw", { configurable: true, enumerable: true, get() { return auSw; }, set(val) { auSw = val; } });
Object.defineProperty(window, "auGo", { configurable: true, enumerable: true, get() { return auGo; }, set(val) { auGo = val; } });

window.$ = $;
window.$$ = $$;
window.t = t;
window.sc = sc;
window.bn = bn;
window.toast = toast;
window.closeAll = closeAll;
window.openSheet = openSheet;
window.fld = fld;
window.bad = bad;
window.spin = spin;
window.hdAv = hdAv;
window.setLb = setLb;
window.buySheet = buySheet;
window.rows = rows;
window.ptx = ptx;
window.showInfo = showInfo;
window.go = go;
window.auEn = auEn;
window.auPhone = auPhone;
window.auMail = auMail;
window.auBad = auBad;
window.auFxEnd = auFxEnd;
window.auTop = auTop;
window.auShow = auShow;
window.auBusy = auBusy;
window.dbSave = dbSave;
window.reindex = reindex;
window.slow = slow;
window.auMsg = auMsg;
window.bd = bd;
window.auCp = auCp;
window.auFirst = auFirst;
window.esc = esc;
window.ic = ic;
window.ini = ini;
window.pfEmpty = pfEmpty;
window.pfPct = pfPct;
window.cxEmb = cxEmb;
window.profile = profile;
window.bkCard = bkCard;
window.bkRender = bkRender;
window.rtBuild = rtBuild;
if (typeof hd !== 'undefined') window.hd = hd;
if (typeof items !== 'undefined') window.items = items;
if (typeof AU_T !== 'undefined') window.AU_T = AU_T;
if (typeof PG !== 'undefined') window.PG = PG;
if (typeof PUB !== 'undefined') window.PUB = PUB;
if (typeof PF_RT !== 'undefined') window.PF_RT = PF_RT;
if (typeof CXL !== 'undefined') window.CXL = CXL;
if (typeof CAT !== 'undefined') window.CAT = CAT;
if (typeof BOOKS !== 'undefined') window.BOOKS = BOOKS;
if (typeof BKCATS !== 'undefined') window.BKCATS = BKCATS;
if (typeof HM !== 'undefined') window.HM = HM;
