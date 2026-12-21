<?php
/**
 * Dokan "WhatsApp Pro" adapter (delegates UI & SSO cleanly to BXW_Portal).
 * Origin: Dokan tab pattern from BALLX Parceiros class-bxp-dokan.php.
 * Mouth & Ear rule: Menu visibility is gated via ballx_watbot_register_dokan_menu
 * and ballx_watbot_dokan_menu_item so BALLX Menu da Conta owns placement.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Dokan_Panel {

	const ENDPOINT     = 'whatsapp-pro';
	const OPT_REWRITE  = 'bxw_dokan_rewrite_ver';
	const NONCE_ACTION = 'bxw_connect_watbot';

	public static function init() {
		if ( ! function_exists( 'dokan_get_store_info' ) ) {
			return;
		}

		add_filter( 'dokan_query_var_filter', [ __CLASS__, 'add_query_var' ] );
		add_filter( 'dokan_get_dashboard_nav', [ __CLASS__, 'add_menu' ] );
		add_action( 'dokan_load_custom_template', [ __CLASS__, 'load_template' ] );
		add_action( 'wp_enqueue_scripts', [ __CLASS__, 'maybe_enqueue_dokan_assets' ], 26 );
	}

	public static function add_query_var( $query_vars ) {
		$ep                = BXW_Portal::get_endpoint();
		$query_vars[ $ep ] = $ep;
		return $query_vars;
	}

	public static function add_menu( $urls ) {
		$user_id      = get_current_user_id();
		$auto_enabled = ( '1' === BXW_Settings::get( 'auto_register_dokan_menu', '1' ) );
		$should_add   = (bool) apply_filters( 'ballx_watbot_register_dokan_menu', $auto_enabled, $user_id );

		if ( ! $should_add || ! BXW_Portal::user_can_access( $user_id, 'dokan' ) ) {
			return $urls;
		}

		$ep           = BXW_Portal::get_endpoint();
		$default_item = [
			'title' => __( 'WhatsApp Pro', 'ballx-watbot-connect' ),
			'icon'  => '<i class="fab fa-whatsapp"></i>',
			'url'   => dokan_get_navigation_url( $ep ),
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
		if ( ! isset( $query_vars[ $ep ] ) ) {
			return;
		}

		echo '<div class="dokan-dashboard-wrap">';
		do_action( 'dokan_dashboard_content_before' );
		echo '<div class="dokan-dashboard-content">';
		BXW_Portal::render(
			get_current_user_id(),
			'dokan',
			[ 'base_url' => dokan_get_navigation_url( $ep ) ]
		);
		echo '</div>';
		do_action( 'dokan_dashboard_content_after' );
		echo '</div>';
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
