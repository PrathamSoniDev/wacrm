<?php
/**
 * Mercado Pago + WooCommerce Subscription Gate & Direct Checkout Bridge — v6.0.0.
 *
 * Fixes ALL billing & checkout issues from Thiago's Staging Test Report:
 *   - Issue #1: Assigns explicit `platform_vendor_user_id` (default 2) as `post_author`
 *     on every plan & AI pack product (never 0, never buyer ID).
 *   - Issue #2: Removes ALL BALLX Sócio metas (`_recurring_enabled`, `_frequency*`,
 *     `_ballx_socio_plan`) from WatBot products. Maintains separate `card_auto` and
 *     `pix_link` products per tier (Pro & Business) and hooks
 *     `ballx_mp_is_subscription_product` (`true` ONLY for `card_auto` plan products).
 *   - Issue #4: Preserves remaining days when renewing early (`max(now, expiry) + 30d`).
 *   - Issue #6: Stores real computed 35%/65% values in `wp_bxw_payout_ledger` even in
 *     staging while preserving `status = 'non_commercial'` and `entry_type = 'staging_test'`.
 *   - Issue #8: Exposes `sync_all_products()` called when saving Plans & AI Packs tab.
 *   - Commercial Pilot: First 5 sales receive **Business** at R$ 149/month locked for
 *     1 year (`pilot_locked_until`), then subscription page displays both Pro & Business.
 *   - Signed 7-day renewal checkout links (`?bxw_renew=1`) for WhatsApp & Email reminders.
 *   - Generates & syncs per-merchant scoped `bot_api_key` (Function 1) to WatBot Cloud.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Subscription {

	const META_ITEM_TYPE    = '_bxw_item_type';    // plan | ai_pack
	const META_PLAN_TIER    = '_bxw_plan_tier';    // pro | business
	const META_BILLING_MODE = '_bxw_billing_mode'; // card_auto | pix_link
	const META_CREDITS      = '_bxw_ai_credits';
	const META_PROCESSED    = '_bxw_order_processed';
	const NONCE_CHECKOUT    = 'bxw_mp_checkout';

	/** Legacy Sócio metas that MUST be scrubbed from WatBot products. */
	private static $legacy_socio_metas = [
		'_recurring_enabled',
		'_frequency',
		'_frequency_cycle',
		'_initial_fee',
		'_recurring_max_cycles',
		'_ballx_socio_plan',
		'_ballx_manual_payment_enabled',
	];

	/** @var bool Internal flag enabled ONLY inside handle_direct_checkout(). */
	private static $bypassing_validation = false;

	public static function init() {
		add_action( 'woocommerce_payment_complete', [ __CLASS__, 'handle_order_paid' ], 25, 1 );
		add_action( 'woocommerce_order_status_processing', [ __CLASS__, 'handle_order_paid' ], 25, 1 );
		add_action( 'woocommerce_order_status_completed', [ __CLASS__, 'handle_order_paid' ], 25, 1 );

		// BALLX Mercado Pago 1.13.4 subscription filter (exact contract!).
		add_filter( 'ballx_mp_is_subscription_product', [ __CLASS__, 'filter_mp_subscription_product' ], 10, 2 );

		// BALLX 6.0.1: produto de cartão não entra no carrinho enquanto o cartão estiver desligado.
		add_filter( 'woocommerce_add_to_cart_validation', [ __CLASS__, 'block_card_product_when_disabled' ], 20, 2 );

		// Direct frontend checkout + 7-day HMAC-signed renewal link handler.
		add_action( 'template_redirect', [ __CLASS__, 'handle_direct_checkout' ], 1 );
		add_action( 'wp_ajax_bxw_start_checkout', [ __CLASS__, 'handle_ajax_checkout' ] );

		add_filter( 'woocommerce_is_purchasable', [ __CLASS__, 'force_bxw_product_purchasable' ], 999, 2 );
		add_filter( 'woocommerce_add_to_cart_validation', [ __CLASS__, 'allow_bxw_add_to_cart' ], 999, 3 );
		add_action( 'woocommerce_before_calculate_totals', [ __CLASS__, 'apply_dynamic_cart_price' ], 20, 1 );
	}

	/* =====================================================================
	 * BLOCO 1 — VENDOR DA PLATAFORMA & FILTRO MERCADO PAGO 1.13.4
	 * ===================================================================== */
	public static function get_platform_vendor_id() {
		$configured = (int) BXW_Settings::get( 'platform_vendor_user_id', 2 );
		return $configured > 0 ? $configured : 2;
	}

	/**
	 * Exact contract for BALLX Mercado Pago 1.13.4:
	 * Returns true ONLY for WatBot's automatic-card plan products.
	 * Pix-with-link plans and AI packs MUST return false.
	 */
	public static function filter_mp_subscription_product( $is_subscription, $product_id ) {
		$product_id = (int) $product_id;
		if ( 0 >= $product_id ) {
			return $is_subscription;
		}
		if ( ! self::is_bxw_product( $product_id ) ) {
			return $is_subscription;
		}
		$item_type    = (string) get_post_meta( $product_id, self::META_ITEM_TYPE, true );
		$billing_mode = (string) get_post_meta( $product_id, self::META_BILLING_MODE, true );
		if ( 'plan' === $item_type && 'card_auto' === $billing_mode ) {
			return true;
		}
		return false;
	}

	public static function is_bxw_product( $product_id ) {
		$product_id = (int) $product_id;
		if ( 0 >= $product_id ) {
			return false;
		}
		$type = (string) get_post_meta( $product_id, self::META_ITEM_TYPE, true );
		if ( in_array( $type, [ 'plan', 'ai_pack' ], true ) ) {
			return true;
		}
		$mapped_keys = [
			'wc_product_id_plan',
			'wc_product_id_plan_pro_card',
			'wc_product_id_plan_pro_pix',
			'wc_product_id_plan_business_card',
			'wc_product_id_plan_business_pix',
		];
		foreach ( $mapped_keys as $key ) {
			if ( $product_id === (int) BXW_Settings::get( $key, 0 ) && 0 < $product_id ) {
				return true;
			}
		}
		foreach ( self::get_pack_catalog() as $cfg ) {
			$pack_pid = (int) BXW_Settings::get( $cfg['setting_key'], 0 );
			if ( 0 < $pack_pid && $pack_pid === $product_id ) {
				return true;
			}
		}
		return false;
	}

	public static function force_bxw_product_purchasable( $purchasable, $product ) {
		if ( is_object( $product ) && method_exists( $product, 'get_id' ) && self::is_bxw_product( $product->get_id() ) ) {
			return true;
		}
		return $purchasable;
	}

	public static function allow_bxw_add_to_cart( $passed, $product_id, $quantity ) {
		if ( self::$bypassing_validation && self::is_bxw_product( $product_id ) ) {
			return true;
		}
		// ===== INÍCIO BLOCO BALLX 6.0.1 — SEM COMPRA POR LINK DIRETO DO PRODUTO =====
		// Plano e pacote só entram no carrinho pelo botão do painel (que calcula o preço certo:
		// piloto, fundador, cheio ou com BALLX). Pelo ?add-to-cart= o preço calculado era pulado.
		if ( self::is_bxw_product( $product_id ) ) {
			if ( function_exists( 'wc_add_notice' ) ) {
				wc_add_notice( __( 'Assine pelo painel WhatsApp Pro para receber o preço certo do seu plano.', 'ballx-watbot-connect' ), 'error' );
			}
			return false;
		}
		// ===== FIM BLOCO BALLX 6.0.1 =====
		return $passed;
	}

	public static function apply_dynamic_cart_price( $cart ) {
		if ( ! is_object( $cart ) || ! method_exists( $cart, 'get_cart' ) ) {
			return;
		}
		if ( is_admin() && ( ! defined( 'DOING_AJAX' ) || ! DOING_AJAX ) ) {
			return;
		}
		foreach ( $cart->get_cart() as $item ) {
			if ( isset( $item['_bxw_custom_price'] ) && is_numeric( $item['_bxw_custom_price'] ) && isset( $item['data'] ) && is_object( $item['data'] ) && method_exists( $item['data'], 'set_price' ) ) {
				$price = max( 0.0, (float) $item['_bxw_custom_price'] );
				$item['data']->set_price( $price );
			}
		}
	}

	/* =====================================================================
	 * BLOCO 2 — PLANOS (PRO / BUSINESS), PILOTO 5 VAGAS E PREÇOS
	 * ===================================================================== */
	public static function normalize_tier( $raw ) {
		$slug = sanitize_key( (string) $raw );
		return in_array( $slug, [ 'business', 'business_pilot' ], true ) ? 'business' : 'pro';
	}

	public static function normalize_billing_mode( $raw ) {
		$slug = sanitize_key( (string) $raw );
		return 'card_auto' === $slug ? 'card_auto' : 'pix_link';
	}

	/* ===== INÍCIO BLOCO BALLX 6.0.1 — TRAVA DO CARTÃO AUTOMÁTICO =====
	 * Enquanto o Mercado Pago não liberar a recorrência no cartão, a opção fica
	 * desligada no admin (Planos → Cartão de crédito automático).
	 * Desligada: o que o lojista pedir como cartão vira Pix, e o produto de cartão
	 * não entra no carrinho nem por link direto.
	 */
	public static function is_card_auto_enabled() {
		return '1' === (string) BXW_Settings::get( 'card_auto_enabled', '0' );
	}

	/** Usado SÓ onde o lojista escolhe (tela e link de checkout). */
	public static function allowed_billing_mode( $raw ) {
		$mode = self::normalize_billing_mode( $raw );
		if ( 'card_auto' === $mode && ! self::is_card_auto_enabled() ) {
			return 'pix_link';
		}
		return $mode;
	}

	public static function block_card_product_when_disabled( $passed, $product_id ) {
		if ( ! $passed || self::is_card_auto_enabled() ) {
			return $passed;
		}
		if ( 'card_auto' === (string) get_post_meta( (int) $product_id, self::META_BILLING_MODE, true ) ) {
			wc_add_notice( __( 'O pagamento por cartão automático ainda não está disponível. Escolha o Pix.', 'ballx-watbot-connect' ), 'error' );
			return false;
		}
		return $passed;
	}
	/* ===== FIM BLOCO BALLX 6.0.1 ===== */

	public static function resolve_tier_from_plan( $plan_slug ) {
		$slug = sanitize_key( (string) $plan_slug );
		return in_array( $slug, [ 'business', 'business_pilot' ], true ) ? 'business' : 'pro';
	}

	public static function get_plan_label( $plan_slug ) {
		$slug = sanitize_key( (string) $plan_slug );
		if ( 'business_pilot' === $slug ) {
			return 'WhatsApp Pro BALLX — Business Piloto';
		}
		if ( 'business' === $slug ) {
			return 'WhatsApp Pro BALLX — Business';
		}
		return 'WhatsApp Pro BALLX — Pro';
	}

	public static function get_pilot_business_sold_count() {
		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' === $table ) {
			return 0;
		}
		$count = $wpdb->get_var(
			$wpdb->prepare(
				'SELECT COUNT(DISTINCT wp_user_id) FROM %i WHERE plan = %s OR pilot_locked_until IS NOT NULL',
				$table,
				'business_pilot'
			)
		);
		return max( 0, (int) $count );
	}

	public static function is_pilot_business_available() {
		if ( '1' !== BXW_Settings::get( 'pilot_business_enabled', '1' ) ) {
			return false;
		}
		// BALLX 6.0.1: vagas = 0 desliga o piloto (antes o mínimo forçado era 1).
		$slots = max( 0, (int) BXW_Settings::get( 'pilot_business_slots', '5' ) );
		if ( 0 === $slots ) {
			return false;
		}
		return self::get_pilot_business_sold_count() < $slots;
	}

	public static function get_pilot_slots_remaining() {
		$slots = max( 0, (int) BXW_Settings::get( 'pilot_business_slots', '5' ) );
		return max( 0, $slots - self::get_pilot_business_sold_count() );
	}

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
				if ( '' === $expires || strtotime( $expires ) >= time() || 'grace' === $sub_status ) {
					$active = true;
				}
			}
		}

		return (bool) apply_filters( 'ballx_watbot_user_has_active_subscription', $active, $user_id );
	}

	public static function get_user_discount_pct( $user_id ) {
		$max_disc = max( 0, min( 60, (int) BXW_Settings::get( 'max_token_discount_pct', '40' ) ) );
		$raw      = (int) apply_filters( 'ballx_watbot_user_discount_pct', 0, (int) $user_id );
		return max( 0, min( $max_disc, $raw ) );
	}

	/**
	 * Computes effective monthly price honoring:
	 *   1. Existing user's 1-year locked Business Pilot price (R$ 149/mo).
	 *   2. Active Pilot Business slots (< 5 sold) => R$ 149/mo for Business!
	 *   3. Post-pilot Pro / Business founder price with optional BALLX token discount.
	 */
	public static function get_plan_price_for_user( $user_id, $tier = 'pro' ) {
		$tier     = self::normalize_tier( $tier );
		$existing = $user_id > 0 ? BXW_Portal::get_merchant_record( $user_id ) : null;

		// Preserve 1-year locked pilot price on renewal
		if ( 'business' === $tier && is_array( $existing ) && ! empty( $existing['pilot_locked_until'] ) ) {
			$locked_ts = strtotime( (string) $existing['pilot_locked_until'] );
			if ( $locked_ts && $locked_ts > time() ) {
				return max( 1.0, (float) BXW_Settings::get( 'pilot_business_price_brl', '149' ) );
			}
		}

		// New subscriber while pilot slots are open -> Business at pilot price (R$ 149)
		if ( 'business' === $tier && self::is_pilot_business_available() ) {
			return max( 1.0, (float) BXW_Settings::get( 'pilot_business_price_brl', '149' ) );
		}

		if ( 'business' === $tier ) {
			$base = (float) BXW_Settings::get( 'plan_business_founder_price_brl', '249' );
			$min  = (float) BXW_Settings::get( 'plan_business_min_price_brl', '399' );
			$full = (float) BXW_Settings::get( 'plan_business_full_price_brl', '599' );
		} else {
			$base = (float) BXW_Settings::get( 'plan_founder_price_brl', '149' );
			$min  = (float) BXW_Settings::get( 'plan_min_price_brl', '299' );
			$full = (float) BXW_Settings::get( 'plan_full_price_brl', '499' );
		}

		// ===== INÍCIO BLOCO BALLX 6.0.1 — VAGAS FUNDADOR VALEM DE VERDADE =====
		// Preço Fundador só para quem já é Fundador (guarda o preço na renovação)
		// ou enquanto ainda há vaga. Vagas acabaram (ou 0) → preço Cheio.
		$is_founder_price = true;
		if ( ! self::is_founder_user( $user_id ) && ! self::is_founder_available() ) {
			$base             = $full;
			$is_founder_price = false;
		}
		// ===== FIM BLOCO BALLX 6.0.1 =====

		// ===== INÍCIO BLOCO BALLX 6.0.1 — PREÇO COM BALLX (QUEM MANTÉM TOKENS) =====
		// O BALLX Pay responde só "sim/não": o usuário mantém BALLX suficiente na carteira?
		// Sim → paga o "Mín. c/ BALLX" do admin (ou o preço atual, se já for menor).
		// O cliente não envia BALLX. Vendeu os tokens → volta ao preço normal na renovação.
		// Preço Fundador não recebe o preço com BALLX (já é o preço especial).
		if ( ! $is_founder_price && $min > 0 && self::is_ballx_holder( $user_id ) ) {
			return max( 0.0, min( $base, $min ) );
		}
		// ===== FIM BLOCO BALLX 6.0.1 =====

		$disc_pct = self::get_user_discount_pct( $user_id );
		if ( 0 < $disc_pct ) {
			$discounted = round( $full * ( 1 - ( $disc_pct / 100 ) ), 2 );
			return max( min( $base, $min ), $discounted );
		}
		return max( 0.0, $base );
	}

	/* ===== INÍCIO BLOCO BALLX 6.0.1 — TEM BALLX SUFICIENTE? =====
	 * Pergunta ao BALLX Pay (ouvido 'ballx_watbot_user_ballx_balance') quantas BALLX
	 * o usuário tem na carteira e compara com o "Saldo mínimo de BALLX" deste painel.
	 * Sem BALLX Pay ou sem carteira = não tem (null).
	 */
	public static function is_ballx_holder( $user_id ) {
		$user_id = (int) $user_id;
		$minimo  = (float) BXW_Settings::get( 'ballx_min_balance', '1000' );
		if ( $user_id <= 0 || $minimo <= 0 ) {
			return false;
		}
		$saldo = apply_filters( 'ballx_watbot_user_ballx_balance', null, $user_id );
		if ( null === $saldo || ! is_numeric( $saldo ) ) {
			return false;
		}
		return (float) $saldo >= $minimo;
	}
	/* ===== FIM BLOCO BALLX 6.0.1 ===== */

	/* ===== INÍCIO BLOCO BALLX 6.0.1 — QUEM É FUNDADOR =====
	 * Fundador = os primeiros N lojistas que já PAGARAM (last_order_id > 0),
	 * fora do Piloto Business, pela ordem de entrada. N = "Vagas Fundador" no admin.
	 */
	public static function get_founder_user_ids() {
		static $cache = null;
		if ( null !== $cache ) {
			return $cache;
		}
		$cache = [];
		$slots = max( 0, (int) BXW_Settings::get( 'plan_founder_slots', '50' ) );
		if ( 0 === $slots ) {
			return $cache;
		}
		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' === $table ) {
			return $cache;
		}
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				'SELECT wp_user_id FROM %i WHERE last_order_id > 0 AND pilot_locked_until IS NULL AND plan <> %s ORDER BY id ASC LIMIT %d',
				$table,
				'business_pilot',
				$slots
			)
		);
		$cache = array_map( 'intval', (array) $ids );
		return $cache;
	}

	public static function is_founder_user( $user_id ) {
		$user_id = (int) $user_id;
		return $user_id > 0 && in_array( $user_id, self::get_founder_user_ids(), true );
	}

	public static function is_founder_available() {
		$slots = max( 0, (int) BXW_Settings::get( 'plan_founder_slots', '50' ) );
		return $slots > 0 && count( self::get_founder_user_ids() ) < $slots;
	}
	/* ===== FIM BLOCO BALLX 6.0.1 ===== */

	public static function get_renewal_price_for_merchant( array $merchant ) {
		$user_id = (int) ( $merchant['wp_user_id'] ?? 0 );
		$tier    = self::resolve_tier_from_plan( (string) ( $merchant['plan'] ?? 'founders' ) );
		return self::get_plan_price_for_user( $user_id, $tier );
	}

	public static function get_pack_price_for_user( $user_id, $credits ) {
		$catalog = self::get_pack_catalog();
		if ( ! isset( $catalog[ $credits ] ) ) {
			return 0.0;
		}
		$base     = (float) $catalog[ $credits ]['price_brl'];
		$disc_pct = self::get_user_discount_pct( $user_id );
		if ( 0 < $disc_pct ) {
			return max( 1.0, round( $base * ( 1 - ( $disc_pct / 100 ) ), 2 ) );
		}
		return max( 0.0, $base );
	}

	public static function get_pack_catalog() {
		return [
			1000  => [
				'credits'     => 1000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_1000_price_brl', '39' ),
				'setting_key' => 'wc_product_id_pack_1000',
				'label'       => '+1.000 respostas automáticas',
			],
			2000  => [
				'credits'     => 2000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_2000_price_brl', '69' ),
				'setting_key' => 'wc_product_id_pack_2000',
				'label'       => '+2.000 respostas automáticas',
			],
			3000  => [
				'credits'     => 3000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_3000_price_brl', '99' ),
				'setting_key' => 'wc_product_id_pack_3000',
				'label'       => '+3.000 respostas automáticas',
			],
			10000 => [
				'credits'     => 10000,
				'price_brl'   => (float) BXW_Settings::get( 'pack_10000_price_brl', '249' ),
				'setting_key' => 'wc_product_id_pack_10000',
				'label'       => '+10.000 respostas automáticas',
			],
		];
	}

	/* =====================================================================
	 * BLOCO 3 — PRODUTOS WOOCOMMERCE (ZERO METAS SÓCIO, AUTHOR = PLATAFORMA)
	 * ===================================================================== */
	private static function plan_setting_key( $tier, $billing_mode ) {
		$tier         = self::normalize_tier( $tier );
		$billing_mode = self::normalize_billing_mode( $billing_mode );
		$mode_suffix  = 'card_auto' === $billing_mode ? 'card' : 'pix';
		return 'wc_product_id_plan_' . $tier . '_' . $mode_suffix;
	}

	private static function clean_legacy_socio_metas( $product_id ) {
		$product_id = (int) $product_id;
		if ( 0 >= $product_id || ! function_exists( 'delete_post_meta' ) ) {
			return;
		}
		foreach ( self::$legacy_socio_metas as $meta_key ) {
			delete_post_meta( $product_id, $meta_key );
		}
	}

	private static function enforce_platform_author( $product_id ) {
		$product_id = (int) $product_id;
		$vendor_id  = self::get_platform_vendor_id();
		if ( 0 >= $product_id || 0 >= $vendor_id ) {
			return;
		}
		$current_status = function_exists( 'get_post_status' ) ? (string) get_post_status( $product_id ) : 'publish';
		$current_author = function_exists( 'get_post_field' ) ? (int) get_post_field( 'post_author', $product_id ) : 0;

		$patch = [];
		if ( 'publish' !== $current_status ) {
			$patch['post_status'] = 'publish';
		}
		if ( $current_author !== $vendor_id ) {
			$patch['post_author'] = $vendor_id;
		}
		if ( ! empty( $patch ) && function_exists( 'wp_update_post' ) ) {
			$patch['ID'] = $product_id;
			wp_update_post( $patch );
		}
	}

	public static function ensure_plan_product( $tier = 'pro', $billing_mode = 'pix_link' ) {
		$tier         = self::normalize_tier( $tier );
		$billing_mode = self::normalize_billing_mode( $billing_mode );
		$setting_key  = self::plan_setting_key( $tier, $billing_mode );
		$price_key    = 'business' === $tier ? 'plan_business_founder_price_brl' : 'plan_founder_price_brl';
		$price        = max( 1.0, (float) BXW_Settings::get( $price_key, 'business' === $tier ? '249' : '149' ) );
		$mapped_id    = (int) BXW_Settings::get( $setting_key, 0 );
		$prod         = null;

		if ( 0 < $mapped_id && 'product' === get_post_type( $mapped_id ) && function_exists( 'wc_get_product' ) ) {
			$existing = wc_get_product( $mapped_id );
			if ( is_object( $existing ) ) {
				$prod = $existing;
			}
		}

		$label_tier = 'business' === $tier ? 'Business' : 'Pro';
		$label_mode = 'card_auto' === $billing_mode ? 'Cartão Automático' : 'Pix / Link';

		if ( null === $prod ) {
			if ( ! class_exists( 'WC_Product_Simple' ) ) {
				return 0;
			}
			$prod = new WC_Product_Simple();
			$prod->set_name( "WhatsApp Pro BALLX — {$label_tier} ({$label_mode})" );
			$prod->set_catalog_visibility( 'hidden' );
			$prod->set_description( "Assinatura mensal WhatsApp Pro BALLX ({$label_tier} - {$label_mode}) via Mercado Pago." );
		}

		$prod->set_status( 'publish' );
		$prod->set_virtual( true );
		$prod->set_manage_stock( false );
		$prod->set_stock_status( 'instock' );
		$prod->set_sold_individually( false );
		$prod->set_regular_price( (string) $price );
		$prod->set_price( (string) $price );
		$pid = (int) $prod->save();

		if ( 0 < $pid ) {
			// Issue #1: ALWAYS set explicit platform vendor author.
			self::enforce_platform_author( $pid );
			// Issue #2: NEVER attach Sócio metas to WatBot products!
			self::clean_legacy_socio_metas( $pid );

			update_post_meta( $pid, self::META_ITEM_TYPE, 'plan' );
			update_post_meta( $pid, self::META_PLAN_TIER, $tier );
			update_post_meta( $pid, self::META_BILLING_MODE, $billing_mode );

			if ( $mapped_id !== $pid ) {
				BXW_Settings::save( [ $setting_key => (string) $pid ] );
			}
		}
		return $pid;
	}

	public static function ensure_pack_product( $credits ) {
		$catalog = self::get_pack_catalog();
		if ( ! isset( $catalog[ $credits ] ) ) {
			return 0;
		}
		$cfg       = $catalog[ $credits ];
		$price     = max( 1.0, (float) $cfg['price_brl'] );
		$mapped_id = (int) BXW_Settings::get( $cfg['setting_key'], 0 );
		$prod      = null;

		if ( 0 < $mapped_id && 'product' === get_post_type( $mapped_id ) && function_exists( 'wc_get_product' ) ) {
			$existing = wc_get_product( $mapped_id );
			if ( is_object( $existing ) ) {
				$prod = $existing;
			}
		}

		if ( null === $prod ) {
			if ( ! class_exists( 'WC_Product_Simple' ) ) {
				return 0;
			}
			$prod = new WC_Product_Simple();
			$prod->set_name( 'Pacote Extra de IA — ' . $cfg['label'] );
			$prod->set_catalog_visibility( 'hidden' );
		}

		$prod->set_status( 'publish' );
		$prod->set_virtual( true );
		$prod->set_manage_stock( false );
		$prod->set_stock_status( 'instock' );
		$prod->set_sold_individually( false );
		$prod->set_regular_price( (string) $price );
		$prod->set_price( (string) $price );
		$pid = (int) $prod->save();

		if ( 0 < $pid ) {
			self::enforce_platform_author( $pid );
			self::clean_legacy_socio_metas( $pid );

			update_post_meta( $pid, self::META_ITEM_TYPE, 'ai_pack' );
			update_post_meta( $pid, self::META_CREDITS, (int) $credits );
			delete_post_meta( $pid, self::META_BILLING_MODE );

			if ( $mapped_id !== $pid ) {
				BXW_Settings::save( [ $cfg['setting_key'] => (string) $pid ] );
			}
		}
		return $pid;
	}

	/**
	 * Issue #8: Sync/auto-create all 4 plan products + 4 AI packs immediately.
	 */
	public static function sync_all_products() {
		$result = [
			'plans' => [
				'pro_card'      => self::ensure_plan_product( 'pro', 'card_auto' ),
				'pro_pix'       => self::ensure_plan_product( 'pro', 'pix_link' ),
				'business_card' => self::ensure_plan_product( 'business', 'card_auto' ),
				'business_pix'  => self::ensure_plan_product( 'business', 'pix_link' ),
			],
			'packs' => [],
		];
		foreach ( array_keys( self::get_pack_catalog() ) as $credits ) {
			$result['packs'][ $credits ] = self::ensure_pack_product( $credits );
		}
		// Scrub legacy Sócio metas from old v5 single plan product if it still exists.
		$legacy_pid = (int) BXW_Settings::get( 'wc_product_id_plan', 0 );
		if ( $legacy_pid > 0 ) {
			self::clean_legacy_socio_metas( $legacy_pid );
			self::enforce_platform_author( $legacy_pid );
		}
		return $result;
	}

	/* =====================================================================
	 * BLOCO 4 — CHECKOUT DIRETO E LINKS ASSINADOS DE RENOVAÇÃO (7 DIAS)
	 * ===================================================================== */
	public static function get_direct_checkout_url( $item_type = 'plan', $credits = 0, $tier = 'pro', $billing_mode = 'pix_link' ) {
		return add_query_arg(
			[
				'bxw_checkout'     => 'ai_pack' === $item_type ? 'ai_pack' : 'plan',
				'bxw_credits'      => (int) $credits,
				'bxw_tier'         => self::normalize_tier( $tier ),
				'bxw_billing_mode' => self::normalize_billing_mode( $billing_mode ),
				'_wpnonce'         => wp_create_nonce( self::NONCE_CHECKOUT ),
			],
			home_url( '/' )
		);
	}

	/**
	 * HMAC-signed 7-day renewal URL safe for WhatsApp & Email reminders.
	 */
	public static function get_signed_renewal_url( $user_id, $tier = 'pro', $billing_mode = 'pix_link', $ttl_seconds = 604800 ) {
		$user_id      = absint( $user_id );
		$tier         = self::normalize_tier( $tier );
		$billing_mode = self::normalize_billing_mode( $billing_mode );
		$exp          = time() + max( 3600, (int) $ttl_seconds );
		$payload      = "{$user_id}|{$tier}|{$billing_mode}|{$exp}";
		$sig          = hash_hmac( 'sha256', $payload, wp_salt( 'auth' ) );

		return add_query_arg(
			[
				'bxw_renew'        => '1',
				'uid'              => $user_id,
				'bxw_tier'         => $tier,
				'bxw_billing_mode' => $billing_mode,
				'exp'              => $exp,
				'sig'              => $sig,
			],
			home_url( '/' )
		);
	}

	public static function verify_signed_renewal( $user_id, $tier, $billing_mode, $exp, $sig ) {
		$exp = (int) $exp;
		if ( $exp < time() || 0 >= (int) $user_id || '' === (string) $sig ) {
			return false;
		}
		$payload  = absint( $user_id ) . '|' . self::normalize_tier( $tier ) . '|' . self::normalize_billing_mode( $billing_mode ) . '|' . $exp;
		$expected = hash_hmac( 'sha256', $payload, wp_salt( 'auth' ) );
		return hash_equals( $expected, (string) $sig );
	}

	public static function handle_ajax_checkout() {
		BXW_Utils::clean_output_buffers();

		if ( ! is_user_logged_in() ) {
			wp_send_json_error( [ 'message' => __( 'Entre na sua conta BALLX para assinar.', 'ballx-watbot-connect' ) ], 401 );
		}
		if ( false === check_ajax_referer( BXW_Portal::NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Atualize a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'WC' ) ) {
			wp_send_json_error( [ 'message' => __( 'O pagamento não está disponível no momento. Tente novamente em instantes.', 'ballx-watbot-connect' ) ], 503 );
		}

		$user_id      = get_current_user_id();
		$item_type    = isset( $_POST['item_type'] ) ? sanitize_key( wp_unslash( $_POST['item_type'] ) ) : 'plan';
		$credits      = isset( $_POST['credits'] ) ? (int) $_POST['credits'] : 0;
		$tier         = isset( $_POST['plan_tier'] ) ? self::normalize_tier( wp_unslash( $_POST['plan_tier'] ) ) : ( self::is_pilot_business_available() ? 'business' : 'pro' );
		$billing_mode = isset( $_POST['billing_mode'] ) ? self::allowed_billing_mode( wp_unslash( $_POST['billing_mode'] ) ) : 'pix_link'; // BALLX 6.0.1

		if ( 'ai_pack' === $item_type ) {
			if ( ! self::has_active_subscription( $user_id ) ) {
				wp_send_json_error( [ 'message' => __( 'Ative seu plano mensal antes de comprar respostas extras.', 'ballx-watbot-connect' ) ], 403 );
			}
			$product_id = self::ensure_pack_product( $credits );
		} else {
			$item_type  = 'plan';
			$credits    = 0;
			$product_id = self::ensure_plan_product( $tier, $billing_mode );
		}

		if ( 0 >= $product_id ) {
			wp_send_json_error( [ 'message' => __( 'Não foi possível preparar o pagamento agora. Tente novamente em instantes.', 'ballx-watbot-connect' ) ], 500 );
		}

		wp_send_json_success(
			[
				'checkout_url' => esc_url_raw( self::get_direct_checkout_url( $item_type, $credits, $tier, $billing_mode ) ),
				'message'      => __( 'Abrindo pagamento seguro no Mercado Pago...', 'ballx-watbot-connect' ),
			]
		);
	}

	public static function handle_direct_checkout() {
		$is_renew    = ! empty( $_GET['bxw_renew'] ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$is_checkout = ! empty( $_GET['bxw_checkout'] ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( ! $is_renew && ! $is_checkout ) {
			return;
		}

		$tier         = isset( $_GET['bxw_tier'] ) ? self::normalize_tier( wp_unslash( $_GET['bxw_tier'] ) ) : 'pro';
		$billing_mode = isset( $_GET['bxw_billing_mode'] ) ? self::allowed_billing_mode( wp_unslash( $_GET['bxw_billing_mode'] ) ) : 'pix_link'; // BALLX 6.0.1
		$item_type    = $is_renew ? 'plan' : sanitize_key( wp_unslash( $_GET['bxw_checkout'] ) );
		$credits      = isset( $_GET['bxw_credits'] ) ? (int) $_GET['bxw_credits'] : 0;

		if ( ! is_user_logged_in() ) {
			$login = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : home_url( '/' );
			$here  = home_url( add_query_arg( [], $GLOBALS['wp']->request ?? '' ) );
			if ( ! empty( $_SERVER['REQUEST_URI'] ) ) {
				$here = home_url( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_URI'] ) ) );
			}
			wp_safe_redirect( add_query_arg( 'redirect_to', rawurlencode( $here ), $login ) );
			exit;
		}

		$user_id    = get_current_user_id();
		$return_url = BXW_Portal::get_url( 'auto', $user_id );

		if ( $is_renew ) {
			$link_uid = isset( $_GET['uid'] ) ? absint( $_GET['uid'] ) : 0;
			$exp      = isset( $_GET['exp'] ) ? (int) $_GET['exp'] : 0;
			$sig      = isset( $_GET['sig'] ) ? sanitize_text_field( wp_unslash( $_GET['sig'] ) ) : '';
			if ( $link_uid !== $user_id || ! self::verify_signed_renewal( $link_uid, $tier, $billing_mode, $exp, $sig ) ) {
				self::redirect_checkout_error( $return_url, __( 'O link de renovação expirou. Clique em renovar no seu painel.', 'ballx-watbot-connect' ) );
				return;
			}
		} else {
			$nonce = isset( $_GET['_wpnonce'] ) ? sanitize_text_field( wp_unslash( $_GET['_wpnonce'] ) ) : '';
			if ( '' === $nonce || ! wp_verify_nonce( $nonce, self::NONCE_CHECKOUT ) ) {
				self::redirect_checkout_error( $return_url, __( 'O link de pagamento expirou. Clique em assinar novamente.', 'ballx-watbot-connect' ) );
				return;
			}
		}

		if ( ! function_exists( 'WC' ) ) {
			self::redirect_checkout_error( $return_url, __( 'O sistema de pagamento está temporariamente indisponível.', 'ballx-watbot-connect' ) );
			return;
		}

		if ( is_null( WC()->cart ) && function_exists( 'wc_load_cart' ) ) {
			wc_load_cart();
		}
		if ( WC()->session && method_exists( WC()->session, 'has_session' ) && ! WC()->session->has_session() && method_exists( WC()->session, 'set_customer_session_cookie' ) ) {
			WC()->session->set_customer_session_cookie( true );
		}
		if ( ! WC()->cart ) {
			self::redirect_checkout_error( $return_url, __( 'Não foi possível iniciar o carrinho agora. Tente novamente.', 'ballx-watbot-connect' ) );
			return;
		}

		if ( 'ai_pack' === $item_type ) {
			if ( ! self::has_active_subscription( $user_id ) ) {
				self::redirect_checkout_error( $return_url, __( 'Ative seu plano mensal antes de comprar pacotes extras.', 'ballx-watbot-connect' ) );
				return;
			}
			$product_id      = self::ensure_pack_product( $credits );
			$effective_price = self::get_pack_price_for_user( $user_id, $credits );
		} else {
			$item_type       = 'plan';
			$product_id      = self::ensure_plan_product( $tier, $billing_mode );
			$effective_price = self::get_plan_price_for_user( $user_id, $tier );
		}

		if ( 0 >= $product_id ) {
			self::redirect_checkout_error( $return_url, __( 'Não foi possível preparar o plano para pagamento.', 'ballx-watbot-connect' ) );
			return;
		}

		if ( function_exists( 'wc_clear_notices' ) ) {
			wc_clear_notices();
		}

		WC()->cart->empty_cart();

		self::$bypassing_validation = true;
		$added                      = WC()->cart->add_to_cart(
			$product_id,
			1,
			0,
			[],
			[
				'_bxw_item_type'    => $item_type,
				'_bxw_plan_tier'    => $tier,
				'_bxw_billing_mode' => $billing_mode,
				'_bxw_custom_price' => $effective_price,
			]
		);
		self::$bypassing_validation = false;

		if ( ! $added ) {
			$friendly = __( 'Não foi possível abrir o pagamento agora. Tente novamente em instantes.', 'ballx-watbot-connect' );
			if ( function_exists( 'wc_get_notices' ) ) {
				$notices = (array) wc_get_notices( 'error' );
				$parts   = [];
				foreach ( $notices as $n ) {
					$txt = trim( wp_strip_all_tags( is_array( $n ) ? (string) ( $n['notice'] ?? '' ) : (string) $n ) );
					if ( '' !== $txt ) {
						$parts[] = $txt;
					}
				}
				if ( ! empty( $parts ) ) {
					$friendly = implode( ' ', $parts );
				}
				wc_clear_notices();
			}
			self::redirect_checkout_error( $return_url, $friendly );
			return;
		}

		if ( method_exists( WC()->cart, 'calculate_totals' ) ) {
			WC()->cart->calculate_totals();
		}
		if ( method_exists( WC()->cart, 'set_session' ) ) {
			WC()->cart->set_session();
		}

		$checkout_url = function_exists( 'wc_get_checkout_url' ) ? wc_get_checkout_url() : home_url( '/finalizar-compra/' );
		wp_safe_redirect( $checkout_url );
		exit;
	}

	private static function redirect_checkout_error( $return_url, $message ) {
		wp_safe_redirect( add_query_arg( 'bxw_checkout_err', rawurlencode( (string) $message ), $return_url ) );
		exit;
	}

	/* =====================================================================
	 * BLOCO 5 — ATIVAÇÃO PÓS-PAGAMENTO (PRESERVA DIAS RESTANTES + LEDGER)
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

		$legacy_plan_pid = (int) BXW_Settings::get( 'wc_product_id_plan', 0 );
		$is_staging      = ( 'staging' === BXW_Settings::get( 'environment', 'staging' ) );
		$share_pct       = ( (float) BXW_Settings::get( 'sell_tech_share_pct', '35' ) ) / 100;
		$did_process     = false;

		foreach ( $order->get_items() as $item ) {
			if ( ! $item instanceof WC_Order_Item_Product ) {
				continue;
			}
			$pid          = (int) $item->get_product_id();
			$item_type    = (string) get_post_meta( $pid, self::META_ITEM_TYPE, true );
			$tier         = self::normalize_tier( (string) get_post_meta( $pid, self::META_PLAN_TIER, true ) );
			$billing_mode = self::normalize_billing_mode( (string) get_post_meta( $pid, self::META_BILLING_MODE, true ) );
			$qty          = max( 1, (int) $item->get_quantity() );
			$gross_brl    = (float) $item->get_total();

			if ( 'plan' === $item_type || ( 0 < $legacy_plan_pid && $pid === $legacy_plan_pid ) ) {
				self::activate_user_subscription( $user, (int) $order_id, 30 * $qty, $gross_brl, $is_staging, $share_pct, $tier, $billing_mode );
				$order->add_order_note( 'WhatsApp Pro BALLX (' . $tier . ' / ' . $billing_mode . ') ativado via Mercado Pago (usuário #' . $user_id . ').' );
				$did_process = true;
			} elseif ( 'ai_pack' === $item_type ) {
				$credits = (int) get_post_meta( $pid, self::META_CREDITS, true ) * $qty;
				if ( 0 < $credits ) {
					self::grant_ai_pack( $user, (int) $order_id, $credits, $gross_brl, $is_staging, $share_pct );
					$order->add_order_note( 'WhatsApp Pro BALLX +' . $credits . ' respostas automáticas liberadas.' );
					$did_process = true;
				}
			}
		}

		if ( $did_process ) {
			$order->update_meta_data( self::META_PROCESSED, 'yes' );
			$order->save();
		}
	}

	public static function activate_user_subscription( WP_User $user, $order_id, $days = 30, $gross_brl = 0.0, $is_staging = false, $share_pct = 0.35, $tier = 'pro', $billing_mode = 'pix_link' ) {
		$external_id  = 'wp-' . (int) $user->ID;
		$tier         = self::normalize_tier( $tier );
		$billing_mode = self::normalize_billing_mode( $billing_mode );
		$existing     = BXW_Portal::get_merchant_record( (int) $user->ID );
		$now_ts       = time();
		$now_sql      = current_time( 'mysql' );

		// Issue #4: Preserve remaining days on early renewal!
		$base_ts = $now_ts;
		if ( is_array( $existing ) && ! empty( $existing['subscription_expires_at'] ) ) {
			$cur_exp = strtotime( (string) $existing['subscription_expires_at'] );
			if ( false !== $cur_exp && $cur_exp > $base_ts ) {
				$base_ts = $cur_exp;
			}
		}
		$expires_at = gmdate( 'Y-m-d H:i:s', $base_ts + ( max( 1, (int) $days ) * DAY_IN_SECONDS ) );

		// ===== INÍCIO BALLX 7.1.0 — TESTE GRÁTIS (quem decide é o BXW_Trial) =====
		// Ativação de teste: sem vaga de piloto, sem extrato de repasse, sem "pagamento confirmado".
		$is_trial = class_exists( 'BXW_Trial' ) && BXW_Trial::ativando();
		// ===== FIM BALLX 7.1.0 =====

		// Pilot Business 5-slot lock for 1 year
		$plan_slug          = $tier;
		$pilot_locked_until = is_array( $existing ) ? ( $existing['pilot_locked_until'] ?? null ) : null;
		if ( $is_trial ) {
			$plan_slug = 'business'; // BALLX 7.1.0: teste = Business completo, nunca ocupa vaga do piloto
		} elseif ( is_array( $existing ) && 'business_pilot' === (string) ( $existing['plan'] ?? '' ) && ! empty( $pilot_locked_until ) && strtotime( (string) $pilot_locked_until ) > $now_ts ) {
			$plan_slug = 'business_pilot';
		} elseif ( 'business' === $tier && ( ! is_array( $existing ) || 0 === (int) ( $existing['last_order_id'] ?? 0 ) ) && self::is_pilot_business_available() ) {
			// BALLX 6.0.1: antes exigia "plan" vazio, mas o registro nasce com plan = 'founders'
			// quando o lojista abre o painel/conecta antes de pagar. Agora vale: nunca pagou antes.
			$plan_slug          = 'business_pilot';
			$pilot_locked_until = gmdate( 'Y-m-d H:i:s', $now_ts + ( 365 * DAY_IN_SECONDS ) );
		}

		$ai_limit = in_array( $plan_slug, [ 'business', 'business_pilot' ], true )
			? (int) BXW_Settings::get( 'plan_business_ai_replies', 3000 )
			: (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );
		if ( $ai_limit <= 0 ) {
			$ai_limit = 1000;
		}

		// Function 1: Ensure unique per-merchant scoped Bot Data API key
		$merchant_bot_key = is_array( $existing ) && ! empty( $existing['bot_api_key'] )
			? (string) $existing['bot_api_key']
			: 'bxw_store_' . bin2hex( random_bytes( 16 ) );

		$catalog_base = trim( (string) BXW_Settings::get( 'ballx_catalog_api_base_url', '' ) );
		if ( '' === $catalog_base ) {
			$catalog_base = function_exists( 'rest_url' ) ? rtrim( rest_url( 'ballx-bot/v1' ), '/' ) : '';
		}
		$catalog_key = trim( (string) BXW_Settings::get( 'ballx_catalog_api_key', '' ) );

		$partner_config = [
			'bot_api_enabled'  => true,
			'ballx_vendor_id'  => (int) $user->ID,
			'store_bot_api_key' => $merchant_bot_key,
		];
		if ( '' !== $catalog_base ) {
			$partner_config['ballx_catalog_api_base_url'] = $catalog_base;
		}
		if ( '' !== $catalog_key ) {
			$partner_config['ballx_catalog_api_key'] = $catalog_key;
		}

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
					'plan'                   => $plan_slug,
					'ai_monthly_reply_limit' => $ai_limit,
					'locale'                 => 'pt',
					'partner_config'         => $partner_config,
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
				'wp_user_id'                    => (int) $user->ID,
				'external_merchant_id'          => $external_id,
				'business_name'                 => sanitize_text_field( $user->display_name ? $user->display_name : $user->user_login ),
				'email'                         => sanitize_email( $user->user_email ),
				'plan'                          => $plan_slug,
				'billing_mode'                  => $billing_mode,
				'pilot_locked_until'            => $pilot_locked_until,
				'bot_api_key'                   => $merchant_bot_key,
				'status'                        => 'active',
				'subscription_status'           => 'active',
				'subscription_expires_at'       => $expires_at,
				'last_order_id'                 => (int) $order_id,
				'ai_monthly_limit'              => $ai_limit,
				'reminder_5d_sent_for'          => null,
				'reminder_overdue_sent_for'     => null,
				'reminder_suspended_sent_at'    => null,
				'reminder_reactivation_sent_at' => null,
				'autopay_retry_count'           => 0,
				'autopay_last_attempt_at'       => null,
				'updated_at'                    => $now_sql,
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

		// ===== INÍCIO BALLX 7.1.0 — TESTE GRÁTIS NÃO LANÇA NO EXTRATO NEM AVISA "PAGAMENTO CONFIRMADO" =====
		if ( $is_trial ) {
			do_action( 'ballx_watbot_subscription_activated', (int) $user->ID, 0, $expires_at );
			return;
		}
		// ===== FIM BALLX 7.1.0 =====

		self::record_ledger_entry( $user->ID, $external_id, 'subscription', $order_id, $gross_brl, $is_staging, $share_pct );
		do_action( 'ballx_watbot_subscription_activated', (int) $user->ID, (int) $order_id, $expires_at );

		$exp_ts = strtotime( $expires_at );
		do_action(
			'ballx_watbot_cobranca',
			(int) $user->ID,
			'confirmed',
			[
				'customer_name' => $user->display_name ? (string) $user->display_name : (string) $user->user_login,
				'plan_name'     => self::get_plan_label( $plan_slug ),
				'expire_date'   => $exp_ts ? gmdate( 'd/m/Y', $exp_ts ) : gmdate( 'd/m/Y' ),
				'pay_url'       => BXW_Portal::get_url( 'auto', (int) $user->ID ),
			]
		);
	}

	private static function grant_ai_pack( WP_User $user, $order_id, $credits, $gross_brl, $is_staging, $share_pct ) {
		$external_id = 'wp-' . (int) $user->ID;
		if ( BXW_API_Client::is_configured() ) {
			BXW_API_Client::grant_ai_credits( $external_id, (int) $credits, 'wc-' . (int) $order_id, 'addon' );
			BXW_API_Client::flush_merchant_caches( $external_id );
		}
		self::record_ledger_entry( $user->ID, $external_id, 'ai_pack', $order_id, $gross_brl, $is_staging, $share_pct );
	}

	/**
	 * Issue #6: Always store real computed 35%/65% split amounts in the ledger,
	 * even in staging (while preserving status = 'non_commercial' & entry_type = 'staging_test').
	 */
	public static function record_ledger_entry( $user_id, $external_id, $type, $order_id, $gross_brl, $is_staging, $share_pct ) {
		global $wpdb;
		$ledger = BXW_Utils::allowed_table( BXW_Activator::payout_ledger_table() );
		if ( '' === $ledger ) {
			return;
		}
		$effective_gross = round( max( 0.0, (float) $gross_brl ), 2 );
		$st_share        = round( $effective_gross * (float) $share_pct, 2 );
		$bx_share        = round( $effective_gross - $st_share, 2 );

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
				'notes'                => $is_staging ? 'Teste interno (não comercial)' : 'Mercado Pago',
				'created_at'           => current_time( 'mysql' ),
			]
		);
		wp_cache_delete( 'bxw_payout_rows', 'bxw' );
	}
}