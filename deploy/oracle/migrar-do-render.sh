#!/usr/bin/env bash
# Copia os dados do banco do Render para o banco desta máquina. Só para a mudança, uma vez.
# Recebe o endereço do banco do Render pela entrada padrão (nunca na linha de comando).
# Só roda se o banco daqui ainda não tiver lojas (nunca apaga dados de verdade).
set -euo pipefail
read -r ORIGEM
[ -n "$ORIGEM" ] || { echo "Falta o endereço do banco do Render." >&2; exit 1; }
DB=cardapio-db-1
psql_su() { docker exec -i "$DB" psql -U postgres -v ON_ERROR_STOP=1 -At "$@"; }

lojas=$(psql_su -d cardapio -c "SELECT count(*) FROM stores" 2>/dev/null || echo 0)
if [ "$lojas" != "0" ]; then
  echo "ERRO: o banco deste servidor já tem $lojas loja(s). A cópia só é feita num banco novo." >&2
  exit 1
fi

q="SELECT (SELECT count(*) FROM stores)||'/'||(SELECT count(*) FROM orders)||'/'||(SELECT count(*) FROM products)||'/'||(SELECT count(*) FROM users)"
echo "==> Parando o site para a cópia"
docker stop cardapio-app-1 >/dev/null
trap 'docker start cardapio-app-1 >/dev/null || true' EXIT

echo "==> Recriando o banco vazio"
psql_su -d postgres -c "DROP DATABASE cardapio WITH (FORCE)" >/dev/null
psql_su -d postgres -c "CREATE DATABASE cardapio OWNER cardapio" >/dev/null
psql_su -d cardapio -c "CREATE EXTENSION IF NOT EXISTS citext; ALTER SCHEMA public OWNER TO cardapio" >/dev/null

echo "==> Copiando do Render"
dump=$(mktemp); trap 'rm -f "$dump"; docker start cardapio-app-1 >/dev/null || true' EXIT
docker exec -i -e PGOPTIONS='-c app.scope=platform' -e ORIGEM="$ORIGEM" "$DB" \
  sh -c 'pg_dump --enable-row-security --no-owner --no-privileges "$ORIGEM"' > "$dump"
tail -n 5 "$dump" | grep -q 'PostgreSQL database dump complete' || { echo "ERRO: a cópia do Render veio incompleta." >&2; exit 1; }
# Restaura como o papel do site (dono das tabelas), sem superusuário.
# (sem COMMENT ON EXTENSION: só o dono da extensão pode comentar, e ela já existe.)
sed -i '/^COMMENT ON EXTENSION/d' "$dump"
docker exec -i -e PGOPTIONS='-c app.scope=platform' "$DB" \
  psql -U cardapio -d cardapio -v ON_ERROR_STOP=1 --single-transaction --quiet < "$dump" > /dev/null

orig=$(docker exec -i -e PGOPTIONS='-c app.scope=platform' -e ORIGEM="$ORIGEM" "$DB" sh -c "psql \"\$ORIGEM\" -At -c \"$q\"")
aqui=$(psql_su -d cardapio -c "$q")
echo "lojas/pedidos/produtos/usuários — Render: $orig, aqui: $aqui"
[ "$orig" = "$aqui" ] || { echo "ERRO: as contagens não batem." >&2; exit 1; }
echo "==> Dados copiados"
