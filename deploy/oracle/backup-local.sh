#!/usr/bin/env bash
# Cópia local diária do banco (guarda os últimos 7 dias em /opt/cardapio/backups).
# É a primeira linha de defesa; a cópia fora da máquina, criptografada, é feita pelo GitHub (backup.yml).
set -euo pipefail
dir=/opt/cardapio/backups
umask 077
arq="$dir/cardapio-$(date -u +%Y-%m-%dT%H%MZ).sql.gz"
docker exec cardapio-db-1 pg_dump -U postgres --no-owner --no-privileges cardapio | gzip -9 > "$arq.parcial"
mv "$arq.parcial" "$arq"
find "$dir" -name 'cardapio-*.sql.gz' -mtime +7 -delete
echo "$(date -u +%FT%TZ) backup local: $arq ($(du -h "$arq" | cut -f1))"
