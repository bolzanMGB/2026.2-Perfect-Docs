'use strict';
const $ = (s) => document.querySelector(s);
const STATIC = !!window.__STATIC__;
const BASE = (window.__STATIC__ && window.__STATIC__.base) || '';
const S = { tree: null, page: null, path: null, editing: false, source: false, dirty: false, index: null, range: null, cellSel: [], anchor: null, ctx: '', blk: null };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pageDir = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

async function api(url, opt) {
  const method = (opt && opt.method) || 'GET';
  if (STATIC) {
    if (method !== 'GET') throw new Error('Site publicado é somente leitura');
    const m = url.match(/^\/api\/page\?path=(.*)$/);
    url = BASE + '/data/' + (url === '/api/tree' ? 'tree.json' : url === '/api/search-index' ? 'search-index.json' : 'page/' + decodeURIComponent(m[1]).split('/').map(encodeURIComponent).join('/') + '.json');
  }
  let r;
  try { r = await fetch(url, opt); } catch (e) { throw new Error(`Falha de rede em ${method} ${url}: ${e.message}`); }
  const txt = await r.text();
  let j = {};
  try { j = JSON.parse(txt); } catch (_) {}
  if (!r.ok) throw new Error(j.error || `${method} ${url} → HTTP ${r.status}${txt ? ' — ' + txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) : ''}`);
  return j;
}
function toast(msg, bad) {
  const t = $('#toast');
  if (bad) console.error(msg);
  t.textContent = msg; t.className = bad ? 'bad' : ''; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), bad ? 8000 : 2500);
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
  $('.brand').href = BASE + '/';
  const gh = $('#gh');
  if (S.tree.github) { gh.href = S.tree.github; $('#ghname').textContent = S.tree.github.replace('https://github.com/', ''); gh.hidden = false; } else gh.hidden = true;
}
function renderNav() {
  const p = S.path || '';
  const tab = activeTab(p);
  $('#tabs').innerHTML = S.tree.tabs.map((t) => `<a class="tab${t === tab ? ' on' : ''}" href="${BASE}/${encodeURI(firstPage(itemsOf(t)) || '')}">${esc(t.label)}</a>`).join('') + (STATIC ? '' : '<button class="tab plus" id="addSection" title="Nova pasta (seção)">+</button>');
  const ul = (its) => '<ul>' + its.map((i) => (i.type === 'dir'
    ? `<li class="grp"><span><em>${i.num ? `<b class="n">${esc(i.num)}</b>` : ''}${esc(i.label)}</em>${STATIC ? '' : `<button class="gadd" data-dir="${esc(i.path)}" title="Nova página/pasta aqui">+</button>`}</span>${ul(i.children)}</li>`
    : `<li><a class="${i.path === p ? 'on' : ''}" href="${BASE}/${encodeURI(i.path)}"><span class="n">${esc(i.num || '')}</span><span>${esc(i.title)}</span></a></li>`)).join('') + '</ul>';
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
function renderBar() {
  const b = $('#bar');
  b.className = 'bar';
  b.innerHTML = STATIC || !S.page ? '' : '<button id="edit" type="button">Editar</button>';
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
  if (!p) { $('#doc').innerHTML = '<h1>Esta seção está vazia</h1><p>Crie a primeira página com o botão <b>+</b> da barra lateral.</p>'; $('#toc').innerHTML = ''; renderBar(); return; }
  try { S.page = await api('/api/page?path=' + encodeURIComponent(p)); }
  catch (e) { $('#doc').innerHTML = `<h1>Página não encontrada</h1><p>${esc(e.message)}. Escolha outra página no menu.</p>`; $('#toc').innerHTML = ''; renderBar(); return; }
  $('#doc').innerHTML = S.page.html;
  document.title = S.page.title + ' — ' + S.tree.title;
  renderToc();
  renderBar();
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
    ['data-href', 'data-src', 'target', 'rel', 'id'].forEach((a) => e.removeAttribute(a));
    if (!e.classList.contains('math')) e.removeAttribute('contenteditable');
    e.classList.remove('sel');
    if (e.getAttribute('class') === '') e.removeAttribute('class');
    if (e.getAttribute('style') === '') e.removeAttribute('style');
  });
  return c.outerHTML.replace(/<(thead|tbody|tr)([ >])/g, '\n<$1$2').replace(/<\/table>/, '\n</table>').trim();
}
const headRowOnlyTh = (t) => t.rows[0] && [...t.rows[0].cells].every((c) => c.nodeName === 'TH');
td.keep(['u']);
td.keep((n) => n.nodeName === 'SPAN' && n.getAttribute('style') && !n.classList.contains('math'));
td.addRule('math', { filter: (n) => n.classList && n.classList.contains('math'), replacement: (c, n) => { const t = n.getAttribute('data-tex') || ''; return n.getAttribute('data-display') === '1' ? `\n\n$$\n${t}\n$$\n\n` : `$${t}$`; } });
// tabelas com mesclagem, cor de célula ou sem cabeçalho permanecem como HTML
td.addRule('htmlTable', { filter: (n) => n.nodeName === 'TABLE' && (n.querySelector('[colspan],[rowspan],[style]') || n.getAttribute('class') || !headRowOnlyTh(n)), replacement: (c, n) => '\n\n' + cleanHtml(n) + '\n\n' });
// blocos centralizados/justificados e colunas permanecem como HTML
td.addRule('aligned', { filter: (n) => /^(P|DIV|H[1-6])$/.test(n.nodeName) && (n.getAttribute('align') || /text-align|column-count/.test(n.getAttribute('style') || '')), replacement: (c, n) => '\n\n' + cleanHtml(n) + '\n\n' });
// o Chrome cria <span style> com estilos computados ao editar: mantém só cor e fundo escolhidos
function cleanSpans(root) {
  const d = document.getElementById('doc');
  const base = d ? getComputedStyle(d).color : '';
  root.querySelectorAll('span[style],font').forEach((s) => {
    if (s.classList.contains('math')) return;
    const st = s.style;
    [...st].forEach((p) => { if (p !== 'color' && p !== 'background-color') st.removeProperty(p); });
    if (st.color && st.color === base) st.removeProperty('color');
    if (st.backgroundColor === 'transparent' || st.backgroundColor === 'rgba(0, 0, 0, 0)') st.removeProperty('background-color');
    if (!s.getAttribute('style')) { s.removeAttribute('style'); if (s.nodeName === 'SPAN' && !s.attributes.length) s.replaceWith(...s.childNodes); }
  });
}
// alinhamento de coluna: estilos "text-align" viram `align`, que o GFM converte em :--, :-:, --:
function gfmAlign(root) {
  root.querySelectorAll('table').forEach((t) => {
    const cells = [...t.querySelectorAll('td,th')];
    const simple = cells.every((x) => [...x.style].every((p) => /^text-align/.test(p)) && (!x.style.textAlign || /^(left|center|right)$/.test(x.style.textAlign)));
    if (!simple || t.querySelector('[colspan],[rowspan]') || t.getAttribute('class') || !headRowOnlyTh(t)) return;
    cells.forEach((x) => { if (x.style.textAlign) { x.setAttribute('align', x.style.textAlign); x.removeAttribute('style'); } });
  });
}
function toMd(el) {
  const c = el.cloneNode(true);
  c.removeAttribute('contenteditable');
  c.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
  c.querySelectorAll('[class=""]').forEach((x) => x.removeAttribute('class'));
  cleanSpans(c);
  gfmAlign(c);
  c.querySelectorAll('[data-href]').forEach((a) => a.setAttribute('href', a.dataset.href));
  c.querySelectorAll('[data-src]').forEach((a) => a.setAttribute('src', a.dataset.src));
  return td.turndown(c).trim() + '\n';
}

