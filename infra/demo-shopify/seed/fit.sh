#!/usr/bin/env bash
# Writes the fit data of the Shopify demo store's products through the api (fit.mjs in the api container).
# Run after seed.sh, and after the Curtain app was opened once in the store's admin (that installs the shop in the api).
#   infra/demo-shopify/seed/fit.sh deploy@<server> [ssh options...]
set -euo pipefail
TARGET="${1:?usage: fit.sh user@host [ssh options]}"; shift
HERE="$(cd "$(dirname "$0")" && pwd)"
rsync -a -e "ssh $*" "$HERE/fit.mjs" "$TARGET:/opt/demo-shopify/work/"
ssh "$@" "$TARGET" 'set -e; cd /opt/demo-shopify
  node_json() { docker run --rm -i -v /opt/demo-shopify:/d:ro node:22-alpine node -e "$1"; }
  node_json "const m=require(\"/d/out/products-map.json\"),p=require(\"/d/work/products.json\");
    console.log(JSON.stringify({shop:m.shop,products:p.products.filter(x=>m.ids[x.id]).map(x=>({id:m.ids[x.id],handle:x.id,curtain:x.curtain}))}))" \
  | (cd /opt/curtain/infra && docker compose exec -T api node --input-type=module -e "$(cat /opt/demo-shopify/work/fit.mjs)")'
