#!/usr/bin/env bash
# Restaura uma cópia feita por scripts/backup.sh num banco VAZIO (nunca por cima do banco em uso).
# Uso: TARGET_DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/restore.sh arquivo.sql.gz.enc
# Confere antes que o arquivo abre com a senha e que o dump está completo; restaura numa transação só.
set -euo pipefail
in="${1:?informe o arquivo do backup}"
: "${TARGET_DATABASE_URL:?defina TARGET_DATABASE_URL (banco vazio de destino)}"
: "${BACKUP_PASSPHRASE:?defina BACKUP_PASSPHRASE}"
existing=$(psql "$TARGET_DATABASE_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('public', 'cardapio')")
if [ "$existing" != "0" ]; then echo "O banco de destino não está vazio ($existing tabelas). Restaure num banco novo." >&2; exit 1; fi
sql=$(mktemp); trap 'rm -f "$sql"' EXIT
if ! openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$in" 2>/dev/null | gunzip > "$sql" 2>/dev/null; then
  echo "Não foi possível abrir o backup: senha errada ou arquivo corrompido." >&2; exit 1
fi
if ! tail -n 5 "$sql" | grep -q 'PostgreSQL database dump complete'; then
  echo "Backup incompleto (o dump não terminou). Use outro arquivo." >&2; exit 1
fi
# Backup do Supabase: tabelas no schema `cardapio`, citext no schema `extensions`.
if grep -q '^CREATE SCHEMA cardapio;' "$sql"; then
  psql "$TARGET_DATABASE_URL" --set ON_ERROR_STOP=1 --quiet -c "CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions;" > /dev/null
fi
PGOPTIONS="-c app.scope=platform" psql --set ON_ERROR_STOP=1 --single-transaction --quiet "$TARGET_DATABASE_URL" < "$sql" > /dev/null
if grep -q '^CREATE SCHEMA cardapio;' "$sql"; then
  # Para as próximas conexões (conferência, uso) acharem as tabelas sem prefixo.
  psql "$TARGET_DATABASE_URL" --set ON_ERROR_STOP=1 --quiet -c "DO \$\$BEGIN EXECUTE format('ALTER DATABASE %I SET search_path = cardapio, extensions, public', current_database()); END\$\$" > /dev/null
fi
echo "restaurado com sucesso"
