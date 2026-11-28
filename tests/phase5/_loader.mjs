// Shared loader helpers for modular frontend tests (inline + local assets/css & assets/js files)
import fs from 'node:fs';
import path from 'node:path';

export function bundleHtml(htmlPath) {
  const dir = path.dirname(htmlPath);
  let html = fs.readFileSync(htmlPath, 'utf8');
  html = html.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["'][^>]*><\/script>/gi, (m, attrs, src) => {
    const rel = src.split('?')[0].split('#')[0];
    if (/^(https?:)?\/\//i.test(rel)) return m;
    const p = path.join(dir, rel);
    if (!fs.existsSync(p)) return m;
    const js = fs.readFileSync(p, 'utf8').replace(/<\/script/gi, '<\\/script');
    return `<script${attrs}>${js}</script>`;
  });
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi, (m, href) => {
    const rel = href.split('?')[0].split('#')[0];
    if (/^(https?:)?\/\//i.test(rel)) return m;
    const p = path.join(dir, rel);
    if (!fs.existsSync(p)) return m;
    const css = fs.readFileSync(p, 'utf8').replace(/<\/style/gi, '<\\/style');
    return `<style>${css}</style>`;
  });
  return html;
}

export function readPageAssets(htmlPath) {
  const dir = path.dirname(htmlPath);
  const html = fs.readFileSync(htmlPath, 'utf8');
  const scripts = [];
  const styles = [];
  const scRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = scRe.exec(html))) {
    const attrs = m[1];
    if (/type=["'](?:application\/ld\+json|text\/html|text\/plain)["']/i.test(attrs)) continue;
    const srcM = attrs.match(/\bsrc=["']([^"']+)["']/i);
    if (srcM) {
      const rel = srcM[1].split('?')[0].split('#')[0];
      if (/^(https?:)?\/\//i.test(rel)) continue;
      const p = path.join(dir, rel);
      if (fs.existsSync(p)) scripts.push({ name: rel, code: fs.readFileSync(p, 'utf8'), isModule: /type=["']module["']/i.test(attrs) });
    } else if (!/type=["'](?!module|text\/javascript)/i.test(attrs) && m[2].trim()) {
      scripts.push({ name: 'inline', code: m[2], isModule: /type=["']module["']/i.test(attrs) });
    }
  }
  const lkRe = /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi;
  while ((m = lkRe.exec(html))) {
    const rel = m[1].split('?')[0].split('#')[0];
    if (/^(https?:)?\/\//i.test(rel)) continue;
    const p = path.join(dir, rel);
    if (fs.existsSync(p)) styles.push({ name: rel, code: fs.readFileSync(p, 'utf8') });
  }
  return {
    html,
    scripts,
    styles,
    combined: [html, ...scripts.map((s) => s.code), ...styles.map((s) => s.code)].join('\n')
  };
}
