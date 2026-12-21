<?php
/**
 * Mercado Pago + WooCommerce Subscription Gate & Billing Bridge (v3.0.0).
 *
 * Mirrors BALLX's existing Mercado Pago recurring product pattern
 * (BALLX_Socio_v3_-MP: _recurring_enabled = 'yes', _frequency = 1, _frequency_cycle = 'month').
 *
 * Security & Commercial Rules:
 *   - Users CANNOT activate WatBot, connect WhatsApp, or call merchant APIs without
 *     an active/grace subscription (enforced server-side on EVERY AJAX handler).
 *   - Order hooks are strictly idempotent via `_bxw_order_processed` meta.
 *   - Staging orders on `environment === 'staging'` are tagged `staging_test` with
 *     R$ 0,00 commercial share per Addendum No. 1 Section 1.5.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Subscription {

	const META_ITEM_TYPE   = '_bxw_item_type'; // plan | ai_pack
	const META_CREDITS     = '_bxw_ai_credits';
	const META_PROCESSED   = '_bxw_order_processed';
	const NONCE_CHECKOUT   = 'bxw_mp_checkout';

	public static function init() {
		add_action( 'woocommerce_payment_complete', [ __CLASS__, 'handle_order_paid' ], 25, 1 );
		add_action( 'woocommerce_order_status_processing', [ __CLASS__, 'handle_order_paid' ], 25, 1 );
		add_action( 'woocommerce_order_status_completed', [ __CLASS__, 'handle_order_paid' ], 25, 1 );

		add_action( 'wp_ajax_bxw_start_checkout', [ __CLASS__, 'handle_ajax_checkout' ] );
		add_action( 'ballx_watbot_cron_tick', [ __CLASS__, 'process_expirations' ] );
	}

	/* =====================================================================
	 * INÍCIO BLOCO 1 — GATE DE ASSINATURA (START BLOCK 1 — SUB GATE)
	 * ===================================================================== */
	public static function has_active_subscription( $user_id ) {
		$user_id = (int) $user_id;
		if ( 0 >= $user_id ) {
			return false;
		}

		$record = BXW_Portal::get_merchant_record( $user_id );
		$active = false;

		if ( is_array( $record ) ) {
			$sub_status = isset( $record['subscription_status'] ) ? (string) $record['subscription_status'] : '';
			if ( in_array( $sub_status, [ 'active', 'grace' ], true ) ) {
				$expires = isset( $record['subscription_expires_at'] ) ? (string) $record['subscription_expires_at'] : '';
				if ( '' === $expires || strtotime( $expires ) >= time() ) {
					$active = true;
				}
			}
		}

		/**
		 * Allows BALLX Menu da Conta / tests to override subscription status.
		 */
		return (bool) apply_filters( 'ballx_watbot_user_has_active_subscription', $active, $user_id );
	}

	public static function get_user_discount_pct( $user_id ) {
		$max_disc = max( 0, min( 60, (int) BXW_Settings::get( 'max_token_discount_pct', '40' ) ) );
		$raw      = (int) apply_filters( 'ballx_watbot_user_discount_pct', 0, (int) $user_id );
		return max( 0, min( $max_disc, $raw ) );
	}

	public static function get_plan_price_for_user( $user_id ) {
		$base     = (float) BXW_Settings::get( 'plan_founder_price_brl', '149' );
		$min      = (float) BXW_Settings::get( 'plan_min_price_brl', '299' );
		$disc_pct = self::get_user_discount_pct( $user_id );

		if ( 0 < $disc_pct ) {
			$full       = (float) BXW_Settings::get( 'plan_full_price_brl', '499' );
			$discounted = round( $full * ( 1 - ( $disc_pct / 100 ) ), 2 );
			return max( min( $base, $min ), $discounted );
		}
		return max( 0.0, $base );
	}

	public static function get_pack_catalog() {
		return [
			1000  => [
				'credits'     => 1000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_1000_price_brl', '39' ),
				'setting_key' => 'wc_product_id_pack_1000',
				'label'       => '+1.000 respostas de IA',
			],
			2000  => [
				'credits'     => 2000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_2000_price_brl', '69' ),
				'setting_key' => 'wc_product_id_pack_2000',
				'label'       => '+2.000 respostas de IA',
			],
			3000  => [
				'credits'     => 3000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_3000_price_brl', '99' ),
				'setting_key' => 'wc_product_id_pack_3000',
				'label'       => '+3.000 respostas de IA',
			],
			10000 => [
				'credits'     => 10000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_10000_price_brl', '249' ),
				'setting_key' => 'wc_product_id_pack_10000',
				'label'       => '+10.000 respostas de IA',
			],
		];
	}
	/* ===== FIM BLOCO 1 — GATE DE ASSINATURA (END BLOCK 1) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 2 — PRODUTOS WOOCOMMERCE / MERCADO PAGO (START BLOCK 2)
	 * ===================================================================== */
	private static function ensure_plan_product() {
		$mapped_id = (int) BXW_Settings::get( 'wc_product_id_plan', 0 );
		if ( 0 < $mapped_id && 'product' === get_post_type( $mapped_id ) ) {
			return $mapped_id;
		}
		if ( ! class_exists( 'WC_Product_Simple' ) ) {
			return 0;
		}

		$price = (float) BXW_Settings::get( 'plan_founder_price_brl', '149' );
		$prod  = new WC_Product_Simple();
		$prod->set_name( 'WhatsApp Pro BALLX — Plano Fundador (Mensal)' );
		$prod->set_status( 'publish' );
		$prod->set_catalog_visibility( 'hidden' );
		$prod->set_virtual( true );
		$prod->set_sold_individually( true );
		$prod->set_regular_price( (string) $price );
		$prod->set_price( (string) $price );
		$prod->set_description( 'Assinatura mensal WatBot / WhatsApp Pro via Mercado Pago (PIX ou Cartão).' );
		$pid = (int) $prod->save();

		if ( 0 < $pid ) {
			// Match BALLX Mercado Pago recurring metadata conventions.
			update_post_meta( $pid, self::META_ITEM_TYPE, 'plan' );
			update_post_meta( $pid, '_recurring_enabled', 'yes' );
			update_post_meta( $pid, '_frequency', 1 );
			update_post_meta( $pid, '_frequency_cycle', 'month' );
			BXW_Settings::save( [ 'wc_product_id_plan' => (string) $pid ] );
		}
		return $pid;
	}

	private static function ensure_pack_product( $credits ) {
		$catalog = self::get_pack_catalog();
		if ( ! isset( $catalog[ $credits ] ) ) {
			return 0;
		}
		$cfg       = $catalog[ $credits ];
		$mapped_id = (int) BXW_Settings::get( $cfg['setting_key'], 0 );
		if ( 0 < $mapped_id && 'product' === get_post_type( $mapped_id ) ) {
			return $mapped_id;
		}
		if ( ! class_exists( 'WC_Product_Simple' ) ) {
			return 0;
		}

		$prod = new WC_Product_Simple();
		$prod->set_name( 'Pacote Extra WatBot IA — ' . $cfg['label'] );
		$prod->set_status( 'publish' );
		$prod->set_catalog_visibility( 'hidden' );
		$prod->set_virtual( true );
		$prod->set_regular_price( (string) $cfg['price_brl'] );
		$prod->set_price( (string) $cfg['price_brl'] );
		$pid = (int) $prod->save();

		if ( 0 < $pid ) {
			update_post_meta( $pid, self::META_ITEM_TYPE, 'ai_pack' );
			update_post_meta( $pid, self::META_CREDITS, (int) $credits );
			BXW_Settings::save( [ $cfg['setting_key'] => (string) $pid ] );
		}
		return $pid;
	}

	public static function handle_ajax_checkout() {
		BXW_Utils::clean_output_buffers();

		if ( ! is_user_logged_in() ) {
			wp_send_json_error( [ 'message' => __( 'Faça login na sua conta BALLX para assinar.', 'ballx-watbot-connect' ) ], 401 );
		}
		if ( false === check_ajax_referer( BXW_Portal::NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sessão expirada. Atualize a página.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( ! function_exists( 'WC' ) || ! WC()->cart ) {
			wp_send_json_error( [ 'message' => __( 'WooCommerce / Mercado Pago não disponível no momento.', 'ballx-watbot-connect' ) ], 503 );
		}

		$item_type = isset( $_POST['item_type'] ) ? sanitize_key( wp_unslash( $_POST['item_type'] ) ) : 'plan';
		$credits   = isset( $_POST['credits'] ) ? (int) $_POST['credits'] : 0;

		if ( 'ai_pack' === $item_type ) {
			if ( ! self::has_active_subscription( get_current_user_id() ) ) {
				wp_send_json_error( [ 'message' => __( 'Ative o Plano Fundador antes de comprar pacotes extras de IA.', 'ballx-watbot-connect' ) ], 403 );
			}
			$product_id = self::ensure_pack_product( $credits );
		} else {
			$product_id = self::ensure_plan_product();
		}

		if ( 0 >= $product_id ) {
			wp_send_json_error( [ 'message' => __( 'Não foi possível preparar o produto no Mercado Pago / WooCommerce.', 'ballx-watbot-connect' ) ], 500 );
		}

		WC()->cart->empty_cart();
		$added = WC()->cart->add_to_cart( $product_id, 1 );
		if ( ! $added ) {
			wp_send_json_error( [ 'message' => __( 'Erro ao adicionar o plano ao carrinho.', 'ballx-watbot-connect' ) ], 500 );
		}

		wp_send_json_success(
			[
				'checkout_url' => esc_url_raw( wc_get_checkout_url() ),
				'message'      => __( 'Redirecionando para o checkout Mercado Pago...', 'ballx-watbot-connect' ),
			]
		);
	}
	/* ===== FIM BLOCO 2 — PRODUTOS WOOCOMMERCE / MERCADO PAGO (END BLOCK 2) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 3 — ATIVAÇÃO PÓS-PAGAMENTO (START BLOCK 3 — FULFILLMENT)
	 * Idempotent fulfillment for Mercado Pago orders + Addendum Sec 1.5 tagging.
	 * ===================================================================== */
	public static function handle_order_paid( $order_id ) {
		if ( ! $order_id || ! function_exists( 'wc_get_order' ) ) {
			return;
		}
		$order = wc_get_order( (int) $order_id );
		if ( ! $order || 'yes' === $order->get_meta( self::META_PROCESSED, true ) ) {
			return;
		}

		$user_id = (int) $order->get_user_id();
		$user    = 0 < $user_id ? get_userdata( $user_id ) : false;
		if ( ! $user ) {
			return;
		}

		$plan_pid    = (int) BXW_Settings::get( 'wc_product_id_plan', 0 );
		$is_staging  = ( 'staging' === BXW_Settings::get( 'environment', 'staging' ) );
		$share_pct   = ( (float) BXW_Settings::get( 'sell_tech_share_pct', '35' ) ) / 100;
		$did_process = false;

		foreach ( $order->get_items() as $item ) {
			if ( ! $item instanceof WC_Order_Item_Product ) {
				continue;
			}
			$pid       = (int) $item->get_product_id();
			$item_type = (string) get_post_meta( $pid, self::META_ITEM_TYPE, true );
			$qty       = max( 1, (int) $item->get_quantity() );
			$gross_brl = (float) $item->get_total();

			if ( 'plan' === $item_type || ( 0 < $plan_pid && $pid === $plan_pid ) ) {
				self::activate_user_subscription( $user, (int) $order_id, 30 * $qty, $gross_brl, $is_staging, $share_pct );
				$order->add_order_note( 'BALLX WatBot Pro ativado via Mercado Pago (usuário #' . $user_id . ').' );
				$did_process = true;
			} elseif ( 'ai_pack' === $item_type ) {
				$credits = (int) get_post_meta( $pid, self::META_CREDITS, true ) * $qty;
				if ( 0 < $credits ) {
					self::grant_ai_pack( $user, (int) $order_id, $credits, $gross_brl, $is_staging, $share_pct );
					$order->add_order_note( 'BALLX WatBot +' . $credits . ' respostas de IA creditadas.' );
					$did_process = true;
				}
			}
		}

		if ( $did_process ) {
			$order->update_meta_data( self::META_PROCESSED, 'yes' );
			$order->save();
		}
	}

	public static function activate_user_subscription( WP_User $user, $order_id, $days = 30, $gross_brl = 0.0, $is_staging = false, $share_pct = 0.35 ) {
		$external_id = 'wp-' . (int) $user->ID;
		$now_ts      = time();
		$expires_at  = gmdate( 'Y-m-d H:i:s', $now_ts + ( max( 1, (int) $days ) * DAY_IN_SECONDS ) );
		$now_sql     = current_time( 'mysql' );
		$ai_limit    = (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );

		// Provision or reactivate workspace on WatBot Cloud API.
		$account_id = '';
		if ( BXW_API_Client::is_configured() ) {
			$res = BXW_API_Client::provision_merchant(
				[
					'external_merchant_id'   => $external_id,
					'email'                  => (string) $user->user_email,
					'business_name'          => sanitize_text_field( $user->display_name ? $user->display_name : $user->user_login ),
					'full_name'              => sanitize_text_field( $user->display_name ? $user->display_name : $user->user_login ),
					'ballx_username'         => sanitize_user( $user->user_login, true ),
					'phone'                  => BXW_Utils::get_user_verified_phone( $user->ID ),
					'plan'                   => 'founders',
					'ai_monthly_reply_limit' => 0 < $ai_limit ? $ai_limit : 1000,
					'locale'                 => 'pt',
				],
				'mp-order-' . (int) $order_id . '-' . $external_id
			);
			if ( ! is_wp_error( $res ) && ! empty( $res['merchant']['account_id'] ) ) {
				$account_id = sanitize_text_field( (string) $res['merchant']['account_id'] );
			}
			BXW_API_Client::update_merchant_status( $external_id, 'active' );
		}

		global $wpdb;
		$merchants = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' !== $merchants ) {
			$existing_id = $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM %i WHERE external_merchant_id = %s LIMIT 1', $merchants, $external_id ) );
			$row         = [
				'wp_user_id'              => (int) $user->ID,
				'external_merchant_id'    => $external_id,
				'business_name'           => sanitize_text_field( $user->display_name ? $user->display_name : $user->user_login ),
				'email'                   => sanitize_email( $user->user_email ),
				'plan'                    => 'founders',
				'status'                  => 'active',
				'subscription_status'     => 'active',
				'subscription_expires_at' => $expires_at,
				'last_order_id'           => (int) $order_id,
				'ai_monthly_limit'        => 0 < $ai_limit ? $ai_limit : 1000,
				'updated_at'              => $now_sql,
			];
			if ( '' !== $account_id ) {
				$row['watbot_account_id'] = $account_id;
			}
			if ( $existing_id ) {
				$wpdb->update( $merchants, $row, [ 'id' => (int) $existing_id ] );
			} else {
				$row['created_at'] = $now_sql;
				$wpdb->insert( $merchants, $row );
			}
			wp_cache_delete( 'bxw_merchant_user_' . (int) $user->ID, 'bxw' );
			wp_cache_delete( 'bxw_admin_overview', 'bxw' );
		}

		self::record_ledger_entry( $user->ID, $external_id, 'subscription', $order_id, $gross_brl, $is_staging, $share_pct );
		do_action( 'ballx_watbot_subscription_activated', (int) $user->ID, (int) $order_id, $expires_at );
	}

	private static function grant_ai_pack( WP_User $user, $order_id, $credits, $gross_brl, $is_staging, $share_pct ) {
		$external_id = 'wp-' . (int) $user->ID;
		if ( BXW_API_Client::is_configured() ) {
			BXW_API_Client::grant_ai_credits( $external_id, (int) $credits, 'wc-' . (int) $order_id, 'addon' );
			BXW_API_Client::flush_merchant_caches( $external_id );
		}
		self::record_ledger_entry( $user->ID, $external_id, 'ai_pack', $order_id, $gross_brl, $is_staging, $share_pct );
	}

	private static function record_ledger_entry( $user_id, $external_id, $type, $order_id, $gross_brl, $is_staging, $share_pct ) {
		global $wpdb;
		$ledger = BXW_Utils::allowed_table( BXW_Activator::payout_ledger_table() );
		if ( '' === $ledger ) {
			return;
		}
		// Addendum No. 1 Section 1.5: Staging validation tests are strictly non-commercial.
		$effective_gross = $is_staging ? 0.00 : round( (float) $gross_brl, 2 );
		$st_share        = $is_staging ? 0.00 : round( $effective_gross * (float) $share_pct, 2 );
		$bx_share        = $is_staging ? 0.00 : round( $effective_gross - $st_share, 2 );

		$wpdb->insert(
			$ledger,
			[
				'period_month'         => gmdate( 'Y-m' ),
				'wp_user_id'           => (int) $user_id,
				'external_merchant_id' => sanitize_text_field( (string) $external_id ),
				'entry_type'           => $is_staging ? 'staging_test' : sanitize_key( (string) $type ),
				'order_id'             => (int) $order_id,
				'gross_brl'            => $effective_gross,
				'sell_tech_share_brl'  => $st_share,
				'ballx_share_brl'      => $bx_share,
				'status'               => $is_staging ? 'non_commercial' : 'pending',
				'notes'                => $is_staging ? 'Teste staging (Aditivo 1 Sec 1.5)' : 'Mercado Pago',
				'created_at'           => current_time( 'mysql' ),
			]
		);
		wp_cache_delete( 'bxw_payout_rows', 'bxw' );
	}

	public static function process_expirations() {
		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' === $table ) {
			return;
		}

		$grace_days = max( 1, (int) BXW_Settings::get( 'grace_days', '5' ) );
		$now_sql    = gmdate( 'Y-m-d H:i:s' );
		$grace_cut  = gmdate( 'Y-m-d H:i:s', time() - ( $grace_days * DAY_IN_SECONDS ) );

		$expired = (array) $wpdb->get_results(
			$wpdb->prepare(
				'SELECT id, wp_user_id, external_merchant_id, subscription_status, subscription_expires_at FROM %i WHERE subscription_status IN (%s, %s) AND subscription_expires_at IS NOT NULL AND subscription_expires_at < %s LIMIT %d',
				$table,
				'active',
				'grace',
				$now_sql,
				50
			),
			ARRAY_A
		);

		foreach ( $expired as $row ) {
			$exp_ts = strtotime( (string) $row['subscription_expires_at'] );
			if ( 'active' === $row['subscription_status'] && $exp_ts >= strtotime( $grace_cut ) ) {
				$wpdb->update(
					$table,
					[
						'subscription_status' => 'grace',
						'updated_at'          => current_time( 'mysql' ),
					],
					[ 'id' => (int) $row['id'] ]
				);
			} else {
				$wpdb->update(
					$table,
					[
						'subscription_status' => 'suspended',
						'status'              => 'suspended',
						'updated_at'          => current_time( 'mysql' ),
					],
					[ 'id' => (int) $row['id'] ]
				);
				if ( BXW_API_Client::is_configured() && ! empty( $row['external_merchant_id'] ) ) {
					BXW_API_Client::update_merchant_status( (string) $row['external_merchant_id'], 'suspended' );
				}
			}
			wp_cache_delete( 'bxw_merchant_user_' . (int) $row['wp_user_id'], 'bxw' );
		}
		if ( ! empty( $expired ) ) {
			wp_cache_delete( 'bxw_admin_overview', 'bxw' );
		}
	}
	/* ===== FIM BLOCO 3 — ATIVAÇÃO PÓS-PAGAMENTO (END BLOCK 3) ===== */
}
