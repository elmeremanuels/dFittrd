<?php
/**
 * Aalter Studio: Storefront child theme for the demo shop woocommerce.curtain.fit (D41), in the look of
 * curtain.fit (D37): Bebas Neue + Poppins (self-hosted), paper/ink/orange, pill buttons, the dashed grid.
 *
 * @package AalterStudio
 */

defined( 'ABSPATH' ) || exit;

if ( ! function_exists( 'aalter_t' ) ) {
	function aalter_t( string $nl, string $en ): string {
		return $nl;
	}
}

add_action(
	'wp_enqueue_scripts',
	static function () {
		$v = (string) filemtime( get_stylesheet_directory() . '/style.css' ); // Busts caches on every theme push.
		wp_enqueue_style( 'aalter-studio', get_stylesheet_uri(), array( 'storefront-style', 'storefront-woocommerce-style' ), $v );
		wp_dequeue_style( 'storefront-fonts' );
	},
	30
);
add_filter( 'storefront_google_font_families', '__return_empty_array' );
// Flat illustrations: no hover zoom or lightbox, only the thumbnail slider.
add_action(
	'after_setup_theme',
	static function () {
		remove_theme_support( 'wc-product-gallery-zoom' );
		remove_theme_support( 'wc-product-gallery-lightbox' );
	},
	20
);
add_action(
	'wp_head',
	static function () {
		$base = get_stylesheet_directory_uri() . '/fonts/';
		foreach ( array( 'bebas-neue-latin-400-normal.woff2', 'poppins-latin-400-normal.woff2', 'poppins-latin-500-normal.woff2' ) as $f ) {
			printf( '<link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>' . "\n", esc_url( $base . $f ) );
		}
	},
	1
);

// Storefront's chrome, rearranged: no search, no sidebar, our own branding, demo bar on top.
add_action(
	'init',
	static function () {
		remove_action( 'storefront_header', 'storefront_product_search', 40 );
		remove_action( 'storefront_header', 'storefront_site_branding', 20 );
		remove_action( 'storefront_header', 'storefront_secondary_navigation', 30 );
		// One header row: logo, menu and cart inside Storefront's navigation wrapper.
		remove_action( 'storefront_header', 'storefront_header_container', 0 );
		remove_action( 'storefront_header', 'storefront_header_container_close', 41 );
		add_action( 'storefront_header', 'aalter_branding', 45 );
		remove_action( 'storefront_sidebar', 'storefront_get_sidebar', 10 );
		remove_action( 'storefront_footer', 'storefront_credit', 20 );
		remove_action( 'storefront_footer', 'storefront_footer_widgets', 10 );
		add_action( 'storefront_footer', 'aalter_footer', 20 );
		remove_action( 'storefront_footer', 'storefront_handheld_footer_bar', 999 );
		remove_action( 'storefront_before_content', 'woocommerce_breadcrumb', 10 );
		remove_action( 'storefront_before_content', 'storefront_header_widget_region', 10 );
		remove_action( 'woocommerce_before_main_content', 'woocommerce_breadcrumb', 20 );
	}
);
add_filter(
	'body_class',
	static function ( $c ) {
		$c[] = 'storefront-full-width-content';
		$c[] = 'aalter-lang-' . ( function_exists( 'aalter_lang' ) ? aalter_lang() : 'nl' );
		return $c;
	}
);
add_filter( 'storefront_handheld_footer_bar_links', '__return_empty_array' );

function aalter_branding(): void {
	printf(
		'<div class="site-branding"><a class="aalter-logo" href="%s" rel="home" aria-label="%s"><span class="aalter-logo__mark" aria-hidden="true"></span><span class="aalter-logo__word">Aalter</span><span class="aalter-logo__studio">Studio</span></a></div>',
		esc_url( home_url( '/' ) ),
		esc_attr( aalter_t( 'Aalter Studio, home', 'Aalter Studio, home' ) )
	);
}

add_action(
	'storefront_before_header',
	static function () {
		$lang = function_exists( 'aalter_lang' ) ? aalter_lang() : 'nl';
		echo '<div class="aalter-demobar" role="note"><div class="aalter-demobar__in">';
		echo '<p><strong>' . esc_html( aalter_t( 'Demowinkel', 'Demo shop' ) ) . '</strong> — ' . esc_html( aalter_t( 'verzonnen merk, echte Printful-producten, niets te koop.', 'made-up brand, real Printful products, nothing for sale.' ) ) . ' <a href="https://curtain.fit/">' . esc_html( aalter_t( 'Gemaakt om Curtain te laten zien', 'Built to show Curtain' ) ) . ' →</a></p>';
		if ( function_exists( 'aalter_lang_url' ) ) {
			printf(
				'<nav class="aalter-lang" aria-label="%s"><a href="%s" lang="nl" %s>NL</a><a href="%s" lang="en" %s>EN</a></nav>',
				esc_attr( aalter_t( 'Taal', 'Language' ) ),
				aalter_lang_url( 'nl' ), // Escaped in aalter_lang_url().
				'nl' === $lang ? 'aria-current="true"' : '',
				aalter_lang_url( 'en' ),
				'en' === $lang ? 'aria-current="true"' : ''
			);
		}
		echo '</div></div>';
	},
	5
);

