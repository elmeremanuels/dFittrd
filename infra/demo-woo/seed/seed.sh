#!/usr/bin/env bash
# Seeds woocommerce.<domain> (D41) from this Mac/CI over SSH: build work/, copy it to the server, then WP-CLI there.
#   infra/demo-woo/seed/seed.sh deploy@<server> [ssh options...]
# Idempotent. The admin password is generated once on the server (/opt/demo-woo/.admin, mode 600) and never printed.
set -euo pipefail
TARGET="${1:?usage: seed.sh user@host [ssh options]}"; shift
HERE="$(cd "$(dirname "$0")" && pwd)"
node "$HERE/build.mjs"
rsync -a --delete -e "ssh $*" "$HERE/../work/" "$TARGET:/opt/demo-woo/work/"
rsync -a -e "ssh $*" "$HERE/../docker-compose.yml" "$TARGET:/opt/demo-woo/"
ssh "$@" "$TARGET" bash /opt/demo-woo/work/remote.sh
