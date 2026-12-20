<?php
/**
 * Operational logger writing safely to WooCommerce > Status > Logs (source: ballx-watbot).
 * Origin: Modeled directly on BALLX Sócio v3.7.1 class-ballx-socio-log.php.
 * Security rule: Observer-only (never throws), masks tokens/keys/secrets/passwords.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Logger {

    const SOURCE = 'ballx-watbot';

    public static function init() {
        // Reserved for future audit hooks.
    }

    /* =====================================================================
     * INÍCIO BLOCO 1 — ESCRITA SEGURA (START BLOCK 1 — SAFE WRITE)
     * ===================================================================== */
    public static function write($event, $message = '', $context = [], $level = 'info') {
        try {
            if (!function_exists('wc_get_logger')) {
                return;
            }

            $allowed = ['debug', 'info', 'notice', 'warning', 'error', 'critical'];
            if (!in_array($level, $allowed, true)) {
                $level = 'info';
            }

            $mode = class_exists('BXW_Settings') ? BXW_Settings::get('log_level', 'normal') : 'normal';
            if ($mode === 'off') {
                return;
            }
            if ($mode !== 'debug' && $level === 'debug') {
                return;
            }

            $line = '[' . sanitize_key((string) $event) . '] ' . (string) $message;

            if (!empty($context) && is_array($context)) {
                $json = wp_json_encode(self::mask($context));
                if ($json !== false) {
                    $line .= ' | ' . $json;
                }
            }

            wc_get_logger()->log($level, $line, ['source' => self::SOURCE]);
        } catch (\Throwable $e) {
            return;
        }
    }

    private static function mask($data) {
        $blocked = [
            'token',
            'access_token',
            'refresh_token',
            'api_key',
            'partner_api_key',
            'bot_api_key',
            'webhook_secret',
            'secret',
            'password',
            'authorization',
            'x-partner-api-key',
            'x-ballx-bot-key',
            'cvv',
            'security_code',
            'card_number',
        ];
        $out = [];
        foreach ($data as $key => $value) {
            if (in_array(strtolower((string) $key), $blocked, true)) {
                $out[$key] = '***';
            } elseif (is_array($value)) {
                $out[$key] = self::mask($value);
            } else {
                $out[$key] = $value;
            }
        }
        return $out;
    }
    /* ===== FIM BLOCO 1 — ESCRITA SEGURA (END BLOCK 1) ===== */
}
