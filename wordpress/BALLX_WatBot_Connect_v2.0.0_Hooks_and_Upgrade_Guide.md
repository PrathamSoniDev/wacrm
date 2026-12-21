# BALLX WatBot Connect v2.0.0 — Hooks, Filters & Upgrade Guide

> Developer reference for **BALLX Menu da Conta** ("Ear") integrating with **BALLX WatBot Connect v2.0.0** ("Mouth").
> Kept outside the distributed plugin ZIP for clean PluginAuditor packaging.

---

## 1. "Mouth & Ear" Architecture Overview

- **`BALLX WatBot Connect` (Mouth):** Owns API connections, `Assistente BALLX` chat widget, SSO, Meta Embedded Signup launch, webhooks, read-only Bot Data API, endpoints (`/dashboard/whatsapp-pro/` and `/minha-conta/whatsapp-pro/`), shortcodes, and reusable UI rendering (`BXW_Portal::render()`).
- **`BALLX Menu da Conta` (Ear):** Owns user-role detection, menu ordering, labels, and visibility rules across **Dokan (`Painel do Vendedor`)**, **`Minha Conta`**, **`Minhas lojas parceiras`**, and **`Portal do Afiliado`**.

### User Types Supported Out of the Box
| User Type | Recommended Destination | URL |
|---|---|---|
| Enabled Dokan Seller | `Painel do Vendedor` | `/dashboard/whatsapp-pro/` |
| Non-Dokan Partner / Affiliate / Physical Store / Customer | `Minha Conta` | `/minha-conta/whatsapp-pro/` |
| Dual Role (Seller + Affiliate/Partner) | Both visible simultaneously | Both URLs active |

---

## 2. Complete Hook & Filter Reference

### Menu Registration Controls
| Filter | Parameters | Default | Description |
|---|---|---|---|
| `ballx_watbot_portal_endpoint` | `string $endpoint` | `'whatsapp-pro'` | Customizes the URL slug for both Dokan & WooCommerce `Minha Conta`. |
| `ballx_watbot_register_dokan_menu` | `bool $auto, int $user_id` | Setting `auto_register_dokan_menu` | Return `false` if `BALLX Menu da Conta` manages the Dokan menu item itself. |
| `ballx_watbot_dokan_menu_item` | `array\|false $item, int $user_id` | `['title'=>'WhatsApp Pro', 'icon'=>..., 'url'=>..., 'pos'=>58]` | Customize label, icon, URL, position, or return `false` to hide. |
| `ballx_watbot_register_account_menu` | `bool $auto, int $user_id` | Setting `auto_register_account_menu` | Return `false` if `BALLX Menu da Conta` manages the `Minha Conta` menu item itself. |
| `ballx_watbot_account_menu_item` | `array\|string\|false $item, int $user_id` | `['slug'=>'whatsapp-pro', 'label'=>'WhatsApp Pro & IA']` | Customize label/slug, or return `false` to hide for a specific role. |

### Access, Destinations, Tabs & Return URL
| Filter | Parameters | Default | Description |
|---|---|---|---|
| `ballx_watbot_user_can_access_portal` | `bool $allowed, int $user_id, string $context` | `is_user_logged_in()` | Per-role gatekeeper (`$context`: `'dokan'`, `'my_account'`, `'shortcode'`, `'auto'`). |
| `ballx_watbot_user_destinations` | `array $destinations, int $user_id` | All active destinations for user | Reorder, add, or restrict destinations returned by `BXW_Portal::get_user_destinations()`. |
| `ballx_watbot_portal_tabs` | `array $tabs, int $user_id, string $context` | All 7 WatBot tabs | Show/hide/rename tabs (`plano`, `whatsapp`, `crm`, `automacoes`, `ia`, `abrir`, `desconto`). |
| `ballx_watbot_connect_return_url` | `string $url, int $user_id, string $context` | Portal URL for `$context` | Override where users land back after Meta Embedded Signup. |
| `ballx_watbot_show_assistant_widget` | `bool $enabled, int $user_id` | Setting `assistant_enabled` | Conditionally hide/show the floating `Assistente BALLX` chat button. |

### Actions Emitted
- `ballx_watbot_loaded` — fired after all modules bootstrap.
- `ballx_watbot_merchant_activated` `(int $wp_user_id, string $external_id, string $watbot_account_id, string $context)`
- `ballx_watbot_whatsapp_connected` `(string $ext_id, string $account_id, array $data)`
- `ballx_watbot_whatsapp_disconnected` `(string $ext_id, string $account_id, array $data)`
- `ballx_watbot_usage_threshold` `(string $event_type, string $ext_id, array $data)`
- `ballx_watbot_lead_created` `(string $ext_id, string $account_id, array $data)`
- `ballx_watbot_service_incident` `(array $data)`

---

## 3. Copy-Paste Example for `BALLX Menu da Conta`

```php
// 1. Keep seller-only users in Dokan; keep non-Dokan partners/affiliates in Minha Conta;
//    let dual-role users (seller + affiliate) see BOTH.
add_filter( 'ballx_watbot_register_account_menu', function ( $auto, $user_id ) {
    $is_seller    = function_exists( 'dokan_is_user_seller' ) && dokan_is_user_seller( $user_id );
    $is_affiliate = user_can( $user_id, 'ballx_affiliate' ); // replace with your real check
    if ( $is_seller && ! $is_affiliate ) {
        return false; // Seller-only: stays inside Painel do Vendedor
    }
    return true; // Non-Dokan partner/affiliate/customer OR dual-role: sees Minha Conta tab
}, 10, 2 );

// 2. Rename the Minha Conta tab dynamically
add_filter( 'ballx_watbot_account_menu_item', function ( $item, $user_id ) {
    $item['label'] = 'Meu WhatsApp Pro';
    return $item;
}, 10, 2 );

// 3. Render the full portal directly inside any custom BALLX tab/template
if ( class_exists( 'BXW_Portal' ) ) {
    BXW_Portal::render( get_current_user_id(), 'my_account' );
}
```

### Shortcodes
- `[ballx_watbot_connect context="shortcode"]` — compact one-click Connect WatBot card.
- `[ballx_watbot_panel context="my_account"]` — full 7-tab WatBot portal embeddable inside any page.

---

## 4. Custom Capabilities (Restricted Admin Access)
Registered automatically on `administrator` upon activation/upgrade:
- **`bxw_manage_watbot`** — full access to the `BALLX WatBot` admin panel without requiring full WordPress Administrator rights.
- **`bxw_view_payout`** — read-only access to `Repasse Sell Tech`.

---

## 5. Upgrading from v1.0.0 to v2.0.0 (Zero Data Loss)
1. In **WP Admin → Plugins → Add New → Upload Plugin**, upload `ballx-watbot-connect-2.0.0.zip`.
2. Choose **Replace current with uploaded**. All 3 saved staging keys, settings, and DB tables are preserved.
3. `BXW_Activator::maybe_upgrade()` automatically grants the new capabilities, switches cron from 300s to native `'hourly'`, and flushes rewrite rules for `/minha-conta/whatsapp-pro/`.
4. Open **BALLX WatBot → Configurações & Logs** and click **Testar Conexão com WatBot**.
