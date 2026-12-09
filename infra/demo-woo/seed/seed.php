<?php
/**
 * WP-CLI seed of the Aalter Studio demo shop (D41): `wp eval-file /work/seed.php` with /work from build.mjs.
 * 12 real Printful pieces with colour × size variations and Printful's photos. Idempotent: categories, the
 * attributes, images and products are found again by slug, file and SKU and updated in place; products that are no
 * longer in products.json are deleted. Curtain fit data goes through the plugin's own Sanitizer, like a save of the
 * meta box.
 *
 * @package AalterStudio
 */

defined( 'ABSPATH' ) || exit;
require_once ABSPATH . 'wp-admin/includes/media.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/image.php';

$data = json_decode( (string) file_get_contents( '/work/products.json' ), true );
if ( ! is_array( $data ) ) {
	WP_CLI::error( 'no /work/products.json' );
}
if ( ! class_exists( '\Curtain\Sanitizer' ) ) {
	WP_CLI::error( 'activate the Curtain plugin first' );
}

// ---- categories --------------------------------------------------------------------------------
$cats = array();
foreach ( $data['categories'] as $i => $c ) {
	$t  = get_term_by( 'slug', $c['slug'], 'product_cat' );
	$id = $t ? (int) $t->term_id : (int) wp_insert_term( $c['nl'], 'product_cat', array( 'slug' => $c['slug'] ) )['term_id'];
	wp_update_term( $id, 'product_cat', array( 'name' => $c['nl'] ) );
	update_term_meta( $id, '_aalter_en_name', $c['en'] );
	update_term_meta( $id, 'order', $i );
	$cats[ $c['slug'] ] = $id;
}

// ---- attributes: pa_size (the plugin's size option) and pa_color -----------------------------------
$attribute = static function ( string $slug, string $label ): string {
	if ( ! wc_attribute_taxonomy_id_by_name( 'pa_' . $slug ) ) {
		$r = wc_create_attribute( array( 'name' => $label, 'slug' => $slug, 'type' => 'select', 'order_by' => 'menu_order', 'has_archives' => false ) );
		if ( is_wp_error( $r ) ) {
			WP_CLI::error( $r->get_error_message() );
		}
	}
	if ( ! taxonomy_exists( 'pa_' . $slug ) ) {
		register_taxonomy( 'pa_' . $slug, array( 'product' ), array( 'hierarchical' => false ) );
	}
	return 'pa_' . $slug;
};
$attribute( 'size', 'Maat' );
$attribute( 'color', 'Kleur' );
$size_order = array( '2XS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL' );
$term       = static function ( string $tax, string $slug, string $name, ?string $en = null, int $order = 0 ): WP_Term {
	$t  = get_term_by( 'slug', $slug, $tax );
	$id = $t ? (int) $t->term_id : (int) wp_insert_term( $name, $tax, array( 'slug' => $slug ) )['term_id'];
	wp_update_term( $id, $tax, array( 'name' => $name ) );
	update_term_meta( $id, 'order', $order );
	if ( null !== $en ) {
		update_term_meta( $id, '_aalter_en_name', $en );
	}
	return get_term( $id, $tax );
};

