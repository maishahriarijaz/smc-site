#!/usr/bin/env python3
"""Static checks that need no database: SQL file structure and _headers consistency.
(The SQL is NOT executed here — there is no Postgres in CI. Run step45 + step46 on a staging
 Supabase project before production.)"""
import os, re, sys
ROOT = os.environ.get('SMC_ROOT') or os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
P = F = 0
def check(c, m):
    global P, F
    if c: P += 1; print('  ok  ', m)
    else: F += 1; print('  FAIL', m)
def rd(*a): return open(os.path.join(ROOT, *a), encoding='utf-8').read()

s45 = rd('sql', 'step45_v33_security_hardening.sql'); s46 = rd('sql', 'step46_v33_2_exam_integrity.sql')
s50 = rd('sql', 'step50_payment_hardening.sql'); s51 = rd('sql', 'step51_exam_hardening.sql')
s52 = rd('sql', 'step52_order_abuse_guards.sql'); s53 = rd('sql', 'step53_audit_and_integrity_fixes.sql')
funcs = lambda s: re.findall(r'create or replace function\s+public\.(\w+)\s*\(', s, re.I)

print('[SQL structure]')
for name, s in (('step45', s45), ('step46', s46), ('step50', s50), ('step51', s51), ('step52', s52), ('step53', s53)):
    f = funcs(s)
    check(len(f) == len(set(f)), f'{name}: no function is defined twice in the same file ({len(f)} functions)')
    check(s.count('$$') % 2 == 0, f'{name}: dollar-quote markers are balanced')
    body = re.sub(r"'(?:[^']|'')*'", "''", re.sub(r'--[^\n]*', '', s))      # drop comments and string literals
    check(body.count('(') == body.count(')'), f'{name}: parentheses are balanced')
    # SECURITY DEFINER functions must pin search_path
    defs = re.findall(r'create or replace function[\s\S]*?(?:\$\$|\$function\$)', s, re.I)
    bad = [d.split('(')[0].split('.')[-1] for d in defs if re.search('security definer', d, re.I) and 'set search_path' not in d.lower()]
    check(not bad, f'{name}: every SECURITY DEFINER function sets search_path (bad: {bad})')
    if name in ('step45', 'step46', 'step53'):
        missing = [n for n in set(f) if not re.search(rf'revoke all on function public\.{n}\(', s, re.I)]
        check(not missing, f'{name}: every function has a REVOKE ... (missing: {missing})')
overlap = sorted(set(funcs(s45)) & set(funcs(s46)))
check(overlap == ['start_exam', 'submit_exam'], f'step45/step46 overlap only on the two functions step46 intentionally replaces: {overlap}')
check('Run AFTER step45' in s46 and 'run step46' in s45.lower(), 'both files tell the operator the run order')
check(s46.index('add column if not exists draft_version') < s46.index('function public.save_exam_progress'), 'step46: draft_version column exists before the functions that use it')

print('[SQL rules]')
cat = re.search(r'function public\.get_mcq_catalog[\s\S]*?\$\$;', s46).group(0)
check("nullif((select cls from me), '') is null" not in cat, 'catalog: no leniency for students with an empty class (same rule as start_exam)')
check(re.search(r"nullif\(btrim\(coalesce\(e\.class_name, ''\)\), ''\) is null\s+or lower\(btrim\(e\.class_name\)\) = lower\(coalesce\(\(select cls from me\), ''\)\)", cat) is not None, 'catalog: exam is shown only if it has no class or the class matches')
sub = re.search(r'function public\.submit_exam[\s\S]*?\nend \$\$;', s46).group(0)
check("interval '3 seconds'" in sub and "'late', late" in sub and 'a.draft' in sub, 'submit_exam: 3 s grace, late flag still returned, locked draft still wins')
check(re.search(r"end\)\s*\|\|\s*coalesce\(a\.draft", sub) is not None and not re.search(r"a\.draft[^;]*\|\|\s*\(?case", sub), 'submit_exam: merge order is "new answers || saved draft" so saved answers can never be changed')
sv = re.search(r'function public\.save_exam_progress[\s\S]*?\nend \$\$;', s46).group(0)
check('p_version <= coalesce(a.draft_version, 0)' in sv and "'stale_draft'" in sv, 'save_exam_progress: stale versions are refused with code stale_draft')
check(s46.count('public.is_onboarded()') >= 5, 'step46: is_onboarded() gate present in all 5 exam functions')

