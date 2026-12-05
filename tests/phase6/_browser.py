"""Shared Playwright launcher and local HTTPS site router for tests/phase6/.

Supports BROWSER=chromium (default, requires CHROME_BIN or bundled Chromium),
BROWSER=firefox, and BROWSER=webkit (Safari engine) so the same suites can run
across all three engines without touching production Supabase.
"""
import mimetypes
import os
import re
import sys

CORS_HEADERS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
}

OVERFLOW_JS = '''() => {
  const W = document.documentElement.clientWidth, off = [];
  document.querySelectorAll('body *').forEach(e => {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.right > W + 2 && cs.position !== 'fixed') {
      let p = e.parentElement, c = false;
      while (p && p !== document.body) {
        const pcs = getComputedStyle(p);
        if (pcs.overflowX !== 'visible' || pcs.position === 'fixed') { c = true; break; }
        p = p.parentElement;
      }
      if (!c && off.length < 4) off.push((e.tagName + '.' + String(e.className).slice(0, 28) + '#' + e.id) + ' r=' + Math.round(r.right));
    }
  });
  return { sw: document.documentElement.scrollWidth, W, off };
}'''

_EXTRA_MIME = {
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
}


def require_browser(tag):
    """Return (engine_name, chrome_bin) or print SKIP and exit 0."""
    engine = os.environ.get('BROWSER', 'chromium').strip().lower()
    if engine not in ('chromium', 'firefox', 'webkit'):
        print(f'FAIL {tag}: unsupported BROWSER={engine} (use chromium, firefox, or webkit)')
        sys.exit(1)
    chrome = os.environ.get('CHROME_BIN', '')
    if engine == 'chromium' and (not chrome or not os.path.exists(chrome)):
        print(f'SKIP {tag}: set CHROME_BIN to a Chromium binary (or BROWSER=firefox|webkit)')
        sys.exit(0)
    try:
        import playwright  # noqa: F401
    except Exception as e:
        print(f'SKIP {tag}: Playwright is not installed ({e})')
        sys.exit(0)
    return engine, chrome


def launch_browser(p, engine, chrome_bin):
    """Launch the requested Playwright browser engine in headless mode."""
    if engine == 'chromium':
        return p.chromium.launch(
            executable_path=chrome_bin,
            headless=True,
            args=['--no-sandbox'],
        )
    if engine == 'firefox':
        return p.firefox.launch(headless=True)
    return p.webkit.launch(headless=True)


def route_local_site(ctx, dep_dir, host='smc.test'):
    """Serve local smc-site/ files over https://<host>/ with exact MIME types."""
    dep_abs = os.path.abspath(dep_dir)
    pattern = re.compile(r'^https://' + re.escape(host) + r'(/.*)?$')

    def _serve(route):
        url = route.request.url
        path_part = url.split(host, 1)[-1].split('?', 1)[0].split('#', 1)[0]
        rel = path_part.lstrip('/')
        if not rel or rel.endswith('/'):
            rel = rel + 'index.html'
        full = os.path.abspath(os.path.join(dep_abs, rel))
        if not full.startswith(dep_abs) or not os.path.isfile(full):
            return route.fulfill(status=404, content_type='text/plain', body='Not found: ' + rel)
        ext = os.path.splitext(full)[1].lower()
        ctype = _EXTRA_MIME.get(ext) or mimetypes.guess_type(full)[0] or 'application/octet-stream'
        with open(full, 'rb') as fh:
            data = fh.read()
        return route.fulfill(status=200, content_type=ctype, body=data)

    ctx.route(pattern, _serve)
    ctx.route(re.compile(r'^https://fonts\.(googleapis|gstatic)\.com/.*'), lambda r: r.abort())
