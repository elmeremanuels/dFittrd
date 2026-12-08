#!/usr/bin/env bash
# Runs on the server from /opt/demo-woo (seed.sh copies it in work/). WP-CLI in the compose `cli` service.
set -euo pipefail
cd /opt/demo-woo
set -a; . ./.env; set +a
wp() { docker compose run --rm -T cli wp "$@" </dev/null; }
sh_wp() { docker compose run --rm -T --entrypoint sh cli -c "$1" </dev/null; }

# Pinned downloads (same versions and sha256 as packages/woocommerce-plugin/e2e/stack.mjs).
mkdir -p cache
fetch() { # file url sha256
  [ -f "cache/$1" ] || curl -fsSL -o "cache/$1.part" "$2" && { [ -f "cache/$1" ] || mv "cache/$1.part" "cache/$1"; }
  echo "$3  cache/$1" | sha256sum -c --quiet || { echo "sha256 mismatch for $1" >&2; rm -f "cache/$1"; exit 1; }
}
fetch woocommerce.11.2.2.zip https://downloads.wordpress.org/plugin/woocommerce.11.2.2.zip a4746183efd951de5837396aad119f7cf508f06cb699ccb590a01cada4c44932
fetch storefront.4.6.2.zip https://downloads.wordpress.org/theme/storefront.4.6.2.zip 163b5bf217dad76a823432d8c01598ab3dc3f15cbdd69067b98f5a6ddf05c1c4

if ! wp core is-installed 2>/dev/null; then
  # Installed with a throwaway password, then the real one is set from .admin over stdin (never on a command line or in output).
  wp core install --url="https://$SHOP_HOST" --title="Aalter Studio" --admin_user=aalter --admin_email=hello@curtain.fit --skip-email --admin_password="$(openssl rand -hex 16)" >/dev/null
  rm -f .admin
fi
if [ ! -f .admin ]; then
  (umask 077; openssl rand -base64 24 | tr -d '\n' > .admin)
  docker compose run --rm -T cli wp eval '$p = trim( stream_get_contents( STDIN ) ); wp_set_password( $p, get_user_by( "login", "aalter" )->ID );' < .admin
fi
wp language core install nl_NL >/dev/null 2>&1 || true
wp site switch-language nl_NL
wp plugin delete akismet hello >/dev/null 2>&1 || true
wp plugin install /cache/woocommerce.11.2.2.zip --force --activate
wp theme install /cache/storefront.4.6.2.zip --force
wp language plugin install woocommerce nl_NL >/dev/null 2>&1 || true
wp language theme install storefront nl_NL >/dev/null 2>&1 || true
sh_wp 'set -e; t=/var/www/html/wp-content; rm -rf $t/themes/aalter-studio; cp -r /work/theme/aalter-studio $t/themes/; mkdir -p $t/mu-plugins; cp /work/mu-plugins/*.php $t/mu-plugins/'
wp theme activate aalter-studio
wp theme delete twentytwentythree twentytwentyfour twentytwentyfive >/dev/null 2>&1 || true
wp plugin install /work/curtain-woocommerce.zip --force --activate

wp option update blogdescription "Demowinkel — verzonnen producten, niets te koop"
wp option update blog_public 0
wp option update timezone_string Europe/Amsterdam
wp option update date_format "j F Y"
wp option update default_comment_status closed
wp rewrite structure '/%postname%/' >/dev/null
for kv in woocommerce_currency=EUR woocommerce_currency_pos=left_space woocommerce_price_decimal_sep=, woocommerce_price_thousand_sep=. \
  woocommerce_default_country=NL woocommerce_store_city=Amsterdam woocommerce_coming_soon=no woocommerce_store_pages_only=no \
  woocommerce_enable_reviews=no woocommerce_enable_coupons=no woocommerce_calc_taxes=no woocommerce_ship_to_countries=disabled \
  woocommerce_enable_guest_checkout=no woocommerce_enable_checkout_login_reminder=no woocommerce_allow_tracking=no \
  woocommerce_show_marketplace_suggestions=no woocommerce_analytics_enabled=no woocommerce_task_list_hidden=yes \
  woocommerce_task_list_complete=yes woocommerce_thumbnail_cropping=custom woocommerce_thumbnail_cropping_custom_width=4 \
  woocommerce_thumbnail_cropping_custom_height=5 woocommerce_single_image_width=900 woocommerce_thumbnail_image_width=600 \
  woocommerce_hide_out_of_stock_items=no woocommerce_feature_order_attribution_enabled=no; do
  wp option update "${kv%%=*}" "${kv#*=}" >/dev/null 2>&1 || echo "note: option ${kv%%=*} not changed"
done
wp option update woocommerce_onboarding_profile '{"skipped":true}' --format=json >/dev/null
wp post delete $(wp post list --post_type=post,page --name=hello-world,sample-page,voorbeeld-pagina,hallo-wereld --field=ID --format=ids 2>/dev/null) --force >/dev/null 2>&1 || true
wp eval-file /work/seed.php
wp media regenerate --yes --only-missing >/dev/null
wp rewrite flush --hard >/dev/null 2>&1 || wp rewrite flush
wp cache flush >/dev/null
echo "seeded https://$SHOP_HOST"
