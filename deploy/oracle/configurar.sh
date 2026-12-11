#!/usr/bin/env bash
# Recebe pela entrada padrão as variáveis do site (vindas dos segredos do GitHub) e grava em
# /opt/cardapio/config/app.env. Cuida da chave de criptografia: depois de criada, ela nunca muda
# (trocar a chave deixaria ilegíveis os dados já criptografados, como chaves Pix e WhatsApp das lojas).
set -euo pipefail
CFG=/opt/cardapio/config
umask 077
novo=$(mktemp)
trap 'rm -f "$novo"' EXIT
cat > "$novo"

chave_enviada=$(sed -n 's/^APP_ENCRYPTION_KEY=//p' "$novo" | head -1)
sed -i '/^APP_ENCRYPTION_KEY=/d' "$novo"
if [ -f "$CFG/chave" ]; then
  chave=$(cat "$CFG/chave")
  if [ -n "$chave_enviada" ] && [ "$chave_enviada" != "$chave" ]; then
    echo "ERRO: o segredo APP_ENCRYPTION_KEY do GitHub é diferente da chave já usada neste servidor." >&2
    echo "Os dados já gravados usam a chave do servidor. Apague o segredo no GitHub ou coloque a mesma chave." >&2
    exit 1
  fi
else
  chave=${chave_enviada:-$(openssl rand -hex 32)}
  printf '%s' "$chave" > "$CFG/chave"
fi
if [ "${#chave}" -lt 32 ]; then echo "ERRO: APP_ENCRYPTION_KEY precisa de pelo menos 32 caracteres." >&2; exit 1; fi

dominio=$(sed -n 's/^DOMAIN=//p' "$novo" | head -1)
if [ -z "$dominio" ]; then echo "ERRO: falta o domínio (segredo ORACLE_DOMAIN)." >&2; exit 1; fi
sed -i '/^DOMAIN=/d' "$novo"
sed -i '/^DOMAIN=/d' "$CFG/segredos.env"
echo "DOMAIN=$dominio" >> "$CFG/segredos.env"

{ cat "$novo"; echo "APP_ENCRYPTION_KEY=$chave"; } > "$CFG/app.env"
chmod 600 "$CFG/app.env"
echo "configuração gravada (domínio: $dominio)"
