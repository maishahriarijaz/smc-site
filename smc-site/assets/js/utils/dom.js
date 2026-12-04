// Shared DOM, sanitization, and formatting utilities (strict CSP & XSS-safe)

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
}

export function formatBnDigits(value) {
  return String(value == null ? '' : value).replace(/\d/g, (d) => BN_DIGITS[d]);
}

export function formatTaka(amount) {
  return '৳' + formatBnDigits(Number(amount || 0).toLocaleString('en-IN'));
}

export function safeUrl(raw, opts = {}) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (opts.allowHash && value.startsWith('#')) return value;
  if (opts.allowRelative !== false && /^(?:\/(?!\/)|assets\/|\.\.?\/)/.test(value)) return value;
  if (opts.allowDataImage && /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(value)) return value;
  if (opts.allowTel && /^tel:[+\d\s()-]{3,24}$/i.test(value)) return value;
  if (opts.allowMailto && /^mailto:[^\s<>"]+$/i.test(value)) return value;
  try {
    const parsed = new URL(value, 'https://shafikmathcare.com');
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return value;
  } catch (_) {}
  return '';
}

export function safeCssColor(raw, fallback = '#20181b') {
  const val = String(raw || '').trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(val)) return val;
  if (/^(?:rgb|hsl)a?\(\s*[\d.\s%,/]+\)$/i.test(val)) return val;
  if (/^var\(--[a-z0-9_-]+\)$/i.test(val)) return val;
  return fallback;
}

export function qs(selector, root = document) {
  return root ? root.querySelector(selector) : null;
}

export function qsa(selector, root = document) {
  return root ? Array.from(root.querySelectorAll(selector)) : [];
}

export function createEl(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val == null || val === false) continue;
    if (key === 'className') el.className = val;
    else if (key === 'textContent') el.textContent = String(val);
    else if (key === 'dataset' && typeof val === 'object') {
      for (const [dk, dv] of Object.entries(val)) {
        if (dv != null) el.dataset[dk] = String(dv);
      }
    } else if (key === 'style' && typeof val === 'object') {
      Object.assign(el.style, val);
    } else if (key.startsWith('on') && typeof val === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (val === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(val));
    }
  }
  const items = Array.isArray(children) ? children : [children];
  for (const child of items) {
    if (child == null || child === false) continue;
    el.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  }
  return el;
}

export function clearEl(el) {
  if (!el) return;
  while (el.firstChild) el.removeChild(el.firstChild);
}

// Strict DOM-based HTML sanitizer for template strings: strips <script>, inline on* handlers, and unsafe URLs.
export function setSafeHtml(el, html) {
  if (!el) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html || '');
  const forbidden = tpl.content.querySelectorAll('script,object,embed');
  forbidden.forEach((n) => n.remove());
  const all = tpl.content.querySelectorAll('*');
  for (const node of all) {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        node.removeAttribute(attr.name);
        continue;
      }
      if (name === 'href' || name === 'src' || name === 'action' || name === 'formaction') {
        const val = attr.value.trim();
        if (/^(?:javascript|vbscript):/i.test(val) || (/^data:/i.test(val) && !/^data:image\//i.test(val))) {
          node.removeAttribute(attr.name);
        }
      }
    }
  }
  el.replaceChildren(tpl.content);
}

// Capture-phase image error fallback handler (replaces inline onerror="..." blocked by strict CSP)
let imgFallbackInstalled = false;
export function installImageFallbackHandler() {
  if (imgFallbackInstalled) return;
  imgFallbackInstalled = true;
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!img || img.tagName !== 'IMG') return;
    const mode = img.getAttribute('data-fb');
    if (!mode) return;
    if (mode === 'ph' && img.parentElement) img.parentElement.classList.add('ph');
    img.remove();
  }, true);
}

// Safe printable invoice popup without document.write(), <style>, or inline <script>
export function openPrintableInvoice({ title, logoUrl, heading, subtitle, rows, footerNote }) {
  const win = window.open('', '_blank', 'width=720,height=860');
  if (!win || !win.document) return false;
  const doc = win.document;
  doc.title = title || 'Invoice';
  doc.body.textContent = '';
  Object.assign(doc.body.style, {
    fontFamily: '"Noto Sans Bengali", system-ui, sans-serif',
    maxWidth: '620px',
    margin: '28px auto',
    padding: '0 18px',
    color: '#181214',
    lineHeight: '1.6',
  });

  const header = doc.createElement('div');
  Object.assign(header.style, {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    borderBottom: '2px solid #df2232',
    paddingBottom: '14px',
    marginBottom: '18px',
  });
  const left = doc.createElement('div');
  const h2 = doc.createElement('h2');
  Object.assign(h2.style, { margin: '0', fontSize: '20px' });
  h2.textContent = heading || 'Shafik Math Care';
  left.appendChild(h2);
  if (subtitle) {
    const p = doc.createElement('p');
    Object.assign(p.style, { margin: '4px 0 0', color: '#52525b', fontSize: '13px' });
    p.textContent = subtitle;
    left.appendChild(p);
  }
  header.appendChild(left);
  const safeLogo = safeUrl(logoUrl, { allowDataImage: true });
  if (safeLogo) {
    const img = doc.createElement('img');
    Object.assign(img.style, { maxHeight: '46px', width: 'auto' });
    img.src = safeLogo;
    img.alt = '';
    header.appendChild(img);
  }
  doc.body.appendChild(header);

  const table = doc.createElement('table');
  Object.assign(table.style, { width: '100%', borderCollapse: 'collapse', marginTop: '8px' });
  for (const [label, value] of rows || []) {
    const tr = doc.createElement('tr');
    const td1 = doc.createElement('td');
    Object.assign(td1.style, {
      padding: '10px 4px', borderBottom: '1px solid #e5e7eb', fontSize: '14px',
      verticalAlign: 'top', color: '#52525b', width: '40%',
    });
    td1.textContent = String(label || '');
    const td2 = doc.createElement('td');
    Object.assign(td2.style, {
      padding: '10px 4px', borderBottom: '1px solid #e5e7eb', fontSize: '14px',
      verticalAlign: 'top', fontWeight: '600', textAlign: 'right', overflowWrap: 'anywhere',
    });
    td2.textContent = String(value || '—');
    tr.append(td1, td2);
    table.appendChild(tr);
  }
  doc.body.appendChild(table);

  if (footerNote) {
    const ft = doc.createElement('p');
    Object.assign(ft.style, { marginTop: '20px', fontSize: '12.5px', color: '#52525b', textAlign: 'center' });
    ft.textContent = footerNote;
    doc.body.appendChild(ft);
  }

  const btn = doc.createElement('button');
  btn.type = 'button';
  Object.assign(btn.style, {
    marginTop: '18px', padding: '10px 20px', border: '0', borderRadius: '999px',
    background: '#df2232', color: '#fff', fontWeight: '600', fontSize: '14px', cursor: 'pointer',
  });
  btn.textContent = 'প্রিন্ট / PDF সংরক্ষণ';
  btn.addEventListener('click', () => win.print());
  win.addEventListener('beforeprint', () => { btn.hidden = true; });
  win.addEventListener('afterprint', () => { btn.hidden = false; });
  doc.body.appendChild(btn);

  setTimeout(() => { try { win.print(); } catch (_) {} }, 250);
  return true;
}
