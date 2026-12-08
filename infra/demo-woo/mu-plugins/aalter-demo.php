<?php
/**
 * Plugin Name: Aalter Studio demo rules
 * Description: woocommerce.curtain.fit is a demo shop with made-up products (D41): NL/EN switch for the
 *              storefront, nothing can be bought, no search engines, no mail to anybody.
 */

defined( 'ABSPATH' ) || exit;

/** The storefront language: ?lang=nl|en sets a cookie; default Dutch. wp-admin keeps the user's language. */
function aalter_lang(): string {
	static $lang = null;
	if ( null !== $lang ) {
		return $lang;
	}
	$q = isset( $_GET['lang'] ) ? strtolower( sanitize_key( wp_unslash( $_GET['lang'] ) ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	if ( in_array( $q, array( 'nl', 'en' ), true ) ) {
		$lang = $q;
		if ( ! headers_sent() ) {
			setcookie( 'aalter_lang', $q, array( 'expires' => time() + 30 * DAY_IN_SECONDS, 'path' => '/', 'secure' => true, 'httponly' => false, 'samesite' => 'Lax' ) );
		}
		return $lang;
	}
	$c    = isset( $_COOKIE['aalter_lang'] ) ? sanitize_key( wp_unslash( $_COOKIE['aalter_lang'] ) ) : '';
	$lang = in_array( $c, array( 'nl', 'en' ), true ) ? $c : 'nl';
	return $lang;
}

/** Front-end requests only (not wp-admin, cron, WP-CLI or the REST api the Curtain api calls). */
function aalter_is_storefront(): bool {
	if ( is_admin() || wp_doing_cron() || ( defined( 'WP_CLI' ) && WP_CLI ) ) {
		return false;
	}
	$uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_unslash( $_SERVER['REQUEST_URI'] ) : '';
	return ! str_contains( $uri, '/wp-json/' ) && ! str_contains( $uri, 'rest_route=' ) && ! str_contains( $uri, '/wp-login.php' );
}

/** Pick the Dutch or the English text. */
function aalter_t( string $nl, string $en ): string {
	return 'en' === aalter_lang() ? $en : $nl;
}

add_filter(
	'locale',
	static function ( $locale ) {
		return aalter_is_storefront() ? ( 'en' === aalter_lang() ? 'en_US' : 'nl_NL' ) : $locale;
	}
);

// Product texts: Dutch in the post, English in _aalter_en_* meta (seed.php).
add_filter(
	'the_title',
	static function ( $title, $id = 0 ) {
		if ( $id && 'en' === aalter_lang() && aalter_is_storefront() ) {
			$en = get_post_meta( (int) $id, '_aalter_en_title', true );
			if ( is_string( $en ) && '' !== $en ) {
				return $en;
			}
		}
		return $title;
	},
	10,
	2
);
// The browser tab title (single_post_title does not pass through the_title).
add_filter(
	'single_post_title',
	static function ( $title, $post ) {
		if ( $post && 'en' === aalter_lang() && aalter_is_storefront() ) {
			$en = get_post_meta( (int) $post->ID, '_aalter_en_title', true );
			if ( is_string( $en ) && '' !== $en ) {
				return $en;
			}
		}
		return $title;
	},
	10,
	2
);
add_filter(
	'woocommerce_product_get_name',
	static function ( $name, $product ) {
		if ( 'en' === aalter_lang() && aalter_is_storefront() ) {
			$en = get_post_meta( $product->get_id(), '_aalter_en_title', true );
			return is_string( $en ) && '' !== $en ? $en : $name;
		}
		return $name;
	},
	10,
	2
);
foreach ( array( 'woocommerce_product_get_short_description' => '_aalter_en_excerpt', 'woocommerce_product_get_description' => '_aalter_en_content' ) as $aalter_hook => $aalter_key ) {
	add_filter(
		$aalter_hook,
		static function ( $text, $product ) use ( $aalter_key ) {
			if ( 'en' === aalter_lang() && aalter_is_storefront() ) {
				$en = get_post_meta( $product->get_id(), $aalter_key, true );
				return is_string( $en ) && '' !== $en ? $en : $text;
			}
			return $text;
		},
		10,
		2
	);
}
add_filter(
	'get_product_cat',
	static function ( $term ) {
		if ( $term instanceof WP_Term && 'en' === aalter_lang() && aalter_is_storefront() ) {
			$en = get_term_meta( $term->term_id, '_aalter_en_name', true );
			if ( is_string( $en ) && '' !== $en ) {
				$term->name = $en;
			}
		}
		return $term;
	}
);
add_filter(
	'woocommerce_attribute_label',
	static function ( $label, $name ) {
		if ( ! aalter_is_storefront() ) {
			return $label;
		}
		if ( 'pa_size' === $name || 'size' === $name ) {
			return aalter_t( 'Maat', 'Size' );
		}
		if ( 'pa_color' === $name || 'color' === $name ) {
			return aalter_t( 'Kleur', 'Colour' );
		}
		return $label;
	},
	10,
	2
);
// Colour names in English: the variation dropdown, the "Additional information" tab and the cart line.
$aalter_term_en = static function ( $name, $term = null ) {
	if ( 'en' === aalter_lang() && aalter_is_storefront() && $term instanceof WP_Term && 'pa_color' === $term->taxonomy ) {
		$en = get_term_meta( $term->term_id, '_aalter_en_name', true );
		return is_string( $en ) && '' !== $en ? $en : $name;
	}
	return $name;
};
add_filter( 'woocommerce_variation_option_name', $aalter_term_en, 10, 2 );
add_filter(
	'get_pa_color',
	static function ( $term ) use ( $aalter_term_en ) {
		if ( $term instanceof WP_Term ) {
			$term->name = $aalter_term_en( $term->name, $term );
		}
		return $term;
	}
);
add_filter(
	'woocommerce_attribute',
	static function ( $html, $attribute ) {
		if ( 'en' !== aalter_lang() || ! aalter_is_storefront() || 'pa_color' !== $attribute->get_name() ) {
			return $html;
		}
		$names = array();
		foreach ( $attribute->get_terms() ?: array() as $t ) {
			$en      = get_term_meta( $t->term_id, '_aalter_en_name', true );
			$names[] = is_string( $en ) && '' !== $en ? $en : $t->name;
		}
		return wpautop( wptexturize( implode( ', ', array_map( 'esc_html', $names ) ) ) );
	},
	10,
	2
);
add_filter(
	'wp_get_attachment_image_attributes',
	static function ( $attr, $attachment ) {
		if ( 'en' === aalter_lang() && aalter_is_storefront() ) {
			$en = get_post_meta( $attachment->ID, '_aalter_en_alt', true );
			if ( is_string( $en ) && '' !== $en ) {
				$attr['alt'] = $en;
			}
		}
		return $attr;
	},
	10,
	2
);

// Nothing is for sale: no payment methods, and the checkout sends you back to the cart with a note.
add_filter( 'woocommerce_available_payment_gateways', '__return_empty_array' );
add_filter( 'woocommerce_cart_needs_payment', '__return_false' );
add_action(
	'template_redirect',
	static function () {
		if ( function_exists( 'is_checkout' ) && is_checkout() && ! is_wc_endpoint_url( 'order-received' ) ) {
			wc_add_notice( aalter_t( 'Dit is een demowinkel met verzonnen producten: afrekenen staat uit.', 'This is a demo shop with made-up products: checkout is switched off.' ), 'notice' );
			wp_safe_redirect( wc_get_cart_url() );
			exit;
		}
	}
);
remove_action( 'woocommerce_proceed_to_checkout', 'woocommerce_button_proceed_to_checkout', 20 );
add_action(
	'woocommerce_proceed_to_checkout',
	static function () {
		echo '<p class="aalter-no-checkout">' . esc_html( aalter_t( 'Demowinkel: afrekenen staat uit. Niets is echt te koop.', 'Demo shop: checkout is off. Nothing is really for sale.' ) ) . '</p>';
	}
);

// No search engines, no mail out of this demo.
add_filter( 'wp_robots', static fn( $r ) => array_merge( $r, array( 'noindex' => true, 'nofollow' => true ) ) );
add_filter( 'pre_wp_mail', static fn() => true );

// The language switch keeps the current page.
function aalter_lang_url( string $lang ): string {
	$uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_unslash( $_SERVER['REQUEST_URI'] ) : '/';
	return esc_url( add_query_arg( 'lang', $lang, home_url( remove_query_arg( 'lang', $uri ) ) ) );
}
