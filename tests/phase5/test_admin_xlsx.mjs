// Behaviour test for the admin MCQ importer (mqReadXlsx / mqInflateRaw / mqRowsToQuestions).
// Runs the REAL functions copied out of admin/mcq/index.html (MQ-PURE block) in Node.
// Generates its own .xlsx ZIP fixtures purely in Node (no Python dependency required).
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import zlib from 'node:zlib'; import crypto from 'node:crypto';
import { createRequire as cr } from 'node:module';

const ROOT = process.env.SMC_ROOT || path.resolve(import.meta.dirname, '../..');
const parserSrc = fs.readFileSync(path.join(ROOT, 'smc-site/admin/mcq/assets/js/xlsx-parser.js'), 'utf8');
const pure = parserSrc.slice(parserSrc.indexOf('/* MQ-PURE-START */'), parserSrc.indexOf('/* MQ-PURE-END */'));
const fx = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-'));

// Pure-Node minimal ZIP writer (DEFLATE + STORE) 
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function writeZip(outPath, entries, store = false) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const data = store ? raw : zlib.deflateRawSync(raw);
    const method = store ? 0 : 8;
    const crc = crc32(raw);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, data);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8);
    ch.writeUInt16LE(method, 10); ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  const count = Object.keys(entries).length;
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(count, 8); eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(0, 20);
  fs.writeFileSync(outPath, Buffer.concat([...locals, cdBuf, eocd]));
}

const CT = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/></Types>';
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function col(i) { let s = ''; i += 1; while (i) { const r = (i - 1) % 26; i = Math.floor((i - 1) / 26); s = String.fromCharCode(65 + r) + s; } return s; }
function sheetXml(rows, selfClosingAt = new Set()) {
  const out = ['<?xml version="1.0"?><worksheet><sheetData>'], sst = [], idx = new Map();
  for (let r = 1; r <= rows.length; r++) {
    if (selfClosingAt.has(r)) { out.push(`<row r="${r}"/>`); continue; }
    out.push(`<row r="${r}">`);
    const row = rows[r - 1];
    for (let c = 0; c < row.length; c++) {
      const v = row[c]; if (v === '') continue;
      if (!idx.has(v)) { idx.set(v, sst.length); sst.push(v); }
      out.push(`<c r="${col(c)}${r}" t="s"><v>${idx.get(v)}</v></c>`);
    }
    out.push('</row>');
  }
  out.push('</sheetData></worksheet>');
  return [out.join(''), sst];
}
const sstXml = sst => '<?xml version="1.0"?><sst>' + sst.map(s => `<si><t>${xmlEsc(s)}</t></si>`).join('') + '</sst>';
const qrows = (n, blank = 0) => {
  const rows = [['Question', 'A', 'B', 'Answer']];
  for (let i = 0; i < n; i++) rows.push([`Q${i}?`, 'x', 'y', 'A']);
  for (let i = 0; i < blank; i++) rows.push(['']);
  return rows;
};
const writeXlsx = (name, files, store = false) => writeZip(path.join(fx, name), { '[Content_Types].xml': CT, ...files }, store);

// Build fixtures
{
  const [goodXml, sst] = sheetXml(qrows(3));
  let [decoyXml, sst2] = sheetXml([['decoy']]);
  const allsst = [...sst, ...sst2.filter(s => !sst.includes(s))];
  decoyXml = decoyXml.replace('<v>0</v>', `<v>${allsst.indexOf('decoy')}</v>`);
  const wb = '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    '<sheet name="Data" sheetId="1" r:id="rId9"/><sheet name="Other" sheetId="2" r:id="rId8"/></sheets></workbook>';
  const rels = '<?xml version="1.0"?><Relationships>' +
    '<Relationship Id="rId9" Type="x" Target="worksheets/sheet2.xml"/>' +
    '<Relationship Id="rId8" Type="x" Target="worksheets/sheet1.xml"/></Relationships>';
  writeXlsx('ordered.xlsx', { 'xl/workbook.xml': wb, 'xl/_rels/workbook.xml.rels': rels,
    'xl/worksheets/sheet1.xml': decoyXml, 'xl/worksheets/sheet2.xml': goodXml, 'xl/sharedStrings.xml': sstXml(allsst) });

  let [x, s] = sheetXml(qrows(1000, 3000));
  writeXlsx('q1000_blankrows.xlsx', { 'xl/worksheets/sheet1.xml': x, 'xl/sharedStrings.xml': sstXml(s) });

  [x, s] = sheetXml(qrows(1001));
  writeXlsx('q1001.xlsx', { 'xl/worksheets/sheet1.xml': x, 'xl/sharedStrings.xml': sstXml(s) });

  [x, s] = sheetXml(qrows(4), new Set([3]));
  writeXlsx('selfclose.xlsx', { 'xl/worksheets/sheet1.xml': x, 'xl/sharedStrings.xml': sstXml(s) });

  const bomb = '<?xml version="1.0"?><worksheet><sheetData>' + ' '.repeat(25 * 1024 * 1024) + '</sheetData></worksheet>';
  writeXlsx('bomb.xlsx', { 'xl/worksheets/sheet1.xml': bomb });

  writeXlsx('huge.xlsx', { 'xl/worksheets/sheet1.xml': crypto.randomBytes(11 * 1024 * 1024) }, true);
  fs.writeFileSync(path.join(fx, 'notzip.xlsx'), 'hello this is not a zip file at all'.repeat(10));
}

