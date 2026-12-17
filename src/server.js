'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Docs } = require('./docs');
const { render } = require('./render');

const WEB = path.join(__dirname, '..', 'web');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.pdf': 'application/pdf', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };

const KATEX = path.dirname(require.resolve('katex/dist/katex.min.js'));
const FONTS = [
  path.join(path.dirname(require.resolve('@fontsource/ibm-plex-sans/400.css')), 'files'),
  path.join(path.dirname(require.resolve('@fontsource/ibm-plex-mono/400.css')), 'files'),
];
const FONT_FILES = ['ibm-plex-sans-latin-400-normal.woff2', 'ibm-plex-sans-latin-500-normal.woff2', 'ibm-plex-sans-latin-600-normal.woff2', 'ibm-plex-mono-latin-400-normal.woff2'];
const fontPath = (n) => FONT_FILES.includes(n) && FONTS.map((d) => path.join(d, n)).find((f) => fs.existsSync(f));
// bundles de navegador das libs (servidos direto de node_modules)
const lib = (name, file) => path.join(path.dirname(require.resolve(name)), file);
const VENDOR = {
  '/vendor/turndown.js': () => lib('turndown', 'turndown.browser.umd.js'),
  '/vendor/turndown-plugin-gfm.js': () => path.join(path.dirname(require.resolve('turndown-plugin-gfm')), '..', 'dist', 'turndown-plugin-gfm.js'),
};

function listen(server, port, host, tries = 10) {
  return new Promise((resolve, reject) => {
    server.once('error', (e) => (e.code === 'EADDRINUSE' && tries > 0 ? resolve(listen(server, port + 1, host, tries - 1)) : reject(e)));
    server.listen(port, host, () => resolve(port));
  });
}

async function start({ root, port, host }) {
  const docs = new Docs(root);
  const send = (res, code, body, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const readBody = (req) => new Promise((ok, ko) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 5e7) req.destroy(); });
    req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { ko(Object.assign(e, { status: 400 })); } });
  });
  const serveFile = (res, f) => fs.readFile(f, (e, buf) => (e ? send(res, 404, { error: 'Não encontrado' }) : send(res, 200, buf, MIME[path.extname(f).toLowerCase()] || 'application/octet-stream')));

  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      const p = decodeURIComponent(u.pathname);
      const m = req.method;
      if (p === '/api/tree') return send(res, 200, docs.tree());
      if (p === '/api/search-index') return send(res, 200, docs.searchIndex());
      if (p === '/api/page' && m === 'GET') return send(res, 200, docs.page(u.searchParams.get('path')));
      if (p === '/api/page' && m === 'PUT') { const b = await readBody(req); docs.write(b.path, b.content); return send(res, 200, { ok: true }); }
      if (p === '/api/page' && m === 'POST') { const b = await readBody(req); return send(res, 200, { path: docs.add(b.dir, b.title, b.kind) }); }
      if (p === '/api/render' && m === 'POST') { const b = await readBody(req); return send(res, 200, render(b.md, b.dir)); }
      if (p.startsWith('/files/')) {
        const f = docs.resolve(p.slice(7));
        return fs.existsSync(f) && fs.statSync(f).isFile() ? serveFile(res, f) : send(res, 404, { error: 'Arquivo não encontrado' });
      }
      if (p.startsWith('/vendor/fonts/')) { const f = fontPath(p.slice(14)); return f ? serveFile(res, f) : send(res, 404, { error: 'Fonte não encontrada' }); }
      if (p.startsWith('/vendor/katex/')) {
        const f = path.join(KATEX, path.normalize(p.slice(14)));
        return f.startsWith(KATEX) ? serveFile(res, f) : send(res, 400, { error: 'Caminho inválido' });
      }
      if (VENDOR[p]) return serveFile(res, VENDOR[p]());
      const f = path.join(WEB, path.normalize(p));
      if (p !== '/' && f.startsWith(WEB) && fs.existsSync(f) && fs.statSync(f).isFile()) return serveFile(res, f);
      return serveFile(res, path.join(WEB, 'index.html')); // fallback SPA
    } catch (e) {
      send(res, e.status || 500, { error: e.message });
    }
  });
  const actual = await listen(server, port, host);
  return { port: actual, server };
}

module.exports = { start, VENDOR, KATEX, FONT_FILES, fontPath };
