'use strict';
const MarkdownIt = require('markdown-it');
const hljs = require('highlight.js');
const path = require('path');
const katex = require('katex');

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

// ---------- matemática: $inline$ e $$bloco$$ (KaTeX) ----------
const escAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tex = (src, display) => {
  try { return katex.renderToString(src, { displayMode: display, throwOnError: false }); } catch (_) { return escAttr(src); }
};
md.inline.ruler.before('escape', 'math_inline', (state, silent) => {
  const s = state.src, p = state.pos;
  if (s.charCodeAt(p) !== 0x24 || s.charCodeAt(p + 1) === 0x24) return false;
  const nx = s[p + 1];
  if (nx === undefined || /\s/.test(nx)) return false;
  let e = p + 1;
  while ((e = s.indexOf('$', e)) !== -1) {
    let b = e - 1, bs = 0;
    while (s[b] === '\\') { bs++; b--; }
    if (bs % 2 === 0) break;
    e++;
  }
  if (e === -1 || e === p + 1 || /\s/.test(s[e - 1]) || /\d/.test(s[e + 1] || '')) return false;
  if (!silent) { const t = state.push('math_inline', 'span', 0); t.content = s.slice(p + 1, e); }
  state.pos = e + 1;
  return true;
});
md.block.ruler.before('fence', 'math_block', (state, start, end, silent) => {
  let pos = state.bMarks[start] + state.tShift[start], max = state.eMarks[start];
  if (state.sCount[start] - state.blkIndent >= 4 || state.src.slice(pos, pos + 2) !== '$$') return false;
  const first = state.src.slice(pos + 2, max);
  let content = '', next = start, found = false;
  if (first.trim().endsWith('$$')) { content = first.trim().slice(0, -2); found = true; }
  else {
    content = first + '\n';
    while (++next < end) {
      pos = state.bMarks[next] + state.tShift[next]; max = state.eMarks[next];
      const line = state.src.slice(pos, max);
      if (line.trim().endsWith('$$')) { content += line.trim().slice(0, -2); found = true; break; }
      content += line + '\n';
    }
  }
  if (!found) return false;
  if (silent) return true;
  state.line = next + 1;
  const t = state.push('math_block', 'div', 0);
  t.block = true; t.content = content.trim(); t.map = [start, state.line];
  return true;
}, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
md.renderer.rules.math_inline = (t, i) => `<span class="math" contenteditable="false" data-tex="${escAttr(t[i].content)}" data-display="0">${tex(t[i].content, false)}</span>`;
md.renderer.rules.math_block = (t, i) => `<div class="math" contenteditable="false" data-tex="${escAttr(t[i].content)}" data-display="1">${tex(t[i].content, true)}</div>\n`;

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
  const html = md.render(markdown || '', env).replace(/<table/g, '<div class="tbl"><table').replace(/<\/table>/g, '</table></div>');
  return { html, toc: env.toc || [] };
}

module.exports = { render };
