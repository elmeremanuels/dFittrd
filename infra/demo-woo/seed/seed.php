<?php
/**
 * WP-CLI seed of the Aalter Studio demo shop (D41): `wp eval-file /work/seed.php` with /work from build.mjs.
 * Idempotent: categories, the Size attribute, images and products are found again by slug, file and SKU
 * and updated in place. Curtain fit data goes through the plugin's own Sanitizer, like a save of the meta box.
 *
 * @package AalterStudio
 */

defined( 'ABSPATH' ) || exit;
require_once ABSPATH . 'wp-admin/includes/media.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/image.php';

$aalter_data = json_decode( (string) file_get_contents( '/work/products.json' ), true );
if ( ! is_array( $aalter_data ) ) {
	WP_CLI::error( 'no /work/products.json' );
}
if ( ! class_exists( '\Curtain\Sanitizer' ) ) {
	WP_CLI::error( 'activate the Curtain plugin first' );
}

// ---- categories --------------------------------------------------------------------------------
$aalter_cats = array();
foreach ( $aalter_data['categories'] as $aalter_i => $aalter_c ) {
	$aalter_t = get_term_by( 'slug', $aalter_c['slug'], 'product_cat' );
	$aalter_id = $aalter_t ? (int) $aalter_t->term_id : (int) wp_insert_term( $aalter_c['nl'], 'product_cat', array( 'slug' => $aalter_c['slug'] ) )['term_id'];
	wp_update_term( $aalter_id, 'product_cat', array( 'name' => $aalter_c['nl'] ) );
	update_term_meta( $aalter_id, '_aalter_en_name', $aalter_c['en'] );
	update_term_meta( $aalter_id, 'order', $aalter_i );
	$aalter_cats[ $aalter_c['slug'] ] = $aalter_id;
}

// ---- the Size attribute (pa_size, the plugin's size option) ---------------------------------------
if ( ! wc_attribute_taxonomy_id_by_name( 'pa_size' ) ) {
	$aalter_attr = wc_create_attribute( array( 'name' => 'Maat', 'slug' => 'size', 'type' => 'select', 'order_by' => 'menu_order', 'has_archives' => false ) );
	if ( is_wp_error( $aalter_attr ) ) {
		WP_CLI::error( $aalter_attr->get_error_message() );
	}
}
if ( ! taxonomy_exists( 'pa_size' ) ) {
	register_taxonomy( 'pa_size', array( 'product' ), array( 'hierarchical' => false ) );
}
$aalter_size_order = array( 'XS', 'S', 'M', 'L', 'XL', '26', '27', '28', '34', '36', '38', '40', '42', '44' );
$aalter_size_term  = static function ( string $label ) use ( $aalter_size_order ): int {
	$slug = sanitize_title( 'size-' . $label );
	$t    = get_term_by( 'slug', $slug, 'pa_size' );
	$id   = $t ? (int) $t->term_id : (int) wp_insert_term( $label, 'pa_size', array( 'slug' => $slug ) )['term_id'];
	$pos  = array_search( $label, $aalter_size_order, true );
	update_term_meta( $id, 'order', false === $pos ? 99 : $pos );
	return $id;
};

