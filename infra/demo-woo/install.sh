#!/usr/bin/env bash
# Sets up woocommerce.<domain> on the shared VPS (D41). Run as root, from this folder:
#   sudo ./install.sh --domain curtain.fit --email hello@curtain.fit
# Idempotent: keeps an existing .env, certificate and database.
set -euo pipefail
DOMAIN=""; EMAIL=""; DIR=/opt/demo-woo; OWNER=deploy
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --email) EMAIL="$2"; shift 2 ;;
    --dir) DIR="$2"; shift 2 ;;
    --user) OWNER="$2"; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
[ -n "$DOMAIN" ] && [ -n "$EMAIL" ] || { echo "usage: install.sh --domain <domain> --email <acme email>" >&2; exit 2; }
[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }
HOST="woocommerce.$DOMAIN"
SRC="$(cd "$(dirname "$0")" && pwd)"

install -d -o "$OWNER" -g "$OWNER" "$DIR" "$DIR/work" "$DIR/cache"
install -m 644 -o "$OWNER" -g "$OWNER" "$SRC/docker-compose.yml" "$SRC/uploads.ini" "$DIR/"
if [ ! -f "$DIR/.env" ]; then
  umask 077
  { echo "SHOP_HOST=$HOST"
    echo "WP_DB_PASSWORD=$(openssl rand -hex 24)"
    echo "WP_DB_ROOT_PASSWORD=$(openssl rand -hex 24)"; } > "$DIR/.env"
  chown "$OWNER:$OWNER" "$DIR/.env"; chmod 600 "$DIR/.env"
fi

install -d /var/www/acme
if [ ! -f "/etc/letsencrypt/live/$HOST/fullchain.pem" ]; then
  sed "s/__DOMAIN__/$DOMAIN/g" "$SRC/nginx/demo-woo-bootstrap.conf" > /etc/nginx/sites-available/demo-woo
  ln -sf /etc/nginx/sites-available/demo-woo /etc/nginx/sites-enabled/demo-woo
  nginx -t; systemctl reload nginx
  certbot certonly --webroot -w /var/www/acme -d "$HOST" --email "$EMAIL" --agree-tos --non-interactive \
    --deploy-hook "systemctl reload nginx"
fi
sed "s/__DOMAIN__/$DOMAIN/g" "$SRC/nginx/demo-woo.conf" > /etc/nginx/sites-available/demo-woo
ln -sf /etc/nginx/sites-available/demo-woo /etc/nginx/sites-enabled/demo-woo
nginx -t; systemctl reload nginx

cd "$DIR" && sudo -u "$OWNER" docker compose up -d
echo "ok: https://$HOST (then run seed.sh)"
