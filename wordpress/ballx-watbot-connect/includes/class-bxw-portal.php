<?php
/**
 * Unified 100% Native Inside-BALLX Multi-Role Portal ("Mouth") — v4.0.0.
 *
 * Full WatBot Parity Inside BALLX:
 *   - 8 native tabs matching WatBot: dashboard, inbox, contacts, pipelines,
 *     broadcasts, automations, ai, settings (plus legacy aliases overview, crm,
 *     campanhas, automacoes, ia, whatsapp).
 *   - Mercado Pago / WooCommerce subscription gate enforced on UI AND EVERY AJAX action.
 *   - Strict WhatsApp connected toggle: hides all setup forms when connected and shows
 *     only connected account metadata + Disconnect button.
 *   - 24-hour expired-window Templates re-engagement modal + AI Draft in Inbox.
 *   - Full CRUD across Contacts, Tags, Custom Fields, Pipelines, Deals, Templates,
 *     Broadcasts, Automations, AI Agents/FAQ/Docs, and Settings.
 *   - Zero external redirects to WatBot; Mouth & Ear hooks preserved for BALLX Menu da Conta.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Portal {

	const DEFAULT_ENDPOINT                = 'whatsapp-pro';
	const OPT_REWRITE                     = 'bxw_portal_rewrite_ver';
	const NONCE_ACTION                    = 'bxw_connect_watbot';
	/** Thiago decision (Dec 24, 2026): External WooCommerce connector kept OFF in v7.0.0. */
	const ENABLE_EXTERNAL_WOO_CONNECTOR = false;

	public static function get_endpoint() {
		$ep = (string) apply_filters( 'ballx_watbot_portal_endpoint', self::DEFAULT_ENDPOINT );
		$ep = sanitize_title( $ep );
		return '' !== $ep ? $ep : self::DEFAULT_ENDPOINT;
	}

	public static function init() {
		add_shortcode( 'ballx_watbot_connect', [ __CLASS__, 'render_connect_shortcode' ] );
		add_shortcode( 'ballx_watbot_panel', [ __CLASS__, 'render_panel_shortcode' ] );

		add_action( 'wp_enqueue_scripts', [ __CLASS__, 'maybe_enqueue_assets' ], 25 );

		add_action( 'init', [ __CLASS__, 'register_account_endpoint' ], 20 );
		add_filter( 'woocommerce_get_query_vars', [ __CLASS__, 'add_wc_query_var' ] );
		add_filter( 'woocommerce_account_menu_items', [ __CLASS__, 'maybe_add_account_menu_item' ], 40 );
		add_action( 'woocommerce_account_' . self::get_endpoint() . '_endpoint', [ __CLASS__, 'render_account_endpoint' ] );
		add_action( 'init', [ __CLASS__, 'maybe_flush_rewrite' ], 99 );

		// Authenticated, subscription-gated native merchant AJAX APIs (full v4 CRUD parity).
		$actions = [
			'bxw_connect_watbot'            => 'handle_ajax_connect',
			'bxw_portal_analytics'          => 'ajax_analytics',
			'bxw_portal_wa_status'          => 'ajax_wa_status',
			'bxw_portal_wa_direct'          => 'ajax_wa_direct',
			'bxw_portal_wa_embedded'        => 'ajax_wa_embedded',
			'bxw_portal_wa_disconnect'      => 'ajax_wa_disconnect',
			'bxw_portal_conversations'      => 'ajax_conversations',
			'bxw_portal_messages'           => 'ajax_messages',
			'bxw_portal_conv_update'        => 'ajax_conv_update',
			'bxw_portal_send_message'       => 'ajax_send_message',
			'bxw_portal_send_template'      => 'ajax_send_template',
			'bxw_portal_ai_draft'           => 'ajax_ai_draft',
			'bxw_portal_leads'              => 'ajax_leads',
			'bxw_portal_lead_create'        => 'ajax_lead_create',
			'bxw_portal_lead_import'        => 'ajax_lead_import',
			'bxw_portal_lead_update'        => 'ajax_lead_update',
			'bxw_portal_lead_delete'        => 'ajax_lead_delete',
			'bxw_portal_tags'               => 'ajax_tags',
			'bxw_portal_tag_create'         => 'ajax_tag_create',
			'bxw_portal_tag_delete'         => 'ajax_tag_delete',
			'bxw_portal_custom_fields'      => 'ajax_custom_fields',
			'bxw_portal_field_create'       => 'ajax_field_create',
			'bxw_portal_field_delete'       => 'ajax_field_delete',
			'bxw_portal_export'             => 'ajax_export',
			'bxw_portal_pipelines'          => 'ajax_pipelines',
			'bxw_portal_pipeline_create'    => 'ajax_pipeline_create',
			'bxw_portal_pipeline_update'    => 'ajax_pipeline_update',
			'bxw_portal_pipeline_delete'    => 'ajax_pipeline_delete',
			'bxw_portal_deal_create'        => 'ajax_deal_create',
			'bxw_portal_deal_update'        => 'ajax_deal_update',
			'bxw_portal_deal_delete'        => 'ajax_deal_delete',
			'bxw_portal_templates'          => 'ajax_templates',
			'bxw_portal_template_sync'      => 'ajax_template_sync',
			'bxw_portal_template_create'    => 'ajax_template_create',
			'bxw_portal_template_delete'    => 'ajax_template_delete',
			'bxw_portal_broadcasts'         => 'ajax_broadcasts',
			'bxw_portal_broadcast_send'     => 'ajax_broadcast_send',
			'bxw_portal_broadcast_delete'   => 'ajax_broadcast_delete',
			'bxw_portal_automations'        => 'ajax_automations',
			'bxw_portal_auto_create'        => 'ajax_automation_create',
			'bxw_portal_auto_update'        => 'ajax_automation_update',
			'bxw_portal_auto_toggle'        => 'ajax_automation_toggle',
			'bxw_portal_auto_delete'        => 'ajax_automation_delete',
			'bxw_portal_ai_get'             => 'ajax_ai_get',
			'bxw_portal_ai_save'            => 'ajax_ai_save',
			'bxw_portal_kb_list'            => 'ajax_kb_list',
			'bxw_portal_kb_save'            => 'ajax_kb_save',
			'bxw_portal_kb_update'          => 'ajax_kb_update',
			'bxw_portal_kb_delete'          => 'ajax_kb_delete',
			'bxw_portal_kb_upload'          => 'ajax_kb_upload',
			'bxw_portal_widget_get'         => 'ajax_widget_get',
			'bxw_portal_widget_save'        => 'ajax_widget_save',
			'bxw_portal_widget_rotate'      => 'ajax_widget_rotate',
			'bxw_portal_widget_test_woo'    => 'ajax_widget_test_woo',
			'bxw_portal_settings_get'       => 'ajax_settings_get',
			'bxw_portal_settings_save'      => 'ajax_settings_save',
		];
		foreach ( $actions as $hook => $method ) {
			add_action( 'wp_ajax_' . $hook, [ __CLASS__, $method ] );
		}
	}

	public static function register_account_endpoint() {
		add_rewrite_endpoint( self::get_endpoint(), EP_ROOT | EP_PAGES );
	}

	public static function add_wc_query_var( $vars ) {
		$ep          = self::get_endpoint();
		$vars[ $ep ] = $ep;
		return $vars;
	}

	public static function maybe_flush_rewrite() {
		if ( BXW_VERSION !== get_option( self::OPT_REWRITE ) ) {
			flush_rewrite_rules( false );
			update_option( self::OPT_REWRITE, BXW_VERSION );
		}
	}

	public static function user_can_access( $user_id = 0, $context = 'my_account' ) {
		$user_id = $user_id ? (int) $user_id : get_current_user_id();
		$default = 0 < $user_id;
		return (bool) apply_filters( 'ballx_watbot_user_can_access_portal', $default, $user_id, (string) $context );
	}

	public static function is_dokan_seller( $user_id ) {
		$user_id = (int) $user_id;
		if ( 0 >= $user_id ) {
			return false;
		}
		if ( function_exists( 'dokan_is_user_seller' ) ) {
			try {
				return (bool) dokan_is_user_seller( $user_id );
			} catch ( \Throwable $e ) {
				BXW_Logger::write( 'dokan_seller_check_error', $e->getMessage(), [ 'user_id' => $user_id ], 'debug' );
			}
		}
		return false;
	}

	public static function get_url( $context = 'auto', $user_id = 0 ) {
		$user_id = $user_id ? (int) $user_id : get_current_user_id();
		$ep      = self::get_endpoint();

		if ( 'dokan' === $context && function_exists( 'dokan_get_navigation_url' ) ) {
			return dokan_get_navigation_url( $ep );
		}
		if ( 'my_account' === $context && function_exists( 'wc_get_account_endpoint_url' ) ) {
			return wc_get_account_endpoint_url( $ep );
		}
		if ( self::is_dokan_seller( $user_id ) && function_exists( 'dokan_get_navigation_url' ) ) {
			return dokan_get_navigation_url( $ep );
		}
		if ( function_exists( 'wc_get_account_endpoint_url' ) ) {
			return wc_get_account_endpoint_url( $ep );
		}
		return home_url( '/' );
	}

	public static function get_user_destinations( $user_id = 0 ) {
		$user_id      = $user_id ? (int) $user_id : get_current_user_id();
		$destinations = [];

		if ( self::is_dokan_seller( $user_id ) && function_exists( 'dokan_get_navigation_url' ) && self::user_can_access( $user_id, 'dokan' ) ) {
			$destinations[] = [
				'context' => 'dokan',
				'slug'    => self::get_endpoint(),
				'label'   => __( 'WhatsApp Pro', 'ballx-watbot-connect' ),
				'url'     => dokan_get_navigation_url( self::get_endpoint() ),
			];
		}

		if ( function_exists( 'wc_get_account_endpoint_url' ) && self::user_can_access( $user_id, 'my_account' ) ) {
			$destinations[] = [
				'context' => 'my_account',
				'slug'    => self::get_endpoint(),
				'label'   => __( 'WhatsApp Pro & IA', 'ballx-watbot-connect' ),
				'url'     => wc_get_account_endpoint_url( self::get_endpoint() ),
			];
		}

		return (array) apply_filters( 'ballx_watbot_user_destinations', $destinations, $user_id );
	}

	public static function maybe_add_account_menu_item( $items ) {
		if ( ! is_user_logged_in() || ! is_array( $items ) ) {
			return $items;
		}
		$auto_register = ( '1' === BXW_Settings::get( 'auto_register_account_menu', '1' ) );
		if ( ! apply_filters( 'ballx_watbot_register_account_menu', $auto_register ) ) {
			return $items;
		}
		$user_id = get_current_user_id();
		if ( ! self::user_can_access( $user_id, 'my_account' ) ) {
			return $items;
		}
		$ep = self::get_endpoint();
		if ( isset( $items[ $ep ] ) ) {
			return $items;
		}
		$label = __( 'WhatsApp Pro & IA', 'ballx-watbot-connect' );
		$out   = [];
		$added = false;
		foreach ( $items as $key => $title ) {
			if ( 'customer-logout' === $key && ! $added ) {
				$out[ $ep ] = $label;
				$added      = true;
			}
			$out[ $key ] = $title;
		}
		if ( ! $added ) {
			$out[ $ep ] = $label;
		}
		return $out;
	}

	public static function get_merchant_record( $user_id ) {
		$user_id = (int) $user_id;
		if ( 0 >= $user_id ) {
			return null;
		}
		$ck     = 'bxw_merchant_user_' . $user_id;
		$cached = wp_cache_get( $ck, 'bxw' );
		if ( false !== $cached ) {
			return is_array( $cached ) ? $cached : null;
		}
		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' === $table ) {
			return null;
		}
		$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM %i WHERE wp_user_id = %d LIMIT 1', $table, $user_id ), ARRAY_A );
		$val = is_array( $row ) ? $row : null;
		wp_cache_set( $ck, null === $val ? 'none' : $val, 'bxw', 30 );
		return $val;
	}

	public static function normalize_tab_slug( $raw_tab ) {
		$map = [
			'overview'   => 'dashboard',
			'crm'        => 'contacts',
			'campanhas'  => 'broadcasts',
			'automacoes' => 'automations',
			'ia'         => 'ai',
			'whatsapp'   => 'settings',
		];
		$slug = sanitize_key( (string) $raw_tab );
		return isset( $map[ $slug ] ) ? $map[ $slug ] : $slug;
	}

	public static function maybe_enqueue_assets() {
		$ep = self::get_endpoint();
		if ( function_exists( 'is_wc_endpoint_url' ) && is_wc_endpoint_url( $ep ) ) {
			self::enqueue_portal_assets();
			return;
		}
		global $post;
		if ( is_object( $post ) && isset( $post->post_content ) ) {
			if ( has_shortcode( $post->post_content, 'ballx_watbot_connect' ) || has_shortcode( $post->post_content, 'ballx_watbot_panel' ) ) {
				self::enqueue_portal_assets();
			}
		}
	}

	public static function enqueue_portal_assets() {
		wp_enqueue_style( 'bxw-tokens' );
		wp_enqueue_style( 'bxw-dokan' );
		wp_enqueue_script( 'bxw-dokan', '', [], BXW_VERSION, true );

		$user_id  = get_current_user_id();
		$merchant = $user_id ? self::get_merchant_record( $user_id ) : null;
		$sub_exp  = $merchant && ! empty( $merchant['subscription_expires_at'] ) ? (string) $merchant['subscription_expires_at'] : '';
		$sub_plan = $merchant && ! empty( $merchant['plan'] ) ? (string) $merchant['plan'] : 'founders';

		wp_localize_script(
			'bxw-dokan',
			'BXW_PORTAL_CFG',
			[
				'ajaxUrl'      => esc_url_raw( admin_url( 'admin-ajax.php' ) ),
				'nonce'        => wp_create_nonce( self::NONCE_ACTION ),
				'baseUrl'      => esc_url_raw( self::get_url( 'auto', $user_id ) ),
				'subscribed'   => BXW_Subscription::has_active_subscription( $user_id ),
				'subExpiresAt' => $sub_exp,
				'subPlan'      => $sub_plan,
				'isBusiness'   => in_array( $sub_plan, [ 'business', 'business_pilot' ], true ),
				'userName'     => is_user_logged_in() ? wp_get_current_user()->display_name : '',
				'userEmail'    => is_user_logged_in() ? wp_get_current_user()->user_email : '',
			]
		);
	}

	private static function require_subscribed_merchant() {
		BXW_Utils::clean_output_buffers();
		if ( ! is_user_logged_in() ) {
			wp_send_json_error( [ 'message' => __( 'Faça login na sua conta BALLX.', 'ballx-watbot-connect' ) ], 401 );
		}
		if ( false === check_ajax_referer( self::NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sessão expirada. Recarregue a página.', 'ballx-watbot-connect' ) ], 403 );
		}
		$user_id = get_current_user_id();
		if ( ! BXW_Subscription::has_active_subscription( $user_id ) ) {
			wp_send_json_error(
				[
					'message' => __( 'Assinatura ativa do Mercado Pago necessária para usar o WhatsApp Pro.', 'ballx-watbot-connect' ),
					'code'    => 'subscription_required',
				],
				402
			);
		}
		return [ $user_id, 'wp-' . $user_id ];
	}

	private static function respond( $res ) {
		if ( is_wp_error( $res ) ) {
			$data   = $res->get_error_data();
			$status = is_array( $data ) && ! empty( $data['status'] ) ? (int) $data['status'] : 502;
			wp_send_json_error( [ 'message' => $res->get_error_message() ], ( 400 <= $status && 600 > $status ) ? $status : 502 );
		}
		wp_send_json_success( $res );
	}

	public static function handle_ajax_connect() {
		list( $user_id, $external_id ) = self::require_subscribed_merchant();
		$user                          = wp_get_current_user();
		$ai_limit                      = (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );
		$res                           = BXW_API_Client::provision_merchant(
			[
				'external_merchant_id'   => $external_id,
				'email'                  => (string) $user->user_email,
				'business_name'          => sanitize_text_field( $user->display_name ? $user->display_name : $user->user_login ),
				'full_name'              => sanitize_text_field( $user->display_name ? $user->display_name : $user->user_login ),
				'ballx_username'         => sanitize_user( $user->user_login, true ),
				'phone'                  => BXW_Utils::get_user_verified_phone( $user_id ),
				'plan'                   => 'founders',
				'ai_monthly_reply_limit' => 0 < $ai_limit ? $ai_limit : 1000,
				'locale'                 => 'pt',
			],
			'ensure-' . $external_id . '-' . gmdate( 'YmdH' )
		);
		self::respond( $res );
	}

	/* Dashboard */
	public static function ajax_analytics() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$force                    = isset( $_POST['force'] ) && '1' === sanitize_key( wp_unslash( $_POST['force'] ) );
		$range                    = isset( $_POST['range'] ) ? (int) $_POST['range'] : 7;
		$res                      = BXW_API_Client::get_analytics( $ext_id, $force, $range );
		if ( ! is_wp_error( $res ) && array_key_exists( 'whatsapp_connected', $res ) ) {
			self::set_local_wa_flag( $user_id, $ext_id, ! empty( $res['whatsapp_connected'] ) ? 1 : 0, (string) ( $res['display_phone_number'] ?? '' ) );
		}
		self::respond( $res );
	}

	/* WhatsApp Connection */
	public static function ajax_wa_status() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$force                    = isset( $_POST['force'] ) && '1' === sanitize_key( wp_unslash( $_POST['force'] ) );
		$res                      = BXW_API_Client::get_whatsapp_status( $ext_id, $force );
		if ( ! is_wp_error( $res ) && array_key_exists( 'connected', $res ) ) {
			self::set_local_wa_flag( $user_id, $ext_id, ! empty( $res['connected'] ) ? 1 : 0, (string) ( $res['display_phone_number'] ?? '' ) );
		}
		self::respond( $res );
	}

	public static function ajax_wa_direct() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$phone_number_id          = isset( $_POST['phone_number_id'] ) ? sanitize_text_field( wp_unslash( $_POST['phone_number_id'] ) ) : '';
		$waba_id                  = isset( $_POST['waba_id'] ) ? sanitize_text_field( wp_unslash( $_POST['waba_id'] ) ) : '';
		$access_token             = isset( $_POST['access_token'] ) ? trim( (string) wp_unslash( $_POST['access_token'] ) ) : '';
		if ( '' === $phone_number_id || '' === $waba_id || '' === $access_token ) {
			wp_send_json_error( [ 'message' => __( 'Preencha Phone Number ID, WABA ID e Access Token.', 'ballx-watbot-connect' ) ], 400 );
		}
		$res = BXW_API_Client::connect_whatsapp_direct( $ext_id, $phone_number_id, $waba_id, $access_token );
		if ( ! is_wp_error( $res ) && ! empty( $res['connected'] ) ) {
			self::set_local_wa_flag( $user_id, $ext_id, 1, (string) ( $res['display_phone_number'] ?? '' ) );
		}
		self::respond( $res );
	}

	public static function ajax_wa_embedded() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$context                  = isset( $_POST['context'] ) ? sanitize_key( wp_unslash( $_POST['context'] ) ) : 'my_account';
		$return_url               = (string) apply_filters( 'ballx_watbot_connect_return_url', add_query_arg( 'bxw_tab', 'settings', self::get_url( $context, $user_id ) ), $user_id, $context );
		self::respond( BXW_API_Client::create_embedded_signup_link( $ext_id, $return_url, true ) );
	}

	public static function ajax_wa_disconnect() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$res                      = BXW_API_Client::disconnect_whatsapp( $ext_id );
		if ( ! is_wp_error( $res ) ) {
			self::set_local_wa_flag( $user_id, $ext_id, 0, '' );
		}
		self::respond( $res );
	}

	private static function set_local_wa_flag( $user_id, $ext_id, $connected, $display_phone ) {
		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' === $table ) {
			return;
		}
		$update = [
			'whatsapp_connected' => (int) $connected,
			'updated_at'         => current_time( 'mysql' ),
		];
		if ( $connected ) {
			$update['display_phone'] = sanitize_text_field( $display_phone );
		}
		$wpdb->update( $table, $update, [ 'external_merchant_id' => $ext_id ] );
		wp_cache_delete( 'bxw_merchant_user_' . (int) $user_id, 'bxw' );
	}

	/* Inbox */
	public static function ajax_conversations() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$status           = isset( $_POST['status'] ) ? sanitize_key( wp_unslash( $_POST['status'] ) ) : 'all';
		$search           = isset( $_POST['search'] ) ? sanitize_text_field( wp_unslash( $_POST['search'] ) ) : '';
		self::respond( BXW_API_Client::get_conversations( $ext_id, 40, $status, $search ) );
	}

	public static function ajax_messages() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$conv_id          = isset( $_POST['conversation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['conversation_id'] ) ) : '';
		if ( '' === $conv_id ) {
			wp_send_json_error( [ 'message' => __( 'Conversa inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::get_conversation_messages( $ext_id, $conv_id, 60 ) );
	}

	public static function ajax_conv_update() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$conv_id          = isset( $_POST['conversation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['conversation_id'] ) ) : '';
		if ( '' === $conv_id ) {
			wp_send_json_error( [ 'message' => __( 'Conversa inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		$fields = [];
		if ( isset( $_POST['status'] ) ) {
			$fields['status'] = sanitize_key( wp_unslash( $_POST['status'] ) );
		}
		if ( array_key_exists( 'assigned_agent_id', $_POST ) ) {
			$agent = sanitize_text_field( wp_unslash( $_POST['assigned_agent_id'] ) );
			$fields['assigned_agent_id'] = '' !== $agent ? $agent : null;
		}
		if ( isset( $_POST['ai_autoreply_disabled'] ) ) {
			$fields['ai_autoreply_disabled'] = '1' === sanitize_key( wp_unslash( $_POST['ai_autoreply_disabled'] ) );
		}
		if ( isset( $_POST['mark_read'] ) && '1' === sanitize_key( wp_unslash( $_POST['mark_read'] ) ) ) {
			$fields['mark_read'] = true;
		}
		self::respond( BXW_API_Client::update_conversation( $ext_id, $conv_id, $fields ) );
	}

	public static function ajax_send_message() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$conv_id          = isset( $_POST['conversation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['conversation_id'] ) ) : '';
		$text             = isset( $_POST['text'] ) ? sanitize_textarea_field( wp_unslash( $_POST['text'] ) ) : '';
		if ( '' === $conv_id || '' === $text ) {
			wp_send_json_error( [ 'message' => __( 'Escreva uma mensagem para enviar.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::send_conversation_message( $ext_id, $conv_id, $text ) );
	}

	public static function ajax_send_template() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$conv_id          = isset( $_POST['conversation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['conversation_id'] ) ) : '';
		$template_name    = isset( $_POST['template_name'] ) ? sanitize_text_field( wp_unslash( $_POST['template_name'] ) ) : '';
		$language         = isset( $_POST['template_language'] ) ? sanitize_text_field( wp_unslash( $_POST['template_language'] ) ) : 'pt_BR';
		$raw_params       = isset( $_POST['template_params'] ) ? wp_unslash( $_POST['template_params'] ) : '[]';
		$params           = is_string( $raw_params ) ? json_decode( $raw_params, true ) : ( is_array( $raw_params ) ? $raw_params : [] );
		if ( '' === $conv_id || '' === $template_name ) {
			wp_send_json_error( [ 'message' => __( 'Selecione um template aprovado.', 'ballx-watbot-connect' ) ], 400 );
		}
		$clean_params = array_map( 'sanitize_text_field', is_array( $params ) ? $params : [] );
		self::respond( BXW_API_Client::send_conversation_template( $ext_id, $conv_id, $template_name, $language, $clean_params ) );
	}

	public static function ajax_ai_draft() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$conv_id          = isset( $_POST['conversation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['conversation_id'] ) ) : '';
		if ( '' === $conv_id ) {
			wp_send_json_error( [ 'message' => __( 'Conversa inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::draft_conversation_reply( $ext_id, $conv_id ) );
	}

	/* Contacts Full CRUD, Tags & Custom Fields */
	public static function ajax_leads() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$search           = isset( $_POST['search'] ) ? sanitize_text_field( wp_unslash( $_POST['search'] ) ) : '';
		$tag_id           = isset( $_POST['tag_id'] ) ? sanitize_text_field( wp_unslash( $_POST['tag_id'] ) ) : '';
		self::respond( BXW_API_Client::get_leads( $ext_id, $search, true, $tag_id ) );
	}

	public static function ajax_lead_create() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$payload          = self::parse_contact_post();
		if ( empty( $payload['phone'] ) ) {
			wp_send_json_error( [ 'message' => __( 'Informe o telefone com DDI (ex.: +5511999990000).', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::create_lead( $ext_id, $payload ) );
	}

	public static function ajax_lead_import() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$raw_csv          = isset( $_POST['csv'] ) ? sanitize_textarea_field( wp_unslash( $_POST['csv'] ) ) : '';
		if ( '' === $raw_csv ) {
			wp_send_json_error( [ 'message' => __( 'Cole ou selecione os dados CSV para importar.', 'ballx-watbot-connect' ) ], 400 );
		}
		$lines    = preg_split( '/\r\n|\r|\n/', trim( $raw_csv ) );
		$contacts = [];
		foreach ( (array) $lines as $idx => $line ) {
			$cols = str_getcsv( $line );
			if ( empty( $cols[0] ) ) {
				continue;
			}
			// Skip header row if first col isn't phone-like
			if ( 0 === $idx && ! preg_match( '/\d{6,}/', (string) $cols[0] ) ) {
				continue;
			}
			$contacts[] = [
				'phone'   => sanitize_text_field( (string) ( $cols[0] ?? '' ) ),
				'name'    => sanitize_text_field( (string) ( $cols[1] ?? '' ) ),
				'email'   => sanitize_email( (string) ( $cols[2] ?? '' ) ),
				'company' => sanitize_text_field( (string) ( $cols[3] ?? '' ) ),
				'tags'    => ! empty( $cols[4] ) ? array_filter( array_map( 'trim', explode( '|', sanitize_text_field( (string) $cols[4] ) ) ) ) : [],
			];
			if ( 200 <= count( $contacts ) ) {
				break;
			}
		}
		if ( empty( $contacts ) ) {
			wp_send_json_error( [ 'message' => __( 'Nenhum contato válido encontrado no CSV.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::create_lead( $ext_id, [ 'contacts' => $contacts ] ) );
	}

	public static function ajax_lead_update() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$lead_id          = isset( $_POST['lead_id'] ) ? sanitize_text_field( wp_unslash( $_POST['lead_id'] ) ) : '';
		if ( '' === $lead_id ) {
			wp_send_json_error( [ 'message' => __( 'Contato inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		$payload = self::parse_contact_post();
		self::respond( BXW_API_Client::update_lead( $ext_id, $lead_id, $payload ) );
	}

	private static function parse_contact_post() {
		$payload = [];
		foreach ( [ 'name', 'phone', 'company', 'note' ] as $k ) {
			if ( isset( $_POST[ $k ] ) ) {
				$payload[ $k ] = 'note' === $k
					? sanitize_textarea_field( wp_unslash( $_POST[ $k ] ) )
					: sanitize_text_field( wp_unslash( $_POST[ $k ] ) );
			}
		}
		if ( isset( $_POST['email'] ) ) {
			$payload['email'] = sanitize_email( wp_unslash( $_POST['email'] ) );
		}
		if ( isset( $_POST['tags'] ) ) {
			$raw_tags = wp_unslash( $_POST['tags'] );
			$tags     = is_string( $raw_tags ) ? json_decode( $raw_tags, true ) : ( is_array( $raw_tags ) ? $raw_tags : [] );
			if ( is_array( $tags ) ) {
				$payload['tags'] = array_values( array_filter( array_map( 'sanitize_text_field', $tags ) ) );
			}
		}
		if ( isset( $_POST['custom_values'] ) ) {
			$raw_cv = wp_unslash( $_POST['custom_values'] );
			$cv     = is_string( $raw_cv ) ? json_decode( $raw_cv, true ) : ( is_array( $raw_cv ) ? $raw_cv : [] );
			if ( is_array( $cv ) ) {
				$clean = [];
				foreach ( $cv as $fid => $fval ) {
					$clean[ sanitize_text_field( (string) $fid ) ] = sanitize_text_field( (string) $fval );
				}
				$payload['custom_values'] = $clean;
			}
		}
		return $payload;
	}

	public static function ajax_lead_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$lead_id          = isset( $_POST['lead_id'] ) ? sanitize_text_field( wp_unslash( $_POST['lead_id'] ) ) : '';
		if ( '' === $lead_id ) {
			wp_send_json_error( [ 'message' => __( 'Contato inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_lead( $ext_id, $lead_id ) );
	}

	public static function ajax_tags() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_tags( $ext_id ) );
	}

	public static function ajax_tag_create() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$name             = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
		$color            = isset( $_POST['color'] ) ? sanitize_hex_color( wp_unslash( $_POST['color'] ) ) : '#22c55e';
		if ( '' === $name ) {
			wp_send_json_error( [ 'message' => __( 'Nome da tag obrigatório.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::create_tag( $ext_id, $name, $color ? $color : '#22c55e' ) );
	}

	public static function ajax_tag_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$tag_id           = isset( $_POST['tag_id'] ) ? sanitize_text_field( wp_unslash( $_POST['tag_id'] ) ) : '';
		if ( '' === $tag_id ) {
			wp_send_json_error( [ 'message' => __( 'Tag inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_tag( $ext_id, $tag_id ) );
	}

	public static function ajax_custom_fields() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_custom_fields( $ext_id ) );
	}

	public static function ajax_field_create() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$name             = isset( $_POST['field_name'] ) ? sanitize_text_field( wp_unslash( $_POST['field_name'] ) ) : '';
		$type             = isset( $_POST['field_type'] ) ? sanitize_key( wp_unslash( $_POST['field_type'] ) ) : 'text';
		if ( '' === $name ) {
			wp_send_json_error( [ 'message' => __( 'Nome do campo obrigatório.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::create_custom_field( $ext_id, $name, $type ) );
	}

	public static function ajax_field_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$field_id         = isset( $_POST['field_id'] ) ? sanitize_text_field( wp_unslash( $_POST['field_id'] ) ) : '';
		if ( '' === $field_id ) {
			wp_send_json_error( [ 'message' => __( 'Campo inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_custom_field( $ext_id, $field_id ) );
	}

	public static function ajax_export() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::export_merchant_data( $ext_id ) );
	}

	/* Pipelines & Deals Full CRUD */
	public static function ajax_pipelines() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$pipeline_id      = isset( $_POST['pipeline_id'] ) ? sanitize_text_field( wp_unslash( $_POST['pipeline_id'] ) ) : '';
		self::respond( BXW_API_Client::get_pipelines( $ext_id, $pipeline_id ) );
	}

	public static function ajax_pipeline_create() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$name             = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
		if ( '' === $name ) {
			wp_send_json_error( [ 'message' => __( 'Informe o nome do pipeline.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::create_pipeline( $ext_id, $name ) );
	}

	public static function ajax_pipeline_update() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$payload          = [
			'action'      => isset( $_POST['sub_action'] ) ? sanitize_key( wp_unslash( $_POST['sub_action'] ) ) : 'rename_pipeline',
			'pipeline_id' => isset( $_POST['pipeline_id'] ) ? sanitize_text_field( wp_unslash( $_POST['pipeline_id'] ) ) : '',
			'stage_id'    => isset( $_POST['stage_id'] ) ? sanitize_text_field( wp_unslash( $_POST['stage_id'] ) ) : '',
			'name'        => isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '',
			'color'       => isset( $_POST['color'] ) ? sanitize_hex_color( wp_unslash( $_POST['color'] ) ) : '#3b82f6',
		];
		self::respond( BXW_API_Client::update_pipeline( $ext_id, $payload ) );
	}

	public static function ajax_pipeline_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$pipeline_id      = isset( $_POST['pipeline_id'] ) ? sanitize_text_field( wp_unslash( $_POST['pipeline_id'] ) ) : '';
		if ( '' === $pipeline_id ) {
			wp_send_json_error( [ 'message' => __( 'Pipeline inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_pipeline( $ext_id, $pipeline_id ) );
	}

	public static function ajax_deal_create() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$payload          = self::parse_deal_post();
		if ( empty( $payload['title'] ) || empty( $payload['pipeline_id'] ) || empty( $payload['stage_id'] ) ) {
			wp_send_json_error( [ 'message' => __( 'Título, pipeline e etapa são obrigatórios.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::create_deal( $ext_id, $payload ) );
	}

	public static function ajax_deal_update() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$deal_id          = isset( $_POST['deal_id'] ) ? sanitize_text_field( wp_unslash( $_POST['deal_id'] ) ) : '';
		if ( '' === $deal_id ) {
			wp_send_json_error( [ 'message' => __( 'Negócio inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::update_deal( $ext_id, $deal_id, self::parse_deal_post() ) );
	}

	public static function ajax_deal_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$deal_id          = isset( $_POST['deal_id'] ) ? sanitize_text_field( wp_unslash( $_POST['deal_id'] ) ) : '';
		if ( '' === $deal_id ) {
			wp_send_json_error( [ 'message' => __( 'Negócio inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_deal( $ext_id, $deal_id ) );
	}

	private static function parse_deal_post() {
		$payload = [];
		foreach ( [ 'title', 'pipeline_id', 'stage_id', 'currency', 'expected_close_date', 'status' ] as $k ) {
			if ( isset( $_POST[ $k ] ) ) {
				$payload[ $k ] = sanitize_text_field( wp_unslash( $_POST[ $k ] ) );
			}
		}
		if ( array_key_exists( 'contact_id', $_POST ) ) {
			$cid                   = sanitize_text_field( wp_unslash( $_POST['contact_id'] ) );
			$payload['contact_id'] = '' !== $cid ? $cid : null;
		}
		if ( array_key_exists( 'assigned_to', $_POST ) ) {
			$aid                    = sanitize_text_field( wp_unslash( $_POST['assigned_to'] ) );
			$payload['assigned_to'] = '' !== $aid ? $aid : null;
		}
		if ( isset( $_POST['value'] ) ) {
			$payload['value'] = (float) $_POST['value'];
		}
		if ( isset( $_POST['notes'] ) ) {
			$payload['notes'] = sanitize_textarea_field( wp_unslash( $_POST['notes'] ) );
		}
		return $payload;
	}

	/* Templates & Broadcasts Full CRUD */
	public static function ajax_templates() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_templates( $ext_id ) );
	}

	public static function ajax_template_sync() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::sync_templates( $ext_id ) );
	}

	public static function ajax_template_create() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$name             = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
		$body_text        = isset( $_POST['body_text'] ) ? sanitize_textarea_field( wp_unslash( $_POST['body_text'] ) ) : '';
		if ( '' === $name || '' === $body_text ) {
			wp_send_json_error( [ 'message' => __( 'Nome e corpo do template são obrigatórios.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond(
			BXW_API_Client::create_template(
				$ext_id,
				[
					'name'        => $name,
					'category'    => isset( $_POST['category'] ) ? sanitize_text_field( wp_unslash( $_POST['category'] ) ) : 'UTILITY',
					'language'    => isset( $_POST['language'] ) ? sanitize_text_field( wp_unslash( $_POST['language'] ) ) : 'pt_BR',
					'body_text'   => $body_text,
					'footer_text' => isset( $_POST['footer_text'] ) ? sanitize_text_field( wp_unslash( $_POST['footer_text'] ) ) : '',
				]
			)
		);
	}

	public static function ajax_template_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$tid              = isset( $_POST['template_id'] ) ? sanitize_text_field( wp_unslash( $_POST['template_id'] ) ) : '';
		if ( '' === $tid ) {
			wp_send_json_error( [ 'message' => __( 'Template inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_template( $ext_id, $tid ) );
	}

	public static function ajax_broadcasts() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_broadcasts( $ext_id ) );
	}

	public static function ajax_broadcast_send() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$name             = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
		$template_name    = isset( $_POST['template_name'] ) ? sanitize_text_field( wp_unslash( $_POST['template_name'] ) ) : '';
		$template_lang    = isset( $_POST['template_language'] ) ? sanitize_text_field( wp_unslash( $_POST['template_language'] ) ) : 'pt_BR';
		$raw_phones       = isset( $_POST['phones'] ) ? sanitize_textarea_field( wp_unslash( $_POST['phones'] ) ) : '';
		$lines            = preg_split( '/[\r\n,;]+/', $raw_phones );
		$recipients       = [];
		foreach ( (array) $lines as $line ) {
			$clean = BXW_Utils::normalize_phone( $line );
			if ( 8 <= strlen( $clean ) ) {
				$recipients[] = [ 'to' => '+' . $clean ];
			}
		}
		if ( '' === $template_name || empty( $recipients ) ) {
			wp_send_json_error( [ 'message' => __( 'Informe o template e pelo menos 1 telefone válido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond(
			BXW_API_Client::create_broadcast(
				$ext_id,
				[
					'name'              => '' !== $name ? $name : $template_name,
					'template_name'     => $template_name,
					'template_language' => $template_lang,
					'recipients'        => $recipients,
				]
			)
		);
	}

	public static function ajax_broadcast_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$bid              = isset( $_POST['broadcast_id'] ) ? sanitize_text_field( wp_unslash( $_POST['broadcast_id'] ) ) : '';
		if ( '' === $bid ) {
			wp_send_json_error( [ 'message' => __( 'Campanha inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_broadcast( $ext_id, $bid ) );
	}

	/* Automations Full CRUD */
	public static function ajax_automations() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_automations( $ext_id ) );
	}

	public static function ajax_automation_create() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$name             = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
		$trigger_type     = isset( $_POST['trigger_type'] ) ? sanitize_key( wp_unslash( $_POST['trigger_type'] ) ) : 'keyword';
		$keyword          = isset( $_POST['keyword'] ) ? sanitize_text_field( wp_unslash( $_POST['keyword'] ) ) : '';
		$reply_text       = isset( $_POST['reply_text'] ) ? sanitize_textarea_field( wp_unslash( $_POST['reply_text'] ) ) : '';
		$is_active        = ! isset( $_POST['is_active'] ) || '1' === sanitize_key( wp_unslash( $_POST['is_active'] ) );
		if ( '' === $name || '' === $reply_text ) {
			wp_send_json_error( [ 'message' => __( 'Nome e mensagem de resposta são obrigatórios.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond(
			BXW_API_Client::create_automation(
				$ext_id,
				[
					'name'         => $name,
					'trigger_type' => $trigger_type,
					'keyword'      => $keyword,
					'reply_text'   => $reply_text,
					'is_active'    => $is_active,
				]
			)
		);
	}

	public static function ajax_automation_update() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$aid              = isset( $_POST['automation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['automation_id'] ) ) : '';
		if ( '' === $aid ) {
			wp_send_json_error( [ 'message' => __( 'Automação inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		$payload = [ 'automation_id' => $aid ];
		if ( isset( $_POST['name'] ) ) {
			$payload['name'] = sanitize_text_field( wp_unslash( $_POST['name'] ) );
		}
		if ( isset( $_POST['trigger_type'] ) ) {
			$payload['trigger_type'] = sanitize_key( wp_unslash( $_POST['trigger_type'] ) );
		}
		if ( isset( $_POST['keyword'] ) ) {
			$payload['keyword'] = sanitize_text_field( wp_unslash( $_POST['keyword'] ) );
		}
		if ( isset( $_POST['reply_text'] ) ) {
			$payload['reply_text'] = sanitize_textarea_field( wp_unslash( $_POST['reply_text'] ) );
		}
		if ( isset( $_POST['is_active'] ) ) {
			$payload['is_active'] = '1' === sanitize_key( wp_unslash( $_POST['is_active'] ) );
		}
		self::respond( BXW_API_Client::update_automation( $ext_id, $payload ) );
	}

	public static function ajax_automation_toggle() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$aid              = isset( $_POST['automation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['automation_id'] ) ) : '';
		$active           = isset( $_POST['is_active'] ) && '1' === sanitize_key( wp_unslash( $_POST['is_active'] ) );
		if ( '' === $aid ) {
			wp_send_json_error( [ 'message' => __( 'Automação inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::toggle_automation( $ext_id, $aid, $active ) );
	}

	public static function ajax_automation_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$aid              = isset( $_POST['automation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['automation_id'] ) ) : '';
		if ( '' === $aid ) {
			wp_send_json_error( [ 'message' => __( 'Automação inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_automation( $ext_id, $aid ) );
	}

	/* AI & Knowledge Base Full CRUD */
	public static function ajax_ai_get() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_ai_config( $ext_id, true ) );
	}

	public static function ajax_ai_save() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$prompt           = isset( $_POST['system_prompt'] ) ? sanitize_textarea_field( wp_unslash( $_POST['system_prompt'] ) ) : '';
		$auto_reply       = isset( $_POST['auto_reply_enabled'] ) && '1' === sanitize_key( wp_unslash( $_POST['auto_reply_enabled'] ) );
		$max_replies      = isset( $_POST['auto_reply_max_per_conversation'] ) ? max( 1, min( 100, (int) $_POST['auto_reply_max_per_conversation'] ) ) : 10;
		self::respond(
			BXW_API_Client::update_ai_config(
				$ext_id,
				[
					'system_prompt'                   => $prompt,
					'auto_reply_enabled'              => $auto_reply,
					'auto_reply_max_per_conversation' => $max_replies,
				]
			)
		);
	}

	public static function ajax_kb_list() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::list_knowledge( $ext_id, true ) );
	}

	public static function ajax_kb_save() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$title            = isset( $_POST['title'] ) ? sanitize_text_field( wp_unslash( $_POST['title'] ) ) : '';
		$content          = isset( $_POST['content'] ) ? sanitize_textarea_field( wp_unslash( $_POST['content'] ) ) : '';
		if ( '' === $title || '' === $content ) {
			wp_send_json_error( [ 'message' => __( 'Preencha título e conteúdo.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::create_knowledge( $ext_id, $title, $content ) );
	}

	public static function ajax_kb_update() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$doc_id           = isset( $_POST['doc_id'] ) ? sanitize_text_field( wp_unslash( $_POST['doc_id'] ) ) : '';
		$title            = isset( $_POST['title'] ) ? sanitize_text_field( wp_unslash( $_POST['title'] ) ) : '';
		$content          = isset( $_POST['content'] ) ? sanitize_textarea_field( wp_unslash( $_POST['content'] ) ) : '';
		if ( '' === $doc_id || '' === $title || '' === $content ) {
			wp_send_json_error( [ 'message' => __( 'ID, título e conteúdo são obrigatórios.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond(
			BXW_API_Client::update_knowledge(
				$ext_id,
				$doc_id,
				[
					'title'   => $title,
					'content' => $content,
				]
			)
		);
	}

	public static function ajax_kb_delete() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$doc_id           = isset( $_POST['doc_id'] ) ? sanitize_text_field( wp_unslash( $_POST['doc_id'] ) ) : '';
		if ( '' === $doc_id ) {
			wp_send_json_error( [ 'message' => __( 'ID inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::delete_knowledge( $ext_id, $doc_id ) );
	}

	public static function ajax_kb_upload() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::handle_document_upload_for_merchant( $ext_id );
	}

	public static function handle_document_upload_for_merchant( $merchant_id ) {
		if ( empty( $_FILES['file'] ) || ! is_array( $_FILES['file'] ) ) {
			wp_send_json_error( [ 'message' => __( 'Selecione um arquivo PDF, Word (.docx), TXT ou MD.', 'ballx-watbot-connect' ) ], 400 );
		}
		$file = $_FILES['file'];
		if ( ! empty( $file['error'] ) && UPLOAD_ERR_OK !== (int) $file['error'] ) {
			wp_send_json_error( [ 'message' => __( 'Falha no upload do arquivo.', 'ballx-watbot-connect' ) ], 400 );
		}
		$filename = sanitize_file_name( (string) ( $file['name'] ?? '' ) );
		$ext      = strtolower( pathinfo( $filename, PATHINFO_EXTENSION ) );
		if ( ! in_array( $ext, [ 'pdf', 'docx', 'txt', 'md' ], true ) ) {
			wp_send_json_error( [ 'message' => __( 'Formato não permitido. Envie apenas .pdf, .docx, .txt ou .md.', 'ballx-watbot-connect' ) ], 400 );
		}
		$size = (int) ( $file['size'] ?? 0 );
		if ( 0 >= $size || ( 10 * 1024 * 1024 ) < $size ) {
			wp_send_json_error( [ 'message' => __( 'O arquivo deve ter entre 1 byte e 10 MB.', 'ballx-watbot-connect' ) ], 400 );
		}
		$tmp = isset( $file['tmp_name'] ) ? (string) $file['tmp_name'] : '';
		if ( '' === $tmp || ! is_uploaded_file( $tmp ) ) {
			wp_send_json_error( [ 'message' => __( 'Arquivo temporário inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		$binary = file_get_contents( $tmp );
		if ( false === $binary ) {
			wp_send_json_error( [ 'message' => __( 'Não foi possível ler o arquivo enviado.', 'ballx-watbot-connect' ) ], 500 );
		}
		$title = isset( $_POST['title'] ) ? sanitize_text_field( wp_unslash( $_POST['title'] ) ) : '';
		self::respond( BXW_API_Client::upload_knowledge_document( $merchant_id, $filename, $binary, $title ) );
	}

	/* Function 3 — External Website Chat Widget (Business plan only, v6.1.0) */
	public static function ajax_widget_get() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_external_widget_config( $ext_id ) );
	}

	public static function ajax_widget_save() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$domains_raw      = isset( $_POST['domains'] ) ? sanitize_textarea_field( wp_unslash( $_POST['domains'] ) ) : '';
		$domains          = array_values( array_filter( array_map( 'trim', preg_split( '/[\r\n,;]+/', $domains_raw ) ) ) );

		$payload = [
			'enabled'      => isset( $_POST['enabled'] ) && '1' === sanitize_key( wp_unslash( $_POST['enabled'] ) ),
			'domains'      => $domains,
			'title'        => isset( $_POST['title'] ) ? sanitize_text_field( wp_unslash( $_POST['title'] ) ) : '',
			'subtitle'     => isset( $_POST['subtitle'] ) ? sanitize_text_field( wp_unslash( $_POST['subtitle'] ) ) : '',
			'greeting'     => isset( $_POST['greeting'] ) ? sanitize_textarea_field( wp_unslash( $_POST['greeting'] ) ) : '',
			'accent_color' => isset( $_POST['accent_color'] ) ? sanitize_hex_color( wp_unslash( $_POST['accent_color'] ) ) : '#00C875',
			'position'     => ( isset( $_POST['position'] ) && 'left' === sanitize_key( wp_unslash( $_POST['position'] ) ) ) ? 'left' : 'right',
		];
		if ( self::ENABLE_EXTERNAL_WOO_CONNECTOR ) {
			$payload['external_wc_url'] = isset( $_POST['external_wc_url'] ) ? esc_url_raw( trim( (string) wp_unslash( $_POST['external_wc_url'] ) ) ) : '';
			if ( isset( $_POST['external_wc_ck'] ) ) {
				$payload['external_wc_ck'] = trim( (string) wp_unslash( $_POST['external_wc_ck'] ) );
			}
			if ( isset( $_POST['external_wc_cs'] ) ) {
				$payload['external_wc_cs'] = trim( (string) wp_unslash( $_POST['external_wc_cs'] ) );
			}
		}
		self::respond( BXW_API_Client::save_external_widget_config( $ext_id, $payload ) );
	}

	public static function ajax_widget_rotate() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::rotate_external_widget_key( $ext_id ) );
	}

	public static function ajax_widget_test_woo() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		if ( ! self::ENABLE_EXTERNAL_WOO_CONNECTOR ) {
			wp_send_json_error(
				[
					'message' => __( 'Conector WooCommerce externo desativado nesta versão. Carrinho e checkout funcionam exclusivamente na BALLX.', 'ballx-watbot-connect' ),
					'code'    => 'external_woo_disabled',
				],
				403
			);
		}
		$payload = [
			'external_wc_url' => isset( $_POST['external_wc_url'] ) ? esc_url_raw( trim( (string) wp_unslash( $_POST['external_wc_url'] ) ) ) : '',
			'external_wc_ck'  => isset( $_POST['external_wc_ck'] ) ? trim( (string) wp_unslash( $_POST['external_wc_ck'] ) ) : '',
			'external_wc_cs'  => isset( $_POST['external_wc_cs'] ) ? trim( (string) wp_unslash( $_POST['external_wc_cs'] ) ) : '',
		];
		self::respond( BXW_API_Client::test_external_woo( $ext_id, $payload ) );
	}

	/* Settings */
	public static function ajax_settings_get() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_workspace_settings( $ext_id ) );
	}

	public static function ajax_settings_save() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$payload          = [];
		if ( isset( $_POST['name'] ) ) {
			$payload['name'] = sanitize_text_field( wp_unslash( $_POST['name'] ) );
		}
		if ( isset( $_POST['locale'] ) ) {
			$payload['locale'] = sanitize_key( wp_unslash( $_POST['locale'] ) );
		}
		if ( isset( $_POST['mirror_inbound_media'] ) ) {
			$payload['mirror_inbound_media'] = '1' === sanitize_key( wp_unslash( $_POST['mirror_inbound_media'] ) );
		}
		self::respond( BXW_API_Client::update_workspace_settings( $ext_id, $payload ) );
	}

	/* Rendering */
	public static function render_connect_shortcode( $atts = [] ) {
		if ( ! is_user_logged_in() ) {
			return '<div id="bxw-portal-root" class="bxw-panel"><div class="bxw-card"><p>' . esc_html__( 'Faça login na sua conta BALLX para acessar o WhatsApp Pro.', 'ballx-watbot-connect' ) . '</p></div></div>';
		}
		ob_start();
		self::render( get_current_user_id(), 'shortcode' );
		return (string) ob_get_clean();
	}

	public static function render_panel_shortcode( $atts = [] ) {
		if ( ! is_user_logged_in() ) {
			return '<div id="bxw-portal-root" class="bxw-panel"><div class="bxw-card"><p>' . esc_html__( 'Faça login na sua conta BALLX para acessar o WhatsApp Pro.', 'ballx-watbot-connect' ) . '</p></div></div>';
		}
		$atts    = shortcode_atts( [ 'context' => 'my_account' ], $atts, 'ballx_watbot_panel' );
		$context = sanitize_key( (string) $atts['context'] );
		ob_start();
		self::render( get_current_user_id(), $context );
		return (string) ob_get_clean();
	}

	public static function render_account_endpoint() {
		if ( ! is_user_logged_in() ) {
			echo '<div id="bxw-portal-root" class="bxw-panel"><div class="bxw-card"><p>' . esc_html__( 'Faça login para acessar o WhatsApp Pro & IA.', 'ballx-watbot-connect' ) . '</p></div></div>';
			return;
		}
		self::render( get_current_user_id(), 'my_account' );
	}

	public static function render( $user_id = 0, $context = 'my_account', $args = [] ) {
		$user_id = $user_id ? (int) $user_id : get_current_user_id();
		$context = '' !== $context ? sanitize_key( (string) $context ) : 'my_account';

		if ( ! self::user_can_access( $user_id, $context ) ) {
			echo '<div id="bxw-portal-root" class="bxw-panel"><div class="bxw-card"><p>' . esc_html__( 'Acesso indisponível para o seu perfil atual.', 'ballx-watbot-connect' ) . '</p></div></div>';
			return;
		}

		self::enqueue_portal_assets();

		$subscribed = BXW_Subscription::has_active_subscription( $user_id );
		$merchant   = self::get_merchant_record( $user_id );
		$base_url   = isset( $args['base_url'] ) && '' !== $args['base_url'] ? (string) $args['base_url'] : self::get_url( $context, $user_id );

		$checkout_err = isset( $_GET['bxw_checkout_err'] ) ? sanitize_text_field( wp_unslash( $_GET['bxw_checkout_err'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		echo '<div id="bxw-portal-root" class="bxw-panel" data-bxw-context="' . esc_attr( $context ) . '" data-bxw-subscribed="' . ( $subscribed ? '1' : '0' ) . '">';
		if ( '' !== $checkout_err ) {
			echo '<div class="bxw-subcard" role="alert" style="margin-top:0;margin-bottom:14px;border-color:rgba(239,68,68,0.6);"><p class="bxw-feedback is-err" style="margin:0;">' . esc_html( $checkout_err ) . '</p></div>';
		}
		?>
		<div class="bxw-hero">
			<div>
				<span class="bxw-pill notranslate" translate="no">WatBot × BALLX</span>
				<h2><?php echo esc_html__( 'WhatsApp Pro — Atendimento e Vendas', 'ballx-watbot-connect' ); ?></h2>
				<p><?php echo esc_html__( 'Atenda seus clientes, organize contatos, acompanhe vendas, envie campanhas e use seu assistente automático — tudo aqui no painel BALLX.', 'ballx-watbot-connect' ); ?></p>
			</div>
			<div class="bxw-hero-status">
				<?php if ( ! $subscribed ) : ?>
					<span class="bxw-badge bxw-badge-warn"><?php echo esc_html__( 'Assinatura pendente', 'ballx-watbot-connect' ); ?></span>
				<?php elseif ( $merchant && ! empty( $merchant['whatsapp_connected'] ) ) : ?>
					<span class="bxw-badge bxw-badge-ok" id="bxw-hero-wa-badge"><?php echo esc_html__( 'WhatsApp conectado', 'ballx-watbot-connect' ); ?></span>
				<?php else : ?>
					<span class="bxw-badge bxw-badge-warn" id="bxw-hero-wa-badge"><?php echo esc_html__( 'Plano ativo • Conecte seu WhatsApp', 'ballx-watbot-connect' ); ?></span>
				<?php endif; ?>
			</div>
		</div>
		<?php

		if ( ! $subscribed ) {
			self::render_paywall( $user_id );
			echo '</div>';
			return;
		}

		$default_tabs = [
			'dashboard'   => __( 'Início', 'ballx-watbot-connect' ),
			'inbox'       => __( 'Conversas', 'ballx-watbot-connect' ),
			'contacts'    => __( 'Contatos', 'ballx-watbot-connect' ),
			'pipelines'   => __( 'Vendas', 'ballx-watbot-connect' ),
			'broadcasts'  => __( 'Campanhas', 'ballx-watbot-connect' ),
			'automations' => __( 'Automações', 'ballx-watbot-connect' ),
			'ai'          => __( 'Assistente IA', 'ballx-watbot-connect' ),
			'settings'    => __( 'Configurações', 'ballx-watbot-connect' ),
		];
		$tabs         = (array) apply_filters( 'ballx_watbot_portal_tabs', $default_tabs, $user_id, $context );
		if ( empty( $tabs ) ) {
			$tabs = $default_tabs;
		}

		$raw_tab    = isset( $_GET['bxw_tab'] ) ? self::normalize_tab_slug( wp_unslash( $_GET['bxw_tab'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$active_tab = BXW_Utils::allowed_tab( $raw_tab, $tabs, (string) array_key_first( $tabs ) );
		?>
		<nav class="bxw-tabs" aria-label="<?php echo esc_attr__( 'Abas WhatsApp Pro', 'ballx-watbot-connect' ); ?>">
			<?php foreach ( $tabs as $slug => $label ) : ?>
				<a href="<?php echo esc_url( add_query_arg( 'bxw_tab', $slug, $base_url ) ); ?>" class="bxw-tab <?php echo $active_tab === $slug ? 'is-active' : ''; ?>">
					<?php echo esc_html( $label ); ?>
				</a>
			<?php endforeach; ?>
		</nav>

		<div class="bxw-card" data-bxw-active-tab="<?php echo esc_attr( $active_tab ); ?>">
			<div id="bxw-app-mount">
				<div class="bxw-loading-box">
					<span class="bxw-spinner" aria-hidden="true"></span>
					<span><?php echo esc_html__( 'Carregando...', 'ballx-watbot-connect' ); ?></span>
				</div>
			</div>
			<p class="bxw-feedback" id="bxw-global-feedback" aria-live="polite"></p>
		</div>

		<div class="bxw-overlay" id="bxw-modal-overlay" role="dialog" aria-modal="true" aria-hidden="true">
			<div class="bxw-modal" id="bxw-modal-box">
				<div class="bxw-modal-head">
					<h4 id="bxw-modal-title"></h4>
					<button type="button" class="bxw-close-x" id="bxw-modal-close" aria-label="<?php echo esc_attr__( 'Fechar', 'ballx-watbot-connect' ); ?>">×</button>
				</div>
				<div class="bxw-modal-body" id="bxw-modal-body"></div>
				<div class="bxw-modal-foot" id="bxw-modal-foot"></div>
			</div>
		</div>
		<?php
		echo '</div>';
	}

	private static function render_paywall( $user_id ) {
		$pilot_available = BXW_Subscription::is_pilot_business_available();
		$pilot_remaining = BXW_Subscription::get_pilot_slots_remaining();
		$pilot_price     = BXW_Subscription::get_plan_price_for_user( $user_id, 'business' );
		$pro_price       = BXW_Subscription::get_plan_price_for_user( $user_id, 'pro' );
		$biz_price       = BXW_Subscription::get_plan_price_for_user( $user_id, 'business' );
		$pro_ai          = (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );
		$biz_ai          = (int) BXW_Settings::get( 'plan_business_ai_replies', 3000 );
		$disc_pct        = BXW_Subscription::get_user_discount_pct( $user_id );
		$ballx_holder    = BXW_Subscription::is_ballx_holder( $user_id ); // BALLX 6.0.1
		?>
		<div class="bxw-card">
			<span class="bxw-pill"><?php echo esc_html__( 'Assinatura Mensal • Mercado Pago', 'ballx-watbot-connect' ); ?></span>
			<h3><?php echo esc_html__( 'Escolha como deseja pagar', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-subcard" style="margin-top:10px;margin-bottom:16px;">
				<label class="bxw-checkbox-row" style="margin-right:18px;display:inline-flex;align-items:center;gap:6px;">
					<input type="radio" name="bxw_billing_mode" value="pix_link" checked />
					<span><strong>Pix</strong> — renovação por link no WhatsApp e e-mail</span>
				</label>
				<?php /* ===== INÍCIO BLOCO BALLX 6.0.1 — CARTÃO SÓ QUANDO LIBERADO NO ADMIN ===== */ ?>
				<?php if ( BXW_Subscription::is_card_auto_enabled() ) : ?>
				<label class="bxw-checkbox-row" style="display:inline-flex;align-items:center;gap:6px;">
					<input type="radio" name="bxw_billing_mode" value="card_auto" />
					<span><strong>Cartão de crédito</strong> — renovação automática mensal</span>
				</label>
				<?php endif; ?>
				<?php /* ===== FIM BLOCO BALLX 6.0.1 ===== */ ?>
			</div>

			<?php if ( $pilot_available ) : ?>
				<span class="bxw-badge bxw-badge-ok" style="margin-bottom:8px;display:inline-block;">
					<?php echo esc_html( sprintf( __( 'Oferta Piloto Business • %d de %d vagas restantes', 'ballx-watbot-connect' ), $pilot_remaining, max( 0, (int) BXW_Settings::get( 'pilot_business_slots', '5' ) ) ) ); ?>
				</span>
				<p class="bxw-price-line">
					<strong><?php echo esc_html( BXW_Utils::format_brl( $pilot_price ) ); ?>/mês</strong>
					<span class="bxw-muted"><?php echo esc_html__( 'Valor garantido por 1 ano completo com todas as funções do plano Business.', 'ballx-watbot-connect' ); ?></span>
				</p>
				<div class="bxw-feature-grid">
					<div class="bxw-feature-tile"><strong>Atendimento Centralizado</strong><p class="bxw-muted">Conversas, contatos, etiquetas e funil de vendas em um só lugar.</p></div>
					<div class="bxw-feature-tile"><strong>Vendas Automáticas no WhatsApp</strong><p class="bxw-muted">Busca produtos, confere estoque/opções e envia carrinho pronto para pagamento.</p></div>
					<div class="bxw-feature-tile"><strong>Campanhas e Automações</strong><p class="bxw-muted">Envie novidades e atenda clientes 24 horas por dia.</p></div>
					<div class="bxw-feature-tile"><strong><?php echo esc_html( number_format_i18n( $biz_ai ) ); ?> respostas automáticas/mês</strong><p class="bxw-muted">Treine o assistente com perguntas frequentes, PDF ou Word.</p></div>
				</div>
				<div class="bxw-actions-row">
					<a href="<?php echo esc_url( BXW_Subscription::get_direct_checkout_url( 'plan', 0, 'business', 'pix_link' ) ); ?>" class="bxw-btn bxw-mp-checkout" data-item-type="plan" data-plan-tier="business">
						<?php echo esc_html__( 'Garantir vaga Business Piloto', 'ballx-watbot-connect' ); ?>
					</a>
				</div>
			<?php else : ?>
				<div class="bxw-feature-grid">
					<div class="bxw-feature-tile">
						<span class="bxw-pill"><?php echo esc_html__( 'Plano Pro', 'ballx-watbot-connect' ); ?></span>
						<p class="bxw-price-line"><strong><?php echo esc_html( BXW_Utils::format_brl( $pro_price ) ); ?>/mês</strong></p>
						<p class="bxw-muted">
							<?php echo esc_html( sprintf( __( 'WhatsApp completo, contatos, funil, campanhas, link da loja, Sócio Torcedor e %s respostas automáticas/mês.', 'ballx-watbot-connect' ), number_format_i18n( $pro_ai ) ) ); ?>
							<?php if ( $ballx_holder ) : /* BALLX 6.0.1 */ ?>
								<br/><?php echo esc_html__( 'Preço com BALLX aplicado (você mantém BALLX na carteira).', 'ballx-watbot-connect' ); ?>
							<?php elseif ( 0 < $disc_pct ) : ?>
								<br/><?php echo esc_html( sprintf( __( 'Desconto BALLX de %d%% aplicado.', 'ballx-watbot-connect' ), $disc_pct ) ); ?>
							<?php endif; ?>
						</p>
						<a href="<?php echo esc_url( BXW_Subscription::get_direct_checkout_url( 'plan', 0, 'pro', 'pix_link' ) ); ?>" class="bxw-btn bxw-btn-secondary bxw-mp-checkout" data-item-type="plan" data-plan-tier="pro">
							<?php echo esc_html__( 'Assinar Plano Pro', 'ballx-watbot-connect' ); ?>
						</a>
					</div>
					<div class="bxw-feature-tile">
						<span class="bxw-pill"><?php echo esc_html__( 'Plano Business • Recomendado', 'ballx-watbot-connect' ); ?></span>
						<p class="bxw-price-line"><strong><?php echo esc_html( BXW_Utils::format_brl( $biz_price ) ); ?>/mês</strong></p>
						<p class="bxw-muted">
							<?php echo esc_html( sprintf( __( 'Tudo do Pro + busca inteligente de produtos, estoque em tempo real, carrinho pronto para checkout e %s respostas automáticas/mês.', 'ballx-watbot-connect' ), number_format_i18n( $biz_ai ) ) ); ?>
							<?php if ( $ballx_holder ) : /* BALLX 6.0.1 */ ?>
								<br/><?php echo esc_html__( 'Preço com BALLX aplicado (você mantém BALLX na carteira).', 'ballx-watbot-connect' ); ?>
							<?php elseif ( 0 < $disc_pct ) : ?>
								<br/><?php echo esc_html( sprintf( __( 'Desconto BALLX de %d%% aplicado.', 'ballx-watbot-connect' ), $disc_pct ) ); ?>
							<?php endif; ?>
						</p>
						<a href="<?php echo esc_url( BXW_Subscription::get_direct_checkout_url( 'plan', 0, 'business', 'pix_link' ) ); ?>" class="bxw-btn bxw-mp-checkout" data-item-type="plan" data-plan-tier="business">
							<?php echo esc_html__( 'Assinar Plano Business', 'ballx-watbot-connect' ); ?>
						</a>
					</div>
				</div>
			<?php endif; ?>
			<p class="bxw-feedback" id="bxw-checkout-feedback" aria-live="polite"></p>
		</div>
		<?php
	}
}