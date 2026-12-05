// Admin Supabase Auth, Live Notices, Lecture Unlocks & Settings Writer (ES Module)
import { $, $$, bn, esc, toast, errMsg, ctx } from './helpers.js?v=46';

export function initSupabaseModule() {
      /* ===== Step 6: live notices + publish on Supabase =====
         Needs SMC_CONFIG (url + anonKey). There is no demo mode. */
      let SMCL = (function () {
        let C = window.SMC_CONFIG || {}, on = !!(C.url && C.anonKey), BASE = String(C.url || '').replace(/\/+$/, ''), KEY = C.anonKey, SS = null;
        let L = { on: on, nl: null, nerr: false, opts: null, pub: null, perr: false, busy: false, open: {} };
        function J(x) { try { return JSON.parse(x); } catch (e) { return null; } }
        function req(m, path, body, t, pref) {
          let h = { apikey: KEY, 'Content-Type': 'application/json' };
          if (t) h.Authorization = 'Bearer ' + t; else if (/^eyJ/.test(KEY)) h.Authorization = 'Bearer ' + KEY;
          if (pref) h.Prefer = pref;
          return fetch(BASE + path, { method: m, headers: h, body: body == null ? undefined : JSON.stringify(body) }).then(function (r) {
            return r.text().then(function (x) {
              let d = J(x);
              if (!r.ok) { let e = new Error((d && (d.message || d.msg || d.error_description)) || 'HTTP ' + r.status); e.status = r.status; throw e; }
              return d;
            });
          });
        }
 /* session storage (v18: survives reloads; cleared on logout) */
        let SESS_KEY = 'smc_admin_sess';
        function saveS() {
          try { if (SS) sessionStorage.setItem(SESS_KEY, JSON.stringify(SS)); else sessionStorage.removeItem(SESS_KEY); } catch (e) { }
        }
        function tok() {
          if (!SS) return Promise.reject(new Error('no session'));
          if (SS.exp - Date.now() > 60000) return Promise.resolve(SS.t);
          return req('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: SS.r }).then(function (d) {
            SS.t = d.access_token; SS.r = d.refresh_token; SS.exp = Date.now() + (d.expires_in || 3600) * 1000; saveS(); return SS.t;
          }).catch(function (e) { SS = null; saveS(); let b = document.getElementById('btn-lock'); if (b) b.click(); throw e; });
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
            let ok = !!(w && w.ok);
            if (ok && SS) { SS.uid = w.uid || SS.uid; saveS(); }
            return { ok: ok, notAdmin: !ok, name: (w && w.name) || '', email: (w && w.email) || '', uid: (w && w.uid) || null };
          }).catch(function (e) {
            if (e && (e.status === 401 || e.status === 403)) { SS = null; saveS(); }
            throw e;
          });
        };
 /* returns {ok} / {notAdmin} / {err} after an OAuth redirect, or null when the URL had no tokens */
        L.handleAuth = function () {
          let raw = location.hash.slice(1), q = location.search.slice(1), p = {};
          if (!/(^|&)(access_token|error|error_description)=/.test(raw) && !/(^|&)error(_description)?=/.test(q)) return Promise.resolve(null);
          (raw + '&' + q).split('&').forEach(function (kv) {
            let i = kv.indexOf('='); if (i < 1) return;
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
            let s = null;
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
          if (on && ctx.DB) ctx.DB.announcements = [];
          if (typeof ctx.SMCO !== 'undefined' && ctx.SMCO) ctx.SMCO.reset(); if (typeof ctx.SMCB !== 'undefined' && ctx.SMCB) ctx.SMCB.reset();
          if (typeof ctx.SMCC !== 'undefined' && ctx.SMCC) ctx.SMCC.reset();
          if (typeof ctx.SMCK !== 'undefined' && ctx.SMCK) ctx.SMCK.reset();
          if (typeof ctx.SMCS !== 'undefined' && ctx.SMCS) ctx.SMCS.reset();
          if (typeof ctx.SMCV !== 'undefined' && ctx.SMCV) ctx.SMCV.reset();
          if (typeof ctx.SMCD !== 'undefined' && ctx.SMCD) ctx.SMCD.reset();
          if (typeof ctx.SMCE !== 'undefined' && ctx.SMCE) ctx.SMCE.reset();
        };
        L.start = function () { if (ctx.DB) ctx.DB.announcements = []; if (typeof ctx.loadAdminProfile === 'function') ctx.loadAdminProfile(); L.nl = null; L.nerr = false; L.pub = null; L.perr = false; L.touch('marketing', true); if (ctx.curMod === 'publish') L.touch('publish', true); if (typeof ctx.SMCC !== 'undefined' && ctx.SMCC) ctx.SMCC.pull(); if (typeof ctx.SMCD !== 'undefined' && ctx.SMCD) ctx.SMCD.pull(); if (typeof ctx.SMCO !== 'undefined' && ctx.SMCO) ctx.SMCO.start(); if (typeof ctx.SMCB !== 'undefined' && ctx.SMCB) ctx.SMCB.start(); if (typeof ctx.SMCK !== 'undefined' && ctx.SMCK) ctx.SMCK.start(); if (typeof ctx.SMCS !== 'undefined' && ctx.SMCS) ctx.SMCS.start(); if (typeof ctx.SMCV !== 'undefined' && ctx.SMCV) ctx.SMCV.start(); if (typeof ctx.SMCGW !== 'undefined' && ctx.SMCGW) ctx.SMCGW.start(); if (typeof ctx.SMCGP !== 'undefined' && ctx.SMCGP) ctx.SMCGP.start(); };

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
          let sel = 'id,text,pinned,created_at,course_id,batch_id' + (L.noSched ? '' : ',publish_at');
          let ord = L.noSched ? 'pinned.desc,created_at.desc' : 'pinned.desc,publish_at.desc';
          return api('GET', '/rest/v1/announcements?select=' + sel + '&order=' + ord + '&limit=50').catch(function (e) {
            if (!L.noSched && e && e.status === 400) { L.noSched = true; return fetchNotices(); }
            throw e;
          });
        }
        function loadNotices() {
          return Promise.all([opts(), fetchNotices()]).then(function (r) {
            let o = r[0], nm = {};
            o.batches.forEach(function (b) { nm['b' + b.id] = b.name; }); o.courses.forEach(function (c) { nm['c' + c.id] = c.title; });
            ctx.DB.announcements = (r[1] || []).map(function (a) {
              let tg = a.course_id ? (nm['c' + a.course_id] || 'কোর্স') : a.batch_id ? (nm['b' + a.batch_id] || 'ব্যাচ') : 'সকল শিক্ষার্থী';
              let at = a.publish_at || a.created_at, sch = !!a.publish_at && new Date(a.publish_at) > new Date();
              return { id: a.id, text: a.text, target: tg + (a.pinned ? ' · পিন করা' : ''), time: (sch ? 'নির্ধারিত: ' : '') + when(at), pinned: !!a.pinned, cid: a.course_id || '', bid: a.batch_id || '', sched: sch, pat: a.publish_at || '' };
            });
          });
        }
        function postNotice(text, course, batch, pinned, at) {
          let row = { text: text, course_id: course || null, batch_id: batch || null, pinned: !!pinned };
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
          let c = $('input[name=sch]', box), w = $('#sch-w', box); if (!c || !w) return;
          c.onchange = function () { w.style.display = c.checked ? '' : 'none'; };
        }
        function readSched(f) {
          if (L.noSched || !f.sch) return { at: null };
          if (!f.sch.checked) return { at: null, off: true };
          if (!f.schat.value) return { err: 'পাবলিশের তারিখ ও সময় বেছে নিন' };
          let iso = ctx.dhakaIso(f.schat.value); /* the time the admin typed is Dhaka time (+06:00), like the coupon expiry */
          if (!iso || new Date(iso).getTime() < Date.now() + 60000) return { err: 'সময় অবশ্যই ভবিষ্যতে হতে হবে' };
          return { at: iso };
        }
        L.noticeModal = function () {
          opts().then(function (o) {
            ctx.openModal('নতুন ড্যাশবোর্ড নোটিশ পাঠান', ''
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
                  let f = ev.target, t = f.text.value.trim(), to = f.to.value, b = f.querySelector('button[type=submit]'), sc = readSched(f);
                  if (!t) return toast('নোটিশের বার্তা লিখুন');
                  if (sc.err) return toast(sc.err);
                  b.disabled = true;
                  postNotice(t, to.slice(0, 2) === 'c:' ? to.slice(2) : '', to.slice(0, 2) === 'b:' ? to.slice(2) : '', f.pin.checked, sc.at)
                    .then(function () { ctx.closeModal(); ctx.renderMain(); toast(sc.at ? 'নোটিশ নির্ধারিত সময়ে পাবলিশ হবে' : 'নোটিশ পাবলিশ হয়েছে'); })
                    .catch(function (e) { b.disabled = false; fail(e); });
                };
              });
          }).catch(fail);
        };
        L.quickAlert = function () {
          postNotice('আজ লাইভ ক্লাস আছে — সময়মতো যুক্ত হোন।', '', '', false)
            .then(function () { toast('সকল শিক্ষার্থীর ড্যাশবোর্ডে ক্লাস রিমাইন্ডার পাঠানো হয়েছে!'); if (ctx.curMod === 'marketing') ctx.renderMain(); }).catch(fail);
        };
        L.togglePin = function (idx) {
          let a = ctx.DB.announcements[idx]; if (!a || !a.id) return;
          api('PATCH', '/rest/v1/announcements?id=eq.' + encodeURIComponent(a.id), { pinned: !a.pinned }, 'return=minimal')
            .then(function () { return loadNotices(); }).then(function () { ctx.renderMain(); toast(a.pinned ? 'পিন সরানো হয়েছে' : 'নোটিশ পিন করা হয়েছে'); }).catch(fail);
        };
        L.editNotice = function (idx) {
          let a = ctx.DB.announcements[idx]; if (!a || !a.id) return;
          opts().then(function (o) {
            let cur = a.cid ? 'c:' + a.cid : a.bid ? 'b:' + a.bid : '';
            ctx.openModal('নোটিশ এডিট করুন', ''
              + '<form id="f-nt">'
              + '<label class="fld"><span>নোটিশের বার্তা</span><textarea name="text" required maxlength="500"></textarea></label>'
              + '<label class="fld"><span>কারা দেখবে</span><select name="to"><option value="">সকল শিক্ষার্থী</option>'
              + '<optgroup label="ব্যাচ অনুযায়ী">' + o.batches.map(function (b) { return '<option value="b:' + esc(b.id) + '">' + esc(b.name) + '</option>'; }).join('') + '</optgroup>'
              + '<optgroup label="কোর্স অনুযায়ী">' + o.courses.map(function (c) { return '<option value="c:' + esc(c.id) + '">' + esc(c.title) + '</option>'; }).join('') + '</optgroup></select></label>'
              + '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="pin" style="width:auto"><span style="margin:0">তালিকার উপরে পিন করুন</span></label>'
              + schedFields()
              + '<button type="submit" class="rb f"><span>সংরক্ষণ করুন</span></button>'
              + '</form>', function (box) {
                let f = $('#f-nt', box);
                f.text.value = a.text; f.to.value = cur; f.pin.checked = !!a.pinned;
                bindSched(box);
                if (f.sch && a.sched && a.pat) { f.sch.checked = true; f.schat.value = locIso(a.pat); $('#sch-w', box).style.display = ''; }
                f.onsubmit = function (ev) {
                  ev.preventDefault();
                  let t = f.text.value.trim(), to = f.to.value, b = f.querySelector('button[type=submit]'), sc = readSched(f);
                  if (!t) return toast('নোটিশের বার্তা লিখুন');
                  if (sc.err) return toast(sc.err);
                  let row = { text: t, course_id: to.slice(0, 2) === 'c:' ? to.slice(2) : null, batch_id: to.slice(0, 2) === 'b:' ? to.slice(2) : null, pinned: f.pin.checked };
                  if (sc.at) row.publish_at = sc.at; else if (sc.off && a.sched) row.publish_at = new Date().toISOString();
                  b.disabled = true;
                  api('PATCH', '/rest/v1/announcements?id=eq.' + encodeURIComponent(a.id), row, 'return=minimal')
                    .then(function () { return loadNotices(); })
                    .then(function () { ctx.closeModal(); ctx.renderMain(); toast('নোটিশ আপডেট হয়েছে'); })
                    .catch(function (e) { b.disabled = false; fail(e); });
                };
              });
          }).catch(fail);
        };
        L.delNotice = function (idx) {
          let a = ctx.DB.announcements[idx]; if (!a || !a.id) return;
          ctx.confirmDelete(a.text.slice(0, 40), function () {
            api('DELETE', '/rest/v1/announcements?id=eq.' + encodeURIComponent(a.id), null, 'return=minimal')
              .then(function () { return loadNotices(); }).then(function () { ctx.renderMain(); toast('নোটিশ মুছে ফেলা হয়েছে'); }).catch(fail);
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
          if (mod === 'marketing' && ctx.DB && (force || (!L.nl && !L.nerr))) {
            L.nl = loadNotices().catch(function (e) { L.nerr = true; fail(e); }).then(function () { if (typeof ctx.updateNotifDot === 'function') ctx.updateNotifDot(); if (ctx.curMod === 'marketing') ctx.renderMain(); });
          }
          if (mod === 'publish' && (force || (!L.pub && !L.perr))) {
            L.perr = false; loadPub().catch(function () { L.perr = true; }).then(function () { if (ctx.curMod === 'publish') ctx.renderMain(); });
          }
        };
        function lecs(c) { let a = []; (c.subjects || []).forEach(function (s) { (s.chapters || []).forEach(function (ch) { (ch.lectures || []).forEach(function (l) { a.push(l); }); }); }); return a; }
        function badge(ok, a, b) { return '<span class="st-bd' + (ok ? '' : ' pend') + '">' + (ok ? a : b) + '</span>'; }
        function btn(kind, id, to, on2, extra) {
          return '<button type="button" class="abtn sm ' + (on2 ? 'warn' : 'ok') + '" data-pub="' + kind + '" data-id="' + esc(id) + '" data-to="' + to + '"' + (extra || '') + '>' + (on2 ? 'ড্রাফটে নিন' : 'পাবলিশ করুন') + '</button>';
        }
        L.render = function () {
          let hd = '<div class="pg-hd"><div><h2>পাবলিশ ও ড্রাফট</h2><p>কোনটা শিক্ষার্থী ও পাবলিক সাইটে দেখা যাবে তা এখান থেকে ঠিক করুন। শিক্ষার্থী শুধু পাবলিশড কোর্সের, পাবলিশড ও আনলকড লেকচার দেখে।</p></div></div>';
          if (!on || !SS) return hd + '<section class="g-card"><p>এই পেজ চালাতে অ্যাডমিন ফাইলে SMC_CONFIG (url ও anonKey) বসিয়ে অ্যাডমিন ইমেইলে লগইন করুন।</p></section>';
          if (L.perr) return hd + '<section class="g-card"><p>তথ্য লোড করা যায়নি।</p><button type="button" class="abtn sm" data-pub="reload">আবার চেষ্টা করুন</button></section>';
          if (!L.pub) return hd + '<section class="g-card"><p>লোড হচ্ছে…</p></section>';
          let h = hd + '<section class="g-card"><div class="g-card-h"><h3><svg><use href="#i-cap"/></svg>কোর্স ও লেকচার</h3></div><div style="display:grid;gap:12px">';
          h += L.pub.courses.map(function (c) {
            let ls = lecs(c), pubd = ls.filter(function (l) { return l.status === 'published'; }).length, isP = c.status === 'published';
            return '<div style="padding:15px;border-radius:20px;border:1px solid var(--ln)">'
              + '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><div><b style="font-size:16px">' + esc(c.title) + '</b>'
              + '<small style="display:block;color:var(--mu)">' + esc((c.batch && c.batch.name) || 'ব্যাচ নেই') + ' · লেকচার ' + bn(pubd) + '/' + bn(ls.length) + ' পাবলিশড</small></div>'
              + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' + (ls.length > pubd ? '<button type="button" class="abtn sm ok" data-pub="cdrafts" data-id="' + esc(c.id) + '" data-to="published">সব ড্রাফট লেকচার পাবলিশ (' + bn(ls.length - pubd) + ')</button>' : '') + badge(isP, 'পাবলিশড', 'ড্রাফট') + btn('course', c.id, isP ? 'draft' : 'published', isP) + '</div></div>'
              + '<details data-c="' + esc(c.id) + '"' + (L.open[c.id] ? ' open' : '') + ' style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">লেকচার তালিকা</summary>'
              + ((c.subjects || []).length ? (c.subjects || []).map(function (s) {
                return '<div style="margin:12px 0 0"><b>' + esc(s.title) + '</b>' + (s.chapters || []).map(function (ch) {
                  let drafts = (ch.lectures || []).filter(function (l) { return l.status !== 'published'; }).length;
                  return '<div style="margin:8px 0 0 12px"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span>' + esc(ch.title) + '</span>'
                    + (drafts ? '<button type="button" class="abtn sm ok" data-pub="chap" data-id="' + esc(ch.id) + '" data-to="published">সব ড্রাফট পাবলিশ (' + bn(drafts) + ')</button>' : '') + '</div>'
                    + ((ch.lectures || []).length ? (ch.lectures || []).map(function (l) {
                      let isL = l.status === 'published', lock = l.unlock_at && new Date(l.unlock_at) > new Date();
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
            let isL = x.status === 'live';
            return '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;padding:12px 15px;border-radius:16px;border:1px solid var(--ln)"><div><b>' + esc(x.title) + '</b><small style="display:block;color:var(--mu)">' + (x.kind === 'public' ? 'পাবলিক' : 'কোর্স এক্সাম') + '</small></div>'
              + '<div style="display:flex;gap:8px;align-items:center">' + badge(isL, 'চালু', 'ড্রাফট') + btn('exam', x.id, isL ? 'draft' : 'live', isL) + '</div></div>';
          }).join('') || '<p>কোনো এক্সাম নেই</p>';
          return h + '</div></section>';
        };
        function patch(table, filter, status) {
          return api('PATCH', '/rest/v1/' + table + '?' + filter, { status: status }, 'return=minimal');
        }
        function findLec(id) { let r = null; L.pub.courses.forEach(function (c) { lecs(c).forEach(function (l) { if (l.id === id) r = l; }); }); return r; }
        L.click = function (e) {
          let b = e.target.closest && e.target.closest('[data-pub]'); if (!b) return;
          let k = b.dataset.pub, id = b.dataset.id, to = b.dataset.to;
          if (k === 'reload') { L.touch('publish', true); ctx.renderMain(); return; }
          if (!L.pub || L.busy) return;
          if (k === 'unlock') { let ul = findLec(id); if (ul) unlockModal(ul); return; }
          if (k === 'cdrafts') {
            let cc = L.pub.courses.filter(function (x) { return x.id === id; })[0]; if (!cc) return;
            let dr = lecs(cc).filter(function (x) { return x.status !== 'published'; });
            if (!dr.length) return;
            return confirmDelete2('“' + cc.title + '” কোর্সের ' + bn(dr.length) + 'টি ড্রাফট লেকচার পাবলিশ হবে। নিশ্চিত?', function () {
              L.busy = true;
              patch('lectures', 'id=in.(' + dr.map(function (x) { return encodeURIComponent(x.id); }).join(',') + ')', 'published')
                .then(function () { dr.forEach(function (x) { x.status = 'published'; }); ctx.renderMain(); toast('সব ড্রাফট লেকচার পাবলিশ হয়েছে'); })
                .catch(fail).then(function () { L.busy = false; });
            });
          }
          let run = function (p, done) { L.busy = true; p.then(function () { done(); ctx.renderMain(); toast(to === 'draft' ? 'ড্রাফটে নেওয়া হয়েছে' : 'পাবলিশ হয়েছে'); }).catch(fail).then(function () { L.busy = false; }); };
          if (k === 'course') {
            let c = L.pub.courses.filter(function (x) { return x.id === id; })[0]; if (!c) return;
            let go = function () { run(patch('courses', 'id=eq.' + encodeURIComponent(id), to), function () { c.status = to; }); };
            if (to === 'draft') return confirmDelete2('“' + c.title + '” ড্রাফটে নিলে পাবলিক সাইট ও ভর্তি হওয়া শিক্ষার্থীদের কাছ থেকেও কোর্সটি সরে যাবে। নিশ্চিত?', go);
            if (!lecs(c).some(function (l) { return l.status === 'published'; })) return confirmDelete2('এই কোর্সে এখনো কোনো পাবলিশড লেকচার নেই। তবুও পাবলিশ করবেন?', go);
            return go();
          }
          if (k === 'lec') { let l = findLec(id); if (l) run(patch('lectures', 'id=eq.' + encodeURIComponent(id), to), function () { l.status = to; }); }
          else if (k === 'chap') {
            run(patch('lectures', 'chapter_id=eq.' + encodeURIComponent(id) + '&status=eq.draft', 'published'), function () {
              L.pub.courses.forEach(function (c) { (c.subjects || []).forEach(function (s) { (s.chapters || []).forEach(function (ch) { if (ch.id === id) (ch.lectures || []).forEach(function (x) { x.status = 'published'; }); }); }); });
            });
          }
          else if (k === 'exam') { let x = L.pub.exams.filter(function (q) { return q.id === id; })[0]; if (x) run(patch('exams', 'id=eq.' + encodeURIComponent(id), to), function () { x.status = to; }); }
        };
        function locIso(x) { return ctx.dhakaLocal(x); } /* prefill the datetime-local box in Dhaka time, not the admin's device timezone */
        function unlockModal(l) {
          ctx.openModal('আনলক সময়: ' + l.title, ''
            + '<p style="margin:0 0 12px;color:var(--mu);font-size:14px">এই সময়ের আগে শিক্ষার্থীরা লেকচারটি দেখতে পাবে না (লেকচার পাবলিশড থাকলেও)। ফাঁকা রাখলে সাথে সাথে খোলা থাকবে।</p>'
            + '<label class="fld"><span>আনলকের তারিখ ও সময়</span><input type="datetime-local" id="ul-at"></label>'
            + '<div style="display:flex;gap:10px"><button type="button" class="abtn" style="flex:1" id="ul-clr">সময় সরান</button><button type="button" class="rb f" style="flex:1" id="ul-ok"><span>সংরক্ষণ</span></button></div>',
            function (box) {
              let inp = $('#ul-at', box); if (l.unlock_at) inp.value = locIso(l.unlock_at);
              let save = function (val) {
                L.busy = true;
                api('PATCH', '/rest/v1/lectures?id=eq.' + encodeURIComponent(l.id), { unlock_at: val }, 'return=minimal')
                  .then(function () { l.unlock_at = val; ctx.closeModal(); ctx.renderMain(); toast(val ? 'আনলক সময় সংরক্ষিত হয়েছে' : 'আনলক সময় সরানো হয়েছে'); })
                  .catch(fail).then(function () { L.busy = false; });
              };
              $('#ul-ok', box).onclick = function () { if (!inp.value) return toast('তারিখ ও সময় বেছে নিন'); save(ctx.dhakaIso(inp.value)); };
              $('#ul-clr', box).onclick = function () { save(null); };
            });
        }
        function confirmDelete2(msg, ok) {
          ctx.openModal('নিশ্চিত করুন', '<p style="margin:0 0 20px;font-size:15.5px">' + esc(msg) + '</p><div style="display:flex;gap:10px"><button type="button" class="abtn" style="flex:1" id="cf2-no">বাতিল</button><button type="button" class="rb f" style="flex:1" id="cf2-ok"><span>হ্যাঁ, এগিয়ে যান</span></button></div>', function (box) {
            $('#cf2-no', box).onclick = ctx.closeModal; $('#cf2-ok', box).onclick = function () { ctx.closeModal(); ok(); };
          });
        }
        L.bind = function () {
          let pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', L.click);
          pg.addEventListener('toggle', function (e) { let d = e.target; if (d && d.dataset && d.dataset.c) L.open[d.dataset.c] = d.open; }, true);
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
  ctx.SMCL = SMCL;
  ctx.saveSetting = saveSetting;
  return SMCL;
}
