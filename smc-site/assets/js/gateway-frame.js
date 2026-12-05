// Payment Gateway iframe controller (ES Module, zero inline scripts)
import { escapeHtml } from './utils/dom.js?v=40';

const byId = (id) => document.getElementById(id);

function readParentConfig() {
  try {
    if (window.parent && window.parent !== window && window.parent.SMC_CONFIG) {
      return window.parent.SMC_CONFIG;
    }
  } catch (_) {}
  return window.SMC_CONFIG || {};
}

const smcConfig = readParentConfig();
const supabaseUrl = String(smcConfig.url || '').replace(/\/+$/, '');
const supabaseAnonKey = String(smcConfig.anonKey || '');

let query = new URLSearchParams(window.SZ_PARAMS || location.search);
if (!query.get('ref') && location.hash.length > 1) {
  query = new URLSearchParams(location.hash.slice(1));
}
const selfOrigin = window.SZ_SELF || query.get('self') || '';

const METHODS = {
  bKash: { color: '#e2136e', ussd: '*247#', glyph: '<path d="M9 3.5V19"/><circle cx="13.5" cy="14.5" r="4.5"/>' },
  Nagad: { color: '#f26522', ussd: '*167#', glyph: '<path d="M6.5 19V5l11 14V5"/>' },
  Rocket: { color: '#8c3494', ussd: '*322#', glyph: '<path d="M8 20V4h5a4.2 4.2 0 0 1 0 8.4H8m5 0 4 7.6"/>' }
};
const LOGO_URLS = {
  bKash: '../assets/pay-bKash.webp',
  Nagad: '../assets/pay-Nagad.webp',
  Rocket: '../assets/pay-Rocket.webp'
};

