// Zero-dependency XLSX / CSV parser & exporter for MCQ Admin (ES Module)
// Supports both Standard (Question, A-F, Answer, Explanation, Topic) AND Bangladesh 3-Pattern ExamPulse CSV/Excel
export function toEnNum(v) {
  return String(v || "").replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
}

function csvCell(v) {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

function dlSave(n, data, m) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: m || "text/plain" }));
  a.download = n;
  a.click();
  setTimeout(function() { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 4000);
}

/* MQ-PURE-START */
function mqXmlDec(s) {
  return String(s || '').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function(_, e) {
    if (e === 'amp') return '&';
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    if (e[0] === '#') {
      let c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return c ? String.fromCodePoint(c) : '';
    }
    return _;
  });
}

function mqParseCsv(text) {
  let s = String(text || '');
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  let firstLine = s.split(/\r?\n/)[0] || '';
  let sep = (firstLine.split(';').length > firstLine.split(',').length && firstLine.split(';').length >= 4) ? ';' : ',';
  let rows = [], row = [], cur = '', inQ = false;
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === sep) { row.push(cur.trim()); cur = ''; }
      else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && s[i + 1] === '\n') i++;
        row.push(cur.trim()); rows.push(row); row = []; cur = '';
      } else cur += ch;
    }
  }
  if (cur.length || row.length) { row.push(cur.trim()); rows.push(row); }
  return rows;
}

function mqInflateRaw(u8, maxBytes) {
  let limit = maxBytes || (20 * 1024 * 1024);
  try {
    if (typeof DecompressionStream !== 'undefined') {
      let ds = new DecompressionStream('deflate-raw');
      let w = ds.writable.getWriter();
      w.write(u8); w.close();
      let reader = ds.readable.getReader();
      let chunks = [], total = 0;
      function pump() {
        return reader.read().then(function(res) {
          if (res.done) {
            let out = new Uint8Array(total), pos = 0;
            for (let i = 0; i < chunks.length; i++) {
              out.set(chunks[i], pos);
              pos += chunks[i].byteLength;
            }
            return out;
          }
          total += res.value.byteLength;
          if (total > limit) {
            return reader.cancel().then(function() {
              throw new Error('ডিকম্প্রেসড ডেটা ২০ MB সীমা ছাড়িয়ে গেছে');
            });
          }
          chunks.push(res.value);
          return pump();
        });
      }
      return pump();
    }
  } catch (e) {}
  if (typeof require === 'function') {
    try {
      let zlib = require('zlib');
      let buf = zlib.inflateRawSync(Buffer.from(u8), { maxOutputLength: limit + 1 });
      if (buf.length > limit) return Promise.reject(new Error('ডিকম্প্রেসড ডেটা ২০ MB সীমা ছাড়িয়ে গেছে'));
      return Promise.resolve(new Uint8Array(buf));
    } catch (ze) {
      return Promise.reject(new Error('ডিকম্প্রেসড ডেটা ২০ MB সীমা ছাড়িয়ে গেছে'));
    }
  }
  return Promise.reject(new Error('ব্রাউজারে .xlsx ডিকম্প্রেশন সমর্থিত নয় — CSV ফাইল ব্যবহার করুন'));
}

