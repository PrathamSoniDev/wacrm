<?php
/**
 * Unified 100% Native Inside-BALLX Multi-Role Portal ("Mouth") — v3.0.0.
 *
 * Key upgrades in v3.0.0:
 *   - Wrapped in #bxw-portal-root with native BALLX Dark & Gold UI (zero invisible text).
 *   - Mercado Pago / WooCommerce subscription gate enforced on UI AND EVERY AJAX endpoint.
 *   - ZERO redirects to the WatBot website: Inbox, CRM, Leads, Templates, Campaigns,
 *     Automations, Gemini AI config, FAQ, PDF/Word uploads, Analytics, and WhatsApp
 *     connection ALL execute natively inside BALLX via authenticated API/Webhook bridges!
 *   - Direct Cloud API WhatsApp connection option (zero Facebook popup/dropdown) +
 *     popup-isolated Meta Embedded Signup option with single-tenant ownership protection.
 *   - Full Mouth & Ear hook/filter contract preserved for BALLX Menu da Conta.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Portal {

	const DEFAULT_ENDPOINT = 'whatsapp-pro';
	const OPT_REWRITE      = 'bxw_portal_rewrite_ver';
	const NONCE_ACTION     = 'bxw_connect_watbot';

	public static function get_endpoint() {
		$ep = (string) apply_filters( 'ballx_watbot_portal_endpoint', self::DEFAULT_ENDPOINT );
		$ep = sanitize_title( $ep );
		return '' !== $ep ? $ep : self::DEFAULT_ENDPOINT;
	}

	public static function init() {
		add_shortcode( 'ballx_watbot_connect', [ __CLASS__, 'render_connect_shortcode' ] );
		add_shortcode( 'ballx_watbot_panel', [ __CLASS__, 'render_panel_shortcode' ] );

		add_action( 'wp_enqueue_scripts', [ __CLASS__, 'maybe_enqueue_assets' ], 25 );

		// WooCommerce Minha Conta endpoint (always registered).
		add_action( 'init', [ __CLASS__, 'register_account_endpoint' ], 20 );
		add_filter( 'woocommerce_get_query_vars', [ __CLASS__, 'add_wc_query_var' ] );
		add_filter( 'woocommerce_account_menu_items', [ __CLASS__, 'maybe_add_account_menu_item' ], 40 );
		add_action( 'woocommerce_account_' . self::get_endpoint() . '_endpoint', [ __CLASS__, 'render_account_endpoint' ] );
		add_action( 'init', [ __CLASS__, 'maybe_flush_rewrite' ], 99 );

		// Authenticated, subscription-gated native merchant AJAX APIs (zero redirects to WatBot).
		$actions = [
			'bxw_connect_watbot'        => 'handle_ajax_connect',
			'bxw_portal_analytics'      => 'ajax_analytics',
			'bxw_portal_wa_status'      => 'ajax_wa_status',
			'bxw_portal_wa_direct'      => 'ajax_wa_direct',
			'bxw_portal_wa_embedded'    => 'ajax_wa_embedded',
			'bxw_portal_wa_disconnect'  => 'ajax_wa_disconnect',
			'bxw_portal_conversations'  => 'ajax_conversations',
			'bxw_portal_messages'       => 'ajax_messages',
			'bxw_portal_send_message'   => 'ajax_send_message',
			'bxw_portal_leads'          => 'ajax_leads',
			'bxw_portal_lead_update'    => 'ajax_lead_update',
			'bxw_portal_export'         => 'ajax_export',
			'bxw_portal_templates'      => 'ajax_templates',
			'bxw_portal_broadcasts'     => 'ajax_broadcasts',
			'bxw_portal_broadcast_send' => 'ajax_broadcast_send',
			'bxw_portal_automations'    => 'ajax_automations',
			'bxw_portal_auto_create'    => 'ajax_automation_create',
			'bxw_portal_auto_toggle'    => 'ajax_automation_toggle',
			'bxw_portal_ai_get'         => 'ajax_ai_get',
			'bxw_portal_ai_save'        => 'ajax_ai_save',
			'bxw_portal_kb_list'        => 'ajax_kb_list',
			'bxw_portal_kb_save'        => 'ajax_kb_save',
			'bxw_portal_kb_delete'      => 'ajax_kb_delete',
			'bxw_portal_kb_upload'      => 'ajax_kb_upload',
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
		$user_id      = get_current_user_id();
		$auto_enabled = ( '1' === BXW_Settings::get( 'auto_register_account_menu', '1' ) );
		$should_add   = (bool) apply_filters( 'ballx_watbot_register_account_menu', $auto_enabled, $user_id );

		if ( ! $should_add || ! self::user_can_access( $user_id, 'my_account' ) ) {
			return $items;
		}

		$default_item = [
			'slug'  => self::get_endpoint(),
			'label' => __( 'WhatsApp Pro & IA', 'ballx-watbot-connect' ),
		];
		$item         = apply_filters( 'ballx_watbot_account_menu_item', $default_item, $user_id );
		if ( false === $item || empty( $item ) ) {
			return $items;
		}

		$slug     = is_array( $item ) && ! empty( $item['slug'] ) ? sanitize_key( $item['slug'] ) : self::get_endpoint();
		$label    = is_array( $item ) && isset( $item['label'] ) ? (string) $item['label'] : (string) $item;
		$updated  = [];
		$inserted = false;
		foreach ( $items as $key => $val ) {
			if ( 'customer-logout' === $key && ! $inserted ) {
				$updated[ $slug ] = $label;
				$inserted         = true;
			}
			$updated[ $key ] = $val;
		}
		if ( ! $inserted ) {
			$updated[ $slug ] = $label;
		}
		return $updated;
	}

	public static function maybe_enqueue_assets() {
		global $wp_query;
		$ep            = self::get_endpoint();
		$is_endpoint   = $wp_query && isset( $wp_query->query_vars[ $ep ] );
		$has_shortcode = false;
		if ( is_singular() ) {
			$post          = get_post();
			$content       = $post ? (string) $post->post_content : '';
			$has_shortcode = has_shortcode( $content, 'ballx_watbot_connect' ) || has_shortcode( $content, 'ballx_watbot_panel' );
		}
		if ( $is_endpoint || $has_shortcode ) {
			self::enqueue_portal_assets();
		}
	}

	public static function enqueue_portal_assets() {
		wp_enqueue_style( 'bxw-tokens' );
		wp_enqueue_style( 'bxw-dokan' );
		wp_enqueue_script( 'bxw-dokan', '', [], BXW_VERSION, true );
		wp_localize_script(
			'bxw-dokan',
			'BXW_DOKAN_CFG',
			[
				'ajaxUrl' => esc_url_raw( admin_url( 'admin-ajax.php' ) ),
				'nonce'   => wp_create_nonce( self::NONCE_ACTION ),
			]
		);
	}

	/* =====================================================================
	 * INÍCIO BLOCO 2 — DADOS E GUARDAS DE ASSINATURA (START BLOCK 2)
	 * ===================================================================== */
	public static function get_merchant_record( $user_id ) {
		$user_id = (int) $user_id;
		if ( 0 >= $user_id ) {
			return null;
		}
		$cache_key = 'bxw_merchant_user_' . $user_id;
		$cached    = wp_cache_get( $cache_key, 'bxw' );
		if ( false !== $cached ) {
			return $cached;
		}
		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' === $table ) {
			return null;
		}
		$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM %i WHERE wp_user_id = %d LIMIT 1', $table, $user_id ), ARRAY_A );
		wp_cache_set( $cache_key, $row, 'bxw', 60 );
		return $row;
	}

	public static function get_merchant_status( $user_id ) {
		$record = self::get_merchant_record( $user_id );
		return [
			'provisioned'         => ! empty( $record ),
			'subscription_active' => BXW_Subscription::has_active_subscription( $user_id ),
			'whatsapp_connected'  => ! empty( $record['whatsapp_connected'] ),
			'display_phone'       => ! empty( $record['display_phone'] ) ? (string) $record['display_phone'] : '',
			'plan'                => ! empty( $record['plan'] ) ? (string) $record['plan'] : '',
		];
	}

	private static function require_subscribed_merchant() {
		BXW_Utils::clean_output_buffers();
		if ( ! is_user_logged_in() ) {
			wp_send_json_error( [ 'message' => __( 'Faça login na sua conta BALLX.', 'ballx-watbot-connect' ) ], 401 );
		}
		if ( false === check_ajax_referer( self::NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sessão expirada. Atualize a página.', 'ballx-watbot-connect' ) ], 403 );
		}
		$user_id = get_current_user_id();
		if ( ! BXW_Subscription::has_active_subscription( $user_id ) ) {
			wp_send_json_error(
				[
					'message' => __( 'Assinatura ativa do Plano Fundador (Mercado Pago) necessária para usar este recurso.', 'ballx-watbot-connect' ),
					'code'    => 'subscription_required',
				],
				402
			);
		}
		if ( ! BXW_API_Client::is_configured() ) {
			wp_send_json_error( [ 'message' => __( 'A integração WatBot ainda não está configurada pelo administrador.', 'ballx-watbot-connect' ) ], 503 );
		}
		return [ $user_id, 'wp-' . $user_id ];
	}

	private static function respond( $res ) {
		if ( is_wp_error( $res ) ) {
			$data   = $res->get_error_data();
			$status = is_array( $data ) && ! empty( $data['status'] ) ? (int) $data['status'] : 502;
			wp_send_json_error( [ 'message' => $res->get_error_message() ], ( 400 <= $status && 600 > $status ) ? $status : 502 );
		}
		wp_send_json_success( is_array( $res ) ? $res : [] );
	}
	/* ===== FIM BLOCO 2 — DADOS E GUARDAS DE ASSINATURA (END BLOCK 2) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 3 — HANDLERS AJAX NATIVOS (START BLOCK 3 — NATIVE API)
	 * Zero redirects to WatBot website!
	 * ===================================================================== */
	public static function handle_ajax_connect() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$user                     = get_userdata( $user_id );
		$res                      = self::connect_user( $user, 'dashboard', self::get_url( 'auto', $user_id ) );
		self::respond( $res );
	}

	public static function connect_user( WP_User $user, $flow = 'dashboard', $return_url = '', $redirect_path = '/dashboard', $context = 'auto' ) {
		if ( ! BXW_Subscription::has_active_subscription( $user->ID ) ) {
			return new WP_Error( 'bxw_subscription_required', __( 'Assine o Plano Fundador via Mercado Pago para ativar o WatBot.', 'ballx-watbot-connect' ), [ 'status' => 402 ] );
		}
		$external_id = 'wp-' . (int) $user->ID;
		$ai_limit    = (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );
		$res         = BXW_API_Client::provision_merchant(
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
			'ensure-' . $external_id . '-' . gmdate( 'YmdH' )
		);
		return $res;
	}

	public static function ajax_analytics() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$force            = isset( $_POST['force'] ) && '1' === sanitize_key( wp_unslash( $_POST['force'] ) );
		self::respond( BXW_API_Client::get_analytics( $ext_id, $force ) );
	}

	public static function ajax_wa_status() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$force            = isset( $_POST['force'] ) && '1' === sanitize_key( wp_unslash( $_POST['force'] ) );
		self::respond( BXW_API_Client::get_whatsapp_status( $ext_id, $force ) );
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
			global $wpdb;
			$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
			if ( '' !== $table ) {
				$wpdb->update(
					$table,
					[
						'whatsapp_connected' => 1,
						'display_phone'      => sanitize_text_field( (string) ( $res['display_phone_number'] ?? '' ) ),
						'updated_at'         => current_time( 'mysql' ),
					],
					[ 'external_merchant_id' => $ext_id ]
				);
				wp_cache_delete( 'bxw_merchant_user_' . $user_id, 'bxw' );
			}
		}
		self::respond( $res );
	}

	public static function ajax_wa_embedded() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$context                  = isset( $_POST['context'] ) ? sanitize_key( wp_unslash( $_POST['context'] ) ) : 'my_account';
		$return_url               = (string) apply_filters( 'ballx_watbot_connect_return_url', add_query_arg( 'bxw_tab', 'whatsapp', self::get_url( $context, $user_id ) ), $user_id, $context );
		self::respond( BXW_API_Client::create_embedded_signup_link( $ext_id, $return_url, true ) );
	}

	public static function ajax_wa_disconnect() {
		list( $user_id, $ext_id ) = self::require_subscribed_merchant();
		$res                      = BXW_API_Client::disconnect_whatsapp( $ext_id );
		if ( ! is_wp_error( $res ) ) {
			global $wpdb;
			$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
			if ( '' !== $table ) {
				$wpdb->update(
					$table,
					[
						'whatsapp_connected' => 0,
						'updated_at'         => current_time( 'mysql' ),
					],
					[ 'external_merchant_id' => $ext_id ]
				);
				wp_cache_delete( 'bxw_merchant_user_' . $user_id, 'bxw' );
			}
		}
		self::respond( $res );
	}

	public static function ajax_conversations() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_conversations( $ext_id, 30 ) );
	}

	public static function ajax_messages() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$conv_id          = isset( $_POST['conversation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['conversation_id'] ) ) : '';
		if ( '' === $conv_id ) {
			wp_send_json_error( [ 'message' => __( 'Conversa inválida.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::get_conversation_messages( $ext_id, $conv_id, 50 ) );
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

	public static function ajax_leads() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$search           = isset( $_POST['search'] ) ? sanitize_text_field( wp_unslash( $_POST['search'] ) ) : '';
		self::respond( BXW_API_Client::get_leads( $ext_id, $search, true ) );
	}

	public static function ajax_lead_update() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$lead_id          = isset( $_POST['lead_id'] ) ? sanitize_text_field( wp_unslash( $_POST['lead_id'] ) ) : '';
		$note             = isset( $_POST['note'] ) ? sanitize_textarea_field( wp_unslash( $_POST['note'] ) ) : '';
		if ( '' === $lead_id ) {
			wp_send_json_error( [ 'message' => __( 'Lead inválido.', 'ballx-watbot-connect' ) ], 400 );
		}
		self::respond( BXW_API_Client::update_lead( $ext_id, $lead_id, [ 'note' => $note ] ) );
	}

	public static function ajax_export() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::export_merchant_data( $ext_id ) );
	}

	public static function ajax_templates() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_templates( $ext_id ) );
	}

	public static function ajax_broadcasts() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_broadcasts( $ext_id ) );
	}

	public static function ajax_broadcast_send() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$name             = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
		$template_name    = isset( $_POST['template_name'] ) ? sanitize_text_field( wp_unslash( $_POST['template_name'] ) ) : '';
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
					'template_language' => 'pt_BR',
					'recipients'        => $recipients,
				]
			)
		);
	}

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
		self::respond(
			BXW_API_Client::create_automation(
				$ext_id,
				[
					'name'         => $name,
					'trigger_type' => $trigger_type,
					'keyword'      => $keyword,
					'reply_text'   => $reply_text,
					'is_active'    => true,
				]
			)
		);
	}

	public static function ajax_automation_toggle() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$auto_id          = isset( $_POST['automation_id'] ) ? sanitize_text_field( wp_unslash( $_POST['automation_id'] ) ) : '';
		$is_active        = isset( $_POST['is_active'] ) && '1' === sanitize_key( wp_unslash( $_POST['is_active'] ) );
		self::respond( BXW_API_Client::toggle_automation( $ext_id, $auto_id, $is_active ) );
	}

	public static function ajax_ai_get() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		self::respond( BXW_API_Client::get_ai_config( $ext_id, true ) );
	}

	public static function ajax_ai_save() {
		list( , $ext_id ) = self::require_subscribed_merchant();
		$prompt           = isset( $_POST['system_prompt'] ) ? sanitize_textarea_field( wp_unslash( $_POST['system_prompt'] ) ) : '';
		$auto_reply       = isset( $_POST['auto_reply_enabled'] ) && '1' === sanitize_key( wp_unslash( $_POST['auto_reply_enabled'] ) );
		self::respond(
			BXW_API_Client::update_ai_config(
				$ext_id,
				[
					'system_prompt'      => $prompt,
					'auto_reply_enabled' => $auto_reply,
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

	/**
	 * Shared, hardened Word/PDF/TXT upload handler used by both Merchant Portal and WP Admin.
	 */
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
		$res   = BXW_API_Client::upload_knowledge_document( $merchant_id, $filename, $binary, $title );
		self::respond( $res );
	}
	/* ===== FIM BLOCO 3 — HANDLERS AJAX NATIVOS (END BLOCK 3) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 4 — RENDERIZAÇÃO DARK & GOLD (START BLOCK 4 — UI)
	 * ===================================================================== */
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

		echo '<div id="bxw-portal-root" class="bxw-panel" data-bxw-context="' . esc_attr( $context ) . '" data-bxw-subscribed="' . ( $subscribed ? '1' : '0' ) . '">';
		?>
		<div class="bxw-hero">
			<div>
				<span class="bxw-pill notranslate" translate="no">WatBot × BALLX</span>
				<h2><?php echo esc_html__( 'WhatsApp Pro — CRM, Automação e IA', 'ballx-watbot-connect' ); ?></h2>
				<p><?php echo esc_html__( 'Gerencie atendimento, CRM, campanhas, automações e IA 100% dentro do painel BALLX.', 'ballx-watbot-connect' ); ?></p>
			</div>
			<div class="bxw-hero-status">
				<?php if ( ! $subscribed ) : ?>
					<span class="bxw-badge bxw-badge-warn"><?php echo esc_html__( 'Assinatura pendente • Mercado Pago', 'ballx-watbot-connect' ); ?></span>
				<?php elseif ( $merchant && ! empty( $merchant['whatsapp_connected'] ) ) : ?>
					<span class="bxw-badge bxw-badge-ok"><?php echo esc_html__( 'Ativo • WhatsApp conectado', 'ballx-watbot-connect' ); ?></span>
				<?php else : ?>
					<span class="bxw-badge bxw-badge-ok"><?php echo esc_html__( 'Plano ativo • Conectar WhatsApp', 'ballx-watbot-connect' ); ?></span>
				<?php endif; ?>
			</div>
		</div>
		<?php

		// STRICT SUBSCRIPTION GATE: unpaid users see Mercado Pago checkout only.
		if ( ! $subscribed ) {
			self::render_paywall( $user_id );
			echo '</div>';
			return;
		}

		$default_tabs = [
			'overview'   => __( 'Visão Geral', 'ballx-watbot-connect' ),
			'whatsapp'   => __( 'WhatsApp', 'ballx-watbot-connect' ),
			'inbox'      => __( 'Inbox', 'ballx-watbot-connect' ),
			'crm'        => __( 'CRM & Leads', 'ballx-watbot-connect' ),
			'campanhas'  => __( 'Campanhas', 'ballx-watbot-connect' ),
			'automacoes' => __( 'Automações', 'ballx-watbot-connect' ),
			'ia'         => __( 'IA, FAQ & Docs', 'ballx-watbot-connect' ),
		];
		$tabs         = (array) apply_filters( 'ballx_watbot_portal_tabs', $default_tabs, $user_id, $context );
		if ( empty( $tabs ) ) {
			$tabs = $default_tabs;
		}

		$raw_tab    = isset( $_GET['bxw_tab'] ) ? sanitize_key( wp_unslash( $_GET['bxw_tab'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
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
			<?php self::render_native_tab( $active_tab, $user_id, $context, $merchant ); ?>
		</div>
		<?php
		echo '</div>';
	}

	private static function render_paywall( $user_id ) {
		$price       = BXW_Subscription::get_plan_price_for_user( $user_id );
		$full_price  = BXW_Utils::format_brl( BXW_Settings::get( 'plan_full_price_brl', '499' ) );
		$min_price   = BXW_Utils::format_brl( BXW_Settings::get( 'plan_min_price_brl', '299' ) );
		$included_ai = (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );
		$disc_pct    = BXW_Subscription::get_user_discount_pct( $user_id );
		?>
		<div class="bxw-card">
			<span class="bxw-pill"><?php echo esc_html__( 'Assinatura Mensal • Mercado Pago', 'ballx-watbot-connect' ); ?></span>
			<h3><?php echo esc_html__( 'Ative o WhatsApp Pro — Plano Fundador', 'ballx-watbot-connect' ); ?></h3>
			<p class="bxw-price-line">
				<strong><?php echo esc_html( BXW_Utils::format_brl( $price ) ); ?>/mês</strong>
				<span class="bxw-muted">
					<?php
					if ( 0 < $disc_pct ) {
						echo esc_html( sprintf( __( 'Desconto BALLX aplicado: %d%% OFF', 'ballx-watbot-connect' ), $disc_pct ) );
					} else {
						echo esc_html( sprintf( __( 'Preço cheio futuro: %1$s (mínimo %2$s com desconto BALLX)', 'ballx-watbot-connect' ), $full_price, $min_price ) );
					}
					?>
				</span>
			</p>
			<div class="bxw-feature-grid">
				<div class="bxw-feature-tile"><strong>Inbox Compartilhado</strong><p class="bxw-muted">Atenda clientes direto pelo painel BALLX.</p></div>
				<div class="bxw-feature-tile"><strong>CRM, Leads &amp; Exportação</strong><p class="bxw-muted">Contatos, notas, tags e CSV liberado.</p></div>
				<div class="bxw-feature-tile"><strong>Campanhas &amp; Automações</strong><p class="bxw-muted">Templates Meta e fluxos 24/7.</p></div>
				<div class="bxw-feature-tile"><strong><?php echo esc_html( number_format_i18n( $included_ai ) ); ?> IA/mês (Gemini)</strong><p class="bxw-muted">FAQ e upload de PDF/Word para sua IA.</p></div>
			</div>
			<div class="bxw-actions-row">
				<button type="button" class="bxw-btn bxw-mp-checkout" data-item-type="plan">
					<?php echo esc_html__( 'Assinar agora via Mercado Pago (PIX / Cartão)', 'ballx-watbot-connect' ); ?>
				</button>
			</div>
			<p class="bxw-feedback" id="bxw-checkout-feedback" aria-live="polite"></p>
		</div>
		<?php
	}

	private static function render_native_tab( $tab, $user_id, $context, $merchant ) {
		if ( 'overview' === $tab ) :
			$expires = $merchant && ! empty( $merchant['subscription_expires_at'] ) ? $merchant['subscription_expires_at'] : '—';
			?>
			<h3><?php echo esc_html__( 'Visão Geral do seu WhatsApp Pro', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-kpi-grid" id="bxw-analytics-kpis">
				<div class="bxw-kpi-tile"><span>Contatos / Leads</span><strong data-kpi="contacts_count">—</strong></div>
				<div class="bxw-kpi-tile"><span>Conversas abertas</span><strong data-kpi="open_conversations">—</strong></div>
				<div class="bxw-kpi-tile"><span>Mensagens (30d)</span><strong data-kpi="messages_30d">—</strong></div>
				<div class="bxw-kpi-tile"><span>Automações ativas</span><strong data-kpi="active_automations">—</strong></div>
				<div class="bxw-kpi-tile"><span>Respostas de IA usadas</span><strong data-kpi="ai_replies_used">—</strong></div>
			</div>
			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Status da Assinatura Mercado Pago', 'ballx-watbot-connect' ); ?></h4>
				<p><?php echo esc_html__( 'Plano:', 'ballx-watbot-connect' ); ?> <strong>Plano Fundador</strong> &nbsp;|&nbsp; <?php echo esc_html__( 'Validade:', 'ballx-watbot-connect' ); ?> <strong><?php echo esc_html( (string) $expires ); ?></strong></p>
			</div>

		<?php elseif ( 'whatsapp' === $tab ) : ?>
			<h3><?php echo esc_html__( 'Conectar WhatsApp Business Oficial', 'ballx-watbot-connect' ); ?></h3>
			<div id="bxw-wa-status-box" class="bxw-subcard">
				<p class="bxw-muted"><?php echo esc_html__( 'Verificando status da conexão...', 'ballx-watbot-connect' ); ?></p>
			</div>

			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Opção 1 (Recomendada — Privacidade Total): Conexão Direta Cloud API', 'ballx-watbot-connect' ); ?></h4>
				<p class="bxw-muted"><?php echo esc_html__( 'Sem popup do Facebook e sem lista compartilhada de números. Cada número é bloqueado exclusivamente para a sua conta.', 'ballx-watbot-connect' ); ?></p>
				<div class="bxw-form-grid">
					<div class="bxw-field"><label for="bxw-wa-phone-id">Phone Number ID (Meta)</label><input id="bxw-wa-phone-id" type="text" class="bxw-input" placeholder="Ex.: 123456789012345" /></div>
					<div class="bxw-field"><label for="bxw-wa-waba-id">WABA ID (Meta)</label><input id="bxw-wa-waba-id" type="text" class="bxw-input" placeholder="Ex.: 987654321098765" /></div>
					<div class="bxw-field"><label for="bxw-wa-token">Access Token Permanente</label><input id="bxw-wa-token" type="password" class="bxw-input" placeholder="EAA..." /></div>
				</div>
				<div class="bxw-actions-row">
					<button type="button" id="bxw-wa-direct-btn" class="bxw-btn bxw-btn-whatsapp"><?php echo esc_html__( 'Verificar e Conectar Número', 'ballx-watbot-connect' ); ?></button>
					<button type="button" id="bxw-wa-disconnect-btn" class="bxw-btn bxw-btn-danger" style="display:none;"><?php echo esc_html__( 'Desconectar Número', 'ballx-watbot-connect' ); ?></button>
				</div>
			</div>

			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Opção 2: Meta Embedded Signup (Popup Oficial)', 'ballx-watbot-connect' ); ?></h4>
				<p class="bxw-muted"><?php echo esc_html__( 'Abre uma janela popup da Meta — o usuário vê apenas os números da própria conta Facebook conectada, e nosso servidor bloqueia números já vinculados a outro lojista.', 'ballx-watbot-connect' ); ?></p>
				<button type="button" id="bxw-wa-embedded-btn" class="bxw-btn bxw-btn-secondary" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir Popup Meta Embedded Signup', 'ballx-watbot-connect' ); ?></button>
			</div>
			<p class="bxw-feedback" id="bxw-wa-feedback" aria-live="polite"></p>

		<?php elseif ( 'inbox' === $tab ) : ?>
			<h3><?php echo esc_html__( 'Inbox Compartilhado do WhatsApp (Dentro do BALLX)', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-inbox-grid">
				<div class="bxw-conv-list" id="bxw-conv-list"><p class="bxw-muted"><?php echo esc_html__( 'Carregando conversas...', 'ballx-watbot-connect' ); ?></p></div>
				<div class="bxw-chat-pane">
					<div class="bxw-chat-messages" id="bxw-chat-messages"><p class="bxw-muted"><?php echo esc_html__( 'Selecione uma conversa à esquerda para responder.', 'ballx-watbot-connect' ); ?></p></div>
					<form class="bxw-chat-compose" id="bxw-chat-form">
						<input type="text" id="bxw-chat-input" class="bxw-input" placeholder="<?php echo esc_attr__( 'Digite sua resposta no WhatsApp...', 'ballx-watbot-connect' ); ?>" aria-label="<?php echo esc_attr__( 'Mensagem WhatsApp', 'ballx-watbot-connect' ); ?>" />
						<button type="submit" id="bxw-chat-send" class="bxw-btn bxw-btn-whatsapp"><?php echo esc_html__( 'Enviar', 'ballx-watbot-connect' ); ?></button>
					</form>
				</div>
			</div>
			<p class="bxw-feedback" id="bxw-inbox-feedback" aria-live="polite"></p>

		<?php elseif ( 'crm' === $tab ) : ?>
			<h3><?php echo esc_html__( 'CRM, Contatos & Leads', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-actions-row">
				<input type="text" id="bxw-lead-search" class="bxw-input" style="max-width:300px;" placeholder="<?php echo esc_attr__( 'Buscar por nome, telefone ou e-mail...', 'ballx-watbot-connect' ); ?>" aria-label="<?php echo esc_attr__( 'Buscar leads', 'ballx-watbot-connect' ); ?>" />
				<button type="button" id="bxw-lead-search-btn" class="bxw-btn bxw-btn-secondary"><?php echo esc_html__( 'Buscar', 'ballx-watbot-connect' ); ?></button>
				<button type="button" id="bxw-export-btn" class="bxw-btn bxw-btn-secondary"><?php echo esc_html__( 'Exportar Dados (JSON)', 'ballx-watbot-connect' ); ?></button>
			</div>
			<div id="bxw-leads-container" class="bxw-table-wrap"><p class="bxw-muted"><?php echo esc_html__( 'Carregando leads...', 'ballx-watbot-connect' ); ?></p></div>
			<p class="bxw-feedback" id="bxw-crm-feedback" aria-live="polite"></p>

		<?php elseif ( 'campanhas' === $tab ) : ?>
			<h3><?php echo esc_html__( 'Campanhas de Disparo & Templates Meta', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Nova Campanha (Disparo por Template)', 'ballx-watbot-connect' ); ?></h4>
				<div class="bxw-form-grid">
					<div class="bxw-field"><label for="bxw-bc-name">Nome da Campanha</label><input id="bxw-bc-name" type="text" class="bxw-input" placeholder="Ex.: Promoção da Semana" /></div>
					<div class="bxw-field"><label for="bxw-bc-template">Template Meta Aprovado</label><select id="bxw-bc-template" class="bxw-select"><option value="">Carregando templates...</option></select></div>
				</div>
				<div class="bxw-field"><label for="bxw-bc-phones">Telefones (1 por linha, com DDI+DDD)</label><textarea id="bxw-bc-phones" rows="3" class="bxw-textarea" placeholder="5511999998888&#10;5511988887777"></textarea></div>
				<div class="bxw-actions-row"><button type="button" id="bxw-bc-send-btn" class="bxw-btn bxw-btn-whatsapp"><?php echo esc_html__( 'Disparar Campanha', 'ballx-watbot-connect' ); ?></button></div>
			</div>
			<div id="bxw-bc-list" class="bxw-table-wrap"><p class="bxw-muted"><?php echo esc_html__( 'Carregando campanhas...', 'ballx-watbot-connect' ); ?></p></div>
			<p class="bxw-feedback" id="bxw-bc-feedback" aria-live="polite"></p>

		<?php elseif ( 'automacoes' === $tab ) : ?>
			<h3><?php echo esc_html__( 'Automações de WhatsApp (24/7)', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Criar Automação Rápida', 'ballx-watbot-connect' ); ?></h4>
				<div class="bxw-form-grid">
					<div class="bxw-field"><label for="bxw-auto-name">Nome</label><input id="bxw-auto-name" type="text" class="bxw-input" placeholder="Ex.: Boas-vindas" /></div>
					<div class="bxw-field">
						<label for="bxw-auto-trigger">Gatilho</label>
						<select id="bxw-auto-trigger" class="bxw-select">
							<option value="first_message">Primeira mensagem</option>
							<option value="keyword">Palavra-chave</option>
							<option value="any_message">Qualquer mensagem</option>
						</select>
					</div>
					<div class="bxw-field"><label for="bxw-auto-keyword">Palavra-chave (opcional)</label><input id="bxw-auto-keyword" type="text" class="bxw-input" placeholder="Ex.: catálogo, preço" /></div>
				</div>
				<div class="bxw-field"><label for="bxw-auto-reply">Mensagem de Resposta</label><textarea id="bxw-auto-reply" rows="3" class="bxw-textarea" placeholder="Olá! Obrigado por entrar em contato..."></textarea></div>
				<div class="bxw-actions-row"><button type="button" id="bxw-auto-create-btn" class="bxw-btn"><?php echo esc_html__( 'Criar Automação', 'ballx-watbot-connect' ); ?></button></div>
			</div>
			<div id="bxw-auto-list" class="bxw-table-wrap"><p class="bxw-muted"><?php echo esc_html__( 'Carregando automações...', 'ballx-watbot-connect' ); ?></p></div>
			<p class="bxw-feedback" id="bxw-auto-feedback" aria-live="polite"></p>

		<?php elseif ( 'ia' === $tab ) : ?>
			<h3><?php echo esc_html__( 'IA (Gemini), Base de Conhecimento & Upload PDF/Word', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Configuração do Agente IA', 'ballx-watbot-connect' ); ?></h4>
				<div class="bxw-field"><label for="bxw-ai-prompt">Instruções do Assistente (Prompt)</label><textarea id="bxw-ai-prompt" rows="3" class="bxw-textarea" placeholder="Descreva o tom de voz e regras da sua loja..."></textarea></div>
				<div class="bxw-actions-row">
					<label><input type="checkbox" id="bxw-ai-autoreply" /> <?php echo esc_html__( 'Auto-resposta de IA ativada', 'ballx-watbot-connect' ); ?></label>
					<button type="button" id="bxw-ai-save-btn" class="bxw-btn"><?php echo esc_html__( 'Salvar Config. IA', 'ballx-watbot-connect' ); ?></button>
				</div>
			</div>

			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Upload de Documentos para IA (PDF / Word .docx / TXT)', 'ballx-watbot-connect' ); ?></h4>
				<div class="bxw-form-grid">
					<div class="bxw-field"><label for="bxw-kb-doc-title">Título (opcional)</label><input id="bxw-kb-doc-title" type="text" class="bxw-input" placeholder="Ex.: Catálogo 2026" /></div>
					<div class="bxw-field"><label for="bxw-kb-doc-file">Arquivo (.pdf, .docx, .txt, .md — máx 10 MB)</label><input id="bxw-kb-doc-file" type="file" class="bxw-input" accept=".pdf,.docx,.txt,.md" /></div>
				</div>
				<button type="button" id="bxw-kb-upload-btn" class="bxw-btn"><?php echo esc_html__( 'Enviar Documento para Gemini', 'ballx-watbot-connect' ); ?></button>
			</div>

			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Adicionar FAQ Manual', 'ballx-watbot-connect' ); ?></h4>
				<div class="bxw-field"><label for="bxw-portal-kb-title">Pergunta</label><input id="bxw-portal-kb-title" type="text" class="bxw-input" placeholder="Ex.: Qual o prazo de entrega?" /></div>
				<div class="bxw-field" style="margin-top:8px;"><label for="bxw-portal-kb-content">Resposta</label><textarea id="bxw-portal-kb-content" rows="2" class="bxw-textarea" placeholder="Entregamos em até 3 dias úteis..."></textarea></div>
				<div class="bxw-actions-row"><button type="button" id="bxw-portal-kb-save" class="bxw-btn bxw-btn-secondary"><?php echo esc_html__( 'Salvar FAQ', 'ballx-watbot-connect' ); ?></button></div>
				<div id="bxw-portal-kb-list" style="margin-top:12px;"><p class="bxw-muted"><?php echo esc_html__( 'Carregando documentos...', 'ballx-watbot-connect' ); ?></p></div>
			</div>

			<div class="bxw-subcard">
				<h4><?php echo esc_html__( 'Comprar Pacotes Extras de IA (Mercado Pago)', 'ballx-watbot-connect' ); ?></h4>
				<div class="bxw-actions-row">
					<?php foreach ( BXW_Subscription::get_pack_catalog() as $credits => $pack ) : ?>
						<button type="button" class="bxw-btn bxw-btn-secondary bxw-mp-checkout" data-item-type="ai_pack" data-credits="<?php echo esc_attr( (string) $credits ); ?>">
							<?php echo esc_html( $pack['label'] . ' — ' . BXW_Utils::format_brl( $pack['price_brl'] ) ); ?>
						</button>
					<?php endforeach; ?>
				</div>
			</div>
			<p class="bxw-feedback" id="bxw-ia-feedback" aria-live="polite"></p>
		<?php endif;
	}
	/* ===== FIM BLOCO 4 — RENDERIZAÇÃO DARK & GOLD (END BLOCK 4) ===== */
}
