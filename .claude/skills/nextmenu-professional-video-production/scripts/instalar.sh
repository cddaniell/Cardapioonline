#!/usr/bin/env bash
# Instala tudo: Node, Python, vozes, legenda, navegador e skills de apoio. Pode rodar de novo.
set -euo pipefail
exec bash "$(cd "$(dirname "$0")/../../../.." && pwd)/video-studio/instalar.sh" "$@"
