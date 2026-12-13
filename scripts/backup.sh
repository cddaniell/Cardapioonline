#!/usr/bin/env bash
# Cópia de segurança do banco: pg_dump compactado e criptografado (AES-256, senha em BACKUP_PASSPHRASE).
# Uso: DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/backup.sh arquivo-de-saida.sql.gz.enc
#
# As tabelas têm RLS forçado (nem o dono do banco vê os dados sem escopo). O dump roda com
# --enable-row-security e o escopo de plataforma (app.scope=platform), que libera todas as linhas
# só nesta conexão. Funciona em bancos gerenciados (Render, Neon), onde não há superusuário.
# No Supabase use o usuário cardapio_backup (ver docs/SUPABASE.md): o RLS libera a leitura para ele
# e o dump fica só no schema do sistema (`cardapio`), sem os schemas internos do Supabase.
# A senha nunca vai para a linha de comando (o openssl lê da variável de ambiente).
set -euo pipefail
out="${1:?informe o arquivo de saída}"
: "${DATABASE_URL:?defina DATABASE_URL}"
: "${BACKUP_PASSPHRASE:?defina BACKUP_PASSPHRASE}"
if [ "${#BACKUP_PASSPHRASE}" -lt 16 ]; then echo "BACKUP_PASSPHRASE precisa de pelo menos 16 caracteres" >&2; exit 1; fi
tmp="$out.parcial"
trap 'rm -f "$tmp"' EXIT
schema=$(psql "$DATABASE_URL" -Atc "SELECT current_schema()")
only=(); [ "$schema" = public ] || only=(--schema="$schema")
PGOPTIONS="-c app.scope=platform" pg_dump --enable-row-security --no-owner --no-privileges --format=plain "${only[@]}" "$DATABASE_URL" \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$tmp"
mv "$tmp" "$out"   # só existe arquivo final se o dump terminou sem erro
echo "backup criado: $out ($(du -h "$out" | cut -f1))"