function mqReadXlsx(buf) {
  let MAX_FILE_BYTES = 10 * 1024 * 1024;
  let MAX_UNZIP_BYTES = 20 * 1024 * 1024;
  let MAX_SST = 50000;
  let MAX_ROWS = 20000; // raw <row> elements; the real 1000-question limit is enforced in mqRowsToQuestions
  let u = new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (u.length > MAX_FILE_BYTES) {
    return Promise.reject(new Error('ফাইলটি ১০ MB-এর চেয়ে বড় — ছোট ফাইল আপলোড করুন'));
  }
  if (u.length < 30 || u[0] !== 0x50 || u[1] !== 0x4b) {
    return Promise.reject(new Error('সঠিক .xlsx ফাইল নয়'));
  }
  let dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let eocd = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return Promise.reject(new Error('সঠিক .xlsx ফাইল নয়'));
  let cdCount = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
  if (cdOff >= u.length) return Promise.reject(new Error('সঠিক .xlsx ফাইল নয়'));
  let entries = {}, p = cdOff, dec = new TextDecoder('utf-8'), totalUnzip = 0;
  for (let k = 0; k < cdCount && p + 46 <= u.length; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    let method = dv.getUint16(p + 10, true), cSize = dv.getUint32(p + 20, true), uSize = dv.getUint32(p + 24, true);
    let nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), cmtLen = dv.getUint16(p + 32, true);
    let lOff = dv.getUint32(p + 42, true);
    if (p + 46 + nLen > u.length) break;
    if (uSize > MAX_UNZIP_BYTES) return Promise.reject(new Error('ফাইলের ভেতরের ডেটা ২০ MB সীমা ছাড়িয়ে গেছে'));
    let name = dec.decode(u.subarray(p + 46, p + 46 + nLen));
    entries[name] = { method: method, cSize: cSize, uSize: uSize, lOff: lOff };
    p += 46 + nLen + xLen + cmtLen;
  }
  function getXml(name) {
    let e = entries[name];
    if (!e) return Promise.resolve('');
    let lp = e.lOff;
    if (lp + 30 > u.length || dv.getUint32(lp, true) !== 0x04034b50) return Promise.resolve('');
    let ln = dv.getUint16(lp + 26, true), lx = dv.getUint16(lp + 28, true);
    let start = lp + 30 + ln + lx;
    if (start + e.cSize > u.length) return Promise.reject(new Error('ক্ষতিগ্রস্ত .xlsx আর্কাইভ'));
    let slice = u.subarray(start, start + e.cSize);
    if (e.method === 0) {
      totalUnzip += slice.length;
      if (totalUnzip > MAX_UNZIP_BYTES) return Promise.reject(new Error('ডিকম্প্রেসড ডেটা ২০ MB সীমা ছাড়িয়ে গেছে'));
      return Promise.resolve(dec.decode(slice));
    }
    if (e.method === 8) {
      if (totalUnzip + e.uSize > MAX_UNZIP_BYTES) return Promise.reject(new Error('ডিকম্প্রেসড ডেটা ২০ MB সীমা ছাড়িয়ে গেছে'));
      return mqInflateRaw(slice, MAX_UNZIP_BYTES - totalUnzip).then(function(out) {
        totalUnzip += out.length;
        if (totalUnzip > MAX_UNZIP_BYTES) throw new Error('ডিকম্প্রেসড ডেটা ২০ MB সীমা ছাড়িয়ে গেছে');
        return dec.decode(out);
      });
    }
    return Promise.reject(new Error('Unsupported zip method'));
  }
  function resolveFirstSheet() {
    return Promise.all([getXml('xl/workbook.xml'), getXml('xl/_rels/workbook.xml.rels')]).then(function(pair) {
      let wbXml = pair[0], relsXml = pair[1];
      if (wbXml && relsXml) {
        let mSheet = wbXml.match(/<sheet\b[^>]*\br:id="([^"]+)"/i);
        if (mSheet) {
          let rid = mSheet[1];
          let allRels = relsXml.match(/<Relationship\b[^>]*>/gi) || [];
          let mRel = allRels.filter(function(r) { return r.indexOf('Id="' + rid + '"') >= 0; })[0];
          if (mRel) {
            let mTgt = mRel.match(/\bTarget="([^"]+)"/i);
            if (mTgt) {
              let tgt = mTgt[1].replace(/^\/+/, '');
              if (!tgt.startsWith('xl/')) tgt = 'xl/' + tgt;
              if (entries[tgt]) return tgt;
            }
          }
        }
      }
      let fallback = Object.keys(entries).filter(function(n) { return /^xl\/worksheets\/sheet\d+\.xml$/i.test(n); }).sort()[0];
      if (!fallback) throw new Error('সঠিক .xlsx ফাইল নয়');
      return fallback;
    });
  }
  return resolveFirstSheet().then(function(sheetName) {
    return Promise.all([getXml('xl/sharedStrings.xml'), getXml(sheetName)]);
  }).then(function(res) {
    let ssXml = res[0], shXml = res[1];
    let sst = [];
    if (ssXml) {
      ssXml.replace(/<si\b[^>]*>([\s\S]*?)<\/si>/g, function(_, si) {
        if (sst.length >= MAX_SST) throw new Error('ফাইলে অনেক বেশি টেক্সট এন্ট্রি (৫০,০০০+) আছে — ছোট ফাইল ব্যবহার করুন');
        let parts = [];
        si.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, function(__, t) { parts.push(mqXmlDec(t)); });
        sst.push(parts.join(''));
        return '';
      });
    }
    let rows = [];
    function colIdx(ref) {
      let m = String(ref || '').match(/^[A-Z]+/i);
      if (!m) return -1;
      let s = m[0].toUpperCase(), idx = 0;
      for (let i = 0; i < s.length; i++) idx = idx * 26 + (s.charCodeAt(i) - 64);
      return idx - 1;
    }
    let rowMatches = shXml.match(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g) || [];
    if (rowMatches.length > MAX_ROWS) throw new Error('ফাইলে অনেক বেশি সারি আছে — খালি সারি মুছে আবার আপলোড করুন');
    for (let ri = 0; ri < rowMatches.length; ri++) {
      let rXml = rowMatches[ri], row = [], curCol = 0;
      rXml.replace(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g, function(__, attrs, body) {
        let rm = attrs.match(/\br="([A-Z]+\d+)"/i);
        let c = rm ? colIdx(rm[1]) : curCol;
        if (c < 0 || c > 50) return '';
        while (row.length < c) row.push('');
        let tm = attrs.match(/\bt="([^"]+)"/);
        let tp = tm ? tm[1] : '';
        let val = '';
        if (body) {
          if (tp === 'inlineStr') {
            let ps = [];
            body.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, function(___, t) { ps.push(mqXmlDec(t)); });
            val = ps.join('');
          } else {
            let vm = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
            if (vm) {
              let raw = mqXmlDec(vm[1]);
              val = tp === 's' ? (sst[parseInt(raw, 10)] != null ? sst[parseInt(raw, 10)] : '') : raw;
            }
          }
        }
        row[c] = String(val == null ? '' : val).trim();
        curCol = c + 1;
        return '';
      });
      rows.push(row);
    }
    while (rows.length && rows[rows.length - 1].every(function(c) { return !String(c || '').trim(); })) rows.pop();
    return rows;
  });
}

