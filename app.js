'use strict';
const $ = (s) => document.querySelector(s);
const STATIC = !!window.__STATIC__;
const BASE = (window.__STATIC__ && window.__STATIC__.base) || '';
const S = { tree: null, page: null, path: null, editing: false, source: false, dirty: false, index: null };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pageDir = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function api(url, opt) {
  if (STATIC) {
    if (opt && opt.method && opt.method !== 'GET') throw new Error('Site publicado é somente leitura');
    const m = url.match(/^\/api\/page\?path=(.*)$/);
    url = BASE + '/data/' + (url === '/api/tree' ? 'tree.json' : url === '/api/search-index' ? 'search-index.json' : 'page/' + decodeURIComponent(m[1]).split('/').map(encodeURIComponent).join('/') + '.json');
  }
  const r = await fetch(url, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg; t.className = bad ? 'bad' : ''; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2500);
}

/* ---------- árvore / navegação ---------- */
const findDir = (items, p) => { for (const i of items || []) { if (i.type !== 'dir') continue; if (i.path === p) return i; const r = findDir(i.children, p); if (r) return r; } return null; };
const itemsOf = (t) => (t.path === '' ? S.tree.items.filter((i) => i.type === 'page') : (findDir(S.tree.items, t.path) || {}).children || []);
const firstPage = (its) => { for (const i of its) if (i.type === 'page') return i.path; for (const i of its) if (i.type === 'dir') { const r = firstPage(i.children); if (r) return r; } return null; };
function activeTab(p) {
  const ts = S.tree.tabs; let best = null;
  for (const t of ts) if (t.path && (p === t.path || p.startsWith(t.path + '/')) && (!best || t.path.length > best.path.length)) best = t;
  return best || ts.find((t) => t.path === '') || ts[0];
}
async function loadTree() {
  S.tree = await api('/api/tree');
  $('#title').textContent = S.tree.title;
  const gh = $('#gh');
  if (S.tree.github) { gh.href = S.tree.github; $('#ghname').textContent = S.tree.github.replace('https://github.com/', ''); gh.hidden = false; } else gh.hidden = true;
}
function renderNav() {
  const p = S.path || '';
  const tab = activeTab(p);
  $('#tabs').innerHTML = S.tree.tabs.map((t) => `<a class="tab${t === tab ? ' on' : ''}" href="${BASE}/${encodeURI(firstPage(itemsOf(t)) || '')}">${esc(t.label)}</a>`).join('') + (STATIC ? '' : '<button class="tab plus" id="addSection" title="Nova seção (pasta)">+</button>');
  const ul = (its) => '<ul>' + its.map((i) => (i.type === 'dir' ? `<li class="grp"><span>${esc(i.label)}</span>${ul(i.children)}</li>` : `<li><a class="${i.path === p ? 'on' : ''}" href="${BASE}/${encodeURI(i.path)}">${esc(i.title)}</a></li>`)).join('') + '</ul>';
  $('#side').innerHTML = `<div class="sh"><h4>${esc(tab ? tab.label : 'Documentos')}</h4>${STATIC ? '' : '<button id="add" title="Nova página">+</button>'}</div>` + (tab ? ul(itemsOf(tab)) : '');
  $('#side').dataset.dir = tab ? tab.path : '';
}
function renderToc() {
  const t = S.page.toc.filter((h) => h.level <= 3);
  const min = Math.min(...t.map((h) => h.level));
  $('#toc').innerHTML = t.length ? '<h4>Table of contents</h4>' + t.map((h) => `<a data-id="${h.id}" href="#${h.id}" style="padding-left:${(h.level - min) * 14}px">${esc(h.text)}</a>`).join('') : '';
}
addEventListener('scroll', () => {
  let cur = null;
  $('#doc').querySelectorAll('h1,h2,h3').forEach((h) => { if (h.getBoundingClientRect().top < 140) cur = h.id; });
  document.querySelectorAll('#toc a').forEach((a) => a.classList.toggle('on', a.dataset.id === cur));
}, { passive: true });

