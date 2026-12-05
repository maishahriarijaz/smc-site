// Full-screen Book Checkout & Order Tracking module (ES Module)
import { escapeHtml, safeUrl } from '../utils/dom.js?v=40';

(function(){

(function () {
"use strict";
let ROOT = document.getElementById("ckp");
let $ = function (s, r) { return (r || ROOT).querySelector(s); };
let $$ = function (s, r) { return Array.prototype.slice.call((r || ROOT).querySelectorAll(s)); };
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function bn(n) { return Number(n || 0).toLocaleString("bn-BD"); }
function tk(n) { return "৳" + bn(n); }
function auEn(s) { return String(s || "").replace(/[০-৯]/g, function (d) { return "০১২৩৪৫৬৭৮৯".indexOf(d); }); }
function I(n) { return '<svg><use href="#cki-' + n + '"/></svg>'; }
function jget(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

let CFG = window.SMC_CONFIG || {};
let LIVE = !!(CFG.url && CFG.anonKey), BASE = String(CFG.url || "").replace(/\/+$/, "");
function rpc(name, body) {
  let h = { apikey: CFG.anonKey, "Content-Type": "application/json" };
  if (/^eyJ/.test(CFG.anonKey)) h.Authorization = "Bearer " + CFG.anonKey;
  let ac = "AbortController" in window ? new AbortController() : null, to = setTimeout(function () { if (ac) ac.abort(); }, 15000);
  return fetch(BASE + "/rest/v1/rpc/" + name, { method: "POST", headers: h, body: JSON.stringify(body || {}), signal: ac ? ac.signal : undefined, cache: "no-store" })
    .then(function (r) { clearTimeout(to); return r.json().catch(function () { return null; }).then(function (d) { if (!r.ok) { let e = new Error((d && (d.message || d.msg)) || "HTTP " + r.status); e.status = r.status; throw e; } return d; }); })
    .catch(function (e) { clearTimeout(to); throw e; });
}

/* ---- payment gateway (the #pay page) ----
   A method goes through the gateway when the gateway database (step21) has its number;
   the manual TrxID box below stays as the fallback when it does not. */
function gwOn(k) { let G = window.SMC_GATEWAY; return !!(G && G.methodOn && G.methodOn(k)); }
document.addEventListener("smc-gw-config", function () { if (S.view === "form") renderPay(); });

/* Bangladesh address data: division -> district -> upazila/thana (Dhaka also has city thanas). */
let GEO = {"ঢাকা":{"ঢাকা":["আদাবর","উত্তরখান","উত্তরা","ওয়ারী","কদমতলী","কলাবাগান","কাফরুল","কামরাঙ্গীরচর","কোতোয়ালী","ক্যান্টনমেন্ট","খিলক্ষেত","খিলগাঁও","গুলশান","গেণ্ডারিয়া","চকবাজার","ডেমরা","তুরাগ","তেজগাঁও","দক্ষিণখান","ধানমন্ডি","নিউমার্কেট","পল্টন","পল্লবী","বংশাল","বনানী","বাড্ডা","বিমানবন্দর","ভাটারা","মতিঝিল","মিরপুর","মুগদা","মোহাম্মদপুর","যাত্রাবাড়ী","রমনা","রামপুরা","লালবাগ","শাহজাহানপুর","শাহবাগ","শেরেবাংলা নগর","শ্যামপুর","সবুজবাগ","সূত্রাপুর","হাজারীবাগ","হাতিরঝিল","কেরাণীগঞ্জ","দোহার","ধামরাই","নবাবগঞ্জ","সাভার"],"কিশোরগঞ্জ":["অষ্টগ্রাম","ইটনা","কটিয়াদী","করিমগঞ্জ","কিশোরগঞ্জ সদর","কুলিয়ারচর","তাড়াইল","নিকলী","পাকুন্দিয়া","বাজিতপুর","ভৈরব","মিঠামইন","হোসেনপুর"],"গাজীপুর":["কাপাসিয়া","কালিয়াকৈর","কালীগঞ্জ","গাজীপুর সদর","শ্রীপুর"],"গোপালগঞ্জ":["কাশিয়ানী","কোটালীপাড়া","গোপালগঞ্জ সদর","টুংগীপাড়া","মুকসুদপুর"],"টাঙ্গাইল":["কালিহাতী","গোপালপুর","ঘাটাইল","টাঙ্গাইল সদর","দেলদুয়ার","ধনবাড়ী","নাগরপুর","বাসাইল","ভুয়াপুর","মধুপুর","মির্জাপুর","সখিপুর"],"নরসিংদী":["নরসিংদী সদর","পলাশ","বেলাবো","মনোহরদী","রায়পুরা","শিবপুর"],"নারায়ণগঞ্জ":["আড়াইহাজার","নারায়নগঞ্জ সদর","বন্দর","রূপগঞ্জ","সোনারগাঁ"],"ফরিদপুর":["আলফাডাঙ্গা","চরভদ্রাসন","নগরকান্দা","ফরিদপুর সদর","বোয়ালমারী","ভাঙ্গা","মধুখালী","সদরপুর","সালথা"],"মাদারীপুর":["কালকিনি","ডাসার","মাদারীপুর সদর","রাজৈর","শিবচর"],"মানিকগঞ্জ":["ঘিওর","দৌলতপুর","মানিকগঞ্জ সদর","শিবালয়","সাটুরিয়া","সিংগাইর","হরিরামপুর"],"মুন্সিগঞ্জ":["গজারিয়া","টংগীবাড়ি","মুন্সিগঞ্জ সদর","লৌহজং","শ্রীনগর","সিরাজদিখান"],"রাজবাড়ী":["কালুখালী","গোয়ালন্দ","পাংশা","বালিয়াকান্দি","রাজবাড়ী সদর"],"শরীয়তপুর":["গোসাইরহাট","জাজিরা","ডামুড্যা","নড়িয়া","ভেদরগঞ্জ","শরিয়তপুর সদর"]},"চট্টগ্রাম":{"চট্টগ্রাম":["আনোয়ারা","কর্ণফুলী","চন্দনাইশ","পটিয়া","ফটিকছড়ি","বাঁশখালী","বোয়ালখালী","মীরসরাই","রাউজান","রাঙ্গুনিয়া","লোহাগাড়া","সন্দ্বীপ","সাতকানিয়া","সীতাকুন্ড","হাটহাজারী"],"কক্সবাজার":["ঈদগাঁও","উখিয়া","কক্সবাজার সদর","কুতুবদিয়া","চকরিয়া","টেকনাফ","পেকুয়া","মহেশখালী","রামু"],"কুমিল্লা":["কুমিল্লা সদর","চান্দিনা","চৌদ্দগ্রাম","তিতাস","দাউদকান্দি","দেবিদ্বার","নাঙ্গলকোট","বরুড়া","বুড়িচং","ব্রাহ্মণপাড়া","মনোহরগঞ্জ","মুরাদনগর","মেঘনা","লাকসাম","লালমাই","সদর দক্ষিণ","হোমনা"],"খাগড়াছড়ি":["খাগড়াছড়ি সদর","গুইমারা","দিঘীনালা","পানছড়ি","মহালছড়ি","মাটিরাঙ্গা","মানিকছড়ি","রামগড়","লক্ষীছড়ি"],"চাঁদপুর":["কচুয়া","চাঁদপুর সদর","ফরিদগঞ্জ","মতলব উত্তর","মতলব দক্ষিণ","শাহরাস্তি\t","হাইমচর","হাজীগঞ্জ"],"নোয়াখালী":["কবিরহাট","কোম্পানীগঞ্জ","চাটখিল","নোয়াখালী সদর","বেগমগঞ্জ","সুবর্ণচর","সেনবাগ","সোনাইমুড়ী","হাতিয়া"],"ফেনী":["ছাগলনাইয়া","দাগনভূঞা","পরশুরাম","ফুলগাজী","ফেনী সদর","সোনাগাজী"],"বান্দরবান":["আলীকদম","থানচি","নাইক্ষ্যংছড়ি","বান্দরবান সদর","রুমা","রোয়াংছড়ি","লামা"],"ব্রাহ্মণবাড়িয়া":["আখাউড়া","আশুগঞ্জ","কসবা","নবীনগর","নাসিরনগর","বাঞ্ছারামপুর","বিজয়নগর","ব্রাহ্মণবাড়িয়া সদর","সরাইল"],"রাঙ্গামাটি":["কাউখালী","কাপ্তাই","জুরাছড়ি","নানিয়ারচর","বরকল","বাঘাইছড়ি","বিলাইছড়ি","রাঙ্গামাটি সদর","রাজস্থলী","লংগদু"],"লক্ষ্মীপুর":["কমলনগর","রামগঞ্জ","রামগতি","রায়পুর","লক্ষ্মীপুর সদর"]},"রাজশাহী":{"রাজশাহী":["গোদাগাড়ী","চারঘাট","তানোর","দুর্গাপুর","পবা","পুঠিয়া","বাগমারা","বাঘা","মোহনপুর"],"চাঁপাইনবাবগঞ্জ":["গোমস্তাপুর","চাঁপাইনবাবগঞ্জ সদর","নাচোল","ভোলাহাট","শিবগঞ্জ"],"জয়পুরহাট":["আক্কেলপুর","কালাই","ক্ষেতলাল","জয়পুরহাট সদর","পাঁচবিবি"],"নওগাঁ":["আত্রাই","ধামইরহাট","নওগাঁ সদর","নিয়ামতপুর","পত্নিতলা","পোরশা","বদলগাছী","মহাদেবপুর","মান্দা","রাণীনগর","সাপাহার"],"নাটোর":["গুরুদাসপুর","নলডাঙ্গা","নাটোর সদর","বড়াইগ্রাম","বাগাতিপাড়া","লালপুর","সিংড়া"],"পাবনা":["আটঘরিয়া","ঈশ্বরদী","চাটমোহর","পাবনা সদর","ফরিদপুর","বেড়া","ভাঙ্গুড়া","সাঁথিয়া","সুজানগর"],"বগুড়া":["আদমদিঘি","কাহালু","গাবতলী","দুপচাচিঁয়া","ধুনট","নন্দিগ্রাম","বগুড়া সদর","শাজাহানপুর","শিবগঞ্জ","শেরপুর","সারিয়াকান্দি","সোনাতলা"],"সিরাজগঞ্জ":["উল্লাপাড়া","কাজীপুর","কামারখন্দ","চৌহালি","তাড়াশ","বেলকুচি","রায়গঞ্জ","শাহজাদপুর","সিরাজগঞ্জ সদর"]},"খুলনা":{"খুলনা":["কয়রা","ডুমুরিয়া","তেরখাদা","দাকোপ","দিঘলিয়া","পাইকগাছা","ফুলতলা","বটিয়াঘাটা","রূপসা"],"কুষ্টিয়া":["কুমারখালী","কুষ্টিয়া সদর","খোকসা","দৌলতপুর","ভেড়ামারা","মিরপুর"],"চুয়াডাঙ্গা":["আলমডাঙ্গা","চুয়াডাঙ্গা সদর","জীবননগর","দামুড়হুদা"],"ঝিনাইদহ":["কালীগঞ্জ","কোটচাঁদপুর","ঝিনাইদহ সদর","মহেশপুর","শৈলকুপা","হরিণাকুন্ডু"],"নড়াইল":["কালিয়া","নড়াইল সদর","লোহাগড়া"],"বাগেরহাট":["কচুয়া","চিতলমারী","ফকিরহাট","বাগেরহাট সদর","মোংলা","মোড়েলগঞ্জ","মোল্লাহাট","রামপাল","শরণখোলা"],"মাগুরা":["মহম্মদপুর","মাগুরা সদর","শালিখা","শ্রীপুর"],"মেহেরপুর":["গাংনী","মুজিবনগর","মেহেরপুর সদর"],"যশোর":["অভয়নগর","কেশবপুর","চৌগাছা","ঝিকরগাছা","বাঘারপাড়া","মণিরামপুর","যশোর সদর","শার্শা"],"সাতক্ষীরা":["আশাশুনি","কলারোয়া","কালিগঞ্জ","তালা","দেবহাটা","শ্যামনগর","সাতক্ষীরা সদর"]},"বরিশাল":{"বরিশাল":["আগৈলঝাড়া","উজিরপুর","গৌরনদী","বরিশাল সদর","বাকেরগঞ্জ","বানারীপাড়া","বাবুগঞ্জ","মুলাদী","মেহেন্দিগঞ্জ","হিজলা"],"ঝালকাঠি":["কাঠালিয়া","ঝালকাঠি সদর","নলছিটি","রাজাপুর"],"পটুয়াখালী":["কলাপাড়া","গলাচিপা","দশমিনা","দুমকি","পটুয়াখালী সদর","বাউফল","মির্জাগঞ্জ","রাঙ্গাবালী"],"পিরোজপুর":["কাউখালী","জিয়ানগর","নাজিরপুর","নেছারাবাদ","পিরোজপুর সদর","ভান্ডারিয়া","মঠবাড়ীয়া"],"বরগুনা":["আমতলী","তালতলি","পাথরঘাটা","বরগুনা সদর","বামনা","বেতাগী"],"ভোলা":["চরফ্যাশন","তজুমদ্দিন","দৌলতখান","বোরহান উদ্দিন","ভোলা সদর","মনপুরা","লালমোহন"]},"সিলেট":{"সিলেট":["ওসমানী নগর","কানাইঘাট","কোম্পানীগঞ্জ","গোয়াইনঘাট","গোলাপগঞ্জ","জকিগঞ্জ","জৈন্তাপুর","দক্ষিণ সুরমা","ফেঞ্চুগঞ্জ","বালাগঞ্জ","বিয়ানীবাজার","বিশ্বনাথ","সিলেট সদর"],"মৌলভীবাজার":["কমলগঞ্জ","কুলাউড়া","জুড়ী","বড়লেখা","মৌলভীবাজার সদর","রাজনগর","শ্রীমঙ্গল"],"সুনামগঞ্জ":["ছাতক","জগন্নাথপুর","জামালগঞ্জ","তাহিরপুর","দক্ষিণ সুনামগঞ্জ","দিরাই","দোয়ারাবাজার","ধর্মপাশা","বিশ্বম্ভরপুর","মধ্যনগর","শাল্লা","সুনামগঞ্জ সদর"],"হবিগঞ্জ":["আজমিরীগঞ্জ","চুনারুঘাট","নবীগঞ্জ","বানিয়াচং","বাহুবল","মাধবপুর","লাখাই","হবিগঞ্জ সদর"]},"রংপুর":{"রংপুর":["কাউনিয়া","গংগাচড়া","তারাগঞ্জ","পীরগঞ্জ","পীরগাছা","বদরগঞ্জ","মিঠাপুকুর","রংপুর সদর"],"কুড়িগ্রাম":["উলিপুর","কুড়িগ্রাম সদর","চর রাজিবপুর","চিলমারী","নাগেশ্বরী","ফুলবাড়ী","ভুরুঙ্গামারী","রাজারহাট","রৌমারী"],"গাইবান্ধা":["গাইবান্ধা সদর","গোবিন্দগঞ্জ","পলাশবাড়ী","ফুলছড়ি","সাঘাটা","সাদুল্লাপুর","সুন্দরগঞ্জ"],"ঠাকুরগাঁও":["ঠাকুরগাঁও সদর","পীরগঞ্জ","বালিয়াডাঙ্গী","রাণীশংকৈল","হরিপুর"],"দিনাজপুর":["কাহারোল","খানসামা","ঘোড়াঘাট","চিরিরবন্দর","দিনাজপুর সদর","নবাবগঞ্জ","পার্বতীপুর","ফুলবাড়ী","বিরল","বিরামপুর","বীরগঞ্জ","বোচাগঞ্জ","হাকিমপুর"],"নীলফামারী":["কিশোরগঞ্জ","জলঢাকা","ডিমলা","ডোমার","নীলফামারী সদর","সৈয়দপুর"],"পঞ্চগড়":["আটোয়ারী","তেতুলিয়া","দেবীগঞ্জ","পঞ্চগড় সদর","বোদা"],"লালমনিরহাট":["আদিতমারী","কালীগঞ্জ","পাটগ্রাম","লালমনিরহাট সদর","হাতীবান্ধা"]},"ময়মনসিংহ":{"ময়মনসিংহ":["ঈশ্বরগঞ্জ","গফরগাঁও","গৌরীপুর","তারাকান্দা","ত্রিশাল","ধোবাউড়া","নান্দাইল","ফুলপুর","ফুলবাড়ীয়া","ভালুকা","ময়মনসিংহ সদর","মুক্তাগাছা","হালুয়াঘাট"],"জামালপুর":["ইসলামপুর","জামালপুর সদর","দেওয়ানগঞ্জ","বকশীগঞ্জ","মাদারগঞ্জ","মেলান্দহ","সরিষাবাড়ী"],"নেত্রকোণা":["আটপাড়া","কলমাকান্দা","কেন্দুয়া","খালিয়াজুরী","দুর্গাপুর","নেত্রকোণা সদর","পূর্বধলা","বারহাট্টা","মদন","মোহনগঞ্জ"],"শেরপুর":["ঝিনাইগাতী","নকলা","নালিতাবাড়ী","শেরপুর সদর","শ্রীবরদী"]}};
let DV_LIST = Object.keys(GEO);
/* Estimated delivery time shown to the customer. Edit the two texts to match your courier. */
let ETA = { inside: "১–২ কর্মদিবস", outside: "৩–৫ কর্মদিবস" };
function etaOf(dz) { return dz === "ঢাকা" ? ETA.inside : ETA.outside; }
function distsOf(dv) { return GEO[dv] ? Object.keys(GEO[dv]) : []; }
function upsOf(dv, dz) { return GEO[dv] && GEO[dv][dz] ? GEO[dv][dz] : []; }
function opts(arr, ph) { return '<option value="">' + ph + "</option>" + arr.map(function (x) { return "<option>" + esc(x) + "</option>"; }).join(""); }
function sel(id, label, ph, err, off) {
  return '<label class="ckf" id="f_' + id + '"><span>' + label + '</span><select id="' + id + '"' + (off ? " disabled" : "") + ' autocomplete="off">' + opts([], ph) + '</select><div class="cker">' + err + "</div></label>";
}
function fillSel(id, arr, ph, cur) {
  let e = $("#" + id); if (!e) return "";
  e.innerHTML = opts(arr, ph); e.disabled = !arr.length;
  e.value = cur && arr.indexOf(cur) > -1 ? cur : "";
  return e.value;
}
let PM = [
  { k: "COD", n: "ক্যাশ অন ডেলিভারি", s: "বই হাতে পেয়ে টাকা দিন", c: "#18181b", l: "৳" },
  { k: "bKash", n: "bKash", s: "Send Money", c: "#e2136e", l: "bK" },
  { k: "Nagad", n: "Nagad", s: "Send Money", c: "#f26522", l: "Ng" },
  { k: "Rocket", n: "Rocket", s: "Send Money", c: "#8c3494", l: "Rk" }
];

let S = { items: [], fromCart: false, pay: {}, method: "COD", busy: false, view: "load", done: null, ship: 60, dist: "", form: {} };
/* PF-A1: delivery charge is admin-configurable (Admin → Website Settings → pub.contact.shipInside/shipOutside).
   Defaults keep the old behaviour until the admin saves different numbers. */
let SHIP = { inside: 60, outside: 120 };
function jsonbNum(v) {
  if (typeof v === "boolean" || v == null || v === "") return null;
  let n = Number(v);
  return isFinite(n) && n >= 0 && n <= 100000 ? n : null;
}

/* load items */
function clean(x) {
  let q = Math.min(10, Math.max(1, parseInt(x.qty, 10) || 1));
  return { id: String(x.id), t: String(x.t || x.id), s: String(x.s || ""), p: Number(x.p) || 0, o: Number(x.o) || Number(x.p) || 0, cv: /^https?:\/\//i.test(String(x.cv || "")) ? String(x.cv) : "", a: /^#[0-9a-f]{3,8}$/i.test(x.a) ? x.a : "#ea3a49", b: /^#[0-9a-f]{3,8}$/i.test(x.b) ? x.b : "#6e1a2a", sym: String(x.sym || "∑"), qty: q };
}
function fromSite(D, ids) {
  let out = [];
  (D.books || []).forEach(function (b) {
    if (b.status !== "pub" || !ids[b.id]) return;
    if (b.stock != null && Number(b.stock) <= 0) return;
    out.push(clean({ id: b.id, t: b.title, s: b.subtitle, p: b.price, o: b.old_price, cv: b.cover, a: b.color_a, b: b.color_b, sym: b.symbol, qty: b.stock != null ? Math.min(ids[b.id], Math.max(1, Number(b.stock))) : ids[b.id] }));
  });
  return out;
}
function cachedSite() { let c = jget("smc.pub.v1"); if (c && typeof c.raw === "string") { try { return JSON.parse(c.raw); } catch (e) {} } return null; }
function loadItems() {
  let ck = jget("smc.ck");
  if (ck && Array.isArray(ck.items) && ck.items.length) { S.items = ck.items.map(clean); S.fromCart = !!ck.cart; return; }
  let db = jget("smc.v2"), cart = db && db.cart || {}, ids = {}, any = false;
  Object.keys(cart).forEach(function (k) { if (cart[k] > 0) { ids[k] = cart[k]; any = true; } });
  let D = cachedSite();
  if (any && D) { S.items = fromSite(D, ids); S.fromCart = true; }
}
function saveCart() {
  if (S.fromCart) {
    if (window.SMC_CK) window.SMC_CK.setCart(S.items);
  }
  jset("smc.ck", { t: Date.now(), cart: S.fromCart ? 1 : 0, items: S.items });
}
function clearCart() {
  try { localStorage.removeItem("smc.ck"); } catch (e) {}
  if (S.fromCart && window.SMC_CK) window.SMC_CK.clear();
}

/* totals */
function calc() {
  let sub = 0, cnt = 0, old = 0;
  S.items.forEach(function (x) { sub += x.p * x.qty; old += x.o * x.qty; cnt += x.qty; });
  let ship = S.dist ? (S.dist === "ঢাকা" ? SHIP.inside : SHIP.outside) : 0;
  return { sub: sub, cnt: cnt, ship: ship, total: sub + ship, save: Math.max(0, old - sub) };
}

/* ui helpers */
function steps(n) {
  let a = ["কার্ট", "ঠিকানা ও পেমেন্ট", "নিশ্চিত"], h = "";
  a.forEach(function (x, i) {
    let c = i < n ? "ckdn" : i === n ? "ckon" : "";
    h += '<div class="st ' + c + '"><b>' + (i < n ? I("ck") : bn(i + 1)) + "</b><span>" + x + "</span></div>" + (i < 2 ? '<div class="st-l ' + (i < n ? "ckdn" : "") + '"></div>' : "");
  });
  $("#steps").innerHTML = h;
}
function cover(x) { return '<div class="cv" style="background:linear-gradient(150deg,' + x.a + "," + x.b + ')">' + (x.cv ? '<img src="' + esc(x.cv) + '" alt="" loading="lazy">' : esc(x.sym)) + "</div>"; }
function copy(t) {
  let done = function () { toast("কপি হয়েছে"); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { fb(); });
  else fb();
  function fb() { let e = document.createElement("textarea"); e.value = t; e.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(e); e.select(); try { document.execCommand("copy"); done(); } catch (x) {} e.remove(); }
}
function fld(id, label, type, ph, err, extra) {
  return '<label class="ckf" id="f_' + id + '"><span>' + label + "</span>" + '<input id="' + id + '" type="' + type + '" placeholder="' + ph + '" autocomplete="' + (extra && extra.ac || "off") + '"' + (extra && extra.mode ? ' inputmode="' + extra.mode + '"' : "") + (extra && extra.max ? ' maxlength="' + extra.max + '"' : "") + '><div class="cker">' + err + "</div></label>";
}
function bad(id) { let f = $("#f_" + id); if (!f) return; let dt = f.closest("details"); if (dt) dt.open = true; f.classList.remove("ckerr"); void f.offsetWidth; f.classList.add("ckerr"); f.scrollIntoView({ block: "center", behavior: "smooth" }); let i = $("#" + id); if (i) setTimeout(function () { i.focus({ preventScroll: true }); }, 250); }

/* views */
function viewEmpty() {
  steps(0); $("#bar").hidden = true;
  $("#app").innerHTML = '<div class="mid"><div class="ckcard hero"><div class="big mu">' + I("bag") + '</div><h1>আপনার কার্ট খালি</h1><p>কেনার জন্য কোনো বই নির্বাচন করা নেই। বই বেছে নিয়ে আবার চেকআউটে আসুন।</p><div style="margin-top:22px;display:grid;gap:10px"><a class="cta" href="index.html#books" style="text-decoration:none">বইগুলো দেখুন</a><button class="ghost" id="e-trk" type="button">আগের অর্ডার ট্র্যাক করুন</button></div></div></div>';
  $("#e-trk").onclick = viewTrack;
}

function viewForm() {
  S.view = "form"; steps(1);
  let info = jget("smc.ckinfo") || {};
  S.form.ty = S.form.ty || info.ty || "বাসা";
  $("#app").innerHTML = '<div class="grid">'
    + '<section>'
    + '<div class="ckcard"><h2><span class="n">১</span>যোগাযোগের তথ্য</h2><div class="ckrow2">'
    + fld("n1", "আপনার নাম", "text", "পুরো নাম", "নাম লিখুন", { ac: "name" })
    + fld("p1", "মোবাইল নম্বর", "tel", "01XXXXXXXXX", "সঠিক ১১ ডিজিটের নম্বর দিন", { ac: "tel", mode: "numeric", max: 14 })
    + '</div><div class="hint">ডেলিভারির আগে কুরিয়ার/আমাদের টিম এই নম্বরে কল করবে, তাই চালু নম্বর দিন।</div><details class="ckmore" id="more1"><summary>আরেকটি নম্বর বা ইমেইল দিন <em>(ঐচ্ছিক)</em></summary><div class="ckrow2">'
    + fld("p2", 'বিকল্প মোবাইল <em>(ঐচ্ছিক)</em>', "tel", "01XXXXXXXXX", "সঠিক ১১ ডিজিটের নম্বর দিন বা ফাঁকা রাখুন", { ac: "off", mode: "numeric", max: 14 })
    + fld("em", 'ইমেইল <em>(ঐচ্ছিক)</em>', "email", "ইমেইল", "সঠিক ইমেইল দিন বা ফাঁকা রাখুন", { ac: "email", max: 60 })
    + '</div></details></div>'
    + '<div class="ckcard"><h2><span class="n">২</span>ডেলিভারি ঠিকানা</h2>'
    + '<div class="ckrow2">' + sel("dv", "বিভাগ", "বিভাগ নির্বাচন করুন", "বিভাগ নির্বাচন করুন") + sel("dz", "জেলা", "আগে বিভাগ নির্বাচন করুন", "জেলা নির্বাচন করুন", true) + "</div>"
    + sel("up", "উপজেলা / থানা", "আগে জেলা নির্বাচন করুন", "উপজেলা / থানা নির্বাচন করুন", true)
    + '<label class="ckf" id="f_a1"><span>পূর্ণ ঠিকানা</span><textarea id="a1" rows="3" maxlength="200" placeholder="বাড়ি, রোড, এলাকা" autocomplete="street-address"></textarea><div class="cker">কমপক্ষে ৮ অক্ষরের ঠিকানা লিখুন (বাড়ি, রোড, মহল্লা)</div></label>'
    + '<details class="ckmore" id="more2"><summary>ল্যান্ডমার্ক ও ঠিকানার ধরন <em>(ঐচ্ছিক)</em></summary>'
    + fld("lm", 'ল্যান্ডমার্ক <em class="rec">প্রস্তাবিত</em>', "text", "মসজিদের পাশে", "", { max: 80 })
    + '<div class="ckf" id="f_ty"><span>ঠিকানার ধরন</span><div class="ckty" id="ty"><button type="button" data-t="বাসা">বাসা</button><button type="button" data-t="অফিস">অফিস</button></div></div>'
    + '</details><div class="hint" id="shiphint"></div></div>'
    + '<div class="ckcard"><h2><span class="n">৩</span>পেমেন্ট পদ্ধতি</h2><div class="ckpm" id="pm"></div><div id="pbox"></div></div>'
    + '<div class="ckcard"><h2>অতিরিক্ত নোট <small>ঐচ্ছিক</small></h2><label class="ckf"><textarea id="nt" rows="2" maxlength="150" placeholder="নোট লিখুন"></textarea></label></div>'
    + "</section>"
    + '<aside class="cksum"><div class="ckcard"><h2>' + I("bag") + 'আপনার অর্ডার <small id="cnt"></small></h2><div id="items"></div><div class="tot" id="tot"></div>'
    + '<button class="cta" id="go" type="button" style="margin-top:16px"><span>অর্ডার নিশ্চিত করুন</span></button>'
    + '<p class="fine">অর্ডার করলে আমাদের ডেলিভারি নীতিতে সম্মত হচ্ছেন বলে ধরা হবে</p>'
    + '<div class="trust"><div>' + I("truck") + "সারা দেশে<br>হোম ডেলিভারি</div><div>" + I("shield") + "নিরাপদ<br>অর্ডার</div><div>" + I("phone") + "কনফার্মেশন<br>কল</div></div></div></aside></div>";
  let F = function (k) { return S.form[k] != null ? S.form[k] : (info[k] || ""); };
  ["n1", "p1", "p2", "em", "a1", "lm"].forEach(function (k) { $("#" + k).value = F(k); });
  $("#nt").value = S.form.nt || "";
  if (F("p2") || F("em")) $("#more1").open = true;
  if (F("lm") || S.form.ty === "অফিস") $("#more2").open = true;
  fillSel("dv", DV_LIST, "বিভাগ নির্বাচন করুন", F("dv"));
  setDiv($("#dv").value, F("dz"), F("up"), true);
  [["p1", 11], ["p2", 11]].forEach(function (x) { let e = $("#" + x[0]); e.addEventListener("input", function () { e.value = auEn(e.value).replace(/\D/g, "").slice(0, x[1]); }); });
  $$(".ckf input,.ckf textarea,.ckf select").forEach(function (e) { e.addEventListener("input", function () { let f = e.closest(".ckf"); if (f) f.classList.remove("ckerr"); S.form[e.id] = e.value; }); });
  $("#dv").onchange = function () { this.closest(".ckf").classList.remove("ckerr"); setDiv(this.value, "", ""); };
  $("#dz").onchange = function () { this.closest(".ckf").classList.remove("ckerr"); S.dist = this.value; S.form.dz = this.value; fillUps(""); renderTotals(); };
  $("#up").onchange = function () { this.closest(".ckf").classList.remove("ckerr"); S.form.up = this.value; };
  let tyBtns = $$("#ty button"), paintTy = function () { tyBtns.forEach(function (b) { b.classList.toggle("ckon", b.dataset.t === S.form.ty); }); };
  tyBtns.forEach(function (b) { b.onclick = function () { S.form.ty = b.dataset.t; paintTy(); }; }); paintTy();
  $("#go").onclick = submit; $("#bar-go").onclick = submit; $("#bar").hidden = false;
  renderItems(); renderTotals(); renderPay();
}
function setDiv(dv, dz, up, quiet) {
  S.div = GEO[dv] ? dv : ""; S.form.dv = S.div;
  S.dist = fillSel("dz", distsOf(S.div), S.div ? "জেলা নির্বাচন করুন" : "আগে বিভাগ নির্বাচন করুন", dz); S.form.dz = S.dist;
  fillUps(up);
  if (!quiet) renderTotals();
}
function fillUps(up) {
  fillSel("up", upsOf(S.div, S.dist), S.dist ? "উপজেলা / থানা নির্বাচন করুন" : "আগে জেলা নির্বাচন করুন", up);
  S.form.up = $("#up") ? $("#up").value : "";
}

function renderItems() {
  let h = S.items.map(function (x, i) {
    return '<div class="it" data-i="' + i + '">' + cover(x) + '<div class="it-b"><b>' + esc(x.t) + "</b><small>" + esc(x.s) + '</small><div class="it-f"><div class="q"><button type="button" data-q="-" aria-label="কমান">−</button><span>' + bn(x.qty) + '</span><button type="button" data-q="+" aria-label="বাড়ান">+</button></div>'
      + '<div class="ckpr">' + (x.o > x.p ? "<s>" + tk(x.o * x.qty) + "</s>" : "") + tk(x.p * x.qty) + '</div></div><button class="rm" type="button" data-q="x">সরিয়ে দিন</button></div></div>';
  }).join("");
  $("#items").innerHTML = h;
  $("#items").onclick = function (e) {
    let b = e.target.closest("[data-q]"); if (!b) return;
    let i = +b.closest("[data-i]").dataset.i, x = S.items[i], a = b.dataset.q;
    if (a === "x") S.items.splice(i, 1);
    else if (a === "+") { if (x.qty < 10) x.qty++; else toast("একসাথে সর্বোচ্চ ১০টি"); }
    else x.qty = Math.max(1, x.qty - 1);
    saveCart();
    if (!S.items.length) return viewEmpty();
    renderItems(); renderTotals();
  };
}
function renderTotals() {
  let c = calc(), shipRange = SHIP.inside === SHIP.outside ? tk(SHIP.inside) : tk(Math.min(SHIP.inside, SHIP.outside)) + "–" + tk(Math.max(SHIP.inside, SHIP.outside));
  $("#cnt").textContent = bn(c.cnt) + "টি বই";
  $("#tot").innerHTML = "<div><span>বইয়ের মূল্য</span><span>" + tk(c.sub) + "</span></div>"
    + (c.save ? '<div class="sv"><span>আপনার সাশ্রয়</span><span>−' + tk(c.save) + "</span></div>" : "")
    + "<div><span>ডেলিভারি চার্জ</span><span>" + (S.dist ? tk(c.ship) : shipRange + " (জেলা অনুযায়ী)") + '</span></div>' + (S.dist ? "<div><span>আনুমানিক ডেলিভারি</span><span>" + etaOf(S.dist) + "</span></div>" : "") + '<div class="g"><span>সর্বমোট</span><b>' + tk(c.total) + (S.dist ? "" : " + ডেলিভারি") + "</b></div>";
  $("#bar-t").textContent = tk(c.total) + (S.dist ? "" : " + ডেলিভারি");
  let h = $("#shiphint"); if (h) h.textContent = S.dist ? (S.dist === "ঢাকা" ? "ঢাকা জেলার ভেতরে ডেলিভারি চার্জ ৳" + bn(SHIP.inside) : "ঢাকার বাইরে ডেলিভারি চার্জ ৳" + bn(SHIP.outside)) + " · আনুমানিক ডেলিভারি " + etaOf(S.dist) : "ঢাকা জেলার ভেতরে ৳" + bn(SHIP.inside) + ", ঢাকার বাইরে ৳" + bn(SHIP.outside) + " ডেলিভারি চার্জ। জেলা বেছে নিলে ডেলিভারি সময় দেখাবে।";
  renderPayBox();
}
function renderPay() {
  $("#pm").innerHTML = PM.map(function (m) {
    let off = m.k !== "COD" && !S.pay[m.k.toLowerCase()] && !gwOn(m.k);
    return '<button type="button" data-m="' + m.k + '"' + (off ? " disabled" : "") + ' class="' + (S.method === m.k ? "ckon" : "") + '"><i class="' + (m.k === "COD" ? "" : "pml") + '" style="background:' + (m.k === "COD" ? m.c : "#fff") + '">' + (m.k === "COD" ? m.l : '<img src="assets/pay-' + m.k + '.webp" alt="" width="38" height="38">') + "</i><span><b>" + m.n + "</b><small>" + (off ? "শীঘ্রই আসছে" : m.s) + '</small></span><em class="ckk">' + I("ck") + "</em></button>";
  }).join("");
  $("#pm").onclick = function (e) { let b = e.target.closest("button[data-m]"); if (!b || b.disabled) return; S.method = b.dataset.m; renderPay(); };
  renderPayBox();
}
function renderPayBox() {
  let box = $("#pbox"); if (!box) return;
  if (S.method === "COD") { box.innerHTML = '<div class="cod">' + I("info") + "<span>পণ্য হাতে পাওয়ার সময় ডেলিভারি ম্যানকে টাকা দিন। কোনো অগ্রিম পেমেন্ট লাগবে না।</span></div>"; return; }
 /* gateway method: the secure #pay page shows the number, the steps and collects the TrxID */
  if (gwOn(S.method) && !S.gwFail) {
    box.innerHTML = '<div class="pbox"><p>১) নিচের বাটনে চাপ দিলে <b>নিরাপদ পেমেন্ট গেটওয়ে</b> খুলবে — সেখানে ' + esc(S.method) + " নম্বর, পরিমাণ ও পেমেন্টের ধাপ দেখানো হবে</p>"
      + "<p>২) পেমেন্ট শেষে Transaction ID গেটওয়ে পেজেই জমা হবে — আলাদা কিছু লিখতে হবে না</p>"
      + '<button type="button" class="cta" id="gw-go" style="margin-top:4px">গেটওয়েতে পেমেন্ট করুন</button>'
      + '<p style="font-size:12px;margin-top:8px;opacity:.75">অর্ডারটি আগে তৈরি হবে, তারপর পেমেন্ট পেজ খুলবে।</p></div>';
    let gb = $("#gw-go");
    if (gb) gb.onclick = function () { if (S.busy) return; gb.disabled = true; submit(); };
    return;
  }
  let keep = { tx: $("#ck-tx") && $("#ck-tx").value, sn: $("#sn") && $("#sn").value };
  let no = S.pay[S.method.toLowerCase()], c = calc();
  box.innerHTML = '<div class="pbox"><p>১) আপনার ' + esc(S.method) + " অ্যাপ থেকে নিচের নম্বরে <b>Send Money</b> করুন <b>" + tk(c.total) + "</b></p>"
    + '<div class="num"><b>' + esc(no) + '</b><button class="ckcp" type="button" id="cpn">' + I("copy") + "কপি</button></div>"
    + "<p>২) পেমেন্ট শেষে পাওয়া Transaction ID ও যে নম্বর থেকে পাঠিয়েছেন সেটি লিখুন</p>"
    + fld("ck-tx", "ট্রানজেকশন আইডি (TrxID)", "text", "8N7A6D5E4C", "৮–১২ অক্ষরের সঠিক TrxID দিন", { max: 12 })
    + fld("sn", "যে নম্বর থেকে পাঠিয়েছেন", "tel", "01XXXXXXXXX", "সঠিক ১১ ডিজিটের নম্বর দিন", { mode: "numeric", max: 11 }) + "</div>";
  $("#cpn").onclick = function () { copy(no); };
  let tx = $("#ck-tx"), sn = $("#sn");
  tx.value = keep.tx || S.form.tx || ""; sn.value = keep.sn || S.form.sn || "";
  tx.addEventListener("input", function () { tx.value = tx.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase(); S.form.tx = tx.value; tx.closest(".ckf").classList.remove("ckerr"); });
  sn.addEventListener("input", function () { sn.value = auEn(sn.value).replace(/\D/g, "").slice(0, 11); S.form.sn = sn.value; sn.closest(".ckf").classList.remove("ckerr"); });
}

/* submit */
function setBusy(b) {
  S.busy = b;
  [$("#go"), $("#bar-go")].forEach(function (x) { if (!x) return; x.disabled = b; x.innerHTML = b ? '<i class="ckspin"></i><span>অপেক্ষা করুন…</span>' : "<span>অর্ডার নিশ্চিত করুন</span>"; });
}
function submit() {
  if (S.busy) return;
  let v = function (id) { let e = $("#" + id); return e ? e.value.trim() : ""; };
  let okPh = function (x) { return /^01[3-9][0-9]{8}$/.test(auEn(x)); };
  if (v("n1").length < 2) return bad("n1");
  if (!okPh(v("p1"))) return bad("p1");
  if (v("p2") && !okPh(v("p2"))) return bad("p2");
  if (v("em") && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("em"))) return bad("em");
  if (!v("dv")) return bad("dv");
  if (!v("dz")) return bad("dz");
  if (!v("up")) return bad("up");
  if (v("a1").length < 8) return bad("a1");
  let gwFlow = S.method !== "COD" && !S.gwFail && gwOn(S.method);
  if (S.method !== "COD" && !gwFlow) {
    if (!/^[A-Za-z0-9]{8,12}$/.test(v("ck-tx"))) return bad("ck-tx");
    if (!okPh(v("sn"))) return bad("sn");
  }
  let c = calc(), dv = v("dv"), dz = v("dz"), up = v("up"), a1 = v("a1"), lm = v("lm"), ty = S.form.ty || "বাসা", p2 = v("p2") ? auEn(v("p2")) : "", em = v("em"), unote = v("nt");
 /* the order table has one address + one note column, so the extra details are packed into them */
  let addr = a1 + ", " + up + (lm ? " (ল্যান্ডমার্ক: " + lm + ")" : "");
  let meta = ["ঠিকানা: " + ty]; if (p2) meta.push("বিকল্প নম্বর: " + p2); if (em) meta.push("ইমেইল: " + em);
  let note = (meta.join(" | ") + (unote ? " | নোট: " + unote : "")).slice(0, 300);
  let order = { name: v("n1"), phone: auEn(v("p1")), district: dz, address: addr, method: S.method, trx: S.method === "COD" || gwFlow ? null : v("ck-tx"), sender: S.method === "COD" || gwFlow ? null : auEn(v("sn")), note: note,
    full: a1 + ", " + up + ", " + dz + ", " + dv + " বিভাগ", dz: dz, lm: lm, p2: p2, unote: unote,
    info: { name: v("n1"), phone: auEn(v("p1")), n1: v("n1"), p1: auEn(v("p1")), p2: p2, em: em, dv: dv, dz: dz, up: up, a1: a1, lm: lm, ty: ty } };
  setBusy(true);
  let fin = function (id, total) {
    jset("smc.ckinfo", order.info);
    S.done = { id: id, total: total, sub: c.sub, ship: c.ship, cnt: c.cnt, order: order, items: S.items.map(function (x) { return { t: x.t, s: x.s, qty: x.qty, p: x.p, a: x.a, b: x.b, sym: x.sym }; }), at: Date.now() };
    clearCart(); S.items = []; setBusy(false); viewDone();
  };
 /* back from the #pay gateway: the order already exists, so finish the view either way */
  let gwDone = function (st) {
    let d = S.gwPend; S.gwPend = null; setBusy(false);
    if (!d) return;
    if (!OPEN) show();
    fin(d.id, d.total);
    if (S.done) { if (st === "submitted") S.done.gw = true; else S.done.gwCancel = true; viewDone(); }
  };
  let body = { p_name: order.name, p_phone: order.phone, p_district: order.district, p_address: order.address, p_method: order.method,
    p_items: S.items.map(function (x) { return { id: x.id, qty: x.qty }; }), p_trx: order.trx, p_sender: order.sender, p_note: order.note };
  if (gwFlow) body.p_pending_payment = true; /* step21 SQL: place the order first, the #pay page collects the TrxID next */
  rpc("create_book_order", body)
    .then(function (r) {
      if (r && r.ok && gwFlow && window.SMC_GATEWAY) {
        S.gwPend = { id: r.id, total: r.total };
        window.SMC_GATEWAY.open({ kind: "book", orderId: r.id, amount: r.total, method: order.method, phone: order.phone, done: gwDone })
          .catch(function () { gwDone(""); });
        return;
      }
      if (r && r.ok) fin(r.id, r.total);
      else { setBusy(false); toast((r && r.msg) || "অর্ডার হয়নি, আবার চেষ্টা করুন"); }
    })
    .catch(function (e) {
      setBusy(false);
      if (gwFlow) { S.gwFail = true; renderPayBox(); toast("গেটওয়ে এখন পাওয়া যাচ্ছে না — TrxID দিয়ে নিশ্চিত করুন"); return; }
      toast(e && e.name === "AbortError" ? "সময় শেষ, আবার চেষ্টা করুন" : "ইন্টারনেট সমস্যা, আবার চেষ্টা করুন");
    });
}

/* success */
function viewDone() {
  let d = S.done, o = d.order; S.view = "done"; steps(3); $("#bar").hidden = true; scrollTo(0, 0);
  let cod = o.method === "COD";
  $("#app").innerHTML = '<div class="mid"><div class="ckcard hero"><div class="big">' + I("ck") + "</div><h1>অর্ডার সম্পন্ন হয়েছে!</h1><p>ধন্যবাদ, " + esc(o.name) + "। আমরা শীঘ্রই আপনার নম্বরে কল করে অর্ডার কনফার্ম করব।</p>"
    + '<div class="oid"><b>' + esc(d.id) + '</b><button class="ckcp" id="cid" type="button">' + I("copy") + "কপি</button></div>"
    + '<p style="font-size:13px">অর্ডার নম্বরটি সংরক্ষণ করুন — ট্র্যাক করতে এটি ও আপনার মোবাইল নম্বর লাগবে।</p></div>'
    + '<div class="ckcard"><h2>অর্ডারের বিবরণ</h2>' + d.items.map(function (x) { return '<div class="it">' + cover(x) + '<div class="it-b"><b>' + esc(x.t) + "</b><small>" + esc(x.s) + " · " + bn(x.qty) + 'টি</small></div><div class="ckpr">' + tk(x.p * x.qty) + "</div></div>"; }).join("")
    + '<div class="tot"><div><span>বইয়ের মূল্য</span><span>' + tk(d.sub) + "</span></div><div><span>ডেলিভারি চার্জ</span><span>" + tk(d.ship) + '</span></div><div class="g"><span>সর্বমোট</span><b>' + tk(d.total) + "</b></div></div></div>"
    + '<div class="ckcard"><h2>ডেলিভারি ও পেমেন্ট</h2><div class="kv"><div><span>নাম</span><span>' + esc(o.name) + "</span></div><div><span>মোবাইল</span><span>" + esc(o.phone) + "</span></div><div><span>ঠিকানা</span><span>" + esc(o.full) + "</span></div>" + (o.lm ? "<div><span>ল্যান্ডমার্ক</span><span>" + esc(o.lm) + "</span></div>" : "") + (o.p2 ? "<div><span>বিকল্প নম্বর</span><span>" + esc(o.p2) + "</span></div>" : "") + "<div><span>আনুমানিক ডেলিভারি</span><span>" + etaOf(o.dz) + "</span></div><div><span>পেমেন্ট</span><span>" + (cod ? "ক্যাশ অন ডেলিভারি" : d.gw ? esc(o.method) + " · গেটওয়েতে জমা হয়েছে (যাচাই চলছে)" : d.gwCancel ? esc(o.method) + " · পেমেন্ট জমা হয়নি" : esc(o.method) + " · TrxID " + esc(o.trx)) + "</span></div>" + (o.unote ? "<div><span>নোট</span><span>" + esc(o.unote) + "</span></div>" : "") + "</div>"
    + (cod ? "" : '<div class="alert">' + I("clock") + "<span>" + (d.gw ? "পেমেন্ট গেটওয়েতে জমা হয়েছে — আমরা TrxID যাচাই করে অর্ডার কনফার্ম করব।" : d.gwCancel ? "পেমেন্ট এখনো জমা হয়নি — কনফার্মেশন কলে আমরা পেমেন্টের ব্যবস্থা নেব।" : "আমরা আপনার TrxID যাচাই করে অর্ডার কনফার্ম করব।") + "</span></div>") + "</div>"
    + '<div class="ckcard"><h2>এরপর কী হবে</h2><ul class="cktl"><li class="ckon cur"><i>' + I("ck") + "</i><b>অর্ডার গৃহীত</b><small>আপনার অর্ডার আমাদের কাছে পৌঁছেছে</small></li><li><i></i><b>কনফার্মেশন</b><small>ফোনে কনফার্ম করা হবে</small></li><li><i></i><b>কুরিয়ারে হস্তান্তর</b><small>ট্র্যাকিং নম্বর পাবেন</small></li><li><i></i><b>ডেলিভারি</b><small>আপনার ঠিকানায় বই পৌঁছাবে</small></li></ul></div>"
    + '<div style="display:grid;gap:10px"><button class="cta" id="d-trk" type="button">অর্ডার ট্র্যাক করুন</button><a class="ghost" href="index.html#books">আরও বই দেখুন</a></div></div>';
  $("#cid").onclick = function () { copy(d.id); };
  $("#d-trk").onclick = function () { viewTrack(d.id, o.phone); };
}

/* track */
let TL = [["pending", "অর্ডার গৃহীত", "created"], ["confirmed", "কনফার্ম হয়েছে", "confirmed_at"], ["shipped", "কুরিয়ারে পাঠানো হয়েছে", "shipped_at"], ["delivered", "ডেলিভারি সম্পন্ন", "delivered_at"]];
function dt(x) { try { return new Date(x).toLocaleString("bn-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } }
function viewTrack(id, phone) {
  S.view = "track"; steps(0); $("#bar").hidden = true; $("#steps").innerHTML = "";
  $("#app").innerHTML = '<div class="mid"><div class="ckcard"><h2>অর্ডার ট্র্যাক করুন</h2>' + fld("t-id", "অর্ডার নম্বর", "text", "BK8F2A91CD", "অর্ডার নম্বর লিখুন", { max: 14 }) + fld("t-ph", "মোবাইল নম্বর", "tel", "01XXXXXXXXX", "সঠিক ১১ ডিজিটের নম্বর দিন", { mode: "numeric", max: 11 })
    + '<button class="cta" id="t-go" type="button" style="margin-top:6px">খুঁজুন</button></div><div id="t-res"></div></div>';
  let info = jget("smc.ckinfo") || {};
  $("#t-id").value = typeof id === "string" ? id : ""; $("#t-ph").value = typeof phone === "string" ? phone : (info.phone || "");
  $("#t-id").addEventListener("input", function () { this.value = this.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase(); });
  $("#t-ph").addEventListener("input", function () { this.value = auEn(this.value).replace(/\D/g, "").slice(0, 11); });
  $("#t-go").onclick = doTrack;
  if ($("#t-id").value && $("#t-ph").value) doTrack();
}
function doTrack() {
  let id = $("#t-id").value.trim(), ph = auEn($("#t-ph").value.trim());
  if (id.length < 6) return bad("t-id");
  if (!/^01[3-9][0-9]{8}$/.test(ph)) return bad("t-ph");
  let go = $("#t-go"); go.disabled = true; go.innerHTML = '<i class="ckspin"></i><span>খোঁজা হচ্ছে…</span>';
  let fin = function () { go.disabled = false; go.textContent = "খুঁজুন"; };
  rpc("track_book_order", { p_id: id, p_phone: ph }).then(function (r) { fin(); showTrack(r); }).catch(function () { fin(); toast("ইন্টারনেট সমস্যা, আবার চেষ্টা করুন"); });
}
function showTrack(r) {
  let box = $("#t-res");
  if (!r || !r.ok) { box.innerHTML = '<div class="ckcard"><div class="alert" style="margin:0">' + I("info") + "<span>" + esc(r && r.msg || "অর্ডার পাওয়া যায়নি") + " — নম্বর ও মোবাইল মিলিয়ে দেখুন।</span></div></div>"; return; }
  let idx = { pending: 0, confirmed: 1, shipped: 2, delivered: 3 }[r.status], canc = r.status === "cancelled";
  let tl = TL.map(function (s, i) {
    let when = s[2] === "created" ? r.date : r[s[2]], cls = canc ? (i === 0 ? "ckon" : "") : i < idx ? "ckon" : i === idx ? "ckon" + (i === 3 ? "" : " cur") : "";
    return '<li class="' + cls + '"><i>' + (cls.indexOf("ckon") > -1 && cls.indexOf("cur") < 0 ? I("ck") : "") + "</i><b>" + s[1] + "</b><small>" + (when && cls ? dt(when) : "") + "</small></li>";
  }).join("");
  if (canc) tl += '<li class="bad"><i>' + I("x") + "</i><b>অর্ডার বাতিল</b><small>" + (r.cancelled_at ? dt(r.cancelled_at) : "") + "</small></li>";
  box.innerHTML = '<div class="ckcard"><h2>অর্ডার ' + esc(r.id || $("#t-id").value) + "</h2><ul class=\"cktl\">" + tl + "</ul>"
    + (r.courier || r.tracking ? '<div class="kv" style="margin-top:16px;border-top:1px dashed var(--ln2);padding-top:14px">' + (r.courier ? "<div><span>কুরিয়ার</span><span>" + esc(r.courier) + "</span></div>" : "") + (r.tracking ? "<div><span>ট্র্যাকিং নম্বর</span><span>" + esc(r.tracking) + "</span></div>" : "") + "</div>" : "")
    + "</div>" + '<div class="ckcard"><h2>বইসমূহ</h2>' + (r.items || []).map(function (x) { return '<div class="it"><div class="it-b"><b>' + esc(x.title) + "</b><small>" + bn(x.qty) + "টি × " + tk(x.price) + '</small></div><div class="ckpr">' + tk(x.price * x.qty) + "</div></div>"; }).join("") + '<div class="tot"><div class="g"><span>সর্বমোট</span><b>' + tk(r.total) + "</b></div></div></div>";
}

/* open / close (own page inside index.html, route #checkout) */
let OPEN = false;
function show() { OPEN = true; ROOT.hidden = false; document.body.classList.add("ck-open"); ROOT.scrollTop = 0; }
function hide() { OPEN = false; ROOT.hidden = true; document.body.classList.remove("ck-open"); S.busy = false; }
function open(items, fromCart, fresh0) {
  if (items) { S.items = items.map(clean); S.fromCart = !!fromCart; saveCart(); } else loadItems();
  CFG = window.SMC_CONFIG || {}; LIVE = !!(CFG.url && CFG.anonKey); BASE = String(CFG.url || "").replace(/\/+$/, "");
  S.pay = window.SMC_PAY || S.pay || {}; S.done = null; S.form = {}; S.method = "COD"; S.dist = ""; S.div = "";
  show();
  if (!S.items.length) viewEmpty(); else viewForm();
  if (LIVE && S.items.length) fresh(function () { if (S.view === "form") { if (!S.items.length) return viewEmpty(); renderItems(); renderTotals(); renderPay(); } });
  if (fresh0 !== false && location.hash !== "#checkout") { try { history.pushState({ ck: 1 }, "", "#checkout"); } catch (e) { location.hash = "checkout"; } }
}
function close(goto) {
  let wasCk = location.hash === "#checkout";
  hide();
  if (goto) { if (location.hash !== goto) location.hash = goto; else window.dispatchEvent(new Event("hashchange")); }
  else if (wasCk) { try { history.back(); } catch (e) {} }
}
$("#ck-back").onclick = function (e) { e.preventDefault(); if (S.view === "done") close("#books"); else close(); };
ROOT.addEventListener("click", function (e) {
  let a = e.target.closest("a[href^='#']"); if (!a) return;
  let h = a.getAttribute("href"); if (!h || h === "#checkout") return;
  e.preventDefault(); close(h);
});
addEventListener("popstate", function () { if (OPEN && location.hash !== "#checkout") hide(); });
addEventListener("hashchange", function () { if (OPEN && location.hash !== "#checkout") hide(); });
$("#ck-trk").onclick = function () { viewTrack(); };
window.SMC_CHECKOUT = open;
/* reload on #checkout: restore the saved books */
function restore() { if (location.hash === "#checkout") { loadItems(); if (S.items.length) open(null, S.fromCart, false); else { try { history.replaceState(null, "", location.pathname + location.search + "#books"); } catch (e) {} } } }
if (document.readyState === "complete") setTimeout(restore, 0); else addEventListener("load", function () { setTimeout(restore, 0); });
/* refresh prices, published status and payment numbers from the server (PF-05: 30 s cache —
   opening the checkout twice a minute no longer re-downloads the whole site each time) */
let _freshC = null, _freshT = 0;
function fresh(cb) {
  if (_freshC && Date.now() - _freshT < 30000) { applyFresh(_freshC, cb); return; }
  rpc("get_public_site", {}).then(function (D) {
    if (D && D.settings) { _freshC = D; _freshT = Date.now(); }
    applyFresh(D, cb);
  }).catch(function () { cb(); });
}
function applyFresh(D, cb) {
  if (!D || !D.settings) return cb();
    S.pay = D.settings.payment || {};
 /* PF-A1: pick up the admin-configured delivery charges (server fallback 60/120) */
    let SC = D.settings.contact || {};
    if (jsonbNum(SC.shipInside) != null) SHIP.inside = jsonbNum(SC.shipInside);
    if (jsonbNum(SC.shipOutside) != null) SHIP.outside = jsonbNum(SC.shipOutside);
    if (S.items.length) {
      let by = {}; (D.books || []).forEach(function (b) { by[b.id] = b; });
      let before = S.items.length, changed = false;
      S.items = S.items.filter(function (x) {
        let b = by[x.id];
        return b && b.status === "pub" && (b.stock == null || Number(b.stock) > 0);
      }).map(function (x) {
        let b = by[x.id], p = Number(b.price) || 0; if (p !== x.p) changed = true;
        x.p = p; x.o = Number(b.old_price) || p; x.t = b.title || x.t; x.s = b.subtitle || x.s;
        if (b.stock != null) { let cap = Math.max(1, Number(b.stock) || 1); if (x.qty > cap) x.qty = cap; }
        return x;
      });
      if (S.items.length < before) toast("কিছু বই আর পাওয়া যাচ্ছে না, কার্ট হালনাগাদ হয়েছে");
      else if (changed) toast("দাম হালনাগাদ হয়েছে");
      saveCart();
    }
    cb();
}
})();

})();

