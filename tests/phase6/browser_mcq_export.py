"""MCQ admin results: xlsx and csv export downloads, read back and checked
Real Chromium against the local smc-site/ folder with Supabase fully mocked (no network, never production).
Needs: pip install playwright, and CHROME_BIN=/path/to/chromium (prints SKIP and exits 0 without it).
"""
import os, sys, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHROME = os.environ.get('CHROME_BIN', '')
if not CHROME or not os.path.exists(CHROME):
    print('SKIP browser_mcq_export: set CHROME_BIN to a Chromium binary'); sys.exit(0)
try:
    import playwright  # noqa
except Exception as e:
    print('SKIP browser_mcq_export: Playwright is not installed ' + str(e)); sys.exit(0)
import http.server, threading, re, json, time
from functools import partial
from playwright.sync_api import sync_playwright
DEP=os.path.join(ROOT,'smc-site')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Q,directory=DEP)); threading.Thread(target=httpd.serve_forever,daemon=True).start()
base=f'http://smc.test:{httpd.server_address[1]}'
CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
RES=[{'name':'Rahim <b>','roll':'101','class_name':'SSC','email':'r@x.com','score':8.5,'correct':9,'wrong':1,'skipped':0,'total':10,'seconds':421,'warns':1,'auto_closed':False,'submitted_at':'2026-12-01T10:00:00Z'},
     {'name':'\u0995\u09b0\u09bf\u09ae, "Q"','roll':'102','class_name':'SSC','email':'k@x.com','score':-1,'correct':2,'wrong':4,'skipped':4,'total':10,'seconds':600,'warns':3,'auto_closed':True,'submitted_at':'2026-12-01T10:05:00Z'}]
STAT=[{'pos':1,'q':'What is 2+2?','right_n':2,'wrong_n':0,'skipped_n':0,'pct_right':100},{'pos':2,'q':'Bengali \u09aa\u09cd\u09b0\u09b6\u09cd\u09a8','right_n':1,'wrong_n':1,'skipped_n':0,'pct_right':50}]
EX={'exams':[{'id':'e1','title':'Exam: A/B?','class_name':'SSC','subject':'Math','exam_type':'scheduled','published':True,'duration_min':30,'max_attempts':1,'neg_mark':0.25,'questions':2,'attempts':2}],'courses':[],'server_now':'2026-12-05T00:00:00Z'}
def sb(route):
    r=route.request
    if r.method=='OPTIONS': return route.fulfill(status=204,headers=CORS)
    p=r.url.split('supabase.co')[-1].split('?')[0]; J=lambda b:route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps(b))
    if 'admin_whoami' in p: return J({'ok':True,'uid':'a1','name':'Admin','email':'a@t.l'})
    if 'admin_exam_list' in p: return J(EX)
    if 'admin_exam_results' in p: return J(RES)
    if 'admin_exam_question_stats' in p: return J(STAT)
    if '/rpc/' in p: return J({})
    return J([])
DLDIR=tempfile.mkdtemp(prefix='smc_dl_'); FAILED=0
with sync_playwright() as p:
    B=p.chromium.launch(executable_path=CHROME,headless=True,args=['--no-sandbox','--host-resolver-rules=MAP smc.test 127.0.0.1'])
    ctx=B.new_context(viewport={'width':390,'height':844},accept_downloads=True); ctx.add_init_script("sessionStorage.setItem('smc_admin_sess',JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000,uid:'a1'}));")
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)[:160])); pg.on('console',lambda m:errs.append('console '+m.text[:140]) if m.type=='error' and 'ERR_FAILED' not in m.text else None)
    pg.route(re.compile(r'^https://fonts\.(googleapis|gstatic)\.com/.*'),lambda r:r.abort()); pg.route(re.compile(r'^https://[^/]*supabase\.co/.*'),sb)
    pg.goto(base+'/admin/mcq/index.html',wait_until='load'); pg.wait_for_timeout(1500)
    print('nav:',[ (e['a'],e['t']) for e in pg.evaluate("()=>[...document.querySelectorAll('#nav [data-a],#nav [data-v]')].map(e=>({a:e.dataset.a||e.dataset.v,t:(e.textContent||'').trim().slice(0,12)}))")])
    # find results nav
    clicked=False
    for sel in pg.evaluate("()=>[...document.querySelectorAll('#nav button,#nav a')].map((e,i)=>i)"):
        pg.evaluate(f"()=>document.querySelectorAll('#nav button,#nav a')[{sel}].click()"); pg.wait_for_timeout(500)
        if pg.locator('[data-a="r_xlsx"]').count(): clicked=True; break
    print('results view reached:',clicked); FAILED+=0 if clicked else 1
    if clicked:
        for kind,ext in (('r_xlsx','xlsx'),('r_csv','csv')):
            with pg.expect_download(timeout=8000) as d: pg.locator(f'[data-a="{kind}"]').first.click()
            f=d.value; path=os.path.join(DLDIR,f.suggested_filename); f.save_as(path); print(kind,'->',f.suggested_filename,os.path.getsize(path),'bytes')
            if ext=='xlsx':
                import openpyxl; wb=openpyxl.load_workbook(path); print('  sheets:',wb.sheetnames); FAILED+=0 if wb.sheetnames==['Results','Question stats'] and wb['Results']['F2'].value==8.5 and wb['Results']['F3'].value==-1 else 1
                for ws in wb: print('  ',ws.title,[[c.value for c in r] for r in ws.iter_rows(max_row=3)])
            else: print('  ',repr(open(path,encoding='utf-8-sig').read()[:260]))
    print('errors:',sorted(set(errs))); FAILED+=len(errs)

if FAILED: sys.exit(1)