const COPY = {
  en: {
    choose: 'Choose a method', payWith: 'Pay with {m}',
    badT: 'This payment link is not valid', badT2: 'Payments start from the store',
    badB: 'This page opens automatically from the store. To pay, start the checkout from the course or book you want.',
    problem: 'Problem: {x}. Details received by this page: {d}',
    pRef: 'payment reference missing',
    pDirect: 'this checkout page opens automatically from the store — start from the course or book you want to buy',
    pAmt: 'amount missing', pBack: 'store return address missing',
    pHttp: 'the store is not running on https — safe payments need an https site address',
    r_unknown_ref: 'this link does not match any open order or recharge',
    r_bad_ref: 'the payment reference is not valid',
    r_expired: 'this payment link has expired — go back to the store and start the checkout again to get a fresh link',
    r_cancelled: 'this payment was cancelled', r_already_paid: 'this has already been paid',
    r_already_submitted: 'a payment for this is already submitted and waiting for review',
    r_amount_mismatch: 'the amount in the link does not match the store record',
    r_order_not_found: 'the order was not found', r_order_closed: 'this order is no longer open for payment',
    r_amount_changed: 'the order amount changed, so this link is out of date — please start the payment again',
    r_order_not_payable: 'this order cannot be paid on this page', r_bad_amount: 'the amount is not valid',
    r_other: 'the link could not be checked',
    r_bad_return_url: 'this store address is not allowed in the gateway settings',
    eBound: 'Could not submit: {x}. Go back to the store and start again.', none: 'none',
    setupT: 'Gateway is not ready', setupB: 'This payment page is not connected to the gateway yet. Please try again later.',
    loadFail: 'Could not load the payment page', loadFailB: 'Check the connection and reload. If this keeps happening, contact the store.',
    retry: 'Try again', add: 'Amount to add', rech: 'Payment · {s}',
    intro: 'Send {a} from your own account, then enter the transaction ID.',
    sendMoney: 'Send Money', notSet: 'Unavailable',
    noM: 'No payment methods are available right now. Go back to the store and try again later.',
    cancel: 'Cancel and go back to the store', amount: 'Amount', acct: 'Send to this number',
    uid: 'Send to this UID', exact: 'Send exactly', rate: 'Rate ৳{fx} = $1 · about {a}',
    copy: 'Copy', copied: 'Copied', paste: 'Paste',
    pfail: 'Could not paste. Press and hold the box, then paste.',
    cnum: 'Number copied', cuid: 'UID copied', camt: 'Amount copied',
    cfail: 'Could not copy. Select the text and copy it manually.', how: 'How to pay',
    trxH: 'Transaction ID', oidH: 'Binance Order ID', trxP: 'Enter transaction ID', oidP: 'Enter Order ID',
    note: 'Our team verifies each payment before your balance is updated. Entering a transaction ID does not guarantee approval.',
    submit: 'Submit transaction ID', sending: 'Sending you back to the store…',
    e0: 'Enter the transaction ID.', eB: 'Enter a valid Binance Pay Order ID (digits only, at least 8).',
    eT: 'Enter a valid transaction ID (8–12 letters or digits).',
    eTooMany: 'You already have several attempts waiting for review. Go back to the store and try again later.',
    eLimit: 'Too many requests right now. Please try again in a little while.',
    eTrxUsed: 'This transaction ID was already used with a different payment. Go back to the store and try again.',
    eFailed: 'Could not submit. Go back to the store and try again.',
    done: 'Done', dT: 'Test payment submitted', dC: 'Cancelled', dM: 'Method', dI: 'Transaction ID', dA: 'Amount',
    dN: 'In real use the shopper is sent back to the store now.',
    dX: 'In real use the shopper is sent back to the store with nothing added.', again: 'Start over',
    wn: 'Send only with <b>Binance Pay (UID)</b>. Sending on-chain can lose your money.',
    sw: [
      'Dial <b>{u}</b> or open the {m} app.', 'Tap <b>Send Money</b>.', 'Enter the number shown above.',
      'Enter the amount: <b>{a}</b>.', 'Enter your {m} PIN to confirm.', '{m} sends you a confirmation message.',
      'Enter the transaction ID below and tap <b>Submit transaction ID</b>.'
    ],
    sb: [
      'Open the {m} app and go to <b>Pay</b> → <b>Send</b>.', 'Choose <b>Binance Pay</b> (Pay ID or UID).',
      'Enter the UID shown above.', 'Send about <b>{usdt} USDT</b> (rate ৳{fx} = $1).',
      'Confirm the payment.', 'Enter the Binance Order ID below and tap <b>Submit transaction ID</b>.'
    ]
  },
  bn: {
    choose: 'পদ্ধতি বেছে নিন', payWith: '{m} দিয়ে পেমেন্ট',
    badT: 'এই পেমেন্ট লিংকটি সঠিক নয়', badT2: 'পেমেন্ট শুরু হয় স্টোর থেকে',
    badB: 'এই পেজ স্টোর থেকে নিজে নিজে খোলে। পেমেন্ট করতে যে কোর্স বা বই চান সেটি থেকে চেকআউট শুরু করুন।',
    problem: 'সমস্যা: {x}। এই পেজ যা পেয়েছে: {d}',
    pRef: 'পেমেন্ট রেফারেন্স নেই',
    pDirect: 'এই পেজটি চেকআউট থেকে স্বয়ংক্রিয়ভাবে খোলে — যে কোর্স বা বই কিনতে চান সেটি থেকে “পেমেন্ট করুন” চাপুন',
    pAmt: 'পরিমাণ নেই', pBack: 'স্টোরে ফেরার ঠিকানা নেই',
    pHttp: 'সাইটটি https ছাড়া চলছে — নিরাপদ পেমেন্টের জন্য SSL (https) চালু করতে হবে',
    r_unknown_ref: 'এই লিংকটি কোনো চালু অর্ডার বা রিচার্জের সাথে মেলেনি',
    r_bad_ref: 'পেমেন্ট রেফারেন্সটি সঠিক নয়',
    r_expired: 'এই পেমেন্ট লিংকের মেয়াদ শেষ — চেকআউট থেকে আবার শুরু করে নতুন পেমেন্ট লিংক নিন',
    r_cancelled: 'এই পেমেন্ট বাতিল হয়েছে', r_already_paid: 'এটির পেমেন্ট আগেই হয়ে গেছে',
    r_already_submitted: 'এটির পেমেন্ট আগেই জমা হয়েছে এবং যাচাইয়ের অপেক্ষায় আছে',
    r_amount_mismatch: 'লিংকের পরিমাণ স্টোরের রেকর্ডের সাথে মেলেনি',
    r_order_not_found: 'অর্ডারটি পাওয়া যায়নি', r_order_closed: 'এই অর্ডারে আর পেমেন্ট নেওয়া হচ্ছে না',
    r_amount_changed: 'অর্ডারের পরিমাণ বদলে গেছে, তাই এই লিংকটি পুরনো — অনুগ্রহ করে নতুন করে পেমেন্ট শুরু করুন',
    r_order_not_payable: 'এই অর্ডারের পেমেন্ট এই পেজে করা যাবে না', r_bad_amount: 'পরিমাণ সঠিক নয়',
    r_other: 'লিংকটি যাচাই করা যায়নি',
    r_bad_return_url: 'এই সাইটের ঠিকানা গেটওয়ে সেটিংসে অনুমোদিত নয় (অ্যাডমিন → ওয়েবসাইট সেটিংসে সাইটের ঠিকানা যুক্ত করতে হবে)',
    eBound: 'জমা দেওয়া যায়নি: {x}। স্টোরে ফিরে আবার শুরু করুন।', none: 'কিছু না',
    setupT: 'গেটওয়ে এখনও প্রস্তুত নয়', setupB: 'এই পেমেন্ট পেজটি এখনও গেটওয়ের সাথে যুক্ত হয়নি। পরে আবার চেষ্টা করুন।',
    loadFail: 'পেমেন্ট পেজ লোড করা যায়নি', loadFailB: 'ইন্টারনেট সংযোগ দেখে পেজটি আবার লোড করুন। বারবার হলে স্টোরে যোগাযোগ করুন।',
    retry: 'আবার চেষ্টা করুন', add: 'যোগ করার পরিমাণ', rech: 'পেমেন্ট · {s}',
    intro: 'আপনার নিজের অ্যাকাউন্ট থেকে {a} পাঠান, তারপর ট্রানজেকশন আইডি দিন।',
    sendMoney: 'সেন্ড মানি', notSet: 'পাওয়া যাচ্ছে না',
    noM: 'এখন কোনো পেমেন্ট পদ্ধতি পাওয়া যাচ্ছে না। স্টোরে ফিরে পরে আবার চেষ্টা করুন।',
    cancel: 'বাতিল করে স্টোরে ফিরুন', amount: 'পরিমাণ', acct: 'এই নম্বরে পাঠান',
    uid: 'এই UID-তে পাঠান', exact: 'ঠিক এই পরিমাণ পাঠান', rate: 'রেট ৳{fx} = $1 · প্রায় {a}',
    copy: 'কপি', copied: 'কপি হয়েছে', paste: 'পেস্ট',
    pfail: 'পেস্ট করা যায়নি। বক্সে চেপে ধরে পেস্ট করুন।',
    cnum: 'নম্বর কপি হয়েছে', cuid: 'UID কপি হয়েছে', camt: 'পরিমাণ কপি হয়েছে',
    cfail: 'কপি করা যায়নি। লেখাটি সিলেক্ট করে নিজে কপি করুন।', how: 'কীভাবে পেমেন্ট করবেন',
    trxH: 'ট্রানজেকশন আইডি', oidH: 'Binance Order ID', trxP: 'ট্রানজেকশন আইডি লিখুন', oidP: 'Order ID লিখুন',
    note: 'ব্যালেন্স যোগ হওয়ার আগে আমাদের টিম প্রতিটি পেমেন্ট যাচাই করবে। ট্রানজেকশন আইডি দিলেই অনুমোদনের নিশ্চয়তা নেই।',
    submit: 'ট্রানজেকশন আইডি জমা দিন', sending: 'স্টোরে ফিরিয়ে নেওয়া হচ্ছে…',
    e0: 'অনুগ্রহ করে ট্রানজেকশন আইডি দিন।', eB: 'সঠিক Binance Pay Order ID দিন (শুধু সংখ্যা, সর্বনিম্ন ৮ ডিজিট)।',
    eT: 'সঠিক ট্রানজেকশন আইডি দিন (৮–১২ অক্ষর বা সংখ্যা)।',
    eTooMany: 'আপনার কয়েকটি অনুরোধ এখনও যাচাইয়ের অপেক্ষায় আছে। স্টোরে ফিরে পরে আবার চেষ্টা করুন।',
    eLimit: 'এখন অনেক বেশি অনুরোধ আসছে। একটু পরে আবার চেষ্টা করুন।',
    eTrxUsed: 'এই ট্রানজেকশন আইডি আগে অন্য পেমেন্টে ব্যবহার হয়েছে। স্টোরে ফিরে আবার চেষ্টা করুন।',
    eFailed: 'জমা দেওয়া যায়নি। স্টোরে ফিরে আবার চেষ্টা করুন।',
    done: 'সম্পন্ন', dT: 'টেস্ট পেমেন্ট জমা হয়েছে', dC: 'বাতিল হয়েছে', dM: 'পদ্ধতি', dI: 'ট্রানজেকশন আইডি', dA: 'পরিমাণ',
    dN: 'আসল ব্যবহারে এখন শপারকে স্টোরে ফেরত পাঠানো হবে।',
    dX: 'আসল ব্যবহারে শপারকে কিছু যোগ না করেই স্টোরে ফেরত পাঠানো হবে।', again: 'আবার শুরু করুন',
    wn: 'শুধু <b>Binance Pay (UID)</b> দিয়ে পাঠান। অন-চেইন বা অন্য নেটওয়ার্কে পাঠালে টাকা হারিয়ে যেতে পারে।',
    sw: [
      '<b>{u}</b> ডায়াল করে আপনার {m} মোবাইল মেনুতে যান অথবা {m} অ্যাপ খুলুন।',
      '<b>Send Money</b>-এ ক্লিক করুন।', 'উপরে দেখানো নম্বরটি লিখুন।', 'টাকার পরিমাণ: <b>{a}</b>।',
      'নিশ্চিত করতে আপনার {m} পিন লিখুন।', '{m} থেকে একটি নিশ্চিতকরণ বার্তা পাবেন।',
      'এখন নিচের বক্সে ট্রানজেকশন আইডি দিন এবং <b>ট্রানজেকশন আইডি জমা দিন</b> বাটনে ক্লিক করুন।'
    ],
    sb: [
      'আপনার {m} অ্যাপ খুলুন এবং <b>Pay</b> → <b>Send</b>-এ যান।',
      '<b>Binance Pay</b> (Pay ID or UID) অপশন বেছে নিন।', 'উপরে দেখানো UID লিখুন।',
      'প্রায় <b>{usdt} USDT</b> পাঠান (রেট ৳{fx} = $1)।', 'পেমেন্ট নিশ্চিত করুন।',
      'এখন নিচের বক্সে Binance Order ID দিন এবং <b>ট্রানজেকশন আইডি জমা দিন</b> বাটনে ক্লিক করুন।'
    ]
  }
};

