<?php
/**
 * Dokan "WhatsApp Pro" adapter — v6.0.0.
 * Mirrors BALLX_Socio\Vendor_Menu + templates/vendor-dashboard.php exactly so
 * `/painel-do-vendedor/whatsapp-pro/` loads natively inside Dokan (zero "Whoops"):
 *   - Registers Dokan hooks unconditionally (never gated on `dokan_get_store_info`).
 *   - Uses associative `$query_vars[$ep] = $ep` registration.
 *   - Renders inside Dokan's complete `dokan-dashboard-wrap` + `dashboard-content-area`.
 *   - Redirects non-sellers cleanly to `/minha-conta/whatsapp-pro/`.
 *   - Preserves Mouth & Ear hooks for BALLX Menu da Conta.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Dokan_Panel {

	const ENDPOINT     = 'whatsapp-pro';
	const OPT_REWRITE  = 'bxw_dokan_rewrite_ver';
	const NONCE_ACTION = 'bxw_connect_watbot';

	public static function init() {
		// Register unconditionally — matches BALLX_Socio\Vendor_Menu exactly!
		add_filter( 'dokan_query_var_filter', [ __CLASS__, 'register_query_var' ] );
		add_filter( 'dokan_get_dashboard_nav', [ __CLASS__, 'add_menu' ] );
		add_action( 'dokan_load_custom_template', [ __CLASS__, 'load_template' ] );
		add_action( 'wp_enqueue_scripts', [ __CLASS__, 'maybe_enqueue_dokan_assets' ], 26 );

		// BALLX 6.0.1 — o WooCommerce dá 404 ("Whoops") quando um endpoint da Minha Conta
		// (whatsapp-pro) é aberto fora da Minha Conta. No Painel do Vendedor isso é permitido.
		add_filter( 'woocommerce_account_endpoint_page_not_found', [ __CLASS__, 'allow_on_dokan_dashboard' ] );
	}

	/* ===== INÍCIO BLOCO BALLX 6.0.1 — LIBERA O ENDPOINT NO PAINEL DO DOKAN =====
	 * O WooCommerce (wc_template_redirect) manda para a página 404 quem abre um
	 * endpoint da Minha Conta em outra página. Como o mesmo nome "whatsapp-pro"
	 * é usado na Minha Conta e no Painel do Vendedor, o WooCommerce bloqueava o painel.
	 * Aqui só liberamos quando a página é o Painel do Vendedor (Dokan).
	 */
	public static function allow_on_dokan_dashboard( $not_found ) {
		global $wp;
		$ep = BXW_Portal::get_endpoint();

		if ( ! isset( $wp->query_vars[ $ep ] ) ) {
			return $not_found; // não é o nosso endpoint: o WooCommerce decide
		}

		if ( function_exists( 'dokan_is_seller_dashboard' ) && dokan_is_seller_dashboard() ) {
			return false; // Painel do Vendedor: não é página errada
		}

		return $not_found;
	}
	/* ===== FIM BLOCO BALLX 6.0.1 ===== */

	/**
	 * Associative registration required by Dokan's router.
	 */
	public static function register_query_var( $query_vars ) {
		if ( ! is_array( $query_vars ) ) {
			$query_vars = [];
		}
		$ep                = BXW_Portal::get_endpoint();
		$query_vars[ $ep ] = $ep;
		return $query_vars;
	}

	/** Back-compat alias for older references. */
	public static function add_query_var( $query_vars ) {
		return self::register_query_var( $query_vars );
	}

	public static function add_menu( $urls ) {
		if ( ! is_array( $urls ) ) {
			$urls = [];
		}
		$user_id      = get_current_user_id();
		$auto_enabled = ( '1' === BXW_Settings::get( 'auto_register_dokan_menu', '1' ) );
		$should_add   = (bool) apply_filters( 'ballx_watbot_register_dokan_menu', $auto_enabled, $user_id );

		if ( ! $should_add || ! BXW_Portal::user_can_access( $user_id, 'dokan' ) ) {
			return $urls;
		}

		$ep           = BXW_Portal::get_endpoint();
		$url          = function_exists( 'dokan_get_navigation_url' )
			? dokan_get_navigation_url( $ep )
			: home_url( '/painel-do-vendedor/' . $ep . '/' );
		$default_item = [
			'title' => __( 'WhatsApp Pro', 'ballx-watbot-connect' ),
			'icon'  => '<i class="fab fa-whatsapp"></i>',
			'url'   => $url,
			'pos'   => 58,
		];
		$item         = apply_filters( 'ballx_watbot_dokan_menu_item', $default_item, $user_id );

		if ( false === $item || ! is_array( $item ) || empty( $item['title'] ) ) {
			return $urls;
		}

		$urls[ $ep ] = $item;
		return $urls;
	}

	public static function maybe_enqueue_dokan_assets() {
		global $wp_query;
		$ep = BXW_Portal::get_endpoint();
		if ( $wp_query && isset( $wp_query->query_vars[ $ep ] ) ) {
			BXW_Portal::enqueue_portal_assets();
		}
	}

	public static function load_template( $query_vars ) {
		$ep = BXW_Portal::get_endpoint();
		if ( ! is_array( $query_vars ) || ! isset( $query_vars[ $ep ] ) ) {
			return;
		}

		if ( ! is_user_logged_in() ) {
			$login = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : home_url( '/' );
			wp_safe_redirect( $login );
			exit;
		}

		$user_id = get_current_user_id();
		if ( ! BXW_Portal::is_dokan_seller( $user_id ) ) {
			wp_safe_redirect( BXW_Portal::get_url( 'my_account', $user_id ) );
			exit;
		}

		BXW_Portal::enqueue_portal_assets();

		$base_url = function_exists( 'dokan_get_navigation_url' )
			? dokan_get_navigation_url( $ep )
			: home_url( '/painel-do-vendedor/' . $ep . '/' );

		do_action( 'dokan_dashboard_wrap_start' );
		echo '<div class="dokan-dashboard-wrap">';
		do_action( 'dokan_dashboard_content_before' );
		echo '<div class="dokan-dashboard-content">';
		echo '<article class="dashboard-content-area">';
		BXW_Portal::render(
			$user_id,
			'dokan',
			[ 'base_url' => $base_url ]
		);
		echo '</article>';
		echo '</div>';
		do_action( 'dokan_dashboard_content_after' );
		echo '</div>';
		do_action( 'dokan_dashboard_wrap_end' );
	}

	/* Backward-compatible v1.0.0 delegates */
	public static function connect_user( WP_User $user, $flow = 'dashboard', $return_url = '' ) {
		return BXW_Portal::connect_user( $user, $flow, $return_url, '/dashboard', 'dokan' );
	}

	public static function get_merchant_record( $user_id ) {
		return BXW_Portal::get_merchant_record( $user_id );
	}

	public static function render_connect_shortcode() {
		return BXW_Portal::render_connect_shortcode( [ 'context' => 'dokan' ] );
	}
}