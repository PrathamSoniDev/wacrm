<?php
/**
 * Plugin Name:       BALLX WatBot Connect
 * Plugin URI:        https://watbot.selltechindproductions.in/
 * Description:       Official bridge between ballx.store (WordPress/WooCommerce/Dokan) and WatBot by Sell Tech IND. Productions. Adds Assistente BALLX floating AI chat, multi-role WhatsApp Pro portal (Dokan + Minha Conta) with hooks for BALLX Menu da Conta, one-click Connect WatBot SSO, WP Admin FAQ training, read-only Bot Data REST API, and Repasse Sell Tech ledger.
 * Version:           2.0.0
 * Requires at least: 6.2
 * Requires PHP:      7.4
 * Author:            Sell Tech IND. Productions × BALLX
 * Author URI:        https://selltechindproductions.in/
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       ballx-watbot-connect
 * Domain Path:       /languages
 */

/**
 * Main plugin bootstrap file.
 * Origin: Modeled on BALLX Parceiros v1.2.4 main file + BALLX Sócio v3.7.1 guards.
 * Security rule: Does no work outside hooks; registers local assets only (zero CDN).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/* =====================================================================
 * INÍCIO BLOCO 1 — CONSTANTES (START BLOCK 1 — CONSTANTS)
 * Fixed plugin paths, version, and single-source-of-truth identifiers.
 * ===================================================================== */
define( 'BXW_VERSION', '2.0.0' );
define( 'BXW_FILE', __FILE__ );
define( 'BXW_PATH', plugin_dir_path( __FILE__ ) );
define( 'BXW_URL', plugin_dir_url( __FILE__ ) );
define( 'BXW_REST_NS', 'ballx-watbot/v1' );
/* ===== FIM BLOCO 1 — CONSTANTES (END BLOCK 1) ===== */


/* =====================================================================
 * INÍCIO BLOCO 2 — INCLUDES (START BLOCK 2 — GROUPED INCLUDES)
 * Base template classes, core API/webhooks, public widget, Portal & Admin.
 * ===================================================================== */
require_once BXW_PATH . 'includes/class-bxw-activator.php';
require_once BXW_PATH . 'includes/class-bxw-deactivator.php';
require_once BXW_PATH . 'includes/class-bxw-utils.php';
require_once BXW_PATH . 'includes/class-bxw-settings.php';
require_once BXW_PATH . 'includes/class-bxw-logger.php';

require_once BXW_PATH . 'includes/class-bxw-api-client.php';
require_once BXW_PATH . 'includes/class-bxw-webhook-receiver.php';
require_once BXW_PATH . 'includes/class-bxw-bot-data-api.php';

require_once BXW_PATH . 'includes/class-bxw-assistant-widget.php';

// Unified multi-role portal (Dokan + Minha Conta + shortcodes + Menu da Conta hooks) — 2.0.0
require_once BXW_PATH . 'includes/class-bxw-portal.php';
require_once BXW_PATH . 'includes/class-bxw-dokan-panel.php';

require_once BXW_PATH . 'includes/class-bxw-admin.php';
/* ===== FIM BLOCO 2 — INCLUDES (END BLOCK 2) ===== */


/* =====================================================================
 * INÍCIO BLOCO 3 — ATIVAÇÃO, DESATIVAÇÃO E MULTISITE (START BLOCK 3)
 * ===================================================================== */
register_activation_hook( __FILE__, [ 'BXW_Activator', 'activate' ] );
register_deactivation_hook( __FILE__, [ 'BXW_Deactivator', 'deactivate' ] );
add_action( 'wp_initialize_site', [ 'BXW_Activator', 'on_new_site' ], 20 );
/* ===== FIM BLOCO 3 — ATIVAÇÃO, DESATIVAÇÃO E MULTISITE (END BLOCK 3) ===== */


/* =====================================================================
 * INÍCIO BLOCO 4 — CLASSE PRINCIPAL (START BLOCK 4 — SINGLETON MAIN)
 * Initializes every module safely and announces ballx_watbot_loaded.
 * ===================================================================== */
