=== BALLX WatBot Connect ===
Contributors: selltechind, ballx
Tags: whatsapp, crm, ai-assistant, dokan, woocommerce, mercado-pago, kanban
Requires at least: 6.2
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 4.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Official bridge between ballx.store (WordPress/WooCommerce/Dokan) and WatBot by Sell Tech IND. Productions.

== Description ==

**BALLX WatBot Connect** integrates WordPress, WooCommerce, Mercado Pago, and Dokan with the **WatBot** WhatsApp CRM & Business Automation Platform powered by Sell Tech IND. Productions — giving BALLX users the **exact same experience** as WatBot 100% natively inside the BALLX dashboard.

Key features in v4.0.0:

* **Full WatBot Parity Dashboard** — Time-range toggles (Today / 7d / 30d / 90d), operational attention cards, 5 KPI cards, message volume stacked bar chart, clickable reply queue, pipeline summary, campaigns/automations overview, and recent activity feed.
* **WatBot-Parity Inbox with 24h Template Re-Engagement & AI Draft** — Conversation status filters, agent assignment, AI auto-reply toggle, 24-hour window timer pill, expired-window amber banner with one-click approved **Templates** modal, and **AI Draft** button.
* **Contacts Full CRUD + Tags + Custom Fields + CSV Import** — Search, tag filtering, Create/Edit/Delete contacts via slide-over drawer, manage Tags & Custom Fields, bulk CSV import, internal notes, and JSON export.
* **Kanban Pipelines & Deals Full CRUD** — Multi-pipeline selector, auto-seeded 5 WatBot stages (`New Lead` → `Won`), 6 analytics KPI tiles, drag-and-drop Kanban board, New Pipeline modal, and New/Edit Deal slide-over drawer (`Title`, `Contact`, `Value`, `Currency`, `Expected Close Date`, `Stage`, `Assigned To`, `Status`, `Notes`).
* **Broadcasts & Templates Full CRUD** — Campaign launcher (All Contacts / By Tag / Manual Phones), Meta template sync, draft template creation, and delete actions.
* **Automations Full CRUD** — Create, edit, toggle active/paused, and delete reply automations with trigger & keyword configuration.
* **AI Agents & PDF/Word Knowledge Base** — System prompt, auto-reply controls, `.pdf`/`.docx`/`.txt`/`.md` upload, FAQ CRUD, and Mercado Pago extra credit packs.
* **Settings & Strict WhatsApp Connection Toggle** — When connected, hides all setup forms and displays ONLY the connected account summary + Disconnect button; when disconnected, shows Direct Cloud API & Embedded Signup. Includes Workspace Profile & Media Mirroring settings.
* **Assistente BALLX Dual-Logo Popup** — Displays both official **Sell Tech** and **WatBot** logos, crisp black `"Continuar no WhatsApp ↗"` link, exact circular close/send buttons, and circular loading spinners.
* **Circular Loading Indicators & WCAG AA Contrast Audit** — Every fetch, modal, drawer, and button state displays clean circular spinners and high-contrast theme-proof colors.

== Installation ==

1. Upload `ballx-watbot-connect-4.0.0.zip` in **Plugins → Add New → Upload Plugin** and choose **Replace current with uploaded** (do NOT delete v3 first, so existing saved keys and database tables are preserved).
2. Activate the plugin. Existing settings, Mercado Pago subscriptions, and database tables are preserved automatically.
3. Open **BALLX WatBot → Configurações & Logs** and verify your API URL and credentials with **Testar Conexão com WatBot**.

== Changelog ==

= 4.0.0 =
* Added official **Sell Tech** and **WatBot** logos inside the Assistente BALLX popup header and brand bar.
* Changed `"Continuar no WhatsApp ↗"` link text to crisp `#000000` black on `#DCFCE7` green strip for maximum readability.
* Fixed Assistente BALLX Close (`×`) and Send buttons to exact circular shapes (`34×34px` / `38×38px`) using inline SVG icons and theme-proof `!important` rules.
* Added circular progress spinners across the Assistente BALLX popup and every portal tab, table, drawer, modal, and button loading state.
* Rebuilt portal with exact WatBot parity across all 8 modules: Dashboard, Inbox, Contacts, Pipelines (Kanban), Broadcasts & Templates, Automations, AI Agents & KB, and Settings.
* Added strict WhatsApp connected-state UX: hides setup forms when connected and shows only account metadata + Disconnect button.
* Added 24-hour expired-window Templates modal inside Inbox (bypasses 24h block via approved WhatsApp template re-engagement) plus AI Draft button.
* Implemented full Create / Read / Update / Delete (CRUD) across Contacts, Tags, Custom Fields, Pipelines, Deals, Templates, Broadcasts, Automations, FAQs, and Settings.
* Full dark/gold WCAG AA contrast audit on every button, input, `<select>`, `<option>`, modal, drawer, badge, and hover/focus/disabled state.

= 3.0.0 =
* Fixed Assistente BALLX floating button CSS minifier `calc()` bug, added Mercado Pago subscription gate, native Dark & Gold portal, PDF/Word Knowledge upload, and Direct Cloud API registration.

= 2.0.0 =
* Multi-role portal ("Mouth & Ear") hooks, dedicated admin capabilities, `/health` diagnostics, and PluginAuditor fixes.

= 1.0.0 =
* Initial release for `teste.ballx.store` validation.
