# perfect-docs

> Edit Markdown docs visually on localhost straight to `.md` files, deploys to GitHub Pages.

Site de documentação **local** a partir de arquivos `.md`: tema escuro, abas, menu lateral, *Table of contents*, busca, editor WYSIWYG e criação de páginas pelo botão `+`. Publica um site estático no GitHub Pages com um comando.

## Requisitos

| Item | Versão | Para quê |
|---|---|---|
| **Node.js** | 18 ou mais novo | executa o programa |
| **npm** | vem com o Node | baixa as dependências |
| **git** | qualquer | `init`, `deploy` e clonar o repositório |
| **gh** (GitHub CLI) | opcional | ativa o GitHub Pages automaticamente no `deploy` |

Sistemas: Linux, macOS, Codespaces e Windows via WSL. As dependências (`markdown-it`, `highlight.js`, `turndown`, `turndown-plugin-gfm`) são instaladas sozinhas.

## Instalação

### Opção A — sem instalar nada (recomendada)

```bash
npx github:bolzanMGB/2026.2-Perfect-Docs init --title "Meu Projeto"
```

### Opção B — clonar e instalar o comando `perfect-docs`

```bash
git clone https://github.com/bolzanMGB/2026.2-Perfect-Docs.git perfect-docs
cd perfect-docs
./install.sh
```

O `install.sh` confere os requisitos, instala as dependências e cria o comando global. Para atualizar depois: `git pull && ./install.sh`.

## Novo repositório com um comando

```bash
mkdir meu-projeto && cd meu-projeto
perfect-docs init --title "UnB - QuantumVR"      # ou: npx github:bolzanMGB/2026.2-Perfect-Docs init ...
```

Roda `git init` (se ainda não for um repositório) e cria **tudo dentro de `docs/`**, sem tocar no resto do repo:

```
meu-projeto/
└── docs/
    ├── docs.config.json          # opcional: título, link do GitHub, abas
    ├── README.md                 # aba "Home"
    └── 01-introducao/
        └── 01-resumo.md          # cada pasta de 1º nível vira uma aba
```

Use `--no-start` para só criar a estrutura. Arquivos existentes nunca são sobrescritos.

## Uso

Dentro do repositório (usa `./docs` se existir, senão a pasta atual):

```bash
perfect-docs                       # abre o editor em http://localhost:4000
perfect-docs outra-pasta -p 5000   # pasta e porta explícitas
perfect-docs deploy                # publica no GitHub Pages
perfect-docs build --out dist      # só gera o site estático
```

Sem instalar, troque `perfect-docs` por `npx github:bolzanMGB/2026.2-Perfect-Docs`.

### Publicar no GitHub Pages

```bash
perfect-docs deploy
```

Gera o site estático (somente leitura), envia para o branch `gh-pages` e, se o `gh` estiver instalado, ativa o Pages sozinho. Caso contrário, ative uma vez em **Settings → Pages → Branch `gh-pages` / root**. O endereço sai no terminal: `https://USUARIO.github.io/REPO/`.

Opções: `--base /repo` (automático pelo nome do repo; vazio para `usuario.github.io`), `--branch`, `--message`.

## Como a estrutura vira site

- **Abas do topo** = pastas de 1º nível (+ `Home` para `.md` na raiz de `docs/`).
- **Menu lateral** = páginas da aba ativa; subpastas viram grupos.
- **Ordem**: prefixos numéricos (`01-`, `02-`) ou `order: 3` no frontmatter. `README.md`/`index.md` vêm primeiro.
- **Título da página**: frontmatter `title:`, senão o primeiro `# H1`, senão o nome do arquivo.
- **Config opcional** (`docs.config.json`): `title`, `github`, `tabs` (veja `docs.config.example.json`). Sem ele, título e GitHub vêm do `git remote`.

## Markdown avançado

- Centralizar: `<p align="center">Tabela 1 - Legenda</p>` (ou o botão **Centralizar** no editor).
- Rodapé discreto: `<p align="center"><small>Fonte: ...</small></p>`
- Células mescladas: HTML com `colspan`/`rowspan` (no editor: **Mesclar →**, ou o modo `</> Markdown`).
- Dentro de blocos HTML use `<b>`/`<i>` (Markdown não é interpretado ali).
- Imagens: `![alt](img/foto.png)` relativo ao `.md`.

## Codespaces

O servidor imprime `http://localhost:4000`. Ctrl/Cmd+clique no link (ou aba **PORTAS** → porta 4000 → **Abrir no navegador**), igual ao `mkdocs serve`. Não copie o endereço `app.github.dev` para outro navegador: portas privadas só abrem autenticadas e, sem login, dão 404. O processo precisa continuar rodando no terminal.

## Problemas comuns

| Sintoma | Solução |
|---|---|
| `EACCES` ao instalar | o `install.sh` já cai para `~/.local/bin`; adicione-o ao `PATH` |
| `perfect-docs: command not found` | abra um novo terminal ou ajuste o `PATH` como o instalador indicou |
| 404 no endereço `app.github.dev` | abra pelo link `localhost` do terminal ou pela aba **PORTAS**; confirme que o servidor ainda está rodando |
| Porta ocupada | o programa tenta a próxima porta; ou use `-p 5000` |
| `Node ... é antigo` | atualize para o Node 18+ (`nvm install --lts`) |
| `deploy` falha no push | confira `git remote -v` e seu login no GitHub |
| Site publicado dá 404 | **Settings → Pages → Branch `gh-pages` / root** |

## Segurança

Escuta só em `127.0.0.1` por padrão e só lê/escreve `.md` dentro da pasta apontada. O site publicado no Pages é somente leitura.

## Licença

MIT