/* ---------- editor WYSIWYG ---------- */
const ex = (c, v) => { document.execCommand(c, false, v); S.dirty = true; };
const fmt = (tag) => ex('formatBlock', '<' + tag + '>');
const selText = () => String(getSelection());
const nodeAt = () => { const r = S.range; if (!r) return null; const n = r.startContainer; return n.nodeType === 1 ? n : n.parentElement; };
function restore() {
  $('#doc').focus();
  if (S.range) { const s = getSelection(); s.removeAllRanges(); s.addRange(S.range); }
}
const svg = (d, fill) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  link: svg('<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'),
  table: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>'),
  code: svg('<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>'),
  pen: svg('<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>'),
  align: svg('<path d="M3 6h18M3 10h12M3 14h18M3 18h12"/>'),
  list: svg('<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1.2"/><circle cx="4" cy="12" r="1.2"/><circle cx="4" cy="18" r="1.2"/>'),
  cols: svg('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12 4v16"/>'),
};
const BLK = [['p', 'Texto normal'], ['h1', 'Título 1'], ['h2', 'Título 2'], ['h3', 'Título 3'], ['h4', 'Título 4'], ['pre', 'Bloco de código'], ['mi', 'Fórmula (na linha)'], ['mb', 'Fórmula (em bloco)']];
const LANGS = [['', 'Texto simples'], ['bash', 'Bash'], ['c', 'C'], ['cpp', 'C++'], ['csharp', 'C#'], ['css', 'CSS'], ['go', 'Go'], ['html', 'HTML'], ['java', 'Java'], ['javascript', 'JavaScript'], ['json', 'JSON'], ['kotlin', 'Kotlin'], ['latex', 'LaTeX'], ['markdown', 'Markdown'], ['php', 'PHP'], ['python', 'Python'], ['ruby', 'Ruby'], ['rust', 'Rust'], ['sql', 'SQL'], ['typescript', 'TypeScript'], ['yaml', 'YAML']];