// ---- images ------------------------------------------------------------------------------------
$aalter_image = static function ( array $img ): int {
	$found = get_posts( array( 'post_type' => 'attachment', 'post_status' => 'inherit', 'meta_key' => '_aalter_file', 'meta_value' => $img['file'], 'fields' => 'ids', 'posts_per_page' => 1 ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	if ( $found ) {
		$id = (int) $found[0];
	} else {
		$tmp = wp_tempnam( $img['file'] );
		copy( '/work/images/' . $img['file'], $tmp );
		$id = media_handle_sideload( array( 'name' => $img['file'], 'tmp_name' => $tmp ), 0, $img['alt_nl'] );
		if ( is_wp_error( $id ) ) {
			WP_CLI::error( $img['file'] . ': ' . $id->get_error_message() );
		}
		update_post_meta( $id, '_aalter_file', $img['file'] );
	}
	update_post_meta( $id, '_wp_attachment_image_alt', $img['alt_nl'] );
	update_post_meta( $id, '_aalter_en_alt', $img['alt_en'] );
	return (int) $id;
};

// ---- products ----------------------------------------------------------------------------------
foreach ( $aalter_data['products'] as $p ) {
	$image_ids = array_map( $aalter_image, $p['images'] );
	$term_ids  = array();
	foreach ( $p['sizes'] as $s ) {
		$term_ids[ $s ] = $aalter_size_term( $s );
	}

	$existing = wc_get_product_id_by_sku( $p['sku'] );
	$product  = $existing ? wc_get_product( $existing ) : new WC_Product_Variable();
	if ( ! $product instanceof WC_Product_Variable ) {
		WP_CLI::error( $p['sku'] . ' exists but is not a variable product' );
	}
	$attribute = new WC_Product_Attribute();
	$attribute->set_id( wc_attribute_taxonomy_id_by_name( 'pa_size' ) );
	$attribute->set_name( 'pa_size' );
	$attribute->set_options( array_values( $term_ids ) );
	$attribute->set_visible( true );
	$attribute->set_variation( true );

	$product->set_name( $p['name_nl'] );
	$product->set_slug( sanitize_title( $p['name_en'] ) );
	$product->set_sku( $p['sku'] );
	$product->set_status( 'publish' );
	$product->set_catalog_visibility( 'visible' );
	$product->set_menu_order( (int) $p['order'] );
	$product->set_short_description( $p['excerpt_nl'] );
	$product->set_description( $p['content_nl'] );
	$product->set_category_ids( array( $aalter_cats[ $p['category']['slug'] ] ) );
	$product->set_attributes( array( $attribute ) );
	$product->set_image_id( $image_ids[0] );
	$product->set_gallery_image_ids( array_slice( $image_ids, 1 ) );
	$product->set_reviews_allowed( false );
	$id = $product->save();
	update_post_meta( $id, '_aalter_en_title', $p['name_en'] );
	update_post_meta( $id, '_aalter_en_excerpt', $p['excerpt_en'] );
	update_post_meta( $id, '_aalter_en_content', $p['content_en'] );

	// One variation per size; made-up stock 3–9.
	$by_size = array();
	foreach ( $product->get_children() as $child ) {
		$v = wc_get_product( $child );
		if ( $v ) {
			$by_size[ (string) $v->get_attribute( 'pa_size' ) ] = $v;
		}
	}
	foreach ( $p['sizes'] as $i => $s ) {
		$v = $by_size[ $s ] ?? new WC_Product_Variation();
		$v->set_parent_id( $id );
		$v->set_attributes( array( 'pa_size' => get_term( $term_ids[ $s ] )->slug ) );
		$v->set_regular_price( (string) $p['price'] );
		$v->set_sku( $p['sku'] . '-' . strtoupper( $s ) );
		$v->set_manage_stock( true );
		$v->set_stock_quantity( 3 + ( ( crc32( $p['sku'] . $s ) % 7 ) ) );
		$v->set_status( 'publish' );
		$v->save();
		unset( $by_size[ $s ] );
	}
	foreach ( $by_size as $gone ) {
		$gone->delete( true );
	}
	WC_Product_Variable::sync( $id );

	// Curtain fit data, exactly as the meta box saves it (Product_Meta::save without the nonce).
	$in                 = $p['curtain'];
	$in['flat_lay_id']  = $image_ids[0];
	$in['flat_lay_url'] = (string) wp_get_attachment_url( $image_ids[0] );
	$result             = \Curtain\Sanitizer::from_post( $in );
	foreach ( $result['meta'] as $key => $value ) {
		if ( null === $value ) {
			delete_post_meta( $id, $key );
		} else {
			update_post_meta( $id, $key, wp_slash( $value ) );
		}
	}
	if ( $result['chart']['errors'] || $result['errors'] ) {
		WP_CLI::warning( $p['sku'] . ': ' . wp_json_encode( array( $result['errors'], $result['chart']['errors'] ) ) );
	}
	\Curtain\Product_Meta::validate_and_store( $id );
	$issues = json_decode( (string) get_post_meta( $id, '_curtain_local_issues', true ), true );
	WP_CLI::line( sprintf( '%-26s #%d  %d sizes  %d images  local issues: %d', $p['sku'], $id, count( $p['sizes'] ), count( $image_ids ), is_array( $issues['issues'] ?? null ) ? count( $issues['issues'] ) : -1 ) );
}

// ---- pages, front page, menu -------------------------------------------------------------------
$aalter_pages = array(
	'shop'      => array( 'Collectie', 'Collection' ),
	'cart'      => array( 'Winkelmand', 'Bag' ),
	'checkout'  => array( 'Afrekenen', 'Checkout' ),
	'myaccount' => array( 'Mijn account', 'My account' ),
);
foreach ( $aalter_pages as $key => $titles ) {
	$pid = wc_get_page_id( $key );
	if ( $pid > 0 ) {
		wp_update_post( array( 'ID' => $pid, 'post_title' => $titles[0] ) );
		update_post_meta( $pid, '_aalter_en_title', $titles[1] );
	}
}
$home = get_page_by_path( 'home' );
$home_id = $home ? $home->ID : wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_title' => 'Home', 'post_name' => 'home' ) );
update_option( 'show_on_front', 'page' );
update_option( 'page_on_front', $home_id );

$menu = wp_get_nav_menu_object( 'Hoofdmenu' );
$menu_id = $menu ? (int) $menu->term_id : (int) wp_create_nav_menu( 'Hoofdmenu' );
foreach ( wp_get_nav_menu_items( $menu_id ) ?: array() as $item ) {
	wp_delete_post( $item->ID, true );
}
wp_update_nav_menu_item( $menu_id, 0, array( 'menu-item-object' => 'page', 'menu-item-object-id' => wc_get_page_id( 'shop' ), 'menu-item-type' => 'post_type', 'menu-item-status' => 'publish', 'menu-item-position' => 1 ) );
$pos = 2;
foreach ( $aalter_cats as $cat_id ) {
	wp_update_nav_menu_item( $menu_id, 0, array( 'menu-item-object' => 'product_cat', 'menu-item-object-id' => $cat_id, 'menu-item-type' => 'taxonomy', 'menu-item-status' => 'publish', 'menu-item-position' => $pos++ ) );
}
$locations                 = get_theme_mod( 'nav_menu_locations', array() );
$locations['primary']      = $menu_id;
$locations['handheld']     = $menu_id;
set_theme_mod( 'nav_menu_locations', $locations );
WP_CLI::success( count( $aalter_data['products'] ) . ' products seeded' );