let gatewayConfig = null;
let paymentRef = '';
let amount = 0;
let returnBackUrl = '';
let fxRate = 123;
let shopName = 'Shafik Math Care';
let step = 0;
let activeMethod = 'bKash';
let testResult = null;
let isBusy = false;
let errorReasons = [];
let lang = 'bn';
let pageMode = 'boot';
let fatalTitle = '';
let fatalBody = '';
let toastTimer = 0;

try {
  lang = query.get('lang') || localStorage.getItem('gwlang') || 'bn';
} catch (_) {
  lang = query.get('lang') || 'bn';
}
if (lang !== 'bn') lang = 'en';

document.documentElement.dataset.theme =
  query.get('theme') === 'dark'
    ? 'dark'
    : query.get('theme') === 'light'
      ? 'light'
      : matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';

const fmt = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars && k in vars ? vars[k] : ''));
const tr = (key, vars) => fmt(COPY[lang][key], vars);
const svgIcon = (paths, size) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ICON_CHEVRON = svgIcon('<path d="m9 18 6-6-6-6"/>', 20);
const ICON_COPY = '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>';
const ICON_CHECK = '<path d="M20 6 9 17l-5-5"/>';
const ICON_LANG = '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>';
const ICON_SHIELD = '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>';

function renderTile(methodName) {
  const meta = METHODS[methodName];
  const logo = LOGO_URLS[methodName];
  if (logo) return `<span class="bd w" aria-hidden="true"><img src="${escapeHtml(logo)}" alt=""></span>`;
  return `<span class="bd" style="--b:${meta.color}" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${meta.glyph}</svg></span>`;
}

