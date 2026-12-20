<?php
/**
 * One-click "Connect WatBot" flow + Dokan "WhatsApp Pro" 6-tab vendor dashboard.
 * Origin: Dokan tab pattern copied directly from BALLX Parceiros class-bxp-dokan.php.
 * Security rule: Uses the logged-in user's existing BALLX credentials server-side
 * to call POST /api/partner/v1/connect and redirects straight into WatBot SSO.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Dokan_Panel {

    /* =====================================================================
     * INÍCIO BLOCO 1 — NOMES FIXOS (START BLOCK 1 — CONSTANTS)
     * ===================================================================== */
    const ENDPOINT    = 'whatsapp-pro';
    const OPT_REWRITE = 'bxw_dokan_rewrite_ver';
    const NONCE_ACTION = 'bxw_connect_watbot';
    /* ===== FIM BLOCO 1 — NOMES FIXOS (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — GANCHOS E SHORTCODE (START BLOCK 2 — HOOKS)
     * ===================================================================== */
    public static function init() {
        // Shortcode works even when Dokan is not active
        add_shortcode('ballx_watbot_connect', [__CLASS__, 'render_connect_shortcode']);
        add_action('wp_ajax_bxw_connect_watbot', [__CLASS__, 'handle_ajax_connect']);
        add_action('wp_enqueue_scripts', [__CLASS__, 'maybe_enqueue_dokan_assets'], 25);

        if (!function_exists('dokan_get_store_info')) {
            return;
        }

        add_filter('dokan_query_var_filter', [__CLASS__, 'add_query_var']);
        add_filter('dokan_get_dashboard_nav', [__CLASS__, 'add_menu']);
        add_action('dokan_load_custom_template', [__CLASS__, 'load_template']);
        add_action('init', [__CLASS__, 'maybe_flush_rewrite'], 99);
    }

    public static function add_query_var($query_vars) {
        $query_vars[self::ENDPOINT] = self::ENDPOINT;
        return $query_vars;
    }

    public static function add_menu($urls) {
        $urls[self::ENDPOINT] = [
            'title' => 'WhatsApp Pro',
            'icon'  => '<i class="fab fa-whatsapp"></i>',
            'url'   => dokan_get_navigation_url(self::ENDPOINT),
            'pos'   => 58,
        ];
        return $urls;
    }

    public static function maybe_flush_rewrite() {
        if (get_option(self::OPT_REWRITE) !== BXW_VERSION) {
            flush_rewrite_rules(false);
            update_option(self::OPT_REWRITE, BXW_VERSION);
        }
    }

    public static function maybe_enqueue_dokan_assets() {
        global $wp_query;
        $is_dokan_tab = $wp_query && isset($wp_query->query_vars[self::ENDPOINT]);
        $has_shortcode = false;
        if (is_singular()) {
            $post = get_post();
            $has_shortcode = $post && has_shortcode((string) $post->post_content, 'ballx_watbot_connect');
        }
        if (!$is_dokan_tab && !$has_shortcode) {
            return;
        }

        wp_enqueue_style('bxw-tokens');
        wp_enqueue_style('bxw-dokan');
        wp_enqueue_script('bxw-dokan');
        wp_localize_script('bxw-dokan', 'BXW_DOKAN_CFG', [
            'ajaxUrl' => esc_url_raw(admin_url('admin-ajax.php')),
            'nonce'   => wp_create_nonce(self::NONCE_ACTION),
        ]);
    }
    /* ===== FIM BLOCO 2 — GANCHOS E SHORTCODE (END BLOCK 2) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 3 — CONEXÃO COM CREDENCIAIS BALLX (START BLOCK 3 — SSO)
     * Creates/reuses merchant workspace using existing BALLX user identity
     * and returns a one-time WatBot SSO URL into the target screen flow.
     * ===================================================================== */
    public static function handle_ajax_connect() {
        BXW_Utils::clean_output_buffers();

        if (!is_user_logged_in()) {
            wp_send_json_error(['message' => 'Faça login na sua conta BALLX para conectar o WatBot.'], 401);
        }

        $nonce = isset($_POST['nonce']) ? sanitize_text_field(wp_unslash($_POST['nonce'])) : '';
        if ($nonce === '' || !wp_verify_nonce($nonce, self::NONCE_ACTION)) {
            wp_send_json_error(['message' => 'Sessão expirada. Atualize a página e tente novamente.'], 403);
        }

        $user = wp_get_current_user();
        if (!$user || $user->ID <= 0) {
            wp_send_json_error(['message' => 'Usuário inválido.'], 401);
        }

        $raw_flow = isset($_POST['flow']) ? sanitize_key(wp_unslash($_POST['flow'])) : 'dashboard';
        $flow = in_array($raw_flow, ['dashboard', 'whatsapp_onboarding', 'settings'], true)
            ? $raw_flow
            : 'dashboard';

        $return_url = '';
        if (function_exists('dokan_get_navigation_url')) {
            $return_url = dokan_get_navigation_url(self::ENDPOINT);
        } else {
            $return_url = home_url('/');
        }

        $res = self::connect_user($user, $flow, $return_url);
        if (is_wp_error($res)) {
            wp_send_json_error(['message' => $res->get_error_message()], 502);
        }

        wp_send_json_success($res);
    }

    public static function connect_user(WP_User $user, $flow = 'dashboard', $return_url = '') {
        if (!BXW_API_Client::is_configured()) {
            return new WP_Error('bxw_unconfigured', 'A integração WatBot ainda não está configurada pelo administrador.');
        }

        $external_id = 'wp-' . (int) $user->ID;
        $business_name = $user->display_name ?: $user->user_login;

        if (function_exists('dokan_get_store_info')) {
            try {
                $store_info = dokan_get_store_info($user->ID);
                if (is_array($store_info) && !empty($store_info['store_name'])) {
                    $business_name = (string) $store_info['store_name'];
                }
            } catch (\Throwable $e) {
                // Keep display_name safely
            }
        }

        $phone = BXW_Utils::get_user_verified_phone($user->ID);
        $ai_limit = (int) BXW_Settings::get('plan_included_ai_replies', 1000);

        $payload = [
            'external_merchant_id'   => $external_id,
            'email'                  => (string) $user->user_email,
            'business_name'          => sanitize_text_field($business_name),
            'full_name'              => sanitize_text_field($user->display_name ?: $business_name),
            'ballx_username'         => sanitize_user($user->user_login, true),
            'phone'                  => $phone,
            'plan'                   => 'founders',
            'ai_monthly_reply_limit' => $ai_limit > 0 ? $ai_limit : 1000,
            'locale'                 => 'pt',
            'flow'                   => $flow,
            'return_url'             => $return_url,
            'coexistence_default'    => true,
        ];

        $idem = 'connect-' . $external_id . '-' . $flow . '-' . gmdate('YmdHi');
        $response = BXW_API_Client::connect_merchant($payload, $idem);

        if (is_wp_error($response)) {
            return $response;
        }

        $merchant = is_array($response['merchant'] ?? null) ? $response['merchant'] : [];
        $account_id = sanitize_text_field((string) ($merchant['account_id'] ?? ''));

        global $wpdb;
        $table = BXW_Activator::merchants_table();
        $now = current_time('mysql');

        $existing_id = $wpdb->get_var(
            $wpdb->prepare("SELECT id FROM {$table} WHERE external_merchant_id = %s LIMIT 1", $external_id)
        );

        $row = [
            'wp_user_id'           => (int) $user->ID,
            'external_merchant_id' => $external_id,
            'watbot_account_id'    => $account_id !== '' ? $account_id : null,
            'business_name'        => sanitize_text_field($business_name),
            'email'                => sanitize_email($user->user_email),
            'plan'                 => sanitize_text_field((string) ($merchant['plan'] ?? 'founders')),
            'status'               => sanitize_text_field((string) ($merchant['status'] ?? 'active')),
            'ai_monthly_limit'     => isset($merchant['ai_monthly_reply_limit']) ? (int) $merchant['ai_monthly_reply_limit'] : null,
            'ai_replies_used'      => isset($merchant['ai_monthly_replies_used']) ? (int) $merchant['ai_monthly_replies_used'] : 0,
            'last_sso_at'          => $now,
            'updated_at'           => $now,
        ];

        if ($existing_id) {
            $wpdb->update($table, $row, ['id' => (int) $existing_id]);
        } else {
            $row['created_at'] = $now;
            $wpdb->insert($table, $row);
        }

        do_action('ballx_watbot_merchant_activated', (int) $user->ID, $external_id, $account_id);

        return [
            'sso_url'        => esc_url_raw((string) ($response['sso_url'] ?? '')),
            'onboarding_url' => !empty($response['onboarding_url']) ? esc_url_raw((string) $response['onboarding_url']) : null,
            'flow'           => $flow,
            'created'        => !empty($response['created']),
        ];
    }

    public static function get_merchant_record($user_id) {
        global $wpdb;
        $table = BXW_Activator::merchants_table();
        return $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM {$table} WHERE wp_user_id = %d LIMIT 1", (int) $user_id),
            ARRAY_A
        );
    }
    /* ===== FIM BLOCO 3 — CONEXÃO COM CREDENCIAIS BALLX (END BLOCK 3) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 4 — TELAS DOKAN E SHORTCODE (START BLOCK 4 — UI)
     * ===================================================================== */
    public static function render_connect_shortcode() {
        if (!is_user_logged_in()) {
            return '<div class="bxw-card"><p>Faça login na sua conta BALLX para conectar o WatBot.</p></div>';
        }

        wp_enqueue_style('bxw-tokens');
        wp_enqueue_style('bxw-dokan');
        wp_enqueue_script('bxw-dokan');
        wp_localize_script('bxw-dokan', 'BXW_DOKAN_CFG', [
            'ajaxUrl' => esc_url_raw(admin_url('admin-ajax.php')),
            'nonce'   => wp_create_nonce(self::NONCE_ACTION),
        ]);

        ob_start();
        echo '<div class="bxw-panel">';
        self::render_connect_actions(get_current_user_id());
        echo '</div>';
        return (string) ob_get_clean();
    }

    public static function load_template($query_vars) {
        if (!isset($query_vars[self::ENDPOINT])) {
            return;
        }

        wp_enqueue_style('bxw-tokens');
        wp_enqueue_style('bxw-dokan');
        wp_enqueue_script('bxw-dokan');
        wp_localize_script('bxw-dokan', 'BXW_DOKAN_CFG', [
            'ajaxUrl' => esc_url_raw(admin_url('admin-ajax.php')),
            'nonce'   => wp_create_nonce(self::NONCE_ACTION),
        ]);

        $user_id = get_current_user_id();
        $merchant = self::get_merchant_record($user_id);
        $active_tab = isset($_GET['bxw_tab']) ? sanitize_key(wp_unslash($_GET['bxw_tab'])) : 'plano';
        $tabs = [
            'plano'    => 'Plano',
            'whatsapp' => 'Conectar WhatsApp',
            'crm'      => 'CRM',
            'ia'       => 'Uso de IA',
            'abrir'    => 'Abrir WatBot',
            'desconto' => 'Desconto BALLX',
        ];
        if (!isset($tabs[$active_tab])) {
            $active_tab = 'plano';
        }

        $base_url = dokan_get_navigation_url(self::ENDPOINT);
        $founder_price = BXW_Utils::format_brl(BXW_Settings::get('plan_founder_price_brl', '149'));
        $full_price = BXW_Utils::format_brl(BXW_Settings::get('plan_full_price_brl', '499'));
        $min_price = BXW_Utils::format_brl(BXW_Settings::get('plan_min_price_brl', '299'));
        $included_ai = (int) BXW_Settings::get('plan_included_ai_replies', 1000);

        echo '<div class="dokan-dashboard-wrap">';
        do_action('dokan_dashboard_content_before');
        echo '<div class="dokan-dashboard-content bxw-panel">';
        ?>
        <div class="bxw-hero">
            <div>
                <span class="bxw-pill">WatBot × BALLX</span>
                <h2>WhatsApp Pro — Automação e IA</h2>
                <p>Use sua conta BALLX existente para ativar seu painel WatBot e conectar seu WhatsApp Business em um clique.</p>
            </div>
            <div class="bxw-hero-status">
                <?php if ($merchant && !empty($merchant['whatsapp_connected'])) : ?>
                    <span class="bxw-badge bxw-badge-ok">WhatsApp conectado</span>
                <?php elseif ($merchant) : ?>
                    <span class="bxw-badge bxw-badge-warn">Conta criada • Conectar WhatsApp</span>
                <?php else : ?>
                    <span class="bxw-badge">Pronto para ativar</span>
                <?php endif; ?>
            </div>
        </div>

        <nav class="bxw-tabs" aria-label="Abas WhatsApp Pro">
            <?php foreach ($tabs as $slug => $label) : ?>
                <a href="<?php echo esc_url(add_query_arg('bxw_tab', $slug, $base_url)); ?>" class="bxw-tab <?php echo $active_tab === $slug ? 'is-active' : ''; ?>">
                    <?php echo esc_html($label); ?>
                </a>
            <?php endforeach; ?>
        </nav>

        <div class="bxw-card">
            <?php if ($active_tab === 'plano') : ?>
                <h3>Plano Fundador</h3>
                <p class="bxw-price-line">
                    <strong><?php echo esc_html($founder_price); ?>/mês</strong>
                    <span class="bxw-muted">Preço cheio futuro: <?php echo esc_html($full_price); ?> (mínimo <?php echo esc_html($min_price); ?> com desconto BALLX)</span>
                </p>
                <p>Inclui CRM compartilhado, funil de vendas, campanhas, automações e <strong><?php echo esc_html(number_format_i18n($included_ai)); ?> respostas de IA/mês</strong>.</p>
                <?php self::render_connect_actions($user_id); ?>

            <?php elseif ($active_tab === 'whatsapp') : ?>
                <h3>Conectar WhatsApp Business Oficial</h3>
                <?php if ($merchant && !empty($merchant['whatsapp_connected'])) : ?>
                    <p>Número conectado: <strong><?php echo esc_html($merchant['display_phone'] ?: 'Ativo na Meta'); ?></strong></p>
                <?php else : ?>
                    <p>Ao clicar abaixo, criaremos/acessaremos sua conta WatBot usando seu e-mail e dados BALLX e abriremos direto a tela de conexão oficial da Meta.</p>
                <?php endif; ?>
                <button type="button" class="bxw-btn bxw-btn-whatsapp bxw-connect-trigger" data-flow="whatsapp_onboarding">
                    Conectar WhatsApp no WatBot
                </button>
                <p class="bxw-connect-feedback" aria-live="polite"></p>

            <?php elseif ($active_tab === 'crm') : ?>
                <h3>CRM e Conversas</h3>
                <?php
                if ($merchant && !empty($merchant['watbot_account_id'])) {
                    $leads_resp = BXW_API_Client::get_leads($merchant['external_merchant_id']);
                    $leads = is_array($leads_resp) && isset($leads_resp['leads']) && is_array($leads_resp['leads'])
                        ? $leads_resp['leads']
                        : [];
                    if (!empty($leads)) {
                        echo '<div class="bxw-table-wrap"><table class="bxw-table"><thead><tr><th>Nome</th><th>Telefone</th><th>Status</th></tr></thead><tbody>';
                        foreach (array_slice($leads, 0, 15) as $lead) {
                            echo '<tr><td>' . esc_html((string) ($lead['name'] ?? 'Lead')) . '</td><td>' . esc_html((string) ($lead['phone'] ?? '')) . '</td><td>' . esc_html((string) ($lead['stage'] ?? 'novo')) . '</td></tr>';
                        }
                        echo '</tbody></table></div>';
                    } else {
                        echo '<p class="bxw-muted">Seus leads e conversas aparecerão aqui assim que o WhatsApp receber mensagens.</p>';
                    }
                } else {
                    echo '<p class="bxw-muted">Ative sua conta WatBot primeiro para sincronizar leads e conversas.</p>';
                }
                ?>
                <button type="button" class="bxw-btn bxw-connect-trigger" data-flow="dashboard">Abrir CRM Completo no WatBot</button>
                <p class="bxw-connect-feedback" aria-live="polite"></p>

            <?php elseif ($active_tab === 'ia') : ?>
                <?php
                $used = $merchant ? (int) $merchant['ai_replies_used'] : 0;
                $limit = ($merchant && $merchant['ai_monthly_limit'] !== null) ? (int) $merchant['ai_monthly_limit'] : $included_ai;
                $pct = $limit > 0 ? min(100, (int) round(($used / $limit) * 100)) : 0;
                ?>
                <h3>Uso de IA neste Mês</h3>
                <p><strong><?php echo esc_html(number_format_i18n($used)); ?></strong> de <strong><?php echo esc_html(number_format_i18n($limit)); ?></strong> respostas usadas (<?php echo esc_html((string) $pct); ?>%).</p>
                <div class="bxw-progress"><span style="width:<?php echo esc_attr((string) $pct); ?>%"></span></div>
                <p class="bxw-muted">Pacotes extras: +1.000 (<?php echo esc_html(BXW_Utils::format_brl(BXW_Settings::get('pack_1000_price_brl', '39'))); ?>) · +2.000 (<?php echo esc_html(BXW_Utils::format_brl(BXW_Settings::get('pack_2000_price_brl', '69'))); ?>) · +3.000 (<?php echo esc_html(BXW_Utils::format_brl(BXW_Settings::get('pack_3000_price_brl', '99'))); ?>) · +10.000 (<?php echo esc_html(BXW_Utils::format_brl(BXW_Settings::get('pack_10000_price_brl', '249'))); ?>).</p>

            <?php elseif ($active_tab === 'abrir') : ?>
                <h3>Abrir WatBot Completo</h3>
                <p>Entre direto no seu painel WatBot sem digitar senha novamente (login seguro por token único de 5 minutos).</p>
                <button type="button" class="bxw-btn bxw-connect-trigger" data-flow="dashboard">Abrir WatBot com Login Automático</button>
                <p class="bxw-connect-feedback" aria-live="polite"></p>

            <?php elseif ($active_tab === 'desconto') : ?>
                <h3>Desconto Ecossistema BALLX</h3>
                <p>A verificação de saldo BALLX é realizada pelo Adapter 3.0.0 / BALLX Pay. Quando elegível, você desbloqueia até <strong><?php echo esc_html((string) BXW_Settings::get('max_token_discount_pct', '40')); ?>%</strong> de desconto e o Pacote de Boas-Vindas de 2.000 respostas.</p>
                <p class="bxw-muted">Esta consulta não acessa carteira nem RPC pelo WatBot.</p>
            <?php endif; ?>
        </div>
        <?php
        echo '</div>';
        do_action('dokan_dashboard_content_after');
        echo '</div>';
    }

    private static function render_connect_actions($user_id) {
        $user = get_userdata($user_id);
        ?>
        <div class="bxw-connect-box">
            <?php if ($user) : ?>
                <p class="bxw-muted">Credenciais BALLX vinculadas: <strong><?php echo esc_html($user->user_email); ?></strong></p>
            <?php endif; ?>
            <div class="bxw-actions-row">
                <button type="button" class="bxw-btn bxw-btn-whatsapp bxw-connect-trigger" data-flow="whatsapp_onboarding">
                    Conectar WatBot &amp; WhatsApp
                </button>
                <button type="button" class="bxw-btn bxw-btn-secondary bxw-connect-trigger" data-flow="dashboard">
                    Abrir Painel WatBot
                </button>
            </div>
            <p class="bxw-connect-feedback" aria-live="polite"></p>
        </div>
        <?php
    }
    /* ===== FIM BLOCO 4 — TELAS DOKAN E SHORTCODE (END BLOCK 4) ===== */
}
