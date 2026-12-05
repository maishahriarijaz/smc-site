// Course Curriculum Builder (Course > Subject > Chapter > Class) (ES Module)
import { $, $$, bn, esc, toEnNum, toast, errMsg, ctx } from '../core/helpers.js?v=40';

export function initCurriculumModule() {
      /* ===== SMCE: Edit Section — course > subject > chapter > class builder (Step 8, UI v2) =====
         Reads and writes subjects / chapters / lectures straight through Supabase (admin RLS).
         Banners go to ImgBB (same uploader as the rest of the panel); class links go in lectures.youtube_url.
         UI v2: card grid for courses, stepper + context card, status chips, live/draft switch, grouped forms. */
      let SMCE = (function () {
        let X = {}, E = { lv: 0, cid: '', course: null, sub: null, chp: null, courses: [], items: [], cok: false, cload: false, err: false, iload: false, busy: false, drag: '', anim: false };
        let LV = {
          1: { tbl: 'subjects', par: 'course_id', noun: 'বিষয়', one: 'বিষয়ের', pl: 'বিষয়সমূহ', add: 'নতুন বিষয় যোগ করুন', kid: 'অধ্যায়', embed: 'chapters(count)', empty: 'এই কোর্সে এখনো কোনো বিষয় নেই।', tip: 'বিষয় যোগ করলে শিক্ষার্থী কোর্সের ভেতরে সেটি দেখবে।' },
          2: { tbl: 'chapters', par: 'subject_id', noun: 'অধ্যায়', one: 'অধ্যায়ের', pl: 'অধ্যায়সমূহ', add: 'নতুন অধ্যায় (ফোল্ডার) যোগ করুন', kid: 'ক্লাস', embed: 'lectures(count)', empty: 'এই বিষয়ে এখনো কোনো অধ্যায় নেই।', tip: 'অধ্যায় হলো ক্লাসগুলো রাখার ফোল্ডার।' },
          3: { tbl: 'lectures', par: 'chapter_id', noun: 'ক্লাস', one: 'ক্লাসের', pl: 'ক্লাসসমূহ', add: 'নতুন ক্লাস যোগ করুন', kid: '', embed: '', empty: 'এই অধ্যায়ে এখনো কোনো ক্লাস নেই।', tip: 'ক্লাসে ভিডিও লিংক বসিয়ে “লাইভ” করলে শিক্ষার্থী দেখতে পাবে।' }
        };
        let PK = { 1: 'কোর্স', 2: 'বিষয়', 3: 'অধ্যায়' }; /* what the context card at each level describes */
        function api(m, p, b, pref) { return ctx.SMCL.api(m, p, b, pref); }
        function str(v) { return v == null ? '' : String(v); }
        function enc(v) { return encodeURIComponent(v); }
        function okUrl(v) { v = str(v).trim(); return v === '' || /^https?:\/\/\S+$/i.test(v); }
        function cnt(r, k) { let a = r && r[k]; return a && a[0] ? Number(a[0].count) || 0 : 0; }
        function fail(e) { toast(errMsg(e), 'error'); }
        function toLocal(iso) { return ctx.dhakaLocal(iso); } /* lecture unlock prefill in Dhaka time */
        function inp(n, l, v, ph, extra) { return '<label class="fld"><span>' + l + '</span><input name="' + n + '" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '></label>'; }
        function ico(id) { return '<svg><use href="#' + id + '"/></svg>'; }
        function parentId() { return E.lv === 1 ? E.cid : E.lv === 2 ? (E.sub && E.sub.id) : (E.chp && E.chp.id); }
        function toTop() { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (x) { window.scrollTo(0, 0); } }

 /* small inline icons the shared sprite does not have */
        let P = {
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

 /* Curriculum builder (.se-*) styling lives in unified assets/css/admin.css */

 /* load */
        X.pull = function () {
          E.cload = true; E.err = false;
          return api('GET', '/rest/v1/courses?select=id,title,thumbnail,status,subjects(count)&order=sort,title').then(function (r) {
            E.courses = r || []; E.cok = true;
          }).catch(function (e) { E.err = true; fail(e); }).then(function () { E.cload = false; E.anim = true; if (ctx.curMod === 'secedit') ctx.renderMain(); });
        };
        X.reset = function () { E.cok = false; E.cload = false; E.err = false; E.courses = []; E.items = []; E.lv = 0; E.cid = ''; E.course = E.sub = E.chp = null; };
        function loadItems() {
          let c = LV[E.lv]; if (!c) return Promise.resolve();
          E.iload = true; E.err = false; E.items = [];
          let url = '/rest/v1/' + c.tbl + '?select=*' + (c.embed ? ',' + c.embed : '') + '&' + c.par + '=eq.' + enc(parentId()) + '&order=sort,title';
          return api('GET', url).then(function (r) { E.items = r || []; }).catch(function (e) { E.err = true; fail(e); }).then(function () { E.iload = false; E.anim = true; if (ctx.curMod === 'secedit') ctx.renderMain(); });
        }
        function find(id) { return E.items.filter(function (x) { return x.id === id; })[0] || null; }

 /* navigation */
        function openCourse(id) { let c = E.courses.filter(function (x) { return x.id === id; })[0]; if (!c) return; E.cid = id; E.course = c; E.sub = E.chp = null; E.lv = 1; loadItems(); ctx.renderMain(); toTop(); }
        function openSub(id) { let s = find(id); if (!s) return; E.sub = s; E.chp = null; E.lv = 2; loadItems(); ctx.renderMain(); toTop(); }
        function openChp(id) { let s = find(id); if (!s) return; E.chp = s; E.lv = 3; loadItems(); ctx.renderMain(); toTop(); }
        function goLv(n) {
          if (n === 0) { E.lv = 0; E.sub = E.chp = null; E.items = []; E.cok = false; ctx.renderMain(); toTop(); return; }
          if (n === 1) { E.lv = 1; E.sub = E.chp = null; loadItems(); ctx.renderMain(); toTop(); return; }
          if (n === 2) { E.lv = 2; E.chp = null; loadItems(); ctx.renderMain(); toTop(); }
        }

 /* ordering: renumber all siblings 1..n and save only the ones that changed */
        function reorder(ids) {
          let c = LV[E.lv], by = {}, jobs = [];
          E.items.forEach(function (x) { by[x.id] = x; });
          let next = ids.map(function (id) { return by[id]; }).filter(Boolean);
          next.forEach(function (x, i) { if (Number(x.sort) !== i + 1) { x.sort = i + 1; jobs.push(api('PATCH', '/rest/v1/' + c.tbl + '?id=eq.' + enc(x.id), { sort: i + 1 }, 'return=minimal')); } });
          E.items = next; ctx.renderMain();
          if (!jobs.length) return;
          E.busy = true;
          Promise.all(jobs).then(function () { toast('ক্রম সেভ হয়েছে'); }).catch(function (e) { fail(e); loadItems(); }).then(function () { E.busy = false; });
        }
        function move(id, d) {
          let ids = E.items.map(function (x) { return x.id; }), i = ids.indexOf(id), j = i + d;
          if (i < 0 || j < 0 || j >= ids.length) return;
          ids.splice(j, 0, ids.splice(i, 1)[0]); reorder(ids);
        }

 /* add / edit form (subject, chapter or class) */
        function pathLine() {
          let p = [E.course && E.course.title, E.sub && E.sub.title, E.chp && E.chp.title].slice(0, E.lv).filter(Boolean);
          return '<div class="se-path">' + g('folder') + '<span>' + p.map(esc).join(' › ') + '</span></div>';
        }
        function fsHead(icon, title, small) { return '<span class="se-fh"><i>' + icon + '</i>' + title + (small ? '<small>' + small + '</small>' : '') + '</span>'; }
        X.edit = function (id) {
          let c = LV[E.lv], r = id ? find(id) : null; if (id && !r) return;
          let lec = E.lv === 3, nextSort = E.items.reduce(function (a, x) { return Math.max(a, Number(x.sort) || 0); }, 0) + 1;
          let banner = ctx.renderImgUploaderHtml({ id: 'se-bn', label: 'ব্যানার ছবি', hint: 'ছবি আপলোড অথবা লিংক', currentUrl: r ? str(r.banner_url) : '', fieldName: 'banner' });
          let h = '<form id="f-se" class="se-form">' + pathLine()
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
          ctx.openModal(r ? c.noun + ' এডিট' : c.add, h, function (box) {
            ctx.setupImgUploaderEvents(box, 'se-bn', function () { });
            let vu = $('input[name=url]', box), vd = $('#se-det', box);
            if (vu && vd) {
              let hint = function () { let k = vidKind(vu.value); vd.className = 'se-det ' + k.cls; vd.innerHTML = k.msg; };
              vu.addEventListener('input', hint); hint();
            }
            $('#f-se', box).onsubmit = function (ev) {
              ev.preventDefault(); let f = ev.target, b = f.querySelector('button[type=submit]');
              let title = f.elements.title.value.trim(), banner = f.elements.banner.value.trim(), sort = Math.round(Number(toEnNum(f.elements.sort.value)));
              if (!title) return toast('নাম লিখুন', 'error');
              if (!okUrl(banner)) return toast('ব্যানারের লিংক http:// বা https:// দিয়ে শুরু হতে হবে', 'error');
              if (!isFinite(sort) || sort < 0) return toast('ক্রম একটি সংখ্যা হতে হবে', 'error');
              let body = { title: title, banner_url: banner || null, sort: sort };
              if (lec) {
                let url = f.elements.url.value.trim(), pdf = f.elements.pdf.value.trim(), mn = Math.round(Number(toEnNum(f.elements.min.value)));
                if (!okUrl(url) || !okUrl(pdf)) return toast('ভিডিও ও PDF লিংক http:// বা https:// দিয়ে শুরু হতে হবে', 'error');
                body.youtube_url = url || null; body.pdf_url = pdf || null; body.notes = f.elements.notes.value.trim() || null;
                body.duration_min = isFinite(mn) && mn > 0 ? mn : null;
                body.unlock_at = ctx.dhakaIso(f.elements.unlock.value); /* Dhaka time, like the coupon expiry */
                body.status = f.elements.status.value === 'published' ? 'published' : 'draft';
              }
              if (!r) { body[c.par] = parentId(); if (E.lv === 1) body.subtitle = '{n}টি অধ্যায়'; }
              b.disabled = true;
              api(r ? 'PATCH' : 'POST', '/rest/v1/' + c.tbl + (r ? '?id=eq.' + enc(r.id) : ''), body, 'return=minimal').then(function () {
                ctx.closeModal(); toast(r ? 'সেভ হয়েছে' : c.noun + ' যোগ হয়েছে');
                if (lec && body.status === 'published' && !body.youtube_url) toast('লাইভ আছে কিন্তু ভিডিও লিংক নেই — শিক্ষার্থী ভিডিও দেখবে না', 'error');
                loadItems();
              }).catch(function (e) { b.disabled = false; fail(e); });
            };
          });
        };
        X.del = function (id) {
          let c = LV[E.lv], r = find(id); if (!r) return;
          let k = c.embed ? cnt(r, c.embed.split('(')[0]) : 0;
          ctx.confirmDelete(r.title + (k ? ' (ভেতরের ' + bn(k) + 'টি ' + c.kid + 'সহ)' : ''), function () {
            api('DELETE', '/rest/v1/' + c.tbl + '?id=eq.' + enc(id), null, 'return=minimal').then(function () {
              E.items = E.items.filter(function (x) { return x.id !== id; }); ctx.renderMain(); toast(c.noun + ' মুছে ফেলা হয়েছে');
            }).catch(fail);
          });
        };
        X.live = function (id) {
          let r = find(id); if (!r || E.busy) return; let to = r.status === 'published' ? 'draft' : 'published';
          E.busy = true;
          api('PATCH', '/rest/v1/lectures?id=eq.' + enc(id), { status: to }, 'return=minimal').then(function () {
            r.status = to; ctx.renderMain(); toast(to === 'published' ? 'ক্লাস লাইভ হয়েছে' : 'ক্লাস ড্রাফটে গেছে');
          }).catch(fail).then(function () { E.busy = false; });
        };
        X.cbanner = function (id) {
          let c = E.courses.filter(function (x) { return x.id === id; })[0]; if (!c) return;
          ctx.openModal('কোর্সের ব্যানার', '<form id="f-sec" class="se-form"><div class="se-path">' + ico('i-cap') + '<span>' + esc(c.title) + '</span></div>'
            + '<div class="se-fs">' + ctx.renderImgUploaderHtml({ id: 'se-cb', label: 'কোর্সের ব্যানার', hint: 'ওয়েবসাইটের কোর্স কার্ডেও ব্যবহার হতে পারে', currentUrl: str(c.thumbnail), fieldName: 'banner' }) + '</div>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button></form>', function (box) {
              ctx.setupImgUploaderEvents(box, 'se-cb', function () { });
              $('#f-sec', box).onsubmit = function (ev) {
                ev.preventDefault(); let f = ev.target, v = f.elements.banner.value.trim(), b = f.querySelector('button[type=submit]');
                if (!okUrl(v)) return toast('লিংক http:// বা https:// দিয়ে শুরু হতে হবে', 'error');
                b.disabled = true;
                api('PATCH', '/rest/v1/courses?id=eq.' + enc(id), { thumbnail: v || null }, 'return=minimal').then(function () {
                  c.thumbnail = v || null; ctx.closeModal(); ctx.renderMain(); toast('ব্যানার সেভ হয়েছে');
                }).catch(function (e) { b.disabled = false; fail(e); });
              };
            });
        };

 /* page pieces */
        function thumb(url, ph, extra) {
          let has = url && okUrl(url);
          return '<span class="se-th' + (has ? '' : ' ph') + '">' + (has ? '<img src="' + esc(url) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' + (extra || '') : ph) + '</span>';
        }
        function backBtn() { return '<button type="button" class="se-back" data-se="lv" data-id="' + (E.lv - 1) + '">' + g('chevL') + '<span>পেছনে</span></button>'; }
        function statusKinds() {
          let live = 0, nolink = 0;
          E.items.forEach(function (x) { if (x.status === 'published') { live++; if (!x.youtube_url) nolink++; } });
          return { live: live, draft: E.items.length - live, nolink: nolink };
        }
        function ctxCard() {
          let l = E.lv, par = l === 1 ? E.course : l === 2 ? E.sub : E.chp;
          let url = l === 1 ? par.thumbnail : par.banner_url;
          let pIcon = l === 1 ? ico('i-cap') : l === 2 ? ico('i-book') : g('folder');
          let c = LV[l], chips = '', bar = '';
          if (!E.iload && !E.err) {
            if (l < 3) chips += chip('', l === 1 ? ico('i-book') : g('folder'), bn(E.items.length) + 'টি ' + c.noun);
            else {
              let k = statusKinds();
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
          let pub = c.status === 'published', n = cnt(c, 'subjects'), has = c.thumbnail && okUrl(c.thumbnail);
          return '<article class="se-cc" style="--i:' + Math.min(i, 10) + '"><button type="button" class="se-cc-open" data-se="course" data-id="' + esc(c.id) + '">'
            + '<span class="se-cover' + (has ? '' : ' ph') + '">' + (has ? '<img src="' + esc(c.thumbnail) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : ico('i-cap')) + '<span class="se-pill ' + (pub ? 'ok' : 'dr') + '">' + (pub ? 'চালু' : 'ড্রাফট') + '</span></span>'
            + '<span class="se-cc-b"><span class="se-nm">' + esc(c.title) + '</span><span class="se-chips">' + chip('', ico('i-book'), bn(n) + 'টি বিষয়') + '</span></span></button>'
            + '<div class="se-cc-f"><button type="button" class="abtn sm" data-se="cbanner" data-id="' + esc(c.id) + '">' + ico('i-image') + 'ব্যানার</button>'
            + '<button type="button" class="abtn sm se-pri" data-se="course" data-id="' + esc(c.id) + '">কনটেন্ট সাজান' + g('chevR') + '</button></div></article>';
        }
        function lecChips(x) {
          let h = '', live = x.status === 'published', vk = vidKind(x.youtube_url);
          if (!x.youtube_url) h += chip(live ? 'bad' : 'warn', g('warn'), 'ভিডিও লিংক নেই');
          else h += chip(vk.cls === 'ok' ? 'ok' : 'warn', g('play', 'fi'), vk.label || 'ভিডিও', vk.cls === 'ok' ? '' : 'এই লিংক পেজের ভেতরে চলবে না — “ভিডিও খুলুন” বাটন দেখাবে');
          if (x.unlock_at && new Date(x.unlock_at) > new Date()) h += chip('warn', ico('i-lock'), 'আনলক ' + new Date(x.unlock_at).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }));
          return h;
        }
        function subCard(x, i, n) {
          let c = LV[E.lv], k = cnt(x, c.embed.split('(')[0]), has = x.banner_url && okUrl(x.banner_url);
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
          let live = x.status === 'published', has = x.banner_url && okUrl(x.banner_url);
          let th = '<span class="se-th' + (has ? '' : ' ph') + '">' + (has ? '<img src="' + esc(x.banner_url) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : g('play', 'fi')) + '<span class="se-nob s">' + bn(x.sort) + '</span>' + (x.duration_min ? '<span class="se-dur">' + bn(x.duration_min) + ' মিনিট</span>' : '') + '</span>';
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
          let h = '';
          for (let i = 0; i < n; i++) h += '<div class="se-skrow"><span class="se-sk" style="width:88px;height:56px"></span><span><span class="se-sk" style="width:' + (62 - i * 9) + '%;height:14px"></span><span class="se-sk" style="width:34%;height:11px"></span></span></div>';
          return '<div class="se-list">' + h + '</div>';
        }
        function skCards() {
          let h = '';
          for (let i = 0; i < 3; i++) h += '<div class="se-cc"><span class="se-sk" style="aspect-ratio:16/9;border-radius:0"></span><div class="se-cc-b" style="gap:12px"><span class="se-sk" style="width:70%;height:15px"></span><span class="se-sk" style="width:36%;height:12px"></span></div><div class="se-cc-f"><span class="se-sk" style="flex:1;height:36px;border-radius:99px"></span></div></div>';
          return '<div class="se-cgrid">' + h + '</div>';
        }
        function stat(cls, icon, n, label, i) { return '<div class="se-stat ' + cls + '" style="--i:' + i + '"><i>' + icon + '</i><div><b>' + bn(n) + '</b><span>' + label + '</span></div></div>'; }
        function retry(msg, act) { return '<section class="se-state"><b style="color:var(--tx)">' + msg + '</b><button type="button" class="abtn sm" data-se="' + act + '">' + ico('i-refresh') + 'আবার চেষ্টা করুন</button></section>'; }

        X.render = function () {
          let hd = '<div class="pg-hd"><div><h2>এডিট সেকশন</h2></div></div>';
          if (!ctx.SMCL.on) hd += '<p style="margin:0 0 12px;font-size:12.5px;color:var(--or)">প্রিভিউ মোড — নমুনা ডেটা, সেভ হয় না।</p>';
          if (!E.cok) {
            if (!E.cload && !E.err) X.pull();
            return '<div class="se">' + hd + (E.err ? retry('কোর্সের তথ্য লোড করা যায়নি।', 'reload') : skCards()) + '</div>';
          }
          let an = E.anim; E.anim = false; let wrap = '<div class="se' + (an ? ' se-anim' : '') + '">';
          if (E.lv === 0) {
            let pubN = E.courses.filter(function (c) { return c.status === 'published'; }).length;
            return wrap + hd
              + (E.courses.length ? '<div class="se-cgrid">' + E.courses.map(courseCard).join('') + '</div>'
                : '<div class="se-empty"><span class="ic">' + ico('i-cap') + '</span><b>কোনো কোর্স নেই</b><p>আগে “কোর্সসমূহ” পেজে কোর্স যোগ করুন, তারপর এখানে তার ভেতরের কনটেন্ট সাজান।</p></div>')
              + '</div>';
          }
          let c = LV[E.lv], h = wrap + backBtn() + ctxCard();
          if (E.iload) return h + '<div class="se-lh"><h3>' + c.pl + '</h3></div>' + skRows(3) + '</div>';
          if (E.err) return h + retry('তথ্য লোড করা যায়নি।', 'reitems') + '</div>';
          let n = E.items.length;
          h += '<div class="se-lh"><h3>' + c.pl + '<em>' + bn(n) + '</em></h3>' + ''
            + (n ? '<button type="button" class="rb sm" data-se="edit">' + ico('i-plus') + '<span>নতুন ' + c.noun + '</span></button>' : '') + '</div>';
          if (!n) return h + '<div class="se-empty"><span class="ic">' + itemIcon(E.lv) + '</span><b>' + c.empty + '</b><p>' + c.tip + '</p><button type="button" class="rb" data-se="edit">' + ico('i-plus') + '<span>' + c.add + '</span></button></div></div>';
          h += '<div class="' + (E.lv < 3 ? 'se-cgrid' : 'se-list') + '" id="se-list">' + E.items.map(function (x, i) { return itemRow(x, i, n); }).join('') + '</div>';
          return h + '</div>';
        };

 /* events */
        X.bind = function () {
          let pg = document.getElementById('adm-pg'); if (!pg) return;
          pg.addEventListener('click', function (e) {
            let b = e.target.closest && e.target.closest('[data-se]'); if (!b || ctx.curMod !== 'secedit') return;
            let a = b.dataset.se, id = b.dataset.id || '';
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
            let r = e.target.closest && e.target.closest('[data-sid]'); if (!r || ctx.curMod !== 'secedit') return;
            E.drag = r.dataset.sid; r.classList.add('drag');
            try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', E.drag); } catch (x) { }
          });
          pg.addEventListener('dragover', function (e) {
            let r = e.target.closest && e.target.closest('[data-sid]'); if (!r || !E.drag) return;
            e.preventDefault(); $$('[data-sid].over', pg).forEach(function (x) { x.classList.remove('over'); }); if (r.dataset.sid !== E.drag) r.classList.add('over');
          });
          pg.addEventListener('dragend', function () { E.drag = ''; $$('[data-sid].drag, [data-sid].over', pg).forEach(function (x) { x.classList.remove('drag'); x.classList.remove('over'); }); });
          pg.addEventListener('drop', function (e) {
            let r = e.target.closest && e.target.closest('[data-sid]'); if (!r || !E.drag) return;
            e.preventDefault();
            let from = E.drag, to = r.dataset.sid; E.drag = '';
            if (from === to) return ctx.renderMain();
            let ids = E.items.map(function (x) { return x.id; }); ids.splice(ids.indexOf(from), 1); ids.splice(ids.indexOf(to), 0, from); reorder(ids);
          });
        };
        return X;
      })();

  ctx.SMCE = SMCE;
}