let openMenu = null;
function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
function tbtn(html, title, fn) {
  const b = el('button', 'ic', html); b.type = 'button'; b.title = title;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', () => { closeMenu(); restore(); fn(); });
  return b;
}
function menuBtn(html, title, items) {
  const b = el('button', 'ic', html + '<i class="car">▾</i>'); b.type = 'button'; b.title = title;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    const was = openMenu && openMenu._b === b;
    closeMenu(); if (was) return;
    const m = el('div', 'menu'); m._b = b;
    items.forEach(([label, fn]) => {
      const i = el('button', '', label); i.type = 'button';
      i.addEventListener('mousedown', (ev) => ev.preventDefault());
      i.addEventListener('click', () => { closeMenu(); restore(); fn(); });
      m.append(i);
    });
    document.body.append(m);
    const r = b.getBoundingClientRect();
    m.style.left = r.left + 'px'; m.style.top = r.bottom + 4 + 'px';
    openMenu = m;
  });
  return b;
}
function colorCtl(icon, title, cmd, init) {
  const lab = el('label', 'ic clr', icon + '<i class="bar-c"></i>'); lab.title = title;
  const bar = lab.querySelector('.bar-c'); bar.style.background = init;
  const inp = el('input'); inp.type = 'color'; inp.value = init;
  inp.addEventListener('input', () => { bar.style.background = inp.value; restore(); document.execCommand('styleWithCSS', false, true); ex(cmd, inp.value); });
  lab.append(inp);
  return lab;
}
const sep = () => el('i', 's');

function codeBlock() { ex('insertHTML', `<pre><code>${esc(selText()) || 'código'}</code></pre><p><br></p>`); }
function codeInline() {
  const n = nodeAt(), c = n && n.closest('code');
  if (c && !c.closest('pre')) { c.replaceWith(document.createTextNode(c.textContent)); S.dirty = true; return; }
  if (selText().includes('\n')) return codeBlock();
  ex('insertHTML', `<code>${esc(selText()) || 'código'}</code>`);
}
function mathHtml(tex, d) {
  let r;
  try { r = katex.renderToString(tex, { displayMode: d, throwOnError: false }); } catch (_) { r = esc(tex); }
  const t = d ? 'div' : 'span';
  return `<${t} class="math" contenteditable="false" data-tex="${esc(tex)}" data-display="${d ? 1 : 0}">${r}</${t}>`;
}
function mathPrompt(display, node) {
  const tex = prompt('Fórmula em LaTeX (ex.: \\frac{a}{b} ou E = mc^2):', node ? node.dataset.tex : '');
  if (tex === null || !tex.trim()) return;
  const h = mathHtml(tex.trim(), display);
  if (node) { node.outerHTML = h; S.dirty = true; } else ex('insertHTML', h + (display ? '<p><br></p>' : '&nbsp;'));
}
function insertImage() {
  const u = prompt('URL ou caminho da imagem (ex.: img/foto.png):');
  if (!u) return;
  if (/^([a-z]+:|\/|data:)/i.test(u)) return ex('insertImage', u);
  const d = pageDir(S.path);
  ex('insertHTML', `<img src="${BASE}/files/${encodeURI((d ? d + '/' : '') + u)}" data-src="${esc(u)}" alt="">`);
}
function insertTable() {
  const m = (prompt('Linhas x colunas (ex.: 4x3):', '4x3') || '').match(/(\d+)\D+(\d+)/);
  if (!m) return;
  const r = +m[1], c = +m[2];
  const row = (t) => '<tr>' + Array.from({ length: c }, (_, i) => `<${t}>${t === 'th' ? 'Coluna ' + (i + 1) : '&nbsp;'}</${t}>`).join('') + '</tr>';
  ex('insertHTML', `<div class="tbl"><table><thead>${row('th')}</thead><tbody>${Array.from({ length: Math.max(r - 1, 1) }, () => row('td')).join('')}</tbody></table></div><p><br></p>`);
}
function setCols(n) {
  const doc = $('#doc'), r = S.range;
  const n0 = nodeAt(), w = n0 && n0.closest('div[style*="column-count"]');
  if (w && doc.contains(w)) {
    if (n === 1) { while (w.firstChild) w.before(w.firstChild); w.remove(); } else w.style.columnCount = n;
    S.dirty = true; return;
  }
  if (n === 1) return;
  const blocks = [...doc.children].filter((b) => r && r.intersectsNode(b));
  if (!blocks.length) return toast('Clique no texto que deseja dividir em colunas', true);
  const d = el('div'); d.setAttribute('style', `column-count: ${n}; column-gap: 2em;`);
  blocks[0].before(d); blocks.forEach((b) => d.append(b));
  S.dirty = true;
}

