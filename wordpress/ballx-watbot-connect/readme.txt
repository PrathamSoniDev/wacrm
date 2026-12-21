=== BALLX WatBot Connect ===
Contributors: selltechind, ballx
Tags: whatsapp, crm, ai-assistant, dokan, woocommerce, mercado-pago
Requires at least: 6.2
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 3.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Official bridge between ballx.store (WordPress/WooCommerce/Dokan) and WatBot by Sell Tech IND. Productions.

== Description ==

**BALLX WatBot Connect** integrates WordPress, WooCommerce, Mercado Pago, and Dokan with the **WatBot** WhatsApp CRM & Business Automation Platform powered by Sell Tech IND. Productions.

Key features in v3.0.0:

* **100% Native Inside-BALLX Portal (Dark & Gold UI)** — Every WatBot feature (Overview & Analytics, WhatsApp Connection, Live Inbox, CRM & Leads, Campaigns & Templates, Automations, and Gemini AI / FAQ / Document Knowledge Base) runs directly inside BALLX with zero redirects to external WatBot pages.
* **Mercado Pago Subscription Gate** — Integrates with BALLX's existing WooCommerce + Mercado Pago recurring product model (`_recurring_enabled = 'yes'`, monthly billing, dynamic BALLX token discount, idempotent fulfillment, hourly grace/expiration check, and Addendum No. 1 Section 1.5 non-commercial staging test tagging).
* **Assistente BALLX (Fixed Visibility)** — Floating AI web chat powered by WatBot's Gemini RAG engine with valid minified `calc()` CSS rules, theme isolation, and resilient REST + `admin-ajax.php` JSON proxy.
* **Word (`.docx`) & PDF (`.pdf`) Knowledge Base Upload** — Upload documents for Gemini RAG directly from WP Admin (`Assistente BALLX`) and the merchant portal (`IA, FAQ & Docs`).
* **Direct Cloud API WhatsApp Registration** — Connect a tenant's WhatsApp Business number using `Phone Number ID`, `WABA ID`, and `Access Token` with zero Facebook popup/dropdown, alongside strict single-tenant `phone_number_id` ownership locking (optional popup Embedded Signup remains available).
* **Multi-Role Portal ("Mouth & Ear")** — Exposes clean hooks/filters and capabilities (`bxw_manage_watbot`, `bxw_view_payout`) for `BALLX Menu da Conta`.
* **Signed Webhooks & Read-Only Bot Data API** — HMAC-SHA256 verified webhooks and phone-locked read-only order/raffle/partner lookup routes.

== Installation ==

1. Upload `ballx-watbot-connect-3.0.0.zip` in **Plugins → Add New → Upload Plugin** and choose **Replace current with uploaded** (do NOT delete v2 first, so existing saved keys and database tables are preserved).
2. Activate the plugin. Database schema migrations run automatically via `dbDelta()`.
3. Open **BALLX WatBot → Configurações & Logs** and verify your API URL and credentials with **Testar Conexão com WatBot**.
4. Open **BALLX WatBot → Planos & Pacotes de IA** to map (or auto-create) your WooCommerce + Mercado Pago recurring product IDs.

== Changelog ==

= 3.0.0 =
* Fixed Assistente BALLX floating button visibility bug caused by CSS minifier stripping spaces inside `calc()` expressions, and added plain `right`/`bottom` fallbacks.
* Rebuilt the merchant portal stylesheet (`bxw-dokan.css`) with a native BALLX Dark & Gold palette scoped under `#bxw-portal-root` so all text, tabs, inputs, tables, and buttons are crisp and legible.
* Added `BXW_Subscription` Mercado Pago + WooCommerce subscription gate blocking unpaid portal usage and AJAX actions, supporting recurring products, BALLX token discounts, idempotent fulfillment, hourly expiration/grace cron, and Addendum No. 1 Section 1.5 `staging_test` non-commercial tagging.
* Rebuilt `BXW_Portal` and `bxw-dokan.js` with 7 native inside-BALLX tabs powered by WatBot Partner APIs & webhooks (no forced redirects to WatBot dashboard).
* Added Word (`.docx`), PDF (`.pdf`), and plain-text (`.txt`/`.md`) Knowledge Base upload in both WP Admin (`Assistente BALLX`) and the merchant portal (`IA, FAQ & Docs`).
* Added Direct Cloud API WhatsApp connection (`Phone Number ID`, `WABA ID`, `Access Token`) alongside single-tenant `phone_number_id` locking so merchants never see shared Facebook number dropdowns.
* Fixed CSS minifier in build script to preserve whitespace around `+` and `-` operators inside `calc()`.

= 2.0.0 =
* Fixed Assistente BALLX launcher click bug (`wp_footer` priority 10 + resilient `DOMContentLoaded` bootstrap).
* Protected `"AI"` badge from browser auto-translation (`translate="no"` / `notranslate`) and isolated button CSS from Motta theme overrides.
* Added unified multi-role portal (`BXW_Portal`) with WooCommerce `Minha Conta` endpoint (`/minha-conta/whatsapp-pro/`), shortcodes, and complete hook/filter contract for `BALLX Menu da Conta`.
* Added dedicated `bxw_manage_watbot` and `bxw_view_payout` capabilities for restricted admin access.
* Upgraded Test Connection to use `/api/partner/v1/health` with full diagnostic feedback and HTML 404 detection.
* Resolved all PluginAuditor security, performance, accessibility, standards, and multisite compatibility checks.

= 1.0.0 =
* Initial release for `teste.ballx.store` validation.
