# perfect-docs

Site de documentação **local** a partir de arquivos `.md`, com visual escuro, editor WYSIWYG, busca e criação de páginas pelo botão `+`.

## Uso rápido (só precisa do Node 18+)

Troque `SEU-USUARIO` pelo dono deste repositório no GitHub:

```bash
# criar um projeto novo e abrir no navegador
npx github:SEU-USUARIO/perfect-docs init meu-site --title "Meu Projeto"

# abrir docs de uma pasta existente (rode dentro do repo com .md)
npx github:SEU-USUARIO/perfect-docs
```

Nada é instalado globalmente. Para ter o comando fixo: `npm i -g github:SEU-USUARIO/perfect-docs` e usar `perfect-docs init meu-site`.

## Instalação (Linux / Codespaces)

```bash
unzip perfect-docs.zip && cd perfect-docs
npm install
npm link            # cria o comando global `perfect-docs`
```

## Uso (em qualquer repositório)

```bash
cd ~/meu-repo-de-notas
perfect-docs                 # usa a pasta atual
perfect-docs docs -p 5000    # outra pasta/porta
```

Abra o endereço impresso (no Codespaces, a porta é encaminhada automaticamente).

## Publicar no GitHub Pages (um comando)

Dentro do repositório que tem os `.md` (com `origin` apontando para o GitHub):

```bash
npx github:SEU-USUARIO/perfect-docs deploy
```

Gera o site estático (somente leitura), envia para o branch `gh-pages` e, se o `gh` estiver instalado, ativa o Pages sozinho. Caso contrário, ative uma vez em **Settings → Pages → Branch `gh-pages` / root**. O endereço sai no terminal: `https://USUARIO.github.io/REPO/`.

Opções: `--base /repo` (caminho do site; automático pelo nome do repo, vazio para `usuario.github.io`), `--branch`, `--message`. Para só gerar a pasta sem publicar: `perfect-docs build --out dist`.

## Como a estrutura vira site

- **Abas do topo** = pastas de 1º nível (+ `Home` para `.md` na raiz).
- **Menu lateral** = páginas da aba ativa; subpastas viram grupos.
- **Ordem**: prefixos numéricos (`01-`, `02-`) ou `order: 3` no frontmatter. `README.md`/`index.md` vêm primeiro.
- **Título da página**: frontmatter `title:`, senão o primeiro `# H1`, senão o nome do arquivo.
- **Config opcional** (`docs.config.json` na raiz): `title`, `github`, `tabs` (veja `docs.config.example.json`). Sem ele, título e GitHub vêm do `git remote`.

## Markdown avançado

- Centralizar: `<p align="center">Tabela 1 - Legenda</p>` (ou botão **Centralizar** no editor).
- Rodapé discreto: `<p align="center"><small>Fonte: ...</small></p>`
- Células mescladas: HTML com `colspan`/`rowspan` (no editor: **Mesclar →**, ou modo `</> Markdown`).
- Dentro de blocos HTML use `<b>`/`<i>` (Markdown não é interpretado ali).
- Imagens: `![alt](img/foto.png)` relativo ao `.md`.

## Segurança

Escuta só em `127.0.0.1` por padrão e só lê/escreve `.md` dentro da pasta apontada.

## Novo repositório com um comando

```bash
perfect-docs init meu-novo-repo --title "UnB - QuantumVR"
```
Cria a pasta, `docs.config.json`, `README.md`, uma página de exemplo, roda `git init` e abre o servidor (use `--no-start` para só criar). Arquivos existentes nunca são sobrescritos.