function isPlaceholderNumber(val) {
  const digits = String(val).replace(/[\s-]/g, '');
  return !digits || /X{3,}/i.test(digits) || /^(\d)\1{5,}$/.test(digits) || /^\d?0{7,}$/.test(digits) || /^0?1\d?0{8,}$/.test(digits);
}

function getMethodNumber(methodName) {
  const nums = gatewayConfig?.numbers || {};
  const val = String(nums[methodName] ?? nums[String(methodName || '').toLowerCase()] ?? '').trim().slice(0, 40);
  return isPlaceholderNumber(val) ? '' : val;
}

function getAvailableMethods() {
  return Object.keys(METHODS).filter((k) => gatewayConfig?.enabled?.[k] !== false && !!getMethodNumber(k));
}

const groupDigits = (n) => {
  const str = String(n || '');
  return /^\d{10,}$/.test(str) ? str.replace(/^(\d{5})(\d+)$/, '$1 $2') : str;
};

const formatBdt = (n) => '৳' + (Math.round((+n || 0) * 100) / 100).toLocaleString('bn-BD');

function showToast(msg) {
  const el = byId('tst');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2200);
}

function extractHost(url) {
  try {
    let raw = String(url || '').trim();
    if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
    return new URL(raw).host.toLowerCase().replace(/^www\./, '');
  } catch (_) {
    return '';
  }
}

