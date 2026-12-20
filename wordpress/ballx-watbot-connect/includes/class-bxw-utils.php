<?php
/**
 * Shared utility helpers (phone normalization, HMAC verification, rate limit, formatting).
 * Origin: New for BALLX WatBot Connect v1.0.0; mirrors WatBot's X-WatBot-Signature scheme.
 * Security rule: Uses constant-time hash_equals() for all secrets and signatures.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Utils {

    /* =====================================================================
     * INÍCIO BLOCO 1 — TELEFONE E MOEDA (START BLOCK 1 — PHONE & CURRENCY)
     * ===================================================================== */
    public static function normalize_phone($phone) {
        if (!is_string($phone) && !is_numeric($phone)) {
            return '';
        }
        return preg_replace('/\D+/', '', (string) $phone);
    }

    /**
     * Reads the logged-in user's verified billing/store phone (read-only).
     * Never reads phone numbers from untrusted chat message text.
     */
    public static function get_user_verified_phone($user_id) {
        $user_id = (int) $user_id;
        if ($user_id <= 0) {
            return '';
        }

        $billing = get_user_meta($user_id, 'billing_phone', true);
        $clean = self::normalize_phone($billing);
        if (strlen($clean) >= 8) {
            return $clean;
        }

        if (function_exists('dokan_get_store_info')) {
            try {
                $info = dokan_get_store_info($user_id);
                if (is_array($info) && !empty($info['phone'])) {
                    $store_clean = self::normalize_phone($info['phone']);
                    if (strlen($store_clean) >= 8) {
                        return $store_clean;
                    }
                }
            } catch (\Throwable $e) {
                return '';
            }
        }

        return '';
    }

    public static function format_brl($amount) {
        $num = is_numeric($amount) ? (float) $amount : 0.0;
        return 'R$ ' . number_format($num, 2, ',', '.');
    }

    public static function mask_secret($value) {
        $str = is_string($value) ? trim($value) : '';
        if ($str === '') {
            return '';
        }
        $len = strlen($str);
        if ($len <= 6) {
            return str_repeat('*', $len);
        }
        return substr($str, 0, 3) . str_repeat('*', min(12, $len - 6)) . substr($str, -3);
    }
    /* ===== FIM BLOCO 1 — TELEFONE E MOEDA (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — SEGURANÇA HMAC E RATE LIMIT (START BLOCK 2 — SECURITY)
     * Matches WatBot's Stripe-style header: "t=<unix>,v1=<hex_hmac_sha256>".
     * ===================================================================== */
    public static function verify_watbot_hmac($raw_body, $signature_header, $secret, $tolerance_sec = 300) {
        if (!is_string($secret) || trim($secret) === '') {
            return false;
        }
        if (!is_string($signature_header) || trim($signature_header) === '') {
            return false;
        }

        $parts = explode(',', $signature_header);
        $timestamp = null;
        $signatures = [];

        foreach ($parts as $part) {
            $kv = explode('=', trim($part), 2);
            if (count($kv) !== 2) {
                continue;
            }
            $k = trim($kv[0]);
            $v = trim($kv[1]);
            if ($k === 't' && ctype_digit($v)) {
                $timestamp = (int) $v;
            } elseif ($k === 'v1' && $v !== '') {
                $signatures[] = strtolower($v);
            }
        }

        if ($timestamp === null || empty($signatures)) {
            return false;
        }

        if ($tolerance_sec > 0 && abs(time() - $timestamp) > $tolerance_sec) {
            return false;
        }

        $signed_payload = $timestamp . '.' . (string) $raw_body;
        $expected = strtolower(hash_hmac('sha256', $signed_payload, trim($secret)));

        foreach ($signatures as $candidate) {
            if (hash_equals($expected, $candidate)) {
                return true;
            }
        }

        return false;
    }

    public static function constant_time_equals($presented, $expected) {
        if (!is_string($presented) || !is_string($expected)) {
            return false;
        }
        $p = trim($presented);
        $e = trim($expected);
        if ($p === '' || $e === '') {
            return false;
        }
        return hash_equals($e, $p);
    }

    public static function client_ip() {
        $candidates = [
            $_SERVER['HTTP_CF_CONNECTING_IP'] ?? '',
            $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '',
            $_SERVER['REMOTE_ADDR'] ?? '',
        ];
        foreach ($candidates as $raw) {
            if (!is_string($raw) || trim($raw) === '') {
                continue;
            }
            $first = trim(explode(',', $raw)[0]);
            if (filter_var($first, FILTER_VALIDATE_IP)) {
                return $first;
            }
        }
        return 'unknown';
    }

    public static function check_rate_limit($bucket_key, $max_requests, $window_seconds = 60) {
        $key = 'bxw_rl_' . md5((string) $bucket_key);
        $count = (int) get_transient($key);
        if ($count >= (int) $max_requests) {
            return false;
        }
        set_transient($key, $count + 1, max(1, (int) $window_seconds));
        return true;
    }

    /**
     * Clears any stray PHP output buffers before returning strict JSON responses
     * so theme/plugin notices never break chat or REST JSON parsing.
     */
    public static function clean_output_buffers() {
        while (ob_get_level() > 0) {
            @ob_end_clean();
        }
    }
    /* ===== FIM BLOCO 2 — SEGURANÇA HMAC E RATE LIMIT (END BLOCK 2) ===== */
}
