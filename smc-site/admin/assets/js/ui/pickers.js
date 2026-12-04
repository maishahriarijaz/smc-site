// In-page themed date, time, and select pickers (ES Module)
/* Themed pickers: replaces the system date/time pickers and dropdowns with in-page dialogs.
       The real <input>/<select> stays in the DOM (hidden), so forms, FormData and .value keep working. */
    (function () {
      'use strict';
      if (window.__smcPick) return; window.__smcPick = 1;

      let BD = '০১২৩৪৫৬৭৮৯';
      let MON = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
      let WK = ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র']; /* Saturday-first, like the class routine */
      let IC = {
        cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>',
        clk: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
        chev: '<svg class="dp-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
        x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        l: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
        r: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
        ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
      };
      function bd(v) { return String(v).replace(/\d/g, function (d) { return BD.charAt(+d); }); }
      function p2(n) { return (n < 10 ? '0' : '') + n; }
      function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
      function labelOf(el) {
        let f = el.closest && el.closest('.fld'), s = f && f.querySelector(':scope > span');
        return (s && s.textContent.trim()) || el.getAttribute('aria-label') || el.getAttribute('title') || '';
      }

      let pV = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      let pSV = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      let pSI = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');

 /* value <-> object */
      function parse(type, v) {
        let m; if (!v) return null;
        if (type === 'time') { m = /^(\d{2}):(\d{2})/.exec(v); return m ? { h: +m[1], mi: +m[2] } : null; }
        m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v);
        return m ? { y: +m[1], m: +m[2] - 1, d: +m[3], h: m[4] ? +m[4] : 0, mi: m[5] ? +m[5] : 0 } : null;
      }
      function fmt(type, o) {
        let t = p2(o.h) + ':' + p2(o.mi), d = o.y + '-' + p2(o.m + 1) + '-' + p2(o.d);
        return type === 'time' ? t : type === 'date' ? d : d + 'T' + t;
      }
      function t12(h, mi) { return bd(p2(h % 12 || 12) + ':' + p2(mi)) + ' ' + (h < 12 ? 'AM' : 'PM'); }
      function show(type, o) {
        let d = o.d != null ? bd(o.d) + ' ' + MON[o.m] + ' ' + bd(o.y) : '';
        return type === 'time' ? t12(o.h, o.mi) : type === 'date' ? d : d + ', ' + t12(o.h, o.mi);
      }
      function key(o) { return o.y * 10000 + o.m * 100 + o.d; }
      function lim(inp, a) { let o = parse('date', inp.getAttribute(a)); return o ? key(o) : null; }

 /* overlay layer (one at a time) */
      let layer = null;
      function openLayer(html, cls, onKey) {
        closeLayer(true);
        let ov = document.createElement('div');
        ov.className = 'dp-ov';
        ov.innerHTML = '<div class="dp ' + (cls || '') + '" role="dialog" aria-modal="true">' + html + '</div>';
        let restore = document.activeElement;
        function kd(e) {
          if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeLayer(); }
          else if (onKey) onKey(e);
        }
        ov.addEventListener('mousedown', function (e) { if (e.target === ov) closeLayer(); });
        document.addEventListener('keydown', kd, true);
        document.body.appendChild(ov);
        layer = { ov: ov, kd: kd, restore: restore, box: ov.firstChild };
        requestAnimationFrame(function () { ov.classList.add('o'); });
        return layer;
      }
      function closeLayer(fast) {
        if (!layer) return;
        let L = layer; layer = null;
        document.removeEventListener('keydown', L.kd, true);
        L.ov.classList.remove('o');
        if (L.onClose) L.onClose();
        setTimeout(function () { L.ov.remove(); }, fast ? 0 : 230);
        if (L.restore && L.restore.focus && document.contains(L.restore)) try { L.restore.focus({ preventScroll: true }); } catch (_) { }
      }
      function fire(el) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }

 /* date / time input */
      function enhDate(inp) {
        let type = inp.type;
        inp.dataset.dp = '1';
        let btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'dp-btn ph';
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.innerHTML = (type === 'time' ? IC.clk : IC.cal) + '<span class="t"></span>' + IC.chev;
        inp.parentNode.insertBefore(btn, inp);
        inp.classList.add('dp-src'); inp.tabIndex = -1; inp.setAttribute('aria-hidden', 'true');
        let ph = type === 'time' ? 'সময় বেছে নিন' : type === 'date' ? 'তারিখ বেছে নিন' : 'তারিখ ও সময় বেছে নিন';
        function refresh() {
          let o = parse(type, pV.get.call(inp)), t = btn.querySelector('.t');
          t.textContent = o ? show(type, o) : (inp.placeholder || ph);
          btn.classList.toggle('ph', !o);
          btn.disabled = inp.disabled;
          let l = labelOf(inp); btn.setAttribute('aria-label', (l ? l + ': ' : '') + t.textContent);
          if (o) btn.classList.remove('err');
        }
        Object.defineProperty(inp, 'value', { configurable: true, get: function () { return pV.get.call(this); }, set: function (v) { pV.set.call(this, v); refresh(); } });
        new MutationObserver(refresh).observe(inp, { attributes: true, attributeFilter: ['value', 'disabled'] });
        if (inp.form) inp.form.addEventListener('reset', function () { setTimeout(refresh, 0); });
        inp.addEventListener('invalid', function () { btn.classList.add('err'); });
        btn.addEventListener('click', function () { openDate(inp, btn, type); });
        refresh();
      }

      function openDate(inp, btn, type) {
        let now = new Date(), cur = parse(type, inp.value);
        let hasD = type !== 'time', hasT = type !== 'date';
        let st = {
          y: cur && cur.y != null ? cur.y : now.getFullYear(), m: cur && cur.y != null ? cur.m : now.getMonth(), d: cur && cur.d != null ? cur.d : now.getDate(),
          h: cur ? cur.h : now.getHours(), mi: cur ? cur.mi : now.getMinutes(), mode: 'd'
        };
        st.vy = st.y; st.vm = st.m;
        let mn = lim(inp, 'min'), mx = lim(inp, 'max'), title = labelOf(inp);
        let html = '<div class="dp-grab"></div><div class="dp-hd"><div><small>' + esc(title || (hasT && hasD ? 'তারিখ ও সময়' : hasD ? 'তারিখ' : 'সময়')) + '</small><b data-s></b></div>'
          + '<button type="button" class="dp-x" data-a="x" aria-label="বন্ধ করুন">' + IC.x + '</button></div><div class="dp-bd">'
          + (hasD ? '<div data-cal></div><div class="dp-q"><button type="button" data-a="today">আজ</button>' + (hasT ? '<button type="button" data-a="now">এখন</button>' : '') + '</div>' : '<div class="dp-q" style="margin-top:0"><button type="button" data-a="now">এখন</button></div>')
          + (hasT ? '<div class="dp-tm"><small>সময়</small><div class="dp-tc"><div class="dp-col" data-c="h" role="listbox" aria-label="ঘণ্টা"></div><i>:</i><div class="dp-col" data-c="mi" role="listbox" aria-label="মিনিট"></div><div class="dp-col ap" data-c="ap" role="listbox" aria-label="AM/PM"></div></div></div>' : '')
          + '</div><div class="dp-ft">' + (inp.required ? '' : '<button type="button" class="dp-ghost" data-a="clr">মুছুন</button>') + '<span class="dp-sp"></span><button type="button" class="dp-ghost" data-a="x">বাতিল</button><button type="button" class="dp-ok" data-a="ok">ঠিক আছে</button></div>';
        let L = openLayer(html, '', function (e) {
          if (layer && e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); done(); }
          if (st.mode === 'd' && hasD && /^Arrow/.test(e.key) && e.target.classList && e.target.classList.contains('dp-d')) {
            e.preventDefault();
            let dd = new Date(st.y, st.m, st.d + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]));
            st.y = st.vy = dd.getFullYear(); st.m = st.vm = dd.getMonth(); st.d = dd.getDate(); cal(); sum();
            let f = L.box.querySelector('.dp-d.sel'); if (f) f.focus();
          }
        });
        let box = L.box; btn.classList.add('open'); L.onClose = function () { btn.classList.remove('open'); };
        let $ = function (s) { return box.querySelector(s); };

        function sum() {
          let o = { y: st.y, m: st.m, d: hasD ? st.d : null, h: st.h, mi: st.mi };
          $('[data-s]').textContent = show(type, o);
        }
        function cal() {
          let host = $('[data-cal]'); if (!host) return;
          let h = '<div class="dp-ch"><button type="button" class="dp-nav" data-a="prev" aria-label="আগের মাস">' + IC.l + '</button>'
            + '<button type="button" class="dp-ttl' + (st.mode === 'y' ? ' up' : '') + '" data-a="ym" aria-label="বছর বেছে নিন">' + MON[st.vm] + ' ' + bd(st.vy) + '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>'
            + '<button type="button" class="dp-nav" data-a="next" aria-label="পরের মাস">' + IC.r + '</button></div>';
          if (st.mode === 'y') {
            let y0 = Math.min(now.getFullYear() - 5, st.vy), y1 = Math.max(now.getFullYear() + 15, st.vy);
            h += '<div class="dp-yr">';
            for (let y = y0; y <= y1; y++) {
              let bad = (mn != null && y < Math.floor(mn / 10000)) || (mx != null && y > Math.floor(mx / 10000));
              h += '<button type="button" data-y="' + y + '"' + (y === st.vy ? ' class="on"' : '') + (bad ? ' disabled' : '') + '>' + bd(y) + '</button>';
            }
            host.innerHTML = h + '</div>';
            let on = host.querySelector('.on'); if (on) host.querySelector('.dp-yr').scrollTop = on.offsetTop - 110;
            return;
          }
          h += '<div class="dp-wk">' + WK.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div><div class="dp-gd">';
          let lead = (new Date(st.vy, st.vm, 1).getDay() + 1) % 7, n = new Date(st.vy, st.vm + 1, 0).getDate(), i;
          for (i = 0; i < lead; i++) h += '<span></span>';
          for (i = 1; i <= n; i++) {
            let k = st.vy * 10000 + st.vm * 100 + i, c = 'dp-d';
            if (st.vy === now.getFullYear() && st.vm === now.getMonth() && i === now.getDate()) c += ' today';
            if (st.vy === st.y && st.vm === st.m && i === st.d) c += ' sel';
            h += '<button type="button" class="' + c + '" data-d="' + i + '"' + ((mn != null && k < mn) || (mx != null && k > mx) ? ' disabled' : '') + ' aria-label="' + bd(i) + ' ' + MON[st.vm] + '"' + (c.indexOf('sel') > -1 ? ' aria-pressed="true"' : '') + '>' + bd(i) + '</button>';
          }
          host.innerHTML = h + '</div>';
        }
        function buildTime() {
          if (!hasT) return;
          let H = '', M = '', i;
          for (i = 1; i <= 12; i++) H += '<button type="button" class="dp-i" data-h="' + i + '">' + bd(p2(i)) + '</button>';
          for (i = 0; i < 60; i++) M += '<button type="button" class="dp-i" data-mi="' + i + '">' + bd(p2(i)) + '</button>';
          $('[data-c=h]').innerHTML = H; $('[data-c=mi]').innerHTML = M;
          $('[data-c=ap]').innerHTML = '<button type="button" class="dp-i" data-ap="0">AM</button><button type="button" class="dp-i" data-ap="1">PM</button>';
          syncTime(true);
        }
        function center(col, el) { col.scrollTop = el.offsetTop - (col.clientHeight - el.offsetHeight) / 2; }
        function syncTime(scroll) {
          if (!hasT) return;
          let h12 = st.h % 12 || 12;
          [['h', '[data-h="' + h12 + '"]'], ['mi', '[data-mi="' + st.mi + '"]'], ['ap', '[data-ap="' + (st.h < 12 ? 0 : 1) + '"]']].forEach(function (p) {
            let col = $('[data-c=' + p[0] + ']'), prev = col.querySelector('.on'), el = col.querySelector(p[1]);
            if (prev) prev.classList.remove('on');
            if (el) { el.classList.add('on'); if (scroll && p[0] !== 'ap') center(col, el); }
          });
        }
        function done() {
          let o = { y: st.y, m: st.m, d: st.d, h: st.h, mi: st.mi };
          if (hasD) {
            let k = key(o); if ((mn != null && k < mn) || (mx != null && k > mx)) { return; }
          }
          inp.value = fmt(type, o); fire(inp); closeLayer();
        }
        box.addEventListener('click', function (e) {
          let b = e.target.closest('button'); if (!b || !box.contains(b)) return;
          let a = b.dataset.a;
          if (a === 'x') closeLayer();
          else if (a === 'ok') done();
          else if (a === 'clr') { inp.value = ''; fire(inp); closeLayer(); }
          else if (a === 'prev' || a === 'next') { let d = new Date(st.vy, st.vm + (a === 'next' ? 1 : -1), 1); st.vy = d.getFullYear(); st.vm = d.getMonth(); st.mode = 'd'; cal(); }
          else if (a === 'ym') { st.mode = st.mode === 'y' ? 'd' : 'y'; cal(); }
          else if (a === 'today') { st.y = st.vy = now.getFullYear(); st.m = st.vm = now.getMonth(); st.d = now.getDate(); st.mode = 'd'; cal(); sum(); }
          else if (a === 'now') { let n2 = new Date(); st.h = n2.getHours(); st.mi = n2.getMinutes(); syncTime(true); sum(); }
          else if (b.dataset.y) { st.vy = +b.dataset.y; st.mode = 'd'; cal(); }
          else if (b.dataset.d) { st.y = st.vy; st.m = st.vm; st.d = +b.dataset.d; cal(); sum(); }
          else if (b.dataset.h) { let pm = st.h >= 12; st.h = (+b.dataset.h % 12) + (pm ? 12 : 0); syncTime(); sum(); }
          else if (b.dataset.mi) { st.mi = +b.dataset.mi; syncTime(); sum(); }
          else if (b.dataset.ap) { st.h = (st.h % 12) + (b.dataset.ap === '1' ? 12 : 0); syncTime(); sum(); }
        });
        cal(); buildTime(); sum();
        requestAnimationFrame(function () { syncTime(true); });
      }

 /* dropdown (select) */
      function enhSelect(sel) {
        sel.dataset.dp = '1';
        let chip = sel.classList.contains('abtn');
        let btn = document.createElement('button');
        btn.type = 'button';
        btn.className = chip ? sel.className + ' dp-ab' : 'dp-btn';
        btn.setAttribute('aria-haspopup', 'listbox');
        btn.innerHTML = '<span class="t"></span>' + IC.chev;
        sel.parentNode.insertBefore(btn, sel);
        sel.classList.add('dp-src'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
        function refresh() {
          let o = sel.options[sel.selectedIndex], t = btn.querySelector('.t');
          t.textContent = o ? o.textContent.trim() : '';
          if (!chip) btn.classList.toggle('ph', !o || o.value === '' && !!o.textContent.trim() && /বেছে|নির্বাচন|select|choose/i.test(o.textContent));
          btn.disabled = sel.disabled;
          let l = labelOf(sel); btn.setAttribute('aria-label', (l ? l + ': ' : '') + t.textContent);
        }
        Object.defineProperty(sel, 'value', { configurable: true, get: function () { return pSV.get.call(this); }, set: function (v) { pSV.set.call(this, v); refresh(); } });
        Object.defineProperty(sel, 'selectedIndex', { configurable: true, get: function () { return pSI.get.call(this); }, set: function (v) { pSI.set.call(this, v); refresh(); } });
        new MutationObserver(refresh).observe(sel, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['disabled', 'selected', 'label'] });
        if (sel.form) sel.form.addEventListener('reset', function () { setTimeout(refresh, 0); });
        btn.addEventListener('click', function () { openSelect(sel, btn); });
        refresh();
      }

      function openSelect(sel, btn) {
        let title = labelOf(sel) || 'বেছে নিন', many = sel.options.length > 8, h = '';
        function list(q) {
          let out = '', any = false;
          Array.prototype.forEach.call(sel.children, function (n) {
            let opts = n.tagName === 'OPTGROUP' ? Array.prototype.slice.call(n.children) : [n], head = false;
            opts.forEach(function (o) {
              if (o.tagName !== 'OPTION' || o.hidden) return;
              let tx = o.textContent.trim(); if (q && tx.toLowerCase().indexOf(q) < 0) return;
              if (n.tagName === 'OPTGROUP' && !head) { out += '<div class="dp-og">' + esc(n.label) + '</div>'; head = true; }
              let on = o.index === sel.selectedIndex; any = true;
              out += '<button type="button" role="option" class="dp-o' + (on ? ' on' : '') + '" data-i="' + o.index + '"' + (o.disabled ? ' disabled' : '') + (on ? ' aria-selected="true"' : '') + '><span>' + esc(tx) + '</span>' + (on ? IC.ok : '') + '</button>';
            });
          });
          return any ? out : '<div class="dp-em">কিছু পাওয়া যায়নি</div>';
        }
        h = '<div class="dp-grab"></div><div class="dp-hd"><div><b>' + esc(title) + '</b></div><button type="button" class="dp-x" data-a="x" aria-label="বন্ধ করুন">' + IC.x + '</button></div>'
          + '<div class="dp-bd">' + (many ? '<input type="search" class="dp-s" placeholder="খুঁজুন" autocomplete="off">' : '') + '<div data-l role="listbox">' + list('') + '</div></div>';
        let L = openLayer(h, 'dp-sl'); btn.classList.add('open'); L.onClose = function () { btn.classList.remove('open'); };
        let box = L.box, host = box.querySelector('[data-l]'), s = box.querySelector('.dp-s');
        box.style.maxHeight = '80dvh';
        if (s) s.addEventListener('input', function () { host.innerHTML = list(s.value.trim().toLowerCase()); });
        box.addEventListener('click', function (e) {
          let b = e.target.closest('button'); if (!b) return;
          if (b.dataset.a === 'x') { closeLayer(); return; }
          if (b.dataset.i != null) {
            let i = +b.dataset.i, ch = i !== sel.selectedIndex;
            sel.selectedIndex = i;
            if (ch) fire(sel);
            closeLayer();
          }
        });
        requestAnimationFrame(function () { let on = host.querySelector('.on'); if (on) on.scrollIntoView({ block: 'center' }); });
      }

 /* scan the page (the admin renders its forms dynamically) */
      let sc = false;
      function scan() {
        sc = false;
        Array.prototype.forEach.call(document.querySelectorAll('input[type=datetime-local]:not([data-dp]),input[type=date]:not([data-dp]),input[type=time]:not([data-dp])'), function (el) { if (el.parentNode && !el.closest('.dp-ov')) enhDate(el); });
        Array.prototype.forEach.call(document.querySelectorAll('select:not([data-dp]):not([multiple]):not([data-native])'), function (el) { if (el.parentNode && !el.closest('.dp-ov') && !(el.size > 1)) enhSelect(el); });
      }
      function queue() { if (!sc) { sc = true; requestAnimationFrame(scan); } }
      function boot() { scan(); new MutationObserver(queue).observe(document.body, { childList: true, subtree: true }); }
      if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
      window.smcPick = { rescan: scan, close: closeLayer };
    })();