function buildToolbar() {
  const bar = $('#bar');
  bar.className = 'bar tb'; bar.innerHTML = '';
  const sel = el('select', 'blk');
  BLK.forEach(([v, l]) => sel.append(new Option(l, v)));
  sel.addEventListener('change', () => {
    const v = sel.value; restore();
    if (v === 'pre') codeBlock(); else if (v === 'mi') mathPrompt(false); else if (v === 'mb') mathPrompt(true); else fmt(v);
    updateBlock();
  });
  S.blk = sel;
  const tools = el('div', 'tools');
  tools.append(sel, sep(),
    tbtn('<b>B</b>', 'Negrito (Ctrl+B)', () => ex('bold')),
    tbtn('<i>I</i>', 'Itálico (Ctrl+I)', () => ex('italic')),
    tbtn('<u>U</u>', 'Sublinhado (Ctrl+U)', () => ex('underline')),
    colorCtl('<span class="Aic">A</span>', 'Cor do texto', 'foreColor', '#e03131'),
    colorCtl(IC.pen, 'Cor de fundo (marcador)', 'hiliteColor', '#ffec99'), sep(),
    tbtn(IC.link, 'Inserir link', () => { const u = prompt('URL do link:', 'https://'); if (u) ex('createLink', u); }),
    tbtn(IC.image, 'Inserir imagem', insertImage),
    tbtn(IC.table, 'Inserir tabela', insertTable),
    tbtn('<span class="qt">“</span>', 'Citação', () => { const n = nodeAt(); fmt(n && n.closest('blockquote') ? 'p' : 'blockquote'); }),
    tbtn(IC.code, 'Código (inline; vários trechos viram bloco)', codeInline), sep(),
    menuBtn(IC.align, 'Alinhamento', [['Esquerda', () => ex('justifyLeft')], ['Centralizar', () => ex('justifyCenter')], ['Direita', () => ex('justifyRight')], ['Justificado', () => ex('justifyFull')]]),
    menuBtn(IC.list, 'Listas', [['• Lista com marcadores', () => ex('insertUnorderedList')], ['1. Lista numerada', () => ex('insertOrderedList')]]),
    menuBtn(IC.cols, 'Colunas de texto', [['1 coluna', () => setCols(1)], ['2 colunas', () => setCols(2)], ['3 colunas', () => setCols(3)]]));
  const right = el('div', 'right', '<button id="srcBtn" type="button">Markdown</button><button id="cancel" type="button">Cancelar</button><button id="save" class="pri" type="button">Salvar</button>');
  bar.append(tools, right);
}
function updateBlock() {
  if (!S.blk) return;
  const n = nodeAt(), b = n && n.closest('h1,h2,h3,h4,pre');
  const v = b ? b.nodeName.toLowerCase() : 'p';
  S.blk.value = BLK.some((x) => x[0] === v) ? v : 'p';
}