function isAllowedReturn(url) {
  if (!/^https:\/\//i.test(url)) return false;
  const host = extractHost(url);
  if (!host) return false;
  if (selfOrigin && extractHost(selfOrigin) === host) return true;
  return (gatewayConfig?.origins || []).some((o) => extractHost(o) === host);
}

function returnToStore(status) {
  try {
    const parentWin = window.parent;
    if (parentWin && parentWin !== window && parentWin.SMC_GATEWAY?.finishFromFrame) {
      parentWin.SMC_GATEWAY.finishFromFrame(status);
      return;
    }
  } catch (_) {}
  if (/^https:\/\//i.test(returnBackUrl)) {
    location.href =
      returnBackUrl +
      (returnBackUrl.indexOf('?') < 0 ? '?' : '&') +
      'wm_ref=' + encodeURIComponent(paymentRef) +
      '&wm_status=' + encodeURIComponent(status);
  }
}

function setTrxError(msg) {
  const errEl = byId('wmte');
  const input = byId('wmt');
  if (errEl) errEl.textContent = msg || '';
  if (input) {
    input.classList.toggle('er', !!msg);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
}

function copyText(val, kind, btn) {
  const onOk = () => {
    showToast(tr(kind === 'a' ? 'camt' : 'cnum'));
    if (btn) {
      btn.classList.add('ok');
      btn.innerHTML = svgIcon(ICON_CHECK, 16) + escapeHtml(tr('copied'));
      setTimeout(() => {
        btn.classList.remove('ok');
        btn.innerHTML = svgIcon(ICON_COPY, 16) + escapeHtml(tr('copy'));
      }, 1600);
    }
  };
  const onFail = () => showToast(tr('cfail'));
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand('copy');
      ta.remove();
      copied ? onOk() : onFail();
    } catch (_) {
      onFail();
    }
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(val).then(onOk, fallback);
  } else {
    fallback();
  }
}

const isConfigured = () => /^https:\/\//.test(supabaseUrl) && !!supabaseAnonKey;

async function callRpc(name, payload) {
  const headers = { apikey: supabaseAnonKey, 'Content-Type': 'application/json' };
  if (/^eyJ/.test(supabaseAnonKey)) headers.Authorization = 'Bearer ' + supabaseAnonKey;
  const body =
    payload === undefined
      ? {}
      : name === 'gw_get_intent'
        ? { p_ref: String(payload.ref || ''), p_amount: String(payload.amount == null ? '' : payload.amount) }
        : name === 'gw_submit_payment'
          ? { p_payload: payload }
          : payload;
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    cache: 'no-store'
  });
  if (!res.ok) throw new Error('http ' + res.status);
  return res.json();
}

function submitVerification() {
  if (isBusy || !getMethodNumber(activeMethod)) return;
  const input = byId('wmt');
  const trx = input.value.replace(/\s+/g, '').toUpperCase();
  const fail = (msg) => { setTrxError(msg); input.focus(); };
  if (!trx) return fail(tr('e0'));
  if (!/^[A-Z0-9]{8,12}$/.test(trx)) return fail(tr('eT'));

  isBusy = true;
  const submitBtn = byId('vb');
  submitBtn.disabled = true;
  submitBtn.textContent = tr('sending');

  const resetBtn = () => {
    isBusy = false;
    const btn = byId('vb');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = svgIcon(ICON_CHECK, 20) + escapeHtml(tr('submit'));
    }
  };

  callRpc('gw_submit_payment', {
    ref: paymentRef,
    method: activeMethod,
    trx,
    amount,
    return_url: returnBackUrl
  }).then(
    (res) => {
      if (res?.ok) { returnToStore('submitted'); return; }
      resetBtn();
      const errCode = res?.error || '';
      if (errCode === 'already_submitted') { returnToStore('submitted'); return; }
      setTrxError(
        errCode === 'rate_limited' ? tr('eLimit')
          : errCode === 'too_many_pending' || errCode === 'too_many_attempts' ? tr('eTooMany')
          : errCode === 'trx_used' ? tr('eTrxUsed')
          : errCode && COPY.en['r_' + errCode] ? tr('eBound', { x: tr('r_' + errCode) })
          : tr('eFailed')
      );
    },
    () => { resetBtn(); setTrxError(tr('eFailed')); }
  );
}

