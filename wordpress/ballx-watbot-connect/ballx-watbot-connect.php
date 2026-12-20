<?php
/**
 * Plugin Name:       BALLX WatBot Connect
 * Plugin URI:        https://watbot.selltechindproductions.in/
 * Description:       Official bridge between ballx.store (WordPress/WooCommerce/Dokan) and WatBot by Sell Tech IND. Productions. Adds Assistente BALLX floating AI chat, one-click Connect WatBot SSO & WhatsApp onboarding, WP Admin FAQ training, read-only Bot Data REST API, and Repasse Sell Tech ledger.
 * Version:           1.0.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            Sell Tech IND. Productions × BALLX
 * Author URI:        https://selltechindproductions.in/
 * Text Domain:       ballx-watbot-connect
 * Domain Path:       /languages
 */

/**
 * Main plugin bootstrap file.
 * Origin: Modeled on BALLX Parceiros v1.2.4 main file + BALLX Sócio v3.7.1 guards.
 * Security rule: Does no work outside hooks; registers assets locally (zero CDN).
 */

if (!defined('ABSPATH')) {
    exit;
}

/* =====================================================================
 * INÍCIO BLOCO 1 — CONSTANTES (START BLOCK 1 — CONSTANTS)
 * Fixed plugin paths, version, and single-source-of-truth identifiers.
 * ===================================================================== */
define('BXW_VERSION', '1.0.0'); // 1.0.0: Initial release for teste.ballx.store validation
define('BXW_FILE', __FILE__);
define('BXW_PATH', plugin_dir_path(__FILE__));
define('BXW_URL', plugin_dir_url(__FILE__));
define('BXW_REST_NS', 'ballx-watbot/v1');
/* ===== FIM BLOCO 1 — CONSTANTES (END BLOCK 1) ===== */


/* =====================================================================
 * INÍCIO BLOCO 2 — INCLUDES (START BLOCK 2 — GROUPED INCLUDES)
 * Base template classes, core API/webhooks, public widget, Dokan & Admin.
 * ===================================================================== */
// Base (Parceiros / Sócio template pattern)
require_once BXW_PATH . 'includes/class-bxw-activator.php';
require_once BXW_PATH . 'includes/class-bxw-deactivator.php';
require_once BXW_PATH . 'includes/class-bxw-utils.php';
require_once BXW_PATH . 'includes/class-bxw-settings.php';
require_once BXW_PATH . 'includes/class-bxw-logger.php';

// Core integration bridge — 1.0.0
require_once BXW_PATH . 'includes/class-bxw-api-client.php';
require_once BXW_PATH . 'includes/class-bxw-webhook-receiver.php';
require_once BXW_PATH . 'includes/class-bxw-bot-data-api.php';

// Public Assistente BALLX widget + resilient proxy — 1.0.0
require_once BXW_PATH . 'includes/class-bxw-assistant-widget.php';

// Merchant one-click Connect WatBot + Dokan "WhatsApp Pro" tab — 1.0.0
require_once BXW_PATH . 'includes/class-bxw-dokan-panel.php';

// WordPress Admin panel & Repasse Sell Tech restricted view — 1.0.0
require_once BXW_PATH . 'includes/class-bxw-admin.php';
/* ===== FIM BLOCO 2 — INCLUDES (END BLOCK 2) ===== */


/* =====================================================================
 * INÍCIO BLOCO 3 — ATIVAÇÃO E DESATIVAÇÃO (START BLOCK 3 — LIFECYCLE)
 * ===================================================================== */
register_activation_hook(__FILE__, ['BXW_Activator', 'activate']);
register_deactivation_hook(__FILE__, ['BXW_Deactivator', 'deactivate']);
/* ===== FIM BLOCO 3 — ATIVAÇÃO E DESATIVAÇÃO (END BLOCK 3) ===== */


/* =====================================================================
 * INÍCIO BLOCO 4 — CLASSE PRINCIPAL (START BLOCK 4 — SINGLETON MAIN)
 * Initializes every module safely and announces ballx_watbot_loaded.
 * ===================================================================== */
