// Admin Workspace: sidebar, modals, media uploader, global search, KPIs, modules, notifications, lock screen
import { $, $$, bn, esc, toEnNum, toast, errMsg, savedToast, renderAdminSkeleton, renderAdminError, ctx } from '../core/helpers.js?v=40';

export function initWorkspaceModule() {
      let MODULES = [
        { id: 'overview', grp: 'আজ', title: 'আজকের কাজ', sub: 'যা যা করতে হবে, এক জায়গায়', icon: 'i-grid' },
        { id: 'payments', grp: 'বিক্রি', title: 'পেমেন্ট যাচাই', sub: 'টাকা এসেছে কি না দেখে মিলিয়ে নিন', icon: 'i-bag', count: function () { return typeof ctx.SMCGP !== 'undefined' ? ctx.SMCGP.pendingCount() : 0; }, warn: true },
        { id: 'orders', grp: 'বিক্রি', title: 'অর্ডার', sub: 'কোর্স ভর্তি ও বইয়ের অর্ডার', icon: 'i-bag', count: function () { return ctx.DB.orders.filter(function (o) { return o.status === 'pending'; }).length + ((typeof SMCB !== 'undefined' && SMCB) ? SMCB.pending() : 0); }, warn: true },
        { id: 'bookorders', hidden: true, grp: 'বিক্রি', title: 'বই অর্ডার', sub: 'বইয়ের অর্ডার, পেমেন্ট ও কুরিয়ার', icon: 'i-bag', count: function () { return (typeof SMCB !== 'undefined' && SMCB) ? SMCB.pending() : 0; }, warn: true },
        { id: 'courses', grp: 'কনটেন্ট', title: 'কোর্স', sub: 'কোর্স যোগ, এডিট ও প্রকাশ', icon: 'i-cap', count: function () { return ctx.COURSES.length; } },
        { id: 'secedit', grp: 'কনটেন্ট', title: 'ক্লাস ও ভিডিও', sub: 'কোর্স → বিষয় → অধ্যায় → ক্লাস ও ভিডিও লিংক', icon: 'i-edit' },
        { id: 'books', grp: 'কনটেন্ট', title: 'বই', sub: 'বই যোগ, ছবি ও স্টক', icon: 'i-book', count: function () { return ctx.DB.books.length; } },
        { id: 'students', more: true, grp: 'আরও', title: 'শিক্ষার্থী', sub: 'শিক্ষার্থীর তালিকা ও কোর্স অ্যাক্সেস', icon: 'i-users', count: function () { return (ctx.SMCS.ready) ? ctx.DB.students.length : null; } },
        { id: 'teachers', more: true, grp: 'আরও', title: 'শিক্ষক', sub: 'শিক্ষকের পরিচিতি', icon: 'i-board' },
        { id: 'routine', more: true, grp: 'আরও', title: 'ক্লাস রুটিন', sub: 'সাপ্তাহিক লাইভ ক্লাস ও ম্যারাথন', icon: 'i-cal' },
        { id: 'publish', more: true, hidden: !ctx.SMCL.on, grp: 'আরও', title: 'প্রকাশ ও ড্রাফট', sub: 'কোনটা প্রকাশিত, কোনটা ড্রাফট', icon: 'i-check' },
        { id: 'marketing', more: true, grp: 'আরও', title: 'কুপন ও নোটিশ', sub: 'ডিসকাউন্ট কোড ও নোটিশ', icon: 'i-horn' },
        { id: 'content', more: true, hidden: !ctx.SMCL.on, grp: 'আরও', title: 'ওয়েবসাইটের লেখা', sub: 'অ্যাবাউট, FAQ, ধাপ, মতামত ও ব্যাচ', icon: 'i-cog' },
        { id: 'sdash', more: true, hidden: !ctx.SMCL.on, grp: 'আরও', title: 'স্টুডেন্ট ড্যাশবোর্ড', sub: 'ব্যানার, এক্সাম, রিভিউ ও সাপোর্ট', icon: 'i-users' },
        { id: 'settings', more: true, grp: 'আরও', title: 'সেটিংস', sub: 'হোমপেজ ও পেমেন্ট সেটিংস', icon: 'i-cog' },
        { id: 'media', hidden: true, grp: 'আরও', title: 'ছবির গ্যালারি', sub: 'আপলোড করা ছবি', icon: 'i-image', count: function () { return (ctx.DB.mediaLibrary || []).length; } },
        { id: 'profile', hidden: true, grp: 'অ্যাকাউন্ট', title: 'আমার প্রোফাইল', sub: 'অ্যাডমিন তথ্য, সেশন ও ব্যাকআপ', icon: 'i-users' }
      ];

      
      let modFilter = { courseCat: 'all', courseQ: '', bookTab: 'all', bookQ: '', orderTab: 'pending', orderQ: '', studentQ: '' };
      let chartPeriod = '30d';

      function toggleDrawer(open) {
        $('#adm-sb').classList.toggle('o', !!open);
        $('#adm-ov').classList.toggle('o', !!open);
      }
      $('#btn-menu').addEventListener('click', function () { toggleDrawer(true); });
      $('#sb-close').addEventListener('click', function () { toggleDrawer(false); });
      $('#adm-ov').addEventListener('click', function () { toggleDrawer(false); });

      let sbMore = false;
      function renderSidebar() {
        let html = '', lastGrp = '', moreHtml = '', moreOn = false;
        MODULES.forEach(function (m) {
          if (m.hidden) return;
          let cnt = m.count ? m.count() : null;
          let on = m.id === ctx.curMod || (m.id === 'orders' && ctx.curMod === 'bookorders');
          let item = '<button type="button" class="nav-i' + (on ? ' on' : '') + (m.warn && cnt > 0 ? ' warn' : '') + '" data-nav="' + m.id + '">'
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
        let openMore = sbMore || moreOn;
        html += '<button type="button" class="nav-i sb-more-t" data-sbmore="1" aria-expanded="' + openMore + '"><svg><use href="#i-more"/></svg><span>' + (openMore ? 'কম দেখুন' : 'আরও দেখুন') + '</span></button>'
          + (openMore ? '<div class="sb-more">' + moreHtml + '</div>' : '');
        $('#sb-nav').innerHTML = html;

        let mobMap = { overview: 'overview', courses: 'courses', secedit: 'courses', routine: 'courses', books: 'books', orders: 'orders', bookorders: 'orders', students: 'overview', teachers: 'overview', marketing: 'settings', content: 'settings', sdash: 'settings', settings: 'settings' };
        $$('#mob-bar button').forEach(function (b) {
          b.classList.toggle('on', b.dataset.nav === (mobMap[ctx.curMod] || ctx.curMod));
        });

        let mObj = MODULES.filter(function (x) { return x.id === ctx.curMod; })[0] || MODULES[0];
        $('#top-title').textContent = mObj.title;
        $('#top-sub').textContent = mObj.sub;
        updateNotifDot();
        if (typeof syncAdminChip === 'function') syncAdminChip();
      }

      function goModule(id) {
        if (!MODULES.some(function (m) { return m.id === id; })) id = 'overview';
        ctx.curMod = id;
        toggleDrawer(false);
        try {
          if (location.hash !== '#' + id) { try { history.replaceState(null, '', '#' + id); } catch (e) { } }
        } catch (e) { }
        renderSidebar();
        renderMain();
        let pgE = $('#adm-pg'); if (pgE) { pgE.classList.remove('pg-in'); void pgE.offsetWidth; pgE.classList.add('pg-in'); setTimeout(function () { pgE.classList.remove('pg-in'); }, 700); }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      document.addEventListener('click', function (e) {
        let mt = e.target.closest('[data-sbmore]');
        if (mt) { e.preventDefault(); sbMore = !sbMore; renderSidebar(); return; }
        let navBtn = e.target.closest('[data-nav]');
        if (navBtn) {
          e.preventDefault();
          goModule(navBtn.dataset.nav);
        }
      });

      window.addEventListener('hashchange', function () {
        let h = location.hash.slice(1);
        if (MODULES.some(function (m) { return m.id === h; }) && h !== ctx.curMod) {
          goModule(h);
        }
      });

 /* MODAL SHEET HELPERS */
      let shE = $('#sh'), shOv = $('#sh-ov'), shT = $('#sht'), shB = $('#shb');
      let shDirty = false;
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
        let old = document.getElementById('cfm-ov'); if (old) old.remove();
        let ov = document.createElement('div');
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
          let b = e.target.closest('[data-c]');
          if (b) done(b.dataset.c === 'yes'); else if (e.target === ov) done(false);
        });
        document.addEventListener('keydown', key, true);
        document.body.appendChild(ov);
        let y = ov.querySelector('[data-c=yes]'); if (y) y.focus();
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
        let old = document.getElementById('imgbb-ov'); if (old) old.remove();
        let ov = document.createElement('div');
        ov.id = 'imgbb-ov'; ov.className = 'cfm-ov'; ov.style.zIndex = '99999';
        ov.innerHTML = '<div class="cfm" role="alertdialog" aria-modal="true" style="max-width:440px;width:92vw">'
          + '<p style="margin:0 0 6px"><b>ছবি আপলোডের কী দিন</b></p>'
          + '<p style="margin:0 0 10px;font-size:13px;opacity:.75">ছবি আপলোডের জন্য একবারই লাগবে। <a href="https://api.imgbb.com/" target="_blank" rel="noopener" style="color:#1f6fd6">api.imgbb.com</a> থেকে ফ্রি Key নিন। আপনার ফর্মের তথ্য মুছবে না।</p>'
          + '<input id="imgbb-k" autocomplete="off" spellcheck="false" placeholder="API কী" style="width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid var(--ln);font-size:15px;margin-bottom:12px">'
          + '<div class="cfm-act"><button type="button" class="abtn" data-c="no">বাতিল</button><button type="button" class="rb" data-c="yes">সেভ করে আপলোড করুন</button></div></div>';
        function done(yes) {
          document.removeEventListener('keydown', key, true);
          let k = ov.querySelector('#imgbb-k').value.trim();
          if (yes && !k) { toast('API Key লিখুন'); document.addEventListener('keydown', key, true); return; }
          ov.remove();
          if (yes) {
            if (!ctx.DB.site) ctx.DB.site = {};
            ctx.DB.site.imgbbApiKey = k;
            try { localStorage.setItem('smc_imgbb_key', k); } catch (ex) { }
            try { ctx.saveDB(); } catch (ex) { }
            toast('✓ ছবি আপলোডের কী সেভ হয়েছে');
            if (onKey) onKey(k);
          } else if (onCancel) { onCancel(); }
        }
        function key(e) { if (e.key === 'Escape') { e.stopPropagation(); done(false); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); } }
        ov.addEventListener('click', function (e) {
          let b = e.target.closest('[data-c]');
          if (b) done(b.dataset.c === 'yes'); else if (e.target === ov) done(false);
        });
        document.addEventListener('keydown', key, true);
        document.body.appendChild(ov);
        ov.querySelector('#imgbb-k').focus();
      }

 /* IMGBB IMAGE STORAGE MODULE */
      function uploadToImgBB(fileOrBase64, onProgress, onSuccess, onError) {
        let P = !!(window.SMC_CONFIG && window.SMC_CONFIG.uploadProxy); /* true: server holds the ImgBB key */
        let key = P ? 'proxy' : ((ctx.DB.site && ctx.DB.site.imgbbApiKey) || localStorage.getItem('smc_imgbb_key') || '');
        if (!key || key.trim() === '') {
          /* v20: ask for the key in a small overlay ON TOP of the editor. The old code opened a full modal,
             which replaced the open course/teacher/book form — the upload then finished into a form that no
             longer existed, so the picture never reached the record. */
          return smcAskImgbbKey(function () {
            uploadToImgBB(fileOrBase64, onProgress, onSuccess, onError);
          }, function () { if (onError) onError('আপলোডের কী দেওয়া হয়নি'); });
        }

        let formData = new FormData();
        formData.append('image', fileOrBase64);

        let xhr = new XMLHttpRequest();

        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable && onProgress) {
            let pct = Math.round((e.loaded / e.total) * 100);
            onProgress(pct);
          }
        };

        xhr.onload = function () {
          try {
            let res = JSON.parse(xhr.responseText);
            if (res.success && res.data) {
              let item = {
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
              let msg = (res.error && res.error.message) || 'আপলোড ব্যর্থ হয়েছে';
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
          ctx.SMCL.token().then(function (t) {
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
        if (!ctx.DB.mediaLibrary) ctx.DB.mediaLibrary = [];
        let existingIdx = ctx.DB.mediaLibrary.findIndex(function (x) { return x.url === item.url; });
        if (existingIdx > -1) {
          ctx.DB.mediaLibrary.splice(existingIdx, 1);
        }
        ctx.DB.mediaLibrary.unshift(item);
        ctx.saveDB();
      }

      function renderImgUploaderHtml(opts) {
        let id = opts.id || ('upl-' + Math.random().toString(36).slice(2, 7));
        let label = opts.label || 'ছবি আপলোড করুন';
        let hint = opts.hint || 'PNG, JPG, WEBP ফরম্যাট সমর্থিত';
        let val = opts.currentUrl || '';
        let fld = opts.fieldName || 'image';
        let pClass = opts.previewClass || '';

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
        let uploaderBox = $('#' + id + '-box', box);
        if (!uploaderBox) return;

        let dropzone = $('#' + id + '-dropzone', uploaderBox);
        let fileInput = $('#' + id + '-file', uploaderBox);
        let browseBtn = $('#' + id + '-browse-btn', uploaderBox);
        let urlInput = $('#' + id + '-url-input', uploaderBox);
        let previewWrap = $('#' + id + '-preview-wrap', uploaderBox);
        let previewImg = $('#' + id + '-preview-img', uploaderBox);
        let removeBtn = $('#' + id + '-remove-btn', uploaderBox);
        let progressBar = $('#' + id + '-progress', uploaderBox);
        let progressFill = $('#' + id + '-progress-fill', uploaderBox);
        let progressText = $('#' + id + '-progress-text', uploaderBox);
        let pasteBtn = $('#' + id + '-paste-btn', uploaderBox);
        let dimEl = $('#' + id + '-dim', uploaderBox);
        if (previewImg && dimEl && !previewWrap.classList.contains('avatar') && !previewWrap.classList.contains('book')) {
          previewImg.addEventListener('load', function () {
            let w = previewImg.naturalWidth, h = previewImg.naturalHeight;
            if (!w || !h) { dimEl.style.display = 'none'; return; }
            let off = Math.abs(w / h - 16 / 9) > 0.08;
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
            let v = urlInput.value.trim();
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
        let curKey = (ctx.DB.site && ctx.DB.site.imgbbApiKey) || localStorage.getItem('smc_imgbb_key') || '';
        let html = ''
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
            let k = e.target.key.value.trim();
            if (!k) return toast('API Key লিখুন');
            if (!ctx.DB.site) ctx.DB.site = {};
            ctx.DB.site.imgbbApiKey = k;
            try { localStorage.setItem('smc_imgbb_key', k); } catch (ex) { }
            ctx.saveDB();
            closeModal();
            toast('✓ ImgBB API Key সেভ হয়েছে!');
            if (callback) callback(k);
          };
        });
      }

      function openImageLightbox(url, title) {
        if (!url) return;
        let html = ''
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
        let list = ctx.DB.mediaLibrary || [];
        let curKey = (ctx.DB.site && ctx.DB.site.imgbbApiKey) || localStorage.getItem('smc_imgbb_key') || '';

        let html = ''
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
            let sz = m.size ? Math.round(m.size / 1024) + ' KB' : '';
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
      let spEl, spOv, spInp, spBody, spCnt, spItems = [], spAct = 0, spHide, spLast;
      function spRecent() { try { return JSON.parse(localStorage.getItem('smc_recent_q')) || []; } catch (e) { return []; } }
      function spSaveRecent(q) {
        q = (q || '').trim(); if (q.length < 2) return;
        let r = spRecent().filter(function (x) { return x !== q; }); r.unshift(q);
        try { localStorage.setItem('smc_recent_q', JSON.stringify(r.slice(0, 5))); } catch (e) { }
      }
      let SP_ACTIONS = [
        { t: 'নতুন কোর্স যোগ করুন', ic: 'i-cap', run: function () { openCourseEditor(null); } },
        { t: 'নতুন বই যোগ করুন', ic: 'i-book', run: function () { openBookEditor(null); } },
        { t: 'নতুন শিক্ষার্থী যোগ করুন', ic: 'i-users', run: function () { openStudentEditor(null); } },
        { t: 'নতুন কুপন তৈরি করুন', ic: 'i-horn', run: function () { qaGo('marketing', 'new-coupon'); } },
        { t: 'নতুন শিক্ষক যোগ করুন', ic: 'i-board', run: function () { qaGo('teachers', 'new-teacher'); } },
        { t: 'MCQ অ্যাডমিন খুলুন (এক্সাম)', ic: 'i-exam', run: function () { location.href = 'mcq/'; } }
      ];
      function spJoin() { return [].slice.call(arguments).map(function (v) { return v == null ? '' : v; }).join(' '); }
      function spCollect(q) {
        let items = [], raw = q.trim();
        function page(m, grp) { return { grp: grp, ic: m.icon, t: m.title, sub: m.sub, ty: 'পেজ', run: function () { goModule(m.id); } }; }
        function act(x, grp) { return { grp: grp, ic: x.ic, t: x.t, ty: 'কাজ', run: x.run }; }
        if (!raw) {
          spRecent().forEach(function (r) { items.push({ grp: 'সাম্প্রতিক সার্চ', ic: 'i-search', t: r, ty: 'সার্চ', q: r }); });
          SP_ACTIONS.slice(0, 4).forEach(function (x) { items.push(act(x, 'দ্রুত কাজ')); });
          MODULES.filter(function (m) { return !m.hidden && m.id !== ctx.curMod; }).slice(0, 6).forEach(function (m) { items.push(page(m, 'পেজে যান')); });
          return items;
        }
        let a = raw.toLowerCase(), b = toEnNum(raw).toLowerCase();
        function hit(str) { str = String(str).toLowerCase(); return str.indexOf(a) > -1 || (b !== a && str.indexOf(b) > -1); }
        ctx.COURSES.filter(function (c) { return hit(spJoin(c.title, c.cat, c.teacher)); }).slice(0, 5).forEach(function (c) {
          items.push({ grp: 'কোর্স', ic: 'i-cap', t: c.title, sub: '৳' + bn(c.price) + ' · ' + (c.cat || ''), ty: 'কোর্স', run: function () { openCourseEditor(c.id); } });
        });
        ctx.DB.books.filter(function (x) { return hit(spJoin(x.t, x.s, x.au)); }).slice(0, 5).forEach(function (x) {
          items.push({ grp: 'বই', ic: 'i-book', t: x.t + (x.s ? ' — ' + x.s : ''), sub: '৳' + bn(x.p) + ' · ' + (x.au || ''), ty: 'বই', run: function () { openBookEditor(x.id); } });
        });
        ctx.DB.orders.filter(function (o) { return hit(spJoin(o.id, o.student, o.phone, o.item)); }).slice(0, 5).forEach(function (o) {
          items.push({ grp: 'অর্ডার', ic: 'i-bag', t: o.id + ' — ' + o.student, sub: o.item + ' · ৳' + bn(o.amount) + ' · ' + (ctx.ST_LBL[o.status] || o.status), ty: 'অর্ডার', run: function () { openInvoiceModal(o.id); } });
        });
        ctx.DB.students.filter(function (x) { return hit(spJoin(x.name, x.phone, x.email)); }).slice(0, 5).forEach(function (x) {
          items.push({ grp: 'শিক্ষার্থী', ic: 'i-users', t: x.name, sub: spJoin(x.phone, x.cls ? '· ' + x.cls : ''), ty: 'শিক্ষার্থী', run: function () { openStudentEditor(x.id); } });
        });
        ((ctx.SMCGP.list) || []).filter(function (p) { return hit(spJoin(p.trx, p.order_id, p.method)); }).slice(0, 5).forEach(function (p) {
          items.push({ grp: 'পেমেন্ট (TrxID)', ic: 'i-bag', t: 'TrxID ' + p.trx, sub: spJoin(p.method, '· ৳' + bn(p.amount), p.status ? '· ' + p.status : ''), ty: 'পেমেন্ট', run: function () { goModule('payments'); } });
        });
        ((SMCB.list) || []).filter(function (o) { return hit(spJoin(o.id, o.name, o.phone, o.trx)); }).slice(0, 5).forEach(function (o) {
          items.push({ grp: 'বই অর্ডার', ic: 'i-bag', t: o.id + ' — ' + o.name, sub: spJoin(o.phone, '· ৳' + bn(o.total)), ty: 'বই অর্ডার', run: function () { boF.q = o.id; boF.tab = BO_ST[o.status] ? o.status : 'pending'; goModule('bookorders'); } });
        });
        (ctx.DB.teachers || []).filter(function (t) { return hit(spJoin(t.name)); }).slice(0, 3).forEach(function (t) {
          items.push({ grp: 'শিক্ষক', ic: 'i-board', t: t.name, ty: 'শিক্ষক', run: function () { goModule('teachers'); } });
        });
        (ctx.DB.coupons || []).filter(function (c) { return hit(spJoin(c.code)); }).slice(0, 3).forEach(function (c) {
          items.push({ grp: 'কুপন', ic: 'i-horn', t: c.code, ty: 'কুপন', run: function () { goModule('marketing'); } });
        });
        SP_ACTIONS.filter(function (x) { return hit(x.t); }).forEach(function (x) { items.push(act(x, 'কাজ')); });
        MODULES.filter(function (m) { return !m.hidden && hit(m.title + ' ' + m.sub); }).slice(0, 4).forEach(function (m) { items.push(page(m, 'পেজ')); });
        return items;
      }
      function spRender() {
        let q = spInp.value, items = spCollect(q), html = '', last = null;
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
        let rows = spBody.querySelectorAll('.sp-row');
        if (!rows.length) return;
        spAct = (n + rows.length) % rows.length;
        [].forEach.call(rows, function (r, k) { r.classList.toggle('on', k === spAct); });
        if (scroll) rows[spAct].scrollIntoView({ block: 'nearest' });
      }
      function spRun(n) {
        let it = spItems[n]; if (!it) return;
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
            let r = e.target.closest('.sp-row'); if (r && Number(r.dataset.i) !== spAct) spSetActive(Number(r.dataset.i), false);
          });
          spBody.addEventListener('click', function (e) { let r = e.target.closest('.sp-row'); if (r) spRun(Number(r.dataset.i)); });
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
        let gs = $('#g-srch');
        if (spLast && spLast !== gs && spLast.focus && document.body.contains(spLast)) spLast.focus();
      }
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSearch(); });

 /* MODULE 1: CLEAN OVERVIEW DASHBOARD */
      function calcKPIs() {
        let live = true, c = live ? ctx.SMCO.counts : null, ord = ctx.DB.orders;
        let pend = function () { return ord.filter(function (o) { return o.status === 'pending'; }).length; };
        let localRev = ord.filter(function (o) { return o.status === 'success' || o.status === 'shipped'; }).reduce(function (s, o) { return s + Number(o.amount || 0); }, 0);
        let coursesOk = ctx.SMCC.ready, ordersOk = ctx.SMCO.ready;
        return {
 /* a real site shows the server's exact totals; null = not loaded yet (tile shows —) */
          totalRev: live ? (c ? Number(c.paid_revenue) : null) : localRev,
          totalEnrolled: live ? (c ? Number(c.enrollments) : null) : ctx.COURSES.reduce(function (s, x) { return s + Number(x.en || 0); }, 0),
          ordersTotal: live ? (c ? Number(c.orders) : (ordersOk ? ord.length : null)) : ord.length,
          pendingOrders: live ? (c ? Number(c.pending_orders) : (ordersOk ? pend() : null)) : pend(),
          students: live ? (c ? Number(c.students) : null) : ctx.DB.students.length,
          coursesTotal: coursesOk ? ctx.COURSES.length : null,
          coursesLive: coursesOk ? ctx.COURSES.filter(function (x) { return x.status === 'published'; }).length : null,
          pubBooks: ctx.DB.books.filter(function (b) { return b.st === 'pub'; }).length
        };
      }
      function kv(v) { return v == null ? '—' : bn(v); }

      /* "Course enrollment status" cards. Live site: real enrollment rows and verified course payments from the server
         (admin_overview_stats), never base number x price. */
      function enrollBars() {
        let live = true, note = live ? ctx.SMCV.note() : '';
        if (note) return note;
        let dash = function (t) { return '<div style="padding:15px;border-radius:20px;border:1px dashed var(--ln);color:var(--mu);font-size:14px">' + t + '</div>'; };
        if (live && !ctx.SMCC.ready) return dash('কোর্স লোড হচ্ছে…');
        if (!ctx.COURSES.length) return dash('এখনও কোনো কোর্স নেই।');
        let rows = ctx.COURSES.map(function (c) {
          let r = live ? ctx.SMCV.course(c.id) : null;
          let en = live ? Number((r && r.enrolled) || 0) : Number(c.en || 0);
          let rev = live ? Number((r && r.revenue) || 0) : en * Number(c.price || 0);
          return { c: c, en: en, rev: rev };
        });
        let mx = rows.reduce(function (m, x) { return Math.max(m, x.en); }, 0);
        return rows.map(function (x) {
          let c = x.c, pct = live ? (mx ? Math.round(x.en * 100 / mx) : 0) : Math.min(100, Math.round((x.en / 400) * 100));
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
        let k = calcKPIs();
        let chartNote = ctx.SMCV.note(); /* '' once the server numbers have loaded */
        let todayIdx = new Date().getDay();
        let todayClass = ctx.DB.routine.filter(function (r) { return r.dayIdx === todayIdx; })[0] || ctx.DB.routine[0] || { day: '', subject: 'কোনো ক্লাস নেই', time: '', teacher: '' };

        let html = ''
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
          + '    <div><b>' + bn(k.pubBooks) + '/' + bn(ctx.DB.books.length) + '</b><span>প্রকাশিত বই</span><small>' + kv(k.students) + ' জন শিক্ষার্থী</small></div>'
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
          + '    <div class="tbl-wrap"><table class="adm-tbl ov-tbl">'
          + '      <thead><tr><th>Order ID</th><th>শিক্ষার্থী</th><th>আইটেম</th><th>পেমেন্ট</th><th>স্ট্যাটাস</th><th>অ্যাকশন</th></tr></thead>'
          + '      <tbody>'
          + ctx.DB.orders.slice(0, 5).map(function (o) {
            let stCls = o.status === 'success' ? '' : (o.status === 'pending' ? 'pend' : (o.status === 'shipped' ? 'info' : 'fail'));
            let stTxt = o.status === 'success' ? 'Verified' : (o.status === 'pending' ? 'Pending' : (o.status === 'shipped' ? 'Shipped' : 'Failed'));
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
        let cv = $('#rev-chart');
        if (!cv) return;
        const canvasCtx = cv.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const rect = cv.parentElement.getBoundingClientRect();
        cv.width = rect.width * dpr;
        cv.height = rect.height * dpr;
        canvasCtx.scale(dpr, dpr);

        const w = rect.width, h = rect.height;
        canvasCtx.clearRect(0, 0, w, h);

 /* values are taka. the server's real totals (admin_overview_stats), no sample data */
        let data;
        const sr = ctx.SMCV.series({ '7d': 'd7', '30d': 'd30', '1y': 'y1' }[chartPeriod] || 'd30');
        if (!sr) return;
        const lab = function (st) {
          const dt = new Date(st + 'T00:00:00');
          if (isNaN(dt.getTime())) return '';
          if (chartPeriod === '7d') return dt.toLocaleDateString('bn-BD', { weekday: 'short' });
          if (chartPeriod === '1y') return dt.toLocaleDateString('bn-BD', { month: 'short' });
          return dt.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short' });
        };
        data = { labels: (sr.starts || []).map(lab), c: (sr.c || []).map(Number), b: (sr.b || []).map(Number) };
        if (data.labels.length < 2) return;
        const peak = Math.max.apply(null, data.c.concat(data.b));
        const maxVal = Math.max(peak, 1) * 1.15;
        const taka = function (v) { return v >= 1000 ? '৳' + bn(Math.round(v / 100) / 10) + 'k' : '৳' + bn(Math.round(v)); };
        const padL = 46, padR = 18, padT = 20, padB = 30;
        const cw = w - padL - padR, ch = h - padT - padB;

        canvasCtx.strokeStyle = 'rgba(24,20,32,0.06)';
        canvasCtx.lineWidth = 1;
        canvasCtx.font = '500 11.5px Outfit, sans-serif';
        canvasCtx.fillStyle = '#7d7b88';
        for (let g = 0; g <= 4; g++) {
          const gy = padT + (ch / 4) * g;
          canvasCtx.beginPath();
          canvasCtx.moveTo(padL, gy);
          canvasCtx.lineTo(w - padR, gy);
          canvasCtx.stroke();
          canvasCtx.fillText(taka(peak > 0 ? maxVal - (maxVal / 4) * g : 0), 4, gy + 4);
        }

        function plotSmooth(arr, strokeCol, fillTop) {
          const pts = arr.map(function (v, i) {
            return {
              x: padL + (cw / (arr.length - 1)) * i,
              y: padT + ch - (v / maxVal) * ch
            };
          });
          const grd = canvasCtx.createLinearGradient(0, padT, 0, padT + ch);
          grd.addColorStop(0, fillTop);
          grd.addColorStop(1, 'rgba(0,0,0,0)');

          canvasCtx.beginPath();
          canvasCtx.moveTo(pts[0].x, padT + ch);
          canvasCtx.lineTo(pts[0].x, pts[0].y);
          for (let i = 0; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) / 2;
            canvasCtx.bezierCurveTo(mx, pts[i].y, mx, pts[i + 1].y, pts[i + 1].x, pts[i + 1].y);
          }
          canvasCtx.lineTo(pts[pts.length - 1].x, padT + ch);
          canvasCtx.closePath();
          canvasCtx.fillStyle = grd;
          canvasCtx.fill();

          canvasCtx.beginPath();
          canvasCtx.moveTo(pts[0].x, pts[0].y);
          for (let j = 0; j < pts.length - 1; j++) {
            const mx2 = (pts[j].x + pts[j + 1].x) / 2;
            canvasCtx.bezierCurveTo(mx2, pts[j].y, mx2, pts[j + 1].y, pts[j + 1].x, pts[j + 1].y);
          }
          canvasCtx.strokeStyle = strokeCol;
          canvasCtx.lineWidth = 3;
          canvasCtx.stroke();

          pts.forEach(function (p) {
            canvasCtx.beginPath();
            canvasCtx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
            canvasCtx.fillStyle = '#ffffff';
            canvasCtx.fill();
            canvasCtx.strokeStyle = strokeCol;
            canvasCtx.lineWidth = 2.5;
            canvasCtx.stroke();
          });
        }

        canvasCtx.textAlign = 'left';
        if (peak > 0) {
          plotSmooth(data.c, '#ea3a49', 'rgba(234,58,73,0.32)');
          plotSmooth(data.b, '#e39b0b', 'rgba(224,148,0,0.18)');
        } else {
          canvasCtx.fillStyle = '#7d7b88'; canvasCtx.textAlign = 'center'; canvasCtx.font = '500 13px Outfit, sans-serif';
          canvasCtx.fillText('এই সময়ে কোনো বিক্রয় নেই', padL + cw / 2, padT + ch / 2);
          canvasCtx.font = '500 11.5px Outfit, sans-serif';
        }

        canvasCtx.fillStyle = '#6b6975';
        canvasCtx.textAlign = 'center';
        const every = (data.labels.length > 8 && cw / data.labels.length < 44) ? 2 : 1;/* 12 months on a phone: label every other one */
        data.labels.forEach(function (lb, i) {
          if (i % every) return;
          const lx = padL + (cw / (data.labels.length - 1)) * i;
          canvasCtx.fillText(lb, lx, h - 8);
        });
      }
      window.addEventListener('resize', function () {
        if (ctx.curMod === 'overview') drawRevenueChart();
      });

      /* ===== v19: batch/class helpers — the batches table (Admin → ওয়েবসাইট কনটেন্ট → ব্যাচ তালিকা)
         is the single source for every class dropdown, filter and default in the panel ===== */
      function batchNames() {
        return (((typeof ctx.DB !== 'undefined' ? ctx.DB.content : null) || {}).batches || [])
          .filter(function (b) { return b && b.active !== false && b.name; })
          .map(function (b) { return String(b.name); });
      }
      function batchDatalist(extra) {
        let names = batchNames();
        (extra || []).forEach(function (n) { n = String(n || '').trim(); if (n && names.indexOf(n) < 0) names.push(n); });
        return '<datalist id="smc-batch-dl">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
      }
      function catKeyOf(name) {
        let s = String(name || '').trim().toLowerCase();
        if (s.indexOf('ssc') === 0) return 'ssc';
        if (s.indexOf('hsc') === 0) return 'hsc';
        return (s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'other').slice(0, 24);
      }

 /* MODULE 2: COURSES & CURRICULUM MANAGER */
      function renderCourses() {
        let gd = ctx.SMCC.guard(); if (gd) return gd;
        let q = modFilter.courseQ.trim().toLowerCase();
        let cat = modFilter.courseCat;
 /* v19: filter tabs come from the courses' own class groups (derived from the batches table), not a fixed enum */
        let catKeys = ['all'];
        ctx.COURSES.forEach(function (c) { let k = c.catKey || 'other'; if (catKeys.indexOf(k) < 0) catKeys.push(k); });
        if (cat !== 'all' && catKeys.indexOf(cat) < 0) { modFilter.courseCat = 'all'; cat = 'all'; }
        let tabLbl = { ssc: 'SSC', hsc: 'HSC', c68: 'Class 6–8' };
        let list = ctx.COURSES.filter(function (c) {
          let matchCat = cat === 'all' || c.catKey === cat;
          let matchQ = !q || (c.title + ' ' + c.cat + ' ' + c.teacher).toLowerCase().indexOf(q) > -1;
          return matchCat && matchQ;
        });

        let html = ''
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
            let l = k === 'all' ? 'সব কোর্স (' + bn(ctx.COURSES.length) + ')'
              : tabLbl[k] || ((ctx.COURSES.filter(function (c) { return (c.catKey || 'other') === k; })[0] || {}).cat || k);
            return '<button type="button" class="tab-b ' + (cat === k ? 'on' : '') + '" data-ccat="' + esc(k) + '">' + esc(l) + '</button>';
          }).join('')
          + '  </div>'
          + '  <label class="srch-in"><svg><use href="#i-search"/></svg><input id="c-srch" type="search" value="' + esc(modFilter.courseQ) + '" placeholder="কোর্স খুঁজুন"></label>'
          + '</div>'

          + '<div class="grid-cards">'
          + list.map(function (c) {
            let off = c.old > c.price ? Math.round(((c.old - c.price) / c.old) * 100) : 0;
            return '<article class="adm-cc">'
              + '<div class="ban' + (c.thumbnail ? ' has-img' : '') + '" style="background:' + (c.thumbnail ? 'url(\'' + esc(ctx.cssVal(c.thumbnail, true)) + '\') center/cover no-repeat' : 'none') + '">'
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

      let BANNER_THEMES = {
        crimson: ['Crimson Signature', 'radial-gradient(circle at 50% 30%,rgba(223,34,50,.48),transparent 58%),linear-gradient(160deg,#1a0a0c,#050505)'],
        navy: ['Royal Navy Blue', 'radial-gradient(circle at 50% 30%,rgba(43,91,214,.55),transparent 55%),linear-gradient(160deg,#07122e,#050505)'],
        magenta: ['Deep Magenta', 'radial-gradient(circle at 50% 30%,rgba(214,31,122,.5),transparent 55%),linear-gradient(160deg,#240617,#050505)'],
        emerald: ['Emerald Matrix', 'radial-gradient(circle at 50% 30%,rgba(53,194,138,.45),transparent 55%),linear-gradient(160deg,#062118,#050505)'],
        amber: ['Golden Amber', 'radial-gradient(circle at 50% 30%,rgba(216,154,16,.48),transparent 55%),linear-gradient(160deg,#261a04,#050505)']
      };

      function openCourseEditor(courseId) {
        let existing = ctx.COURSES.filter(function (x) { return x.id === courseId; })[0];
        let BNS = batchNames(); /* v19: the batches table is the only source for the class dropdown */
        let fb = BNS[0] || '';
        let c = existing ? JSON.parse(JSON.stringify(existing)) : {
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

        let html = ''
          + '<form id="f-course" novalidate>'
          + lvPreviewHtml()
          + '  <div class="f-sec">মূল তথ্য</div>'
          + '  <div class="f-grid two">'
          + '    <label class="fld"><span>কোর্সের পূর্ণ নাম (Title)</span><input name="title" required value="' + esc(c.title) + '" placeholder="কোর্সের নাম"></label>'
          + '    <label class="fld"><span>ক্লাস / ব্যাচ (তালিকা: ওয়েবসাইট কনটেন্ট → ব্যাচ তালিকা)</span><select name="batch">'
          + [''].concat(BNS).map(function (n) { let cur = (c.chips || [])[0] || ''; return '<option value="' + esc(n) + '"' + (cur === n ? ' selected' : '') + '>' + (n || '— ব্যাচ বেছে নিন —') + '</option>'; }).join('')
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
          let lvC = lvBind(box, function (f) { return { img: f.thumbnail ? f.thumbnail.value : '', title: f.title.value, price: f.price.value, old: f.old.value }; });
          setupImgUploaderEvents(box, 'c-thumb', function (url) { c.thumbnail = url; lvC(); });
          $('#c-cancel', box).onclick = closeModal;
          $('#f-course', box).onsubmit = function (e) {
            e.preventDefault();
            let f = e.target;
            c.thumbnail = f.thumbnail ? f.thumbnail.value.trim() : '';
            if (!f.title.value.trim()) { f.title.focus(); return toast('কোর্সের নাম লিখুন'); }
            let bn0 = f.batch.value; /* v19: class comes from the batches table - cat/catKey derive from it so the card never contradicts itself */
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

            ctx.saveCourse(c).then(function () {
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
        let c0 = ctx.COURSES.filter(function (x) { return x.id === courseId; })[0];
        if (!c0) return;
        let c = JSON.parse(JSON.stringify(c0)); /* edit a copy; it replaces the course only after the server accepts the save */

        function drawContent() {
          let bHtml = (c.bundles || []).map(function (b, idx) {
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
              let grads = ['linear-gradient(135deg,#b81d29,#df2232)', 'linear-gradient(135deg,#0f2a7a,#2b5bd6)', 'linear-gradient(135deg,#7a0a45,#d61f7a)', 'linear-gradient(135deg,#7a5200,#d89a10)'];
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
            ctx.saveCourse(c).then(function () {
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
        let q = modFilter.bookQ.trim().toLowerCase();
        let tab = modFilter.bookTab;
        let list = ctx.DB.books.filter(function (b) {
          let matchTab = tab === 'all' || b.st === tab;
          let matchQ = !q || (b.t + ' ' + b.s + ' ' + b.au + ' ' + b.cat).toLowerCase().indexOf(q) > -1;
          return matchTab && matchQ;
        });

        let html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>বই ও ইনভেন্টরি</h2><p>প্রকাশিত ও আসন্ন বইয়ের কভার ছবি, মূল্য এবং স্টক নিয়ন্ত্রণ করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="abtn" data-act="book-waitlist"><svg><use href="#i-users"/></svg><span>ওয়েটলিস্ট</span></button>'
          + '    <button type="button" class="rb" data-act="new-book"><svg><use href="#i-plus"/></svg><span>নতুন বই যোগ করুন</span></button>'
          + '  </div>'
          + '</div>'

          + '<div class="tbar">'
          + '  <div class="tabs-p">'
          + '    <button type="button" class="tab-b ' + (tab === 'all' ? 'on' : '') + '" data-btab="all">সব বই (' + bn(ctx.DB.books.length) + ')</button>'
          + '    <button type="button" class="tab-b ' + (tab === 'pub' ? 'on' : '') + '" data-btab="pub">প্রকাশিত (' + bn(ctx.DB.books.filter(function (b) { return b.st === 'pub'; }).length) + ')</button>'
          + '    <button type="button" class="tab-b ' + (tab === 'soon' ? 'on' : '') + '" data-btab="soon">আসন্ন (' + bn(ctx.DB.books.filter(function (b) { return b.st === 'soon'; }).length) + ')</button>'
          + '  </div>'
          + '  <label class="srch-in"><svg><use href="#i-search"/></svg><input id="b-srch" type="search" value="' + esc(modFilter.bookQ) + '" placeholder="বই খুঁজুন"></label>'
          + '</div>'

          + '<div class="grid-books">'
          + list.map(function (b) {
            let soon = b.st === 'soon';
            return '<article class="adm-bk">'
              + '<div class="adm-bk-top">'
              + '  <div class="bk-cv' + (b.cover ? ' has-img' : ' no-img') + '" style="--a:' + esc(ctx.cssVal(b.a)) + ';--b:' + esc(ctx.cssVal(b.b)) + '">'
              + '    <small>SHAFIK<br>MATH CARE</small>'
              + '    <h3>' + esc(b.t) + '<b>' + esc(b.s) + '</b></h3>'
              + '    <em>' + esc(b.sym) + '</em>'
              + (b.cover ? '<img src="' + esc(b.cover) + '" alt="' + esc(b.t) + ' কভার" loading="lazy" data-fb="rm">' : '<span class="bk-nophoto">ছবি নেই</span>')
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
        if (!ctx.SMCL.on) {
          toast('ওয়েটলিস্ট সার্ভারে জমা হয় — শিক্ষার্থীরা নম্বর দিলে এখানে দেখা যাবে।');
          return;
        }
        toast('ওয়েটলিস্ট লোড হচ্ছে…');
        ctx.SMCL.api('GET', '/rest/v1/book_waitlist?select=book_id,phone,created_at&order=created_at.desc&limit=500').then(function (rows) {
          rows = rows || [];
          if (!rows.length) { openModal('বই ওয়েটলিস্ট', '<p style="margin:0;color:var(--mu)">এখনো কেউ নম্বর দেয়নি। সাইটের আসন্ন বইয়ের "প্রকাশ হলে জানাও" বাটনে নম্বর এলে এখানে দেখা যাবে।</p>'); return; }
          let name = {};
          (ctx.DB.books || []).forEach(function (b) { name[b.id] = b.t; });
          let byBook = {};
          rows.forEach(function (r) {
            let k = r.book_id;
            (byBook[k] = byBook[k] || []).push(r);
          });
          let total = rows.length;
          let allPhones = [];
          let html = '<p style="margin:0 0 12px;color:var(--mu)">মোট <b>' + bn(total) + '</b>টি নম্বর · <b>' + bn(Object.keys(byBook).length) + '</b>টি বই</p>'
            + '<div style="display:grid;gap:10px;max-height:56vh;overflow:auto">'
            + Object.keys(byBook).map(function (k) {
              let list = byBook[k], phones = list.map(function (r) { return r.phone; });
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
              let s = allPhones.join('\n');
              (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(s) : Promise.reject())
                .then(function () { toast(bn(allPhones.length) + 'টি নম্বর কপি হয়েছে'); })
                .catch(function () { toast('কপি করা যায়নি, CSV ডাউনলোড করুন', 'error'); });
            };
            box.querySelector('[data-wl="csv"]').onclick = function () {
              let cell = function (v) { let s2 = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s2)) s2 = "'" + s2; return '"' + s2.replace(/"/g, '""') + '"'; };
              let csv = '\ufeff' + 'Book,Phone,Date\r\n'
                + rows.map(function (r) { return [name[r.book_id] || r.book_id, r.phone, r.created_at ? new Date(r.created_at).toLocaleString('bn-BD') : ''].map(cell).join(','); }).join('\r\n');
              let a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
              a.download = 'book-waitlist.csv';
              document.body.appendChild(a); a.click(); a.remove();
            };
          });
        }).catch(function (e) { toast(errMsg(e), 'error'); });
      }

      function openBookEditor(bookId) {
        let existing = ctx.DB.books.filter(function (x) { return x.id === bookId; })[0];
        let b = existing ? JSON.parse(JSON.stringify(existing)) : {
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

        let html = ''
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
          let lvB = lvBind(box, function (f) { return { img: f.cover ? f.cover.value : '', title: f.t.value, price: f.p.value, old: f.o.value }; });
          setupImgUploaderEvents(box, 'bk-cover', function (url) { b.cover = url; lvB(); });
          [1, 2, 3, 4].forEach(function (n) { setupImgUploaderEvents(box, 'bk-g' + n, function () { }); });
          $('#f-book', box).onsubmit = function (e) {
            e.preventDefault();
            let f = e.target;
            if (!f.t.value.trim()) { f.t.focus(); return toast('বইয়ের নাম লিখুন'); }
            let cv = f.cover ? f.cover.value.trim() : '';
            if (cv && !/^(https?:)?\/\//i.test(cv) && cv.indexOf('data:image/') !== 0) { f.cover.focus(); return toast('কভার ছবির সঠিক লিংক দিন'); }
            b.cover = cv;
            let gal = [];
            for (let gi = 1; gi <= 4; gi++) {
              let gf = f['g' + gi], gv = gf ? gf.value.trim() : '';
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
              let idx = ctx.DB.books.findIndex(function (x) { return x.id === bookId; });
              if (idx > -1) ctx.DB.books[idx] = b;
            } else {
              ctx.DB.books.unshift(b);
            }
            ctx.saveDB();
            closeModal();
            renderMain();
            savedToast('বইয়ের তথ্য সেভ হয়েছে');
          };
        }, true);
      }

 /* MODULE 4: ORDERS & PAYMENTS */
      function syncFulfil(o) {
        let paid = o.status === 'success' || o.status === 'shipped';
        if (o.type === 'book') {
          let b = ctx.DB.books.filter(function (x) { return x.t === o.item; })[0];
          if (!b) return;
          if (paid && !o.stk) { b.stock = Math.max(0, (b.stock || 0) - 1); o.stk = 1; }
          else if (!paid && o.stk) { b.stock = (b.stock || 0) + 1; o.stk = 0; }
        } else {
          let c = ctx.COURSES.filter(function (x) { return x.title === o.item; })[0];
          if (!c) return;
          if (paid && !o.enr) { c.en = (c.en || 0) + 1; o.enr = 1; }
          else if (!paid && o.enr) { c.en = Math.max(0, (c.en || 0) - 1); o.enr = 0; }
        }
      }
      let ST_LBL = { pending: 'অপেক্ষমাণ', success: 'কনফার্মড', shipped: 'পাঠানো হয়েছে', failed: 'বাতিল/ব্যর্থ' };
      let PAY_LBL = { unpaid: 'অপরিশোধিত', submitted: 'যাচাই চলছে', paid: '✓ পেমেন্ট সম্পন্ন', refunded: 'রিফান্ডেড' };

      function renderPayments() {
        let P = ctx.SMCGP;
        let hd = '<div class="pg-hd py-hd">'
          + '  <div class="py-hd-l">'
          + '    <div class="py-title-row">'
          + '      <h2>পেমেন্ট যাচাই</h2>'
          + '      <label class="srch-in py-srch"><svg aria-hidden="true"><use href="#i-search"/></svg><input id="p-srch" type="search" aria-label="পেমেন্ট খুঁজুন" value="' + esc(P.q || '') + '" placeholder="খুঁজুন"></label>'
          + '    </div>'
          + '    <p class="py-sub">শিক্ষার্থীর পাঠানো Transaction ID মোবাইল ব্যাংকিং মেসেজের সাথে মিলিয়ে যাচাই করুন।</p>'
          + '  </div>'
          + '  <div class="pg-hd-act py-hd-r">'
          + '    <button type="button" class="abtn sm py-reload" data-gwreload="1" aria-label="রিফ্রেশ"><svg aria-hidden="true"><use href="#i-refresh"/></svg><span>রিফ্রেশ</span></button>'
          + '  </div>'
          + '</div>';
        if (!ctx.SMCL.on) return hd + '<section class="g-card"><p>সার্ভারের সাথে সংযোগ নেই।</p></section>';
        if (!P.ready) return hd + renderAdminSkeleton(4);
        if (P.err && !P.list.length) return hd + '<section class="g-card"><p>' + esc(P.err) + '</p><button type="button" class="abtn sm" data-gwreload="1">আবার চেষ্টা করুন</button></section>';

        let nos = P.nos();
        let q = String(P.q || '').trim().toLowerCase().replace(/^#/, '');
        let list = (P.list || []).filter(function (p) {
          let od = P.order(p) || {};
          let oid = p.order_id || (p.gw_intents || {}).order_id || '';
          return !q || (String(p.trx || '') + ' ' + String(od.phone || '') + ' ' + String(od.student || '') + ' ' + String(od.item || '') + ' ' + String(oid) + ' ' + pn2(nos[p.id]) + ' ' + String(p.method || '')).toLowerCase().indexOf(q) > -1;
        });
        let waiting = list.filter(function (p) { return p.status === 'pending'; }).length;

        let chips = [['', 'সব'], ['pending', 'যাচাই বাকি'], ['verified', 'যাচাই হয়েছে'], ['rejected', 'বাতিল']]
          .map(function (c) {
            return '<button type="button" class="tab-b ' + ((P.st || '') === c[0] ? 'on' : '') + '" data-gwst="' + c[0] + '">' + c[1] + '</button>';
          }).join('');

        let sumTxt = bn(list.length) + 'টি পেমেন্ট' + (waiting ? ' <span class="py-wait">· ' + bn(waiting) + 'টি বাকি</span>' : '');
        let cards = list.length ? '<div class="pc-grid py-list">' + list.map(function (p) { return payCardHtml(p, nos[p.id]); }).join('') + '</div>'
          : '<section class="g-card py-empty"><p>এই ফিল্টারে কোনো পেমেন্ট পাওয়া যায়নি।</p></section>';

        return hd
          + '<div class="tbar py-bar">'
          + '  <label class="srch-in py-srch-mb"><svg aria-hidden="true"><use href="#i-search"/></svg><input type="search" aria-label="পেমেন্ট খুঁজুন" data-py-srch-proxy="1" value="' + esc(P.q || '') + '" placeholder="খুঁজুন"></label>'
          + '  <div class="py-tabs-row">'
          + '    <div class="tabs-p py-tabs">' + chips + '</div>'
          + '    <div class="pc-sum">' + sumTxt + '</div>'
          + '  </div>'
          + '</div>'
          + cards;
      }

 /* Orders section: top switch (কোর্স | বই অর্ডার) + status tabs. No "সব" tab on either page. */
      function ordGrp(o) { return (o.status === 'success' || o.status === 'shipped') ? 'success' : (o.status === 'failed' ? 'failed' : 'pending'); }
      let OC_TABS = [['pending', 'অপেক্ষমাণ', 'pend'], ['success', 'কনফার্মড', 'ok'], ['failed', 'বাতিল', 'fail']];
      let OC_EMPTY = {
        pending: ['i-check-circle', 'কোনো অপেক্ষমাণ অর্ডার নেই', 'নতুন অর্ডার এলে এখানে দেখা যাবে।'],
        success: ['i-bag', 'এখনও কোনো কনফার্মড অর্ডার নেই', 'কনফার্ম করা অর্ডার এখানে জমা হবে।'],
        failed: ['i-x', 'কোনো বাতিল অর্ডার নেই', 'বাতিল বা ব্যর্থ অর্ডার এখানে দেখা যাবে।']
      };
      function ordTopHtml(active) {
        let cp = ctx.DB.orders.filter(function (o) { return ordGrp(o) === 'pending'; }).length;
        let bp = (typeof SMCB !== 'undefined' && SMCB) ? SMCB.pending() : 0;
        let t = function (id, ic, label, n) {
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
        let other = links.filter(function (l) { return l[2] > 0; });
        return '<div class="ord-empty"><span class="ic"><svg style="width:36px;height:36px;color:var(--mu)"><use href="#' + (hasQ ? 'i-search' : e[0]) + '"/></svg></span><b>' + (hasQ ? 'এই ট্যাবে কিছু মেলেনি' : e[1]) + '</b>'
          + '<small>' + (hasQ ? (other.length ? 'অন্য ট্যাবে মিলেছে:' : 'অন্য শব্দ দিয়ে খুঁজে দেখুন।') : e[2]) + '</small>'
          + (hasQ && other.length ? '<div class="ord-jump">' + other.map(function (l) { return '<button type="button" class="abtn sm" ' + attr + '="' + l[0] + '">' + l[1] + ' (' + bn(l[2]) + ')</button>'; }).join('') + '</div>' : '')
          + '</div>';
      }

      function renderOrders() {
        let top = ordTopHtml('orders');
        if (!ctx.SMCO.ready) return ordHd('কোর্স ও বইয়ের অর্ডার এক জায়গায়।') + top + (ctx.SMCO.err ? renderAdminError('অর্ডার লোড করা যায়নি।', 'data-act="reload-orders"') : renderAdminSkeleton(4));
        let tab = OC_TABS.some(function (t) { return t[0] === modFilter.orderTab; }) ? modFilter.orderTab : 'pending';
        let q = String(modFilter.orderQ || '').trim().toLowerCase();
        let base = ctx.DB.orders.filter(function (o) { return !q || (o.id + ' ' + o.student + ' ' + o.phone + ' ' + o.item).toLowerCase().indexOf(q) > -1; });
        let cnt = function (g) { return base.filter(function (o) { return ordGrp(o) === g; }).length; };
        let list = base.filter(function (o) { return ordGrp(o) === tab; });
        let ready = base.filter(bkElig).length;
        let rev = base.filter(function (o) { return ordGrp(o) === 'success'; }).reduce(function (a, o) { return a + (Number(o.amount) || 0); }, 0);
        let gpNos = ctx.SMCGP.nos();

        let cards = list.map(function (o) {
          let pst = o.payment_status || (o.status === 'success' || o.status === 'shipped' ? 'paid' : 'unpaid');
          let payBadge = pst === 'paid' ? '<span class="st-bd">✓ পেমেন্ট সম্পন্ন</span>'
            : pst === 'submitted' ? '<span class="st-bd pend">পেমেন্ট যাচাই চলছে</span>'
              : pst === 'refunded' ? '<span class="st-bd fail">রিফান্ডেড</span>'
                : '<span class="st-bd fail">পেমেন্ট হয়নি</span>';
          let gp = ctx.SMCGP.byOrder(o.id, gpNos), g = ordGrp(o);
          let canConfirm = g === 'pending' || (g === 'failed' && pst === 'paid');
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

        let links = OC_TABS.filter(function (t) { return t[0] !== tab; }).map(function (t) { return [t[0], t[1], cnt(t[0])]; });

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
          + (ctx.SMCL.on ? '<div class="tbar" style="margin-top:10px"><span style="color:var(--mu);font-size:13px">' + bn(base.length) + 'টি লোড হয়েছে' + ((ctx.SMCO.off || 0) > 0 ? ' (অফসেট ' + bn(ctx.SMCO.off) + ')' : '') + (ctx.SMCO.q ? ' · সার্চ: “' + esc(ctx.SMCO.q) + '”' : '') + '</span><div style="display:flex;gap:6px">'
            + '<button type="button" class="abtn sm" data-act="orders-prev"' + (ctx.SMCO.off ? '' : ' disabled') + '>← আগের</button>'
            + '<button type="button" class="abtn sm" data-act="orders-next"' + (ctx.SMCO.hasMore ? '' : ' disabled') + '>পরের →</button></div></div>' : '');
      }


      function openInvoiceModal(orderId) {
        let o = ctx.DB.orders.filter(function (x) { return x.id === orderId; })[0];
        if (!o) return;
        let html = ''
          + '<div style="padding:22px;border-radius:22px;border:1px solid var(--ln2);background:rgba(24,20,32,.03);margin-bottom:16px">'
          + '  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px dashed var(--ln2);padding-bottom:14px;margin-bottom:14px">'
          + '    <div><b style="font-size:19px;color:var(--ac)">SHAFIK MATH CARE</b><small style="display:block;color:var(--mu)">অফিসিয়াল পেমেন্ট রসিদ</small></div>'
          + '    <span class="st-bd">' + esc(ctx.ST_LBL[o.status] || o.status) + '</span>'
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
        let sn = ctx.SMCS.note();
        if (sn) return '<div class="pg-hd"><div><h2>শিক্ষার্থী ও অ্যাক্সেস</h2><p>রেজিস্টার্ড শিক্ষার্থীদের প্রোফাইল, ইমেইল ভেরিফিকেশন এবং কোর্স অ্যাক্সেস পরিচালনা করুন।</p></div></div>' + sn;
        let q = modFilter.studentQ.trim().toLowerCase();
        let list = ctx.DB.students.filter(function (s) {
          return !q || (s.name + ' ' + s.phone + ' ' + s.email + ' ' + s.dist + ' ' + s.cls).toLowerCase().indexOf(q) > -1;
        });

        let html = ''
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
              + (ctx.safeUrl(s.avatar) ? '<img src="' + esc(ctx.safeUrl(s.avatar)) + '" alt="" loading="lazy" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex:none">' : '<span style="width:38px;height:38px;border-radius:50%;background:var(--s2);display:grid;place-items:center;font-weight:800;color:var(--mu);flex:none">' + esc(initials(s.name)) + '</span>')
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
          + (ctx.SMCL.on ? '<div class="tbar" style="margin-top:10px"><span style="color:var(--mu);font-size:13px">' + bn(list.length) + ' জন দেখানো হচ্ছে' + ((ctx.SMCS.off || 0) > 0 ? ' (অফসেট ' + bn(ctx.SMCS.off) + ')' : '') + (ctx.SMCS.q ? ' · সার্চ: “' + esc(ctx.SMCS.q) + '”' : '') + '</span><div style="display:flex;gap:6px">'
            + '<button type="button" class="abtn sm" data-act="st-prev"' + (ctx.SMCS.off ? '' : ' disabled') + '>← আগের</button>'
            + '<button type="button" class="abtn sm" data-act="st-next"' + (ctx.SMCS.hasMore ? '' : ' disabled') + '>পরের →</button></div></div>' : '');

        return html;
      }

      function openStudentEditor(stId) {
        if (!stId) return toast('শিক্ষার্থী নিজে সাইটে রেজিস্ট্রেশন করে; অ্যাডমিন এখান থেকে নতুন অ্যাকাউন্ট খুলতে পারে না', 'info');
        return ctx.SMCS.editor(stId);
        let existing = ctx.DB.students.filter(function (x) { return x.id === stId; })[0];
        let dfb = batchNames()[0] || '';/* v19: default class comes from the batches list */
        let s = existing ? JSON.parse(JSON.stringify(existing)) : {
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

        let html = ''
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
            let f = e.target;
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
            s.avatar = ctx.safeUrl(f.avatar ? f.avatar.value : '');
            if (existing) {
              let idx = ctx.DB.students.findIndex(function (x) { return x.id === stId; });
              if (idx > -1) ctx.DB.students[idx] = s;
            } else {
              ctx.DB.students.unshift(s);
            }
            ctx.saveDB();
            closeModal();
            renderMain();
            savedToast('শিক্ষার্থীর প্রোফাইল আপডেট হয়েছে');
          };
        });
      }

 /* MODULE 6: LIVE ROUTINE & MARATHON SCHEDULER */
      function renderRoutine() {
        let todayIdx = new Date().getDay();
        let html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>ক্লাস রুটিন ও ম্যারাথন</h2><p>হোমপেজ, রুটিন পেজ এবং স্টুডেন্ট ড্যাশবোর্ডের ক্লাস টাইমটেবিল সরাসরি আপডেট করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="rb" data-act="new-marathon"><svg><use href="#i-plus"/></svg><span>ম্যারাথন ক্লাস যোগ</span></button>'
          + '  </div>'
          + '</div>'

          + '<section class="g-card" style="margin-bottom:20px">'
          + '  <div class="g-card-h"><div><h3><svg><use href="#i-cal"/></svg>সাপ্তাহিক ৭ দিনের রুটিন</h3><small>যেকোনো দিনে ক্লিক করে ক্লাসের সময় ও বিষয় পরিবর্তন করুন</small></div></div>'
          + '  <div class="rt-grid">'
          + ctx.DB.routine.map(function (r, idx) {
            let isToday = r.dayIdx === todayIdx;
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
          + '  <div class="g-card-h"><h3><svg><use href="#i-board"/></svg>ম্যারাথন ক্লাস শিডিউল (' + bn(ctx.DB.marathons.length) + ')</h3></div>'
          + '  <div class="grid-cards">'
          + ctx.DB.marathons.map(function (m) {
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
        let r = ctx.DB.routine[idx];
        if (!r) return;
        let html = ''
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
          let lkIn = $('input[name=link]', box), lkHint = $('#rt-lk-hint', box);
          function liveKind(v) {
            v = String(v || '').trim();
            if (!v) return { c: '', m: 'লাইভ লিংক বসালে শিক্ষার্থী ড্যাশবোর্ডের রুটিনে বাটন পাবে।' };
            if (!/^https?:\/\/\S+$/i.test(v)) return { c: 'bad', m: 'লিংক http:// বা https:// দিয়ে শুরু হতে হবে' };
            if (/^https?:\/\/(www\.|m\.)?(youtube\.com\/(watch\?(.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)[\w-]{11}/i.test(v)) return { c: 'ok', m: '✓ YouTube — পেজের ভেতরেই চলবে (“লাইভ ক্লাস দেখুন” বাটন)। চ্যানেলের লিংক নয়, লাইভের নির্দিষ্ট ভিডিও লিংক দিন।' };
            if (/^https?:\/\/(www\.|m\.|web\.)?facebook\.com\/([^\/?#]+\/videos\/|watch\/?\?(.*&)?v=\d|video\.php\?(.*&)?v=\d|reel\/\d)/i.test(v)) return { c: 'ok', m: '✓ Facebook লাইভ/ভিডিও — পেজের ভেতরেই চলবে (ভিডিও “Public” হতে হবে)। না চললে শিক্ষার্থী “লিংক খুলুন” বাটনও পাবে।' };
            if (/^https?:\/\/(www\.|player\.)?vimeo\.com\//i.test(v) || /^https?:\/\/drive\.google\.com\/file\/d\//i.test(v) || /\.(mp4|webm|m4v)(\?|#|$)/i.test(v)) return { c: 'ok', m: '✓ পেজের ভেতরেই চলবে' };
            return { c: 'warn', m: '↗ এই লিংক পেজের ভেতরে চলবে না (Zoom, Meet বা অন্য সাইট) — শিক্ষার্থী “লিংক খুলুন” বাটন পাবে, সেটা নতুন ট্যাবে খুলবে।' };
          }
          function showLk() { let k = liveKind(lkIn.value); lkHint.className = 'se-det ' + k.c; lkHint.textContent = k.m; }
          if (lkIn && lkHint) { lkIn.addEventListener('input', showLk); showLk(); }
          $('#f-rday', box).onsubmit = function (e) {
            e.preventDefault();
            let f = e.target;
            r.time = f.time.value.trim() || 'রাত ৮টা';
            r.subject = f.subject.value.trim() || 'Algebra';
            r.type = f.type.value;
            r.teacher = f.teacher.value.trim();
            r.link = f.link.value.trim();
            ctx.saveDB();
            closeModal();
            renderMain();
            savedToast(r.day + 'বারের রুটিন আপডেট হয়েছে');
          };
        });
      }

 /* MODULE 8: TEACHERS & MENTORS */
      function renderTeachers() {
        let html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>শিক্ষক প্যানেল</h2><p>হোমপেজ ও অ্যাবাউট পেজে প্রদর্শিত শিক্ষকদের তালিকা ও পরিচিতি পরিচালনা করুন।</p></div>'
          + '  <div class="pg-hd-act">'
          + '    <button type="button" class="rb" data-act="new-teacher"><svg><use href="#i-plus"/></svg><span>নতুন শিক্ষক যোগ</span></button>'
          + '  </div>'
          + '</div>'
          + '<div class="grid-cards">'
          + ctx.DB.teachers.map(function (t) {
            return '<div class="g-card hov" style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px">'
              + (ctx.safeUrl(t.avatar)
                ? '<img src="' + esc(ctx.safeUrl(t.avatar)) + '" alt="' + esc(t.name) + '" loading="lazy" style="width:72px;height:72px;border-radius:50%;object-fit:cover;box-shadow:0 12px 26px -10px rgba(223,34,50,.8)">'
                : '<div style="width:72px;height:72px;border-radius:50%;background:linear-gradient(160deg,' + esc(ctx.cssVal(t.color)) + ');display:grid;place-items:center;font-size:28px;font-weight:800;color:#fff;box-shadow:0 12px 26px -10px rgba(223,34,50,.8)">' + esc(t.init) + '</div>')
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
        let existing = ctx.DB.teachers.filter(function (x) { return x.id === tcId; })[0];
        let t = existing ? JSON.parse(JSON.stringify(existing)) : {
          id: 'tc-' + Date.now().toString(36),
          init: 'M',
          name: '',
          role: 'Math Mentor',
          bio: 'গণিতকে সহজ ও আনন্দের করে তোলাই লক্ষ্য।',
          color: '#ea3a49,#b81d29',
          courses: 'SSC & HSC Math'
        };
        let html = ''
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
            let f = e.target;
            t.avatar = f.avatar ? f.avatar.value.trim() : '';
            if (!f.name.value.trim()) return toast('শিক্ষকের নাম লিখুন');
            t.name = f.name.value.trim();
            t.role = f.role.value.trim();
            t.init = (f.init.value.trim() || t.name.charAt(0)).toUpperCase();
            t.courses = f.courses.value.trim();
            t.bio = f.bio.value.trim();
            if (existing) {
              let idx = ctx.DB.teachers.findIndex(function (x) { return x.id === tcId; });
              if (idx > -1) ctx.DB.teachers[idx] = t;
            } else {
              ctx.DB.teachers.push(t);
            }
            ctx.saveDB();
            closeModal();
            renderMain();
            savedToast('শিক্ষকের তথ্য সেভ হয়েছে');
          };
        });
      }

 /* MODULE 9: COUPONS, ANNOUNCEMENTS & SUPPORT CHAT */
      function renderMarketing() {
        let html = ''
          + '<div class="pg-hd">'
          + '  <div><h2>কুপন, নোটিশ ও সাপোর্ট চ্যাটবট</h2><p>চেকআউট ডিসকাউন্ট কুপন, স্টুডেন্ট ড্যাশবোর্ড নোটিশ এবং ফ্লোটিং চ্যাটবট উত্তর কাস্টমাইজ করুন।</p></div>'
          + '</div>'

          + '<div class="grid-2">'
          + '  <section class="g-card">'
          + '    <div class="g-card-h"><h3><svg class="fi"><use href="#i-star"/></svg>ডিসকাউন্ট কুপন কোড (' + bn(ctx.DB.coupons.length) + ')</h3><button type="button" class="rb sm" data-act="new-coupon"><svg><use href="#i-plus"/></svg>নতুন কুপন</button></div>'
          + '    <div style="display:grid;gap:10px">'
          + ctx.SMCK.note() + ctx.DB.coupons.map(function (cp, idx) {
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
          + ctx.DB.announcements.map(function (a, idx) {
            return '<div style="padding:15px;border-radius:20px;border:1px solid var(--ln);background:rgba(24,20,32,.03);display:flex;justify-content:space-between;gap:10px;align-items:flex-start">'
              + '<div>'
              + '  <span class="st-bd info" style="margin-bottom:6px">' + esc(a.target) + ' · ' + esc(a.time) + '</span>'
              + '  <b style="display:block;font-size:15px">' + esc(a.text) + '</b>'
              + '</div>'
              + '<div style="display:flex;gap:6px;flex-shrink:0">'
              + (ctx.SMCL.on ? '<button type="button" class="abtn sm" data-act="pin-notice" data-idx="' + idx + '">' + (a.pinned ? 'আনপিন' : 'পিন') + '</button>'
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
          + ctx.DB.chatQA.map(function (item, idx) {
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
          + '    <label class="fld"><span>ওয়েলকাম মেসেজ — চ্যাট খুললেই যেটা দেখায়</span><textarea id="chat-welcome" rows="2" placeholder="স্বাগত বার্তা লিখুন">' + esc((ctx.DB.chatMeta || {}).welcome || '') + '</textarea></label>'
          + '    <label class="fld"><span>অপরিচিত প্রশ্নের ফলব্যাক উত্তর</span><textarea id="chat-fallback" rows="2" placeholder="উত্তর লিখুন">' + esc((ctx.DB.chatMeta || {}).fallback || '') + '</textarea></label>'
          + '    <button type="button" class="abtn sm" data-act="save-chat-meta" style="align-self:start"><svg><use href="#i-check"/></svg>সেভ করুন</button>'
          + '  </div>'
          + '</section>';

        return html;
      }

 /* MODULE 10: WEBSITE CMS & SETTINGS */
      function renderSettings() {
        let s = ctx.DB.site;
        let g = ctx.SMCGW.data || ctx.SMCGW.def();
        function gn(k) { return String((g.numbers || {})[k] || ''); }
        let html = ''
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
          + (ctx.SMCGW.err ? '<p style="color:#d11f35">' + esc(ctx.SMCGW.err) + '</p>' : '')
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
        let s = ctx.DB.site;
        let todayIdx = new Date().getDay();
        let todayR = ctx.DB.routine.filter(function (r) { return r.dayIdx === todayIdx; })[0] || ctx.DB.routine[0] || { time: '', subject: 'কোনো ক্লাস নেই' };

        let html = ''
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
          + '<h4 style="margin:0 0 12px">লাইভ কোর্স কার্ড প্রিভিউ (' + bn(ctx.COURSES.length) + ')</h4>'
          + '<div class="grid-cards" style="margin-bottom:18px">'
          + ctx.COURSES.map(function (c) {
            let off = c.old > c.price ? Math.round(((c.old - c.price) / c.old) * 100) : 0;
            return '<div class="adm-cc" style="padding:12px">'
              + '<div class="ban' + (c.thumbnail ? ' has-img' : '') + '"' + (c.thumbnail ? ' style="background:url(\'' + esc(ctx.cssVal(c.thumbnail, true)) + '\') center/cover no-repeat"' : '') + '></div>'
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
        let p = String(em || '').split('@')[0].replace(/[._\-+]+/g, ' ').trim();
        return p ? p.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }) : '';
      }
      function adminData() {
        let d = Object.assign({ name: '', title: 'Super Admin', phone: '', city: '', bio: '', avatar: '' }, ctx.DB.admin || {});
        if (!String(d.name || '').trim()) d.name = sess('smc_admin_name') || nameFromEmail(sess('smc_admin_email')) || 'Admin';
        return d;
      }
      function adminKey() { let id = ctx.SMCL.uid(); return id ? 'admin.profile.' + id : ''; }
      function loadAdminProfile() {
        let k = adminKey();
        if (!ctx.SMCL.on || !k) return Promise.resolve();
        return ctx.SMCL.api('GET', '/rest/v1/site_settings?select=value&key=eq.' + encodeURIComponent(k)).then(function (r) {
          let v = r && r[0] && r[0].value;
          ctx.DB.admin = (v && typeof v === 'object') ? v : {};
          syncAdminChip();
          if (ctx.curMod === 'profile') renderMain();
        }).catch(function () { /* keep the account-based fallback; saving still works */ });
      }
      function saveAdminProfile(p) {
        if (!ctx.SMCL.on) return Promise.resolve(); /* preview mode (no server configured): nothing is saved anywhere */
        let k = adminKey();
        if (!k) return Promise.reject(new Error('no admin id'));
        return ctx.SMCL.api('POST', '/rest/v1/site_settings?on_conflict=key',
          { key: k, value: p, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
      }
      
      function initials(nm) {
        let w = String(nm || '').trim().split(/\s+/).filter(Boolean);
        return ((w[0] ? w[0].charAt(0) : 'S') + (w[1] ? w[1].charAt(0) : (w[0] || '').charAt(1))).toUpperCase();
      }
      function syncAdminChip() {
        let a = adminData(), av = $('#sb-av'), n = $('#sb-nm'), u = ctx.safeUrl(a.avatar);
        if (n) n.textContent = a.name;
        if (!av) return;
        if (u) { av.textContent = ''; av.style.backgroundImage = 'url("' + u.replace(/["\\\s]/g, encodeURIComponent) + '")'; av.style.backgroundSize = 'cover'; av.style.backgroundPosition = 'center'; }
        else { av.style.backgroundImage = ''; av.textContent = initials(a.name); }
      }
      function sess(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }

      function renderProfile() {
        let a = adminData(), email = sess('smc_admin_email');
        let u = ctx.safeUrl(a.avatar), t = Number(sess('smc_admin_login'));
        let when = t ? new Date(t).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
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
        let a = adminData(), email = sess('smc_admin_email');
        let html = ''
          + '<form id="f-admin" novalidate>'
          + renderImgUploaderHtml({ id: 'ad-avatar', label: 'প্রোফাইল ছবি', currentUrl: ctx.safeUrl(a.avatar), fieldName: 'avatar', previewClass: 'avatar', hint: 'বৃত্তাকার ছবি হিসেবে দেখাবে' })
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
            let f = e.target, nm = f.name.value.trim();
            if (!nm) return toast('নাম লিখুন');
            let next = {
              name: nm, title: f.title.value.trim() || 'Super Admin', phone: f.phone.value.trim(), city: f.city.value.trim(),
              bio: f.bio.value.trim(), avatar: ctx.safeUrl(f.avatar ? f.avatar.value : '')
            };
            let btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
            saveAdminProfile(next).then(function () {
              ctx.DB.admin = next; closeModal(); syncAdminChip(); renderMain(); savedToast('প্রোফাইল সেভ হয়েছে');
            }).catch(function () {
              if (btn) btn.disabled = false;
              toast('প্রোফাইল সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন', 'error');
            });
          };
        });
      }

      $('#adm-pg').addEventListener('click', function (e) {
        let b = e.target.closest('[data-pact]'); if (!b) return;
        let act = b.dataset.pact;
        if (act === 'edit') openAdminEdit();
        else if (act === 'lock') $('#btn-lock').click();
        else if (act === 'restore') { let fi = $('#ap-restore'); if (fi) fi.click(); }
        else if (act === 'backup') {
          let blob = new Blob([JSON.stringify(Object.assign({}, ctx.DB, { courses: ctx.COURSES }), null, 2)], { type: 'application/json' });
          let l = document.createElement('a');
          l.href = URL.createObjectURL(blob); l.download = 'smc-backup-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(l); l.click(); l.remove();
          setTimeout(function () { URL.revokeObjectURL(l.href); }, 1500);
          toast('ব্যাকআপ ডাউনলোড হয়েছে');
        }
      });
      $('#adm-pg').addEventListener('change', function (e) {
        if (e.target.id !== 'ap-restore' || !e.target.files[0]) return;
        let fr = new FileReader();
        fr.onload = function () {
          try {
            let d = JSON.parse(fr.result);
            if (!d || !Array.isArray(d.courses) || !Array.isArray(d.books)) throw 0;
            smcConfirm('ব্যাকআপ থেকে শুধু লোকাল ডেটা (অর্ডার, শিক্ষার্থী ইত্যাদি) ফিরবে। কোর্স, বই, শিক্ষক, ম্যারাথন ও সাইটের তথ্য সার্ভারেরটাই থাকবে। চালিয়ে যাবেন?', function () {
              let rc = d.courses, keepSrv = {}; delete d.courses;
              ctx.SRV_KEYS.forEach(function (k) { keepSrv[k] = ctx.DB[k]; });
              ctx.DB = d; ctx.SRV_KEYS.forEach(function (k) { ctx.DB[k] = keepSrv[k]; });
              if (!ctx.DB.site) ctx.DB.site = {}; if (!ctx.DB.mediaLibrary) ctx.DB.mediaLibrary = [];
              ctx.saveDB(); renderMain(); savedToast('ব্যাকআপ রিস্টোর হয়েছে');
            }, { yes: 'হ্যাঁ, রিস্টোর করুন' });
          } catch (err) { toast('ফাইলটি সঠিক ব্যাকআপ নয়, রিস্টোর ব্যর্থ'); }
        };
        fr.readAsText(e.target.files[0]);
      });

 /* sidebar profile card opens the profile page */
      (function () {
        let c = $('.sb-prof'); if (!c) return;
        c.setAttribute('role', 'button'); c.setAttribute('tabindex', '0'); c.setAttribute('aria-label', 'প্রোফাইল দেখুন');
        function go(e) { if (e.target.closest('#btn-lock')) return; goModule('profile'); }
        c.addEventListener('click', go);
        c.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('#btn-lock')) { e.preventDefault(); goModule('profile'); } });
      })();
      syncAdminChip();

 /* MAIN VIEW RENDERER & EVENT DELEGATION */
      function enhanceTables(root) {
        $$('.adm-tbl', root).forEach(function (t) {
          let hs = [].map.call(t.querySelectorAll('thead th'), function (h) { return h.textContent.trim(); });
          markSortable(t);
          addMobileSort(t);
          t.querySelectorAll('tbody tr').forEach(function (tr) {
            if (tr.children.length !== hs.length) return;
            [].forEach.call(tr.children, function (td, i) {
              if (td.firstElementChild && td.firstElementChild.classList.contains('tdv')) return;
              let w = document.createElement('div'); w.className = 'tdv';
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
      let BO_ST = { pending: ['অপেক্ষমাণ', 'pend'], confirmed: ['কনফার্মড', 'info'], shipped: ['কুরিয়ারে পাঠানো', 'info'], delivered: ['ডেলিভারি সম্পন্ন', ''], cancelled: ['বাতিল', 'fail'] };
      let BO_COURIERS = ['Pathao', 'Steadfast', 'RedX', 'Sundarban', 'SA Paribahan', 'পাঠাও/অন্যান্য'];
      let boF = { tab: 'pending', q: '' };
      let SMCB = (function () {
        let B = { list: [], ready: false, err: false, busy: false, timer: null, sig: null, n: 0, q: '', off: 0, hasMore: false }; /* q/off = server search + paging */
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
          if (!ctx.SMCL.on || B.busy) return Promise.resolve();
          B.busy = true;
 /* server-side search + offset paging (id, name, phone, district) */
          let srch = String(B.q || '').trim().replace(/[(),"\\]/g, ' ').trim(), url2 = '/rest/v1/book_orders?select=*&order=created_at.desc&limit=500&offset=' + (B.off || 0);
          if (srch) url2 += '&or=(' + ['id', 'name', 'phone', 'district'].map(function (c) { return c + '.ilike.' + encodeURIComponent('*' + srch + '*'); }).join(',') + ')';
          return ctx.SMCL.api('GET', url2).then(function (r) {
            let list = (r || []).map(from), sig = list.map(function (o) { return o.id + ':' + o.status + ':' + o.paid + ':' + o.courier + ':' + o.tracking + ':' + o.adminNote.length; }).join('|');
            let first = B.sig === null, changed = sig !== B.sig, prev = B.n;
            B.sig = sig; B.n = list.length; B.hasMore = list.length >= 500; B.list = list; B.ready = true; B.err = false;
            if (changed) {
              if (!first && list.length > prev) toast('নতুন বই অর্ডার এসেছে', 'info');
              ctx.updateMobileBadge(); renderSidebar();
              if (ctx.curMod === 'bookorders' && !document.querySelector('#bo-det')) renderMain();
            }
          }).catch(function (e) { if (!B.ready) { B.err = (e && e.status === 404) ? 'sql' : true; if (ctx.curMod === 'bookorders') renderMain(); } })
            .then(function () { B.busy = false; });
        };
        B.start = function () { if (!ctx.SMCL.on) return; clearInterval(B.timer); B.ready = false; B.err = false; B.sig = null; B.n = 0; B.busy = false; B.load(); B.timer = setInterval(function () { if (!document.hidden) B.load(); }, 30000); }; /* was 5s */
        B.reset = function () {
          clearInterval(B.timer); B.timer = null; B.ready = false; B.err = false; B.sig = null; B.n = 0; B.busy = false; B.list = []; B.q = ''; B.off = 0;
        };
        B.get = function (id) { return B.list.filter(function (o) { return o.id === id; })[0]; };
        B.pending = function () { return B.list.filter(function (o) { return o.status === 'pending'; }).length; };
        return B;
      })();
      ctx.SMCB = SMCB;
      ctx.renderSidebar = renderSidebar;
      ctx.renderMain = renderMain;
      ctx.openModal = openModal;
      ctx.closeModal = closeModal;
      ctx.confirmDelete = confirmDelete;
      ctx.smcConfirm = smcConfirm;
      ctx.renderImgUploaderHtml = renderImgUploaderHtml;
      ctx.setupImgUploaderEvents = setupImgUploaderEvents;
      ctx.batchDatalist = batchDatalist;
      ctx.loadAdminProfile = loadAdminProfile;
      ctx.updateNotifDot = updateNotifDot;

      function boDate(t, full) { if (!t) return '—'; let d = new Date(t); return d.toLocaleString('bn-BD', full ? { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
      function boBadge(st) { let x = BO_ST[st] || [st, '']; return '<span class="st-bd ' + x[1] + '">' + esc(x[0]) + '</span>'; }
      function boItemsTxt(o) { return o.items.map(function (i) { return i.title + ' ×' + bn(i.qty); }).join(', '); }
      function boQty(o) { return o.items.reduce(function (a, i) { return a + (Number(i.qty) || 0); }, 0); }
      function boPay(o) { return o.method === 'COD' ? 'ক্যাশ অন ডেলিভারি' : o.method; }
      function boPayChip(o) {
        if (o.method === 'COD') return o.paid ? '<span class="st-bd">টাকা পাওয়া গেছে</span>' : '<span class="st-bd soon">ডেলিভারিতে</span>';
        return o.paid ? '<span class="st-bd">✓ পেমেন্ট সম্পন্ন</span>' : '<span class="st-bd pend">পেমেন্ট যাচাই বাকি</span>';
      }
      /* Book order (.bo-*) styling lives in unified assets/css/admin.css */

      let BO_TABS = [['pending', 'অপেক্ষমাণ', 'pend'], ['confirmed', 'কনফার্মড', 'info'], ['shipped', 'পাঠানো', 'ship'], ['delivered', 'ডেলিভারড', 'ok'], ['cancelled', 'বাতিল', 'fail']];
      let BO_EMPTY = {
        pending: ['i-check-circle', 'কোনো অপেক্ষমাণ বই অর্ডার নেই', 'নতুন অর্ডার এলে এখানে দেখা যাবে।'],
        confirmed: ['i-book', 'পাঠানোর অপেক্ষায় কোনো অর্ডার নেই', 'কনফার্ম করা অর্ডার এখানে আসবে।'],
        shipped: ['i-bag', 'এখন রাস্তায় কোনো অর্ডার নেই', 'কুরিয়ারে পাঠানো অর্ডার এখানে দেখা যাবে।'],
        delivered: ['i-check-circle', 'এখনও কোনো ডেলিভারি সম্পন্ন হয়নি', 'ডেলিভারি হওয়া অর্ডার এখানে জমা হবে।'],
        cancelled: ['i-x', 'কোনো বাতিল অর্ডার নেই', 'বাতিল অর্ডার এখানে দেখা যাবে।']
      };
      function renderBookOrders() {
        let top = ordTopHtml('bookorders');
        if (!SMCB.ready) {
          return ordHd('কোর্স ও বইয়ের অর্ডার এক জায়গায়।') + top + (SMCB.err === 'sql' ? renderAdminError('টেবিল পাওয়া যায়নি — sql/step14_book_orders.sql ও step15_book_orders_admin.sql চালানো হয়েছে কি?') : SMCB.err ? renderAdminError('বই অর্ডার লোড করা যায়নি।', 'data-bo="reload"') : renderAdminSkeleton(4));
        }
        let L = SMCB.list, q = boF.q.trim().toLowerCase();
        let tab = BO_TABS.some(function (t) { return t[0] === boF.tab; }) ? boF.tab : 'pending';
        let base = L.filter(function (o) { return !q || (o.id + ' ' + o.name + ' ' + o.phone + ' ' + o.district + ' ' + o.trx + ' ' + o.tracking + ' ' + boItemsTxt(o)).toLowerCase().indexOf(q) > -1; });
        let cnt = function (s) { return base.filter(function (o) { return o.status === s; }).length; };
        let rev = base.filter(function (o) { return o.status === 'delivered'; }).reduce(function (a, o) { return a + o.total; }, 0);
        let list = base.filter(function (o) { return o.status === tab; });
        let links = BO_TABS.filter(function (t) { return t[0] !== tab; }).map(function (t) { return [t[0], t[1], cnt(t[0])]; });

        let cards = list.map(function (o) {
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
          + (ctx.SMCL.on ? '<div class="tbar" style="margin-top:10px"><span style="color:var(--mu);font-size:13px">' + bn(base.length) + 'টি লোড হয়েছে' + ((SMCB.off || 0) > 0 ? ' (অফসেট ' + bn(SMCB.off) + ')' : '') + (SMCB.q ? ' · সার্চ: “' + esc(SMCB.q) + '”' : '') + '</span><div style="display:flex;gap:6px">'
            + '<button type="button" class="abtn sm" data-bo="prev"' + (SMCB.off ? '' : ' disabled') + '>← আগের</button>'
            + '<button type="button" class="abtn sm" data-bo="next"' + (SMCB.hasMore ? '' : ' disabled') + '>পরের →</button></div></div>' : '');
      }

      function boWa(o) { let n = '88' + o.phone.replace(/\D/g, ''); return 'https://wa.me/' + n + '?text=' + encodeURIComponent('আসসালামু আলাইকুম ' + o.name + ', Shafik Math Care থেকে আপনার বই অর্ডার ' + o.id + ' সম্পর্কে...'); }
      function openBookOrder(id) {
        let o = SMCB.get(id); if (!o) return;
        let tl = [['অর্ডার করা হয়েছে', o.created, true], ['কনফার্ম', o.confirmed, !!o.confirmed], ['কুরিয়ারে পাঠানো', o.shipped, !!o.shipped], ['ডেলিভারি', o.delivered, !!o.delivered]];
        if (o.status === 'cancelled') tl.push(['বাতিল', o.cancelled, true]);
        let quick = '';
        if (o.status === 'pending') quick = '<button type="button" class="rb sm" data-bo="set" data-st="confirmed">কনফার্ম করুন</button><button type="button" class="abtn sm del" data-bo="set" data-st="cancelled">বাতিল</button>';
        else if (o.status === 'confirmed') quick = '<button type="button" class="rb sm" data-bo="set" data-st="shipped">কুরিয়ারে পাঠানো হয়েছে</button><button type="button" class="abtn sm del" data-bo="set" data-st="cancelled">বাতিল</button>';
        else if (o.status === 'shipped') quick = '<button type="button" class="rb sm" data-bo="set" data-st="delivered">ডেলিভারি সম্পন্ন</button><button type="button" class="abtn sm del" data-bo="set" data-st="cancelled">বাতিল</button>';
        else if (o.status === 'cancelled') quick = '<button type="button" class="abtn sm" data-bo="set" data-st="pending">আবার অপেক্ষমাণে নিন</button>';
        let html = '<div id="bo-det" data-id="' + esc(o.id) + '">'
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
        let o = SMCB.get(id); if (!o) return Promise.resolve();
        let g = function (i) { let e = document.getElementById(i); return e ? e.value : null; };
        let v = { status: over && over.status || g('bo-st') || o.status, courier: g('bo-cr'), tracking: g('bo-tr'), note: g('bo-an'), paid: document.getElementById('bo-paid') ? document.getElementById('bo-paid').checked : o.paid };
        if (v.courier == null) v.courier = o.courier; if (v.tracking == null) v.tracking = o.tracking; if (v.note == null) v.note = o.adminNote;
        if (!ok && v.status === 'shipped' && !(v.courier.trim() && v.tracking.trim()) && !o.shipped) {
          return new Promise(function (res) {
            smcConfirm('কুরিয়ার/ট্র্যাকিং নম্বর ছাড়াই "পাঠানো" করবেন?', function () { res(boSave(id, over, true)); }, { yes: 'হ্যাঁ, পাঠান', no: 'না', onNo: function () { res(); } });
          });
        }
        return ctx.SMCL.api('POST', '/rest/v1/rpc/admin_update_book_order', { p_id: id, p_status: v.status, p_courier: v.courier, p_tracking: v.tracking, p_note: v.note, p_pay_verified: v.paid }).then(function (r) {
          if (r && r.ok) { closeModal(); toast('সংরক্ষণ হয়েছে ✓'); return SMCB.load(); }
          toast((r && r.msg) || 'সার্ভার অনুমোদন দেয়নি', 'error');
        }).catch(function (e) { toast(errMsg(e) + (e && e.status === 404 ? ' (sql/step15_book_orders_admin.sql চালানো হয়েছে কি?)' : ''), 'error'); });
      }
      function boPrint(id) {
        const o = SMCB.list.find((x) => x.id === id);
        if (!o) return;
        const ok = ctx.openPrintableInvoice({
          title: o.id,
          heading: 'Shafik Math Care — বই অর্ডার রসিদ',
          subtitle: 'অর্ডার #' + o.id + ' · ' + boDate(o.created_at, true),
          rows: [
            ['গ্রাহক', o.name],
            ['মোবাইল', o.phone],
            ['ঠিকানা', [o.address, o.upazila, o.district].filter(Boolean).join(', ')],
            ['বই', o.items.map((i) => i.title + ' ×' + bn(i.qty) + ' = ৳' + bn(i.price * i.qty)).join(' | ')],
            ['মোট', '৳' + bn(o.total) + ' (' + boPay(o) + ')'],
            ['কুরিয়ার / ট্র্যাকিং', [o.courier, o.tracking].filter(Boolean).join(' · ') || '—']
          ]
        });
        if (!ok) toast('পপ-আপ ব্লক করা আছে — অনুগ্রহ করে অনুমতি দিন');
      }
      function boCsv() {
        /* ADM-05: same formula-injection guard as the course-orders CSV — a name like =HYPERLINK(...)
           must never execute when the admin opens the export in Excel/Sheets */
        let cell = function (v) { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
        let head = ['Order ID', 'Date', 'Name', 'Phone', 'District', 'Address', 'Books', 'Subtotal', 'Delivery', 'Total', 'Method', 'TrxID', 'Sender', 'Payment verified', 'Status', 'Courier', 'Tracking', 'Customer note', 'Admin note'];
        let rows = SMCB.list.map(function (o) { return [o.id, new Date(o.created).toLocaleString('en-GB'), o.name, o.phone, o.district, o.address, boItemsTxt(o), o.sub, o.ship, o.total, o.method, o.trx, o.sender, o.paid ? 'yes' : 'no', o.status, o.courier, o.tracking, o.note, o.adminNote].map(cell).join(','); });
        let a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\ufeff' + head.map(cell).join(',') + '\r\n' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        a.download = 'shafik-book-orders.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      }
      document.addEventListener('click', function (e) {
        let t = e.target.closest('[data-botab]');
        if (t) { boF.tab = t.dataset.botab; renderMain(); return; }
        let b = e.target.closest('[data-bo]'); if (!b) return;
        let a = b.dataset.bo, det = document.getElementById('bo-det'), id = b.dataset.id || (det && det.dataset.id);
        if (a === 'open') openBookOrder(id);
        else if (a === 'reload') SMCB.start();
        else if (a === 'csv') boCsv();
        else if (a === 'print') boPrint(id);
        else if (a === 'save') boSave(id);
        else if (a === 'set') { let s = b.dataset.st; if (s === 'cancelled') { smcConfirm('অর্ডারটি বাতিল করবেন?', function () { boSave(id, { status: s }); }, { yes: 'হ্যাঁ, বাতিল করুন', no: 'না' }); return; } boSave(id, { status: s }); }
        else if (a === 'del') {
          smcConfirm('এই অর্ডার স্থায়ীভাবে মুছে ফেলবেন?', function () {
            ctx.SMCL.api('POST', '/rest/v1/rpc/admin_delete_book_order', { p_id: id }).then(function (r) { if (r && r.ok) { closeModal(); toast('অর্ডার মুছে ফেলা হয়েছে'); return SMCB.load(); } toast((r && r.msg) || 'মোছা যায়নি', 'error'); }).catch(function (er) { toast(errMsg(er), 'error'); });
          }, { yes: 'হ্যাঁ, মুছুন', no: 'না' });
        }
      });
      document.addEventListener('input', function (e) {
        if (e.target.id !== 'bo-srch') return;
        boF.q = e.target.value;
        let q5 = e.target.value;
        searchGo('bo', '#bo-srch', function () { SMCB.q = q5; SMCB.off = 0; SMCB.load().then(function () { renderMain(); }); });
      });

      let lastRenderMod = '';
      function renderMain() {
        let pg = $('#adm-pg');
        let views = {
          overview: renderOverview,
          courses: renderCourses,
          books: renderBooks,
          payments: renderPayments,
          orders: renderOrders,
          bookorders: renderBookOrders,
          students: renderStudents,
          routine: renderRoutine,
          publish: ctx.SMCL.render,
          content: ctx.SMCC.render,
          secedit: ctx.SMCE.render,
          sdash: ctx.SMCD.render,
          teachers: renderTeachers,
          media: renderMedia,
          marketing: renderMarketing,
          settings: renderSettings,
          profile: renderProfile
        };
        ctx.SMCL.touch(ctx.curMod);
        let keepY = (lastRenderMod === ctx.curMod) ? window.scrollY : 0;
        lastRenderMod = ctx.curMod;
        pg.innerHTML = (views[ctx.curMod] || renderOverview)();
        if (keepY) window.scrollTo(0, keepY);
        enhanceTables(pg);
        bkSync();
        if (ctx.curMod === 'overview') {
          setTimeout(drawRevenueChart, 20);
        }
      }

      ctx.SMCL.bind();
      ctx.SMCC.bind();
      ctx.SMCD.bind();
      ctx.SMCE.bind();

 /* Delegated Clicks inside Workspace */
      $('#adm-pg').addEventListener('click', function (e) {
        let chBtn = e.target.closest('[data-ch]');
        if (chBtn) {
          chartPeriod = chBtn.dataset.ch;
          $$('#ch-tabs .tab-b').forEach(function (b) { b.classList.toggle('on', b.dataset.ch === chartPeriod); });
          drawRevenueChart();
          return;
        }

        let ccat = e.target.closest('[data-ccat]');
        if (ccat) { modFilter.courseCat = ccat.dataset.ccat; renderMain(); return; }

        let btab = e.target.closest('[data-btab]');
        if (btab) { modFilter.bookTab = btab.dataset.btab; renderMain(); return; }

        let otab = e.target.closest('[data-otab]');
        if (otab) { modFilter.orderTab = otab.dataset.otab; renderMain(); return; }

        let actEl = e.target.closest('[data-act]');
        if (!actEl) return;
        let act = actEl.dataset.act, id = actEl.dataset.id, idx = Number(actEl.dataset.idx);

        if (act === 'open-more') {
          toggleDrawer(true);
        }
        else if (act === 'live-preview') {
          openLiveStorefrontPreview();
        }
        else if (act === 'manage-batches') { /* v19: quick jump from the courses page to the batch manager */
          goModule('content');
          if (ctx.SMCC.editList) ctx.SMCC.editList('batches');
        }
        else if (act === 'manage-imgbb') {
          openImgBBApiKeyModal(function () { renderMain(); });
        }
        else if (act === 'copy-url') {
          let u = actEl.dataset.url;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(u).then(function () { toast('ছবির লিংক কপি করা হয়েছে!'); });
          } else {
            toast('লিংক: ' + u);
          }
        }
        else if (act === 'del-media') {
          confirmDelete('ছবি', function () {
            ctx.DB.mediaLibrary = (ctx.DB.mediaLibrary || []).filter(function (x) { return x.id !== id; });
            ctx.saveDB();
            renderMain();
            toast('ছবি মিডিয়া লাইব্রেরি থেকে মুছে ফেলা হয়েছে');
          });
        }
        else if (act === 'view-media-lightbox') {
          openImageLightbox(actEl.dataset.url, actEl.dataset.title);
        }
        else if (act === 'send-class-alert' && ctx.SMCL.on) { ctx.SMCL.quickAlert(); }
        else if (act === 'send-class-alert') {
          ctx.DB.announcements.unshift({ id: 'an-' + Date.now(), text: 'আজকের লাইভ ক্লাস রিমাইন্ডার পাঠানো হয়েছে', target: 'সকল শিক্ষার্থী', time: 'এইমাত্র', pinned: true });
          ctx.saveDB();
          toast('সকল শিক্ষার্থীর ড্যাশবোর্ডে ক্লাস রিমাইন্ডার পাঠানো হয়েছে!');
        }
        else if (act === 'reload-courses') ctx.SMCC.pull();
        else if (act === 'new-course') openCourseEditor(null);
        else if (act === 'edit-course') openCourseEditor(id);
        else if (act === 'edit-curriculum') openCurriculumEditor(id);
        else if (act === 'del-course') {
          let cDel = ctx.COURSES.filter(function (x) { return x.id === id; })[0];
          confirmDelete(cDel ? cDel.title : 'কোর্স', function () {
            ctx.deleteCourse(id).then(function () { renderMain(); toast('কোর্স মুছে ফেলা হয়েছে'); }).catch(function () { });
          });
        }
        else if (act === 'book-waitlist') openBookWaitlist();
        else if (act === 'new-book') openBookEditor(null);
        else if (act === 'edit-book') openBookEditor(id);
        else if (act === 'toggle-book') {
          let bk = ctx.DB.books.filter(function (x) { return x.id === id; })[0];
          if (bk) {
            bk.st = bk.st === 'pub' ? 'soon' : 'pub';
            /* B-03: publishing no longer invents stock — a book with 0 stock stays 0 and shows the
               out-of-stock path instead of silently getting 100 imaginary copies. */
            ctx.saveDB(); renderMain();
            savedToast(bk.t + ' এখন ' + (bk.st === 'pub' ? 'প্রকাশিত!' : 'আসন্ন তালিকায়'));
          }
        }
        else if (act === 'del-book') {
          let bDel = ctx.DB.books.filter(function (x) { return x.id === id; })[0];
          confirmDelete(bDel ? bDel.t : 'বই', function () {
            ctx.DB.books = ctx.DB.books.filter(function (x) { return x.id !== id; });
            ctx.saveDB(); renderMain(); savedToast('বই মুছে ফেলা হয়েছে');
          });
        }
        else if (act === 'reload-orders') ctx.SMCO.start();
        else if (act === 'goto-order') {
          let gOrd = ctx.DB.orders.filter(function (x) { return x.id === id; })[0]; modFilter.orderTab = gOrd ? ordGrp(gOrd) : 'pending'; modFilter.orderQ = id || ''; ctx.SMCO.q = id || ''; ctx.SMCO.off = 0; ctx.curMod = 'orders'; ctx.loadOrders(); renderMain();
        }
        else if (act === 'verify-order') {
          let ord = ctx.DB.orders.filter(function (x) { return x.id === id; })[0];
          ctx.approveOrder(id);
        }
        else if (act === 'cancel-order') {
          let cOrd = ctx.DB.orders.filter(function (x) { return x.id === id; })[0];
          if (cOrd) smcConfirm('অর্ডার ' + id + ' “বাতিল” করবেন?', function () {
            ctx.setOrderStatus(id, 'failed'); return;
            cOrd.status = 'failed'; syncFulfil(cOrd); ctx.saveDB(); renderMain(); toast('অর্ডার ' + id + ' বাতিল করা হয়েছে', 'info');
          }, { yes: 'হ্যাঁ, বাতিল করুন', no: 'না' });
        }
        else if (act === 'view-invoice') openInvoiceModal(id);
        else if (act === 'del-order') {
          /* ADM-06: orders are financial records — the hard DELETE is gone. Use the status
             “ব্যর্থ” to cancel: it reverts enrollment/stock and (step25) refunds the coupon. */
          toast('অর্ডার রেকর্ড স্থায়ীভাবে মোছা যায় না — স্ট্যাটাস “ব্যর্থ” ব্যবহার করুন', 'info');
        }
        else if (act === 'export-orders-csv') {
          let cell = function (v) { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
          let csv = '\ufeff' + 'Order ID,Type,Item,Student,Phone,District,Method,Amount,Date,Status\r\n'
            + ctx.DB.orders.map(function (o) { return [o.id, o.type, o.item, o.student, o.phone, o.dist, o.method, o.amount, o.date, ctx.ST_LBL[o.status] || o.status].map(cell).join(','); }).join('\r\n');
          let blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
          let a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'shafik-math-orders.csv';
          a.click();
          toast('অর্ডার তালিকা CSV ডাউনলোড হয়েছে');
        }
        else if (act === 'new-student') openStudentEditor(null);
        else if (act === 'edit-student') openStudentEditor(id);
        else if (act === 'students-retry') { ctx.SMCS.retry(); }
        else if (act === 'overview-retry') { ctx.SMCV.retry(); }
        else if (act === 'toggle-verify' && true) { ctx.SMCS.verify(id); }
        else if (act === 'del-student' && true) { ctx.SMCS.del(id); }
        else if (act === 'toggle-verify') {
          let st = ctx.DB.students.filter(function (x) { return x.id === id; })[0];
          if (st) { st.ev = !st.ev; ctx.saveDB(); renderMain(); savedToast(st.name + '-এর ভেরিফিকেশন আপডেট হয়েছে'); }
        }
        else if (act === 'del-student') {
          let sDel = ctx.DB.students.filter(function (x) { return x.id === id; })[0];
          confirmDelete(sDel ? sDel.name : 'শিক্ষার্থী', function () {
            ctx.DB.students = ctx.DB.students.filter(function (x) { return x.id !== id; });
            ctx.saveDB(); renderMain(); savedToast('শিক্ষার্থী মুছে ফেলা হয়েছে');
          });
        }
        else if (act === 'edit-routine-day') openRoutineDayEditor(idx);
        else if (act === 'new-marathon' || act === 'edit-marathon') {
          let mEx = ctx.DB.marathons.filter(function (x) { return x.id === id; })[0];
          let mObj = mEx ? JSON.parse(JSON.stringify(mEx)) : { id: 'mr-' + Date.now(), title: '', desc: '৩ ঘণ্টার ম্যারাথন', date: 'শুক্রবার · বিকেল ৪টা', teacher: 'Shafik Sir' };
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
                let f = ev.target;
                if (!f.title.value.trim()) return toast('শিরোনাম দিন');
                mObj.title = f.title.value.trim();
                mObj.desc = f.desc.value.trim();
                mObj.date = f.date.value.trim();
                mObj.teacher = f.teacher.value.trim();
                if (mEx) {
                  let i = ctx.DB.marathons.findIndex(function (x) { return x.id === id; });
                  if (i > -1) ctx.DB.marathons[i] = mObj;
                } else ctx.DB.marathons.push(mObj);
                ctx.saveDB(); closeModal(); renderMain(); savedToast('ম্যারাথন শিডিউল সেভ হয়েছে');
              };
            });
        }
        else if (act === 'del-marathon') {
          ctx.DB.marathons = ctx.DB.marathons.filter(function (x) { return x.id !== id; });
          ctx.saveDB(); renderMain(); savedToast('ম্যারাথন মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-teacher') openTeacherEditor(null);
        else if (act === 'edit-teacher') openTeacherEditor(id);
        else if (act === 'del-teacher') {
          ctx.DB.teachers = ctx.DB.teachers.filter(function (x) { return x.id !== id; });
          ctx.saveDB(); renderMain(); savedToast('শিক্ষক মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-coupon' && ctx.SMCL.on) { ctx.SMCK.modal(); }
        else if (act === 'coupon-retry') { ctx.SMCK.retry(); }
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
                let f = ev.target;
                let cd = f.code.value.trim().toUpperCase();
                if (!cd) return toast('কুপন কোড লিখুন');
                ctx.DB.coupons.unshift({ code: cd, type: f.type.value, val: Number(f.val.value) || 10, min: 500, used: 0, max: Number(f.max.value) || 100, exp: f.exp.value.trim(), active: true });
                ctx.saveDB(); closeModal(); renderMain(); savedToast('কুপন ' + cd + ' যোগ হয়েছে');
              };
            });
        }
        else if (act === 'del-coupon' && ctx.SMCL.on) { ctx.SMCK.del(idx); }
        else if (act === 'del-coupon') {
          ctx.DB.coupons.splice(idx, 1); ctx.saveDB(); renderMain(); savedToast('কুপন মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-notice' && ctx.SMCL.on) { ctx.SMCL.noticeModal(); }
        else if (act === 'new-notice') {
          openModal('নতুন ড্যাশবোর্ড নোটিশ পাঠান', ''
            + '<form id="f-nt">'
            + '<label class="fld"><span>নোটিশের বার্তা</span><textarea name="text" required placeholder="বার্তা লিখুন"></textarea></label>'
            + '<label class="fld"><span>প্রাপক ব্যাচ / কোর্স</span><input name="target" placeholder="সকল শিক্ষার্থী"></label>'
            + '<button type="submit" class="rb f"><svg><use href="#i-horn"/></svg><span>নোটিশ পাবলিশ করুন</span></button>'
            + '</form>', function (box) {
              $('#f-nt', box).onsubmit = function (ev) {
                ev.preventDefault();
                let f = ev.target;
                if (!f.text.value.trim()) return toast('নোটিশের বার্তা লিখুন');
                ctx.DB.announcements.unshift({ id: 'an-' + Date.now(), text: f.text.value.trim(), target: f.target.value.trim() || 'সকল শিক্ষার্থী', time: 'এইমাত্র', pinned: true });
                ctx.saveDB(); closeModal(); renderMain(); savedToast('নোটিশ পাবলিশ হয়েছে');
              };
            });
        }
        else if (act === 'pin-notice' && ctx.SMCL.on) { ctx.SMCL.togglePin(idx); }
        else if (act === 'edit-notice' && ctx.SMCL.on) { ctx.SMCL.editNotice(idx); }
        else if (act === 'del-notice' && ctx.SMCL.on) { ctx.SMCL.delNotice(idx); }
        else if (act === 'del-notice') {
          ctx.DB.announcements.splice(idx, 1); ctx.saveDB(); renderMain(); savedToast('নোটিশ মুছে ফেলা হয়েছে');
        }
        else if (act === 'new-qa' || act === 'edit-qa') {
          let qItem = act === 'edit-qa' ? ctx.DB.chatQA[idx] : { q: '', a: '' };
          openModal(act === 'edit-qa' ? 'চ্যাটবট Q&A এডিট' : 'নতুন চ্যাটবট Q&A', ''
            + '<form id="f-qa">'
            + '<label class="fld"><span>বাটনের প্রশ্ন</span><input name="q" required value="' + esc(qItem.q) + '"></label>'
            + '<label class="fld"><span>স্বয়ংক্রিয় উত্তর</span><textarea name="a" required>' + esc(qItem.a) + '</textarea></label>'
            + '<button type="submit" class="rb f"><svg><use href="#i-check"/></svg><span>সেভ করুন</span></button>'
            + '</form>', function (box) {
              $('#f-qa', box).onsubmit = function (ev) {
                ev.preventDefault();
                let f = ev.target;
                let obj = { q: f.q.value.trim(), a: f.a.value.trim() };
                if (!obj.q || !obj.a) return toast('প্রশ্ন ও উত্তর লিখুন');
                if (act === 'edit-qa') ctx.DB.chatQA[idx] = obj;
                else ctx.DB.chatQA.push(obj);
                ctx.saveDB(); closeModal(); renderMain(); savedToast('চ্যাটবট Q&A সেভ হয়েছে');
              };
            });
        }
        else if (act === 'del-qa') {
          ctx.DB.chatQA.splice(idx, 1); ctx.saveDB(); renderMain(); savedToast('চ্যাটবট প্রশ্ন মুছে ফেলা হয়েছে');
        }
        else if (act === 'save-chat-meta') {
          ctx.DB.chatMeta = { welcome: ($('#chat-welcome') ? $('#chat-welcome').value.trim() : ''), fallback: ($('#chat-fallback') ? $('#chat-fallback').value.trim() : '') };
          ctx.saveDB(); savedToast('চ্যাটবট ওয়েলকাম ও ফলব্যাক মেসেজ সেভ হয়েছে');
        }
      });

 /* Input & Change Delegation inside Workspace */
      /* ADM-03: debounced search — 250 ms instead of a full module re-render on every keystroke.
         o-srch / s-srch / bo-srch ALSO search on the server (ADM-02), so results are no longer
         limited to whatever the loaded page happens to contain. */
      let _srchT = {};
      function searchGo(key, id, run) {
        clearTimeout(_srchT[key]);
        _srchT[key] = setTimeout(function () {
          run();
          let el = $(id);
          if (el) { try { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } catch (e2) { } }
        }, 250);
      }
      $('#adm-pg').addEventListener('input', function (e) {
        let t = e.target;
        if (t.id === 'c-srch') {
          modFilter.courseQ = t.value;
          searchGo('c', '#c-srch', renderMain);
        }
        else if (t.id === 'b-srch') {
          modFilter.bookQ = t.value;
          searchGo('b', '#b-srch', renderMain);
        }
        else if (t.id === 'p-srch' || t.getAttribute('data-py-srch-proxy')) {
          ctx.SMCGP.q = t.value;
          if (t.id !== 'p-srch' && $('#p-srch')) $('#p-srch').value = t.value;
          searchGo('p', t.id === 'p-srch' ? '#p-srch' : '[data-py-srch-proxy]', renderMain);
        }
        else if (t.id === 'o-srch') {
          modFilter.orderQ = t.value;
          let q3 = t.value;
          searchGo('o', '#o-srch', function () { ctx.SMCO.q = q3; ctx.SMCO.off = 0; ctx.loadOrders().then(function () { renderMain(); }); });
        }
        else if (t.id === 's-srch') {
          modFilter.studentQ = t.value;
          let q4 = t.value;
          searchGo('s', '#s-srch', function () { ctx.SMCS.q = q4; ctx.SMCS.off = 0; ctx.SMCS.load(); });
        }
      });

      $('#adm-pg').addEventListener('change', function (e) {
        let t = e.target;
        if (t.dataset.ostatus) {
          let ord = ctx.DB.orders.filter(function (x) { return x.id === t.dataset.ostatus; })[0];
          if (ord) {
            let nv = t.value;
            let applySt = function () {
              ctx.setOrderStatus(ord.id, nv); return;
              ord.status = nv;
              syncFulfil(ord);
              ctx.saveDB();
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
              let msg2 = (nv === 'success' || nv === 'shipped')
                ? 'অর্ডার ' + ord.id + ' অনুমোদন করবেন?' + (ord.type === 'course' ? ' শিক্ষার্থী কোর্সে ভর্তি হবে।' : ' স্টক কাটা হবে।')
                : 'অর্ডার ' + ord.id + ' পেইড অবস্থা থেকে বের করবেন? ' + (ord.type === 'course' ? 'কোর্স অ্যাক্সেস কেটে যাবে।' : 'স্টক ফেরত যাবে।');
              smcConfirm(msg2, applySt, { onNo: renderMain });
              return;
            }
            applySt();
          }
        }
        else if (t.dataset.cpToggle != null) {
          let cp = ctx.DB.coupons[Number(t.dataset.cpToggle)];
          if (cp && ctx.SMCL.on) { ctx.SMCK.toggle(Number(t.dataset.cpToggle), t.checked); }
          else if (cp) {
            cp.active = t.checked;
            ctx.saveDB();
            toast('কুপন ' + cp.code + ' ' + (cp.active ? 'সক্রিয়' : 'নিষ্ক্রিয়') + ' করা হয়েছে');
          }
        }
      });

      $('#adm-pg').addEventListener('submit', function (e) {
        if (e.target.id === 'f-settings') {
          e.preventDefault();
          let f = e.target, s = ctx.DB.site, btn = f.querySelector('button[type=submit]');
          let em = f.email.value.trim();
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
          let wa = f.whatsapp.value.replace(/[\s+()-]/g, '');
          if (wa && !/^\d{10,15}$/.test(wa)) return toast('WhatsApp নম্বর শুধু ডিজিট হবে (১০–১৫ ডিজিট, দেশের কোডসহ)', 'error');
          if (/^01[3-9]\d{8}$/.test(wa)) wa = '88' + wa;
          s.whatsapp = wa;
          s.email = em;
          s.address = f.address.value.trim();
          s.footerText = f.footerText.value.trim();
          s.copyright = f.copyright.value.trim();
          let si = Number(f.shipInside.value), so = Number(f.shipOutside.value);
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
          ctx.saveDB();
          if (!ctx.SMCC.ready) { toast('সেভ করতে আগে অ্যাডমিন লগইন করুন', 'error'); return; }
 /* Step 11: public texts and contact go straight to the server, merged into the saved copy so keys without a field here survive */
          let H0 = ctx.SMCC.base('home'), C0 = ctx.SMCC.base('contact'), st0 = H0.stats || [];
          let home = Object.assign({}, H0, {
            eyebrow: s.eyebrow, heroTitle: s.heroTitle, heroSub: s.heroSub, ctaPrimary: s.ctaPrimary, ctaSecondary: s.ctaSecondary, stats: [
              { v: s.statRating, l: st0[0] ? st0[0].l : 'রেটিং' },
              { v: s.statEnrolled, l: st0[1] ? st0[1].l : 'জন ভর্তি' },
              { v: s.statDuration, l: st0[2] ? st0[2].l : 'পূর্ণ কোর্স' }]
          });
          let contact = Object.assign({}, C0, {
            phone: s.phone, whatsapp: s.whatsapp, email: s.email, address: s.address, facebook: s.fb, youtube: s.yt,
            instagram: s.ig, tiktok: s.tt, appStore: s.appStore, playStore: s.playStore, telegram: s.telegram,
            shipInside: s.shipInside, shipOutside: s.shipOutside,
            footerText: s.footerText, copyright: s.copyright
          });
          if (btn) btn.disabled = true;
 /* payment gateway numbers (gw_settings; the site's #pay page reads them via gw_public_config) */
          let gwSave = null;
          if (f.g_bkash && f.g_bKash) {
            let grow = {
              id: true,
              numbers: { bkash: f.g_bkash.value.trim(), nagad: f.g_nagad.value.trim(), rocket: f.g_rocket.value.trim() },
              enabled: { bKash: f.g_bKash.checked, Nagad: f.g_Nagad.checked, Rocket: f.g_Rocket.checked },
              lang: f.g_lang.value === 'en' ? 'en' : 'bn',
              shop: f.g_shop.value.trim() || 'Shafik Math Care',
              origins: f.g_origins.value.split(',').map(function (x) { return x.trim().replace(/[\/\s]+$/, '').toLowerCase(); }).filter(Boolean), /* v21: "https://Site.com/" is saved as "https://site.com" */
              demo: false, updated_at: new Date().toISOString()
            };
            let badnum = ['bkash', 'nagad', 'rocket'].some(function (k) {
              let v = grow.numbers[k].replace(/[\s-]/g, '');
              return v && !/^01[3-9]\d{8}$/.test(v);
            });
            if (badnum) { if (btn) btn.disabled = false; return toast('মোবাইল নম্বরগুলো 01XXXXXXXXX ফরম্যাটে ১১ ডিজিটে দিন', 'error'); }
 /* server-side CHECKs exist (step25) */
            if ((grow.origins || []).some(function (u) { return !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u); })) {
              if (btn) btn.disabled = false; return toast('রিটার্ন অরিজিনগুলো https://yourdomain.com ফরম্যাটে দিন (কমা দিয়ে আলাদা)', 'error');
            }
            gwSave = ctx.SMCGW.save(grow).then(function () { ctx.SMCGW.data = grow; ctx.SMCGW.err = ''; });
          }
          Promise.all([ctx.saveSetting('home', home), ctx.saveSetting('contact', contact)].concat(gwSave ? [gwSave] : [])).then(function () {
            ctx.SMCC.setBase('home', home); ctx.SMCC.setBase('contact', contact);
            toast('ওয়েবসাইট সেটিংস সার্ভারে সেভ হয়েছে');
          }).catch(function (err) {
            toast(errMsg(err), 'error');
          }).then(function () { if (btn) btn.disabled = false; });
        }
      });

 /* Payment gateway list actions (verify / reject a submitted TrxID) */
      document.addEventListener('click', function (e) {
        let b = e.target.closest('[data-gwact]');
        if (b) {
 /* no one-click money actions - verify grants the enrollment, reject frees the link */
          let vfy = b.dataset.gwact === 'verify';
          smcConfirm(vfy
            ? 'পেমেন্ট ভেরিফাই করবেন? এতে শুধু পেমেন্ট সম্পন্ন হিসেবে চিহ্নিত হবে — অর্ডার কনফার্ম করতে অর্ডার পেজে যেতে হবে।'
            : 'পেমেন্ট রিজেক্ট করবেন? অর্ডার অপরিশোধিত অবস্থায় থাকবে।',
            function () { ctx.SMCGP.set(vfy ? 'verified' : 'rejected', b.dataset.gwid, b); },
            { yes: vfy ? 'হ্যাঁ, যাচাই করুন' : 'হ্যাঁ, বাতিল করুন' });
          return;
        }
        if (e.target.closest('[data-gwreload]')) { ctx.SMCGP.load(); }
      });

 /* list pagers + gateway status filter */
      document.addEventListener('click', function (e) {
        let b;
        if ((b = e.target.closest('[data-gwst]'))) { ctx.SMCGP.st = b.dataset.gwst || ''; ctx.SMCGP.load(); return; }
        if ((b = e.target.closest('[data-act="orders-prev"]'))) { ctx.SMCO.off = Math.max(0, (ctx.SMCO.off || 0) - 500); ctx.loadOrders().then(function () { renderMain(); }); return; }
        if ((b = e.target.closest('[data-act="orders-next"]'))) { if (ctx.SMCO.hasMore) { ctx.SMCO.off = (ctx.SMCO.off || 0) + 500; ctx.loadOrders().then(function () { renderMain(); }); } return; }
        if ((b = e.target.closest('[data-bo="prev"]'))) { SMCB.off = Math.max(0, (SMCB.off || 0) - 500); SMCB.load().then(function () { renderMain(); }); return; }
        if ((b = e.target.closest('[data-bo="next"]'))) { if (SMCB.hasMore) { SMCB.off = (SMCB.off || 0) + 500; SMCB.load().then(function () { renderMain(); }); } return; }
        if ((b = e.target.closest('[data-act="st-prev"]'))) { ctx.SMCS.off = Math.max(0, (ctx.SMCS.off || 0) - 200); ctx.SMCS.load(); return; }
        if ((b = e.target.closest('[data-act="st-next"]'))) { if (ctx.SMCS.hasMore) { ctx.SMCS.off = (ctx.SMCS.off || 0) + 200; ctx.SMCS.load(); } return; }
      });

 /* Top Bar Global Controls */
 /* Mobile Search */

      let mobSrchBtn = $('#btn-mob-search');
      if (mobSrchBtn) mobSrchBtn.addEventListener('click', function () { openGlobalSearchModal(''); });

      let mobMoreBtn = $('#btn-mob-more');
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
      let npEl, npOv, npLast, npTab = 'all';
      let NP_ICO = { order: 'i-bag', stock: 'i-book', ann: 'i-horn' };
      let NP_GO = { order: 'orders', stock: 'books', ann: 'marketing' };
      function seenMap() { try { return JSON.parse(localStorage.getItem('smc_notif_seen')) || {}; } catch (e) { return {}; } }
      function collectNotifs() {
        let seen = seenMap(), out = [];
        ctx.DB.orders.filter(function (o) { return o.status === 'pending'; }).forEach(function (o) {
          out.push({ id: 'o:' + o.id, kind: 'order', oid: o.id, title: o.student, sub: o.item, meta: '৳' + bn(o.amount) + ' · ' + o.method, time: o.date, tag: 'যাচাই বাকি' });
        });
        ctx.DB.books.filter(function (x) { return x.st === 'pub' && Number(x.stock || 0) <= 5; }).forEach(function (x) {
          let n = Number(x.stock || 0);
          out.push({ id: 's:' + x.id + ':' + n, kind: 'stock', title: x.t, sub: n === 0 ? 'স্টক শেষ হয়ে গেছে' : 'মাত্র ' + bn(n) + ' কপি বাকি', meta: 'বইয়ের স্টক', time: '', tag: n === 0 ? 'জরুরি' : 'স্টক কম' });
        });
        (ctx.DB.announcements || []).slice(0, 5).forEach(function (a, i) {
          out.push({ id: 'a:' + i, kind: 'ann', title: a.text, sub: a.target, meta: '', time: a.time, tag: '' });
        });
        out.forEach(function (n) { n.unread = n.kind !== 'ann' && !seen[n.id]; });
        return out;
      }
      function markSeen(ids) {
        let m = seenMap(), live = {};
        collectNotifs().forEach(function (n) { live[n.id] = 1; });
        Object.keys(m).forEach(function (k) { if (!live[k]) delete m[k]; });
        ids.forEach(function (i) { m[i] = 1; });
        try { localStorage.setItem('smc_notif_seen', JSON.stringify(m)); } catch (e) { }
        updateNotifDot();
      }
      function updateNotifDot() {
        let d = $('#notif-dot');
        if (d) d.hidden = !collectNotifs().some(function (n) { return n.unread; });
      }
      function paintNotifs() {
        let all = collectNotifs(), unread = all.filter(function (n) { return n.unread; }).length;
        let list = npTab === 'all' ? all : all.filter(function (n) { return n.kind === npTab; });
        let tabs = [['all', 'সব' + (unread ? ' · ' + bn(unread) + ' নতুন' : '')], ['order', 'অর্ডার'], ['stock', 'স্টক'], ['ann', 'ঘোষণা']];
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
        let r = $('#btn-notifs').getBoundingClientRect(), vw = window.innerWidth, top = Math.round(r.bottom + 10);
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
            let t;
            if (e.target.closest('[data-nav]')) { closeNotifs(); return; }
            if ((t = e.target.closest('[data-np-tab]'))) { npTab = t.dataset.npTab; paintNotifs(); return; }
            if (e.target.closest('.np-all')) {
              markSeen(collectNotifs().map(function (n) { return n.id; })); paintNotifs(); toast('সব নোটিফিকেশন পড়া হয়েছে', 'info'); return;
            }
            let ok = e.target.closest('[data-np-ok]'), no = e.target.closest('[data-np-no]');
            if (ok || no) {
              let id = ok ? ok.dataset.npOk : no.dataset.npNo;
              let ord = ctx.DB.orders.filter(function (x) { return x.id === id; })[0];
              if (!ord) return;
              let applyOrd = function () {
                if (ok) ctx.approveOrder(id); else ctx.setOrderStatus(id, 'failed'); return;
                ord.status = ok ? 'success' : 'failed';
                syncFulfil(ord); ctx.saveDB(); renderMain(); paintNotifs();
                toast(ok ? 'অর্ডার ' + id + ' অনুমোদিত হয়েছে' : 'অর্ডার ' + id + ' বাতিল করা হয়েছে', ok ? 'success' : 'info');
              };
              if (no) { smcConfirm('অর্ডার ' + id + ' “ব্যর্থ” হিসেবে বাতিল করবেন?', applyOrd, { yes: 'হ্যাঁ, বাতিল করুন' }); return; }
              applyOrd();
              return;
            }
            let it = e.target.closest('[data-np-go]');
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
      $('#g-srch').addEventListener('focus', function () { let v = this.value; this.value = ''; openGlobalSearchModal(v); });

      /* Admin Lock Screen: SERVER login only. Two ways in (Google OAuth, or e-mail + password); either way the
         panel unlocks only after admin_whoami says profiles.role='admin'. This page never creates, stores or
         verifies accounts itself. The public site stays Google-only. */
      (function () {
        let IDLE = 10 * 60 * 1000, idleT, hiddenAt = 0, busy = false, epMode = 'in';
        let ov = $('#lock-ov'), card = ov.querySelector('.lock-card'), note = $('#lock-note'), msg = $('#lock-msg');
        let gbtn = $('#lock-google'), gTx = $('#lock-google-t'), hint = $('#lock-hint'), orEl = $('#lock-or'), swRow = $('#lock-switch');
        let epForm = $('#lock-ep'), emEl = $('#lk-em'), pwEl = $('#lk-pw'), goBtn = $('#lock-ep-go'), goTx = $('#lock-ep-go-t');
        let eye = $('#lk-eye'), caps = $('#lk-caps'), forgot = $('#lk-forgot'), swb = $('#lk-mode');
        let GO_LABEL = { 'in': 'প্রবেশ করুন', up: 'সাইন আপ করুন' };
        try { localStorage.removeItem('smc_admin_acct'); localStorage.removeItem('smc_admin_fail'); } catch (e) { } /* state of the removed local password login */

        let roleEl = document.querySelector('.sb-prof small'), roleTx = roleEl ? roleEl.textContent : '';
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
          let fine = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
          let t = fine ? ((!epForm.hidden && (emEl.value ? pwEl : emEl)) || (!gbtn.hidden && gbtn)) : card;
          if (t) t.focus({ preventScroll: true });
        }

        function resetIdle() { clearTimeout(idleT); if (ov.hidden) idleT = setTimeout(function () { lockNow(true, 'idle'); }, IDLE); }
        function unlock() { try { sessionStorage.setItem('smc_admin_login', String(Date.now())); } catch (x) { } wipe(); shield(false); ov.hidden = true; document.body.classList.remove('lock'); resetIdle(); }
        function lockNow(forget, why) {
          try { ['smc_admin_token', 'smc_admin_email', 'smc_admin_name', 'smc_admin_mode', 'smc_admin_login'].forEach(function (k) { sessionStorage.removeItem(k); }); } catch (e) { }
          try { ctx.DB.admin = {}; syncAdminChip(); } catch (e) { }
          /* forget=true  -> the stored session is destroyed (idle lock, lock button, non-admin session)
             forget=false -> startup: keep the stored session so restore() can unlock without a new sign-in */
          if (forget) ctx.SMCL.logout(); else ctx.SMCL.drop();
          closeModal(); closeNotifs(); closeSearch(); toggleDrawer(false);
          setMode(); setBusy(false); wipe(); shield(true); ov.hidden = false;
          if (why === 'idle' && ctx.SMCL.on) say('কিছুক্ষণ কাজ না করায় সেশন লক হয়েছে। আবার প্রবেশ করুন।', 'info');
          document.body.classList.add('lock'); setTimeout(focusFirst, 60);
        }
        function setMode() {
          let on = !!ctx.SMCL.on; /* e-mail + password needs the server too */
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
          if (!ctx.SMCL.on) { say('সার্ভারের সাথে সংযোগ নেই — পেজ রিফ্রেশ করুন।', 'error'); return; }
          let em = emEl.value.trim(), pw = pwEl.value;
          mark(emEl, !em); mark(pwEl, !pw);
          if (!em) { say('আপনার ইমেইল লিখুন।', 'error'); emEl.focus(); return; }
          if (!/^\S+@\S+\.\S+$/.test(em)) { mark(emEl, true); say('ইমেইলের ঠিকানাটি সঠিক নয় — আবার দেখে লিখুন।', 'error'); emEl.focus(); return; }
          if (!pw) { say('পাসওয়ার্ড লিখুন।', 'error'); pwEl.focus(); return; }
          say(''); setBusy(true, 'ep');
          let job = epMode === 'up' ? ctx.SMCL.signup(em, pw) : ctx.SMCL.password(em, pw);
          job.then(function (w) {
            setBusy(false);
            if (w && w.confirmNeeded) { epSet('in'); say('কনফার্মেশন ইমেইল পাঠানো হয়েছে — আগে ইনবক্স থেকে কনফার্ম করুন, তারপর সাইন ইন করুন।', 'ok'); return; }
            if (w && w.ok) { welcome(w); return; }
            if (w && w.notAdmin) { ctx.SMCL.logout(); say('এই অ্যাকাউন্টে অ্যাডমিন অনুমতি নেই — SQL এডিটরে profiles.role = \'admin\' করুন (step30/34 ডক দেখুন)।', 'error'); return; }
          }).catch(function (err) {
            setBusy(false);
            let m = String((err && (err.message || err.error_description || err.error)) || '');
            if (/42501|admin_login_emails|sign.?up is only/i.test(m)) m = 'এই ইমেইলে সাইন আপ বন্ধ — আগে SQL এডিটরে admin_login_emails তালিকায় যোগ করুন (README দেখুন)';
            else if (/email logins are disabled|provider.*disabled/i.test(m)) m = 'Supabase-এ Email প্রোভাইডার বন্ধ — Authentication → Providers → Email ON করুন (step34 README দেখুন)';
            else if (/invalid login credentials/i.test(m)) { m = 'ইমেইল বা পাসওয়ার্ড ভুল'; mark(pwEl, true); pwEl.focus(); pwEl.select(); }
            else if (/email not confirmed/i.test(m)) m = 'আগে ইমেইল ইনবক্স থেকে অ্যাকাউন্ট কনফার্ম করুন';
            else if (/rate|too many/i.test(m)) m = 'অনেকবার চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন';
            say(m || 'লগইন ব্যর্থ হয়েছে — আবার চেষ্টা করুন।', 'error');
          });
        });
        forgot.addEventListener('click', function () {
          let em = emEl.value.trim();
          if (!em) { mark(emEl, true); say('আগে ইমেইলটি লিখুন, তারপর এই বাটন চাপুন', 'info'); emEl.focus(); return; }
          forgot.disabled = true;
          ctx.SMCL.recover(em).then(function () { forgot.disabled = false; say('পাসওয়ার্ড রিসেট লিংক ইমেইলে পাঠানো হয়েছে — ইনবক্স দেখুন।', 'ok'); })
            .catch(function () { forgot.disabled = false; say('রিসেট লিংক পাঠানো যায়নি — ইমেইলটি একবার দেখে আবার চেষ্টা করুন।', 'error'); });
        });
        swb.addEventListener('click', function () { epSet(epMode === 'up' ? 'in' : 'up'); });

        gbtn.addEventListener('click', function () {
          if (busy) return;
          if (!ctx.SMCL.on) { say('সার্ভারের সাথে সংযোগ নেই — পেজ রিফ্রেশ করুন।', 'error'); return; }
          setBusy(true, 'g');
          ctx.SMCL.google(); /* full-page redirect to Google; the session comes back in the URL fragment */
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
          setRole(); paintAdmin(w); unlock(); ctx.SMCL.start();
          toast('স্বাগতম' + (w.name ? ', ' + w.name : '') + ' — অ্যাডমিন অনুমতি যাচাই হয়েছে');
        }
        if (ctx.SMCL.on) {
          setBusy(true, 'check'); say('সেশন যাচাই করা হচ্ছে…', 'busy');
          ctx.SMCL.restore().then(function (w) {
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
      let ordSel = {};
      /* Phase B daily-work (.tk-*, .bk-*) styling lives in unified assets/css/admin.css */

 /* shared card pieces for Payments / Orders */
      function pn2(n) { n = Number(n) || 0; return (n < 10 ? '0' : '') + n; }
      function telDigits(v) { return String(v || '').replace(/[^\d+]/g, ''); }
      function copyBtn(txt, label) { return txt ? '<button type="button" class="cp-b" data-copy="' + esc(txt) + '" aria-label="কপি করুন">' + (label || 'কপি') + '</button>' : ''; }
      function telLink(v) { return v ? '<a class="pc-tel" href="tel:' + esc(telDigits(v)) + '">' + esc(v) + '</a>' + copyBtn(v) : ''; }
      function whenTxt(iso) { return iso ? new Date(iso).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'; }
      function agoTxt(iso) {
        let m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
        if (!(m >= 0)) return '';
        if (m < 1) return 'এইমাত্র';
        if (m < 60) return bn(m) + ' মিনিট আগে';
        let h = Math.floor(m / 60);
        return h < 24 ? bn(h) + ' ঘণ্টা আগে' : bn(Math.floor(h / 24)) + ' দিন আগে';
      }
      function ordBadge(st) {
        let cls = st === 'success' ? '' : st === 'failed' ? 'fail' : st === 'shipped' ? 'info' : 'pend';
        return '<span class="st-bd ' + cls + '">অর্ডার: ' + esc(ctx.ST_LBL[st] || st) + '</span>';
      }
      function whyChip(kind) { return '<span class="pc-k ' + (kind === 'book' ? 'bk' : 'cr') + '">' + (kind === 'book' ? 'বই' : 'কোর্স') + '</span>'; }
      function payMethodClass(m) {
        let s = String(m || '').toLowerCase();
        if (s.indexOf('bkash') > -1) return 'm-bk';
        if (s.indexOf('nagad') > -1) return 'm-ng';
        if (s.indexOf('rocket') > -1) return 'm-rk';
        return '';
      }
      function payCardHtml(p, no) {
        let P = ctx.SMCGP, it = p.gw_intents || {}, kind = p.kind || it.kind || 'course', oid = p.order_id || it.order_id || '', od = P.order(p) || {};
        let isPend = p.status === 'pending', isVer = p.status === 'verified', isRej = p.status === 'rejected';
        let studentName = od.student || 'নাম পাওয়া যায়নি';
        let stIcon = isVer ? 'i-check' : (isRej ? 'i-x' : 'i-alert');
        let stLabel = isVer ? 'যাচাই হয়েছে' : (isRej ? 'বাতিল' : 'যাচাই বাকি');
        let stCls = isVer ? 'ok' : (isRej ? 'fail' : 'pend');
        let stBadge = '<span class="pc-st ' + stCls + '"><svg aria-hidden="true"><use href="#' + stIcon + '"/></svg><span>' + stLabel + '</span></span>';

        let copyTel = od.phone
          ? '<a class="pc-tel" href="tel:' + esc(telDigits(od.phone)) + '"><span class="pc-paren">(</span>' + esc(od.phone) + '<span class="pc-paren">)</span></a>'
            + '<button type="button" class="cp-b" data-copy="' + esc(od.phone) + '" aria-label="মোবাইল নম্বর কপি করুন"><svg aria-hidden="true"><use href="#i-copy"/></svg><span>কপি</span></button>'
          : '<span class="pc-empty">—</span>';

        let copyTrx = p.trx
          ? '<code class="pc-code">' + esc(p.trx) + '</code>'
            + '<button type="button" class="cp-b" data-copy="' + esc(p.trx) + '" aria-label="Transaction ID কপি করুন"><svg aria-hidden="true"><use href="#i-copy"/></svg><span>কপি</span></button>'
          : '<span class="pc-empty">—</span>';

        let stDetailTxt = isPend
          ? 'যাচাই বাকি' + (od.label ? ' (' + od.label + ')' : '')
          : (isVer ? 'যাচাই সম্পন্ন' : 'বাতিল') + (p.verified_at ? ' (' + whenTxt(p.verified_at) + ')' : '');
        let kindLabel = kind === 'book' ? 'বই' : 'কোর্স';

        return '<article class="pc pc-' + esc(p.status) + '">'
          + '<div class="pc-top">'
          + '  <span class="pc-no"><svg class="pc-no-ic" aria-hidden="true"><use href="#' + (kind === 'book' ? 'i-book' : 'i-cap') + '"/></svg><span>#' + pn2(no) + '</span><span class="pc-no-nm">' + esc(studentName) + '</span></span>'
          + stBadge
          + '  <span class="pc-when">' + esc(whenTxt(p.created_at)) + (isPend && p.created_at ? '<small class="pc-ago"> · ' + esc(agoTxt(p.created_at)) + '</small>' : '') + '</span>'
          + '</div>'
          + '<div class="pc-rows">'
          + '  <div class="pc-kv pc-stu-m"><span class="pc-lbl">শিক্ষার্থী</span><div class="pc-val"><b>' + esc(studentName) + '</b></div></div>'
          + '  <div class="pc-kv pc-who"><span class="pc-lbl">মোবাইল নাম্বার</span><div class="pc-val"><b class="pc-who-nm">' + esc(studentName) + '</b><div class="pc-tel-grp">' + copyTel + '</div></div></div>'
          + '  <div class="pc-kv pc-trx"><span class="pc-lbl"><span class="pc-lbl-dt">Transaction ID</span><span class="pc-lbl-mb">ট্রানজেকশন আইডি</span></span><div class="pc-val"><div class="pc-trx-grp">' + copyTrx + '</div></div></div>'
          + '  <div class="pc-kv pc-amt"><span class="pc-lbl">টাকার পরিমাণ</span><div class="pc-val"><span class="pc-m ' + payMethodClass(p.method) + '">' + esc(p.method || '—') + '</span><b class="pc-taka">৳' + bn(p.amount) + '</b></div></div>'
          + '  <div class="pc-kv pc-why"><span class="pc-lbl">' + kindLabel + '</span><div class="pc-val"><span class="pc-k ' + (kind === 'book' ? 'bk' : 'cr') + '">' + kindLabel + '</span><b class="pc-item-t">' + esc(od.item || '—') + '</b>' + (oid ? '<button type="button" class="pc-oid-link" data-act="goto-order" data-id="' + esc(oid) + '">#' + esc(oid) + (od.label ? ' · ' + esc(od.label) : '') + '</button>' : '') + '</div></div>'
          + (oid ? '  <div class="pc-kv pc-oid"><span class="pc-lbl">অর্ডার আইডি</span><div class="pc-val"><button type="button" class="pc-oid-btn" data-act="goto-order" data-id="' + esc(oid) + '">' + esc(oid) + '</button></div></div>' : '')
          + '  <div class="pc-kv pc-dt-m"><span class="pc-lbl">তারিখ</span><div class="pc-val">' + esc(whenTxt(p.created_at)) + '</div></div>'
          + '  <div class="pc-kv pc-st-m"><span class="pc-lbl">অবস্থা</span><div class="pc-val"><span class="pc-st-inline ' + stCls + '"><svg aria-hidden="true"><use href="#' + stIcon + '"/></svg><span>' + esc(stDetailTxt) + '</span></span></div></div>'
          + '</div>'
          + '<div class="pc-act">'
          + (p.status !== 'rejected' ? '<button type="button" class="pc-btn pc-btn-rej" data-gwact="reject" data-gwid="' + esc(p.id) + '">বাতিল</button>' : '')
          + (p.status !== 'verified' ? '<button type="button" class="pc-btn pc-btn-verify" data-gwact="verify" data-gwid="' + esc(p.id) + '" data-gwkind="' + esc(kind) + '"><svg aria-hidden="true"><use href="#i-check"/></svg><span>নিশ্চিত করুন</span></button>' : '')
          + (p.status !== 'pending' && oid ? '<button type="button" class="pc-btn pc-btn-ord" data-act="goto-order" data-id="' + esc(oid) + '"><span>অর্ডার দেখুন</span><span class="pc-arr" aria-hidden="true"> →</span></button>' : '')
          + '</div>'
          + '</article>';
      }
      document.addEventListener('click', function (e) {
        let c = e.target.closest('[data-copy]');
        if (!c) return;
        e.preventDefault(); e.stopPropagation();
        let t = c.getAttribute('data-copy');
        function ok() { toast('কপি হয়েছে: ' + t); }
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(ok, function () { toast('কপি করা যায়নি', 'error'); }); return; }
        try { let ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok(); }
        catch (x) { toast('কপি করা যায়নি', 'error'); }
      }, true);

 /* Simple UX - live preview: shows the card the way students will see it, updating as you type */
      function lvPreviewHtml() {
        return '<div class="lv-pv" id="lv-pv" aria-live="polite"><div class="lv-im"></div><div class="lv-tx"><small>ছাত্ররা এভাবে দেখবে</small><b class="lv-t"></b><span class="lv-pr"></span></div></div>';
      }
      function lvBind(box, read) {
        let pv = $('#lv-pv', box), f = box.querySelector('form');
        if (!pv || !f) return function () { };
        let im = pv.querySelector('.lv-im'), t = pv.querySelector('.lv-t'), pr = pv.querySelector('.lv-pr');
        function upd() {
          let d = read(f), u = String(d.img || '').trim();
          let ok = /^(https?:)?\/\//i.test(u) || u.indexOf('data:image/') === 0;
          im.style.backgroundImage = ok ? 'url("' + u.replace(/["\\\r\n]/g, '') + '")' : 'none';
          im.classList.toggle('on', ok);
          t.textContent = String(d.title || '').trim() || 'নাম লিখুন…';
          let pn = Number(d.price) || 0, o = Number(d.old) || 0;
          pr.innerHTML = (pn ? '<b>৳' + bn(pn) + '</b>' : '<i>মূল্য লিখুন</i>') + (pn && o > pn ? ' <s>৳' + bn(o) + '</s>' : '');
        }
        f.addEventListener('input', upd); f.addEventListener('change', upd); upd();
        return upd;
      }
 /* phones hide table headers, so give every sortable table a "সাজান" picker */
      function addMobileSort(t) {
        if (t.dataset.msort) return;
        let ths = [].slice.call(t.querySelectorAll('thead th.srt'));
        if (!ths.length) return;
        t.dataset.msort = '1';
        let sel = document.createElement('select');
        sel.className = 'abtn tbl-sort'; sel.setAttribute('aria-label', 'সাজান');
        sel.innerHTML = '<option value="">সাজান…</option>' + ths.map(function (th, i) {
          let n = th.textContent.replace(/[↕▲▼]/g, '').trim();
          return '<option value="' + i + ':asc">' + esc(n) + ' ↑</option><option value="' + i + ':desc">' + esc(n) + ' ↓</option>';
        }).join('');
        sel.onchange = function () {
          if (!sel.value) return;
          let pp = sel.value.split(':'), th = ths[+pp[0]];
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
        let m = MODULES.filter(function (x) { return x.id === id; })[0];
        try { return m && m.count ? (Number(m.count()) || 0) : 0; } catch (e) { return 0; }
      }
      function todayTasksHtml() {
        let low = ctx.DB.books.filter(function (b) { return b.st === 'pub' && Number(b.stock || 0) <= 5; }).length;
        let drafts = ctx.COURSES.filter(function (c) { return c.status !== 'published'; }).length;
        let tasks = [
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
        setTimeout(function () { let b = document.querySelector('#adm-pg [data-act="' + act + '"]'); if (b) b.click(); }, 150);
      }

 /* B9 - every .adm-tbl: tap a header to sort, plus a row count */
      function markSortable(t) {
        let heads = t.querySelectorAll('thead th'), cols = heads.length;
        [].forEach.call(heads, function (th) {
          let h = th.textContent.trim();
          if (!h || /অ্যাকশন/.test(h) || th.classList.contains('srt')) return;
          th.classList.add('srt'); th.tabIndex = 0; th.setAttribute('role', 'button');
        });
        if (t.dataset.cnt) return; t.dataset.cnt = '1';
        let n = [].filter.call(t.querySelectorAll('tbody tr'), function (r) { return r.children.length === cols; }).length;
        let host = t.closest('.tbl-wrap') || t, d = document.createElement('div');
        d.className = 'tbl-cnt'; d.textContent = bn(n) + 'টি সারি';
        host.insertAdjacentElement('afterend', d);
      }
      function sortTable(th) {
        let t = th.closest('table'), i = th.cellIndex, dir = th.dataset.dir === 'asc' ? 'desc' : 'asc';
        [].forEach.call(t.querySelectorAll('th'), function (h) { delete h.dataset.dir; });
        th.dataset.dir = dir;
        let tb = t.tBodies[0], cols = t.tHead.rows[0].cells.length;
        let rows = [].filter.call(tb.rows, function (r) { return r.cells.length === cols; });
        function val(r) { return r.cells[i].textContent.trim(); }
        function num(v) { let x = toEnNum(v).replace(/[,৳%\s]/g, ''); return /^-?\d+(\.\d+)?$/.test(x) ? parseFloat(x) : NaN; }
        let numeric = rows.every(function (r) { let v = val(r); return !v || !isNaN(num(v)); }) && rows.some(function (r) { return val(r); });
        rows.sort(function (a, b) {
          let x = val(a), y = val(b), c;
          if (numeric) { let nx = num(x), ny = num(y); if (isNaN(nx)) return 1; if (isNaN(ny)) return -1; c = nx - ny; }
          else c = x.localeCompare(y, 'bn');
          return dir === 'asc' ? c : -c;
        });
        rows.forEach(function (r) { tb.appendChild(r); });
      }

 /* B10 - bulk confirm of paid, pending course orders + CSV exports */
      function bkElig(o) {
        let pst = o.payment_status || (o.status === 'success' || o.status === 'shipped' ? 'paid' : 'unpaid');
        return o.status === 'pending' && pst === 'paid';
      }
      function bkBox(o, pst) {
        return (o.status === 'pending' && pst === 'paid')
          ? '<label class="bk-sel"><input type="checkbox" data-bsel="' + esc(o.id) + '"' + (ordSel[o.id] ? ' checked' : '') + ' aria-label="নির্বাচন"></label>' : '';
      }
      function bkBarHtml(list) {
        let n = list.filter(bkElig).length;
        if (!n) return '';
        return '<div class="bk-bar" id="bk-bar"><label><input type="checkbox" id="bk-all"> সব যোগ্য (' + bn(n) + ')</label><span class="bk-cnt" id="bk-cnt"></span>'
          + '<button type="button" class="abtn sm" id="bk-csv"><svg><use href="#i-dl"/></svg><span>CSV</span></button>'
          + '<button type="button" class="rb" id="bk-go" disabled>নির্বাচিত কনফার্ম</button></div>';
      }
      function bkSync() {
        let bar = $('#bk-bar'); if (!bar) { return; }
        let boxes = [].slice.call(document.querySelectorAll('#adm-pg [data-bsel]'));
        let live = {}; boxes.forEach(function (b) { live[b.dataset.bsel] = 1; });
        Object.keys(ordSel).forEach(function (k) { if (!live[k]) delete ordSel[k]; });
        let sel = boxes.filter(function (b) { return b.checked; }).length;
        $('#bk-cnt').textContent = sel ? bn(sel) + 'টি নির্বাচিত' : 'অর্ডার নির্বাচন করুন';
        $('#bk-go').disabled = !sel;
        $('#bk-all').checked = boxes.length > 0 && sel === boxes.length;
      }
      function csvDownload(file, head, rows) {
        let cell = function (v) { let x = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
        let csv = '\ufeff' + head.join(',') + '\r\n' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n');
        let a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = file; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      }
      async function bkRun(ids) {
        let go = $('#bk-go'); if (go) { go.disabled = true; go.textContent = 'অপেক্ষা করুন…'; }
        let ok = 0, bad = 0;
        for (let k = 0; k < ids.length; k++) {
          try { let r = await ctx.SMCL.api('POST', '/rest/v1/rpc/admin_approve_order', { p_order: ids[k] }); if (r && r.ok) ok++; else bad++; }
          catch (e) { bad++; }
        }
        try { await ctx.loadOrders(); } catch (e) { }
        ordSel = {};
        toast(bn(ok) + 'টি অর্ডার কনফার্ম হয়েছে' + (bad ? ' · ' + bn(bad) + 'টি ব্যর্থ' : ''), bad ? 'error' : undefined);
        renderMain();
      }
      $('#adm-pg').addEventListener('change', function (e) {
        let t = e.target;
        if (t.matches && t.matches('[data-bsel]')) { if (t.checked) ordSel[t.dataset.bsel] = 1; else delete ordSel[t.dataset.bsel]; bkSync(); }
        else if (t.id === 'bk-all') {
          [].forEach.call(document.querySelectorAll('#adm-pg [data-bsel]'), function (b) { b.checked = t.checked; if (t.checked) ordSel[b.dataset.bsel] = 1; else delete ordSel[b.dataset.bsel]; });
          bkSync();
        }
      });
      $('#adm-pg').addEventListener('click', function (e) {
        let th = e.target.closest('th.srt'); if (th) { sortTable(th); return; }
        if (e.target.closest('#bk-go')) {
          let ids = Object.keys(ordSel); if (!ids.length) return;
          smcConfirm(bn(ids.length) + 'টি পেমেন্ট-সম্পন্ন অর্ডার কনফার্ম করবেন? কনফার্ম হলে শিক্ষার্থীর কোর্স অ্যাক্সেস চালু হবে।', function () { bkRun(ids); }, { yes: 'হ্যাঁ, কনফার্ম করুন', no: 'বাতিল' });
          return;
        }
        if (e.target.closest('#bk-csv')) {
          let pick = Object.keys(ordSel), rows = ctx.DB.orders.filter(function (o) { return pick.length ? ordSel[o.id] : bkElig(o); });
          csvDownload('orders-selected.csv', ['Order ID', 'Item', 'Student', 'Phone', 'Method', 'Amount', 'Date', 'Status'],
            rows.map(function (o) { return [o.id, o.item, o.student, o.phone, o.method, o.amount, o.date, ctx.ST_LBL[o.status] || o.status]; }));
          return;
        }
        if (e.target.closest('[data-csv="students"]')) {
          csvDownload('students.csv', ['Name', 'Phone', 'Email', 'District', 'Class'],
            ctx.DB.students.map(function (x) { return [x.name, x.phone, x.email, x.dist, x.cls]; }));
        }
      });
      $('#adm-pg').addEventListener('keydown', function (e) {
        let th = e.target.closest && e.target.closest('th.srt');
        if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sortTable(th); }
      });
 /* end Phase B */

      let initHash = location.hash.slice(1);
      if (MODULES.some(function (m) { return m.id === initHash; })) {
        ctx.curMod = initHash;
      }
      renderSidebar();
      renderMain();
 /* Mobile Badges */
      setTimeout(function () { ctx.updateMobileBadge(); }, 60);

(function () {
      'use strict';
      let $ = function (s, r) { return (r || document).querySelector(s); };
      let $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
      let phone = window.matchMedia('(max-width:767px)');
      let narrow = window.matchMedia('(max-width:1039px)');

 /* 1. Floating "add" button on phones (header has no room for it) */
      let fab = document.createElement('button');
      fab.type = 'button'; fab.className = 'fab'; fab.id = 'fab-add';
      fab.setAttribute('aria-label', 'নতুন যোগ করুন');
      fab.innerHTML = '<svg><use href="#i-plus"/></svg>';
      fab.addEventListener('click', function () { let b = $('#btn-quick-add'); if (b) b.click(); });
      if (document.getElementById('lock-ov') && !document.getElementById('lock-ov').hidden) fab.setAttribute('inert', '');
      document.body.appendChild(fab);

 /* 2. Tables -> labelled cards: tag each cell with its column header */
      function mobilizeTables() {
        $$('table.adm-tbl:not([data-m])').forEach(function (t) {
          t.setAttribute('data-m', '1');
          let heads = $$('thead th', t).map(function (th) { return th.textContent.trim(); });
          $$('tbody tr', t).forEach(function (tr) {
            let cells = Array.prototype.slice.call(tr.children);
            cells.forEach(function (td, i) {
              if (td.hasAttribute('colspan')) return;
              let isLast = i === cells.length - 1;
              let onlyControls = !!td.querySelector('button') && !td.querySelector('b,small,span.st-bd');
              td.setAttribute('data-label', (i === 0 || (isLast && onlyControls)) ? '' : (heads[i] || ''));
              if (i === 0) td.classList.add('first');
              else if (isLast && onlyControls) td.classList.add('act');
              if (!td.querySelector(':scope > .tdv')) {
                let w = document.createElement('div');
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
          let on = $('.tab-b.on', p);
          if (on && p.scrollWidth > p.clientWidth) {
            p.scrollLeft = on.offsetLeft - (p.clientWidth - on.offsetWidth) / 2;
          }
        });
      }

      let queued = false;
      function refresh() {
        if (queued) return; queued = true;
        requestAnimationFrame(function () { queued = false; mobilizeTables(); centerTabs(); });
      }
      new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true });
      refresh();

 /* 4. Hide bottom bar / FAB while the on-screen keyboard is open */
      if (window.visualViewport) {
        let vv = window.visualViewport;
        let onVV = function () {
          let typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
          document.body.classList.toggle('kb', narrow.matches && typing && vv.height < window.innerHeight * 0.78);
        };
        vv.addEventListener('resize', onVV);
        document.addEventListener('focusout', function () { setTimeout(onVV, 80); });
      }

 /* 5. Gestures: swipe the sheet down / drawer left to close */
      let sheet = $('#sh'), drawer = $('#adm-sb');
      let g = null;

      document.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) return;
        let t = e.touches[0], target = e.target;
        g = null;
        if (phone.matches && sheet && sheet.classList.contains('o') && sheet.contains(target)) {
          let r = sheet.getBoundingClientRect();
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
        let t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
        if (g.kind === 'sheet') {
          g.dy = Math.max(0, dy);
          sheet.style.transition = 'none';
          sheet.style.transform = 'translateY(' + g.dy + 'px)';
        } else { g.dx = dx; g.dy = dy; }
      }, { passive: true });

      document.addEventListener('touchend', function () {
        if (!g) return;
        let k = g.kind;
        if (k === 'sheet') {
          sheet.style.transition = '';
          if (g.dy > 90) {
            sheet.style.transform = 'translateY(100%)';
            setTimeout(function () { let x = $('#sh-x'); if (x) x.click(); sheet.style.transform = ''; }, 160);
          } else { sheet.style.transform = ''; }
        } else if (k === 'drawer' && g.dx < -60 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5) {
          let c = $('#sb-close'); if (c) c.click();
        } else if (k === 'edge' && g.dx > 60 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5) {
          let m = $('#btn-menu'); if (m) m.click();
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
      let $ = function (s, r) { return (r || document).querySelector(s); };
      let $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

 /* sticky save bars */
      function wrapAct(form, cls) {
        if (!form || form.dataset.stk) return;
        let subs = $$('button[type=submit]', form);
        let btn = subs[subs.length - 1]; if (!btn) return;
        let node = btn; while (node.parentNode && node.parentNode !== form) node = node.parentNode;
        if (node.classList && (node.classList.contains('sh-act') || node.classList.contains('pg-act'))) return;
        let w = document.createElement('div'); w.className = cls;
        node.parentNode.insertBefore(w, node); w.appendChild(node);
        form.dataset.stk = '1';
      }
      function stickify() {
        $$('#shb form').forEach(function (f) { wrapAct(f, 'sh-act'); });
        $$('#shb .fld>span').forEach(function (sp) {
          if (sp.dataset.tidy || sp.children.length) return;
          sp.dataset.tidy = '1';
          let m = sp.textContent.match(/^([\s\S]*?)\s*[(\uFF08]([^()\uFF08\uFF09]{10,})[)\uFF09]\s*$/);
          if (!m || !m[1].trim()) return;
          let lb = document.createElement('span'); lb.className = 'lb'; lb.textContent = m[1].trim();
          let sm = document.createElement('small'); sm.textContent = m[2].trim();
          sp.textContent = ''; sp.appendChild(lb); sp.appendChild(sm);
        });
        $$('#adm-pg form').forEach(function (f) {
          if ($$('input,select,textarea', f).length >= 6) wrapAct(f, 'pg-act');
        });
      }
      let sb = $('#shb'), pg = $('#adm-pg');
      if (window.MutationObserver) {
        let mo = new MutationObserver(function () { stickify(); });
        if (sb) mo.observe(sb, { childList: true });
        if (pg) mo.observe(pg, { childList: true });
      }
      stickify();

      /* Save buttons: in sandboxed/in-app viewers the browser blocks native form submission, so the submit
         handler never ran and every "সেভ করুন" looked dead. Run the form's own handler ourselves instead. */
      function runForm(form, submitter) {
        if (!form.noValidate && !form.checkValidity()) {
          let bad = form.querySelector(':invalid');
          try { form.reportValidity(); } catch (e) { }
          if (bad) {
            let lb = bad.closest('label'), sp = lb && lb.querySelector('span');
            toast((sp ? '“' + sp.textContent.trim() + '” ' : '') + 'পূরণ করুন', 'error');
            try { bad.focus(); } catch (e) { }
          }
          return;
        }
        let ev;
        try { ev = new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: submitter || undefined }); }
        catch (e) { ev = new Event('submit', { bubbles: true, cancelable: true }); }
        form.dispatchEvent(ev);
      }
      document.addEventListener('click', function (e) {
        let b = e.target.closest && e.target.closest('button, input[type=submit]');
        if (!b || !b.form || b.disabled || b.type !== 'submit') return;
        e.preventDefault(); runForm(b.form, b);
      }, true);
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.isComposing) return;
        let t = e.target;
        if (!t || t.tagName !== 'INPUT' || !t.form) return;
        if (['checkbox', 'radio', 'button', 'submit', 'file', 'reset'].indexOf(t.type) > -1) return;
        e.preventDefault(); runForm(t.form, null);
      }, true);

 /* FAB hides on scroll-down, returns on scroll-up; back-to-top pill */
      let top = document.createElement('button');
      top.type = 'button'; top.className = 'to-top'; top.setAttribute('aria-label', 'উপরে যান');
      top.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg><span>উপরে</span>';
      if (document.getElementById('lock-ov') && !document.getElementById('lock-ov').hidden) top.setAttribute('inert', '');
      document.body.appendChild(top);
      top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
      let lastY = window.scrollY, tk = false;
      window.addEventListener('scroll', function () {
        if (tk) return; tk = true;
        requestAnimationFrame(function () {
          let y = window.scrollY, d = y - lastY;
          if (Math.abs(d) > 6) {
            document.body.classList.toggle('fab-hide', d > 0 && y > 120);
            lastY = y;
          }
          top.classList.toggle('on', y > 700 && d < 0);
          tk = false;
        });
      }, { passive: true });

 /* tiny haptic tick on nav taps (Android) */
      let mb = $('#mob-bar');
      if (mb && navigator.vibrate) mb.addEventListener('click', function (e) { if (e.target.closest('button')) try { navigator.vibrate(8); } catch (_) { } });
    })();
}