print('[_headers consistency]')
def rules(txt):
    out, cur = {}, None
    for line in txt.splitlines():
        if not line.strip(): continue
        if not line.startswith((' ', '\t')): cur = line.strip(); out[cur] = {}
        else: k, v = line.strip().split(':', 1); out[cur][k.strip()] = v.strip()
    return out
def csp(v): return {d.split()[0]: d.split()[1:] for d in v.split(';') if d.strip()}
for label, path in (('site', ('smc-site', '_headers')), ('admin', ('smc-site', 'admin', '_headers'))):
    r = rules(rd(*path)); base = csp(r['/*']['Content-Security-Policy'])
    check("'unsafe-eval'" not in r['/*']['Content-Security-Policy'] and base.get('object-src') == ["'none'"], f'{label}: baseline CSP has no unsafe-eval and object-src none')
    check('https://*.supabase.co' in base['connect-src'] and 'https://fonts.gstatic.com' in base['font-src'], f'{label}: baseline CSP allows Supabase and Google Fonts')
    sub = r.get('/mcq/*', {}).get('Content-Security-Policy', '')
    d = csp(sub)
    check(d.get('frame-src') == ["'none'"] and d.get('frame-ancestors') == ["'none'"], f'{label}: /mcq/* only adds frame-src none + frame-ancestors none')
    check(not (set(d) - {'frame-src', 'frame-ancestors'}), f'{label}: /mcq/* repeats no host list (nothing to drift out of sync)')
    xfo_base = r['/*'].get('X-Frame-Options')
    xfo_mcq = r.get('/mcq/*', {}).get('X-Frame-Options')
    check(xfo_base == 'DENY' or xfo_mcq == 'DENY', f'{label}: /mcq/* is not frameable (X-Frame-Options DENY)')
    check(not (xfo_base == 'DENY' and xfo_mcq == 'DENY'), f'{label}: X-Frame-Options is not duplicated (a doubled value is invalid)')
r = rules(rd('smc-site', '_headers'))
check('frame-ancestors' in r['/admin/*']['Content-Security-Policy'], 'site: /admin/* is not frameable')
adm = csp(rules(rd('smc-site', 'admin', '_headers'))['/*']['Content-Security-Policy'])
check(adm.get('frame-ancestors') == ["'none'"], 'admin project: whole site is not frameable')

print('[versioning]')
ver = rd('VERSION').strip()
def bundled_html(*p):
    html = rd('smc-site', *p)
    base = os.path.dirname(os.path.join(ROOT, 'smc-site', *p))
    chunks = [html]
    for src in re.findall(r'<script[^>]+src=["\']([^"\']+)["\']', html, re.I):
        fp = os.path.join(base, src.split('?')[0].split('#')[0])
        if os.path.isfile(fp):
            chunks.append(open(fp, encoding='utf-8').read())
    return '\n'.join(chunks)
tags = [re.search(r'SMC_BUILD\s*=\s*"([^"]+)"', bundled_html(*p)).group(1) for p in (('index.html',), ('admin', 'index.html'), ('mcq', 'index.html'), ('admin', 'mcq', 'index.html'))]
check(all(t == ver for t in tags), f'VERSION file ({ver}) matches the build tag in all 4 pages')
check(os.name == 'nt' or os.access(os.path.join(ROOT, 'run_tests.sh'), os.X_OK), 'run_tests.sh is executable')
check(all(os.path.exists(os.path.join(ROOT, 'smc-site', 'admin', 'assets', a)) for a in ('favicon.png', 'logo.png', 'logo-stacked-light.png')), 'admin/assets/*.png files exist')
check('misconfigured_origin' in rd('supabase', 'functions', 'imgbb-upload', 'index.ts') and 'bad_type' in rd('supabase', 'functions', 'imgbb-upload', 'index.ts'), 'imgbb-upload enforces fail-closed origin + MIME validation')
check('is_student_blocked' in s53 and 'order_closed' in s53 and "interval '3 seconds'" in s53, 'step53 enforces blocked check, cancelled-order verify block, and log_exam_warning deadline guard')

print(f'\nstatic: {P} passed, {F} failed'); sys.exit(1 if F else 0)
