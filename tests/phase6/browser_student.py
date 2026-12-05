"""Student dashboard + exam flow (start, lock, autosave, submit, result, review) at 360/390/412/768px
Real Chromium against the local smc-site/ folder with Supabase fully mocked (no network, never production).
Needs: pip install playwright, and CHROME_BIN=/path/to/chromium (prints SKIP and exits 0 without it).
"""
import os, sys, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHROME = os.environ.get('CHROME_BIN', '')
if not CHROME or not os.path.exists(CHROME):
    print('SKIP browser_student: set CHROME_BIN to a Chromium binary'); sys.exit(0)
try:
    import playwright  # noqa
except Exception as e:
    print('SKIP browser_student: Playwright is not installed ' + str(e)); sys.exit(0)
import http.server, threading, re, json, time
from functools import partial
from playwright.sync_api import sync_playwright
DEP=os.path.join(ROOT,'smc-site'); SHOT=tempfile.mkdtemp(prefix='smc_shots_')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Q,directory=DEP)); threading.Thread(target=httpd.serve_forever,daemon=True).start()
base=f'http://smc.test:{httpd.server_address[1]}'
CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
QS=[{'id':f'q{i}','q':f'Question {i} <b>x</b> '+'long text '*8,'options':[f'{t}{i} option text here' for t in 'abcd']} for i in range(5)]
def mkstate(): return dict(draft={},ver=0,warns=0,submitted=False,attempted=False,calls=[])
def run(w,h=800):
    st=mkstate(); errs=[]; res=[]
    def ok(c,m): res.append((bool(c),m))
    def now(): return time.time()
    def catalog():
        n=now()
        iso=lambda t: time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime(t))
        last={'attempt':'att-1','score':3,'correct':3,'wrong':1,'skipped':1,'total':5,'submitted_at':iso(n)}
        return [{'id':'e1','title':'Exam A','audience':'public','course_id':None,'course_title':None,'subject':None,'topic':None,'exam_type':'scheduled','duration_min':10,'max_attempts':1,'neg_mark':0.25,'starts_at':iso(n-300),'ends_at':iso(n+3300),'pre_minutes':2,'state':'open','seconds_to_start':None,'seconds_to_end':3300,'questions':5,'my_attempts':1 if st['submitted'] else 0,'in_progress':'att-1' if st['attempted'] and not st['submitted'] else None,'my_last':last if st['submitted'] else None,'can_start':not st['submitted'],'server_now':iso(n)}]
    DASH={'profile':{'name':'Test Student','phone':'01712345678','division':'Dhaka','dist':'Dhaka','cls':'SSC 2027','school':'X School','created_at':'2026-01-01T00:00:00Z','streak':1},'courses':[],'routine':[],'banners':[],'announcements':[],'orders':[],'results':[],'exams':[]}
    def sb(route):
        r=route.request
        if r.method=='OPTIONS': return route.fulfill(status=204,headers=CORS)
        p=re.sub(r'^https://[^/]+','',r.url).split('?')[0]; body=json.loads(r.post_data) if r.post_data else {}
        st['calls'].append((p,body)); J=lambda b:route.fulfill(status=200,content_type='application/json',headers=CORS,body=json.dumps(b))
        if '/auth/v1/user' in p: return J({'id':'u1','email':'s@t.l','email_confirmed_at':'2026-01-01','app_metadata':{'provider':'google'}})
        if 'get_my_dashboard' in p: return J(DASH)
        if '/rest/v1/profiles' in p: return J([{'onboarded_at':'2026-01-02T00:00:00Z'}])
        if 'get_my_curriculum' in p: return J({})
        if 'get_mcq_catalog' in p: return J(catalog())
        if 'start_exam' in p:
            st['attempted']=True
            return J({'ok':True,'resumed':False,'attempt':'att-1','title':'Exam A','duration_min':10,'deadline':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime(now()+600)),'seconds_left':600,'late_join':False,'draft':st['draft'],'draft_version':st['ver'],'shuffle_opts':True,'neg_mark':0.25,'exam_type':'scheduled','questions':QS})
        if 'save_exam_progress' in p:
            if body.get('p_version',0)<=st['ver']: return J({'ok':False,'code':'stale_draft','draft_version':st['ver']})
            st['draft'].update(body['p_answers']); st['ver']=body['p_version']; return J({'ok':True,'draft_version':st['ver']})
        if 'submit_exam' in p: st['submitted']=True; return J({'ok':True,'score':3,'correct':3,'wrong':1,'skipped':1,'total':5,'late':False})
        if 'exam_review' in p: return J({'ok':True,'available':True,'title':'Exam A','score':3,'correct':3,'wrong':1,'skipped':1,'total':5,'items':[]})
        return J(None if r.method=='POST' else [])
    ctx=B.new_context(viewport={'width':w,'height':h}); ctx.add_init_script("localStorage.setItem('smc.sb',JSON.stringify({access_token:'tok',refresh_token:'r',expires_at:Math.floor(Date.now()/1e3)+3600,user:{id:'u1'}}));")
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)[:150]))
    pg.on('console',lambda m:errs.append('console: '+m.text[:150]) if m.type=='error' and 'ERR_FAILED' not in m.text else None)
    pg.route(re.compile(r'^https://fonts\.(googleapis|gstatic)\.com/.*'),lambda r:r.abort())
    pg.route(re.compile(r'^https://[^/]*supabase\.co/.*'),sb)
    OV='''()=>{const W=document.documentElement.clientWidth,off=[];document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);if(r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&r.right>W+2){let p=e.parentElement,c=false;while(p&&p!==document.body){if(getComputedStyle(p).overflowX!=='visible'){c=true;break}p=p.parentElement}if(!c&&off.length<4)off.push((e.tagName+'.'+String(e.className).slice(0,30)+'#'+e.id)+' r='+Math.round(r.right))}});return {sw:document.documentElement.scrollWidth,W,off}}'''
    pg.goto(base+'/index.html',wait_until='load')
    try: pg.wait_for_function('()=>!!(window.acct && window.acct.sb)',timeout=8000); ok(True,'signed in via mocked session')
    except Exception as e: ok(False,'signed-in session never established'); 
    for k in ['dash','co','cr','ex','od','pr']:
        pg.evaluate(f"window.pfOpen('{k}')"); pg.wait_for_timeout(500)
        m=pg.evaluate(OV); ok(m['sw']<=m['W']+1 and not m['off'],f'page {k}: no horizontal overflow {m if (m["sw"]>m["W"]+1 or m["off"]) else ""}')
        pg.screenshot(path=f'{SHOT}/w{w}_{k}.png')
    pg.evaluate("window.pfOpen('ex')"); pg.wait_for_selector('#ds-pg [data-xid="e1"]',timeout=5000)
    pg.click('#ds-pg [data-xid="e1"] [data-xa="start"]'); pg.wait_for_selector('#mx-ov .ex-q',timeout=5000)
    ok(pg.locator('#mx-ov .ex-q').count()==5,'exam opens with 5 questions')
    m=pg.evaluate(OV); ok(m['sw']<=m['W']+1 and not m['off'],f'exam screen: no overflow {m if m["off"] else ""}'); pg.screenshot(path=f'{SHOT}/w{w}_exam.png')
    pg.locator('#exq0 .ex-op[data-o="2"]').click(); pg.locator('#exq3 .ex-op[data-o="0"]').click(); pg.wait_for_timeout(1500)
    sv=[c for c in st['calls'] if 'save_exam_progress' in c[0]]
    ok(len(sv)>=1 and len(st['draft'])==2,'answers autosaved (2 locked)')
    ok(pg.locator('#exq0 .ex-op.dim').count()==3,'answer locks, others dimmed')
    pg.click('#mx-ov .ex-bar [data-xa="ex-submit"]'); pg.wait_for_selector('#ex-md [data-xa="ex-yes"]'); pg.screenshot(path=f'{SHOT}/w{w}_confirm.png'); pg.click('#ex-md [data-xa="ex-yes"]')
    pg.wait_for_selector('#mx-ov .ex-rs',timeout=5000); ok(True,'submit -> result screen')
    m=pg.evaluate(OV); ok(m['sw']<=m['W']+1 and not m['off'],f'result screen: no overflow {m if m["off"] else ""}'); pg.screenshot(path=f'{SHOT}/w{w}_result.png')
    pg.click('#mx-ov [data-xa="review"]'); pg.wait_for_timeout(400); ok(any('exam_review' in c[0] for c in st['calls']),'review RPC called')
    ctx.close()
    return w,res,sorted(set(errs))
FAILED=0
with sync_playwright() as p:
    B=p.chromium.launch(executable_path=CHROME,headless=True,args=['--no-sandbox','--host-resolver-rules=MAP smc.test 127.0.0.1'])
    for w in (360,390,412,768):
        w,res,errs=run(w); bad=[m for c,m in res if not c]
        FAILED+=len(bad)+len(errs)
        print(f'--- {w}px: {len(res)-len(bad)}/{len(res)} ok'); [print('   FAIL',m) for m in bad]; [print('   ERR',e.encode('ascii','replace').decode()) for e in errs]

if FAILED: sys.exit(1)
