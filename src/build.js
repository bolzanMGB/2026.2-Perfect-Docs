'use strict';
const fs = require('fs');
const path = require('path');
const { Docs } = require('./docs');
const { VENDOR, KATEX, FONT_FILES, fontPath } = require('./server');

const WEB = path.join(__dirname, '..', 'web');
const ASSET = /\.(png|jpe?g|gif|svg|webp|avif|ico|pdf|mp4|webm|mp3|wav|csv|txt|zip)$/i;
const IGNORE = new Set(['node_modules', 'dist', 'build']);

function walkAssets(root, rel, cb) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (e.name.startsWith('.') || IGNORE.has(e.name)) continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) walkAssets(root, r, cb);
    else if (ASSET.test(e.name)) cb(r);
  }
}

// Gera um site estático (somente leitura) que o GitHub Pages consegue servir.
function build({ root, out, base = '' }) {
  const docs = new Docs(root);
  out = path.resolve(out);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const w = (rel, data) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };

  const idx = docs.searchIndex();
  w('data/tree.json', JSON.stringify(docs.tree()));
  w('data/search-index.json', JSON.stringify(idx));
  idx.forEach((d) => w('data/page/' + d.path + '.json', JSON.stringify(docs.page(d.path, base))));

  const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8')
    .replace(/(href|src)="\//g, `$1="${base}/`)
    .replace('</head>', `<script>window.__STATIC__={base:${JSON.stringify(base)}}</script></head>`);
  w('index.html', html);
  w('404.html', html); // fallback: o Pages serve este arquivo em rotas desconhecidas (ex.: /pasta/pagina)
  w('.nojekyll', '');
  ['app.js', 'style.css'].forEach((f) => fs.copyFileSync(path.join(WEB, f), path.join(out, f)));
  Object.entries(VENDOR).forEach(([url, get]) => { fs.mkdirSync(path.dirname(path.join(out, url)), { recursive: true }); fs.copyFileSync(get(), path.join(out, url)); });
  const kd = path.join(out, 'vendor', 'katex');
  fs.mkdirSync(path.join(kd, 'fonts'), { recursive: true });
  ['katex.min.js', 'katex.min.css'].forEach((f) => fs.copyFileSync(path.join(KATEX, f), path.join(kd, f)));
  fs.readdirSync(path.join(KATEX, 'fonts')).filter((f) => f.endsWith('.woff2')).forEach((f) => fs.copyFileSync(path.join(KATEX, 'fonts', f), path.join(kd, 'fonts', f)));
  fs.mkdirSync(path.join(out, 'vendor', 'fonts'), { recursive: true });
  FONT_FILES.forEach((n) => fs.copyFileSync(fontPath(n), path.join(out, 'vendor', 'fonts', n)));
  walkAssets(docs.root, '', (r) => { const dst = path.join(out, 'files', r); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(docs.root, r), dst); });
  return { pages: idx.length };
}

module.exports = { build };