/* ---- tabelas ---- */
const grid = (t) => {
  const g = [];
  [...t.rows].forEach((tr, r) => {
    g[r] = g[r] || []; let c = 0;
    [...tr.cells].forEach((cell) => {
      while (g[r][c]) c++;
      for (let i = 0; i < cell.rowSpan; i++) for (let j = 0; j < cell.colSpan; j++) (g[r + i] = g[r + i] || [])[c + j] = cell;
      c += cell.colSpan;
    });
  });
  return g;
};
const cinfo = (g) => { const m = new Map(); g.forEach((row, r) => row.forEach((x, c) => { if (x && !m.has(x)) m.set(x, { r, c }); })); return m; };
function rectOf(g, cells) {
  const inf = cinfo(g);
  let r1 = 1e9, c1 = 1e9, r2 = -1, c2 = -1;
  const add = (x) => { const i = inf.get(x); r1 = Math.min(r1, i.r); c1 = Math.min(c1, i.c); r2 = Math.max(r2, i.r + x.rowSpan - 1); c2 = Math.max(c2, i.c + x.colSpan - 1); };
  cells.forEach(add);
  for (let ch = true; ch;) {
    ch = false;
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
      const x = g[r] && g[r][c]; if (!x) continue;
      const i = inf.get(x);
      if (i.r < r1 || i.c < c1 || i.r + x.rowSpan - 1 > r2 || i.c + x.colSpan - 1 > c2) { add(x); ch = true; }
    }
  }
  return [r1, c1, r2, c2];
}
const cellEl = () => { const n = nodeAt(); const c = n && n.closest('td,th'); return c && $('#doc').contains(c) ? c : null; };
const cur = () => S.cellSel[0] || cellEl();
const tcells = () => (S.cellSel.length ? S.cellSel : cellEl() ? [cellEl()] : []);
const noCell = () => toast('Clique dentro de uma célula da tabela', true);
const plain = (t) => !t.querySelector('[colspan],[rowspan]');
function clearSel() { $('#doc').querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); S.cellSel = []; }
function addRow() {
  const c = cur(); if (!c) return noCell();
  const t = c.closest('table'), n = grid(t)[0].length, tr = c.parentElement;
  const nr = el('tr', '', '<td>&nbsp;</td>'.repeat(n));
  if (tr.parentElement.nodeName === 'THEAD') (t.tBodies[0] || t.appendChild(el('tbody'))).prepend(nr);
  else (t.rows[tr.rowIndex + c.rowSpan - 1] || tr).after(nr);
  S.dirty = true;
}
function addCol() {
  const c = cur(); if (!c) return noCell();
  const g = grid(c.closest('table')), inf = cinfo(g), end = inf.get(c).c + c.colSpan - 1, done = new Set();
  g.forEach((row) => {
    const x = row[end]; if (!x || done.has(x)) return; done.add(x);
    if (inf.get(x).c + x.colSpan - 1 > end) x.colSpan++;
    else { const n = document.createElement(x.nodeName); n.innerHTML = '&nbsp;'; if (x.rowSpan > 1) n.rowSpan = x.rowSpan; x.after(n); }
  });
  S.dirty = true;
}
function merge() {
  const cs = S.cellSel;
  if (cs.length < 2) return toast('Arraste o mouse sobre as células para selecioná-las', true);
  const g = grid(cs[0].closest('table')), [r1, c1, r2, c2] = rectOf(g, cs), first = g[r1][c1], all = new Set();
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (g[r][c]) all.add(g[r][c]);
  const extra = [];
  all.forEach((x) => { if (x !== first) { if (x.textContent.trim()) extra.push(x.innerHTML); x.remove(); } });
  if (extra.length) first.innerHTML += ' ' + extra.join(' ');
  const cs2 = c2 - c1 + 1, rs2 = r2 - r1 + 1;
  cs2 > 1 ? first.setAttribute('colspan', cs2) : first.removeAttribute('colspan');
  rs2 > 1 ? first.setAttribute('rowspan', rs2) : first.removeAttribute('rowspan');
  clearSel(); S.dirty = true;
}
function split() {
  const c = cur(); if (!c) return noCell();
  if (c.colSpan < 2 && c.rowSpan < 2) return toast('Esta célula não está mesclada', true);
  const t = c.closest('table'), inf = cinfo(grid(t)), { r, c: c0 } = inf.get(c), rs = c.rowSpan, cs = c.colSpan;
  for (let i = 0; i < rs; i++) {
    const tr = t.rows[r + i], cnt = i === 0 ? cs - 1 : cs;
    const ref = i === 0 ? c.nextElementSibling : [...tr.cells].find((x) => inf.get(x).c > c0);
    for (let k = 0; k < cnt; k++) { const n = document.createElement(c.nodeName); n.innerHTML = '&nbsp;'; ref ? ref.before(n) : tr.append(n); }
  }
  c.removeAttribute('colspan'); c.removeAttribute('rowspan');
  clearSel(); S.dirty = true;
}
function cellBg(v) { const cs = tcells(); if (!cs.length) return noCell(); cs.forEach((x) => { x.style.backgroundColor = v; }); S.dirty = true; }
function cellBgClear() { tcells().forEach((x) => { x.style.backgroundColor = ''; if (!x.getAttribute('style')) x.removeAttribute('style'); }); S.dirty = true; }
const TSTYLES = [['', 'Padrão'], ['t-striped', 'Listrada'], ['t-compact', 'Compacta'], ['t-grid', 'Com grade']];
function tableStyle(v) {
  const c = cur(); if (!c) return noCell();
  const t = c.closest('table');
  TSTYLES.forEach(([k]) => k && t.classList.remove(k));
  if (v) t.classList.add(v);
  if (!t.getAttribute('class')) t.removeAttribute('class');
  S.dirty = true;
}
function colAlign(a) {
  const c = cur(); if (!c) return noCell();
  const g = grid(c.closest('table')), col = cinfo(g).get(c).c;
  g.forEach((row) => { const x = row[col]; if (x && x.colSpan === 1) { x.style.textAlign = a; if (!a) { x.style.removeProperty('text-align'); if (!x.getAttribute('style')) x.removeAttribute('style'); } } });
  S.dirty = true;
}
function moveRow(d) {
  const c = cur(); if (!c) return noCell();
  if (!plain(c.closest('table'))) return toast('Desfaça as mesclagens (Dividir) antes de reordenar', true);
  const tr = c.parentElement;
  if (tr.parentElement.nodeName === 'THEAD') return toast('O cabeçalho não pode ser movido', true);
  const s = d < 0 ? tr.previousElementSibling : tr.nextElementSibling;
  if (s) { d < 0 ? s.before(tr) : s.after(tr); S.dirty = true; }
}
function moveCol(d) {
  const c = cur(); if (!c) return noCell();
  const t = c.closest('table');
  if (!plain(t)) return toast('Desfaça as mesclagens (Dividir) antes de reordenar', true);
  const i = c.cellIndex, j = i + d;
  if (j < 0 || j >= c.parentElement.cells.length) return;
  t.querySelectorAll('tr').forEach((tr) => { const a = tr.cells[i], b = tr.cells[j]; if (a && b) d < 0 ? tr.insertBefore(a, b) : tr.insertBefore(b, a); });
  S.dirty = true;
}
function delRow() {
  const c = cur(); if (!c) return noCell();
  const t = c.closest('table');
  if (!plain(t)) return toast('Desfaça as mesclagens antes de excluir', true);
  if (t.rows.length < 2) return toast('A tabela precisa de ao menos uma linha', true);
  c.parentElement.remove(); clearSel(); S.dirty = true;
}
function delCol() {
  const c = cur(); if (!c) return noCell();
  const t = c.closest('table');
  if (!plain(t)) return toast('Desfaça as mesclagens antes de excluir', true);
  if (c.parentElement.cells.length < 2) return toast('A tabela precisa de ao menos uma coluna', true);
  const i = c.cellIndex;
  t.querySelectorAll('tr').forEach((tr) => tr.cells[i] && tr.cells[i].remove()); clearSel(); S.dirty = true;
}

