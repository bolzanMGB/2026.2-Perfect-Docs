'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { render } = require('./render');

const IGNORE = new Set(['node_modules', 'dist', 'build']);
const coll = new Intl.Collator('pt', { numeric: true, sensitivity: 'base' });
const err = (status, msg) => Object.assign(new Error(msg), { status });
const pretty = (n) => {
  const s = n.replace(/\.md$/i, '').replace(/^\d+(?:\.\d+)*[-_.\s]+/, '').replace(/[-_]+/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const numOf = (n) => { const m = n.match(/^(\d+(?:\.\d+)*)(?=[-_.\s])/); return m ? m[1].split('.').map((x) => String(Number(x))).join('.') : ''; };
const isIndex = (n) => /^(index|readme)\.md$/i.test(n);

function splitFront(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { front: '', meta: {}, body: raw };
  const meta = {};
  m[1].split(/\r?\n/).forEach((l) => {
    const k = l.match(/^(\w[\w-]*):\s*(.*)$/);
    if (k) meta[k[1]] = k[2].replace(/^["']|["']$/g, '');
  });
  return { front: m[0], meta, body: raw.slice(m[0].length) };
}

class Docs {
  constructor(root) { this.root = path.resolve(root); }

  config() {
    try { return JSON.parse(fs.readFileSync(path.join(this.root, 'docs.config.json'), 'utf8')); } catch (_) { return {}; }
  }

  git() {
    try {
      const u = cp.execSync('git config --get remote.origin.url', { cwd: this.root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
      const m = u.match(/github\.com[:/](.+?)(?:\.git)?$/);
      return m ? { url: 'https://github.com/' + m[1], repo: m[1], name: m[1].split('/').pop() } : null;
    } catch (_) { return null; }
  }

  resolve(rel) {
    const p = path.resolve(this.root, '.' + path.sep + rel);
    if (p !== this.root && !p.startsWith(this.root + path.sep)) throw err(400, 'Caminho inválido');
    return p;
  }

  file(p) {
    if (!p) throw err(400, 'Caminho vazio');
    return this.resolve(String(p).replace(/\.md$/i, '') + '.md');
  }

  titleOf(raw, name) {
    const { meta, body } = splitFront(raw);
    if (meta.title) return meta.title;
    const m = body.match(/^#\s+(.+?)\s*#*\s*$/m);
    return m ? m[1].replace(/[*_`]/g, '') : pretty(name);
  }

  scan(abs, rel, withText) {
    const ents = fs.readdirSync(abs, { withFileTypes: true }).filter((e) => !e.name.startsWith('.') && !IGNORE.has(e.name));
    const items = [];
    for (const e of ents) {
      const key = rel ? rel + '/' + e.name : e.name;
      if (e.isFile() && /\.md$/i.test(e.name)) {
        const raw = fs.readFileSync(path.join(abs, e.name), 'utf8');
        const { meta, body } = splitFront(raw);
        const it = { type: 'page', name: e.name, num: numOf(e.name), path: key.replace(/\.md$/i, ''), title: this.titleOf(raw, e.name), idx: isIndex(e.name) ? 1 : 0, order: meta.order !== undefined ? Number(meta.order) : 1e9 };
        if (withText) it.text = body.replace(/<[^>]+>/g, ' ').replace(/[#*_`>|\[\]()!-]/g, ' ').replace(/\s+/g, ' ').slice(0, 30000);
        items.push(it);
      } else if (e.isDirectory()) {
        const children = this.scan(path.join(abs, e.name), key, withText);
        if (children.length) items.push({ type: 'dir', name: e.name, num: numOf(e.name), label: pretty(e.name), path: key, children, idx: 0, order: 1e9 });
      }
    }
    return items.sort((a, b) => (a.type !== b.type ? (a.type === 'page' ? -1 : 1) : b.idx - a.idx || a.order - b.order || coll.compare(a.name, b.name)));
  }

  tree() {
    const cfg = this.config();
    const g = this.git();
    const items = this.scan(this.root, '');
    let tabs = cfg.tabs;
    if (!tabs) {
      tabs = [];
      if (items.some((i) => i.type === 'page')) tabs.push({ label: 'Home', path: '' });
      items.filter((i) => i.type === 'dir').forEach((d) => tabs.push({ label: d.label, path: d.path }));
    }
    return { title: cfg.title || (g && g.name) || path.basename(this.root), github: cfg.github || (g && g.url) || null, tabs, items };
  }

  searchIndex() {
    const out = [];
    const walk = (its) => its.forEach((i) => (i.type === 'dir' ? walk(i.children) : out.push({ path: i.path, title: i.title, text: i.text })));
    walk(this.scan(this.root, '', true));
    return out;
  }

  page(p, base = '') {
    let raw;
    try { raw = fs.readFileSync(this.file(p), 'utf8'); } catch (e) { if (e.status) throw e; throw err(404, 'Página não encontrada: ' + p); }
    const s = splitFront(raw);
    const dir = path.posix.dirname(p);
    const r = render(s.body, dir === '.' ? '' : dir, base);
    return { path: p, title: this.titleOf(raw, path.basename(p)), raw: s.body, html: r.html, toc: r.toc };
  }

  write(p, content) {
    const f = this.file(p);
    if (!fs.existsSync(f)) throw err(404, 'Página não encontrada');
    const s = splitFront(fs.readFileSync(f, 'utf8'));
    fs.writeFileSync(f + '.tmp', s.front + String(content).replace(/\s+$/, '') + '\n');
    fs.renameSync(f + '.tmp', f);
  }

  // Cria página ou pasta com numeração automática: pastas 01, 02...; páginas 01.01-, 01.02-...
  add(dir, title, kind) {
    title = String(title || '').trim();
    if (!title) throw err(400, 'Informe um título');
    dir = String(dir || '').replace(/\\/g, '/').split('/').filter((s) => s && s !== '.' && s !== '..' && !s.startsWith('.')).join('/');
    const abs = this.resolve(dir);
    fs.mkdirSync(abs, { recursive: true });
    const prefix = (path.posix.basename(dir).match(/^(\d+(?:\.\d+)*)(?=[-_.\s])/) || [])[1] || '';
    const re = prefix ? new RegExp('^' + prefix.replace(/\./g, '\\.') + '\\.(\\d+)(?![\\d.])') : /^(\d+)(?![\d.])/;
    let max = 0;
    for (const n of fs.readdirSync(abs)) { const m = n.match(re); if (m) max = Math.max(max, Number(m[1])); }
    const label = (prefix ? prefix + '.' : '') + String(max + 1).padStart(2, '0');
    const pre = dir ? dir + '/' : '';
    const asciiSlug = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pagina';
    if (kind === 'folder') {
      const safe = title.normalize('NFC').replace(/[<>:"\/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, '-').replace(/^[-.]+/, '') || 'secao';
      const rel = `${pre}${label}-${safe}/${label}.01-introducao`;
      const f = this.resolve(rel + '.md');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, '# Introdução\n\n');
      return rel;
    }
    const rel = `${pre}${label}-${asciiSlug}`;
    const f = this.resolve(rel + '.md');
    fs.writeFileSync(f, `# ${title}\n\n`);
    return rel;
  }
}

module.exports = { Docs };
