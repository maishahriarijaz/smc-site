"""Admin panel: unlock with a mocked admin session and open every module at 360-1280px
Real Chromium against the local smc-site/ folder with Supabase fully mocked (no network, never production).
Needs: pip install playwright, and CHROME_BIN=/path/to/chromium (prints SKIP and exits 0 without it).
"""
import os, sys, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHROME = os.environ.get('CHROME_BIN', '')
if not CHROME or not os.path.exists(CHROME):
    print('SKIP browser_admin: set CHROME_BIN to a Chromium binary'); sys.exit(0)
try:
    import playwright  # noqa
except Exception as e:
    print('SKIP browser_admin: Playwright is not installed ' + str(e)); sys.exit(0)
import http.server, threading, re, json, time
from functools import partial
from playwright.sync_api import sync_playwright
DEP=os.path.join(ROOT,'smc-site'); SHOT=tempfile.mkdtemp(prefix='smc_shots_')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Q,directory=DEP)); threading.Thread(target=httpd.serve_forever,daemon=True).start()
base=f'http://smc.test:{httpd.server_address[1]}'
CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
OV='''()=>{const W=document.documentElement.clientWidth,off=[];document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);if(r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&r.right>W+2&&cs.position!=='fixed'){let p=e.parentElement,c=false;while(p&&p!==document.body){if(getComputedStyle(p).overflowX!=='visible'||getComputedStyle(p).position==='fixed'){c=true;break}p=p.parentElement}if(!c&&off.length<3)off.push((e.tagName+'.'+String(e.className).slice(0,28)+'#'+e.id)+' r='+Math.round(r.right))}});return {sw:document.documentElement.scrollWidth,W,off}}'''
def sb(route):
    r=route.request
    if r.method=='OPTIONS': return route.fulfill(status=204,headers=CORS)
    p=r.url.split('supabase.co')[-1].split('?')[0]
    J=lambda b:route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps(b))
    if 'admin_whoami' in p: return J({'ok':True,'uid':'a1','name':'Admin','email':'a@t.l'})
    if '/rpc/' in p: return J({})
    return J([])
FAILED=0
with sync_playwright() as p:
    B=p.chromium.launch(executable_path=CHROME,headless=True,args=['--no-sandbox','--host-resolver-rules=MAP smc.test 127.0.0.1'])
    for w in (360,390,412,768,1280):
        ctx=B.new_context(viewport={'width':w,'height':800}); ctx.add_init_script("sessionStorage.setItem('smc_admin_sess',JSON.stringify({t:'tok',r:'ref',exp:Date.now()+3600000,uid:'a1'}));")
        pg=ctx.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)[:160]))
        pg.on('console',lambda m:errs.append('console '+m.text[:140]) if m.type=='error' and 'ERR_FAILED' not in m.text else None)
        pg.route(re.compile(r'^https://fonts\.(googleapis|gstatic)\.com/.*'),lambda r:r.abort())
        pg.route(re.compile(r'^https://[^/]*supabase\.co/.*'),sb)
        pg.goto(base+'/admin/index.html',wait_until='load'); pg.wait_for_timeout(1500)
        locked=pg.evaluate("()=>{const l=document.getElementById('lock-ov');return !!l&&getComputedStyle(l).display!=='none'&&l.offsetHeight>0}")
        navs=pg.evaluate("()=>[...document.querySelectorAll('#sb-nav a, #sb-nav button')].map((e,i)=>({i,t:(e.textContent||'').trim().slice(0,20),href:e.getAttribute('href')||''}))")
        issues=[]
        for n in navs:
            if n['href'] and 'mcq' in n['href']: continue
            pg.evaluate(f"()=>document.querySelectorAll('#sb-nav a, #sb-nav button')[{n['i']}].click()"); pg.wait_for_timeout(450)
            m=pg.evaluate(OV)
            if m['sw']>m['W']+1 or m['off']: issues.append((n['t'].encode('ascii','replace').decode(),m))
            if w==390: pg.screenshot(path=f'{SHOT}/admin390_{n["i"]}.png')
        FAILED+=len(issues)+len(errs)+(0 if len(navs)>=7 else 1)+(1 if locked else 0)
        print(f'--- admin {w}px: locked={locked} modules={len(navs)} overflow_issues={len(issues)}')
        for i in issues: print('   OVERFLOW',i)
        for e in sorted(set(errs)): print('   ERR',e.encode('ascii','replace').decode())
        ctx.close()

if FAILED: sys.exit(1)
