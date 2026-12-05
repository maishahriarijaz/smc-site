// Core Admin utilities: safe storage fallback, DOM queries, Bangla formatting, toasts, and skeleton/error UI
import { escapeHtml, safeUrl, setSafeHtml, openPrintableInvoice } from '../utils/dom.js?v=40';

// Memory fallback when previewed in sandboxed iframes without storage access
['localStorage', 'sessionStorage'].forEach((name) => {
  try { window[name].getItem('__t'); return; } catch (_) {}
  let mem = {};
  const store = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem(k, v) { mem[k] = String(v); },
    removeItem(k) { delete mem[k]; },
    clear() { mem = {}; },
    key(i) { return Object.keys(mem)[i] || null; }
  };
  try { Object.defineProperty(store, 'length', { get() { return Object.keys(mem).length; } }); } catch (_) {}
  try { Object.defineProperty(window, name, { value: store, configurable: true }); } catch (_) {}
});

export const $ = (s, r) => (r || document).querySelector(s);
export const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
export const bn = (n) => Number(n || 0).toLocaleString('bn-BD');
export const esc = escapeHtml;
export const toEnNum = (v) => String(v || '').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));

const TOAST_ICO = {
  success: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  error: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 4l9 16H3L12 4z"/><path d="M12 10v4M12 17.5v.01"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>'
};

function toastKind(m) {
  if (/ব্যর্থ|ভুল পিন|মেলেনি|আগেই আছে|ডুপ্লিকেট|অনেকবার|ভরে গেছে|পারেনি/.test(m)) return 'error';
  if (/দিন$|দিন\s*\(|দিন —|কমপক্ষে|বেশি হতে|নির্বাচন করুন|আগে /.test(m)) return 'warn';
  return 'success';
}

export function toast(msg, kind) {
  msg = String(msg == null ? '' : msg);
  let host = document.getElementById('toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toasts';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  kind = kind || toastKind(msg);
  const same = Array.from(host.children).find((n) => n.dataset.m === msg);
  if (same) { same.classList.remove('bump'); void same.offsetWidth; same.classList.add('bump'); same._restart(); return; }
  const el = document.createElement('div');
  el.className = 't-i ' + kind;
  el.dataset.m = msg;
  if (kind === 'error') el.setAttribute('role', 'alert');
  const ms = Math.min(7000, 2800 + msg.length * 45 + (kind === 'error' ? 1500 : 0));
  el.style.setProperty('--ms', ms + 'ms');
  setSafeHtml(el, '<i class="t-ic">' + TOAST_ICO[kind] + '</i><span class="t-tx"></span><b class="t-bar"></b>');
  el.querySelector('.t-tx').textContent = msg;
  let timer;
  let gone = false;
  function kill() {
    if (gone) return;
    gone = true;
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }
  el._restart = () => {
    clearTimeout(timer);
    const bar = el.querySelector('.t-bar');
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
    timer = setTimeout(kill, ms);
  };
  el.addEventListener('click', kill);
  el.addEventListener('pointerenter', () => { clearTimeout(timer); el.classList.add('hold'); });
  el.addEventListener('pointerleave', () => { el.classList.remove('hold'); el._restart(); });
  host.appendChild(el);
  while (host.children.length > 3) host.firstChild.remove();
  el._restart();
}

export function errMsg(e) {
  let m = e && (e.message || e.msg || e.error_description);
  m = String(m == null ? (e == null ? '' : e) : m).replace(/\s+/g, ' ').trim();
  if (!m || m === '[object Object]') m = 'অজানা ত্রুটি' + (e && e.status ? ' (HTTP ' + e.status + ')' : '');
  return m.length > 200 ? m.slice(0, 200) + '…' : m;
}

export function getInitialState() {
  return { mediaLibrary: [], exams: [], announcements: [], reviews: [] };
}

export const STORAGE_KEY = 'smc_admin_state_v1';

export function renderAdminSkeleton(rows = 4) {
  let out = '<div class="adm-sk-grid" aria-busy="true" aria-label="লোড হচ্ছে"><div class="adm-sk-card"></div>';
  for (let i = 0; i < rows; i++) out += '<div class="adm-sk-row"></div>';
  return out + '</div>';
}

export function renderAdminError(message, retryAct) {
  return '<section class="adm-err"><b>লোড করা যায়নি</b><p>' + esc(message || 'সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে।') + '</p>' +
    (retryAct ? '<button type="button" class="abtn sm" ' + retryAct + '>আবার চেষ্টা করুন</button>' : '') + '</section>';
}

export function installRippleEffect() {
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.rb,.abtn,.cir,.nav-i,.tab-b,.chip-b,.q-card,.ds-card');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const s = Math.max(r.width, r.height) * 2;
    const p = document.createElement('span');
    p.className = 'rp';
    p.style.cssText = 'width:' + s + 'px;height:' + s + 'px;left:' + (e.clientX - r.left - s / 2) + 'px;top:' + (e.clientY - r.top - s / 2) + 'px';
    el.appendChild(p);
    setTimeout(() => p.remove(), 600);
  });
}

// Shared mutable context across split admin ES modules
export const ctx = {
  DB: null,
  COURSES: [],
  curMod: 'overview',
  ST_LBL: { pending: 'অপেক্ষমাণ', success: 'কনফার্মড', shipped: 'পাঠানো হয়েছে', failed: 'বাতিল/ব্যর্থ' },
  SRV_KEYS: ['books', 'teachers', 'marathons', 'routine', 'content', 'chatQA', 'batches', 'site'],
  safeUrl,
  openPrintableInvoice
};

export function savedToast(msg, kind) {
  if (!ctx.SMCC) { toast(msg, kind); return Promise.resolve(true); }
  return ctx.SMCC.flush(msg, kind);
}