/* ---- linha de contexto (tabela / bloco de código) ---- */
function cbtn(label, title, fn) {
  const b = el('button', '', label); b.type = 'button'; b.title = title;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', fn);
  return b;
}
function buildTableCtx(c) {
  const bg = el('input'); bg.type = 'color'; bg.value = '#ffe8a3'; bg.title = 'Cor de fundo das células';
  bg.addEventListener('input', () => cellBg(bg.value));
  const lab = el('label', '', 'Fundo '); lab.append(bg);
  const st = el('select'); st.id = 'tstyle'; st.title = 'Estilo da tabela';
  TSTYLES.forEach(([v, t]) => st.append(new Option(t, v)));
  st.addEventListener('change', () => tableStyle(st.value));
  const al = el('select'); al.title = 'Alinhar texto da coluna';
  [['', 'Alinhar coluna'], ['left', 'Esquerda'], ['center', 'Centro'], ['right', 'Direita']].forEach(([v, t]) => al.append(new Option(t, v)));
  al.addEventListener('change', () => { colAlign(al.value); al.value = ''; });
  c.append(st, al, sep(), cbtn('+ Linha', 'Adicionar linha abaixo', addRow), cbtn('+ Coluna', 'Adicionar coluna à direita', addCol), sep(), lab,
    cbtn('Limpar cor', 'Remover cor das células', cellBgClear), sep(),
    cbtn('Mesclar', 'Mescla as células selecionadas (arraste o mouse sobre elas)', merge), cbtn('Dividir', 'Desfaz a mesclagem da célula', split), sep(),
    cbtn('↑ Linha', 'Mover linha para cima', () => moveRow(-1)), cbtn('↓ Linha', 'Mover linha para baixo', () => moveRow(1)),
    cbtn('← Coluna', 'Mover coluna para a esquerda', () => moveCol(-1)), cbtn('→ Coluna', 'Mover coluna para a direita', () => moveCol(1)), sep(),
    cbtn('Excluir linha', 'Excluir a linha da célula', delRow), cbtn('Excluir coluna', 'Excluir a coluna da célula', delCol),
    el('span', 'hint', 'Arraste sobre as células para selecionar'));
}
function buildCodeCtx(c) {
  const l = el('label', '', 'Linguagem do bloco '), s = el('select'); s.id = 'lang';
  LANGS.forEach(([v, t]) => s.append(new Option(t, v)));
  s.addEventListener('change', () => {
    const n = nodeAt(), pre = n && n.closest('pre'); if (!pre) return;
    let code = pre.querySelector('code');
    if (!code) { code = document.createElement('code'); code.textContent = pre.textContent; pre.replaceChildren(code); }
    s.value ? (code.className = 'language-' + s.value) : code.removeAttribute('class');
    S.dirty = true;
  });
  l.append(s); c.append(l);
}
function updateCtx() {
  const n = nodeAt();
  let type = '';
  if (n && $('#doc').contains(n)) type = n.closest('td,th') ? 'table' : n.closest('pre') ? 'code' : '';
  if (type !== S.ctx) {
    S.ctx = type;
    const c = $('#ctx'); c.hidden = !type; c.innerHTML = '';
    if (type === 'table') buildTableCtx(c); else if (type === 'code') buildCodeCtx(c);
  }
  if (type === 'table') {
    const t = n.closest('table'), s = $('#tstyle');
    if (s) s.value = (TSTYLES.find(([k]) => k && t.classList.contains(k)) || [''])[0];
  }
  if (type === 'code') {
    const code = n.closest('pre').querySelector('code'), m = (code && (code.className.match(/language-(\S+)/) || [])[1]) || '', s = $('#lang');
    if (s && ![...s.options].some((o) => o.value === m)) s.append(new Option(m, m));
    if (s) s.value = m;
  }
}
document.addEventListener('selectionchange', () => {
  if (!S.editing || S.source) return;
  const s = getSelection();
  if (!s.rangeCount) return;
  const r = s.getRangeAt(0);
  if ($('#doc').contains(r.commonAncestorContainer)) { S.range = r.cloneRange(); updateCtx(); updateBlock(); }
});
/* seleção de células por arraste */
$('#doc').addEventListener('mousedown', (e) => {
  if (!S.editing) return;
  clearSel();
  const c = e.target.closest && e.target.closest('td,th');
  S.anchor = c && e.button === 0 ? c : null;
});
$('#doc').addEventListener('mouseover', (e) => {
  if (!S.editing || !S.anchor || e.buttons !== 1) return;
  const c = e.target.closest('td,th');
  if (!c || c.closest('table') !== S.anchor.closest('table') || (c === S.anchor && !S.cellSel.length)) return;
  const g = grid(S.anchor.closest('table')), [r1, c1, r2, c2] = rectOf(g, [S.anchor, c]), set = new Set();
  for (let r = r1; r <= r2; r++) for (let k = c1; k <= c2; k++) if (g[r][k]) set.add(g[r][k]);
  $('#doc').querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
  set.forEach((x) => x.classList.add('sel'));
  S.cellSel = [...set];
  $('#doc').classList.add('selecting');
});
document.addEventListener('mouseup', () => { $('#doc').classList.remove('selecting'); S.anchor = null; });
$('#doc').addEventListener('dblclick', (e) => {
  const m = S.editing && e.target.closest('.math');
  if (m) mathPrompt(m.dataset.display === '1', m);
});