/* ---------- roteamento ---------- */
function go(url, push = true) {
  if (S.editing && S.dirty && !confirm('Descartar alterações não salvas?')) return;
  if (push) history.pushState(null, '', url);
  route();
}
async function route() {
  exitEditUI();
  let p = decodeURIComponent(location.pathname).slice(BASE.length).replace(/^\/+|\/+$/g, '');
  if (!p) {
    const home = S.tree.tabs.find((t) => t.path === '') || S.tree.tabs[0];
    p = home ? firstPage(itemsOf(home)) : null;
    if (p) history.replaceState(null, '', BASE + '/' + encodeURI(p));
  }
  S.path = p; S.page = null;
  renderNav();
  if (!p) { $('#doc').innerHTML = '<h1>Nenhuma página ainda</h1><p>Clique em <b>+</b> na barra lateral para criar sua primeira página.</p>'; $('#toc').innerHTML = ''; $('#bar').innerHTML = ''; return; }
  try { S.page = await api('/api/page?path=' + encodeURIComponent(p)); }
  catch (e) { $('#doc').innerHTML = `<h1>Não encontrada</h1><p>${esc(e.message)}</p>`; $('#toc').innerHTML = ''; $('#bar').innerHTML = ''; return; }
  $('#doc').innerHTML = S.page.html;
  document.title = S.page.title + ' — ' + S.tree.title;
  renderToc();
  $('#bar').innerHTML = `<span class="crumb">${esc(p)}.md</span><span class="sp"></span>${STATIC ? '' : '<button id="edit">✎ Editar</button>'}`;
  const h = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  h ? h.scrollIntoView() : scrollTo(0, 0);
}
addEventListener('popstate', () => route());
addEventListener('beforeunload', (e) => { if (S.editing && S.dirty) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- HTML → Markdown ---------- */
const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
td.use(turndownPluginGfm.gfm);
function cleanHtml(n) {
  const c = n.cloneNode(true);
  [c, ...c.querySelectorAll('*')].forEach((e) => {
    ['data-href', 'data-src', 'contenteditable', 'target', 'rel', 'id'].forEach((a) => e.removeAttribute(a));
    if (e.getAttribute('style') === '') e.removeAttribute('style');
  });
  return c.outerHTML.replace(/<(thead|tbody|tr)([ >])/g, '\n<$1$2').replace(/<\/table>/, '\n</table>').trim();
}
const headRowOnlyTh = (t) => t.rows[0] && [...t.rows[0].cells].every((c) => c.nodeName === 'TH');
// tabelas com colspan/rowspan (ou sem cabeçalho) permanecem como HTML
td.addRule('htmlTable', { filter: (n) => n.nodeName === 'TABLE' && (n.querySelector('[colspan],[rowspan]') || !headRowOnlyTh(n)), replacement: (c, n) => '\n\n' + cleanHtml(n) + '\n\n' });
// blocos centralizados/alinhados permanecem como HTML
td.addRule('aligned', { filter: (n) => /^(P|DIV|H[1-6])$/.test(n.nodeName) && (n.getAttribute('align') || /text-align/.test(n.getAttribute('style') || '')), replacement: (c, n) => '\n\n' + cleanHtml(n) + '\n\n' });
function toMd(el) {
  const c = el.cloneNode(true);
  c.removeAttribute('contenteditable');
  c.querySelectorAll('[data-href]').forEach((a) => a.setAttribute('href', a.dataset.href));
  c.querySelectorAll('[data-src]').forEach((a) => a.setAttribute('src', a.dataset.src));
  return td.turndown(c).trim() + '\n';
}

/* ---------- editor WYSIWYG ---------- */
const ex = (c, v) => { document.execCommand(c, false, v); S.dirty = true; };
const fmt = (tag) => ex('formatBlock', '<' + tag + '>');
const sel = () => String(getSelection());
const cell = () => { let n = getSelection().anchorNode; n = n && (n.nodeType === 1 ? n : n.parentElement); const c = n && n.closest('td,th'); return c && $('#doc').contains(c) ? c : null; };
const needCell = () => { const c = cell(); if (!c) toast('Clique dentro de uma célula da tabela', true); return c; };
const TB = [
  ['H1', () => fmt('h1')], ['H2', () => fmt('h2')], ['H3', () => fmt('h3')], ['¶', () => fmt('p')], 0,
  ['<b>B</b>', () => ex('bold')], ['<i>I</i>', () => ex('italic')], ['<s>S</s>', () => ex('strikeThrough')], ['&lt;/&gt;', () => ex('insertHTML', `<code>${esc(sel() || 'código')}</code>`)], 0,
  ['• Lista', () => ex('insertUnorderedList')], ['1. Lista', () => ex('insertOrderedList')], ['❝ Citação', () => fmt('blockquote')], ['{ } Bloco', () => ex('insertHTML', `<pre><code>${esc(sel() || 'código')}</code></pre><p><br></p>`)], 0,
  ['🔗 Link', () => { const u = prompt('URL do link:'); if (u) ex('createLink', u); }], ['🖼 Imagem', () => { const u = prompt('URL ou caminho da imagem:'); if (u) ex('insertImage', u); }], ['―', () => ex('insertHorizontalRule')], 0,
  ['⬌ Centralizar', () => ex('justifyCenter')], ['⇤ Esquerda', () => ex('justifyLeft')], 0,
  ['▦ Tabela', insertTable], ['+ Linha', addRow], ['+ Coluna', addCol], ['Mesclar →', mergeRight],
];
function insertTable() {
  const m = (prompt('Linhas x colunas (ex.: 4x3):', '4x3') || '').match(/(\d+)\D+(\d+)/);
  if (!m) return;
  const r = +m[1], c = +m[2];
  const row = (t) => '<tr>' + Array.from({ length: c }, (_, i) => `<${t}>${t === 'th' ? 'Coluna ' + (i + 1) : '&nbsp;'}</${t}>`).join('') + '</tr>';
  ex('insertHTML', `<table><thead>${row('th')}</thead><tbody>${Array.from({ length: Math.max(r - 1, 1) }, () => row('td')).join('')}</tbody></table><p><br></p>`);
}
function addRow() {
  const c = needCell(); if (!c) return;
  const tr = c.parentElement, n = [...tr.cells].reduce((a, x) => a + x.colSpan, 0), nr = document.createElement('tr');
  nr.innerHTML = '<td>&nbsp;</td>'.repeat(n);
  tr.parentElement.nodeName === 'THEAD' ? tr.closest('table').tBodies[0].prepend(nr) : tr.after(nr);
  S.dirty = true;
}
function addCol() {
  const c = needCell(); if (!c) return;
  const i = c.cellIndex;
  c.closest('table').querySelectorAll('tr').forEach((tr) => { const x = tr.cells[i], n = document.createElement(x ? x.nodeName : 'td'); n.innerHTML = '&nbsp;'; x ? x.after(n) : tr.append(n); });
  S.dirty = true;
}
function mergeRight() {
  const c = needCell(); if (!c) return;
  const nx = c.nextElementSibling;
  if (!nx) return toast('Não há célula à direita', true);
  c.colSpan += nx.colSpan;
  if (nx.textContent.trim()) c.innerHTML += ' ' + nx.innerHTML;
  nx.remove(); S.dirty = true;
}
function buildToolbar() {
  const tb = $('#tb');
  tb.innerHTML = '';
  TB.forEach((b) => {
    if (!b) return tb.append(Object.assign(document.createElement('i'), { className: 's' }));
    const el = document.createElement('button');
    el.innerHTML = b[0];
    el.addEventListener('mousedown', (e) => e.preventDefault()); // mantém a seleção no editor
    el.addEventListener('click', b[1]);
    tb.append(el);
  });
}
function editBar() {
  $('#bar').innerHTML = `<span class="crumb">${esc(S.path)}.md — editando</span><span class="sp"></span><button id="srcBtn">${S.source ? '👁 Visual' : '&lt;/&gt; Markdown'}</button><button id="cancel">Cancelar</button><button id="save" class="pri">Salvar</button>`;
}
function enterEdit() {
  if (!S.page) return;
  S.editing = true; S.source = false; S.dirty = false;
  const d = $('#doc');
  d.contentEditable = 'true'; d.classList.add('editing');
  buildToolbar(); $('#tb').hidden = false;
  editBar(); d.focus();
}
function exitEditUI() {
  S.editing = false; S.source = false; S.dirty = false;
  const d = $('#doc');
  d.contentEditable = 'false'; d.classList.remove('editing'); d.hidden = false;
  $('#src').hidden = true; $('#tb').hidden = true;
}
async function toggleSource() {
  const d = $('#doc'), t = $('#src');
  if (!S.source) {
    t.value = S.dirty ? toMd(d) : S.page.raw;
    d.hidden = true; t.hidden = false; $('#tb').hidden = true; S.source = true; t.focus();
  } else {
    try { d.innerHTML = (await api('/api/render', json('POST', { md: t.value, dir: pageDir(S.path) }))).html; } catch (e) { return toast(e.message, true); }
    t.hidden = true; d.hidden = false; $('#tb').hidden = false; S.source = false;
  }
  editBar();
}
async function save() {
  const content = S.source ? $('#src').value : S.dirty ? toMd($('#doc')) : S.page.raw;
  try { await api('/api/page', json('PUT', { path: S.path, content })); } catch (e) { return toast(e.message, true); }
  toast('Salvo ✓'); S.index = null;
  await loadTree(); await route();
}
$('#doc').addEventListener('input', () => (S.dirty = true));
$('#src').addEventListener('input', () => (S.dirty = true));
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && S.editing) { e.preventDefault(); save(); }
  if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !S.editing) { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') { $('#results').hidden = true; $('#q').blur(); }
});

