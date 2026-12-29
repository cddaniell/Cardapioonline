#!/usr/bin/env bash
# Sobe um PostgreSQL descartável + o sistema local, cria a loja fictícia e captura as telas.
# Nada aqui toca em produção. Uso: bash capturas/capturar.sh          fotos das telas
#      bash capturas/capturar.sh gravar   gravações em movimento
set -euo pipefail
AQUI="$(cd "$(dirname "$0")/.." && pwd)"; RAIZ="$(cd "$AQUI/.." && pwd)"
PG="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"; DADOS=/var/tmp/nmpg-video; PORTA_PG=5545; PORTA=3105
como_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
limpar() { [ -n "${SITE:-}" ] && kill -- -"$SITE" 2>/dev/null; como_pg "$PG/pg_ctl -D $DADOS/data -m immediate stop" >/dev/null 2>&1; rm -rf "$DADOS"; }
trap limpar EXIT
rm -rf "$DADOS"; mkdir -p "$DADOS"; [ "$(id -u)" = 0 ] && chown postgres "$DADOS"
como_pg "$PG/initdb -D $DADOS/data -U postgres -A trust >/dev/null && $PG/pg_ctl -D $DADOS/data -o '-p $PORTA_PG -k $DADOS' -l $DADOS/log -w start >/dev/null"
psql -q -h localhost -p $PORTA_PG -U postgres -c "CREATE ROLE app_runtime LOGIN PASSWORD 'app'" -c "CREATE DATABASE cardapio_video OWNER app_runtime"
export DATABASE_URL="postgres://app_runtime:app@localhost:$PORTA_PG/cardapio_video" APP_ENCRYPTION_KEY=chave-local-video-com-mais-de-32-caracteres \
  APP_URL="http://localhost:$PORTA" BASE="http://localhost:$PORTA" MAIL_DRIVER=console WHATSAPP_GRAPH_URL=http://127.0.0.1:3198 NEXT_TELEMETRY_DISABLED=1 \
  ANTHROPIC_API_KEY=chave-falsa-local-0000000000 ANTHROPIC_BASE_URL=http://127.0.0.1:3199 WHATSAPP_AI_GROUP_MS=300
cd "$RAIZ"
npm run -s db:migrate >/dev/null
npx tsx video-studio/capturas/demo.ts
[ -f .next/BUILD_ID ] || npm run -s build >/dev/null
PORT=$PORTA setsid npx next start -p $PORTA >"$DADOS.site.log" 2>&1 & SITE=$!
for _ in $(seq 1 40); do curl -sf "$BASE/api/health" >/dev/null && break; sleep 0.5; done
if [ "${1:-}" = gravar ]; then npx tsx video-studio/capturas/gravar.ts; else npx tsx video-studio/capturas/capturar.ts; fi