/* ---- ordenar tabela clicando no cabeçalho (modo leitura) ---- */
const numVal = (s) => (/^-?\d+([.,]\d+)?$/.test(s.replace(/\s/g, '')) ? Number(s.replace(/\s/g, '').replace(',', '.')) : null);
$('#doc').addEventListener('click', (e) => {
  if (S.editing) return;
  const th = e.target.closest('thead th'), t = th && th.closest('table');
  if (!t || t.querySelector('[colspan],[rowspan]') || !t.tBodies[0] || t.tBodies[0].rows.length < 2) return;
  const i = th.cellIndex, dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1, tb = t.tBodies[0];
  const val = (r) => (r.cells[i] ? r.cells[i].textContent.trim() : '');
  const coll = new Intl.Collator('pt', { numeric: true, sensitivity: 'base' });
  [...tb.rows].map((r, k) => [r, k]).sort((x, y) => {
    const a = val(x[0]), b = val(y[0]), na = numVal(a), nb = numVal(b);
    return dir * (na !== null && nb !== null ? na - nb : coll.compare(a, b)) || x[1] - y[1];
  }).forEach(([r]) => tb.append(r));
  t.querySelectorAll('thead th').forEach((x) => x.removeAttribute('aria-sort'));
  th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
});

/* ---- ciclo de edição ---- */
function enterEdit() {
  if (!S.page) return;
  S.editing = true; S.source = false; S.dirty = false; S.cellSel = []; S.ctx = ''; S.range = null;
  const d = $('#doc');
  d.innerHTML = S.page.html;
  d.contentEditable = 'true'; d.classList.add('editing');
  buildToolbar();
  d.focus();
  document.execCommand('defaultParagraphSeparator', false, 'p');
  document.execCommand('styleWithCSS', false, true);
}
function exitEditUI() {
  closeMenu();
  S.editing = false; S.source = false; S.dirty = false; S.cellSel = []; S.ctx = ''; S.range = null;
  const d = $('#doc');
  d.contentEditable = 'false'; d.classList.remove('editing', 'selecting'); d.hidden = false;
  $('#src').hidden = true; $('#ctx').hidden = true; $('#ctx').innerHTML = '';
}
async function toggleSource() {
  const d = $('#doc'), t = $('#src'), tools = $('#bar .tools');
  if (!S.source) {
    clearSel();
    t.value = S.dirty ? toMd(d) : S.page.raw;
    d.hidden = true; t.hidden = false; tools.hidden = true; $('#ctx').hidden = true; S.source = true; t.focus();
  } else {
    try { d.innerHTML = (await api('/api/render', json('POST', { md: t.value, dir: pageDir(S.path) }))).html; } catch (e) { return toast(e.message, true); }
    t.hidden = true; d.hidden = false; tools.hidden = false; S.source = false; S.ctx = '';
  }
  $('#srcBtn').textContent = S.source ? 'Visual' : 'Markdown';
}
async function save() {
  clearSel();
  const content = S.source ? $('#src').value : S.dirty ? toMd($('#doc')) : S.page.raw;
  try { await api('/api/page', json('PUT', { path: S.path, content })); } catch (e) { return toast(e.message, true); }
  toast('Salvo'); S.index = null;
  try { await loadTree(); await route(); } catch (e) { toast(e.message, true); }
}
$('#doc').addEventListener('input', () => (S.dirty = true));
$('#src').addEventListener('input', () => (S.dirty = true));
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && S.editing) { e.preventDefault(); save(); }
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !S.editing) { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') { $('#results').hidden = true; $('#q').blur(); closeMenu(); }
});

