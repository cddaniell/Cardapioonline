#!/usr/bin/env bash
# Prepara o estúdio: dependências travadas, voz, legendas, navegador e skills. Pode rodar de novo sem estragar nada.
# Uso: bash video-studio/instalar.sh            tudo
#      bash video-studio/instalar.sh --voz      só o locutor NextMenu (Chatterbox)
#      bash video-studio/instalar.sh --skills   só as skills do Claude Code
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(dirname "$AQUI")"
falta() { echo "Falta $1. $2" >&2; exit 1; }
command -v git >/dev/null || falta git "Instale em https://git-scm.com"
command -v node >/dev/null || falta "Node.js 20.9 ou mais novo" "Instale a versão LTS em https://nodejs.org"

skills() {
  local tmp; tmp="$(mktemp -d)"
  node -e '
    const l=require(process.argv[1]).skills,r={};
    for(const [n,s] of Object.entries(l)) console.log([n,s.source,s.commit,require("path").posix.dirname(s.skillPath)].join("\t"));
  ' "$RAIZ/skills-lock.json" | while IFS=$'\t' read -r nome fonte commit caminho; do
    [[ "$nome" =~ ^[a-z0-9-]+$ && "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "Entrada inválida em skills-lock.json: $nome" >&2; exit 1; }
    destino="$RAIZ/.claude/skills/$nome"; [ -f "$destino/SKILL.md" ] && continue
    clone="$tmp/${fonte//\//_}"
    if [ ! -d "$clone" ]; then git init -q "$clone"; git -C "$clone" remote add origin "https://github.com/$fonte.git"; git -C "$clone" fetch -q --depth 1 origin "$commit" </dev/null; git -C "$clone" checkout -q FETCH_HEAD; fi
    mkdir -p "$destino"; (cd "$clone/$caminho" && tar --exclude=.git -cf - .) | tar -xf - -C "$destino"; echo "skill instalada: $nome"
  done
  rm -rf "$tmp"
}
# O locutor oficial fica num Python separado: usa outra versão de PyTorch. Se não couber neste computador, a reserva assume.
locutor() {
  cd "$AQUI/audio"
  local livre mem; livre=$(df -Pm . | awk 'NR==2{print $4}'); mem=$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo 2>/dev/null || echo 99999)
  if [ "$livre" -lt 12000 ] || [ "$mem" -lt 9000 ]; then echo "Pulando o locutor NextMenu: precisa de 12 GB de disco e 9 GB de memória. A narração usa a voz Faber."; return 0; fi
  command -v uv >/dev/null || { echo "Pulando o locutor NextMenu: falta o uv (https://docs.astral.sh/uv). A narração usa a voz Faber."; return 0; }
  [ -x .venv-chatterbox/bin/python ] || uv venv -q --python 3.11 .venv-chatterbox
  uv pip install -q --python .venv-chatterbox/bin/python -r requirements-chatterbox.lock
  .venv/bin/python -c 'import modelos as m; m.chatterbox()'
}
if [ "${1:-}" = "--skills" ]; then skills; exit 0; fi
if [ "${1:-}" = "--voz" ]; then locutor; exit 0; fi

for p in ffmpeg ffprobe; do command -v $p >/dev/null || falta $p "Linux: sudo apt install ffmpeg. Mac: brew install ffmpeg. Windows: use o WSL."; done
echo "1/5 Dependências do Node (versões travadas)"; (cd "$AQUI" && npm ci --no-audit --no-fund)
echo "2/5 Python isolado (versões e hashes travados)"
cd "$AQUI/audio"
if [ ! -x .venv/bin/python ]; then
  if command -v uv >/dev/null; then uv venv -q --python 3.12 .venv
  else PY="$(command -v python3.12 || command -v python3 || true)"; [ -n "$PY" ] || falta "Python 3.12" "Instale em https://python.org"; "$PY" -m venv .venv; fi
fi
if command -v uv >/dev/null; then uv pip install -q --python .venv/bin/python --require-hashes -r requirements.lock; else .venv/bin/python -m pip install -q --require-hashes -r requirements.lock; fi
echo "3/5 Modelos de voz e legenda (cerca de 800 MB na primeira vez)"
.venv/bin/python -c 'import modelos as m; [m.kokoro(a) for a in ("tokenizer.json","onnx/model.onnx","voices/pf_dora.bin","voices/pm_alex.bin","voices/pm_santa.bin")]; m.faber(); m.whisper()'
echo "4/5 Locutor NextMenu (cerca de 6 GB na primeira vez)"; (locutor)
echo "5/5 Navegador e skills"
ls /opt/pw-browsers/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell >/dev/null 2>&1 || (cd "$AQUI" && npx remotion browser ensure)
skills
echo "Pronto. Abra o estúdio com: cd video-studio && npm run interface"