function mqRowsToQuestions(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.every(function(r) { return !r || r.every(function(c) { return !String(c || '').trim(); }); })) {
    throw new Error('ফাইলটি খালি');
  }
  let hdr = (rows[0] || []).map(function(h) { return String(h || '').toLowerCase().trim(); });
  function findCol(names) {
    for (let i = 0; i < names.length; i++) {
      let idx = hdr.indexOf(names[i]);
      if (idx >= 0) return idx;
    }
    return -1;
  }
  let BN_OPT = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'];
  let qCol = findCol(['question', 'q', 'প্রশ্ন']);
  let ansCol = findCol(['answer', 'ans', 'correct', 'সঠিক', 'উত্তর', 'সঠিক উত্তর']);
  let optCols = ['a', 'b', 'c', 'd', 'e', 'f'].map(function(l, idx) {
    let b = BN_OPT[idx];
    return findCol([l, b, 'option ' + l, 'অপশন ' + l, 'অপশন ' + b]);
  });
  let typeCol = findCol(['type', 'qtype', 'ধরন', 'প্রশ্নের ধরন']);
  let extraCol = findCol(['stemorstatements', 'stem', 'statements', 'উদ্দীপক', 'বিবৃতি']);
  let marksCol = findCol(['marks', 'mark', 'নম্বর']);
  let negCol = findCol(['negmark', 'neg_mark', 'negative', 'নেগেটিভ']);
  let expCol = findCol(['explanation', 'e', 'ব্যাখ্যা']);
  let topCol = findCol(['topic', 'টপিক', 'অধ্যায়']);
  let clsCol = findCol(['class', 'ক্লাস', 'ব্যাচ']);
  let subCol = findCol(['subject', 'বিষয়', 'প্রশ্নপত্র']);
  if (qCol < 0 || ansCol < 0 || optCols[0] < 0 || optCols[1] < 0) {
    throw new Error('কলামের নাম মেলেনি (Question, A/ক, B/খ, ... ও Answer কলাম আবশ্যক)');
  }
  let dataRows = rows.slice(1);
  if (dataRows.length > 1000) throw new Error('একবারে সর্বোচ্চ ১০০০টি প্রশ্ন ইমপোর্ট করা যাবে');
  let good = [], bad = [];
  dataRows.forEach(function(r, idx) {
    let sheetRow = idx + 2;
    if (!r || r.every(function(c) { return !String(c || '').trim(); })) return;
    let q = String(r[qCol] || '').trim();
    if (!q) { bad.push({ row: sheetRow, why: 'প্রশ্ন ফাঁকা' }); return; }

    let qt = typeCol >= 0 ? String(r[typeCol] || 'simple').toLowerCase().trim() : 'simple';
    if (['simple', 'poly', 'stem'].indexOf(qt) < 0) qt = 'simple';
    let extra = extraCol >= 0 ? String(r[extraCol] != null ? r[extraCol] : '').trim() : '';
    let stmts = qt === 'poly' ? extra.split('|').map(function(s) { return s.trim(); }).filter(Boolean).slice(0, 3) : [];
    let stem = qt === 'stem' ? extra : '';
    if (qt === 'stem' && !stem) { bad.push({ row: sheetRow, why: 'উদ্দীপক প্রশ্নের Stem ফাঁকা' }); return; }
    if (qt === 'poly' && stmts.length < 2) { bad.push({ row: sheetRow, why: 'বহুপদী প্রশ্নে | দিয়ে কমপক্ষে ২টি বিবৃতি দিন' }); return; }

    let rawOpts = optCols.map(function(ci) { return ci >= 0 ? String(r[ci] != null ? r[ci] : '').trim() : ''; });
    let lastNonEmpty = -1;
    for (let j = rawOpts.length - 1; j >= 0; j--) { if (rawOpts[j] !== '') { lastNonEmpty = j; break; } }
    if (lastNonEmpty < 1) { bad.push({ row: sheetRow, why: 'কমপক্ষে ২টি অপশন দিন' }); return; }
    let opts = rawOpts.slice(0, lastNonEmpty + 1);
    if (opts.some(function(o) { return o === ''; })) {
      bad.push({ row: sheetRow, why: 'অপশনের মাঝে ফাঁকা ঘর রাখা যাবে না' }); return;
    }

    let rawAns = String(r[ansCol] != null ? r[ansCol] : '').trim();
    let enAns = toEnNum(rawAns).trim();
    let up = enAns.toUpperCase();
    let correct = -1;
    if (up.length === 1 && 'ABCDEF'.indexOf(up) >= 0) {
      correct = 'ABCDEF'.indexOf(up);
    } else if (rawAns.length === 1 && BN_OPT.indexOf(rawAns) >= 0) {
      correct = BN_OPT.indexOf(rawAns);
    } else if (/^[1-6]$/.test(enAns)) {
      correct = parseInt(enAns, 10) - 1;
    } else if (rawAns) {
      correct = opts.indexOf(rawAns);
    }
    if (correct < 0 || correct >= opts.length) {
      bad.push({ row: sheetRow, why: 'সঠিক উত্তর "' + rawAns + '" অপশনের সাথে মেলেনি' }); return;
    }

    let mkRaw = marksCol >= 0 ? toEnNum(String(r[marksCol] || '')).trim() : '';
    let marks = mkRaw === '' ? 1 : Math.max(0.25, Math.min(100, Number(mkRaw) || 1));
    let negRaw = negCol >= 0 ? toEnNum(String(r[negCol] || '')).trim() : '';
    let negMark = negRaw === '' ? null : (isFinite(Number(negRaw)) ? Math.max(0, Math.min(50, Number(negRaw))) : null);

    good.push({
      qtype: qt,
      stem: stem,
      stmts: stmts,
      q: q,
      options: opts,
      correct: correct,
      marks: marks,
      neg_mark: negMark,
      explanation: expCol >= 0 ? String(r[expCol] || '').trim() : '',
      topic: topCol >= 0 ? String(r[topCol] || '').trim() : '',
      cls: clsCol >= 0 ? String(r[clsCol] || '').trim() : '',
      sub: subCol >= 0 ? String(r[subCol] || '').trim() : ''
    });
  });
  return { good: good, bad: bad };
}

