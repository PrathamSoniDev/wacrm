<?php
/**
 * WordPress Admin panel for BALLX WatBot Connect v2.0.0.
 * Tabs:
 *   1. Visão Geral & Lojistas (KPIs + Provision Assistente BALLX + Merchants list)
 *   2. Assistente BALLX (Widget settings + Live FAQ/Knowledge Base CRUD synced to WatBot)
 *   3. Planos & Pacotes de IA (Config-driven pricing)
 *   4. Repasse Sell Tech (Restricted read-only 35%/65% ledger via bxw_view_payout cap)
 *   5. Configurações & Logs (API keys, Menu da Conta ownership toggles, /health Test Connection, Logs)
 * Security rule: All actions require nonces + capability checks (bxw_manage_watbot / manage_options);
 * secrets stay masked; SQL uses %i allowlisted table identifiers + object cache; every control has a label.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Admin {

	const MENU_SLUG      = 'bxw-watbot';
	const PAYOUT_SLUG    = 'bxw-repasse-sell-tech';
	const NONCE_SETTINGS = 'bxw_save_settings';
	const NONCE_AJAX     = 'bxw_admin_ajax';

	/* =====================================================================
	 * INÍCIO BLOCO 1 — MENUS, CAPABILITIES E ASSETS (START BLOCK 1)
	 * ===================================================================== */
	public static function can_manage() {
		return current_user_can( 'bxw_manage_watbot' ) || current_user_can( 'manage_options' );
	}

	public static function init() {
		add_action( 'admin_menu', [ __CLASS__, 'register_menus' ] );
		add_action( 'admin_enqueue_scripts', [ __CLASS__, 'enqueue_assets' ] );
		add_action( 'admin_post_bxw_save_settings', [ __CLASS__, 'handle_save_settings' ] );

		add_action( 'wp_ajax_bxw_admin_test_connection', [ __CLASS__, 'ajax_test_connection' ] );
		add_action( 'wp_ajax_bxw_admin_provision_assistant', [ __CLASS__, 'ajax_provision_assistant' ] );
		add_action( 'wp_ajax_bxw_admin_kb_list', [ __CLASS__, 'ajax_kb_list' ] );
		add_action( 'wp_ajax_bxw_admin_kb_save', [ __CLASS__, 'ajax_kb_save' ] );
		add_action( 'wp_ajax_bxw_admin_kb_delete', [ __CLASS__, 'ajax_kb_delete' ] );
		add_action( 'wp_ajax_bxw_admin_kb_upload', [ __CLASS__, 'ajax_kb_upload' ] );
		add_action( 'wp_ajax_bxw_admin_activate_staging_user', [ __CLASS__, 'ajax_activate_staging_user' ] );
		add_action( 'wp_ajax_bxw_admin_seed_templates', [ __CLASS__, 'ajax_seed_templates' ] );
	}

	public static function register_menus() {
		$manage_cap = current_user_can( 'bxw_manage_watbot' ) ? 'bxw_manage_watbot' : 'manage_options';

		if ( self::can_manage() ) {
			add_menu_page(
				'BALLX WatBot',
				'BALLX WatBot',
				$manage_cap,
				self::MENU_SLUG,
				[ __CLASS__, 'render_main_page' ],
				'dashicons-format-chat',
				56
			);
		}

		// Restricted transparency view: visible to Admins AND Sell Tech restricted user with bxw_view_payout.
		if ( ! self::can_manage() && current_user_can( 'bxw_view_payout' ) ) {
			add_menu_page(
				'Repasse Sell Tech',
				'Repasse Sell Tech',
				'bxw_view_payout',
				self::PAYOUT_SLUG,
				[ __CLASS__, 'render_payout_only_page' ],
				'dashicons-chart-bar',
				57
			);
		} elseif ( self::can_manage() ) {
			add_submenu_page(
				self::MENU_SLUG,
				'Repasse Sell Tech',
				'Repasse Sell Tech',
				current_user_can( 'bxw_view_payout' ) ? 'bxw_view_payout' : $manage_cap,
				self::PAYOUT_SLUG,
				[ __CLASS__, 'render_payout_only_page' ]
			);
		}
	}

	public static function enqueue_assets( $hook ) {
		if ( false === strpos( (string) $hook, self::MENU_SLUG ) && false === strpos( (string) $hook, self::PAYOUT_SLUG ) ) {
			return;
		}

		wp_enqueue_style( 'bxw-tokens' );
		wp_enqueue_style( 'bxw-admin' );
		wp_enqueue_script( 'bxw-admin', '', [], BXW_VERSION, true );
		wp_localize_script(
			'bxw-admin',
			'BXW_ADMIN_CFG',
			[
				'ajaxUrl' => esc_url_raw( admin_url( 'admin-ajax.php' ) ),
				'nonce'   => wp_create_nonce( self::NONCE_AJAX ),
			]
		);
	}
	/* ===== FIM BLOCO 1 — MENUS, CAPABILITIES E ASSETS (END BLOCK 1) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 2 — SALVAR CONFIGURAÇÕES E AJAX (START BLOCK 2)
	 * ===================================================================== */
	public static function handle_save_settings() {
		if ( ! self::can_manage() ) {
			wp_die( esc_html__( 'Unauthorized', 'ballx-watbot-connect' ), 403 );
		}
		check_admin_referer( self::NONCE_SETTINGS );

		$raw = [];
		if ( isset( $_POST['bxw'] ) && is_array( $_POST['bxw'] ) ) {
			$raw = map_deep( wp_unslash( $_POST['bxw'] ), 'sanitize_textarea_field' );
		}
		$tab = isset( $_POST['bxw_tab'] ) ? sanitize_key( wp_unslash( $_POST['bxw_tab'] ) ) : 'settings';

		$tab_toggles = [
			'assistant' => [
				'assistant_enabled',
				'assistant_show_branding',
				'assistant_bot_api_enabled',
				'bot_mod_order_status',
				'bot_mod_raffle_tickets',
				'bot_mod_raffle_result',
				'bot_mod_partners',
				'bot_mod_store_contact',
			],
			'settings'  => [
				'auto_register_dokan_menu',
				'auto_register_account_menu',
				'billing_reminders_enabled',
				'billing_whatsapp_enabled',
			],
			'plans'     => [
				'pilot_business_enabled',
				'card_auto_enabled', // BALLX 6.0.1
			],
		];
		if ( isset( $tab_toggles[ $tab ] ) ) {
			foreach ( $tab_toggles[ $tab ] as $tk ) {
				if ( ! isset( $raw[ $tk ] ) ) {
					$raw[ $tk ] = '0';
				}
			}
		}

		BXW_Settings::save( $raw );

		// Issue #8: Auto-create/sync WooCommerce plan & AI pack products immediately on Plans save.
		if ( 'plans' === $tab && class_exists( 'BXW_Subscription' ) ) {
			BXW_Subscription::sync_all_products();
		}

		$redirect_url = add_query_arg(
			[
				'page'    => self::MENU_SLUG,
				'tab'     => $tab,
				'updated' => '1',
			],
			admin_url( 'admin.php' )
		);
		wp_safe_redirect( $redirect_url );
		exit;
	}

	public static function ajax_test_connection() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Recarregue a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		if ( ! BXW_API_Client::is_configured() ) {
			wp_send_json_error( [ 'message' => __( 'Configure a URL da API e a Partner API Key primeiro.', 'ballx-watbot-connect' ) ], 400 );
		}

		$merchant_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		$health      = BXW_API_Client::health_check( $merchant_id );

		if ( is_wp_error( $health ) ) {
			$data   = $health->get_error_data();
			$status = is_array( $data ) ? (int) ( $data['status'] ?? 0 ) : 0;
			$is_htm = is_array( $data ) && ! empty( $data['is_html'] );

			// Backwards-compatibility fallback ONLY if health endpoint itself returned JSON 404 (older WatBot API).
			if ( 404 === $status && ! $is_htm ) {
				$kb = BXW_API_Client::list_knowledge( $merchant_id, true );
				if ( ! is_wp_error( $kb ) ) {
					$count = isset( $kb['documents'] ) && is_array( $kb['documents'] ) ? count( $kb['documents'] ) : 0;
					wp_send_json_success( [ 'message' => sprintf( __( 'Conexão OK! %d documento(s) de FAQ sincronizados.', 'ballx-watbot-connect' ), $count ) ] );
				}
			}

			wp_send_json_error(
				[
					'message' => __( 'Falha na conexão: ', 'ballx-watbot-connect' ) . $health->get_error_message(),
					'status'  => $status,
					'is_html' => $is_htm,
				],
				502
			);
		}

		$checks = [
			'api'       => ! empty( $health['ok'] ),
			'db_ready'  => ! empty( $health['db_ready'] ),
			'gemini'    => ! empty( $health['gemini_configured'] ),
			'assistant' => ! empty( $health['assistant_provisioned'] ),
			'version'   => isset( $health['version'] ) ? (string) $health['version'] : '',
		];

		$msg = $checks['assistant']
			? __( 'Conexão OK! API, chave Partner, banco, Gemini e Assistente BALLX estão ativos.', 'ballx-watbot-connect' )
			: __( 'API conectada com sucesso! Clique em "Provisionar / Sincronizar Assistente BALLX" na aba Visão Geral para criar o workspace interno.', 'ballx-watbot-connect' );

		wp_send_json_success(
			[
				'message' => $msg,
				'checks'  => $checks,
			]
		);
	}

	public static function ajax_provision_assistant() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Recarregue a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		$merchant_id     = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		$raw_admin_email = is_multisite() ? get_blog_option( get_current_blog_id(), 'admin_email' ) : get_option( 'admin_email' );
		$admin_email     = sanitize_email( (string) $raw_admin_email );
		$wa_number       = BXW_Utils::normalize_phone( BXW_Settings::get( 'assistant_whatsapp_number', '' ) );
		$bot_api_enabled = ( '1' === BXW_Settings::get( 'assistant_bot_api_enabled', '1' ) );

		$res = BXW_API_Client::connect_merchant(
			[
				'external_merchant_id'   => $merchant_id,
				'email'                  => $admin_email,
				'business_name'          => 'Assistente BALLX',
				'full_name'              => get_bloginfo( 'name' ) . ' Support',
				'plan'                   => 'internal_ballx',
				'ai_monthly_reply_limit' => null,
				'locale'                 => 'pt',
				'flow'                   => 'dashboard',
				'partner_config'         => [
					'bot_api_enabled'         => $bot_api_enabled,
					'whatsapp_handoff_number' => $wa_number,
					'channel'                 => 'ballx_web',
					'plugin_version'          => BXW_VERSION,
				],
				'system_prompt'          => 'Você é o Assistente BALLX oficial do marketplace ballx.store. Responda em português brasileiro de forma educada, objetiva e clara sobre pedidos, rastreio, rifas, parceiros onde usar BALLX e dúvidas da loja. Quando houver dados verificados da loja, use apenas esses dados. Se o cliente pedir um humano ou tiver reclamação/estorno, faça handoff.',
			],
			'provision-internal-' . $merchant_id
		);

		if ( is_wp_error( $res ) ) {
			wp_send_json_error( [ 'message' => $res->get_error_message() ], 502 );
		}

		BXW_API_Client::flush_merchant_caches( $merchant_id );

		wp_send_json_success(
			[
				'message' => ! empty( $res['created'] )
					? __( 'Workspace Assistente BALLX criado e vinculado ao WatBot!', 'ballx-watbot-connect' )
					: __( 'Workspace Assistente BALLX já estava pronto e foi sincronizado!', 'ballx-watbot-connect' ),
				'sso_url' => esc_url_raw( (string) ( $res['sso_url'] ?? '' ) ),
			]
		);
	}

	public static function ajax_kb_list() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Recarregue a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		$merchant_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		$force       = isset( $_POST['force'] ) && '1' === sanitize_key( wp_unslash( $_POST['force'] ) );
		$res         = BXW_API_Client::list_knowledge( $merchant_id, $force );

		if ( is_wp_error( $res ) ) {
			$data   = $res->get_error_data();
			$status = is_array( $data ) ? (int) ( $data['status'] ?? 0 ) : 0;
			$is_htm = is_array( $data ) && ! empty( $data['is_html'] );
			wp_send_json_error(
				[
					'message'           => $res->get_error_message(),
					'status'            => $status,
					'needs_provision'   => ( 404 === $status && ! $is_htm ),
					'endpoint_missing'  => ( 404 === $status && $is_htm ),
				],
				502
			);
		}
		wp_send_json_success( [ 'documents' => $res['documents'] ?? [] ] );
	}

	public static function ajax_kb_save() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Recarregue a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		$merchant_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		$doc_id      = isset( $_POST['doc_id'] ) ? sanitize_text_field( wp_unslash( $_POST['doc_id'] ) ) : '';
		$title       = isset( $_POST['title'] ) ? sanitize_text_field( wp_unslash( $_POST['title'] ) ) : '';
		$content     = isset( $_POST['content'] ) ? sanitize_textarea_field( wp_unslash( $_POST['content'] ) ) : '';

		if ( '' === $title || '' === $content ) {
			wp_send_json_error( [ 'message' => __( 'Título e conteúdo são obrigatórios.', 'ballx-watbot-connect' ) ], 400 );
		}

		if ( '' !== $doc_id ) {
			$res = BXW_API_Client::update_knowledge(
				$merchant_id,
				$doc_id,
				[
					'title'   => $title,
					'content' => $content,
				]
			);
		} else {
			$res = BXW_API_Client::create_knowledge( $merchant_id, $title, $content );
		}

		if ( is_wp_error( $res ) ) {
			wp_send_json_error( [ 'message' => $res->get_error_message() ], 502 );
		}
		wp_send_json_success( $res );
	}

	public static function ajax_kb_delete() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Recarregue a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		$merchant_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		$doc_id      = isset( $_POST['doc_id'] ) ? sanitize_text_field( wp_unslash( $_POST['doc_id'] ) ) : '';
		if ( '' === $doc_id ) {
			wp_send_json_error( [ 'message' => __( 'ID inválido.', 'ballx-watbot-connect' ) ], 400 );
		}

		$res = BXW_API_Client::delete_knowledge( $merchant_id, $doc_id );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( [ 'message' => $res->get_error_message() ], 502 );
		}
		wp_send_json_success( $res );
	}

	public static function ajax_kb_upload() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Recarregue a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}
		$merchant_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		BXW_Portal::handle_document_upload_for_merchant( $merchant_id );
	}

	public static function ajax_activate_staging_user() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Nonce inválido.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( 'staging' !== BXW_Settings::get( 'environment', 'staging' ) ) {
			wp_send_json_error( [ 'message' => __( 'Ativação manual de teste disponível apenas em Staging.', 'ballx-watbot-connect' ) ], 403 );
		}
		$uid  = isset( $_POST['user_id'] ) ? (int) $_POST['user_id'] : get_current_user_id();
		$user = get_userdata( $uid );
		if ( ! $user ) {
			wp_send_json_error( [ 'message' => __( 'Usuário não encontrado.', 'ballx-watbot-connect' ) ], 404 );
		}
		BXW_Subscription::activate_user_subscription( $user, 0, 30, 0.0, true, 0.35 );
		wp_send_json_success( [ 'message' => sprintf( __( 'Assinatura de teste (não comercial — Seção 1.5) ativada por 30 dias para %s.', 'ballx-watbot-connect' ), $user->user_email ) ] );
	}

	public static function ajax_seed_templates() {
		BXW_Utils::clean_output_buffers();
		if ( ! self::can_manage() ) {
			wp_send_json_error( [ 'message' => __( 'Permissão negada.', 'ballx-watbot-connect' ) ], 403 );
		}
		if ( false === check_ajax_referer( self::NONCE_AJAX, 'nonce', false ) ) {
			wp_send_json_error( [ 'message' => __( 'Sua sessão expirou. Recarregue a página.', 'ballx-watbot-connect' ) ], 403 );
		}
		$merchant_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		if ( '' === $merchant_id ) {
			$merchant_id = 'ballx-store-main';
		}
		$res = BXW_API_Client::seed_ballx_billing_templates( $merchant_id );
		if ( is_wp_error( $res ) ) {
			wp_send_json_error( [ 'message' => $res->get_error_message() ], 502 );
		}
		wp_send_json_success(
			[
				'message'   => __( '6 templates de cobrança verificados/enviados à Meta!', 'ballx-watbot-connect' ),
				'templates' => $res['templates'] ?? [],
			]
		);
	}
	/* ===== FIM BLOCO 2 — SALVAR CONFIGURAÇÕES E AJAX (END BLOCK 2) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 3 — RENDERIZAÇÃO DO ADMIN (START BLOCK 3 — ADMIN UI)
	 * ===================================================================== */
	public static function render_payout_only_page() {
		if ( ! current_user_can( 'bxw_view_payout' ) && ! self::can_manage() ) {
			wp_die( esc_html__( 'Unauthorized', 'ballx-watbot-connect' ), 403 );
		}
		echo '<div class="wrap bxw-admin-wrap"><h1>' . esc_html__( 'Repasse Sell Tech — Painel de Transparência', 'ballx-watbot-connect' ) . '</h1>';
		self::render_payout_section();
		echo '</div>';
	}

	public static function render_main_page() {
		if ( ! self::can_manage() ) {
			wp_die( esc_html__( 'Unauthorized', 'ballx-watbot-connect' ), 403 );
		}

		$tabs       = [
			'overview'  => __( 'Visão Geral & Lojistas', 'ballx-watbot-connect' ),
			'assistant' => __( 'Assistente BALLX (FAQ)', 'ballx-watbot-connect' ),
			'plans'     => __( 'Planos & Pacotes de IA', 'ballx-watbot-connect' ),
			'payout'    => __( 'Repasse Sell Tech', 'ballx-watbot-connect' ),
			'settings'  => __( 'Configurações & Logs', 'ballx-watbot-connect' ),
		];
		$raw_tab    = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'overview'; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only admin tab selector.
		$active_tab = BXW_Utils::allowed_tab( $raw_tab, $tabs, 'overview' );
		$updated    = isset( $_GET['updated'] ) && '1' === sanitize_key( wp_unslash( $_GET['updated'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only confirmation flag.
		$s          = BXW_Settings::get_all();
		?>
		<div class="wrap bxw-admin-wrap">
			<div class="bxw-admin-header">
				<div>
					<h1>BALLX WatBot Connect <span class="bxw-ver">v<?php echo esc_html( BXW_VERSION ); ?></span></h1>
					<p class="description">Ponte oficial entre <strong>ballx.store</strong> e <strong>WatBot by Sell Tech IND. Productions</strong>.</p>
				</div>
				<span class="bxw-env-pill <?php echo 'production' === $s['environment'] ? 'is-prod' : 'is-stage'; ?>">
					<?php echo 'production' === $s['environment'] ? esc_html__( 'Produção', 'ballx-watbot-connect' ) : esc_html__( 'Staging / Teste', 'ballx-watbot-connect' ); ?>
				</span>
			</div>

			<?php if ( $updated ) : ?>
				<div class="notice notice-success is-dismissible"><p><?php echo esc_html__( 'Configurações salvas com sucesso.', 'ballx-watbot-connect' ); ?></p></div>
			<?php endif; ?>

			<nav class="nav-tab-wrapper bxw-nav-tabs">
				<?php foreach ( $tabs as $slug => $label ) : ?>
					<a href="<?php echo esc_url( add_query_arg( [ 'page' => self::MENU_SLUG, 'tab' => $slug ], admin_url( 'admin.php' ) ) ); ?>" class="nav-tab <?php echo $active_tab === $slug ? 'nav-tab-active' : ''; ?>">
						<?php echo esc_html( $label ); ?>
					</a>
				<?php endforeach; ?>
			</nav>

			<div class="bxw-admin-body">
				<?php
				switch ( $active_tab ) {
					case 'assistant':
						self::render_assistant_tab( $s );
						break;
					case 'plans':
						self::render_plans_tab( $s );
						break;
					case 'payout':
						self::render_payout_section();
						break;
					case 'settings':
						self::render_settings_tab( $s );
						break;
					default:
						self::render_overview_tab( $s );
						break;
				}
				?>
			</div>
		</div>
		<?php
	}

	private static function render_overview_tab( $s ) {
		$overview = wp_cache_get( 'bxw_admin_overview', 'bxw' );
		if ( false === $overview || ! is_array( $overview ) ) {
			global $wpdb;
			$merchants_table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
			$overview        = [
				'total'     => 0,
				'connected' => 0,
				'rows'      => [],
			];
			if ( '' !== $merchants_table ) {
				$overview['total']     = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $merchants_table ) );
				$overview['connected'] = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i WHERE whatsapp_connected = %d', $merchants_table, 1 ) );
				$overview['rows']      = $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i ORDER BY updated_at DESC LIMIT %d', $merchants_table, 50 ), ARRAY_A );
			}
			wp_cache_set( 'bxw_admin_overview', $overview, 'bxw', 30 );
		}

		$total     = (int) $overview['total'];
		$connected = (int) $overview['connected'];
		$rows      = (array) $overview['rows'];
		$slots     = max( 0, (int) $s['plan_founder_slots'] - $total );
		?>
		<div class="bxw-kpi-grid">
			<div class="bxw-kpi-card"><span><?php echo esc_html__( 'Lojistas Provisionados', 'ballx-watbot-connect' ); ?></span><strong><?php echo esc_html( (string) $total ); ?></strong></div>
			<div class="bxw-kpi-card"><span><?php echo esc_html__( 'WhatsApp Conectado', 'ballx-watbot-connect' ); ?></span><strong><?php echo esc_html( (string) $connected ); ?></strong></div>
			<div class="bxw-kpi-card"><span><?php echo esc_html__( 'Vagas Fundador Restantes', 'ballx-watbot-connect' ); ?></span><strong><?php echo esc_html( (string) $slots ); ?></strong></div>
			<div class="bxw-kpi-card"><span><?php echo esc_html__( 'Divisão de Receita', 'ballx-watbot-connect' ); ?></span><strong><?php echo esc_html( (string) $s['sell_tech_share_pct'] ); ?>% / <?php echo esc_html( (string) ( 100 - (int) $s['sell_tech_share_pct'] ) ); ?>%</strong></div>
		</div>

		<div class="bxw-admin-card">
			<h2><?php echo esc_html__( 'Assistente BALLX (Conta Interna da Loja)', 'ballx-watbot-connect' ); ?></h2>
			<p>Conecta ou atualiza a conta principal do assistente da loja (<code><?php echo esc_html( $s['assistant_merchant_id'] ); ?></code>) para responder dúvidas sobre pedidos, rifas e lojas parceiras.</p>
			<button type="button" id="bxw-btn-provision-assistant" class="button button-primary"><?php echo esc_html__( 'Provisionar / Sincronizar Assistente BALLX', 'ballx-watbot-connect' ); ?></button>
			<span id="bxw-provision-status" class="bxw-inline-status" aria-live="polite"></span>
		</div>

		<?php
		// BALLX 7.1.0: boca — o BXW_Trial mostra a lista "Em teste grátis" aqui.
		do_action( 'bxw_admin_overview_depois', $s );
		?>

		<div class="bxw-admin-card">
			<h2><?php echo esc_html__( 'Lojistas & Parceiros Conectados', 'ballx-watbot-connect' ); ?></h2>
			<?php if ( empty( $rows ) ) : ?>
				<p class="description"><?php echo esc_html__( 'Nenhum lojista conectado ainda. Os usuários aparecerão aqui automaticamente ao clicar em "Conectar WatBot" no Dokan ou Minha Conta.', 'ballx-watbot-connect' ); ?></p>
			<?php else : ?>
				<table class="widefat striped">
					<thead><tr><th>Loja</th><th>E-mail</th><th>Plano</th><th>Status</th><th>WhatsApp</th><th>Uso de IA</th><th>Atualizado</th></tr></thead>
					<tbody>
					<?php foreach ( $rows as $r ) : ?>
						<tr>
							<td><strong><?php echo esc_html( $r['business_name'] ); ?></strong></td>
							<td><?php echo esc_html( $r['email'] ); ?></td>
							<td><?php echo esc_html( $r['plan'] ); ?></td>
							<td><?php echo esc_html( $r['status'] ); ?></td>
							<td><?php echo ! empty( $r['whatsapp_connected'] ) ? esc_html( $r['display_phone'] ? $r['display_phone'] : 'Conectado' ) : 'Pendente'; ?></td>
							<td><?php echo esc_html( $r['ai_replies_used'] . ' / ' . ( null !== $r['ai_monthly_limit'] ? $r['ai_monthly_limit'] : '∞' ) ); ?></td>
							<td><?php echo esc_html( $r['updated_at'] ); ?></td>
						</tr>
					<?php endforeach; ?>
					</tbody>
				</table>
			<?php endif; ?>
		</div>
		<?php
	}

	private static function render_assistant_tab( $s ) {
		?>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="bxw-admin-card">
			<?php wp_nonce_field( self::NONCE_SETTINGS ); ?>
			<input type="hidden" name="action" value="bxw_save_settings" />
			<input type="hidden" name="bxw_tab" value="assistant" />
			<h2><?php echo esc_html__( 'Configuração do Assistente BALLX (Chat Flutuante)', 'ballx-watbot-connect' ); ?></h2>
			<table class="form-table">
				<tr>
					<th scope="row"><label for="bxw_assistant_enabled">Ativar Widget no Site</label></th>
					<td><label for="bxw_assistant_enabled"><input id="bxw_assistant_enabled" type="checkbox" name="bxw[assistant_enabled]" value="1" <?php checked( $s['assistant_enabled'], '1' ); ?> /> Exibir o chat no canto inferior direito</label></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_assistant_merchant_id">Workspace ID Interno</label></th>
					<td><input id="bxw_assistant_merchant_id" type="text" name="bxw[assistant_merchant_id]" value="<?php echo esc_attr( $s['assistant_merchant_id'] ); ?>" class="regular-text" aria-label="Workspace ID Interno" /></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_assistant_title">Título / Subtítulo</label></th>
					<td>
						<input id="bxw_assistant_title" type="text" name="bxw[assistant_title]" value="<?php echo esc_attr( $s['assistant_title'] ); ?>" class="regular-text" placeholder="Assistente BALLX" aria-label="Título do Assistente" />
						<input id="bxw_assistant_subtitle" type="text" name="bxw[assistant_subtitle]" value="<?php echo esc_attr( $s['assistant_subtitle'] ); ?>" class="regular-text" placeholder="Suporte oficial em tempo real" aria-label="Subtítulo do Assistente" />
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_assistant_greeting">Mensagem de Boas-vindas</label></th>
					<td><textarea id="bxw_assistant_greeting" name="bxw[assistant_greeting]" rows="3" class="large-text" aria-label="Mensagem de Boas-vindas"><?php echo esc_textarea( $s['assistant_greeting'] ); ?></textarea></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_assistant_whatsapp_number">WhatsApp de Suporte (opcional)</label></th>
					<td><input id="bxw_assistant_whatsapp_number" type="text" name="bxw[assistant_whatsapp_number]" value="<?php echo esc_attr( $s['assistant_whatsapp_number'] ); ?>" class="regular-text" placeholder="5511999999999" aria-label="WhatsApp de Suporte" /></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_assistant_show_branding">Co-branding no Cabeçalho</label></th>
					<td><label for="bxw_assistant_show_branding"><input id="bxw_assistant_show_branding" type="checkbox" name="bxw[assistant_show_branding]" value="1" <?php checked( $s['assistant_show_branding'], '1' ); ?> /> Mostrar "Powered by Sell Tech • WatBot"</label></td>
				</tr>
				<tr>
					<th scope="row">Módulos de Consulta da Loja</th>
					<td>
						<label for="bxw_bot_api_enabled"><input id="bxw_bot_api_enabled" type="checkbox" name="bxw[assistant_bot_api_enabled]" value="1" <?php checked( $s['assistant_bot_api_enabled'], '1' ); ?> /> Consultas ao vivo ligadas</label><br/>
						<label for="bxw_bot_mod_order_status"><input id="bxw_bot_mod_order_status" type="checkbox" name="bxw[bot_mod_order_status]" value="1" <?php checked( $s['bot_mod_order_status'], '1' ); ?> /> Pedidos &amp; Rastreio</label> &nbsp;
						<label for="bxw_bot_mod_raffle_tickets"><input id="bxw_bot_mod_raffle_tickets" type="checkbox" name="bxw[bot_mod_raffle_tickets]" value="1" <?php checked( $s['bot_mod_raffle_tickets'], '1' ); ?> /> Bilhetes de Rifa</label> &nbsp;
						<label for="bxw_bot_mod_raffle_result"><input id="bxw_bot_mod_raffle_result" type="checkbox" name="bxw[bot_mod_raffle_result]" value="1" <?php checked( $s['bot_mod_raffle_result'], '1' ); ?> /> Resultado de Rifa</label> &nbsp;
						<label for="bxw_bot_mod_partners"><input id="bxw_bot_mod_partners" type="checkbox" name="bxw[bot_mod_partners]" value="1" <?php checked( $s['bot_mod_partners'], '1' ); ?> /> Onde usar BALLX</label> &nbsp;
						<label for="bxw_bot_mod_store_contact"><input id="bxw_bot_mod_store_contact" type="checkbox" name="bxw[bot_mod_store_contact]" value="1" <?php checked( $s['bot_mod_store_contact'], '1' ); ?> /> Contato da Loja</label>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_tracking_meta_key">Meta Key do Rastreio</label></th>
					<td><input id="bxw_tracking_meta_key" type="text" name="bxw[tracking_meta_key]" value="<?php echo esc_attr( $s['tracking_meta_key'] ); ?>" class="regular-text" aria-label="Meta Key do Rastreio" /> <span class="description">Campo salvo pelo BALLX Shipping no pedido.</span></td>
				</tr>
			</table>
			<?php submit_button( __( 'Salvar Configurações do Assistente', 'ballx-watbot-connect' ) ); ?>
		</form>

		<div class="bxw-admin-card" id="bxw-kb-upload-card">
			<h2><?php echo esc_html__( 'Enviar Documentos para o Assistente (Word .docx / PDF / TXT)', 'ballx-watbot-connect' ); ?></h2>
			<p class="description">Envie catálogos, manuais, regras ou perguntas frequentes. O assistente lê o conteúdo automaticamente para responder melhor os clientes (máx. 10 MB).</p>
			<div class="bxw-kb-form">
				<label for="bxw-admin-doc-title" class="screen-reader-text">Título do Documento</label>
				<input type="text" id="bxw-admin-doc-title" class="regular-text" placeholder="Título opcional (ex.: Regulamento Cashback 2026)" aria-label="Título do Documento" />
				<label for="bxw-admin-doc-file" class="screen-reader-text">Arquivo PDF ou Word</label>
				<input type="file" id="bxw-admin-doc-file" accept=".pdf,.docx,.txt,.md" aria-label="Arquivo PDF, Word (.docx), TXT ou MD" />
				<div class="bxw-kb-actions">
					<button type="button" id="bxw-admin-doc-upload" class="button button-primary"><?php echo esc_html__( 'Enviar e Adicionar ao Assistente', 'ballx-watbot-connect' ); ?></button>
					<span id="bxw-admin-doc-status" class="bxw-inline-status" aria-live="polite"></span>
				</div>
			</div>
		</div>

		<div class="bxw-admin-card" id="bxw-kb-manager">
			<h2><?php echo esc_html__( 'Perguntas e Respostas do Assistente (FAQ)', 'ballx-watbot-connect' ); ?></h2>
			<p class="description">Tudo que você adicionar ou editar aqui passa a ser usado imediatamente pelo Assistente BALLX.</p>
			<div class="bxw-kb-form">
				<input type="hidden" id="bxw-kb-doc-id" value="" />
				<label for="bxw-kb-title" class="screen-reader-text">Pergunta ou Título do FAQ</label>
				<input type="text" id="bxw-kb-title" class="large-text" placeholder="Ex.: Como funciona o cashback em BALLX?" aria-label="Pergunta ou Título do FAQ" />
				<label for="bxw-kb-content" class="screen-reader-text">Resposta completa do FAQ</label>
				<textarea id="bxw-kb-content" rows="4" class="large-text" placeholder="Escreva a resposta completa que o Assistente BALLX deve usar..." aria-label="Resposta completa do FAQ"></textarea>
				<div class="bxw-kb-actions">
					<button type="button" id="bxw-kb-save" class="button button-primary"><?php echo esc_html__( 'Salvar FAQ no WatBot', 'ballx-watbot-connect' ); ?></button>
					<button type="button" id="bxw-kb-cancel" class="button" style="display:none;"><?php echo esc_html__( 'Cancelar Edição', 'ballx-watbot-connect' ); ?></button>
					<button type="button" id="bxw-kb-refresh" class="button"><?php echo esc_html__( 'Atualizar Lista', 'ballx-watbot-connect' ); ?></button>
					<span id="bxw-kb-status" class="bxw-inline-status" aria-live="polite"></span>
				</div>
			</div>
			<div id="bxw-kb-list" class="bxw-kb-list">
				<p class="description"><?php echo esc_html__( 'Carregando FAQs...', 'ballx-watbot-connect' ); ?></p>
			</div>
		</div>
		<?php
	}

	private static function render_plans_tab( $s ) {
		$pilot_sold      = BXW_Subscription::get_pilot_business_sold_count();
		$pilot_slots     = max( 0, (int) $s['pilot_business_slots'] ); // BALLX 6.0.1: 0 = sem piloto
		$pilot_remaining = max( 0, $pilot_slots - $pilot_sold );
		$synced_rows     = [
			'Pro (Cartão Automático)'      => (int) $s['wc_product_id_plan_pro_card'],
			'Pro (Pix / Link)'             => (int) $s['wc_product_id_plan_pro_pix'],
			'Business (Cartão Automático)' => (int) $s['wc_product_id_plan_business_card'],
			'Business (Pix / Link)'        => (int) $s['wc_product_id_plan_business_pix'],
			'Pacote +1.000 IA'             => (int) $s['wc_product_id_pack_1000'],
			'Pacote +2.000 IA'             => (int) $s['wc_product_id_pack_2000'],
			'Pacote +3.000 IA'             => (int) $s['wc_product_id_pack_3000'],
			'Pacote +10.000 IA'            => (int) $s['wc_product_id_pack_10000'],
		];
		?>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="bxw-admin-card">
			<?php wp_nonce_field( self::NONCE_SETTINGS ); ?>
			<input type="hidden" name="action" value="bxw_save_settings" />
			<input type="hidden" name="bxw_tab" value="plans" />
			<h2><?php echo esc_html__( 'Planos, Piloto Business e Pacotes de IA', 'ballx-watbot-connect' ); ?></h2>
			<p class="description">Ao salvar, todos os produtos virtuais do WooCommerce são criados e atualizados automaticamente sem metas do BALLX Sócio.</p>
			<table class="form-table">
				<tr>
					<th scope="row"><label for="bxw_platform_vendor_user_id">ID do Vendedor da Plataforma (Recebedor)</label></th>
					<td>
						<input id="bxw_platform_vendor_user_id" type="number" min="1" name="bxw[platform_vendor_user_id]" value="<?php echo esc_attr( $s['platform_vendor_user_id'] ); ?>" class="small-text" aria-label="ID do Vendedor da Plataforma" />
						<span class="description">Conta dona dos produtos dos planos no WooCommerce/Dokan (staging: <code>2</code> — Thiago Henrique). Nunca fica <code>0</code>.</span>
					</td>
				</tr>
				<!-- ===== INÍCIO BLOCO BALLX 6.0.1 — CARTÃO AUTOMÁTICO LIBERADO? ===== -->
				<tr>
					<th scope="row">Cartão de crédito automático</th>
					<td>
						<label><input type="checkbox" name="bxw[card_auto_enabled]" value="1" <?php checked( $s['card_auto_enabled'] ?? '0', '1' ); ?> /> Liberar a opção <strong>Cartão de crédito (renovação automática)</strong> na tela de assinatura</label><br/>
						<span class="description">Deixe desmarcado até o Mercado Pago liberar a cobrança recorrente no cartão. Desmarcado, o lojista só vê o <strong>Pix</strong> e qualquer pedido de cartão vira Pix.</span>
					</td>
				</tr>
				<!-- ===== FIM BLOCO BALLX 6.0.1 ===== -->
				<!-- ===== INÍCIO BLOCO BALLX 6.0.1 — SALDO MÍNIMO PARA O PREÇO COM BALLX ===== -->
				<tr>
					<th scope="row"><label for="bxw_ballx_min_balance">Saldo mínimo de BALLX (preço "Mín. c/ BALLX")</label></th>
					<td>
						<input id="bxw_ballx_min_balance" type="number" min="0" name="bxw[ballx_min_balance]" value="<?php echo esc_attr( $s['ballx_min_balance'] ?? '1000' ); ?>" class="small-text" /> BALLX na carteira
						<p class="description">Quem mantém pelo menos esse saldo na carteira salva paga o "Mín. c/ BALLX" de cada plano (o BALLX Pay lê o saldo). Não vale no preço Fundador nem no Piloto. 0 = desligado.</p>
					</td>
				</tr>
				<!-- ===== FIM BLOCO BALLX 6.0.1 ===== -->
				<tr>
					<th scope="row">Oferta Piloto Business (1 ano)</th>
					<td>
						<label><input type="checkbox" name="bxw[pilot_business_enabled]" value="1" <?php checked( $s['pilot_business_enabled'], '1' ); ?> /> Ativar oferta Piloto Business para as primeiras vagas</label><br/>
						<label for="bxw_pilot_business_price_brl">Preço (R$/mês):</label>
						<input id="bxw_pilot_business_price_brl" type="text" name="bxw[pilot_business_price_brl]" value="<?php echo esc_attr( $s['pilot_business_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_pilot_business_slots">Total de vagas:</label>
						<input id="bxw_pilot_business_slots" type="text" name="bxw[pilot_business_slots]" value="<?php echo esc_attr( $s['pilot_business_slots'] ); ?>" class="small-text" />
						<span class="description"> &nbsp; Vendidas: <strong><?php echo esc_html( (string) $pilot_sold ); ?></strong> • Restantes: <strong><?php echo esc_html( (string) $pilot_remaining ); ?></strong>. Após esgotar, o painel exibe Pro e Business juntos.</span>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_plan_founder_price_brl">Plano Pro (R$/mês)</label></th>
					<td>
						<label for="bxw_plan_founder_price_brl">Fundador:</label>
						<input id="bxw_plan_founder_price_brl" type="text" name="bxw[plan_founder_price_brl]" value="<?php echo esc_attr( $s['plan_founder_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_plan_full_price_brl">Cheio:</label>
						<input id="bxw_plan_full_price_brl" type="text" name="bxw[plan_full_price_brl]" value="<?php echo esc_attr( $s['plan_full_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_plan_min_price_brl">Mín. c/ BALLX:</label>
						<input id="bxw_plan_min_price_brl" type="text" name="bxw[plan_min_price_brl]" value="<?php echo esc_attr( $s['plan_min_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_plan_included_ai_replies">Respostas IA:</label>
						<input id="bxw_plan_included_ai_replies" type="text" name="bxw[plan_included_ai_replies]" value="<?php echo esc_attr( $s['plan_included_ai_replies'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_plan_founder_slots">Vagas Fundador:</label>
						<input id="bxw_plan_founder_slots" type="text" name="bxw[plan_founder_slots]" value="<?php echo esc_attr( $s['plan_founder_slots'] ); ?>" class="small-text" />
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_plan_business_founder_price_brl">Plano Business (R$/mês)</label></th>
					<td>
						<label for="bxw_plan_business_founder_price_brl">Fundador:</label>
						<input id="bxw_plan_business_founder_price_brl" type="text" name="bxw[plan_business_founder_price_brl]" value="<?php echo esc_attr( $s['plan_business_founder_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_plan_business_full_price_brl">Cheio:</label>
						<input id="bxw_plan_business_full_price_brl" type="text" name="bxw[plan_business_full_price_brl]" value="<?php echo esc_attr( $s['plan_business_full_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_plan_business_min_price_brl">Mín. c/ BALLX:</label>
						<input id="bxw_plan_business_min_price_brl" type="text" name="bxw[plan_business_min_price_brl]" value="<?php echo esc_attr( $s['plan_business_min_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_plan_business_ai_replies">Respostas IA:</label>
						<input id="bxw_plan_business_ai_replies" type="text" name="bxw[plan_business_ai_replies]" value="<?php echo esc_attr( $s['plan_business_ai_replies'] ); ?>" class="small-text" />
					</td>
				</tr>
				<tr>
					<th scope="row">Pacotes Extras (R$)</th>
					<td>
						<label for="bxw_pack_1000">1.000:</label> <input id="bxw_pack_1000" type="text" name="bxw[pack_1000_price_brl]" value="<?php echo esc_attr( $s['pack_1000_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_pack_2000">2.000:</label> <input id="bxw_pack_2000" type="text" name="bxw[pack_2000_price_brl]" value="<?php echo esc_attr( $s['pack_2000_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_pack_3000">3.000:</label> <input id="bxw_pack_3000" type="text" name="bxw[pack_3000_price_brl]" value="<?php echo esc_attr( $s['pack_3000_price_brl'] ); ?>" class="small-text" /> &nbsp;
						<label for="bxw_pack_10000">10.000:</label> <input id="bxw_pack_10000" type="text" name="bxw[pack_10000_price_brl]" value="<?php echo esc_attr( $s['pack_10000_price_brl'] ); ?>" class="small-text" />
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_sell_tech_share_pct">Divisão Sell Tech (%) / Carência (dias)</label></th>
					<td>
						<input id="bxw_sell_tech_share_pct" type="text" name="bxw[sell_tech_share_pct]" value="<?php echo esc_attr( $s['sell_tech_share_pct'] ); ?>" class="small-text" />%
						&nbsp; / &nbsp;
						<input id="bxw_grace_days" type="text" name="bxw[grace_days]" value="<?php echo esc_attr( $s['grace_days'] ); ?>" class="small-text" /> dias
					</td>
				</tr>
			</table>
			<?php submit_button( __( 'Salvar e Sincronizar Produtos no WooCommerce', 'ballx-watbot-connect' ) ); ?>
		</form>

		<div class="bxw-admin-card">
			<h2><?php echo esc_html__( 'Produtos Sincronizados no WooCommerce', 'ballx-watbot-connect' ); ?></h2>
			<table class="widefat striped">
				<thead><tr><th>Item</th><th>ID do Produto</th><th>Autor (Vendedor)</th><th>Status</th></tr></thead>
				<tbody>
				<?php foreach ( $synced_rows as $label => $pid ) : ?>
					<?php $author = ( $pid > 0 && function_exists( 'get_post_field' ) ) ? (int) get_post_field( 'post_author', $pid ) : 0; ?>
					<tr>
						<td><?php echo esc_html( $label ); ?></td>
						<td><?php echo $pid > 0 ? '<code>#' . esc_html( (string) $pid ) . '</code>' : '—'; ?></td>
						<td><?php echo $pid > 0 ? '<code>ID ' . esc_html( (string) $author ) . '</code>' : '—'; ?></td>
						<td><?php echo $pid > 0 ? esc_html__( 'Sincronizado', 'ballx-watbot-connect' ) : esc_html__( 'Será criado ao salvar', 'ballx-watbot-connect' ); ?></td>
					</tr>
				<?php endforeach; ?>
				</tbody>
			</table>
		</div>
		<?php if ( 'staging' === $s['environment'] ) : ?>
			<div class="bxw-admin-card">
				<h2><?php echo esc_html__( 'Acesso de Teste (Ambiente de Homologação)', 'ballx-watbot-connect' ); ?></h2>
				<p class="description">Libera um acesso de teste por 30 dias para a sua conta sem gerar cobrança nem valor comercial.</p>
				<button type="button" id="bxw-btn-activate-staging-user" class="button"><?php echo esc_html__( 'Ativar Acesso de Teste para Minha Conta', 'ballx-watbot-connect' ); ?></button>
				<span id="bxw-staging-user-status" class="bxw-inline-status" aria-live="polite"></span>
			</div>
		<?php endif; ?>
		<?php
	}

	private static function render_payout_section() {
		// BALLX 7.2.0: boca — o BXW_Repasse_Envio mostra os contadores, o envio (USDT) e a confirmação aqui.
		do_action( 'bxw_payout_topo' );

		$rows = wp_cache_get( 'bxw_payout_rows', 'bxw' );
		if ( false === $rows || ! is_array( $rows ) ) {
			global $wpdb;
			$table = BXW_Utils::allowed_table( BXW_Activator::payout_ledger_table() );
			$rows  = '' !== $table
				? (array) $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i ORDER BY period_month DESC, id DESC LIMIT %d', $table, 100 ), ARRAY_A )
				: [];
			wp_cache_set( 'bxw_payout_rows', $rows, 'bxw', 30 );
		}

		$gross      = 0.0;
		$st         = 0.0;
		$bx         = 0.0;
		$test_gross = 0.0;
		$test_st    = 0.0;
		$ai_usd     = 0.0;
		foreach ( $rows as $r ) {
			$ai_usd += (float) $r['actual_ai_cost_usd'];
			if ( 'non_commercial' === (string) $r['status'] || 'staging_test' === (string) $r['entry_type'] ) {
				$test_gross += (float) $r['gross_brl'];
				$test_st    += (float) $r['sell_tech_share_brl'];
			} else {
				$gross += (float) $r['gross_brl'];
				$st    += (float) $r['sell_tech_share_brl'];
				$bx    += (float) $r['ballx_share_brl'];
			}
		}
		?>
		<div class="bxw-kpi-grid">
			<div class="bxw-kpi-card"><span>Receita Comercial</span><strong><?php echo esc_html( BXW_Utils::format_brl( $gross ) ); ?></strong></div>
			<div class="bxw-kpi-card"><span>Sell Tech Comercial (35%)</span><strong><?php echo esc_html( BXW_Utils::format_brl( $st ) ); ?></strong></div>
			<div class="bxw-kpi-card"><span>BALLX Comercial (65%)</span><strong><?php echo esc_html( BXW_Utils::format_brl( $bx ) ); ?></strong></div>
			<div class="bxw-kpi-card"><span>Simulação Teste (Staging)</span><strong><?php echo esc_html( BXW_Utils::format_brl( $test_gross ) . ' • ST ' . BXW_Utils::format_brl( $test_st ) ); ?></strong></div>
			<div class="bxw-kpi-card"><span>Custo Real IA Interna (USD)</span><strong>$<?php echo esc_html( number_format( $ai_usd, 4 ) ); ?></strong></div>
		</div>
		<div class="bxw-admin-card">
			<h2><?php echo esc_html__( 'Extrato Mensal de Repasse (Somente Leitura)', 'ballx-watbot-connect' ); ?></h2>
			<p class="description">Lançamentos de teste (<code>non_commercial</code>) mostram o cálculo real de 35%/65% para conferência, mas não entram nos totais comerciais.</p>
			<?php if ( empty( $rows ) ) : ?>
				<p class="description"><?php echo esc_html__( 'Nenhum lançamento registrado ainda neste período.', 'ballx-watbot-connect' ); ?></p>
			<?php else : ?>
				<table class="widefat striped">
					<thead><tr><th>Mês</th><th>Lojista</th><th>Tipo</th><th>Bruto</th><th>Sell Tech (35%)</th><th>BALLX (65%)</th><th>IA Interna (USD)</th><th>Status</th></tr></thead>
					<tbody>
					<?php foreach ( $rows as $r ) : ?>
						<tr>
							<td><?php echo esc_html( $r['period_month'] ); ?></td>
							<td><?php echo esc_html( $r['external_merchant_id'] ); ?></td>
							<td><?php echo esc_html( 'staging_test' === (string) $r['entry_type'] ? 'Teste (Staging)' : $r['entry_type'] ); ?></td>
							<td><?php echo esc_html( BXW_Utils::format_brl( $r['gross_brl'] ) ); ?></td>
							<td><?php echo esc_html( BXW_Utils::format_brl( $r['sell_tech_share_brl'] ) ); ?></td>
							<td><?php echo esc_html( BXW_Utils::format_brl( $r['ballx_share_brl'] ) ); ?></td>
							<td>$<?php echo esc_html( number_format( (float) $r['actual_ai_cost_usd'], 4 ) ); ?></td>
							<td><?php echo esc_html( 'non_commercial' === (string) $r['status'] ? 'Teste (não comercial)' : $r['status'] ); ?></td>
						</tr>
					<?php endforeach; ?>
					</tbody>
				</table>
			<?php endif; ?>
		</div>
		<?php
	}

	private static function render_settings_tab( $s ) {
		$logs = wp_cache_get( 'bxw_webhook_logs', 'bxw' );
		if ( false === $logs || ! is_array( $logs ) ) {
			global $wpdb;
			$logs_table = BXW_Utils::allowed_table( BXW_Activator::webhook_events_table() );
			$logs       = '' !== $logs_table
				? (array) $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i ORDER BY received_at DESC LIMIT %d', $logs_table, 20 ), ARRAY_A )
				: [];
			wp_cache_set( 'bxw_webhook_logs', $logs, 'bxw', 15 );
		}
		$webhook_url  = rest_url( BXW_REST_NS . '/webhook' );
		$bot_base_url = rest_url( BXW_REST_NS );
		?>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="bxw-admin-card">
			<?php wp_nonce_field( self::NONCE_SETTINGS ); ?>
			<input type="hidden" name="action" value="bxw_save_settings" />
			<input type="hidden" name="bxw_tab" value="settings" />
			<h2><?php echo esc_html__( 'Credenciais da API, Ambiente & Menus', 'ballx-watbot-connect' ); ?></h2>
			<p class="description">Deixe um campo de chave em branco para manter o valor atual salvo com segurança.</p>
			<table class="form-table">
				<tr>
					<th scope="row"><label for="bxw_environment">Ambiente</label></th>
					<td>
						<select id="bxw_environment" name="bxw[environment]" aria-label="Ambiente">
							<option value="staging" <?php selected( $s['environment'], 'staging' ); ?>>Staging / Teste (teste.ballx.store)</option>
							<option value="production" <?php selected( $s['environment'], 'production' ); ?>>Produção (ballx.store)</option>
						</select>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_api_base_url">URL da API WatBot</label></th>
					<td><input id="bxw_api_base_url" type="url" name="bxw[api_base_url]" value="<?php echo esc_attr( $s['api_base_url'] ); ?>" class="regular-text" aria-label="URL da API WatBot" /></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_partner_api_key">Partner API Key</label></th>
					<td><input id="bxw_partner_api_key" type="password" name="bxw[partner_api_key]" value="" class="regular-text" aria-label="Partner API Key" placeholder="<?php echo esc_attr( '' !== $s['partner_api_key'] ? 'Salva: ' . BXW_Utils::mask_secret( $s['partner_api_key'] ) : 'Cole BALLX_PARTNER_API_KEY' ); ?>" /></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_webhook_secret">Webhook Secret (HMAC)</label></th>
					<td><input id="bxw_webhook_secret" type="password" name="bxw[webhook_secret]" value="" class="regular-text" aria-label="Webhook Secret (HMAC)" placeholder="<?php echo esc_attr( '' !== $s['webhook_secret'] ? 'Salvo: ' . BXW_Utils::mask_secret( $s['webhook_secret'] ) : 'Cole BALLX_WEBHOOK_SECRET' ); ?>" /></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_bot_api_key">Bot Data API Key</label></th>
					<td><input id="bxw_bot_api_key" type="password" name="bxw[bot_api_key]" value="" class="regular-text" aria-label="Bot Data API Key" placeholder="<?php echo esc_attr( '' !== $s['bot_api_key'] ? 'Salva: ' . BXW_Utils::mask_secret( $s['bot_api_key'] ) : 'Cole BALLX_BOT_API_KEY' ); ?>" /></td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_ballx_catalog_api_base_url">Bot API Fase 1 (Catálogo & Carrinho)</label></th>
					<td>
						<input id="bxw_ballx_catalog_api_base_url" type="url" name="bxw[ballx_catalog_api_base_url]" value="<?php echo esc_attr( $s['ballx_catalog_api_base_url'] ); ?>" class="regular-text" placeholder="<?php echo esc_attr( rest_url( 'ballx-bot/v1' ) ); ?>" />
						<br/>
						<input id="bxw_ballx_catalog_api_key" type="password" name="bxw[ballx_catalog_api_key]" value="" class="regular-text" style="margin-top:6px;" placeholder="<?php echo esc_attr( '' !== $s['ballx_catalog_api_key'] ? 'Chave salva: ' . BXW_Utils::mask_secret( $s['ballx_catalog_api_key'] ) : 'Cole X-BALLX-Bot-Key' ); ?>" />
					</td>
				</tr>
				<tr>
					<th scope="row">Lembretes de Cobrança</th>
					<td>
						<label><input type="checkbox" name="bxw[billing_reminders_enabled]" value="1" <?php checked( $s['billing_reminders_enabled'], '1' ); ?> /> Enviar avisos automáticos por e-mail (5 dias antes, vencido, pausado e reativação)</label><br/>
						<label><input type="checkbox" name="bxw[billing_whatsapp_enabled]" value="1" <?php checked( $s['billing_whatsapp_enabled'], '1' ); ?> /> Enviar avisos automáticos por WhatsApp (usa os 6 templates aprovados na Meta)</label>
					</td>
				</tr>
				<tr>
					<th scope="row">Controle de Menus (BALLX Menu da Conta)</th>
					<td>
						<label for="bxw_auto_register_dokan_menu"><input id="bxw_auto_register_dokan_menu" type="checkbox" name="bxw[auto_register_dokan_menu]" value="1" <?php checked( $s['auto_register_dokan_menu'], '1' ); ?> /> Registrar aba automaticamente no Painel Dokan (desmarque se o <strong>BALLX Menu da Conta</strong> controlar)</label><br/>
						<label for="bxw_auto_register_account_menu"><input id="bxw_auto_register_account_menu" type="checkbox" name="bxw[auto_register_account_menu]" value="1" <?php checked( $s['auto_register_account_menu'], '1' ); ?> /> Registrar aba automaticamente em Minha Conta (WooCommerce)</label>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bxw_log_level">Nível de Log</label></th>
					<td>
						<select id="bxw_log_level" name="bxw[log_level]" aria-label="Nível de Log">
							<option value="off" <?php selected( $s['log_level'], 'off' ); ?>>Desligado</option>
							<option value="normal" <?php selected( $s['log_level'], 'normal' ); ?>>Erros e Eventos (padrão)</option>
							<option value="debug" <?php selected( $s['log_level'], 'debug' ); ?>>Completo (debug)</option>
						</select>
					</td>
				</tr>
				<tr>
					<th scope="row">URLs para configurar no WatBot</th>
					<td>
						<p><strong>Webhook URL:</strong> <code><?php echo esc_html( $webhook_url ); ?></code></p>
						<p><strong>Bot Data Base URL:</strong> <code><?php echo esc_html( $bot_base_url ); ?></code></p>
					</td>
				</tr>
			</table>
			<p class="submit">
				<button type="submit" class="button button-primary"><?php echo esc_html__( 'Salvar Credenciais', 'ballx-watbot-connect' ); ?></button>
				<button type="button" id="bxw-btn-test-conn" class="button"><?php echo esc_html__( 'Testar Conexão com WatBot', 'ballx-watbot-connect' ); ?></button>
				<button type="button" id="bxw-btn-seed-templates" class="button"><?php echo esc_html__( 'Criar / Sincronizar 6 Templates de Cobrança', 'ballx-watbot-connect' ); ?></button>
				<span id="bxw-test-conn-status" class="bxw-inline-status" aria-live="polite"></span>
			</p>
			<div id="bxw-seed-templates-status" class="bxw-health-grid" aria-live="polite"></div>
			<div id="bxw-health-checks" class="bxw-health-grid" aria-live="polite"></div>
		</form>

		<div class="bxw-admin-card">
			<h2><?php echo esc_html__( 'Últimos Webhooks Recebidos', 'ballx-watbot-connect' ); ?></h2>
			<?php if ( empty( $logs ) ) : ?>
				<p class="description"><?php echo esc_html__( 'Nenhum webhook recebido ainda.', 'ballx-watbot-connect' ); ?></p>
			<?php else : ?>
				<table class="widefat striped">
					<thead><tr><th>Data</th><th>Evento</th><th>Delivery ID</th><th>Account ID</th><th>Status</th></tr></thead>
					<tbody>
					<?php foreach ( $logs as $log ) : ?>
						<tr>
							<td><?php echo esc_html( $log['received_at'] ); ?></td>
							<td><code><?php echo esc_html( $log['event_type'] ); ?></code></td>
							<td><code><?php echo esc_html( $log['delivery_id'] ); ?></code></td>
							<td><?php echo esc_html( (string) $log['account_id'] ); ?></td>
							<td><?php echo esc_html( $log['status'] ); ?></td>
						</tr>
					<?php endforeach; ?>
					</tbody>
				</table>
			<?php endif; ?>
		</div>
		<?php
	}
	/* ===== FIM BLOCO 3 — RENDERIZAÇÃO DO ADMIN (END BLOCK 3) ===== */
}