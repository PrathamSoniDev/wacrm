<?php
/**
 * Outbound REST API client for WatBot Partner API v1.
 * Origin: New for BALLX WatBot Connect v1.0.0.
 * Security rule: Reads X-Partner-Api-Key from Settings only, uses HTTPS when configured,
 * attaches Idempotency-Key on mutating requests, and never logs API keys or passwords.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_API_Client {

    /* =====================================================================
     * INÍCIO BLOCO 1 — REQUISIÇÃO BASE (START BLOCK 1 — BASE HTTP CALL)
     * ===================================================================== */
    public static function is_configured() {
        $base = trim((string) BXW_Settings::get('api_base_url', ''));
        $key = trim((string) BXW_Settings::get('partner_api_key', ''));
        return $base !== '' && $key !== '';
    }

    public static function request($method, $path, $body = null, $idempotency_key = '', $timeout = 20) {
        $base = rtrim(trim((string) BXW_Settings::get('api_base_url', '')), '/');
        $key = trim((string) BXW_Settings::get('partner_api_key', ''));

        if ($base === '' || $key === '') {
            return new WP_Error(
                'bxw_not_configured',
                'WatBot API URL or Partner API Key is not configured in BALLX WatBot settings.'
            );
        }

        $url = $base . '/' . ltrim((string) $path, '/');
        $headers = [
            'X-Partner-Api-Key' => $key,
            'Accept'            => 'application/json',
        ];

        $args = [
            'method'  => strtoupper((string) $method),
            'headers' => $headers,
            'timeout' => max(5, (int) $timeout),
        ];

        if ($idempotency_key !== '') {
            $args['headers']['Idempotency-Key'] = sanitize_text_field($idempotency_key);
        }

        if ($body !== null) {
            $args['headers']['Content-Type'] = 'application/json; charset=utf-8';
            $args['body'] = wp_json_encode($body);
        }

        BXW_Logger::write(
            'api_request',
            $args['method'] . ' ' . $path,
            ['idempotency_key' => $idempotency_key],
            'debug'
        );

        $response = wp_remote_request($url, $args);

        if (is_wp_error($response)) {
            BXW_Logger::write('api_error', $args['method'] . ' ' . $path . ' — ' . $response->get_error_message(), [], 'error');
            return $response;
        }

        $status = (int) wp_remote_retrieve_response_code($response);
        $raw = (string) wp_remote_retrieve_body($response);
        $decoded = json_decode($raw, true);

        if ($status < 200 || $status >= 300) {
            $msg = is_array($decoded) && !empty($decoded['error'])
                ? (string) $decoded['error']
                : ('HTTP ' . $status);
            BXW_Logger::write('api_http_error', $args['method'] . ' ' . $path . ' -> ' . $status, ['error' => $msg], 'warning');
            return new WP_Error('bxw_api_error', $msg, ['status' => $status, 'body' => $decoded]);
        }

        return is_array($decoded) ? $decoded : [];
    }
    /* ===== FIM BLOCO 1 — REQUISIÇÃO BASE (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — MÉTODOS DE PARCERIA (START BLOCK 2 — PARTNER METHODS)
     * ===================================================================== */
    public static function connect_merchant($payload, $idempotency_key = '') {
        return self::request('POST', '/api/partner/v1/connect', $payload, $idempotency_key, 25);
    }

    public static function provision_merchant($payload, $idempotency_key = '') {
        return self::request('POST', '/api/partner/v1/merchants', $payload, $idempotency_key, 25);
    }

    public static function create_sso_link($merchant_id, $redirect_path = '/dashboard') {
        return self::request(
            'POST',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/sso',
            ['redirect_path' => (string) $redirect_path],
            '',
            15
        );
    }

    public static function create_embedded_signup_link($merchant_id, $return_url = '', $coexistence_default = true) {
        return self::request(
            'POST',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/embedded-signup',
            [
                'return_url'          => (string) $return_url,
                'coexistence_default' => (bool) $coexistence_default,
            ],
            '',
            15
        );
    }

    public static function get_usage($merchant_id) {
        return self::request(
            'GET',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/usage',
            null,
            '',
            12
        );
    }

    public static function get_leads($merchant_id) {
        return self::request(
            'GET',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/leads',
            null,
            '',
            12
        );
    }

    public static function send_webchat_message($payload) {
        return self::request('POST', '/api/partner/v1/webchat/messages', $payload, '', 25);
    }
    /* ===== FIM BLOCO 2 — MÉTODOS DE PARCERIA (END BLOCK 2) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 3 — BASE DE CONHECIMENTO / FAQ (START BLOCK 3 — KNOWLEDGE)
     * Syncs WordPress Admin FAQ entries directly with WatBot Gemini RAG.
     * ===================================================================== */
    public static function list_knowledge($merchant_id) {
        return self::request(
            'GET',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/knowledge',
            null,
            '',
            12
        );
    }

    public static function create_knowledge($merchant_id, $title, $content, $idempotency_key = '') {
        return self::request(
            'POST',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/knowledge',
            [
                'title'   => (string) $title,
                'content' => (string) $content,
            ],
            $idempotency_key,
            25
        );
    }

    public static function update_knowledge($merchant_id, $doc_id, $fields) {
        return self::request(
            'PATCH',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/knowledge/' . rawurlencode((string) $doc_id),
            $fields,
            '',
            25
        );
    }

    public static function delete_knowledge($merchant_id, $doc_id) {
        return self::request(
            'DELETE',
            '/api/partner/v1/merchants/' . rawurlencode((string) $merchant_id) . '/knowledge/' . rawurlencode((string) $doc_id),
            null,
            '',
            15
        );
    }
    /* ===== FIM BLOCO 3 — BASE DE CONHECIMENTO / FAQ (END BLOCK 3) ===== */
}
