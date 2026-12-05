// MCQ Admin UI chrome: escaping, sanitized DOM insertion, icons, theme, modals, toasts, keyboard trap & offline banner
export const $ = (id) => document.getElementById(id);
export const LET = ["ক", "খ", "গ", "ঘ", "ঙ", "চ"];
export const ROM = ["i.", "ii.", "iii."];
export const POLY_DEF_OPTS = ["i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii"];
export const QTYPE_LBL = {
  simple: "সাধারণ বহুনির্বাচনি (ক-ঘ)",
  poly: "বহুপদী সমাপ্তিসূচক (i, ii, iii)",
  stem: "উদ্দীপকভিত্তিক (অভিন্ন তথ্য)"
};
export const QTYPE_SHORT = {
  simple: "সাধারণ",
  poly: "বহুপদী (i,ii,iii)",
  stem: "উদ্দীপক"
};
export const bn = (n) => String(n == null ? "" : n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);

export function esc(t) {
  return String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

export function setSafeHtml(el, html) {
  if (!el) return;
  const tpl = document.createElement("template");
  tpl.innerHTML = String(html || "");
  tpl.content.querySelectorAll("script,object,embed").forEach((n) => n.remove());
  for (const node of tpl.content.querySelectorAll("*")) {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) { node.removeAttribute(attr.name); continue; }
      if ((name === "href" || name === "src") && /^(?:javascript|vbscript):/i.test(attr.value.trim())) {
        node.removeAttribute(attr.name);
      }
    }
  }
  el.replaceChildren(tpl.content);
}

const ICONS = {
  home: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6",
  exams: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
  bank: "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253",
  analytics: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  settings: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  chart: "M18 20V10M12 20V4M6 20v-6",
  plus: "M12 4v16m8-8H4",
  edit: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z",
  tr: "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16",
  up: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12",
  dl: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4",
  sr: "M21 21l-4.3-4.3M11 19a8 8 0 100-16 8 8 0 000 16z",
  x: "M6 18L18 6M6 6l12 12",
  ext: "M14 3h7v7M10 14L21 3M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6",
  out: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
  chk: "M20 6L9 17l-5-5",
  clock: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2",
  users: "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8",
  star: "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z",
  live: "M5 12a7 7 0 0114 0M2 12a10 10 0 0120 0M12 13v.01M8.5 15.5a5 5 0 017 0",
  eye: "M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z",
  copy: "M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z",
  send: "M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z",
  menu: "M4 6h16M4 12h16M4 18h16",
  reset: "M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15",
  set: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  moon: "M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z",
  sun: "M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"
};

export function ic(name) {
  return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (ICONS[name] || ICONS.home) + '"/></svg>';
}

const docEl = document.documentElement;
try {
  const savedTh = sessionStorage.getItem("smc_mcq_theme");
  if (savedTh) docEl.dataset.theme = savedTh;
} catch (_) {}

export function isD() {
  return docEl.dataset.theme === "dark";
}

export function paintThemeIco() {
  document.querySelectorAll(".thmi").forEach((el) => {
    setSafeHtml(el, ic(isD() ? "sun" : "moon"));
  });
}

export function toggleTheme() {
  const next = isD() ? "light" : "dark";
  docEl.dataset.theme = next;
  try { sessionStorage.setItem("smc_mcq_theme", next); } catch (_) {}
  paintThemeIco();
}

let toastTimer = 0;
export function toast(msg, kind) {
  clearTimeout(toastTimer);
  const el = $("ts");
  if (!el) return;
  const text = String(msg || "");
  let k = kind;
  if (!k) {
    if (text.indexOf("✓") >= 0 || text.indexOf("সম্পন্ন") >= 0) k = "ok";
    else if (text.indexOf("যাবে না") >= 0 || text.indexOf("নেই") >= 0 || text.indexOf("লিখুন") >= 0 || text.indexOf("পূরণ") >= 0 || text.indexOf("বেছে নিন") >= 0 || text.indexOf("পেরিয়ে গেছে") >= 0) k = "warn";
    else k = "info";
  }
  const path = k === "ok"
    ? "M5 13l4 4L19 7"
    : k === "err"
    ? "M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
    : k === "warn"
    ? "M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
    : "M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z";
  setSafeHtml(el, '<span class="t-ic" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><path d="' + path + '"/></svg></span><span class="t-msg">' + esc(text) + "</span>");
  el.className = "on " + k;
  el.onclick = () => { clearTimeout(toastTimer); el.className = ""; };
  toastTimer = setTimeout(() => { el.className = ""; }, 3400);
}

let modalOpener = null;
let onCloseCb = null;
export function setOnModalClose(fn) {
  onCloseCb = typeof fn === "function" ? fn : null;
}

