// Site Content Sync (SMCC), Course Orders (SMCO), Payment Gateway (SMCGP), Coupons, Students, Overview Stats & Dashboard Controls (SMCD)
import { $, $$, bn, esc, toEnNum, toast, errMsg, savedToast, getInitialState, STORAGE_KEY, ctx } from '../core/helpers.js?v=40';

export function initContentOrdersModule() {
      /* ===== Step 1-2: site content sync (Supabase) =====
         After admin login: loads settings, courses, books, teachers, marathons and the weekly routine
         from Supabase, and saves every later edit back. Inactive while SMC_CONFIG is empty.
         Safety: nothing is pushed until the first load succeeds; a table that is empty on the server
         keeps the local data and uploads it (first-run seed); courses are never hard-deleted. */
      let SMCC = (function () {
        let X = { ready: false, busy: false, again: false, timer: null }, snap = {}, base = {}, rs = {}, batches = [], hasExtra = false; /* hasExtra: server has the step9 columns */
        let UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, HEX = /^#[0-9a-fA-F]{3,8}$/;
        function api(m, p, b, pref) { return ctx.SMCL.api(m, p, b, pref); }
        function str(v) { return v == null ? '' : String(v); }
        function num(v, d) { let n = Number(toEnNum(v)); return isFinite(n) ? n : (d || 0); }
        function enc(v) { return encodeURIComponent(v); }
        function cx() { return ctx.DB.content || (ctx.DB.content = {}); }
        let CKEYS = ['why', 'steps', 'home_faq', 'faq_general', 'about', 'privacy', 'terms', 'refund'];
        function contentRows() {
          let C = cx(), out = [];
          CKEYS.forEach(function (k) { if (C[k] != null) out.push({ key: 'pub.' + k, v: C[k] }); });
          out.push({ key: 'pub.chat_qa', v: (ctx.DB.chatQA || []).map(function (x) { return [str(x.q), str(x.a)]; }) });
          if (ctx.DB.chatMeta) { /* v17.2 */
            if (str(ctx.DB.chatMeta.welcome)) out.push({ key: 'pub.chat_welcome', v: str(ctx.DB.chatMeta.welcome) });
            if (str(ctx.DB.chatMeta.fallback)) out.push({ key: 'pub.chat_fallback', v: str(ctx.DB.chatMeta.fallback) });
          }
          return out;
        }
        function batchOf(chips) { let n = (chips || [])[0]; return batches.filter(function (b) { return b.name === n; })[0] || null; }

 /* --- one spec per table: how to turn admin rows into table rows and back --- */
        let T = {
          books: {
            pk: 'id', list: function () { return ctx.DB.books; },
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
            pk: 'id', uuid: true, list: function () { return ctx.DB.teachers; },
            row: function (x, i) { return { id: x.id, name: str(x.name), role: str(x.role), bio: str(x.bio), avatar_url: str(x.avatar) || null, color: str(x.color) || null, sort: i + 1 }; },
            from: function (r, o) { return { id: r.id, init: str(r.name).charAt(0), name: r.name, role: str(r.role), bio: str(r.bio), avatar: str(r.avatar_url), color: str(r.color), courses: (o && o.courses) || '' }; }
          },
          marathons: {
            pk: 'id', uuid: true, list: function () { return ctx.DB.marathons; },
            row: function (x, i) { return { id: x.id, title: str(x.title), descr: str(x.desc), when_label: str(x.date), teacher: str(x.teacher), sort: i + 1, active: true }; },
            from: function (r) { return { id: r.id, title: r.title, desc: str(r.descr), date: str(r.when_label), teacher: str(r.teacher) }; }
          },
          courses: {
            pk: 'id', noDelete: true, list: function () { return ctx.COURSES; },
            row: function (x, i) {
              let b = batchOf(x.chips), bs = base[x.id] || {};
              let r = {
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
              o = o || {}; if ('lectures_count' in r) hasExtra = true; let oldB = {}; (o.bundles || []).forEach(function (q) { oldB[q.code] = q; });
              base[r.id] = { en: r.enrolled_offset, rate: r.rating_seed == null ? 0 : Number(r.rating_seed), reviews: r.reviews_seed };
              let subs = (r.subjects || []).slice().sort(function (a, b) { return a.sort - b.sort; });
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
          let t = T[name], out = {};
          t.list().forEach(function (x, i) { let r = t.row(x, i); if (r) out[r[t.pk]] = { row: r, src: x }; });
          return out;
        }
        function fresh() { let o = {}; Object.keys(T).forEach(function (n) { let m = rowsOf(n), s = {}; Object.keys(m).forEach(function (k) { s[k] = JSON.stringify(m[k].row); }); o[n] = s; }); return o; }

        function mapCourses(rows) {
          let old = {}; ctx.COURSES.forEach(function (o) { old[o.id] = o; });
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
            let empty = {}, S = ctx.DB.site = ctx.DB.site || {}; rs = {};
            (r[0] || []).forEach(function (x) { rs[x.key.slice(4)] = x.value; });
            batches = (r[1] || []).map(function (b) { return { id: b.id, name: b.name }; }); let C0 = cx();
            CKEYS.forEach(function (k) { if (rs[k] != null) C0[k] = rs[k]; });
            if (Array.isArray(rs.chat_qa) && rs.chat_qa.length) ctx.DB.chatQA = rs.chat_qa.map(function (p) { return { q: str(p[0]), a: str(p[1]) }; });
            if (rs.chat_welcome != null || rs.chat_fallback != null) ctx.DB.chatMeta = { welcome: str(rs.chat_welcome == null ? '' : rs.chat_welcome), fallback: str(rs.chat_fallback == null ? '' : rs.chat_fallback) }; /* v17.2 */
            if ((r[7] || []).length) C0.testimonials = r[7].map(T.testimonials.from); else empty.testimonials = true;
            if ((r[1] || []).length) C0.batches = r[1].map(T.batches.from); else empty.batches = true;
            let H = rs.home, C = rs.contact;
            if (H) {
              S.eyebrow = str(H.eyebrow); S.heroTitle = str(H.heroTitle); S.heroSub = str(H.heroSub); S.ctaPrimary = str(H.ctaPrimary); S.ctaSecondary = str(H.ctaSecondary);
              let st = H.stats || []; if (st[0]) S.statRating = str(st[0].v); if (st[1]) S.statEnrolled = str(st[1].v); if (st[2]) S.statDuration = str(st[2].v);
            }
            else { empty.site_settings = true; S.statRating = ''; S.statEnrolled = ''; S.statDuration = ''; }
            if (C) {
              S.phone = str(C.phone); S.whatsapp = str(C.whatsapp); S.email = str(C.email); S.address = str(C.address); S.fb = str(C.facebook); S.yt = str(C.youtube); S.ig = str(C.instagram); S.tt = str(C.tiktok); S.appStore = str(C.appStore); S.playStore = str(C.playStore); S.telegram = str(C.telegram); S.footerText = str(C.footerText); S.copyright = str(C.copyright);
              S.shipInside = Number(C.shipInside) || 60; S.shipOutside = Number(C.shipOutside) || 120;
            } /* PF-A1: delivery charges now live on the server too */
            else { S.phone = ''; S.whatsapp = ''; } /* nothing saved on the server yet: show nothing */
            function swap(name, rows, key) {
              if (!rows || !rows.length) { empty[name] = true; return; }
              let old = {}; ctx.DB[key].forEach(function (o) { old[o.id] = o; });
              ctx.DB[key] = rows.map(function (x) { return T[name].from(x, old[x.id]); });
            }
            swap('teachers', r[2], 'teachers'); swap('marathons', r[3], 'marathons'); swap('books', r[4], 'books'); ctx.COURSES = mapCourses(r[6]);
            if (r[5] && r[5].length) {
              let D = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'];
              ctx.DB.routine = r[5].map(function (x) { return { dayIdx: x.day_idx, day: D[x.day_idx] || '', time: str(x.time_label), subject: str(x.subject), type: str(x.kind), teacher: str(x.teacher), link: str(x.live_url) }; });
              X.rt = JSON.stringify(routineRows());
            } else X.rt = '';
            snap = fresh(); /* an empty server table stays empty: nothing is uploaded until the admin adds or edits something */
            persistLocal();
            X.ready = true; ctx.renderSidebar(); ctx.renderMain();
            return X.push();
          }).catch(function (e) { X.ready = false; X.err = true; ctx.renderMain(); toast('সার্ভার থেকে ওয়েবসাইটের তথ্য লোড করা যায়নি — পেজ রিফ্রেশ করে আবার লগইন করুন', 'error'); });
        };

 /* website content editors (About, Why, Steps, FAQ, testimonials, batches) */
        let ICONS = [['mi-board', 'বোর্ড'], ['mi-laptop', 'ল্যাপটপ'], ['mi-pen', 'কলম'], ['mi-book', 'বই'], ['mi-cap', 'ক্যাপ'], ['mi-calc', 'ক্যালকুলেটর'], ['mi-star', 'তারা'], ['mi-info', 'তথ্য'], ['mi-call', 'ফোন'], ['mi-cal', 'ক্যালেন্ডার'], ['fi', 'ফাইল'], ['us', 'সাপোর্ট']];
        let DEF = {
          why: { t: '“কেন আমরা” কার্ড', d: 'হোমপেজের সুবিধা-তালিকা', f: [['icon', 'আইকন', 'select'], ['title', 'শিরোনাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { icon: 'mi-board', title: '', text: '' }, get: function () { return cx().why || []; }, set: function (a) { cx().why = a; } },
          steps: { t: 'ভর্তির ধাপ', d: 'হোমপেজের “কীভাবে শুরু করবে”', f: [['title', 'ধাপের নাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { title: '', text: '' }, get: function () { return cx().steps || []; }, set: function (a) { cx().steps = a; } },
          home_faq: { t: 'হোমপেজ FAQ', d: 'হোমপেজের প্রশ্ন-উত্তর', pair: 1, f: [['q', 'প্রশ্ন', 'input'], ['a', 'উত্তর', 'textarea']], blank: { q: '', a: '' }, get: function () { return cx().home_faq || []; }, set: function (a) { cx().home_faq = a; } },
          faq_general: { t: 'সাধারণ FAQ', d: 'কোর্স পেজের সাধারণ প্রশ্ন-উত্তর', pair: 1, f: [['q', 'প্রশ্ন', 'input'], ['a', 'উত্তর', 'textarea']], blank: { q: '', a: '' }, get: function () { return cx().faq_general || []; }, set: function (a) { cx().faq_general = a; } },
          offers: { t: 'অ্যাবাউট: আমরা যা দিই', d: 'অ্যাবাউট পেজের সেবা-তালিকা', f: [['icon', 'আইকন', 'select'], ['title', 'শিরোনাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { icon: 'mi-board', title: '', text: '' }, get: function () { return (cx().about || {}).offers || []; }, set: function (a) { let C = cx(); C.about = C.about || {}; C.about.offers = a; } },
          how: { t: 'অ্যাবাউট: কীভাবে কাজ করে', d: 'অ্যাবাউট পেজের ধাপ', f: [['title', 'ধাপের নাম', 'input'], ['text', 'বর্ণনা', 'textarea']], blank: { title: '', text: '' }, get: function () { return (cx().about || {}).how || []; }, set: function (a) { let C = cx(); C.about = C.about || {}; C.about.how = a; } },
          testimonials: { t: 'শিক্ষার্থীর মতামত', d: 'অ্যাবাউট পেজের রিভিউ', f: [['name', 'নাম', 'input'], ['badge', 'ক্লাস / ব্যাচ', 'input'], ['quote', 'মতামত', 'textarea']], blank: { name: '', badge: '', quote: '' }, req: 'name', get: function () { return cx().testimonials || []; }, set: function (a) { cx().testimonials = a; } },
 /* v17.2: the legal pages are editable content now (footer links open them on the site) */
          privacy: { t: 'প্রাইভেসি পলিসি', d: 'ফুটারের “Privacy Policy” পেজের লেখা — প্যারাগ্রাফ আলাদা করতে নতুন লাইনে লিখুন', f: [['body', 'পলিসির লেখা', 'textarea']], blank: { body: '' }, req: 'body', get: function () { let v = cx().privacy; return (v == null || str(v) === '') ? [] : [{ body: str(v) }]; }, set: function (a) { cx().privacy = str((a && a[0] && a[0].body) || '').trim(); } },
          terms: { t: 'শর্তাবলি (Terms & Conditions)', d: 'ফুটারের “Terms & Conditions” পেজের লেখা', f: [['body', 'শর্তাবলির লেখা', 'textarea']], blank: { body: '' }, req: 'body', get: function () { let v = cx().terms; return (v == null || str(v) === '') ? [] : [{ body: str(v) }]; }, set: function (a) { cx().terms = str((a && a[0] && a[0].body) || '').trim(); } },
          refund: { t: 'রিফান্ড পলিসি', d: 'ফুটারের “Refund Policy” পেজের লেখা', f: [['body', 'রিফান্ড পলিসির লেখা', 'textarea']], blank: { body: '' }, req: 'body', get: function () { let v = cx().refund; return (v == null || str(v) === '') ? [] : [{ body: str(v) }]; }, set: function (a) { cx().refund = str((a && a[0] && a[0].body) || '').trim(); } },
          batches: { t: 'ব্যাচ তালিকা', d: 'কোর্সের ক্লাস / ব্যাচ — এখানে যোগ, বাদ বা নাম বদল করুন; সাইটের সব ড্রপডাউন এখান থেকেই আসে', f: [['name', 'ব্যাচের নাম', 'input'], ['active', 'চালু', 'check']], blank: { name: '', active: true }, req: 'name', uniq: 'name', note: 'মুছে দিলে ওই ব্যাচের কোর্সগুলো ব্যাচবিহীন হয়ে যাবে।', get: function () { return cx().batches || []; }, set: function (a) { cx().batches = a; } }
        };
        function deep(o) { return JSON.parse(JSON.stringify(o)); }
        function toItems(def) { return def.get().map(function (x) { return def.pair ? { q: str(x[0]), a: str(x[1]) } : deep(x); }); }
        function fieldHtml(f, v, i) {
          let n = 'f' + i + '_' + f[0];
          if (f[2] === 'select') {
            let o = ICONS.slice(); if (v && !o.some(function (x) { return x[0] === v; })) o.push([v, v]);
            return '<label class="fld"><span>' + f[1] + '</span><select name="' + n + '">' + o.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === v ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
          }
          if (f[2] === 'check') return '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="' + n + '"' + (v ? ' checked' : '') + ' style="width:auto"><span style="margin:0">' + f[1] + '</span></label>';
          if (f[2] === 'textarea') return '<label class="fld"><span>' + f[1] + '</span><textarea name="' + n + '" rows="3">' + esc(v) + '</textarea></label>';
          return '<label class="fld"><span>' + f[1] + '</span><input name="' + n + '" value="' + esc(v) + '"></label>';
        }
        X.editList = function (key) {
          let def = DEF[key], arr = toItems(def);
          function read(box) {
            arr.forEach(function (it, i) { def.f.forEach(function (f) { let el = box.querySelector('[name="f' + i + '_' + f[0] + '"]'); if (el) it[f[0]] = f[2] === 'check' ? el.checked : el.value; }); });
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
          ctx.openModal(def.t, '<div id="cx-box"></div>', function () {
            let box = document.getElementById('cx-box'); draw(box);
            box.onclick = function (e) {
              let b = e.target.closest('[data-m]'); if (!b) return; let m = b.dataset.m, i = Number(b.dataset.i);
              read(box);
              if (m === 'add') { arr.push(deep(def.blank)); draw(box); }
              else if (m === 'rm') { arr.splice(i, 1); draw(box); }
              else if (m === 'up' && i > 0) { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); draw(box); }
              else if (m === 'dn' && i < arr.length - 1) { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); draw(box); }
              else if (m === 'save') {
                let req = def.req || def.f[0][0];
                let out = arr.filter(function (it) { return str(it[req]).trim(); }).map(function (it) { let o = {}; Object.keys(it).forEach(function (k) { o[k] = typeof it[k] === 'string' ? it[k].trim() : it[k]; }); return o; });
                if (def.uniq) { let seen = {}; for (let q = 0; q < out.length; q++) { let u = out[q][def.uniq].toLowerCase(); if (seen[u]) return toast('“' + out[q][def.uniq] + '” আগেই আছে'); seen[u] = 1; } }
                def.set(def.pair ? out.map(function (o) { return [o.q, o.a]; }) : out);
                saveDB(); ctx.closeModal(); ctx.renderMain(); savedToast('সেভ হয়েছে');
              }
            };
          });
        };
        X.editAbout = function () {
          let A = cx().about || {}, mi = A.mission || {}, vi = A.vision || {}, qu = A.quote || {};
          function t(n, l, v) { return '<label class="fld"><span>' + l + '</span><input name="' + n + '" value="' + esc(v) + '"></label>'; }
          function a(n, l, v, r) { return '<label class="fld"><span>' + l + '</span><textarea name="' + n + '" rows="' + (r || 3) + '">' + esc(v) + '</textarea></label>'; }
          ctx.openModal('অ্যাবাউট পেজ', '<form id="f-ab">' + t('ht', 'হিরো শিরোনাম', A.heroTitle) + a('hs', 'হিরো সাব-টেক্সট', A.heroSub)
            + a('st', 'আমাদের গল্প (প্রতি অনুচ্ছেদের মাঝে একটি ফাঁকা লাইন)', (A.story || []).join('\n\n'), 8)
            + a('qt', 'উদ্ধৃতি', qu.text, 2) + t('qc', 'উদ্ধৃতির নাম', qu.cite)
            + t('mt', 'মিশনের শিরোনাম', mi.title) + a('mx', 'মিশনের বর্ণনা', mi.text, 2) + t('vt', 'ভিশনের শিরোনাম', vi.title) + a('vx', 'ভিশনের বর্ণনা', vi.text, 2)
            + '<p style="color:var(--mu);font-size:13px">“আমরা যা দিই” ও “কীভাবে কাজ করে” আলাদা কার্ডে এডিট হবে।</p>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button></form>', function (box) {
              $('#f-ab', box).onsubmit = function (e) {
                e.preventDefault(); let f = e.target, C = cx(), o = C.about || {};
                o.heroTitle = f.ht.value.trim(); o.heroSub = f.hs.value.trim();
                o.story = f.st.value.split(/\n\s*\n/).map(function (s) { return s.trim(); }).filter(Boolean);
                o.quote = { text: f.qt.value.trim(), cite: f.qc.value.trim() };
                o.mission = { title: f.mt.value.trim(), text: f.mx.value.trim() }; o.vision = { title: f.vt.value.trim(), text: f.vx.value.trim() };
                C.about = o; saveDB(); ctx.closeModal(); ctx.renderMain(); savedToast('অ্যাবাউট পেজ সেভ হয়েছে');
              };
            });
        };
        X.render = function () {
          let hd = '<div class="pg-hd"><div><h2>ওয়েবসাইট কনটেন্ট</h2><p>হোম ও অ্যাবাউট পেজের লেখা, FAQ, শিক্ষার্থীর মতামত ও ব্যাচ তালিকা এখান থেকে বদলান। সেভ করলে পাবলিক সাইটে চলে যায়।</p></div></div>';
          if (!ctx.SMCL.on) return hd + '<section class="g-card"><p>এই পেজ চালাতে SMC_CONFIG বসিয়ে অ্যাডমিন Google অ্যাকাউন্টে লগইন করুন।</p></section>';
          if (!X.ready) return hd + '<section class="g-card"><p>' + (X.err ? 'তথ্য লোড করা যায়নি।</p><button type="button" class="abtn sm" data-cx="reload">আবার চেষ্টা করুন</button>' : 'লোড হচ্ছে…</p>') + '</section>';
          let A = cx().about || {};
          function card(k, n, label) { let d = DEF[k]; return '<div class="g-card hov" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><b style="font-size:16px">' + esc(d.t) + '</b><small style="display:block;color:var(--mu)">' + esc(d.d) + ' · ' + bn(n) + ' টি</small></div><button type="button" class="abtn sm" data-cx="' + k + '"><svg><use href="#i-edit"/></svg>এডিট</button></div>'; }
          return hd + '<div style="display:grid;gap:12px">'
            + '<div class="g-card hov" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><b style="font-size:16px">অ্যাবাউট পেজ</b><small style="display:block;color:var(--mu)">' + esc(A.heroTitle || 'এখনো কিছু নেই') + '</small></div><button type="button" class="abtn sm" data-cx="about"><svg><use href="#i-edit"/></svg>এডিট</button></div>'
            + ['offers', 'how', 'why', 'steps', 'home_faq', 'faq_general', 'testimonials', 'batches', 'privacy', 'terms', 'refund'].map(function (k) { return card(k, DEF[k].get().length); }).join('')
            + '<div class="g-card"><small style="color:var(--mu)">চ্যাটবটের প্রশ্ন-উত্তর “কুপন ও নোটিশ” পেজ থেকে এডিট হয় এবং এখন সার্ভারে সেভ হয়।</small></div></div>';
        };
        X.bind = function () {
          let pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', function (e) {
            let b = e.target.closest && e.target.closest('[data-cx]'); if (!b || ctx.curMod !== 'content') return;
            if (b.dataset.cx === 'reload') { X.pull(); return; }
            if (b.dataset.cx === 'about') X.editAbout(); else X.editList(b.dataset.cx);
          });
        };

        X.reset = function () {
          X.ready = false; clearTimeout(X.timer); snap = {}; base = {}; rs = {}; ctx.COURSES = []; Object.assign(ctx.DB, blankServerState());
        };

 /* save to the server (debounced) */
        function routineRows() { return ctx.DB.routine.map(function (x, i) { return { course_id: null, day_idx: num(x.dayIdx), time_label: str(x.time), subject: str(x.subject), kind: str(x.type), teacher: str(x.teacher), live_url: str(x.link) || null, sort: i + 1 }; }); }
        function pushTable(name) {
          let t = T[name], cur = rowsOf(name), s = snap[name] || (snap[name] = {}), jobs = [], failed = false;
          Object.keys(cur).forEach(function (k) {
            let j = JSON.stringify(cur[k].row); if (s[k] === j) return;
            jobs.push(function () {
              let r = cur[k].row, src = cur[k].src, p;
              if (t.uuid && !UUID.test(str(r.id))) {
                let ins = Object.assign({}, r); delete ins.id;
                p = api('POST', '/rest/v1/' + name, ins, 'return=representation').then(function (d) { let nid = d && d[0] && d[0].id; if (nid) { src.id = nid; r.id = nid; delete s[k]; k = nid; } });
              } else p = api('POST', '/rest/v1/' + name + '?on_conflict=' + t.pk, r, 'resolution=merge-duplicates,return=minimal');
              return p.then(function () {
                if (name === 'courses') { let b = base[r.id] = base[r.id] || {}; if ('enrolled_offset' in r) b.en = src.en; if ('rating_seed' in r) b.rate = src.rate; if ('reviews_seed' in r) b.reviews = src.reviews; }
                let again = t.row(src, (r.sort || 1) - 1); s[k] = JSON.stringify(again || r);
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
          let rows = routineRows(), j = JSON.stringify(rows);
          if (j === X.rt) return Promise.resolve();
          return api('DELETE', '/rest/v1/routine_items?course_id=is.null', null, 'return=minimal').then(function () {
            return rows.length ? api('POST', '/rest/v1/routine_items', rows, 'return=minimal') : null;
          }).then(function () { X.rt = j; });
        }
        function doPush() {
          let order = ['site_settings', 'batches', 'teachers', 'books', 'marathons', 'testimonials']; /* courses are saved explicitly via saveCourse */
          return order.reduce(function (p, n) { return p.then(function () { return pushTable(n); }); }, Promise.resolve())
            .then(pushRoutine)
            .then(function () { X.lastErr = null; return true; }, function (e) { X.lastErr = e; return false; });
        }
 /* Writes are serialised; resolves true/false only after the server has answered. quiet = caller shows its own toast. */
        X.push = function (quiet) {
          if (!X.ready) return Promise.resolve(true);
          let p = (X.chain || Promise.resolve()).then(doPush); X.chain = p;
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
            ctx.COURSES = mapCourses(r); ctx.renderSidebar(); ctx.renderMain(); return ctx.COURSES;
          });
        };
        X.saveCourse = function (o) {
          let i = ctx.COURSES.findIndex(function (x) { return x.id === o.id; });
          if (!X.ready) { toast('কোর্স সেভ করতে আগে অ্যাডমিন লগইন করুন', 'error'); return Promise.reject(new Error('not ready')); }
          let row = T.courses.row(o, i > -1 ? i : 0); if (i < 0) row.sort = 0;
          let doSave = function () {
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
              let fresh = (r || [])[0], mine = ctx.COURSES[i] && ctx.COURSES[i].ua;
              if (fresh && fresh.updated_at && mine && str(fresh.updated_at) !== str(mine)) {
                return new Promise(function (res) {
                  ctx.smcConfirm('এই কোর্সটি আপনার এডিটর খোলার পরে অন্য অ্যাডমিন সেভ করেছেন। আপনার কপি দিয়ে ওভাররাইট করবেন?',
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
              ctx.COURSES = ctx.COURSES.filter(function (x) { return x.id !== id; });
              ctx.renderSidebar();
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
      let SMCO = (function () {
        let O = { ready: false, err: false, busy: false, timer: null, sig: null, csig: null, n: 0, counts: null, q: '', off: 0, hasMore: false }; /* q/off = server search + paging */
        function str(v) { return v == null ? '' : String(v); }
        function from(r) {
          let t = new Date(r.created_at);
          return {
            id: r.id, type: r.type, item: str(r.item), student: str(r.student_name), phone: str(r.phone), dist: str(r.address), method: str(r.method),
            amount: Number(r.amount) || 0, date: t.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }), ts: t.getTime(), status: r.status, payment_status: r.payment_status || 'unpaid'
          };
        }
        O.load = function () {
          if (!ctx.SMCL.on || O.busy) return Promise.resolve();
          O.busy = true;
          /* ADM-02: server-side search + offset paging — no more silently invisible orders past row 500.
             O.q (search text) and O.off (0/500/1000...) are set from the orders toolbar. */
          let srch = String(O.q || '').trim().replace(/[(),"\\]/g, ' ').trim(), url2 = '/rest/v1/orders?select=*&order=created_at.desc&limit=500&offset=' + (O.off || 0);
          if (srch) url2 += '&or=(' + ['id', 'student_name', 'phone', 'item'].map(function (c) { return c + '.ilike.' + encodeURIComponent('*' + srch + '*'); }).join(',') + ')';
          return Promise.all([
            ctx.SMCL.api('GET', url2),
            ctx.SMCL.api('POST', '/rest/v1/rpc/admin_dashboard_counts', {}).then(function (c) { return c && c.ok ? c : null; }).catch(function () { return null; }) /* null until step11 SQL is run */
          ]).then(function (r) {
            let list = (r[0] || []).map(from), sig = list.map(function (o) { return o.id + ':' + o.status; }).join('|'), cs = JSON.stringify(r[1]);
            let first = O.sig === null, changed = sig !== O.sig || cs !== O.csig, prev = O.n;
            O.sig = sig; O.csig = cs; O.n = list.length; O.hasMore = list.length >= 500; O.counts = r[1]; O.ready = true; O.err = false; ctx.DB.orders = list;
            if (changed) {
              if (!first && list.length > prev) toast('নতুন অর্ডার এসেছে', 'info');
              updateMobileBadge(); ctx.renderSidebar();
              if (typeof SMCV !== 'undefined' && SMCV && !first) SMCV.load(); /* orders changed: refresh the overview chart / bars */
              if (ctx.curMod === 'orders' || ctx.curMod === 'overview') ctx.renderMain();
            }
          }).catch(function () { if (!O.ready) { O.err = true; if (ctx.curMod === 'payments' || ctx.curMod === 'orders') ctx.renderMain(); } }) /* polling failures stay silent; the next tick retries */
            .then(function () { O.busy = false; });
        };
        O.start = function () {
          if (!ctx.SMCL.on) return;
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
      let SMCGW = (function () {
        let G = { ready: false, err: '', busy: false, data: null };
        G.def = function () {
          return {
            id: true,
            numbers: { bkash: '', nagad: '', rocket: '' },
            enabled: { bKash: true, Nagad: true, Rocket: true },
            fx: 123, lang: 'bn', shop: 'Shafik Math Care', origins: []
          };
        };
        G.load = function () {
          if (!ctx.SMCL.on || G.busy) return Promise.resolve();
          G.busy = true;
          return ctx.SMCL.api('GET', '/rest/v1/gw_settings?select=*&id=eq.true').then(function (r) {
            let row = (r || [])[0];
            if (row) { G.data = Object.assign(G.def(), row); G.err = ''; }
            else { G.data = G.def(); G.err = 'gw_settings পাওয়া যায়নি — sql/step21_payment_gateway.sql চালালে এখান থেকে নম্বর সেভ হবে'; }
            G.ready = true;
          }).catch(function (e) {
            G.data = G.def(); G.ready = true;
            G.err = errMsg(e) + (e && (e.status === 404 || e.code === '42P01') ? ' (sql/step21_payment_gateway.sql চালানো হয়েছে কি?)' : '');
          }).then(function () { G.busy = false; if (ctx.curMod === 'settings') ctx.renderMain(); });
        };
        G.save = function (row) {
          return ctx.SMCL.api('POST', '/rest/v1/gw_settings?on_conflict=id', row, 'resolution=merge-duplicates,return=minimal');
        };
        G.start = function () { if (!ctx.SMCL.on) return; G.load(); };
        return G;
      })();
      let SMCGP = (function () {
        let P = { ready: false, err: '', busy: false, list: [], st: '', q: '' };
        P.pendingCount = function () { return (P.list || []).filter(function (x) { return x.status === 'pending'; }).length; }; /* st = status filter ('' = all, pending first) */
        function rpc(fn, body) { return ctx.SMCL.api('POST', '/rest/v1/rpc/' + fn, body); }
        function ordOf(p) { return p.order_id || (p.gw_intents || {}).order_id || ''; }
        function kindOf(p) { return p.kind || (p.gw_intents || {}).kind || 'course'; }
        P.load = function () {
          if (!ctx.SMCL.on || P.busy) return Promise.resolve();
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
            }).then(function () { P.busy = false; if (ctx.curMod === 'payments' || ctx.curMod === 'orders') ctx.renderMain(); });
        };
 /* the order behind a gateway payment: student, phone, course / book, status (from the order lists the panel already loaded) */
        P.order = function (p) {
          let oid = ordOf(p), o = (ctx.DB.orders || []).filter(function (x) { return x.id === oid; })[0];
          if (o) return { student: o.student, phone: o.phone, item: o.item, place: o.dist, status: o.status, label: ctx.ST_LBL[o.status] || o.status, paid: o.status === 'success' || o.status === 'shipped' };
          let b = (typeof ctx.SMCB !== 'undefined' && ctx.SMCB && ctx.SMCB.get) ? ctx.SMCB.get(oid) : null;
          if (b) return { student: b.name, phone: b.phone, item: (b.items || []).map(function (i) { return i.title; }).join(', ') || 'বই অর্ডার', place: b.district || '', status: b.status, label: ctx.ST_LBL[b.status] || b.status, paid: b.payment_status === 'paid' };
          if (p && (p.student_name || p.phone || p.item)) return { student: p.student_name || '', phone: p.phone || '', item: p.item || '', place: '', status: p.order_status || 'pending', label: ctx.ST_LBL[p.order_status] || p.order_status || '', paid: p.payment_status === 'paid' };
          return null;
        };
 /* fallback when step22 SQL is not run yet: approve / revert the order from the panel (same RPCs as the main table) */
        P.syncOrder = function (cur, st, was) {
          let oid = ordOf(cur), kind = kindOf(cur), call = null;
          if (!oid) return Promise.resolve({ ok: false, msg: 'অর্ডার আইডি পাওয়া যায়নি' });
          if (st === 'verified') {
            if (kind === 'book') {
              let b = ctx.SMCB.get(oid), body = { p_id: oid, p_pay_verified: true };
              if (!b || b.status === 'pending') body.p_status = 'confirmed';
              call = rpc('admin_update_book_order', body);
            } else call = rpc('admin_set_order_status', { p_order: oid, p_status: 'success' });
          } else if (was === 'verified') {
            if (kind === 'book') {
              let b2 = ctx.SMCB.get(oid), body2 = { p_id: oid, p_pay_verified: false };
              if (b2 && b2.status === 'confirmed') body2.p_status = 'pending';
              call = rpc('admin_update_book_order', body2);
            } else {
              let o = (ctx.DB.orders || []).filter(function (x) { return x.id === oid; })[0];
              call = (o && o.status === 'success') ? rpc('admin_set_order_status', { p_order: oid, p_status: 'pending' }) : Promise.resolve({ ok: true });
            }
          } else return Promise.resolve({ ok: true });
          return call.catch(function (e) { return { ok: false, msg: errMsg(e) }; });
        };
        P.set = function (st, id, btn) {
          let cur = P.list.filter(function (x) { return x.id === id; })[0] || {}, was = cur.status;
          if (btn) btn.disabled = true;
          rpc('gw_admin_set_payment', { p_id: id, p_status: st }).then(function (r) {
            if (!(r && r.ok)) { toast((r && (r.msg || r.error)) || 'সার্ভার অনুমোদন দেয়নি', 'error'); if (btn) btn.disabled = false; return; }
            toast(st === 'verified' ? 'পেমেন্ট ভেরিফাই হয়েছে — অর্ডার পেজ থেকে অর্ডার কনফার্ম করুন' : 'পেমেন্ট স্ট্যাটাস আপডেট হয়েছে');
            return Promise.all([P.load(), SMCO.load(), ctx.SMCB.load()]);
          }).catch(function (e) { toast(errMsg(e), 'error'); if (btn) btn.disabled = false; });
        };
 /* running payment number: the permanent pay_no from step44 when the server sends it, else oldest-loaded = 1 */
        P.nos = function () {
          let arr = (P.list || []).slice().sort(function (a, b) { return (new Date(a.created_at) - new Date(b.created_at)) || String(a.id).localeCompare(String(b.id)); }), m = {};
          arr.forEach(function (x, i) { m[x.id] = (x.pay_no != null && x.pay_no !== '' && !isNaN(Number(x.pay_no))) ? Number(x.pay_no) : i + 1; });
          return m;
        };
 /* the payment behind an order (verified first, else the newest) - shown on the order cards */
        P.byOrder = function (oid, nos) {
          if (!oid) return null;
          let hits = (P.list || []).filter(function (x) { return ordOf(x) === oid; });
          if (!hits.length) return null;
          hits.sort(function (a, b) { return (b.status === 'verified') - (a.status === 'verified') || (new Date(b.created_at) - new Date(a.created_at)); });
          let x = hits[0]; nos = nos || P.nos();
          return { no: nos[x.id], trx: x.trx, status: x.status, method: x.method };
        };
        P.start = function () { if (!ctx.SMCL.on) return; P.load(); };
        return P;
      })();
      /* SEC-08 helpers: values interpolated into CSS (style="...") must never be able to start a new
         declaration (;), close the block (}) or break out of a quoted url('...') — strip them. */
      function cssVal(v, isUrl) { return String(v == null ? '' : v).replace(isUrl ? /['"()\\;]/g : /[;}{\\]/g, ''); }
      /* DB-04 helpers: every datetime-local input is interpreted in Asia/Dhaka (+06:00) — the coupon
         expiry already worked this way; notice scheduling and lecture unlocks now match it. */
      function dhakaIso(v) {
        if (!v) return null;
        let s = String(v);
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) s += ':00+06:00';
        else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) s += '+06:00';
        let d = new Date(s);
        return isNaN(d.getTime()) ? null : d.toISOString();
      }
      function dhakaLocal(iso) {
        if (!iso) return '';
        let d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        try { return d.toLocaleString('sv-SE', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', 'T'); }
        catch (e) { return ''; }
      }
      function loadOrders() { return SMCO.load(); }
      function rpcOrder(fn, body, okMsg) {
        return ctx.SMCL.api('POST', '/rest/v1/rpc/' + fn, body).then(function (r) {
          if (r && r.ok) { if (okMsg) toast(okMsg); return loadOrders(); }
          toast((r && r.msg) || 'সার্ভার অনুমোদন দেয়নি', 'error'); ctx.renderMain();
        }).catch(function (e) {
          toast(errMsg(e) + (e && e.status === 404 ? ' (sql/step10_admin_orders.sql চালানো হয়েছে কি?)' : ''), 'error'); ctx.renderMain();
        });
      }
      async function approveOrder(id) { await rpcOrder('admin_approve_order', { p_order: id }, 'অনুমোদিত ✓'); }
      async function setOrderStatus(id, st) { await rpcOrder('admin_set_order_status', { p_order: id, p_status: st }, 'স্ট্যাটাস আপডেট হয়েছে'); }
      /* ===== Coupons (table: coupons, admin-only RLS; sql/step18_coupons_admin.sql) =====
         Live site: this list is read from and written to the server, nothing is kept in the browser.
       */
      let SMCK = (function () {
        let K = { ready: false, err: '', busy: false, noMin: false };
        function sel() { return 'code,percent,flat,' + (K.noMin ? '' : 'min_price,') + 'expires_at,max_uses,per_user,active,used'; }
        function money(n) { return '৳' + bn(n); }
        function from(r) {
          let pc = r.percent != null ? Number(r.percent) : 0, fl = r.flat != null ? Number(r.flat) : 0, parts = [];
          if (pc) parts.push(bn(pc) + '%'); if (fl) parts.push(money(fl));
          let exp = r.expires_at ? new Date(r.expires_at) : null, over = !!exp && exp.getTime() < Date.now();
          let expTxt = exp ? exp.toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' }) + (over ? ' (শেষ)' : '') : 'মেয়াদ নেই';
          let info = 'ব্যবহৃত: ' + bn(Number(r.used) || 0) + '/' + (r.max_uses == null ? 'সীমাহীন' : bn(Number(r.max_uses))) + ' বার'
            + ' · প্রতি স্টুডেন্ট ' + bn(Number(r.per_user) || 1) + ' বার · মেয়াদ: ' + expTxt
            + (Number(r.min_price) > 0 ? ' · ন্যূনতম ' + money(Number(r.min_price)) : '');
          return {
            code: r.code, type: pc ? 'pct' : 'flat', val: pc || fl, label: (parts.join(' + ') || '—') + ' ছাড়', info: info,
            used: Number(r.used) || 0, active: !!r.active
          };
        }
        K.load = function () {
          if (!ctx.SMCL.on || K.busy) return Promise.resolve();
          K.busy = true;
          return ctx.SMCL.api('GET', '/rest/v1/coupons?select=' + sel() + '&order=code.asc').then(function (r) {
            ctx.DB.coupons = (r || []).map(from); K.ready = true; K.err = '';
          }).catch(function (e) {
            if (!K.noMin && e && e.status === 400) { K.noMin = true; K.busy = false; return K.load(); } /* step18 not run yet: work without min_price */
            K.err = errMsg(e) + (e && (e.status === 404 || e.status === 400) ? ' (sql/step7 ও sql/step18 চালানো হয়েছে কি?)' : '');
          }).then(function () { K.busy = false; if (ctx.curMod === 'marketing') ctx.renderMain(); });
        };
        K.start = function () { if (!ctx.SMCL.on) return; K.reset(); K.load(); };
        K.reset = function () { K.ready = false; K.err = ''; K.busy = false; K.noMin = false; if (ctx.DB) ctx.DB.coupons = []; };
        K.retry = function () { K.err = ''; K.load(); ctx.renderMain(); };
 /* shown above the list on a live site: loading / error / empty */
        K.note = function () {
          if (!ctx.SMCL.on) return '';
          if (!K.ready && !K.err && !K.busy) K.load();
          let box = function (txt, btn) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + txt + (btn || '') + '</div>'; };
          if (K.err) return box('কুপন লোড করা যায়নি: ' + esc(K.err) + ' ', '<button type="button" class="abtn sm" data-act="coupon-retry">আবার চেষ্টা করুন</button>');
          if (!K.ready) return box('কুপন লোড হচ্ছে…');
          if (!ctx.DB.coupons.length) return box('এখনও কোনো কুপন নেই। “নতুন কুপন” চাপলে তৈরি হবে, শিক্ষার্থী সঙ্গে সঙ্গে ব্যবহার করতে পারবে।');
          return '';
        };
        function friendly(e) {
          let m = errMsg(e);
          if (e && e.status === 409 && /coupon_uses|foreign key/i.test(m)) return 'এই কুপন ব্যবহার হয়েছে, তাই মুছা যায় না। নিষ্ক্রিয় করে রাখুন।';
          if (e && e.status === 409) return 'এই কোডের কুপন আগেই আছে';
          if (/row-level security|permission denied/i.test(m)) return 'শুধু অ্যাডমিন কুপন বদলাতে পারে';
          return m;
        }
        K.modal = function () {
          if (!K.ready) return toast('কুপন লোড হওয়ার পর আবার চেষ্টা করুন', 'error');
          ctx.openModal('নতুন ডিসকাউন্ট কুপন তৈরি', ''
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
              let f = $('#f-cp', box);
              f.onsubmit = function (ev) {
                ev.preventDefault();
                let code = f.code.value.trim().toUpperCase(), val = Math.floor(Number(f.val.value)), pct = f.type.value === 'pct';
                let max = f.max.value.trim() === '' ? null : Math.floor(Number(f.max.value)), per = Math.floor(Number(f.per.value)), min = K.noMin ? 0 : Math.floor(Number(f.min.value) || 0);
                if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return toast('কোডে শুধু ইংরেজি বড় হাতের অক্ষর, সংখ্যা, - ও _ চলবে (৩–২০ অক্ষর)', 'error');
                if (!(val >= 1) || (pct && val > 100)) return toast(pct ? 'শতাংশ ১ থেকে ১০০ এর মধ্যে দিন' : 'ছাড়ের পরিমাণ ১ বা তার বেশি দিন', 'error');
                if (max !== null && !(max >= 1)) return toast('সর্বোচ্চ ব্যবহার ১ বা তার বেশি দিন, অথবা ফাঁকা রাখুন', 'error');
                if (!(per >= 1)) return toast('প্রতি স্টুডেন্ট ১ বা তার বেশি দিন', 'error');
                if (min < 0) return toast('ন্যূনতম মূল্য ঋণাত্মক হতে পারে না', 'error');
                let exp = null;
                if (f.exp.value) {
                  let d = new Date(f.exp.value + 'T23:59:59+06:00'); /* valid through the end of that day, Bangladesh time */
                  if (isNaN(d.getTime()) || d.getTime() < Date.now()) return toast('মেয়াদ শেষের তারিখ আজ বা ভবিষ্যতের হতে হবে', 'error');
                  exp = d.toISOString();
                }
                let row = { code: code, percent: pct ? val : null, flat: pct ? null : val, max_uses: max, per_user: per, expires_at: exp, active: true };
                if (!K.noMin) row.min_price = min;
                let b = f.querySelector('button[type=submit]'); b.disabled = true;
                ctx.SMCL.api('POST', '/rest/v1/coupons', row, 'return=minimal')
                  .then(function () { K.ready = false; return K.load(); })
                  .then(function () { ctx.closeModal(); toast('কুপন ' + code + ' চালু হয়েছে'); })
                  .catch(function (e) { b.disabled = false; toast(friendly(e), 'error'); });
              };
            });
        };
        K.toggle = function (idx, on) {
          let cp = ctx.DB.coupons[idx]; if (!cp) return;
          ctx.SMCL.api('PATCH', '/rest/v1/coupons?code=eq.' + encodeURIComponent(cp.code), { active: !!on }, 'return=minimal')
            .then(function () { cp.active = !!on; toast('কুপন ' + cp.code + ' ' + (on ? 'সক্রিয়' : 'নিষ্ক্রিয়') + ' করা হয়েছে'); })
            .catch(function (e) { toast(friendly(e), 'error'); K.ready = false; K.load(); });
        };
        K.del = function (idx) {
          let cp = ctx.DB.coupons[idx]; if (!cp) return;
          if (cp.used > 0) return toast('এই কুপন ' + bn(cp.used) + ' বার ব্যবহার হয়েছে, তাই মুছা যায় না। নিষ্ক্রিয় করে রাখুন।', 'error');
          ctx.confirmDelete(cp.code, function () {
            ctx.SMCL.api('DELETE', '/rest/v1/coupons?code=eq.' + encodeURIComponent(cp.code), null, 'return=minimal')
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
      let SMCS = (function () {
        let S = { ready: false, err: '', busy: false, q: '', off: 0, hasMore: false }; /* server search + paging */
        function str(v) { return v == null ? '' : String(v); }
        function from(r) {
          let tot = Number(r.lec_total) || 0, done = Number(r.lec_done) || 0, cs = r.courses || [], t = r.created_at ? new Date(r.created_at) : null;
          return {
            id: r.id, name: str(r.name), phone: str(r.phone), email: str(r.email), cls: str(r.cls), school: str(r.school), dist: str(r.dist),
            avatar: str(r.avatar_url), streak: Number(r.streak) || 0, progress: tot ? Math.min(100, Math.round(done * 100 / tot)) : 0, ev: !!r.verified, onb: (r.onboarded === undefined ? undefined : !!r.onboarded),
            courses: cs.map(function (c) { return str(c.title); }), courseIds: cs.map(function (c) { return c.id; }),
            joined: t && !isNaN(t.getTime()) ? t.toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' }) : ''
          };
        }
        S.load = function () {
          if (!ctx.SMCL.on || S.busy) return Promise.resolve();
          S.busy = true;
          return ctx.SMCL.api('POST', '/rest/v1/rpc/admin_list_students', { p_limit: 200, p_offset: S.off || 0, p_search: S.q || null }).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.msg) || 'সার্ভার অনুমতি দেয়নি');
            ctx.DB.students = (r.students || []).map(from); S.hasMore = (r.students || []).length >= 200; S.ready = true; S.err = '';
          }).catch(function (e) {
            let m = errMsg(e) + (e && e.status === 404 ? ' (sql/step19_admin_students.sql চালানো হয়েছে কি?)' : '');
            if (S.ready) toast('শিক্ষার্থী তালিকা রিফ্রেশ করা যায়নি: ' + m, 'error'); else S.err = m;
          }).then(function () { S.busy = false; ctx.renderSidebar(); if (ctx.curMod === 'students') ctx.renderMain(); });
        };
        S.start = function () { if (!ctx.SMCL.on) return; S.reset(); S.load(); };
        S.reset = function () { S.ready = false; S.err = ''; S.busy = false; if (ctx.DB) ctx.DB.students = []; };
        S.retry = function () { S.err = ''; S.load(); ctx.renderMain(); };
 /* shown instead of the table on a live site: loading / error / empty */
        S.note = function () {
          if (!ctx.SMCL.on) return '';
          if (!S.ready && !S.err && !S.busy) S.load();
          let box = function (txt, btn) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + txt + (btn || '') + '</div>'; };
          if (S.err) return box('শিক্ষার্থী তালিকা লোড করা যায়নি: ' + esc(S.err) + ' ', '<button type="button" class="abtn sm" data-act="students-retry">আবার চেষ্টা করুন</button>');
          if (!S.ready) return box('শিক্ষার্থী তালিকা লোড হচ্ছে…');
          if (!ctx.DB.students.length) return box('এখনও কোনো শিক্ষার্থী রেজিস্ট্রেশন করেনি। শিক্ষার্থী নিজে সাইটে অ্যাকাউন্ট খুললে এখানে দেখা যাবে।');
          return '';
        };
        function friendly(e) {
          let m = errMsg(e);
          if (e && e.status === 409 && /phone/i.test(m)) return 'এই মোবাইল নম্বর অন্য একজন শিক্ষার্থীর আছে';
          if (/row-level security|permission denied/i.test(m)) return 'শুধু অ্যাডমিন শিক্ষার্থীর তথ্য বদলাতে পারে';
          return m;
        }
        function rpc(fn, id) {
          return ctx.SMCL.api('POST', '/rest/v1/rpc/' + fn, { p_user: id }).then(function (r) {
            if (r && r.ok) return true;
            throw new Error((r && r.msg) || 'সার্ভার অনুমোদন দেয়নি');
          });
        }
        S.verify = function (id) {
          let st = ctx.DB.students.filter(function (x) { return x.id === id; })[0]; if (!st || st.ev) return;
          rpc('admin_verify_student', id).then(function () { toast(st.name + '-এর ইমেইল ভেরিফাই হয়েছে'); return S.load(); })
            .catch(function (e) { toast(friendly(e) + (e && e.status === 404 ? ' (sql/step19_admin_students.sql চালানো হয়েছে কি?)' : ''), 'error'); });
        };
        S.del = function (id) {
          let st = ctx.DB.students.filter(function (x) { return x.id === id; })[0]; if (!st) return;
          ctx.smcConfirm('“' + st.name + '”-এর অ্যাকাউন্ট, কোর্স অ্যাক্সেস ও অগ্রগতি স্থায়ীভাবে মুছে যাবে। এটা ফেরানো যাবে না। চালিয়ে যাবেন?', function () {
            rpc('admin_delete_student', id).then(function () { toast('শিক্ষার্থী মুছে ফেলা হয়েছে'); if (typeof SMCV !== 'undefined' && SMCV) SMCV.load(); return S.load(); })
              .catch(function (e) { toast(friendly(e) + (e && e.status === 404 ? ' (sql/step19_admin_students.sql চালানো হয়েছে কি?)' : ''), 'error'); });
          });
        };
        S.editor = function (id) {
          let st = ctx.DB.students.filter(function (x) { return x.id === id; })[0]; if (!st) return;
          let s = JSON.parse(JSON.stringify(st)), canCourses = Array.isArray(ctx.COURSES) && ctx.COURSES.length > 0;
          let crs = canCourses ? '<div class="fld"><span>কোর্স অ্যাক্সেস (টিক দিলে সঙ্গে সঙ্গে কোর্স পাবে)</span><div id="st-crs" style="display:grid;gap:8px;max-height:190px;overflow:auto;padding:10px 12px;border:1px solid var(--ln);border-radius:14px">'
            + ctx.COURSES.map(function (c) {
              return '<label style="display:flex;gap:9px;align-items:center;cursor:pointer"><input type="checkbox" name="crs" value="' + esc(c.id) + '"' + (s.courseIds.indexOf(c.id) > -1 ? ' checked' : '') + '><span>' + esc(c.title) + (c.status === 'published' ? '' : ' (ড্রাফট)') + '</span></label>';
            }).join('') + '</div></div>'
            : '<p style="margin:0;color:var(--mu);font-size:13px">কোর্স তালিকা লোড হয়নি, তাই এখন কোর্স অ্যাক্সেস বদলানো যাবে না।</p>';
          let html = ''
            + '<form id="f-student" novalidate>'
            + '  <div class="f-grid two">'
            + '    <label class="fld"><span>পুরো নাম</span><input name="name" required value="' + esc(s.name) + '"></label>'
            + '    <label class="fld"><span>মোবাইল নম্বর (লগইনে ব্যবহার হয়)</span><input name="phone" required inputmode="numeric" value="' + esc(s.phone) + '" placeholder="01XXXXXXXXX"></label>'
            + '  </div>'
            + '  <div class="f-grid two">'
            + '    <label class="fld"><span>ইমেইল (শিক্ষার্থীর লগইন থেকে নিয়ন্ত্রিত)</span><input value="' + esc(s.email || '—') + '" readonly disabled></label>'
            + '    <label class="fld"><span>ক্লাস / ব্যাচ (ব্যাচের নামের সাথে হুবহু মিললে সেই ব্যাচের নোটিশ পাবে)</span><input name="cls" list="smc-batch-dl" value="' + esc(s.cls) + '">' + ctx.batchDatalist([s.cls]) + '</label>'
            + '  </div>'
            + '  <div class="f-grid two">'
            + '    <label class="fld"><span>স্কুল / কলেজ</span><input name="school" value="' + esc(s.school) + '"></label>'
            + '    <label class="fld"><span>জেলা</span><input name="dist" value="' + esc(s.dist) + '"></label>'
            + '  </div>'
            + ctx.renderImgUploaderHtml({ id: 'st-avatar-upl', label: 'শিক্ষার্থীর ছবি / অবতার', currentUrl: s.avatar || '', fieldName: 'avatar', previewClass: 'avatar' })
            + '  <p style="margin:6px 0;color:var(--mu);font-size:13px">অগ্রগতি ' + bn(s.progress) + '% ও স্ট্রিক ' + bn(s.streak) + ' দিন শিক্ষার্থীর নিজের কাজ থেকে হিসাব হয়, এখানে বদলানো যায় না।</p>'
            + crs
            + '  <button type="submit" class="rb f" style="margin-top:12px"><svg><use href="#i-check"/></svg><span>শিক্ষার্থীর তথ্য সেভ করুন</span></button>'
            + '</form>';
          ctx.openModal('শিক্ষার্থী প্রোফাইল এডিট', html, function (box) {
            ctx.setupImgUploaderEvents(box, 'st-avatar-upl', function (url) { s.avatar = url; });
            let f = $('#f-student', box);
            f.onsubmit = function (e) {
              e.preventDefault();
              let name = f.name.value.trim(), phone = toEnNum(f.phone.value).trim();
              if (!name) return toast('নাম আবশ্যক', 'error');
              if (!/^01[3-9][0-9]{8}$/.test(phone)) return toast('মোবাইল নম্বর 01XXXXXXXXX (১১ সংখ্যা) ফরম্যাটে দিন', 'error');
              let avatar = ctx.safeUrl(f.avatar ? f.avatar.value : '') || ctx.safeUrl(s.avatar);
              let body = { name: name, phone: phone, cls: f.cls.value.trim() || null, school: f.school.value.trim() || null, dist: f.dist.value.trim() || null, avatar_url: avatar || null };
              let want = null, add = [], rem = [];
              if (canCourses) {
                want = [].slice.call(f.querySelectorAll('input[name=crs]:checked')).map(function (x) { return x.value; });
                add = want.filter(function (c) { return st.courseIds.indexOf(c) < 0; });
                let known = ctx.COURSES.map(function (c) { return c.id; });
                rem = st.courseIds.filter(function (c) { return known.indexOf(c) > -1 && want.indexOf(c) < 0; });
              }
              let b = f.querySelector('button[type=submit]'); b.disabled = true;
              ctx.SMCL.api('PATCH', '/rest/v1/profiles?id=eq.' + encodeURIComponent(id), body, 'return=representation').then(function (r) {
                if (!r || !r.length) throw new Error('row-level security: প্রোফাইল সেভ হয়নি');
                if (!add.length) return null;
                return ctx.SMCL.api('POST', '/rest/v1/enrollments?on_conflict=user_id,course_id',
                  add.map(function (c) { return { user_id: id, course_id: c, source: 'manual' }; }), 'resolution=ignore-duplicates,return=minimal');
              }).then(function () {
                if (!rem.length) return null;
                return ctx.SMCL.api('DELETE', '/rest/v1/enrollments?user_id=eq.' + encodeURIComponent(id) + '&course_id=in.(' + rem.map(function (c) { return '"' + c.replace(/"/g, '') + '"'; }).join(',') + ')', null, 'return=minimal');
              }).then(function () { if (typeof SMCV !== 'undefined' && SMCV) SMCV.load(); return S.load(); })
                .then(function () { ctx.closeModal(); toast('শিক্ষার্থীর তথ্য সেভ হয়েছে'); })
                .catch(function (e) { b.disabled = false; toast(friendly(e), 'error'); S.load(); });
            };
          });
        };
        return S;
      })();
      /* ===== Overview numbers (RPC admin_overview_stats; sql/step20_admin_overview_stats.sql) =====
         Live site: the revenue chart and the course enrollment bars are drawn from the server, nothing is invented or kept in the browser.
       */
      let SMCV = (function () {
        let V = { ready: false, err: '', busy: false, again: false, data: null };
        V.load = function () {
          if (!ctx.SMCL.on) return Promise.resolve();
          if (V.busy) { V.again = true; return Promise.resolve(); }
          V.busy = true; V.again = false;
          return ctx.SMCL.api('POST', '/rest/v1/rpc/admin_overview_stats', {}).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.msg) || 'সার্ভার অনুমতি দেয়নি');
            V.data = r; V.ready = true; V.err = '';
          }).catch(function (e) {
 /* a failed refresh keeps the numbers already shown; only a first load shows the error */
            if (!V.ready) V.err = errMsg(e) + (e && e.status === 404 ? ' (sql/step20_admin_overview_stats.sql চালানো হয়েছে কি?)' : '');
          }).then(function () {
            V.busy = false;
            if (ctx.curMod === 'overview') ctx.renderMain();
            if (V.again) V.load();
          });
        };
        V.start = function () { if (!ctx.SMCL.on) return; V.reset(); V.load(); };
        V.reset = function () { V.ready = false; V.err = ''; V.busy = false; V.again = false; V.data = null; };
        V.retry = function () { V.err = ''; V.load(); ctx.renderMain(); };
 /* shown instead of the chart / bars on a live site while loading or after a failed first load */
        V.note = function () {
          if (!ctx.SMCL.on) return '';
          if (!V.ready && !V.err && !V.busy) V.load();
          let box = function (txt, btn) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + txt + (btn || '') + '</div>'; };
          if (V.err) return box('তথ্য লোড করা যায়নি: ' + esc(V.err) + ' ', '<button type="button" class="abtn sm" data-act="overview-retry">আবার চেষ্টা করুন</button>');
          if (!V.ready) return box('তথ্য লোড হচ্ছে…');
          return '';
        };
        V.series = function (p) { return (V.data && V.data[p]) || null; };
        V.course = function (id) { let l = (V.data && V.data.courses) || []; for (let i = 0; i < l.length; i++) { if (l[i].id === id) return l[i]; } return null; };
        return V;
      })();
      /* ===== Step 3: student dashboard controls (Supabase) =====
         Page "স্টুডেন্ট ড্যাশবোর্ড": welcome text + menu names + coupon line, dashboard banners (per batch),
         invoice details, support contacts, exams (public / per course) and review moderation.
         Inactive while SMC_CONFIG is empty. Every save goes straight to the server (no local copy). */
      let SMCD = (function () {
        let D = { ready: false, err: false, tab: 'texts', set: { dashboard: {}, invoice: {}, support: {} }, banners: [], exams: [], reviews: [], batches: [], courses: [], rf: 'pending', busy: false };
        let X = D;
        function api(m, p, b, pref) { return ctx.SMCL.api(m, p, b, pref); }
        function str(v) { return v == null ? '' : String(v); }
        function enc(v) { return encodeURIComponent(v); }
        function num(v) { let n = Number(toEnNum(v)); return isFinite(n) && n > 0 ? Math.round(n) : 0; }
        function okUrl(v) { v = str(v).trim(); return v === '' || /^https?:\/\//i.test(v); }
        function fail(e) { toast(errMsg(e), 'error'); }
        function inp(n, l, v, ph, extra) { return '<label class="fld"><span>' + l + '</span><input name="' + n + '" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '></label>'; }
        function ta(n, l, v, r, ph) { return '<label class="fld"><span>' + l + '</span><textarea name="' + n + '" rows="' + (r || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v) + '</textarea></label>'; }
        function sel(n, l, opts, cur) { return '<label class="fld"><span>' + l + '</span><select name="' + n + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; }
        function chk(n, l, on) { return '<label class="fld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="' + n + '"' + (on ? ' checked' : '') + ' style="width:auto"><span style="margin:0">' + l + '</span></label>'; }
        function submitBtn(t) { return '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>' + (t || 'সেভ করুন') + '</span></button>'; }
        function batchName(id) { let b = D.batches.filter(function (x) { return x.id === id; })[0]; return b ? b.name : ''; }
        function courseName(id) { let c = D.courses.filter(function (x) { return x.id === id; })[0]; return c ? c.title : (id || ''); }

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
            let s = { dashboard: {}, invoice: {}, support: {} };
            (r[0] || []).forEach(function (x) { let k = str(x.key).slice(4); if (s[k]) s[k] = x.value || {}; });
            D.set = s; D.banners = r[1] || []; D.exams = r[2] || []; D.reviews = r[3] || []; D.batches = r[4] || []; D.courses = r[5] || [];
            D.ready = true; if (ctx.curMod === 'sdash') ctx.renderMain();
          }).catch(function (e) { D.err = true; if (ctx.curMod === 'sdash') ctx.renderMain(); fail(e); });
        };
        X.reset = function () { D.ready = false; D.err = false; D.banners = []; D.exams = []; D.reviews = []; };

 /* settings (site_settings, keys pub.dashboard / pub.invoice / pub.support) */
        function saveDashSetting(name, v) { /* shared writer saveSetting (Step 11) + keep the local copy */
          return ctx.saveSetting(name, v).then(function () { D.set[name] = v; });
        }
        function merged(name, patch) { return Object.assign({}, D.set[name] || {}, patch); }
        let MENU = [['dash', 'হোম'], ['co', 'সব কোর্স'], ['cr', 'এনরোলড কোর্স'], ['ex', 'পাবলিক এক্সাম'], ['od', 'অর্ডার হিস্ট্রি'], ['pr', 'আমার প্রোফাইল']];
        X.editTexts = function () {
          let d = D.set.dashboard || {}, m = d.menu || {};
          ctx.openModal('স্বাগত বার্তা, কুপন ও মেনু', '<form id="f-sd1">'
            + ta('welcome', 'ড্যাশবোর্ডের স্বাগত বার্তা (খালি = দেখাবে না)', d.welcome, 3, 'ক্লাস শনিবার থেকে')
            + ta('coupon', 'কোর্স পেজের কুপন লাইন', d.coupon == null ? '' : d.coupon, 2, 'কুপন লাইন')
            + chk('nocoupon', 'কুপন বক্স লুকান', d.coupon === '')
            + '<p style="margin:6px 0;color:var(--mu);font-size:13px">সাইডবারের মেনুর নাম (খালি রাখলে আগের নাম থাকবে)</p>'
            + MENU.map(function (x) { return inp('m_' + x[0], x[1], m[x[0]]); }).join('')
            + submitBtn() + '</form>', function (box) {
              $('#f-sd1', box).onsubmit = function (ev) {
                ev.preventDefault(); let f = ev.target, b = f.querySelector('button[type=submit]'), menu = Object.assign({}, m);
                MENU.forEach(function (x) { let v = f['m_' + x[0]].value.trim(); if (v) menu[x[0]] = v; else delete menu[x[0]]; });
                let cp = f.coupon.value.trim(), v = merged('dashboard', { welcome: f.welcome.value.trim(), menu: menu });
                if (f.nocoupon.checked) v.coupon = ''; else if (cp) v.coupon = cp; else delete v.coupon;
                b.disabled = true;
                saveDashSetting('dashboard', v).then(function () { ctx.closeModal(); ctx.renderMain(); toast('সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.editInvoice = function () {
          let v = D.set.invoice || {};
          ctx.openModal('ইনভয়েসের তথ্য', '<form id="f-sd2">' + inp('name', 'প্রতিষ্ঠানের নাম', v.name) + ta('address', 'ঠিকানা', v.address, 2) + inp('logo', 'লোগোর লিংক (https://…)', v.logo)
            + '<p style="margin:6px 0;color:var(--mu);font-size:13px">শিক্ষার্থী “Download” চাপলে এই তথ্যসহ ইনভয়েস খুলবে।</p>' + submitBtn() + '</form>', function (box) {
              $('#f-sd2', box).onsubmit = function (ev) {
                ev.preventDefault(); let f = ev.target, b = f.querySelector('button[type=submit]');
                if (!okUrl(f.logo.value)) return toast('লোগোর লিংক https:// দিয়ে শুরু হতে হবে');
                b.disabled = true;
                saveDashSetting('invoice', merged('invoice', { name: f.name.value.trim(), address: f.address.value.trim(), logo: f.logo.value.trim() }))
                  .then(function () { ctx.closeModal(); ctx.renderMain(); toast('ইনভয়েসের তথ্য সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.editSupport = function () {
          let v = D.set.support || {};
          ctx.openModal('সাপোর্টের যোগাযোগ', '<form id="f-sd3">' + inp('phone', 'সাপোর্ট ফোন', v.phone, '01XXXXXXXXX') + inp('payment_phone', 'পেমেন্ট সহায়তার ফোন (খালি = সাপোর্ট ফোন)', v.payment_phone, '01XXXXXXXXX')
            + inp('email', 'সাপোর্ট ইমেইল', v.email) + inp('hours', 'সময়', v.hours, 'সকাল ১০টা – রাত ১০টা') + submitBtn() + '</form>', function (box) {
              $('#f-sd3', box).onsubmit = function (ev) {
                ev.preventDefault(); let f = ev.target, b = f.querySelector('button[type=submit]'), em = f.email.value.trim();
                if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast('সঠিক ইমেইল দিন');
                b.disabled = true;
                saveDashSetting('support', merged('support', { phone: f.phone.value.trim(), payment_phone: f.payment_phone.value.trim(), email: em, hours: f.hours.value.trim() }))
                  .then(function () { ctx.closeModal(); ctx.renderMain(); toast('সাপোর্টের তথ্য সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };

 /* banners (table dashboard_banners) */
        X.editBanner = function (id) {
          let o = D.banners.filter(function (x) { return x.id === id; })[0] || { active: true, sort: D.banners.length + 1 };
          let bo = [['', 'সকল শিক্ষার্থী']].concat(D.batches.map(function (b) { return [b.id, b.name]; }));
          ctx.openModal(id ? 'ব্যানার এডিট' : 'নতুন ব্যানার', '<form id="f-sd4">' + inp('title', 'শিরোনাম (ঐচ্ছিক)', o.title) + ta('body', 'বার্তা', o.body, 3)
            + sel('batch', 'কোন ব্যাচ দেখবে', bo, o.batch_id || '') + inp('link_label', 'বাটনের লেখা (ঐচ্ছিক)', o.link_label) + inp('link_url', 'বাটনের লিংক (https://…)', o.link_url)
            + inp('sort', 'ক্রম (ছোট সংখ্যা আগে)', o.sort, '', ' inputmode="numeric"') + chk('active', 'চালু', o.active !== false) + submitBtn() + '</form>', function (box) {
              $('#f-sd4', box).onsubmit = function (ev) {
                ev.preventDefault(); let f = ev.target, b = f.querySelector('button[type=submit]');
                if (!f.body.value.trim()) return toast('বার্তা লিখুন');
                if (!okUrl(f.link_url.value)) return toast('লিংক https:// দিয়ে শুরু হতে হবে');
                let row = {
                  title: f.title.value.trim() || null, body: f.body.value.trim(), batch_id: f.batch.value || null, link_label: f.link_label.value.trim() || null,
                  link_url: f.link_url.value.trim() || null, sort: num(f.sort.value), active: f.active.checked
                };
                b.disabled = true;
                (id ? api('PATCH', '/rest/v1/dashboard_banners?id=eq.' + enc(id), row, 'return=minimal') : api('POST', '/rest/v1/dashboard_banners', row, 'return=minimal'))
                  .then(function () { return api('GET', '/rest/v1/dashboard_banners?select=*&order=sort,created_at'); })
                  .then(function (r) { D.banners = r || []; ctx.closeModal(); ctx.renderMain(); toast('ব্যানার সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.delBanner = function (id) {
          let o = D.banners.filter(function (x) { return x.id === id; })[0]; if (!o) return;
          ctx.confirmDelete(str(o.title || o.body).slice(0, 40), function () {
            api('DELETE', '/rest/v1/dashboard_banners?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              D.banners = D.banners.filter(function (x) { return x.id !== id; }); ctx.renderMain(); toast('ব্যানার মুছে ফেলা হয়েছে');
            }).catch(fail);
          });
        };

 /* exams (table exams) */
        X.editExam = function (id) {
          let o = D.exams.filter(function (x) { return x.id === id; })[0] || { kind: 'public', status: 'live' };
          let co = [['', '— কোর্স বাছুন —']].concat(D.courses.map(function (c) { return [c.id, c.title]; }));
          ctx.openModal(id ? 'এক্সাম এডিট' : 'নতুন এক্সাম', '<form id="f-sd5">' + inp('title', 'এক্সামের নাম', o.title)
            + sel('kind', 'ধরন', [['public', 'পাবলিক (সবার জন্য)'], ['course', 'কোর্স এক্সাম (শুধু ভর্তি হওয়া শিক্ষার্থী)']], o.kind) + sel('course', 'কোর্স (কোর্স এক্সামের জন্য)', co, o.course_id || '')
            + inp('exam_url', 'পরীক্ষার লিংক (https://…)', o.exam_url) + inp('questions', 'প্রশ্ন সংখ্যা', o.questions || '', '', ' inputmode="numeric"') + inp('mins', 'সময় (মিনিট)', o.mins || '', '', ' inputmode="numeric"')
            + inp('marks', 'মোট নম্বর', o.marks || '', '', ' inputmode="numeric"') + sel('status', 'অবস্থা', [['live', 'চালু'], ['draft', 'ড্রাফট']], o.status) + submitBtn() + '</form>', function (box) {
              $('#f-sd5', box).onsubmit = function (ev) {
                ev.preventDefault(); let f = ev.target, b = f.querySelector('button[type=submit]'), kind = f.kind.value;
                if (!f.title.value.trim()) return toast('এক্সামের নাম লিখুন');
                if (kind === 'course' && !f.course.value) return toast('কোর্স এক্সামের জন্য কোর্স বাছুন');
                if (!okUrl(f.exam_url.value)) return toast('লিংক https:// দিয়ে শুরু হতে হবে');
                let row = {
                  title: f.title.value.trim(), kind: kind, course_id: kind === 'course' ? f.course.value : null, exam_url: f.exam_url.value.trim() || null,
                  questions: num(f.questions.value) || null, mins: num(f.mins.value) || null, marks: num(f.marks.value) || null, status: f.status.value
                };
                b.disabled = true;
                (id ? api('PATCH', '/rest/v1/exams?id=eq.' + enc(id), row, 'return=minimal') : api('POST', '/rest/v1/exams', row, 'return=minimal'))
                  .then(function () { return api('GET', '/rest/v1/exams?select=*&order=title'); })
                  .then(function (r) { D.exams = r || []; ctx.closeModal(); ctx.renderMain(); toast('এক্সাম সেভ হয়েছে'); }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };
        X.delExam = function (id) {
          let o = D.exams.filter(function (x) { return x.id === id; })[0]; if (!o) return;
          ctx.confirmDelete(o.title, function () {
            api('DELETE', '/rest/v1/exams?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              D.exams = D.exams.filter(function (x) { return x.id !== id; }); ctx.renderMain(); toast('এক্সাম মুছে ফেলা হয়েছে');
            }).catch(fail);
          });
        };

 /* reviews (table reviews): approve / hide / delete */
        X.setReview = function (id, status) {
          let o = D.reviews.filter(function (x) { return x.id === id; })[0]; if (!o || D.busy) return;
          D.busy = true;
          api('PATCH', '/rest/v1/reviews?id=eq.' + enc(id), { status: status }, 'return=minimal').then(function () {
            o.status = status; ctx.renderMain(); toast(status === 'approved' ? 'রিভিউ অনুমোদিত হয়েছে' : 'রিভিউ লুকানো হয়েছে');
          }).catch(fail).then(function () { D.busy = false; });
        };
        X.delReview = function (id) {
          let o = D.reviews.filter(function (x) { return x.id === id; })[0]; if (!o) return;
          ctx.confirmDelete('এই রিভিউ', function () {
            api('DELETE', '/rest/v1/reviews?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              D.reviews = D.reviews.filter(function (x) { return x.id !== id; }); ctx.renderMain(); toast('রিভিউ মুছে ফেলা হয়েছে');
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
          let T = [['texts', 'টেক্সট ও সাপোর্ট'], ['banners', 'ব্যানার (' + bn(D.banners.length) + ')'], ['exams', 'এক্সাম (' + bn(D.exams.length) + ')'], ['reviews', 'রিভিউ (' + bn(D.reviews.filter(function (r) { return r.status === 'pending'; }).length) + ' নতুন)']];
          return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px">' + T.map(function (t) { return '<button type="button" class="abtn sm' + (D.tab === t[0] ? ' ok' : '') + '" data-sd="tab" data-id="' + t[0] + '">' + esc(t[1]) + '</button>'; }).join('') + '</div>';
        }
        X.render = function () {
          let hd = '<div class="pg-hd"><div><h2>স্টুডেন্ট ড্যাশবোর্ড</h2><p>শিক্ষার্থী লগইনের পরে যা দেখে — ব্যানার, এক্সাম, রিভিউ, ইনভয়েস ও সাপোর্টের তথ্য এখান থেকে নিয়ন্ত্রণ করুন। সেভ করলেই শিক্ষার্থীর ড্যাশবোর্ডে চলে যায়।</p></div></div>';
          if (!ctx.SMCL.on) return hd + '<section class="g-card"><p>এই পেজ চালাতে SMC_CONFIG বসিয়ে অ্যাডমিন Google অ্যাকাউন্টে লগইন করুন।</p></section>';
          if (!D.ready) return hd + '<section class="g-card"><p>' + (D.err ? 'তথ্য লোড করা যায়নি।</p><button type="button" class="abtn sm" data-sd="reload">আবার চেষ্টা করুন</button>' : 'লোড হচ্ছে…</p>') + '</section>';
          let h = hd + tabs(), s = D.set;
          if (D.tab === 'texts') {
            let w = s.dashboard.welcome, mn = s.dashboard.menu || {};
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
              let meta = [x.kind === 'public' ? 'পাবলিক' : 'কোর্স: ' + courseName(x.course_id), x.questions ? bn(x.questions) + 'টি প্রশ্ন' : '', x.mins ? bn(x.mins) + ' মিনিট' : '', x.status === 'live' ? 'চালু' : 'ড্রাফট'].filter(Boolean).map(esc).join(' · ');
              return row(x.title, meta + (x.exam_url ? '' : ' · <span style="color:#b81d29">লিংক নেই</span>'), ebtn('exam', x.id, '<svg><use href="#i-edit"/></svg>এডিট') + dbtn('delexam', x.id));
            }).join('') + (D.exams.length ? '' : '<div class="g-card"><p>কোনো এক্সাম নেই।</p></div>') + '<button type="button" class="abtn" data-sd="exam"><svg><use href="#i-plus"/></svg> নতুন এক্সাম</button></div>';
          } else {
            let F = [['pending', 'অপেক্ষায়'], ['approved', 'অনুমোদিত'], ['hidden', 'লুকানো'], ['all', 'সব']];
            let list = D.reviews.filter(function (r) { return D.rf === 'all' || r.status === D.rf; });
            h += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px">' + F.map(function (f) { return '<button type="button" class="abtn sm' + (D.rf === f[0] ? ' ok' : '') + '" data-sd="rf" data-id="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>'
              + '<div style="display:grid;gap:12px">' + list.map(function (r) {
                let who = (r.profile && (r.profile.name || r.profile.phone)) || 'শিক্ষার্থী', st = r.status === 'approved' ? 'অনুমোদিত' : r.status === 'hidden' ? 'লুকানো' : 'অপেক্ষায়';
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
          let pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', function (e) {
            let b = e.target.closest && e.target.closest('[data-sd]'); if (!b || ctx.curMod !== 'sdash') return;
            let a = b.dataset.sd, id = b.dataset.id || '';
            if (a === 'reload') return X.pull();
            if (a === 'tab') { D.tab = id; return ctx.renderMain(); }
            if (a === 'rf') { D.rf = id; return ctx.renderMain(); }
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
        let mobBadge = $('#mob-ord-cnt');
        if (!mobBadge) return;
        let pending = (ctx.DB.orders || []).filter(function (o) { return o.status === 'pending'; }).length;
        if (typeof ctx.SMCB !== 'undefined' && ctx.SMCB) pending += ctx.SMCB.pending();
        if (pending > 0) {
          mobBadge.textContent = bn(pending);
          mobBadge.style.display = 'grid';
        } else {
          mobBadge.style.display = 'none';
        }
      }

 /* Step 10: on a configured (real) site these parts live on the server only: never read from or written to localStorage. */
      
      function blankServerState() { return { books: [], teachers: [], marathons: [], routine: [], content: {}, chatQA: [], site: {}, orders: [], coupons: [], students: [], admin: {} }; }
      function persistLocal() {
        let out = ctx.DB;
        out = Object.assign({}, ctx.DB); ctx.SRV_KEYS.forEach(function (k) { delete out[k]; });
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(out)); return true; } catch (e) { return false; }
      }
      function loadDB() {
        let seed = getInitialState(), raw = null;
        try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { }
        ctx.DB = raw && typeof raw === 'object' ? raw : {};
        Object.keys(seed).forEach(function (k) { if (ctx.SRV_KEYS.indexOf(k) < 0 && ctx.DB[k] == null) ctx.DB[k] = seed[k]; });
        Object.assign(ctx.DB, blankServerState());/* empty until the server answers; stale copies in this browser are ignored */
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) { }
 /* Courses never come from localStorage: empty until the server answers. */
        ctx.COURSES = [];
        delete ctx.DB.courses;
        if (!ctx.DB.site) ctx.DB.site = {};
        delete ctx.DB.site.firebase;
        if (!ctx.DB.mediaLibrary) ctx.DB.mediaLibrary = [];

        if (window.SMC_CONFIG && window.SMC_CONFIG.uploadProxy) {
 /* the server holds the ImgBB key now: drop every browser-side copy */
          try { localStorage.removeItem('smc_imgbb_key'); } catch (e) { }
          delete ctx.DB.site.imgbbApiKey;
        } else {
          let savedImgbb = localStorage.getItem('smc_imgbb_key');
          if (savedImgbb && !ctx.DB.site.imgbbApiKey) { ctx.DB.site.imgbbApiKey = savedImgbb; }
        }

        try { localStorage.removeItem('smc_firebase_config'); } catch (e) { }

        /* PF-A4: the old 'delete DB.site.telegram' purge was removed — Telegram is now an editable,
           server-backed field in Website Settings (empty = hide the site's Telegram button). */
      }

      function saveDB() {
        persistLocal();
        if (ctx.DB.site && ctx.DB.site.imgbbApiKey) {
          try { localStorage.setItem('smc_imgbb_key', ctx.DB.site.imgbbApiKey); } catch (e) { }
        }
        ctx.renderSidebar();
        updateMobileBadge();
        if (typeof SMCC !== 'undefined' && SMCC) SMCC.queue();
      }
      loadDB();

 /* STREAMLINED NAVIGATION & ROUTING */
  ctx.SMCC = SMCC;
  ctx.saveCourse = saveCourse;
  ctx.deleteCourse = deleteCourse;
  ctx.SMCO = SMCO;
  ctx.SMCGW = SMCGW;
  ctx.SMCGP = SMCGP;
  ctx.cssVal = cssVal;
  ctx.dhakaIso = dhakaIso;
  ctx.dhakaLocal = dhakaLocal;
  ctx.loadOrders = loadOrders;
  ctx.approveOrder = approveOrder;
  ctx.setOrderStatus = setOrderStatus;
  ctx.SMCK = SMCK;
  ctx.SMCS = SMCS;
  ctx.SMCV = SMCV;
  ctx.SMCD = SMCD;
  ctx.updateMobileBadge = updateMobileBadge;
  ctx.loadDB = loadDB;
  ctx.saveDB = saveDB;
}
