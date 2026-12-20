# BALLX WatBot Connect — Class Structure Map (`v1.0.0`)

Follows the official **BALLX Plugin Method** (`BALLX Parceiros` v1.2.4 + `BALLX Sócio` v3.7.1 templates).

## 1. File Map (Template vs. New)

| File | Origin | Purpose |
|---|---|---|
| `ballx-watbot-connect.php` | Parceiros template | Main bootstrap, `BXW_VERSION = '1.0.0'`, grouped includes, `every_5_minutes` cron schedule, local asset registration, `ballx_watbot_loaded` hook. |
| `uninstall.php` | Parceiros template | Conservative cleanup: removes options, cron, and `bxw_` transients only. **Never drops tables or deletes data.** |
| `includes/class-bxw-activator.php` | Parceiros + Rifa template | Creates `bxw_merchants`, `bxw_webhook_events`, `bxw_payout_ledger` tables via `dbDelta`, seeds defaults, grants `bxw_view_payout` cap, schedules cron, flushes URLs. |
| `includes/class-bxw-deactivator.php` | Parceiros template | Clears cron and flushes rewrite rules without deleting data. |
| `includes/class-bxw-utils.php` | New (1.0.0) | Phone normalization, read-only verified phone lookup, constant-time HMAC-SHA256 verification (`t=<unix>,v1=<hex>`), rate limiting, output-buffer cleanup. |
| `includes/class-bxw-settings.php` | Parceiros template | Single `get_defaults()` covering API keys, `Assistente BALLX`, bot-data toggles, plan/AI-pack pricing, and isolated email sender. |
| `includes/class-bxw-logger.php` | Sócio template | Writes to `WooCommerce → Status → Logs` (`source: ballx-watbot`), masks sensitive keys, observer-only (`try/catch`). |
| `includes/class-bxw-api-client.php` | New (1.0.0) | All outbound calls to WatBot Partner API v1 (`connect`, `merchants`, `sso`, `embedded-signup`, `usage`, `leads`, `webchat/messages`, `knowledge`). |
| `includes/class-bxw-webhook-receiver.php` | New (1.0.0) | `POST /wp-json/ballx-watbot/v1/webhook` with HMAC verification, replay protection, and delivery deduplication. |
| `includes/class-bxw-bot-data-api.php` | New (1.0.0) | 5 read-only endpoints under `/wp-json/ballx-watbot/v1/` protected by `bot_api_key` and buyer verified-phone lock. |
| `includes/class-bxw-assistant-widget.php` | New (1.0.0) | Bottom-right floating `Assistente BALLX` widget with `"Powered by Sell Tech • WatBot"` header link + buffered REST & `admin-ajax` chat proxy. |
| `includes/class-bxw-dokan-panel.php` | Adapter / Parceiros template | Dokan `"WhatsApp Pro"` 6-tab panel + `[ballx_watbot_connect]` shortcode + one-click Connect WatBot SSO flow using existing BALLX credentials. |
| `includes/class-bxw-admin.php` | New (1.0.0) | WP Admin `BALLX WatBot` (Overview, FAQ Trainer, Plans, Repasse Sell Tech, Settings & Logs) + restricted `bxw_view_payout` view. |

## 2. Public Hooks ("Megazord")
- `ballx_watbot_loaded`
- `ballx_watbot_merchant_activated`
- `ballx_watbot_whatsapp_connected`
- `ballx_watbot_whatsapp_disconnected`
- `ballx_watbot_usage_threshold`
- `ballx_watbot_lead_created`
- `ballx_watbot_service_incident`
- `ballx_watbot_cron_tick`

## 3. REST Routes (`/wp-json/ballx-watbot/v1/`)
- `POST /webhook` — Inbound WatBot webhooks (HMAC-SHA256 verified)
- `POST /assistant/chat` — Frontend proxy for `Assistente BALLX` (nonce + IP rate limit + `admin-ajax.php` fallback)
- `GET /order-status?phone=...` — Read-only WooCommerce order lookup (verified buyer phone only)
- `GET /raffle-tickets?phone=...` — Read-only `ballx_raffle_tickets` lookup (verified buyer phone only)
- `GET /raffle-result` — Public winning numbers from `ballx_raffle_prizes` / `ballx_raffle_winners`
- `GET /partners?city=...` — Read-only `ballx_parceiro` (`_bxp_*`) lookup
- `GET /store-contact?product_id=...` — Store WhatsApp lookup via Dokan

## 4. First-Installation Test Checklist (`teste.ballx.store`)
1. Upload `ballx-watbot-connect.zip` via **Plugins → Add New → Upload Plugin** and click **Activate**.
2. Confirm no PHP errors occur and **BALLX WatBot** appears in WP Admin.
3. Open **BALLX WatBot → Configurações & Logs**, paste `BALLX_PARTNER_API_KEY`, `BALLX_WEBHOOK_SECRET`, and `BALLX_BOT_API_KEY`, and click **Salvar Credenciais**.
4. Click **Testar Conexão com WatBot** and confirm success.
5. In **Visão Geral & Lojistas**, click **Provisionar / Sincronizar Assistente BALLX**.
6. In **Assistente BALLX (FAQ)**, add a test FAQ and verify it appears in the list.
7. Open `https://teste.ballx.store/` and send a test message inside the bottom-right **Assistente BALLX** chat widget.
8. Open **Painel do Vendedor → WhatsApp Pro** (or a page with `[ballx_watbot_connect]`) and click **Conectar WatBot & WhatsApp** — verify it auto-signs into WatBot using the existing BALLX account and opens the WhatsApp onboarding screen.
9. Verify deactivation clears cron cleanly and uninstall preserves all tables.
