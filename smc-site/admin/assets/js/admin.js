/* Supabase connection for the live parts of this panel (Step 6: notices + publish).
       url     = Project URL, e.g. "https://abcdxyz.supabase.co"
       anonKey = the public "anon" key (Project Settings > API). Never put the service-role key here.
       */
 /* Sandboxed previews (no allow-same-origin) throw when localStorage/sessionStorage is touched. Fall back to memory so nothing crashes. */
    (function () {
      ['localStorage', 'sessionStorage'].forEach(function (n) {
        try { window[n].getItem('__t'); return; } catch (e) { }
        var m = {};
        var st = {
          getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
          setItem: function (k, v) { m[k] = String(v); },
          removeItem: function (k) { delete m[k]; },
          clear: function () { m = {}; },
          key: function (i) { return Object.keys(m)[i] || null; }
        };
        try { Object.defineProperty(st, 'length', { get: function () { return Object.keys(m).length; } }); } catch (e) { }
        try { Object.defineProperty(window, n, { value: st, configurable: true }); } catch (e) { }
      });
    })();
    /* ===== Supabase connection moved into <head> (CFG-01 hard-fail guard runs before anything renders).
       window.SMC_CONFIG / SMC are defined at the top of <head> — edit there. */

(function () {
      "use strict";
      var $ = function (s, r) { return (r || document).querySelector(s); };
      var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };

      function bn(n) { return Number(n || 0).toLocaleString('bn-BD'); }
      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
      }
      function toEnNum(v) {
        return String(v || '').replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); });
      }

 /* Toasts: blurred glass, typed, stacked, tap to dismiss */
      var TOAST_ICO = {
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
      function toast(msg, kind) {
        msg = String(msg == null ? '' : msg);
        var host = document.getElementById('toasts');
        if (!host) {
          host = document.createElement('div');
          host.id = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite');
          document.body.appendChild(host);
        }
        kind = kind || toastKind(msg);
        var same = [].slice.call(host.children).filter(function (n) { return n.dataset.m === msg; })[0];
        if (same) { same.classList.remove('bump'); void same.offsetWidth; same.classList.add('bump'); same._restart(); return; }
        var el = document.createElement('div');
        el.className = 't-i ' + kind; el.dataset.m = msg;
        if (kind === 'error') el.setAttribute('role', 'alert');
        var ms = Math.min(7000, 2800 + msg.length * 45 + (kind === 'error' ? 1500 : 0));
        el.style.setProperty('--ms', ms + 'ms');
        el.innerHTML = '<i class="t-ic">' + TOAST_ICO[kind] + '</i><span class="t-tx"></span><b class="t-bar"></b>';
        el.querySelector('.t-tx').textContent = msg;
        var timer, gone = false;
        function kill() {
          if (gone) return; gone = true; clearTimeout(timer);
          el.classList.add('out');
          setTimeout(function () { el.remove(); }, 260);
        }
        el._restart = function () {
          clearTimeout(timer);
          var bar = el.querySelector('.t-bar'); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
          timer = setTimeout(kill, ms);
        };
        el.addEventListener('click', kill);
        el.addEventListener('pointerenter', function () { clearTimeout(timer); el.classList.add('hold'); });
        el.addEventListener('pointerleave', function () { el.classList.remove('hold'); el._restart(); });
        host.appendChild(el);
        while (host.children.length > 3) host.firstChild.remove();
        el._restart();
      }
 /* The real reason a request failed (server / network message), for error toasts. */
      function errMsg(e) {
        var m = e && (e.message || e.msg || e.error_description);
        m = String(m == null ? (e == null ? '' : e) : m).replace(/\s+/g, ' ').trim();
        if (!m || m === '[object Object]') m = 'অজানা ত্রুটি' + (e && e.status ? ' (HTTP ' + e.status + ')' : '');
        return m.length > 200 ? m.slice(0, 200) + '…' : m;
      }
 /* Success toast for something saved by saveDB: in live mode it waits until the server write has finished; on failure the real error is shown instead. */
      function savedToast(msg, kind) {
        if (typeof SMCC === 'undefined' || !SMCC) { toast(msg, kind); return Promise.resolve(true); }
        return SMCC.flush(msg, kind);
      }

 /* Ripple micro-interaction */
      document.addEventListener('pointerdown', function (e) {
        var el = e.target.closest('.rb,.abtn,.cir,.nav-i,.tab-b,.chip-b,.q-card,.ds-card');
        if (!el) return;
        var r = el.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2;
        var p = document.createElement('span');
        p.className = 'rp';
        p.style.cssText = 'width:' + s + 'px;height:' + s + 'px;left:' + (e.clientX - r.left - s / 2) + 'px;top:' + (e.clientY - r.top - s / 2) + 'px';
        el.appendChild(p);
        setTimeout(function () { p.remove(); }, 600);
      });


      /* ===== EMPTY LOCAL STATE =====
       Nothing is built in: no sample courses, orders, students, teachers, coupons, reviews or announcements.
       Every list is filled from the server; a list the server has nothing for is simply empty. */
      function getInitialState() {
        return { mediaLibrary: [], exams: [], announcements: [], reviews: [] };
      }

      var STORAGE_KEY = 'smc_admin_state_v1';
      var DB = null;
      var COURSES = [];/* Steps 2-3: courses are never read from / written to localStorage. real = Supabase. */

      /* ===== Step 6: live notices + publish on Supabase =====
         Needs SMC_CONFIG (url + anonKey). There is no demo mode. */
      var SMCL = (function () {
        var C = window.SMC_CONFIG || {}, on = !!(C.url && C.anonKey), BASE = String(C.url || '').replace(/\/+$/, ''), KEY = C.anonKey, SS = null;
        var L = { on: on, nl: null, nerr: false, opts: null, pub: null, perr: false, busy: false, open: {} };
        function J(x) { try { return JSON.parse(x); } catch (e) { return null; } }
        function req(m, path, body, t, pref) {
          var h = { apikey: KEY, 'Content-Type': 'application/json' };
          if (t) h.Authorization = 'Bearer ' + t; else if (/^eyJ/.test(KEY)) h.Authorization = 'Bearer ' + KEY;
          if (pref) h.Prefer = pref;
          return fetch(BASE + path, { method: m, headers: h, body: body == null ? undefined : JSON.stringify(body) }).then(function (r) {
            return r.text().then(function (x) {
              var d = J(x);
              if (!r.ok) { var e = new Error((d && (d.message || d.msg || d.error_description)) || 'HTTP ' + r.status); e.status = r.status; throw e; }
              return d;
            });
          });
        }
 /* session storage (v18: survives reloads; cleared on logout) */
        var SESS_KEY = 'smc_admin_sess';
        function saveS() {
          try { if (SS) sessionStorage.setItem(SESS_KEY, JSON.stringify(SS)); else sessionStorage.removeItem(SESS_KEY); } catch (e) { }
        }
        function tok() {
          if (!SS) return Promise.reject(new Error('no session'));
          if (SS.exp - Date.now() > 60000) return Promise.resolve(SS.t);
          return req('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: SS.r }).then(function (d) {
            SS.t = d.access_token; SS.r = d.refresh_token; SS.exp = Date.now() + (d.expires_in || 3600) * 1000; saveS(); return SS.t;
          }).catch(function (e) { SS = null; saveS(); var b = document.getElementById('btn-lock'); if (b) b.click(); throw e; });
        }
        function api(m, path, body, pref) { return tok().then(function (t) { return req(m, path, body, t, pref); }); }

        /* ---- sign in (v18 Google-only) ----
           There is NO password login here any more. The flow is:
             1. Google OAuth redirect (L.google) -> Supabase -> back on this page with tokens in #fragment.
             2. L.handleAuth() reads the fragment, stores the session and asks the SERVER who we are.
             3. admin_whoami() (security-definer RPC, sql/step30) returns ok ONLY for profiles.role='admin' —
                the unlock decision is made on the server, never from a client-side table read.
           A Google account that has not been promoted to admin from the SQL editor gets ok:false and stays locked out. */
        L.google = function () {
          location.href = BASE + '/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=' +
            encodeURIComponent(location.origin + location.pathname);
        };
        /* ---- v19: admin email + password (the PUBLIC site stays Google-only) ----
           password(): token grant for an EXISTING auth.users row — the step34 trigger never fires here.
           signup():   creates the admin's account; Supabase must have the Email provider ON and the
                       address must be in public.admin_login_emails (sql/step34) or the trigger rejects it.
           recover():  sends the password-reset e-mail.
           Either way the panel unlocks only after admin_whoami confirms profiles.role='admin'. */
        L.password = function (email, pw) {
          return req('POST', '/auth/v1/token?grant_type=password', { email: email, password: pw }).then(function (d) {
            if (!d || !d.access_token) throw new Error((d && (d.error_description || d.msg || d.error)) || 'login_failed');
            SS = { t: d.access_token, r: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
            saveS();
            return L.whoami().then(function (w) { if (!w.ok) L.logout(); return w; });
          });
        };
        L.signup = function (email, pw) {
          return req('POST', '/auth/v1/signup', { email: email, password: pw }).then(function (d) {
            if (d && d.msg) throw new Error(d.msg);
            if (d && d.access_token) {
              SS = { t: d.access_token, r: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
              saveS();
              return L.whoami().then(function (w) { if (!w.ok) L.logout(); return w; });
            }
            return { confirmNeeded: true }; /* "Confirm email" is ON: the admin confirms from the inbox first */
          });
        };
        L.recover = function (email) {
          return req('POST', '/auth/v1/recover', { email: email }).then(function () { return true; });
        };
        L.whoami = function () {
          return api('POST', '/rest/v1/rpc/admin_whoami', {}).then(function (w) {
            var ok = !!(w && w.ok);
            if (ok && SS) { SS.uid = w.uid || SS.uid; saveS(); }
            return { ok: ok, notAdmin: !ok, name: (w && w.name) || '', email: (w && w.email) || '', uid: (w && w.uid) || null };
          }).catch(function (e) {
            if (e && (e.status === 401 || e.status === 403)) { SS = null; saveS(); }
            throw e;
          });
        };
 /* returns {ok} / {notAdmin} / {err} after an OAuth redirect, or null when the URL had no tokens */
        L.handleAuth = function () {
          var raw = location.hash.slice(1), q = location.search.slice(1), p = {};
          if (!/(^|&)(access_token|error|error_description)=/.test(raw) && !/(^|&)error(_description)?=/.test(q)) return Promise.resolve(null);
          (raw + '&' + q).split('&').forEach(function (kv) {
            var i = kv.indexOf('='); if (i < 1) return;
            try { p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); } catch (e) { }
          });
          try { history.replaceState(null, '', location.pathname); } catch (e) { }
          if (p.access_token && p.refresh_token) {
            SS = { t: p.access_token, r: p.refresh_token, exp: (+p.expires_at || 0) * 1000 || (Date.now() + (+p.expires_in || 3600) * 1000) };
            saveS();
            return L.whoami().then(function (w) { if (!w.ok) L.logout(); return w; });
          }
          if (p.error || p.error_description) return Promise.resolve({ err: p.error_description || p.error || 'oauth_error' });
          return Promise.resolve(null);
        };
 /* OAuth return -> server-side role check; otherwise restore the stored session the same way */
        L.restore = function () {
          return L.handleAuth().then(function (h) {
            if (h) return h;
            var s = null;
            try { s = JSON.parse(sessionStorage.getItem(SESS_KEY) || 'null'); } catch (e) { }
            if (!(s && s.t && s.r)) return null;
            SS = s;
            return L.whoami().then(function (w) { if (!w.ok) L.logout(); return w; })
              .catch(function () { SS = null; saveS(); return null; });
          });
        };
 /* memory-only reset: keeps the stored session so a reload can restore it */
        L.uid = function () { return (SS && SS.uid) || ''; };
        L.drop = function () { SS = null; L.nl = null; L.nerr = false; L.pub = null; L.perr = false; L.opts = null; };
        L.logout = function () {
          if (SS) req('POST', '/auth/v1/logout', null, SS.t).catch(function () { });
          L.drop(); saveS();
          if (on && DB) DB.announcements = [];
          if (typeof SMCO !== 'undefined' && SMCO) SMCO.reset(); if (typeof SMCB !== 'undefined' && SMCB) SMCB.reset();
          if (typeof SMCC !== 'undefined' && SMCC) SMCC.reset();
          if (typeof SMCK !== 'undefined' && SMCK) SMCK.reset();
          if (typeof SMCS !== 'undefined' && SMCS) SMCS.reset();
          if (typeof SMCV !== 'undefined' && SMCV) SMCV.reset();
          if (typeof SMCD !== 'undefined' && SMCD) SMCD.reset();
          if (typeof SMCE !== 'undefined' && SMCE) SMCE.reset();
        };
        L.start = function () { if (DB) DB.announcements = []; if (typeof loadAdminProfile === 'function') loadAdminProfile(); L.nl = null; L.nerr = false; L.pub = null; L.perr = false; L.touch('marketing', true); if (curMod === 'publish') L.touch('publish', true); if (typeof SMCC !== 'undefined' && SMCC) SMCC.pull(); if (typeof SMCD !== 'undefined' && SMCD) SMCD.pull(); if (typeof SMCO !== 'undefined' && SMCO) SMCO.start(); if (typeof SMCB !== 'undefined' && SMCB) SMCB.start(); if (typeof SMCK !== 'undefined' && SMCK) SMCK.start(); if (typeof SMCS !== 'undefined' && SMCS) SMCS.start(); if (typeof SMCV !== 'undefined' && SMCV) SMCV.start(); if (typeof SMCGW !== 'undefined' && SMCGW) SMCGW.start(); if (typeof SMCGP !== 'undefined' && SMCGP) SMCGP.start(); };

        function fail(e) { toast(errMsg(e), 'error'); }
        function when(x) { return new Date(x).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }

 /* notices (table: announcements) */
        function opts() {
          if (L.opts) return Promise.resolve(L.opts);
          return Promise.all([api('GET', '/rest/v1/batches?select=id,name&active=eq.true&order=sort'), api('GET', '/rest/v1/courses?select=id,title&order=sort')]).then(function (r) {
            return (L.opts = { batches: r[0] || [], courses: r[1] || [] });
          });
        }
        function fetchNotices() {
          var sel = 'id,text,pinned,created_at,course_id,batch_id' + (L.noSched ? '' : ',publish_at');
          var ord = L.noSched ? 'pinned.desc,created_at.desc' : 'pinned.desc,publish_at.desc';
          return api('GET', '/rest/v1/announcements?select=' + sel + '&order=' + ord + '&limit=50').catch(function (e) {
            if (!L.noSched && e && e.status === 400) { L.noSched = true; return fetchNotices(); }
            throw e;
          });
        }
        function loadNotices() {
          return Promise.all([opts(), fetchNotices()]).then(function (r) {
            var o = r[0], nm = {};
            o.batches.forEach(function (b) { nm['b' + b.id] = b.name; }); o.courses.forEach(function (c) { nm['c' + c.id] = c.title; });
            DB.announcements = (r[1] || []).map(function (a) {
              var tg = a.course_id ? (nm['c' + a.course_id] || 'কোর্স') : a.batch_id ? (nm['b' + a.batch_id] || 'ব্যাচ') : 'সকল শিক্ষার্থী';
              var at = a.publish_at || a.created_at, sch = !!a.publish_at && new Date(a.publish_at) > new Date();
              return { id: a.id, text: a.text, target: tg + (a.pinned ? ' · পিন করা' : ''), time: (sch ? 'নির্ধারিত: ' : '') + when(at), pinned: !!a.pinned, cid: a.course_id || '', bid: a.batch_id || '', sched: sch, pat: a.publish_at || '' };
            });
          });
        }
        function postNotice(text, course, batch, pinned, at) {
          var row = { text: text, course_id: course || null, batch_id: batch || null, pinned: !!pinned };
          if (at && !L.noSched) row.publish_at = at;
          return api('POST', '/rest/v1/announcements', row, 'return=minimal')
            .then(function () { return loadNotices(); });
        }
        function schedFields() {
          if (L.noSched) return '<p style="margin:0 0 12px;color:var(--mu);font-size:13px">সময় নির্ধারণ চালু করতে sql/step6_scheduled_notices.sql একবার চালান।</p>';
          return '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="sch" style="width:auto"><span style="margin:0">পরে পাবলিশ করুন (সময় ঠিক করুন)</span></label>'
            + '<label class="fld" id="sch-w" style="display:none"><span>পাবলিশের তারিখ ও সময়</span><input type="datetime-local" name="schat"></label>';
        }
        function bindSched(box) {
          var c = $('input[name=sch]', box), w = $('#sch-w', box); if (!c || !w) return;
          c.onchange = function () { w.style.display = c.checked ? '' : 'none'; };
        }
        function readSched(f) {
          if (L.noSched || !f.sch) return { at: null };
          if (!f.sch.checked) return { at: null, off: true };
          if (!f.schat.value) return { err: 'পাবলিশের তারিখ ও সময় বেছে নিন' };
          var iso = dhakaIso(f.schat.value); /* the time the admin typed is Dhaka time (+06:00), like the coupon expiry */
          if (!iso || new Date(iso).getTime() < Date.now() + 60000) return { err: 'সময় অবশ্যই ভবিষ্যতে হতে হবে' };
          return { at: iso };
        }
        L.noticeModal = function () {
          opts().then(function (o) {
            openModal('নতুন ড্যাশবোর্ড নোটিশ পাঠান', ''
              + '<form id="f-nt">'
              + '<label class="fld"><span>নোটিশের বার্তা</span><textarea name="text" required maxlength="500" placeholder="বার্তা লিখুন"></textarea></label>'
              + '<label class="fld"><span>কারা দেখবে</span><select name="to"><option value="">সকল শিক্ষার্থী</option>'
              + '<optgroup label="ব্যাচ অনুযায়ী">' + o.batches.map(function (b) { return '<option value="b:' + esc(b.id) + '">' + esc(b.name) + '</option>'; }).join('') + '</optgroup>'
              + '<optgroup label="কোর্স অনুযায়ী">' + o.courses.map(function (c) { return '<option value="c:' + esc(c.id) + '">' + esc(c.title) + '</option>'; }).join('') + '</optgroup></select></label>'
              + '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="pin" style="width:auto"><span style="margin:0">তালিকার উপরে পিন করুন</span></label>'
              + schedFields()
              + '<button type="submit" class="rb f"><svg><use href="#i-horn"/></svg><span>নোটিশ পাবলিশ করুন</span></button>'
              + '</form>', function (box) {
                bindSched(box);
                $('#f-nt', box).onsubmit = function (ev) {
                  ev.preventDefault();
                  var f = ev.target, t = f.text.value.trim(), to = f.to.value, b = f.querySelector('button[type=submit]'), sc = readSched(f);
                  if (!t) return toast('নোটিশের বার্তা লিখুন');
                  if (sc.err) return toast(sc.err);
                  b.disabled = true;
                  postNotice(t, to.slice(0, 2) === 'c:' ? to.slice(2) : '', to.slice(0, 2) === 'b:' ? to.slice(2) : '', f.pin.checked, sc.at)
                    .then(function () { closeModal(); renderMain(); toast(sc.at ? 'নোটিশ নির্ধারিত সময়ে পাবলিশ হবে' : 'নোটিশ পাবলিশ হয়েছে'); })
                    .catch(function (e) { b.disabled = false; fail(e); });
                };
              });
          }).catch(fail);
        };
        L.quickAlert = function () {
          postNotice('আজ লাইভ ক্লাস আছে — সময়মতো যুক্ত হোন।', '', '', false)
            .then(function () { toast('সকল শিক্ষার্থীর ড্যাশবোর্ডে ক্লাস রিমাইন্ডার পাঠানো হয়েছে!'); if (curMod === 'marketing') renderMain(); }).catch(fail);
        };
        L.togglePin = function (idx) {
          var a = DB.announcements[idx]; if (!a || !a.id) return;
          api('PATCH', '/rest/v1/announcements?id=eq.' + encodeURIComponent(a.id), { pinned: !a.pinned }, 'return=minimal')
            .then(function () { return loadNotices(); }).then(function () { renderMain(); toast(a.pinned ? 'পিন সরানো হয়েছে' : 'নোটিশ পিন করা হয়েছে'); }).catch(fail);
        };
        L.editNotice = function (idx) {
          var a = DB.announcements[idx]; if (!a || !a.id) return;
          opts().then(function (o) {
            var cur = a.cid ? 'c:' + a.cid : a.bid ? 'b:' + a.bid : '';
            openModal('নোটিশ এডিট করুন', ''
              + '<form id="f-nt">'
              + '<label class="fld"><span>নোটিশের বার্তা</span><textarea name="text" required maxlength="500"></textarea></label>'
              + '<label class="fld"><span>কারা দেখবে</span><select name="to"><option value="">সকল শিক্ষার্থী</option>'
              + '<optgroup label="ব্যাচ অনুযায়ী">' + o.batches.map(function (b) { return '<option value="b:' + esc(b.id) + '">' + esc(b.name) + '</option>'; }).join('') + '</optgroup>'
              + '<optgroup label="কোর্স অনুযায়ী">' + o.courses.map(function (c) { return '<option value="c:' + esc(c.id) + '">' + esc(c.title) + '</option>'; }).join('') + '</optgroup></select></label>'
              + '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="pin" style="width:auto"><span style="margin:0">তালিকার উপরে পিন করুন</span></label>'
              + schedFields()
              + '<button type="submit" class="rb f"><span>সংরক্ষণ করুন</span></button>'
              + '</form>', function (box) {
                var f = $('#f-nt', box);
                f.text.value = a.text; f.to.value = cur; f.pin.checked = !!a.pinned;
                bindSched(box);
                if (f.sch && a.sched && a.pat) { f.sch.checked = true; f.schat.value = locIso(a.pat); $('#sch-w', box).style.display = ''; }
                f.onsubmit = function (ev) {
                  ev.preventDefault();
                  var t = f.text.value.trim(), to = f.to.value, b = f.querySelector('button[type=submit]'), sc = readSched(f);
                  if (!t) return toast('নোটিশের বার্তা লিখুন');
                  if (sc.err) return toast(sc.err);
                  var row = { text: t, course_id: to.slice(0, 2) === 'c:' ? to.slice(2) : null, batch_id: to.slice(0, 2) === 'b:' ? to.slice(2) : null, pinned: f.pin.checked };
                  if (sc.at) row.publish_at = sc.at; else if (sc.off && a.sched) row.publish_at = new Date().toISOString();
                  b.disabled = true;
                  api('PATCH', '/rest/v1/announcements?id=eq.' + encodeURIComponent(a.id), row, 'return=minimal')
                    .then(function () { return loadNotices(); })
                    .then(function () { closeModal(); renderMain(); toast('নোটিশ আপডেট হয়েছে'); })
                    .catch(function (e) { b.disabled = false; fail(e); });
                };
              });
          }).catch(fail);
        };
        L.delNotice = function (idx) {
          var a = DB.announcements[idx]; if (!a || !a.id) return;
          confirmDelete(a.text.slice(0, 40), function () {
            api('DELETE', '/rest/v1/announcements?id=eq.' + encodeURIComponent(a.id), null, 'return=minimal')
              .then(function () { return loadNotices(); }).then(function () { renderMain(); toast('নোটিশ মুছে ফেলা হয়েছে'); }).catch(fail);
          });
        };

 /* publish / draft (tables: courses, lectures, exams) */
        function loadPub() {
          return Promise.all([
            api('GET', '/rest/v1/courses?select=id,title,status,sort,batch:batches(name),subjects(id,title,sort,chapters(id,title,sort,lectures(id,title,status,unlock_at,sort)))&order=sort&subjects.order=sort&subjects.chapters.order=sort&subjects.chapters.lectures.order=sort'),
            api('GET', '/rest/v1/exams?select=id,title,kind,status,course_id&order=title')
          ]).then(function (r) { L.pub = { courses: r[0] || [], exams: r[1] || [] }; });
        }
        L.touch = function (mod, force) {
          if (!on || !SS) return;
          if (mod === 'marketing' && DB && (force || (!L.nl && !L.nerr))) {
            L.nl = loadNotices().catch(function (e) { L.nerr = true; fail(e); }).then(function () { if (typeof updateNotifDot === 'function') updateNotifDot(); if (curMod === 'marketing') renderMain(); });
          }
          if (mod === 'publish' && (force || (!L.pub && !L.perr))) {
            L.perr = false; loadPub().catch(function () { L.perr = true; }).then(function () { if (curMod === 'publish') renderMain(); });
          }
        };
        function lecs(c) { var a = []; (c.subjects || []).forEach(function (s) { (s.chapters || []).forEach(function (ch) { (ch.lectures || []).forEach(function (l) { a.push(l); }); }); }); return a; }
        function badge(ok, a, b) { return '<span class="st-bd' + (ok ? '' : ' pend') + '">' + (ok ? a : b) + '</span>'; }
        function btn(kind, id, to, on2, extra) {
          return '<button type="button" class="abtn sm ' + (on2 ? 'warn' : 'ok') + '" data-pub="' + kind + '" data-id="' + esc(id) + '" data-to="' + to + '"' + (extra || '') + '>' + (on2 ? 'ড্রাফটে নিন' : 'পাবলিশ করুন') + '</button>';
        }
        L.render = function () {
          var hd = '<div class="pg-hd"><div><h2>পাবলিশ ও ড্রাফট</h2><p>কোনটা শিক্ষার্থী ও পাবলিক সাইটে দেখা যাবে তা এখান থেকে ঠিক করুন। শিক্ষার্থী শুধু পাবলিশড কোর্সের, পাবলিশড ও আনলকড লেকচার দেখে।</p></div></div>';
          if (!on || !SS) return hd + '<section class="g-card"><p>এই পেজ চালাতে অ্যাডমিন ফাইলে SMC_CONFIG (url ও anonKey) বসিয়ে অ্যাডমিন ইমেইলে লগইন করুন।</p></section>';
          if (L.perr) return hd + '<section class="g-card"><p>তথ্য লোড করা যায়নি।</p><button type="button" class="abtn sm" data-pub="reload">আবার চেষ্টা করুন</button></section>';
          if (!L.pub) return hd + '<section class="g-card"><p>লোড হচ্ছে…</p></section>';
          var h = hd + '<section class="g-card"><div class="g-card-h"><h3><svg><use href="#i-cap"/></svg>কোর্স ও লেকচার</h3></div><div style="display:grid;gap:12px">';
          h += L.pub.courses.map(function (c) {
            var ls = lecs(c), pubd = ls.filter(function (l) { return l.status === 'published'; }).length, isP = c.status === 'published';
            return '<div style="padding:15px;border-radius:20px;border:1px solid var(--ln)">'
              + '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><div><b style="font-size:16px">' + esc(c.title) + '</b>'
              + '<small style="display:block;color:var(--mu)">' + esc((c.batch && c.batch.name) || 'ব্যাচ নেই') + ' · লেকচার ' + bn(pubd) + '/' + bn(ls.length) + ' পাবলিশড</small></div>'
              + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' + (ls.length > pubd ? '<button type="button" class="abtn sm ok" data-pub="cdrafts" data-id="' + esc(c.id) + '" data-to="published">সব ড্রাফট লেকচার পাবলিশ (' + bn(ls.length - pubd) + ')</button>' : '') + badge(isP, 'পাবলিশড', 'ড্রাফট') + btn('course', c.id, isP ? 'draft' : 'published', isP) + '</div></div>'
              + '<details data-c="' + esc(c.id) + '"' + (L.open[c.id] ? ' open' : '') + ' style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">লেকচার তালিকা</summary>'
              + ((c.subjects || []).length ? (c.subjects || []).map(function (s) {
                return '<div style="margin:12px 0 0"><b>' + esc(s.title) + '</b>' + (s.chapters || []).map(function (ch) {
                  var drafts = (ch.lectures || []).filter(function (l) { return l.status !== 'published'; }).length;
                  return '<div style="margin:8px 0 0 12px"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span>' + esc(ch.title) + '</span>'
                    + (drafts ? '<button type="button" class="abtn sm ok" data-pub="chap" data-id="' + esc(ch.id) + '" data-to="published">সব ড্রাফট পাবলিশ (' + bn(drafts) + ')</button>' : '') + '</div>'
                    + ((ch.lectures || []).length ? (ch.lectures || []).map(function (l) {
                      var isL = l.status === 'published', lock = l.unlock_at && new Date(l.unlock_at) > new Date();
                      return '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin:6px 0 0 12px"><span>' + esc(l.title)
                        + (lock ? ' <small style="color:var(--mu)">· আনলক ' + esc(when(l.unlock_at)) + '</small>' : '') + '</span>'
                        + '<span style="display:flex;gap:8px;align-items:center">' + badge(isL, 'পাবলিশড', 'ড্রাফট') + '<button type="button" class="abtn sm" data-pub="unlock" data-id="' + esc(l.id) + '">' + (l.unlock_at ? 'আনলক সময়' : 'সময় ঠিক করুন') + '</button>' + btn('lec', l.id, isL ? 'draft' : 'published', isL) + '</span></div>';
                    }).join('') : '<small style="display:block;margin:6px 0 0 12px;color:var(--mu)">কোনো লেকচার নেই</small>') + '</div>';
                }).join('') + '</div>';
              }).join('') : '<small style="display:block;margin-top:8px;color:var(--mu)">এই কোর্সে এখনো কোনো বিষয় নেই</small>')
              + '</details></div>';
          }).join('') || '<p>কোনো কোর্স নেই</p>';
          h += '</div></section><section class="g-card"><div class="g-card-h"><h3><svg><use href="#i-exam"/></svg>এক্সাম</h3></div><div style="display:grid;gap:10px">';
          h += L.pub.exams.map(function (x) {
            var isL = x.status === 'live';
            return '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;padding:12px 15px;border-radius:16px;border:1px solid var(--ln)"><div><b>' + esc(x.title) + '</b><small style="display:block;color:var(--mu)">' + (x.kind === 'public' ? 'পাবলিক' : 'কোর্স এক্সাম') + '</small></div>'
              + '<div style="display:flex;gap:8px;align-items:center">' + badge(isL, 'চালু', 'ড্রাফট') + btn('exam', x.id, isL ? 'draft' : 'live', isL) + '</div></div>';
          }).join('') || '<p>কোনো এক্সাম নেই</p>';
          return h + '</div></section>';
        };
        function patch(table, filter, status) {
          return api('PATCH', '/rest/v1/' + table + '?' + filter, { status: status }, 'return=minimal');
        }
        function findLec(id) { var r = null; L.pub.courses.forEach(function (c) { lecs(c).forEach(function (l) { if (l.id === id) r = l; }); }); return r; }
        L.click = function (e) {
          var b = e.target.closest && e.target.closest('[data-pub]'); if (!b) return;
          var k = b.dataset.pub, id = b.dataset.id, to = b.dataset.to;
          if (k === 'reload') { L.touch('publish', true); renderMain(); return; }
          if (!L.pub || L.busy) return;
          if (k === 'unlock') { var ul = findLec(id); if (ul) unlockModal(ul); return; }
          if (k === 'cdrafts') {
            var cc = L.pub.courses.filter(function (x) { return x.id === id; })[0]; if (!cc) return;
            var dr = lecs(cc).filter(function (x) { return x.status !== 'published'; });
            if (!dr.length) return;
            return confirmDelete2('“' + cc.title + '” কোর্সের ' + bn(dr.length) + 'টি ড্রাফট লেকচার পাবলিশ হবে। নিশ্চিত?', function () {
              L.busy = true;
              patch('lectures', 'id=in.(' + dr.map(function (x) { return encodeURIComponent(x.id); }).join(',') + ')', 'published')
                .then(function () { dr.forEach(function (x) { x.status = 'published'; }); renderMain(); toast('সব ড্রাফট লেকচার পাবলিশ হয়েছে'); })
                .catch(fail).then(function () { L.busy = false; });
            });
          }
          var run = function (p, done) { L.busy = true; p.then(function () { done(); renderMain(); toast(to === 'draft' ? 'ড্রাফটে নেওয়া হয়েছে' : 'পাবলিশ হয়েছে'); }).catch(fail).then(function () { L.busy = false; }); };
          if (k === 'course') {
            var c = L.pub.courses.filter(function (x) { return x.id === id; })[0]; if (!c) return;
            var go = function () { run(patch('courses', 'id=eq.' + encodeURIComponent(id), to), function () { c.status = to; }); };
            if (to === 'draft') return confirmDelete2('“' + c.title + '” ড্রাফটে নিলে পাবলিক সাইট ও ভর্তি হওয়া শিক্ষার্থীদের কাছ থেকেও কোর্সটি সরে যাবে। নিশ্চিত?', go);
            if (!lecs(c).some(function (l) { return l.status === 'published'; })) return confirmDelete2('এই কোর্সে এখনো কোনো পাবলিশড লেকচার নেই। তবুও পাবলিশ করবেন?', go);
            return go();
          }
          if (k === 'lec') { var l = findLec(id); if (l) run(patch('lectures', 'id=eq.' + encodeURIComponent(id), to), function () { l.status = to; }); }
          else if (k === 'chap') {
            run(patch('lectures', 'chapter_id=eq.' + encodeURIComponent(id) + '&status=eq.draft', 'published'), function () {
              L.pub.courses.forEach(function (c) { (c.subjects || []).forEach(function (s) { (s.chapters || []).forEach(function (ch) { if (ch.id === id) (ch.lectures || []).forEach(function (x) { x.status = 'published'; }); }); }); });
            });
          }
          else if (k === 'exam') { var x = L.pub.exams.filter(function (q) { return q.id === id; })[0]; if (x) run(patch('exams', 'id=eq.' + encodeURIComponent(id), to), function () { x.status = to; }); }
        };
        function locIso(x) { return dhakaLocal(x); } /* prefill the datetime-local box in Dhaka time, not the admin's device timezone */
        function unlockModal(l) {
          openModal('আনলক সময়: ' + l.title, ''
            + '<p style="margin:0 0 12px;color:var(--mu);font-size:14px">এই সময়ের আগে শিক্ষার্থীরা লেকচারটি দেখতে পাবে না (লেকচার পাবলিশড থাকলেও)। ফাঁকা রাখলে সাথে সাথে খোলা থাকবে।</p>'
            + '<label class="fld"><span>আনলকের তারিখ ও সময়</span><input type="datetime-local" id="ul-at"></label>'
            + '<div style="display:flex;gap:10px"><button type="button" class="abtn" style="flex:1" id="ul-clr">সময় সরান</button><button type="button" class="rb f" style="flex:1" id="ul-ok"><span>সংরক্ষণ</span></button></div>',
            function (box) {
              var inp = $('#ul-at', box); if (l.unlock_at) inp.value = locIso(l.unlock_at);
              var save = function (val) {
                L.busy = true;
                api('PATCH', '/rest/v1/lectures?id=eq.' + encodeURIComponent(l.id), { unlock_at: val }, 'return=minimal')
                  .then(function () { l.unlock_at = val; closeModal(); renderMain(); toast(val ? 'আনলক সময় সংরক্ষিত হয়েছে' : 'আনলক সময় সরানো হয়েছে'); })
                  .catch(fail).then(function () { L.busy = false; });
              };
              $('#ul-ok', box).onclick = function () { if (!inp.value) return toast('তারিখ ও সময় বেছে নিন'); save(dhakaIso(inp.value)); };
              $('#ul-clr', box).onclick = function () { save(null); };
            });
        }
        function confirmDelete2(msg, ok) {
          openModal('নিশ্চিত করুন', '<p style="margin:0 0 20px;font-size:15.5px">' + esc(msg) + '</p><div style="display:flex;gap:10px"><button type="button" class="abtn" style="flex:1" id="cf2-no">বাতিল</button><button type="button" class="rb f" style="flex:1" id="cf2-ok"><span>হ্যাঁ, এগিয়ে যান</span></button></div>', function (box) {
            $('#cf2-no', box).onclick = closeModal; $('#cf2-ok', box).onclick = function () { closeModal(); ok(); };
          });
        }
        L.bind = function () {
          var pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', L.click);
          pg.addEventListener('toggle', function (e) { var d = e.target; if (d && d.dataset && d.dataset.c) L.open[d.dataset.c] = d.open; }, true);
        };
        L.api = api;
        L.token = tok; /* used by the image-upload proxy */
        return L;
      })();
      /* ===== Step 11: the one write path for public site settings =====
         saveSetting('home', {...}) / saveSetting('contact', {...}) upserts site_settings row "pub.<name>".
         The Website Settings form calls it directly (no background push for home/contact any more).
         Uses the admin session through SMCL.api (REST upsert on the key column). Rejects on any HTTP error. */
      async function saveSetting(name, value) {
        await SMCL.api('POST', '/rest/v1/site_settings?on_conflict=key',
          { key: 'pub.' + name, value: value, updated_at: new Date().toISOString() },
          'resolution=merge-duplicates,return=minimal');
      }
      /* ===== Step 1-2: site content sync (Supabase) =====
         After admin login: loads settings, courses, books, teachers, marathons and the weekly routine
         from Supabase, and saves every later edit back. Inactive while SMC_CONFIG is empty.
         Safety: nothing is pushed until the first load succeeds; a table that is empty on the server
         keeps the local data and uploads it (first-run seed); courses are never hard-deleted. */
      var SMCC = (function () {
        var X = { ready: false, busy: false, again: false, timer: null }, snap = {}, base = {}, rs = {}, batches = [], hasExtra = false; /* hasExtra: server has the step9 columns */
        var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, HEX = /^#[0-9a-fA-F]{3,8}$/;
        function api(m, p, b, pref) { return SMCL.api(m, p, b, pref); }
        function str(v) { return v == null ? '' : String(v); }
        function num(v, d) { var n = Number(toEnNum(v)); return isFinite(n) ? n : (d || 0); }
        function enc(v) { return encodeURIComponent(v); }
        function cx() { return DB.content || (DB.content = {}); }
        var CKEYS = ['why', 'steps', 'home_faq', 'faq_general', 'about', 'privacy', 'terms', 'refund'];
        function contentRows() {
          var C = cx(), out = [];
          CKEYS.forEach(function (k) { if (C[k] != null) out.push({ key: 'pub.' + k, v: C[k] }); });
          out.push({ key: 'pub.chat_qa', v: (DB.chatQA || []).map(function (x) { return [str(x.q), str(x.a)]; }) });
          if (DB.chatMeta) { /* v17.2 */
            if (str(DB.chatMeta.welcome)) out.push({ key: 'pub.chat_welcome', v: str(DB.chatMeta.welcome) });
            if (str(DB.chatMeta.fallback)) out.push({ key: 'pub.chat_fallback', v: str(DB.chatMeta.fallback) });
          }
          return out;
        }
        function batchOf(chips) { var n = (chips || [])[0]; return batches.filter(function (b) { return b.name === n; })[0] || null; }

 /* --- one spec per table: how to turn admin rows into table rows and back --- */
        var T = {
          books: {
            pk: 'id', list: function () { return DB.books; },
            row: function (x, i) {
              if (!/^[a-z0-9-]+$/.test(str(x.id))) return null;
              return {
                id: x.id, title: str(x.t), subtitle: str(x.s), author: str(x.au), cat: str(x.cat), status: x.st === 'pub' || x.st === 'hidden' ? x.st : 'soon',
                price: num(x.p), old_price: num(x.o), pages: num(x.pg) || null, rating: num(x.rt), reviews: num(x.rv), tag: str(x.tag) || null,
                color_a: HEX.test(x.a) ? x.a : null, color_b: HEX.test(x.b) ? x.b : null, symbol: str(x.sym) || null, description: str(x.d),
                cover: str(x.cover) || null, /* B-01: the cover URL now reaches the books table */
                gallery: (x.gal || []).map(str).filter(Boolean).slice(0, 4), /* step43: extra pictures */
                features: x.f || [], stock: num(x.stock), waitlist: num(x.waitlist), sort: i + 1
              };
            },
            from: function (r) {
              return {
                id: r.id, t: r.title, s: str(r.subtitle), au: str(r.author), cat: str(r.cat), st: r.status, p: r.price, o: r.old_price, pg: r.pages || 0,
                rt: Number(r.rating), rv: r.reviews, tag: str(r.tag), a: r.color_a || '', b: r.color_b || '', sym: str(r.symbol), cover: str(r.cover), gal: (r.gallery || []).map(str).filter(Boolean), stock: r.stock, waitlist: r.waitlist, d: str(r.description), f: r.features || []
              };
            }
          },
          teachers: {
            pk: 'id', uuid: true, list: function () { return DB.teachers; },
            row: function (x, i) { return { id: x.id, name: str(x.name), role: str(x.role), bio: str(x.bio), avatar_url: str(x.avatar) || null, color: str(x.color) || null, sort: i + 1 }; },
            from: function (r, o) { return { id: r.id, init: str(r.name).charAt(0), name: r.name, role: str(r.role), bio: str(r.bio), avatar: str(r.avatar_url), color: str(r.color), courses: (o && o.courses) || '' }; }
          },
          marathons: {
            pk: 'id', uuid: true, list: function () { return DB.marathons; },
            row: function (x, i) { return { id: x.id, title: str(x.title), descr: str(x.desc), when_label: str(x.date), teacher: str(x.teacher), sort: i + 1, active: true }; },
            from: function (r) { return { id: r.id, title: r.title, desc: str(r.descr), date: str(r.when_label), teacher: str(r.teacher) }; }
          },
          courses: {
            pk: 'id', noDelete: true, list: function () { return COURSES; },
            row: function (x, i) {
              var b = batchOf(x.chips), bs = base[x.id] || {};
              var r = {
                id: x.id, batch_id: b ? b.id : null, title: str(x.title), short_title: str(x.sh), cat: str(x.cat), cat_key: str(x.catKey), banner_h1: str(x.h1), banner_h2: str(x.h2),
                chips: (x.chips || []).slice(b ? 1 : 0), price: num(x.price), old_price: num(x.old), duration: str(x.duration), buy_url: str(x.buyUrl), theme: str(x.theme), thumbnail: str(x.thumbnail) || null,
                includes: x.inc || [], who: x.who || [], bundles: (x.bundles || []).map(function (q) { return { code: q.code, name: q.name, grad: q.grad }; }),
                status: x.status === 'published' ? 'published' : 'draft', sort: i + 1
              };
              if (hasExtra) { r.lectures_count = Math.max(0, Math.round(num(x.lectures))); r.teacher_text = str(x.teacher); }
              if (x.en !== bs.en) r.enrolled_offset = Math.max(0, num(x.en));
              if (x.rate !== bs.rate) r.rating_seed = Math.min(5, Math.max(0, num(x.rate))) || null;
              if (x.reviews !== bs.reviews) r.reviews_seed = Math.max(0, Math.round(num(x.reviews)));
              return r;
            },
            from: function (r, o) {
              o = o || {}; if ('lectures_count' in r) hasExtra = true; var oldB = {}; (o.bundles || []).forEach(function (q) { oldB[q.code] = q; });
              base[r.id] = { en: r.enrolled_offset, rate: r.rating_seed == null ? 0 : Number(r.rating_seed), reviews: r.reviews_seed };
              var subs = (r.subjects || []).slice().sort(function (a, b) { return a.sort - b.sort; });
              return {
                id: r.id, cat: str(r.cat), catKey: str(r.cat_key), sh: str(r.short_title || r.title), title: r.title, h1: str(r.banner_h1), h2: str(r.banner_h2),
                ua: str(r.updated_at || (o && o.ua) || ''), /* remember the version this editor loaded */
                chips: (r.batch ? [r.batch.name] : []).concat(r.chips || []), old: r.old_price, price: r.price, en: r.enrolled_offset, rate: base[r.id].rate, reviews: r.reviews_seed,
                lectures: r.lectures_count != null ? r.lectures_count : (o.lectures || 0), duration: str(r.duration),
                teacher: (r.course_teachers || []).map(function (c) { return c.teachers && c.teachers.name; }).filter(Boolean).join(', ') || str(r.teacher_text) || o.teacher || '',
                buyUrl: str(r.buy_url), theme: str(r.theme), thumbnail: str(r.thumbnail), bg: o.bg || '', status: r.status, inc: r.includes || [], who: r.who || [],
                bundles: (r.bundles || []).map(function (q) { return { code: q.code, name: q.name, grad: q.grad, lectures: (oldB[q.code] || {}).lectures || 0 }; }),
                modules: subs.map(function (s) { return { title: s.title, sub: str(s.subtitle), topics: (s.chapters || []).slice().sort(function (a, b) { return a.sort - b.sort; }).map(function (c) { return c.title; }) }; })
              };
            }
          },
          testimonials: {
            pk: 'id', uuid: true, list: function () { return cx().testimonials || []; },
            row: function (x, i) { return { id: x.id, name: str(x.name), badge: str(x.badge), quote: str(x.quote), sort: i + 1, active: true }; },
            from: function (r) { return { id: r.id, name: r.name, badge: str(r.badge), quote: r.quote }; }
          },
          batches: {
            pk: 'id', uuid: true, list: function () { return cx().batches || []; },
            row: function (x, i) { return { id: x.id, name: str(x.name), sort: i + 1, active: x.active !== false }; },
            from: function (r) { return { id: r.id, name: r.name, active: r.active !== false }; }
          },
          /* Step 11: pub.home and pub.contact are no longer part of the background push; the settings form saves them with saveSetting().
             Only the content editors' rows (pub.why, pub.steps, pub.home_faq, ...) still go through here. */
          site_settings: {
            pk: 'key', noDelete: true,
            list: function () { return contentRows(); },
            row: function (x) { return { key: x.key, value: x.v }; }
          }
        };
        function rowsOf(name) {
          var t = T[name], out = {};
          t.list().forEach(function (x, i) { var r = t.row(x, i); if (r) out[r[t.pk]] = { row: r, src: x }; });
          return out;
        }
        function fresh() { var o = {}; Object.keys(T).forEach(function (n) { var m = rowsOf(n), s = {}; Object.keys(m).forEach(function (k) { s[k] = JSON.stringify(m[k].row); }); o[n] = s; }); return o; }

        function mapCourses(rows) {
          var old = {}; COURSES.forEach(function (o) { old[o.id] = o; });
          return (rows || []).map(function (x) { return T.courses.from(x, old[x.id]); });
        }
 /* load from the server */
        X.pull = function () {
          X.ready = false; X.err = false; clearTimeout(X.timer);
          return Promise.all([
            api('GET', '/rest/v1/site_settings?select=key,value&key=like.pub.*'),
            api('GET', '/rest/v1/batches?select=*&order=sort'),
            api('GET', '/rest/v1/teachers?select=*&order=sort'),
            api('GET', '/rest/v1/marathons?select=*&order=sort'),
            api('GET', '/rest/v1/books?select=*&order=sort'),
            api('GET', '/rest/v1/routine_items?select=*&course_id=is.null&order=day_idx,sort'),
            api('GET', '/rest/v1/courses?select=*,batch:batches(name),course_teachers(teachers(name)),subjects(title,subtitle,sort,chapters(title,sort))&order=sort'),
            api('GET', '/rest/v1/testimonials?select=*&order=sort')
          ]).then(function (r) {
            var empty = {}, S = DB.site = DB.site || {}; rs = {};
            (r[0] || []).forEach(function (x) { rs[x.key.slice(4)] = x.value; });
            batches = (r[1] || []).map(function (b) { return { id: b.id, name: b.name }; }); var C0 = cx();
            CKEYS.forEach(function (k) { if (rs[k] != null) C0[k] = rs[k]; });
            if (Array.isArray(rs.chat_qa) && rs.chat_qa.length) DB.chatQA = rs.chat_qa.map(function (p) { return { q: str(p[0]), a: str(p[1]) }; });
            if (rs.chat_welcome != null || rs.chat_fallback != null) DB.chatMeta = { welcome: str(rs.chat_welcome == null ? '' : rs.chat_welcome), fallback: str(rs.chat_fallback == null ? '' : rs.chat_fallback) }; /* v17.2 */
            if ((r[7] || []).length) C0.testimonials = r[7].map(T.testimonials.from); else empty.testimonials = true;
            if ((r[1] || []).length) C0.batches = r[1].map(T.batches.from); else empty.batches = true;
            var H = rs.home, C = rs.contact;
            if (H) {
              S.eyebrow = str(H.eyebrow); S.heroTitle = str(H.heroTitle); S.heroSub = str(H.heroSub); S.ctaPrimary = str(H.ctaPrimary); S.ctaSecondary = str(H.ctaSecondary);
              var st = H.stats || []; if (st[0]) S.statRating = str(st[0].v); if (st[1]) S.statEnrolled = str(st[1].v); if (st[2]) S.statDuration = str(st[2].v);
            }
            else { empty.site_settings = true; S.statRating = ''; S.statEnrolled = ''; S.statDuration = ''; }
            if (C) {
              S.phone = str(C.phone); S.whatsapp = str(C.whatsapp); S.email = str(C.email); S.address = str(C.address); S.fb = str(C.facebook); S.yt = str(C.youtube); S.ig = str(C.instagram); S.tt = str(C.tiktok); S.appStore = str(C.appStore); S.playStore = str(C.playStore); S.telegram = str(C.telegram); S.footerText = str(C.footerText); S.copyright = str(C.copyright);
              S.shipInside = Number(C.shipInside) || 60; S.shipOutside = Number(C.shipOutside) || 120;
            } /* PF-A1: delivery charges now live on the server too */
            else { S.phone = ''; S.whatsapp = ''; } /* nothing saved on the server yet: show nothing */
            function swap(name, rows, key) {
              if (!rows || !rows.length) { empty[name] = true; return; }
              var old = {}; DB[key].forEach(function (o) { old[o.id] = o; });
              DB[key] = rows.map(function (x) { return T[name].from(x, old[x.id]); });
            }
            swap('teachers', r[2], 'teachers'); swap('marathons', r[3], 'marathons'); swap('books', r[4], 'books'); COURSES = mapCourses(r[6]);
            if (r[5] && r[5].length) {
              var D = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'];
              DB.routine = r[5].map(function (x) { return { dayIdx: x.day_idx, day: D[x.day_idx] || '', time: str(x.time_label), subject: str(x.subject), type: str(x.kind), teacher: str(x.teacher), link: str(x.live_url) }; });
              X.rt = JSON.stringify(routineRows());
            } else X.rt = '';
            snap = fresh(); /* an empty server table stays empty: nothing is uploaded until the admin adds or edits something */
            persistLocal();
            X.ready = true; renderSidebar(); renderMain();
            return X.push();
          }).catch(function (e) { X.ready = false; X.err = true; renderMain(); toast('সার্ভার থেকে ওয়েবসাইটের তথ্য লোড করা যায়নি — পেজ রিফ্রেশ করে আবার লগইন করুন', 'error'); });
        };

 /* website content editors (About, Why, Steps, FAQ, testimonials, batches) */
        var ICONS = [['mi-board', 'বোর্ড'], ['mi-laptop', 'ল্যাপটপ'], ['mi-pen', 'কলম'], ['mi-book', 'বই'], ['mi-cap', 'ক্যাপ'], ['mi-calc', 'ক্যালকুলেটর'], ['mi-star', 'তারা'], ['mi-info', 'তথ্য'], ['mi-call', 'ফোন'], ['mi-cal', 'ক্যালেন্ডার'], ['fi', 'ফাইল'], ['us', 'সাপোর্ট']];
        var DEF = {
          why: { t: '“কেন আমরা” কার্ড', d: 'হোমপেজের সুবিধা-তালিকা', f: [['icon', 'আইকন', 'select'], ['title', 'শিরোনাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { icon: 'mi-board', title: '', text: '' }, get: function () { return cx().why || []; }, set: function (a) { cx().why = a; } },
          steps: { t: 'ভর্তির ধাপ', d: 'হোমপেজের “কীভাবে শুরু করবে”', f: [['title', 'ধাপের নাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { title: '', text: '' }, get: function () { return cx().steps || []; }, set: function (a) { cx().steps = a; } },
          home_faq: { t: 'হোমপেজ FAQ', d: 'হোমপেজের প্রশ্ন-উত্তর', pair: 1, f: [['q', 'প্রশ্ন', 'input'], ['a', 'উত্তর', 'textarea']], blank: { q: '', a: '' }, get: function () { return cx().home_faq || []; }, set: function (a) { cx().home_faq = a; } },
          faq_general: { t: 'সাধারণ FAQ', d: 'কোর্স পেজের সাধারণ প্রশ্ন-উত্তর', pair: 1, f: [['q', 'প্রশ্ন', 'input'], ['a', 'উত্তর', 'textarea']], blank: { q: '', a: '' }, get: function () { return cx().faq_general || []; }, set: function (a) { cx().faq_general = a; } },
          offers: { t: 'অ্যাবাউট: আমরা যা দিই', d: 'অ্যাবাউট পেজের সেবা-তালিকা', f: [['icon', 'আইকন', 'select'], ['title', 'শিরোনাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { icon: 'mi-board', title: '', text: '' }, get: function () { return (cx().about || {}).offers || []; }, set: function (a) { var C = cx(); C.about = C.about || {}; C.about.offers = a; } },
          how: { t: 'অ্যাবাউট: কীভাবে কাজ করে', d: 'অ্যাবাউট পেজের ধাপ', f: [['title', 'ধাপের নাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { title: '', text: '' }, get: function () { return (cx().about || {}).how || []; }, set: function (a) { var C = cx(); C.about = C.about || {}; C.about.how = a; } },
          testimonials: { t: 'শিক্ষার্থীর মতামত', d: 'অ্যাবাউট পেজের রিভিউ', f: [['name', 'নাম', 'input'], ['badge', 'ক্লাস / ব্যাচ', 'input'], ['quote', 'মতামত', 'textarea']], blank: { name: '', badge: '', quote: '' }, req: 'name', get: function () { return cx().testimonials || []; }, set: function (a) { cx().testimonials = a; } },
 /* v17.2: the legal pages are editable content now (footer links open them on the site) */
          privacy: { t: 'প্রাইভেসি পলিসি', d: 'ফুটারের “Privacy Policy” পেজের লেখা — প্যারাগ্রাফ আলাদা করতে নতুন লাইনে লিখুন', f: [['body', 'পলিসির লেখা', 'textarea']], blank: { body: '' }, req: 'body', get: function () { var v = cx().privacy; return (v == null || str(v) === '') ? [] : [{ body: str(v) }]; }, set: function (a) { cx().privacy = str((a && a[0] && a[0].body) || '').trim(); } },
          terms: { t: 'শর্তাবলি (Terms & Conditions)', d: 'ফুটারের “Terms & Conditions” পেজের লেখা', f: [['body', 'শর্তাবলির লেখা', 'textarea']], blank: { body: '' }, req: 'body', get: function () { var v = cx().terms; return (v == null || str(v) === '') ? [] : [{ body: str(v) }]; }, set: function (a) { cx().terms = str((a && a[0] && a[0].body) || '').trim(); } },
          refund: { t: 'রিফান্ড পলিসি', d: 'ফুটারের “Refund Policy” পেজের লেখা', f: [['body', 'রিফান্ড পলিসির লেখা', 'textarea']], blank: { body: '' }, req: 'body', get: function () { var v = cx().refund; return (v == null || str(v) === '') ? [] : [{ body: str(v) }]; }, set: function (a) { cx().refund = str((a && a[0] && a[0].body) || '').trim(); } },
          batches: { t: 'ব্যাচ তালিকা', d: 'কোর্সের ক্লাস / ব্যাচ — এখানে যোগ, বাদ বা নাম বদল করুন; সাইটের সব ড্রপডাউন এখান থেকেই আসে', f: [['name', 'ব্যাচের নাম', 'input'], ['active', 'চালু', 'check']], blank: { name: '', active: true }, req: 'name', uniq: 'name', note: 'মুছে দিলে ওই ব্যাচের কোর্সগুলো ব্যাচবিহীন হয়ে যাবে।', get: function () { return cx().batches || []; }, set: function (a) { cx().batches = a; } }
        };
        function deep(o) { return JSON.parse(JSON.stringify(o)); }
        function toItems(def) { return def.get().map(function (x) { return def.pair ? { q: str(x[0]), a: str(x[1]) } : deep(x); }); }
        function fieldHtml(f, v, i) {
          var n = 'f' + i + '_' + f[0];
          if (f[2] === 'select') {
            var o = ICONS.slice(); if (v && !o.some(function (x) { return x[0] === v; })) o.push([v, v]);
            return '<label class="fld"><span>' + f[1] + '</span><select name="' + n + '">' + o.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === v ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
          }
          if (f[2] === 'check') return '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="' + n + '"' + (v ? ' checked' : '') + ' style="width:auto"><span style="margin:0">' + f[1] + '</span></label>';
          if (f[2] === 'textarea') return '<label class="fld"><span>' + f[1] + '</span><textarea name="' + n + '" rows="3">' + esc(v) + '</textarea></label>';
          return '<label class="fld"><span>' + f[1] + '</span><input name="' + n + '" value="' + esc(v) + '"></label>';
        }
        X.editList = function (key) {
          var def = DEF[key], arr = toItems(def);
          function read(box) {
            arr.forEach(function (it, i) { def.f.forEach(function (f) { var el = box.querySelector('[name="f' + i + '_' + f[0] + '"]'); if (el) it[f[0]] = f[2] === 'check' ? el.checked : el.value; }); });
          }
          function draw(box) {
            box.innerHTML = '<p style="margin:0 0 12px;color:var(--mu);font-size:14px">' + esc(def.d) + (def.note ? ' ' + esc(def.note) : '') + '</p><div style="display:grid;gap:12px">'
              + (arr.map(function (it, i) {
                return '<div style="padding:14px;border:1px solid var(--ln);border-radius:18px;display:grid;gap:8px"><div style="display:flex;justify-content:space-between;align-items:center"><b>#' + bn(i + 1) + '</b><span style="display:flex;gap:6px">'
                  + '<button type="button" class="abtn sm" data-m="up" data-i="' + i + '"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="abtn sm" data-m="dn" data-i="' + i + '"' + (i < arr.length - 1 ? '' : ' disabled') + '>↓</button>'
                  + '<button type="button" class="abtn sm del" data-m="rm" data-i="' + i + '"><svg><use href="#i-trash"/></svg></button></span></div>'
                  + def.f.map(function (f) { return fieldHtml(f, it[f[0]], i); }).join('') + '</div>';
              }).join('') || '<p>কিছু নেই — নিচের বাটনে যোগ করুন।</p>')
              + '</div><div style="display:flex;gap:10px;margin-top:14px"><button type="button" class="abtn" style="flex:1" data-m="add"><svg><use href="#i-plus"/></svg> নতুন যোগ</button>'
              + '<button type="button" class="rb f" style="flex:1" data-m="save"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button></div>';
          }
          openModal(def.t, '<div id="cx-box"></div>', function () {
            var box = document.getElementById('cx-box'); draw(box);
            box.onclick = function (e) {
              var b = e.target.closest('[data-m]'); if (!b) return; var m = b.dataset.m, i = Number(b.dataset.i);
              read(box);
              if (m === 'add') { arr.push(deep(def.blank)); draw(box); }
              else if (m === 'rm') { arr.splice(i, 1); draw(box); }
              else if (m === 'up' && i > 0) { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); draw(box); }
              else if (m === 'dn' && i < arr.length - 1) { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); draw(box); }
              else if (m === 'save') {
                var req = def.req || def.f[0][0];
                var out = arr.filter(function (it) { return str(it[req]).trim(); }).map(function (it) { var o = {}; Object.keys(it).forEach(function (k) { o[k] = typeof it[k] === 'string' ? it[k].trim() : it[k]; }); return o; });
                if (def.uniq) { var seen = {}; for (var q = 0; q < out.length; q++) { var u = out[q][def.uniq].toLowerCase(); if (seen[u]) return toast('“' + out[q][def.uniq] + '” আগেই আছে'); seen[u] = 1; } }
                def.set(def.pair ? out.map(function (o) { return [o.q, o.a]; }) : out);
                saveDB(); closeModal(); renderMain(); savedToast('সেভ হয়েছে');
              }
            };
          });
        };
        X.editAbout = function () {
          var A = cx().about || {}, mi = A.mission || {}, vi = A.vision || {}, qu = A.quote || {};
          function t(n, l, v) { return '<label class="fld"><span>' + l + '</span><input name="' + n + '" value="' + esc(v) + '"></label>'; }
          function a(n, l, v, r) { return '<label class="fld"><span>' + l + '</span><textarea name="' + n + '" rows="' + (r || 3) + '">' + esc(v) + '</textarea></label>'; }
          openModal('অ্যাবাউট পেজ', '<form id="f-ab">' + t('ht', 'হিরো শিরোনাম', A.heroTitle) + a('hs', 'হিরো সাব-টেক্সট', A.heroSub)
            + a('st', 'আমাদের গল্প (প্রতি অনুচ্ছেদের মাঝে একটি ফাঁকা লাইন)', (A.story || []).join('\n\n'), 8)
            + a('qt', 'উদ্ধৃতি', qu.text, 2) + t('qc', 'উদ্ধৃতির নাম', qu.cite)
            + t('mt', 'মিশনের শিরোনাম', mi.title) + a('mx', 'মিশনের বর্ণনা', mi.text, 2) + t('vt', 'ভিশনের শিরোনাম', vi.title) + a('vx', 'ভিশনের বর্ণনা', vi.text, 2)
            + '<p style="color:var(--mu);font-size:13px">“আমরা যা দিই” ও “কীভাবে কাজ করে” আলাদা কার্ডে এডিট হবে।</p>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button></form>', function (box) {
              $('#f-ab', box).onsubmit = function (e) {
                e.preventDefault(); var f = e.target, C = cx(), o = C.about || {};
                o.heroTitle = f.ht.value.trim(); o.heroSub = f.hs.value.trim();
                o.story = f.st.value.split(/\n\s*\n/).map(function (s) { return s.trim(); }).filter(Boolean);
                o.quote = { text: f.qt.value.trim(), cite: f.qc.value.trim() };
                o.mission = { title: f.mt.value.trim(), text: f.mx.value.trim() }; o.vision = { title: f.vt.value.trim(), text: f.vx.value.trim() };
                C.about = o; saveDB(); closeModal(); renderMain(); savedToast('অ্যাবাউট পেজ সেভ হয়েছে');
              };
            });
        };
        X.render = function () {
          var hd = '<div class="pg-hd"><div><h2>ওয়েবসাইট কনটেন্ট</h2><p>হোম ও অ্যাবাউট পেজের লেখা, FAQ, শিক্ষার্থীর মতামত ও ব্যাচ তালিকা এখান থেকে বদলান। সেভ করলে পাবলিক সাইটে চলে যায়।</p></div></div>';
          if (!SMCL.on) return hd + '<section class="g-card"><p>এই পেজ চালাতে SMC_CONFIG বসিয়ে অ্যাডমিন Google অ্যাকাউন্টে লগইন করুন।</p></section>';
          if (!X.ready) return hd + '<section class="g-card"><p>' + (X.err ? 'তথ্য লোড করা যায়নি।</p><button type="button" class="abtn sm" data-cx="reload">আবার চেষ্টা করুন</button>' : 'লোড হচ্ছে…</p>') + '</section>';
          var A = cx().about || {};
          function card(k, n, label) { var d = DEF[k]; return '<div class="g-card hov" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><b style="font-size:16px">' + esc(d.t) + '</b><small style="display:block;color:var(--mu)">' + esc(d.d) + ' · ' + bn(n) + ' টি</small></div><button type="button" class="abtn sm" data-cx="' + k + '"><svg><use href="#i-edit"/></svg>এডিট</button></div>'; }
          return hd + '<div style="display:grid;gap:12px">'
            + '<div class="g-card hov" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><b style="font-size:16px">অ্যাবাউট পেজ</b><small style="display:block;color:var(--mu)">' + esc(A.heroTitle || 'এখনো কিছু নেই') + '</small></div><button type="button" class="abtn sm" data-cx="about"><svg><use href="#i-edit"/></svg>এডিট</button></div>'
            + ['offers', 'how', 'why', 'steps', 'home_faq', 'faq_general', 'testimonials', 'batches', 'privacy', 'terms', 'refund'].map(function (k) { return card(k, DEF[k].get().length); }).join('')
            + '<div class="g-card"><small style="color:var(--mu)">চ্যাটবটের প্রশ্ন-উত্তর “কুপন ও নোটিশ” পেজ থেকে এডিট হয় এবং এখন সার্ভারে সেভ হয়।</small></div></div>';
        };
        X.bind = function () {
          var pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-cx]'); if (!b || curMod !== 'content') return;
            if (b.dataset.cx === 'reload') { X.pull(); return; }
            if (b.dataset.cx === 'about') X.editAbout(); else X.editList(b.dataset.cx);
          });
        };

        X.reset = function () {
          X.ready = false; clearTimeout(X.timer); snap = {}; base = {}; rs = {}; COURSES = []; Object.assign(DB, blankServerState());
        };

 /* save to the server (debounced) */
        function routineRows() { return DB.routine.map(function (x, i) { return { course_id: null, day_idx: num(x.dayIdx), time_label: str(x.time), subject: str(x.subject), kind: str(x.type), teacher: str(x.teacher), live_url: str(x.link) || null, sort: i + 1 }; }); }
        function pushTable(name) {
          var t = T[name], cur = rowsOf(name), s = snap[name] || (snap[name] = {}), jobs = [], failed = false;
          Object.keys(cur).forEach(function (k) {
            var j = JSON.stringify(cur[k].row); if (s[k] === j) return;
            jobs.push(function () {
              var r = cur[k].row, src = cur[k].src, p;
              if (t.uuid && !UUID.test(str(r.id))) {
                var ins = Object.assign({}, r); delete ins.id;
                p = api('POST', '/rest/v1/' + name, ins, 'return=representation').then(function (d) { var nid = d && d[0] && d[0].id; if (nid) { src.id = nid; r.id = nid; delete s[k]; k = nid; } });
              } else p = api('POST', '/rest/v1/' + name + '?on_conflict=' + t.pk, r, 'resolution=merge-duplicates,return=minimal');
              return p.then(function () {
                if (name === 'courses') { var b = base[r.id] = base[r.id] || {}; if ('enrolled_offset' in r) b.en = src.en; if ('rating_seed' in r) b.rate = src.rate; if ('reviews_seed' in r) b.reviews = src.reviews; }
                var again = t.row(src, (r.sort || 1) - 1); s[k] = JSON.stringify(again || r);
              });
            });
          });
          Object.keys(s).forEach(function (k) {
            if (cur[k]) return;
            jobs.push(function () {
              if (name === 'courses') { return api('PATCH', '/rest/v1/courses?id=eq.' + enc(k), { status: 'draft' }, 'return=minimal').then(function () { delete s[k]; toast('কোর্স মুছে ফেলা যায় না (ভর্তি ও লেকচার নিরাপদ রাখতে) — ড্রাফটে রাখা হয়েছে', 'warn'); }); }
              if (t.noDelete) return Promise.resolve();
              return api('DELETE', '/rest/v1/' + name + '?' + t.pk + '=eq.' + enc(k), null, 'return=minimal').then(function () { delete s[k]; });
            });
          });
          return jobs.reduce(function (p, j) { return p.then(j); }, Promise.resolve()).then(function () {
            if (name === 'batches') batches = (cx().batches || []).filter(function (b) { return UUID.test(str(b.id)); }).map(function (b) { return { id: b.id, name: b.name }; });
          });
        }
        function pushRoutine() {
          var rows = routineRows(), j = JSON.stringify(rows);
          if (j === X.rt) return Promise.resolve();
          return api('DELETE', '/rest/v1/routine_items?course_id=is.null', null, 'return=minimal').then(function () {
            return rows.length ? api('POST', '/rest/v1/routine_items', rows, 'return=minimal') : null;
          }).then(function () { X.rt = j; });
        }
        function doPush() {
          var order = ['site_settings', 'batches', 'teachers', 'books', 'marathons', 'testimonials']; /* courses are saved explicitly via saveCourse */
          return order.reduce(function (p, n) { return p.then(function () { return pushTable(n); }); }, Promise.resolve())
            .then(pushRoutine)
            .then(function () { X.lastErr = null; return true; }, function (e) { X.lastErr = e; return false; });
        }
 /* Writes are serialised; resolves true/false only after the server has answered. quiet = caller shows its own toast. */
        X.push = function (quiet) {
          if (!X.ready) return Promise.resolve(true);
          var p = (X.chain || Promise.resolve()).then(doPush); X.chain = p;
          return p.then(function (ok) { if (!ok && quiet !== true) toast(errMsg(X.lastErr), 'error'); return ok; });
        };
 /* Save now, then toast: success message only after the server accepted it, otherwise the real error. */
        X.flush = function (msg, kind) {
          if (!X.ready) { toast('সার্ভারে সেভ হয়নি — অ্যাডমিন লগইন নেই', 'error'); return Promise.resolve(false); }
          clearTimeout(X.timer);
          return X.push(true).then(function (ok) { if (ok) toast(msg, kind); else toast(errMsg(X.lastErr), 'error'); return ok; });
        };
        X.queue = function () { if (!X.ready) return; clearTimeout(X.timer); X.timer = setTimeout(X.push, 900); };
 /* server copy of pub.<name> (as last loaded or saved); the settings form merges its fields into it so other keys survive */
        X.base = function (name) { return rs[name] && typeof rs[name] === 'object' ? rs[name] : {}; };
        X.setBase = function (name, v) { rs[name] = v; };

 /* courses: straight to the server, no local copy (Steps 2-3) */
        function cfail(e) { toast(errMsg(e), 'error'); }
        X.loadCourses = function () {
          return api('GET', '/rest/v1/courses?select=*,batch:batches(name),course_teachers(teachers(name)),subjects(title,subtitle,sort,chapters(title,sort))&order=sort').then(function (r) {
            COURSES = mapCourses(r); renderSidebar(); renderMain(); return COURSES;
          });
        };
        X.saveCourse = function (o) {
          var i = COURSES.findIndex(function (x) { return x.id === o.id; });
          if (!X.ready) { toast('কোর্স সেভ করতে আগে অ্যাডমিন লগইন করুন', 'error'); return Promise.reject(new Error('not ready')); }
          var row = T.courses.row(o, i > -1 ? i : 0); if (i < 0) row.sort = 0;
          var doSave = function () {
            return api('POST', '/rest/v1/courses?on_conflict=id', row, 'resolution=merge-duplicates,return=minimal')
              .then(function () { return X.loadCourses(); })
              .then(function () { return o; })
              .catch(function (e) { cfail(e); throw e; });
          };
          if (i < 0) return doSave();
          /* DB-03: last-writer-wins guard — if another admin saved this course after this editor
             loaded it, ask before silently overwriting their changes. */
          return api('GET', '/rest/v1/courses?id=eq.' + enc(o.id) + '&select=id,updated_at')
            .catch(function () { return null; }) /* check is best-effort: never block saving on it */
            .then(function (r) {
              var fresh = (r || [])[0], mine = COURSES[i] && COURSES[i].ua;
              if (fresh && fresh.updated_at && mine && str(fresh.updated_at) !== str(mine)) {
                return new Promise(function (res) {
                  smcConfirm('এই কোর্সটি আপনার এডিটর খোলার পরে অন্য অ্যাডমিন সেভ করেছেন। আপনার কপি দিয়ে ওভাররাইট করবেন?',
                    function () { res(true); },
                    { yes: 'ওভাররাইট করুন', no: 'আমার কপি বাতিল', onNo: function () { res(false); } });
                }).then(function (go2) {
                  if (!go2) { X.loadCourses(); return Promise.reject(new Error('আপনার সংস্করণ বাতিল — তালিকা রিফ্রেশ করা হয়েছে')); }
                  return doSave();
                });
              }
              return doSave();
            }).catch(function (e) { if (e && /বাতিল/.test(e.message || '')) { toast(e.message, 'info'); throw e; } throw e; });
        };
 /* Delete a course: deletes the course row from the database (cascades cleanly to course_teachers, subjects, chapters, lectures, announcements, routine, reviews via foreign keys). */
        X.deleteCourse = function (id) {
          if (!X.ready) { toast('কোর্স মুছতে আগে অ্যাডমিন লগইন করুন', 'error'); return Promise.reject(new Error('not ready')); }
          return api('DELETE', '/rest/v1/courses?id=eq.' + enc(id), null, 'return=minimal')
            .then(function () {
              COURSES = COURSES.filter(function (x) { return x.id !== id; });
              renderSidebar();
              return X.loadCourses();
            })
            .catch(function (e) { cfail(e); throw e; });
        };
        X.guard = function () {
          if (X.ready) return '';
          return '<section class="g-card"><p>' + (X.err ? 'কোর্স লোড করা যায়নি।</p><button type="button" class="abtn sm" data-act="reload-courses">আবার চেষ্টা করুন</button>' : 'কোর্স দেখতে অ্যাডমিন লগইন প্রয়োজন।</p>') + '</section>';
        };
        return X;
      })();
      function saveCourse(o) { return SMCC.saveCourse(o); }
      function deleteCourse(id) { return SMCC.deleteCourse(id); }

      /* ===== Step 11: orders straight from Supabase (table: orders), polled every 5 s; approve/status via RPC =====
         Real site only. A success toast is shown only after the server answered ok. */
      var SMCO = (function () {
        var O = { ready: false, err: false, busy: false, timer: null, sig: null, csig: null, n: 0, counts: null, q: '', off: 0, hasMore: false }; /* q/off = server search + paging */
        function str(v) { return v == null ? '' : String(v); }
        function from(r) {
          var t = new Date(r.created_at);
          return {
            id: r.id, type: r.type, item: str(r.item), student: str(r.student_name), phone: str(r.phone), dist: str(r.address), method: str(r.method),
            amount: Number(r.amount) || 0, date: t.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }), ts: t.getTime(), status: r.status, payment_status: r.payment_status || 'unpaid'
          };
        }
        O.load = function () {
          if (!SMCL.on || O.busy) return Promise.resolve();
          O.busy = true;
          /* ADM-02: server-side search + offset paging — no more silently invisible orders past row 500.
             O.q (search text) and O.off (0/500/1000...) are set from the orders toolbar. */
          var srch = String(O.q || '').trim().replace(/[(),"\\]/g, ' ').trim(), url2 = '/rest/v1/orders?select=*&order=created_at.desc&limit=500&offset=' + (O.off || 0);
          if (srch) url2 += '&or=(' + ['id', 'student_name', 'phone', 'item'].map(function (c) { return c + '.ilike.' + encodeURIComponent('*' + srch + '*'); }).join(',') + ')';
          return Promise.all([
            SMCL.api('GET', url2),
            SMCL.api('POST', '/rest/v1/rpc/admin_dashboard_counts', {}).then(function (c) { return c && c.ok ? c : null; }).catch(function () { return null; }) /* null until step11 SQL is run */
          ]).then(function (r) {
            var list = (r[0] || []).map(from), sig = list.map(function (o) { return o.id + ':' + o.status; }).join('|'), cs = JSON.stringify(r[1]);
            var first = O.sig === null, changed = sig !== O.sig || cs !== O.csig, prev = O.n;
            O.sig = sig; O.csig = cs; O.n = list.length; O.hasMore = list.length >= 500; O.counts = r[1]; O.ready = true; O.err = false; DB.orders = list;
            if (changed) {
              if (!first && list.length > prev) toast('নতুন অর্ডার এসেছে', 'info');
              updateMobileBadge(); renderSidebar();
              if (typeof SMCV !== 'undefined' && SMCV && !first) SMCV.load(); /* orders changed: refresh the overview chart / bars */
              if (curMod === 'orders' || curMod === 'overview') renderMain();
            }
          }).catch(function () { if (!O.ready) { O.err = true; if (curMod === 'payments' || curMod === 'orders') renderMain(); } }) /* polling failures stay silent; the next tick retries */
            .then(function () { O.busy = false; });
        };
        O.start = function () {
          if (!SMCL.on) return;
          clearInterval(O.timer); O.ready = false; O.err = false; O.sig = null; O.csig = null; O.n = 0; O.counts = null; O.busy = false;
          O.load(); O.timer = setInterval(function () { if (!document.hidden) loadOrders(); }, 30000); /* was 5s - 30s keeps the DB cool, new orders still arrive */
        };
        O.reset = function () { clearInterval(O.timer); O.timer = null; O.ready = false; O.err = false; O.sig = null; O.csig = null; O.n = 0; O.counts = null; O.busy = false; };
        return O;
      })();
      /* ===== Payment gateway (sql/step21_payment_gateway.sql) =====
         SMCGW: the "পেমেন্ট গেটওয়ে নম্বর" settings (gw_settings row, id = true) — the numbers,
         enabled methods and test mode that the site's #pay page serves via
         gw_public_config(). SMCGP: the TrxIDs customers submitted on the #pay page (gw_payments).
         v16.5: Binance is retired — the gateway offers bKash / Nagad / Rocket only (Card never had a
         processor; the server accepts nothing else for course orders, and book orders are
         COD + manual bKash/Nagad/Rocket). */
      var SMCGW = (function () {
        var G = { ready: false, err: '', busy: false, data: null };
        G.def = function () {
          return {
            id: true,
            numbers: { bkash: '', nagad: '', rocket: '' },
            enabled: { bKash: true, Nagad: true, Rocket: true },
            fx: 123, lang: 'bn', shop: 'Shafik Math Care', origins: []
          };
        };
        G.load = function () {
          if (!SMCL.on || G.busy) return Promise.resolve();
          G.busy = true;
          return SMCL.api('GET', '/rest/v1/gw_settings?select=*&id=eq.true').then(function (r) {
            var row = (r || [])[0];
            if (row) { G.data = Object.assign(G.def(), row); G.err = ''; }
            else { G.data = G.def(); G.err = 'gw_settings পাওয়া যায়নি — sql/step21_payment_gateway.sql চালালে এখান থেকে নম্বর সেভ হবে'; }
            G.ready = true;
          }).catch(function (e) {
            G.data = G.def(); G.ready = true;
            G.err = errMsg(e) + (e && (e.status === 404 || e.code === '42P01') ? ' (sql/step21_payment_gateway.sql চালানো হয়েছে কি?)' : '');
          }).then(function () { G.busy = false; if (curMod === 'settings') renderMain(); });
        };
        G.save = function (row) {
          return SMCL.api('POST', '/rest/v1/gw_settings?on_conflict=id', row, 'resolution=merge-duplicates,return=minimal');
        };
        G.start = function () { if (!SMCL.on) return; G.load(); };
        return G;
      })();
      var SMCGP = (function () {
        var P = { ready: false, err: '', busy: false, list: [], st: '', q: '' };
        P.pendingCount = function () { return (P.list || []).filter(function (x) { return x.status === 'pending'; }).length; }; /* st = status filter ('' = all, pending first) */
        function rpc(fn, body) { return SMCL.api('POST', '/rest/v1/rpc/' + fn, body); }
        function ordOf(p) { return p.order_id || (p.gw_intents || {}).order_id || ''; }
        function kindOf(p) { return p.kind || (p.gw_intents || {}).kind || 'course'; }
        P.load = function () {
          if (!SMCL.on || P.busy) return Promise.resolve();
          P.busy = true;
          /* ADM-02: the purpose-built gw_admin_payments RPC (step25) — up to 500 rows, status filter,
             pending first, and verified_at + verifier (ADM-01) instead of a bare 100-row REST window. */
          return rpc('gw_admin_payments', { p_limit: 200, p_status: P.st || null })
            .then(function (r) {
              if (!r || !r.ok) throw new Error((r && r.error) || 'not_admin');
              P.list = r.payments || []; P.err = ''; P.ready = true;
            }).catch(function (e) {
              P.ready = true;
              P.err = errMsg(e) + ((e && (e.status === 404 || e.code === 'PGRST200')) ? ' (sql/step21_payment_gateway.sql চালানো হয়েছে কি?)' : '');
            }).then(function () { P.busy = false; if (curMod === 'payments' || curMod === 'orders') renderMain(); });
        };
 /* the order behind a gateway payment: student, phone, course / book, status (from the order lists the panel already loaded) */
        P.order = function (p) {
          var oid = ordOf(p), o = (DB.orders || []).filter(function (x) { return x.id === oid; })[0];
          if (o) return { student: o.student, phone: o.phone, item: o.item, place: o.dist, status: o.status, label: ST_LBL[o.status] || o.status, paid: o.status === 'success' || o.status === 'shipped' };
          var b = (typeof SMCB !== 'undefined' && SMCB && SMCB.get) ? SMCB.get(oid) : null;
          if (b) return { student: b.name, phone: b.phone, item: (b.items || []).map(function (i) { return i.title; }).join(', ') || 'বই অর্ডার', place: b.district || '', status: b.status, label: ST_LBL[b.status] || b.status, paid: b.payment_status === 'paid' };
          if (p && (p.student_name || p.phone || p.item)) return { student: p.student_name || '', phone: p.phone || '', item: p.item || '', place: '', status: p.order_status || 'pending', label: ST_LBL[p.order_status] || p.order_status || '', paid: p.payment_status === 'paid' };
          return null;
        };
 /* fallback when step22 SQL is not run yet: approve / revert the order from the panel (same RPCs as the main table) */
        P.syncOrder = function (cur, st, was) {
          var oid = ordOf(cur), kind = kindOf(cur), call = null;
          if (!oid) return Promise.resolve({ ok: false, msg: 'অর্ডার আইডি পাওয়া যায়নি' });
          if (st === 'verified') {
            if (kind === 'book') {
              var b = SMCB.get(oid), body = { p_id: oid, p_pay_verified: true };
              if (!b || b.status === 'pending') body.p_status = 'confirmed';
              call = rpc('admin_update_book_order', body);
            } else call = rpc('admin_set_order_status', { p_order: oid, p_status: 'success' });
          } else if (was === 'verified') {
            if (kind === 'book') {
              var b2 = SMCB.get(oid), body2 = { p_id: oid, p_pay_verified: false };
              if (b2 && b2.status === 'confirmed') body2.p_status = 'pending';
              call = rpc('admin_update_book_order', body2);
            } else {
              var o = (DB.orders || []).filter(function (x) { return x.id === oid; })[0];
              call = (o && o.status === 'success') ? rpc('admin_set_order_status', { p_order: oid, p_status: 'pending' }) : Promise.resolve({ ok: true });
            }
          } else return Promise.resolve({ ok: true });
          return call.catch(function (e) { return { ok: false, msg: errMsg(e) }; });
        };
        P.set = function (st, id, btn) {
          var cur = P.list.filter(function (x) { return x.id === id; })[0] || {}, was = cur.status;
          if (btn) btn.disabled = true;
          rpc('gw_admin_set_payment', { p_id: id, p_status: st }).then(function (r) {
            if (!(r && r.ok)) { toast((r && (r.msg || r.error)) || 'সার্ভার অনুমোদন দেয়নি', 'error'); if (btn) btn.disabled = false; return; }
            toast(st === 'verified' ? 'পেমেন্ট ভেরিফাই হয়েছে — অর্ডার পেজ থেকে অর্ডার কনফার্ম করুন' : 'পেমেন্ট স্ট্যাটাস আপডেট হয়েছে');
            return Promise.all([P.load(), SMCO.load(), SMCB.load()]);
          }).catch(function (e) { toast(errMsg(e), 'error'); if (btn) btn.disabled = false; });
        };
 /* running payment number: the permanent pay_no from step44 when the server sends it, else oldest-loaded = 1 */
        P.nos = function () {
          var arr = (P.list || []).slice().sort(function (a, b) { return (new Date(a.created_at) - new Date(b.created_at)) || String(a.id).localeCompare(String(b.id)); }), m = {};
          arr.forEach(function (x, i) { m[x.id] = (x.pay_no != null && x.pay_no !== '' && !isNaN(Number(x.pay_no))) ? Number(x.pay_no) : i + 1; });
          return m;
        };
 /* the payment behind an order (verified first, else the newest) - shown on the order cards */
        P.byOrder = function (oid, nos) {
          if (!oid) return null;
          var hits = (P.list || []).filter(function (x) { return ordOf(x) === oid; });
          if (!hits.length) return null;
          hits.sort(function (a, b) { return (b.status === 'verified') - (a.status === 'verified') || (new Date(b.created_at) - new Date(a.created_at)); });
          var x = hits[0]; nos = nos || P.nos();
          return { no: nos[x.id], trx: x.trx, status: x.status, method: x.method };
        };
        P.start = function () { if (!SMCL.on) return; P.load(); };
        return P;
      })();
      /* SEC-08 helpers: values interpolated into CSS (style="...") must never be able to start a new
         declaration (;), close the block (}) or break out of a quoted url('...') — strip them. */
      function cssVal(v, isUrl) { return String(v == null ? '' : v).replace(isUrl ? /['"()\\;]/g : /[;}{\\]/g, ''); }
      /* DB-04 helpers: every datetime-local input is interpreted in Asia/Dhaka (+06:00) — the coupon
         expiry already worked this way; notice scheduling and lecture unlocks now match it. */
      function dhakaIso(v) {
        if (!v) return null;
        var s = String(v);
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) s += ':00+06:00';
        else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) s += '+06:00';
        var d = new Date(s);
        return isNaN(d.getTime()) ? null : d.toISOString();
      }
      function dhakaLocal(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        try { return d.toLocaleString('sv-SE', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', 'T'); }
        catch (e) { return ''; }
      }
      function loadOrders() { return SMCO.load(); }
      function rpcOrder(fn, body, okMsg) {
        return SMCL.api('POST', '/rest/v1/rpc/' + fn, body).then(function (r) {
          if (r && r.ok) { if (okMsg) toast(okMsg); return loadOrders(); }
          toast((r && r.msg) || 'সার্ভার অনুমোদন দেয়নি', 'error'); renderMain();
        }).catch(function (e) {
          toast(errMsg(e) + (e && e.status === 404 ? ' (sql/step10_admin_orders.sql চালানো হয়েছে কি?)' : ''), 'error'); renderMain();
        });
      }
      async function approveOrder(id) { await rpcOrder('admin_approve_order', { p_order: id }, 'অনুমোদিত ✓'); }
      async function setOrderStatus(id, st) { await rpcOrder('admin_set_order_status', { p_order: id, p_status: st }, 'স্ট্যাটাস আপডেট হয়েছে'); }
      /* ===== Coupons (table: coupons, admin-only RLS; sql/step18_coupons_admin.sql) =====
         Live site: this list is read from and written to the server, nothing is kept in the browser.
       */
      var SMCK = (function () {
        var K = { ready: false, err: '', busy: false, noMin: false };
        function sel() { return 'code,percent,flat,' + (K.noMin ? '' : 'min_price,') + 'expires_at,max_uses,per_user,active,used'; }
        function money(n) { return '৳' + bn(n); }
        function from(r) {
          var pc = r.percent != null ? Number(r.percent) : 0, fl = r.flat != null ? Number(r.flat) : 0, parts = [];
          if (pc) parts.push(bn(pc) + '%'); if (fl) parts.push(money(fl));
          var exp = r.expires_at ? new Date(r.expires_at) : null, over = !!exp && exp.getTime() < Date.now();
          var expTxt = exp ? exp.toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' }) + (over ? ' (শেষ)' : '') : 'মেয়াদ নেই';
          var info = 'ব্যবহৃত: ' + bn(Number(r.used) || 0) + '/' + (r.max_uses == null ? 'সীমাহীন' : bn(Number(r.max_uses))) + ' বার'
            + ' · প্রতি স্টুডেন্ট ' + bn(Number(r.per_user) || 1) + ' বার · মেয়াদ: ' + expTxt
            + (Number(r.min_price) > 0 ? ' · ন্যূনতম ' + money(Number(r.min_price)) : '');
          return {
            code: r.code, type: pc ? 'pct' : 'flat', val: pc || fl, label: (parts.join(' + ') || '—') + ' ছাড়', info: info,
            used: Number(r.used) || 0, active: !!r.active
          };
        }
        K.load = function () {
          if (!SMCL.on || K.busy) return Promise.resolve();
          K.busy = true;
          return SMCL.api('GET', '/rest/v1/coupons?select=' + sel() + '&order=code.asc').then(function (r) {
            DB.coupons = (r || []).map(from); K.ready = true; K.err = '';
          }).catch(function (e) {
            if (!K.noMin && e && e.status === 400) { K.noMin = true; K.busy = false; return K.load(); } /* step18 not run yet: work without min_price */
            K.err = errMsg(e) + (e && (e.status === 404 || e.status === 400) ? ' (sql/step7 ও sql/step18 চালানো হয়েছে কি?)' : '');
          }).then(function () { K.busy = false; if (curMod === 'marketing') renderMain(); });
        };
        K.start = function () { if (!SMCL.on) return; K.reset(); K.load(); };
        K.reset = function () { K.ready = false; K.err = ''; K.busy = false; K.noMin = false; if (DB) DB.coupons = []; };
        K.retry = function () { K.err = ''; K.load(); renderMain(); };
 /* shown above the list on a live site: loading / error / empty */
        K.note = function () {
          if (!SMCL.on) return '';
          if (!K.ready && !K.err && !K.busy) K.load();
          var box = function (txt, btn) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + txt + (btn || '') + '</div>'; };
          if (K.err) return box('কুপন লোড করা যায়নি: ' + esc(K.err) + ' ', '<button type="button" class="abtn sm" data-act="coupon-retry">আবার চেষ্টা করুন</button>');
          if (!K.ready) return box('কুপন লোড হচ্ছে…');
          if (!DB.coupons.length) return box('এখনও কোনো কুপন নেই। “নতুন কুপন” চাপলে তৈরি হবে, শিক্ষার্থী সঙ্গে সঙ্গে ব্যবহার করতে পারবে।');
          return '';
        };
        function friendly(e) {
          var m = errMsg(e);
          if (e && e.status === 409 && /coupon_uses|foreign key/i.test(m)) return 'এই কুপন ব্যবহার হয়েছে, তাই মুছা যায় না। নিষ্ক্রিয় করে রাখুন।';
          if (e && e.status === 409) return 'এই কোডের কুপন আগেই আছে';
          if (/row-level security|permission denied/i.test(m)) return 'শুধু অ্যাডমিন কুপন বদলাতে পারে';
          return m;
        }
        K.modal = function () {
          if (!K.ready) return toast('কুপন লোড হওয়ার পর আবার চেষ্টা করুন', 'error');
          openModal('নতুন ডিসকাউন্ট কুপন তৈরি', ''
            + '<form id="f-cp">'
            + '<div class="f-grid two">'
            + '  <label class="fld"><span>কুপন কোড (A–Z, 0–9, - _; ৩–২০ অক্ষর)</span><input name="code" required maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="MATH20"></label>'
            + '  <label class="fld"><span>ডিসকাউন্ট ধরন</span><select name="type"><option value="pct">শতাংশ (%)</option><option value="flat">নির্দিষ্ট টাকা (৳)</option></select></label>'
            + '</div>'
            + '<div class="f-grid three">'
            + '  <label class="fld"><span>ছাড়ের পরিমাণ</span><input name="val" type="number" min="1" step="1" required value="10"></label>'
            + '  <label class="fld"><span>মোট সর্বোচ্চ ব্যবহার (ফাঁকা = সীমাহীন)</span><input name="max" type="number" min="1" step="1" value="200"></label>'
            + '  <label class="fld"><span>প্রতি স্টুডেন্ট কতবার</span><input name="per" type="number" min="1" step="1" value="1"></label>'
            + '</div>'
            + '<div class="f-grid two">'
            + (K.noMin ? '<p style="margin:0;color:var(--mu);font-size:13px">ন্যূনতম মূল্য চালু করতে sql/step18_coupons_admin.sql একবার চালান।</p>'
              : '  <label class="fld"><span>ন্যূনতম কোর্স মূল্য ৳ (০ = কোনো শর্ত নেই)</span><input name="min" type="number" min="0" step="1" value="0"></label>')
            + '  <label class="fld"><span>মেয়াদ শেষের তারিখ (ফাঁকা = মেয়াদ নেই)</span><input name="exp" type="date"></label>'
            + '</div>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>কুপন চালু করুন</span></button>'
            + '</form>', function (box) {
              var f = $('#f-cp', box);
              f.onsubmit = function (ev) {
                ev.preventDefault();
                var code = f.code.value.trim().toUpperCase(), val = Math.floor(Number(f.val.value)), pct = f.type.value === 'pct';
                var max = f.max.value.trim() === '' ? null : Math.floor(Number(f.max.value)), per = Math.floor(Number(f.per.value)), min = K.noMin ? 0 : Math.floor(Number(f.min.value) || 0);
                if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return toast('কোডে শুধু ইংরেজি বড় হাতের অক্ষর, সংখ্যা, - ও _ চলবে (৩–২০ অক্ষর)', 'error');
                if (!(val >= 1) || (pct && val > 100)) return toast(pct ? 'শতাংশ ১ থেকে ১০০ এর মধ্যে দিন' : 'ছাড়ের পরিমাণ ১ বা তার বেশি দিন', 'error');
                if (max !== null && !(max >= 1)) return toast('সর্বোচ্চ ব্যবহার ১ বা তার বেশি দিন, অথবা ফাঁকা রাখুন', 'error');
                if (!(per >= 1)) return toast('প্রতি স্টুডেন্ট ১ বা তার বেশি দিন', 'error');
                if (min < 0) return toast('ন্যূনতম মূল্য ঋণাত্মক হতে পারে না', 'error');
                var exp = null;
                if (f.exp.value) {
                  var d = new Date(f.exp.value + 'T23:59:59+06:00'); /* valid through the end of that day, Bangladesh time */
                  if (isNaN(d.getTime()) || d.getTime() < Date.now()) return toast('মেয়াদ শেষের তারিখ আজ বা ভবিষ্যতের হতে হবে', 'error');
                  exp = d.toISOString();
                }
                var row = { code: code, percent: pct ? val : null, flat: pct ? null : val, max_uses: max, per_user: per, expires_at: exp, active: true };
                if (!K.noMin) row.min_price = min;
                var b = f.querySelector('button[type=submit]'); b.disabled = true;
                SMCL.api('POST', '/rest/v1/coupons', row, 'return=minimal')
                  .then(function () { K.ready = false; return K.load(); })
                  .then(function () { closeModal(); toast('কুপন ' + code + ' চালু হয়েছে'); })
                  .catch(function (e) { b.disabled = false; toast(friendly(e), 'error'); });
              };
            });
        };
        K.toggle = function (idx, on) {
          var cp = DB.coupons[idx]; if (!cp) return;
          SMCL.api('PATCH', '/rest/v1/coupons?code=eq.' + encodeURIComponent(cp.code), { active: !!on }, 'return=minimal')
            .then(function () { cp.active = !!on; toast('কুপন ' + cp.code + ' ' + (on ? 'সক্রিয়' : 'নিষ্ক্রিয়') + ' করা হয়েছে'); })
            .catch(function (e) { toast(friendly(e), 'error'); K.ready = false; K.load(); });
        };
        K.del = function (idx) {
          var cp = DB.coupons[idx]; if (!cp) return;
          if (cp.used > 0) return toast('এই কুপন ' + bn(cp.used) + ' বার ব্যবহার হয়েছে, তাই মুছা যায় না। নিষ্ক্রিয় করে রাখুন।', 'error');
          confirmDelete(cp.code, function () {
            SMCL.api('DELETE', '/rest/v1/coupons?code=eq.' + encodeURIComponent(cp.code), null, 'return=minimal')
              .then(function () { K.ready = false; return K.load(); })
              .then(function () { toast('কুপন মুছে ফেলা হয়েছে'); })
              .catch(function (e) { toast(friendly(e), 'error'); });
          });
        };
        return K;
      })();
      /* ===== Students (tables: profiles + enrollments; RPC admin_list_students / admin_verify_student / admin_delete_student; sql/step19_admin_students.sql) =====
         Live site: the list, edits, course access, e-mail verification and delete all go to the server; nothing is kept in the browser.
       */
      var SMCS = (function () {
        var S = { ready: false, err: '', busy: false, q: '', off: 0, hasMore: false }; /* server search + paging */
        function str(v) { return v == null ? '' : String(v); }
        function from(r) {
          var tot = Number(r.lec_total) || 0, done = Number(r.lec_done) || 0, cs = r.courses || [], t = r.created_at ? new Date(r.created_at) : null;
          return {
            id: r.id, name: str(r.name), phone: str(r.phone), email: str(r.email), cls: str(r.cls), school: str(r.school), dist: str(r.dist),
            avatar: str(r.avatar_url), streak: Number(r.streak) || 0, progress: tot ? Math.min(100, Math.round(done * 100 / tot)) : 0, ev: !!r.verified, onb: (r.onboarded === undefined ? undefined : !!r.onboarded),
            courses: cs.map(function (c) { return str(c.title); }), courseIds: cs.map(function (c) { return c.id; }),
            joined: t && !isNaN(t.getTime()) ? t.toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' }) : ''
          };
        }
        S.load = function () {
          if (!SMCL.on || S.busy) return Promise.resolve();
          S.busy = true;
          return SMCL.api('POST', '/rest/v1/rpc/admin_list_students', { p_limit: 200, p_offset: S.off || 0, p_search: S.q || null }).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.msg) || 'সার্ভার অনুমতি দেয়নি');
            DB.students = (r.students || []).map(from); S.hasMore = (r.students || []).length >= 200; S.ready = true; S.err = '';
          }).catch(function (e) {
            var m = errMsg(e) + (e && e.status === 404 ? ' (sql/step19_admin_students.sql চালানো হয়েছে কি?)' : '');
            if (S.ready) toast('শিক্ষার্থী তালিকা রিফ্রেশ করা যায়নি: ' + m, 'error'); else S.err = m;
          }).then(function () { S.busy = false; renderSidebar(); if (curMod === 'students') renderMain(); });
        };
        S.start = function () { if (!SMCL.on) return; S.reset(); S.load(); };
        S.reset = function () { S.ready = false; S.err = ''; S.busy = false; if (DB) DB.students = []; };
        S.retry = function () { S.err = ''; S.load(); renderMain(); };
 /* shown instead of the table on a live site: loading / error / empty */
        S.note = function () {
          if (!SMCL.on) return '';
          if (!S.ready && !S.err && !S.busy) S.load();
          var box = function (txt, btn) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + txt + (btn || '') + '</div>'; };
          if (S.err) return box('শিক্ষার্থী তালিকা লোড করা যায়নি: ' + esc(S.err) + ' ', '<button type="button" class="abtn sm" data-act="students-retry">আবার চেষ্টা করুন</button>');
          if (!S.ready) return box('শিক্ষার্থী তালিকা লোড হচ্ছে…');
          if (!DB.students.length) return box('এখনও কোনো শিক্ষার্থী রেজিস্ট্রেশন করেনি। শিক্ষার্থী নিজে সাইটে অ্যাকাউন্ট খুললে এখানে দেখা যাবে।');
          return '';
        };
        function friendly(e) {
          var m = errMsg(e);
          if (e && e.status === 409 && /phone/i.test(m)) return 'এই মোবাইল নম্বর অন্য একজন শিক্ষার্থীর আছে';
          if (/row-level security|permission denied/i.test(m)) return 'শুধু অ্যাডমিন শিক্ষার্থীর তথ্য বদলাতে পারে';
          return m;
        }
        function rpc(fn, id) {
          return SMCL.api('POST', '/rest/v1/rpc/' + fn, { p_user: id }).then(function (r) {
            if (r && r.ok) return true;
            throw new Error((r && r.msg) || 'সার্ভার অনুমোদন দেয়নি');
          });
        }
        S.verify = function (id) {
          var st = DB.students.filter(function (x) { return x.id === id; })[0]; if (!st || st.ev) return;
          rpc('admin_verify_student', id).then(function () { toast(st.name + '-এর ইমেইল ভেরিফাই হয়েছে'); return S.load(); })
            .catch(function (e) { toast(friendly(e) + (e && e.status === 404 ? ' (sql/step19_admin_students.sql চালানো হয়েছে কি?)' : ''), 'error'); });
        };
        S.del = function (id) {
          var st = DB.students.filter(function (x) { return x.id === id; })[0]; if (!st) return;
          smcConfirm('“' + st.name + '”-এর অ্যাকাউন্ট, কোর্স অ্যাক্সেস ও অগ্রগতি স্থায়ীভাবে মুছে যাবে। এটা ফেরানো যাবে না। চালিয়ে যাবেন?', function () {
            rpc('admin_delete_student', id).then(function () { toast('শিক্ষার্থী মুছে ফেলা হয়েছে'); if (typeof SMCV !== 'undefined' && SMCV) SMCV.load(); return S.load(); })
              .catch(function (e) { toast(friendly(e) + (e && e.status === 404 ? ' (sql/step19_admin_students.sql চালানো হয়েছে কি?)' : ''), 'error'); });
          });
        };
        S.editor = function (id) {
          var st = DB.students.filter(function (x) { return x.id === id; })[0]; if (!st) return;
          var s = JSON.parse(JSON.stringify(st)), canCourses = Array.isArray(COURSES) && COURSES.length > 0;
          var crs = canCourses ? '<div class="fld"><span>কোর্স অ্যাক্সেস (টিক দিলে সঙ্গে সঙ্গে কোর্স পাবে)</span><div id="st-crs" style="display:grid;gap:8px;max-height:190px;overflow:auto;padding:10px 12px;border:1px solid var(--ln);border-radius:14px">'
            + COURSES.map(function (c) {
              return '<label style="display:flex;gap:9px;align-items:center;cursor:pointer"><input type="checkbox" name="crs" value="' + esc(c.id) + '"' + (s.courseIds.indexOf(c.id) > -1 ? ' checked' : '') + '><span>' + esc(c.title) + (c.status === 'published' ? '' : ' (ড্রাফট)') + '</span></label>';
            }).join('') + '</div></div>'
            : '<p style="margin:0;color:var(--mu);font-size:13px">কোর্স তালিকা লোড হয়নি, তাই এখন কোর্স অ্যাক্সেস বদলানো যাবে না।</p>';
          var html = ''
            + '<form id="f-student" novalidate>'
            + '  <div class="f-grid two">'
            + '    <label class="fld"><span>পুরো নাম</span><input name="name" required value="' + esc(s.name) + '"></label>'
            + '    <label class="fld"><span>মোবাইল নম্বর (লগইনে ব্যবহার হয়)</span><input name="phone" required inputmode="numeric" value="' + esc(s.phone) + '" placeholder="01XXXXXXXXX"></label>'
            + '  </div>'
            + '  <div class="f-grid two">'
            + '    <label class="fld"><span>ইমেইল (শিক্ষার্থীর লগইন থেকে নিয়ন্ত্রিত)</span><input value="' + esc(s.email || '—') + '" readonly disabled></label>'
            + '    <label class="fld"><span>ক্লাস / ব্যাচ (ব্যাচের নামের সাথে হুবহু মিললে সেই ব্যাচের নোটিশ পাবে)</span><input name="cls" list="smc-batch-dl" value="' + esc(s.cls) + '">' + batchDatalist([s.cls]) + '</label>'
            + '  </div>'
            + '  <div class="f-grid two">'
            + '    <label class="fld"><span>স্কুল / কলেজ</span><input name="school" value="' + esc(s.school) + '"></label>'
            + '    <label class="fld"><span>জেলা</span><input name="dist" value="' + esc(s.dist) + '"></label>'
            + '  </div>'
            + renderImgUploaderHtml({ id: 'st-avatar-upl', label: 'শিক্ষার্থীর ছবি / অবতার', currentUrl: s.avatar || '', fieldName: 'avatar', previewClass: 'avatar' })
            + '  <p style="margin:6px 0;color:var(--mu);font-size:13px">অগ্রগতি ' + bn(s.progress) + '% ও স্ট্রিক ' + bn(s.streak) + ' দিন শিক্ষার্থীর নিজের কাজ থেকে হিসাব হয়, এখানে বদলানো যায় না।</p>'
            + crs
            + '  <button type="submit" class="rb f" style="margin-top:12px"><svg><use href="#i-check"/></svg><span>শিক্ষার্থীর তথ্য সেভ করুন</span></button>'
            + '</form>';
          openModal('শিক্ষার্থী প্রোফাইল এডিট', html, function (box) {
            setupImgUploaderEvents(box, 'st-avatar-upl', function (url) { s.avatar = url; });
            var f = $('#f-student', box);
            f.onsubmit = function (e) {
              e.preventDefault();
              var name = f.name.value.trim(), phone = toEnNum(f.phone.value).trim();
              if (!name) return toast('নাম আবশ্যক', 'error');
              if (!/^01[3-9][0-9]{8}$/.test(phone)) return toast('মোবাইল নম্বর 01XXXXXXXXX (১১ সংখ্যা) ফরম্যাটে দিন', 'error');
              var avatar = safeUrl(f.avatar ? f.avatar.value : '') || safeUrl(s.avatar);
              var body = { name: name, phone: phone, cls: f.cls.value.trim() || null, school: f.school.value.trim() || null, dist: f.dist.value.trim() || null, avatar_url: avatar || null };
              var want = null, add = [], rem = [];
              if (canCourses) {
                want = [].slice.call(f.querySelectorAll('input[name=crs]:checked')).map(function (x) { return x.value; });
                add = want.filter(function (c) { return st.courseIds.indexOf(c) < 0; });
                var known = COURSES.map(function (c) { return c.id; });
                rem = st.courseIds.filter(function (c) { return known.indexOf(c) > -1 && want.indexOf(c) < 0; });
              }
              var b = f.querySelector('button[type=submit]'); b.disabled = true;
              SMCL.api('PATCH', '/rest/v1/profiles?id=eq.' + encodeURIComponent(id), body, 'return=representation').then(function (r) {
                if (!r || !r.length) throw new Error('row-level security: প্রোফাইল সেভ হয়নি');
                if (!add.length) return null;
                return SMCL.api('POST', '/rest/v1/enrollments?on_conflict=user_id,course_id',
                  add.map(function (c) { return { user_id: id, course_id: c, source: 'manual' }; }), 'resolution=ignore-duplicates,return=minimal');
              }).then(function () {
                if (!rem.length) return null;
                return SMCL.api('DELETE', '/rest/v1/enrollments?user_id=eq.' + encodeURIComponent(id) + '&course_id=in.(' + rem.map(function (c) { return '"' + c.replace(/"/g, '') + '"'; }).join(',') + ')', null, 'return=minimal');
              }).then(function () { if (typeof SMCV !== 'undefined' && SMCV) SMCV.load(); return S.load(); })
                .then(function () { closeModal(); toast('শিক্ষার্থীর তথ্য সেভ হয়েছে'); })
                .catch(function (e) { b.disabled = false; toast(friendly(e), 'error'); S.load(); });
            };
          });
        };
        return S;
      })();
      /* ===== Overview numbers (RPC admin_overview_stats; sql/step20_admin_overview_stats.sql) =====
         Live site: the revenue chart and the course enrollment bars are drawn from the server, nothing is invented or kept in the browser.
       */
      var SMCV = (function () {
        var V = { ready: false, err: '', busy: false, again: false, data: null };
        V.load = function () {
          if (!SMCL.on) return Promise.resolve();
          if (V.busy) { V.again = true; return Promise.resolve(); }
          V.busy = true; V.again = false;
          return SMCL.api('POST', '/rest/v1/rpc/admin_overview_stats', {}).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.msg) || 'সার্ভার অনুমতি দেয়নি');
            V.data = r; V.ready = true; V.err = '';
          }).catch(function (e) {
 /* a failed refresh keeps the numbers already shown; only a first load shows the error */
            if (!V.ready) V.err = errMsg(e) + (e && e.status === 404 ? ' (sql/step20_admin_overview_stats.sql চালানো হয়েছে কি?)' : '');
          }).then(function () {
            V.busy = false;
            if (curMod === 'overview') renderMain();
            if (V.again) V.load();
          });
        };
        V.start = function () { if (!SMCL.on) return; V.reset(); V.load(); };
        V.reset = function () { V.ready = false; V.err = ''; V.busy = false; V.again = false; V.data = null; };
        V.retry = function () { V.err = ''; V.load(); renderMain(); };
 /* shown instead of the chart / bars on a live site while loading or after a failed first load */
        V.note = function () {
          if (!SMCL.on) return '';
          if (!V.ready && !V.err && !V.busy) V.load();
          var box = function (txt, btn) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + txt + (btn || '') + '</div>'; };
          if (V.err) return box('তথ্য লোড করা যায়নি: ' + esc(V.err) + ' ', '<button type="button" class="abtn sm" data-act="overview-retry">আবার চেষ্টা করুন</button>');
          if (!V.ready) return box('তথ্য লোড হচ্ছে…');
          return '';
        };
        V.series = function (p) { return (V.data && V.data[p]) || null; };
        V.course = function (id) { var l = (V.data && V.data.courses) || []; for (var i = 0; i < l.length; i++) { if (l[i].id === id) return l[i]; } return null; };
        return V;
      })();
      /* ===== Step 3: student dashboard controls (Supabase) =====
         Page "স্টুডেন্ট ড্যাশবোর্ড": welcome text + menu names + coupon line, dashboard banners (per batch),
         invoice details, support contacts, exams (public / per course) and review moderation.
         Inactive while SMC_CONFIG is empty. Every save goes straight to the server (no local copy). */
      var SMCD = (function () {
        var D = { ready: false, err: false, tab: 'texts', set: { dashboard: {}, invoice: {}, support: {} }, banners: [], exams: [], reviews: [], batches: [], courses: [], rf: 'pending', busy: false };
        var X = D;
        function api(m, p, b, pref) { return SMCL.api(m, p, b, pref); }
        function str(v) { return v == null ? '' : String(v); }
        function enc(v) { return encodeURIComponent(v); }
        function num(v) { var n = Number(toEnNum(v)); return isFinite(n) && n > 0 ? Math.round(n) : 0; }
        function okUrl(v) { v = str(v).trim(); return v === '' || /^https?:\/\//i.test(v); }
        function fail(e) { toast(errMsg(e), 'error'); }
        function inp(n, l, v, ph, extra) { return '<label class="fld"><span>' + l + '</span><input name="' + n + '" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '></label>'; }
        function ta(n, l, v, r, ph) { return '<label class="fld"><span>' + l + '</span><textarea name="' + n + '" rows="' + (r || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v) + '</textarea></label>'; }
        function sel(n, l, opts, cur) { return '<label class="fld"><span>' + l + '</span><select name="' + n + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; }
        function chk(n, l, on) { return '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="' + n + '"' + (on ? ' checked' : '') + ' style="width:auto"><span style="margin:0">' + l + '</span></label>'; }
        function submitBtn(t) { return '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>' + (t || 'সেভ করুন') + '</span></button>'; }
        function batchName(id) { var b = D.batches.filter(function (x) { return x.id === id; })[0]; return b ? b.name : ''; }
        function courseName(id) { var c = D.courses.filter(function (x) { return x.id === id; })[0]; return c ? c.title : (id || ''); }

 /* load */
        X.pull = function () {
          D.ready = false; D.err = false;
          return Promise.all([
            api('GET', '/rest/v1/site_settings?select=key,value&key=in.("pub.dashboard","pub.invoice","pub.support")'),
            api('GET', '/rest/v1/dashboard_banners?select=*&order=sort,created_at'),
            api('GET', '/rest/v1/exams?select=*&order=title'),
            api('GET', '/rest/v1/reviews?select=id,course_id,rating,body,status,created_at,profile:profiles(name,phone)&order=created_at.desc&limit=200'),
            api('GET', '/rest/v1/batches?select=id,name&order=sort'),
            api('GET', '/rest/v1/courses?select=id,title&order=sort')
          ]).then(function (r) {
            var s = { dashboard: {}, invoice: {}, support: {} };
            (r[0] || []).forEach(function (x) { var k = str(x.key).slice(4); if (s[k]) s[k] = x.value || {}; });
            D.set = s; D.banners = r[1] || []; D.exams = r[2] || []; D.reviews = r[3] || []; D.batches = r[4] || []; D.courses = r[5] || [];
            D.ready = true; if (curMod === 'sdash') renderMain();
          }).catch(function (e) { D.err = true; if (curMod === 'sdash') renderMain(); fail(e); });
        };
        X.reset = function () { D.ready = false; D.err = false; D.banners = []; D.exams = []; D.reviews = []; };

 /* settings (site_settings, keys pub.dashboard / pub.invoice / pub.support) */
        function saveDashSetting(name, v) { /* shared writer saveSetting (Step 11) + keep the local copy */
          return saveSetting(name, v).then(function () { D.set[name] = v; });
        }
        function merged(name, patch) { return Object.assign({}, D.set[name] || {}, patch); }
        var MENU = [['dash', 'হোম'], ['co', 'সব কোর্স'], ['cr', 'এনরোলড কোর্স'], ['ex', 'পাবলিক এক্সাম'], ['od', 'অর্ডার হিস্ট্রি'], ['pr', 'আমার প্রোফাইল']];
        X.editTexts = function () {
          var d = D.set.dashboard || {}, m = d.menu || {};
          openModal('স্বাগত বার্তা, কুপন ও মেনু', '<form id="f-sd1">'
            + ta('welcome', 'ড্যাশবোর্ডের স্বাগত বার্তা (খালি = দেখাবে না)', d.welcome, 3, 'ক্লাস শনিবার থেকে')
            + ta('coupon', 'কোর্স পেজের কুপন লাইন', d.coupon == null ? '' : d.coupon, 2, 'কুপন লাইন')
            + chk('nocoupon', 'কুপন বক্স লুকান', d.coupon === '')
            + '<p style="margin:6px 0;color:var(--mu);font-size:13px">সাইডবারের মেনুর নাম (খালি রাখলে আগের নাম থাকবে)</p>'
            + MENU.map(function (x) { return inp('m_' + x[0], x[1], m[x[0]]); }).join('')
            + submitBtn() + '</form>', function (box) {
              $('#f-sd1', box).onsubmit = function (ev) {
                ev.preventDefault(); var f = ev.target, b = f.querySelector('button[type=submit]'), menu = Object.assign({}, m);
                MENU.forEach(function (x) { var v = f['m_' + x[0]].value.trim(); if (v) menu[x[0]] = v; else delete menu[x[0]]; });
                var cp = f.coupon.value.trim(), v = merged('dashboard', { welcome: f.welcome.value.trim(), menu: menu });
                if (f.nocoupon.checked) v.coupon = ''; else if (cp) v.coupon = cp; else delete v.coupon;
                b.disabled = true;
                saveDashSetting('dashboard', v).then(function () { closeModal(); renderMain(); toast('সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.editInvoice = function () {
          var v = D.set.invoice || {};
          openModal('ইনভয়েসের তথ্য', '<form id="f-sd2">' + inp('name', 'প্রতিষ্ঠানের নাম', v.name) + ta('address', 'ঠিকানা', v.address, 2) + inp('logo', 'লোগোর লিংক (https://…)', v.logo)
            + '<p style="margin:6px 0;color:var(--mu);font-size:13px">শিক্ষার্থী “Download” চাপলে এই তথ্যসহ ইনভয়েস খুলবে।</p>' + submitBtn() + '</form>', function (box) {
              $('#f-sd2', box).onsubmit = function (ev) {
                ev.preventDefault(); var f = ev.target, b = f.querySelector('button[type=submit]');
                if (!okUrl(f.logo.value)) return toast('লোগোর লিংক https:// দিয়ে শুরু হতে হবে');
                b.disabled = true;
                saveDashSetting('invoice', merged('invoice', { name: f.name.value.trim(), address: f.address.value.trim(), logo: f.logo.value.trim() }))
                  .then(function () { closeModal(); renderMain(); toast('ইনভয়েসের তথ্য সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.editSupport = function () {
          var v = D.set.support || {};
          openModal('সাপোর্টের যোগাযোগ', '<form id="f-sd3">' + inp('phone', 'সাপোর্ট ফোন', v.phone, '01XXXXXXXXX') + inp('payment_phone', 'পেমেন্ট সহায়তার ফোন (খালি = সাপোর্ট ফোন)', v.payment_phone, '01XXXXXXXXX')
            + inp('email', 'সাপোর্ট ইমেইল', v.email) + inp('hours', 'সময়', v.hours, 'সকাল ১০টা – রাত ১০টা') + submitBtn() + '</form>', function (box) {
              $('#f-sd3', box).onsubmit = function (ev) {
                ev.preventDefault(); var f = ev.target, b = f.querySelector('button[type=submit]'), em = f.email.value.trim();
                if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast('সঠিক ইমেইল দিন');
                b.disabled = true;
                saveDashSetting('support', merged('support', { phone: f.phone.value.trim(), payment_phone: f.payment_phone.value.trim(), email: em, hours: f.hours.value.trim() }))
                  .then(function () { closeModal(); renderMain(); toast('সাপোর্টের তথ্য সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };

 /* banners (table dashboard_banners) */
        X.editBanner = function (id) {
          var o = D.banners.filter(function (x) { return x.id === id; })[0] || { active: true, sort: D.banners.length + 1 };
          var bo = [['', 'সকল শিক্ষার্থী']].concat(D.batches.map(function (b) { return [b.id, b.name]; }));
          openModal(id ? 'ব্যানার এডিট' : 'নতুন ব্যানার', '<form id="f-sd4">' + inp('title', 'শিরোনাম (ঐচ্ছিক)', o.title) + ta('body', 'বার্তা', o.body, 3)
            + sel('batch', 'কোন ব্যাচ দেখবে', bo, o.batch_id || '') + inp('link_label', 'বাটনের লেখা (ঐচ্ছিক)', o.link_label) + inp('link_url', 'বাটনের লিংক (https://…)', o.link_url)
            + inp('sort', 'ক্রম (ছোট সংখ্যা আগে)', o.sort, '', ' inputmode="numeric"') + chk('active', 'চালু', o.active !== false) + submitBtn() + '</form>', function (box) {
              $('#f-sd4', box).onsubmit = function (ev) {
                ev.preventDefault(); var f = ev.target, b = f.querySelector('button[type=submit]');
                if (!f.body.value.trim()) return toast('বার্তা লিখুন');
                if (!okUrl(f.link_url.value)) return toast('লিংক https:// দিয়ে শুরু হতে হবে');
                var row = {
                  title: f.title.value.trim() || null, body: f.body.value.trim(), batch_id: f.batch.value || null, link_label: f.link_label.value.trim() || null,
                  link_url: f.link_url.value.trim() || null, sort: num(f.sort.value), active: f.active.checked
                };
                b.disabled = true;
                (id ? api('PATCH', '/rest/v1/dashboard_banners?id=eq.' + enc(id), row, 'return=minimal') : api('POST', '/rest/v1/dashboard_banners', row, 'return=minimal'))
                  .then(function () { return api('GET', '/rest/v1/dashboard_banners?select=*&order=sort,created_at'); })
                  .then(function (r) { D.banners = r || []; closeModal(); renderMain(); toast('ব্যানার সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.delBanner = function (id) {
          var o = D.banners.filter(function (x) { return x.id === id; })[0]; if (!o) return;
          confirmDelete(str(o.title || o.body).slice(0, 40), function () {
            api('DELETE', '/rest/v1/dashboard_banners?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              D.banners = D.banners.filter(function (x) { return x.id !== id; }); renderMain(); toast('ব্যানার মুছে ফেলা হয়েছে');
            }).catch(fail);
          });
        };

 /* exams (table exams) */
        X.editExam = function (id) {
          var o = D.exams.filter(function (x) { return x.id === id; })[0] || { kind: 'public', status: 'live' };
          var co = [['', '— কোর্স বাছুন —']].concat(D.courses.map(function (c) { return [c.id, c.title]; }));
          openModal(id ? 'এক্সাম এডিট' : 'নতুন এক্সাম', '<form id="f-sd5">' + inp('title', 'এক্সামের নাম', o.title)
            + sel('kind', 'ধরন', [['public', 'পাবলিক (সবার জন্য)'], ['course', 'কোর্স এক্সাম (শুধু ভর্তি হওয়া শিক্ষার্থী)']], o.kind) + sel('course', 'কোর্স (কোর্স এক্সামের জন্য)', co, o.course_id || '')
            + inp('exam_url', 'পরীক্ষার লিংক (https://…)', o.exam_url) + inp('questions', 'প্রশ্ন সংখ্যা', o.questions || '', '', ' inputmode="numeric"') + inp('mins', 'সময় (মিনিট)', o.mins || '', '', ' inputmode="numeric"')
            + inp('marks', 'মোট নম্বর', o.marks || '', '', ' inputmode="numeric"') + sel('status', 'অবস্থা', [['live', 'চালু'], ['draft', 'ড্রাফট']], o.status) + submitBtn() + '</form>', function (box) {
              $('#f-sd5', box).onsubmit = function (ev) {
                ev.preventDefault(); var f = ev.target, b = f.querySelector('button[type=submit]'), kind = f.kind.value;
                if (!f.title.value.trim()) return toast('এক্সামের নাম লিখুন');
                if (kind === 'course' && !f.course.value) return toast('কোর্স এক্সামের জন্য কোর্স বাছুন');
                if (!okUrl(f.exam_url.value)) return toast('লিংক https:// দিয়ে শুরু হতে হবে');
                var row = {
                  title: f.title.value.trim(), kind: kind, course_id: kind === 'course' ? f.course.value : null, exam_url: f.exam_url.value.trim() || null,
                  questions: num(f.questions.value) || null, mins: num(f.mins.value) || null, marks: num(f.marks.value) || null, status: f.status.value
                };
                b.disabled = true;
                (id ? api('PATCH', '/rest/v1/exams?id=eq.' + enc(id), row, 'return=minimal') : api('POST', '/rest/v1/exams', row, 'return=minimal'))
                  .then(function () { return api('GET', '/rest/v1/exams?select=*&order=title'); })
                  .then(function (r) { D.exams = r || []; closeModal(); renderMain(); toast('এক্সাম সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.delExam = function (id) {
          var o = D.exams.filter(function (x) { return x.id === id; })[0]; if (!o) return;
          confirmDelete(o.title, function () {
            api('DELETE', '/rest/v1/exams?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              D.exams = D.exams.filter(function (x) { return x.id !== id; }); renderMain(); toast('এক্সাম মুছে ফেলা হয়েছে');
            }).catch(fail);
          });
        };

 /* reviews (table reviews): approve / hide / delete */
        X.setReview = function (id, status) {
          var o = D.reviews.filter(function (x) { return x.id === id; })[0]; if (!o || D.busy) return;
          D.busy = true;
          api('PATCH', '/rest/v1/reviews?id=eq.' + enc(id), { status: status }, 'return=minimal').then(function () {
            o.status = status; renderMain(); toast(status === 'approved' ? 'রিভিউ অনুমোদিত হয়েছে' : 'রিভিউ লুকানো হয়েছে');
          }).catch(fail).then(function () { D.busy = false; });
        };
        X.delReview = function (id) {
          var o = D.reviews.filter(function (x) { return x.id === id; })[0]; if (!o) return;
          confirmDelete('এই রিভিউ', function () {
            api('DELETE', '/rest/v1/reviews?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              D.reviews = D.reviews.filter(function (x) { return x.id !== id; }); renderMain(); toast('রিভিউ মুছে ফেলা হয়েছে');
            }).catch(fail);
          });
        };

 /* page */
        function row(title, sub, btns) {
          return '<div class="g-card hov" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div style="min-width:0"><b style="font-size:16px">' + esc(title) + '</b><small style="display:block;color:var(--mu)">' + sub + '</small></div><div style="display:flex;gap:8px">' + btns + '</div></div>';
        }
        function ebtn(act, id, label) { return '<button type="button" class="abtn sm" data-sd="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + '>' + label + '</button>'; }
        function dbtn(act, id) { return '<button type="button" class="abtn sm del" data-sd="' + act + '" data-id="' + esc(id) + '" aria-label="মুছুন"><svg><use href="#i-trash"/></svg></button>'; }
        function tabs() {
          var T = [['texts', 'টেক্সট ও সাপোর্ট'], ['banners', 'ব্যানার (' + bn(D.banners.length) + ')'], ['exams', 'এক্সাম (' + bn(D.exams.length) + ')'], ['reviews', 'রিভিউ (' + bn(D.reviews.filter(function (r) { return r.status === 'pending'; }).length) + ' নতুন)']];
          return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px">' + T.map(function (t) { return '<button type="button" class="abtn sm' + (D.tab === t[0] ? ' ok' : '') + '" data-sd="tab" data-id="' + t[0] + '">' + esc(t[1]) + '</button>'; }).join('') + '</div>';
        }
        X.render = function () {
          var hd = '<div class="pg-hd"><div><h2>স্টুডেন্ট ড্যাশবোর্ড</h2><p>শিক্ষার্থী লগইনের পরে যা দেখে — ব্যানার, এক্সাম, রিভিউ, ইনভয়েস ও সাপোর্টের তথ্য এখান থেকে নিয়ন্ত্রণ করুন। সেভ করলেই শিক্ষার্থীর ড্যাশবোর্ডে চলে যায়।</p></div></div>';
          if (!SMCL.on) return hd + '<section class="g-card"><p>এই পেজ চালাতে SMC_CONFIG বসিয়ে অ্যাডমিন Google অ্যাকাউন্টে লগইন করুন।</p></section>';
          if (!D.ready) return hd + '<section class="g-card"><p>' + (D.err ? 'তথ্য লোড করা যায়নি।</p><button type="button" class="abtn sm" data-sd="reload">আবার চেষ্টা করুন</button>' : 'লোড হচ্ছে…</p>') + '</section>';
          var h = hd + tabs(), s = D.set;
          if (D.tab === 'texts') {
            var w = s.dashboard.welcome, mn = s.dashboard.menu || {};
            h += '<div style="display:grid;gap:12px">'
              + row('স্বাগত বার্তা, কুপন ও মেনু', esc(w ? w.slice(0, 60) : 'স্বাগত বার্তা নেই') + ' · মেনুর নাম ' + bn(Object.keys(mn).length) + 'টি বদলানো', ebtn('texts', '', '<svg><use href="#i-edit"/></svg>এডিট'))
              + row('ইনভয়েসের তথ্য', esc(s.invoice.name || 'নাম নেই') + (s.invoice.address ? ' · ' + esc(s.invoice.address) : ''), ebtn('invoice', '', '<svg><use href="#i-edit"/></svg>এডিট'))
              + row('সাপোর্টের যোগাযোগ', esc([s.support.phone, s.support.email, s.support.hours].filter(Boolean).join(' · ') || 'এখনো কিছু বসানো হয়নি'), ebtn('support', '', '<svg><use href="#i-edit"/></svg>এডিট'))
              + '<div class="g-card"><small style="color:var(--mu)">অর্ডার ও পেমেন্টের তালিকা পেমেন্ট সিস্টেম থেকে আসে। পরীক্ষার ফলাফল আপনার এক্সাম সিস্টেম থেকে দেওয়া হয় — এখানে শুধু দেখানোর ব্যবস্থা।</small></div></div>';
          } else if (D.tab === 'banners') {
            h += '<div style="display:grid;gap:12px">' + D.banners.map(function (b) {
              return row(b.title || str(b.body).slice(0, 50), esc(b.batch_id ? (batchName(b.batch_id) || 'ব্যাচ') : 'সকল শিক্ষার্থী') + ' · ' + (b.active ? 'চালু' : 'বন্ধ') + ' · ক্রম ' + bn(b.sort), ebtn('banner', b.id, '<svg><use href="#i-edit"/></svg>এডিট') + dbtn('delbanner', b.id));
            }).join('') + (D.banners.length ? '' : '<div class="g-card"><p>কোনো ব্যানার নেই।</p></div>') + '<button type="button" class="abtn" data-sd="banner"><svg><use href="#i-plus"/></svg> নতুন ব্যানার</button></div>';
          } else if (D.tab === 'exams') {
            h += '<div style="display:grid;gap:12px">' + D.exams.map(function (x) {
              var meta = [x.kind === 'public' ? 'পাবলিক' : 'কোর্স: ' + courseName(x.course_id), x.questions ? bn(x.questions) + 'টি প্রশ্ন' : '', x.mins ? bn(x.mins) + ' মিনিট' : '', x.status === 'live' ? 'চালু' : 'ড্রাফট'].filter(Boolean).map(esc).join(' · ');
              return row(x.title, meta + (x.exam_url ? '' : ' · <span style="color:#b81d29">লিংক নেই</span>'), ebtn('exam', x.id, '<svg><use href="#i-edit"/></svg>এডিট') + dbtn('delexam', x.id));
            }).join('') + (D.exams.length ? '' : '<div class="g-card"><p>কোনো এক্সাম নেই।</p></div>') + '<button type="button" class="abtn" data-sd="exam"><svg><use href="#i-plus"/></svg> নতুন এক্সাম</button></div>';
          } else {
            var F = [['pending', 'অপেক্ষায়'], ['approved', 'অনুমোদিত'], ['hidden', 'লুকানো'], ['all', 'সব']];
            var list = D.reviews.filter(function (r) { return D.rf === 'all' || r.status === D.rf; });
            h += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px">' + F.map(function (f) { return '<button type="button" class="abtn sm' + (D.rf === f[0] ? ' ok' : '') + '" data-sd="rf" data-id="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>'
              + '<div style="display:grid;gap:12px">' + list.map(function (r) {
                var who = (r.profile && (r.profile.name || r.profile.phone)) || 'শিক্ষার্থী', st = r.status === 'approved' ? 'অনুমোদিত' : r.status === 'hidden' ? 'লুকানো' : 'অপেক্ষায়';
                return '<div class="g-card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><b>' + esc(who) + '</b> <span style="color:#d89a10">' + '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating) + '</span>'
                  + '<small style="display:block;color:var(--mu)">' + esc(courseName(r.course_id)) + ' · ' + st + '</small></div><div style="display:flex;gap:8px;align-items:flex-start">'
                  + (r.status !== 'approved' ? '<button type="button" class="abtn sm ok" data-sd="rv-ok" data-id="' + esc(r.id) + '">অনুমোদন</button>' : '')
                  + (r.status !== 'hidden' ? '<button type="button" class="abtn sm warn" data-sd="rv-hide" data-id="' + esc(r.id) + '">লুকান</button>' : '') + dbtn('delreview', r.id) + '</div></div>'
                  + (r.body ? '<p style="margin:10px 0 0;white-space:pre-wrap">' + esc(r.body) + '</p>' : '') + '</div>';
              }).join('') + (list.length ? '' : '<div class="g-card"><p>এই তালিকায় কোনো রিভিউ নেই।</p></div>') + '</div>'
              + '<div class="g-card" style="margin-top:12px"><small style="color:var(--mu)">অনুমোদিত রিভিউ থেকে কোর্সের গড় রেটিং নিজে নিজে হিসাব হয়। শিক্ষার্থী রিভিউ বদলালে সেটি আবার “অপেক্ষায়” চলে যায়।</small></div>';
          }
          return h;
        };
        X.bind = function () {
          var pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-sd]'); if (!b || curMod !== 'sdash') return;
            var a = b.dataset.sd, id = b.dataset.id || '';
            if (a === 'reload') return X.pull();
            if (a === 'tab') { D.tab = id; return renderMain(); }
            if (a === 'rf') { D.rf = id; return renderMain(); }
            if (a === 'texts') return X.editTexts();
            if (a === 'invoice') return X.editInvoice();
            if (a === 'support') return X.editSupport();
            if (a === 'banner') return X.editBanner(id);
            if (a === 'delbanner') return X.delBanner(id);
            if (a === 'exam') return X.editExam(id);
            if (a === 'delexam') return X.delExam(id);
            if (a === 'rv-ok') return X.setReview(id, 'approved');
            if (a === 'rv-hide') return X.setReview(id, 'hidden');
            if (a === 'delreview') return X.delReview(id);
          });
        };
        return X;
      })();
      function updateMobileBadge() {
        var mobBadge = $('#mob-ord-cnt');
        if (!mobBadge) return;
        var pending = (DB.orders || []).filter(function (o) { return o.status === 'pending'; }).length;
        if (typeof SMCB !== 'undefined' && SMCB) pending += SMCB.pending();
        if (pending > 0) {
          mobBadge.textContent = bn(pending);
          mobBadge.style.display = 'grid';
        } else {
          mobBadge.style.display = 'none';
        }
      }

 /* Step 10: on a configured (real) site these parts live on the server only: never read from or written to localStorage. */
      var SRV_KEYS = ['books', 'teachers', 'marathons', 'routine', 'content', 'chatQA', 'site', 'orders', 'coupons', 'students', 'admin'];
      function blankServerState() { return { books: [], teachers: [], marathons: [], routine: [], content: {}, chatQA: [], site: {}, orders: [], coupons: [], students: [], admin: {} }; }
      function persistLocal() {
        var out = DB;
        out = Object.assign({}, DB); SRV_KEYS.forEach(function (k) { delete out[k]; });
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(out)); return true; } catch (e) { return false; }
      }
      function loadDB() {
        var seed = getInitialState(), raw = null;
        try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { }
        DB = raw && typeof raw === 'object' ? raw : {};
        Object.keys(seed).forEach(function (k) { if (SRV_KEYS.indexOf(k) < 0 && DB[k] == null) DB[k] = seed[k]; });
        Object.assign(DB, blankServerState());/* empty until the server answers; stale copies in this browser are ignored */
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) { }
 /* Courses never come from localStorage: empty until the server answers. */
        COURSES = [];
        delete DB.courses;
        if (!DB.site) DB.site = {};
        delete DB.site.firebase;
        if (!DB.mediaLibrary) DB.mediaLibrary = [];

        if (window.SMC_CONFIG && window.SMC_CONFIG.uploadProxy) {
 /* the server holds the ImgBB key now: drop every browser-side copy */
          try { localStorage.removeItem('smc_imgbb_key'); } catch (e) { }
          delete DB.site.imgbbApiKey;
        } else {
          var savedImgbb = localStorage.getItem('smc_imgbb_key');
          if (savedImgbb && !DB.site.imgbbApiKey) { DB.site.imgbbApiKey = savedImgbb; }
        }

        try { localStorage.removeItem('smc_firebase_config'); } catch (e) { }

        /* PF-A4: the old 'delete DB.site.telegram' purge was removed — Telegram is now an editable,
           server-backed field in Website Settings (empty = hide the site's Telegram button). */
      }

      function saveDB() {
        persistLocal();
        if (DB.site && DB.site.imgbbApiKey) {
          try { localStorage.setItem('smc_imgbb_key', DB.site.imgbbApiKey); } catch (e) { }
        }
        renderSidebar();
        updateMobileBadge();
        if (typeof SMCC !== 'undefined' && SMCC) SMCC.queue();
      }
      loadDB();

 /* STREAMLINED NAVIGATION & ROUTING */
      /* ===== SMCE: Edit Section — course > subject > chapter > class builder (Step 8, UI v2) =====
         Reads and writes subjects / chapters / lectures straight through Supabase (admin RLS).
         Banners go to ImgBB (same uploader as the rest of the panel); class links go in lectures.youtube_url.
         UI v2: card grid for courses, stepper + context card, status chips, live/draft switch, grouped forms. */
      var SMCE = (function () {
        var X = {}, E = { lv: 0, cid: '', course: null, sub: null, chp: null, courses: [], items: [], cok: false, cload: false, err: false, iload: false, busy: false, drag: '', anim: false };
        var LV = {
          1: { tbl: 'subjects', par: 'course_id', noun: 'বিষয়', one: 'বিষয়ের', pl: 'বিষয়সমূহ', add: 'নতুন বিষয় যোগ করুন', kid: 'অধ্যায়', embed: 'chapters(count)', empty: 'এই কোর্সে এখনো কোনো বিষয় নেই।', tip: 'বিষয় যোগ করলে শিক্ষার্থী কোর্সের ভেতরে সেটি দেখবে।' },
          2: { tbl: 'chapters', par: 'subject_id', noun: 'অধ্যায়', one: 'অধ্যায়ের', pl: 'অধ্যায়সমূহ', add: 'নতুন অধ্যায় (ফোল্ডার) যোগ করুন', kid: 'ক্লাস', embed: 'lectures(count)', empty: 'এই বিষয়ে এখনো কোনো অধ্যায় নেই।', tip: 'অধ্যায় হলো ক্লাসগুলো রাখার ফোল্ডার।' },
          3: { tbl: 'lectures', par: 'chapter_id', noun: 'ক্লাস', one: 'ক্লাসের', pl: 'ক্লাসসমূহ', add: 'নতুন ক্লাস যোগ করুন', kid: '', embed: '', empty: 'এই অধ্যায়ে এখনো কোনো ক্লাস নেই।', tip: 'ক্লাসে ভিডিও লিংক বসিয়ে “লাইভ” করলে শিক্ষার্থী দেখতে পাবে।' }
        };
        var PK = { 1: 'কোর্স', 2: 'বিষয়', 3: 'অধ্যায়' }; /* what the context card at each level describes */
        function api(m, p, b, pref) { return SMCL.api(m, p, b, pref); }
        function str(v) { return v == null ? '' : String(v); }
        function enc(v) { return encodeURIComponent(v); }
        function okUrl(v) { v = str(v).trim(); return v === '' || /^https?:\/\/\S+$/i.test(v); }
        function cnt(r, k) { var a = r && r[k]; return a && a[0] ? Number(a[0].count) || 0 : 0; }
        function fail(e) { toast(errMsg(e), 'error'); }
        function toLocal(iso) { return dhakaLocal(iso); } /* lecture unlock prefill in Dhaka time */
        function inp(n, l, v, ph, extra) { return '<label class="fld"><span>' + l + '</span><input name="' + n + '" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '></label>'; }
        function ico(id) { return '<svg><use href="#' + id + '"/></svg>'; }
        function parentId() { return E.lv === 1 ? E.cid : E.lv === 2 ? (E.sub && E.sub.id) : (E.chp && E.chp.id); }
        function toTop() { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (x) { window.scrollTo(0, 0); } }

 /* small inline icons the shared sprite does not have */
        var P = {
          chevR: '<path d="M9 6l6 6-6 6"/>', chevL: '<path d="M15 6l-6 6 6 6"/>', chevU: '<path d="M6 15l6-6 6 6"/>', chevD: '<path d="M6 9l6 6 6-6"/>',
          play: '<path d="M8 5.5v13l11-6.5z"/>',
          clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
          folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
          file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
          note: '<path d="M5 4h14v16H5z"/><path d="M8.5 9h7M8.5 13h7M8.5 17h4"/>',
          warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.4v.1"/>',
          grip: '<circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>',
          flow: '<path d="M5 12h14M13 6l6 6-6 6"/>'
        };
        function g(n, cls) { return '<svg viewBox="0 0 24 24"' + (cls ? ' class="' + cls + '"' : '') + ' aria-hidden="true">' + P[n] + '</svg>'; }
        function itemIcon(l) { return l === 1 ? ico('i-book') : l === 2 ? g('folder') : g('play', 'fi'); } /* icon of the things listed at level l */
        function chip(cls, icon, text, title) { return '<span class="se-chip' + (cls ? ' ' + cls : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + (icon || '') + esc(text) + '</span>'; }

 /* what kind of video link is this? drives the live hint in the form and the chip on each class */
        function vidKind(v) {
          v = str(v).trim();
          if (!v) return { cls: '', label: '', msg: 'YouTube (Unlisted), Facebook ভিডিও, Vimeo, Google Drive বা সরাসরি .mp4 লিংক বসান।' };
          if (!/^https?:\/\/\S+$/i.test(v)) return { cls: 'bad', label: '', msg: g('warn') + ' লিংক http:// বা https:// দিয়ে শুরু হতে হবে' };
          if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(v)) return { cls: 'ok', label: 'YouTube', msg: ico('i-check-circle') + ' YouTube লিংক — পেজের ভেতরেই ভিডিও চলবে' };
          if (/^https?:\/\/(www\.|player\.)?vimeo\.com\//i.test(v)) return { cls: 'ok', label: 'Vimeo', msg: ico('i-check-circle') + ' Vimeo লিংক — পেজের ভেতরেই ভিডিও চলবে' };
          if (/^https?:\/\/(www\.|m\.|web\.)?facebook\.com\/([^\/?#]+\/videos\/|watch\/?\?(.*&)?v=\d|video\.php\?(.*&)?v=\d|reel\/\d)/i.test(v)) return { cls: 'ok', label: 'Facebook', msg: ico('i-check-circle') + ' Facebook ভিডিও/লাইভ লিংক — পেজের ভেতরেই চলবে (ভিডিও “Public” থাকতে হবে)' };
          if (/^https?:\/\/(fb\.watch|(www\.|m\.|web\.)?facebook\.com\/(share|l\.php))/i.test(v)) return { cls: 'warn', label: 'Facebook (ছোট লিংক)', msg: g('warn') + ' Facebook-এর ছোট/শেয়ার লিংক পেজের ভেতরে চলবে না — ভিডিও খুলে পূর্ণ লিংক (…/videos/১২৩…) কপি করুন' };
          if (/^https?:\/\/drive\.google\.com\//i.test(v)) return { cls: 'ok', label: 'Drive', msg: ico('i-check-circle') + ' Google Drive লিংক — শেয়ারিং “লিংক আছে এমন যে কেউ” রাখুন' };
          if (/\.(mp4|webm|m4v)(\?|#|$)/i.test(v)) return { cls: 'ok', label: 'mp4', msg: ico('i-check-circle') + ' সরাসরি ভিডিও ফাইল — পেজের ভেতরেই চলবে' };
          return { cls: 'warn', label: 'অন্য লিংক', msg: g('warn') + ' এই লিংক পেজের ভেতরে চলবে না — শিক্ষার্থী “ভিডিও খুলুন” বাটন পাবে' };
        }

 /* small style block, only for this page */
        (function () {
          var s = document.createElement('style');
          s.textContent = [
 /* --- intro, stats, flow --- */
            '.se-flow{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:12px 0 0 14px}',
            '.se-flow span{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:99px;background:var(--s1);border:1px solid var(--ln);font-size:12.5px;font-weight:600;color:var(--tx)}',
            '.se-flow span svg{font-size:13px;color:var(--ac)}',
            '.se-flow>svg{font-size:14px;color:var(--mu)}',
            '.se-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:0 0 20px}',
            '.se-stat{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:20px;background:var(--s1);border:1px solid var(--ln)}',
            '.se-stat>i{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-size:18px;background:var(--tint);color:var(--ac)}',
            '.se-stat.ok>i{background:rgba(18,153,79,.12);color:#0e8a4b}.se-stat.warn>i{background:rgba(224,148,0,.14);color:var(--or)}',
            '.se-stat b{display:block;font-size:22px;font-weight:800;line-height:1.1;letter-spacing:-.02em}',
            '.se-stat span{display:block;font-size:12.5px;color:var(--mu);margin-top:2px}',
 /* --- course cards --- */
            '.se-cgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(290px,100%),1fr));gap:16px;margin:0 0 16px}',
            '.se-cc{display:flex;flex-direction:column;background:var(--s1);border:1px solid var(--ln);border-radius:24px;overflow:hidden;transition:border-color .22s,transform .22s,box-shadow .22s}',
            '.se-cc-open{display:flex;flex-direction:column;flex:1;text-align:left;background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer}',
            '.se-cover{position:relative;display:block;aspect-ratio:16/9;background:var(--s2);overflow:hidden}',
            '.se-cover img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .45s}',
            '.se-cover.ph{display:grid;place-items:center;background:linear-gradient(135deg,rgba(212,31,47,.16),rgba(24,20,32,.05));color:var(--ac);font-size:40px}',
            '.se-cc-b{display:flex;flex-direction:column;gap:9px;padding:14px 16px 6px}',
            '.se-cc-b .se-nm{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
            '.se-cc-f{display:flex;gap:8px;padding:10px 16px 16px}',
            '.se-cc-f .se-pri{flex:1}',
            '.abtn.se-pri{background:var(--tint);border-color:rgba(223,34,50,.4);color:var(--ac)}',
            '.abtn.se-pri:hover{background:rgba(223,34,50,.16)}',
            '.se-pill{position:absolute;top:10px;left:10px;display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:99px;font-size:12px;font-weight:700;background:rgba(255,255,255,.94);color:#55525f;box-shadow:0 2px 10px rgba(0,0,0,.14)}',
            '.se-pill::before{content:"";width:7px;height:7px;border-radius:50%;background:#a8a6b1}',
            '.se-pill.ok{color:#0e8a4b}.se-pill.ok::before{background:var(--ok)}.se-pill.dr{color:var(--or)}.se-pill.dr::before{background:#e09400}',
            '.se-pill.in{position:static;box-shadow:none;border:1px solid var(--ln2)}',
 /* --- stepper --- */
            '.se-steps{display:flex;align-items:center;gap:6px;margin:0 0 14px;overflow-x:auto;scrollbar-width:none;padding:2px 1px}',
            '.se-steps::-webkit-scrollbar{display:none}',
            '.se-step{flex:none;display:inline-flex;align-items:center;gap:8px;max-width:230px;min-height:36px;padding:0 14px;border-radius:99px;border:1px solid var(--ln);background:var(--s1);font:600 13px var(--ff);color:var(--tx);cursor:pointer;white-space:nowrap;transition:background .2s,border-color .2s}',
            '.se-step small{font-size:11px;font-weight:600;color:var(--mu)}',
            '.se-step .t{overflow:hidden;text-overflow:ellipsis}',
            '.se-step svg{font-size:15px;color:var(--ac)}',
            '.se-step:hover{border-color:rgba(223,34,50,.5);background:var(--tint)}',
            '.se-step.cur{background:var(--ac);border-color:var(--ac);color:#fff;cursor:default}',
            '.se-step.cur small{color:rgba(255,255,255,.82)}',
            '.se-sep{flex:none;color:#a8a6b1;font-size:14px}',
 /* --- context card --- */
            '.se-ctx{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding:16px 16px 16px 20px;margin:0 0 22px;border-radius:24px;background:var(--s1);border:1px solid var(--ln);overflow:hidden;box-shadow:0 14px 34px -26px rgba(40,24,50,.35)}',
            '.se-ctx::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--g2)}',
            '.se-bk{flex:none;width:40px;height:40px;border-radius:50%;border:1px solid var(--ln2);background:var(--s2);display:grid;place-items:center;font-size:18px;color:var(--tx);cursor:pointer;padding:0;transition:background .2s,border-color .2s,color .2s}',
            '.se-bk:hover{background:var(--tint);border-color:rgba(223,34,50,.5);color:var(--ac)}',
            '.se-ctx .se-th{width:112px;height:63px;border-radius:14px}',
            '.se-ctx-b{flex:1;min-width:190px}',
            '.se-kind{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:var(--ac)}',
            '.se-ctx h3{margin:2px 0 9px;font-size:clamp(18px,2.4vw,22px);font-weight:700;line-height:1.3;letter-spacing:-.01em;overflow-wrap:anywhere}',
            '.se-prog{height:6px;border-radius:99px;background:var(--s3);overflow:hidden;margin-top:11px}',
            '.se-prog i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#12994f,#38c47c);transition:width .45s}',
 /* --- list header --- */
            '.se-lh{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0 0 12px}',
            '.se-lh h3{margin:0;display:flex;align-items:center;gap:8px;font-size:17px;font-weight:700}',
            '.se-lh h3 em{font-style:normal;font-size:12.5px;font-weight:700;padding:2px 10px;border-radius:99px;background:var(--s3);color:var(--mu)}',
            '.se-hint{flex:1;min-width:150px;color:var(--mu);font-size:12.5px}',
            '.se-lh .rb{margin-left:auto}',
 /* --- rows --- */
            '.se-list{display:grid;gap:10px;margin:0 0 14px}',
            '.se-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"mv open act";align-items:center;gap:8px 12px;padding:10px 12px 10px 8px;background:var(--s1);border:1px solid var(--ln);border-radius:20px;transition:border-color .2s,box-shadow .2s,background .2s}',
            '.se-row.drag{opacity:.4}',
            '.se-row.over{border-color:var(--ac);box-shadow:0 -3px 0 0 var(--ac)}',
            '.se-row.warn{border-color:rgba(209,31,53,.38);background:linear-gradient(90deg,rgba(209,31,53,.06),var(--s1) 45%)}',
            '.se-mv{grid-area:mv;display:flex;align-items:center;gap:2px}',
            '.se-grip{width:18px;display:grid;place-items:center;color:#a8a6b1;cursor:grab;font-size:18px;user-select:none}',
            '.se-ar{display:flex;flex-direction:column;gap:3px}',
            '.se-ar button{width:28px;height:22px;display:grid;place-items:center;padding:0;border:1px solid var(--ln2);background:var(--s2);border-radius:8px;font-size:14px;color:var(--tx);cursor:pointer;transition:background .2s,border-color .2s,color .2s}',
            '.se-ar button:hover:not(:disabled){background:var(--tint);border-color:rgba(223,34,50,.5);color:var(--ac)}',
            '.se-ar button:disabled{opacity:.3;cursor:default}',
            '.se-open{grid-area:open;min-width:0;display:flex;align-items:center;gap:12px;background:none;border:0;padding:0;text-align:left;font:inherit;color:var(--tx);cursor:pointer}',
            '.se-no{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--s2);border:1px solid var(--ln2);font-size:12.5px;font-weight:700;color:var(--mu)}',
            '.se-th{position:relative;flex:none;width:96px;height:54px;border-radius:12px;background:var(--s2);border:1px solid var(--ln);display:grid;place-items:center;overflow:hidden;color:var(--mu)}',
            '.se-th img{width:100%;height:100%;object-fit:cover;display:block}',
            '.se-th svg{font-size:22px}',
            '.se-th.ph{background:linear-gradient(135deg,rgba(212,31,47,.14),rgba(24,20,32,.04));color:var(--ac)}',
            '.se-pl{position:absolute;right:6px;bottom:6px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:rgba(10,10,14,.62);color:#fff}',
            '.se-pl svg{font-size:11px}',
            '.se-tx{min-width:0;display:flex;flex-direction:column;gap:6px}',
            '.se-nm{display:block;font-weight:600;font-size:15.5px;line-height:1.35;overflow-wrap:anywhere}',
            '.se-go{margin-left:auto;flex:none;color:#a8a6b1;font-size:18px;transition:color .2s,transform .2s}',
            '.se-open:hover .se-go{color:var(--ac);transform:translateX(2px)}',
            '.se-chips{display:flex;flex-wrap:wrap;gap:6px}',
            '.se-chip{display:inline-flex;align-items:center;gap:5px;min-height:22px;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:600;background:var(--s2);color:#55525f;white-space:nowrap}',
            '.se-chip svg{font-size:12px}',
            '.se-chip.ok{background:rgba(18,153,79,.12);color:#0e8a4b}.se-chip.warn{background:rgba(224,148,0,.14);color:var(--or)}',
            '.se-chip.bad{background:rgba(209,31,53,.1);color:#b81d29}.se-chip.info{background:rgba(31,111,214,.1);color:var(--bl)}',
 /* --- row actions --- */
            '.se-acts{grid-area:act;display:flex;align-items:center;justify-content:flex-end;gap:6px}',
            '.se-ib{width:38px;height:38px;display:grid;place-items:center;padding:0;border-radius:50%;border:1px solid var(--ln2);background:var(--s2);font-size:16px;color:var(--tx);cursor:pointer;transition:background .2s,border-color .2s,color .2s}',
            '.se-ib:hover{background:var(--tint);border-color:rgba(223,34,50,.5);color:var(--ac)}',
            '.se-ib.del{color:#d11f35}.se-ib.del:hover{background:rgba(209,31,53,.12);border-color:rgba(209,31,53,.5);color:#a3121f}',
            '.se-sw{display:inline-flex;align-items:center;gap:8px;min-height:38px;padding:0 13px 0 8px;border-radius:99px;border:1px solid var(--ln2);background:var(--s2);font:600 12.5px var(--ff);color:var(--mu);cursor:pointer;transition:background .2s,border-color .2s,color .2s}',
            '.se-sw i{position:relative;flex:none;width:30px;height:18px;border-radius:99px;background:#c9c7d1;transition:background .2s}',
            '.se-sw i::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}',
            '.se-sw.on{background:rgba(18,153,79,.12);border-color:rgba(18,153,79,.4);color:#0e8a4b}',
            '.se-sw.on i{background:var(--ok)}.se-sw.on i::after{transform:translateX(12px)}',
 /* --- add tile, empty, skeleton, note --- */
            '.se-add{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:62px;border:2px dashed rgba(24,20,32,.2);border-radius:20px;background:transparent;color:var(--mu);font:600 14.5px var(--ff);cursor:pointer;transition:border-color .2s,background .2s,color .2s}',
            '.se-add:hover{border-color:var(--ac);background:var(--tint);color:var(--ac)}',
            '.se-add svg{font-size:18px}',
            '.se-empty{display:grid;justify-items:center;gap:10px;text-align:center;padding:34px 20px;margin:0 0 14px;border:2px dashed rgba(24,20,32,.16);border-radius:24px;background:var(--s1)}',
            '.se-empty .ic{width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:var(--tint);color:var(--ac);font-size:28px}',
            '.se-empty b{font-size:17px}.se-empty p{margin:0 0 6px;max-width:380px;color:var(--mu);font-size:13.5px}',
            '.se-note{display:flex;gap:10px;align-items:flex-start;margin:6px 0 0;padding:12px 14px;border-radius:16px;background:var(--tint);color:var(--tx);font-size:13.5px;line-height:1.55}',
            '.se-note svg{flex:none;margin-top:3px;font-size:16px;color:var(--ac)}',
            '.se-sk{display:block;background:linear-gradient(90deg,var(--s2) 25%,var(--s3) 37%,var(--s2) 63%);background-size:400% 100%;animation:se-sh 1.3s ease infinite;border-radius:10px}',
            '@keyframes se-sh{0%{background-position:100% 50%}100%{background-position:0 50%}}',
            '.se-skrow{display:flex;align-items:center;gap:12px;padding:12px;background:var(--s1);border:1px solid var(--ln);border-radius:20px}',
            '.se-skrow>span:last-child{flex:1;display:grid;gap:9px}',
            '.se-state{display:grid;justify-items:center;gap:12px;text-align:center;padding:34px 20px;border-radius:24px;background:var(--s1);border:1px solid var(--ln);color:var(--mu)}',
            '@keyframes se-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
            '.se-anim .se-row,.se-anim .se-cc,.se-anim .se-stat{animation:se-in .34s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*35ms)}',
            '.se button:focus-visible,.se-form :focus-visible{outline:2px solid var(--ac);outline-offset:2px}',
            '@media(hover:hover){.se-cc:hover{border-color:rgba(223,34,50,.5);transform:translateY(-3px);box-shadow:0 22px 40px -26px rgba(223,34,50,.55)}.se-cc:hover .se-cover img{transform:scale(1.04)}.se-row:hover{border-color:rgba(223,34,50,.4);box-shadow:0 14px 28px -22px rgba(212,31,47,.6)}}',
 /* --- add / edit form --- */
            '.se-path{display:flex;align-items:center;gap:8px;margin:-8px 0 16px;font-size:12.5px;color:var(--mu)}',
            '.se-path svg{font-size:14px;color:var(--ac)}.se-path span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
            '.se-fs{margin:0 0 14px;padding:14px 16px 2px;border:1px solid var(--ln);border-radius:20px;background:rgba(24,20,32,.02)}',
            '.se-fh{display:flex;align-items:center;gap:10px;margin:0 0 12px;font-size:14px;font-weight:700;color:var(--tx)}',
            '.se-fh>i{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--tint);color:var(--ac);font-size:14px;font-style:normal}',
            '.se-fh small{margin-left:auto;font-size:12px;font-weight:500;color:var(--mu)}',
            'details.se-fs>summary{list-style:none;cursor:pointer;margin:0 0 12px}',
            'details.se-fs>summary::-webkit-details-marker{display:none}',
            'details.se-fs>summary .se-chev{margin-left:8px;font-size:16px;color:var(--mu);transition:transform .2s}',
            'details.se-fs[open]>summary .se-chev{transform:rotate(180deg)}',
            'details.se-fs:not([open]){padding-bottom:14px}details.se-fs:not([open])>summary{margin-bottom:0}',
            '.se-fs .img-uploader{border:0;padding:0;background:none;margin-bottom:14px}',
            '.se-fs.nohd .img-uploader-header{display:none}',
            '.se-g2{display:grid;grid-template-columns:minmax(0,1fr) 112px;gap:0 12px}',
            '.se-inw{position:relative}',
            '.se-inw>svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);font-size:18px;color:var(--mu);pointer-events:none}',
            '.se-inw>input{padding-left:42px!important}',
            '.se-det{display:flex;align-items:flex-start;gap:6px;margin-top:8px;font-size:12.5px;line-height:1.5;color:var(--mu)}',
            '.se-det svg{margin-top:2px;font-size:14px}',
            '.se-det.ok{color:#0e8a4b}.se-det.warn{color:var(--or)}.se-det.bad{color:#b81d29}',
            '.se-seg{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 14px}',
            '.se-opt{position:relative;display:block;cursor:pointer}',
            '.se-opt input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}',
            '.se-optb{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:18px;border:1.5px solid var(--ln2);background:var(--s1);transition:border-color .2s,background .2s}',
            '.se-optb i{flex:none;width:18px;height:18px;border-radius:50%;border:2px solid #c0bec8}',
            '.se-optb b{display:block;font-size:14.5px}.se-optb small{display:block;margin-top:1px;font-size:12px;color:var(--mu)}',
            '.se-opt input:checked+.se-optb{border-color:var(--ac);background:var(--tint)}',
            '.se-opt input:checked+.se-optb i{border-color:var(--ac);background:radial-gradient(circle,var(--ac) 42%,transparent 48%)}',
            '.se-opt.pub input:checked+.se-optb{border-color:var(--ok);background:rgba(18,153,79,.09)}',
            '.se-opt.pub input:checked+.se-optb i{border-color:var(--ok);background:radial-gradient(circle,var(--ok) 42%,transparent 48%)}',
            '.se-opt input:focus-visible+.se-optb{outline:2px solid var(--ac);outline-offset:2px}',
 /* --- top back bar, subject / chapter cards, class thumbnails --- */
            '.se-back{display:inline-flex;align-items:center;gap:2px;margin:0 0 10px -4px;padding:8px 10px 8px 4px;min-height:40px;border:0;background:none;box-shadow:none;font:700 15px var(--ff);color:var(--ac);cursor:pointer;border-radius:10px}',
            '.se-back svg{font-size:22px}',
            '.se-back:hover{background:var(--tint)}',
            '.se-kind small{font-size:12px;font-weight:500;color:var(--mu);overflow-wrap:anywhere}',
            '.se-sc.drag{opacity:.4}.se-sc.over{border-color:var(--ac);box-shadow:0 0 0 3px rgba(223,34,50,.18)}',
            '.se-sc .se-cc-f{align-items:center;gap:4px;padding:8px 10px 12px 12px}',
            '.se-nob{position:absolute;top:10px;left:10px;min-width:28px;height:28px;padding:0 8px;border-radius:99px;display:grid;place-items:center;background:rgba(255,255,255,.94);color:#55525f;font-size:12.5px;font-weight:700;box-shadow:0 2px 10px rgba(0,0,0,.14)}',
            '.se-dur{position:absolute;right:5px;bottom:5px;padding:1px 6px;border-radius:6px;background:rgba(10,10,14,.72);color:#fff;font-size:10.5px;font-weight:600;line-height:1.5}',
            '.se-th.ph svg{font-size:20px;margin-bottom:10px}',
            '.se-sc .se-ib{border-color:transparent;background:transparent}.se-sc .se-ib:hover:not(:disabled){background:var(--tint);color:var(--ac)}.se-sc .se-ib.del{color:#d11f35}',
            '.se-nob.s{top:5px;left:5px;min-width:20px;height:20px;padding:0 6px;font-size:11px}',
            '.se-row.se-lr{display:flex;align-items:center;gap:12px;padding:10px 12px}',
            '.se-lr .se-th{width:112px;height:63px;border-radius:12px}',
            '.se-lr .se-open{flex:1;min-width:0}',
            '.se-lr .se-acts{flex:none;gap:2px}',
            '.se-lr .se-ib{border-color:transparent;background:transparent}',
            '.se-lr .se-ib:hover:not(:disabled){background:var(--tint);border-color:rgba(223,34,50,.4);color:var(--ac)}',
            '.se-lr .se-ib.del{color:#d11f35}',
            '.se-lr .se-sw{margin-right:6px}',
 /* --- small screens --- */
            '@media(max-width:640px){',
            '.se-stats{gap:8px}.se-stat{padding:11px 12px;gap:0;flex-direction:column;align-items:flex-start;border-radius:18px}.se-stat>i{display:none}.se-stat b{font-size:20px}',
            '.se-cgrid{grid-template-columns:1fr}',
            '.se-step{max-width:170px}',
            '.se-sc .se-cc-b{padding:12px 14px 4px}.se-sc .se-cc-f{padding:6px 8px 10px 10px}.se-sc .se-ib{width:36px;height:36px}',
            '.se-ctx{padding:14px 14px 14px 18px;gap:12px;border-radius:22px}.se-ctx .se-th{width:96px;height:54px;border-radius:12px}.se-ctx-b{min-width:0;flex-basis:calc(100% - 120px)}',
            '.se-row{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"open open" "mv act";gap:10px 0;padding:12px}',
            '.se-grip{display:none}',
            '.se-mv,.se-acts{padding-top:10px;border-top:1px dashed var(--ln2)}',
            '.se-ar{flex-direction:row;gap:8px}.se-ar button{width:44px;height:38px;font-size:16px;border-radius:12px}',
            '.se-th{width:80px;height:45px}',
            '.se-lr{flex-wrap:wrap;gap:6px 0;padding:10px 10px 6px 12px}',
            '.se-lr .se-open{flex-basis:100%}',
            '.se-lr .se-th{width:96px;height:54px}',
            '.se-lr .se-acts{flex-basis:100%;width:100%;padding:4px 0 0;border-top:1px solid var(--ln)}',
            '.se-lr .se-sw{margin-right:auto;min-height:34px}',
            '.se-lr .se-ib{width:38px;height:38px}',
            '}'
          ].join('\n');
          document.head.appendChild(s);
        })();

 /* load */
        X.pull = function () {
          E.cload = true; E.err = false;
          return api('GET', '/rest/v1/courses?select=id,title,thumbnail,status,subjects(count)&order=sort,title').then(function (r) {
            E.courses = r || []; E.cok = true;
          }).catch(function (e) { E.err = true; fail(e); }).then(function () { E.cload = false; E.anim = true; if (curMod === 'secedit') renderMain(); });
        };
        X.reset = function () { E.cok = false; E.cload = false; E.err = false; E.courses = []; E.items = []; E.lv = 0; E.cid = ''; E.course = E.sub = E.chp = null; };
        function loadItems() {
          var c = LV[E.lv]; if (!c) return Promise.resolve();
          E.iload = true; E.err = false; E.items = [];
          var url = '/rest/v1/' + c.tbl + '?select=*' + (c.embed ? ',' + c.embed : '') + '&' + c.par + '=eq.' + enc(parentId()) + '&order=sort,title';
          return api('GET', url).then(function (r) { E.items = r || []; }).catch(function (e) { E.err = true; fail(e); }).then(function () { E.iload = false; E.anim = true; if (curMod === 'secedit') renderMain(); });
        }
        function find(id) { return E.items.filter(function (x) { return x.id === id; })[0] || null; }

 /* navigation */
        function openCourse(id) { var c = E.courses.filter(function (x) { return x.id === id; })[0]; if (!c) return; E.cid = id; E.course = c; E.sub = E.chp = null; E.lv = 1; loadItems(); renderMain(); toTop(); }
        function openSub(id) { var s = find(id); if (!s) return; E.sub = s; E.chp = null; E.lv = 2; loadItems(); renderMain(); toTop(); }
        function openChp(id) { var s = find(id); if (!s) return; E.chp = s; E.lv = 3; loadItems(); renderMain(); toTop(); }
        function goLv(n) {
          if (n === 0) { E.lv = 0; E.sub = E.chp = null; E.items = []; E.cok = false; renderMain(); toTop(); return; }
          if (n === 1) { E.lv = 1; E.sub = E.chp = null; loadItems(); renderMain(); toTop(); return; }
          if (n === 2) { E.lv = 2; E.chp = null; loadItems(); renderMain(); toTop(); }
        }

 /* ordering: renumber all siblings 1..n and save only the ones that changed */
        function reorder(ids) {
          var c = LV[E.lv], by = {}, jobs = [];
          E.items.forEach(function (x) { by[x.id] = x; });
          var next = ids.map(function (id) { return by[id]; }).filter(Boolean);
          next.forEach(function (x, i) { if (Number(x.sort) !== i + 1) { x.sort = i + 1; jobs.push(api('PATCH', '/rest/v1/' + c.tbl + '?id=eq.' + enc(x.id), { sort: i + 1 }, 'return=minimal')); } });
          E.items = next; renderMain();
          if (!jobs.length) return;
          E.busy = true;
          Promise.all(jobs).then(function () { toast('ক্রম সেভ হয়েছে'); }).catch(function (e) { fail(e); loadItems(); }).then(function () { E.busy = false; });
        }
        function move(id, d) {
          var ids = E.items.map(function (x) { return x.id; }), i = ids.indexOf(id), j = i + d;
          if (i < 0 || j < 0 || j >= ids.length) return;
          ids.splice(j, 0, ids.splice(i, 1)[0]); reorder(ids);
        }

 /* add / edit form (subject, chapter or class) */
        function pathLine() {
          var p = [E.course && E.course.title, E.sub && E.sub.title, E.chp && E.chp.title].slice(0, E.lv).filter(Boolean);
          return '<div class="se-path">' + g('folder') + '<span>' + p.map(esc).join(' › ') + '</span></div>';
        }
        function fsHead(icon, title, small) { return '<span class="se-fh"><i>' + icon + '</i>' + title + (small ? '<small>' + small + '</small>' : '') + '</span>'; }
        X.edit = function (id) {
          var c = LV[E.lv], r = id ? find(id) : null; if (id && !r) return;
          var lec = E.lv === 3, nextSort = E.items.reduce(function (a, x) { return Math.max(a, Number(x.sort) || 0); }, 0) + 1;
          var banner = renderImgUploaderHtml({ id: 'se-bn', label: 'ব্যানার ছবি', hint: 'ছবি আপলোড অথবা লিংক', currentUrl: r ? str(r.banner_url) : '', fieldName: 'banner' });
          var h = '<form id="f-se" class="se-form">' + pathLine()
            + '<div class="se-fs">' + fsHead(ico('i-edit'), 'মূল তথ্য')
            + '<div class="se-g2">' + inp('title', c.one + ' নাম', r ? r.title : '', '', ' required maxlength="200"')
            + inp('sort', 'ক্রম নং', r ? r.sort : nextSort, '', ' type="number" min="0" step="1" inputmode="numeric" title="কত নম্বরে দেখাবে"') + '</div></div>';
          if (lec) {
            h += '<div class="se-fs">' + fsHead(g('play', 'fi'), 'ভিডিও ও রিসোর্স')
              + '<label class="fld"><span>ক্লাসের ভিডিও লিংক</span><div class="se-inw">' + ico('i-link') + '<input name="url" value="' + esc(r ? str(r.youtube_url) : '') + '" placeholder="YouTube লিংক" inputmode="url" autocomplete="off"></div><div class="se-det" id="se-det"></div></label>'
              + '<label class="fld"><span>PDF নোটের লিংক <small style="color:var(--mu);font-weight:400">(ঐচ্ছিক)</small></span><div class="se-inw">' + g('file') + '<input name="pdf" value="' + esc(r ? str(r.pdf_url) : '') + '" placeholder="https://" inputmode="url" autocomplete="off"></div></label>'
              + '<label class="fld"><span>নোট <small style="color:var(--mu);font-weight:400">(ঐচ্ছিক)</small></span><textarea name="notes" rows="3" placeholder="নোট">' + esc(r ? str(r.notes) : '') + '</textarea></label></div>'
              + '<div class="se-fs">' + fsHead(g('clock'), 'সময়সূচি', 'ঐচ্ছিক')
              + '<div class="f-grid two">'
              + inp('min', 'সময় (মিনিট)', r && r.duration_min ? r.duration_min : '', '', ' type="number" min="0" step="1" inputmode="numeric"')
              + inp('unlock', 'আনলক হওয়ার সময়', toLocal(r && r.unlock_at), '', ' type="datetime-local"') + '</div>'
              + '</div>'
              + '<details class="se-fs nohd"' + (r && r.banner_url ? ' open' : '') + '><summary class="se-fh"><i>' + ico('i-image') + '</i>ব্যানার ছবি<small>ঐচ্ছিক</small><span class="se-chev">' + g('chevD') + '</span></summary>' + banner + '</details>'
              + '<div class="se-fs">' + fsHead(ico('i-eye'), 'স্ট্যাটাস')
              + '<div class="se-seg" role="radiogroup" aria-label="স্ট্যাটাস">'
              + '<label class="se-opt pub"><input type="radio" name="status" value="published"' + (r && r.status === 'published' ? ' checked' : '') + '><span class="se-optb"><i></i><span><b>লাইভ</b><small>শিক্ষার্থী দেখবে</small></span></span></label>'
              + '<label class="se-opt"><input type="radio" name="status" value="draft"' + (!r || r.status !== 'published' ? ' checked' : '') + '><span class="se-optb"><i></i><span><b>ড্রাফট</b><small>শুধু অ্যাডমিন দেখবে</small></span></span></label>'
              + '</div></div>';
          } else {
            h += '<div class="se-fs nohd">' + fsHead(ico('i-image'), 'ব্যানার ছবি', 'ঐচ্ছিক') + banner + '</div>';
          }
          h += '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button></form>';
          openModal(r ? c.noun + ' এডিট' : c.add, h, function (box) {
            setupImgUploaderEvents(box, 'se-bn', function () { });
            var vu = $('input[name=url]', box), vd = $('#se-det', box);
            if (vu && vd) {
              var hint = function () { var k = vidKind(vu.value); vd.className = 'se-det ' + k.cls; vd.innerHTML = k.msg; };
              vu.addEventListener('input', hint); hint();
            }
            $('#f-se', box).onsubmit = function (ev) {
              ev.preventDefault(); var f = ev.target, b = f.querySelector('button[type=submit]');
              var title = f.elements.title.value.trim(), banner = f.elements.banner.value.trim(), sort = Math.round(Number(toEnNum(f.elements.sort.value)));
              if (!title) return toast('নাম লিখুন', 'error');
              if (!okUrl(banner)) return toast('ব্যানারের লিংক http:// বা https:// দিয়ে শুরু হতে হবে', 'error');
              if (!isFinite(sort) || sort < 0) return toast('ক্রম একটি সংখ্যা হতে হবে', 'error');
              var body = { title: title, banner_url: banner || null, sort: sort };
              if (lec) {
                var url = f.elements.url.value.trim(), pdf = f.elements.pdf.value.trim(), mn = Math.round(Number(toEnNum(f.elements.min.value)));
                if (!okUrl(url) || !okUrl(pdf)) return toast('ভিডিও ও PDF লিংক http:// বা https:// দিয়ে শুরু হতে হবে', 'error');
                body.youtube_url = url || null; body.pdf_url = pdf || null; body.notes = f.elements.notes.value.trim() || null;
                body.duration_min = isFinite(mn) && mn > 0 ? mn : null;
                body.unlock_at = dhakaIso(f.elements.unlock.value); /* Dhaka time, like the coupon expiry */
                body.status = f.elements.status.value === 'published' ? 'published' : 'draft';
              }
              if (!r) { body[c.par] = parentId(); if (E.lv === 1) body.subtitle = '{n}টি অধ্যায়'; }
              b.disabled = true;
              api(r ? 'PATCH' : 'POST', '/rest/v1/' + c.tbl + (r ? '?id=eq.' + enc(r.id) : ''), body, 'return=minimal').then(function () {
                closeModal(); toast(r ? 'সেভ হয়েছে' : c.noun + ' যোগ হয়েছে');
                if (lec && body.status === 'published' && !body.youtube_url) toast('লাইভ আছে কিন্তু ভিডিও লিংক নেই — শিক্ষার্থী ভিডিও দেখবে না', 'error');
                loadItems();
              }).catch(function (e) { b.disabled = false; fail(e); });
            };
          });
        };
        X.del = function (id) {
          var c = LV[E.lv], r = find(id); if (!r) return;
          var k = c.embed ? cnt(r, c.embed.split('(')[0]) : 0;
          confirmDelete(r.title + (k ? ' (ভেতরের ' + bn(k) + 'টি ' + c.kid + 'সহ)' : ''), function () {
            api('DELETE', '/rest/v1/' + c.tbl + '?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              E.items = E.items.filter(function (x) { return x.id !== id; }); renderMain(); toast(c.noun + ' মুছে ফেলা হয়েছে');
            }).catch(fail);
          });
        };
        X.live = function (id) {
          var r = find(id); if (!r || E.busy) return; var to = r.status === 'published' ? 'draft' : 'published';
          E.busy = true;
          api('PATCH', '/rest/v1/lectures?id=eq.' + enc(id), { status: to }, 'return=minimal').then(function () {
            r.status = to; renderMain(); toast(to === 'published' ? 'ক্লাস লাইভ হয়েছে' : 'ক্লাস ড্রাফটে গেছে');
          }).catch(fail).then(function () { E.busy = false; });
        };
        X.cbanner = function (id) {
          var c = E.courses.filter(function (x) { return x.id === id; })[0]; if (!c) return;
          openModal('কোর্সের ব্যানার', '<form id="f-sec" class="se-form"><div class="se-path">' + ico('i-cap') + '<span>' + esc(c.title) + '</span></div>'
            + '<div class="se-fs">' + renderImgUploaderHtml({ id: 'se-cb', label: 'কোর্সের ব্যানার', hint: 'ওয়েবসাইটের কোর্স কার্ডেও ব্যবহার হতে পারে', currentUrl: str(c.thumbnail), fieldName: 'banner' }) + '</div>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button></form>', function (box) {
              setupImgUploaderEvents(box, 'se-cb', function () { });
              $('#f-sec', box).onsubmit = function (ev) {
                ev.preventDefault(); var f = ev.target, v = f.elements.banner.value.trim(), b = f.querySelector('button[type=submit]');
                if (!okUrl(v)) return toast('লিংক http:// বা https:// দিয়ে শুরু হতে হবে', 'error');
                b.disabled = true;
                api('PATCH', '/rest/v1/courses?id=eq.' + enc(id), { thumbnail: v || null }, 'return=minimal').then(function () {
                  c.thumbnail = v || null; closeModal(); renderMain(); toast('ব্যানার সেভ হয়েছে');
                }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };

 /* page pieces */
        function thumb(url, ph, extra) {
          var has = url && okUrl(url);
          return '<span class="se-th' + (has ? '' : ' ph') + '">' + (has ? '<img src="' + esc(url) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' + (extra || '') : ph) + '</span>';
        }
        function backBtn() { return '<button type="button" class="se-back" data-se="lv" data-id="' + (E.lv - 1) + '">' + g('chevL') + '<span>পেছনে</span></button>'; }
        function statusKinds() {
          var live = 0, nolink = 0;
          E.items.forEach(function (x) { if (x.status === 'published') { live++; if (!x.youtube_url) nolink++; } });
          return { live: live, draft: E.items.length - live, nolink: nolink };
        }
        function ctxCard() {
          var l = E.lv, par = l === 1 ? E.course : l === 2 ? E.sub : E.chp;
          var url = l === 1 ? par.thumbnail : par.banner_url;
          var pIcon = l === 1 ? ico('i-cap') : l === 2 ? ico('i-book') : g('folder');
          var c = LV[l], chips = '', bar = '';
          if (!E.iload && !E.err) {
            if (l < 3) chips += chip('', l === 1 ? ico('i-book') : g('folder'), bn(E.items.length) + 'টি ' + c.noun);
            else {
              var k = statusKinds();
              chips += chip('', g('play', 'fi'), bn(E.items.length) + 'টি ক্লাস') + (k.live ? chip('ok', '', bn(k.live) + 'টি লাইভ') : '') + (k.draft ? chip('', '', bn(k.draft) + 'টি ড্রাফট') : '')
                + (k.nolink ? chip('bad', g('warn'), bn(k.nolink) + 'টি লাইভ ক্লাসে ভিডিও নেই') : '');
            }
          }
          return '<section class="se-ctx">'
            + thumb(url, pIcon)
            + '<div class="se-ctx-b"><div class="se-kind">' + PK[l] + (l > 1 ? '<small>· ' + [E.course.title, E.sub && E.sub.title].slice(0, l - 1).filter(Boolean).map(esc).join(' › ') + '</small>' : '') + '</div><h3>' + esc(par.title) + '</h3><div class="se-chips">' + chips + '</div>' + bar + '</div>'
            + (l === 1 ? '<button type="button" class="abtn sm" data-se="cbanner" data-id="' + esc(E.cid) + '">' + ico('i-image') + 'ব্যানার বদলান</button>' : '') + '</section>';
        }
        function courseCard(c, i) {
          var pub = c.status === 'published', n = cnt(c, 'subjects'), has = c.thumbnail && okUrl(c.thumbnail);
          return '<article class="se-cc" style="--i:' + Math.min(i, 10) + '"><button type="button" class="se-cc-open" data-se="course" data-id="' + esc(c.id) + '">'
            + '<span class="se-cover' + (has ? '' : ' ph') + '">' + (has ? '<img src="' + esc(c.thumbnail) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : ico('i-cap')) + '<span class="se-pill ' + (pub ? 'ok' : 'dr') + '">' + (pub ? 'চালু' : 'ড্রাফট') + '</span></span>'
            + '<span class="se-cc-b"><span class="se-nm">' + esc(c.title) + '</span><span class="se-chips">' + chip('', ico('i-book'), bn(n) + 'টি বিষয়') + '</span></span></button>'
            + '<div class="se-cc-f"><button type="button" class="abtn sm" data-se="cbanner" data-id="' + esc(c.id) + '">' + ico('i-image') + 'ব্যানার</button>'
            + '<button type="button" class="abtn sm se-pri" data-se="course" data-id="' + esc(c.id) + '">কনটেন্ট সাজান' + g('chevR') + '</button></div></article>';
        }
        function lecChips(x) {
          var h = '', live = x.status === 'published', vk = vidKind(x.youtube_url);
          if (!x.youtube_url) h += chip(live ? 'bad' : 'warn', g('warn'), 'ভিডিও লিংক নেই');
          else h += chip(vk.cls === 'ok' ? 'ok' : 'warn', g('play', 'fi'), vk.label || 'ভিডিও', vk.cls === 'ok' ? '' : 'এই লিংক পেজের ভেতরে চলবে না — “ভিডিও খুলুন” বাটন দেখাবে');
          if (x.unlock_at && new Date(x.unlock_at) > new Date()) h += chip('warn', ico('i-lock'), 'আনলক ' + new Date(x.unlock_at).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }));
          return h;
        }
        function subCard(x, i, n) {
          var c = LV[E.lv], k = cnt(x, c.embed.split('(')[0]), has = x.banner_url && okUrl(x.banner_url);
          return '<article class="se-cc se-sc" draggable="true" data-sid="' + esc(x.id) + '" style="--i:' + Math.min(i, 10) + '"><button type="button" class="se-cc-open" data-se="' + (E.lv === 1 ? 'sub' : 'chp') + '" data-id="' + esc(x.id) + '">'
            + '<span class="se-cover' + (has ? '' : ' ph') + '">' + (has ? '<img src="' + esc(x.banner_url) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : itemIcon(E.lv)) + '<span class="se-nob">' + bn(x.sort) + '</span></span>'
            + '<span class="se-cc-b"><span class="se-nm">' + esc(x.title) + '</span><span class="se-chips">' + chip(k ? '' : 'warn', E.lv === 1 ? g('folder') : g('play', 'fi'), k ? bn(k) + 'টি ' + c.kid : 'এখনো খালি') + '</span></span></button>'
            + '<div class="se-cc-f"><button type="button" class="se-ib" data-se="up" data-id="' + esc(x.id) + '" aria-label="আগে সরান" title="আগে সরান"' + (i === 0 ? ' disabled' : '') + '>' + g('chevL') + '</button>'
            + '<button type="button" class="se-ib" data-se="down" data-id="' + esc(x.id) + '" aria-label="পরে সরান" title="পরে সরান"' + (i === n - 1 ? ' disabled' : '') + '>' + g('chevR') + '</button><span style="flex:1"></span>'
            + '<button type="button" class="se-ib" data-se="edit" data-id="' + esc(x.id) + '" aria-label="এডিট" title="এডিট">' + ico('i-edit') + '</button>'
            + '<button type="button" class="se-ib del" data-se="del" data-id="' + esc(x.id) + '" aria-label="মুছুন" title="মুছুন">' + ico('i-trash') + '</button></div></article>';
        }
        function itemRow(x, i, n) {
          if (E.lv < 3) return subCard(x, i, n);
          var live = x.status === 'published', has = x.banner_url && okUrl(x.banner_url);
          var th = '<span class="se-th' + (has ? '' : ' ph') + '">' + (has ? '<img src="' + esc(x.banner_url) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : g('play', 'fi')) + '<span class="se-nob s">' + bn(x.sort) + '</span>' + (x.duration_min ? '<span class="se-dur">' + bn(x.duration_min) + ' মিনিট</span>' : '') + '</span>';
          return '<div class="se-row se-lr' + (live && !x.youtube_url ? ' warn' : '') + '" draggable="true" data-sid="' + esc(x.id) + '" style="--i:' + Math.min(i, 10) + '">'
            + '<button type="button" class="se-open" data-se="edit" data-id="' + esc(x.id) + '">' + th
            + '<span class="se-tx"><span class="se-nm">' + esc(x.title) + '</span><span class="se-chips">' + lecChips(x) + '</span></span></button>'
            + '<div class="se-acts">'
            + '<button type="button" class="se-sw' + (live ? ' on' : '') + '" role="switch" aria-checked="' + (live ? 'true' : 'false') + '" data-se="live" data-id="' + esc(x.id) + '"><i></i>' + (live ? 'লাইভ' : 'ড্রাফট') + '</button>'
            + '<button type="button" class="se-ib" data-se="up" data-id="' + esc(x.id) + '" aria-label="উপরে সরান" title="উপরে"' + (i === 0 ? ' disabled' : '') + '>' + g('chevU') + '</button>'
            + '<button type="button" class="se-ib" data-se="down" data-id="' + esc(x.id) + '" aria-label="নিচে সরান" title="নিচে"' + (i === n - 1 ? ' disabled' : '') + '>' + g('chevD') + '</button>'
            + '<button type="button" class="se-ib" data-se="edit" data-id="' + esc(x.id) + '" aria-label="এডিট" title="এডিট">' + ico('i-edit') + '</button>'
            + '<button type="button" class="se-ib del" data-se="del" data-id="' + esc(x.id) + '" aria-label="মুছুন" title="মুছুন">' + ico('i-trash') + '</button></div></div>';
        }
        function skRows(n) {
          var h = '';
          for (var i = 0; i < n; i++) h += '<div class="se-skrow"><span class="se-sk" style="width:88px;height:56px"></span><span><span class="se-sk" style="width:' + (62 - i * 9) + '%;height:14px"></span><span class="se-sk" style="width:34%;height:11px"></span></span></div>';
          return '<div class="se-list">' + h + '</div>';
        }
        function skCards() {
          var h = '';
          for (var i = 0; i < 3; i++) h += '<div class="se-cc"><span class="se-sk" style="aspect-ratio:16/9;border-radius:0"></span><div class="se-cc-b" style="gap:12px"><span class="se-sk" style="width:70%;height:15px"></span><span class="se-sk" style="width:36%;height:12px"></span></div><div class="se-cc-f"><span class="se-sk" style="flex:1;height:36px;border-radius:99px"></span></div></div>';
          return '<div class="se-cgrid">' + h + '</div>';
        }
        function stat(cls, icon, n, label, i) { return '<div class="se-stat ' + cls + '" style="--i:' + i + '"><i>' + icon + '</i><div><b>' + bn(n) + '</b><span>' + label + '</span></div></div>'; }
        function retry(msg, act) { return '<section class="se-state"><b style="color:var(--tx)">' + msg + '</b><button type="button" class="abtn sm" data-se="' + act + '">' + ico('i-refresh') + 'আবার চেষ্টা করুন</button></section>'; }

        X.render = function () {
          var hd = '<div class="pg-hd"><div><h2>এডিট সেকশন</h2></div></div>';
          if (!SMCL.on) hd += '<p style="margin:0 0 12px;font-size:12.5px;color:var(--or)">প্রিভিউ মোড — নমুনা ডেটা, সেভ হয় না।</p>';
          if (!E.cok) {
            if (!E.cload && !E.err) X.pull();
            return '<div class="se">' + hd + (E.err ? retry('কোর্সের তথ্য লোড করা যায়নি।', 'reload') : skCards()) + '</div>';
          }
          var an = E.anim; E.anim = false; var wrap = '<div class="se' + (an ? ' se-anim' : '') + '">';
          if (E.lv === 0) {
            var pubN = E.courses.filter(function (c) { return c.status === 'published'; }).length;
            return wrap + hd
              + (E.courses.length ? '<div class="se-cgrid">' + E.courses.map(courseCard).join('') + '</div>'
                : '<div class="se-empty"><span class="ic">' + ico('i-cap') + '</span><b>কোনো কোর্স নেই</b><p>আগে “কোর্সসমূহ” পেজে কোর্স যোগ করুন, তারপর এখানে তার ভেতরের কনটেন্ট সাজান।</p></div>')
              + '</div>';
          }
          var c = LV[E.lv], h = wrap + backBtn() + ctxCard();
          if (E.iload) return h + '<div class="se-lh"><h3>' + c.pl + '</h3></div>' + skRows(3) + '</div>';
          if (E.err) return h + retry('তথ্য লোড করা যায়নি।', 'reitems') + '</div>';
          var n = E.items.length;
          h += '<div class="se-lh"><h3>' + c.pl + '<em>' + bn(n) + '</em></h3>' + ''
            + (n ? '<button type="button" class="rb sm" data-se="edit">' + ico('i-plus') + '<span>নতুন ' + c.noun + '</span></button>' : '') + '</div>';
          if (!n) return h + '<div class="se-empty"><span class="ic">' + itemIcon(E.lv) + '</span><b>' + c.empty + '</b><p>' + c.tip + '</p><button type="button" class="rb" data-se="edit">' + ico('i-plus') + '<span>' + c.add + '</span></button></div></div>';
          h += '<div class="' + (E.lv < 3 ? 'se-cgrid' : 'se-list') + '" id="se-list">' + E.items.map(function (x, i) { return itemRow(x, i, n); }).join('') + '</div>';
          return h + '</div>';
        };

 /* events */
        X.bind = function () {
          var pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-se]'); if (!b || curMod !== 'secedit') return;
            var a = b.dataset.se, id = b.dataset.id || '';
            if (a === 'reload') { E.err = false; return X.pull(); }
            if (a === 'reitems') { E.err = false; return loadItems(); }
            if (a === 'lv') return goLv(Number(id));
            if (a === 'course') return openCourse(id);
            if (a === 'cbanner') return X.cbanner(id);
            if (a === 'sub') return openSub(id);
            if (a === 'chp') return openChp(id);
            if (a === 'edit') return X.edit(id);
            if (a === 'del') return X.del(id);
            if (a === 'live') return X.live(id);
            if (a === 'up') return move(id, -1);
            if (a === 'down') return move(id, 1);
          });
          pg.addEventListener('dragstart', function (e) {
            var r = e.target.closest && e.target.closest('[data-sid]'); if (!r || curMod !== 'secedit') return;
            E.drag = r.dataset.sid; r.classList.add('drag');
            try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', E.drag); } catch (x) { }
          });
          pg.addEventListener('dragover', function (e) {
            var r = e.target.closest && e.target.closest('[data-sid]'); if (!r || !E.drag) return;
            e.preventDefault(); $$('[data-sid].over', pg).forEach(function (x) { x.classList.remove('over'); }); if (r.dataset.sid !== E.drag) r.classList.add('over');
          });
          pg.addEventListener('dragend', function () { E.drag = ''; $$('[data-sid].drag, [data-sid].over', pg).forEach(function (x) { x.classList.remove('drag'); x.classList.remove('over'); }); });
          pg.addEventListener('drop', function (e) {
            var r = e.target.closest && e.target.closest('[data-sid]'); if (!r || !E.drag) return;
            e.preventDefault();
            var from = E.drag, to = r.dataset.sid; E.drag = '';
            if (from === to) return renderMain();
            var ids = E.items.map(function (x) { return x.id; }); ids.splice(ids.indexOf(from), 1); ids.splice(ids.indexOf(to), 0, from); reorder(ids);
          });
        };
        return X;
      })();

      var MODULES = [
        { id: 'overview', grp: 'আজ', title: 'আজকের কাজ', sub: 'যা যা করতে হবে, এক জায়গায়', icon: 'i-grid' },
        { id: 'payments', grp: 'বিক্রি', title: 'পেমেন্ট যাচাই', sub: 'টাকা এসেছে কি না দেখে মিলিয়ে নিন', icon: 'i-bag', count: function () { return typeof SMCGP !== 'undefined' ? SMCGP.pendingCount() : 0; }, warn: true },
        { id: 'orders', grp: 'বিক্রি', title: 'অর্ডার', sub: 'কোর্স ভর্তি ও বইয়ের অর্ডার', icon: 'i-bag', count: function () { return DB.orders.filter(function (o) { return o.status === 'pending'; }).length + ((typeof SMCB !== 'undefined' && SMCB) ? SMCB.pending() : 0); }, warn: true },
        { id: 'bookorders', hidden: true, grp: 'বিক্রি', title: 'বই অর্ডার', sub: 'বইয়ের অর্ডার, পেমেন্ট ও কুরিয়ার', icon: 'i-bag', count: function () { return (typeof SMCB !== 'undefined' && SMCB) ? SMCB.pending() : 0; }, warn: true },
        { id: 'courses', grp: 'কনটেন্ট', title: 'কোর্স', sub: 'কোর্স যোগ, এডিট ও প্রকাশ', icon: 'i-cap', count: function () { return COURSES.length; } },
        { id: 'secedit', grp: 'কনটেন্ট', title: 'ক্লাস ও ভিডিও', sub: 'কোর্স → বিষয় → অধ্যায় → ক্লাস ও ভিডিও লিংক', icon: 'i-edit' },
        { id: 'books', grp: 'কনটেন্ট', title: 'বই', sub: 'বই যোগ, ছবি ও স্টক', icon: 'i-book', count: function () { return DB.books.length; } },
        { id: 'students', more: true, grp: 'আরও', title: 'শিক্ষার্থী', sub: 'শিক্ষার্থীর তালিকা ও কোর্স অ্যাক্সেস', icon: 'i-users', count: function () { return (SMCS.ready) ? DB.students.length : null; } },
        { id: 'teachers', more: true, grp: 'আরও', title: 'শিক্ষক', sub: 'শিক্ষকের পরিচিতি', icon: 'i-board' },
        { id: 'routine', more: true, grp: 'আরও', title: 'ক্লাস রুটিন', sub: 'সাপ্তাহিক লাইভ ক্লাস ও ম্যারাথন', icon: 'i-cal' },
        { id: 'publish', more: true, hidden: !SMCL.on, grp: 'আরও', title: 'প্রকাশ ও ড্রাফট', sub: 'কোনটা প্রকাশিত, কোনটা ড্রাফট', icon: 'i-check' },
        { id: 'marketing', more: true, grp: 'আরও', title: 'কুপন ও নোটিশ', sub: 'ডিসকাউন্ট কোড ও নোটিশ', icon: 'i-horn' },
        { id: 'content', more: true, hidden: !SMCL.on, grp: 'আরও', title: 'ওয়েবসাইটের লেখা', sub: 'অ্যাবাউট, FAQ, ধাপ, মতামত ও ব্যাচ', icon: 'i-cog' },
        { id: 'sdash', more: true, hidden: !SMCL.on, grp: 'আরও', title: 'স্টুডেন্ট ড্যাশবোর্ড', sub: 'ব্যানার, এক্সাম, রিভিউ ও সাপোর্ট', icon: 'i-users' },
        { id: 'settings', more: true, grp: 'আরও', title: 'সেটিংস', sub: 'হোমপেজ ও পেমেন্ট সেটিংস', icon: 'i-cog' },
        { id: 'media', hidden: true, grp: 'আরও', title: 'ছবির গ্যালারি', sub: 'আপলোড করা ছবি', icon: 'i-image', count: function () { return (DB.mediaLibrary || []).length; } },
        { id: 'profile', hidden: true, grp: 'অ্যাকাউন্ট', title: 'আমার প্রোফাইল', sub: 'অ্যাডমিন তথ্য, সেশন ও ব্যাকআপ', icon: 'i-users' }
      ];

      var curMod = 'overview';
      var modFilter = { courseCat: 'all', courseQ: '', bookTab: 'all', bookQ: '', orderTab: 'pending', orderQ: '', studentQ: '' };
      var chartPeriod = '30d';

      function toggleDrawer(open) {
        $('#adm-sb').classList.toggle('o', !!open);
        $('#adm-ov').classList.toggle('o', !!open);
      }
      $('#btn-menu').addEventListener('click', function () { toggleDrawer(true); });
      $('#sb-close').addEventListener('click', function () { toggleDrawer(false); });
      $('#adm-ov').addEventListener('click', function () { toggleDrawer(false); });

      var sbMore = false;
      function renderSidebar() {
        var html = '', lastGrp = '', moreHtml = '', moreOn = false;
        MODULES.forEach(function (m) {
          if (m.hidden) return;
          var cnt = m.count ? m.count() : null;
          var on = m.id === curMod || (m.id === 'orders' && curMod === 'bookorders');
          var item = '<button type="button" class="nav-i' + (on ? ' on' : '') + (m.warn && cnt > 0 ? ' warn' : '') + '" data-nav="' + m.id + '">'
            + '<svg><use href="#' + m.icon + '"/></svg>'
            + '<span>' + esc(m.title) + '</span>'
            + (cnt != null && cnt > 0 ? '<em>' + bn(cnt) + '</em>' : '')
            + '</button>';
          if (m.more) { moreHtml += item; if (on) moreOn = true; return; }
          if (m.grp !== lastGrp) {
            lastGrp = m.grp;
            html += '<div class="sb-grp">' + esc(m.grp) + '</div>';
          }
          html += item;
        });
        /* v31: the in-panel Exam Portal is gone — the MCQ admin is its own page (admin/mcq/, restored from archive/mcq-legacy/admin).
           This plain link replaces the old sidebar page. It is added here, after the loop, so it always renders at the end of the
           "কনটেন্ট" group (v30 tried to add it inside the loop on a group change that never happens, so it never showed up). */
        html += '<a class="nav-i nav-mcq" href="mcq/" title="MCQ অ্যাডমিন — আলাদা প্যানেল"><svg><use href="#i-exam"/></svg><span>এক্সাম (MCQ)</span></a>';
        var openMore = sbMore || moreOn;
        html += '<button type="button" class="nav-i sb-more-t" data-sbmore="1" aria-expanded="' + openMore + '"><svg><use href="#i-more"/></svg><span>' + (openMore ? 'কম দেখুন' : 'আরও দেখুন') + '</span></button>'
          + (openMore ? '<div class="sb-more">' + moreHtml + '</div>' : '');
        $('#sb-nav').innerHTML = html;

        var mobMap = { overview: 'overview', courses: 'courses', secedit: 'courses', routine: 'courses', books: 'books', orders: 'orders', bookorders: 'orders', students: 'overview', teachers: 'overview', marketing: 'settings', content: 'settings', sdash: 'settings', settings: 'settings' };
        $$('#mob-bar button').forEach(function (b) {
          b.classList.toggle('on', b.dataset.nav === (mobMap[curMod] || curMod));
        });

        var mObj = MODULES.filter(function (x) { return x.id === curMod; })[0] || MODULES[0];
        $('#top-title').textContent = mObj.title;
        $('#top-sub').textContent = mObj.sub;
        updateNotifDot();
        if (typeof syncAdminChip === 'function') syncAdminChip();
      }

      function goModule(id) {
        if (!MODULES.some(function (m) { return m.id === id; })) id = 'overview';
        curMod = id;
        toggleDrawer(false);
        try {
          if (location.hash !== '#' + id) { try { history.replaceState(null, '', '#' + id); } catch (e) { } }
        } catch (e) { }
        renderSidebar();
        renderMain();
        var pgE = $('#adm-pg'); if (pgE) { pgE.classList.remove('pg-in'); void pgE.offsetWidth; pgE.classList.add('pg-in'); setTimeout(function () { pgE.classList.remove('pg-in'); }, 700); }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      document.addEventListener('click', function (e) {
        var mt = e.target.closest('[data-sbmore]');
        if (mt) { e.preventDefault(); sbMore = !sbMore; renderSidebar(); return; }
        var navBtn = e.target.closest('[data-nav]');
        if (navBtn) {
          e.preventDefault();
          goModule(navBtn.dataset.nav);
        }
      });

      window.addEventListener('hashchange', function () {
        var h = location.hash.slice(1);
        if (MODULES.some(function (m) { return m.id === h; }) && h !== curMod) {
          goModule(h);
        }
      });

 /* MODAL SHEET HELPERS */
      var shE = $('#sh'), shOv = $('#sh-ov'), shT = $('#sht'), shB = $('#shb');
      var shDirty = false;
      function openModal(title, html, onMount, wide) {
        shDirty = false;
        shT.textContent = title;
        shB.innerHTML = html;
        shE.classList.toggle('wide', !!wide);
        shE.classList.add('o');
        shOv.classList.add('o');
        document.body.classList.add('lock');
        shE.scrollTop = 0;
        if (onMount) onMount(shB);
      }
      function closeModal() {
        shDirty = false;
        shE.classList.remove('o');
        shOv.classList.remove('o');
        document.body.classList.remove('lock');
      }
      function confirmDelete(label, onConfirm) {
        openModal('মুছে ফেলার নিশ্চিতকরণ', ''
          + '<p style="margin:0 0 20px;color:#3b3946;font-size:15.5px">আপনি কি নিশ্চিতভাবে <b>“' + esc(label) + '”</b> মুছে ফেলতে চান?</p>'
          + '<div style="display:flex;gap:10px">'
          + '  <button type="button" class="abtn" style="flex:1" id="cf-no">বাতিল</button>'
          + '  <button type="button" class="rb" style="flex:1" id="cf-yes"><svg><use href="#i-trash"/></svg><span>হ্যাঁ, মুছে ফেলুন</span></button>'
          + '</div>', function (box) {
            $('#cf-no', box).onclick = closeModal;
            $('#cf-yes', box).onclick = function () { closeModal(); onConfirm(); };
          });
      }
      shB.addEventListener('input', function () { shDirty = true; });
 /* In-page confirm: window.confirm is silently ignored in sandboxed/in-app viewers, which made buttons look dead. */
      function smcConfirm(msg, onYes, o) {
        o = o || {};
        var old = document.getElementById('cfm-ov'); if (old) old.remove();
        var ov = document.createElement('div');
        ov.id = 'cfm-ov'; ov.className = 'cfm-ov';
        ov.innerHTML = '<div class="cfm" role="alertdialog" aria-modal="true"><p></p><div class="cfm-act">'
          + '<button type="button" class="abtn" data-c="no"></button>'
          + '<button type="button" class="rb" data-c="yes"></button></div></div>';
        ov.querySelector('p').textContent = msg;
        ov.querySelector('[data-c=no]').textContent = o.no || 'না';
        ov.querySelector('[data-c=yes]').textContent = o.yes || 'হ্যাঁ';
        function done(yes) {
          document.removeEventListener('keydown', key, true); ov.remove();
          if (yes) { if (onYes) onYes(); } else if (o.onNo) { o.onNo(); }
        }
        function key(e) { if (e.key === 'Escape') { e.stopPropagation(); done(false); } }
        ov.addEventListener('click', function (e) {
          var b = e.target.closest('[data-c]');
          if (b) done(b.dataset.c === 'yes'); else if (e.target === ov) done(false);
        });
        document.addEventListener('keydown', key, true);
        document.body.appendChild(ov);
        var y = ov.querySelector('[data-c=yes]'); if (y) y.focus();
      }
      function guardedClose() {
        if (shDirty && shB.querySelector('form')) {
          smcConfirm('সংরক্ষণ না করা তথ্য মুছে যাবে। বন্ধ করবেন?', closeModal, { yes: 'বন্ধ করুন', no: 'থাকুন' });
          return;
        }
        closeModal();
      }
      $('#sh-x').addEventListener('click', guardedClose);
      shOv.addEventListener('click', guardedClose);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !$('#lock-ov').hidden) return;
        if (e.key === 'Escape') guardedClose();
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          openGlobalSearchModal($('#g-srch') ? $('#g-srch').value : '');
        }
      });


 /* v20: key prompt that does not destroy the form underneath */
      function smcAskImgbbKey(onKey, onCancel) {
        var old = document.getElementById('imgbb-ov'); if (old) old.remove();
        var ov = document.createElement('div');
        ov.id = 'imgbb-ov'; ov.className = 'cfm-ov'; ov.style.zIndex = '99999';
        ov.innerHTML = '<div class="cfm" role="alertdialog" aria-modal="true" style="max-width:440px;width:92vw">'
          + '<p style="margin:0 0 6px"><b>ছবি আপলোডের কী দিন</b></p>'
          + '<p style="margin:0 0 10px;font-size:13px;opacity:.75">ছবি আপলোডের জন্য একবারই লাগবে। <a href="https://api.imgbb.com/" target="_blank" rel="noopener" style="color:#1f6fd6">api.imgbb.com</a> থেকে ফ্রি Key নিন। আপনার ফর্মের তথ্য মুছবে না।</p>'
          + '<input id="imgbb-k" autocomplete="off" spellcheck="false" placeholder="API কী" style="width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid var(--ln);font-size:15px;margin-bottom:12px">'
          + '<div class="cfm-act"><button type="button" class="abtn" data-c="no">বাতিল</button><button type="button" class="rb" data-c="yes">সেভ করে আপলোড করুন</button></div></div>';
        function done(yes) {
          document.removeEventListener('keydown', key, true);
          var k = ov.querySelector('#imgbb-k').value.trim();
          if (yes && !k) { toast('API Key লিখুন'); document.addEventListener('keydown', key, true); return; }
          ov.remove();
          if (yes) {
            if (!DB.site) DB.site = {};
            DB.site.imgbbApiKey = k;
            try { localStorage.setItem('smc_imgbb_key', k); } catch (ex) { }
            try { saveDB(); } catch (ex) { }
            toast('✓ ছবি আপলোডের কী সেভ হয়েছে');
            if (onKey) onKey(k);
          } else if (onCancel) { onCancel(); }
        }
        function key(e) { if (e.key === 'Escape') { e.stopPropagation(); done(false); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); } }
        ov.addEventListener('click', function (e) {
          var b = e.target.closest('[data-c]');
          if (b) done(b.dataset.c === 'yes'); else if (e.target === ov) done(false);
        });
        document.addEventListener('keydown', key, true);
        document.body.appendChild(ov);
        ov.querySelector('#imgbb-k').focus();
      }

 /* IMGBB IMAGE STORAGE MODULE */
      function uploadToImgBB(fileOrBase64, onProgress, onSuccess, onError) {
        var P = !!(window.SMC_CONFIG && window.SMC_CONFIG.uploadProxy); /* true: server holds the ImgBB key */
        var key = P ? 'proxy' : ((DB.site && DB.site.imgbbApiKey) || localStorage.getItem('smc_imgbb_key') || '');
        if (!key || key.trim() === '') {
          /* v20: ask for the key in a small overlay ON TOP of the editor. The old code opened a full modal,
             which replaced the open course/teacher/book form — the upload then finished into a form that no
             longer existed, so the picture never reached the record. */
          return smcAskImgbbKey(function () {
            uploadToImgBB(fileOrBase64, onProgress, onSuccess, onError);
          }, function () { if (onError) onError('আপলোডের কী দেওয়া হয়নি'); });
        }

        var formData = new FormData();
        formData.append('image', fileOrBase64);

        var xhr = new XMLHttpRequest();

        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable && onProgress) {
            var pct = Math.round((e.loaded / e.total) * 100);
            onProgress(pct);
          }
        };

        xhr.onload = function () {
          try {
            var res = JSON.parse(xhr.responseText);
            if (res.success && res.data) {
              var item = {
                id: res.data.id || ('img-' + Date.now().toString(36)),
                url: res.data.display_url || res.data.url,
                thumb: (res.data.thumb && res.data.thumb.url) || res.data.display_url || res.data.url,
                title: (fileOrBase64 && fileOrBase64.name) ? fileOrBase64.name : (res.data.title || 'Image'),
                size: res.data.size || 0,
                deleteUrl: res.data.delete_url || '',
                time: Date.now()
              };
              saveToMediaLibrary(item);
              if (onSuccess) onSuccess(item);
            } else {
              var msg = (res.error && res.error.message) || 'আপলোড ব্যর্থ হয়েছে';
              if (onError) onError(msg);
            }
          } catch (e) {
            if (onError) onError('সার্ভার রেসপন্স ত্রুটি: ' + e.message);
          }
        };

        xhr.onerror = function () {
          if (onError) onError('নেটওয়ার্ক সংযোগ বা আপলোডের কী-তে সমস্যা।');
        };

        if (P) {
          SMCL.token().then(function (t) {
            xhr.open('POST', String(window.SMC_CONFIG.url).replace(/\/+$/, '') + '/functions/v1/imgbb-upload');
            xhr.setRequestHeader('Authorization', 'Bearer ' + t);
            xhr.setRequestHeader('apikey', window.SMC_CONFIG.anonKey);
            xhr.send(formData);
          }, function () { if (onError) onError('অ্যাডমিন সেশন পাওয়া যায়নি — আবার লগইন করুন'); });
        } else {
          xhr.open('POST', 'https://api.imgbb.com/1/upload?key=' + encodeURIComponent(key.trim()));
          xhr.send(formData);
        }
      }

      function saveToMediaLibrary(item) {
        if (!DB.mediaLibrary) DB.mediaLibrary = [];
        var existingIdx = DB.mediaLibrary.findIndex(function (x) { return x.url === item.url; });
        if (existingIdx > -1) {
          DB.mediaLibrary.splice(existingIdx, 1);
        }
        DB.mediaLibrary.unshift(item);
        saveDB();
      }

      function renderImgUploaderHtml(opts) {
        var id = opts.id || ('upl-' + Math.random().toString(36).slice(2, 7));
        var label = opts.label || 'ছবি আপলোড করুন';
        var hint = opts.hint || 'PNG, JPG, WEBP ফরম্যাট সমর্থিত';
        var val = opts.currentUrl || '';
        var fld = opts.fieldName || 'image';
        var pClass = opts.previewClass || '';

        return ''
          + '<div class="img-uploader" id="' + id + '-box">'
          + '  <div class="img-uploader-header">'
          + '    <span>' + esc(label) + '</span>'
          + '    <small style="color:var(--mu)">' + esc(hint) + '</small>'
          + '  </div>'
          + '  <div class="img-preview-wrap ' + pClass + '" id="' + id + '-preview-wrap" style="' + (val ? '' : 'display:none') + '">'
          + '    <img src="' + esc(val) + '" id="' + id + '-preview-img" alt="Preview">'
          + '    <button type="button" class="img-remove-btn" id="' + id + '-remove-btn" title="ছবি পরিবর্তন বা মুছুন">&times;</button>'
          + '  </div>'
          + '  <small class="img-dim" id="' + id + '-dim"></small>'
          + '  <div class="img-dropzone" id="' + id + '-dropzone" style="' + (val ? 'display:none' : '') + '">'
          + '    <input type="file" id="' + id + '-file" accept="image/*" style="display:none">'
          + '    <svg><use href="#i-image"/></svg>'
          + '    <div class="drop-text">'
          + '      <b>ছবি সিলেক্ট বা ড্র্যাগ করে ছাড়ুন</b>'
          + '      <small>সিলেক্ট করলেই আপলোড হয়ে যাবে</small>'
          + '    </div>'
          + '    <button type="button" class="abtn sm" id="' + id + '-browse-btn"><svg><use href="#i-upload"/></svg><span>ফাইল বাছুন</span></button>'
          + '  </div>'
          + '  <div class="img-progress-bar" id="' + id + '-progress" style="display:none">'
          + '    <div class="img-progress-fill" id="' + id + '-progress-fill"></div>'
          + '  </div>'
          + '  <span class="img-progress-text" id="' + id + '-progress-text" style="display:none"></span>'
          + '  <div class="img-url-row">'
          + '    <label class="img-url-field"><svg><use href="#i-link"/></svg>'
          + '      <input type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" name="' + esc(fld) + '" id="' + id + '-url-input" value="' + esc(val) + '" placeholder="ছবির লিংক">'
          + '    </label>'
          + '    <button type="button" class="abtn img-paste" id="' + id + '-paste-btn" title="ক্লিপবোর্ড থেকে লিংক পেস্ট করুন"><svg><use href="#i-paste"/></svg><span>পেস্ট</span></button>'
          + '  </div>'
          + '</div>';
      }

      function setupImgUploaderEvents(box, id, onUploaded) {
        var uploaderBox = $('#' + id + '-box', box);
        if (!uploaderBox) return;

        var dropzone = $('#' + id + '-dropzone', uploaderBox);
        var fileInput = $('#' + id + '-file', uploaderBox);
        var browseBtn = $('#' + id + '-browse-btn', uploaderBox);
        var urlInput = $('#' + id + '-url-input', uploaderBox);
        var previewWrap = $('#' + id + '-preview-wrap', uploaderBox);
        var previewImg = $('#' + id + '-preview-img', uploaderBox);
        var removeBtn = $('#' + id + '-remove-btn', uploaderBox);
        var progressBar = $('#' + id + '-progress', uploaderBox);
        var progressFill = $('#' + id + '-progress-fill', uploaderBox);
        var progressText = $('#' + id + '-progress-text', uploaderBox);
        var pasteBtn = $('#' + id + '-paste-btn', uploaderBox);
        var dimEl = $('#' + id + '-dim', uploaderBox);
        if (previewImg && dimEl && !previewWrap.classList.contains('avatar') && !previewWrap.classList.contains('book')) {
          previewImg.addEventListener('load', function () {
            var w = previewImg.naturalWidth, h = previewImg.naturalHeight;
            if (!w || !h) { dimEl.style.display = 'none'; return; }
            var off = Math.abs(w / h - 16 / 9) > 0.08;
            dimEl.textContent = 'ছবির আসল মাপ: ' + w + '×' + h + ' px' + (off ? ' · সবচেয়ে ভালো দেখাতে ১৬:৯ (যেমন ১২৮০×৭২০) ব্যবহার করুন' : ' · ১৬:৯ ✓');
            dimEl.className = 'img-dim' + (off ? ' warn' : '');
            dimEl.style.display = 'block';
          });
          previewImg.addEventListener('error', function () { dimEl.style.display = 'none'; });
        }

        function startUpload(file) {
          if (!file) return;
          if (!file.type.match(/^image\//i)) {
            return toast('অনুগ্রহ করে শুধুমাত্র ছবি ফাইল নির্বাচন করুন');
          }
          dropzone.style.display = 'none';
          progressBar.style.display = 'block';
          progressText.style.display = 'block';
          progressFill.style.width = '0%';
          progressText.textContent = 'আপলোড শুরু হচ্ছে…';

          uploadToImgBB(file, function (pct) {
            progressFill.style.width = pct + '%';
            progressText.textContent = pct + '% আপলোড হচ্ছে…';
          }, function (res) {
            progressBar.style.display = 'none';
            progressText.style.display = 'none';
            urlInput.value = res.url;
            previewImg.src = res.url;
            previewWrap.style.display = 'flex';
            toast('✓ ছবি আপলোড হয়েছে!');
            if (onUploaded) onUploaded(res.url, res);
          }, function (err) {
            progressBar.style.display = 'none';
            progressText.style.display = 'none';
            dropzone.style.display = 'flex';
            toast('✕ আপলোড ত্রুটি: ' + err);
          });
        }

        if (browseBtn && fileInput) {
          browseBtn.onclick = function (e) { e.preventDefault(); e.stopPropagation(); fileInput.click(); };
        }
        if (dropzone && fileInput) {
          dropzone.onclick = function () { fileInput.click(); };
          dropzone.ondragover = function (e) { e.preventDefault(); dropzone.classList.add('dragover'); };
          dropzone.ondragleave = function () { dropzone.classList.remove('dragover'); };
          dropzone.ondrop = function (e) {
            e.preventDefault();
            dropzone.classList.remove('dragover');
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
              startUpload(e.dataTransfer.files[0]);
            }
          };
        }
        if (fileInput) {
          fileInput.onchange = function () {
            if (fileInput.files && fileInput.files[0]) {
              startUpload(fileInput.files[0]);
            }
          };
        }
        if (removeBtn) {
          removeBtn.onclick = function (e) {
            e.preventDefault();
            urlInput.value = '';
            previewImg.src = '';
            previewWrap.style.display = 'none';
            dropzone.style.display = 'flex';
            if (onUploaded) onUploaded('', null);
          };
        }
        if (urlInput) {
          urlInput.oninput = function () {
            var v = urlInput.value.trim();
            if (v) {
              previewImg.src = v;
              previewWrap.style.display = 'flex';
              dropzone.style.display = 'none';
            } else {
              previewWrap.style.display = 'none';
              dropzone.style.display = 'flex';
            }
            if (onUploaded) onUploaded(v, null);
          };
        }
        if (pasteBtn) {
          pasteBtn.onclick = function (e) {
            e.preventDefault();
            if (navigator.clipboard && navigator.clipboard.readText) {
              navigator.clipboard.readText().then(function (txt) {
                if (txt && txt.trim()) {
                  urlInput.value = txt.trim();
                  urlInput.dispatchEvent(new Event('input'));
                  toast('ক্লিপবোর্ড থেকে লিংক পেস্ট করা হয়েছে');
                }
              }).catch(function () { toast('ক্লিপবোর্ড পড়ার অনুমতি নেই'); });
            } else {
              urlInput.focus();
              urlInput.select();
            }
          };
        }
      }

      function openImgBBApiKeyModal(callback) {
        var curKey = (DB.site && DB.site.imgbbApiKey) || localStorage.getItem('smc_imgbb_key') || '';
        var html = ''
          + '<div style="padding:4px 0">'
          + '  <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px">'
          + '    <div class="cir" style="background:rgba(223,34,50,.2);color:var(--ac);width:48px;height:48px;font-size:24px"><svg><use href="#i-image"/></svg></div>'
          + '    <div><h4 style="margin:0 0 4px">ImgBB API Key কনফিগারেশন</h4><small style="color:var(--mu)">বিনামূল্যে আজীবন ছবি হোস্টিং এর জন্য API Key প্রয়োজন</small></div>'
          + '  </div>'
          + '  <form id="f-imgbb-key">'
          + '    <label class="fld"><span>আপনার ImgBB API Key</span>'
          + '      <input name="key" required value="' + esc(curKey) + '" placeholder="API কী">'
          + '    </label>'
          + '    <div style="background:rgba(24,20,32,.03);border:1px solid var(--ln);border-radius:14px;padding:12px;margin:14px 0">'
          + '      <p style="margin:0 0 6px;font-size:13px;font-weight:600;color:var(--ac);display:flex;align-items:center;gap:6px"><svg style="width:15px;height:15px;flex:none"><use href="#i-key"/></svg><span>কীভাবে বিনামূল্যে API Key পাবেন?</span></p>'
          + '      <ol style="margin:0;padding-left:18px;font-size:12.5px;color:var(--mu);line-height:1.6">'
          + '        <li><a href="https://api.imgbb.com/" target="_blank" rel="noopener" style="color:#1f6fd6;text-decoration:underline">api.imgbb.com</a> পেজে যান</li>'
          + '        <li>“Get API Key” বাটনে ক্লিক করে ফ্রি একাউন্ট খুলুন বা লগইন করুন</li>'
          + '        <li>প্রদর্শিত ৩২ অক্ষরের কী টি কপি করে এখানে পেস্ট করুন</li>'
          + '      </ol>'
          + '    </div>'
          + '    <button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>API Key সেভ করুন</span></button>'
          + '  </form>'
          + '</div>';

        openModal('ImgBB API Key সেটিংস', html, function (box) {
          $('#f-imgbb-key', box).onsubmit = function (e) {
            e.preventDefault();
            var k = e.target.key.value.trim();
            if (!k) return toast('API Key লিখুন');
            if (!DB.site) DB.site = {};
            DB.site.imgbbApiKey = k;
            try { localStorage.setItem('smc_imgbb_key', k); } catch (ex) { }
            saveDB();
            closeModal();
            toast('✓ ImgBB API Key সেভ হয়েছে!');
            if (callback) callback(k);
          };
        });
      }

      function openImageLightbox(url, title) {
        if (!url) return;
        var html = ''
          + '<div style="text-align:center">'
          + '  <div style="max-height:65vh;overflow:hidden;border-radius:18px;border:1px solid var(--ln2);background:#000;display:flex;align-items:center;justify-content:center;margin-bottom:14px">'
          + '    <img src="' + esc(url) + '" style="max-width:100%;max-height:65vh;object-fit:contain" alt="' + esc(title || 'Preview') + '">'
          + '  </div>'
          + '  <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">'
          + '    <a href="' + esc(url) + '" target="_blank" rel="noopener" class="abtn"><svg><use href="#i-eye"/></svg><span>আসল সাইজে দেখুন</span></a>'
          + '    <button type="button" class="rb" id="btn-copy-lightbox"><svg><use href="#i-copy"/></svg><span>লিংক কপি করুন</span></button>'
          + '  </div>'
          + '</div>';

        openModal(title || 'ছবি প্রিভিউ', html, function (box) {
          $('#btn-copy-lightbox', box).onclick = function () {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(url).then(function () { toast('ছবির লিংক কপি করা হয়েছে!'); });
            } else {
              toast('লিংক: ' + url);
            }
          };
        }, true);
      }

      function renderMedia() {
        var list = DB.mediaLibrary || [];
        var curKey = (DB.site && DB.site.imgbbApiKey) || localStorage.getItem('smc_imgbb_key') || '';

        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>মিডিয়া ও ফাইল স্টোরেজ</h2><p>কোর্স ব্যানার, বইয়ের কভার, শিক্ষকের প্রোফাইল ছবি ও পেমেন্ট রসিদ ImgBB ক্লাউডে স্থায়ীভাবে সংরক্ষণ করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="abtn" data-act="manage-imgbb"><svg><use href="#i-cog"/></svg><span>' + (curKey ? 'API Key কনফিগারেশন' : 'API Key দিন') + '</span></button>'
          + '  </div>'
          + '</div>'

          + '<section class="g-card" style="margin-bottom:20px">'
          + '  <div class="g-card-h"><div><h3><svg><use href="#i-upload"/></svg>নতুন ছবি আপলোড করুন</h3><small>যেকোনো ছবি টেনে এনে ছাড়ুন বা ব্রাউজ করুন</small></div></div>'
          + renderImgUploaderHtml({ id: 'media-bulk', label: 'ক্লাউড আপলোডার', hint: 'ImgBB CDN-এ আনলিমিটেড ফাস্ট স্পিড স্টোরেজ', fieldName: 'bulk_url' })
          + '</section>'

          + '<section class="g-card">'
          + '  <div class="g-card-h">'
          + '    <div><h3><svg><use href="#i-image"/></svg>আপলোড করা ছবি সমূহ (' + bn(list.length) + ')</h3><small>ক্লিপবোর্ডে সরাসরি লিংক কপি করতে ছবিতে ক্লিক করুন</small></div>'
          + '  </div>'
          + (list.length ? '<div class="media-grid">' + list.map(function (m) {
            var sz = m.size ? Math.round(m.size / 1024) + ' KB' : '';
            return '<div class="media-card">'
              + '<div class="media-card-thumb" data-act="view-media-lightbox" data-url="' + esc(m.url) + '" data-title="' + esc(m.title) + '">'
              + '  <img src="' + esc(m.thumb || m.url) + '" alt="' + esc(m.title) + '" loading="lazy">'
              + '</div>'
              + '<div class="media-card-body">'
              + '  <div class="media-card-title" title="' + esc(m.title) + '">' + esc(m.title) + '</div>'
              + '  <div class="media-card-meta"><span>' + esc(sz) + '</span><span>' + (m.time ? new Date(m.time).toLocaleDateString('bn-BD') : '') + '</span></div>'
              + '  <div class="media-card-act">'
              + '    <button type="button" class="abtn sm" data-act="copy-url" data-url="' + esc(m.url) + '"><svg><use href="#i-copy"/></svg><span>কপি</span></button>'
              + '    <button type="button" class="abtn sm del" data-act="del-media" data-id="' + esc(m.id) + '"><svg><use href="#i-trash"/></svg></button>'
              + '  </div>'
              + '</div>'
              + '</div>';
          }).join('') + '</div>' : '<p style="color:var(--mu);text-align:center;padding:32px 0">এখনও কোনো ছবি আপলোড করা হয়নি। উপরের আপলোড বক্সে ছবি টেনে এনে ছাড়ুন!</p>')
          + '</section>';

        setTimeout(function () {
          setupImgUploaderEvents(document, 'media-bulk', function (url, res) {
            if (url) renderMain();
          });
        }, 30);

        return html;
      }

 /* GLOBAL SEARCH DIALOG (MOBILE & DESKTOP) */
      var spEl, spOv, spInp, spBody, spCnt, spItems = [], spAct = 0, spHide, spLast;
      function spRecent() { try { return JSON.parse(localStorage.getItem('smc_recent_q')) || []; } catch (e) { return []; } }
      function spSaveRecent(q) {
        q = (q || '').trim(); if (q.length < 2) return;
        var r = spRecent().filter(function (x) { return x !== q; }); r.unshift(q);
        try { localStorage.setItem('smc_recent_q', JSON.stringify(r.slice(0, 5))); } catch (e) { }
      }
      var SP_ACTIONS = [
        { t: 'নতুন কোর্স যোগ করুন', ic: 'i-cap', run: function () { openCourseEditor(null); } },
        { t: 'নতুন বই যোগ করুন', ic: 'i-book', run: function () { openBookEditor(null); } },
        { t: 'নতুন শিক্ষার্থী যোগ করুন', ic: 'i-users', run: function () { openStudentEditor(null); } },
        { t: 'নতুন কুপন তৈরি করুন', ic: 'i-horn', run: function () { qaGo('marketing', 'new-coupon'); } },
        { t: 'নতুন শিক্ষক যোগ করুন', ic: 'i-board', run: function () { qaGo('teachers', 'new-teacher'); } },
        { t: 'MCQ অ্যাডমিন খুলুন (এক্সাম)', ic: 'i-exam', run: function () { location.href = 'mcq/'; } }
      ];
      function spJoin() { return [].slice.call(arguments).map(function (v) { return v == null ? '' : v; }).join(' '); }
      function spCollect(q) {
        var items = [], raw = q.trim();
        function page(m, grp) { return { grp: grp, ic: m.icon, t: m.title, sub: m.sub, ty: 'পেজ', run: function () { goModule(m.id); } }; }
        function act(x, grp) { return { grp: grp, ic: x.ic, t: x.t, ty: 'কাজ', run: x.run }; }
        if (!raw) {
          spRecent().forEach(function (r) { items.push({ grp: 'সাম্প্রতিক সার্চ', ic: 'i-search', t: r, ty: 'সার্চ', q: r }); });
          SP_ACTIONS.slice(0, 4).forEach(function (x) { items.push(act(x, 'দ্রুত কাজ')); });
          MODULES.filter(function (m) { return !m.hidden && m.id !== curMod; }).slice(0, 6).forEach(function (m) { items.push(page(m, 'পেজে যান')); });
          return items;
        }
        var a = raw.toLowerCase(), b = toEnNum(raw).toLowerCase();
        function hit(str) { str = String(str).toLowerCase(); return str.indexOf(a) > -1 || (b !== a && str.indexOf(b) > -1); }
        COURSES.filter(function (c) { return hit(spJoin(c.title, c.cat, c.teacher)); }).slice(0, 5).forEach(function (c) {
          items.push({ grp: 'কোর্স', ic: 'i-cap', t: c.title, sub: '৳' + bn(c.price) + ' · ' + (c.cat || ''), ty: 'কোর্স', run: function () { openCourseEditor(c.id); } });
        });
        DB.books.filter(function (x) { return hit(spJoin(x.t, x.s, x.au)); }).slice(0, 5).forEach(function (x) {
          items.push({ grp: 'বই', ic: 'i-book', t: x.t + (x.s ? ' — ' + x.s : ''), sub: '৳' + bn(x.p) + ' · ' + (x.au || ''), ty: 'বই', run: function () { openBookEditor(x.id); } });
        });
        DB.orders.filter(function (o) { return hit(spJoin(o.id, o.student, o.phone, o.item)); }).slice(0, 5).forEach(function (o) {
          items.push({ grp: 'অর্ডার', ic: 'i-bag', t: o.id + ' — ' + o.student, sub: o.item + ' · ৳' + bn(o.amount) + ' · ' + (ST_LBL[o.status] || o.status), ty: 'অর্ডার', run: function () { openInvoiceModal(o.id); } });
        });
        DB.students.filter(function (x) { return hit(spJoin(x.name, x.phone, x.email)); }).slice(0, 5).forEach(function (x) {
          items.push({ grp: 'শিক্ষার্থী', ic: 'i-users', t: x.name, sub: spJoin(x.phone, x.cls ? '· ' + x.cls : ''), ty: 'শিক্ষার্থী', run: function () { openStudentEditor(x.id); } });
        });
        ((SMCGP.list) || []).filter(function (p) { return hit(spJoin(p.trx, p.order_id, p.method)); }).slice(0, 5).forEach(function (p) {
          items.push({ grp: 'পেমেন্ট (TrxID)', ic: 'i-bag', t: 'TrxID ' + p.trx, sub: spJoin(p.method, '· ৳' + bn(p.amount), p.status ? '· ' + p.status : ''), ty: 'পেমেন্ট', run: function () { goModule('payments'); } });
        });
        ((SMCB.list) || []).filter(function (o) { return hit(spJoin(o.id, o.name, o.phone, o.trx)); }).slice(0, 5).forEach(function (o) {
          items.push({ grp: 'বই অর্ডার', ic: 'i-bag', t: o.id + ' — ' + o.name, sub: spJoin(o.phone, '· ৳' + bn(o.total)), ty: 'বই অর্ডার', run: function () { boF.q = o.id; boF.tab = BO_ST[o.status] ? o.status : 'pending'; goModule('bookorders'); } });
        });
        (DB.teachers || []).filter(function (t) { return hit(spJoin(t.name)); }).slice(0, 3).forEach(function (t) {
          items.push({ grp: 'শিক্ষক', ic: 'i-board', t: t.name, ty: 'শিক্ষক', run: function () { goModule('teachers'); } });
        });
        (DB.coupons || []).filter(function (c) { return hit(spJoin(c.code)); }).slice(0, 3).forEach(function (c) {
          items.push({ grp: 'কুপন', ic: 'i-horn', t: c.code, ty: 'কুপন', run: function () { goModule('marketing'); } });
        });
        SP_ACTIONS.filter(function (x) { return hit(x.t); }).forEach(function (x) { items.push(act(x, 'কাজ')); });
        MODULES.filter(function (m) { return !m.hidden && hit(m.title + ' ' + m.sub); }).slice(0, 4).forEach(function (m) { items.push(page(m, 'পেজ')); });
        return items;
      }
      function spRender() {
        var q = spInp.value, items = spCollect(q), html = '', last = null;
        spItems = items; spAct = 0;
        items.forEach(function (it, n) {
          if (it.grp !== last) { last = it.grp; html += '<div class="sp-sec">' + esc(last) + '</div>'; }
          html += '<button type="button" class="sp-row' + (n === 0 ? ' on' : '') + '" data-i="' + n + '"><i class="sp-ic"><svg><use href="#' + it.ic + '"/></svg></i>'
            + '<span class="sp-tx"><b>' + esc(it.t) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span><em class="sp-ty">' + esc(it.ty) + '</em></button>';
        });
        if (!items.length) {
          html = '<div class="sp-empty"><svg><use href="#i-search"/></svg><b>“' + esc(q.trim()) + '” পাওয়া যায়নি</b><small>নাম, ফোন নম্বর বা TRX ID দিয়ে আবার খুঁজুন।</small></div>';
        }
        spBody.innerHTML = html; spBody.scrollTop = 0;
        spCnt.textContent = q.trim() ? bn(items.length) + 'টি ফলাফল' : 'কোর্স, বই, অর্ডার বা শিক্ষার্থী খুঁজুন';
      }
      function spSetActive(n, scroll) {
        var rows = spBody.querySelectorAll('.sp-row');
        if (!rows.length) return;
        spAct = (n + rows.length) % rows.length;
        [].forEach.call(rows, function (r, k) { r.classList.toggle('on', k === spAct); });
        if (scroll) rows[spAct].scrollIntoView({ block: 'nearest' });
      }
      function spRun(n) {
        var it = spItems[n]; if (!it) return;
        if (it.q != null) { spInp.value = it.q; spRender(); spInp.focus(); return; }
        spSaveRecent(spInp.value);
        closeSearch();
        setTimeout(it.run, 90);
      }
      function openGlobalSearchModal(initialQ) {
        if (!spEl) {
          spOv = document.createElement('div'); spOv.className = 'sp-ov';
          spEl = document.createElement('section'); spEl.className = 'sp';
          spEl.setAttribute('role', 'dialog'); spEl.setAttribute('aria-label', 'সার্চ');
          spEl.innerHTML = '<div class="sp-in"><svg><use href="#i-search"/></svg>'
            + '<input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="খুঁজুন" aria-label="সার্চ">'
            + '<button type="button" class="sp-x" aria-label="বন্ধ করুন"><kbd>esc</kbd><svg><use href="#i-x"/></svg></button></div>'
            + '<div class="sp-body"></div>'
            + '<div class="sp-ft"><span class="sp-keys"><kbd>↑</kbd><kbd>↓</kbd> নির্বাচন <kbd>↵</kbd> খুলুন</span><span class="sp-cnt"></span></div>';
          document.body.appendChild(spOv); document.body.appendChild(spEl);
          spInp = spEl.querySelector('input'); spBody = spEl.querySelector('.sp-body'); spCnt = spEl.querySelector('.sp-cnt');
          spOv.addEventListener('click', closeSearch);
          spEl.querySelector('.sp-x').addEventListener('click', closeSearch);
          spInp.addEventListener('input', spRender);
          spInp.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown') { e.preventDefault(); spSetActive(spAct + 1, true); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); spSetActive(spAct - 1, true); }
            else if (e.key === 'Enter') { e.preventDefault(); spRun(spAct); }
          });
          spBody.addEventListener('mouseover', function (e) {
            var r = e.target.closest('.sp-row'); if (r && Number(r.dataset.i) !== spAct) spSetActive(Number(r.dataset.i), false);
          });
          spBody.addEventListener('click', function (e) { var r = e.target.closest('.sp-row'); if (r) spRun(Number(r.dataset.i)); });
        }
        closeNotifs();
        clearTimeout(spHide);
        if (!spEl.classList.contains('o')) spLast = document.activeElement;
        spEl.classList.add('v');
        spInp.value = initialQ || '';
        spRender();
        spInp.focus({ preventScroll: true }); spInp.select();
        requestAnimationFrame(function () { spEl.classList.add('o'); spOv.classList.add('o'); });
      }
      function closeSearch() {
        if (!spEl || !spEl.classList.contains('o')) return;
        spEl.classList.remove('o'); spOv.classList.remove('o');
        spInp.blur();
        spHide = setTimeout(function () { spEl.classList.remove('v'); }, 360);
        var gs = $('#g-srch');
        if (spLast && spLast !== gs && spLast.focus && document.body.contains(spLast)) spLast.focus();
      }
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSearch(); });

 /* MODULE 1: CLEAN OVERVIEW DASHBOARD */
      function calcKPIs() {
        var live = true, c = live ? SMCO.counts : null, ord = DB.orders;
        var pend = function () { return ord.filter(function (o) { return o.status === 'pending'; }).length; };
        var localRev = ord.filter(function (o) { return o.status === 'success' || o.status === 'shipped'; }).reduce(function (s, o) { return s + Number(o.amount || 0); }, 0);
        var coursesOk = SMCC.ready, ordersOk = SMCO.ready;
        return {
 /* a real site shows the server's exact totals; null = not loaded yet (tile shows —) */
          totalRev: live ? (c ? Number(c.paid_revenue) : null) : localRev,
          totalEnrolled: live ? (c ? Number(c.enrollments) : null) : COURSES.reduce(function (s, x) { return s + Number(x.en || 0); }, 0),
          ordersTotal: live ? (c ? Number(c.orders) : (ordersOk ? ord.length : null)) : ord.length,
          pendingOrders: live ? (c ? Number(c.pending_orders) : (ordersOk ? pend() : null)) : pend(),
          students: live ? (c ? Number(c.students) : null) : DB.students.length,
          coursesTotal: coursesOk ? COURSES.length : null,
          coursesLive: coursesOk ? COURSES.filter(function (x) { return x.status === 'published'; }).length : null,
          pubBooks: DB.books.filter(function (b) { return b.st === 'pub'; }).length
        };
      }
      function kv(v) { return v == null ? '—' : bn(v); }

      /* "Course enrollment status" cards. Live site: real enrollment rows and verified course payments from the server
         (admin_overview_stats), never base number x price. */
      function enrollBars() {
        var live = true, note = live ? SMCV.note() : '';
        if (note) return note;
        var dash = function (t) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + t + '</div>'; };
        if (live && !SMCC.ready) return dash('কোর্স লোড হচ্ছে…');
        if (!COURSES.length) return dash('এখনও কোনো কোর্স নেই।');
        var rows = COURSES.map(function (c) {
          var r = live ? SMCV.course(c.id) : null;
          var en = live ? Number((r && r.enrolled) || 0) : Number(c.en || 0);
          var rev = live ? Number((r && r.revenue) || 0) : en * Number(c.price || 0);
          return { c: c, en: en, rev: rev };
        });
        var mx = rows.reduce(function (m, x) { return Math.max(m, x.en); }, 0);
        return rows.map(function (x) {
          var c = x.c, pct = live ? (mx ? Math.round(x.en * 100 / mx) : 0) : Math.min(100, Math.round((x.en / 400) * 100));
          return '<div style="padding:15px;border-radius:20px;border:1px solid var(--ln);background:rgba(24,20,32,.025)">'
            + '<div style="display:flex;justify-content:space-between;gap:10px;margin-bottom:8px">'
            + '  <b>' + esc(c.title) + '</b>'
            + '  <span style="color:var(--ac);font-weight:700"' + (live ? ' title="যাচাই হওয়া কোর্স পেমেন্ট"' : '') + '>৳' + bn(x.rev) + '</span>'
            + '</div>'
            + '<div class="pf-bar" style="margin-bottom:8px"><i style="width:' + pct + '%"></i></div>'
            + '<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--mu)">'
            + '  <span>' + bn(x.en) + ' জন ভর্তি · ৳' + bn(c.price) + '</span>'
            + '  <span>' + bn(c.lectures) + 'টি লেকচার</span>'
            + '</div>'
            + '</div>';
        }).join('');
      }

      function renderOverview() {
        var k = calcKPIs();
        var chartNote = SMCV.note(); /* '' once the server numbers have loaded */
        var todayIdx = new Date().getDay();
        var todayClass = DB.routine.filter(function (r) { return r.dayIdx === todayIdx; })[0] || DB.routine[0] || { day: '', subject: 'কোনো ক্লাস নেই', time: '', teacher: '' };

        var html = ''
          + todayTasksHtml()
          + quickAddHtml()
          + '<div class="h-today">'
          + '  <div style="display:flex;align-items:center;gap:12px">'
          + '    <span class="live-dot"></span>'
          + '    <div>'
          + '      <b>আজকের ক্লাস (' + esc(todayClass.day) + ')</b> · '
          + '      <span style="color:var(--ac);font-weight:600">' + esc(todayClass.subject) + '</span>'
          + '      <span style="color:var(--mu);font-size:14px"> — ' + esc(todayClass.time) + ' (' + esc(todayClass.teacher) + ')</span>'
          + '    </div>'
          + '  </div>'
          + '  <div style="display:flex;gap:8px;flex-wrap:wrap">'
          + '    <button type="button" class="abtn sm" data-act="send-class-alert"><svg><use href="#i-bell"/></svg><span>রিমাইন্ডার পাঠান</span></button>'
          + '    <button type="button" class="abtn sm" data-nav="routine">রুটিন পরিবর্তন</button>'
          + '  </div>'
          + '</div>'

          + '<div class="ov-h">সংখ্যা ও হিসাব</div>'
          + '<div class="ds-cards">'
          + '  <button type="button" class="ds-card" data-nav="orders">'
          + '    <div class="ds-ci"><svg><use href="#i-taka"/></svg></div>'
          + '    <div><b>' + (k.totalRev == null ? '—' : '৳' + bn(Math.round(k.totalRev / 1000)) + 'K') + '</b><span>মোট রেভিনিউ' + (k.totalRev == null ? '' : ' (৳' + bn(k.totalRev) + ')') + '</span><small>যাচাই হওয়া পেমেন্ট থেকে</small></div>'
          + '  </button>'
          + '  <button type="button" class="ds-card" data-nav="courses">'
          + '    <div class="ds-ci"><svg><use href="#i-cap"/></svg></div>'
          + '    <div><b>' + kv(k.totalEnrolled) + '</b><span>মোট কোর্স ভর্তি</span><small>' + kv(k.coursesLive) + '/' + kv(k.coursesTotal) + 'টি কোর্স চালু</small></div>'
          + '  </button>'
          + '  <button type="button" class="ds-card" data-nav="orders">'
          + '    <div class="ds-ci"><svg><use href="#i-bag"/></svg></div>'
          + '    <div><b>' + kv(k.ordersTotal) + '</b><span>অর্ডার ও পেমেন্ট</span><small class="' + (k.pendingOrders ? 'w' : '') + '">' + kv(k.pendingOrders) + 'টি পেন্ডিং যাচাই</small></div>'
          + '  </button>'
          + '  <button type="button" class="ds-card" data-nav="books">'
          + '    <div class="ds-ci"><svg><use href="#i-book"/></svg></div>'
          + '    <div><b>' + bn(k.pubBooks) + '/' + bn(DB.books.length) + '</b><span>প্রকাশিত বই</span><small>' + kv(k.students) + ' জন শিক্ষার্থী</small></div>'
          + '  </button>'
          + '</div>'

          + '<div style="margin-bottom:18px">'
          + '  <section class="g-card">'
          + '    <div class="g-card-h">'
          + '      <div><h3><svg><use href="#i-taka"/></svg>আয়ের হিসাব</h3><small>কোর্সে ভর্তি ও বই বিক্রি</small></div>'
          + '      <div class="tabs-p" id="ch-tabs">'
          + '        <button type="button" class="tab-b ' + (chartPeriod === '7d' ? 'on' : '') + '" data-ch="7d">৭ দিন</button>'
          + '        <button type="button" class="tab-b ' + (chartPeriod === '30d' ? 'on' : '') + '" data-ch="30d">৩০ দিন</button>'
          + '        <button type="button" class="tab-b ' + (chartPeriod === '1y' ? 'on' : '') + '" data-ch="1y">১ বছর</button>'
          + '      </div>'
          + '    </div>'
          + (chartNote || ('<div class="ch-box"><canvas id="rev-chart"></canvas></div>'
            + '    <div class="ch-legend"><span><i style="background:#ea3a49"></i>কোর্স রেভিনিউ</span><span><i style="background:#e39b0b"></i>বই বিক্রয়</span></div>'))
          + '  </section>'

          + '</div>'

          + '<div class="grid-2">'
          + '  <section class="g-card">'
          + '    <div class="g-card-h"><h3><svg><use href="#i-bag"/></svg>নতুন অর্ডার</h3><button type="button" class="abtn sm" data-nav="orders">সব দেখুন</button></div>'
          + '    <div class="tbl-wrap"><table class="adm-tbl" style="min-width:520px">'
          + '      <thead><tr><th>Order ID</th><th>শিক্ষার্থী</th><th>আইটেম</th><th>পেমেন্ট</th><th>স্ট্যাটাস</th><th>অ্যাকশন</th></tr></thead>'
          + '      <tbody>'
          + DB.orders.slice(0, 5).map(function (o) {
            var stCls = o.status === 'success' ? '' : (o.status === 'pending' ? 'pend' : (o.status === 'shipped' ? 'info' : 'fail'));
            var stTxt = o.status === 'success' ? 'Verified' : (o.status === 'pending' ? 'Pending' : (o.status === 'shipped' ? 'Shipped' : 'Failed'));
            return '<tr>'
              + '<td><b>' + esc(o.id) + '</b><small>' + esc(o.date) + '</small></td>'
              + '<td><b>' + esc(o.student) + '</b><small>' + esc(o.phone) + '</small></td>'
              + '<td>' + esc(o.item) + '</td>'
              + '<td><b>৳' + bn(o.amount) + '</b><small>' + esc(o.method) + '</small></td>'
              + '<td><span class="st-bd ' + stCls + '">' + stTxt + '</span></td>'
              + '<td>' + (o.status === 'pending'
                ? '<button type="button" class="abtn sm ok" data-act="verify-order" data-id="' + esc(o.id) + '"><svg><use href="#i-check"/></svg>অনুমোদন</button>'
                : '<button type="button" class="abtn sm" data-act="view-invoice" data-id="' + esc(o.id) + '">রসিদ</button>') + '</td>'
              + '</tr>';
          }).join('')
          + '      </tbody></table></div>'
          + '  </section>'

          + '  <section class="g-card">'
          + '    <div class="g-card-h"><h3><svg><use href="#i-cap"/></svg>কোর্সে কতজন ভর্তি</h3><button type="button" class="abtn sm" data-nav="courses">ম্যানেজ</button></div>'
          + '    <div style="display:grid;gap:14px">'
          + enrollBars()
          + '    </div>'
          + '  </section>'
          + '</div>';

        return html;
      }

      function drawRevenueChart() {
        var cv = $('#rev-chart');
        if (!cv) return;
        var ctx = cv.getContext('2d');
        var dpr = window.devicePixelRatio || 1;
        var rect = cv.parentElement.getBoundingClientRect();
        cv.width = rect.width * dpr;
        cv.height = rect.height * dpr;
        ctx.scale(dpr, dpr);

        var w = rect.width, h = rect.height;
        ctx.clearRect(0, 0, w, h);

 /* values are taka. the server's real totals (admin_overview_stats), no sample data */
        var data;
        var sr = SMCV.series({ '7d': 'd7', '30d': 'd30', '1y': 'y1' }[chartPeriod] || 'd30');
        if (!sr) return;
        var lab = function (st) {
          var dt = new Date(st + 'T00:00:00');
          if (isNaN(dt.getTime())) return '';
          if (chartPeriod === '7d') return dt.toLocaleDateString('bn-BD', { weekday: 'short' });
          if (chartPeriod === '1y') return dt.toLocaleDateString('bn-BD', { month: 'short' });
          return dt.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short' });
        };
        data = { labels: (sr.starts || []).map(lab), c: (sr.c || []).map(Number), b: (sr.b || []).map(Number) };
        if (data.labels.length < 2) return;
        var peak = Math.max.apply(null, data.c.concat(data.b));
        var maxVal = Math.max(peak, 1) * 1.15;
        var taka = function (v) { return v >= 1000 ? '৳' + bn(Math.round(v / 100) / 10) + 'k' : '৳' + bn(Math.round(v)); };
        var padL = 46, padR = 18, padT = 20, padB = 30;
        var cw = w - padL - padR, ch = h - padT - padB;

        ctx.strokeStyle = 'rgba(24,20,32,0.06)';
        ctx.lineWidth = 1;
        ctx.font = '500 11.5px Outfit, sans-serif';
        ctx.fillStyle = '#7d7b88';
        for (var g = 0; g <= 4; g++) {
          var gy = padT + (ch / 4) * g;
          ctx.beginPath();
          ctx.moveTo(padL, gy);
          ctx.lineTo(w - padR, gy);
          ctx.stroke();
          ctx.fillText(taka(peak > 0 ? maxVal - (maxVal / 4) * g : 0), 4, gy + 4);
        }

        function plotSmooth(arr, strokeCol, fillTop) {
          var pts = arr.map(function (v, i) {
            return {
              x: padL + (cw / (arr.length - 1)) * i,
              y: padT + ch - (v / maxVal) * ch
            };
          });
          var grd = ctx.createLinearGradient(0, padT, 0, padT + ch);
          grd.addColorStop(0, fillTop);
          grd.addColorStop(1, 'rgba(0,0,0,0)');

          ctx.beginPath();
          ctx.moveTo(pts[0].x, padT + ch);
          ctx.lineTo(pts[0].x, pts[0].y);
          for (var i = 0; i < pts.length - 1; i++) {
            var mx = (pts[i].x + pts[i + 1].x) / 2;
            ctx.bezierCurveTo(mx, pts[i].y, mx, pts[i + 1].y, pts[i + 1].x, pts[i + 1].y);
          }
          ctx.lineTo(pts[pts.length - 1].x, padT + ch);
          ctx.closePath();
          ctx.fillStyle = grd;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (var j = 0; j < pts.length - 1; j++) {
            var mx2 = (pts[j].x + pts[j + 1].x) / 2;
            ctx.bezierCurveTo(mx2, pts[j].y, mx2, pts[j + 1].y, pts[j + 1].x, pts[j + 1].y);
          }
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 3;
          ctx.stroke();

          pts.forEach(function (p) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = 2.5;
            ctx.stroke();
          });
        }

        ctx.textAlign = 'left';
        if (peak > 0) {
          plotSmooth(data.c, '#ea3a49', 'rgba(234,58,73,0.32)');
          plotSmooth(data.b, '#e39b0b', 'rgba(224,148,0,0.18)');
        } else {
          ctx.fillStyle = '#7d7b88'; ctx.textAlign = 'center'; ctx.font = '500 13px Outfit, sans-serif';
          ctx.fillText('এই সময়ে কোনো বিক্রয় নেই', padL + cw / 2, padT + ch / 2);
          ctx.font = '500 11.5px Outfit, sans-serif';
        }

        ctx.fillStyle = '#6b6975';
        ctx.textAlign = 'center';
        var every = (data.labels.length > 8 && cw / data.labels.length < 44) ? 2 : 1;/* 12 months on a phone: label every other one */
        data.labels.forEach(function (lb, i) {
          if (i % every) return;
          var lx = padL + (cw / (data.labels.length - 1)) * i;
          ctx.fillText(lb, lx, h - 8);
        });
      }
      window.addEventListener('resize', function () {
        if (curMod === 'overview') drawRevenueChart();
      });

      /* ===== v19: batch/class helpers — the batches table (Admin → ওয়েবসাইট কনটেন্ট → ব্যাচ তালিকা)
         is the single source for every class dropdown, filter and default in the panel ===== */
      function batchNames() {
        return (((typeof DB !== 'undefined' ? DB.content : null) || {}).batches || [])
          .filter(function (b) { return b && b.active !== false && b.name; })
          .map(function (b) { return String(b.name); });
      }
      function batchDatalist(extra) {
        var names = batchNames();
        (extra || []).forEach(function (n) { n = String(n || '').trim(); if (n && names.indexOf(n) < 0) names.push(n); });
        return '<datalist id="smc-batch-dl">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
      }
      function catKeyOf(name) {
        var s = String(name || '').trim().toLowerCase();
        if (s.indexOf('ssc') === 0) return 'ssc';
        if (s.indexOf('hsc') === 0) return 'hsc';
        return (s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'other').slice(0, 24);
      }

 /* MODULE 2: COURSES & CURRICULUM MANAGER */
      function renderCourses() {
        var gd = SMCC.guard(); if (gd) return gd;
        var q = modFilter.courseQ.trim().toLowerCase();
        var cat = modFilter.courseCat;
 /* v19: filter tabs come from the courses' own class groups (derived from the batches table), not a fixed enum */
        var catKeys = ['all'];
        COURSES.forEach(function (c) { var k = c.catKey || 'other'; if (catKeys.indexOf(k) < 0) catKeys.push(k); });
        if (cat !== 'all' && catKeys.indexOf(cat) < 0) { modFilter.courseCat = 'all'; cat = 'all'; }
        var tabLbl = { ssc: 'SSC', hsc: 'HSC', c68: 'Class 6–8' };
        var list = COURSES.filter(function (c) {
          var matchCat = cat === 'all' || c.catKey === cat;
          var matchQ = !q || (c.title + ' ' + c.cat + ' ' + c.teacher).toLowerCase().indexOf(q) > -1;
          return matchCat && matchQ;
        });

        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>কোর্স ও কারিকুলাম</h2><p>ওয়েবসাইটের সকল কোর্স, বান্ডেল সাব-কোর্স এবং চ্যাপ্টার কারিকুলাম নিয়ন্ত্রণ করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="abtn" data-act="manage-batches"><svg><use href="#i-Layers"/></svg><span>ব্যাচ ম্যানেজ</span></button>'
          + '    <button type="button" class="abtn" data-nav="routine"><svg><use href="#i-cal"/></svg><span>ক্লাস রুটিন</span></button>'
          + '    <button type="button" class="rb" data-act="new-course"><svg><use href="#i-plus"/></svg><span>নতুন কোর্স তৈরি</span></button>'
          + '  </div>'
          + '</div>'

          + '<div class="tbar">'
          + '  <div class="tabs-p">'
          + catKeys.map(function (k) {
            var l = k === 'all' ? 'সব কোর্স (' + bn(COURSES.length) + ')'
              : tabLbl[k] || ((COURSES.filter(function (c) { return (c.catKey || 'other') === k; })[0] || {}).cat || k);
            return '<button type="button" class="tab-b ' + (cat === k ? 'on' : '') + '" data-ccat="' + esc(k) + '">' + esc(l) + '</button>';
          }).join('')
          + '  </div>'
          + '  <label class="srch-in"><svg><use href="#i-search"/></svg><input id="c-srch" type="search" value="' + esc(modFilter.courseQ) + '" placeholder="কোর্স খুঁজুন"></label>'
          + '</div>'

          + '<div class="grid-cards">'
          + list.map(function (c) {
            var off = c.old > c.price ? Math.round(((c.old - c.price) / c.old) * 100) : 0;
            return '<article class="adm-cc">'
              + '<div class="ban' + (c.thumbnail ? ' has-img' : '') + '" style="background:' + (c.thumbnail ? 'url(\'' + esc(cssVal(c.thumbnail, true)) + '\') center/cover no-repeat' : 'none') + '">'
              + '  <span class="off">' + bn(off) + '% OFF</span>'
              + '  <span class="tl">SHAFIK MATH CARE</span>'
              + '  <h3>' + esc(c.h1) + '<b>' + esc(c.h2) + '</b></h3>'
              + '  <div class="chips">' + (c.chips || []).map(function (ch) { return '<span>' + esc(ch) + '</span>'; }).join('') + '</div>'
              + '</div>'
              + '<div class="adm-cc-meta">'
              + '  <div><s>৳' + bn(c.old) + '</s><b>৳' + bn(c.price) + '</b></div>'
              + '  <span class="adm-cc-en"><svg><use href="#i-users"/></svg>' + bn(c.en) + '</span>'
              + '</div>'
              + '<div style="padding:0 4px;color:var(--ac);font-size:13px;font-weight:700;text-transform:uppercase">' + esc(c.cat) + ' · ' + esc(c.teacher) + '</div>'
              + '<h3 class="adm-cc-ttl">' + esc(c.title) + '</h3>'
              + '<div class="adm-cc-sub">'
              + '  <span><svg><use href="#i-Layers"/></svg>' + bn((c.modules || []).length) + 'টি মডিউল</span>'
              + '  <span><svg><use href="#i-cap"/></svg>' + bn(c.lectures) + 'টি লেকচার</span>'
              + ((c.bundles || []).length ? '<span><svg><use href="#i-grid"/></svg>' + bn(c.bundles.length) + 'টি বান্ডেল</span>' : '')
              + '</div>'
              + '<div class="adm-cc-ft">'
              + '  <button type="button" class="abtn sm" data-act="edit-course" data-id="' + esc(c.id) + '"><svg><use href="#i-edit"/></svg><span>কোর্স এডিট</span></button>'
              + '  <button type="button" class="abtn sm" data-act="edit-curriculum" data-id="' + esc(c.id) + '"><svg><use href="#i-Layers"/></svg><span>কারিকুলাম</span></button>'
              + '  <button type="button" class="abtn sm del" data-act="del-course" data-id="' + esc(c.id) + '" aria-label="Delete"><svg><use href="#i-trash"/></svg></button>'
              + '</div>'
              + '</article>';
          }).join('')
          + '</div>';

        return html;
      }

      var BANNER_THEMES = {
        crimson: ['Crimson Signature', 'radial-gradient(circle at 50% 30%,rgba(223,34,50,.48),transparent 58%),linear-gradient(160deg,#1a0a0c,#050505)'],
        navy: ['Royal Navy Blue', 'radial-gradient(circle at 50% 30%,rgba(43,91,214,.55),transparent 55%),linear-gradient(160deg,#07122e,#050505)'],
        magenta: ['Deep Magenta', 'radial-gradient(circle at 50% 30%,rgba(214,31,122,.5),transparent 55%),linear-gradient(160deg,#240617,#050505)'],
        emerald: ['Emerald Matrix', 'radial-gradient(circle at 50% 30%,rgba(53,194,138,.45),transparent 55%),linear-gradient(160deg,#062118,#050505)'],
        amber: ['Golden Amber', 'radial-gradient(circle at 50% 30%,rgba(216,154,16,.48),transparent 55%),linear-gradient(160deg,#261a04,#050505)']
      };

      function openCourseEditor(courseId) {
        var existing = COURSES.filter(function (x) { return x.id === courseId; })[0];
        var BNS = batchNames(); /* v19: the batches table is the only source for the class dropdown */
        var fb = BNS[0] || '';
        var c = existing ? JSON.parse(JSON.stringify(existing)) : {
          id: 'course-' + Date.now().toString(36),
          cat: fb,
          catKey: catKeyOf(fb),
          sh: 'New Course',
          title: '',
          h1: '',
          h2: '',
          chips: fb ? [fb] : [],
          old: 3500,
          price: 2200,
          en: 0,
          rate: 4.9,
          reviews: 10,
          lectures: 45,
          duration: '৩ মাস',
          teacher: 'Shafik Sir',
          buyUrl: '',
          theme: 'crimson',
          bg: BANNER_THEMES.crimson[1],
          status: 'published',
          inc: [],
          who: [],
          bundles: [],
          modules: [{ title: 'চ্যাপ্টার ১ – মূল ধারণা', sub: '৪টি ক্লাস · কনসেপ্ট ও প্র্যাকটিস', topics: ['বেসিক আলোচনা ও সূত্র', 'টাইপভিত্তিক গাণিতিক সমস্যা'] }]
        };

        var html = ''
          + '<form id="f-course" novalidate>'
          + lvPreviewHtml()
          + '  <div class="f-sec">মূল তথ্য</div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>কোর্সের পূর্ণ নাম (Title)</span><input name="title" required value="' + esc(c.title) + '" placeholder="কোর্সের নাম"></label>'
          + '    <label class="fld"><span>ক্লাস / ব্যাচ (তালিকা: ওয়েবসাইট কনটেন্ট → ব্যাচ তালিকা)</span><select name="batch">'
          + [''].concat(BNS).map(function (n) { var cur = (c.chips || [])[0] || ''; return '<option value="' + esc(n) + '"' + (cur === n ? ' selected' : '') + '>' + (n || '— ব্যাচ বেছে নিন —') + '</option>'; }).join('')
          + '    </select></label>'
          + '  </div>'
          + '  <div class="f-sec">মূল্য</div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>রেগুলার মূল্য (৳)</span><input name="old" type="number" inputmode="numeric" value="' + Number(c.old) + '"></label>'
          + '    <label class="fld"><span>ডিসকাউন্ট মূল্য (৳) — এটাই ছাত্র দেবে</span><input name="price" type="number" inputmode="numeric" value="' + Number(c.price) + '"></label>'
          + '  </div>'
          + '  <label class="fld"><span>পেমেন্ট / কেনার লিংক (না থাকলে খালি রাখুন)</span><input name="buyUrl" value="' + esc(c.buyUrl) + '"></label>'
          + '  <div class="f-sec">ছবি</div>'
          + renderImgUploaderHtml({ id: 'c-thumb', label: 'কোর্সের ছবি', currentUrl: c.thumbnail || '', fieldName: 'thumbnail', hint: 'ছবি সিলেক্ট করুন বা লিংক দিন' })
          + '  <details class="more-opt"><summary>আরও অপশন (দরকার না হলে খুলতে হবে না)</summary>'
          + '    <div class="f-grid three">'
          + '      <label class="fld"><span>ভর্তি শিক্ষার্থী সংখ্যা</span><input name="en" type="number" inputmode="numeric" value="' + Number(c.en) + '"></label>'
          + '      <label class="fld"><span>মোট লেকচার সংখ্যা</span><input name="lectures" type="number" inputmode="numeric" value="' + Number(c.lectures) + '"></label>'
          + '      <label class="fld"><span>কোর্সের মেয়াদ</span><input name="duration" value="' + esc(c.duration) + '" placeholder="৩ মাস"></label>'
          + '    </div>'
          + '    <label class="fld"><span>প্রধান শিক্ষক</span><input name="teacher" value="' + esc(c.teacher) + '"></label>'
          + '    <label class="fld"><span>কোর্সে যা যা থাকছে (প্রতি লাইনে একটি)</span><textarea name="inc">' + esc((c.inc || []).join('\n')) + '</textarea></label>'
          + '    <label class="fld"><span>কারা এই কোর্সটি করবে? (প্রতি লাইনে একটি)</span><textarea name="who">' + esc((c.who || []).join('\n')) + '</textarea></label>'
          + '  </details>'
          + '  <div class="sh-act" style="display:flex;gap:10px;margin-top:16px">'
          + '    <button type="button" class="abtn" style="flex:1" id="c-cancel">বাতিল</button>'
          + '    <button type="submit" class="rb" style="flex:2"><svg><use href="#i-check"/></svg><span>কোর্স সেভ করুন</span></button>'
          + '  </div>'
          + '</form>';

        openModal(existing ? 'কোর্স এডিট করুন' : 'নতুন কোর্স তৈরি করুন', html, function (box) {
          var lvC = lvBind(box, function (f) { return { img: f.thumbnail ? f.thumbnail.value : '', title: f.title.value, price: f.price.value, old: f.old.value }; });
          setupImgUploaderEvents(box, 'c-thumb', function (url) { c.thumbnail = url; lvC(); });
          $('#c-cancel', box).onclick = closeModal;
          $('#f-course', box).onsubmit = function (e) {
            e.preventDefault();
            var f = e.target;
            c.thumbnail = f.thumbnail ? f.thumbnail.value.trim() : '';
            if (!f.title.value.trim()) { f.title.focus(); return toast('কোর্সের নাম লিখুন'); }
            var bn0 = f.batch.value; /* v19: class comes from the batches table - cat/catKey derive from it so the card never contradicts itself */
            if (!bn0) { f.batch.focus(); return toast('ক্লাস / ব্যাচ বেছে নিন — তালিকা ওয়েবসাইট কনটেন্ট → ব্যাচ তালিকায় তৈরি হয়'); }
            c.title = f.title.value.trim();
            c.cat = bn0;
            c.sh = bn0;
            c.catKey = catKeyOf(bn0);
            c.h1 = '';
            c.h2 = '';
            c.old = Math.max(0, Number(f.old.value) || 0);
            c.price = Math.max(0, Number(f.price.value) || 0);
            c.en = Math.max(0, Number(f.en.value) || 0);
            c.lectures = Math.max(1, Number(f.lectures.value) || 1);
            c.duration = f.duration.value.trim() || '৩ মাস';
            c.teacher = f.teacher.value.trim() || 'Shafik Sir';
            c.chips = [bn0];
            c.buyUrl = f.buyUrl.value.trim() || '#courses';
            c.inc = f.inc.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
            c.who = f.who.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);

            saveCourse(c).then(function () {
              closeModal();
              renderMain();
              toast('✓ “' + (c.title || 'কোর্স') + '” সেভ হয়েছে');
            }).catch(function () { });
          };
        }, true);
      }

      function openCurriculumEditor(courseId) {
        /* A-04 fix: the old 'কারিকুলাম মডিউল' editor silently DISCARDED its data on a live site —
           the course row mapping never sent modules to the server, and the public outline is built
           from the real subjects/chapters of the Course Builder. This editor now manages only what
           actually persists: the bundle sub-courses (saved with saveCourse). To change the outline,
           use Courses → Course Builder (subjects + chapters). */
        var c0 = COURSES.filter(function (x) { return x.id === courseId; })[0];
        if (!c0) return;
        var c = JSON.parse(JSON.stringify(c0)); /* edit a copy; it replaces the course only after the server accepts the save */

        function drawContent() {
          var bHtml = (c.bundles || []).map(function (b, idx) {
            return '<div style="display:grid;grid-template-columns:110px 1fr 90px auto;gap:8px;align-items:center;margin-bottom:8px" data-bidx="' + idx + '">'
              + '<input class="b-cd" value="' + esc(b.code) + '" placeholder="কোড" style="padding:11px;border-radius:12px;border:1px solid var(--ln2);background:rgba(24,20,32,.05)">'
              + '<input class="b-nm" value="' + esc(b.name) + '" placeholder="কোর্সের নাম" style="padding:11px;border-radius:12px;border:1px solid var(--ln2);background:rgba(24,20,32,.05)">'
              + '<input class="b-lc" type="number" value="' + Number(b.lectures || 20) + '" placeholder="ক্লাস" style="padding:11px;border-radius:12px;border:1px solid var(--ln2);background:rgba(24,20,32,.05)">'
              + '<button type="button" class="abtn sm del" data-rm-bun="' + idx + '">×</button>'
              + '</div>';
          }).join('');

          shB.innerHTML = ''
            + '<p style="margin:0 0 14px;color:var(--mu);font-size:14px"><b>' + esc(c.title) + '</b>-এর বান্ডেল সাব-কোর্স কাস্টমাইজ করুন। কোর্সের আউটলাইন (মডিউল ও চ্যাপ্টার) Course Builder-এর সাবজেক্ট/চ্যাপ্টার থেকে স্বয়ংক্রিয়ভাবে আসে।</p>'
            + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">'
            + '  <h4 style="margin:0;font-size:16px">বান্ডেলে অন্তর্ভুক্ত সাব-কোর্স (' + bn((c.bundles || []).length) + ')</h4>'
            + '  <button type="button" class="abtn sm" id="btn-add-bun"><svg><use href="#i-plus"/></svg>বান্ডেল কোর্স যোগ</button>'
            + '</div>'
            + '<div id="bun-list">' + (bHtml || '<p style="color:var(--mu);font-size:13.5px">একক কোর্সের জন্য বান্ডেল খালি রাখুন।</p>') + '</div>'
            + '<button type="button" class="rb f" id="btn-save-cur" style="margin-top:18px"><svg><use href="#i-check"/></svg><span>বান্ডেল সেভ করুন</span></button>';

          function syncFromDOM() {
            c.bundles = $$('[data-bidx]', shB).map(function (row, i) {
              var grads = ['linear-gradient(135deg,#b81d29,#df2232)', 'linear-gradient(135deg,#0f2a7a,#2b5bd6)', 'linear-gradient(135deg,#7a0a45,#d61f7a)', 'linear-gradient(135deg,#7a5200,#d89a10)'];
              return {
                code: $('.b-cd', row).value.trim() || 'PART',
                name: $('.b-nm', row).value.trim() || 'Sub Course',
                lectures: Number($('.b-lc', row).value) || 20,
                grad: grads[i % grads.length]
              };
            });
          }

          $('#btn-add-bun', shB).onclick = function () {
            syncFromDOM();
            c.bundles.push({ code: 'NEW', name: 'নতুন বান্ডেল', lectures: 25, grad: 'linear-gradient(135deg,#b81d29,#df2232)' }); /* v19: no hardcoded batch in the default name */
            drawContent();
          };
          $$('[data-rm-bun]', shB).forEach(function (b) {
            b.onclick = function () { syncFromDOM(); c.bundles.splice(Number(b.dataset.rmBun), 1); drawContent(); };
          });
          $('#btn-save-cur', shB).onclick = function () {
            syncFromDOM();
            saveCourse(c).then(function () {
              closeModal();
              renderMain();
              toast('বান্ডেল আপডেট হয়েছে');
            }).catch(function () { });
          };
        }

        openModal('বান্ডেল এডিটর', '', drawContent, true);
      }

 /* MODULE 3: BOOKS & INVENTORY MANAGER */
      function renderBooks() {
        var q = modFilter.bookQ.trim().toLowerCase();
        var tab = modFilter.bookTab;
        var list = DB.books.filter(function (b) {
          var matchTab = tab === 'all' || b.st === tab;
          var matchQ = !q || (b.t + ' ' + b.s + ' ' + b.au + ' ' + b.cat).toLowerCase().indexOf(q) > -1;
          return matchTab && matchQ;
        });

        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>বই ও ইনভেন্টরি</h2><p>প্রকাশিত ও আসন্ন বইয়ের কভার ছবি, মূল্য এবং স্টক নিয়ন্ত্রণ করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="abtn" data-act="book-waitlist"><svg><use href="#i-users"/></svg><span>ওয়েটলিস্ট</span></button>'
          + '    <button type="button" class="rb" data-act="new-book"><svg><use href="#i-plus"/></svg><span>নতুন বই যোগ করুন</span></button>'
          + '  </div>'
          + '</div>'

          + '<div class="tbar">'
          + '  <div class="tabs-p">'
          + '    <button type="button" class="tab-b ' + (tab === 'all' ? 'on' : '') + '" data-btab="all">সব বই (' + bn(DB.books.length) + ')</button>'
          + '    <button type="button" class="tab-b ' + (tab === 'pub' ? 'on' : '') + '" data-btab="pub">প্রকাশিত (' + bn(DB.books.filter(function (b) { return b.st === 'pub'; }).length) + ')</button>'
          + '    <button type="button" class="tab-b ' + (tab === 'soon' ? 'on' : '') + '" data-btab="soon">আসন্ন (' + bn(DB.books.filter(function (b) { return b.st === 'soon'; }).length) + ')</button>'
          + '  </div>'
          + '  <label class="srch-in"><svg><use href="#i-search"/></svg><input id="b-srch" type="search" value="' + esc(modFilter.bookQ) + '" placeholder="বই খুঁজুন"></label>'
          + '</div>'

          + '<div class="grid-books">'
          + list.map(function (b) {
            var soon = b.st === 'soon';
            return '<article class="adm-bk">'
              + '<div class="adm-bk-top">'
              + '  <div class="bk-cv' + (b.cover ? ' has-img' : ' no-img') + '" style="--a:' + esc(cssVal(b.a)) + ';--b:' + esc(cssVal(b.b)) + '">'
              + '    <small>SHAFIK<br>MATH CARE</small>'
              + '    <h3>' + esc(b.t) + '<b>' + esc(b.s) + '</b></h3>'
              + '    <em>' + esc(b.sym) + '</em>'
              + (b.cover ? '<img src="' + esc(b.cover) + '" alt="' + esc(b.t) + ' কভার" loading="lazy" onerror="this.remove()">' : '<span class="bk-nophoto">ছবি নেই</span>')
              + '  </div>'
              + '  <div style="display:flex;flex-direction:column;gap:5px;min-width:0">'
              + '    <span class="st-bd ' + (soon ? 'soon' : '') + '" style="align-self:flex-start">' + (soon ? 'আসন্ন' : (b.tag || 'প্রকাশিত')) + '</span>'
              + '    <h3 style="margin:4px 0 0;font-size:17px;line-height:1.3">' + esc(b.t) + '</h3>'
              + '    <small style="color:var(--mu);font-size:12.5px">' + esc(b.s) + '</small>'
              + '    <small style="color:var(--ac);font-weight:600">' + esc(b.au) + ' · ' + esc(b.cat) + '</small>'
              + '    <div style="margin-top:4px">'
              + '      <b style="font-size:20px;color:var(--tx)">৳' + bn(b.p) + '</b> '
              + '      <s style="color:var(--mu);font-size:13px">৳' + bn(b.o) + '</s>'
              + '    </div>'
              + '    <small style="color:var(--mu);font-size:12px">' + (soon ? 'ওয়েটলিস্ট: ' + bn(b.waitlist || 0) + ' জন' : 'স্টক: ' + bn(b.stock || 0) + ' কপি · ' + bn(b.pg) + ' পৃষ্ঠা') + '</small>'
              + '  </div>'
              + '</div>'
              + '<div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-top:auto;padding-top:10px;border-top:1px solid var(--ln)">'
              + '  <button type="button" class="abtn sm" data-act="edit-book" data-id="' + esc(b.id) + '"><svg><use href="#i-edit"/></svg><span>এডিট</span></button>'
              + '  <button type="button" class="abtn sm ' + (soon ? 'ok' : 'warn') + '" data-act="toggle-book" data-id="' + esc(b.id) + '">' + (soon ? 'প্রকাশ করুন' : 'আসন্ন করুন') + '</button>'
              + '  <button type="button" class="abtn sm del" data-act="del-book" data-id="' + esc(b.id) + '" aria-label="Delete"><svg><use href="#i-trash"/></svg></button>'
              + '</div>'
              + '</article>';
          }).join('')
          + '</div>';

        return html;
      }

 /* PF-A6: book waitlist viewer ("প্রকাশ হলে জানাও" numbers, stored by join_book_waitlist) */
      function openBookWaitlist() {
        if (!SMCL.on) {
          toast('ওয়েটলিস্ট সার্ভারে জমা হয় — শিক্ষার্থীরা নম্বর দিলে এখানে দেখা যাবে।');
          return;
        }
        toast('ওয়েটলিস্ট লোড হচ্ছে…');
        SMCL.api('GET', '/rest/v1/book_waitlist?select=book_id,phone,created_at&order=created_at.desc&limit=500').then(function (rows) {
          rows = rows || [];
          if (!rows.length) { openModal('বই ওয়েটলিস্ট', '<p style="margin:0;color:var(--mu)">এখনো কেউ নম্বর দেয়নি। সাইটের আসন্ন বইয়ের "প্রকাশ হলে জানাও" বাটনে নম্বর এলে এখানে দেখা যাবে।</p>'); return; }
          var name = {};
          (DB.books || []).forEach(function (b) { name[b.id] = b.t; });
          var byBook = {};
          rows.forEach(function (r) {
            var k = r.book_id;
            (byBook[k] = byBook[k] || []).push(r);
          });
          var total = rows.length;
          var allPhones = [];
          var html = '<p style="margin:0 0 12px;color:var(--mu)">মোট <b>' + bn(total) + '</b>টি নম্বর · <b>' + bn(Object.keys(byBook).length) + '</b>টি বই</p>'
            + '<div style="display:grid;gap:10px;max-height:56vh;overflow:auto">'
            + Object.keys(byBook).map(function (k) {
              var list = byBook[k], phones = list.map(function (r) { return r.phone; });
              allPhones = allPhones.concat(phones);
              return '<div style="border:1px solid var(--ln);border-radius:14px;padding:12px">'
                + '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:8px">'
                + '<b>' + esc(name[k] || k) + '</b><span class="st-bd">' + bn(list.length) + 'টি</span></div>'
                + '<div style="display:flex;flex-wrap:wrap;gap:6px">'
                + phones.map(function (p) { return '<span style="font-family:monospace;background:var(--s1);border:1px solid var(--ln);border-radius:8px;padding:3px 8px;font-size:13px">' + esc(p) + '</span>'; }).join('')
                + '</div></div>';
            }).join('')
            + '</div>'
            + '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">'
            + '<button type="button" class="abtn sm" data-wl="copy"><svg><use href="#i-copy"/></svg><span>সব নম্বর কপি</span></button>'
            + '<button type="button" class="abtn sm" data-wl="csv"><svg><use href="#i-dl"/></svg><span>CSV</span></button>'
            + '</div>';
          openModal('বই ওয়েটলিস্ট', html, function (box) {
            box.querySelector('[data-wl="copy"]').onclick = function () {
              var s = allPhones.join('\n');
              (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(s) : Promise.reject())
                .then(function () { toast(bn(allPhones.length) + 'টি নম্বর কপি হয়েছে'); })
                .catch(function () { toast('কপি করা যায়নি, CSV ডাউনলোড করুন', 'error'); });
            };
            box.querySelector('[data-wl="csv"]').onclick = function () {
              var cell = function (v) { var s2 = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s2)) s2 = "'" + s2; return '"' + s2.replace(/"/g, '""') + '"'; };
              var csv = '\ufeff' + 'Book,Phone,Date\r\n'
                + rows.map(function (r) { return [name[r.book_id] || r.book_id, r.phone, r.created_at ? new Date(r.created_at).toLocaleString('bn-BD') : ''].map(cell).join(','); }).join('\r\n');
              var a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
              a.download = 'book-waitlist.csv';
              document.body.appendChild(a); a.click(); a.remove();
            };
          });
        }).catch(function (e) { toast(errMsg(e), 'error'); });
      }

      function openBookEditor(bookId) {
        var existing = DB.books.filter(function (x) { return x.id === bookId; })[0];
        var b = existing ? JSON.parse(JSON.stringify(existing)) : {
          id: 'bk-' + Date.now().toString(36),
          t: '',
          s: '',
          au: '',
          cat: 'SSC',
          st: 'pub',
          p: 400,
          o: 500,
          pg: 320,
          rt: 0,
          rv: 0,
          tag: '',
          a: '#ea3a49',
          b: '#6e1a2a',
          sym: '∑',
          stock: 0,
          waitlist: 0,
          d: 'সহজ ভাষায় ধারণা, ধাপে ধাপে সমাধান এবং বোর্ড প্রশ্নের পূর্ণাঙ্গ অনুশীলন।',
          f: ['অধ্যায়ভিত্তিক সহজ ব্যাখ্যা', 'ধাপে ধাপে সমাধান ও শর্টকাট', 'বোর্ড প্রশ্ন ও অনুশীলনী']
        };

        var html = ''
          + '<form id="f-book" novalidate>'
          + lvPreviewHtml()
          + '  <div class="f-sec">কভার</div>'
          + renderImgUploaderHtml({ id: 'bk-cover', label: 'বইয়ের কভার ছবি (আসল ছবি)', currentUrl: b.cover || '', fieldName: 'cover', previewClass: 'book', hint: 'সামনের কভারের ছবি · ৩:৪ অনুপাত সবচেয়ে ভালো' })
          + '  <div class="f-sec">আরও ছবি (ঐচ্ছিক — সর্বোচ্চ ৪টি)</div>'
          + [1, 2, 3, 4].map(function (n) { return renderImgUploaderHtml({ id: 'bk-g' + n, label: (n === 1 ? 'পেছনের কভার' : 'অতিরিক্ত ছবি ' + bn(n - 1)), currentUrl: (b.gal || [])[n - 1] || '', fieldName: 'g' + n, previewClass: 'book', hint: 'খালি রাখলে এই ছবিটি দেখাবে না' }); }).join('')
          + '  <div class="f-sec">বইয়ের তথ্য</div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>বইয়ের প্রধান নাম</span><input name="t" required value="' + esc(b.t) + '" placeholder="বইয়ের নাম"></label>'
          + '    <label class="fld"><span>বাংলা সাব-টাইটেল</span><input name="s" required value="' + esc(b.s) + '" placeholder="সাব-টাইটেল"></label>'
          + '  </div>'
          + '  <div class="f-grid three">'
          + '    <label class="fld"><span>লেখক</span><input name="au" value="' + esc(b.au) + '"></label>'
          + '    <label class="fld"><span>শ্রেণি / ক্যাটাগরি (ব্যাচ তালিকা থেকে সাজেশন)</span><input name="cat" list="smc-batch-dl" value="' + esc(b.cat) + '">' + batchDatalist([b.cat]) + '</label>'
          + '    <label class="fld"><span>স্ট্যাটাস</span><select name="st">'
          + '      <option value="pub"' + (b.st === 'pub' ? ' selected' : '') + '>প্রকাশিত (Published)</option>'
          + '      <option value="soon"' + (b.st === 'soon' ? ' selected' : '') + '>আসন্ন (Upcoming)</option>'
          + '    </select></label>'
          + '  </div>'
          + '  <div class="f-sec">মূল্য ও স্টক</div>'
          + '  <div class="f-grid three">'
          + '    <label class="fld"><span>বিক্রয় মূল্য (৳)</span><input name="p" type="number" value="' + Number(b.p) + '"></label>'
          + '    <label class="fld"><span>পূর্বের মূল্য (৳)</span><input name="o" type="number" value="' + Number(b.o) + '"></label>'
          + '    <label class="fld"><span>পৃষ্ঠা সংখ্যা</span><input name="pg" type="number" value="' + Number(b.pg) + '"></label>'
          + '  </div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>স্টক কপি সংখ্যা</span><input name="stock" type="number" value="' + Number(b.stock || 0) + '"></label>'
          + '    <label class="fld"><span>ব্যাজ ট্যাগ</span><input name="tag" value="' + esc(b.tag) + '" placeholder="নতুন"></label>'
          + '  </div>'
          + '  <details class="bk-fallback"><summary>ছবি না থাকলে ডিফল্ট কভার (ঐচ্ছিক)</summary>'
          + '    <div class="f-grid three" style="margin-top:12px">'
          + '    <label class="fld"><span>কভার প্রতীক (Symbol)</span><input name="sym" value="' + esc(b.sym) + '" placeholder="∑"></label>'
          + '    <label class="fld"><span>কভার প্রাইমারি কালার</span><input name="a" type="color" value="' + esc(b.a) + '" style="height:48px;padding:4px"></label>'
          + '    <label class="fld"><span>কভার ডার্ক কালার</span><input name="b" type="color" value="' + esc(b.b) + '" style="height:48px;padding:4px"></label>'
          + '    </div></details>'
          + '  <div class="f-sec">বিবরণ</div>'
          + '  <label class="fld"><span>বইয়ের সংক্ষিপ্ত বিবরণ</span><textarea name="d">' + esc(b.d) + '</textarea></label>'
          + '  <label class="fld"><span>বইয়ের বিশেষত্ব (প্রতি লাইনে একটি পয়েন্ট)</span><textarea name="f">' + esc((b.f || []).join('\n')) + '</textarea></label>'
          + '  <div class="sh-act" style="display:flex;gap:10px;margin-top:16px">'
          + '    <button type="button" class="abtn" style="flex:1" id="bk-cancel">বাতিল</button>'
          + '    <button type="submit" class="rb" style="flex:2"><svg><use href="#i-check"/></svg><span>বই সেভ করুন</span></button>'
          + '  </div>'
          + '</form>';

        openModal(existing ? 'বই এডিট করুন' : 'নতুন বই যোগ করুন', html, function (box) {
          $('#bk-cancel', box).onclick = closeModal;
          var lvB = lvBind(box, function (f) { return { img: f.cover ? f.cover.value : '', title: f.t.value, price: f.p.value, old: f.o.value }; });
          setupImgUploaderEvents(box, 'bk-cover', function (url) { b.cover = url; lvB(); });
          [1, 2, 3, 4].forEach(function (n) { setupImgUploaderEvents(box, 'bk-g' + n, function () { }); });
          $('#f-book', box).onsubmit = function (e) {
            e.preventDefault();
            var f = e.target;
            if (!f.t.value.trim()) { f.t.focus(); return toast('বইয়ের নাম লিখুন'); }
            var cv = f.cover ? f.cover.value.trim() : '';
            if (cv && !/^(https?:)?\/\//i.test(cv) && cv.indexOf('data:image/') !== 0) { f.cover.focus(); return toast('কভার ছবির সঠিক লিংক দিন'); }
            b.cover = cv;
            var gal = [];
            for (var gi = 1; gi <= 4; gi++) {
              var gf = f['g' + gi], gv = gf ? gf.value.trim() : '';
              if (!gv) continue;
              if (!/^(https?:)?\/\//i.test(gv) && gv.indexOf('data:image/') !== 0) { gf.focus(); return toast('ছবির সঠিক লিংক দিন'); }
              gal.push(gv);
            }
            b.gal = gal;
            b.t = f.t.value.trim();
            b.s = f.s.value.trim();
            b.au = f.au.value.trim(); /* B-03: no fabricated author - leave empty and let the admin type the real one */
            b.cat = f.cat.value;
            b.st = f.st.value;
            b.p = Math.max(0, Number(f.p.value) || 0);
            b.o = Math.max(0, Number(f.o.value) || 0);
            b.pg = Math.max(1, Number(f.pg.value) || 200);
            b.stock = Math.max(0, Number(f.stock.value) || 0);
            b.tag = f.tag.value.trim();
            b.sym = f.sym.value.trim() || '∑';
            b.a = f.a.value || '#ea3a49';
            b.b = f.b.value || '#6e1a2a';
            b.d = f.d.value.trim();
            b.f = f.f.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);

            if (existing) {
              var idx = DB.books.findIndex(function (x) { return x.id === bookId; });
              if (idx > -1) DB.books[idx] = b;
            } else {
              DB.books.unshift(b);
            }
            saveDB();
            closeModal();
            renderMain();
            savedToast('বইয়ের তথ্য সেভ হয়েছে');
          };
        }, true);
      }

 /* MODULE 4: ORDERS & PAYMENTS */
      function syncFulfil(o) {
        var paid = o.status === 'success' || o.status === 'shipped';
        if (o.type === 'book') {
          var b = DB.books.filter(function (x) { return x.t === o.item; })[0];
          if (!b) return;
          if (paid && !o.stk) { b.stock = Math.max(0, (b.stock || 0) - 1); o.stk = 1; }
          else if (!paid && o.stk) { b.stock = (b.stock || 0) + 1; o.stk = 0; }
        } else {
          var c = COURSES.filter(function (x) { return x.title === o.item; })[0];
          if (!c) return;
          if (paid && !o.enr) { c.en = (c.en || 0) + 1; o.enr = 1; }
          else if (!paid && o.enr) { c.en = Math.max(0, (c.en || 0) - 1); o.enr = 0; }
        }
      }
      var ST_LBL = { pending: 'অপেক্ষমাণ', success: 'কনফার্মড', shipped: 'পাঠানো হয়েছে', failed: 'বাতিল/ব্যর্থ' };
      var PAY_LBL = { unpaid: 'অপরিশোধিত', submitted: 'যাচাই চলছে', paid: '✓ পেমেন্ট সম্পন্ন', refunded: 'রিফান্ডেড' };

      function renderPayments() {
        var P = SMCGP;
        var hd = '<div class="pg-hd"><div><h2>পেমেন্ট যাচাই</h2><p>শিক্ষার্থীর পাঠানো Transaction ID মোবাইল ব্যাংকিং মেসেজের সাথে মিলিয়ে যাচাই করুন। অর্ডার কনফার্ম আলাদাভাবে “কোর্স অর্ডার” পেজ থেকে হবে।</p></div>'
          + '<div class="pg-hd-act"><button type="button" class="abtn" data-gwreload="1"><svg><use href="#i-dl"/></svg><span>রিফ্রেশ</span></button></div></div>';
        if (!SMCL.on) return hd + '<section class="g-card"><p>সার্ভারের সাথে সংযোগ নেই।</p></section>';
        if (!P.ready) return hd + '<section class="g-card"><p>পেমেন্ট লোড হচ্ছে…</p></section>';
        if (P.err && !P.list.length) return hd + '<section class="g-card"><p>' + esc(P.err) + '</p><button type="button" class="abtn sm" data-gwreload="1">আবার চেষ্টা করুন</button></section>';

        var nos = P.nos();
        var q = String(P.q || '').trim().toLowerCase().replace(/^#/, '');
        var list = (P.list || []).filter(function (p) {
          var od = P.order(p) || {};
          var oid = p.order_id || (p.gw_intents || {}).order_id || '';
          return !q || (String(p.trx || '') + ' ' + String(od.phone || '') + ' ' + String(od.student || '') + ' ' + String(od.item || '') + ' ' + String(oid) + ' ' + pn2(nos[p.id]) + ' ' + String(p.method || '')).toLowerCase().indexOf(q) > -1;
        });
        var waiting = list.filter(function (p) { return p.status === 'pending'; }).length;

        var chips = [['', 'সব'], ['pending', 'যাচাই বাকি'], ['verified', 'যাচাই হয়েছে'], ['rejected', 'বাতিল']]
          .map(function (c) { return '<button type="button" class="tab-b ' + ((P.st || '') === c[0] ? 'on' : '') + '" data-gwst="' + c[0] + '">' + c[1] + '</button>'; }).join('');

        var cards = list.length ? '<div class="pc-grid">' + list.map(function (p) { return payCardHtml(p, nos[p.id]); }).join('') + '</div>'
          : '<section class="g-card"><p style="color:var(--mu);margin:0">এই ফিল্টারে কোনো পেমেন্ট পাওয়া যায়নি।</p></section>';

        return hd
          + '<div class="tbar"><div class="tabs-p">' + chips + '</div>'
          + '<label class="srch-in"><svg><use href="#i-search"/></svg><input id="p-srch" type="search" value="' + esc(P.q || '') + '" placeholder="খুঁজুন"></label></div>'
          + '<div class="pc-sum">' + bn(list.length) + 'টি পেমেন্ট' + (waiting ? ' · <b style="color:#b45309">' + bn(waiting) + 'টি যাচাই বাকি</b>' : '') + '</div>'
          + cards;
      }

 /* Orders section: top switch (কোর্স | বই অর্ডার) + status tabs. No "সব" tab on either page. */
      function ordGrp(o) { return (o.status === 'success' || o.status === 'shipped') ? 'success' : (o.status === 'failed' ? 'failed' : 'pending'); }
      var OC_TABS = [['pending', 'অপেক্ষমাণ', 'pend'], ['success', 'কনফার্মড', 'ok'], ['failed', 'বাতিল', 'fail']];
      var OC_EMPTY = {
        pending: ['i-check-circle', 'কোনো অপেক্ষমাণ অর্ডার নেই', 'নতুন অর্ডার এলে এখানে দেখা যাবে।'],
        success: ['i-bag', 'এখনও কোনো কনফার্মড অর্ডার নেই', 'কনফার্ম করা অর্ডার এখানে জমা হবে।'],
        failed: ['i-x', 'কোনো বাতিল অর্ডার নেই', 'বাতিল বা ব্যর্থ অর্ডার এখানে দেখা যাবে।']
      };
      function ordTopHtml(active) {
        var cp = DB.orders.filter(function (o) { return ordGrp(o) === 'pending'; }).length;
        var bp = (typeof SMCB !== 'undefined' && SMCB) ? SMCB.pending() : 0;
        var t = function (id, ic, label, n) {
          return '<button type="button" role="tab" aria-selected="' + (active === id) + '" class="ord-t' + (active === id ? ' on' : '') + '" data-nav="' + id + '">'
            + '<svg><use href="#' + ic + '"/></svg><span>' + label + '</span>' + (n > 0 ? '<em>' + bn(n) + '</em>' : '') + '</button>';
        };
        return '<div class="ord-top" role="tablist" aria-label="অর্ডারের ধরন">' + t('orders', 'i-cap', 'কোর্স', cp) + t('bookorders', 'i-bag', 'বই অর্ডার', bp) + '</div>';
      }
      function ordHd(sub, acts) {
        return '<div class="pg-hd"><div><h2>অর্ডার</h2><p>' + sub + '</p></div>' + (acts ? '<div class="pg-hd-act ord-acts">' + acts + '</div>' : '') + '</div>';
      }
      function ordSubTabs(attr, defs, cur, cnt) {
        return '<div class="tabs-p ord-sub" role="tablist">' + defs.map(function (d) {
          return '<button type="button" role="tab" aria-selected="' + (cur === d[0]) + '" class="tab-b s-' + d[2] + (cur === d[0] ? ' on' : '') + '" ' + attr + '="' + d[0] + '"><i class="d"></i><span>' + d[1] + '</span><b>' + bn(cnt(d[0])) + '</b></button>';
        }).join('') + '</div>';
      }
      function ordEmpty(e, links, attr, hasQ) {
        var other = links.filter(function (l) { return l[2] > 0; });
        return '<div class="ord-empty"><span class="ic"><svg style="width:36px;height:36px;color:var(--mu)"><use href="#' + (hasQ ? 'i-search' : e[0]) + '"/></svg></span><b>' + (hasQ ? 'এই ট্যাবে কিছু মেলেনি' : e[1]) + '</b>'
          + '<small>' + (hasQ ? (other.length ? 'অন্য ট্যাবে মিলেছে:' : 'অন্য শব্দ দিয়ে খুঁজে দেখুন।') : e[2]) + '</small>'
          + (hasQ && other.length ? '<div class="ord-jump">' + other.map(function (l) { return '<button type="button" class="abtn sm" ' + attr + '="' + l[0] + '">' + l[1] + ' (' + bn(l[2]) + ')</button>'; }).join('') + '</div>' : '')
          + '</div>';
      }

      function renderOrders() {
        var top = ordTopHtml('orders');
        if (!SMCO.ready) return ordHd('কোর্স ও বইয়ের অর্ডার এক জায়গায়।') + top + '<section class="g-card"><p>' + (SMCO.err ? 'অর্ডার লোড করা যায়নি।</p><button type="button" class="abtn sm" data-act="reload-orders">আবার চেষ্টা করুন</button>' : 'অর্ডার লোড হচ্ছে…</p>') + '</section>';
        var tab = OC_TABS.some(function (t) { return t[0] === modFilter.orderTab; }) ? modFilter.orderTab : 'pending';
        var q = String(modFilter.orderQ || '').trim().toLowerCase();
        var base = DB.orders.filter(function (o) { return !q || (o.id + ' ' + o.student + ' ' + o.phone + ' ' + o.item).toLowerCase().indexOf(q) > -1; });
        var cnt = function (g) { return base.filter(function (o) { return ordGrp(o) === g; }).length; };
        var list = base.filter(function (o) { return ordGrp(o) === tab; });
        var ready = base.filter(bkElig).length;
        var rev = base.filter(function (o) { return ordGrp(o) === 'success'; }).reduce(function (a, o) { return a + (Number(o.amount) || 0); }, 0);
        var gpNos = SMCGP.nos();

        var cards = list.map(function (o) {
          var pst = o.payment_status || (o.status === 'success' || o.status === 'shipped' ? 'paid' : 'unpaid');
          var payBadge = pst === 'paid' ? '<span class="st-bd">✓ পেমেন্ট সম্পন্ন</span>'
            : pst === 'submitted' ? '<span class="st-bd pend">পেমেন্ট যাচাই চলছে</span>'
              : pst === 'refunded' ? '<span class="st-bd fail">রিফান্ডেড</span>'
                : '<span class="st-bd fail">পেমেন্ট হয়নি</span>';
          var gp = SMCGP.byOrder(o.id, gpNos), g = ordGrp(o);
          var canConfirm = g === 'pending' || (g === 'failed' && pst === 'paid');
          return '<article class="oc ord-card oc-' + esc(o.status) + '">'
            + '<div class="oc-top"><div class="oc-id">' + bkBox(o, pst) + '<b>' + esc(o.id) + '</b><small>' + esc(o.date) + '</small></div>' + whyChip(o.type) + '</div>'
            + '<div class="oc-item">' + esc(o.item) + '</div>'
            + '<div class="pc-who"><b>' + esc(o.student) + '</b>' + telLink(o.phone) + (o.dist ? '<small style="color:var(--mu)">' + esc(o.dist) + '</small>' : '') + '</div>'
            + '<div class="oc-pay"><b class="oc-amt">৳' + bn(o.amount) + '</b><span>' + esc(o.method || '—') + '</span>'
            + (gp ? '<span>পেমেন্ট <b>#' + pn2(gp.no) + '</b> · <code>' + esc(gp.trx) + '</code></span>' : '') + '</div>'
            + '<div class="oc-st">' + payBadge + ordBadge(o.status) + '</div>'
            + '<div class="oc-act">'
            + (canConfirm ? '<button type="button" class="rb" data-act="verify-order" data-id="' + esc(o.id) + '"' + (pst !== 'paid' ? ' disabled' : '') + '><svg><use href="#i-check"/></svg><span>' + (g === 'failed' ? 'আবার কনফার্ম' : 'অর্ডার কনফার্ম') + '</span></button>' : '')
            + '<button type="button" class="abtn" data-act="view-invoice" data-id="' + esc(o.id) + '">রসিদ</button>'
            + (g === 'pending' ? '<button type="button" class="abtn del" data-act="cancel-order" data-id="' + esc(o.id) + '">বাতিল</button>' : '')
            + '</div>'
            + (g === 'pending' && pst !== 'paid' ? '<div class="oc-hint">আগে “পেমেন্ট যাচাই” পেজ থেকে পেমেন্ট যাচাই করুন, তারপর কনফার্ম করা যাবে।</div>' : '')
            + '</article>';
        }).join('');

        var links = OC_TABS.filter(function (t) { return t[0] !== tab; }).map(function (t) { return [t[0], t[1], cnt(t[0])]; });

        return ordHd('পেমেন্ট সম্পন্ন (✓) অর্ডারই কনফার্ম করা যাবে। কনফার্ম করলে শিক্ষার্থীর কোর্স অ্যাক্সেস চালু হবে।',
          '<button type="button" class="abtn" data-act="export-orders-csv"><svg><use href="#i-dl"/></svg><span>CSV এক্সপোর্ট</span></button>')
          + top
          + '<div class="bo-stats">'
          + '<div class="bo-stat w"><small>অপেক্ষমাণ</small><b>' + bn(cnt('pending')) + '</b></div>'
          + '<div class="bo-stat"><small>পেমেন্ট এসেছে, কনফার্ম বাকি</small><b>' + bn(ready) + '</b></div>'
          + '<div class="bo-stat g"><small>কনফার্মড</small><b>' + bn(cnt('success')) + '</b></div>'
          + '<div class="bo-stat r"><small>কনফার্মড আয়</small><b>৳' + bn(rev) + '</b></div></div>'
          + '<div class="tbar">' + ordSubTabs('data-otab', OC_TABS, tab, cnt)
          + '<label class="srch-in"><svg><use href="#i-search"/></svg><input id="o-srch" type="search" value="' + esc(modFilter.orderQ) + '" placeholder="খুঁজুন"></label></div>'
          + bkBarHtml(list)
          + (list.length ? '<div class="pc-grid">' + cards + '</div>' : ordEmpty(OC_EMPTY[tab], links, 'data-otab', !!q))
          + (SMCL.on ? '<div class="tbar" style="margin-top:10px"><span style="color:var(--mu);font-size:13px">' + bn(base.length) + 'টি লোড হয়েছে' + ((SMCO.off || 0) > 0 ? ' (অফসেট ' + bn(SMCO.off) + ')' : '') + (SMCO.q ? ' · সার্চ: “' + esc(SMCO.q) + '”' : '') + '</span><div style="display:flex;gap:6px">'
            + '<button type="button" class="abtn sm" data-act="orders-prev"' + (SMCO.off ? '' : ' disabled') + '>← আগের</button>'
            + '<button type="button" class="abtn sm" data-act="orders-next"' + (SMCO.hasMore ? '' : ' disabled') + '>পরের →</button></div></div>' : '');
      }


      function openInvoiceModal(orderId) {
        var o = DB.orders.filter(function (x) { return x.id === orderId; })[0];
        if (!o) return;
        var html = ''
          + '<div style="padding:22px;border-radius:22px;border:1px solid var(--ln2);background:rgba(24,20,32,.03);margin-bottom:16px">'
          + '  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px dashed var(--ln2);padding-bottom:14px;margin-bottom:14px">'
          + '    <div><b style="font-size:19px;color:var(--ac)">SHAFIK MATH CARE</b><small style="display:block;color:var(--mu)">অফিসিয়াল পেমেন্ট রসিদ</small></div>'
          + '    <span class="st-bd">' + esc(ST_LBL[o.status] || o.status) + '</span>'
          + '  </div>'
          + '  <div style="display:grid;gap:9px;font-size:14.5px">'
          + '    <div style="display:flex;justify-content:space-between"><span style="color:var(--mu)">Order / TRX ID:</span><b>' + esc(o.id) + '</b></div>'
          + '    <div style="display:flex;justify-content:space-between"><span style="color:var(--mu)">তারিখ:</span><span>' + esc(o.date) + '</span></div>'
          + '    <div style="display:flex;justify-content:space-between"><span style="color:var(--mu)">শিক্ষার্থী:</span><b>' + esc(o.student) + ' (' + esc(o.phone) + ')</b></div>'
          + '    <div style="display:flex;justify-content:space-between"><span style="color:var(--mu)">ঠিকানা:</span><span>' + esc(o.dist) + '</span></div>'
          + '    <div style="display:flex;justify-content:space-between"><span style="color:var(--mu)">বিবরণ:</span><b>' + esc(o.item) + '</b></div>'
          + '    <div style="display:flex;justify-content:space-between"><span style="color:var(--mu)">পেমেন্ট মাধ্যম:</span><span>' + esc(o.method) + '</span></div>'
          + '    <div style="display:flex;justify-content:space-between;border-top:1px dashed var(--ln2);padding-top:10px;margin-top:6px;font-size:18px"><b>মোট পরিশোধিত:</b><b style="color:var(--ac)">৳' + bn(o.amount) + '</b></div>'
          + '  </div>'
          + '</div>'
          + '<button type="button" class="rb f" id="btn-print-inv"><svg><use href="#i-dl"/></svg><span>প্রিন্ট / পিডিএফ সেভ করুন</span></button>';
        openModal('পেমেন্ট ইনভয়েস — ' + o.id, html, function (box) {
          $('#btn-print-inv', box).onclick = function () { window.print(); };
        });
      }

 /* MODULE 5: STUDENTS & ACCESS CONTROL */
      function renderStudents() {
        var sn = SMCS.note();
        if (sn) return '<div class="pg-hd"><div><h2>শিক্ষার্থী ও অ্যাক্সেস</h2><p>রেজিস্টার্ড শিক্ষার্থীদের প্রোফাইল, ইমেইল ভেরিফিকেশন এবং কোর্স অ্যাক্সেস পরিচালনা করুন।</p></div></div>' + sn;
        var q = modFilter.studentQ.trim().toLowerCase();
        var list = DB.students.filter(function (s) {
          return !q || (s.name + ' ' + s.phone + ' ' + s.email + ' ' + s.dist + ' ' + s.cls).toLowerCase().indexOf(q) > -1;
        });

        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>শিক্ষার্থী ও অ্যাক্সেস</h2><p>রেজিস্টার্ড শিক্ষার্থীদের প্রোফাইল, ইমেইল ভেরিফিকেশন এবং কোর্স অ্যাক্সেস পরিচালনা করুন।' + (' শিক্ষার্থী নিজে সাইটে রেজিস্ট্রেশন করলে এখানে আসে।') + '</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="abtn" data-nav="teachers"><svg><use href="#i-board"/></svg><span>শিক্ষক প্যানেল</span></button>'
          + '    <button type="button" class="abtn" data-csv="students"><svg><use href="#i-dl"/></svg><span>CSV এক্সপোর্ট</span></button>'
          + ('')
          + '  </div>'
          + '</div>'

          + '<div class="tbar">'
          + '  <label class="srch-in" style="max-width:420px"><svg><use href="#i-search"/></svg><input id="s-srch" type="search" value="' + esc(modFilter.studentQ) + '" placeholder="খুঁজুন"></label>'
          + '  <span style="color:var(--mu);font-size:14px">মোট শিক্ষার্থী: <b>' + bn(list.length) + ' জন</b></span>'
          + '</div>'

          + '<div class="tbl-card"><div class="tbl-wrap"><table class="adm-tbl">'
          + '  <thead><tr><th>শিক্ষার্থী</th><th>ব্যাচ ও প্রতিষ্ঠান</th><th>ভর্তি কোর্সসমূহ</th><th>অগ্রগতি ও স্ট্রিক</th><th>ভেরিফিকেশন</th><th>অ্যাকশন</th></tr></thead>'
          + '  <tbody>'
          + list.map(function (s) {
            return '<tr>'
              + '<td><div style="display:flex;align-items:center;gap:10px">'
              + (safeUrl(s.avatar) ? '<img src="' + esc(safeUrl(s.avatar)) + '" alt="" loading="lazy" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex:none">' : '<span style="width:38px;height:38px;border-radius:50%;background:var(--s2);display:grid;place-items:center;font-weight:800;color:var(--mu);flex:none">' + esc(initials(s.name)) + '</span>')
              + '<div><b>' + esc(s.name) + '</b><small>' + esc(s.phone) + ' · ' + esc(s.email) + '</small></div></div></td>'
              + '<td><b>' + esc(s.cls) + '</b><small>' + esc(s.school || '—') + ' (' + esc(s.dist) + ')</small></td>'
              + '<td>' + (s.courses && s.courses.length ? s.courses.map(function (c) { return '<span class="st-bd info" style="margin:2px">' + esc(c) + '</span>'; }).join('') : '<small>কোর্স নেই</small>') + '</td>'
              + '<td style="min-width:160px">'
              + '  <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:5px"><span>' + bn(s.progress) + '% সম্পন্ন</span><span style="color:var(--or);display:inline-flex;align-items:center;gap:3px"><svg><use href="#i-flame"/></svg>' + bn(s.streak) + ' দিন</span></div>'
              + '  <div class="pf-bar"><i style="width:' + Number(s.progress || 0) + '%"></i></div>'
              + '</td>'
              + '<td><button type="button" class="abtn sm ' + (s.ev ? 'ok' : 'warn') + '" data-act="toggle-verify" data-id="' + esc(s.id) + '"' + (s.ev ? ' disabled' : '') + '>' + (s.ev ? 'ভেরিফাইড' : 'ভেরিফাই করুন') + '</button>' + (s.onb === false ? '<small style="display:block;color:var(--or);margin-top:4px">প্রোফাইল বাকি</small>' : '') + '</td>'
              + '<td>'
              + '  <div style="display:flex;gap:6px">'
              + '    <button type="button" class="abtn sm" data-act="edit-student" data-id="' + esc(s.id) + '"><svg><use href="#i-edit"/></svg></button>'
              + '    <button type="button" class="abtn sm del" data-act="del-student" data-id="' + esc(s.id) + '"><svg><use href="#i-trash"/></svg></button>'
              + '  </div>'
              + '</td>'
              + '</tr>';
          }).join('')
          + '  </tbody></table></div></div>'
          + (SMCL.on ? '<div class="tbar" style="margin-top:10px"><span style="color:var(--mu);font-size:13px">' + bn(list.length) + ' জন দেখানো হচ্ছে' + ((SMCS.off || 0) > 0 ? ' (অফসেট ' + bn(SMCS.off) + ')' : '') + (SMCS.q ? ' · সার্চ: “' + esc(SMCS.q) + '”' : '') + '</span><div style="display:flex;gap:6px">'
            + '<button type="button" class="abtn sm" data-act="st-prev"' + (SMCS.off ? '' : ' disabled') + '>← আগের</button>'
            + '<button type="button" class="abtn sm" data-act="st-next"' + (SMCS.hasMore ? '' : ' disabled') + '>পরের →</button></div></div>' : '');

        return html;
      }

      function openStudentEditor(stId) {
        if (!stId) return toast('শিক্ষার্থী নিজে সাইটে রেজিস্ট্রেশন করে; অ্যাডমিন এখান থেকে নতুন অ্যাকাউন্ট খুলতে পারে না', 'info');
        return SMCS.editor(stId);
        var existing = DB.students.filter(function (x) { return x.id === stId; })[0];
        var dfb = batchNames()[0] || '';/* v19: default class comes from the batches list */
        var s = existing ? JSON.parse(JSON.stringify(existing)) : {
          id: 'ST-' + Math.floor(100 + Math.random() * 900),
          name: '',
          phone: '',
          email: '',
          cls: dfb,
          school: '',
          dist: 'ঢাকা',
          ev: true,
          streak: 1,
          progress: 0,
          courses: ['Math Master 2.0'],
          joined: 'নভেম্বর ২০২৬',
          status: 'active'
        };

        var html = ''
          + '<form id="f-student" novalidate>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>পুরো নাম</span><input name="name" required value="' + esc(s.name) + '"></label>'
          + '    <label class="fld"><span>মোবাইল নম্বর</span><input name="phone" required value="' + esc(s.phone) + '" placeholder="01XXXXXXXXX"></label>'
          + '  </div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>ইমেইল</span><input name="email" type="email" value="' + esc(s.email) + '"></label>'
          + '    <label class="fld"><span>ক্লাস / ব্যাচ (ব্যাচ তালিকা থেকে সাজেশন)</span><input name="cls" list="smc-batch-dl" value="' + esc(s.cls) + '">' + batchDatalist([s.cls]) + '</label>'
          + '  </div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>স্কুল / কলেজ</span><input name="school" value="' + esc(s.school) + '"></label>'
          + '    <label class="fld"><span>জেলা</span><input name="dist" value="' + esc(s.dist) + '"></label>'
          + '  </div>'
          + renderImgUploaderHtml({ id: 'st-avatar-upl', label: 'শিক্ষার্থীর ছবি / অবতার', currentUrl: s.avatar || '', fieldName: 'avatar', previewClass: 'avatar' })
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>কোর্স প্রগ্রেস (%)</span><input name="progress" type="number" min="0" max="100" value="' + Number(s.progress) + '"></label>'
          + '    <label class="fld"><span>স্টাডি স্ট্রিক (দিন)</span><input name="streak" type="number" min="0" value="' + Number(s.streak) + '"></label>'
          + '  </div>'
          + '  <label class="fld"><span>অ্যাক্সেসকৃত কোর্সসমূহ (কমা দিয়ে লিখুন)</span><input name="courses" value="' + esc((s.courses || []).join(', ')) + '"></label>'
          + '  <button type="submit" class="rb f" style="margin-top:12px"><svg><use href="#i-check"/></svg><span>শিক্ষার্থীর তথ্য সেভ করুন</span></button>'
          + '</form>';

        openModal(existing ? 'শিক্ষার্থী প্রোফাইল এডিট' : 'নতুন শিক্ষার্থী যোগ', html, function (box) {
          setupImgUploaderEvents(box, 'st-avatar-upl', function (url) { s.avatar = url; });
          $('#f-student', box).onsubmit = function (e) {
            e.preventDefault();
            var f = e.target;
            if (!f.name.value.trim() || !f.phone.value.trim()) return toast('নাম ও মোবাইল নম্বর আবশ্যক');
            s.name = f.name.value.trim();
            s.phone = toEnNum(f.phone.value).trim();
            s.email = f.email.value.trim();
            s.cls = f.cls.value.trim() || dfb;
            s.school = f.school.value.trim();
            s.dist = f.dist.value.trim() || 'ঢাকা';
            s.progress = Math.min(100, Math.max(0, Number(f.progress.value) || 0));
            s.streak = Math.max(0, Number(f.streak.value) || 0);
            s.courses = f.courses.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
            s.avatar = safeUrl(f.avatar ? f.avatar.value : '');
            if (existing) {
              var idx = DB.students.findIndex(function (x) { return x.id === stId; });
              if (idx > -1) DB.students[idx] = s;
            } else {
              DB.students.unshift(s);
            }
            saveDB();
            closeModal();
            renderMain();
            savedToast('শিক্ষার্থীর প্রোফাইল আপডেট হয়েছে');
          };
        });
      }

 /* MODULE 6: LIVE ROUTINE & MARATHON SCHEDULER */
      function renderRoutine() {
        var todayIdx = new Date().getDay();
        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>ক্লাস রুটিন ও ম্যারাথন</h2><p>হোমপেজ, রুটিন পেজ এবং স্টুডেন্ট ড্যাশবোর্ডের ক্লাস টাইমটেবিল সরাসরি আপডেট করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="rb" data-act="new-marathon"><svg><use href="#i-plus"/></svg><span>ম্যারাথন ক্লাস যোগ</span></button>'
          + '  </div>'
          + '</div>'

          + '<section class="g-card" style="margin-bottom:20px">'
          + '  <div class="g-card-h"><div><h3><svg><use href="#i-cal"/></svg>সাপ্তাহিক ৭ দিনের রুটিন</h3><small>যেকোনো দিনে ক্লিক করে ক্লাসের সময় ও বিষয় পরিবর্তন করুন</small></div></div>'
          + '  <div class="rt-grid">'
          + DB.routine.map(function (r, idx) {
            var isToday = r.dayIdx === todayIdx;
            return '<div class="rt-card ' + (isToday ? 'today' : '') + '">'
              + '<div style="display:flex;justify-content:space-between;align-items:center">'
              + '  <span style="font-weight:700;color:var(--mu)">' + esc(r.day) + 'বার</span>'
              + (isToday ? '<span class="st-bd">আজ</span>' : '<span style="font-size:12.5px;color:var(--ac);font-weight:600">' + esc(r.type) + '</span>')
              + '</div>'
              + '<b style="font-size:19px">' + esc(r.subject) + '</b>'
              + '<div style="font-size:15px;font-weight:700;color:var(--or)">' + esc(r.time) + '</div>'
              + '<small style="color:var(--mu)">মেন্টর: ' + esc(r.teacher) + '</small>'
              + '<button type="button" class="abtn sm" style="margin-top:8px" data-act="edit-routine-day" data-idx="' + idx + '"><svg><use href="#i-edit"/></svg><span>সময় ও টপিক বদলান</span></button>'
              + '</div>';
          }).join('')
          + '  </div>'
          + '</section>'

          + '<section class="g-card">'
          + '  <div class="g-card-h"><h3><svg><use href="#i-board"/></svg>ম্যারাথন ক্লাস শিডিউল (' + bn(DB.marathons.length) + ')</h3></div>'
          + '  <div class="grid-cards">'
          + DB.marathons.map(function (m) {
            return '<div style="padding:18px;border-radius:22px;border:1px solid var(--ln);background:rgba(24,20,32,.03);display:flex;flex-direction:column;gap:6px">'
              + '<span style="color:var(--ac);font-size:12.5px;font-weight:700">' + esc(m.date) + '</span>'
              + '<h4 style="margin:0;font-size:19px">' + esc(m.title) + '</h4>'
              + '<p style="margin:0;color:var(--mu);font-size:14px">' + esc(m.desc) + ' · ' + esc(m.teacher) + '</p>'
              + '<div style="display:flex;gap:8px;margin-top:10px">'
              + '  <button type="button" class="abtn sm" data-act="edit-marathon" data-id="' + esc(m.id) + '"><svg><use href="#i-edit"/></svg>এডিট</button>'
              + '  <button type="button" class="abtn sm del" data-act="del-marathon" data-id="' + esc(m.id) + '"><svg><use href="#i-trash"/></svg>মুছুন</button>'
              + '</div>'
              + '</div>';
          }).join('')
          + '  </div>'
          + '</section>';

        return html;
      }

      function openRoutineDayEditor(idx) {
        var r = DB.routine[idx];
        if (!r) return;
        var html = ''
          + '<form id="f-rday" novalidate>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>বার</span><input value="' + esc(r.day) + 'বার" readonly></label>'
          + '    <label class="fld"><span>ক্লাসের সময়</span><input name="time" required value="' + esc(r.time) + '" placeholder="রাত ৮টা"></label>'
          + '  </div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>বিষয় / টপিক</span><input name="subject" required value="' + esc(r.subject) + '" placeholder="বিষয়"></label>'
          + '    <label class="fld"><span>ক্লাসের ধরন</span><select name="type">'
          + ['লাইভ ক্লাস', 'প্র্যাকটিস', 'Q & A', 'এক্সাম', 'বিরতি'].map(function (t) { return '<option value="' + t + '"' + (r.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('')
          + '    </select></label>'
          + '  </div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>শিক্ষক / মেন্টর</span><input name="teacher" value="' + esc(r.teacher) + '"></label>'
          + '    <label class="fld"><span>লাইভ ক্লাসের লিংক (YouTube / Facebook / Zoom / Meet)</span><input name="link" value="' + esc(r.link) + '" inputmode="url" autocomplete="off" placeholder="https://"><div class="se-det" id="rt-lk-hint" style="margin-top:6px;font-size:12.5px"></div></label>'
          + '  </div>'
          + '  <button type="submit" class="rb f" style="margin-top:10px"><svg><use href="#i-check"/></svg><span>রুটিন সেভ করুন</span></button>'
          + '</form>';
        openModal(r.day + 'বারের রুটিন এডিট', html, function (box) {
          var lkIn = $('input[name=link]', box), lkHint = $('#rt-lk-hint', box);
          function liveKind(v) {
            v = String(v || '').trim();
            if (!v) return { c: '', m: 'লাইভ লিংক বসালে শিক্ষার্থী ড্যাশবোর্ডের রুটিনে বাটন পাবে।' };
            if (!/^https?:\/\/\S+$/i.test(v)) return { c: 'bad', m: 'লিংক http:// বা https:// দিয়ে শুরু হতে হবে' };
            if (/^https?:\/\/(www\.|m\.)?(youtube\.com\/(watch\?(.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)[\w-]{11}/i.test(v)) return { c: 'ok', m: '✓ YouTube — পেজের ভেতরেই চলবে (“লাইভ ক্লাস দেখুন” বাটন)। চ্যানেলের লিংক নয়, লাইভের নির্দিষ্ট ভিডিও লিংক দিন।' };
            if (/^https?:\/\/(www\.|m\.|web\.)?facebook\.com\/([^\/?#]+\/videos\/|watch\/?\?(.*&)?v=\d|video\.php\?(.*&)?v=\d|reel\/\d)/i.test(v)) return { c: 'ok', m: '✓ Facebook লাইভ/ভিডিও — পেজের ভেতরেই চলবে (ভিডিও “Public” হতে হবে)। না চললে শিক্ষার্থী “লিংক খুলুন” বাটনও পাবে।' };
            if (/^https?:\/\/(www\.|player\.)?vimeo\.com\//i.test(v) || /^https?:\/\/drive\.google\.com\/file\/d\//i.test(v) || /\.(mp4|webm|m4v)(\?|#|$)/i.test(v)) return { c: 'ok', m: '✓ পেজের ভেতরেই চলবে' };
            return { c: 'warn', m: '↗ এই লিংক পেজের ভেতরে চলবে না (Zoom, Meet বা অন্য সাইট) — শিক্ষার্থী “লিংক খুলুন” বাটন পাবে, সেটা নতুন ট্যাবে খুলবে।' };
          }
          function showLk() { var k = liveKind(lkIn.value); lkHint.className = 'se-det ' + k.c; lkHint.textContent = k.m; }
          if (lkIn && lkHint) { lkIn.addEventListener('input', showLk); showLk(); }
          $('#f-rday', box).onsubmit = function (e) {
            e.preventDefault();
            var f = e.target;
            r.time = f.time.value.trim() || 'রাত ৮টা';
            r.subject = f.subject.value.trim() || 'Algebra';
            r.type = f.type.value;
            r.teacher = f.teacher.value.trim();
            r.link = f.link.value.trim();
            saveDB();
            closeModal();
            renderMain();
            savedToast(r.day + 'বারের রুটিন আপডেট হয়েছে');
          };
        });
      }

 /* MODULE 8: TEACHERS & MENTORS */
      function renderTeachers() {
        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>শিক্ষক প্যানেল</h2><p>হোমপেজ ও অ্যাবাউট পেজে প্রদর্শিত শিক্ষকদের তালিকা ও পরিচিতি পরিচালনা করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="rb" data-act="new-teacher"><svg><use href="#i-plus"/></svg><span>নতুন শিক্ষক যোগ</span></button>'
          + '  </div>'
          + '</div>'
          + '<div class="grid-cards">'
          + DB.teachers.map(function (t) {
            return '<div class="g-card hov" style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px">'
              + (safeUrl(t.avatar)
                ? '<img src="' + esc(safeUrl(t.avatar)) + '" alt="' + esc(t.name) + '" loading="lazy" style="width:72px;height:72px;border-radius:50%;object-fit:cover;box-shadow:0 12px 26px -10px rgba(223,34,50,.8)">'
                : '<div style="width:72px;height:72px;border-radius:50%;background:linear-gradient(160deg,' + esc(cssVal(t.color)) + ');display:grid;place-items:center;font-size:28px;font-weight:800;color:#fff;box-shadow:0 12px 26px -10px rgba(223,34,50,.8)">' + esc(t.init) + '</div>')
              + '<h3 style="margin:6px 0 0;font-size:20px">' + esc(t.name) + '</h3>'
              + '<span style="color:var(--ac);font-size:14px;font-weight:600">' + esc(t.role) + '</span>'
              + '<p style="margin:0;color:var(--mu);font-size:14px">' + esc(t.bio) + '</p>'
              + '<small style="color:#45434f;margin-top:4px">কোর্স: ' + esc(t.courses) + '</small>'
              + '<div style="display:flex;gap:8px;width:100%;margin-top:12px;padding-top:12px;border-top:1px solid var(--ln)">'
              + '  <button type="button" class="abtn sm" style="flex:1" data-act="edit-teacher" data-id="' + esc(t.id) + '"><svg><use href="#i-edit"/></svg>এডিট</button>'
              + '  <button type="button" class="abtn sm del" data-act="del-teacher" data-id="' + esc(t.id) + '"><svg><use href="#i-trash"/></svg></button>'
              + '</div>'
              + '</div>';
          }).join('')
          + '</div>';
        return html;
      }

      function openTeacherEditor(tcId) {
        var existing = DB.teachers.filter(function (x) { return x.id === tcId; })[0];
        var t = existing ? JSON.parse(JSON.stringify(existing)) : {
          id: 'tc-' + Date.now().toString(36),
          init: 'M',
          name: '',
          role: 'Math Mentor',
          bio: 'গণিতকে সহজ ও আনন্দের করে তোলাই লক্ষ্য।',
          color: '#ea3a49,#b81d29',
          courses: 'SSC & HSC Math'
        };
        var html = ''
          + '<form id="f-teacher" novalidate>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>শিক্ষকের নাম</span><input name="name" required value="' + esc(t.name) + '" placeholder="শিক্ষকের নাম"></label>'
          + '    <label class="fld"><span>পদবি / বিষয়</span><input name="role" required value="' + esc(t.role) + '" placeholder="গণিত শিক্ষক"></label>'
          + '  </div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>অ্যাভাটার অক্ষর (Initial)</span><input name="init" maxlength="2" value="' + esc(t.init) + '"></label>'
          + '    <label class="fld"><span>কোর্সসমূহ</span><input name="courses" value="' + esc(t.courses) + '"></label>'
          + '  </div>'
          + renderImgUploaderHtml({ id: 'tc-avatar-upl', label: 'শিক্ষকের প্রোফাইল ছবি', currentUrl: t.avatar || '', fieldName: 'avatar', hint: 'বৃত্তাকার ছবি হিসেবে প্রদর্শিত হবে', previewClass: 'avatar' })
          + '  <label class="fld"><span>সংক্ষিপ্ত পরিচিতি (Bio)</span><textarea name="bio">' + esc(t.bio) + '</textarea></label>'
          + '  <button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button>'
          + '</form>';
        openModal(existing ? 'শিক্ষক প্রোফাইল এডিট' : 'নতুন শিক্ষক যোগ', html, function (box) {
          setupImgUploaderEvents(box, 'tc-avatar-upl', function (url) { t.avatar = url; });
          $('#f-teacher', box).onsubmit = function (e) {
            e.preventDefault();
            var f = e.target;
            t.avatar = f.avatar ? f.avatar.value.trim() : '';
            if (!f.name.value.trim()) return toast('শিক্ষকের নাম লিখুন');
            t.name = f.name.value.trim();
            t.role = f.role.value.trim();
            t.init = (f.init.value.trim() || t.name.charAt(0)).toUpperCase();
            t.courses = f.courses.value.trim();
            t.bio = f.bio.value.trim();
            if (existing) {
              var idx = DB.teachers.findIndex(function (x) { return x.id === tcId; });
              if (idx > -1) DB.teachers[idx] = t;
            } else {
              DB.teachers.push(t);
            }
            saveDB();
            closeModal();
            renderMain();
            savedToast('শিক্ষকের তথ্য সেভ হয়েছে');
          };
        });
      }

 /* MODULE 9: COUPONS, ANNOUNCEMENTS & SUPPORT CHAT */
      function renderMarketing() {
        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>কুপন, নোটিশ ও সাপোর্ট চ্যাটবট</h2><p>চেকআউট ডিসকাউন্ট কুপন, স্টুডেন্ট ড্যাশবোর্ড নোটিশ এবং ফ্লোটিং চ্যাটবট উত্তর কাস্টমাইজ করুন।</p></div>'
          + '</div>'

          + '<div class="grid-2">'
          + '  <section class="g-card">'
          + '    <div class="g-card-h"><h3><svg class="fi"><use href="#i-star"/></svg>ডিসকাউন্ট কুপন কোড (' + bn(DB.coupons.length) + ')</h3><button type="button" class="rb sm" data-act="new-coupon"><svg><use href="#i-plus"/></svg>নতুন কুপন</button></div>'
          + '    <div style="display:grid;gap:10px">'
          + SMCK.note() + DB.coupons.map(function (cp, idx) {
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px;border-radius:20px;border:1px solid var(--ln);background:rgba(24,20,32,.03)">'
              + '<div>'
              + '  <code style="font:800 15px Outfit,monospace;color:var(--ac);background:rgba(223,34,50,.14);padding:4px 10px;border-radius:8px;border:1px dashed rgba(223,34,50,.5)">' + esc(cp.code) + '</code>'
              + '  <span style="margin-left:8px;font-weight:700">' + (cp.label ? esc(cp.label) : cp.type === 'pct' ? bn(cp.val) + '% ছাড়' : '৳' + bn(cp.val) + ' ছাড়') + '</span>'
              + '  <small style="display:block;color:var(--mu);margin-top:4px">' + (cp.info ? esc(cp.info) : 'ব্যবহৃত: ' + bn(cp.used) + '/' + bn(cp.max) + ' বার · মেয়াদ: ' + esc(cp.exp)) + '</small>'
              + '</div>'
              + '<div style="display:flex;align-items:center;gap:10px">'
              + '  <label class="pf-sw"><input type="checkbox" data-cp-toggle="' + idx + '" ' + (cp.active ? 'checked' : '') + '><i></i></label>'
              + '  <button type="button" class="abtn sm del" data-act="del-coupon" data-idx="' + idx + '"><svg><use href="#i-trash"/></svg></button>'
              + '</div>'
              + '</div>';
          }).join('')
          + '    </div>'
          + '  </section>'

          + '  <section class="g-card">'
          + '    <div class="g-card-h"><h3><svg><use href="#i-horn"/></svg>ড্যাশবোর্ড নোটিশ ও অ্যালার্ট</h3><button type="button" class="rb sm" data-act="new-notice"><svg><use href="#i-plus"/></svg>নোটিশ পাঠান</button></div>'
          + '    <div style="display:grid;gap:10px">'
          + DB.announcements.map(function (a, idx) {
            return '<div style="padding:15px;border-radius:20px;border:1px solid var(--ln);background:rgba(24,20,32,.03);display:flex;justify-content:space-between;gap:10px;align-items:flex-start">'
              + '<div>'
              + '  <span class="st-bd info" style="margin-bottom:6px">' + esc(a.target) + ' · ' + esc(a.time) + '</span>'
              + '  <b style="display:block;font-size:15px">' + esc(a.text) + '</b>'
              + '</div>'
              + '<div style="display:flex;gap:6px;flex-shrink:0">'
              + (SMCL.on ? '<button type="button" class="abtn sm" data-act="pin-notice" data-idx="' + idx + '">' + (a.pinned ? 'আনপিন' : 'পিন') + '</button>'
                + '<button type="button" class="abtn sm" data-act="edit-notice" data-idx="' + idx + '">এডিট</button>' : '')
              + '<button type="button" class="abtn sm del" data-act="del-notice" data-idx="' + idx + '"><svg><use href="#i-trash"/></svg></button>'
              + '</div>'
              + '</div>';
          }).join('')
          + '    </div>'
          + '  </section>'
          + '</div>'

          + '<section class="g-card">'
          + '  <div class="g-card-h"><h3><svg><use href="#i-chat"/></svg>ওয়েবসাইট সাপোর্ট চ্যাটবট কুইক-রিপ্লাই (Q&A)</h3><button type="button" class="abtn sm" data-act="new-qa"><svg><use href="#i-plus"/></svg>নতুন প্রশ্ন-উত্তর</button></div>'
          + '  <div class="grid-cards">'
          + DB.chatQA.map(function (item, idx) {
            return '<div style="padding:16px;border-radius:20px;border:1px solid var(--ln);background:rgba(24,20,32,.025);display:flex;flex-direction:column;gap:8px">'
              + '<b style="color:var(--ac)">প্রশ্ন: ' + esc(item.q) + '</b>'
              + '<p style="margin:0;color:#3b3946;font-size:14px;flex:1">' + esc(item.a) + '</p>'
              + '<div style="display:flex;gap:8px;margin-top:6px">'
              + '  <button type="button" class="abtn sm" data-act="edit-qa" data-idx="' + idx + '"><svg><use href="#i-edit"/></svg>এডিট</button>'
              + '  <button type="button" class="abtn sm del" data-act="del-qa" data-idx="' + idx + '"><svg><use href="#i-trash"/></svg>মুছুন</button>'
              + '</div>'
              + '</div>';
          }).join('')
          + '  </div>'
          + '  <div style="display:grid;gap:10px;margin-top:14px;padding-top:14px;border-top:1px dashed var(--ln)">'
          + '    <b style="font-size:14px">চ্যাট খোলার প্রথম মেসেজ ও ফলব্যাক উত্তর (v17.2)</b>'
          + '    <label class="fld"><span>ওয়েলকাম মেসেজ — চ্যাট খুললেই যেটা দেখায়</span><textarea id="chat-welcome" rows="2" placeholder="স্বাগত বার্তা লিখুন">' + esc((DB.chatMeta || {}).welcome || '') + '</textarea></label>'
          + '    <label class="fld"><span>অপরিচিত প্রশ্নের ফলব্যাক উত্তর</span><textarea id="chat-fallback" rows="2" placeholder="উত্তর লিখুন">' + esc((DB.chatMeta || {}).fallback || '') + '</textarea></label>'
          + '    <button type="button" class="abtn sm" data-act="save-chat-meta" style="align-self:start"><svg><use href="#i-check"/></svg>সেভ করুন</button>'
          + '  </div>'
          + '</section>';

        return html;
      }

 /* MODULE 10: WEBSITE CMS & SETTINGS */
      function renderSettings() {
        var s = DB.site;
        var g = SMCGW.data || SMCGW.def();
        function gn(k) { return String((g.numbers || {})[k] || ''); }
        var html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>ওয়েবসাইট সেটিংস</h2><p>হোমপেজ হিরো সেকশন, যোগাযোগের নম্বর, সোশ্যাল লিংক ও ডেলিভারি চার্জ কাস্টমাইজ করুন।</p></div>'
          + '</div>'

          + '<form id="f-settings" novalidate>'
          + '  <div class="grid-2">'
          + '    <section class="g-card">'
          + '      <div class="g-card-h"><h3><svg><use href="#i-grid"/></svg>হোমপেজ হিরো ও কাউন্টার টেক্সট</h3></div>'
          + '      <label class="fld"><span>হিরো ব্যাজ (Eyebrow)</span><input name="eyebrow" value="' + esc(s.eyebrow) + '"></label>'
          + '      <label class="fld"><span>প্রধান শিরোনাম (Hero H1)</span><input name="heroTitle" value="' + esc(s.heroTitle) + '"></label>'
          + '      <label class="fld"><span>হিরো সাব-টাইটেল</span><textarea name="heroSub">' + esc(s.heroSub) + '</textarea></label>'
          + '      <div class="f-grid two">'
          + '        <label class="fld"><span>হিরো বাটন ১ (প্রাইমারি)</span><input name="ctaPrimary" value="' + esc(s.ctaPrimary) + '" placeholder="কোর্স দেখুন"></label>'
          + '        <label class="fld"><span>হিরো বাটন ২ (সেকেন্ডারি)</span><input name="ctaSecondary" value="' + esc(s.ctaSecondary) + '" placeholder="কল করুন"></label>'
          + '      </div>'
          + '      <div class="f-grid three">'
          + '        <label class="fld"><span>রেটিং স্ট্যাট</span><input name="statRating" value="' + esc(s.statRating) + '"></label>'
          + '        <label class="fld"><span>ভর্তি স্ট্যাট</span><input name="statEnrolled" value="' + esc(s.statEnrolled) + '"></label>'
          + '        <label class="fld"><span>কোর্স মেয়াদ স্ট্যাট</span><input name="statDuration" value="' + esc(s.statDuration) + '"></label>'
          + '      </div>'
          + '    </section>'

          + '    <section class="g-card">'
          + '      <div class="g-card-h"><h3><svg><use href="#i-cog"/></svg>যোগাযোগ, ডেলিভারি ও পেমেন্ট</h3></div>'
          + '      <div class="f-grid two">'
          + '        <label class="fld"><span>হেল্পলাইন ফোন নম্বর</span><input name="phone" value="' + esc(s.phone) + '"></label>'
          + '        <label class="fld"><span>সাপোর্ট ইমেইল</span><input name="email" value="' + esc(s.email) + '"></label>'
          + '      </div>'
          + '      <label class="fld"><span>WhatsApp নম্বর <small>(দেশের কোডসহ, যেমন 8801XXXXXXXXX — ফাঁকা রাখলে সাইটে WhatsApp বাটন দেখাবে না)</small></span><input name="whatsapp" inputmode="numeric" value="' + esc(s.whatsapp) + '"></label>'
          + '      <label class="fld"><span>ঠিকানা</span><input name="address" value="' + esc(s.address) + '"></label>'
          + '      <label class="fld"><span>ফুটারের পরিচিতি লেখা</span><textarea name="footerText" rows="2">' + esc(s.footerText) + '</textarea></label>'
          + '      <label class="fld"><span>ফুটারের কপিরাইট লাইন</span><input name="copyright" value="' + esc(s.copyright) + '"></label>'
          + '      <div class="f-grid two">'
          + '        <label class="fld"><span>বই ডেলিভারি (ঢাকার ভেতরে ৳)</span><input name="shipInside" type="number" min="0" value="' + Number(s.shipInside) + '"></label>'
          + '        <label class="fld"><span>বই ডেলিভারি (ঢাকার বাইরে ৳)</span><input name="shipOutside" type="number" min="0" value="' + Number(s.shipOutside) + '"></label>'
          + '      </div>'
          + '      <div class="set-note">ডেলিভারি চার্জ সেভ করলে সাইটের চেকআউট ও বইয়ের অর্ডার — দুই জায়গাতেই এই সংখ্যা ব্যবহার হবে।</div>'
          + '      <div class="f-grid two">'
          + '        <label class="fld"><span>Facebook Page URL</span><input name="fb" value="' + esc(s.fb) + '"></label>'
          + '        <label class="fld"><span>YouTube Channel URL</span><input name="yt" value="' + esc(s.yt) + '"></label>'
          + '      </div>'
          + '      <div class="f-grid two">'
          + '        <label class="fld"><span>Instagram URL</span><input name="ig" value="' + esc(s.ig) + '" placeholder="https://"></label>'
          + '        <label class="fld"><span>TikTok URL</span><input name="tt" value="' + esc(s.tt) + '" placeholder="https://"></label>'
          + '      </div>'
          + '      <div class="f-grid two">'
          + '        <label class="fld"><span>App Store URL</span><input name="appStore" value="' + esc(s.appStore) + '" placeholder="https://"></label>'
          + '        <label class="fld"><span>Google Play URL</span><input name="playStore" value="' + esc(s.playStore) + '" placeholder="https://"></label>'
          + '      </div>'
          + '      <label class="fld"><span>Telegram লিংক <small>(ফাঁকা রাখলে সাইটের Telegram বাটন লুকাবে)</small></span><input name="telegram" value="' + esc(s.telegram || '') + '" placeholder="https://"></label>'
          + '    </section>'
          + '  </div>'
          + '  <div class="grid-2" style="margin-top:18px">'
          + '    <section class="g-card">'
          + '      <div class="g-card-h"><div><h3><svg><use href="#i-link"/></svg>প্রিভিউ ও মিডিয়া</h3><small>ওয়েবসাইট প্রিভিউ ও মিডিয়া</small></div></div>'
          + '      <div class="q-grid" style="grid-template-columns:1fr">'
          + '        <button type="button" class="q-card" data-act="live-preview"><i><svg><use href="#i-eye"/></svg></i><div>ওয়েবসাইট প্রিভিউ<small>লাইভ স্টোরফ্রন্ট দেখুন</small></div></button>'
          + '        <button type="button" class="q-card" data-nav="media"><i><svg><use href="#i-image"/></svg></i><div>মিডিয়া গ্যালারি<small>ছবি আপলোড ও গ্যালারি</small></div></button>'
          + '      </div>'
          + '    </section>'
          + '    <section class="g-card">'
          + '      <div class="g-card-h"><div><h3><svg><use href="#i-image"/></svg>ImgBB ইমেজ হোস্টিং API</h3><small>আনলিমিটেড ফ্রি ইমেজ সিডিএন স্টোরেজ</small></div>'
          + '        <button type="button" class="abtn sm" data-nav="media"><svg><use href="#i-image"/></svg><span>মিডিয়া গ্যালারি</span></button>'
          + '      </div>'
          + '      <label class="fld"><span>ImgBB API Key</span><input name="imgbbApiKey" value="' + esc(s.imgbbApiKey || '') + '" placeholder="API কী"></label>'
          + '      <small style="color:var(--mu);display:block;margin-top:6px"><a href="https://api.imgbb.com/" target="_blank" rel="noopener" style="color:#1f6fd6;text-decoration:underline">api.imgbb.com</a> থেকে ১ ক্লিকে ফ্রি API Key পাওয়া যায়</small>'
          + '    </section>'
          + '  </div>'
          + '  <section class="g-card" style="margin-top:18px">'
          + '    <div class="g-card-h"><div><h3><svg><use href="#i-cog"/></svg>পেমেন্ট গেটওয়ে নম্বর</h3><small>ওয়েবসাইটের #pay পেমেন্ট পেজ (শুধু bKash / Nagad / Rocket) এই নম্বর ও সেটিংস ব্যবহার করে</small></div></div>'
          + (SMCGW.err ? '<p style="color:#d11f35">' + esc(SMCGW.err) + '</p>' : '')
          + '    <div class="f-grid two">'
          + '      <label class="fld"><span>bKash নম্বর (Send Money)</span><input name="g_bkash" inputmode="tel" value="' + esc(gn('bkash')) + '" placeholder="01XXXXXXXXX"></label>'
          + '      <label class="fld"><span>Nagad নম্বর (Send Money)</span><input name="g_nagad" inputmode="tel" value="' + esc(gn('nagad')) + '" placeholder="01XXXXXXXXX"></label>'
          + '    </div>'
          + '    <div class="f-grid two">'
          + '      <label class="fld"><span>Rocket নম্বর (Send Money)</span><input name="g_rocket" inputmode="tel" value="' + esc(gn('rocket')) + '" placeholder="01XXXXXXXXX"></label>'
          + '      <label class="fld"><span>গেটওয়ে পেজের নাম</span><input name="g_shop" value="' + esc(g.shop || 'Shafik Math Care') + '"></label>'
          + '    </div>'
          + '    <div class="f-grid two">'
          + '      <label class="fld"><span>ভাষা</span><select name="g_lang"><option value="bn"' + (g.lang !== 'en' ? ' selected' : '') + '>বাংলা</option><option value="en"' + (g.lang === 'en' ? ' selected' : '') + '>English</option></select></label>'
          + '    </div>'
          + '    <label class="fld"><span>অতিরিক্ত রিটার্ন অরিজিন <small>(কমা দিয়ে, যেমন https://yourdomain.com — সাইটের নিজের ঠিকানা যোগ করলে শুধু ওই ঠিকানাই অনুমোদিত হবে; ফাঁকা থাকলে ব্যবহারকারী যে ঠিকানা থেকে কিনছে সেটিই চলবে)</small></span><input name="g_origins" value="' + esc((g.origins || []).join(', ')) + '" placeholder="https://"></label>'
          + '    <div class="f-grid two">'
          + '      <div class="fld"><span>পেমেন্ট মাধ্যম চালু</span><div class="chk-set">'
          + ['bKash', 'Nagad', 'Rocket'].map(function (k) {
            return '<label class="chk-pill"><input type="checkbox" name="g_' + k + '"' + ((g.enabled || {})[k] !== false ? ' checked' : '') + '><span>' + k + '</span></label>';
          }).join('')
          + '      </div></div>'
          + '    </div>'
          + '    <div class="set-note">যে মাধ্যমের নম্বর ফাঁকা থাকবে, সেটি #pay পেজে দেখাবেই না। সেভ বাটনে চাপলে এই সেটিংসও সেভ হবে।</div>'
          + '  </section>'
          + '  <div style="margin-top:18px"><button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সব ওয়েবসাইট সেটিংস সেভ করুন</span></button></div>'
          + '</form>';

        return html;
      }

 /* LIVE WEBSITE PREVIEW */
      function openLiveStorefrontPreview() {
        var s = DB.site;
        var todayIdx = new Date().getDay();
        var todayR = DB.routine.filter(function (r) { return r.dayIdx === todayIdx; })[0] || DB.routine[0] || { time: '', subject: 'কোনো ক্লাস নেই' };

        var html = ''
          + '<div style="padding:24px;border-radius:26px;border:1px solid var(--ln2);background:radial-gradient(circle at 80% 20%,rgba(223,34,50,.18),#f1f1f5 70%);margin-bottom:18px">'
          + '  <span style="display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:99px;border:1px solid rgba(223,34,50,.45);background:rgba(223,34,50,.12);color:var(--ac);font-size:13px;font-weight:600;margin-bottom:14px">' + esc(s.eyebrow) + '</span>'
          + '  <h2 style="margin:0 0 10px;font-size:clamp(24px,4vw,36px);line-height:1.2">' + esc(s.heroTitle) + '</h2>'
          + '  <p style="margin:0 0 18px;color:var(--mu);font-size:16px">' + esc(s.heroSub) + '</p>'
          + '  <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px">'
          + '    <div style="padding:10px 16px;border-radius:14px;border:1px solid var(--ln);background:rgba(24,20,32,.04)"><b>' + esc(s.statRating) + '</b> <small style="color:var(--mu)">রেটিং</small></div>'
          + '    <div style="padding:10px 16px;border-radius:14px;border:1px solid var(--ln);background:rgba(24,20,32,.04)"><b>' + esc(s.statEnrolled) + '</b> <small style="color:var(--mu)">জন ভর্তি</small></div>'
          + '    <div style="padding:10px 16px;border-radius:14px;border:1px solid var(--ln);background:rgba(24,20,32,.04)"><b>' + esc(s.statDuration) + '</b> <small style="color:var(--mu)">পূর্ণ কোর্স</small></div>'
          + '  </div>'
          + '  <div style="padding:12px 16px;border-radius:14px;border-left:3px solid var(--r);background:var(--s1);display:flex;align-items:center;gap:10px;font-size:14px">'
          + '    <span class="live-dot"></span><b>আজকের ক্লাস:</b><span>' + esc(todayR.time) + ' — ' + esc(todayR.subject) + '</span>'
          + '  </div>'
          + '</div>'
          + '<h4 style="margin:0 0 12px">লাইভ কোর্স কার্ড প্রিভিউ (' + bn(COURSES.length) + ')</h4>'
          + '<div class="grid-cards" style="margin-bottom:18px">'
          + COURSES.map(function (c) {
            var off = c.old > c.price ? Math.round(((c.old - c.price) / c.old) * 100) : 0;
            return '<div class="adm-cc" style="padding:12px">'
              + '<div class="ban' + (c.thumbnail ? ' has-img' : '') + '"' + (c.thumbnail ? ' style="background:url(\'' + esc(cssVal(c.thumbnail, true)) + '\') center/cover no-repeat"' : '') + '></div>'
              + '<div class="adm-cc-meta"><div><s>৳' + bn(c.old) + '</s><b>৳' + bn(c.price) + '</b></div><span class="adm-cc-en">' + bn(c.en) + '</span></div>'
              + '<b style="font-size:16px;padding:0 4px">' + esc(c.title) + '</b>'
              + '</div>';
          }).join('')
          + '</div>';

        openModal('লাইভ স্টোরফ্রন্ট প্রিভিউ (Student View)', html, null, true);
      }

 /* ADMIN PROFILE */
      /* v37: the profile lives on the SERVER (site_settings row "admin.profile.<admin uid>"). That key does not start
         with "pub." so the public site never reads it, and RLS lets only admins touch it. Nothing is stored in this
         browser and no name is hardcoded: until the admin saves one, the chip falls back to the signed-in account. */
      function nameFromEmail(em) {
        var p = String(em || '').split('@')[0].replace(/[._\-+]+/g, ' ').trim();
        return p ? p.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }) : '';
      }
      function adminData() {
        var d = Object.assign({ name: '', title: 'Super Admin', phone: '', city: '', bio: '', avatar: '' }, DB.admin || {});
        if (!String(d.name || '').trim()) d.name = sess('smc_admin_name') || nameFromEmail(sess('smc_admin_email')) || 'Admin';
        return d;
      }
      function adminKey() { var id = SMCL.uid(); return id ? 'admin.profile.' + id : ''; }
      function loadAdminProfile() {
        var k = adminKey();
        if (!SMCL.on || !k) return Promise.resolve();
        return SMCL.api('GET', '/rest/v1/site_settings?select=value&key=eq.' + encodeURIComponent(k)).then(function (r) {
          var v = r && r[0] && r[0].value;
          DB.admin = (v && typeof v === 'object') ? v : {};
          syncAdminChip();
          if (curMod === 'profile') renderMain();
        }).catch(function () { /* keep the account-based fallback; saving still works */ });
      }
      function saveAdminProfile(p) {
        if (!SMCL.on) return Promise.resolve(); /* preview mode (no server configured): nothing is saved anywhere */
        var k = adminKey();
        if (!k) return Promise.reject(new Error('no admin id'));
        return SMCL.api('POST', '/rest/v1/site_settings?on_conflict=key',
          { key: k, value: p, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
      }
      function safeUrl(u) { u = String(u || '').trim(); return /^https?:\/\//i.test(u) || /^data:image\//i.test(u) ? u : ''; }
      function initials(nm) {
        var w = String(nm || '').trim().split(/\s+/).filter(Boolean);
        return ((w[0] ? w[0].charAt(0) : 'S') + (w[1] ? w[1].charAt(0) : (w[0] || '').charAt(1))).toUpperCase();
      }
      function syncAdminChip() {
        var a = adminData(), av = $('#sb-av'), n = $('#sb-nm'), u = safeUrl(a.avatar);
        if (n) n.textContent = a.name;
        if (!av) return;
        if (u) { av.textContent = ''; av.style.backgroundImage = 'url("' + u.replace(/["\\\s]/g, encodeURIComponent) + '")'; av.style.backgroundSize = 'cover'; av.style.backgroundPosition = 'center'; }
        else { av.style.backgroundImage = ''; av.textContent = initials(a.name); }
      }
      function sess(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }

      function renderProfile() {
        var a = adminData(), email = sess('smc_admin_email');
        var u = safeUrl(a.avatar), t = Number(sess('smc_admin_login'));
        var when = t ? new Date(t).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
        function row(k, v) { return '<div class="ap-row"><span>' + k + '</span><b>' + (v ? esc(v) : '<em>যোগ করা হয়নি</em>') + '</b></div>'; }
        return ''
          + '<div class="pg-hd"><div><h2>আমার প্রোফাইল</h2><p>অ্যাডমিন তথ্য, চলমান সেশন ও ডেটা ব্যাকআপ এক জায়গায়।</p></div>'
          + '</div>'

          + '<section class="g-card ap-hero">'
          + '  <div class="ap-cover"></div>'
          + '  <div class="ap-main">'
          + '    <div class="ap-av">' + (u ? '<img src="' + esc(u) + '" alt="">' : esc(initials(a.name))) + '</div>'
          + '    <div class="ap-who">'
          + '      <h3>' + esc(a.name) + '</h3>'
          + '      <p>' + esc(email || '—') + '</p>'
          + '      <div class="ap-chips"><span class="st-bd info">' + esc(a.title) + '</span>'
          + '<span class="st-bd">সার্ভার সেশন চালু</span>' + '</div>'
          + '    </div>'
          + '    <button type="button" class="rb sm ap-edit" data-pact="edit"><svg><use href="#i-edit"/></svg>প্রোফাইল এডিট</button>'
          + '  </div>'
          + '</section>'

          + '<div class="grid-2">'
          + '  <section class="g-card"><div class="g-card-h"><h3><svg><use href="#i-users"/></svg>ব্যক্তিগত তথ্য</h3>'
          + '</div>'
          + row('নাম', a.name) + row('পদবি', a.title) + row('ইমেইল', email)
          + row('ফোন', a.phone) + row('শহর / ঠিকানা', a.city)
          + '    <div class="ap-bio"><span>পরিচিতি</span><p>' + (a.bio ? esc(a.bio) : '<em>যোগ করা হয়নি</em>') + '</p></div>'
          + '  </section>'
          + '  <div>'
          + '    <section class="g-card" style="margin-bottom:16px"><div class="g-card-h"><h3><svg><use href="#i-lock"/></svg>সেশন ও নিরাপত্তা</h3></div>'
          + row('লগইন ধরন', 'সার্ভার') + row('লগইন সময়', when) + row('অটো-লক', '১০ মিনিট নিষ্ক্রিয় থাকলে')
          + '      <p class="ap-note">অ্যাডমিন অ্যাকাউন্ট ও পাসওয়ার্ড সার্ভার থেকে নিয়ন্ত্রিত হয়। পাসওয়ার্ড বদলাতে সার্ভারের অ্যাডমিনের সাথে যোগাযোগ করুন।</p>'
          + '      <button type="button" class="abtn" style="width:100%" data-pact="lock"><svg><use href="#i-lock"/></svg>সেশন লক করুন</button>'
          + '    </section>'
          + '    <section class="g-card"><div class="g-card-h"><h3><svg><use href="#i-dl"/></svg>ডেটা ব্যাকআপ</h3></div>'
          + '      <p class="ap-note" style="margin-top:0">কোর্স, বই, অর্ডার ও সেটিংসের সব ডেটা একটি JSON ফাইলে সেভ হবে। এতে ImgBB API Key-ও থাকে, তাই ফাইলটি নিরাপদ রাখুন।</p>'
          + '      <div class="ap-btns"><button type="button" class="abtn" data-pact="backup"><svg><use href="#i-dl"/></svg>ব্যাকআপ ডাউনলোড</button>'
          + '      <button type="button" class="abtn" data-pact="restore"><svg><use href="#i-upload"/></svg>রিস্টোর করুন</button></div>'
          + '      <input type="file" id="ap-restore" accept="application/json,.json" hidden>'
          + '    </section>'
          + '  </div>'
          + '</div>';
      }

      function openAdminEdit() {
        var a = adminData(), email = sess('smc_admin_email');
        var html = ''
          + '<form id="f-admin" novalidate>'
          + renderImgUploaderHtml({ id: 'ad-avatar', label: 'প্রোফাইল ছবি', currentUrl: safeUrl(a.avatar), fieldName: 'avatar', previewClass: 'avatar', hint: 'বৃত্তাকার ছবি হিসেবে দেখাবে' })
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>নাম</span><input name="name" value="' + esc(a.name) + '" maxlength="60"></label>'
          + '    <label class="fld"><span>পদবি</span><input name="title" value="' + esc(a.title) + '" maxlength="40"></label>'
          + '    <label class="fld"><span>ফোন</span><input name="phone" type="tel" inputmode="tel" value="' + esc(a.phone) + '" placeholder="01XXXXXXXXX" maxlength="20"></label>'
          + '    <label class="fld"><span>শহর / ঠিকানা</span><input name="city" value="' + esc(a.city) + '" maxlength="80"></label>'
          + '  </div>'
          + '  <label class="fld"><span>ইমেইল (সার্ভার থেকে নিয়ন্ত্রিত)</span><input value="' + esc(email || '—') + '" readonly disabled></label>'
          + '  <label class="fld"><span>পরিচিতি</span><textarea name="bio" maxlength="300" placeholder="সংক্ষেপে লিখুন">' + esc(a.bio) + '</textarea></label>'
          + '  <div class="sh-act"><button type="submit" class="rb f"><svg><use href="#i-check"/></svg>প্রোফাইল সেভ করুন</button></div>'
          + '</form>';
        openModal('প্রোফাইল এডিট', html, function (box) {
          setupImgUploaderEvents(box, 'ad-avatar', function () { });
          $('#f-admin', box).onsubmit = function (e) {
            e.preventDefault();
            var f = e.target, nm = f.name.value.trim();
            if (!nm) return toast('নাম লিখুন');
            var next = {
              name: nm, title: f.title.value.trim() || 'Super Admin', phone: f.phone.value.trim(), city: f.city.value.trim(),
              bio: f.bio.value.trim(), avatar: safeUrl(f.avatar ? f.avatar.value : '')
            };
            var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
            saveAdminProfile(next).then(function () {
              DB.admin = next; closeModal(); syncAdminChip(); renderMain(); savedToast('প্রোফাইল সেভ হয়েছে');
            }).catch(function () {
              if (btn) btn.disabled = false;
              toast('প্রোফাইল সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন', 'error');
            });
          };
        });
      }

      $('#adm-pg').addEventListener('click', function (e) {
        var b = e.target.closest('[data-pact]'); if (!b) return;
        var act = b.dataset.pact;
        if (act === 'edit') openAdminEdit();
        else if (act === 'lock') $('#btn-lock').click();
        else if (act === 'restore') { var fi = $('#ap-restore'); if (fi) fi.click(); }
        else if (act === 'backup') {
          var blob = new Blob([JSON.stringify(Object.assign({}, DB, { courses: COURSES }), null, 2)], { type: 'application/json' });
          var l = document.createElement('a');
          l.href = URL.createObjectURL(blob); l.download = 'smc-backup-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(l); l.click(); l.remove();
          setTimeout(function () { URL.revokeObjectURL(l.href); }, 1500);
          toast('ব্যাকআপ ডাউনলোড হয়েছে');
        }
      });
      $('#adm-pg').addEventListener('change', function (e) {
        if (e.target.id !== 'ap-restore' || !e.target.files[0]) return;
        var fr = new FileReader();
        fr.onload = function () {
          try {
            var d = JSON.parse(fr.result);
            if (!d || !Array.isArray(d.courses) || !Array.isArray(d.books)) throw 0;
            smcConfirm('ব্যাকআপ থেকে শুধু লোকাল ডেটা (অর্ডার, শিক্ষার্থী ইত্যাদি) ফিরবে। কোর্স, বই, শিক্ষক, ম্যারাথন ও সাইটের তথ্য সার্ভারেরটাই থাকবে। চালিয়ে যাবেন?', function () {
              var rc = d.courses, keepSrv = {}; delete d.courses;
              SRV_KEYS.forEach(function (k) { keepSrv[k] = DB[k]; });
              DB = d; SRV_KEYS.forEach(function (k) { DB[k] = keepSrv[k]; });
              if (!DB.site) DB.site = {}; if (!DB.mediaLibrary) DB.mediaLibrary = [];
              saveDB(); renderMain(); savedToast('ব্যাকআপ রিস্টোর হয়েছে');
            }, { yes: 'হ্যাঁ, রিস্টোর করুন' });
          } catch (err) { toast('ফাইলটি সঠিক ব্যাকআপ নয়, রিস্টোর ব্যর্থ'); }
        };
        fr.readAsText(e.target.files[0]);
      });

 /* sidebar profile card opens the profile page */
      (function () {
        var c = $('.sb-prof'); if (!c) return;
        c.setAttribute('role', 'button'); c.setAttribute('tabindex', '0'); c.setAttribute('aria-label', 'প্রোফাইল দেখুন');
        function go(e) { if (e.target.closest('#btn-lock')) return; goModule('profile'); }
        c.addEventListener('click', go);
        c.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('#btn-lock')) { e.preventDefault(); goModule('profile'); } });
      })();
      syncAdminChip();

 /* MAIN VIEW RENDERER & EVENT DELEGATION */
      function enhanceTables(root) {
        $$('.adm-tbl', root).forEach(function (t) {
          var hs = [].map.call(t.querySelectorAll('thead th'), function (h) { return h.textContent.trim(); });
          markSortable(t);
          addMobileSort(t);
          t.querySelectorAll('tbody tr').forEach(function (tr) {
            if (tr.children.length !== hs.length) return;
            [].forEach.call(tr.children, function (td, i) {
              if (td.firstElementChild && td.firstElementChild.classList.contains('tdv')) return;
              var w = document.createElement('div'); w.className = 'tdv';
              while (td.firstChild) w.appendChild(td.firstChild);
              td.appendChild(w);
              if (i === 0) td.classList.add('first');
              else if (/অ্যাকশন/.test(hs[i])) td.classList.add('act');
              else td.setAttribute('data-label', hs[i]);
            });
          });
        });
      }
      /* ===== Step 15: book orders (table book_orders, guest checkout from checkout.html) =====
         Live: read straight from Supabase (admin RLS), polled every 5 s; changes go through admin_update_book_order (step15 SQL).
         A success toast is shown only after the server answered ok. */
      var BO_ST = { pending: ['অপেক্ষমাণ', 'pend'], confirmed: ['কনফার্মড', 'info'], shipped: ['কুরিয়ারে পাঠানো', 'info'], delivered: ['ডেলিভারি সম্পন্ন', ''], cancelled: ['বাতিল', 'fail'] };
      var BO_COURIERS = ['Pathao', 'Steadfast', 'RedX', 'Sundarban', 'SA Paribahan', 'পাঠাও/অন্যান্য'];
      var boF = { tab: 'pending', q: '' };
      var SMCB = (function () {
        var B = { list: [], ready: false, err: false, busy: false, timer: null, sig: null, n: 0, q: '', off: 0, hasMore: false }; /* q/off = server search + paging */
        function s(v) { return v == null ? '' : String(v); }
        function from(r) {
          return {
            id: r.id, name: s(r.name), phone: s(r.phone), district: s(r.district), address: s(r.address), items: Array.isArray(r.items) ? r.items : [],
            sub: Number(r.subtotal) || 0, ship: Number(r.shipping) || 0, total: Number(r.total) || 0, method: s(r.method), trx: s(r.trx_id), sender: s(r.sender), note: s(r.note),
            courier: s(r.courier), tracking: s(r.tracking), status: r.status, paid: !!r.pay_verified, adminNote: s(r.admin_note), created: r.created_at,
            confirmed: r.confirmed_at, shipped: r.shipped_at, delivered: r.delivered_at, cancelled: r.cancelled_at
          };
        }
        B.load = function () {
          if (!SMCL.on || B.busy) return Promise.resolve();
          B.busy = true;
 /* server-side search + offset paging (id, name, phone, district) */
          var srch = String(B.q || '').trim().replace(/[(),"\\]/g, ' ').trim(), url2 = '/rest/v1/book_orders?select=*&order=created_at.desc&limit=500&offset=' + (B.off || 0);
          if (srch) url2 += '&or=(' + ['id', 'name', 'phone', 'district'].map(function (c) { return c + '.ilike.' + encodeURIComponent('*' + srch + '*'); }).join(',') + ')';
          return SMCL.api('GET', url2).then(function (r) {
            var list = (r || []).map(from), sig = list.map(function (o) { return o.id + ':' + o.status + ':' + o.paid + ':' + o.courier + ':' + o.tracking + ':' + o.adminNote.length; }).join('|');
            var first = B.sig === null, changed = sig !== B.sig, prev = B.n;
            B.sig = sig; B.n = list.length; B.hasMore = list.length >= 500; B.list = list; B.ready = true; B.err = false;
            if (changed) {
              if (!first && list.length > prev) toast('নতুন বই অর্ডার এসেছে', 'info');
              updateMobileBadge(); renderSidebar();
              if (curMod === 'bookorders' && !document.querySelector('#bo-det')) renderMain();
            }
          }).catch(function (e) { if (!B.ready) { B.err = (e && e.status === 404) ? 'sql' : true; if (curMod === 'bookorders') renderMain(); } })
            .then(function () { B.busy = false; });
        };
        B.start = function () { if (!SMCL.on) return; clearInterval(B.timer); B.ready = false; B.err = false; B.sig = null; B.n = 0; B.busy = false; B.load(); B.timer = setInterval(function () { if (!document.hidden) B.load(); }, 30000); }; /* was 5s */
        B.reset = function () {
          clearInterval(B.timer); B.timer = null; B.ready = false; B.err = false; B.sig = null; B.n = 0; B.busy = false; B.list = []; B.q = ''; B.off = 0;
        };
        B.get = function (id) { return B.list.filter(function (o) { return o.id === id; })[0]; };
        B.pending = function () { return B.list.filter(function (o) { return o.status === 'pending'; }).length; };
        return B;
      })();

      function boDate(t, full) { if (!t) return '—'; var d = new Date(t); return d.toLocaleString('bn-BD', full ? { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
      function boBadge(st) { var x = BO_ST[st] || [st, '']; return '<span class="st-bd ' + x[1] + '">' + esc(x[0]) + '</span>'; }
      function boItemsTxt(o) { return o.items.map(function (i) { return i.title + ' ×' + bn(i.qty); }).join(', '); }
      function boQty(o) { return o.items.reduce(function (a, i) { return a + (Number(i.qty) || 0); }, 0); }
      function boPay(o) { return o.method === 'COD' ? 'ক্যাশ অন ডেলিভারি' : o.method; }
      function boPayChip(o) {
        if (o.method === 'COD') return o.paid ? '<span class="st-bd">টাকা পাওয়া গেছে</span>' : '<span class="st-bd soon">ডেলিভারিতে</span>';
        return o.paid ? '<span class="st-bd">✓ পেমেন্ট সম্পন্ন</span>' : '<span class="st-bd pend">পেমেন্ট যাচাই বাকি</span>';
      }
      (function () {
        var st = document.createElement('style');
        st.textContent = '.bo-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}'
          + '.bo-stat{background:var(--s1);border:1px solid var(--ln);border-radius:18px;padding:14px 16px;box-shadow:var(--sh1,0 1px 2px rgba(0,0,0,.04))}'
          + '.bo-stat small{display:block;color:var(--mu);font-size:12.5px;font-weight:600}.bo-stat b{display:block;font-size:24px;line-height:1.25;margin-top:2px}'
          + '.bo-stat.w b{color:var(--or)}.bo-stat.g b{color:var(--ok)}.bo-stat.r b{color:var(--ac)}'
          + '.bo-row{cursor:pointer}.bo-row:hover td{background:rgba(212,31,47,.035)}'
          + '.bo-new td:first-child{box-shadow:inset 3px 0 0 var(--r)}'
          + '#bo-det .bo-h{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}'
          + '#bo-det .bo-h h3{margin:0;font-size:20px;letter-spacing:.03em}#bo-det .bo-h small{color:var(--mu)}'
          + '#bo-det .bo-g{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}'
          + '#bo-det .bo-c{border:1px solid var(--ln);border-radius:16px;padding:14px 16px;background:var(--s1)}'
          + '#bo-det .bo-c h4{margin:0 0 10px;font-size:13px;color:var(--mu);text-transform:uppercase;letter-spacing:.06em}'
          + '#bo-det .bo-kv{display:grid;gap:8px;font-size:14px}#bo-det .bo-kv div{display:flex;justify-content:space-between;gap:14px}'
          + '#bo-det .bo-kv span:first-child{color:var(--mu);flex:none}#bo-det .bo-kv span:last-child{text-align:right;font-weight:600;word-break:break-word}'
          + '#bo-det .bo-it{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--ln);font-size:14px}#bo-det .bo-it:last-of-type{border-bottom:0}'
          + '#bo-det .bo-tot{border-top:1px dashed var(--ln2);margin-top:8px;padding-top:8px}#bo-det .bo-tot div{display:flex;justify-content:space-between;padding:3px 0;font-size:14px}'
          + '#bo-det .bo-tot .g{font-size:17px;font-weight:800;color:var(--ac)}'
          + '#bo-det .bo-quick{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}'
          + '#bo-det .bo-tl{list-style:none;margin:0;padding:0;display:grid;gap:8px;font-size:13.5px}#bo-det .bo-tl li{display:flex;justify-content:space-between;color:var(--mu)}#bo-det .bo-tl li.on{color:var(--tx);font-weight:600}'
          + '#bo-det .bo-lk{color:var(--ac);font-weight:700;text-decoration:none}'
          + '@media(max-width:700px){#bo-det .bo-g{grid-template-columns:1fr}}';
        document.head.appendChild(st);
      })();

      var BO_TABS = [['pending', 'অপেক্ষমাণ', 'pend'], ['confirmed', 'কনফার্মড', 'info'], ['shipped', 'পাঠানো', 'ship'], ['delivered', 'ডেলিভারড', 'ok'], ['cancelled', 'বাতিল', 'fail']];
      var BO_EMPTY = {
        pending: ['i-check-circle', 'কোনো অপেক্ষমাণ বই অর্ডার নেই', 'নতুন অর্ডার এলে এখানে দেখা যাবে।'],
        confirmed: ['i-book', 'পাঠানোর অপেক্ষায় কোনো অর্ডার নেই', 'কনফার্ম করা অর্ডার এখানে আসবে।'],
        shipped: ['i-bag', 'এখন রাস্তায় কোনো অর্ডার নেই', 'কুরিয়ারে পাঠানো অর্ডার এখানে দেখা যাবে।'],
        delivered: ['i-check-circle', 'এখনও কোনো ডেলিভারি সম্পন্ন হয়নি', 'ডেলিভারি হওয়া অর্ডার এখানে জমা হবে।'],
        cancelled: ['i-x', 'কোনো বাতিল অর্ডার নেই', 'বাতিল অর্ডার এখানে দেখা যাবে।']
      };
      function renderBookOrders() {
        var top = ordTopHtml('bookorders');
        if (!SMCB.ready) {
          return ordHd('কোর্স ও বইয়ের অর্ডার এক জায়গায়।') + top + '<section class="g-card"><p>' + (SMCB.err === 'sql' ? 'টেবিল পাওয়া যায়নি — sql/step14_book_orders.sql ও step15_book_orders_admin.sql চালানো হয়েছে কি?</p>' : SMCB.err ? 'বই অর্ডার লোড করা যায়নি।</p><button type="button" class="abtn sm" data-bo="reload">আবার চেষ্টা করুন</button>' : 'বই অর্ডার লোড হচ্ছে…</p>') + '</section>';
        }
        var L = SMCB.list, q = boF.q.trim().toLowerCase();
        var tab = BO_TABS.some(function (t) { return t[0] === boF.tab; }) ? boF.tab : 'pending';
        var base = L.filter(function (o) { return !q || (o.id + ' ' + o.name + ' ' + o.phone + ' ' + o.district + ' ' + o.trx + ' ' + o.tracking + ' ' + boItemsTxt(o)).toLowerCase().indexOf(q) > -1; });
        var cnt = function (s) { return base.filter(function (o) { return o.status === s; }).length; };
        var rev = base.filter(function (o) { return o.status === 'delivered'; }).reduce(function (a, o) { return a + o.total; }, 0);
        var list = base.filter(function (o) { return o.status === tab; });
        var links = BO_TABS.filter(function (t) { return t[0] !== tab; }).map(function (t) { return [t[0], t[1], cnt(t[0])]; });

        var cards = list.map(function (o) {
          return '<article class="oc ord-card bo-row oc-' + esc(o.status) + (o.status === 'pending' ? ' bo-new' : '') + '">'
            + '<div class="oc-top"><div class="oc-id" data-bo="open" data-id="' + esc(o.id) + '" style="cursor:pointer"><b>' + esc(o.id) + '</b><small>' + esc(boDate(o.created)) + '</small></div>' + boBadge(o.status) + '</div>'
            + '<div class="pc-who"><b>' + esc(o.name) + '</b>' + telLink(o.phone) + '<small style="color:var(--mu)">' + esc(o.district) + '</small></div>'
            + '<div class="oc-item">' + bn(boQty(o)) + 'টি বই <small style="font-weight:500;color:var(--mu)">· ' + esc(boItemsTxt(o)) + '</small></div>'
            + '<div class="oc-pay"><b class="oc-amt">৳' + bn(o.total) + '</b><span>' + esc(boPay(o)) + '</span>' + (o.trx ? '<span>Trx <code>' + esc(o.trx) + '</code>' + copyBtn(o.trx) + '</span>' : '') + boPayChip(o) + '</div>'
            + (o.tracking ? '<div class="pc-ord">কুরিয়ার: ' + esc(o.courier) + ' · ' + esc(o.tracking) + '</div>' : '')
            + '<div class="oc-act"><button type="button" class="rb" data-bo="open" data-id="' + esc(o.id) + '">বিস্তারিত ও পরের ধাপ</button></div>'
            + '</article>';
        }).join('');

        return ordHd('ওয়েবসাইট থেকে আসা বইয়ের অর্ডার — কাস্টমারের তথ্য, পেমেন্ট যাচাই, কুরিয়ার ও ডেলিভারি এক জায়গায়।',
          '<button type="button" class="abtn" data-bo="csv"><svg><use href="#i-dl"/></svg><span>CSV এক্সপোর্ট</span></button>')
          + top
          + '<div class="bo-stats">'
          + '<div class="bo-stat w"><small>নতুন / অপেক্ষমাণ</small><b>' + bn(cnt('pending')) + '</b></div>'
          + '<div class="bo-stat"><small>পাঠানোর অপেক্ষায়</small><b>' + bn(cnt('confirmed')) + '</b></div>'
          + '<div class="bo-stat"><small>রাস্তায় আছে</small><b>' + bn(cnt('shipped')) + '</b></div>'
          + '<div class="bo-stat g"><small>ডেলিভারড</small><b>' + bn(cnt('delivered')) + '</b></div>'
          + '<div class="bo-stat r"><small>ডেলিভারড বিক্রি</small><b>৳' + bn(rev) + '</b></div></div>'
          + '<div class="tbar">' + ordSubTabs('data-botab', BO_TABS, tab, cnt)
          + '<label class="srch-in"><svg><use href="#i-search"/></svg><input id="bo-srch" type="search" value="' + esc(boF.q) + '" placeholder="খুঁজুন"></label></div>'
          + (list.length ? '<div class="pc-grid">' + cards + '</div>' : ordEmpty(BO_EMPTY[tab], links, 'data-botab', !!q || (!base.length && L.length > 0)))
          + (SMCL.on ? '<div class="tbar" style="margin-top:10px"><span style="color:var(--mu);font-size:13px">' + bn(base.length) + 'টি লোড হয়েছে' + ((SMCB.off || 0) > 0 ? ' (অফসেট ' + bn(SMCB.off) + ')' : '') + (SMCB.q ? ' · সার্চ: “' + esc(SMCB.q) + '”' : '') + '</span><div style="display:flex;gap:6px">'
            + '<button type="button" class="abtn sm" data-bo="prev"' + (SMCB.off ? '' : ' disabled') + '>← আগের</button>'
            + '<button type="button" class="abtn sm" data-bo="next"' + (SMCB.hasMore ? '' : ' disabled') + '>পরের →</button></div></div>' : '');
      }

      function boWa(o) { var n = '88' + o.phone.replace(/\D/g, ''); return 'https://wa.me/' + n + '?text=' + encodeURIComponent('আসসালামু আলাইকুম ' + o.name + ', Shafik Math Care থেকে আপনার বই অর্ডার ' + o.id + ' সম্পর্কে...'); }
      function openBookOrder(id) {
        var o = SMCB.get(id); if (!o) return;
        var tl = [['অর্ডার করা হয়েছে', o.created, true], ['কনফার্ম', o.confirmed, !!o.confirmed], ['কুরিয়ারে পাঠানো', o.shipped, !!o.shipped], ['ডেলিভারি', o.delivered, !!o.delivered]];
        if (o.status === 'cancelled') tl.push(['বাতিল', o.cancelled, true]);
        var quick = '';
        if (o.status === 'pending') quick = '<button type="button" class="rb sm" data-bo="set" data-st="confirmed">কনফার্ম করুন</button><button type="button" class="abtn sm del" data-bo="set" data-st="cancelled">বাতিল</button>';
        else if (o.status === 'confirmed') quick = '<button type="button" class="rb sm" data-bo="set" data-st="shipped">কুরিয়ারে পাঠানো হয়েছে</button><button type="button" class="abtn sm del" data-bo="set" data-st="cancelled">বাতিল</button>';
        else if (o.status === 'shipped') quick = '<button type="button" class="rb sm" data-bo="set" data-st="delivered">ডেলিভারি সম্পন্ন</button><button type="button" class="abtn sm del" data-bo="set" data-st="cancelled">বাতিল</button>';
        else if (o.status === 'cancelled') quick = '<button type="button" class="abtn sm" data-bo="set" data-st="pending">আবার অপেক্ষমাণে নিন</button>';
        var html = '<div id="bo-det" data-id="' + esc(o.id) + '">'
          + '<div class="bo-h"><div><h3>' + esc(o.id) + '</h3><small>' + esc(boDate(o.created, true)) + '</small></div><div>' + boBadge(o.status) + '</div></div>'
          + (quick ? '<div class="bo-quick">' + quick + '</div>' : '')
          + '<div class="bo-g"><div class="bo-c"><h4>কাস্টমার ও ঠিকানা</h4><div class="bo-kv">'
          + '<div><span>নাম</span><span>' + esc(o.name) + '</span></div>'
          + '<div><span>মোবাইল</span><span><a class="bo-lk" href="tel:' + esc(o.phone) + '">' + esc(o.phone) + '</a> · <a class="bo-lk" target="_blank" rel="noopener" href="' + esc(boWa(o)) + '">WhatsApp</a></span></div>'
          + '<div><span>জেলা</span><span>' + esc(o.district) + '</span></div><div><span>ঠিকানা</span><span>' + esc(o.address) + '</span></div>'
          + (o.note ? '<div><span>কাস্টমারের নোট</span><span>' + esc(o.note) + '</span></div>' : '') + '</div></div>'
          + '<div class="bo-c"><h4>পেমেন্ট</h4><div class="bo-kv"><div><span>মাধ্যম</span><span>' + esc(boPay(o)) + '</span></div>'
          + (o.trx ? '<div><span>TrxID</span><span>' + esc(o.trx) + '</span></div><div><span>পাঠানো নম্বর</span><span>' + esc(o.sender) + '</span></div>' : '')
          + '<div><span>অবস্থা</span><span>' + boPayChip(o) + '</span></div></div>'
          + '<label style="display:flex;gap:8px;align-items:center;margin-top:12px;font-size:14px;font-weight:600"><input type="checkbox" id="bo-paid"' + (o.paid ? ' checked' : '') + '> ' + (o.method === 'COD' ? 'টাকা হাতে পেয়েছি' : 'TrxID যাচাই করেছি') + '</label></div></div>'
          + '<div class="bo-c" style="margin-bottom:14px"><h4>অর্ডারকৃত বই</h4>'
          + o.items.map(function (i) { return '<div class="bo-it"><span><b>' + esc(i.title) + '</b> <small style="color:var(--mu)">৳' + bn(i.price) + ' × ' + bn(i.qty) + '</small></span><b>৳' + bn(i.price * i.qty) + '</b></div>'; }).join('')
          + '<div class="bo-tot"><div><span>বইয়ের মূল্য</span><span>৳' + bn(o.sub) + '</span></div><div><span>ডেলিভারি চার্জ</span><span>৳' + bn(o.ship) + '</span></div><div class="g"><span>সর্বমোট</span><span>৳' + bn(o.total) + '</span></div></div></div>'
          + '<div class="bo-g"><div class="bo-c"><h4>কুরিয়ার ও ম্যানেজমেন্ট</h4>'
          + '<label class="fld"><span>স্ট্যাটাস</span><select id="bo-st">' + Object.keys(BO_ST).map(function (k) { return '<option value="' + k + '"' + (o.status === k ? ' selected' : '') + '>' + BO_ST[k][0] + '</option>'; }).join('') + '</select></label>'
          + '<div class="f-grid two"><label class="fld"><span>কুরিয়ার</span><input id="bo-cr" list="bo-crl" value="' + esc(o.courier) + '" placeholder="Pathao"><datalist id="bo-crl">' + BO_COURIERS.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></label>'
          + '<label class="fld"><span>ট্র্যাকিং / কনসাইনমেন্ট নম্বর</span><input id="bo-tr" value="' + esc(o.tracking) + '"></label></div>'
          + '<label class="fld"><span>অ্যাডমিন নোট (শুধু আপনারা দেখবেন)</span><textarea id="bo-an" rows="2" maxlength="500">' + esc(o.adminNote) + '</textarea></label></div>'
          + '<div class="bo-c"><h4>টাইমলাইন</h4><ul class="bo-tl">' + tl.map(function (t) { return '<li class="' + (t[2] ? 'on' : '') + '"><span>' + t[0] + '</span><span>' + (t[2] ? esc(boDate(t[1])) : '—') + '</span></li>'; }).join('') + '</ul></div></div>'
          + '<div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" class="rb f" data-bo="save" style="flex:2 1 200px"><svg><use href="#i-check"/></svg><span>সংরক্ষণ করুন</span></button>'
          + '<button type="button" class="abtn" data-bo="print" style="flex:1 1 120px">প্যাকিং স্লিপ প্রিন্ট</button>'
          + '<button type="button" class="abtn del" data-bo="del" style="flex:0 0 auto"><svg><use href="#i-trash"/></svg></button></div></div>';
        openModal('বই অর্ডার', html, null, true);
      }
      function boSave(id, over, ok) {
        var o = SMCB.get(id); if (!o) return Promise.resolve();
        var g = function (i) { var e = document.getElementById(i); return e ? e.value : null; };
        var v = { status: over && over.status || g('bo-st') || o.status, courier: g('bo-cr'), tracking: g('bo-tr'), note: g('bo-an'), paid: document.getElementById('bo-paid') ? document.getElementById('bo-paid').checked : o.paid };
        if (v.courier == null) v.courier = o.courier; if (v.tracking == null) v.tracking = o.tracking; if (v.note == null) v.note = o.adminNote;
        if (!ok && v.status === 'shipped' && !(v.courier.trim() && v.tracking.trim()) && !o.shipped) {
          return new Promise(function (res) {
            smcConfirm('কুরিয়ার/ট্র্যাকিং নম্বর ছাড়াই "পাঠানো" করবেন?', function () { res(boSave(id, over, true)); }, { yes: 'হ্যাঁ, পাঠান', no: 'না', onNo: function () { res(); } });
          });
        }
        return SMCL.api('POST', '/rest/v1/rpc/admin_update_book_order', { p_id: id, p_status: v.status, p_courier: v.courier, p_tracking: v.tracking, p_note: v.note, p_pay_verified: v.paid }).then(function (r) {
          if (r && r.ok) { closeModal(); toast('সংরক্ষণ হয়েছে ✓'); return SMCB.load(); }
          toast((r && r.msg) || 'সার্ভার অনুমোদন দেয়নি', 'error');
        }).catch(function (e) { toast(errMsg(e) + (e && e.status === 404 ? ' (sql/step15_book_orders_admin.sql চালানো হয়েছে কি?)' : ''), 'error'); });
      }
      function boPrint(id) {
        var o = SMCB.get(id); if (!o) return;
        var w = window.open('', '_blank'); if (!w) { toast('পপ-আপ ব্লক করা আছে', 'error'); return; }
        var rows = o.items.map(function (i) { return '<tr><td>' + esc(i.title) + '</td><td style="text-align:center">' + bn(i.qty) + '</td><td style="text-align:right">৳' + bn(i.price) + '</td><td style="text-align:right">৳' + bn(i.price * i.qty) + '</td></tr>'; }).join('');
        var due = o.method === 'COD' && !o.paid ? o.total : 0;
        w.document.write('<!doctype html><meta charset="utf-8"><title>' + esc(o.id) + '</title><style>body{font:15px/1.5 "Noto Sans Bengali",system-ui,sans-serif;margin:28px;color:#111}h1{margin:0;font-size:22px}table{width:100%;border-collapse:collapse;margin:14px 0}td,th{border-bottom:1px solid #ccc;padding:8px;text-align:left}.box{border:2px solid #111;padding:12px 16px;border-radius:8px;margin:14px 0}.big{font-size:20px;font-weight:800}</style>'
          + '<h1>SHAFIK MATH CARE</h1><div>প্যাকিং স্লিপ · অর্ডার <b>' + esc(o.id) + '</b> · ' + esc(boDate(o.created, true)) + '</div>'
          + '<div class="box"><b>' + esc(o.name) + '</b><br>' + esc(o.phone) + '<br>' + esc(o.address) + ', ' + esc(o.district) + (o.note ? '<br><i>নোট: ' + esc(o.note) + '</i>' : '') + '</div>'
          + '<table><tr><th>বই</th><th style="text-align:center">পরিমাণ</th><th style="text-align:right">দাম</th><th style="text-align:right">মোট</th></tr>' + rows + '</table>'
          + '<div>বইয়ের মূল্য: ৳' + bn(o.sub) + ' · ডেলিভারি: ৳' + bn(o.ship) + '</div><div>পেমেন্ট: ' + esc(boPay(o)) + (o.trx ? ' (' + esc(o.trx) + ')' : '') + '</div>'
          + '<div class="box big">' + (due ? 'কাস্টমারের কাছ থেকে নিন (COD): ৳' + bn(due) : 'পরিশোধিত / কোনো টাকা নেওয়ার নেই') + '</div>'
          + (o.courier || o.tracking ? '<div>কুরিয়ার: ' + esc(o.courier) + ' · ' + esc(o.tracking) + '</div>' : '') + '<script>onload=function(){print()}<\/script>');
        w.document.close();
      }
      function boCsv() {
        /* ADM-05: same formula-injection guard as the course-orders CSV — a name like =HYPERLINK(...)
           must never execute when the admin opens the export in Excel/Sheets */
        var cell = function (v) { var s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
        var head = ['Order ID', 'Date', 'Name', 'Phone', 'District', 'Address', 'Books', 'Subtotal', 'Delivery', 'Total', 'Method', 'TrxID', 'Sender', 'Payment verified', 'Status', 'Courier', 'Tracking', 'Customer note', 'Admin note'];
        var rows = SMCB.list.map(function (o) { return [o.id, new Date(o.created).toLocaleString('en-GB'), o.name, o.phone, o.district, o.address, boItemsTxt(o), o.sub, o.ship, o.total, o.method, o.trx, o.sender, o.paid ? 'yes' : 'no', o.status, o.courier, o.tracking, o.note, o.adminNote].map(cell).join(','); });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\ufeff' + head.map(cell).join(',') + '\r\n' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        a.download = 'shafik-book-orders.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      }
      document.addEventListener('click', function (e) {
        var t = e.target.closest('[data-botab]');
        if (t) { boF.tab = t.dataset.botab; renderMain(); return; }
        var b = e.target.closest('[data-bo]'); if (!b) return;
        var a = b.dataset.bo, det = document.getElementById('bo-det'), id = b.dataset.id || (det && det.dataset.id);
        if (a === 'open') openBookOrder(id);
        else if (a === 'reload') SMCB.start();
        else if (a === 'csv') boCsv();
        else if (a === 'print') boPrint(id);
        else if (a === 'save') boSave(id);
        else if (a === 'set') { var s = b.dataset.st; if (s === 'cancelled') { smcConfirm('অর্ডারটি বাতিল করবেন?', function () { boSave(id, { status: s }); }, { yes: 'হ্যাঁ, বাতিল করুন', no: 'না' }); return; } boSave(id, { status: s }); }
        else if (a === 'del') {
          smcConfirm('এই অর্ডার স্থায়ীভাবে মুছে ফেলবেন?', function () {
            SMCL.api('POST', '/rest/v1/rpc/admin_delete_book_order', { p_id: id }).then(function (r) { if (r && r.ok) { closeModal(); toast('অর্ডার মুছে ফেলা হয়েছে'); return SMCB.load(); } toast((r && r.msg) || 'মোছা যায়নি', 'error'); }).catch(function (er) { toast(errMsg(er), 'error'); });
          }, { yes: 'হ্যাঁ, মুছুন', no: 'না' });
        }
      });
      document.addEventListener('input', function (e) {
        if (e.target.id !== 'bo-srch') return;
        boF.q = e.target.value;
        var q5 = e.target.value;
        searchGo('bo', '#bo-srch', function () { SMCB.q = q5; SMCB.off = 0; SMCB.load().then(function () { renderMain(); }); });
      });

      var lastRenderMod = '';
      function renderMain() {
        var pg = $('#adm-pg');
        var views = {
          overview: renderOverview,
          courses: renderCourses,
          books: renderBooks,
          payments: renderPayments,
          orders: renderOrders,
          bookorders: renderBookOrders,
          students: renderStudents,
          routine: renderRoutine,
          publish: SMCL.render,
          content: SMCC.render,
          secedit: SMCE.render,
          sdash: SMCD.render,
          teachers: renderTeachers,
          media: renderMedia,
          marketing: renderMarketing,
          settings: renderSettings,
          profile: renderProfile
        };
        SMCL.touch(curMod);
        var keepY = (lastRenderMod === curMod) ? window.scrollY : 0;
        lastRenderMod = curMod;
        pg.innerHTML = (views[curMod] || renderOverview)();
        if (keepY) window.scrollTo(0, keepY);
        enhanceTables(pg);
        bkSync();
        if (curMod === 'overview') {
          setTimeout(drawRevenueChart, 20);
        }
      }

      SMCL.bind();
      SMCC.bind();
      SMCD.bind();
      SMCE.bind();

 /* Delegated Clicks inside Workspace */
      $('#adm-pg').addEventListener('click', function (e) {
        var chBtn = e.target.closest('[data-ch]');
        if (chBtn) {
          chartPeriod = chBtn.dataset.ch;
          $$('#ch-tabs .tab-b').forEach(function (b) { b.classList.toggle('on', b.dataset.ch === chartPeriod); });
          drawRevenueChart();
          return;
        }

        var ccat = e.target.closest('[data-ccat]');
        if (ccat) { modFilter.courseCat = ccat.dataset.ccat; renderMain(); return; }

        var btab = e.target.closest('[data-btab]');
        if (btab) { modFilter.bookTab = btab.dataset.btab; renderMain(); return; }

        var otab = e.target.closest('[data-otab]');
        if (otab) { modFilter.orderTab = otab.dataset.otab; renderMain(); return; }

        var actEl = e.target.closest('[data-act]');
        if (!actEl) return;
        var act = actEl.dataset.act, id = actEl.dataset.id, idx = Number(actEl.dataset.idx);

        if (act === 'open-more') {
          toggleDrawer(true);
        }
        else if (act === 'live-preview') {
          openLiveStorefrontPreview();
        }
        else if (act === 'manage-batches') { /* v19: quick jump from the courses page to the batch manager */
          goModule('content');
          if (SMCC.editList) SMCC.editList('batches');
        }
        else if (act === 'manage-imgbb') {
          openImgBBApiKeyModal(function () { renderMain(); });
        }
        else if (act === 'copy-url') {
          var u = actEl.dataset.url;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(u).then(function () { toast('ছবির লিংক কপি করা হয়েছে!'); });
          } else {
            toast('লিংক: ' + u);
          }
        }
        else if (act === 'del-media') {
          confirmDelete('ছবি', function () {
            DB.mediaLibrary = (DB.mediaLibrary || []).filter(function (x) { return x.id !== id; });
            saveDB();
            renderMain();
            toast('ছবি মিডিয়া লাইব্রেরি থেকে মুছে ফেলা হয়েছে');
          });
        }
        else if (act === 'view-media-lightbox') {
          openImageLightbox(actEl.dataset.url, actEl.dataset.title);
        }
        else if (act === 'send-class-alert' && SMCL.on) { SMCL.quickAlert(); }
        else if (act === 'send-class-alert') {
          DB.announcements.unshift({ id: 'an-' + Date.now(), text: 'আজকের লাইভ ক্লাস রিমাইন্ডার পাঠানো হয়েছে', target: 'সকল শিক্ষার্থী', time: 'এইমাত্র', pinned: true });
          saveDB();
          toast('সকল শিক্ষার্থীর ড্যাশবোর্ডে ক্লাস রিমাইন্ডার পাঠানো হয়েছে!');
        }
        else if (act === 'reload-courses') SMCC.pull();
        else if (act === 'new-course') openCourseEditor(null);
        else if (act === 'edit-course') openCourseEditor(id);
        else if (act === 'edit-curriculum') openCurriculumEditor(id);
        else if (act === 'del-course') {
          var cDel = COURSES.filter(function (x) { return x.id === id; })[0];
          confirmDelete(cDel ? cDel.title : 'কোর্স', function () {
            deleteCourse(id).then(function () { renderMain(); toast('কোর্স মুছে ফেলা হয়েছে'); }).catch(function () { });
          });
        }
        else if (act === 'book-waitlist') openBookWaitlist();
        else if (act === 'new-book') openBookEditor(null);
        else if (act === 'edit-book') openBookEditor(id);
        else if (act === 'toggle-book') {
          var bk = DB.books.filter(function (x) { return x.id === id; })[0];
          if (bk) {
            bk.st = bk.st === 'pub' ? 'soon' : 'pub';
            /* B-03: publishing no longer invents stock — a book with 0 stock stays 0 and shows the
               out-of-stock path instead of silently getting 100 imaginary copies. */
            saveDB(); renderMain();
            savedToast(bk.t + ' এখন ' + (bk.st === 'pub' ? 'প্রকাশিত!' : 'আসন্ন তালিকায়'));
          }
        }
        else if (act === 'del-book') {
          var bDel = DB.books.filter(function (x) { return x.id === id; })[0];
          confirmDelete(bDel ? bDel.t : 'বই', function () {
            DB.books = DB.books.filter(function (x) { return x.id !== id; });
            saveDB(); renderMain(); savedToast('বই মুছে ফেলা হয়েছে');
          });
        }
        else if (act === 'reload-orders') SMCO.start();
        else if (act === 'goto-order') {
          var gOrd = DB.orders.filter(function (x) { return x.id === id; })[0]; modFilter.orderTab = gOrd ? ordGrp(gOrd) : 'pending'; modFilter.orderQ = id || ''; SMCO.q = id || ''; SMCO.off = 0; curMod = 'orders'; loadOrders(); renderMain();
        }
        else if (act === 'verify-order') {
          var ord = DB.orders.filter(function (x) { return x.id === id; })[0];
          approveOrder(id);
        }
        else if (act === 'cancel-order') {
          var cOrd = DB.orders.filter(function (x) { return x.id === id; })[0];
          if (cOrd) smcConfirm('অর্ডার ' + id + ' “বাতিল” করবেন?', function () {
            setOrderStatus(id, 'failed'); return;
            cOrd.status = 'failed'; syncFulfil(cOrd); saveDB(); renderMain(); toast('অর্ডার ' + id + ' বাতিল করা হয়েছে', 'info');
          }, { yes: 'হ্যাঁ, বাতিল করুন', no: 'না' });
        }
        else if (act === 'view-invoice') openInvoiceModal(id);
        else if (act === 'del-order') {
          /* ADM-06: orders are financial records — the hard DELETE is gone. Use the status
             “ব্যর্থ” to cancel: it reverts enrollment/stock and (step25) refunds the coupon. */
          toast('অর্ডার রেকর্ড স্থায়ীভাবে মোছা যায় না — স্ট্যাটাস “ব্যর্থ” ব্যবহার করুন', 'info');
        }
        else if (act === 'export-orders-csv') {
          var cell = function (v) { var s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
          var csv = '\ufeff' + 'Order ID,Type,Item,Student,Phone,District,Method,Amount,Date,Status\r\n'
            + DB.orders.map(function (o) { return [o.id, o.type, o.item, o.student, o.phone, o.dist, o.method, o.amount, o.date, ST_LBL[o.status] || o.status].map(cell).join(','); }).join('\r\n');
          var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'shafik-math-orders.csv';
          a.click();
          toast('অর্ডার তালিকা CSV ডাউনলোড হয়েছে');
        }
        else if (act === 'new-student') openStudentEditor(null);
        else if (act === 'edit-student') openStudentEditor(id);
        else if (act === 'students-retry') { SMCS.retry(); }
        else if (act === 'overview-retry') { SMCV.retry(); }
        else if (act === 'toggle-verify' && true) { SMCS.verify(id); }
        else if (act === 'del-student' && true) { SMCS.del(id); }
        else if (act === 'toggle-verify') {
          var st = DB.students.filter(function (x) { return x.id === id; })[0];
          if (st) { st.ev = !st.ev; saveDB(); renderMain(); savedToast(st.name + '-এর ভেরিফিকেশন আপডেট হয়েছে'); }
        }
        else if (act === 'del-student') {
          var sDel = DB.students.filter(function (x) { return x.id === id; })[0];
          confirmDelete(sDel ? sDel.name : 'শিক্ষার্থী', function () {
            DB.students = DB.students.filter(function (x) { return x.id !== id; });
            saveDB(); renderMain(); savedToast('শিক্ষার্থী মুছে ফেলা হয়েছে');
          });
        }
        else if (act === 'edit-routine-day') openRoutineDayEditor(idx);
        else if (act === 'new-marathon' || act === 'edit-marathon') {
          var mEx = DB.marathons.filter(function (x) { return x.id === id; })[0];
          var mObj = mEx ? JSON.parse(JSON.stringify(mEx)) : { id: 'mr-' + Date.now(), title: '', desc: '৩ ঘণ্টার ম্যারাথন', date: 'শুক্রবার · বিকেল ৪টা', teacher: 'Shafik Sir' };
          openModal(mEx ? 'ম্যারাথন ক্লাস এডিট' : 'নতুন ম্যারাথন ক্লাস', ''
            + '<form id="f-mar">'
            + '<label class="fld"><span>টপিক / শিরোনাম</span><input name="title" required value="' + esc(mObj.title) + '" placeholder="টপিক"></label>'
            + '<label class="fld"><span>বিবরণ</span><input name="desc" value="' + esc(mObj.desc) + '" placeholder="বিবরণ"></label>'
            + '<label class="fld"><span>তারিখ ও সময়</span><input name="date" value="' + esc(mObj.date) + '"></label>'
            + '<label class="fld"><span>শিক্ষক</span><input name="teacher" value="' + esc(mObj.teacher) + '"></label>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button>'
            + '</form>', function (box) {
              $('#f-mar', box).onsubmit = function (ev) {
                ev.preventDefault();
                var f = ev.target;
                if (!f.title.value.trim()) return toast('শিরোনাম দিন');
                mObj.title = f.title.value.trim();
                mObj.desc = f.desc.value.trim();
                mObj.date = f.date.value.trim();
                mObj.teacher = f.teacher.value.trim();
                if (mEx) {
                  var i = DB.marathons.findIndex(function (x) { return x.id === id; });
                  if (i > -1) DB.marathons[i] = mObj;
                } else DB.marathons.push(mObj);
                saveDB(); closeModal(); renderMain(); savedToast('ম্যারাথন শিডিউল সেভ হয়েছে');
              };
            });
        }
        else if (act === 'del-marathon') {
          DB.marathons = DB.marathons.filter(function (x) { return x.id !== id; });
          saveDB(); renderMain(); savedToast('ম্যারাথন মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-teacher') openTeacherEditor(null);
        else if (act === 'edit-teacher') openTeacherEditor(id);
        else if (act === 'del-teacher') {
          DB.teachers = DB.teachers.filter(function (x) { return x.id !== id; });
          saveDB(); renderMain(); savedToast('শিক্ষক মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-coupon' && SMCL.on) { SMCK.modal(); }
        else if (act === 'coupon-retry') { SMCK.retry(); }
        else if (act === 'new-coupon') {
          openModal('নতুন ডিসকাউন্ট কুপন তৈরি', ''
            + '<form id="f-cp">'
            + '<div class="f-grid two">'
            + '  <label class="fld"><span>কুপন কোড (বড় হাতের)</span><input name="code" required placeholder="MATH20"></label>'
            + '  <label class="fld"><span>ডিসকাউন্ট ধরন</span><select name="type"><option value="pct">শতাংশ (%)</option><option value="flat">নির্দিষ্ট টাকা (৳)</option></select></label>'
            + '</div>'
            + '<div class="f-grid three">'
            + '  <label class="fld"><span>ছাড়ের পরিমাণ</span><input name="val" type="number" required value="10"></label>'
            + '  <label class="fld"><span>সর্বোচ্চ ব্যবহার</span><input name="max" type="number" value="200"></label>'
            + '  <label class="fld"><span>মেয়াদ</span><input name="exp" placeholder="৩১ ডিসেম্বর ২০২৬"></label>'
            + '</div>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>কুপন চালু করুন</span></button>'
            + '</form>', function (box) {
              $('#f-cp', box).onsubmit = function (ev) {
                ev.preventDefault();
                var f = ev.target;
                var cd = f.code.value.trim().toUpperCase();
                if (!cd) return toast('কুপন কোড লিখুন');
                DB.coupons.unshift({ code: cd, type: f.type.value, val: Number(f.val.value) || 10, min: 500, used: 0, max: Number(f.max.value) || 100, exp: f.exp.value.trim(), active: true });
                saveDB(); closeModal(); renderMain(); savedToast('কুপন ' + cd + ' যোগ হয়েছে');
              };
            });
        }
        else if (act === 'del-coupon' && SMCL.on) { SMCK.del(idx); }
        else if (act === 'del-coupon') {
          DB.coupons.splice(idx, 1); saveDB(); renderMain(); savedToast('কুপন মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-notice' && SMCL.on) { SMCL.noticeModal(); }
        else if (act === 'new-notice') {
          openModal('নতুন ড্যাশবোর্ড নোটিশ পাঠান', ''
            + '<form id="f-nt">'
            + '<label class="fld"><span>নোটিশের বার্তা</span><textarea name="text" required placeholder="বার্তা লিখুন"></textarea></label>'
            + '<label class="fld"><span>প্রাপক ব্যাচ / কোর্স</span><input name="target" placeholder="সকল শিক্ষার্থী"></label>'
            + '<button type="submit" class="rb f"><svg><use href="#i-horn"/></svg><span>নোটিশ পাবলিশ করুন</span></button>'
            + '</form>', function (box) {
              $('#f-nt', box).onsubmit = function (ev) {
                ev.preventDefault();
                var f = ev.target;
                if (!f.text.value.trim()) return toast('নোটিশের বার্তা লিখুন');
                DB.announcements.unshift({ id: 'an-' + Date.now(), text: f.text.value.trim(), target: f.target.value.trim() || 'সকল শিক্ষার্থী', time: 'এইমাত্র', pinned: true });
                saveDB(); closeModal(); renderMain(); savedToast('নোটিশ পাবলিশ হয়েছে');
              };
            });
        }
        else if (act === 'pin-notice' && SMCL.on) { SMCL.togglePin(idx); }
        else if (act === 'edit-notice' && SMCL.on) { SMCL.editNotice(idx); }
        else if (act === 'del-notice' && SMCL.on) { SMCL.delNotice(idx); }
        else if (act === 'del-notice') {
          DB.announcements.splice(idx, 1); saveDB(); renderMain(); savedToast('নোটিশ মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-qa' || act === 'edit-qa') {
          var qItem = act === 'edit-qa' ? DB.chatQA[idx] : { q: '', a: '' };
          openModal(act === 'edit-qa' ? 'চ্যাটবট Q&A এডিট' : 'নতুন চ্যাটবট Q&A', ''
            + '<form id="f-qa">'
            + '<label class="fld"><span>বাটনের প্রশ্ন</span><input name="q" required value="' + esc(qItem.q) + '"></label>'
            + '<label class="fld"><span>স্বয়ংক্রিয় উত্তর</span><textarea name="a" required>' + esc(qItem.a) + '</textarea></label>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button>'
            + '</form>', function (box) {
              $('#f-qa', box).onsubmit = function (ev) {
                ev.preventDefault();
                var f = ev.target;
                var obj = { q: f.q.value.trim(), a: f.a.value.trim() };
                if (!obj.q || !obj.a) return toast('প্রশ্ন ও উত্তর লিখুন');
                if (act === 'edit-qa') DB.chatQA[idx] = obj;
                else DB.chatQA.push(obj);
                saveDB(); closeModal(); renderMain(); savedToast('চ্যাটবট Q&A সেভ হয়েছে');
              };
            });
        }
        else if (act === 'del-qa') {
          DB.chatQA.splice(idx, 1); saveDB(); renderMain(); savedToast('চ্যাটবট প্রশ্ন মুছে ফেলা হয়েছে');
        }
        else if (act === 'save-chat-meta') {
          DB.chatMeta = { welcome: ($('#chat-welcome') ? $('#chat-welcome').value.trim() : ''), fallback: ($('#chat-fallback') ? $('#chat-fallback').value.trim() : '') };
          saveDB(); savedToast('চ্যাটবট ওয়েলকাম ও ফলব্যাক মেসেজ সেভ হয়েছে');
        }
      });

 /* Input & Change Delegation inside Workspace */
      /* ADM-03: debounced search — 250 ms instead of a full module re-render on every keystroke.
         o-srch / s-srch / bo-srch ALSO search on the server (ADM-02), so results are no longer
         limited to whatever the loaded page happens to contain. */
      var _srchT = {};
      function searchGo(key, id, run) {
        clearTimeout(_srchT[key]);
        _srchT[key] = setTimeout(function () {
          run();
          var el = $(id);
          if (el) { try { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } catch (e2) { } }
        }, 250);
      }
      $('#adm-pg').addEventListener('input', function (e) {
        var t = e.target;
        if (t.id === 'c-srch') {
          modFilter.courseQ = t.value;
          searchGo('c', '#c-srch', renderMain);
        }
        else if (t.id === 'b-srch') {
          modFilter.bookQ = t.value;
          searchGo('b', '#b-srch', renderMain);
        }
        else if (t.id === 'p-srch') { SMCGP.q = t.value; searchGo('p', '#p-srch', renderMain); }
        else if (t.id === 'o-srch') {
          modFilter.orderQ = t.value;
          var q3 = t.value;
          searchGo('o', '#o-srch', function () { SMCO.q = q3; SMCO.off = 0; loadOrders().then(function () { renderMain(); }); });
        }
        else if (t.id === 's-srch') {
          modFilter.studentQ = t.value;
          var q4 = t.value;
          searchGo('s', '#s-srch', function () { SMCS.q = q4; SMCS.off = 0; SMCS.load(); });
        }
      });

      $('#adm-pg').addEventListener('change', function (e) {
        var t = e.target;
        if (t.dataset.ostatus) {
          var ord = DB.orders.filter(function (x) { return x.id === t.dataset.ostatus; })[0];
          if (ord) {
            var nv = t.value;
            var applySt = function () {
              setOrderStatus(ord.id, nv); return;
              ord.status = nv;
              syncFulfil(ord);
              saveDB();
              renderMain();
              toast('অর্ডার ' + ord.id + '-এর স্ট্যাটাস আপডেট হয়েছে');
            };
            if (nv === 'failed') {
              smcConfirm('অর্ডার ' + ord.id + ' “ব্যর্থ” করবেন? দেওয়া স্টক/ভর্তি ফিরিয়ে নেওয়া হবে এবং ব্যবহৃত কুপন ফেরত দেওয়া হবে।', applySt, { onNo: renderMain });
              return;
            }
            /* ADM-04: any change touching a paid state (or creating one) gets a confirmation —
               success/shipped → anything removes the enrollment or stock, pending → success adds it. */
            if (ord.status === 'success' || ord.status === 'shipped' || nv === 'success' || nv === 'shipped') {
              var msg2 = (nv === 'success' || nv === 'shipped')
                ? 'অর্ডার ' + ord.id + ' অনুমোদন করবেন?' + (ord.type === 'course' ? ' শিক্ষার্থী কোর্সে ভর্তি হবে।' : ' স্টক কাটা হবে।')
                : 'অর্ডার ' + ord.id + ' পেইড অবস্থা থেকে বের করবেন? ' + (ord.type === 'course' ? 'কোর্স অ্যাক্সেস কেটে যাবে।' : 'স্টক ফেরত যাবে।');
              smcConfirm(msg2, applySt, { onNo: renderMain });
              return;
            }
            applySt();
          }
        }
        else if (t.dataset.cpToggle != null) {
          var cp = DB.coupons[Number(t.dataset.cpToggle)];
          if (cp && SMCL.on) { SMCK.toggle(Number(t.dataset.cpToggle), t.checked); }
          else if (cp) {
            cp.active = t.checked;
            saveDB();
            toast('কুপন ' + cp.code + ' ' + (cp.active ? 'সক্রিয়' : 'নিষ্ক্রিয়') + ' করা হয়েছে');
          }
        }
      });

      $('#adm-pg').addEventListener('submit', function (e) {
        if (e.target.id === 'f-settings') {
          e.preventDefault();
          var f = e.target, s = DB.site, btn = f.querySelector('button[type=submit]');
          var em = f.email.value.trim();
          if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast('সঠিক ইমেইল দিন');
          s.eyebrow = f.eyebrow.value.trim();
          s.heroTitle = f.heroTitle.value.trim();
          s.heroSub = f.heroSub.value.trim();
          s.ctaPrimary = f.ctaPrimary.value.trim();/* PF-A3: hero CTA labels are now editable */
          s.ctaSecondary = f.ctaSecondary.value.trim();
          s.statRating = f.statRating.value.trim();
          s.statEnrolled = f.statEnrolled.value.trim();
          s.statDuration = f.statDuration.value.trim();
          s.phone = f.phone.value.trim();
          var wa = f.whatsapp.value.replace(/[\s+()-]/g, '');
          if (wa && !/^\d{10,15}$/.test(wa)) return toast('WhatsApp নম্বর শুধু ডিজিট হবে (১০–১৫ ডিজিট, দেশের কোডসহ)', 'error');
          if (/^01[3-9]\d{8}$/.test(wa)) wa = '88' + wa;
          s.whatsapp = wa;
          s.email = em;
          s.address = f.address.value.trim();
          s.footerText = f.footerText.value.trim();
          s.copyright = f.copyright.value.trim();
          var si = Number(f.shipInside.value), so = Number(f.shipOutside.value);
 /* PF-A1: ৳0 (free delivery) is a valid value - only fall back to 60/120 when the field is not a number */
          s.shipInside = isFinite(si) && si >= 0 ? Math.round(si) : 60;
          s.shipOutside = isFinite(so) && so >= 0 ? Math.round(so) : 120;
          s.fb = f.fb.value.trim();
          s.yt = f.yt.value.trim();
          s.ig = f.ig.value.trim();/* PF-A4: the rest of the social links are now editable too */
          s.tt = f.tt.value.trim();
          s.appStore = f.appStore.value.trim();
          s.playStore = f.playStore.value.trim();
          s.telegram = f.telegram.value.trim();
          /* A-05: the dead Google OAuth client-ID field is removed — the site never read it (hard-coded
             empty GOOGLE_CLIENT_ID) and the value did not survive a reload. Re-introduce only together
             with full end-to-end wiring (persist server-side + site CSP + GSI script). */
          if (f.imgbbApiKey) {
            s.imgbbApiKey = f.imgbbApiKey.value.trim();
            try { localStorage.setItem('smc_imgbb_key', s.imgbbApiKey); } catch (ex) { }
          }
          saveDB();
          if (!SMCC.ready) { toast('সেভ করতে আগে অ্যাডমিন লগইন করুন', 'error'); return; }
 /* Step 11: public texts and contact go straight to the server, merged into the saved copy so keys without a field here survive */
          var H0 = SMCC.base('home'), C0 = SMCC.base('contact'), st0 = H0.stats || [];
          var home = Object.assign({}, H0, {
            eyebrow: s.eyebrow, heroTitle: s.heroTitle, heroSub: s.heroSub, ctaPrimary: s.ctaPrimary, ctaSecondary: s.ctaSecondary, stats: [
              { v: s.statRating, l: st0[0] ? st0[0].l : 'রেটিং' },
              { v: s.statEnrolled, l: st0[1] ? st0[1].l : 'জন ভর্তি' },
              { v: s.statDuration, l: st0[2] ? st0[2].l : 'পূর্ণ কোর্স' }]
          });
          var contact = Object.assign({}, C0, {
            phone: s.phone, whatsapp: s.whatsapp, email: s.email, address: s.address, facebook: s.fb, youtube: s.yt,
            instagram: s.ig, tiktok: s.tt, appStore: s.appStore, playStore: s.playStore, telegram: s.telegram,
            shipInside: s.shipInside, shipOutside: s.shipOutside,
            footerText: s.footerText, copyright: s.copyright
          });
          if (btn) btn.disabled = true;
 /* payment gateway numbers (gw_settings; the site's #pay page reads them via gw_public_config) */
          var gwSave = null;
          if (f.g_bkash && f.g_bKash) {
            var grow = {
              id: true,
              numbers: { bkash: f.g_bkash.value.trim(), nagad: f.g_nagad.value.trim(), rocket: f.g_rocket.value.trim() },
              enabled: { bKash: f.g_bKash.checked, Nagad: f.g_Nagad.checked, Rocket: f.g_Rocket.checked },
              lang: f.g_lang.value === 'en' ? 'en' : 'bn',
              shop: f.g_shop.value.trim() || 'Shafik Math Care',
              origins: f.g_origins.value.split(',').map(function (x) { return x.trim().replace(/[\/\s]+$/, '').toLowerCase(); }).filter(Boolean), /* v21: "https://Site.com/" is saved as "https://site.com" */
              demo: false, updated_at: new Date().toISOString()
            };
            var badnum = ['bkash', 'nagad', 'rocket'].some(function (k) {
              var v = grow.numbers[k].replace(/[\s-]/g, '');
              return v && !/^01[3-9]\d{8}$/.test(v);
            });
            if (badnum) { if (btn) btn.disabled = false; return toast('মোবাইল নম্বরগুলো 01XXXXXXXXX ফরম্যাটে ১১ ডিজিটে দিন', 'error'); }
 /* server-side CHECKs exist (step25) */
            if ((grow.origins || []).some(function (u) { return !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u); })) {
              if (btn) btn.disabled = false; return toast('রিটার্ন অরিজিনগুলো https://yourdomain.com ফরম্যাটে দিন (কমা দিয়ে আলাদা)', 'error');
            }
            gwSave = SMCGW.save(grow).then(function () { SMCGW.data = grow; SMCGW.err = ''; });
          }
          Promise.all([saveSetting('home', home), saveSetting('contact', contact)].concat(gwSave ? [gwSave] : [])).then(function () {
            SMCC.setBase('home', home); SMCC.setBase('contact', contact);
            toast('ওয়েবসাইট সেটিংস সার্ভারে সেভ হয়েছে');
          }).catch(function (err) {
            toast(errMsg(err), 'error');
          }).then(function () { if (btn) btn.disabled = false; });
        }
      });

 /* Payment gateway list actions (verify / reject a submitted TrxID) */
      document.addEventListener('click', function (e) {
        var b = e.target.closest('[data-gwact]');
        if (b) {
 /* no one-click money actions - verify grants the enrollment, reject frees the link */
          var vfy = b.dataset.gwact === 'verify';
          smcConfirm(vfy
            ? 'পেমেন্ট ভেরিফাই করবেন? এতে শুধু পেমেন্ট সম্পন্ন হিসেবে চিহ্নিত হবে — অর্ডার কনফার্ম করতে অর্ডার পেজে যেতে হবে।'
            : 'পেমেন্ট রিজেক্ট করবেন? অর্ডার অপরিশোধিত অবস্থায় থাকবে।',
            function () { SMCGP.set(vfy ? 'verified' : 'rejected', b.dataset.gwid, b); },
            { yes: vfy ? 'হ্যাঁ, যাচাই করুন' : 'হ্যাঁ, বাতিল করুন' });
          return;
        }
        if (e.target.closest('[data-gwreload]')) { SMCGP.load(); }
      });

 /* list pagers + gateway status filter */
      document.addEventListener('click', function (e) {
        var b;
        if ((b = e.target.closest('[data-gwst]'))) { SMCGP.st = b.dataset.gwst || ''; SMCGP.load(); return; }
        if ((b = e.target.closest('[data-act="orders-prev"]'))) { SMCO.off = Math.max(0, (SMCO.off || 0) - 500); loadOrders().then(function () { renderMain(); }); return; }
        if ((b = e.target.closest('[data-act="orders-next"]'))) { if (SMCO.hasMore) { SMCO.off = (SMCO.off || 0) + 500; loadOrders().then(function () { renderMain(); }); } return; }
        if ((b = e.target.closest('[data-bo="prev"]'))) { SMCB.off = Math.max(0, (SMCB.off || 0) - 500); SMCB.load().then(function () { renderMain(); }); return; }
        if ((b = e.target.closest('[data-bo="next"]'))) { if (SMCB.hasMore) { SMCB.off = (SMCB.off || 0) + 500; SMCB.load().then(function () { renderMain(); }); } return; }
        if ((b = e.target.closest('[data-act="st-prev"]'))) { SMCS.off = Math.max(0, (SMCS.off || 0) - 200); SMCS.load(); return; }
        if ((b = e.target.closest('[data-act="st-next"]'))) { if (SMCS.hasMore) { SMCS.off = (SMCS.off || 0) + 200; SMCS.load(); } return; }
      });

 /* Top Bar Global Controls */
 /* Mobile Search */

      var mobSrchBtn = $('#btn-mob-search');
      if (mobSrchBtn) mobSrchBtn.addEventListener('click', function () { openGlobalSearchModal(''); });

      var mobMoreBtn = $('#btn-mob-more');
      if (mobMoreBtn) mobMoreBtn.addEventListener('click', function () { toggleDrawer(true); });


      $('#btn-quick-add').addEventListener('click', function () {
        openModal('দ্রুত নতুন আইটেম যোগ করুন', ''
          + '<div class="q-grid">'
          + '  <button type="button" class="q-card" id="qa-c"><i><svg><use href="#i-cap"/></svg></i><div>নতুন কোর্স<small>কোর্স ও বান্ডেল তৈরি</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-b"><i><svg><use href="#i-book"/></svg></i><div>নতুন বই<small>বই ও স্টক যোগ</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-s"><i><svg><use href="#i-users"/></svg></i><div>নতুন শিক্ষার্থী<small>প্রোফাইল তৈরি</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-n"><i><svg><use href="#i-horn"/></svg></i><div>নোটিশ পাঠান<small>পুশ অ্যানাউন্সমেন্ট</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-img"><i><svg><use href="#i-image"/></svg></i><div>ছবি আপলোড<small>ছবি রাখুন ও লিংক নিন</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-set"><i><svg><use href="#i-cog"/></svg></i><div>সেটিংস<small>প্রিভিউ, কোড ও API</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-k"><i><svg><use href="#i-horn"/></svg></i><div>নতুন কুপন<small>ডিসকাউন্ট কোড</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-t"><i><svg><use href="#i-board"/></svg></i><div>নতুন শিক্ষক<small>মেন্টর প্রোফাইল</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-r"><i><svg><use href="#i-cal"/></svg></i><div>ক্লাস রুটিন<small>সাপ্তাহিক শিডিউল</small></div></button>'
          + '  <button type="button" class="q-card" id="qa-p"><i><svg><use href="#i-check"/></svg></i><div>পেমেন্ট যাচাই<small>TrxID মিলিয়ে দেখুন</small></div></button>'
          + '</div>', function (box) {
            $('#qa-k', box).onclick = function () { qaGo('marketing', 'new-coupon'); };
            $('#qa-t', box).onclick = function () { qaGo('teachers', 'new-teacher'); };
            $('#qa-r', box).onclick = function () { qaGo('routine'); };
            $('#qa-p', box).onclick = function () { qaGo('payments'); };
            $('#qa-img', box).onclick = function () { closeModal(); goModule('media'); };
            $('#qa-set', box).onclick = function () { closeModal(); goModule('settings'); };
            $('#qa-c', box).onclick = function () { openCourseEditor(null); };
            $('#qa-b', box).onclick = function () { openBookEditor(null); };
            $('#qa-s', box).onclick = function () { openStudentEditor(null); };
            $('#qa-n', box).onclick = function () { closeModal(); goModule('marketing'); };
          });
      });

 /* Notifications: frosted popover anchored to the bell (fade + scale, page blurs behind) */
      var npEl, npOv, npLast, npTab = 'all';
      var NP_ICO = { order: 'i-bag', stock: 'i-book', ann: 'i-horn' };
      var NP_GO = { order: 'orders', stock: 'books', ann: 'marketing' };
      function seenMap() { try { return JSON.parse(localStorage.getItem('smc_notif_seen')) || {}; } catch (e) { return {}; } }
      function collectNotifs() {
        var seen = seenMap(), out = [];
        DB.orders.filter(function (o) { return o.status === 'pending'; }).forEach(function (o) {
          out.push({ id: 'o:' + o.id, kind: 'order', oid: o.id, title: o.student, sub: o.item, meta: '৳' + bn(o.amount) + ' · ' + o.method, time: o.date, tag: 'যাচাই বাকি' });
        });
        DB.books.filter(function (x) { return x.st === 'pub' && Number(x.stock || 0) <= 5; }).forEach(function (x) {
          var n = Number(x.stock || 0);
          out.push({ id: 's:' + x.id + ':' + n, kind: 'stock', title: x.t, sub: n === 0 ? 'স্টক শেষ হয়ে গেছে' : 'মাত্র ' + bn(n) + ' কপি বাকি', meta: 'বইয়ের স্টক', time: '', tag: n === 0 ? 'জরুরি' : 'স্টক কম' });
        });
        (DB.announcements || []).slice(0, 5).forEach(function (a, i) {
          out.push({ id: 'a:' + i, kind: 'ann', title: a.text, sub: a.target, meta: '', time: a.time, tag: '' });
        });
        out.forEach(function (n) { n.unread = n.kind !== 'ann' && !seen[n.id]; });
        return out;
      }
      function markSeen(ids) {
        var m = seenMap(), live = {};
        collectNotifs().forEach(function (n) { live[n.id] = 1; });
        Object.keys(m).forEach(function (k) { if (!live[k]) delete m[k]; });
        ids.forEach(function (i) { m[i] = 1; });
        try { localStorage.setItem('smc_notif_seen', JSON.stringify(m)); } catch (e) { }
        updateNotifDot();
      }
      function updateNotifDot() {
        var d = $('#notif-dot');
        if (d) d.hidden = !collectNotifs().some(function (n) { return n.unread; });
      }
      function paintNotifs() {
        var all = collectNotifs(), unread = all.filter(function (n) { return n.unread; }).length;
        var list = npTab === 'all' ? all : all.filter(function (n) { return n.kind === npTab; });
        var tabs = [['all', 'সব' + (unread ? ' · ' + bn(unread) + ' নতুন' : '')], ['order', 'অর্ডার'], ['stock', 'স্টক'], ['ann', 'ঘোষণা']];
        npEl.querySelector('.np-tabs').innerHTML = tabs.map(function (t) {
          return '<button type="button" class="np-tab' + (npTab === t[0] ? ' on' : '') + '" data-np-tab="' + t[0] + '">' + t[1] + '</button>';
        }).join('');
        npEl.querySelector('.np-all').disabled = !unread;
        npEl.querySelector('.np-body').innerHTML = list.length ? list.map(function (n) {
          return '<div class="np-it' + (n.unread ? ' unread' : '') + '" data-np-go="' + n.kind + '" data-np-id="' + esc(n.id) + '" tabindex="0">'
            + '<i class="np-ic k-' + n.kind + '"><svg><use href="#' + NP_ICO[n.kind] + '"/></svg></i>'
            + '<div class="np-mx"><div class="np-t"><b>' + esc(n.title) + '</b>' + (n.tag ? '<span class="np-tag k-' + n.kind + '">' + n.tag + '</span>' : '') + '</div>'
            + '<p>' + esc(n.sub) + '</p>'
            + '<small>' + esc([n.meta, n.time].filter(Boolean).join(' · ')) + '</small>'
            + (n.kind === 'order' ? '<div class="np-ac"><button type="button" class="abtn sm ok" data-np-ok="' + esc(n.oid) + '"><svg><use href="#i-check"/></svg><span>অনুমোদন</span></button>'
              + '<button type="button" class="abtn sm del" data-np-no="' + esc(n.oid) + '"><svg><use href="#i-x"/></svg><span>বাতিল</span></button></div>' : '')
            + '</div>' + (n.unread ? '<u class="np-dot"></u>' : '') + '</div>';
        }).join('') : '<div class="np-empty"><svg><use href="#i-check-circle"/></svg><b>' + (npTab === 'all' ? 'সব কাজ শেষ' : 'এখানে কিছু নেই') + '</b><small>নতুন কিছু এলে এখানে দেখা যাবে।</small></div>';
      }
      function placeNotifs() {
        var r = $('#btn-notifs').getBoundingClientRect(), vw = window.innerWidth, top = Math.round(r.bottom + 10);
        npEl.style.top = top + 'px';
        npEl.style.maxHeight = 'calc(100dvh - ' + (top + 14) + 'px)';
        if (vw < 640) { npEl.style.left = '12px'; npEl.style.right = '12px'; npEl.style.width = 'auto'; }
        else { npEl.style.left = 'auto'; npEl.style.width = '400px'; npEl.style.right = Math.max(12, Math.round(vw - r.right - 6)) + 'px'; }
        npEl.style.transformOrigin = Math.max(0, Math.round(r.left + r.width / 2 - npEl.offsetLeft)) + 'px -10px';
      }
      function openNotifs() {
        if (!npEl) {
          npOv = document.createElement('div'); npOv.className = 'np-ov';
          npEl = document.createElement('section'); npEl.className = 'np';
          npEl.setAttribute('role', 'dialog'); npEl.setAttribute('aria-label', 'নোটিফিকেশন');
          npEl.innerHTML = '<div class="np-hd"><h3>নোটিফিকেশন</h3><button type="button" class="np-all">সব পড়া হয়েছে</button></div>'
            + '<div class="np-tabs"></div><div class="np-body"></div>'
            + '<div class="np-ft"><span>এখানেই অর্ডার যাচাই করা যায়</span><button type="button" class="np-link" data-nav="orders">সব অর্ডার দেখুন</button></div>';
          document.body.appendChild(npOv); document.body.appendChild(npEl);
          npOv.addEventListener('click', closeNotifs);
          window.addEventListener('resize', function () { if (npEl.classList.contains('o')) placeNotifs(); });
          npEl.addEventListener('click', function (e) {
            var t;
            if (e.target.closest('[data-nav]')) { closeNotifs(); return; }
            if ((t = e.target.closest('[data-np-tab]'))) { npTab = t.dataset.npTab; paintNotifs(); return; }
            if (e.target.closest('.np-all')) {
              markSeen(collectNotifs().map(function (n) { return n.id; })); paintNotifs(); toast('সব নোটিফিকেশন পড়া হয়েছে', 'info'); return;
            }
            var ok = e.target.closest('[data-np-ok]'), no = e.target.closest('[data-np-no]');
            if (ok || no) {
              var id = ok ? ok.dataset.npOk : no.dataset.npNo;
              var ord = DB.orders.filter(function (x) { return x.id === id; })[0];
              if (!ord) return;
              var applyOrd = function () {
                if (ok) approveOrder(id); else setOrderStatus(id, 'failed'); return;
                ord.status = ok ? 'success' : 'failed';
                syncFulfil(ord); saveDB(); renderMain(); paintNotifs();
                toast(ok ? 'অর্ডার ' + id + ' অনুমোদিত হয়েছে' : 'অর্ডার ' + id + ' বাতিল করা হয়েছে', ok ? 'success' : 'info');
              };
              if (no) { smcConfirm('অর্ডার ' + id + ' “ব্যর্থ” হিসেবে বাতিল করবেন?', applyOrd, { yes: 'হ্যাঁ, বাতিল করুন' }); return; }
              applyOrd();
              return;
            }
            var it = e.target.closest('[data-np-go]');
            if (it) { markSeen([it.dataset.npId]); closeNotifs(); goModule(NP_GO[it.dataset.npGo]); }
          });
          npEl.addEventListener('keydown', function (e) {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-np-go]')) { e.preventDefault(); e.target.click(); }
          });
        }
        npLast = document.activeElement; npTab = 'all';
        paintNotifs(); placeNotifs();
        requestAnimationFrame(function () { npEl.classList.add('o'); npOv.classList.add('o'); });
        $('#btn-notifs').setAttribute('aria-expanded', 'true');
      }
      function closeNotifs() {
        if (!npEl || !npEl.classList.contains('o')) return;
        npEl.classList.remove('o'); npOv.classList.remove('o');
        $('#btn-notifs').setAttribute('aria-expanded', 'false');
        if (npLast && npLast.focus) npLast.focus();
      }
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNotifs(); });
      $('#btn-notifs').addEventListener('click', function () { (npEl && npEl.classList.contains('o')) ? closeNotifs() : openNotifs(); });
      updateNotifDot();

 /* Header search box opens the command palette */
      $('#g-srch').addEventListener('focus', function () { var v = this.value; this.value = ''; openGlobalSearchModal(v); });

      /* Admin Lock Screen: SERVER login only. Two ways in (Google OAuth, or e-mail + password); either way the
         panel unlocks only after admin_whoami says profiles.role='admin'. This page never creates, stores or
         verifies accounts itself. The public site stays Google-only. */
      (function () {
        var IDLE = 10 * 60 * 1000, idleT, hiddenAt = 0, busy = false, epMode = 'in';
        var ov = $('#lock-ov'), card = ov.querySelector('.lock-card'), note = $('#lock-note'), msg = $('#lock-msg');
        var gbtn = $('#lock-google'), gTx = $('#lock-google-t'), hint = $('#lock-hint'), orEl = $('#lock-or'), swRow = $('#lock-switch');
        var epForm = $('#lock-ep'), emEl = $('#lk-em'), pwEl = $('#lk-pw'), goBtn = $('#lock-ep-go'), goTx = $('#lock-ep-go-t');
        var eye = $('#lk-eye'), caps = $('#lk-caps'), forgot = $('#lk-forgot'), swb = $('#lk-mode');
        var GO_LABEL = { 'in': 'প্রবেশ করুন', up: 'সাইন আপ করুন' };
        try { localStorage.removeItem('smc_admin_acct'); localStorage.removeItem('smc_admin_fail'); } catch (e) { } /* state of the removed local password login */

        var roleEl = document.querySelector('.sb-prof small'), roleTx = roleEl ? roleEl.textContent : '';
        function setRole() { try { sessionStorage.setItem('smc_admin_mode', 'server'); } catch (x) { } if (roleEl) roleEl.textContent = roleTx; document.body.classList.remove('demo'); }
        function paintAdmin(w) {
          /* record the SERVER-VERIFIED identity. The sidebar name chip stays owned by the existing
             CMS admin-profile feature (Settings) — we do not overwrite it here. */
          try { sessionStorage.setItem('smc_admin_email', String(w && w.email || '')); sessionStorage.setItem('smc_admin_name', String(w && w.name || '')); } catch (x) { }
        }

 /* the note under the heading: tone = error | info | ok | busy; no text hides it */
        function say(text, tone) {
          if (!text) { note.hidden = true; msg.textContent = ''; note.removeAttribute('data-tone'); return; }
          msg.textContent = text; note.setAttribute('data-tone', tone || 'info'); note.hidden = false;
        }
        function mark(el, bad) { if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); }
 /* one place decides what is clickable and which button shows the spinner (who: 'ep' | 'g' | 'check') */
        function setBusy(on, who) {
          busy = !!on;
          card.setAttribute('aria-busy', busy ? 'true' : 'false');
          goBtn.disabled = busy; gbtn.disabled = busy;
          goBtn.classList.toggle('is-load', busy && who === 'ep');
          gbtn.classList.toggle('is-load', busy && who === 'g');
          goTx.textContent = (busy && who === 'ep') ? (epMode === 'up' ? 'অ্যাকাউন্ট তৈরি হচ্ছে…' : 'প্রবেশ করা হচ্ছে…') : GO_LABEL[epMode];
          gTx.textContent = (busy && who === 'g') ? 'Google-এ নেওয়া হচ্ছে…' : 'Google দিয়ে প্রবেশ করুন';
        }
        function showPw(on) {
          pwEl.type = on ? 'text' : 'password';
          eye.setAttribute('aria-pressed', on ? 'true' : 'false');
          eye.setAttribute('aria-label', on ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখান');
        }
 /* never leave a typed password in the page after a lock or an unlock */
        function wipe() { pwEl.value = ''; showPw(false); caps.hidden = true; mark(emEl, false); mark(pwEl, false); }
 /* while the lock screen is up, the panel behind it must not be reachable with Tab or a screen reader */
        function shield(on) {
          [document.getElementById('adm-sb'), document.querySelector('.adm-main'), document.getElementById('mob-bar'), document.getElementById('fab-add'), document.querySelector('.to-top')].forEach(function (n) {
            if (!n) return; if (on) n.setAttribute('inert', ''); else n.removeAttribute('inert');
          });
        }
 /* the overlay's own `hidden` attribute is the single source of truth, whoever shows or hides it */
        if (window.MutationObserver) new MutationObserver(function () { shield(!ov.hidden); }).observe(ov, { attributes: true, attributeFilter: ['hidden'] });
        function focusFirst() {
          if (ov.hidden || busy) return;
 /* phones: do not pop the keyboard open by itself; move focus to the card so screen readers land inside it */
          var fine = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
          var t = fine ? ((!epForm.hidden && (emEl.value ? pwEl : emEl)) || (!gbtn.hidden && gbtn)) : card;
          if (t) t.focus({ preventScroll: true });
        }

        function resetIdle() { clearTimeout(idleT); if (ov.hidden) idleT = setTimeout(function () { lockNow(true, 'idle'); }, IDLE); }
        function unlock() { try { sessionStorage.setItem('smc_admin_login', String(Date.now())); } catch (x) { } wipe(); shield(false); ov.hidden = true; document.body.classList.remove('lock'); resetIdle(); }
        function lockNow(forget, why) {
          try { ['smc_admin_token', 'smc_admin_email', 'smc_admin_name', 'smc_admin_mode', 'smc_admin_login'].forEach(function (k) { sessionStorage.removeItem(k); }); } catch (e) { }
          try { DB.admin = {}; syncAdminChip(); } catch (e) { }
          /* forget=true  -> the stored session is destroyed (idle lock, lock button, non-admin session)
             forget=false -> startup: keep the stored session so restore() can unlock without a new sign-in */
          if (forget) SMCL.logout(); else SMCL.drop();
          closeModal(); closeNotifs(); closeSearch(); toggleDrawer(false);
          setMode(); setBusy(false); wipe(); shield(true); ov.hidden = false;
          if (why === 'idle' && SMCL.on) say('কিছুক্ষণ কাজ না করায় সেশন লক হয়েছে। আবার প্রবেশ করুন।', 'info');
          document.body.classList.add('lock'); setTimeout(focusFirst, 60);
        }
        function setMode() {
          var on = !!SMCL.on; /* e-mail + password needs the server too */
          [gbtn, hint, epForm, orEl, swRow].forEach(function (n) { if (n) n.hidden = !on; });
          if (on) say(''); else say('সার্ভারের সাথে সংযোগ নেই — পেজ রিফ্রেশ করুন।', 'error');
        }

 /* e-mail + password form */
        function epSet(m) {
          epMode = m === 'up' ? 'up' : 'in';
          goTx.textContent = GO_LABEL[epMode];
          swb.textContent = epMode === 'up' ? 'আগেই অ্যাকাউন্ট আছে? সাইন ইন করুন' : 'প্রথমবার? সাইন আপ করুন';
          forgot.hidden = epMode === 'up';
          pwEl.setAttribute('autocomplete', epMode === 'up' ? 'new-password' : 'current-password'); pwEl.value = '';
          mark(emEl, false); mark(pwEl, false);
          say(epMode === 'up' ? 'প্রথমবার: আপনার ইমেইলটি আগে SQL এডিটরে public.admin_login_emails তালিকায় যোগ করতে হবে (README দেখুন)।' : '', 'info');
        }
        eye.addEventListener('click', function () { showPw(pwEl.type === 'password'); pwEl.focus(); });
        function capsCheck(e) { caps.hidden = !(e.getModifierState && e.getModifierState('CapsLock')); }
        pwEl.addEventListener('keydown', capsCheck); pwEl.addEventListener('keyup', capsCheck);
        pwEl.addEventListener('blur', function () { caps.hidden = true; });
        emEl.addEventListener('input', function () { mark(emEl, false); });
        pwEl.addEventListener('input', function () { mark(pwEl, false); });

        epForm.addEventListener('submit', function (e) {
          e.preventDefault();
          if (busy) return;
          if (!SMCL.on) { say('সার্ভারের সাথে সংযোগ নেই — পেজ রিফ্রেশ করুন।', 'error'); return; }
          var em = emEl.value.trim(), pw = pwEl.value;
          mark(emEl, !em); mark(pwEl, !pw);
          if (!em) { say('আপনার ইমেইল লিখুন।', 'error'); emEl.focus(); return; }
          if (!/^\S+@\S+\.\S+$/.test(em)) { mark(emEl, true); say('ইমেইলের ঠিকানাটি সঠিক নয় — আবার দেখে লিখুন।', 'error'); emEl.focus(); return; }
          if (!pw) { say('পাসওয়ার্ড লিখুন।', 'error'); pwEl.focus(); return; }
          say(''); setBusy(true, 'ep');
          var job = epMode === 'up' ? SMCL.signup(em, pw) : SMCL.password(em, pw);
          job.then(function (w) {
            setBusy(false);
            if (w && w.confirmNeeded) { epSet('in'); say('কনফার্মেশন ইমেইল পাঠানো হয়েছে — আগে ইনবক্স থেকে কনফার্ম করুন, তারপর সাইন ইন করুন।', 'ok'); return; }
            if (w && w.ok) { welcome(w); return; }
            if (w && w.notAdmin) { SMCL.logout(); say('এই অ্যাকাউন্টে অ্যাডমিন অনুমতি নেই — SQL এডিটরে profiles.role = \'admin\' করুন (step30/34 ডক দেখুন)।', 'error'); return; }
          }).catch(function (err) {
            setBusy(false);
            var m = String((err && (err.message || err.error_description || err.error)) || '');
            if (/42501|admin_login_emails|sign.?up is only/i.test(m)) m = 'এই ইমেইলে সাইন আপ বন্ধ — আগে SQL এডিটরে admin_login_emails তালিকায় যোগ করুন (README দেখুন)';
            else if (/email logins are disabled|provider.*disabled/i.test(m)) m = 'Supabase-এ Email প্রোভাইডার বন্ধ — Authentication → Providers → Email ON করুন (step34 README দেখুন)';
            else if (/invalid login credentials/i.test(m)) { m = 'ইমেইল বা পাসওয়ার্ড ভুল'; mark(pwEl, true); pwEl.focus(); pwEl.select(); }
            else if (/email not confirmed/i.test(m)) m = 'আগে ইমেইল ইনবক্স থেকে অ্যাকাউন্ট কনফার্ম করুন';
            else if (/rate|too many/i.test(m)) m = 'অনেকবার চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন';
            say(m || 'লগইন ব্যর্থ হয়েছে — আবার চেষ্টা করুন।', 'error');
          });
        });
        forgot.addEventListener('click', function () {
          var em = emEl.value.trim();
          if (!em) { mark(emEl, true); say('আগে ইমেইলটি লিখুন, তারপর এই বাটন চাপুন', 'info'); emEl.focus(); return; }
          forgot.disabled = true;
          SMCL.recover(em).then(function () { forgot.disabled = false; say('পাসওয়ার্ড রিসেট লিংক ইমেইলে পাঠানো হয়েছে — ইনবক্স দেখুন।', 'ok'); })
            .catch(function () { forgot.disabled = false; say('রিসেট লিংক পাঠানো যায়নি — ইমেইলটি একবার দেখে আবার চেষ্টা করুন।', 'error'); });
        });
        swb.addEventListener('click', function () { epSet(epMode === 'up' ? 'in' : 'up'); });

        gbtn.addEventListener('click', function () {
          if (busy) return;
          if (!SMCL.on) { say('সার্ভারের সাথে সংযোগ নেই — পেজ রিফ্রেশ করুন।', 'error'); return; }
          setBusy(true, 'g');
          SMCL.google(); /* full-page redirect to Google; the session comes back in the URL fragment */
        });
        window.addEventListener('pageshow', function (e) { if (e.persisted) setBusy(false); }); /* back from Google via the browser's back button */
        $('#btn-lock').addEventListener('click', function () { lockNow(true); });
        ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, resetIdle, { passive: true }); });
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) { hiddenAt = Date.now(); }
          else if (ov.hidden && hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) { lockNow(true, 'idle'); }
        });
        lockNow(false);
        /* after every reload the SERVER decides again. An OAuth redirect (tokens in #fragment) or a
           stored session is accepted only when admin_whoami says profiles.role='admin'. */
        function welcome(w) {
          setRole(); paintAdmin(w); unlock(); SMCL.start();
          toast('স্বাগতম' + (w.name ? ', ' + w.name : '') + ' — অ্যাডমিন অনুমতি যাচাই হয়েছে');
        }
        if (SMCL.on) {
          setBusy(true, 'check'); say('সেশন যাচাই করা হচ্ছে…', 'busy');
          SMCL.restore().then(function (w) {
            setBusy(false);
            if (w && w.ok) { say(''); return welcome(w); }
            say('');
            if (w && w.notAdmin) {
              say('এই অ্যাকাউন্টে অ্যাডমিন অনুমতি নেই — অনুমতিপ্রাপ্ত অ্যাকাউন্ট দিয়ে সাইন ইন করুন।', 'error');
              toast('এই অ্যাকাউন্টে অ্যাডমিন অনুমতি নেই');
            } else if (w && w.err) {
              say('Google দিয়ে সাইন ইন করা যায়নি — আবার চেষ্টা করুন।', 'error');
              toast('Google দিয়ে সাইন ইন করা যায়নি, আবার চেষ্টা করুন');
            } else { focusFirst(); }
          }).catch(function (e) {
            setBusy(false);
            if (e && e.status === 429) { say('অনেক অনুরোধ হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।', 'error'); return; }
            say('সার্ভারে সংযোগ করা যায়নি — ইন্টারনেট দেখে পাতা রিলোড করুন।', 'error');
          });
        }
      })();

 /* Initialize App */

 /* Phase B: daily-work helpers (today's tasks · search extras · quick-add · sortable tables · bulk orders) */
      var ordSel = {};
      (function () {
        var st = document.createElement('style'); st.id = 'smc-phase-b-css';
        st.textContent = '.tk-list{display:grid;gap:8px;padding-top:4px}'
          + '.tk-it{display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:10px 14px;border:1px solid var(--ln);border-radius:14px;background:var(--s2);font:inherit;color:var(--tx);text-align:left;cursor:pointer}'
          + '.tk-it:hover{border-color:var(--ac)}.tk-it i{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:rgba(223,34,50,.1);color:var(--ac);flex:none}'
          + '.tk-it i svg{width:18px;height:18px}.tk-it span{flex:1;font-weight:600}'
          + '.tk-it em{font-style:normal;font-weight:800;min-width:28px;text-align:center;padding:2px 9px;border-radius:99px;background:var(--ac);color:#fff}'
          + '.bk-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 14px;margin:0 0 12px;border:1px solid var(--ln);border-radius:14px;background:var(--s2)}'
          + '.bk-bar label{display:inline-flex;align-items:center;gap:8px;font-weight:600}.bk-cnt{flex:1;color:var(--mu);font-size:13.5px}'
          + '.bk-bar input[type=checkbox],.bk-sel input{width:20px;height:20px;accent-color:var(--ac)}.bk-sel{display:inline-flex;vertical-align:middle;margin-right:8px}'
          + 'th.srt{cursor:pointer;user-select:none}th.srt::after{content:" ↕";opacity:.35}th.srt[data-dir=asc]::after{content:" ▲";opacity:1}th.srt[data-dir=desc]::after{content:" ▼";opacity:1}'
          + '.tbl-cnt{color:var(--mu);font-size:12.5px;padding:6px 4px}';
        document.head.appendChild(st);
      })();

 /* shared card pieces for Payments / Orders */
      function pn2(n) { n = Number(n) || 0; return (n < 10 ? '0' : '') + n; }
      function telDigits(v) { return String(v || '').replace(/[^\d+]/g, ''); }
      function copyBtn(txt, label) { return txt ? '<button type="button" class="cp-b" data-copy="' + esc(txt) + '" aria-label="কপি করুন">' + (label || 'কপি') + '</button>' : ''; }
      function telLink(v) { return v ? '<a class="pc-tel" href="tel:' + esc(telDigits(v)) + '">' + esc(v) + '</a>' + copyBtn(v) : ''; }
      function whenTxt(iso) { return iso ? new Date(iso).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'; }
      function agoTxt(iso) {
        var m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
        if (!(m >= 0)) return '';
        if (m < 1) return 'এইমাত্র';
        if (m < 60) return bn(m) + ' মিনিট আগে';
        var h = Math.floor(m / 60);
        return h < 24 ? bn(h) + ' ঘণ্টা আগে' : bn(Math.floor(h / 24)) + ' দিন আগে';
      }
      function ordBadge(st) {
        var cls = st === 'success' ? '' : st === 'failed' ? 'fail' : st === 'shipped' ? 'info' : 'pend';
        return '<span class="st-bd ' + cls + '">অর্ডার: ' + esc(ST_LBL[st] || st) + '</span>';
      }
      function whyChip(kind) { return '<span class="pc-k ' + (kind === 'book' ? 'bk' : 'cr') + '">' + (kind === 'book' ? 'বই' : 'কোর্স') + '</span>'; }
      function payCardHtml(p, no) {
        var P = SMCGP, it = p.gw_intents || {}, kind = p.kind || it.kind || 'course', oid = p.order_id || it.order_id || '', od = P.order(p) || {};
        var stBadge = p.status === 'verified' ? '<span class="st-bd">✓ যাচাই হয়েছে</span>' : p.status === 'rejected' ? '<span class="st-bd fail">বাতিল</span>' : '<span class="st-bd pend">যাচাই বাকি</span>';
        return '<article class="pc pc-' + esc(p.status) + '">'
          + '<div class="pc-top"><span class="pc-no">#' + pn2(no) + '</span>' + stBadge
          + '<span class="pc-when">' + esc(whenTxt(p.created_at)) + (p.status === 'pending' && p.created_at ? '<br>' + esc(agoTxt(p.created_at)) : '') + '</span></div>'
          + '<div class="pc-who"><b>' + esc(od.student || 'নাম পাওয়া যায়নি') + '</b>' + telLink(od.phone) + '</div>'
          + '<div class="pc-trx"><small>Transaction ID</small>'
          + '<div class="row"><code>' + esc(p.trx) + '</code>' + copyBtn(p.trx) + '</div>'
          + '<div class="meta">' + esc(p.method || '—') + ' · <b>৳' + bn(p.amount) + '</b></div></div>'
          + '<div class="pc-why">' + whyChip(kind) + '<b>' + esc(od.item || '—') + '</b></div>'
          + '<div class="pc-ord">অর্ডার ' + esc(oid || '—') + (od.label ? ' · ' + esc(od.label) : '') + (od.place ? ' · ' + esc(od.place) : '') + '</div>'
          + (p.verified_at ? '<div class="pc-ord">যাচাই: ' + esc(p.verifier || 'অ্যাডমিন') + ' · ' + esc(whenTxt(p.verified_at)) + '</div>' : '')
          + '<div class="pc-act">'
          + (p.status !== 'verified' ? '<button type="button" class="rb" data-gwact="verify" data-gwid="' + esc(p.id) + '" data-gwkind="' + esc(kind) + '"><svg><use href="#i-check"/></svg><span>যাচাই করুন</span></button>' : '')
          + (p.status !== 'rejected' ? '<button type="button" class="abtn del" data-gwact="reject" data-gwid="' + esc(p.id) + '">বাতিল</button>' : '')
          + (oid ? '<button type="button" class="abtn" data-act="goto-order" data-id="' + esc(oid) + '">অর্ডার দেখুন →</button>' : '')
          + '</div></article>';
      }
      document.addEventListener('click', function (e) {
        var c = e.target.closest('[data-copy]');
        if (!c) return;
        e.preventDefault(); e.stopPropagation();
        var t = c.getAttribute('data-copy');
        function ok() { toast('কপি হয়েছে: ' + t); }
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(ok, function () { toast('কপি করা যায়নি', 'error'); }); return; }
        try { var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok(); }
        catch (x) { toast('কপি করা যায়নি', 'error'); }
      }, true);

 /* Simple UX - live preview: shows the card the way students will see it, updating as you type */
      function lvPreviewHtml() {
        return '<div class="lv-pv" id="lv-pv" aria-live="polite"><div class="lv-im"></div><div class="lv-tx"><small>ছাত্ররা এভাবে দেখবে</small><b class="lv-t"></b><span class="lv-pr"></span></div></div>';
      }
      function lvBind(box, read) {
        var pv = $('#lv-pv', box), f = box.querySelector('form');
        if (!pv || !f) return function () { };
        var im = pv.querySelector('.lv-im'), t = pv.querySelector('.lv-t'), pr = pv.querySelector('.lv-pr');
        function upd() {
          var d = read(f), u = String(d.img || '').trim();
          var ok = /^(https?:)?\/\//i.test(u) || u.indexOf('data:image/') === 0;
          im.style.backgroundImage = ok ? 'url("' + u.replace(/["\\\r\n]/g, '') + '")' : 'none';
          im.classList.toggle('on', ok);
          t.textContent = String(d.title || '').trim() || 'নাম লিখুন…';
          var pn = Number(d.price) || 0, o = Number(d.old) || 0;
          pr.innerHTML = (pn ? '<b>৳' + bn(pn) + '</b>' : '<i>মূল্য লিখুন</i>') + (pn && o > pn ? ' <s>৳' + bn(o) + '</s>' : '');
        }
        f.addEventListener('input', upd); f.addEventListener('change', upd); upd();
        return upd;
      }
 /* phones hide table headers, so give every sortable table a "সাজান" picker */
      function addMobileSort(t) {
        if (t.dataset.msort) return;
        var ths = [].slice.call(t.querySelectorAll('thead th.srt'));
        if (!ths.length) return;
        t.dataset.msort = '1';
        var sel = document.createElement('select');
        sel.className = 'abtn tbl-sort'; sel.setAttribute('aria-label', 'সাজান');
        sel.innerHTML = '<option value="">সাজান…</option>' + ths.map(function (th, i) {
          var n = th.textContent.replace(/[↕▲▼]/g, '').trim();
          return '<option value="' + i + ':asc">' + esc(n) + ' ↑</option><option value="' + i + ':desc">' + esc(n) + ' ↓</option>';
        }).join('');
        sel.onchange = function () {
          if (!sel.value) return;
          var pp = sel.value.split(':'), th = ths[+pp[0]];
          th.dataset.dir = pp[1] === 'asc' ? 'desc' : 'asc'; /* sortTable flips it */
          sortTable(th);
        };
        (t.closest('.tbl-wrap') || t).insertAdjacentElement('beforebegin', sel);
      }

 /* Simple UX - the four things an admin adds most often (the top "নতুন যোগ" button keeps the full list) */
      function quickAddHtml() {
        return '<section class="g-card" style="margin-bottom:14px"><div class="g-card-h"><div><h3><svg><use href="#i-plus"/></svg>নতুন যোগ করুন</h3></div></div>'
          + '<div class="q-grid">'
          + '<button type="button" class="q-card" data-act="new-course"><i><svg><use href="#i-cap"/></svg></i><div>নতুন কোর্স</div></button>'
          + '<button type="button" class="q-card" data-act="new-book"><i><svg><use href="#i-book"/></svg></i><div>নতুন বই</div></button>'
          + '<button type="button" class="q-card" data-act="new-notice"><i><svg><use href="#i-horn"/></svg></i><div>নোটিশ দিন</div></button>'
          + '</div></section>';
      }

 /* B6 - "আজকের কাজ": everything that needs the admin today, one tap each */
      function modCount(id) {
        var m = MODULES.filter(function (x) { return x.id === id; })[0];
        try { return m && m.count ? (Number(m.count()) || 0) : 0; } catch (e) { return 0; }
      }
      function todayTasksHtml() {
        var low = DB.books.filter(function (b) { return b.st === 'pub' && Number(b.stock || 0) <= 5; }).length;
        var drafts = COURSES.filter(function (c) { return c.status !== 'published'; }).length;
        var tasks = [
          { nav: 'payments', ic: 'i-bag', t: 'পেমেন্ট যাচাই করুন', n: modCount('payments') },
          { nav: 'orders', ic: 'i-check', t: 'কোর্স অর্ডার কনফার্ম করুন', n: modCount('orders') },
          { nav: 'bookorders', ic: 'i-bag', t: 'নতুন বই অর্ডার এসেছে', n: modCount('bookorders') },
          { nav: 'books', ic: 'i-book', t: 'বইয়ের স্টক কম', n: low },
          { nav: 'courses', ic: 'i-cap', t: 'প্রকাশ হয়নি এমন কোর্স', n: drafts }
        ].filter(function (x) { return x.n > 0; });
        return '<section class="g-card tk-card" style="margin-bottom:14px"><div class="g-card-h"><div><h3><svg><use href="#i-check-circle"/></svg>আজকের কাজ</h3>'
          + '<small>' + (tasks.length ? 'ট্যাপ করুন, সরাসরি সেখানে যাবেন' : 'সব ঠিক আছে') + '</small></div></div>'
          + (tasks.length ? '<div class="tk-list">' + tasks.map(function (x) {
            return '<button type="button" class="tk-it" data-nav="' + x.nav + '"><i><svg><use href="#' + x.ic + '"/></svg></i><span>' + esc(x.t) + '</span><em>' + bn(x.n) + '</em></button>';
          }).join('') + '</div>' : '<div class="empty-st"><b>✓ আজ কোনো কাজ বাকি নেই</b></div>')
          + '</section>';
      }

 /* B8 - go to a page and open its "new" form (re-uses the page's own button, no duplicate logic) */
      function qaGo(mod, act) {
        closeModal(); goModule(mod);
        if (!act) return;
        setTimeout(function () { var b = document.querySelector('#adm-pg [data-act="' + act + '"]'); if (b) b.click(); }, 150);
      }

 /* B9 - every .adm-tbl: tap a header to sort, plus a row count */
      function markSortable(t) {
        var heads = t.querySelectorAll('thead th'), cols = heads.length;
        [].forEach.call(heads, function (th) {
          var h = th.textContent.trim();
          if (!h || /অ্যাকশন/.test(h) || th.classList.contains('srt')) return;
          th.classList.add('srt'); th.tabIndex = 0; th.setAttribute('role', 'button');
        });
        if (t.dataset.cnt) return; t.dataset.cnt = '1';
        var n = [].filter.call(t.querySelectorAll('tbody tr'), function (r) { return r.children.length === cols; }).length;
        var host = t.closest('.tbl-wrap') || t, d = document.createElement('div');
        d.className = 'tbl-cnt'; d.textContent = bn(n) + 'টি সারি';
        host.insertAdjacentElement('afterend', d);
      }
      function sortTable(th) {
        var t = th.closest('table'), i = th.cellIndex, dir = th.dataset.dir === 'asc' ? 'desc' : 'asc';
        [].forEach.call(t.querySelectorAll('th'), function (h) { delete h.dataset.dir; });
        th.dataset.dir = dir;
        var tb = t.tBodies[0], cols = t.tHead.rows[0].cells.length;
        var rows = [].filter.call(tb.rows, function (r) { return r.cells.length === cols; });
        function val(r) { return r.cells[i].textContent.trim(); }
        function num(v) { var x = toEnNum(v).replace(/[,৳%\s]/g, ''); return /^-?\d+(\.\d+)?$/.test(x) ? parseFloat(x) : NaN; }
        var numeric = rows.every(function (r) { var v = val(r); return !v || !isNaN(num(v)); }) && rows.some(function (r) { return val(r); });
        rows.sort(function (a, b) {
          var x = val(a), y = val(b), c;
          if (numeric) { var nx = num(x), ny = num(y); if (isNaN(nx)) return 1; if (isNaN(ny)) return -1; c = nx - ny; }
          else c = x.localeCompare(y, 'bn');
          return dir === 'asc' ? c : -c;
        });
        rows.forEach(function (r) { tb.appendChild(r); });
      }

 /* B10 - bulk confirm of paid, pending course orders + CSV exports */
      function bkElig(o) {
        var pst = o.payment_status || (o.status === 'success' || o.status === 'shipped' ? 'paid' : 'unpaid');
        return o.status === 'pending' && pst === 'paid';
      }
      function bkBox(o, pst) {
        return (o.status === 'pending' && pst === 'paid')
          ? '<label class="bk-sel"><input type="checkbox" data-bsel="' + esc(o.id) + '"' + (ordSel[o.id] ? ' checked' : '') + ' aria-label="নির্বাচন"></label>' : '';
      }
      function bkBarHtml(list) {
        var n = list.filter(bkElig).length;
        if (!n) return '';
        return '<div class="bk-bar" id="bk-bar"><label><input type="checkbox" id="bk-all"> সব যোগ্য (' + bn(n) + ')</label><span class="bk-cnt" id="bk-cnt"></span>'
          + '<button type="button" class="abtn sm" id="bk-csv"><svg><use href="#i-dl"/></svg><span>CSV</span></button>'
          + '<button type="button" class="rb" id="bk-go" disabled>নির্বাচিত কনফার্ম</button></div>';
      }
      function bkSync() {
        var bar = $('#bk-bar'); if (!bar) { return; }
        var boxes = [].slice.call(document.querySelectorAll('#adm-pg [data-bsel]'));
        var live = {}; boxes.forEach(function (b) { live[b.dataset.bsel] = 1; });
        Object.keys(ordSel).forEach(function (k) { if (!live[k]) delete ordSel[k]; });
        var sel = boxes.filter(function (b) { return b.checked; }).length;
        $('#bk-cnt').textContent = sel ? bn(sel) + 'টি নির্বাচিত' : 'অর্ডার নির্বাচন করুন';
        $('#bk-go').disabled = !sel;
        $('#bk-all').checked = boxes.length > 0 && sel === boxes.length;
      }
      function csvDownload(file, head, rows) {
        var cell = function (v) { var x = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
        var csv = '\ufeff' + head.join(',') + '\r\n' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n');
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = file; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      }
      async function bkRun(ids) {
        var go = $('#bk-go'); if (go) { go.disabled = true; go.textContent = 'অপেক্ষা করুন…'; }
        var ok = 0, bad = 0;
        for (var k = 0; k < ids.length; k++) {
          try { var r = await SMCL.api('POST', '/rest/v1/rpc/admin_approve_order', { p_order: ids[k] }); if (r && r.ok) ok++; else bad++; }
          catch (e) { bad++; }
        }
        try { await loadOrders(); } catch (e) { }
        ordSel = {};
        toast(bn(ok) + 'টি অর্ডার কনফার্ম হয়েছে' + (bad ? ' · ' + bn(bad) + 'টি ব্যর্থ' : ''), bad ? 'error' : undefined);
        renderMain();
      }
      $('#adm-pg').addEventListener('change', function (e) {
        var t = e.target;
        if (t.matches && t.matches('[data-bsel]')) { if (t.checked) ordSel[t.dataset.bsel] = 1; else delete ordSel[t.dataset.bsel]; bkSync(); }
        else if (t.id === 'bk-all') {
          [].forEach.call(document.querySelectorAll('#adm-pg [data-bsel]'), function (b) { b.checked = t.checked; if (t.checked) ordSel[b.dataset.bsel] = 1; else delete ordSel[b.dataset.bsel]; });
          bkSync();
        }
      });
      $('#adm-pg').addEventListener('click', function (e) {
        var th = e.target.closest('th.srt'); if (th) { sortTable(th); return; }
        if (e.target.closest('#bk-go')) {
          var ids = Object.keys(ordSel); if (!ids.length) return;
          smcConfirm(bn(ids.length) + 'টি পেমেন্ট-সম্পন্ন অর্ডার কনফার্ম করবেন? কনফার্ম হলে শিক্ষার্থীর কোর্স অ্যাক্সেস চালু হবে।', function () { bkRun(ids); }, { yes: 'হ্যাঁ, কনফার্ম করুন', no: 'বাতিল' });
          return;
        }
        if (e.target.closest('#bk-csv')) {
          var pick = Object.keys(ordSel), rows = DB.orders.filter(function (o) { return pick.length ? ordSel[o.id] : bkElig(o); });
          csvDownload('orders-selected.csv', ['Order ID', 'Item', 'Student', 'Phone', 'Method', 'Amount', 'Date', 'Status'],
            rows.map(function (o) { return [o.id, o.item, o.student, o.phone, o.method, o.amount, o.date, ST_LBL[o.status] || o.status]; }));
          return;
        }
        if (e.target.closest('[data-csv="students"]')) {
          csvDownload('students.csv', ['Name', 'Phone', 'Email', 'District', 'Class'],
            DB.students.map(function (x) { return [x.name, x.phone, x.email, x.dist, x.cls]; }));
        }
      });
      $('#adm-pg').addEventListener('keydown', function (e) {
        var th = e.target.closest && e.target.closest('th.srt');
        if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sortTable(th); }
      });
 /* end Phase B */

      var initHash = location.hash.slice(1);
      if (MODULES.some(function (m) { return m.id === initHash; })) {
        curMod = initHash;
      }
      renderSidebar();
      renderMain();
 /* Mobile Badges */
      setTimeout(function () { updateMobileBadge(); }, 60);
    })();

(function () {
      'use strict';
      var $ = function (s, r) { return (r || document).querySelector(s); };
      var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
      var phone = window.matchMedia('(max-width:767px)');
      var narrow = window.matchMedia('(max-width:1039px)');

 /* 1. Floating "add" button on phones (header has no room for it) */
      var fab = document.createElement('button');
      fab.type = 'button'; fab.className = 'fab'; fab.id = 'fab-add';
      fab.setAttribute('aria-label', 'নতুন যোগ করুন');
      fab.innerHTML = '<svg><use href="#i-plus"/></svg>';
      fab.addEventListener('click', function () { var b = $('#btn-quick-add'); if (b) b.click(); });
      if (document.getElementById('lock-ov') && !document.getElementById('lock-ov').hidden) fab.setAttribute('inert', '');
      document.body.appendChild(fab);

 /* 2. Tables -> labelled cards: tag each cell with its column header */
      function mobilizeTables() {
        $$('table.adm-tbl:not([data-m])').forEach(function (t) {
          t.setAttribute('data-m', '1');
          var heads = $$('thead th', t).map(function (th) { return th.textContent.trim(); });
          $$('tbody tr', t).forEach(function (tr) {
            var cells = Array.prototype.slice.call(tr.children);
            cells.forEach(function (td, i) {
              if (td.hasAttribute('colspan')) return;
              var isLast = i === cells.length - 1;
              var onlyControls = !!td.querySelector('button') && !td.querySelector('b,small,span.st-bd');
              td.setAttribute('data-label', (i === 0 || (isLast && onlyControls)) ? '' : (heads[i] || ''));
              if (i === 0) td.classList.add('first');
              else if (isLast && onlyControls) td.classList.add('act');
              if (!td.querySelector(':scope > .tdv')) {
                var w = document.createElement('div');
                w.className = 'tdv';
                while (td.firstChild) w.appendChild(td.firstChild);
                td.appendChild(w);
              }
            });
          });
        });
      }

 /* 3. Keep the active tab visible inside scrollable tab pills */
      function centerTabs() {
        $$('.tabs-p:not([data-c])').forEach(function (p) {
          p.setAttribute('data-c', '1');
          var on = $('.tab-b.on', p);
          if (on && p.scrollWidth > p.clientWidth) {
            p.scrollLeft = on.offsetLeft - (p.clientWidth - on.offsetWidth) / 2;
          }
        });
      }

      var queued = false;
      function refresh() {
        if (queued) return; queued = true;
        requestAnimationFrame(function () { queued = false; mobilizeTables(); centerTabs(); });
      }
      new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true });
      refresh();

 /* 4. Hide bottom bar / FAB while the on-screen keyboard is open */
      if (window.visualViewport) {
        var vv = window.visualViewport;
        var onVV = function () {
          var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
          document.body.classList.toggle('kb', narrow.matches && typing && vv.height < window.innerHeight * 0.78);
        };
        vv.addEventListener('resize', onVV);
        document.addEventListener('focusout', function () { setTimeout(onVV, 80); });
      }

 /* 5. Gestures: swipe the sheet down / drawer left to close */
      var sheet = $('#sh'), drawer = $('#adm-sb');
      var g = null;

      document.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) return;
        var t = e.touches[0], target = e.target;
        g = null;
        if (phone.matches && sheet && sheet.classList.contains('o') && sheet.contains(target)) {
          var r = sheet.getBoundingClientRect();
          if (t.clientY - r.top < 64 && !target.closest('.sx')) {
            g = { kind: 'sheet', x: t.clientX, y: t.clientY, dy: 0 };
          }
        } else if (narrow.matches && drawer && drawer.classList.contains('o') && drawer.contains(target)) {
          g = { kind: 'drawer', x: t.clientX, y: t.clientY, dx: 0 };
        } else if (narrow.matches && t.clientX < 16 && !(sheet && sheet.classList.contains('o'))) {
          g = { kind: 'edge', x: t.clientX, y: t.clientY, dx: 0 };
        }
      }, { passive: true });

      document.addEventListener('touchmove', function (e) {
        if (!g) return;
        var t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
        if (g.kind === 'sheet') {
          g.dy = Math.max(0, dy);
          sheet.style.transition = 'none';
          sheet.style.transform = 'translateY(' + g.dy + 'px)';
        } else { g.dx = dx; g.dy = dy; }
      }, { passive: true });

      document.addEventListener('touchend', function () {
        if (!g) return;
        var k = g.kind;
        if (k === 'sheet') {
          sheet.style.transition = '';
          if (g.dy > 90) {
            sheet.style.transform = 'translateY(100%)';
            setTimeout(function () { var x = $('#sh-x'); if (x) x.click(); sheet.style.transform = ''; }, 160);
          } else { sheet.style.transform = ''; }
        } else if (k === 'drawer' && g.dx < -60 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5) {
          var c = $('#sb-close'); if (c) c.click();
        } else if (k === 'edge' && g.dx > 60 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5) {
          var m = $('#btn-menu'); if (m) m.click();
        }
        g = null;
      }, { passive: true });
      document.addEventListener('touchcancel', function () {
        if (g && g.kind === 'sheet') { sheet.style.transition = ''; sheet.style.transform = ''; }
        g = null;
      }, { passive: true });
    })();

 /* v7 UX behaviours */
    (function () {
      var $ = function (s, r) { return (r || document).querySelector(s); };
      var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

 /* sticky save bars */
      function wrapAct(form, cls) {
        if (!form || form.dataset.stk) return;
        var subs = $$('button[type=submit]', form);
        var btn = subs[subs.length - 1]; if (!btn) return;
        var node = btn; while (node.parentNode && node.parentNode !== form) node = node.parentNode;
        if (node.classList && (node.classList.contains('sh-act') || node.classList.contains('pg-act'))) return;
        var w = document.createElement('div'); w.className = cls;
        node.parentNode.insertBefore(w, node); w.appendChild(node);
        form.dataset.stk = '1';
      }
      function stickify() {
        $$('#shb form').forEach(function (f) { wrapAct(f, 'sh-act'); });
        $$('#shb .fld>span').forEach(function (sp) {
          if (sp.dataset.tidy || sp.children.length) return;
          sp.dataset.tidy = '1';
          var m = sp.textContent.match(/^([\s\S]*?)\s*[(\uFF08]([^()\uFF08\uFF09]{10,})[)\uFF09]\s*$/);
          if (!m || !m[1].trim()) return;
          var lb = document.createElement('span'); lb.className = 'lb'; lb.textContent = m[1].trim();
          var sm = document.createElement('small'); sm.textContent = m[2].trim();
          sp.textContent = ''; sp.appendChild(lb); sp.appendChild(sm);
        });
        $$('#adm-pg form').forEach(function (f) {
          if ($$('input,select,textarea', f).length >= 6) wrapAct(f, 'pg-act');
        });
      }
      var sb = $('#shb'), pg = $('#adm-pg');
      if (window.MutationObserver) {
        var mo = new MutationObserver(function () { stickify(); });
        if (sb) mo.observe(sb, { childList: true });
        if (pg) mo.observe(pg, { childList: true });
      }
      stickify();

      /* Save buttons: in sandboxed/in-app viewers the browser blocks native form submission, so the submit
         handler never ran and every "সেভ করুন" looked dead. Run the form's own handler ourselves instead. */
      function runForm(form, submitter) {
        if (!form.noValidate && !form.checkValidity()) {
          var bad = form.querySelector(':invalid');
          try { form.reportValidity(); } catch (e) { }
          if (bad) {
            var lb = bad.closest('label'), sp = lb && lb.querySelector('span');
            toast((sp ? '“' + sp.textContent.trim() + '” ' : '') + 'পূরণ করুন', 'error');
            try { bad.focus(); } catch (e) { }
          }
          return;
        }
        var ev;
        try { ev = new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: submitter || undefined }); }
        catch (e) { ev = new Event('submit', { bubbles: true, cancelable: true }); }
        form.dispatchEvent(ev);
      }
      document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('button, input[type=submit]');
        if (!b || !b.form || b.disabled || b.type !== 'submit') return;
        e.preventDefault(); runForm(b.form, b);
      }, true);
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.isComposing) return;
        var t = e.target;
        if (!t || t.tagName !== 'INPUT' || !t.form) return;
        if (['checkbox', 'radio', 'button', 'submit', 'file', 'reset'].indexOf(t.type) > -1) return;
        e.preventDefault(); runForm(t.form, null);
      }, true);

 /* FAB hides on scroll-down, returns on scroll-up; back-to-top pill */
      var top = document.createElement('button');
      top.type = 'button'; top.className = 'to-top'; top.setAttribute('aria-label', 'উপরে যান');
      top.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg><span>উপরে</span>';
      if (document.getElementById('lock-ov') && !document.getElementById('lock-ov').hidden) top.setAttribute('inert', '');
      document.body.appendChild(top);
      top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
      var lastY = window.scrollY, tk = false;
      window.addEventListener('scroll', function () {
        if (tk) return; tk = true;
        requestAnimationFrame(function () {
          var y = window.scrollY, d = y - lastY;
          if (Math.abs(d) > 6) {
            document.body.classList.toggle('fab-hide', d > 0 && y > 120);
            lastY = y;
          }
          top.classList.toggle('on', y > 700 && d < 0);
          tk = false;
        });
      }, { passive: true });

 /* tiny haptic tick on nav taps (Android) */
      var mb = $('#mob-bar');
      if (mb && navigator.vibrate) mb.addEventListener('click', function (e) { if (e.target.closest('button')) try { navigator.vibrate(8); } catch (_) { } });
    })();

/* Themed pickers: replaces the system date/time pickers and dropdowns with in-page dialogs.
       The real <input>/<select> stays in the DOM (hidden), so forms, FormData and .value keep working. */
    (function () {
      'use strict';
      if (window.__smcPick) return; window.__smcPick = 1;

      var BD = '০১২৩৪৫৬৭৮৯';
      var MON = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
      var WK = ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র']; /* Saturday-first, like the class routine */
      var IC = {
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
        var f = el.closest && el.closest('.fld'), s = f && f.querySelector(':scope > span');
        return (s && s.textContent.trim()) || el.getAttribute('aria-label') || el.getAttribute('title') || '';
      }

      var pV = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      var pSV = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      var pSI = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');

 /* value <-> object */
      function parse(type, v) {
        var m; if (!v) return null;
        if (type === 'time') { m = /^(\d{2}):(\d{2})/.exec(v); return m ? { h: +m[1], mi: +m[2] } : null; }
        m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v);
        return m ? { y: +m[1], m: +m[2] - 1, d: +m[3], h: m[4] ? +m[4] : 0, mi: m[5] ? +m[5] : 0 } : null;
      }
      function fmt(type, o) {
        var t = p2(o.h) + ':' + p2(o.mi), d = o.y + '-' + p2(o.m + 1) + '-' + p2(o.d);
        return type === 'time' ? t : type === 'date' ? d : d + 'T' + t;
      }
      function t12(h, mi) { return bd(p2(h % 12 || 12) + ':' + p2(mi)) + ' ' + (h < 12 ? 'AM' : 'PM'); }
      function show(type, o) {
        var d = o.d != null ? bd(o.d) + ' ' + MON[o.m] + ' ' + bd(o.y) : '';
        return type === 'time' ? t12(o.h, o.mi) : type === 'date' ? d : d + ', ' + t12(o.h, o.mi);
      }
      function key(o) { return o.y * 10000 + o.m * 100 + o.d; }
      function lim(inp, a) { var o = parse('date', inp.getAttribute(a)); return o ? key(o) : null; }

 /* overlay layer (one at a time) */
      var layer = null;
      function openLayer(html, cls, onKey) {
        closeLayer(true);
        var ov = document.createElement('div');
        ov.className = 'dp-ov';
        ov.innerHTML = '<div class="dp ' + (cls || '') + '" role="dialog" aria-modal="true">' + html + '</div>';
        var restore = document.activeElement;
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
        var L = layer; layer = null;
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
        var type = inp.type;
        inp.dataset.dp = '1';
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'dp-btn ph';
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.innerHTML = (type === 'time' ? IC.clk : IC.cal) + '<span class="t"></span>' + IC.chev;
        inp.parentNode.insertBefore(btn, inp);
        inp.classList.add('dp-src'); inp.tabIndex = -1; inp.setAttribute('aria-hidden', 'true');
        var ph = type === 'time' ? 'সময় বেছে নিন' : type === 'date' ? 'তারিখ বেছে নিন' : 'তারিখ ও সময় বেছে নিন';
        function refresh() {
          var o = parse(type, pV.get.call(inp)), t = btn.querySelector('.t');
          t.textContent = o ? show(type, o) : (inp.placeholder || ph);
          btn.classList.toggle('ph', !o);
          btn.disabled = inp.disabled;
          var l = labelOf(inp); btn.setAttribute('aria-label', (l ? l + ': ' : '') + t.textContent);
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
        var now = new Date(), cur = parse(type, inp.value);
        var hasD = type !== 'time', hasT = type !== 'date';
        var st = {
          y: cur && cur.y != null ? cur.y : now.getFullYear(), m: cur && cur.y != null ? cur.m : now.getMonth(), d: cur && cur.d != null ? cur.d : now.getDate(),
          h: cur ? cur.h : now.getHours(), mi: cur ? cur.mi : now.getMinutes(), mode: 'd'
        };
        st.vy = st.y; st.vm = st.m;
        var mn = lim(inp, 'min'), mx = lim(inp, 'max'), title = labelOf(inp);
        var html = '<div class="dp-grab"></div><div class="dp-hd"><div><small>' + esc(title || (hasT && hasD ? 'তারিখ ও সময়' : hasD ? 'তারিখ' : 'সময়')) + '</small><b data-s></b></div>'
          + '<button type="button" class="dp-x" data-a="x" aria-label="বন্ধ করুন">' + IC.x + '</button></div><div class="dp-bd">'
          + (hasD ? '<div data-cal></div><div class="dp-q"><button type="button" data-a="today">আজ</button>' + (hasT ? '<button type="button" data-a="now">এখন</button>' : '') + '</div>' : '<div class="dp-q" style="margin-top:0"><button type="button" data-a="now">এখন</button></div>')
          + (hasT ? '<div class="dp-tm"><small>সময়</small><div class="dp-tc"><div class="dp-col" data-c="h" role="listbox" aria-label="ঘণ্টা"></div><i>:</i><div class="dp-col" data-c="mi" role="listbox" aria-label="মিনিট"></div><div class="dp-col ap" data-c="ap" role="listbox" aria-label="AM/PM"></div></div></div>' : '')
          + '</div><div class="dp-ft">' + (inp.required ? '' : '<button type="button" class="dp-ghost" data-a="clr">মুছুন</button>') + '<span class="dp-sp"></span><button type="button" class="dp-ghost" data-a="x">বাতিল</button><button type="button" class="dp-ok" data-a="ok">ঠিক আছে</button></div>';
        var L = openLayer(html, '', function (e) {
          if (layer && e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); done(); }
          if (st.mode === 'd' && hasD && /^Arrow/.test(e.key) && e.target.classList && e.target.classList.contains('dp-d')) {
            e.preventDefault();
            var dd = new Date(st.y, st.m, st.d + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]));
            st.y = st.vy = dd.getFullYear(); st.m = st.vm = dd.getMonth(); st.d = dd.getDate(); cal(); sum();
            var f = L.box.querySelector('.dp-d.sel'); if (f) f.focus();
          }
        });
        var box = L.box; btn.classList.add('open'); L.onClose = function () { btn.classList.remove('open'); };
        var $ = function (s) { return box.querySelector(s); };

        function sum() {
          var o = { y: st.y, m: st.m, d: hasD ? st.d : null, h: st.h, mi: st.mi };
          $('[data-s]').textContent = show(type, o);
        }
        function cal() {
          var host = $('[data-cal]'); if (!host) return;
          var h = '<div class="dp-ch"><button type="button" class="dp-nav" data-a="prev" aria-label="আগের মাস">' + IC.l + '</button>'
            + '<button type="button" class="dp-ttl' + (st.mode === 'y' ? ' up' : '') + '" data-a="ym" aria-label="বছর বেছে নিন">' + MON[st.vm] + ' ' + bd(st.vy) + '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>'
            + '<button type="button" class="dp-nav" data-a="next" aria-label="পরের মাস">' + IC.r + '</button></div>';
          if (st.mode === 'y') {
            var y0 = Math.min(now.getFullYear() - 5, st.vy), y1 = Math.max(now.getFullYear() + 15, st.vy);
            h += '<div class="dp-yr">';
            for (var y = y0; y <= y1; y++) {
              var bad = (mn != null && y < Math.floor(mn / 10000)) || (mx != null && y > Math.floor(mx / 10000));
              h += '<button type="button" data-y="' + y + '"' + (y === st.vy ? ' class="on"' : '') + (bad ? ' disabled' : '') + '>' + bd(y) + '</button>';
            }
            host.innerHTML = h + '</div>';
            var on = host.querySelector('.on'); if (on) host.querySelector('.dp-yr').scrollTop = on.offsetTop - 110;
            return;
          }
          h += '<div class="dp-wk">' + WK.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div><div class="dp-gd">';
          var lead = (new Date(st.vy, st.vm, 1).getDay() + 1) % 7, n = new Date(st.vy, st.vm + 1, 0).getDate(), i;
          for (i = 0; i < lead; i++) h += '<span></span>';
          for (i = 1; i <= n; i++) {
            var k = st.vy * 10000 + st.vm * 100 + i, c = 'dp-d';
            if (st.vy === now.getFullYear() && st.vm === now.getMonth() && i === now.getDate()) c += ' today';
            if (st.vy === st.y && st.vm === st.m && i === st.d) c += ' sel';
            h += '<button type="button" class="' + c + '" data-d="' + i + '"' + ((mn != null && k < mn) || (mx != null && k > mx) ? ' disabled' : '') + ' aria-label="' + bd(i) + ' ' + MON[st.vm] + '"' + (c.indexOf('sel') > -1 ? ' aria-pressed="true"' : '') + '>' + bd(i) + '</button>';
          }
          host.innerHTML = h + '</div>';
        }
        function buildTime() {
          if (!hasT) return;
          var H = '', M = '', i;
          for (i = 1; i <= 12; i++) H += '<button type="button" class="dp-i" data-h="' + i + '">' + bd(p2(i)) + '</button>';
          for (i = 0; i < 60; i++) M += '<button type="button" class="dp-i" data-mi="' + i + '">' + bd(p2(i)) + '</button>';
          $('[data-c=h]').innerHTML = H; $('[data-c=mi]').innerHTML = M;
          $('[data-c=ap]').innerHTML = '<button type="button" class="dp-i" data-ap="0">AM</button><button type="button" class="dp-i" data-ap="1">PM</button>';
          syncTime(true);
        }
        function center(col, el) { col.scrollTop = el.offsetTop - (col.clientHeight - el.offsetHeight) / 2; }
        function syncTime(scroll) {
          if (!hasT) return;
          var h12 = st.h % 12 || 12;
          [['h', '[data-h="' + h12 + '"]'], ['mi', '[data-mi="' + st.mi + '"]'], ['ap', '[data-ap="' + (st.h < 12 ? 0 : 1) + '"]']].forEach(function (p) {
            var col = $('[data-c=' + p[0] + ']'), prev = col.querySelector('.on'), el = col.querySelector(p[1]);
            if (prev) prev.classList.remove('on');
            if (el) { el.classList.add('on'); if (scroll && p[0] !== 'ap') center(col, el); }
          });
        }
        function done() {
          var o = { y: st.y, m: st.m, d: st.d, h: st.h, mi: st.mi };
          if (hasD) {
            var k = key(o); if ((mn != null && k < mn) || (mx != null && k > mx)) { return; }
          }
          inp.value = fmt(type, o); fire(inp); closeLayer();
        }
        box.addEventListener('click', function (e) {
          var b = e.target.closest('button'); if (!b || !box.contains(b)) return;
          var a = b.dataset.a;
          if (a === 'x') closeLayer();
          else if (a === 'ok') done();
          else if (a === 'clr') { inp.value = ''; fire(inp); closeLayer(); }
          else if (a === 'prev' || a === 'next') { var d = new Date(st.vy, st.vm + (a === 'next' ? 1 : -1), 1); st.vy = d.getFullYear(); st.vm = d.getMonth(); st.mode = 'd'; cal(); }
          else if (a === 'ym') { st.mode = st.mode === 'y' ? 'd' : 'y'; cal(); }
          else if (a === 'today') { st.y = st.vy = now.getFullYear(); st.m = st.vm = now.getMonth(); st.d = now.getDate(); st.mode = 'd'; cal(); sum(); }
          else if (a === 'now') { var n2 = new Date(); st.h = n2.getHours(); st.mi = n2.getMinutes(); syncTime(true); sum(); }
          else if (b.dataset.y) { st.vy = +b.dataset.y; st.mode = 'd'; cal(); }
          else if (b.dataset.d) { st.y = st.vy; st.m = st.vm; st.d = +b.dataset.d; cal(); sum(); }
          else if (b.dataset.h) { var pm = st.h >= 12; st.h = (+b.dataset.h % 12) + (pm ? 12 : 0); syncTime(); sum(); }
          else if (b.dataset.mi) { st.mi = +b.dataset.mi; syncTime(); sum(); }
          else if (b.dataset.ap) { st.h = (st.h % 12) + (b.dataset.ap === '1' ? 12 : 0); syncTime(); sum(); }
        });
        cal(); buildTime(); sum();
        requestAnimationFrame(function () { syncTime(true); });
      }

 /* dropdown (select) */
      function enhSelect(sel) {
        sel.dataset.dp = '1';
        var chip = sel.classList.contains('abtn');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = chip ? sel.className + ' dp-ab' : 'dp-btn';
        btn.setAttribute('aria-haspopup', 'listbox');
        btn.innerHTML = '<span class="t"></span>' + IC.chev;
        sel.parentNode.insertBefore(btn, sel);
        sel.classList.add('dp-src'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
        function refresh() {
          var o = sel.options[sel.selectedIndex], t = btn.querySelector('.t');
          t.textContent = o ? o.textContent.trim() : '';
          if (!chip) btn.classList.toggle('ph', !o || o.value === '' && !!o.textContent.trim() && /বেছে|নির্বাচন|select|choose/i.test(o.textContent));
          btn.disabled = sel.disabled;
          var l = labelOf(sel); btn.setAttribute('aria-label', (l ? l + ': ' : '') + t.textContent);
        }
        Object.defineProperty(sel, 'value', { configurable: true, get: function () { return pSV.get.call(this); }, set: function (v) { pSV.set.call(this, v); refresh(); } });
        Object.defineProperty(sel, 'selectedIndex', { configurable: true, get: function () { return pSI.get.call(this); }, set: function (v) { pSI.set.call(this, v); refresh(); } });
        new MutationObserver(refresh).observe(sel, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['disabled', 'selected', 'label'] });
        if (sel.form) sel.form.addEventListener('reset', function () { setTimeout(refresh, 0); });
        btn.addEventListener('click', function () { openSelect(sel, btn); });
        refresh();
      }

      function openSelect(sel, btn) {
        var title = labelOf(sel) || 'বেছে নিন', many = sel.options.length > 8, h = '';
        function list(q) {
          var out = '', any = false;
          Array.prototype.forEach.call(sel.children, function (n) {
            var opts = n.tagName === 'OPTGROUP' ? Array.prototype.slice.call(n.children) : [n], head = false;
            opts.forEach(function (o) {
              if (o.tagName !== 'OPTION' || o.hidden) return;
              var tx = o.textContent.trim(); if (q && tx.toLowerCase().indexOf(q) < 0) return;
              if (n.tagName === 'OPTGROUP' && !head) { out += '<div class="dp-og">' + esc(n.label) + '</div>'; head = true; }
              var on = o.index === sel.selectedIndex; any = true;
              out += '<button type="button" role="option" class="dp-o' + (on ? ' on' : '') + '" data-i="' + o.index + '"' + (o.disabled ? ' disabled' : '') + (on ? ' aria-selected="true"' : '') + '><span>' + esc(tx) + '</span>' + (on ? IC.ok : '') + '</button>';
            });
          });
          return any ? out : '<div class="dp-em">কিছু পাওয়া যায়নি</div>';
        }
        h = '<div class="dp-grab"></div><div class="dp-hd"><div><b>' + esc(title) + '</b></div><button type="button" class="dp-x" data-a="x" aria-label="বন্ধ করুন">' + IC.x + '</button></div>'
          + '<div class="dp-bd">' + (many ? '<input type="search" class="dp-s" placeholder="খুঁজুন" autocomplete="off">' : '') + '<div data-l role="listbox">' + list('') + '</div></div>';
        var L = openLayer(h, 'dp-sl'); btn.classList.add('open'); L.onClose = function () { btn.classList.remove('open'); };
        var box = L.box, host = box.querySelector('[data-l]'), s = box.querySelector('.dp-s');
        box.style.maxHeight = '80dvh';
        if (s) s.addEventListener('input', function () { host.innerHTML = list(s.value.trim().toLowerCase()); });
        box.addEventListener('click', function (e) {
          var b = e.target.closest('button'); if (!b) return;
          if (b.dataset.a === 'x') { closeLayer(); return; }
          if (b.dataset.i != null) {
            var i = +b.dataset.i, ch = i !== sel.selectedIndex;
            sel.selectedIndex = i;
            if (ch) fire(sel);
            closeLayer();
          }
        });
        requestAnimationFrame(function () { var on = host.querySelector('.on'); if (on) on.scrollIntoView({ block: 'center' }); });
      }

 /* scan the page (the admin renders its forms dynamically) */
      var sc = false;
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
