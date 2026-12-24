<?php
/**
 * WatBot Automatic Credit-Card Renewal Engine (isolated mirror of BALLX_Socio\AutoPay).
 * Executes Mercado Pago MIT charges using BALLX's existing Dokan_MP_Api,
 * Dokan_MP_Recurring, and Dokan_MP_Split_Calculator classes, strictly isolated
 * under `_bxw_mp_*` user/order metas and platform_vendor_user_id (default 2).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Autopay {

	const META_PROCESSING_ORDER = '_bxw_mp_recurring_processing_order_id';
	const META_SEQUENCE         = '_bxw_mp_recurring_sequence';

	public static function init() {
		// Invoked directly by BXW_Billing_Cron when a card_auto plan reaches expiry.
	}

	/**
	 * Executes a recurring MIT charge for a user's WatBot card_auto subscription.
	 *
	 * @return string|\WP_Error 'approved' | 'pending' | 'in_process' | 'rejected' | WP_Error
	 */
	public static function process_recurring_payment( $user_id ) {
		$user_id = absint( $user_id );
		if ( ! $user_id ) {
			return new WP_Error( 'bxw_invalid_user', 'Usuário inválido para renovação automática.' );
		}

		if ( ! class_exists( '\\Dokan_MP_Api' ) || ! class_exists( '\\Dokan_MP_Recurring' ) || ! class_exists( '\\Dokan_MP_Split_Calculator' ) ) {
			BXW_Logger::write( 'autopay', 'Classes Mercado Pago não carregadas.', [ 'user_id' => $user_id ], 'warning' );
			return new WP_Error( 'bxw_mp_classes_missing', 'Classes do Mercado Pago não estão disponíveis.' );
		}

		$merchant = BXW_Portal::get_merchant_record( $user_id );
		if ( ! is_array( $merchant ) ) {
			return new WP_Error( 'bxw_merchant_missing', 'Assinatura não encontrada.' );
		}
		if ( 'card_auto' !== (string) ( $merchant['billing_mode'] ?? 'pix_link' ) ) {
			return new WP_Error( 'bxw_not_card_auto', 'Esta assinatura não está no modo cartão automático.' );
		}

		$vendor_id = BXW_Subscription::get_platform_vendor_id();
		if ( 0 >= $vendor_id ) {
			return new WP_Error( 'bxw_vendor_missing', 'Conta recebedora da plataforma não configurada.' );
		}

		// Duplicate charge lock
		$processing_order_id = absint( get_user_meta( $user_id, self::META_PROCESSING_ORDER, true ) );
		if ( $processing_order_id && function_exists( 'wc_get_order' ) ) {
			$processing_order = wc_get_order( $processing_order_id );
			if ( $processing_order ) {
				$mp_status = (string) $processing_order->get_meta( '_ballx_mp_status', true );
				if ( in_array( $mp_status, [ 'pending', 'in_process', 'approved' ], true ) ) {
					return $mp_status;
				}
				if ( $processing_order->has_status( [ 'pending', 'on-hold', 'processing', 'completed' ] ) ) {
					return 'pending';
				}
			}
			delete_user_meta( $user_id, self::META_PROCESSING_ORDER );
		}

		$profile = BXW_Card_Profile::get_user_profile( $user_id );
		if ( ! is_array( $profile ) || empty( $profile['customer_id'] ) || empty( $profile['card_id'] ) ) {
			return new WP_Error( 'bxw_card_profile_missing', 'Cartão salvo não encontrado para renovação automática.' );
		}

		$vendor_access_token = \Dokan_MP_Split_Calculator::get_vendor_mp_account( $vendor_id );
		if ( empty( $vendor_access_token ) || is_wp_error( $vendor_access_token ) ) {
			return new WP_Error( 'bxw_vendor_mp_missing', 'A conta da plataforma não possui Mercado Pago conectado.' );
		}

		$tier            = BXW_Subscription::resolve_tier_from_plan( (string) ( $merchant['plan'] ?? 'founders' ) );
		$product_id      = BXW_Subscription::ensure_plan_product( $tier, 'card_auto' );
		$effective_price = BXW_Subscription::get_renewal_price_for_merchant( $merchant );
		$product         = function_exists( 'wc_get_product' ) ? wc_get_product( $product_id ) : false;
		if ( 0 >= $product_id || ! $product || ! function_exists( 'wc_create_order' ) ) {
			return new WP_Error( 'bxw_plan_product_missing', 'Produto do plano não encontrado para renovação.' );
		}

		$renewal_order = wc_create_order( [ 'customer_id' => $user_id ] );
		if ( is_wp_error( $renewal_order ) || ! $renewal_order ) {
			return new WP_Error( 'bxw_renewal_order_failed', 'Não foi possível criar o pedido de renovação.' );
		}

		$item_id = $renewal_order->add_product( $product, 1, [ 'subtotal' => $effective_price, 'total' => $effective_price ] );
		if ( ! $item_id ) {
			$renewal_order->delete( true );
			return new WP_Error( 'bxw_renewal_item_failed', 'Não foi possível adicionar o plano ao pedido de renovação.' );
		}

		$user = get_userdata( $user_id );
		if ( ! empty( $profile['parent_order_id'] ) && function_exists( 'wc_get_order' ) ) {
			$parent_order = wc_get_order( absint( $profile['parent_order_id'] ) );
			if ( $parent_order ) {
				$billing = $parent_order->get_address( 'billing' );
				if ( ! empty( $billing ) ) {
					$renewal_order->set_address( $billing, 'billing' );
				}
			}
		}
		if ( $user && ! $renewal_order->get_billing_email() ) {
			$renewal_order->set_billing_email( $user->user_email );
		}

		$renewal_order->calculate_totals();
		$renewal_order->set_total( $effective_price );
		$renewal_order->set_created_via( 'bxw_recurring' );
		$renewal_order->set_payment_method( 'ballx_mercado_pago' );
		$renewal_order->update_meta_data( '_ballx_mp_vendor_id', $vendor_id );
		$renewal_order->update_meta_data( '_ballx_mp_payment_type', 'credit_card' );
		$renewal_order->update_meta_data( '_ballx_mp_payment_method_id', (string) ( $profile['payment_method_id'] ?? '' ) );
		$renewal_order->update_meta_data( '_bxw_recurring_renewal', 'yes' );
		$renewal_order->save();

		$renewal_order_id = $renewal_order->get_id();
		update_user_meta( $user_id, self::META_PROCESSING_ORDER, $renewal_order_id );

		$application_fee = (float) \Dokan_MP_Split_Calculator::calculate_application_fee( $renewal_order );

		$token_result = \Dokan_MP_Api::create_card_token( $profile['card_id'], $vendor_access_token );
		if ( is_wp_error( $token_result ) || empty( $token_result['id'] ) ) {
			$msg = is_wp_error( $token_result ) ? $token_result->get_error_message() : 'Mercado Pago não retornou token do cartão salvo.';
			self::mark_failed( $renewal_order, $user_id, $msg );
			return is_wp_error( $token_result ) ? $token_result : new WP_Error( 'bxw_card_token_missing', $msg );
		}
		$card_token = sanitize_text_field( (string) $token_result['id'] );

		$sequence_number = max( 1, (int) get_user_meta( $user_id, self::META_SEQUENCE, true ) ) + 1;
		$expire_ts       = ! empty( $merchant['subscription_expires_at'] ) ? strtotime( (string) $merchant['subscription_expires_at'] ) : time();
		$billing_date    = gmdate( 'Y-m-d', $expire_ts > 0 ? $expire_ts : time() );

		$poi = \Dokan_MP_Recurring::get_recurring_transaction_data(
			(string) ( $profile['subscription_id'] ?? '' ),
			(string) ( $profile['network_transaction_id'] ?? '' ),
			(string) ( $profile['first_payment_id'] ?? '' ),
			$sequence_number,
			0,
			1,
			'monthly',
			$billing_date
		);
		if ( ! is_array( $poi ) || empty( $poi ) ) {
			self::mark_failed( $renewal_order, $user_id, 'Dados MIT da recorrência inválidos.' );
			return new WP_Error( 'bxw_mit_data_invalid', 'Dados MIT da recorrência inválidos.' );
		}

		$payer_email = sanitize_email( $renewal_order->get_billing_email() );
		if ( '' === $payer_email && $user ) {
			$payer_email = sanitize_email( $user->user_email );
		}

		$payment_data = [
			'transaction_amount'   => (float) $effective_price,
			'description'          => sprintf( 'Renovação WhatsApp Pro BALLX #%d', $renewal_order_id ),
			'token'                => $card_token,
			'installments'         => 1,
			'payment_method_id'    => (string) ( $profile['payment_method_id'] ?? '' ),
			'application_fee'      => $application_fee,
			'external_reference'   => (string) $renewal_order_id,
			'statement_descriptor' => 'BALLX',
			'payer'                => [
				'id'   => (string) $profile['customer_id'],
				'type' => 'customer',
			],
			'notification_url'     => rest_url( 'ballx-dokan-mp/v1/webhook' ),
			'point_of_interaction' => $poi,
		];
		if ( '' !== $payer_email ) {
			$payment_data['payer']['email'] = $payer_email;
		}

		$idempotency_key = \Dokan_MP_Api::get_or_create_idempotency_key( $renewal_order_id );
		$result          = \Dokan_MP_Api::create_payment( $payment_data, $vendor_access_token, $idempotency_key, true );

		if ( is_wp_error( $result ) ) {
			self::mark_failed( $renewal_order, $user_id, $result->get_error_message() );
			return $result;
		}

		$payment_id = ! empty( $result['id'] ) ? sanitize_text_field( (string) $result['id'] ) : '';
		$status     = ! empty( $result['status'] ) ? sanitize_text_field( (string) $result['status'] ) : 'pending';

		$renewal_order->update_meta_data( '_ballx_mp_payment_id', $payment_id );
		$renewal_order->update_meta_data( '_ballx_mp_vendor_id', $vendor_id );
		$renewal_order->update_meta_data( '_ballx_mp_application_fee', $application_fee );
		$renewal_order->update_meta_data( '_ballx_mp_status', $status );
		$renewal_order->update_meta_data( '_bxw_mp_recurring_sequence', $sequence_number );
		$new_net_id = \Dokan_MP_Recurring::extract_network_transaction_id( $result );
		if ( '' !== $new_net_id ) {
			$renewal_order->update_meta_data( BXW_Card_Profile::META_NETWORK_TX_ID, $new_net_id );
			update_user_meta( $user_id, BXW_Card_Profile::META_NETWORK_TX_ID, $new_net_id );
		}
		$renewal_order->save();

		update_user_meta( $user_id, self::META_SEQUENCE, $sequence_number );

		if ( 'approved' === $status ) {
			$renewal_order->payment_complete( $payment_id );
			$renewal_order->add_order_note( 'Renovação automática WhatsApp Pro BALLX aprovada via Mercado Pago.' );
			delete_user_meta( $user_id, self::META_PROCESSING_ORDER );

			// Activate / extend subscription (idempotent via META_PROCESSED inside handle_order_paid).
			BXW_Subscription::handle_order_paid( $renewal_order_id );
			return 'approved';
		}

		if ( 'rejected' === $status || 'cancelled' === $status ) {
			self::mark_failed( $renewal_order, $user_id, 'Pagamento recorrente recusado (' . $status . ').' );
			return 'rejected';
		}

		return $status;
	}

	private static function mark_failed( $order, $user_id, $reason ) {
		if ( $order && method_exists( $order, 'update_meta_data' ) ) {
			$order->update_meta_data( '_ballx_mp_status', 'rejected' );
			$order->update_status( 'failed', 'WatBot AutoPay: ' . $reason );
			$order->save();
		}
		delete_user_meta( absint( $user_id ), self::META_PROCESSING_ORDER );
		BXW_Logger::write(
			'autopay_failed',
			$reason,
			[
				'user_id'  => absint( $user_id ),
				'order_id' => $order ? $order->get_id() : 0,
			],
			'warning'
		);
	}
}