function aalter_footer(): void {
	?>
	<div class="aalter-footer">
		<div class="aalter-footer__brand">
			<span class="aalter-footer__word">Aalter Studio</span>
			<p><?php echo esc_html( aalter_t( 'Een verzonnen merk met echte producten uit de catalogus van Printful. Deze winkel bestaat om Curtain te laten zien: de knop "Try it on" op elke productpagina.', 'A made-up brand with real products from Printful\'s catalogue. This shop exists to show Curtain: the "Try it on" button on every product page.' ) ); ?></p>
		</div>
		<div class="aalter-footer__col">
			<p class="aalter-kicker"><?php echo esc_html( aalter_t( 'Over deze demo', 'About this demo' ) ); ?></p>
			<ul>
				<li><?php echo esc_html( aalter_t( 'Echte Printful-producten met hun eigen maattabellen; prijzen en voorraad zijn verzonnen.', 'Real Printful products with their own size charts; prices and stock are made up.' ) ); ?></li>
				<li><?php echo esc_html( aalter_t( 'Afrekenen staat uit; er gaat geen geld rond.', 'Checkout is off; no money changes hands.' ) ); ?></li>
				<li><?php echo esc_html( aalter_t( 'Maatadvies is een inschatting. Je maten blijven op je toestel.', 'Size advice is an estimate. Your measurements stay on your device.' ) ); ?></li>
			</ul>
		</div>
		<div class="aalter-footer__col">
			<p class="aalter-kicker">Curtain</p>
			<ul>
				<li><a href="https://curtain.fit/"><?php echo esc_html( aalter_t( 'curtain.fit — de pashokje-knop voor webshops', 'curtain.fit — the fitting-room button for online shops' ) ); ?></a></li>
				<li><a href="https://curtain.fit/how-it-works/"><?php echo esc_html( aalter_t( 'Zo werkt het', 'How it works' ) ); ?></a></li>
			</ul>
		</div>
		<p class="aalter-footer__credits">
			<?php echo esc_html( aalter_t( 'Productfoto\'s en maattabellen: catalogus van Printful. Sfeerfoto\'s via Unsplash (Unsplash-licentie):', 'Product photos and size charts: Printful\'s catalogue. Mood photos via Unsplash (Unsplash Licence):' ) ); ?>
			<?php
			$credits = array(
				array( 'Jason Tran', 'https://unsplash.com/@jasonntran' ),
				array( 'Thay Jesus', 'https://unsplash.com/@thayjesus' ),
				array( 'Olga Nevajno', 'https://unsplash.com/@princeska77' ),
				array( 'Priscilla Du Preez', 'https://unsplash.com/@priscilladupreez' ),
			);
			$out = array();
			foreach ( $credits as $c ) {
				$out[] = sprintf( '<a href="%s" rel="nofollow">%s</a>', esc_url( $c[1] ), esc_html( $c[0] ) );
			}
			echo wp_kses_post( implode( ', ', $out ) );
			?>
			.
		</p>
	</div>
	<?php
}

// Product cards: 3 per row, 4:5 images; related products 4.
add_filter( 'loop_shop_columns', static fn() => 3 );
add_filter( 'loop_shop_per_page', static fn() => 24 );
add_filter(
	'woocommerce_output_related_products_args',
	static function ( $a ) {
		$a['posts_per_page'] = 3;
		$a['columns']        = 3;
		return $a;
	}
);
add_filter( 'storefront_product_thumbnail_columns', static fn() => 4 );

// The shop page gets a heading in the site's style.
add_filter( 'woocommerce_show_page_title', '__return_false' );
add_action(
	'woocommerce_before_main_content',
	static function () {
		if ( is_shop() || is_product_category() ) {
			$title = is_shop() ? aalter_t( 'De collectie', 'The collection' ) : single_term_title( '', false );
			echo '<header class="aalter-pagehead"><p class="aalter-kicker">' . esc_html( aalter_t( 'Zomer · demo', 'Summer · demo' ) ) . '</p><h1 class="aalter-display">' . esc_html( $title ) . '</h1>';
			echo '<p class="aalter-lede">' . esc_html( aalter_t( 'Twaalf echte stukken uit de Printful-catalogus. Open er één en klik op "Try it on" voor maatadvies uit de echte maattabel.', 'Twelve real pieces from Printful\'s catalogue. Open one and click "Try it on" for size advice from its real size chart.' ) ) . '</p>';
			$cats = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => true, 'exclude' => array( (int) get_option( 'default_product_cat' ) ) ) );
			if ( is_array( $cats ) && $cats ) {
				echo '<nav class="aalter-chips" aria-label="' . esc_attr( aalter_t( 'Categorieën', 'Categories' ) ) . '">';
				printf( '<a href="%s" %s>%s</a>', esc_url( wc_get_page_permalink( 'shop' ) ), is_shop() ? 'aria-current="page"' : '', esc_html( aalter_t( 'Alles', 'All' ) ) );
				foreach ( $cats as $cat ) {
					$cat = get_term( $cat ); // Runs get_product_cat (the English name).
					printf( '<a href="%s" %s>%s</a>', esc_url( get_term_link( $cat ) ), is_product_category( $cat->slug ) ? 'aria-current="page"' : '', esc_html( $cat->name ) );
				}
				echo '</nav>';
			}
			echo '</header>';
		}
	},
	25
);
