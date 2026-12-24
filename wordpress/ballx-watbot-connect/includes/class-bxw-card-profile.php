<?php
/**
 * WatBot Card Profile Capture (isolated mirror of BALLX_Socio\Card_Profile).
 * Captures Mercado Pago CIT customer_id / card_id ONLY for WatBot automatic-card
 * plan orders (`_bxw_billing_mode === 'card_auto'`). Uses `_bxw_mp_*` keys so
 * club Sócio memberships are never touched or overwritten.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Card_Profile {

	const META_SAVED_MARKER  = '_bxw_mp_card_profile_saved';
	const META_CUSTOMER_ID   = '_bxw_mp_customer_id';
	const META_CARD_ID       = '_bxw_mp_card_id';
	const META_PAYMENT_MID   = '_bxw_mp_payment_method_id';
	const META_FIRST_PAY_ID  = '_bxw_mp_first_payment_id';
	const META_NETWORK_TX_ID = '_bxw_mp_network_transaction_id';
	const META_SUB_ID        = '_bxw_mp_subscription_id';
	const META_PARENT_ORDER  = '_bxw_mp_parent_order_id';

	public static function init() {
		add_action( 'woocommerce_payment_complete', [ __CLASS__, 'capture' ], 20, 1 );
		add_action( 'woocommerce_order_status_processing', [ __CLASS__, 'capture' ], 20, 1 );
		add_action( 'woocommerce_order_status_completed', [ __CLASS__, 'capture' ], 20, 1 );
	}

	public static function capture( $order_id ) {
		if ( ! function_exists( 'wc_get_order' ) ) {
			return false;
		}
		$order = wc_get_order( absint( $order_id ) );
		if ( ! $order || ! in_array( $order->get_status(), [ 'processing', 'completed' ], true ) ) {
			return false;
		}

		if ( ! self::is_card_auto_watbot_order( $order ) ) {
			return false;
		}

		if ( ! class_exists( '\\Dokan_MP_Api' ) || ! class_exists( '\\Dokan_MP_Recurring' ) || ! class_exists( '\\Dokan_MP_Split_Calculator' ) ) {
			BXW_Logger::write( 'card_profile', 'Classes Mercado Pago indisponíveis.', [ 'order_id' => $order->get_id() ], 'warning' );
			return false;
		}

		$user_id           = absint( $order->get_customer_id() );
		$vendor_id         = absint( $order->get_meta( \Dokan_MP_Recurring::META_VENDOR_ID ) );
		if ( 0 >= $vendor_id ) {
			$vendor_id = BXW_Subscription::get_platform_vendor_id();
		}
		$customer_id       = (string) $order->get_meta( \Dokan_MP_Recurring::META_CUSTOMER_ID );
		$payment_id        = (string) $order->get_meta( \Dokan_MP_Recurring::META_FIRST_PAYMENT_ID );
		$payment_method_id = (string) $order->get_meta( \Dokan_MP_Recurring::META_PAYMENT_METHOD_ID );
		$subscription_id   = (string) $order->get_meta( \Dokan_MP_Recurring::META_SUBSCRIPTION_ID );

		if ( ! $user_id || ! $vendor_id || '' === $customer_id || '' === $payment_id ) {
			BXW_Logger::write( 'card_profile', 'Dados essenciais da CIT ausentes.', [ 'order_id' => $order->get_id() ], 'warning' );
			return false;
		}

		// Idempotency per order
		$order_card = (string) $order->get_meta( self::META_CARD_ID );
		if ( '' !== $order_card && (string) $order->get_meta( self::META_SAVED_MARKER ) === $payment_id ) {
			return true;
		}

		$token = \Dokan_MP_Split_Calculator::get_vendor_mp_account( $vendor_id );
		if ( empty( $token ) || is_wp_error( $token ) || ! is_string( $token ) ) {
			BXW_Logger::write( 'card_profile', 'OAuth Mercado Pago da plataforma indisponível.', [ 'order_id' => $order->get_id(), 'vendor_id' => $vendor_id ], 'warning' );
			return false;
		}

		$payment = \Dokan_MP_Api::get_payment( $payment_id, $token );
		if ( is_wp_error( $payment ) || ! is_array( $payment ) ||
			'approved' !== ( $payment['status'] ?? '' ) ||
			(string) ( $payment['id'] ?? '' ) !== $payment_id ||
			(string) ( $payment['external_reference'] ?? '' ) !== (string) $order->get_id() ) {
			BXW_Logger::write( 'card_profile', 'Pagamento original não confirmado ou divergente.', [ 'order_id' => $order->get_id() ], 'warning' );
			return false;
		}

		$card_id = sanitize_text_field( (string) ( $payment['card']['id'] ?? '' ) );
		$cards   = \Dokan_MP_Api::get_customer_cards( $customer_id, $token );
		if ( is_wp_error( $cards ) || ! is_array( $cards ) ) {
			BXW_Logger::write( 'card_profile', 'Falha ao consultar cartões do cliente no Mercado Pago.', [ 'order_id' => $order->get_id() ], 'warning' );
			return false;
		}
		if ( isset( $cards['results'] ) && is_array( $cards['results'] ) ) {
			$cards = $cards['results'];
		}

		$selected = null;
		foreach ( $cards as $card ) {
			if ( ! is_array( $card ) || empty( $card['id'] ) ) {
				continue;
			}
			if ( '' !== $card_id && (string) $card['id'] === $card_id ) {
				$selected = $card;
				break;
			}
		}

		if ( '' === $card_id ) {
			$payment_card   = $payment['card'] ?? [];
			$payment_last4  = (string) ( $payment_card['last_four_digits'] ?? '' );
			$payment_first6 = (string) ( $payment_card['first_six_digits'] ?? '' );
			$matches        = [];
			if ( '' !== $payment_last4 ) {
				foreach ( $cards as $card ) {
					if ( ! is_array( $card ) || empty( $card['id'] ) ) {
						continue;
					}
					if ( (string) ( $card['last_four_digits'] ?? '' ) !== $payment_last4 ) {
						continue;
					}
					if ( '' !== $payment_first6 && (string) ( $card['first_six_digits'] ?? '' ) !== $payment_first6 ) {
						continue;
					}
					$matches[] = $card;
				}
			}
			if ( 1 === count( $matches ) ) {
				$selected = $matches[0];
				$card_id  = sanitize_text_field( (string) $selected['id'] );
			}
		}

		if ( ! $selected || '' === $card_id ) {
			BXW_Logger::write( 'card_profile', 'Não foi possível associar o cartão salvo à primeira compra.', [ 'order_id' => $order->get_id() ], 'warning' );
			return false;
		}

		$payment_method_from_api = (string) ( $payment['payment_method_id'] ?? '' );
		if ( '' !== $payment_method_id && '' !== $payment_method_from_api && $payment_method_id !== $payment_method_from_api ) {
			BXW_Logger::write( 'card_profile', 'Método de pagamento divergente.', [ 'order_id' => $order->get_id() ], 'warning' );
			return false;
		}
		if ( '' === $payment_method_id ) {
			$payment_method_id = $payment_method_from_api;
		}

		$network_id = (string) $order->get_meta( \Dokan_MP_Recurring::META_NETWORK_TRANSACTION_ID );
		if ( '' === $network_id ) {
			$network_id = (string) \Dokan_MP_Recurring::extract_network_transaction_id( $payment );
		}

		// Save isolated WatBot metas on the order (source of truth) AND user profile.
		$order->update_meta_data( self::META_CUSTOMER_ID, $customer_id );
		$order->update_meta_data( self::META_CARD_ID, $card_id );
		$order->update_meta_data( self::META_PAYMENT_MID, $payment_method_id );
		$order->update_meta_data( self::META_FIRST_PAY_ID, $payment_id );
		$order->update_meta_data( self::META_SUB_ID, $subscription_id );
		if ( '' !== $network_id ) {
			$order->update_meta_data( self::META_NETWORK_TX_ID, $network_id );
		}
		$order->update_meta_data( self::META_SAVED_MARKER, $payment_id );
		$order->save();

		update_user_meta( $user_id, self::META_CUSTOMER_ID, $customer_id );
		update_user_meta( $user_id, self::META_CARD_ID, $card_id );
		update_user_meta( $user_id, self::META_PAYMENT_MID, $payment_method_id );
		update_user_meta( $user_id, self::META_FIRST_PAY_ID, $payment_id );
		update_user_meta( $user_id, self::META_NETWORK_TX_ID, $network_id );
		update_user_meta( $user_id, self::META_SUB_ID, $subscription_id );
		update_user_meta( $user_id, self::META_PARENT_ORDER, $order->get_id() );

		BXW_Logger::write(
			'card_profile',
			'Perfil de cartão recorrente WatBot salvo com sucesso (sem dados sensíveis).',
			[
				'order_id' => $order->get_id(),
				'user_id'  => $user_id,
			],
			'info'
		);
		return true;
	}

	public static function get_user_profile( $user_id ) {
		$user_id = absint( $user_id );
		if ( ! $user_id ) {
			return null;
		}
		$parent_order_id = absint( get_user_meta( $user_id, self::META_PARENT_ORDER, true ) );
		if ( $parent_order_id && function_exists( 'wc_get_order' ) ) {
			$order = wc_get_order( $parent_order_id );
			if ( $order ) {
				$profile = self::get_order_profile( $order );
				if ( $profile ) {
					$profile['parent_order_id'] = $parent_order_id;
					return $profile;
				}
			}
		}

		$profile = [
			'customer_id'            => (string) get_user_meta( $user_id, self::META_CUSTOMER_ID, true ),
			'card_id'                => (string) get_user_meta( $user_id, self::META_CARD_ID, true ),
			'payment_method_id'      => (string) get_user_meta( $user_id, self::META_PAYMENT_MID, true ),
			'first_payment_id'       => (string) get_user_meta( $user_id, self::META_FIRST_PAY_ID, true ),
			'network_transaction_id' => (string) get_user_meta( $user_id, self::META_NETWORK_TX_ID, true ),
			'subscription_id'        => (string) get_user_meta( $user_id, self::META_SUB_ID, true ),
			'parent_order_id'        => $parent_order_id,
		];

		if ( '' === $profile['customer_id'] || '' === $profile['card_id'] ) {
			return null;
		}
		return $profile;
	}

	public static function get_order_profile( $order ) {
		if ( is_numeric( $order ) && function_exists( 'wc_get_order' ) ) {
			$order = wc_get_order( absint( $order ) );
		}
		if ( ! $order ) {
			return null;
		}
		$profile = [
			'customer_id'            => (string) $order->get_meta( self::META_CUSTOMER_ID ),
			'card_id'                => (string) $order->get_meta( self::META_CARD_ID ),
			'payment_method_id'      => (string) $order->get_meta( self::META_PAYMENT_MID ),
			'first_payment_id'       => (string) $order->get_meta( self::META_FIRST_PAY_ID ),
			'network_transaction_id' => (string) $order->get_meta( self::META_NETWORK_TX_ID ),
			'subscription_id'        => (string) $order->get_meta( self::META_SUB_ID ),
		];
		if ( '' === $profile['customer_id'] || '' === $profile['card_id'] ) {
			return null;
		}
		return $profile;
	}

	public static function is_card_auto_watbot_order( $order ) {
		if ( ! $order || ! method_exists( $order, 'get_items' ) ) {
			return false;
		}
		foreach ( $order->get_items( 'line_item' ) as $item ) {
			$pid = absint( $item->get_product_id() );
			if ( 'plan' === (string) get_post_meta( $pid, BXW_Subscription::META_ITEM_TYPE, true ) &&
				'card_auto' === (string) get_post_meta( $pid, BXW_Subscription::META_BILLING_MODE, true ) ) {
				return true;
			}
		}
		return false;
	}
}
