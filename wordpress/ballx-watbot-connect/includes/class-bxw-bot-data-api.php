<?php
/**
 * Read-only Bot Data REST API called by WatBot's Assistente BALLX backend.
 * Routes under /wp-json/ballx-watbot/v1/:
 *   - GET /order-status?phone=...     (strict verified-phone match)
 *   - GET /raffle-tickets?phone=...   (strict verified-phone match)
 *   - GET /raffle-result              (public winning numbers, zero buyer PII)
 *   - GET /partners?city=...          (read-only ballx_parceiro CPT)
 *   - GET /store-contact?product_id=  (Dokan / _bxp_whatsapp lookup)
 * Security rule: Constant-time bot_api_key authentication; never exposes other buyers' data.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Bot_Data_Api {

    /* =====================================================================
     * INÍCIO BLOCO 1 — REGISTRO DAS ROTAS (START BLOCK 1 — ROUTES)
     * ===================================================================== */
    public static function init() {
        add_action('rest_api_init', [__CLASS__, 'register_routes']);
    }

    public static function register_routes() {
        $routes = [
            '/order-status'   => 'get_order_status',
            '/raffle-tickets' => 'get_raffle_tickets',
            '/raffle-result'  => 'get_raffle_result',
            '/partners'       => 'get_partners',
            '/store-contact'  => 'get_store_contact',
        ];

        foreach ($routes as $path => $handler) {
            register_rest_route(BXW_REST_NS, $path, [
                'methods'             => 'GET',
                'callback'            => [__CLASS__, $handler],
                'permission_callback' => [__CLASS__, 'authorize_request'],
            ]);
        }
    }

    public static function authorize_request(WP_REST_Request $request) {
        $expected = trim((string) BXW_Settings::get('bot_api_key', ''));
        if ($expected === '') {
            return new WP_Error('bxw_bot_key_missing', 'Bot API key is not configured.', ['status' => 503]);
        }

        $header_key = (string) $request->get_header('x-ballx-bot-key');
        $auth_header = (string) $request->get_header('authorization');
        $bearer = '';
        if (stripos($auth_header, 'Bearer ') === 0) {
            $bearer = trim(substr($auth_header, 7));
        }

        $presented = $header_key !== '' ? $header_key : $bearer;
        if (!BXW_Utils::constant_time_equals($presented, $expected)) {
            return new WP_Error('bxw_unauthorized', 'Invalid or missing Bot API key.', ['status' => 401]);
        }

        return true;
    }
    /* ===== FIM BLOCO 1 — REGISTRO DAS ROTAS (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — PEDIDOS E RASTREIO (START BLOCK 2 — ORDER STATUS)
     * Strict buyer-phone lock: returns ONLY orders matching verified phone.
     * ===================================================================== */
    public static function get_order_status(WP_REST_Request $request) {
        if (BXW_Settings::get('bot_mod_order_status', '1') !== '1') {
            return new WP_REST_Response(['enabled' => false, 'orders' => []], 200);
        }

        $phone = BXW_Utils::normalize_phone($request->get_param('phone'));
        if (strlen($phone) < 8) {
            return new WP_REST_Response(['error' => 'Valid verified phone is required.'], 400);
        }

        if (!function_exists('wc_get_orders')) {
            return new WP_REST_Response(['orders' => []], 200);
        }

        try {
            $tracking_key = sanitize_key((string) BXW_Settings::get('tracking_meta_key', '_ballx_tracking_code'));
            if ($tracking_key === '') {
                $tracking_key = '_ballx_tracking_code';
            }

            $recent_orders = wc_get_orders([
                'limit'   => 60,
                'orderby' => 'date',
                'order'   => 'DESC',
                'return'  => 'objects',
            ]);

            $matched = [];
            foreach ($recent_orders as $order) {
                if (!is_object($order) || !method_exists($order, 'get_billing_phone')) {
                    continue;
                }
                $order_phone = BXW_Utils::normalize_phone($order->get_billing_phone());
                if ($order_phone === '' || !self::phones_match($order_phone, $phone)) {
                    continue;
                }

                $tracking = (string) $order->get_meta($tracking_key, true);
                if ($tracking === '') {
                    $tracking = (string) $order->get_meta('_tracking_code', true);
                }

                $date = $order->get_date_created();
                $matched[] = [
                    'order_number'  => $order->get_order_number(),
                    'status'        => $order->get_status(),
                    'status_label'  => function_exists('wc_get_order_status_name')
                        ? wc_get_order_status_name($order->get_status())
                        : $order->get_status(),
                    'total'         => $order->get_total(),
                    'currency'      => $order->get_currency(),
                    'tracking_code' => $tracking !== '' ? $tracking : null,
                    'created_at'    => $date ? $date->date('Y-m-d H:i:s') : null,
                ];

                if (count($matched) >= 5) {
                    break;
                }
            }

            return new WP_REST_Response(['orders' => $matched], 200);
        } catch (\Throwable $e) {
            BXW_Logger::write('bot_order_status_error', $e->getMessage(), [], 'error');
            return new WP_REST_Response(['orders' => []], 200);
        }
    }

    private static function phones_match($a, $b) {
        if ($a === $b) {
            return true;
        }
        // Handle country code prefix differences (e.g. 5511999998888 vs 11999998888)
        $tail_a = strlen($a) >= 10 ? substr($a, -10) : $a;
        $tail_b = strlen($b) >= 10 ? substr($b, -10) : $b;
        return strlen($tail_a) >= 8 && $tail_a === $tail_b;
    }
    /* ===== FIM BLOCO 2 — PEDIDOS E RASTREIO (END BLOCK 2) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 3 — RIFAS E RESULTADOS (START BLOCK 3 — RAFFLES)
     * Safely reads BALLX Rifa tables without throwing if Rifa is inactive.
     * ===================================================================== */
    public static function get_raffle_tickets(WP_REST_Request $request) {
        if (BXW_Settings::get('bot_mod_raffle_tickets', '1') !== '1') {
            return new WP_REST_Response(['enabled' => false, 'tickets' => []], 200);
        }

        $phone = BXW_Utils::normalize_phone($request->get_param('phone'));
        if (strlen($phone) < 8) {
            return new WP_REST_Response(['error' => 'Valid verified phone is required.'], 400);
        }

        global $wpdb;
        $table = $wpdb->prefix . 'ballx_raffle_tickets';
        if (!self::table_exists($table)) {
            return new WP_REST_Response(['tickets' => []], 200);
        }

        try {
            $order_ids = [];
            if (function_exists('wc_get_orders')) {
                $orders = wc_get_orders([
                    'limit'   => 80,
                    'orderby' => 'date',
                    'order'   => 'DESC',
                    'return'  => 'objects',
                ]);
                foreach ($orders as $order) {
                    $op = BXW_Utils::normalize_phone($order->get_billing_phone());
                    if ($op !== '' && self::phones_match($op, $phone)) {
                        $order_ids[] = (int) $order->get_id();
                    }
                }
            }

            if (empty($order_ids)) {
                return new WP_REST_Response(['tickets' => []], 200);
            }

            $placeholders = implode(',', array_fill(0, count($order_ids), '%d'));
            $rows = $wpdb->get_results(
                $wpdb->prepare(
                    "SELECT raffle_id, ticket_number, order_id, created_at FROM {$table} WHERE order_id IN ({$placeholders}) ORDER BY created_at DESC LIMIT 50",
                    $order_ids
                ),
                ARRAY_A
            );

            $tickets = [];
            foreach ((array) $rows as $row) {
                $rid = (int) $row['raffle_id'];
                $tickets[] = [
                    'raffle_id'     => $rid,
                    'raffle_title'  => get_the_title($rid) ?: ('Rifa #' . $rid),
                    'ticket_number' => (string) $row['ticket_number'],
                    'order_id'      => (int) $row['order_id'],
                    'created_at'    => (string) $row['created_at'],
                ];
            }

            return new WP_REST_Response(['tickets' => $tickets], 200);
        } catch (\Throwable $e) {
            BXW_Logger::write('bot_raffle_tickets_error', $e->getMessage(), [], 'error');
            return new WP_REST_Response(['tickets' => []], 200);
        }
    }

    public static function get_raffle_result() {
        if (BXW_Settings::get('bot_mod_raffle_result', '1') !== '1') {
            return new WP_REST_Response(['enabled' => false, 'results' => []], 200);
        }

        global $wpdb;
        $prizes_table = $wpdb->prefix . 'ballx_raffle_prizes';
        $winners_table = $wpdb->prefix . 'ballx_raffle_winners';
        $results = [];

        try {
            if (self::table_exists($prizes_table)) {
                $rows = $wpdb->get_results(
                    "SELECT raffle_id, position, prize_name, winning_ticket, drawn_at FROM {$prizes_table} WHERE winning_ticket IS NOT NULL AND winning_ticket != '' ORDER BY drawn_at DESC LIMIT 15",
                    ARRAY_A
                );
                foreach ((array) $rows as $r) {
                    $rid = (int) $r['raffle_id'];
                    $results[] = [
                        'raffle_id'      => $rid,
                        'raffle_title'   => get_the_title($rid) ?: ('Rifa #' . $rid),
                        'position'       => (int) $r['position'],
                        'prize_name'     => (string) $r['prize_name'],
                        'winning_ticket' => (string) $r['winning_ticket'],
                        'drawn_at'       => (string) $r['drawn_at'],
                    ];
                }
            }

            if (empty($results) && self::table_exists($winners_table)) {
                $rows = $wpdb->get_results(
                    "SELECT raffle_id, winning_ticket, drawn_at FROM {$winners_table} ORDER BY drawn_at DESC LIMIT 15",
                    ARRAY_A
                );
                foreach ((array) $rows as $r) {
                    $rid = (int) $r['raffle_id'];
                    $results[] = [
                        'raffle_id'      => $rid,
                        'raffle_title'   => get_the_title($rid) ?: ('Rifa #' . $rid),
                        'winning_ticket' => (string) $r['winning_ticket'],
                        'drawn_at'       => (string) $r['drawn_at'],
                    ];
                }
            }
        } catch (\Throwable $e) {
            BXW_Logger::write('bot_raffle_result_error', $e->getMessage(), [], 'error');
        }

        return new WP_REST_Response(['results' => $results], 200);
    }

    private static function table_exists($table_name) {
        global $wpdb;
        $found = $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $table_name));
        return $found === $table_name;
    }
    /* ===== FIM BLOCO 3 — RIFAS E RESULTADOS (END BLOCK 3) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 4 — PARCEIROS E CONTATO DA LOJA (START BLOCK 4 — PARTNERS)
     * Strictly read-only access to ballx_parceiro (_bxp_*) and Dokan info.
     * ===================================================================== */
    public static function get_partners(WP_REST_Request $request) {
        if (BXW_Settings::get('bot_mod_partners', '1') !== '1') {
            return new WP_REST_Response(['enabled' => false, 'partners' => []], 200);
        }

        $city = sanitize_text_field((string) $request->get_param('city'));
        $args = [
            'post_type'      => 'ballx_parceiro',
            'post_status'    => 'publish',
            'posts_per_page' => 20,
            'orderby'        => 'title',
            'order'          => 'ASC',
        ];

        if ($city !== '') {
            $args['meta_query'] = [
                [
                    'key'     => '_bxp_cidade',
                    'value'   => $city,
                    'compare' => 'LIKE',
                ],
            ];
        }

        try {
            $query = new WP_Query($args);
            $partners = [];
            foreach ($query->posts as $post) {
                $pid = (int) $post->ID;
                $partners[] = [
                    'id'         => $pid,
                    'name'       => get_the_title($pid),
                    'url'        => get_permalink($pid),
                    'city'       => (string) get_post_meta($pid, '_bxp_cidade', true),
                    'state'      => (string) get_post_meta($pid, '_bxp_uf', true),
                    'discount'   => (string) get_post_meta($pid, '_bxp_desconto', true),
                    'conditions' => (string) get_post_meta($pid, '_bxp_condicoes', true),
                    'type'       => (string) get_post_meta($pid, '_bxp_tipo', true),
                    'whatsapp'   => BXW_Utils::normalize_phone(get_post_meta($pid, '_bxp_whatsapp', true)),
                ];
            }
            return new WP_REST_Response(['partners' => $partners], 200);
        } catch (\Throwable $e) {
            BXW_Logger::write('bot_partners_error', $e->getMessage(), [], 'error');
            return new WP_REST_Response(['partners' => []], 200);
        }
    }

    public static function get_store_contact(WP_REST_Request $request) {
        if (BXW_Settings::get('bot_mod_store_contact', '1') !== '1') {
            return new WP_REST_Response(['enabled' => false], 200);
        }

        $product_id = (int) $request->get_param('product_id');
        $fallback_whatsapp = BXW_Utils::normalize_phone(BXW_Settings::get('assistant_whatsapp_number', ''));

        if ($product_id > 0) {
            $post = get_post($product_id);
            if ($post && $post->post_author > 0) {
                $vendor_id = (int) $post->post_author;
                if (function_exists('dokan_get_store_info')) {
                    try {
                        $info = dokan_get_store_info($vendor_id);
                        if (is_array($info)) {
                            $phone = BXW_Utils::normalize_phone($info['phone'] ?? '');
                            return new WP_REST_Response([
                                'product_id' => $product_id,
                                'store_name' => (string) ($info['store_name'] ?? get_bloginfo('name')),
                                'whatsapp'   => $phone !== '' ? $phone : $fallback_whatsapp,
                                'vendor_id'  => $vendor_id,
                            ], 200);
                        }
                    } catch (\Throwable $e) {
                        // Fall through safely to site contact
                    }
                }
            }
        }

        return new WP_REST_Response([
            'store_name' => get_bloginfo('name'),
            'whatsapp'   => $fallback_whatsapp,
        ], 200);
    }
    /* ===== FIM BLOCO 4 — PARCEIROS E CONTATO DA LOJA (END BLOCK 4) ===== */
}