/* ---------- criar páginas (+) ---------- */
function openDialog(dir, section) {
  const f = $('#dlg form');
  f.ttl.value = ''; f.pth.value = section ? '' : dir ? dir + '/' : ''; f.pth.dataset.touched = '';
  f.dataset.base = section ? '' : dir ? dir + '/' : ''; f.dataset.section = section ? '1' : '';
  $('#dlg h3').textContent = section ? 'Nova seção (pasta)' : 'Nova página';
  f.pth.placeholder = section ? 'nova-secao/introducao' : 'pasta/nova-pagina';
  $('#dlg').showModal(); f.ttl.focus();
}
$('#dlg form').ttl.addEventListener('input', (e) => {
  const f = e.target.form;
  if (!f.pth.dataset.touched) f.pth.value = f.dataset.base + slug(e.target.value) + (f.dataset.section ? '/introducao' : '');
});
$('#dlg form').pth.addEventListener('input', (e) => (e.target.dataset.touched = '1'));
$('#dlg form').addEventListener('submit', async (e) => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  e.preventDefault();
  const f = e.target;
  try {
    const r = await api('/api/page', json('POST', { path: f.pth.value, title: f.ttl.value }));
    $('#dlg').close(); S.index = null;
    await loadTree();
    history.pushState(null, '', BASE + '/' + encodeURI(r.path));
    await route(); enterEdit();
  } catch (er) { toast(er.message, true); }
});

