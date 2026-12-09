#!/usr/bin/env bash
# Put Curtain behind nginx on a VPS shared with other sites (D40, docs/DEPLOY.md "A server shared with other sites").
# Run as root on the server, from a checkout or a copy of infra/shared-edge/, AFTER scripts/deploy-bootstrap.sh:
#
#   sudo infra/shared-edge/install.sh --domain curtain.fit
#
# Options:
#   --domain <domain>   the bare domain (required), as in the deploy's DOMAIN variable
#   --dir <path>        Curtain's install directory (default /opt/curtain)
#   --user <name>       the deploy user (default deploy)
#
# It installs nginx with its stream module, routes :443 by TLS name (Curtain's api/app hosts to Caddy on
# 127.0.0.1:9443, every other name to nginx's own https sites on 127.0.0.1:8443), proxies port 80 of
# api/app.<domain> to Caddy on 127.0.0.1:9080, and places the compose override and the Caddy edge options
# in <dir>/infra. nginx is checked before it is reloaded. Re-running is safe.
set -euo pipefail

DOMAIN=""
APP_DIR="/opt/curtain"
DEPLOY_USER="deploy"
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --dir) APP_DIR="$2"; shift 2 ;;
    --user) DEPLOY_USER="$2"; shift 2 ;;
    *) echo "shared-edge: unknown argument $1" >&2; exit 2 ;;
  esac
done
[ "$(id -u)" = 0 ] || { echo "shared-edge: run as root" >&2; exit 1; }
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || { echo "shared-edge: --domain must be a bare domain like curtain.fit" >&2; exit 2; }
[ -d "$APP_DIR/infra" ] || { echo "shared-edge: $APP_DIR/infra missing (run scripts/deploy-bootstrap.sh first)" >&2; exit 1; }
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
step() { printf '\n== %s\n' "$*"; }

step "nginx with the stream module"
export DEBIAN_FRONTEND=noninteractive
dpkg -s nginx >/dev/null 2>&1 && dpkg -s libnginx-mod-stream >/dev/null 2>&1 || {
  apt-get update -q
  apt-get install -yq nginx libnginx-mod-stream
}

step "stream router on :443"
install -d -m 755 /etc/nginx/stream.d
sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/nginx/stream-edge.conf" > /etc/nginx/stream.d/edge.conf
if ! grep -q 'include /etc/nginx/stream.d/\*.conf;' /etc/nginx/nginx.conf; then
  cp /etc/nginx/nginx.conf "/etc/nginx/nginx.conf.bak-$(date -u +%Y%m%d%H%M%S)"
  printf '\n# Shared-server edge (Curtain D40): route :443 by TLS name.\nstream {\n    include /etc/nginx/stream.d/*.conf;\n}\n' >> /etc/nginx/nginx.conf
fi

step "default https and http servers"
install -m 644 "$HERE/nginx/edge-default.conf" /etc/nginx/conf.d/edge-default.conf
# The packaged default site also claims `listen 80 default_server`; edge-default.conf replaces it.
rm -f /etc/nginx/sites-enabled/default

step "port 80 of api.$DOMAIN and app.$DOMAIN → Caddy"
sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/nginx/curtain-http.conf" > /etc/nginx/sites-available/curtain-http
ln -sfn /etc/nginx/sites-available/curtain-http /etc/nginx/sites-enabled/curtain-http

step "compose override and Caddy edge options in $APP_DIR/infra"
install -m 644 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HERE/docker-compose.override.yml" "$APP_DIR/infra/docker-compose.override.yml"
install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR/infra/edge.d"
install -m 644 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HERE/edge.d/proxy-protocol.caddy" "$APP_DIR/infra/edge.d/proxy-protocol.caddy"

step "check and reload nginx"
nginx -t
systemctl enable --now nginx >/dev/null
systemctl reload nginx

step "done"
echo "nginx routes api.$DOMAIN and app.$DOMAIN to Caddy (127.0.0.1:9080 / :9443); other https sites listen on 127.0.0.1:8443 ssl proxy_protocol."
echo "If Curtain is already running, recreate Caddy once so it picks up the override: cd $APP_DIR/infra && docker compose -p curtain up -d --force-recreate caddy"
