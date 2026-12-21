<?php
/**
 * Unified Multi-Role Portal ("Mouth") for BALLX WatBot Connect v2.0.0.
 *
 * Serves ALL BALLX user types from one shared rendering & SSO engine:
 *   - Enabled Dokan sellers (Painel do Vendedor -> /dashboard/whatsapp-pro/)
 *   - Non-Dokan partners, affiliates, physical stores & customers (Minha Conta -> /minha-conta/whatsapp-pro/)
 *   - Dual-role accounts (seller + affiliate/partner) -> both destinations work cleanly!
 *
 * Architecture ("Mouth & Ear"):
 *   This class owns capabilities, endpoints, SSO, API calls, and UI rendering (the MOUTH).
 *   BALLX Menu da Conta owns role detection, visibility, and menu placement (the EAR)
 *   via clean WordPress filters & actions documented in Hooks_and_Upgrade_Guide.md.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Portal {

	/* =====================================================================
	 * INÍCIO BLOCO 1 — CONSTANTES E HOOKS (START BLOCK 1 — CONSTANTS/HOOKS)
	 * ===================================================================== */
	const DEFAULT_ENDPOINT = 'whatsapp-pro';
	const OPT_REWRITE      = 'bxw_portal_rewrite_ver';
	const NONCE_ACTION     = 'bxw_connect_watbot';

	public static function get_endpoint() {
		$ep = (string) apply_filters( 'ballx_watbot_portal_endpoint', self::DEFAULT_ENDPOINT );
		$ep = sanitize_title( $ep );
		return '' !== $ep ? $ep : self::DEFAULT_ENDPOINT;
	}

	public static function init() {
		// Shortcodes work anywhere (Minhas lojas parceiras, Portal do Afiliado, Elementor, etc.).
		add_shortcode( 'ballx_watbot_connect', [ __CLASS__, 'render_connect_shortcode' ] );
		add_shortcode( 'ballx_watbot_panel', [ __CLASS__, 'render_panel_shortcode' ] );

		add_action( 'wp_ajax_bxw_connect_watbot', [ __CLASS__, 'handle_ajax_connect' ] );
		add_action( 'wp_enqueue_scripts', [ __CLASS__, 'maybe_enqueue_assets' ], 25 );

		// WooCommerce Minha Conta endpoint (always registered so links always resolve).
		add_action( 'init', [ __CLASS__, 'register_account_endpoint' ], 20 );
		add_filter( 'woocommerce_get_query_vars', [ __CLASS__, 'add_wc_query_var' ] );
		add_filter( 'woocommerce_account_menu_items', [ __CLASS__, 'maybe_add_account_menu_item' ], 40 );
		add_action( 'woocommerce_account_' . self::get_endpoint() . '_endpoint', [ __CLASS__, 'render_account_endpoint' ] );

		add_action( 'init', [ __CLASS__, 'maybe_flush_rewrite' ], 99 );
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

	/**
	 * Gatekeeper filter for BALLX Menu da Conta.
	 */
	public static function user_can_access( $user_id = 0, $context = 'my_account' ) {
		$user_id = $user_id ? (int) $user_id : get_current_user_id();
		$default = 0 < $user_id;
		return (bool) apply_filters( 'ballx_watbot_user_can_access_portal', $default, $user_id, (string) $context );
	}

	/**
	 * Detects whether a user is an enabled Dokan seller safely.
	 */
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

	/**
	 * Resolves portal URL for dokan, my_account, or auto context.
	 */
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

	/**
	 * Returns structured list of destinations available for a user.
	 * Dual-role users naturally receive BOTH 'dokan' and 'my_account'.
	 * BALLX Menu da Conta can filter/reorder this array freely.
	 */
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

	/**
	 * Adds the Minha Conta menu entry unless disabled via Settings or BALLX Menu da Conta.
	 */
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

		$slug  = is_array( $item ) && ! empty( $item['slug'] ) ? sanitize_key( $item['slug'] ) : self::get_endpoint();
		$label = is_array( $item ) && isset( $item['label'] ) ? (string) $item['label'] : (string) $item;

		if ( '' === $label ) {
			return $items;
		}

		// Insert cleanly right above customer-logout when present.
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
			$post    = get_post();
			$content = $post ? (string) $post->post_content : '';
			$has_shortcode = has_shortcode( $content, 'ballx_watbot_connect' ) || has_shortcode( $content, 'ballx_watbot_panel' );
		}

		if ( ! $is_endpoint && ! $has_shortcode ) {
			return;
		}

		self::enqueue_portal_assets();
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
	/* ===== FIM BLOCO 1 — CONSTANTES E HOOKS (END BLOCK 1) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 2 — CONEXÃO SSO E DADOS (START BLOCK 2 — SSO & DATA)
	 * ===================================================================== */
	public static function get_allowed_redirect_paths() {
		return [
			'/dashboard',
			'/inbox',
			'/contacts',
			'/pipeline',
			'/campaigns',
			'/automations',
			'/templates',
			'/settings',
			'/settings/ai',
			'/analytics',
		];
	}

	public static function handle_ajax_connect() {
		BXW_Utils::clean_output_buffers();

		if ( ! is_user_logged_in() ) {
			wp_send_json_error( [ 'message' => __( 'Faça login na sua conta BALLX para conectar o WatBot.', 'ballx-watbot-connect' ) ], 401 );
		}

		if ( false === check_ajax_referer( self::NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sessão expirada. Atualize a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		$user = wp_get_current_user();
		if ( ! $user || 0 >= $user->ID ) {
			wp_send_json_error( [ 'message' => __( 'Usuário inválido.', 'ballx-watbot-connect' ) ], 401 );
		}

		$raw_context = isset( $_POST['context'] ) ? sanitize_key( wp_unslash( $_POST['context'] ) ) : 'auto';
		$context     = in_array( $raw_context, [ 'dokan', 'my_account', 'shortcode', 'auto' ], true ) ? $raw_context : 'auto';

		if ( ! self::user_can_access( $user->ID, $context ) ) {
			wp_send_json_error( [ 'message' => __( 'Você não tem permissão para acessar este recurso.', 'ballx-watbot-connect' ) ], 403 );
		}

		$raw_flow      = isset( $_POST['flow'] ) ? sanitize_key( wp_unslash( $_POST['flow'] ) ) : 'dashboard';
		$flow          = in_array( $raw_flow, [ 'dashboard', 'whatsapp_onboarding', 'settings' ], true ) ? $raw_flow : 'dashboard';
		$raw_redirect  = isset( $_POST['redirect_path'] ) ? sanitize_text_field( wp_unslash( $_POST['redirect_path'] ) ) : '/dashboard';
		$redirect_path = in_array( $raw_redirect, self::get_allowed_redirect_paths(), true ) ? $raw_redirect : '/dashboard';

		$default_return = self::get_url( $context, $user->ID );
		$return_url     = (string) apply_filters( 'ballx_watbot_connect_return_url', $default_return, $user->ID, $context );

		$res = self::connect_user( $user, $flow, $return_url, $redirect_path, $context );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( [ 'message' => $res->get_error_message() ], 502 );
		}

		wp_send_json_success( $res );
	}

	public static function connect_user( WP_User $user, $flow = 'dashboard', $return_url = '', $redirect_path = '/dashboard', $context = 'auto' ) {
		if ( ! BXW_API_Client::is_configured() ) {
			return new WP_Error( 'bxw_unconfigured', __( 'A integração WatBot ainda não está configurada pelo administrador.', 'ballx-watbot-connect' ) );
		}

		$external_id   = 'wp-' . (int) $user->ID;
		$business_name = $user->display_name ? $user->display_name : $user->user_login;
		$is_seller     = self::is_dokan_seller( $user->ID );

		if ( $is_seller && function_exists( 'dokan_get_store_info' ) ) {
			try {
				$store_info = dokan_get_store_info( $user->ID );
				if ( is_array( $store_info ) && ! empty( $store_info['store_name'] ) ) {
					$business_name = (string) $store_info['store_name'];
				}
			} catch ( \Throwable $e ) {
				BXW_Logger::write( 'dokan_store_info_error', $e->getMessage(), [ 'user_id' => $user->ID ], 'debug' );
			}
		}

		$phone    = BXW_Utils::get_user_verified_phone( $user->ID );
		$ai_limit = (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );

		$payload = [
			'external_merchant_id'   => $external_id,
			'email'                  => (string) $user->user_email,
			'business_name'          => sanitize_text_field( $business_name ),
			'full_name'              => sanitize_text_field( $user->display_name ? $user->display_name : $business_name ),
			'ballx_username'         => sanitize_user( $user->user_login, true ),
			'phone'                  => $phone,
			'plan'                   => 'founders',
			'ai_monthly_reply_limit' => 0 < $ai_limit ? $ai_limit : 1000,
			'locale'                 => 'pt',
			'flow'                   => $flow,
			'redirect_path'          => $redirect_path,
			'return_url'             => $return_url,
			'coexistence_default'    => true,
			'partner_config'         => [
				'portal_context'  => sanitize_key( (string) $context ),
				'is_dokan_seller' => $is_seller,
				'plugin_version'  => BXW_VERSION,
			],
		];

		$idem     = 'connect-' . $external_id . '-' . $flow . '-' . sanitize_key( $redirect_path ) . '-' . gmdate( 'YmdHi' );
		$response = BXW_API_Client::connect_merchant( $payload, $idem );

		if ( is_wp_error( $response ) ) {
			return $response;
		}

		$merchant   = is_array( $response['merchant'] ?? null ) ? $response['merchant'] : [];
		$account_id = sanitize_text_field( (string) ( $merchant['account_id'] ?? '' ) );

		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		$now   = current_time( 'mysql' );

		$existing_id = '' !== $table
			? $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM %i WHERE external_merchant_id = %s LIMIT 1', $table, $external_id ) )
			: null;

		$row = [
			'wp_user_id'           => (int) $user->ID,
			'external_merchant_id' => $external_id,
			'watbot_account_id'    => '' !== $account_id ? $account_id : null,
			'business_name'        => sanitize_text_field( $business_name ),
			'email'                => sanitize_email( $user->user_email ),
			'plan'                 => sanitize_text_field( (string) ( $merchant['plan'] ?? 'founders' ) ),
			'status'               => sanitize_text_field( (string) ( $merchant['status'] ?? 'active' ) ),
			'ai_monthly_limit'     => isset( $merchant['ai_monthly_reply_limit'] ) ? (int) $merchant['ai_monthly_reply_limit'] : null,
			'ai_replies_used'      => isset( $merchant['ai_monthly_replies_used'] ) ? (int) $merchant['ai_monthly_replies_used'] : 0,
			'last_sso_at'          => $now,
			'updated_at'           => $now,
		];

		if ( '' !== $table ) {
			if ( $existing_id ) {
				$wpdb->update( $table, $row, [ 'id' => (int) $existing_id ] );
			} else {
				$row['created_at'] = $now;
				$wpdb->insert( $table, $row );
			}
			wp_cache_delete( 'bxw_merchant_user_' . (int) $user->ID, 'bxw' );
			wp_cache_delete( 'bxw_admin_overview', 'bxw' );
		}

		do_action( 'ballx_watbot_merchant_activated', (int) $user->ID, $external_id, $account_id, $context );

		return [
			'sso_url'        => esc_url_raw( (string) ( $response['sso_url'] ?? '' ) ),
			'onboarding_url' => ! empty( $response['onboarding_url'] ) ? esc_url_raw( (string) $response['onboarding_url'] ) : null,
			'flow'           => $flow,
			'redirect_path'  => $redirect_path,
			'created'        => ! empty( $response['created'] ),
		];
	}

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

		$row = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM %i WHERE wp_user_id = %d LIMIT 1', $table, $user_id ),
			ARRAY_A
		);
		wp_cache_set( $cache_key, $row, 'bxw', 60 );
		return $row;
	}

	/**
	 * Lightweight status summary helper for BALLX Menu da Conta badges.
	 */
	public static function get_merchant_status( $user_id ) {
		$record = self::get_merchant_record( $user_id );
		return [
			'provisioned'        => ! empty( $record ),
			'whatsapp_connected' => ! empty( $record['whatsapp_connected'] ),
			'display_phone'      => ! empty( $record['display_phone'] ) ? (string) $record['display_phone'] : '',
			'plan'               => ! empty( $record['plan'] ) ? (string) $record['plan'] : '',
			'ai_replies_used'    => isset( $record['ai_replies_used'] ) ? (int) $record['ai_replies_used'] : 0,
			'ai_monthly_limit'   => isset( $record['ai_monthly_limit'] ) ? (int) $record['ai_monthly_limit'] : null,
		];
	}
	/* ===== FIM BLOCO 2 — CONEXÃO SSO E DADOS (END BLOCK 2) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 3 — RENDERIZAÇÃO UNIFICADA (START BLOCK 3 — UI)
	 * ===================================================================== */
	public static function render_connect_shortcode( $atts = [] ) {
		if ( ! is_user_logged_in() ) {
			return '<div class="bxw-card"><p>' . esc_html__( 'Faça login na sua conta BALLX para conectar o WatBot.', 'ballx-watbot-connect' ) . '</p></div>';
		}

		$atts    = shortcode_atts( [ 'context' => 'shortcode' ], $atts, 'ballx_watbot_connect' );
		$context = sanitize_key( (string) $atts['context'] );
		self::enqueue_portal_assets();

		ob_start();
		echo '<div class="bxw-panel">';
		self::render_connect_actions( get_current_user_id(), $context );
		echo '</div>';
		return (string) ob_get_clean();
	}

	public static function render_panel_shortcode( $atts = [] ) {
		if ( ! is_user_logged_in() ) {
			return '<div class="bxw-card"><p>' . esc_html__( 'Faça login na sua conta BALLX para acessar o WhatsApp Pro.', 'ballx-watbot-connect' ) . '</p></div>';
		}

		$atts    = shortcode_atts( [ 'context' => 'my_account' ], $atts, 'ballx_watbot_panel' );
		$context = sanitize_key( (string) $atts['context'] );

		ob_start();
		self::render( get_current_user_id(), $context );
		return (string) ob_get_clean();
	}

	public static function render_account_endpoint() {
		if ( ! is_user_logged_in() ) {
			echo '<div class="bxw-card"><p>' . esc_html__( 'Faça login para acessar o WhatsApp Pro & IA.', 'ballx-watbot-connect' ) . '</p></div>';
			return;
		}
		self::render( get_current_user_id(), 'my_account' );
	}

	/**
	 * Public reusable renderer callable from Dokan, Minha Conta, shortcodes,
	 * or directly by BALLX Menu da Conta templates.
	 */
	public static function render( $user_id = 0, $context = 'my_account', $args = [] ) {
		$user_id = $user_id ? (int) $user_id : get_current_user_id();
		$context = '' !== $context ? sanitize_key( (string) $context ) : 'my_account';

		if ( ! self::user_can_access( $user_id, $context ) ) {
			echo '<div class="bxw-card"><p>' . esc_html__( 'Acesso indisponível para o seu perfil atual.', 'ballx-watbot-connect' ) . '</p></div>';
			return;
		}

		self::enqueue_portal_assets();

		$merchant     = self::get_merchant_record( $user_id );
		$default_tabs = [
			'plano'      => __( 'Visão Geral & Plano', 'ballx-watbot-connect' ),
			'whatsapp'   => __( 'Conectar WhatsApp', 'ballx-watbot-connect' ),
			'crm'        => __( 'Inbox, CRM & Funil', 'ballx-watbot-connect' ),
			'automacoes' => __( 'Campanhas, IA & Fluxos', 'ballx-watbot-connect' ),
			'ia'         => __( 'Uso de IA', 'ballx-watbot-connect' ),
			'abrir'      => __( 'Abrir WatBot', 'ballx-watbot-connect' ),
			'desconto'   => __( 'Desconto BALLX', 'ballx-watbot-connect' ),
		];
		$tabs         = (array) apply_filters( 'ballx_watbot_portal_tabs', $default_tabs, $user_id, $context );
		if ( empty( $tabs ) ) {
			$tabs = $default_tabs;
		}

		$raw_tab    = isset( $_GET['bxw_tab'] ) ? sanitize_key( wp_unslash( $_GET['bxw_tab'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only tab selector.
		$first_key  = (string) array_key_first( $tabs );
		$active_tab = BXW_Utils::allowed_tab( $raw_tab, $tabs, $first_key );

		$base_url      = isset( $args['base_url'] ) && '' !== $args['base_url'] ? (string) $args['base_url'] : self::get_url( $context, $user_id );
		$founder_price = BXW_Utils::format_brl( BXW_Settings::get( 'plan_founder_price_brl', '149' ) );
		$full_price    = BXW_Utils::format_brl( BXW_Settings::get( 'plan_full_price_brl', '499' ) );
		$min_price     = BXW_Utils::format_brl( BXW_Settings::get( 'plan_min_price_brl', '299' ) );
		$included_ai   = (int) BXW_Settings::get( 'plan_included_ai_replies', 1000 );
		?>
		<div class="bxw-panel" data-bxw-context="<?php echo esc_attr( $context ); ?>">
			<div class="bxw-hero">
				<div>
					<span class="bxw-pill notranslate" translate="no">WatBot × BALLX</span>
					<h2><?php echo esc_html__( 'WhatsApp Pro — CRM, Automação e IA', 'ballx-watbot-connect' ); ?></h2>
					<p><?php echo esc_html__( 'Use sua conta BALLX existente para ativar todos os recursos do WatBot e conectar seu WhatsApp Business em um clique.', 'ballx-watbot-connect' ); ?></p>
				</div>
				<div class="bxw-hero-status">
					<?php if ( $merchant && ! empty( $merchant['whatsapp_connected'] ) ) : ?>
						<span class="bxw-badge bxw-badge-ok"><?php echo esc_html__( 'WhatsApp conectado', 'ballx-watbot-connect' ); ?></span>
					<?php elseif ( $merchant ) : ?>
						<span class="bxw-badge bxw-badge-warn"><?php echo esc_html__( 'Conta criada • Conectar WhatsApp', 'ballx-watbot-connect' ); ?></span>
					<?php else : ?>
						<span class="bxw-badge"><?php echo esc_html__( 'Pronto para ativar', 'ballx-watbot-connect' ); ?></span>
					<?php endif; ?>
				</div>
			</div>

			<nav class="bxw-tabs" aria-label="<?php echo esc_attr__( 'Abas WhatsApp Pro', 'ballx-watbot-connect' ); ?>">
				<?php foreach ( $tabs as $slug => $label ) : ?>
					<a href="<?php echo esc_url( add_query_arg( 'bxw_tab', $slug, $base_url ) ); ?>" class="bxw-tab <?php echo $active_tab === $slug ? 'is-active' : ''; ?>">
						<?php echo esc_html( $label ); ?>
					</a>
				<?php endforeach; ?>
			</nav>

			<div class="bxw-card">
				<?php self::render_tab_body( $active_tab, $user_id, $context, $merchant, $founder_price, $full_price, $min_price, $included_ai ); ?>
			</div>
		</div>
		<?php
	}

	private static function render_tab_body( $active_tab, $user_id, $context, $merchant, $founder_price, $full_price, $min_price, $included_ai ) {
		if ( 'plano' === $active_tab ) :
			?>
			<h3><?php echo esc_html__( 'Plano Fundador — Produto Completo', 'ballx-watbot-connect' ); ?></h3>
			<p class="bxw-price-line">
				<strong><?php echo esc_html( $founder_price ); ?>/mês</strong>
				<span class="bxw-muted">
					<?php
					echo esc_html(
						sprintf(
							/* translators: 1: full price, 2: minimum discounted price */
							__( 'Preço cheio futuro: %1$s (mínimo %2$s com desconto BALLX)', 'ballx-watbot-connect' ),
							$full_price,
							$min_price
						)
					);
					?>
				</span>
			</p>
			<p>
				<?php
				echo wp_kses_post(
					sprintf(
						/* translators: %s: included AI replies */
						__( 'Inclui Inbox Compartilhado, CRM & Contatos, Funil Kanban, Disparos, Automações, Templates Meta, Relatórios e <strong>%s respostas de IA/mês</strong>.', 'ballx-watbot-connect' ),
						esc_html( number_format_i18n( $included_ai ) )
					)
				);
				?>
			</p>
			<?php self::render_connect_actions( $user_id, $context ); ?>

		<?php elseif ( 'whatsapp' === $active_tab ) : ?>
			<h3><?php echo esc_html__( 'Conectar WhatsApp Business Oficial', 'ballx-watbot-connect' ); ?></h3>
			<?php if ( $merchant && ! empty( $merchant['whatsapp_connected'] ) ) : ?>
				<p><?php echo esc_html__( 'Número conectado:', 'ballx-watbot-connect' ); ?> <strong><?php echo esc_html( $merchant['display_phone'] ? $merchant['display_phone'] : __( 'Ativo na Meta', 'ballx-watbot-connect' ) ); ?></strong></p>
			<?php else : ?>
				<p><?php echo esc_html__( 'Ao clicar abaixo, acessamos sua conta WatBot com suas credenciais BALLX e abrimos direto o fluxo oficial Meta Embedded Signup (com suporte a Coexistence quando elegível).', 'ballx-watbot-connect' ); ?></p>
			<?php endif; ?>
			<button type="button" class="bxw-btn bxw-btn-whatsapp bxw-connect-trigger" data-flow="whatsapp_onboarding" data-context="<?php echo esc_attr( $context ); ?>">
				<?php echo esc_html__( 'Conectar WhatsApp no WatBot', 'ballx-watbot-connect' ); ?>
			</button>
			<p class="bxw-connect-feedback" aria-live="polite"></p>

		<?php elseif ( 'crm' === $active_tab ) : ?>
			<h3><?php echo esc_html__( 'Inbox Compartilhado, Contatos & Funil de Vendas', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-feature-grid">
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Inbox da Equipe', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Todas as conversas do WhatsApp centralizadas com atribuição.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/inbox" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir Inbox', 'ballx-watbot-connect' ); ?></button>
				</div>
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Contatos & Tags', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Base unificada de clientes, campos personalizados e histórico.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/contacts" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir Contatos', 'ballx-watbot-connect' ); ?></button>
				</div>
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Funil Kanban', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Acompanhe leads, oportunidades e fechamentos em tempo real.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/pipeline" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir Funil', 'ballx-watbot-connect' ); ?></button>
				</div>
			</div>
			<?php
			if ( $merchant && ! empty( $merchant['watbot_account_id'] ) ) {
				$leads_resp = BXW_API_Client::get_leads( $merchant['external_merchant_id'] );
				$leads      = is_array( $leads_resp ) && isset( $leads_resp['leads'] ) && is_array( $leads_resp['leads'] )
					? $leads_resp['leads']
					: [];
				if ( ! empty( $leads ) ) {
					echo '<h4>' . esc_html__( 'Leads recentes', 'ballx-watbot-connect' ) . '</h4>';
					echo '<div class="bxw-table-wrap"><table class="bxw-table"><thead><tr><th>' . esc_html__( 'Nome', 'ballx-watbot-connect' ) . '</th><th>' . esc_html__( 'Telefone', 'ballx-watbot-connect' ) . '</th><th>' . esc_html__( 'Status', 'ballx-watbot-connect' ) . '</th></tr></thead><tbody>';
					foreach ( array_slice( $leads, 0, 15 ) as $lead ) {
						echo '<tr><td>' . esc_html( (string) ( $lead['name'] ?? 'Lead' ) ) . '</td><td>' . esc_html( (string) ( $lead['phone'] ?? '' ) ) . '</td><td>' . esc_html( (string) ( $lead['stage'] ?? 'novo' ) ) . '</td></tr>';
					}
					echo '</tbody></table></div>';
				} else {
					echo '<p class="bxw-muted">' . esc_html__( 'Seus leads aparecerão aqui assim que o WhatsApp receber mensagens.', 'ballx-watbot-connect' ) . '</p>';
				}
			}
			?>
			<p class="bxw-connect-feedback" aria-live="polite"></p>

		<?php elseif ( 'automacoes' === $active_tab ) : ?>
			<h3><?php echo esc_html__( 'Campanhas, Automações, Templates & Inteligência Artificial', 'ballx-watbot-connect' ); ?></h3>
			<div class="bxw-feature-grid">
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Campanhas & Disparos', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Envios em massa oficiais com segmentação e métricas.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/campaigns" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir Campanhas', 'ballx-watbot-connect' ); ?></button>
				</div>
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Workflows & Fluxos', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Automatize boas-vindas, follow-ups e roteamento 24/7.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/automations" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir Automações', 'ballx-watbot-connect' ); ?></button>
				</div>
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Templates Meta', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Gerencie modelos aprovados pela Meta para Utility e Marketing.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/templates" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir Templates', 'ballx-watbot-connect' ); ?></button>
				</div>
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Configuração de IA & FAQ', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Treine seu agente com Gemini RAG e respostas da sua loja.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/settings/ai" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Configurar IA', 'ballx-watbot-connect' ); ?></button>
				</div>
				<div class="bxw-feature-tile">
					<strong><?php echo esc_html__( 'Analytics & Relatórios', 'ballx-watbot-connect' ); ?></strong>
					<p class="bxw-muted"><?php echo esc_html__( 'Acompanhe atendimento, conversão e desempenho da equipe.', 'ballx-watbot-connect' ); ?></p>
					<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/analytics" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Ver Analytics', 'ballx-watbot-connect' ); ?></button>
				</div>
			</div>
			<p class="bxw-connect-feedback" aria-live="polite"></p>

		<?php elseif ( 'ia' === $active_tab ) : ?>
			<?php
			$used  = $merchant ? (int) $merchant['ai_replies_used'] : 0;
			$limit = ( $merchant && null !== $merchant['ai_monthly_limit'] ) ? (int) $merchant['ai_monthly_limit'] : $included_ai;

			if ( $merchant && ! empty( $merchant['external_merchant_id'] ) ) {
				$usage_resp = BXW_API_Client::get_usage( $merchant['external_merchant_id'] );
				if ( ! is_wp_error( $usage_resp ) && isset( $usage_resp['ai_monthly_replies_used'] ) ) {
					$used = (int) $usage_resp['ai_monthly_replies_used'];
					if ( isset( $usage_resp['ai_monthly_reply_limit'] ) ) {
						$limit = (int) $usage_resp['ai_monthly_reply_limit'];
					}
				}
			}
			$pct = 0 < $limit ? min( 100, (int) round( ( $used / $limit ) * 100 ) ) : 0;
			?>
			<h3><?php echo esc_html__( 'Uso de IA neste Mês', 'ballx-watbot-connect' ); ?></h3>
			<p>
				<strong><?php echo esc_html( number_format_i18n( $used ) ); ?></strong>
				<?php echo esc_html__( 'de', 'ballx-watbot-connect' ); ?>
				<strong><?php echo esc_html( number_format_i18n( $limit ) ); ?></strong>
				<?php echo esc_html( sprintf( __( 'respostas usadas (%s%%).', 'ballx-watbot-connect' ), (string) $pct ) ); ?>
			</p>
			<div class="bxw-progress"><span style="width:<?php echo esc_attr( (string) $pct ); ?>%"></span></div>
			<p class="bxw-muted">
				<?php
				echo esc_html(
					sprintf(
						'Pacotes extras: +1.000 (%s) · +2.000 (%s) · +3.000 (%s) · +10.000 (%s).',
						BXW_Utils::format_brl( BXW_Settings::get( 'pack_1000_price_brl', '39' ) ),
						BXW_Utils::format_brl( BXW_Settings::get( 'pack_2000_price_brl', '69' ) ),
						BXW_Utils::format_brl( BXW_Settings::get( 'pack_3000_price_brl', '99' ) ),
						BXW_Utils::format_brl( BXW_Settings::get( 'pack_10000_price_brl', '249' ) )
					)
				);
				?>
			</p>

		<?php elseif ( 'abrir' === $active_tab ) : ?>
			<h3><?php echo esc_html__( 'Abrir WatBot Completo', 'ballx-watbot-connect' ); ?></h3>
			<p><?php echo esc_html__( 'Entre direto no seu painel WatBot sem digitar senha novamente (login seguro por token único de 5 minutos).', 'ballx-watbot-connect' ); ?></p>
			<div class="bxw-actions-row">
				<button type="button" class="bxw-btn bxw-connect-trigger" data-flow="dashboard" data-redirect="/dashboard" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Abrir WatBot com Login Automático', 'ballx-watbot-connect' ); ?></button>
				<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="settings" data-redirect="/settings" data-context="<?php echo esc_attr( $context ); ?>"><?php echo esc_html__( 'Configurações do Workspace', 'ballx-watbot-connect' ); ?></button>
			</div>
			<p class="bxw-connect-feedback" aria-live="polite"></p>

		<?php elseif ( 'desconto' === $active_tab ) : ?>
			<h3><?php echo esc_html__( 'Desconto Ecossistema BALLX', 'ballx-watbot-connect' ); ?></h3>
			<p>
				<?php
				echo wp_kses_post(
					sprintf(
						/* translators: %s: max token discount percent */
						__( 'A verificação de saldo BALLX é realizada pelo Adapter 3.0.0 / BALLX Pay. Quando elegível, você desbloqueia até <strong>%s%%</strong> de desconto e o Pacote de Boas-Vindas de 2.000 respostas.', 'ballx-watbot-connect' ),
						esc_html( (string) BXW_Settings::get( 'max_token_discount_pct', '40' ) )
					)
				);
				?>
			</p>
			<p class="bxw-muted"><?php echo esc_html__( 'Esta consulta não acessa carteira nem RPC pelo WatBot.', 'ballx-watbot-connect' ); ?></p>
		<?php endif;
	}

	private static function render_connect_actions( $user_id, $context = 'shortcode' ) {
		$user = get_userdata( $user_id );
		?>
		<div class="bxw-connect-box">
			<?php if ( $user ) : ?>
				<p class="bxw-muted"><?php echo esc_html__( 'Credenciais BALLX vinculadas:', 'ballx-watbot-connect' ); ?> <strong><?php echo esc_html( $user->user_email ); ?></strong></p>
			<?php endif; ?>
			<div class="bxw-actions-row">
				<button type="button" class="bxw-btn bxw-btn-whatsapp bxw-connect-trigger" data-flow="whatsapp_onboarding" data-context="<?php echo esc_attr( $context ); ?>">
					<?php echo esc_html__( 'Conectar WatBot & WhatsApp', 'ballx-watbot-connect' ); ?>
				</button>
				<button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard" data-redirect="/dashboard" data-context="<?php echo esc_attr( $context ); ?>">
					<?php echo esc_html__( 'Abrir Painel WatBot', 'ballx-watbot-connect' ); ?>
				</button>
			</div>
			<p class="bxw-connect-feedback" aria-live="polite"></p>
		</div>
		<?php
	}
	/* ===== FIM BLOCO 3 — RENDERIZAÇÃO UNIFICADA (END BLOCK 3) ===== */
}