const toEnNum = v => String(v || '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const mod = new Function('require', 'toEnNum', 'TextDecoder', 'DecompressionStream', pure + '\nreturn {mqReadXlsx, mqRowsToQuestions, mqInflateRaw};');
const { mqReadXlsx, mqRowsToQuestions, mqInflateRaw } = mod(cr(import.meta.url), toEnNum, TextDecoder, undefined);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('  ok  ', m)) : (fail++, console.error('  FAIL', m)); };
const ab = f => { const b = fs.readFileSync(path.join(fx, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const safe = async f => { try { return await mqReadXlsx(ab(f)); } catch (e) { console.error('  (reader threw: ' + e.message + ')'); return []; } };
const rejects = async (p, re) => { try { await p; return false; } catch (e) { return re.test(String(e.message)); } };

let g = await safe('ordered.xlsx');
ok(g.length === 4 && g[0][0] === 'Question', 'first sheet is resolved via workbook.xml (not the decoy sheet1.xml)');
g = await safe('q1000_blankrows.xlsx');
ok(g.length === 1001, 'trailing blank formatted rows are dropped (got ' + g.length + ' rows)');
let n1000 = -1; try { n1000 = mqRowsToQuestions(g).good.length; } catch (e) {}
ok(n1000 === 1000, '1000 questions + 3000 blank rows is accepted');
g = await safe('q1001.xlsx');
let r1001 = false; try { mqRowsToQuestions(g); } catch (e) { r1001 = /১০০০/.test(e.message); }
ok(r1001, '1001 questions is rejected with the 1000-question message');
g = await safe('selfclose.xlsx');
ok(g.length === 5 && g[2].length === 0 && g[3][0] === 'Q2?', 'a self-closing empty <row/> does not swallow the next row');
ok(await rejects(mqReadXlsx(ab('bomb.xlsx')), /২০ MB/), 'zip bomb (25 MB inflated) is rejected');
ok(await rejects(mqReadXlsx(ab('huge.xlsx')), /১০ MB/), 'file over 10 MB is rejected');
ok(await rejects(mqReadXlsx(ab('notzip.xlsx')), /xlsx/i), 'non-zip file gives a clear error');
const big = Buffer.alloc(1024 * 1024, 65); const def = zlib.deflateRawSync(big);
ok(await rejects(mqInflateRaw(new Uint8Array(def), 64 * 1024), /২০ MB/), 'mqInflateRaw stops at the byte limit it is given');

const epRows = [
  ['Type', 'StemOrStatements', 'Question', 'ক', 'খ', 'গ', 'ঘ', 'Answer', 'Marks', 'NegMark', 'Explanation', 'Topic'],
  ['simple', '', 'মূল প্রশ্ন?', '১০', '২০', '৩০', '৪০', 'খ', '২', '০.৫', 'ব্যাখ্যা', 'বীজগণিত'],
  ['poly', 'বিবৃতি ১ | বিবৃতি ২ | বিবৃতি ৩', 'কোনটি সঠিক?', 'i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii', '১', '1', '', '', 'ত্রিকোণমিতি'],
  ['stem', 'উদ্দীপক অনুচ্ছেদ।', 'উদ্দীপক প্রশ্ন?', 'a', 'b', 'c', 'd', 'C', '1.5', '0', 'সমাধান', 'জ্যামিতি']
];
const epParsed = mqRowsToQuestions(epRows);
ok(epParsed.good.length === 3 && epParsed.bad.length === 0, 'ExamPulse 3-pattern CSV rows parse cleanly (simple + poly + stem)');
ok(epParsed.good[0].correct === 1 && epParsed.good[0].marks === 2 && epParsed.good[0].neg_mark === 0.5, 'Bangla digits & ক-ঘ answer letter খ -> index 1 with marks=2, neg_mark=0.5');
ok(epParsed.good[1].qtype === 'poly' && epParsed.good[1].stmts.length === 3 && epParsed.good[1].correct === 0, 'poly pattern splits | statements into 3 items and parses Bangla numeric answer ১ -> index 0');
ok(epParsed.good[2].qtype === 'stem' && epParsed.good[2].stem === 'উদ্দীপক অনুচ্ছেদ।' && epParsed.good[2].marks === 1.5, 'stem pattern captures উদ্দীপক text and fractional marks');

fs.rmSync(fx, { recursive: true, force: true });
console.log(`\nadmin xlsx: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
