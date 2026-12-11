#!/usr/bin/env bash
# Troca o código pelo que acabou de chegar em /opt/cardapio/app.novo, compila e reinicia o site.
# Enquanto compila, o site antigo continua no ar. Se a compilação falhar, nada muda.
set -euo pipefail
BASE=/opt/cardapio
cd "$BASE"
[ -d app.novo ] || { echo "Código novo não encontrado em $BASE/app.novo" >&2; exit 1; }
chmod +x app.novo/deploy/oracle/*.sh app.novo/deploy/oracle/initdb/*.sh
compose() { docker compose --env-file "$BASE/config/segredos.env" -f "$1/deploy/oracle/docker-compose.yml" "${@:2}"; }

echo "==> Compilando (o site atual continua no ar)"
compose "$BASE/app.novo" build app

rm -rf app.anterior
if [ -d app ] && [ -n "$(ls -A app 2>/dev/null)" ]; then mv app app.anterior; else rm -rf app; fi
mv app.novo app

# Configuração do HTTPS: copiada no mesmo arquivo (o contêiner do Caddy continua vendo a versão nova).
caddy_mudou=0
if ! cmp -s app/deploy/oracle/Caddyfile config/Caddyfile; then
  [ -f config/Caddyfile ] || touch config/Caddyfile
  cat app/deploy/oracle/Caddyfile > config/Caddyfile
  caddy_mudou=1
fi

echo "==> Reiniciando"
compose "$BASE/app" up -d --remove-orphans
if [ "$caddy_mudou" = 1 ] && docker ps -q -f name=cardapio-caddy-1 | grep -q .; then
  docker exec cardapio-caddy-1 caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || docker restart cardapio-caddy-1 >/dev/null
fi
for i in $(seq 1 60); do
  st=$(docker inspect -f '{{.State.Health.Status}}' cardapio-app-1 2>/dev/null || echo "?")
  [ "$st" = healthy ] && break
  sleep 3
done
if [ "$st" != healthy ]; then
  echo "ERRO: o site não ficou saudável. Últimas linhas:" >&2
  docker logs --tail 60 cardapio-app-1 >&2 || true
  exit 1
fi
docker image prune -f >/dev/null
echo "==> Site no ar"