// ---- images ------------------------------------------------------------------------------------
$image = static function ( array $img ): int {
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
$keep = array();
foreach ( $data['products'] as $p ) {
	$keep[] = $p['sku'];
	$multi  = count( $p['colours'] ) > 1;

	$size_terms = array();
	foreach ( $p['sizes'] as $s ) {
		$pos                = array_search( $s, $size_order, true );
		$size_terms[ $s ] = $term( 'pa_size', sanitize_title( 'size-' . $s ), $s, null, false === $pos ? 99 : (int) $pos );
	}
	$colour_terms = array();
	$colour_imgs  = array();
	foreach ( $p['colours'] as $i => $c ) {
		$colour_terms[ $c['key'] ] = $term( 'pa_color', sanitize_title( 'colour-' . $c['key'] ), $c['nl'], $c['en'], $i );
		$colour_imgs[ $c['key'] ]  = $image( $c['image'] );
	}
	$extra_ids = array_map( $image, $p['extra_images'] );
	$all_imgs  = array_merge( array_values( $colour_imgs ), $extra_ids );
	if ( ! empty( $p['catalogue_first'] ) && $extra_ids ) {
		$all_imgs = array_merge( $extra_ids, array_values( $colour_imgs ) );
	}

	$existing = wc_get_product_id_by_sku( $p['sku'] );
	$product  = $existing ? wc_get_product( $existing ) : new WC_Product_Variable();
	if ( ! $product instanceof WC_Product_Variable ) {
		WP_CLI::error( $p['sku'] . ' exists but is not a variable product' );
	}
	$attrs = array();
	if ( $multi ) {
		$a = new WC_Product_Attribute();
		$a->set_id( wc_attribute_taxonomy_id_by_name( 'pa_color' ) );
		$a->set_name( 'pa_color' );
		$a->set_options( array_map( static fn( $t ) => (int) $t->term_id, array_values( $colour_terms ) ) );
		$a->set_visible( true );
		$a->set_variation( true );
		$a->set_position( 0 );
		$attrs[] = $a;
	}
	$a = new WC_Product_Attribute();
	$a->set_id( wc_attribute_taxonomy_id_by_name( 'pa_size' ) );
	$a->set_name( 'pa_size' );
	$a->set_options( array_map( static fn( $t ) => (int) $t->term_id, array_values( $size_terms ) ) );
	$a->set_visible( true );
	$a->set_variation( true );
	$a->set_position( 1 );
	$attrs[] = $a;

	$product->set_name( $p['name_nl'] );
	$product->set_slug( $p['id'] );
	$product->set_sku( $p['sku'] );
	$product->set_status( 'publish' );
	$product->set_catalog_visibility( 'visible' );
	$product->set_menu_order( (int) $p['order'] );
	$product->set_short_description( $p['excerpt_nl'] );
	$product->set_description( $p['content_nl'] );
	$product->set_category_ids( array( $cats[ $p['category'] ] ) );
	$product->set_attributes( $attrs );
	$product->set_default_attributes( $multi ? array( 'pa_color' => $colour_terms[ $p['colours'][0]['key'] ]->slug ) : array() );
	$product->set_image_id( $all_imgs[0] );
	$product->set_gallery_image_ids( array_slice( $all_imgs, 1 ) );
	$product->set_reviews_allowed( false );
	$id = $product->save();
	update_post_meta( $id, '_aalter_en_title', $p['name_en'] );
	update_post_meta( $id, '_aalter_en_excerpt', $p['excerpt_en'] );
	update_post_meta( $id, '_aalter_en_content', $p['content_en'] );
	update_post_meta( $id, '_aalter_printful', wp_json_encode( $p['printful'] ) );

	// Variations: colour × size where Printful sells it; made-up stock 2–9.
	$existing_vars = array();
	foreach ( $product->get_children() as $child ) {
		$v = wc_get_product( $child );
		if ( $v ) {
			$existing_vars[ (string) $v->get_sku() ] = $v;
		}
	}
	foreach ( $p['colours'] as $c ) {
		foreach ( $c['sizes'] as $s ) {
			$sku = $p['sku'] . ( $multi ? '-' . strtoupper( $c['key'] ) : '' ) . '-' . strtoupper( $s );
			$v   = $existing_vars[ $sku ] ?? new WC_Product_Variation();
			$v->set_parent_id( $id );
			$va = array( 'pa_size' => $size_terms[ $s ]->slug );
			if ( $multi ) {
				$va['pa_color'] = $colour_terms[ $c['key'] ]->slug;
			}
			$v->set_attributes( $va );
			$v->set_regular_price( (string) $p['price'] );
			$v->set_sku( $sku );
			$v->set_image_id( $colour_imgs[ $c['key'] ] );
			$v->set_manage_stock( true );
			$v->set_stock_quantity( 2 + ( crc32( $sku ) % 8 ) );
			$v->set_status( 'publish' );
			$v->save();
			unset( $existing_vars[ $sku ] );
		}
	}
	foreach ( $existing_vars as $gone ) {
		$gone->delete( true );
	}
	WC_Product_Variable::sync( $id );

	// Curtain fit data, exactly as the meta box saves it (Product_Meta::save without the nonce).
	$in = $p['curtain'];
	if ( ! empty( $p['flat_lay'] ) ) {
		$flat               = $colour_imgs[ $p['colours'][0]['key'] ];
		$in['flat_lay_id']  = $flat;
		$in['flat_lay_url'] = (string) wp_get_attachment_url( $flat );
	}
	$result = \Curtain\Sanitizer::from_post( $in );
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
	$n      = is_array( $issues['issues'] ?? null ) ? count( $issues['issues'] ) : -1;
	WP_CLI::line( sprintf( '%-12s #%-4d %-26s %d colours, %d sizes, local issues: %d%s', $p['sku'], $id, $p['name_nl'], count( $p['colours'] ), count( $p['sizes'] ), $n, $n > 0 ? ' ' . wp_json_encode( $issues['issues'] ) : '' ) );
}

// Products that are no longer in the assortment (the earlier made-up pieces): gone, with their variations and images.
foreach ( wc_get_products( array( 'limit' => -1, 'status' => array( 'publish', 'draft', 'private' ), 'return' => 'objects' ) ) as $old ) {
	if ( in_array( $old->get_sku(), $keep, true ) ) {
		continue;
	}
	$imgs = array_merge( array( (int) $old->get_image_id() ), array_map( 'intval', $old->get_gallery_image_ids() ) );
	foreach ( $old->get_children() as $child ) {
		wp_delete_post( $child, true );
	}
	$old_id = $old->get_id();
	wp_delete_post( $old_id, true );
	$gone = \Curtain\Sync::job_delete( (string) $old_id ); // Archive it at Curtain too (the job skips published posts).
	WP_CLI::line( 'removed ' . $old->get_sku() . ' (Curtain: ' . $gone['outcome'] . ')' );
	foreach ( $imgs as $img ) {
		if ( $img > 0 && get_post_meta( $img, '_aalter_file', true ) ) {
			wp_delete_attachment( $img, true );
		}
	}
}
foreach ( get_terms( array( 'taxonomy' => 'pa_size', 'hide_empty' => false ) ) as $t ) {
	if ( 0 === (int) $t->count && ! in_array( $t->name, $size_order, true ) ) {
		wp_delete_term( $t->term_id, 'pa_size' );
	}
}

// ---- pages, front page, menu -------------------------------------------------------------------
$pages = array(
	'shop'      => array( 'Collectie', 'Collection' ),
	'cart'      => array( 'Winkelmand', 'Bag' ),
	'checkout'  => array( 'Afrekenen', 'Checkout' ),
	'myaccount' => array( 'Mijn account', 'My account' ),
);
foreach ( $pages as $key => $titles ) {
	$pid = wc_get_page_id( $key );
	if ( $pid > 0 ) {
		wp_update_post( array( 'ID' => $pid, 'post_title' => $titles[0] ) );
		update_post_meta( $pid, '_aalter_en_title', $titles[1] );
	}
}
$home    = get_page_by_path( 'home' );
$home_id = $home ? $home->ID : wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_title' => 'Home', 'post_name' => 'home' ) );
update_option( 'show_on_front', 'page' );
update_option( 'page_on_front', $home_id );

$menu    = wp_get_nav_menu_object( 'Hoofdmenu' );
$menu_id = $menu ? (int) $menu->term_id : (int) wp_create_nav_menu( 'Hoofdmenu' );
foreach ( wp_get_nav_menu_items( $menu_id ) ?: array() as $item ) {
	wp_delete_post( $item->ID, true );
}
wp_update_nav_menu_item( $menu_id, 0, array( 'menu-item-object' => 'page', 'menu-item-object-id' => wc_get_page_id( 'shop' ), 'menu-item-type' => 'post_type', 'menu-item-status' => 'publish', 'menu-item-position' => 1 ) );
$pos = 2;
foreach ( $cats as $cat_id ) {
	wp_update_nav_menu_item( $menu_id, 0, array( 'menu-item-object' => 'product_cat', 'menu-item-object-id' => $cat_id, 'menu-item-type' => 'taxonomy', 'menu-item-status' => 'publish', 'menu-item-position' => $pos++ ) );
}
$locations             = get_theme_mod( 'nav_menu_locations', array() );
$locations['primary']  = $menu_id;
$locations['handheld'] = $menu_id;
set_theme_mod( 'nav_menu_locations', $locations );
WP_CLI::success( count( $data['products'] ) . ' products seeded' );