function selectMethod(methodName) {
  if (methodName) {
    activeMethod = methodName;
    step = 1;
    history.pushState({ s: 1 }, '');
  } else {
    step = 0;
  }
  render(true);
  scrollTo(0, 0);
}

function render(shouldFocus) {
  const rootStyle = document.documentElement.style;
  if (step === 1 && !testResult) {
    rootStyle.setProperty('--ac', METHODS[activeMethod].color);
    rootStyle.setProperty('--on', '#ffffff');
  } else {
    rootStyle.removeProperty('--ac');
    rootStyle.removeProperty('--on');
  }

  document.documentElement.lang = lang;
  const langBtn = byId('lg');
  langBtn.innerHTML = svgIcon(ICON_LANG, 16) + (lang === 'bn' ? 'EN' : 'বাং');
  langBtn.setAttribute('aria-label', lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন');
  byId('shop').textContent = shopName;
  byId('ttl').textContent = testResult ? tr('done') : step ? tr('payWith', { m: activeMethod }) : tr('choose');

  let markup = '';
  if (testResult) {
    const isSub = testResult.st === 'submitted';
    markup = `<section class="card res"><b>${escapeHtml(tr(isSub ? 'dT' : 'dC'))}</b>` +
      (isSub ? `<dl><dt>${escapeHtml(tr('dM'))}</dt><dd>${escapeHtml(testResult.m)}</dd><dt>${escapeHtml(tr('dI'))}</dt><dd>${escapeHtml(testResult.trx)}</dd><dt>${escapeHtml(tr('dA'))}</dt><dd>${escapeHtml(formatBdt(amount))}</dd></dl>` : '') +
      `<p class="sp" style="margin-top:12px">${escapeHtml(tr(isSub ? 'dN' : 'dX'))}</p><button type="button" class="cta" id="again">${escapeHtml(tr('again'))}</button></section>`;
  } else if (step === 0) {
    const enabledKeys = getAvailableMethods();
    const rows = enabledKeys
      .map((k) => `<button type="button" class="mr" data-m="${escapeHtml(k)}">${renderTile(k)}<span><b>${escapeHtml(k)}</b><small>${escapeHtml(tr('sendMoney'))}</small></span>${ICON_CHEVRON}</button>`)
      .join('');
    markup = `<div class="dx"><div class="dl"><section class="rc"><div class="tp"><small>${escapeHtml(tr('add'))}</small><p class="big">${escapeHtml(formatBdt(amount))}</p><small>${escapeHtml(tr('rech', { s: shopName }))}</small></div><div class="bt"><p class="sp">${escapeHtml(tr('intro', { a: formatBdt(amount) }))}</p></div></section></div><div class="dr">` +
      (enabledKeys.length ? `<div class="lst">${rows}</div>` : `<p class="none">${escapeHtml(tr('noM'))}</p>`) +
      `<button type="button" class="cancel" id="cn">${escapeHtml(tr('cancel'))}</button></div></div>`;
  } else {
    const enabledKeys = getAvailableMethods();
    if (!enabledKeys.length) {
      markup = `<section class="card res"><p class="none">${escapeHtml(tr('noM'))}</p><button type="button" class="cancel" id="cn">${escapeHtml(tr('cancel'))}</button></section>`;
    } else {
      if (enabledKeys.indexOf(activeMethod) < 0) activeMethod = enabledKeys[0];
      rootStyle.setProperty('--ac', METHODS[activeMethod].color);
      rootStyle.setProperty('--on', '#ffffff');
      byId('ttl').textContent = tr('payWith', { m: activeMethod });
      const meta = METHODS[activeMethod];
      const numVal = getMethodNumber(activeMethod);
      const vars = { m: activeMethod, u: meta.ussd || '', a: formatBdt(amount), fx: fxRate };
      const stepsHtml = COPY[lang].sw
        .map((item, idx, arr) => `<li${idx === arr.length - 1 ? ' class="nt"' : ''}>${fmt(item, vars)}</li>`)
        .join('');
      const switcher = enabledKeys.length > 1
        ? `<div class="sw" role="tablist">${enabledKeys
          .map((k) => `<button type="button" role="tab" aria-selected="${k === activeMethod}" class="${k === activeMethod ? 'on' : ''}" data-sw="${escapeHtml(k)}">${renderTile(k)}<span>${escapeHtml(k)}</span></button>`)
          .join('')}</div>`
        : '';
      const amountRow = `<div class="cr"><div><small>${escapeHtml(tr('amount'))}</small><b>${escapeHtml(formatBdt(amount))}</b></div><button type="button" class="cp" data-cp="${escapeHtml(String(amount))}" data-k="a">${svgIcon(ICON_COPY, 16)}${escapeHtml(tr('copy'))}</button></div>`;
      markup = switcher +
        `<div class="dx"><div class="dl"><section class="rc" style="--b:${meta.color}"><div class="tp sum">${renderTile(activeMethod)}<div><b>${escapeHtml(activeMethod)}</b><small>${escapeHtml(tr('sendMoney'))}</small></div><div class="am"><small>${escapeHtml(tr('amount'))}</small><b>${escapeHtml(formatBdt(amount))}</b></div></div>` +
        `<div class="bt"><div class="cr"><div><small>${escapeHtml(tr('acct'))}</small><b>${numVal ? escapeHtml(groupDigits(numVal)) : escapeHtml(tr('notSet'))}</b></div>` +
        (numVal ? `<button type="button" class="cp" data-cp="${escapeHtml(numVal)}" data-k="n">${svgIcon(ICON_COPY, 16)}${escapeHtml(tr('copy'))}</button>` : '') +
        `</div>${amountRow}</div></section></div><div class="dr">` +
        `<section class="card"><h2>${escapeHtml(tr('how'))}</h2><ol class="tl">${stepsHtml}</ol></section>` +
        `<section class="card"><label class="lb" for="wmt">${escapeHtml(tr('trxH'))}</label>` +
        `<div class="pw"><input id="wmt" class="in" placeholder="${escapeHtml(tr('trxP'))}" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" aria-describedby="wmte" aria-invalid="false"${numVal ? '' : ' disabled'}>` +
        (navigator.clipboard?.readText ? `<button class="ps" id="ps" type="button"${numVal ? '' : ' disabled'}>${escapeHtml(tr('paste'))}</button>` : '') +
        `</div><p class="ie" id="wmte" role="alert"></p><div class="sp nb">${svgIcon(ICON_SHIELD, 18)}<p>${escapeHtml(tr('note'))}</p></div>` +
        `<button type="button" class="cta" id="vb"${numVal ? '' : ' disabled'}>${svgIcon(ICON_CHECK, 20)}${escapeHtml(tr('submit'))}</button></section>` +
        `<button type="button" class="cancel" id="cn">${escapeHtml(tr('cancel'))}</button></div></div>`;
    }
  }

  byId('root').innerHTML = markup;

  document.querySelectorAll('[data-m]').forEach((b) => {
    b.addEventListener('click', () => selectMethod(b.getAttribute('data-m')));
  });
  document.querySelectorAll('[data-cp]').forEach((b) => {
    b.addEventListener('click', () => copyText(b.getAttribute('data-cp'), b.getAttribute('data-k'), b));
  });
  const submitBtn = byId('vb');
  if (submitBtn) submitBtn.addEventListener('click', submitVerification);
  const trxInput = byId('wmt');
  if (trxInput) {
    trxInput.addEventListener('input', () => setTrxError(''));
    trxInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitVerification(); });
  }
  document.querySelectorAll('[data-sw]').forEach((b) => {
    b.addEventListener('click', () => { activeMethod = b.getAttribute('data-sw'); render(true); });
  });
  const pasteBtn = byId('ps');
  if (pasteBtn) {
    pasteBtn.addEventListener('click', () => {
      navigator.clipboard.readText().then(
        (val) => { const inp = byId('wmt'); inp.value = String(val).trim().slice(0, 40); setTrxError(''); inp.focus(); },
        () => showToast(tr('pfail'))
      );
    });
  }
  const cancelBtn = byId('cn');
  if (cancelBtn) cancelBtn.addEventListener('click', () => returnToStore('cancel'));
  const againBtn = byId('again');
  if (againBtn) {
    againBtn.addEventListener('click', () => { testResult = null; step = 0; activeMethod = 'bKash'; render(true); scrollTo(0, 0); });
  }
  if (shouldFocus) byId('ttl').focus({ preventScroll: true });
}

