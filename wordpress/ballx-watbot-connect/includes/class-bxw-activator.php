<?php
/**
 * Activation, upgrade, and Multisite handler: creates DB tables, schedules
 * native hourly WP-Cron, seeds defaults, registers custom capabilities
 * (bxw_manage_watbot, bxw_view_payout), and flushes rewrite rules cleanly.
 * Origin: Modeled on BALLX Parceiros BXP_Activator + BALLX Rifa Raffle_DB.
 * Security rule: Uses dbDelta and never overwrites existing merchant data or keys.
 */

if ( ! defined( 'ABSPATH' ) ) {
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
	 * INÍCIO BLOCO 2 — ATIVAÇÃO, UPGRADE E MULTISITE (START BLOCK 2)
	 * ===================================================================== */
	public static function activate() {
		self::create_tables();
		self::seed_defaults();
		self::grant_capabilities();
		self::schedule_cron();

		if ( class_exists( 'BXW_Portal' ) ) {
			BXW_Portal::register_account_endpoint();
		}
		update_option( 'bxw_installed_version', BXW_VERSION );
		flush_rewrite_rules( false );
	}

	/**
	 * Safe in-place upgrade hook so replacing v1.0.0 with v2.0.0 preserves
	 * all saved API keys/tables while registering new caps, hourly cron,
	 * and flushing rewrite rules for the WooCommerce Minha Conta endpoint.
	 */
	public static function maybe_upgrade() {
		$installed = (string) get_option( 'bxw_installed_version', '' );
		if ( BXW_VERSION === $installed ) {
			return;
		}

		self::create_tables();
		self::seed_defaults();
		self::grant_capabilities();
		self::schedule_cron();

		if ( class_exists( 'BXW_Portal' ) ) {
			BXW_Portal::register_account_endpoint();
		}
		update_option( 'bxw_installed_version', BXW_VERSION );
		flush_rewrite_rules( false );
	}

	/**
	 * Multisite compatibility: provisions tables and defaults on new sites.
	 */
	public static function on_new_site( $new_site ) {
		if ( ! is_object( $new_site ) || empty( $new_site->blog_id ) ) {
			return;
		}
		if ( ! function_exists( 'is_plugin_active_for_network' ) || ! is_plugin_active_for_network( plugin_basename( BXW_FILE ) ) ) {
			return;
		}
		switch_to_blog( (int) $new_site->blog_id );
		self::activate();
		restore_current_blog();
	}

	private static function create_tables() {
		global $wpdb;
		$charset_collate = $wpdb->get_charset_collate();
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$merchants     = self::merchants_table();
		$sql_merchants = "CREATE TABLE {$merchants} (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			wp_user_id BIGINT UNSIGNED NOT NULL,
			external_merchant_id VARCHAR(120) NOT NULL,
			watbot_account_id VARCHAR(64) NULL,
			business_name VARCHAR(191) NOT NULL,
			email VARCHAR(191) NOT NULL,
			plan VARCHAR(50) NOT NULL DEFAULT 'founders',
			billing_mode VARCHAR(20) NOT NULL DEFAULT 'pix_link',
			pilot_locked_until DATETIME NULL,
			bot_api_key VARCHAR(96) NULL,
			external_widget_key VARCHAR(96) NULL,
			status VARCHAR(30) NOT NULL DEFAULT 'active',
			subscription_status VARCHAR(30) NOT NULL DEFAULT 'inactive',
			subscription_expires_at DATETIME NULL,
			last_order_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			whatsapp_connected TINYINT(1) NOT NULL DEFAULT 0,
			display_phone VARCHAR(40) NULL,
			ai_monthly_limit INT UNSIGNED NULL,
			ai_replies_used INT UNSIGNED NOT NULL DEFAULT 0,
			reminder_5d_sent_for DATE NULL,
			reminder_overdue_sent_for DATE NULL,
			reminder_suspended_sent_at DATETIME NULL,
			reminder_reactivation_sent_at DATETIME NULL,
			autopay_retry_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
			autopay_last_attempt_at DATETIME NULL,
			last_sso_at DATETIME NULL,
			created_at DATETIME NOT NULL,
			updated_at DATETIME NOT NULL,
			PRIMARY KEY (id),
			UNIQUE KEY uniq_external_merchant (external_merchant_id),
			KEY idx_wp_user (wp_user_id),
			KEY idx_watbot_account (watbot_account_id),
			KEY idx_bot_api_key (bot_api_key)
		) {$charset_collate};";
		dbDelta( $sql_merchants );

		$webhooks     = self::webhook_events_table();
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
		dbDelta( $sql_webhooks );

		$payouts     = self::payout_ledger_table();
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
		dbDelta( $sql_payouts );
	}

	private static function seed_defaults() {
		if ( false === get_option( 'bxw_settings' ) && class_exists( 'BXW_Settings' ) ) {
			update_option( 'bxw_settings', BXW_Settings::get_defaults() );
		}
	}

	/**
	 * Registers custom plugin capabilities on the Administrator role.
	 * Site admins may also grant bxw_manage_watbot / bxw_view_payout to a
	 * restricted Sell Tech user via Members / User Role Editor.
	 */
	public static function grant_capabilities() {
		$admin = get_role( 'administrator' );
		if ( ! $admin ) {
			return;
		}
		foreach ( [ 'bxw_manage_watbot', 'bxw_view_payout' ] as $cap ) {
			if ( ! $admin->has_cap( $cap ) ) {
				$admin->add_cap( $cap );
			}
		}
	}

	/**
	 * Uses native WordPress hourly schedule (3600s) for performance compliance.
	 * Clears any legacy 300s every_5_minutes event from v1.0.0.
	 */
	private static function schedule_cron() {
		$current = wp_get_schedule( 'bxw_cron_event' );
		if ( false !== $current && 'hourly' !== $current ) {
			wp_clear_scheduled_hook( 'bxw_cron_event' );
		}
		if ( ! wp_next_scheduled( 'bxw_cron_event' ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'hourly', 'bxw_cron_event' );
		}
	}
	/* ===== FIM BLOCO 2 — ATIVAÇÃO, UPGRADE E MULTISITE (END BLOCK 2) ===== */
}
