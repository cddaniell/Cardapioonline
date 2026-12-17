#!/usr/bin/env bash
# Cópia de segurança do banco: pg_dump compactado e criptografado (AES-256, senha em BACKUP_PASSPHRASE).
# Uso: DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/backup.sh arquivo-de-saida.sql.gz.enc
#
# As tabelas têm RLS forçado (nem o dono do banco vê os dados sem escopo). O dump roda com
# --enable-row-security e o escopo de plataforma (app.scope=platform), que libera todas as linhas
# só nesta conexão. Funciona em bancos gerenciados (Render, Neon), onde não há superusuário.
# A senha nunca vai para a linha de comando (o openssl lê da variável de ambiente).
# BACKUP_SCHEMA (opcional): copia só esse schema. No Supabase as tabelas ficam em "cardapio" e o
# papel de backup não enxerga os schemas internos do Supabase (auth, storage...).
set -euo pipefail
out="${1:?informe o arquivo de saída}"
: "${DATABASE_URL:?defina DATABASE_URL}"
: "${BACKUP_PASSPHRASE:?defina BACKUP_PASSPHRASE}"
if [ "${#BACKUP_PASSPHRASE}" -lt 16 ]; then echo "BACKUP_PASSPHRASE precisa de pelo menos 16 caracteres" >&2; exit 1; fi
# Trava: a conexão precisa enxergar as linhas de todas as lojas. Poolers como o do Supabase descartam
# o PGOPTIONS; nesse caso o usuário de backup precisa de BYPASSRLS (só leitura). Sem isso o dump sairia
# com as tabelas das lojas vazias.
ve_tudo=$(PGOPTIONS="-c app.scope=platform" psql "$DATABASE_URL" -Atc \
  "SELECT current_setting('app.scope', true) IS NOT DISTINCT FROM 'platform' OR (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user)")
if [ "$ve_tudo" != t ]; then
  echo "A conexão não enxerga todas as lojas (o escopo de plataforma não chegou ao banco e o usuário não tem BYPASSRLS). Ver docs/BACKUP.md." >&2
  exit 1
fi
schema_args=()
if [ -n "${BACKUP_SCHEMA:-}" ]; then schema_args=(--schema="$BACKUP_SCHEMA"); fi
tmp="$out.parcial"
trap 'rm -f "$tmp"' EXIT
PGOPTIONS="-c app.scope=platform" pg_dump --enable-row-security --no-owner --no-privileges --format=plain "${schema_args[@]}" "$DATABASE_URL" \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$tmp"
mv "$tmp" "$out"   # só existe arquivo final se o dump terminou sem erro
echo "backup criado: $out ($(du -h "$out" | cut -f1))"
