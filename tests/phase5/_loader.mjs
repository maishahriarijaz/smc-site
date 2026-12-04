// Shared loader helpers for modular frontend tests (inline + local assets/css & assets/js + ES modules)
import fs from 'node:fs';
import path from 'node:path';

function stripQuery(p) {
  return p.split('?')[0].split('#')[0];
}

function resolveLocalModule(fromFile, spec) {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return null;
  const rel = stripQuery(spec);
  const full = path.resolve(path.dirname(fromFile), rel);
  if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  if (fs.existsSync(full + '.js')) return full + '.js';
  return null;
}

function collectModuleGraph(entryFile, visited = new Set(), order = []) {
  const full = path.resolve(entryFile);
  if (visited.has(full)) return order;
  visited.add(full);
  const code = fs.readFileSync(full, 'utf8');
  const impRe = /^[ \t]*(?:import|export)\s+(?:[^;"'\r\n]*?\s+from\s+)?["'](\.[^"']+)["']/gm;
  let m;
  while ((m = impRe.exec(code))) {
    const dep = resolveLocalModule(full, m[1]);
    if (dep) collectModuleGraph(dep, visited, order);
  }
  const multiLineImpRe = /^[ \t]*(?:import|export)\s+\{[^}]*\}\s+from\s+["'](\.[^"']+)["']/gm;
  while ((m = multiLineImpRe.exec(code))) {
    const dep = resolveLocalModule(full, m[1]);
    if (dep) collectModuleGraph(dep, visited, order);
  }
  order.push({ file: full, code });
  return order;
}

// Lightweight ES module -> classic IIFE bundle transform for JSDOM 24 (which ignores <script type="module">).
// Only handles static relative ES imports/exports used in smc-site's browser modules.
function compileEsModuleToJsdom(entryFile) {
  const mods = collectModuleGraph(entryFile);
  const idMap = new Map(mods.map((m, i) => [m.file, i]));

  const transformModule = ({ file, code }) => {
    const exportedNames = new Set();
    let out = code;

    // 1) Side-effect import: import './foo.js';
    out = out.replace(/^([ \t]*)import\s+["'](\.[^"']+)["']\s*;?/gm, (full, ind, spec) => {
      const dep = resolveLocalModule(file, spec);
      return dep != null ? `${ind}__req(${idMap.get(dep)});` : full;
    });

    // 2) Namespace import: import * as ns from './foo.js';
    out = out.replace(/^([ \t]*)import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+["'](\.[^"']+)["']\s*;?/gm, (full, ind, ns, spec) => {
      const dep = resolveLocalModule(file, spec);
      return dep != null ? `${ind}const ${ns} = __req(${idMap.get(dep)});` : full;
    });

    // 3) Default + named import: import def, { a, b as c } from './foo.js';
    out = out.replace(/^([ \t]*)import\s+([A-Za-z_$][\w$]*)\s*,\s*\{([^}]+)\}\s+from\s+["'](\.[^"']+)["']\s*;?/gm, (full, ind, def, names, spec) => {
      const dep = resolveLocalModule(file, spec);
      if (dep == null) return full;
      const mapped = names.replace(/\b([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)\b/g, '$1: $2');
      return `${ind}const { default: ${def}, ${mapped} } = __req(${idMap.get(dep)});`;
    });

    // 4) Named import: import { a, b as c } from './foo.js';
    out = out.replace(/^([ \t]*)import\s+\{([^}]+)\}\s+from\s+["'](\.[^"']+)["']\s*;?/gm, (full, ind, names, spec) => {
      const dep = resolveLocalModule(file, spec);
      if (dep == null) return full;
      const mapped = names.replace(/\b([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)\b/g, '$1: $2');
      return `${ind}const { ${mapped} } = __req(${idMap.get(dep)});`;
    });

    // 5) Default import: import def from './foo.js';
    out = out.replace(/^([ \t]*)import\s+([A-Za-z_$][\w$]*)\s+from\s+["'](\.[^"']+)["']\s*;?/gm, (full, ind, def, spec) => {
      const dep = resolveLocalModule(file, spec);
      return dep != null ? `${ind}const ${def} = __req(${idMap.get(dep)}).default;` : full;
    });

    // 6) Re-export named: export { a, b as c } from './foo.js';
    out = out.replace(/^([ \t]*)export\s+\{([^}]+)\}\s+from\s+["'](\.[^"']+)["']\s*;?/gm, (full, ind, names, spec) => {
      const dep = resolveLocalModule(file, spec);
      if (dep == null) return full;
      const parts = names.split(',').map((s) => s.trim()).filter(Boolean).map((item) => {
        const asM = item.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
        const src = asM ? asM[1] : item;
        const dst = asM ? asM[2] : item;
        return `__exp.${dst} = __m.${src};`;
      });
      return `${ind}{ const __m = __req(${idMap.get(dep)}); ${parts.join(' ')} }`;
    });

    // 7) export default
    out = out.replace(/^([ \t]*)export\s+default\s+/gm, '$1__exp.default = ');

    // 8) export async function / export function / export class
    out = out.replace(/^([ \t]*)export\s+((?:async\s+)?function|class)\s+([A-Za-z_$][\w$]*)/gm, (_, ind, kw, name) => {
      exportedNames.add(name);
      return `${ind}${kw} ${name}`;
    });

    // 9) export const / let / var (single or destructured)
    out = out.replace(/^([ \t]*)export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (_, ind, kw, name) => {
      exportedNames.add(name);
      return `${ind}${kw} ${name}`;
    });

    // 10) export { a, b as c };
    out = out.replace(/^([ \t]*)export\s+\{([^}]+)\}\s*;?/gm, (_, ind, names) => {
      const assigns = names.split(',').map((s) => s.trim()).filter(Boolean).map((item) => {
        const asM = item.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
        const src = asM ? asM[1] : item;
        const dst = asM ? asM[2] : item;
        return `Object.defineProperty(__exp, ${JSON.stringify(dst)}, { enumerable: true, get() { return ${src}; } });`;
      });
      return `${ind}${assigns.join(' ')}`;
    });

    const tail = [...exportedNames].map(
      (n) => `Object.defineProperty(__exp, ${JSON.stringify(n)}, { enumerable: true, get() { return ${n}; } });`
    ).join('\n');

    return `/* module: ${path.basename(file)} */\nfunction(__exp, __req) {\n${out}\n${tail}\n}`;
  };

  const factories = mods.map((m) => transformModule(m)).join(',\n');
  const entryId = idMap.get(path.resolve(entryFile));
  return `(function(){\n"use strict";\nconst __mods = [\n${factories}\n];\nconst __cache = {};\nfunction __req(id) {\n  if (__cache[id]) return __cache[id];\n  const exp = {};\n  __cache[id] = exp;\n  __mods[id](exp, __req);\n  return exp;\n}\n__req(${entryId});\n})();`;
}

