#!/usr/bin/env node
'use strict';
const path = require('path');
const fs = require('fs');
const cp = require('child_process');
const os = require('os');
const { start } = require('../src/server');
const { build } = require('../src/build');
const { Docs } = require('../src/docs');

const opt = { port: 4000, host: '127.0.0.1', open: true };
let dir = null;
const a = process.argv.slice(2);
let init = false, title = '', noStart = false, mode = 'serve';
let out = 'dist', base, branch = 'gh-pages', message = 'Deploy perfect-docs';
if (['init', 'build', 'deploy'].includes(a[0])) { mode = a.shift(); init = mode === 'init'; }
for (let i = 0; i < a.length; i++) {
  if (a[i] === '-p' || a[i] === '--port') opt.port = Number(a[++i]);
  else if (a[i] === '--host') opt.host = a[++i];
  else if (a[i] === '--no-open') opt.open = false;
  else if (a[i] === '--title') title = a[++i];
  else if (a[i] === '--out') out = a[++i];
  else if (a[i] === '--base') base = a[++i];
  else if (a[i] === '--branch') branch = a[++i];
  else if (a[i] === '--message') message = a[++i];
  else if (a[i] === '--no-start') noStart = true;
  else if (a[i] === '-h' || a[i] === '--help') {
    console.log(`perfect-docs init [pasta-do-repo] [--title "Nome"] [--no-start]   cria <repo>/docs e sobe o servidor\nperfect-docs build [pasta] [--out dist] [--base /repo]   gera site estático\nperfect-docs deploy [pasta] [--branch gh-pages] [--base /repo]   publica no GitHub Pages\nperfect-docs [pasta] [opções]\n\n  pasta         pasta com os .md (padrão: ./docs se existir, senão o diretório atual)\n  -p, --port    porta (padrão 4000)\n  --host        host (padrão 127.0.0.1; use 0.0.0.0 para expor na rede)\n  --no-open     não abrir o navegador`);
    process.exit(0);
  } else dir = a[i];
}
const isDir = (p) => fs.existsSync(p) && fs.statSync(p).isDirectory();
const repo = path.resolve(dir || '.');
// init cria tudo dentro de <repo>/docs; sem pasta explícita, usa ./docs se existir
const root = init ? path.join(repo, 'docs') : dir ? repo : isDir(path.join(repo, 'docs')) ? path.join(repo, 'docs') : repo;
if (init) scaffold(repo, root, title || path.basename(repo));
if (init && noStart) process.exit(0);
if (mode === 'build' || mode === 'deploy') { run(mode); process.exit(0); }
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  console.error('Pasta não encontrada: ' + root);
  process.exit(1);
}
start({ root, ...opt }).then(({ port }) => {
  const url = `http://localhost:${port}`;
  console.log(`\n  perfect-docs servindo ${root}\n  → ${url}\n`);
  if (process.env.CODESPACE_NAME) {
    console.log('  Codespaces: Ctrl/Cmd+clique no link acima, ou aba PORTAS → porta ' + port + ' → "Abrir no navegador".\n');
    // $BROWSER abre a porta encaminhada já autenticada (igual ao mkdocs serve)
    if (opt.open && process.env.BROWSER) cp.exec(`"${process.env.BROWSER}" ${url}`, () => {});
  } else if (opt.open) {
    const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
    cp.exec(`${cmd} ${url}`, () => {});
  }
});

function scaffold(repo, root, title) {
  fs.mkdirSync(root, { recursive: true });
  const put = (rel, txt) => {
    const f = path.join(root, rel);
    const shown = path.relative(repo, f) || rel;
    if (fs.existsSync(f)) return console.log('  = ' + shown + ' (já existe, mantido)');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, txt);
    console.log('  + ' + shown);
  };
  put('docs.config.json', JSON.stringify({ title }, null, 2) + '\n');
  put('README.md', `# ${title}\n\nBem-vindo! Use o **+** na barra lateral para criar páginas e **✎ Editar** para editar.\n`);
  put('01-introducao/01.01-resumo.md', `# Resumo\n\n## 1. Primeira seção\n\n<p align="center">Tabela 1 - Exemplo</p>\n\n| Nome | Autor | Data |\n|---|---|---|\n| Exemplo | Fulano | 2026 |\n\n<p align="center"><small>Fonte: Autoria própria</small></p>\n`);
  try { cp.execSync('git rev-parse --is-inside-work-tree', { cwd: repo, stdio: 'ignore' }); }
  catch (_) { try { cp.execSync('git init', { cwd: repo, stdio: 'ignore' }); console.log('  + git init'); } catch (_e) {} }
}

function run(m) {
  const docs = new Docs(root);
  const g = docs.git();
  const baseDir = base !== undefined ? base : g && !/\.github\.io$/i.test(g.name) ? '/' + g.name : '';
  if (m === 'build') {
    const r = build({ root, out, base: baseDir });
    return console.log(`\n  ${r.pages} páginas → ${path.resolve(out)} (base "${baseDir}")\n`);
  }
  let remote;
  try { remote = cp.execSync('git config --get remote.origin.url', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (_) {}
  if (!remote) { console.error('Nenhum remote "origin" encontrado. Rode: git remote add origin <url-do-repo>'); process.exit(1); }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perfect-docs-'));
  const r = build({ root, out: tmp, base: baseDir });
  const sh = (c, io = 'pipe') => cp.execSync(c, { cwd: tmp, stdio: io });
  sh(`git init -q -b ${branch}`); sh('git add -A');
  sh(`git -c user.name="perfect-docs" -c user.email="perfect-docs@users.noreply.github.com" commit -q -m ${JSON.stringify(message)}`);
  console.log(`  ${r.pages} páginas; enviando para ${branch}...`);
  try { sh(`git push -f ${JSON.stringify(remote)} ${branch}`, 'inherit'); }
  catch (e) { console.error('Falha no git push (verifique login/permissão no GitHub).'); process.exit(1); }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (g) {
    try { cp.execSync(`gh api -X POST repos/${g.repo}/pages -f "source[branch]=${branch}" -f "source[path]=/"`, { stdio: 'ignore' }); } catch (_) {}
    console.log(`\n  Publicado! https://${g.repo.split('/')[0].toLowerCase()}.github.io${baseDir}/\n  (se der 404: Settings → Pages → Source: branch ${branch}, pasta /root)\n`);
  } else console.log('\n  Publicado no branch ' + branch + '.');
}