/* ---------- busca ---------- */
const R = $('#results');
$('#q').addEventListener('focus', async () => { if (!S.index) S.index = await api('/api/search-index'); });
$('#q').addEventListener('input', () => {
  const t = $('#q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!t.length || !S.index) { R.hidden = true; return; }
  const hits = S.index.map((d) => {
    const ti = d.title.toLowerCase(), tx = d.text.toLowerCase(), pa = d.path.toLowerCase();
    if (!t.every((w) => ti.includes(w) || tx.includes(w) || pa.includes(w))) return null;
    return { d, s: t.reduce((a, w) => a + (ti.includes(w) ? 10 : 0) + (tx.includes(w) ? 1 : 0), 0) };
  }).filter(Boolean).sort((a, b) => b.s - a.s).slice(0, 8);
  R.innerHTML = hits.length ? hits.map(({ d }) => {
    const i = d.text.toLowerCase().indexOf(t[0]);
    const sn = i < 0 ? d.text.slice(0, 90) : '…' + d.text.slice(Math.max(0, i - 30), i + 80);
    return `<a href="${BASE}/${encodeURI(d.path)}"><b>${esc(d.title)}</b><small>${esc(d.path)}</small><span>${esc(sn)}</span></a>`;
  }).join('') : '<p>Nada encontrado</p>';
  R.hidden = false;
});
$('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const a = R.querySelector('a'); if (a) a.click(); } });

/* ---------- eventos globais ---------- */
document.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (a && !S.editing || (a && S.editing && !$('#doc').contains(a))) {
    const h = a.getAttribute('href') || '';
    if (h.startsWith(BASE + '/') && !h.startsWith(BASE + '/files/') && !e.ctrlKey && !e.metaKey && !a.target) { e.preventDefault(); R.hidden = true; $('#q').value = ''; go(h); return; }
  }
  if (a && S.editing && $('#doc').contains(a)) { e.preventDefault(); return; }
  const id = e.target.id;
  if (id === 'edit') enterEdit();
  else if (id === 'save') save();
  else if (id === 'cancel') { if (!S.dirty || confirm('Descartar alterações?')) route(); }
  else if (id === 'srcBtn') toggleSource();
  else if (id === 'add') openDialog($('#side').dataset.dir || '');
  else if (id === 'addSection') openDialog('', true);
  else if (id === 'theme') { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); }
  if (!e.target.closest('.search')) R.hidden = true;
});

(async () => { await loadTree(); await route(); })();