function showBadLink() {
  pageMode = 'bad';
  document.documentElement.lang = lang;
  byId('lg').innerHTML = svgIcon(ICON_LANG, 16) + (lang === 'bn' ? 'EN' : 'বাং');
  byId('bad').hidden = false;
  byId('bk').hidden = true;
  byId('root').textContent = '';
  byId('ttl').textContent = lang === 'bn' ? 'পেমেন্ট' : 'Payment';
  byId('shop').textContent = shopName;
  byId('bt1').textContent = errorReasons.length === 1 && errorReasons[0] === 'pDirect' ? tr('badT2') : tr('badT');
  byId('bt2').textContent = tr('badB');
  byId('why').textContent = tr('problem', {
    x: errorReasons.map((k) => tr(k)).join(', '),
    d: location.search || location.hash ? (location.search || location.hash).slice(0, 90) : tr('none')
  });
}

function showFatal(title, body, allowRetry = false) {
  pageMode = 'fatal';
  fatalTitle = title;
  fatalBody = body;
  document.documentElement.lang = lang;
  byId('lg').innerHTML = svgIcon(ICON_LANG, 16) + (lang === 'bn' ? 'EN' : 'বাং');
  byId('bad').hidden = false;
  byId('bk').hidden = true;
  byId('root').textContent = '';
  byId('ttl').textContent = lang === 'bn' ? 'পেমেন্ট' : 'Payment';
  byId('shop').textContent = shopName;
  byId('bt1').textContent = title;
  byId('bt2').textContent = body;
  const whyEl = byId('why');
  whyEl.textContent = '';
  if (allowRetry) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cta';
    btn.textContent = tr('retry');
    btn.addEventListener('click', () => { byId('bad').hidden = true; bootGateway(); });
    whyEl.appendChild(btn);
  }
}

