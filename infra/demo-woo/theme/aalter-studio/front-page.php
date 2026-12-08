<?php
/**
 * Home of the demo shop: hero, featured pieces, the fitting-room band, two mood photos.
 *
 * @package AalterStudio
 */

defined( 'ABSPATH' ) || exit;

get_header();
$img      = get_stylesheet_directory_uri() . '/img/';
$shop     = wc_get_page_permalink( 'shop' );
$featured = get_posts( array( 'post_type' => 'product', 'posts_per_page' => 1, 'orderby' => 'menu_order', 'order' => 'ASC', 'fields' => 'ids' ) );
$try      = $featured ? get_permalink( $featured[0] ) : $shop;
$cat_link = static function ( string $slug ) use ( $shop ): string {
	$t = get_term_by( 'slug', $slug, 'product_cat' );
	return $t ? (string) get_term_link( $t ) : $shop;
};
?>
<div class="aalter-home">
	<section class="aalter-hero">
		<div class="aalter-hero__copy">
			<p class="aalter-kicker"><?php echo esc_html( aalter_t( 'Zomer · linnen, katoen en zijde', 'Summer · linen, cotton and silk' ) ); ?></p>
			<h1 class="aalter-display"><?php echo wp_kses( aalter_t( 'Rustige stukken, <em>de juiste maat.</em>', 'Quiet pieces, <em>the right size.</em>' ), array( 'em' => array() ) ); ?></h1>
			<p class="aalter-lede"><?php echo esc_html( aalter_t( 'Twijfel je tussen twee maten? Klik bij elk stuk op "Try it on": drie korte vragen, en je krijgt een maatadvies uit de maattabel van dat stuk.', 'Between two sizes? Click "Try it on" on any piece: three quick questions, and you get a size from that piece\'s own size chart.' ) ); ?></p>
			<div class="aalter-actions">
				<a class="button" href="<?php echo esc_url( $shop ); ?>"><?php echo esc_html( aalter_t( 'Bekijk de collectie', 'Shop the collection' ) ); ?></a>
				<a class="button aalter-button--ghost" href="<?php echo esc_url( $try ); ?>"><?php echo esc_html( aalter_t( 'Probeer Try it on', 'Try "Try it on"' ) ); ?></a>
			</div>
			<p class="aalter-micro"><?php echo esc_html( aalter_t( 'Demowinkel · verzonnen producten · niets te koop', 'Demo shop · made-up products · nothing for sale' ) ); ?></p>
		</div>
		<div class="aalter-hero__media">
			<figure class="aalter-photo">
				<img src="<?php echo esc_url( $img . 'floral-dress-1200.jpg' ); ?>" width="1200" height="1500" alt="<?php echo esc_attr( aalter_t( 'Vrouw in een gebloemde jurk bij een reling aan de haven', 'Woman in a flowered dress at a harbour railing' ) ); ?>" fetchpriority="high">
				<span class="aalter-tab" aria-hidden="true">Try it on</span>
			</figure>
		</div>
	</section>

	<div class="aalter-bigword" aria-hidden="true">Aalter</div>

	<section class="aalter-section">
		<header class="aalter-section__head">
			<p class="aalter-kicker"><?php echo esc_html( aalter_t( 'Uitgelicht', 'Featured' ) ); ?></p>
			<h2 class="aalter-display aalter-display--m"><?php echo esc_html( aalter_t( 'Nieuw deze week', 'New this week' ) ); ?></h2>
			<a class="aalter-link" href="<?php echo esc_url( $shop ); ?>"><?php echo esc_html( aalter_t( 'Alles bekijken', 'View all' ) ); ?> <span aria-hidden="true">→</span></a>
		</header>
		<?php echo do_shortcode( '[products limit="6" columns="3" orderby="menu_order" order="ASC"]' ); ?>
	</section>

	<section class="aalter-night">
		<div class="aalter-night__in">
			<div>
				<p class="aalter-kicker"><?php echo esc_html( aalter_t( 'Het pashokje', 'The fitting room' ) ); ?></p>
				<h2 class="aalter-display aalter-display--m"><?php echo wp_kses( aalter_t( 'Twijfel over je maat? <em>Try it on.</em>', 'Not sure about your size? <em>Try it on.</em>' ), array( 'em' => array() ) ); ?></h2>
			</div>
			<ol class="aalter-steps">
				<li><span>01</span><?php echo esc_html( aalter_t( 'Open een stuk en klik op "Try it on", onder de maatkeuze.', 'Open a piece and click "Try it on", under the size picker.' ) ); ?></li>
				<li><span>02</span><?php echo esc_html( aalter_t( 'Beantwoord drie korte vragen over lengte en pasvorm.', 'Answer three quick questions about height and fit.' ) ); ?></li>
				<li><span>03</span><?php echo esc_html( aalter_t( 'Je krijgt een maat met de pasvorm bij borst, taille en heup. Een inschatting; je maten blijven op je toestel.', 'You get a size with the fit at chest, waist and hips. An estimate; your measurements stay on your device.' ) ); ?></li>
			</ol>
			<a class="button" href="<?php echo esc_url( $try ); ?>"><?php echo esc_html( aalter_t( 'Probeer het op een jurk', 'Try it on a dress' ) ); ?></a>
		</div>
	</section>

	<section class="aalter-looks">
		<a class="aalter-look" href="<?php echo esc_url( $cat_link( 'tops' ) ); ?>">
			<img src="<?php echo esc_url( $img . 'rust-knit-1200.jpg' ); ?>" width="1200" height="1500" loading="lazy" alt="<?php echo esc_attr( aalter_t( 'Vrouw in een roestkleurige trui en witte rok in een veld', 'Woman in a rust sweater and a white skirt in a field' ) ); ?>">
			<span class="aalter-look__label"><?php echo esc_html( aalter_t( 'Tops & truien', 'Tops & knits' ) ); ?> →</span>
		</a>
		<a class="aalter-look" href="<?php echo esc_url( $cat_link( 'jassen' ) ); ?>">
			<img src="<?php echo esc_url( $img . 'street-cream-coat-1200.jpg' ); ?>" width="1200" height="1500" loading="lazy" alt="<?php echo esc_attr( aalter_t( 'Vrouw in een crèmekleurige jas op straat', 'Woman in a cream coat crossing a city street' ) ); ?>">
			<span class="aalter-look__label"><?php echo esc_html( aalter_t( 'Jassen & blazers', 'Coats & blazers' ) ); ?> →</span>
		</a>
	</section>
</div>
<?php
get_footer();