export function modal(html) {
  const ov = $("ov");
  if (!ov) return;
  if (!ov.classList.contains("on")) modalOpener = document.activeElement;
  if (onCloseCb) { try { onCloseCb(); } catch (_) {} }
  setSafeHtml(ov, '<div class="sh modal" role="dialog" aria-modal="true" aria-labelledby="mdt" tabindex="-1">' + html + "</div>");
  const shEl = ov.querySelector(".sh");
  const titleEl = shEl && shEl.querySelector("h2");
  const mfEl = shEl && shEl.querySelector(".mf");
  if (titleEl) titleEl.id = "mdt";
  if (mfEl) {
    const ft = document.createElement("div");
    ft.className = "sh-ft";
    const erEl = shEl.querySelector("#m_err");
    shEl.insertBefore(ft, mfEl);
    if (erEl) ft.appendChild(erEl);
    ft.appendChild(mfEl);
  }
  ov.className = "ov on";
  if (shEl) try { shEl.focus(); } catch (_) {}
}

export function modalErr(msg) {
  const shEl = document.querySelector("#ov .sh");
  if (!shEl) { toast(msg, "err"); return; }
  let erEl = shEl.querySelector("#m_err");
  if (!erEl) {
    erEl = document.createElement("div");
    erEl.id = "m_err";
    erEl.className = "m-err";
    erEl.setAttribute("role", "alert");
    const ft = shEl.querySelector(".sh-ft") || shEl.querySelector(".mf");
    if (ft && ft.classList.contains("sh-ft")) ft.insertBefore(erEl, ft.firstChild);
    else if (ft) ft.parentNode.insertBefore(erEl, ft);
    else shEl.appendChild(erEl);
  }
  erEl.textContent = msg;
  erEl.hidden = false;
  toast(msg, "err");
  try { erEl.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (_) {}
}

export function clearModalErr() {
  const erEl = document.querySelector("#ov #m_err");
  if (erEl) { erEl.textContent = ""; erEl.hidden = true; }
}

export function withBusy(btn, busyText, fn) {
  if (btn && btn.dataset.busy === "1") return Promise.resolve();
  const origHtml = btn ? btn.innerHTML : "";
  if (btn) {
    btn.dataset.busy = "1";
    btn.disabled = true;
    btn.textContent = busyText || "অপেক্ষা করুন…";
  }
  const done = () => {
    if (btn && document.contains(btn)) {
      delete btn.dataset.busy;
      btn.disabled = false;
      setSafeHtml(btn, origHtml);
    }
  };
  return Promise.resolve().then(fn).then((res) => { done(); return res; }, (err) => { done(); throw err; });
}

export function closeM() {
  if (onCloseCb) { try { onCloseCb(); } catch (_) {} }
  const ov = $("ov");
  if (ov) ov.className = "ov";
  const op = modalOpener;
  modalOpener = null;
  if (op && document.contains(op)) try { op.focus(); } catch (_) {}
}

export function head(title) {
  return '<div class="mh"><h2>' + esc(title) + '</h2><button type="button" class="ib" data-a="cm" aria-label="বন্ধ">' + ic("x") + "</button></div>";
}

export function renderSkeleton(count = 4) {
  let rows = '<div class="mcq-sk mcq-sk-lg"></div>';
  for (let i = 0; i < count; i++) rows += '<div class="mcq-sk"></div>';
  return '<div class="mcq-sk-wrap" aria-busy="true" aria-label="লোড হচ্ছে">' + rows + "</div>";
}

export function installMcqUx() {
  const SEL = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const vis = (el) => !!(el && !el.hidden && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
  const dlg = () => {
    const ov = $("ov");
    return ov && ov.classList.contains("on") ? ov.querySelector(".sh") : null;
  };
  document.addEventListener("keydown", (e) => {
    const d = dlg();
    if (!d) return;
    if (e.key === "Escape") {
      const c = d.querySelector('[data-a="cm"]');
      if (c) { e.preventDefault(); c.click(); }
      return;
    }
    if (e.key !== "Tab") return;
    const f = Array.from(d.querySelectorAll(SEL)).filter(vis);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], active = document.activeElement;
    if (!d.contains(active) || (active === d && e.shiftKey)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  }, true);

  const nb = document.createElement("div");
  nb.id = "smc-net";
  nb.hidden = true;
  nb.setAttribute("role", "status");
  nb.setAttribute("aria-live", "polite");
  document.body.appendChild(nb);
  let hide = 0;
  function net(off) {
    clearTimeout(hide);
    nb.className = off ? "off" : "on";
    nb.textContent = off ? "ইন্টারনেট নেই — সংযোগ ফিরলে আবার চেষ্টা করা হবে" : "সংযোগ ফিরেছে";
    nb.hidden = false;
    if (!off) hide = setTimeout(() => { nb.hidden = true; }, 2500);
  }
  window.addEventListener("offline", () => net(true));
  window.addEventListener("online", () => net(false));
  if (navigator.onLine === false) net(true);
}