export function bundleHtml(htmlPath) {
  const dir = path.dirname(htmlPath);
  let html = fs.readFileSync(htmlPath, 'utf8');
  html = html.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["'][^>]*><\/script>/gi, (m, attrs, src) => {
    const rel = stripQuery(src);
    if (/^(https?:)?\/\//i.test(rel)) return m;
    const p = path.join(dir, rel);
    if (!fs.existsSync(p)) return m;
    const isMod = /\btype=["']module["']/i.test(attrs);
    const js = (isMod ? compileEsModuleToJsdom(p) : fs.readFileSync(p, 'utf8')).replace(/<\/script/gi, '<\\/script');
    const cleanAttrs = attrs.replace(/\btype=["']module["']/gi, '');
    return `<script${cleanAttrs}>${js}</script>`;
  });
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi, (m, href) => {
    const rel = stripQuery(href);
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
  const seenFiles = new Set();
  const scRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = scRe.exec(html))) {
    const attrs = m[1];
    if (/type=["'](?:application\/ld\+json|text\/html|text\/plain)["']/i.test(attrs)) continue;
    const srcM = attrs.match(/\bsrc=["']([^"']+)["']/i);
    if (srcM) {
      const rel = stripQuery(srcM[1]);
      if (/^(https?:)?\/\//i.test(rel)) continue;
      const p = path.join(dir, rel);
      if (fs.existsSync(p)) {
        const isModule = /\btype=["']module["']/i.test(attrs);
        if (isModule) {
          for (const mod of collectModuleGraph(p)) {
            if (!seenFiles.has(mod.file)) {
              seenFiles.add(mod.file);
              scripts.push({ name: path.relative(dir, mod.file).replace(/\\/g, '/'), code: mod.code, isModule: true });
            }
          }
        } else {
          scripts.push({ name: rel, code: fs.readFileSync(p, 'utf8'), isModule: false });
        }
      }
    } else if (!/type=["'](?!module|text\/javascript)/i.test(attrs) && m[2].trim()) {
      scripts.push({ name: 'inline', code: m[2], isModule: /\btype=["']module["']/i.test(attrs) });
    }
  }
  const lkRe = /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi;
  while ((m = lkRe.exec(html))) {
    const rel = stripQuery(m[1]);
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
