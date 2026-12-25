#!/usr/bin/env bash
# Diz o que está pronto e o que falta, com o comando para resolver.
cd "$(dirname "$0")/../../../../video-studio" || exit 1
falta=0; ok() { echo "ok     $1"; }; ruim() { echo "FALTA  $1 -> $2"; falta=1; }
for p in node ffmpeg ffprobe git; do command -v $p >/dev/null && ok "$p" || ruim "$p" "instale o programa"; done
[ -d node_modules ] && ok "pacotes do vídeo" || ruim "pacotes do vídeo" "bash video-studio/instalar.sh"
[ -x audio/.venv/bin/python ] && ok "Python do áudio" || ruim "Python do áudio" "bash video-studio/instalar.sh"
[ -f audio/modelos/chatterbox-ptbr/t3_pt_br.safetensors ] && [ -x audio/.venv-chatterbox/bin/python ] && ok "locutor NextMenu (Chatterbox)" || echo "aviso  sem o locutor NextMenu, a narração usa a voz de reserva -> bash video-studio/instalar.sh --voz"
[ -f public/gravacoes/gravacoes.json ] && ok "gravações do sistema" || ruim "gravações" "npm run gravar"
livre=$(df -Pm . | awk 'NR==2{print $4}'); [ "$livre" -gt 3000 ] && ok "disco: $livre MB livres" || ruim "disco" "libere espaço: $livre MB livres"
mem=$(free -m 2>/dev/null | awk 'NR==2{print $7}'); [ -z "$mem" ] || { [ "$mem" -gt 6000 ] && ok "memória: $mem MB livres" || echo "aviso  pouca memória livre ($mem MB): o locutor NextMenu pede 6 GB"; }
exit $falta