final class BALLX_WatBot_Connect {

    private static $instance = null;

    public static function instance() {
        if (self::$instance === null) {
            self::$instance = new self();
        }

        return self::$instance;
    }

    private function __construct() {
        add_filter('cron_schedules', [$this, 'register_cron_schedules']);
        add_action('plugins_loaded', [$this, 'load_textdomain']);
        add_action('plugins_loaded', [$this, 'bootstrap'], 20);

        // Priority 5: register local CSS/JS handles before modules enqueue them
        add_action('wp_enqueue_scripts', [$this, 'register_public_assets'], 5);
        add_action('admin_enqueue_scripts', [$this, 'register_admin_assets'], 5);
    }

    /**
     * Registers the every_5_minutes schedule matching cPanel cron on ballx.store.
     */
    public function register_cron_schedules($schedules) {
        if (!isset($schedules['every_5_minutes'])) {
            $schedules['every_5_minutes'] = [
                'interval' => 300,
                'display'  => 'Every 5 Minutes (BALLX WatBot)',
            ];
        }
        return $schedules;
    }

    public function load_textdomain() {
        load_plugin_textdomain(
            'ballx-watbot-connect',
            false,
            dirname(plugin_basename(BXW_FILE)) . '/languages'
        );
    }

    public function bootstrap() {
        $modules = [
            'BXW_Settings',
            'BXW_Logger',
            'BXW_Webhook_Receiver',
            'BXW_Bot_Data_Api',
            'BXW_Assistant_Widget',
            'BXW_Dokan_Panel',
            'BXW_Admin',
        ];

        foreach ($modules as $class) {
            if (class_exists($class) && is_callable([$class, 'init'])) {
                try {
                    call_user_func([$class, 'init']);
                } catch (\Throwable $e) {
                    if (class_exists('BXW_Logger')) {
                        BXW_Logger::write('bootstrap_error', $class . ': ' . $e->getMessage(), [], 'error');
                    }
                }
            }
        }

        // Cron maintenance hook (no-op unless scheduled handlers listen)
        add_action('bxw_cron_event', [$this, 'run_cron_tick']);

        do_action('ballx_watbot_loaded');
    }

    public function run_cron_tick() {
        try {
            do_action('ballx_watbot_cron_tick');
        } catch (\Throwable $e) {
            BXW_Logger::write('cron_error', $e->getMessage(), [], 'error');
        }
    }

    public function register_public_assets() {
        wp_register_style(
            'bxw-tokens',
            BXW_URL . 'assets/css/bxw-tokens.css',
            [],
            BXW_VERSION
        );
        wp_register_style(
            'bxw-assistant',
            BXW_URL . 'assets/css/bxw-assistant.css',
            ['bxw-tokens'],
            BXW_VERSION
        );
        wp_register_style(
            'bxw-dokan',
            BXW_URL . 'assets/css/bxw-dokan.css',
            ['bxw-tokens'],
            BXW_VERSION
        );

        wp_register_script(
            'bxw-assistant',
            BXW_URL . 'assets/js/bxw-assistant.js',
            [],
            BXW_VERSION,
            true
        );
        wp_register_script(
            'bxw-dokan',
            BXW_URL . 'assets/js/bxw-dokan.js',
            [],
            BXW_VERSION,
            true
        );
    }

    public function register_admin_assets() {
        wp_register_style(
            'bxw-tokens',
            BXW_URL . 'assets/css/bxw-tokens.css',
            [],
            BXW_VERSION
        );
        wp_register_style(
            'bxw-admin',
            BXW_URL . 'assets/css/bxw-admin.css',
            ['bxw-tokens'],
            BXW_VERSION
        );
        wp_register_script(
            'bxw-admin',
            BXW_URL . 'assets/js/bxw-admin.js',
            [],
            BXW_VERSION,
            true
        );
    }
}

BALLX_WatBot_Connect::instance();
/* ===== FIM BLOCO 4 — CLASSE PRINCIPAL (END BLOCK 4) ===== */
