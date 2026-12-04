// MCQ Admin UI chrome: escaping, sanitized DOM insertion, icons, theme, modals, toasts, keyboard trap & offline banner
export const $ = (id) => document.getElementById(id);
export const LET = ["A", "B", "C", "D", "E", "F"];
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
  home: "M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-7h-6v7H4a1 1 0 01-1-1z",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  slid: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4",
  chart: "M18 20V10M12 20V4M6 20v-6",
  plus: "M12 5v14M5 12h14",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z",
  tr: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6",
  up: "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12",
  dn: "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3",
  sr: "M21 21l-4.3-4.3M11 19a8 8 0 100-16 8 8 0 000 16z",
  x: "M18 6L6 18M6 6l12 12",
  ext: "M14 3h7v7M10 14L21 3M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6",
  out: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
  chk: "M20 6L9 17l-5-5",
  clock: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2",
  users: "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8",
  star: "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z",
  live: "M5 12a7 7 0 0114 0M2 12a10 10 0 0120 0M12 13v.01M8.5 15.5a5 5 0 017 0",
  cap: "M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5",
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
  return docEl.dataset.theme ? docEl.dataset.theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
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
export function toast(msg) {
  clearTimeout(toastTimer);
  const el = $("ts");
  if (!el) return;
  el.textContent = "";
  const sp = document.createElement("span");
  sp.textContent = String(msg || "");
  el.appendChild(sp);
  el.className = "on";
  toastTimer = setTimeout(() => { el.className = ""; }, 3200);
}

let modalOpener = null;

export function modal(html) {
  const ov = $("ov");
  if (!ov) return;
  if (!ov.classList.contains("on")) modalOpener = document.activeElement;
  setSafeHtml(ov, '<div class="sh" role="dialog" aria-modal="true" aria-labelledby="mdt" tabindex="-1">' + html + "</div>");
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
  if (!shEl) { toast(msg); return; }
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
  toast(msg);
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
