<?php
/**
 * D47: the size chosen in Curtain's popup ("Add size M to bag") travels on the order line: cart item data from the
 * `curtain_fit` field the SDK adds, the order item meta "Curtain fit" for the merchant, hidden from the shopper.
 *
 * @package Curtain\Tests
 */

declare(strict_types=1);

use Curtain\Frontend;

if ( ! function_exists( 'is_admin' ) ) {
	function is_admin(): bool { return ! empty( $GLOBALS['curtain_test_is_admin'] ); }
}

final class Curtain_Test_Order_Item {
	/** @var array<string,string> */
	public array $meta = array();
	public function add_meta_data( string $key, $value, bool $unique = false ): void { $this->meta[ $key ] = $value; }
}

test(
	'the curtain_fit field becomes cart item data: trimmed, at most 16 characters, nothing when empty',
	function (): void {
		$_POST = array( 'curtain_fit' => '  M  ' );
		assert_same( array( 'product_id' => 1, 'curtain_fit' => 'M' ), Frontend::cart_item_fit( array( 'product_id' => 1 ) ) );
		$_POST = array( 'curtain_fit' => str_repeat( 'X', 40 ) );
		assert_same( 16, strlen( Frontend::cart_item_fit( array() )['curtain_fit'] ) );
		$_POST = array( 'curtain_fit' => '<b></b>' );
		assert_same( array(), Frontend::cart_item_fit( array() ) );
		$_POST = array();
		assert_same( array( 'a' => 1 ), Frontend::cart_item_fit( array( 'a' => 1 ) ) );
	}
);

test(
	'the order item gets "Curtain fit" only when the cart item carried it',
	function (): void {
		$item = new Curtain_Test_Order_Item();
		Frontend::order_item_fit( $item, 'k', array( 'curtain_fit' => 'L' ) );
		assert_same( array( Frontend::FIT_META => 'L' ), $item->meta );
		$none = new Curtain_Test_Order_Item();
		Frontend::order_item_fit( $none, 'k', array( 'product_id' => 2 ) );
		assert_same( array(), $none->meta );
	}
);

test(
	'the shopper never sees it (order emails, My account); the merchant does',
	function (): void {
		$meta = array( 1 => (object) array( 'key' => 'Curtain fit', 'value' => 'M' ), 2 => (object) array( 'key' => 'Colour', 'value' => 'Rust' ) );
		$GLOBALS['curtain_test_is_admin'] = false;
		assert_same( array( 2 ), array_keys( Frontend::hide_fit_from_shopper( $meta ) ) );
		$GLOBALS['curtain_test_is_admin'] = true;
		assert_same( array( 1, 2 ), array_keys( Frontend::hide_fit_from_shopper( $meta ) ) );
		$GLOBALS['curtain_test_is_admin'] = false;
	}
);