function mqPad2(n) { return ("0" + n).slice(-2); }
function mqFmtLocal(iso) {
  let d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "";
  return d.getFullYear() + "-" + mqPad2(d.getMonth() + 1) + "-" + mqPad2(d.getDate()) + " " + mqPad2(d.getHours()) + ":" + mqPad2(d.getMinutes());
}
function mqNum(v) {
  if (v === null || v === undefined || v === "") return "";
  let n = Number(v);
  return isFinite(n) ? n : "";
}
function mqResultRows(R) {
  let rows = [["Rank", "Name", "Roll", "Class", "Email", "Score", "Correct", "Wrong", "Skipped", "Total", "Seconds", "Tab-switch warnings", "Auto-closed", "Submitted at"]];
  (R || []).forEach(function(r, i) {
    rows.push([i + 1, r.name || "", r.roll || "", r.class_name || "", r.email || "", mqNum(r.score), mqNum(r.correct), mqNum(r.wrong),
      mqNum(r.skipped), mqNum(r.total), mqNum(r.seconds), mqNum(r.warns), r.auto_closed ? "yes" : "", mqFmtLocal(r.submitted_at)]);
  });
  return rows;
}
function mqStatRows(S) {
  let rows = [["No.", "Question", "Right", "Wrong", "Skipped", "% right"]];
  (S || []).forEach(function(x) { rows.push([mqNum(x.pos), x.q || "", mqNum(x.right_n), mqNum(x.wrong_n), mqNum(x.skipped_n), mqNum(x.pct_right)]); });
  return rows;
}
function mqSafeName(t) {
  return String(t || "exam").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "exam";
}
/* MQ-PURE-END */

export {
  csvCell,
  dlSave,
  mqXmlDec,
  mqParseCsv,
  mqInflateRaw,
  mqReadXlsx,
  mqRowsToQuestions,
  mqPad2,
  mqFmtLocal,
  mqNum,
  mqResultRows,
  mqStatRows,
  mqSafeName
};
