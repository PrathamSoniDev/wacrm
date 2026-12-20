<?php
/**
 * Assistente BALLX floating webchat widget + resilient JSON proxy.
 * Replaces fragile third-party WordPress AI plugins with WatBot's Gemini RAG engine.
 * Security rule: API key stays server-side; verified phone is read ONLY from the
 * logged-in WP user's profile (never trusted from browser payload).
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Assistant_Widget {

    const NONCE_ACTION = 'bxw_assistant_chat';

    /* =====================================================================
     * INÍCIO BLOCO 1 — INICIALIZAÇÃO (START BLOCK 1 — INIT)
     * ===================================================================== */
    public static function init() {
        add_action('wp_enqueue_scripts', [__CLASS__, 'enqueue_assets'], 20);
        add_action('wp_footer', [__CLASS__, 'render_widget'], 50);

        add_action('rest_api_init', [__CLASS__, 'register_routes']);
        add_action('wp_ajax_bxw_assistant_chat', [__CLASS__, 'handle_ajax_chat']);
        add_action('wp_ajax_nopriv_bxw_assistant_chat', [__CLASS__, 'handle_ajax_chat']);
    }

    public static function is_enabled() {
        if (is_admin()) {
            return false;
        }
        return BXW_Settings::get('assistant_enabled', '1') === '1';
    }

    public static function enqueue_assets() {
        if (!self::is_enabled()) {
            return;
        }

        wp_enqueue_style('bxw-tokens');
        wp_enqueue_style('bxw-assistant');
        wp_enqueue_script('bxw-assistant');

        $product_id = 0;
        if (function_exists('is_product') && is_product()) {
            $product_id = (int) get_the_ID();
        }

        wp_localize_script('bxw-assistant', 'BXW_ASSISTANT_CFG', [
            'restUrl'         => esc_url_raw(rest_url(BXW_REST_NS . '/assistant/chat')),
            'ajaxUrl'         => esc_url_raw(admin_url('admin-ajax.php')),
            'nonce'           => wp_create_nonce(self::NONCE_ACTION),
            'title'           => (string) BXW_Settings::get('assistant_title', 'Assistente BALLX'),
            'subtitle'        => (string) BXW_Settings::get('assistant_subtitle', 'Suporte oficial em tempo real'),
            'greeting'        => (string) BXW_Settings::get('assistant_greeting', ''),
            'placeholder'     => (string) BXW_Settings::get('assistant_placeholder', 'Escreva sua dúvida...'),
            'whatsappNumber'  => BXW_Utils::normalize_phone(BXW_Settings::get('assistant_whatsapp_number', '')),
            'showBranding'    => BXW_Settings::get('assistant_show_branding', '1') === '1',
            'brandingLabel'   => 'Powered by Sell Tech • WatBot',
            'brandingUrl'     => 'https://watbot.selltechindproductions.in/',
            'pageUrl'         => esc_url_raw(home_url(add_query_arg([], $GLOBALS['wp']->request ?? ''))),
            'productId'       => $product_id,
        ]);
    }
    /* ===== FIM BLOCO 1 — INICIALIZAÇÃO (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — PROXY JSON LIMPO (START BLOCK 2 — CLEAN JSON PROXY)
     * Supports BOTH REST API and admin-ajax fallback to survive security plugins.
     * ===================================================================== */
    public static function register_routes() {
        register_rest_route(BXW_REST_NS, '/assistant/chat', [
            'methods'             => 'POST',
            'callback'            => [__CLASS__, 'handle_rest_chat'],
            'permission_callback' => '__return_true', // Nonce + rate limit inside handler
        ]);
    }

    public static function handle_rest_chat(WP_REST_Request $request) {
        $nonce = (string) $request->get_header('x-bxw-nonce');
        if ($nonce === '' || !wp_verify_nonce($nonce, self::NONCE_ACTION)) {
            return new WP_REST_Response(['error' => 'Sessão expirada. Atualize a página e tente novamente.'], 403);
        }

        $body = $request->get_json_params();
        if (!is_array($body)) {
            $body = [];
        }

        $result = self::process_message($body);
        return new WP_REST_Response($result['body'], $result['status']);
    }

    public static function handle_ajax_chat() {
        BXW_Utils::clean_output_buffers();

        $nonce = isset($_POST['nonce']) ? sanitize_text_field(wp_unslash($_POST['nonce'])) : '';
        if ($nonce === '' || !wp_verify_nonce($nonce, self::NONCE_ACTION)) {
            wp_send_json(['error' => 'Sessão expirada. Atualize a página e tente novamente.'], 403);
        }

        $raw_payload = isset($_POST['payload']) ? wp_unslash($_POST['payload']) : '';
        $body = is_string($raw_payload) ? json_decode($raw_payload, true) : [];
        if (!is_array($body)) {
            $body = [];
        }

        $result = self::process_message($body);
        wp_send_json($result['body'], $result['status']);
    }

    private static function process_message($body) {
        $ip = BXW_Utils::client_ip();
        if (!BXW_Utils::check_rate_limit('assistant_chat_' . $ip, 20, 60)) {
            return [
                'status' => 429,
                'body'   => ['error' => 'Muitas mensagens em pouco tempo. Aguarde alguns segundos.'],
            ];
        }

        $message = isset($body['message']) && is_string($body['message'])
            ? trim(substr(sanitize_textarea_field($body['message']), 0, 2000))
            : '';
        $session_id = isset($body['session_id']) && is_string($body['session_id'])
            ? sanitize_text_field(substr($body['session_id'], 0, 120))
            : '';

        if ($message === '' || $session_id === '') {
            return [
                'status' => 400,
                'body'   => ['error' => 'Digite uma mensagem para continuar.'],
            ];
        }

        $merchant_id = trim((string) BXW_Settings::get('assistant_merchant_id', 'ballx-store-main'));
        if ($merchant_id === '') {
            $merchant_id = 'ballx-store-main';
        }

        if (!BXW_API_Client::is_configured()) {
            return [
                'status' => 503,
                'body'   => ['error' => 'O Assistente BALLX está sendo configurado. Tente novamente em breve.'],
            ];
        }

        $history = [];
        if (isset($body['history']) && is_array($body['history'])) {
            foreach (array_slice($body['history'], -10) as $turn) {
                if (!is_array($turn)) {
                    continue;
                }
                $role = ($turn['role'] ?? '') === 'assistant' ? 'assistant' : (($turn['role'] ?? '') === 'user' ? 'user' : '');
                $content = isset($turn['content']) && is_string($turn['content'])
                    ? trim(substr(sanitize_textarea_field($turn['content']), 0, 1200))
                    : '';
                if ($role !== '' && $content !== '') {
                    $history[] = ['role' => $role, 'content' => $content];
                }
            }
        }

        // Security rule: attach verified identity ONLY for logged-in WordPress users
        $visitor = [
            'page_url'   => isset($body['page_url']) && is_string($body['page_url']) ? esc_url_raw($body['page_url']) : '',
            'product_id' => isset($body['product_id']) ? (int) $body['product_id'] : 0,
        ];
        if (is_user_logged_in()) {
            $user = wp_get_current_user();
            if ($user && $user->ID > 0) {
                $visitor['name'] = sanitize_text_field($user->display_name);
                $visitor['email'] = sanitize_email($user->user_email);
                $verified_phone = BXW_Utils::get_user_verified_phone($user->ID);
                if ($verified_phone !== '') {
                    $visitor['verified_phone'] = $verified_phone;
                }
            }
        }

        $response = BXW_API_Client::send_webchat_message([
            'merchant_id' => $merchant_id,
            'session_id'  => $session_id,
            'message'     => $message,
            'channel'     => 'ballx_web',
            'history'     => $history,
            'visitor'     => $visitor,
        ]);

        if (is_wp_error($response)) {
            $data = $response->get_error_data();
            $status = is_array($data) && !empty($data['status']) ? (int) $data['status'] : 502;
            return [
                'status' => $status >= 400 && $status < 600 ? $status : 502,
                'body'   => [
                    'error' => 'Não foi possível responder agora. Tente novamente em instantes.',
                ],
            ];
        }

        return [
            'status' => 200,
            'body'   => [
                'reply'                => (string) ($response['reply'] ?? ''),
                'handoff'              => !empty($response['handoff']),
                'whatsapp_handoff_url' => !empty($response['whatsapp_handoff_url']) ? esc_url_raw((string) $response['whatsapp_handoff_url']) : null,
                'branding'             => $response['branding'] ?? null,
            ],
        ];
    }
    /* ===== FIM BLOCO 2 — PROXY JSON LIMPO (END BLOCK 2) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 3 — RENDERIZAÇÃO DO WIDGET (START BLOCK 3 — RENDER)
     * Bottom-right floating launcher + isolated chat drawer.
     * ===================================================================== */
    public static function render_widget() {
        if (!self::is_enabled()) {
            return;
        }
        $title = (string) BXW_Settings::get('assistant_title', 'Assistente BALLX');
        $subtitle = (string) BXW_Settings::get('assistant_subtitle', 'Suporte oficial em tempo real');
        $placeholder = (string) BXW_Settings::get('assistant_placeholder', 'Escreva sua dúvida...');
        $show_branding = BXW_Settings::get('assistant_show_branding', '1') === '1';
        $wa_number = BXW_Utils::normalize_phone(BXW_Settings::get('assistant_whatsapp_number', ''));
        ?>
        <div id="bxw-assistant-root" class="bxw-assistant-root" data-open="false">
            <div id="bxw-assistant-panel" class="bxw-assistant-panel" role="dialog" aria-label="<?php echo esc_attr($title); ?>" aria-hidden="true">
                <div class="bxw-assistant-header">
                    <div class="bxw-assistant-header-main">
                        <span class="bxw-assistant-avatar" aria-hidden="true">B</span>
                        <div class="bxw-assistant-titles">
                            <strong class="bxw-assistant-title"><?php echo esc_html($title); ?></strong>
                            <span class="bxw-assistant-subtitle"><?php echo esc_html($subtitle); ?></span>
                        </div>
                    </div>
                    <button type="button" id="bxw-assistant-close" class="bxw-assistant-icon-btn" aria-label="Fechar assistente">×</button>
                </div>

                <?php if ($show_branding) : ?>
                    <div class="bxw-assistant-brandbar">
                        <a href="https://watbot.selltechindproductions.in/" target="_blank" rel="noopener noreferrer" class="bxw-assistant-brandlink">
                            <span class="bxw-brand-dot" aria-hidden="true"></span>
                            Powered by <strong>Sell Tech</strong> • WatBot
                        </a>
                    </div>
                <?php endif; ?>

                <div id="bxw-assistant-messages" class="bxw-assistant-messages" aria-live="polite"></div>

                <?php if ($wa_number !== '') : ?>
                    <div class="bxw-assistant-wa-strip">
                        <a href="<?php echo esc_url('https://wa.me/' . $wa_number); ?>" target="_blank" rel="noopener noreferrer" class="bxw-assistant-wa-link">
                            Continuar no WhatsApp ↗
                        </a>
                    </div>
                <?php endif; ?>

                <form id="bxw-assistant-form" class="bxw-assistant-form" autocomplete="off">
                    <input
                        id="bxw-assistant-input"
                        type="text"
                        class="bxw-assistant-input"
                        maxlength="2000"
                        placeholder="<?php echo esc_attr($placeholder); ?>"
                        aria-label="<?php echo esc_attr($placeholder); ?>"
                    />
                    <button type="submit" id="bxw-assistant-send" class="bxw-assistant-send" aria-label="Enviar mensagem">
                        ➤
                    </button>
                </form>
            </div>

            <button type="button" id="bxw-assistant-launcher" class="bxw-assistant-launcher" aria-expanded="false" aria-controls="bxw-assistant-panel" aria-label="Abrir <?php echo esc_attr($title); ?>">
                <span class="bxw-launcher-badge" aria-hidden="true">AI</span>
                <span class="bxw-launcher-text"><?php echo esc_html($title); ?></span>
            </button>
        </div>
        <?php
    }
    /* ===== FIM BLOCO 3 — RENDERIZAÇÃO DO WIDGET (END BLOCK 3) ===== */
}
