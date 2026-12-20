<?php
/**
 * Single source of truth for all BALLX WatBot Connect settings.
 * Origin: Modeled on BALLX Parceiros BXP_Settings.
 * Security rule: Secrets are never overwritten when form inputs are blank or masked.
 */

if (!defined('ABSPATH')) {
    exit;
}

class BXW_Settings {

    const OPTION_KEY = 'bxw_settings';

    /* =====================================================================
     * INÍCIO BLOCO 1 — PADRÕES ÚNICOS (START BLOCK 1 — SINGLE DEFAULTS)
     * ===================================================================== */
    public static function get_defaults() {
        return [
            // API & Environment
            'environment'                => 'staging', // staging | production
            'api_base_url'               => 'https://watbot.selltechindproductions.in',
            'partner_api_key'            => '',
            'webhook_secret'             => '',
            'bot_api_key'                => '',
            'log_level'                  => 'normal', // off | normal | debug

            // Assistente BALLX Floating Widget
            'assistant_enabled'          => '1',
            'assistant_title'            => 'Assistente BALLX',
            'assistant_subtitle'         => 'Suporte oficial em tempo real',
            'assistant_greeting'         => 'Olá! 👋 Sou o Assistente BALLX. Posso ajudar com pedidos, rastreio, rifas, parceiros ou dúvidas da loja. Como posso te ajudar hoje?',
            'assistant_placeholder'      => 'Escreva sua dúvida...',
            'assistant_whatsapp_number'  => '',
            'assistant_show_branding'    => '1',
            'assistant_merchant_id'      => 'ballx-store-main',
            'assistant_bot_api_enabled'  => '1',

            // Bot Data Read-Only Module Toggles
            'bot_mod_order_status'       => '1',
            'bot_mod_raffle_tickets'     => '1',
            'bot_mod_raffle_result'      => '1',
            'bot_mod_partners'           => '1',
            'bot_mod_store_contact'      => '1',
            'tracking_meta_key'          => '_ballx_tracking_code',

            // Plan & AI Pack Pricing (config-driven, never hardcoded in views)
            'plan_founder_price_brl'     => '149',
            'plan_founder_slots'         => '50',
            'plan_full_price_brl'        => '499',
            'plan_min_price_brl'         => '299',
            'plan_included_ai_replies'   => '1000',
            'pack_1000_price_brl'        => '39',
            'pack_2000_price_brl'        => '69',
            'pack_3000_price_brl'        => '99',
            'pack_10000_price_brl'       => '249',
            'max_token_discount_pct'     => '40',
            'sell_tech_share_pct'        => '35',
            'grace_days'                 => '5',

            // Isolated Email Sender Settings
            'email_from_name'            => 'BALLX WatBot',
            'email_from_address'         => 'notificacao@ballx.store',
        ];
    }

    public static function init() {
        // Settings are saved explicitly with nonce + manage_options in BXW_Admin.
    }

    public static function get_all() {
        $defaults = self::get_defaults();
        $saved = get_option(self::OPTION_KEY, []);
        if (!is_array($saved)) {
            $saved = [];
        }
        return array_merge($defaults, $saved);
    }

    public static function get($key, $fallback = null) {
        $all = self::get_all();
        if (array_key_exists($key, $all)) {
            return $all[$key];
        }
        return $fallback;
    }

    /**
     * Sanitizes and persists a partial or full settings update.
     * Preserves existing secret fields if left blank or still containing "***".
     */
    public static function save($input) {
        if (!is_array($input)) {
            return self::get_all();
        }

        $current = self::get_all();
        $defaults = self::get_defaults();
        $next = $current;

        $secret_keys = ['partner_api_key', 'webhook_secret', 'bot_api_key'];
        $toggle_keys = [
            'assistant_enabled',
            'assistant_show_branding',
            'assistant_bot_api_enabled',
            'bot_mod_order_status',
            'bot_mod_raffle_tickets',
            'bot_mod_raffle_result',
            'bot_mod_partners',
            'bot_mod_store_contact',
        ];
        $textarea_keys = ['assistant_greeting'];

        foreach (array_keys($defaults) as $key) {
            if (!array_key_exists($key, $input)) {
                continue;
            }
            $val = $input[$key];

            if (in_array($key, $secret_keys, true)) {
                $trimmed = is_string($val) ? trim($val) : '';
                if ($trimmed !== '' && strpos($trimmed, '***') === false) {
                    $next[$key] = sanitize_text_field($trimmed);
                }
            } elseif (in_array($key, $toggle_keys, true)) {
                $next[$key] = ($val === '1' || $val === 1 || $val === true) ? '1' : '0';
            } elseif ($key === 'api_base_url') {
                $url = esc_url_raw(trim((string) $val));
                $next[$key] = $url !== '' ? rtrim($url, '/') : $defaults['api_base_url'];
            } elseif ($key === 'environment') {
                $next[$key] = ($val === 'production') ? 'production' : 'staging';
            } elseif ($key === 'log_level') {
                $next[$key] = in_array($val, ['off', 'normal', 'debug'], true) ? $val : 'normal';
            } elseif ($key === 'email_from_address') {
                $email = sanitize_email((string) $val);
                $next[$key] = $email !== '' ? $email : $defaults['email_from_address'];
            } elseif ($key === 'assistant_whatsapp_number') {
                $next[$key] = BXW_Utils::normalize_phone((string) $val);
            } elseif (in_array($key, $textarea_keys, true)) {
                $next[$key] = sanitize_textarea_field((string) $val);
            } else {
                $next[$key] = sanitize_text_field((string) $val);
            }
        }

        update_option(self::OPTION_KEY, $next);
        return $next;
    }
    /* ===== FIM BLOCO 1 — PADRÕES ÚNICOS (END BLOCK 1) ===== */
}
