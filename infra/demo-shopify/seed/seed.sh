#!/usr/bin/env bash
# Seeds the Shopify demo store (shopify.<domain>, D41) from this Mac over SSH: the WooCommerce demo's build (the same
# Printful products and photos), copied to the server, then seed.mjs there in a node container.
#   infra/demo-shopify/seed/seed.sh <handle>.myshopify.com deploy@<server> [ssh options...]
# The admin app's client id and secret stay on the server in /etc/curtain/demo-shopify.env (curtain-set-secret).
# Idempotent. The fit data (size chart, fabric) goes through the api afterwards: fit.sh.
set -euo pipefail
SHOP="${1:?usage: seed.sh <handle>.myshopify.com user@host [ssh options]}"; shift
TARGET="${1:?usage: seed.sh <handle>.myshopify.com user@host [ssh options]}"; shift
HERE="$(cd "$(dirname "$0")" && pwd)"
WOO="$HERE/../../demo-woo"
node "$WOO/seed/build.mjs"
ssh "$@" "$TARGET" 'sudo install -d -o deploy -g deploy /opt/demo-shopify /opt/demo-shopify/work /opt/demo-shopify/work/images /opt/demo-shopify/out'
rsync -a --delete -e "ssh $*" "$WOO/work/images/" "$TARGET:/opt/demo-shopify/work/images/"
rsync -a -e "ssh $*" "$WOO/work/products.json" "$HERE/seed.mjs" "$HERE/fit.mjs" "$TARGET:/opt/demo-shopify/work/"
ssh "$@" "$TARGET" "test -r /etc/curtain/demo-shopify.env || { echo 'missing /etc/curtain/demo-shopify.env (curtain-set-secret)'; exit 1; }
  docker run --rm --read-only --tmpfs /tmp --env-file /etc/curtain/demo-shopify.env -e SHOP='$SHOP' -e OUT_DIR=/out \
    -u \$(id -u):\$(id -g) -v /opt/demo-shopify/out:/out -v /opt/demo-shopify/work:/work:ro node:22-alpine node /work/seed.mjs"
