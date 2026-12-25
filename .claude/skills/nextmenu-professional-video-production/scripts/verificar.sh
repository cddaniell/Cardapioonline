#!/usr/bin/env bash
# Diz o que está pronto e o que falta, com o comando para resolver.
cd "$(dirname "$0")/../../../../video-studio" || exit 1
falta=0; ok() { echo "ok     $1"; }; ruim() { echo "FALTA  $1 -> $2"; falta=1; }
for p in node ffmpeg ffprobe git; do command -v $p >/dev/null && ok "$p" || ruim "$p" "instale o programa"; done
[ -d node_modules ] && ok "pacotes do vídeo" || ruim "pacotes do vídeo" "bash video-studio/instalar.sh"
[ -x audio/.venv/bin/python ] && ok "Python do áudio" || ruim "Python do áudio" "bash video-studio/instalar.sh"
[ -f audio/modelos/whisper-small/model.bin ] && ok "conferência da voz" || ruim "conferência da voz" "bash video-studio/instalar.sh"
c=$(curl -s -m 15 -o /dev/null -w '%{http_code}' ${GEMINI_API_KEY:+-H "x-goog-api-key: $GEMINI_API_KEY"} 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1')
[ "$c" = 200 ] && ok "voz oficial (chave do Google aceita)" || ruim "voz oficial (resposta $c)" "confira a chave: references/narracao.md"
[ -f public/gravacoes/gravacoes.json ] && ok "gravações do sistema" || ruim "gravações" "npm run gravar"
livre=$(df -Pm . | awk 'NR==2{print $4}'); [ "$livre" -gt 3000 ] && ok "disco: $livre MB livres" || ruim "disco" "libere espaço: $livre MB livres"
exit $falta
