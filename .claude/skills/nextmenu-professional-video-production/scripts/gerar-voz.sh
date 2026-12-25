#!/usr/bin/env bash
# Uma fala avulsa na voz oficial, em WAV e MP3. Gasta um dos 10 pedidos grátis do dia. Uso: gerar-voz.sh "Texto" [estilo] [arquivo.wav]
set -euo pipefail
[ $# -ge 1 ] || { echo 'Uso: gerar-voz.sh "Texto" [publicitario|comercial|natural|institucional] [saida.wav]'; exit 1; }
saida="$(realpath -m "${3:-fala.wav}")"; cd "$(dirname "$0")/../../../../video-studio/audio"
exec .venv/bin/python voz.py --dizer "$1" --estilo "${2:-publicitario}" "$saida"
