<?php
/**
 * Activation handler: creates database tables, schedules WP-Cron,
 * seeds default settings, grants restricted payout capability, and flushes URLs.
 * Origin: Modeled on BALLX Parceiros BXP_Activator + BALLX Rifa Raffle_DB.
 * Security rule: Uses dbDelta and never overwrites existing merchant data.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Activator {

    /* =====================================================================
     * INÍCIO BLOCO 1 — NOMES DE TABELAS (START BLOCK 1 — TABLE NAMES)
     * ===================================================================== */
    public static function merchants_table() {
        global $wpdb;
        return $wpdb->prefix . 'bxw_merchants';
    }

    public static function webhook_events_table() {
        global $wpdb;
        return $wpdb->prefix . 'bxw_webhook_events';
    }

    public static function payout_ledger_table() {
        global $wpdb;
        return $wpdb->prefix . 'bxw_payout_ledger';
    }
    /* ===== FIM BLOCO 1 — NOMES DE TABELAS (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — ATIVAÇÃO (START BLOCK 2 — ACTIVATE)
     * ===================================================================== */
    public static function activate() {
        self::create_tables();
        self::seed_defaults();
        self::grant_capabilities();
        self::schedule_cron();

        update_option('bxw_installed_version', BXW_VERSION);
        flush_rewrite_rules(false);
    }

    private static function create_tables() {
        global $wpdb;
        $charset_collate = $wpdb->get_charset_collate();
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        $merchants = self::merchants_table();
        $sql_merchants = "CREATE TABLE {$merchants} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            wp_user_id BIGINT UNSIGNED NOT NULL,
            external_merchant_id VARCHAR(120) NOT NULL,
            watbot_account_id VARCHAR(64) NULL,
            business_name VARCHAR(191) NOT NULL,
            email VARCHAR(191) NOT NULL,
            plan VARCHAR(50) NOT NULL DEFAULT 'founders',
            status VARCHAR(30) NOT NULL DEFAULT 'active',
            whatsapp_connected TINYINT(1) NOT NULL DEFAULT 0,
            display_phone VARCHAR(40) NULL,
            ai_monthly_limit INT UNSIGNED NULL,
            ai_replies_used INT UNSIGNED NOT NULL DEFAULT 0,
            last_sso_at DATETIME NULL,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_external_merchant (external_merchant_id),
            KEY idx_wp_user (wp_user_id),
            KEY idx_watbot_account (watbot_account_id)
        ) {$charset_collate};";
        dbDelta($sql_merchants);

        $webhooks = self::webhook_events_table();
        $sql_webhooks = "CREATE TABLE {$webhooks} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            delivery_id VARCHAR(120) NOT NULL,
            event_type VARCHAR(80) NOT NULL,
            account_id VARCHAR(64) NULL,
            payload LONGTEXT NULL,
            status VARCHAR(30) NOT NULL DEFAULT 'processed',
            received_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_delivery_id (delivery_id),
            KEY idx_event_type (event_type)
        ) {$charset_collate};";
        dbDelta($sql_webhooks);

        $payouts = self::payout_ledger_table();
        $sql_payouts = "CREATE TABLE {$payouts} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            period_month CHAR(7) NOT NULL,
            wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
            external_merchant_id VARCHAR(120) NOT NULL DEFAULT '',
            entry_type VARCHAR(40) NOT NULL DEFAULT 'subscription',
            order_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
            gross_brl DECIMAL(12,2) NOT NULL DEFAULT 0.00,
            sell_tech_share_brl DECIMAL(12,2) NOT NULL DEFAULT 0.00,
            ballx_share_brl DECIMAL(12,2) NOT NULL DEFAULT 0.00,
            actual_ai_cost_usd DECIMAL(12,4) NOT NULL DEFAULT 0.0000,
            status VARCHAR(30) NOT NULL DEFAULT 'pending',
            notes VARCHAR(255) NULL,
            created_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            KEY idx_period_month (period_month),
            KEY idx_status (status)
        ) {$charset_collate};";
        dbDelta($sql_payouts);
    }

    private static function seed_defaults() {
        if (get_option('bxw_settings') === false && class_exists('BXW_Settings')) {
            update_option('bxw_settings', BXW_Settings::get_defaults());
        }
    }

    private static function grant_capabilities() {
        $admin = get_role('administrator');
        if ($admin && !$admin->has_cap('bxw_view_payout')) {
            $admin->add_cap('bxw_view_payout');
        }
    }

    private static function schedule_cron() {
        if (!wp_next_scheduled('bxw_cron_event')) {
            wp_schedule_event(time() + 60, 'every_5_minutes', 'bxw_cron_event');
        }
    }
    /* ===== FIM BLOCO 2 — ATIVAÇÃO (END BLOCK 2) ===== */
}
