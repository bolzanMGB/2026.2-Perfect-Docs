#!/usr/bin/env bash
# Instala o perfect-docs a partir de um clone do repositório (Linux, macOS, Codespaces, WSL).
set -e
cd "$(dirname "$0")"

need() { command -v "$1" >/dev/null 2>&1 || { echo "✗ '$1' não encontrado. $2"; exit 1; }; }
need node "Instale o Node.js 18+ (https://nodejs.org ou: nvm install --lts)."
need npm  "O npm acompanha o Node.js."
need git  "Instale o git (https://git-scm.com)."

major=$(node -p "process.versions.node.split('.')[0]")
if [ "$major" -lt 18 ]; then
  echo "✗ Node $(node -v) é antigo demais; o perfect-docs precisa do Node 18 ou mais novo."
  exit 1
fi
echo "✓ node $(node -v) | npm $(npm -v) | $(git --version)"

echo "→ instalando dependências..."
npm install --no-audit --no-fund --silent
chmod +x bin/cli.js

echo "→ criando o comando 'perfect-docs'..."
if npm link --silent >/dev/null 2>&1; then
  echo "✓ comando global instalado (npm link)"
else
  # sem permissão para o prefixo global do npm: usa ~/.local/bin
  mkdir -p "$HOME/.local/bin"
  ln -sf "$PWD/bin/cli.js" "$HOME/.local/bin/perfect-docs"
  echo "✓ comando criado em ~/.local/bin/perfect-docs"
  case ":$PATH:" in
    *":$HOME/.local/bin:"*) ;;
    *) echo "⚠ adicione ao PATH (e ao ~/.bashrc):  export PATH=\"\$HOME/.local/bin:\$PATH\"" ;;
  esac
fi

echo
echo "Pronto! Teste com:  perfect-docs --help"
echo "Novo projeto:       mkdir meu-projeto && cd meu-projeto && perfect-docs init --title \"Meu Projeto\""
