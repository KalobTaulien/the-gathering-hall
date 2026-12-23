#!/usr/bin/env bash
# Builds the hall here and publishes it to the server.
#   deploy/deploy.sh          publish the current code
#   deploy/deploy.sh --setup  also install or update the server's own configuration
# Restarting briefly disconnects anyone in the hall.
set -euo pipefail
cd "$(dirname "$0")/.."
host=${DEPLOY_HOST:-thegatheringhall}
app=/opt/gathering-hall

npm test
npm run build
ssh "$host" "mkdir -p $app && { command -v rsync >/dev/null || { apt-get update -q && apt-get install -y -q rsync; }; }"
rsync -rlptz --delete server shared config dist deploy package.json package-lock.json "$host:$app/"
if [[ ${1:-} == --setup ]]; then ssh "$host" "$app/deploy/setup.sh"; fi
ssh "$host" "set -e
  chown -R root:root $app && cd $app
  npm ci --omit=dev --no-audit --no-fund
  node server/setup-pins.js /etc/gathering-hall.env
  systemctl restart gathering-hall
  for attempt in \$(seq 20); do
    curl -fsS http://127.0.0.1:3000/api/health 2>/dev/null && echo && exit 0
    sleep 0.5
  done
  journalctl -u gathering-hall -n 30 --no-pager
  exit 1"
echo "Deployed."
