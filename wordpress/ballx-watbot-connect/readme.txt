=== BALLX WatBot Connect ===
Contributors: selltechind, ballx
Tags: whatsapp, crm, ai-assistant, dokan, woocommerce
Requires at least: 6.2
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 2.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Official bridge between ballx.store (WordPress/WooCommerce/Dokan) and WatBot by Sell Tech IND. Productions.

== Description ==

**BALLX WatBot Connect** integrates WordPress, WooCommerce, and Dokan with the **WatBot** WhatsApp CRM & Business Automation Platform powered by Sell Tech IND. Productions.

Key features in v2.0.0:

* **Assistente BALLX** — Floating AI web chat powered by WatBot's Gemini RAG engine with resilient REST + `admin-ajax.php` JSON proxy and theme-isolated styling.
* **Multi-Role Portal ("Mouth & Ear")** — Unified WhatsApp Pro portal supporting Dokan sellers (`Painel do Vendedor`), non-Dokan partners/affiliates/physical stores/customers (`Minha Conta`), and dual-role accounts via clean hooks and filters for `BALLX Menu da Conta`.
* **One-Click Connect WatBot SSO** — Reuses existing BALLX user credentials to provision or enter WatBot directly into Dashboard, Inbox, Contacts, Pipeline, Campaigns, Automations, Templates, AI Settings, Analytics, or Meta Embedded Signup.
* **Live FAQ / Knowledge Base Sync** — Manage Assistente BALLX training entries inside WP Admin.
* **Signed Webhooks & Read-Only Bot Data API** — HMAC-SHA256 verified webhooks and phone-locked read-only order/raffle/partner lookup routes.
* **Repasse Sell Tech Transparency Panel** — Read-only 35% / 65% revenue-share ledger protected by the dedicated `bxw_view_payout` capability.

== Installation ==

1. Upload `ballx-watbot-connect-2.0.0.zip` in **Plugins → Add New → Upload Plugin** (choose **Replace current with uploaded** when upgrading from v1.0.0).
2. Activate the plugin. All existing keys, settings, and database tables are preserved automatically.
3. Open **BALLX WatBot → Configurações & Logs** and verify your API URL and credentials with **Testar Conexão com WatBot**.

== Changelog ==

= 2.0.0 =
* Fixed Assistente BALLX launcher click bug (`wp_footer` priority 10 + resilient `DOMContentLoaded` bootstrap).
* Protected `"AI"` badge from browser auto-translation (`translate="no"` / `notranslate`) and isolated button CSS from Motta theme overrides.
* Added unified multi-role portal (`BXW_Portal`) with WooCommerce `Minha Conta` endpoint (`/minha-conta/whatsapp-pro/`), shortcodes, and complete hook/filter contract for `BALLX Menu da Conta`.
* Expanded portal tabs with quick-launch SSO links to all WatBot features (Inbox, CRM, Pipeline, Broadcasts, Automations, Templates, AI Settings, Analytics).
* Added dedicated `bxw_manage_watbot` and `bxw_view_payout` capabilities for restricted admin access.
* Upgraded Test Connection to use `/api/partner/v1/health` with full diagnostic feedback and HTML 404 detection.
* Resolved all PluginAuditor security, performance, accessibility, standards, and multisite compatibility checks (SQL `%i` prepared queries, object/transient caching, N+1 elimination, hourly cron, labeled form controls, minified assets, and clean ZIP packaging).

= 1.0.0 =
* Initial release for `teste.ballx.store` validation.