const reasonKey = (code) => (code && COPY.en['r_' + code] ? 'r_' + code : 'r_other');

function startWithConfig(cfg) {
  gatewayConfig = cfg;
  try {
    lang = query.get('lang') || localStorage.getItem('gwlang') || (cfg.lang === 'en' ? 'en' : 'bn');
  } catch (_) {
    lang = query.get('lang') || (cfg.lang === 'en' ? 'en' : 'bn');
  }
  if (lang !== 'bn') lang = 'en';
  paymentRef = query.get('ref') || '';
  amount = 0;
  returnBackUrl = query.get('return_url') || '';
  fxRate = +cfg.fx || 123;
  shopName = query.get('shop') || cfg.shop || 'Shafik Math Care';
  errorReasons = [];

  if (!paymentRef) errorReasons.push('pDirect');
  else if (!/^AM[A-Z0-9]{4,20}$/.test(paymentRef)) errorReasons.push('pRef');
  if (paymentRef && !isAllowedReturn(returnBackUrl)) {
    errorReasons.push(/^https:\/\//i.test(returnBackUrl) ? 'pBack' : 'pHttp');
  }
  if (errorReasons.length) { showBadLink(); return; }

  pageMode = 'load';
  callRpc('gw_get_intent', { ref: paymentRef, amount: query.get('amount') || '' }).then(
    (res) => {
      if (res && (res.error === 'already_submitted' || res.error === 'already_paid')) {
        returnToStore('submitted');
        return;
      }
      if (!res?.ok) {
        errorReasons.push(reasonKey(res?.error));
        showBadLink();
        return;
      }
      amount = Math.round(+res.amount * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) {
        errorReasons.push('r_other');
        showBadLink();
        return;
      }
      pageMode = 'ok';
      const pv = byId('pv');
      if (pv) pv.hidden = true;
      render(false);
    },
    () => showFatal(tr('loadFail'), tr('loadFailB'), true)
  );
}

byId('bk').addEventListener('click', () => {
  if (testResult) { testResult = null; step = 0; render(true); }
  else if (step > 0) history.back();
  else returnToStore('cancel');
});

window.addEventListener('popstate', () => {
  if (step > 0 && !testResult) { step = 0; render(true); scrollTo(0, 0); }
});

byId('lg').addEventListener('click', () => {
  lang = lang === 'bn' ? 'en' : 'bn';
  try { localStorage.setItem('gwlang', lang); } catch (_) {}
  if (pageMode === 'ok' && gatewayConfig) render(false);
  else if (pageMode === 'bad') showBadLink();
  else if (pageMode === 'fatal') showFatal(fatalTitle, fatalBody, true);
});

function bootGateway() {
  if (!isConfigured()) {
    showFatal(tr('setupT'), tr('setupB'), false);
    return;
  }
  callRpc('gw_public_config').then(
    (cfg) => {
      if (!cfg) { showFatal(tr('setupT'), tr('setupB'), false); return; }
      startWithConfig(cfg);
    },
    () => showFatal(tr('loadFail'), tr('loadFailB'), true)
  );
}

bootGateway();
