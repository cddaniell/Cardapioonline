#!/usr/bin/env bash
# Uma fala avulsa em WAV e MP3. Uso: gerar-voz.sh "Texto" [voz] [estilo] [arquivo.wav]
set -euo pipefail
[ $# -ge 1 ] || { echo 'Uso: gerar-voz.sh "Texto" [nextmenu|nextmenu-ela|faber|dora] [publicitario|comercial|natural|institucional] [saida.wav]'; exit 1; }
saida="$(realpath -m "${4:-fala.wav}")"; cd "$(dirname "$0")/../../../../video-studio/audio"
exec .venv/bin/python voz.py --dizer "$1" --voz "${2:-nextmenu}" --estilo "${3:-publicitario}" "$saida"
