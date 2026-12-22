#!/usr/bin/env bash
# Prepares an Ubuntu 24.04 server. Run by deploy.sh --setup, as root. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt="apt-get -o DPkg::Lock::Timeout=300 -y -q"

if ! command -v caddy >/dev/null || ! command -v turnserver >/dev/null || ! command -v node >/dev/null; then
  $apt update
  $apt install curl gnupg ufw
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key |
    gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt \
    >/etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  $apt install nodejs caddy coturn
fi

# Settings and secrets live only on the server. Existing values are never overwritten.
env_file=/etc/gathering-hall.env
if [[ ! -f $env_file ]]; then
  (
    umask 077
    cat >$env_file <<ENV
APP_ORIGIN=https://165.245.226.167,https://thegatheringhall.kalob.io
TURN_URL=turn:165.245.226.167:3478?transport=udp,turn:165.245.226.167:3478?transport=tcp
TURN_SECRET=$(openssl rand -hex 32)
ZOOM_CLIENT_ID=
ZOOM_CLIENT_SECRET=
ENV
  )
fi
turn_secret=$(sed -n 's/^TURN_SECRET=//p' $env_file)

install -m 640 -o root -g turnserver /dev/null /etc/turnserver.conf
sed "s/__TURN_SECRET__/$turn_secret/" turnserver.conf >/etc/turnserver.conf
install -m 644 gathering-hall.service /etc/systemd/system/gathering-hall.service
caddy validate --config Caddyfile --adapter caddyfile
install -m 644 Caddyfile /etc/caddy/Caddyfile

ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443
ufw allow 3478
ufw allow 49152:65535/udp
ufw --force enable

systemctl daemon-reload
systemctl enable gathering-hall caddy coturn
systemctl restart coturn
systemctl reload-or-restart caddy
