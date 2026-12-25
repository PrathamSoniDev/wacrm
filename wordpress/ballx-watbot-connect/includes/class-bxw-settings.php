<?php
/**
 * Single source of truth for all BALLX WatBot Connect settings.
 * Origin: Modeled on BALLX Parceiros BXP_Settings.
 * Security rule: Secrets are never overwritten when form inputs are blank or masked.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Settings {

	const OPTION_KEY = 'bxw_settings';

	/* =====================================================================
	 * INÍCIO BLOCO 1 — PADRÕES ÚNICOS (START BLOCK 1 — SINGLE DEFAULTS)
	 * ===================================================================== */
	public static function get_defaults() {
		return [
			// API & Environment
			'environment'                => 'staging', // staging | production
			'api_base_url'               => 'https://watbot.selltechindproductions.in',
			'partner_api_key'            => '',
			'webhook_secret'             => '',
			'bot_api_key'                => '',
			'log_level'                  => 'normal', // off | normal | debug

			// Menu ownership toggles (Mouth & Ear separation for BALLX Menu da Conta)
			'auto_register_dokan_menu'   => '1',
			'auto_register_account_menu' => '1',

			// Assistente BALLX Floating Widget
			'assistant_enabled'          => '1',
			'assistant_title'            => 'Assistente BALLX',
			'assistant_subtitle'         => 'Suporte oficial em tempo real',
			'assistant_greeting'         => 'Olá! 👋 Sou o Assistente BALLX. Posso ajudar com pedidos, rastreio, rifas, parceiros ou dúvidas da loja. Como posso te ajudar hoje?',
			'assistant_placeholder'      => 'Escreva sua dúvida...',
			'assistant_whatsapp_number'  => '',
			'assistant_show_branding'    => '1',
			'assistant_merchant_id'      => 'ballx-store-main',
			'assistant_bot_api_enabled'  => '1',

			// Bot Data Read-Only Module Toggles
			'bot_mod_order_status'       => '1',
			'bot_mod_raffle_tickets'     => '1',
			'bot_mod_raffle_result'      => '1',
			'bot_mod_partners'           => '1',
			'bot_mod_store_contact'      => '1',
			'tracking_meta_key'          => '_ballx_tracking_code',

			// Plan & AI Pack Pricing (config-driven, never hardcoded in views)
			'platform_vendor_user_id'         => '2',
			'pilot_business_enabled'          => '1',
			'card_auto_enabled'               => '0', // BALLX 6.0.1: cartão automático só depois da liberação do Mercado Pago
			'ballx_min_balance'               => '1000', // BALLX 6.0.1: saldo mínimo de BALLX na carteira para o preço "Mín. c/ BALLX" (0 = desligado)
			'pilot_business_slots'            => '5',
			'pilot_business_price_brl'        => '149',
			'plan_founder_price_brl'          => '149',
			'plan_founder_slots'              => '50',
			'plan_full_price_brl'             => '499',
			'plan_min_price_brl'              => '299',
			'plan_included_ai_replies'        => '1000',
			'plan_business_founder_price_brl' => '249',
			'plan_business_full_price_brl'    => '599',
			'plan_business_min_price_brl'     => '399',
			'plan_business_ai_replies'        => '3000',
			'pack_1000_price_brl'             => '39',
			'pack_2000_price_brl'             => '69',
			'pack_3000_price_brl'             => '99',
			'pack_10000_price_brl'            => '249',
			'max_token_discount_pct'          => '40',
			'sell_tech_share_pct'             => '35',
			'grace_days'                      => '5',
			'billing_reminders_enabled'       => '1',
			'billing_whatsapp_enabled'        => '1',

			// BALLX Bot API Phase 1 (catalog/options/ready-cart)
			'ballx_catalog_api_base_url'      => '',
			'ballx_catalog_api_key'           => '',

			// WooCommerce / Mercado Pago Product ID mappings (auto-created if 0)
			'wc_product_id_plan'              => '0',
			'wc_product_id_plan_pro_card'     => '0',
			'wc_product_id_plan_pro_pix'      => '0',
			'wc_product_id_plan_business_card' => '0',
			'wc_product_id_plan_business_pix' => '0',
			'wc_product_id_pack_1000'         => '0',
			'wc_product_id_pack_2000'         => '0',
			'wc_product_id_pack_3000'         => '0',
			'wc_product_id_pack_10000'        => '0',

			// Isolated Email Sender Settings
			'email_from_name'            => 'BALLX WatBot',
			'email_from_address'         => 'notificacao@ballx.store',
		];
	}

	public static function init() {
		// Settings are saved explicitly with nonce + bxw_manage_watbot/manage_options in BXW_Admin.
	}

	public static function get_all() {
		$defaults = self::get_defaults();
		$saved    = get_option( self::OPTION_KEY, [] );
		if ( ! is_array( $saved ) ) {
			$saved = [];
		}
		return array_merge( $defaults, $saved );
	}

	public static function get( $key, $fallback = null ) {
		$all = self::get_all();
		if ( array_key_exists( $key, $all ) ) {
			return $all[ $key ];
		}
		return $fallback;
	}

	/**
	 * Sanitizes and persists a partial or full settings update.
	 * Preserves existing secret fields if left blank or still containing "***".
	 */
	public static function save( $input ) {
		if ( ! is_array( $input ) ) {
			return self::get_all();
		}

		$current  = self::get_all();
		$defaults = self::get_defaults();
		$next     = $current;

		$secret_keys   = [ 'partner_api_key', 'webhook_secret', 'bot_api_key', 'ballx_catalog_api_key' ];
		$toggle_keys   = [
			'auto_register_dokan_menu',
			'auto_register_account_menu',
			'assistant_enabled',
			'assistant_show_branding',
			'assistant_bot_api_enabled',
			'bot_mod_order_status',
			'bot_mod_raffle_tickets',
			'bot_mod_raffle_result',
			'bot_mod_partners',
			'bot_mod_store_contact',
			'pilot_business_enabled',
			'billing_reminders_enabled',
			'billing_whatsapp_enabled',
			'card_auto_enabled', // BALLX 6.0.1
		];
		$textarea_keys = [ 'assistant_greeting' ];

		foreach ( array_keys( $defaults ) as $key ) {
			if ( ! array_key_exists( $key, $input ) ) {
				continue;
			}
			$val = $input[ $key ];

			if ( in_array( $key, $secret_keys, true ) ) {
				$trimmed = is_string( $val ) ? trim( $val ) : '';
				if ( '' !== $trimmed && false === strpos( $trimmed, '***' ) ) {
					$next[ $key ] = sanitize_text_field( $trimmed );
				}
			} elseif ( in_array( $key, $toggle_keys, true ) ) {
				$next[ $key ] = ( '1' === $val || 1 === $val || true === $val ) ? '1' : '0';
			} elseif ( 'api_base_url' === $key || 'ballx_catalog_api_base_url' === $key ) {
				$url          = esc_url_raw( trim( (string) $val ) );
				$fallback_url = 'api_base_url' === $key ? $defaults['api_base_url'] : '';
				$next[ $key ] = '' !== $url ? rtrim( $url, '/' ) : $fallback_url;
			} elseif ( 'environment' === $key ) {
				$next[ $key ] = ( 'production' === $val ) ? 'production' : 'staging';
			} elseif ( 'log_level' === $key ) {
				$next[ $key ] = in_array( $val, [ 'off', 'normal', 'debug' ], true ) ? $val : 'normal';
			} elseif ( 'email_from_address' === $key ) {
				$email        = sanitize_email( (string) $val );
				$next[ $key ] = '' !== $email ? $email : $defaults['email_from_address'];
			} elseif ( 'assistant_whatsapp_number' === $key ) {
				$next[ $key ] = BXW_Utils::normalize_phone( (string) $val );
			} elseif ( in_array( $key, $textarea_keys, true ) ) {
				$next[ $key ] = sanitize_textarea_field( (string) $val );
			} else {
				$next[ $key ] = sanitize_text_field( (string) $val );
			}
		}

		update_option( self::OPTION_KEY, $next );
		return $next;
	}
	/* ===== FIM BLOCO 1 — PADRÕES ÚNICOS (END BLOCK 1) ===== */
}