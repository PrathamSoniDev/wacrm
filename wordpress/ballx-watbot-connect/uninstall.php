<?php
/**
 * Conservative uninstall handler for BALLX WatBot Connect.
 * Origin: Modeled on BALLX Parceiros uninstall.php.
 * Security rule: Removes ONLY options, scheduled cron, and bxw_ transients.
 * NEVER drops merchant tables, webhook audit logs, or payout history.
 */

if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

/* =====================================================================
 * INÍCIO BLOCO 1 — CONFIGURAÇÕES E TRAVAS (START BLOCK 1 — OPTIONS)
 * ===================================================================== */
delete_option('bxw_settings');
delete_option('bxw_installed_version');
delete_option('bxw_dokan_rewrite_ver');
/* ===== FIM BLOCO 1 — CONFIGURAÇÕES E TRAVAS (END BLOCK 1) ===== */


/* =====================================================================
 * INÍCIO BLOCO 2 — CRON (START BLOCK 2 — CLEAR CRON)
 * ===================================================================== */
wp_clear_scheduled_hook('bxw_cron_event');
/* ===== FIM BLOCO 2 — CRON (END BLOCK 2) ===== */


/* =====================================================================
 * INÍCIO BLOCO 3 — TRANSIENTS (START BLOCK 3 — RATE LIMIT CACHE)
 * ===================================================================== */
global $wpdb;

$wpdb->query(
    $wpdb->prepare(
        "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s",
        $wpdb->esc_like('_transient_bxw_') . '%',
        $wpdb->esc_like('_transient_timeout_bxw_') . '%'
    )
);
/* ===== FIM BLOCO 3 — TRANSIENTS (END BLOCK 3) ===== */