/* ---------- criar páginas/pastas (+) ---------- */
function openDialog(dir, section) {
  const f = $('#dlg form');
  f.ttl.value = ''; f.dataset.dir = dir || '';
  f.kind.value = section ? 'folder' : 'page';
  $('#kindRow').hidden = !!section;
  $('#dlg h3').textContent = section ? 'Nova pasta (seção)' : 'Nova página';
  $('#dlg').showModal(); f.ttl.focus();
}
$('#dlg form').addEventListener('submit', async (e) => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  e.preventDefault();
  const f = e.target;
  try {
    const r = await api('/api/page', json('POST', { dir: f.dataset.dir, title: f.ttl.value, kind: f.kind.value }));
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
  closeMenu();
  const a = e.target.closest('a');
  if (a && (!S.editing || !$('#doc').contains(a))) {
    const h = a.getAttribute('href') || '';
    if (h.startsWith(BASE + '/') && !h.startsWith(BASE + '/files/') && !e.ctrlKey && !e.metaKey && !a.target) { e.preventDefault(); R.hidden = true; $('#q').value = ''; go(h); return; }
  }
  if (a && S.editing && $('#doc').contains(a)) { e.preventDefault(); return; }
  if (e.target.classList && e.target.classList.contains('gadd')) { openDialog(e.target.dataset.dir); return; }
  const id = (e.target.closest('button') || {}).id;
  if (id === 'edit') enterEdit();
  else if (id === 'save') save();
  else if (id === 'cancel') { if (!S.dirty || confirm('Descartar alterações?')) route(); }
  else if (id === 'srcBtn') toggleSource();
  else if (id === 'add') openDialog($('#side').dataset.dir || '');
  else if (id === 'addSection') openDialog('', true);
  else if (id === 'theme') { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); }
  if (!e.target.closest('.search')) R.hidden = true;
});

(async () => {
  try { await loadTree(); await route(); }
  catch (e) { $('#doc').innerHTML = `<h1>Não foi possível carregar</h1><p>${esc(e.message)}</p>`; }
})();
