#!/usr/bin/env bash
# Prepara a máquina da Oracle (Ubuntu 22.04/24.04). Pode rodar quantas vezes quiser: só faz o que falta.
# Rodado pelo GitHub Actions (workflow "Publicar na Oracle") como root. Ver docs/ORACLE.md.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
BASE=/opt/cardapio
log() { echo "==> $*"; }

if ! command -v apt-get >/dev/null; then echo "Use uma máquina com Ubuntu (ver docs/ORACLE.md)." >&2; exit 1; fi

# 1. Docker e Compose (pacotes do próprio Ubuntu)
if ! docker compose version >/dev/null 2>&1; then
  log "Instalando Docker"
  apt-get update -q
  apt-get install -y -q docker.io docker-compose-v2 || apt-get install -y -q docker.io docker-compose-plugin
  systemctl enable --now docker
fi

# 2. Firewall da máquina: as imagens da Oracle bloqueiam tudo menos SSH. Libera 80 e 443 (HTTPS).
if command -v iptables >/dev/null; then
  for p in 80 443; do
    if ! iptables -C INPUT -p tcp --dport "$p" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; then
      log "Liberando a porta $p"
      iptables -I INPUT 1 -p tcp --dport "$p" -m conntrack --ctstate NEW -j ACCEPT
    fi
  done
  if ! iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null; then iptables -I INPUT 1 -p udp --dport 443 -j ACCEPT; fi
  if command -v netfilter-persistent >/dev/null; then netfilter-persistent save >/dev/null 2>&1 || true
  else apt-get install -y -q iptables-persistent >/dev/null 2>&1 && netfilter-persistent save >/dev/null 2>&1 || true; fi
fi

# 3. Memória extra (swap) para a compilação do site não faltar memória
if ! swapon --show | grep -q .; then
  log "Criando swap de 4 GB"
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 4. Atualizações de segurança automáticas
if ! dpkg -s unattended-upgrades >/dev/null 2>&1; then apt-get install -y -q unattended-upgrades >/dev/null; fi
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

# 5. Pastas e senhas do banco (geradas aqui, uma vez; nunca saem da máquina)
install -d -m 700 "$BASE/config" "$BASE/backups"
install -d -m 755 "$BASE/app"
if [ ! -f "$BASE/config/segredos.env" ]; then
  log "Gerando as senhas do banco"
  umask 077
  {
    echo "DB_PASSWORD=$(openssl rand -hex 24)"
    echo "DB_SUPER_PASSWORD=$(openssl rand -hex 24)"
  } > "$BASE/config/segredos.env"
fi

# Ajusta a memória do banco e do site ao tamanho da máquina
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$mem_mb" -ge 8000 ]; then sb=2GB; cache=6GB; node=3072
elif [ "$mem_mb" -ge 4000 ]; then sb=1GB; cache=2GB; node=1536
else sb=256MB; cache=512MB; node=512; fi
sed -i '/^PG_SHARED_BUFFERS=/d;/^PG_CACHE=/d;/^NODE_MEMORY_MB=/d' "$BASE/config/segredos.env"
printf 'PG_SHARED_BUFFERS=%s\nPG_CACHE=%s\nNODE_MEMORY_MB=%s\n' "$sb" "$cache" "$node" >> "$BASE/config/segredos.env"

# 6. Atalho: sudo cardapio ps | logs app | restart app ...
cat > /usr/local/bin/cardapio <<'SH'
#!/bin/sh
exec docker compose --env-file /opt/cardapio/config/segredos.env -f /opt/cardapio/app/deploy/oracle/docker-compose.yml "$@"
SH
chmod 755 /usr/local/bin/cardapio

# 7. Cópia de segurança local todo dia às 04:10 (guarda 7 dias). A cópia fora da máquina é feita pelo GitHub (backup.yml).
cat > /etc/cron.d/cardapio-backup <<'CRON'
10 4 * * * root /opt/cardapio/app/deploy/oracle/backup-local.sh >> /var/log/cardapio-backup.log 2>&1
CRON

log "Servidor pronto"
