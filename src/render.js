'use strict';
const MarkdownIt = require('markdown-it');
const hljs = require('highlight.js');
const path = require('path');

const slugify = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'secao';

const md = new MarkdownIt({
  html: true,
  linkify: true,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try { return hljs.highlight(code, { language: lang }).value; } catch (_) {}
    }
    return '';
  },
});

// ids dos headings + sumário (TOC)
md.core.ruler.push('toc_ids', (state) => {
  const used = {};
  const toc = [];
  const t = state.tokens;
  for (let i = 0; i < t.length; i++) {
    if (t[i].type !== 'heading_open') continue;
    const text = (t[i + 1].children || []).filter((c) => c.type === 'text' || c.type === 'code_inline').map((c) => c.content).join('');
    let id = slugify(text);
    const n = (used[id] = (used[id] || 0) + 1);
    if (n > 1) id += '-' + n;
    t[i].attrSet('id', id);
    toc.push({ level: Number(t[i].tag.slice(1)), text, id });
  }
  state.env.toc = toc;
});

const external = /^([a-z][a-z0-9+.-]*:|#|\/\/|\/)/i;
const join = (dir, p) => path.posix.normalize(path.posix.join(dir || '', p));

// links relativos para .md viram rotas; outros arquivos viram /files/...
const linkOpen = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
md.renderer.rules.link_open = (t, i, o, env, self) => {
  const a = t[i];
  const href = a.attrGet('href') || '';
  if (!external.test(href)) {
    a.attrSet('data-href', href);
    const [p, hash] = href.split('#');
    if (/\.md$/i.test(p)) a.attrSet('href', (env.base || '') + '/' + encodeURI(join(env.dir, p).replace(/\.md$/i, '')) + (hash ? '#' + hash : ''));
    else a.attrSet('href', (env.base || '') + '/files/' + encodeURI(join(env.dir, decodeURI(href))));
  } else if (/^https?:/i.test(href)) {
    a.attrSet('target', '_blank');
    a.attrSet('rel', 'noopener');
  }
  return linkOpen(t, i, o, env, self);
};

md.renderer.rules.image = (t, i, o, env, self) => {
  const tk = t[i];
  const src = tk.attrGet('src') || '';
  if (!external.test(src)) {
    tk.attrSet('data-src', src);
    tk.attrSet('src', (env.base || '') + '/files/' + encodeURI(join(env.dir, decodeURI(src))));
  }
  tk.attrSet('alt', tk.content);
  return self.renderToken(t, i, o);
};

function render(markdown, dir = '', base = '') {
  const env = { dir, base };
  const html = md.render(markdown || '', env);
  return { html, toc: env.toc || [] };
}

module.exports = { render };
