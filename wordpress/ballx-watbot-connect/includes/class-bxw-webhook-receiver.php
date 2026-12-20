<?php
/**
 * Inbound webhook receiver from WatBot -> BALLX WordPress.
 * Endpoint: POST /wp-json/ballx-watbot/v1/webhook
 * Security rule: Verifies X-WatBot-Signature (HMAC-SHA256 t=<unix>,v1=<hex>)
 * and deduplicates deliveries by X-WatBot-Delivery-Id.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Webhook_Receiver {

    /* =====================================================================
     * INÍCIO BLOCO 1 — REGISTRO DA ROTA (START BLOCK 1 — ROUTE REGISTRATION)
     * ===================================================================== */
    public static function init() {
        add_action('rest_api_init', [__CLASS__, 'register_routes']);
    }

    public static function register_routes() {
        register_rest_route(BXW_REST_NS, '/webhook', [
            'methods'             => 'POST',
            'callback'            => [__CLASS__, 'handle_webhook'],
            'permission_callback' => '__return_true', // HMAC verified inside handler
        ]);
    }
    /* ===== FIM BLOCO 1 — REGISTRO DA ROTA (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — VALIDAÇÃO E PROCESSAMENTO (START BLOCK 2 — HANDLER)
     * ===================================================================== */
    public static function handle_webhook(WP_REST_Request $request) {
        $raw_body = (string) $request->get_body();
        $signature = (string) $request->get_header('x-watbot-signature');
        $delivery_id = sanitize_text_field((string) $request->get_header('x-watbot-delivery-id'));
        $secret = trim((string) BXW_Settings::get('webhook_secret', ''));

        if ($secret === '') {
            BXW_Logger::write('webhook_reject', 'Webhook secret not configured.', [], 'warning');
            return new WP_REST_Response(['error' => 'Webhook secret not configured.'], 503);
        }

        if (!BXW_Utils::verify_watbot_hmac($raw_body, $signature, $secret, 300)) {
            BXW_Logger::write('webhook_invalid_sig', 'Rejected invalid HMAC signature.', ['delivery_id' => $delivery_id], 'warning');
            return new WP_REST_Response(['error' => 'Invalid signature.'], 401);
        }

        $payload = json_decode($raw_body, true);
        if (!is_array($payload)) {
            return new WP_REST_Response(['error' => 'Invalid JSON payload.'], 400);
        }

        if ($delivery_id === '' && !empty($payload['delivery_id'])) {
            $delivery_id = sanitize_text_field((string) $payload['delivery_id']);
        }
        if ($delivery_id === '') {
            $delivery_id = 'wh_' . md5($raw_body);
        }

        $event_type = sanitize_text_field((string) ($payload['event'] ?? $request->get_header('x-watbot-event')));
        $account_id = sanitize_text_field((string) ($payload['account_id'] ?? ''));
        $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];

        // Deduplicate replay deliveries cleanly
        global $wpdb;
        $table = BXW_Activator::webhook_events_table();
        $existing = $wpdb->get_var(
            $wpdb->prepare("SELECT id FROM {$table} WHERE delivery_id = %s LIMIT 1", $delivery_id)
        );
        if ($existing) {
            return new WP_REST_Response(['received' => true, 'duplicate' => true], 200);
        }

        $wpdb->insert($table, [
            'delivery_id' => $delivery_id,
            'event_type'  => $event_type,
            'account_id'  => $account_id !== '' ? $account_id : null,
            'payload'     => wp_json_encode($payload),
            'status'      => 'processed',
            'received_at' => current_time('mysql'),
        ]);

        self::apply_event_state($event_type, $account_id, $data);

        BXW_Logger::write('webhook_received', $event_type, ['delivery_id' => $delivery_id, 'account_id' => $account_id], 'info');

        return new WP_REST_Response(['received' => true, 'event' => $event_type], 200);
    }

    private static function apply_event_state($event_type, $account_id, $data) {
        global $wpdb;
        $merchants = BXW_Activator::merchants_table();
        $ext_id = sanitize_text_field((string) ($data['external_merchant_id'] ?? ''));
        $now = current_time('mysql');

        switch ($event_type) {
            case 'merchant.whatsapp_connected':
                $phone = sanitize_text_field((string) ($data['display_phone_number'] ?? $data['phone'] ?? ''));
                if ($ext_id !== '') {
                    $wpdb->update(
                        $merchants,
                        ['whatsapp_connected' => 1, 'display_phone' => $phone, 'updated_at' => $now],
                        ['external_merchant_id' => $ext_id]
                    );
                } elseif ($account_id !== '') {
                    $wpdb->update(
                        $merchants,
                        ['whatsapp_connected' => 1, 'display_phone' => $phone, 'updated_at' => $now],
                        ['watbot_account_id' => $account_id]
                    );
                }
                do_action('ballx_watbot_whatsapp_connected', $ext_id, $account_id, $data);
                break;

            case 'merchant.whatsapp_disconnected':
                if ($ext_id !== '') {
                    $wpdb->update(
                        $merchants,
                        ['whatsapp_connected' => 0, 'updated_at' => $now],
                        ['external_merchant_id' => $ext_id]
                    );
                } elseif ($account_id !== '') {
                    $wpdb->update(
                        $merchants,
                        ['whatsapp_connected' => 0, 'updated_at' => $now],
                        ['watbot_account_id' => $account_id]
                    );
                }
                do_action('ballx_watbot_whatsapp_disconnected', $ext_id, $account_id, $data);
                break;

            case 'usage.threshold_90':
            case 'usage.exhausted':
                $used = isset($data['used']) ? (int) $data['used'] : 0;
                $limit = isset($data['limit']) ? (int) $data['limit'] : 0;
                if ($ext_id !== '') {
                    $wpdb->update(
                        $merchants,
                        ['ai_replies_used' => $used, 'ai_monthly_limit' => $limit, 'updated_at' => $now],
                        ['external_merchant_id' => $ext_id]
                    );
                }
                do_action('ballx_watbot_usage_threshold', $event_type, $ext_id, $data);
                break;

            case 'lead.created':
                do_action('ballx_watbot_lead_created', $ext_id, $account_id, $data);
                break;

            case 'service.incident':
                BXW_Logger::write('service_incident', 'WatBot incident webhook received.', $data, 'warning');
                do_action('ballx_watbot_service_incident', $data);
                break;
        }
    }
    /* ===== FIM BLOCO 2 — VALIDAÇÃO E PROCESSAMENTO (END BLOCK 2) ===== */
}
