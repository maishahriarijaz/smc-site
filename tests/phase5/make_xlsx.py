#!/usr/bin/env python3
"""Builds small .xlsx fixtures by hand (no openpyxl needed) for test_admin_xlsx.mjs.
usage: make_xlsx.py <outdir>"""
import sys, os, zipfile, zlib
from xml.sax.saxutils import escape

CT = ('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/></Types>')

def col(i):
    s = ''
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s

def sheet_xml(rows, self_closing_at=()):
    out = ['<?xml version="1.0"?><worksheet><sheetData>']
    sst = []
    idx = {}
    for r, row in enumerate(rows, 1):
        if r in self_closing_at:
            out.append(f'<row r="{r}"/>')
            continue
        out.append(f'<row r="{r}">')
        for c, v in enumerate(row):
            if v == '':
                continue
            if v not in idx:
                idx[v] = len(sst); sst.append(v)
            out.append(f'<c r="{col(c)}{r}" t="s"><v>{idx[v]}</v></c>')
        out.append('</row>')
    out.append('</sheetData></worksheet>')
    return ''.join(out), sst

def sst_xml(sst):
    return '<?xml version="1.0"?><sst>' + ''.join(f'<si><t>{escape(s)}</t></si>' for s in sst) + '</sst>'

def write(path, files):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', CT)
        for n, d in files.items():
            z.writestr(n, d)

def qrows(n, trailing_blank=0):
    rows = [['Question', 'A', 'B', 'Answer']]
    for i in range(n):
        rows.append([f'Q{i}?', 'x', 'y', 'A'])
    rows += [[''] for _ in range(trailing_blank)]
    return rows

def main(out):
    os.makedirs(out, exist_ok=True)
    # 1) normal file, sheet resolved through workbook.xml: first sheet is sheet2.xml (sheet1.xml is a decoy)
    good_xml, sst = sheet_xml(qrows(3))
    decoy_xml, sst2 = sheet_xml([['decoy']])
    wb = ('<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
          '<sheet name="Data" sheetId="1" r:id="rId9"/><sheet name="Other" sheetId="2" r:id="rId8"/></sheets></workbook>')
    rels = ('<?xml version="1.0"?><Relationships>'
            '<Relationship Id="rId9" Type="x" Target="worksheets/sheet2.xml"/>'
            '<Relationship Id="rId8" Type="x" Target="worksheets/sheet1.xml"/></Relationships>')
    # decoy shares the same sst, so put both strings in one table
    allsst = sst + [s for s in sst2 if s not in sst]
    decoy_xml = decoy_xml.replace('<v>0</v>', f'<v>{allsst.index("decoy")}</v>')
    write(f'{out}/ordered.xlsx', {'xl/workbook.xml': wb, 'xl/_rels/workbook.xml.rels': rels,
          'xl/worksheets/sheet1.xml': decoy_xml, 'xl/worksheets/sheet2.xml': good_xml,
          'xl/sharedStrings.xml': sst_xml(allsst)})
    # 2) 1000 questions + 3000 blank formatted rows  -> must be accepted
    x, s = sheet_xml(qrows(1000, trailing_blank=3000))
    write(f'{out}/q1000_blankrows.xlsx', {'xl/worksheets/sheet1.xml': x, 'xl/sharedStrings.xml': sst_xml(s)})
    # 3) 1001 questions -> reader returns them, mqRowsToQuestions must reject
    x, s = sheet_xml(qrows(1001))
    write(f'{out}/q1001.xlsx', {'xl/worksheets/sheet1.xml': x, 'xl/sharedStrings.xml': sst_xml(s)})
    # 4) self-closing empty row in the middle must not swallow the next row
    x, s = sheet_xml(qrows(4), self_closing_at=(3,))
    write(f'{out}/selfclose.xlsx', {'xl/worksheets/sheet1.xml': x, 'xl/sharedStrings.xml': sst_xml(s)})
    # 5) zip bomb: ~25 MB of XML that deflates to a few KB
    bomb = '<?xml version="1.0"?><worksheet><sheetData>' + (' ' * (25 * 1024 * 1024)) + '</sheetData></worksheet>'
    write(f'{out}/bomb.xlsx', {'xl/worksheets/sheet1.xml': bomb})
    # 6) > 10 MB raw file (stored, incompressible-looking) -> rejected by the file-size cap
    junk = os.urandom(11 * 1024 * 1024)
    with zipfile.ZipFile(f'{out}/huge.xlsx', 'w', zipfile.ZIP_STORED) as z:
        z.writestr('[Content_Types].xml', CT); z.writestr('xl/worksheets/sheet1.xml', junk)
    # 7) not a zip
    open(f'{out}/notzip.xlsx', 'wb').write(b'hello this is not a zip file at all' * 10)

main(sys.argv[1])