final class BALLX_WatBot_Connect {

	private static $instance = null;

	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}

		return self::$instance;
	}

	private function __construct() {
		add_action( 'plugins_loaded', [ $this, 'bootstrap' ], 20 );
		add_action( 'admin_init', [ 'BXW_Activator', 'maybe_upgrade' ], 5 );

		// Priority 5: register local CSS/JS handles before modules enqueue them.
		add_action( 'wp_enqueue_scripts', [ $this, 'register_public_assets' ], 5 );
		add_action( 'admin_enqueue_scripts', [ $this, 'register_admin_assets' ], 5 );
	}

	/**
	 * Resolves asset path: serves minified builds unless SCRIPT_DEBUG is enabled.
	 */
	public static function asset_url( $relative_path ) {
		$use_min = ! ( defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG );
		if ( $use_min ) {
			$min_rel = preg_replace( '/\.(css|js)$/', '.min.$1', (string) $relative_path );
			if ( null !== $min_rel && file_exists( BXW_PATH . ltrim( $min_rel, '/' ) ) ) {
				return BXW_URL . ltrim( $min_rel, '/' );
			}
		}

		return BXW_URL . ltrim( (string) $relative_path, '/' );
	}

	public function bootstrap() {
		$modules = [
			'BXW_Settings',
			'BXW_Logger',
			'BXW_Webhook_Receiver',
			'BXW_Bot_Data_Api',
			'BXW_Assistant_Widget',
			'BXW_Portal',
			'BXW_Dokan_Panel',
			'BXW_Admin',
		];

		foreach ( $modules as $class ) {
			if ( class_exists( $class ) && is_callable( [ $class, 'init' ] ) ) {
				try {
					call_user_func( [ $class, 'init' ] );
				} catch ( \Throwable $e ) {
					if ( class_exists( 'BXW_Logger' ) ) {
						BXW_Logger::write( 'bootstrap_error', $class . ': ' . $e->getMessage(), [], 'error' );
					}
				}
			}
		}

		add_action( 'bxw_cron_event', [ $this, 'run_cron_tick' ] );

		do_action( 'ballx_watbot_loaded' );
	}

	public function run_cron_tick() {
		try {
			do_action( 'ballx_watbot_cron_tick' );
		} catch ( \Throwable $e ) {
			BXW_Logger::write( 'cron_error', $e->getMessage(), [], 'error' );
		}
	}

	public function register_public_assets() {
		wp_register_style(
			'bxw-tokens',
			self::asset_url( 'assets/css/bxw-tokens.css' ),
			[],
			BXW_VERSION
		);
		wp_register_style(
			'bxw-assistant',
			self::asset_url( 'assets/css/bxw-assistant.css' ),
			[ 'bxw-tokens' ],
			BXW_VERSION
		);
		wp_register_style(
			'bxw-dokan',
			self::asset_url( 'assets/css/bxw-dokan.css' ),
			[ 'bxw-tokens' ],
			BXW_VERSION
		);

		wp_register_script(
			'bxw-assistant',
			self::asset_url( 'assets/js/bxw-assistant.js' ),
			[],
			BXW_VERSION,
			true
		);
		wp_register_script(
			'bxw-dokan',
			self::asset_url( 'assets/js/bxw-dokan.js' ),
			[],
			BXW_VERSION,
			true
		);
	}

	public function register_admin_assets() {
		wp_register_style(
			'bxw-tokens',
			self::asset_url( 'assets/css/bxw-tokens.css' ),
			[],
			BXW_VERSION
		);
		wp_register_style(
			'bxw-admin',
			self::asset_url( 'assets/css/bxw-admin.css' ),
			[ 'bxw-tokens' ],
			BXW_VERSION
		);
		wp_register_script(
			'bxw-admin',
			self::asset_url( 'assets/js/bxw-admin.js' ),
			[],
			BXW_VERSION,
			true
		);
	}
}

BALLX_WatBot_Connect::instance();
/* ===== FIM BLOCO 4 — CLASSE PRINCIPAL (END BLOCK 4) ===== */
