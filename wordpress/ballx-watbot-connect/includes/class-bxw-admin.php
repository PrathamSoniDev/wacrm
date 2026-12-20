<?php
/**
 * WordPress Admin panel for BALLX WatBot Connect.
 * Tabs:
 *   1. Visão Geral & Lojistas (KPIs + Provision Assistente BALLX + Merchants list)
 *   2. Assistente BALLX (Widget settings + Live FAQ/Knowledge Base CRUD synced to WatBot)
 *   3. Planos & Pacotes de IA (Config-driven pricing)
 *   4. Repasse Sell Tech (Restricted read-only 35%/65% ledger via bxw_view_payout cap)
 *   5. Configurações & Logs (API keys, URLs, Test Connection, Webhook delivery logs)
 * Security rule: All actions require nonces + capability checks; secrets stay masked.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Admin {

    const MENU_SLUG       = 'bxw-watbot';
    const PAYOUT_SLUG     = 'bxw-repasse-sell-tech';
    const NONCE_SETTINGS  = 'bxw_save_settings';
    const NONCE_AJAX      = 'bxw_admin_ajax';

    /* =====================================================================
     * INÍCIO BLOCO 1 — MENUS E ASSETS (START BLOCK 1 — MENUS & ASSETS)
     * ===================================================================== */
    public static function init() {
        add_action('admin_menu', [__CLASS__, 'register_menus']);
        add_action('admin_enqueue_scripts', [__CLASS__, 'enqueue_assets']);
        add_action('admin_post_bxw_save_settings', [__CLASS__, 'handle_save_settings']);

        add_action('wp_ajax_bxw_admin_test_connection', [__CLASS__, 'ajax_test_connection']);
        add_action('wp_ajax_bxw_admin_provision_assistant', [__CLASS__, 'ajax_provision_assistant']);
        add_action('wp_ajax_bxw_admin_kb_list', [__CLASS__, 'ajax_kb_list']);
        add_action('wp_ajax_bxw_admin_kb_save', [__CLASS__, 'ajax_kb_save']);
        add_action('wp_ajax_bxw_admin_kb_delete', [__CLASS__, 'ajax_kb_delete']);
    }

    public static function register_menus() {
        add_menu_page(
            'BALLX WatBot',
            'BALLX WatBot',
            'manage_options',
            self::MENU_SLUG,
            [__CLASS__, 'render_main_page'],
            'dashicons-format-chat',
            56
        );

        // Restricted transparency view: visible to admins AND Sell Tech restricted user with bxw_view_payout
        if (!current_user_can('manage_options') && current_user_can('bxw_view_payout')) {
            add_menu_page(
                'Repasse Sell Tech',
                'Repasse Sell Tech',
                'bxw_view_payout',
                self::PAYOUT_SLUG,
                [__CLASS__, 'render_payout_only_page'],
                'dashicons-chart-bar',
                57
            );
        } else {
            add_submenu_page(
                self::MENU_SLUG,
                'Repasse Sell Tech',
                'Repasse Sell Tech',
                'bxw_view_payout',
                self::PAYOUT_SLUG,
                [__CLASS__, 'render_payout_only_page']
            );
        }
    }

    public static function enqueue_assets($hook) {
        if (strpos((string) $hook, self::MENU_SLUG) === false && strpos((string) $hook, self::PAYOUT_SLUG) === false) {
            return;
        }

        wp_enqueue_style('bxw-tokens');
        wp_enqueue_style('bxw-admin');
        wp_enqueue_script('bxw-admin');
        wp_localize_script('bxw-admin', 'BXW_ADMIN_CFG', [
            'ajaxUrl' => esc_url_raw(admin_url('admin-ajax.php')),
            'nonce'   => wp_create_nonce(self::NONCE_AJAX),
        ]);
    }
    /* ===== FIM BLOCO 1 — MENUS E ASSETS (END BLOCK 1) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 2 — SALVAR CONFIGURAÇÕES E AJAX (START BLOCK 2 — HANDLERS)
     * ===================================================================== */
    public static function handle_save_settings() {
        if (!current_user_can('manage_options')) {
            wp_die('Unauthorized', 403);
        }
        check_admin_referer(self::NONCE_SETTINGS);

        $raw = isset($_POST['bxw']) && is_array($_POST['bxw']) ? wp_unslash($_POST['bxw']) : [];
        $tab = isset($_POST['bxw_tab']) ? sanitize_key(wp_unslash($_POST['bxw_tab'])) : 'settings';

        // Ensure unchecked checkboxes explicitly save '0' for their tab
        $tab_toggles = [
            'assistant' => [
                'assistant_enabled',
                'assistant_show_branding',
                'assistant_bot_api_enabled',
                'bot_mod_order_status',
                'bot_mod_raffle_tickets',
                'bot_mod_raffle_result',
                'bot_mod_partners',
                'bot_mod_store_contact',
            ],
        ];
        if (isset($tab_toggles[$tab])) {
            foreach ($tab_toggles[$tab] as $tk) {
                if (!isset($raw[$tk])) {
                    $raw[$tk] = '0';
                }
            }
        }

        BXW_Settings::save($raw);

        wp_safe_redirect(add_query_arg([
            'page'    => self::MENU_SLUG,
            'tab'     => $tab,
            'updated' => '1',
        ], admin_url('admin.php')));
        exit;
    }

    private static function require_admin_ajax() {
        BXW_Utils::clean_output_buffers();
        if (!current_user_can('manage_options')) {
            wp_send_json_error(['message' => 'Permissão negada.'], 403);
        }
        $nonce = isset($_POST['nonce']) ? sanitize_text_field(wp_unslash($_POST['nonce'])) : '';
        if ($nonce === '' || !wp_verify_nonce($nonce, self::NONCE_AJAX)) {
            wp_send_json_error(['message' => 'Nonce inválido. Recarregue a página.'], 403);
        }
    }

    public static function ajax_test_connection() {
        self::require_admin_ajax();

        if (!BXW_API_Client::is_configured()) {
            wp_send_json_error(['message' => 'Configure a URL da API e a Partner API Key primeiro.'], 400);
        }

        $merchant_id = trim((string) BXW_Settings::get('assistant_merchant_id', 'ballx-store-main'));
        $res = BXW_API_Client::list_knowledge($merchant_id);

        if (is_wp_error($res)) {
            $data = $res->get_error_data();
            $status = is_array($data) ? (int) ($data['status'] ?? 0) : 0;
            if ($status === 404) {
                wp_send_json_success(['message' => 'API conectada com sucesso! Clique em "Provisionar Assistente BALLX" para criar o workspace interno.']);
            }
            wp_send_json_error(['message' => 'Falha na conexão: ' . $res->get_error_message()], 502);
        }

        $count = isset($res['documents']) && is_array($res['documents']) ? count($res['documents']) : 0;
        wp_send_json_success(['message' => "Conexão OK! {$count} documento(s) de FAQ sincronizados com o WatBot."]);
    }

    public static function ajax_provision_assistant() {
        self::require_admin_ajax();

        $merchant_id = trim((string) BXW_Settings::get('assistant_merchant_id', 'ballx-store-main'));
        $admin_email = sanitize_email(get_option('admin_email'));
        $wa_number = BXW_Utils::normalize_phone(BXW_Settings::get('assistant_whatsapp_number', ''));
        $bot_api_enabled = BXW_Settings::get('assistant_bot_api_enabled', '1') === '1';

        $res = BXW_API_Client::connect_merchant([
            'external_merchant_id'   => $merchant_id,
            'email'                  => $admin_email,
            'business_name'          => 'Assistente BALLX',
            'full_name'              => get_bloginfo('name') . ' Support',
            'plan'                   => 'internal_ballx',
            'ai_monthly_reply_limit' => null,
            'locale'                 => 'pt',
            'flow'                   => 'dashboard',
            'partner_config'         => [
                'bot_api_enabled'         => $bot_api_enabled,
                'whatsapp_handoff_number' => $wa_number,
                'channel'                 => 'ballx_web',
            ],
            'system_prompt'          => 'Você é o Assistente BALLX oficial do marketplace ballx.store. Responda em português brasileiro de forma educada, objetiva e clara sobre pedidos, rastreio, rifas, parceiros onde usar BALLX e dúvidas da loja. Quando houver dados verificados da loja, use apenas esses dados. Se o cliente pedir um humano ou tiver reclamação/estorno, faça handoff.',
        ], 'provision-internal-' . $merchant_id);

        if (is_wp_error($res)) {
            wp_send_json_error(['message' => $res->get_error_message()], 502);
        }

        wp_send_json_success([
            'message' => !empty($res['created'])
                ? 'Workspace Assistente BALLX criado e vinculado ao WatBot!'
                : 'Workspace Assistente BALLX já estava pronto e foi sincronizado!',
            'sso_url' => esc_url_raw((string) ($res['sso_url'] ?? '')),
        ]);
    }

    public static function ajax_kb_list() {
        self::require_admin_ajax();
        $merchant_id = trim((string) BXW_Settings::get('assistant_merchant_id', 'ballx-store-main'));
        $res = BXW_API_Client::list_knowledge($merchant_id);
        if (is_wp_error($res)) {
            wp_send_json_error(['message' => $res->get_error_message()], 502);
        }
        wp_send_json_success(['documents' => $res['documents'] ?? []]);
    }

    public static function ajax_kb_save() {
        self::require_admin_ajax();
        $merchant_id = trim((string) BXW_Settings::get('assistant_merchant_id', 'ballx-store-main'));
        $doc_id = isset($_POST['doc_id']) ? sanitize_text_field(wp_unslash($_POST['doc_id'])) : '';
        $title = isset($_POST['title']) ? sanitize_text_field(wp_unslash($_POST['title'])) : '';
        $content = isset($_POST['content']) ? sanitize_textarea_field(wp_unslash($_POST['content'])) : '';

        if ($title === '' || $content === '') {
            wp_send_json_error(['message' => 'Título e conteúdo são obrigatórios.'], 400);
        }

        if ($doc_id !== '') {
            $res = BXW_API_Client::update_knowledge($merchant_id, $doc_id, ['title' => $title, 'content' => $content]);
        } else {
            $res = BXW_API_Client::create_knowledge($merchant_id, $title, $content);
        }

        if (is_wp_error($res)) {
            wp_send_json_error(['message' => $res->get_error_message()], 502);
        }
        wp_send_json_success($res);
    }

    public static function ajax_kb_delete() {
        self::require_admin_ajax();
        $merchant_id = trim((string) BXW_Settings::get('assistant_merchant_id', 'ballx-store-main'));
        $doc_id = isset($_POST['doc_id']) ? sanitize_text_field(wp_unslash($_POST['doc_id'])) : '';
        if ($doc_id === '') {
            wp_send_json_error(['message' => 'ID inválido.'], 400);
        }

        $res = BXW_API_Client::delete_knowledge($merchant_id, $doc_id);
        if (is_wp_error($res)) {
            wp_send_json_error(['message' => $res->get_error_message()], 502);
        }
        wp_send_json_success($res);
    }
    /* ===== FIM BLOCO 2 — SALVAR CONFIGURAÇÕES E AJAX (END BLOCK 2) ===== */


    /* =====================================================================
     * INÍCIO BLOCO 3 — RENDERIZAÇÃO DO ADMIN (START BLOCK 3 — ADMIN UI)
     * ===================================================================== */
    public static function render_payout_only_page() {
        if (!current_user_can('bxw_view_payout')) {
            wp_die('Unauthorized', 403);
        }
        echo '<div class="wrap bxw-admin-wrap"><h1>Repasse Sell Tech — Painel de Transparência</h1>';
        self::render_payout_section();
        echo '</div>';
    }

    public static function render_main_page() {
        if (!current_user_can('manage_options')) {
            wp_die('Unauthorized', 403);
        }

        $active_tab = isset($_GET['tab']) ? sanitize_key(wp_unslash($_GET['tab'])) : 'overview';
        $tabs = [
            'overview'  => 'Visão Geral & Lojistas',
            'assistant' => 'Assistente BALLX (FAQ)',
            'plans'     => 'Planos & Pacotes de IA',
            'payout'    => 'Repasse Sell Tech',
            'settings'  => 'Configurações & Logs',
        ];
        if (!isset($tabs[$active_tab])) {
            $active_tab = 'overview';
        }
        $s = BXW_Settings::get_all();
        ?>
        <div class="wrap bxw-admin-wrap">
            <div class="bxw-admin-header">
                <div>
                    <h1>BALLX WatBot Connect <span class="bxw-ver">v<?php echo esc_html(BXW_VERSION); ?></span></h1>
                    <p class="description">Ponte oficial entre <strong>ballx.store</strong> e <strong>WatBot by Sell Tech IND. Productions</strong>.</p>
                </div>
                <span class="bxw-env-pill <?php echo $s['environment'] === 'production' ? 'is-prod' : 'is-stage'; ?>">
                    <?php echo $s['environment'] === 'production' ? 'Produção' : 'Staging / Teste'; ?>
                </span>
            </div>

            <?php if (!empty($_GET['updated'])) : ?>
                <div class="notice notice-success is-dismissible"><p>Configurações salvas com sucesso.</p></div>
            <?php endif; ?>

            <nav class="nav-tab-wrapper bxw-nav-tabs">
                <?php foreach ($tabs as $slug => $label) : ?>
                    <a href="<?php echo esc_url(add_query_arg(['page' => self::MENU_SLUG, 'tab' => $slug], admin_url('admin.php'))); ?>" class="nav-tab <?php echo $active_tab === $slug ? 'nav-tab-active' : ''; ?>">
                        <?php echo esc_html($label); ?>
                    </a>
                <?php endforeach; ?>
            </nav>

            <div class="bxw-admin-body">
                <?php
                switch ($active_tab) {
                    case 'assistant':
                        self::render_assistant_tab($s);
                        break;
                    case 'plans':
                        self::render_plans_tab($s);
                        break;
                    case 'payout':
                        self::render_payout_section();
                        break;
                    case 'settings':
                        self::render_settings_tab($s);
                        break;
                    default:
                        self::render_overview_tab($s);
                        break;
                }
                ?>
            </div>
        </div>
        <?php
    }

    private static function render_overview_tab($s) {
        global $wpdb;
        $merchants_table = BXW_Activator::merchants_table();
        $total = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$merchants_table}");
        $connected = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$merchants_table} WHERE whatsapp_connected = 1");
        $rows = $wpdb->get_results("SELECT * FROM {$merchants_table} ORDER BY updated_at DESC LIMIT 50", ARRAY_A);
        $slots = max(0, (int) $s['plan_founder_slots'] - $total);
        ?>
        <div class="bxw-kpi-grid">
            <div class="bxw-kpi-card"><span>Lojistas Provisionados</span><strong><?php echo esc_html((string) $total); ?></strong></div>
            <div class="bxw-kpi-card"><span>WhatsApp Conectado</span><strong><?php echo esc_html((string) $connected); ?></strong></div>
            <div class="bxw-kpi-card"><span>Vagas Fundador Restantes</span><strong><?php echo esc_html((string) $slots); ?></strong></div>
            <div class="bxw-kpi-card"><span>Divisão de Receita</span><strong><?php echo esc_html((string) $s['sell_tech_share_pct']); ?>% / <?php echo esc_html((string) (100 - (int) $s['sell_tech_share_pct'])); ?>%</strong></div>
        </div>

        <div class="bxw-admin-card">
            <h2>Assistente BALLX (Workspace Interno — Custo Real de IA, Sem Markup)</h2>
            <p>Provisiona ou sincroniza o workspace interno <code><?php echo esc_html($s['assistant_merchant_id']); ?></code> no WatBot com acesso ao Bot Data API de pedidos, rifas e parceiros.</p>
            <button type="button" id="bxw-btn-provision-assistant" class="button button-primary">Provisionar / Sincronizar Assistente BALLX</button>
            <span id="bxw-provision-status" class="bxw-inline-status"></span>
        </div>

        <div class="bxw-admin-card">
            <h2>Lojistas Conectados</h2>
            <?php if (empty($rows)) : ?>
                <p class="description">Nenhum lojista conectado ainda. Os lojistas aparecerão aqui automaticamente ao clicar em "Conectar WatBot" no painel Dokan.</p>
            <?php else : ?>
                <table class="widefat striped">
                    <thead><tr><th>Loja</th><th>E-mail</th><th>Plano</th><th>Status</th><th>WhatsApp</th><th>Uso de IA</th><th>Atualizado</th></tr></thead>
                    <tbody>
                    <?php foreach ($rows as $r) : ?>
                        <tr>
                            <td><strong><?php echo esc_html($r['business_name']); ?></strong></td>
                            <td><?php echo esc_html($r['email']); ?></td>
                            <td><?php echo esc_html($r['plan']); ?></td>
                            <td><?php echo esc_html($r['status']); ?></td>
                            <td><?php echo !empty($r['whatsapp_connected']) ? esc_html($r['display_phone'] ?: 'Conectado') : 'Pendente'; ?></td>
                            <td><?php echo esc_html($r['ai_replies_used'] . ' / ' . ($r['ai_monthly_limit'] !== null ? $r['ai_monthly_limit'] : '∞')); ?></td>
                            <td><?php echo esc_html($r['updated_at']); ?></td>
                        </tr>
                    <?php endforeach; ?>
                    </tbody>
                </table>
            <?php endif; ?>
        </div>
        <?php
    }

    private static function render_assistant_tab($s) {
        ?>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>" class="bxw-admin-card">
            <?php wp_nonce_field(self::NONCE_SETTINGS); ?>
            <input type="hidden" name="action" value="bxw_save_settings" />
            <input type="hidden" name="bxw_tab" value="assistant" />
            <h2>Configuração do Assistente BALLX (Chat Flutuante)</h2>
            <table class="form-table">
                <tr>
                    <th>Ativar Widget no Site</th>
                    <td><label><input type="checkbox" name="bxw[assistant_enabled]" value="1" <?php checked($s['assistant_enabled'], '1'); ?> /> Exibir o chat no canto inferior direito</label></td>
                </tr>
                <tr>
                    <th>Workspace ID Interno</th>
                    <td><input type="text" name="bxw[assistant_merchant_id]" value="<?php echo esc_attr($s['assistant_merchant_id']); ?>" class="regular-text" /></td>
                </tr>
                <tr>
                    <th>Título / Subtítulo</th>
                    <td>
                        <input type="text" name="bxw[assistant_title]" value="<?php echo esc_attr($s['assistant_title']); ?>" class="regular-text" placeholder="Assistente BALLX" />
                        <input type="text" name="bxw[assistant_subtitle]" value="<?php echo esc_attr($s['assistant_subtitle']); ?>" class="regular-text" placeholder="Suporte oficial em tempo real" />
                    </td>
                </tr>
                <tr>
                    <th>Mensagem de Boas-vindas</th>
                    <td><textarea name="bxw[assistant_greeting]" rows="3" class="large-text"><?php echo esc_textarea($s['assistant_greeting']); ?></textarea></td>
                </tr>
                <tr>
                    <th>WhatsApp de Suporte (opcional)</th>
                    <td><input type="text" name="bxw[assistant_whatsapp_number]" value="<?php echo esc_attr($s['assistant_whatsapp_number']); ?>" class="regular-text" placeholder="5511999999999" /></td>
                </tr>
                <tr>
                    <th>Co-branding no Cabeçalho</th>
                    <td><label><input type="checkbox" name="bxw[assistant_show_branding]" value="1" <?php checked($s['assistant_show_branding'], '1'); ?> /> Mostrar "Powered by Sell Tech • WatBot"</label></td>
                </tr>
                <tr>
                    <th>Módulos de Consulta da Loja</th>
                    <td>
                        <label><input type="checkbox" name="bxw[assistant_bot_api_enabled]" value="1" <?php checked($s['assistant_bot_api_enabled'], '1'); ?> /> Consultas ao vivo ligadas</label><br/>
                        <label><input type="checkbox" name="bxw[bot_mod_order_status]" value="1" <?php checked($s['bot_mod_order_status'], '1'); ?> /> Pedidos &amp; Rastreio</label> &nbsp;
                        <label><input type="checkbox" name="bxw[bot_mod_raffle_tickets]" value="1" <?php checked($s['bot_mod_raffle_tickets'], '1'); ?> /> Bilhetes de Rifa</label> &nbsp;
                        <label><input type="checkbox" name="bxw[bot_mod_raffle_result]" value="1" <?php checked($s['bot_mod_raffle_result'], '1'); ?> /> Resultado de Rifa</label> &nbsp;
                        <label><input type="checkbox" name="bxw[bot_mod_partners]" value="1" <?php checked($s['bot_mod_partners'], '1'); ?> /> Onde usar BALLX</label> &nbsp;
                        <label><input type="checkbox" name="bxw[bot_mod_store_contact]" value="1" <?php checked($s['bot_mod_store_contact'], '1'); ?> /> Contato da Loja</label>
                    </td>
                </tr>
                <tr>
                    <th>Meta Key do Rastreio</th>
                    <td><input type="text" name="bxw[tracking_meta_key]" value="<?php echo esc_attr($s['tracking_meta_key']); ?>" class="regular-text" /> <span class="description">Campo salvo pelo BALLX Shipping no pedido.</span></td>
                </tr>
            </table>
            <?php submit_button('Salvar Configurações do Assistente'); ?>
        </form>

        <div class="bxw-admin-card" id="bxw-kb-manager">
            <h2>Treinamento e FAQ (Base de Conhecimento Gemini no WatBot)</h2>
            <p class="description">Tudo que você adiciona ou edita aqui sincroniza direto com o cérebro RAG do WatBot (zero erro de PHP/REST).</p>
            <div class="bxw-kb-form">
                <input type="hidden" id="bxw-kb-doc-id" value="" />
                <input type="text" id="bxw-kb-title" class="large-text" placeholder="Ex.: Como funciona o cashback em BALLX?" />
                <textarea id="bxw-kb-content" rows="4" class="large-text" placeholder="Escreva a resposta completa que o Assistente BALLX deve usar..."></textarea>
                <div class="bxw-kb-actions">
                    <button type="button" id="bxw-kb-save" class="button button-primary">Salvar FAQ no WatBot</button>
                    <button type="button" id="bxw-kb-cancel" class="button" style="display:none;">Cancelar Edição</button>
                    <button type="button" id="bxw-kb-refresh" class="button">Atualizar Lista</button>
                    <span id="bxw-kb-status" class="bxw-inline-status"></span>
                </div>
            </div>
            <div id="bxw-kb-list" class="bxw-kb-list">
                <p class="description">Carregando FAQs...</p>
            </div>
        </div>
        <?php
    }

    private static function render_plans_tab($s) {
        ?>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>" class="bxw-admin-card">
            <?php wp_nonce_field(self::NONCE_SETTINGS); ?>
            <input type="hidden" name="action" value="bxw_save_settings" />
            <input type="hidden" name="bxw_tab" value="plans" />
            <h2>Planos e Pacotes de IA (Fonte Única de Preços)</h2>
            <table class="form-table">
                <tr><th>Plano Fundador (R$/mês)</th><td><input type="text" name="bxw[plan_founder_price_brl]" value="<?php echo esc_attr($s['plan_founder_price_brl']); ?>" class="small-text" /> &nbsp; Limite de vagas: <input type="text" name="bxw[plan_founder_slots]" value="<?php echo esc_attr($s['plan_founder_slots']); ?>" class="small-text" /></td></tr>
                <tr><th>Preço Cheio / Mínimo (R$)</th><td>Cheio: <input type="text" name="bxw[plan_full_price_brl]" value="<?php echo esc_attr($s['plan_full_price_brl']); ?>" class="small-text" /> &nbsp; Mínimo c/ BALLX: <input type="text" name="bxw[plan_min_price_brl]" value="<?php echo esc_attr($s['plan_min_price_brl']); ?>" class="small-text" /></td></tr>
                <tr><th>Respostas IA Inclusas/mês</th><td><input type="text" name="bxw[plan_included_ai_replies]" value="<?php echo esc_attr($s['plan_included_ai_replies']); ?>" class="small-text" /></td></tr>
                <tr><th>Pacotes Extras (R$)</th><td>
                    1.000: <input type="text" name="bxw[pack_1000_price_brl]" value="<?php echo esc_attr($s['pack_1000_price_brl']); ?>" class="small-text" /> &nbsp;
                    2.000: <input type="text" name="bxw[pack_2000_price_brl]" value="<?php echo esc_attr($s['pack_2000_price_brl']); ?>" class="small-text" /> &nbsp;
                    3.000: <input type="text" name="bxw[pack_3000_price_brl]" value="<?php echo esc_attr($s['pack_3000_price_brl']); ?>" class="small-text" /> &nbsp;
                    10.000: <input type="text" name="bxw[pack_10000_price_brl]" value="<?php echo esc_attr($s['pack_10000_price_brl']); ?>" class="small-text" />
                </td></tr>
                <tr><th>Divisão Sell Tech (%) / Carência (dias)</th><td><input type="text" name="bxw[sell_tech_share_pct]" value="<?php echo esc_attr($s['sell_tech_share_pct']); ?>" class="small-text" />% &nbsp; / &nbsp; <input type="text" name="bxw[grace_days]" value="<?php echo esc_attr($s['grace_days']); ?>" class="small-text" /> dias</td></tr>
            </table>
            <?php submit_button('Salvar Regras de Planos'); ?>
        </form>
        <?php
    }

    private static function render_payout_section() {
        global $wpdb;
        $table = BXW_Activator::payout_ledger_table();
        $rows = $wpdb->get_results("SELECT * FROM {$table} ORDER BY period_month DESC, id DESC LIMIT 100", ARRAY_A);
        $gross = 0.0;
        $st = 0.0;
        $bx = 0.0;
        $ai_usd = 0.0;
        foreach ((array) $rows as $r) {
            $gross += (float) $r['gross_brl'];
            $st += (float) $r['sell_tech_share_brl'];
            $bx += (float) $r['ballx_share_brl'];
            $ai_usd += (float) $r['actual_ai_cost_usd'];
        }
        ?>
        <div class="bxw-kpi-grid">
            <div class="bxw-kpi-card"><span>Receita Bruta Acumulada</span><strong><?php echo esc_html(BXW_Utils::format_brl($gross)); ?></strong></div>
            <div class="bxw-kpi-card"><span>Sell Tech (35%)</span><strong><?php echo esc_html(BXW_Utils::format_brl($st)); ?></strong></div>
            <div class="bxw-kpi-card"><span>BALLX (65%)</span><strong><?php echo esc_html(BXW_Utils::format_brl($bx)); ?></strong></div>
            <div class="bxw-kpi-card"><span>Custo Real IA Interna (USD)</span><strong>$<?php echo esc_html(number_format($ai_usd, 4)); ?></strong></div>
        </div>
        <div class="bxw-admin-card">
            <h2>Extrato Mensal de Repasse (Somente Leitura)</h2>
            <?php if (empty($rows)) : ?>
                <p class="description">Nenhum lançamento registrado ainda neste período.</p>
            <?php else : ?>
                <table class="widefat striped">
                    <thead><tr><th>Mês</th><th>Lojista</th><th>Tipo</th><th>Bruto</th><th>Sell Tech (35%)</th><th>BALLX (65%)</th><th>IA Interna (USD)</th><th>Status</th></tr></thead>
                    <tbody>
                    <?php foreach ($rows as $r) : ?>
                        <tr>
                            <td><?php echo esc_html($r['period_month']); ?></td>
                            <td><?php echo esc_html($r['external_merchant_id']); ?></td>
                            <td><?php echo esc_html($r['entry_type']); ?></td>
                            <td><?php echo esc_html(BXW_Utils::format_brl($r['gross_brl'])); ?></td>
                            <td><?php echo esc_html(BXW_Utils::format_brl($r['sell_tech_share_brl'])); ?></td>
                            <td><?php echo esc_html(BXW_Utils::format_brl($r['ballx_share_brl'])); ?></td>
                            <td>$<?php echo esc_html(number_format((float) $r['actual_ai_cost_usd'], 4)); ?></td>
                            <td><?php echo esc_html($r['status']); ?></td>
                        </tr>
                    <?php endforeach; ?>
                    </tbody>
                </table>
            <?php endif; ?>
        </div>
        <?php
    }

    private static function render_settings_tab($s) {
        global $wpdb;
        $logs_table = BXW_Activator::webhook_events_table();
        $logs = $wpdb->get_results("SELECT * FROM {$logs_table} ORDER BY received_at DESC LIMIT 20", ARRAY_A);
        $webhook_url = rest_url(BXW_REST_NS . '/webhook');
        $bot_base_url = rest_url(BXW_REST_NS);
        ?>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>" class="bxw-admin-card">
            <?php wp_nonce_field(self::NONCE_SETTINGS); ?>
            <input type="hidden" name="action" value="bxw_save_settings" />
            <input type="hidden" name="bxw_tab" value="settings" />
            <h2>Credenciais da API &amp; Ambiente</h2>
            <p class="description">Deixe um campo de chave em branco para manter o valor atual salvo com segurança.</p>
            <table class="form-table">
                <tr>
                    <th>Ambiente</th>
                    <td>
                        <select name="bxw[environment]">
                            <option value="staging" <?php selected($s['environment'], 'staging'); ?>>Staging / Teste (teste.ballx.store)</option>
                            <option value="production" <?php selected($s['environment'], 'production'); ?>>Produção (ballx.store)</option>
                        </select>
                    </td>
                </tr>
                <tr><th>URL da API WatBot</th><td><input type="url" name="bxw[api_base_url]" value="<?php echo esc_attr($s['api_base_url']); ?>" class="regular-text" /></td></tr>
                <tr><th>Partner API Key</th><td><input type="password" name="bxw[partner_api_key]" value="" class="regular-text" placeholder="<?php echo esc_attr($s['partner_api_key'] !== '' ? 'Salva: ' . BXW_Utils::mask_secret($s['partner_api_key']) : 'Cole BALLX_PARTNER_API_KEY'); ?>" /></td></tr>
                <tr><th>Webhook Secret (HMAC)</th><td><input type="password" name="bxw[webhook_secret]" value="" class="regular-text" placeholder="<?php echo esc_attr($s['webhook_secret'] !== '' ? 'Salvo: ' . BXW_Utils::mask_secret($s['webhook_secret']) : 'Cole BALLX_WEBHOOK_SECRET'); ?>" /></td></tr>
                <tr><th>Bot Data API Key</th><td><input type="password" name="bxw[bot_api_key]" value="" class="regular-text" placeholder="<?php echo esc_attr($s['bot_api_key'] !== '' ? 'Salva: ' . BXW_Utils::mask_secret($s['bot_api_key']) : 'Cole BALLX_BOT_API_KEY'); ?>" /></td></tr>
                <tr>
                    <th>Nível de Log</th>
                    <td>
                        <select name="bxw[log_level]">
                            <option value="off" <?php selected($s['log_level'], 'off'); ?>>Desligado</option>
                            <option value="normal" <?php selected($s['log_level'], 'normal'); ?>>Erros e Eventos (padrão)</option>
                            <option value="debug" <?php selected($s['log_level'], 'debug'); ?>>Completo (debug)</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <th>URLs para configurar no WatBot</th>
                    <td>
                        <p><strong>Webhook URL:</strong> <code><?php echo esc_html($webhook_url); ?></code></p>
                        <p><strong>Bot Data Base URL:</strong> <code><?php echo esc_html($bot_base_url); ?></code></p>
                    </td>
                </tr>
            </table>
            <p class="submit">
                <button type="submit" class="button button-primary">Salvar Credenciais</button>
                <button type="button" id="bxw-btn-test-conn" class="button">Testar Conexão com WatBot</button>
                <span id="bxw-test-conn-status" class="bxw-inline-status"></span>
            </p>
        </form>

        <div class="bxw-admin-card">
            <h2>Últimos Webhooks Recebidos</h2>
            <?php if (empty($logs)) : ?>
                <p class="description">Nenhum webhook recebido ainda.</p>
            <?php else : ?>
                <table class="widefat striped">
                    <thead><tr><th>Data</th><th>Evento</th><th>Delivery ID</th><th>Account ID</th><th>Status</th></tr></thead>
                    <tbody>
                    <?php foreach ($logs as $log) : ?>
                        <tr>
                            <td><?php echo esc_html($log['received_at']); ?></td>
                            <td><code><?php echo esc_html($log['event_type']); ?></code></td>
                            <td><code><?php echo esc_html($log['delivery_id']); ?></code></td>
                            <td><?php echo esc_html((string) $log['account_id']); ?></td>
                            <td><?php echo esc_html($log['status']); ?></td>
                        </tr>
                    <?php endforeach; ?>
                    </tbody>
                </table>
            <?php endif; ?>
        </div>
        <?php
    }
    /* ===== FIM BLOCO 3 — RENDERIZAÇÃO DO ADMIN (END BLOCK 3) ===== */
}
