<?php
/**
 * Deactivation handler: clears scheduled WP-Cron and flushes rewrite rules.
 * Origin: Modeled on BALLX Parceiros BXP_Deactivator.
 * Security rule: Never deletes merchant records, tables, or settings.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Deactivator {

    /* =====================================================================
     * INÍCIO BLOCO 1 — DESATIVAÇÃO (START BLOCK 1 — DEACTIVATE)
     * ===================================================================== */
    public static function deactivate() {
        wp_clear_scheduled_hook('bxw_cron_event');
        flush_rewrite_rules(false);
    }
    /* ===== FIM BLOCO 1 — DESATIVAÇÃO (END BLOCK 1) ===== */
}
