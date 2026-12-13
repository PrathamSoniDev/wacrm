<p align="center">
  <img src="./public/brand/watbot-logo.png" alt="WatBot – By Sell Tech IND. Productions" width="380" />
</p>

# WatBot – By Sell Tech IND. Productions

> **WhatsApp CRM & Business Automation Platform** — Shared Team Inbox, Contact CRM, Sales Pipelines, Template Broadcasts, No-Code Automations, Visual Flows, AI-Assisted Replies, Super Admin Panel, and Automated Monthly Resend Reports on the official WhatsApp Business Cloud API.

- **Developer:** Sell Tech IND. Productions
- **Official Website:** [https://selltechindproductions.in/](https://selltechindproductions.in/)
- **Support Email:** [info@selltechindproductions.in](mailto:info@selltechindproductions.in)
- **Phone / WhatsApp Support:** +91 8107734889 ([Chat on WhatsApp](https://wa.me/918107734889))
- **Repository:** [https://github.com/PrathamSoniDev/wacrm](https://github.com/PrathamSoniDev/wacrm)

---

## Core Platform Features

- **Public Brand Website (`/`, `/about`, `/support`, `/privacy`, `/terms`)** — Marketing homepage with product preview, feature cards, industry solutions, security overview, FAQ, SEO metadata, `sitemap.xml`, and `robots.txt`.
- **Global Floating WhatsApp Support Button** — Direct one-click WhatsApp support (`+91 8107734889`) across public and authenticated pages.
- **Shared Team Inbox (`/inbox`)** — Multi-agent WhatsApp Cloud API inbox with assignments, status filters, media mirroring, reactions, quick replies, and 24-hour window indicators.
- **Contact CRM (`/contacts`)** — Phone & BSUID deduplication, tags, custom fields, internal notes, and CSV bulk import.
- **Sales Pipelines (`/pipelines`)** — Customizable Kanban pipelines, stages, currency settings, and deal conversion tracking.
- **Broadcast Campaigns (`/broadcasts`)** — Meta-approved template campaigns with variable personalization and live delivery/read/reply metrics.
- **Automations & Visual Flows (`/automations`, `/flows`)** — Triggered multi-step automations and node-based interactive button/list flows.
- **AI Assistant & Knowledge Base (`/agents`)** — Bring-your-own OpenAI, Anthropic, or OpenAI-compatible key for inbox reply drafts, bounded auto-reply bots, human handoff summaries, and FTS/pgvector knowledge retrieval.
- **Public REST API (`/api/v1`) & Outbound Webhooks** — Scoped API keys and HMAC-signed webhooks.
- **Platform Super Admin Panel (`/admin`)** — Protected platform-wide administration dashboard for workspace management, user suspension, WhatsApp integration monitoring, analytics + CSV export, platform settings, audit logs, and monthly report oversight.
- **Automated Monthly Reports via Resend** — Scheduled monthly workspace performance emails sent on the 1st of each month at ~9:00 AM in the workspace's configured timezone (default `Asia/Kolkata`), with idempotent delivery history and manual retry.

---

## Quick Start

```bash
git clone https://github.com/PrathamSoniDev/wacrm.git
cd wacrm
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000` for the public WatBot homepage, `/login` or `/signup` to authenticate, `/dashboard` for the workspace CRM, and `/admin` for the Platform Super Admin panel.

---

## Database Migrations (Supabase)

Apply all SQL migrations in `supabase/migrations/` in numeric order (`001_initial_schema.sql` through `061_platform_admin_and_reports.sql`):

```bash
supabase db push
```

Migration `061_platform_admin_and_reports.sql` adds:
- `accounts.status` (`active` / `suspended`) and `profiles.is_suspended` (with trigger guards against client-side privilege/suspension tampering)
- `whatsapp_config.last_webhook_at` & `last_webhook_error`
- `platform_admins`, `platform_settings`, `platform_activity_logs`
- `monthly_report_preferences` & `monthly_report_history` (with a partial unique index `idx_monthly_report_unique_scheduled` preventing duplicate monthly sends)

---

## Environment Variables

See `.env.example` and `.env.local.example` for the full reference:

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anonymous public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only Supabase service-role key (never expose to client) |
| `ENCRYPTION_KEY` | Yes | 64-char hex AES-256-GCM key for WhatsApp tokens & BYOK AI keys |
| `META_APP_SECRET` | Yes (WhatsApp) | Meta App Secret for `X-Hub-Signature-256` verification |
| `META_APP_ID` | Optional | Required for image-header template resumable uploads |
| `NEXT_PUBLIC_SITE_URL` | Recommended | Canonical production URL (`https://watbot.selltechindproductions.in`) |
| `NEXT_PUBLIC_APP_LOCALE` | Optional | UI locale (`en`, `pt`, `es`, `ko`; defaults to `en`) |
| `ALLOWED_INVITE_HOSTS` | Optional | Comma-separated host allowlist for invite link generation |
| `PLATFORM_SUPER_ADMIN_USER_IDS` | Optional | Comma-separated Supabase Auth UUIDs for initial Super Admin bootstrap |
| `PLATFORM_SUPER_ADMIN_EMAILS` | Optional | Comma-separated verified emails for initial Super Admin bootstrap |
| `RESEND_API_KEY` | For Reports | Server-only Resend API key (`re_...`, configure in `production` only) |
| `RESEND_FROM_EMAIL` | For Reports | Verified sender address, e.g. `WatBot Reports <reports@selltechindproductions.in>` |
| `RESEND_WEBHOOK_SECRET` | Optional | Svix signing secret for `POST /api/webhooks/resend` delivery tracking |
| `CRON_SECRET` | For Vercel Schedules | Bearer token automatically sent by Vercel Schedules/Cron |
| `MONTHLY_REPORT_CRON_SECRET` | Optional | Additional secret accepted by `/api/reports/cron` |
| `AUTOMATION_CRON_SECRET` | Optional | Additional secret accepted by `/api/automations/cron` & `/api/flows/cron` |

> **AI Provider Keys (OpenAI / Anthropic / OpenAI-compatible):** Stored per-workspace encrypted in `ai_configs` using `ENCRYPTION_KEY` via **Agents / Settings** — global `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` env vars are not required.

---

## Deploying to Vercel

### 1. Project & Runtime Configuration

- **Framework:** Next.js (`16.3.8`, Turbopack, default Node.js Fluid Compute Functions on Node `26.x`).
- **Regions:** `vercel.json` pins server functions to `hnd1` (Tokyo) to match the linked Supabase project region (`Northeast Asia / Tokyo`).
- **Excluded Assets:** `.vercelignore` excludes non-runtime media and docs directories (`WatBot_Promotional_Video`, `WatBot_Social_Media_Campaign`, `mcp-server`, `docs`, `.env*`) so deployment bundles remain small.
- **Storage:** Media downloads/uploads mirror directly to Supabase Storage buckets (`avatars`, `flow-media`, `chat-media`); no local filesystem persistence is used.

### 2. CLI Setup & Deployment Sequence

```bash
npm i -g vercel@latest
vercel login
vercel link --yes --project watbot --scope prathamsonidevs-projects

# Configure env vars cleanly (piping secrets via stdin without shell history)
vercel env ls

# Validate locally before deploying
npm run typecheck
npm run lint
npm test
npm run build

# Deploy Preview first, inspect, then promote/deploy Production
vercel deploy
vercel deploy --prod
```

### 3. Supabase Production Auth Configuration

In **Supabase Dashboard → Authentication → URL Configuration**, set:
- **Site URL:** `https://watbot.selltechindproductions.in`
- **Redirect URLs:**
  - `https://watbot.selltechindproductions.in/auth/callback`
  - `https://watbot.selltechindproductions.in/login`
  - `https://watbot.selltechindproductions.in/dashboard`
  - `http://localhost:3000/auth/callback` *(local development only)*

### 4. Meta WhatsApp Business Cloud API Webhook

1. Set `META_APP_SECRET` in Vercel (`Production` environment) and redeploy.
2. In **Meta Developer Dashboard → WhatsApp → Configuration → Webhook**:
   - **Callback URL:** `https://watbot.selltechindproductions.in/api/whatsapp/webhook`
   - **Verify Token:** Use the verify token configured in your workspace WhatsApp settings (`/settings`).
   - **Subscribe fields:** `messages` and `message_template_status_update`.

### 5. Resend Configuration & Monthly Report Scheduler

1. Verify your sending domain in [Resend](https://resend.com/) (`selltechindproductions.in` is verified).
2. Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in **Production only** (keep them unset in Preview so staging deployments never email customers).
3. *(Optional)* In Resend Webhooks, add endpoint `https://watbot.selltechindproductions.in/api/webhooks/resend` for `email.delivered`, `email.bounced`, `email.failed`, and `email.complained`, then add `RESEND_WEBHOOK_SECRET` in Vercel Production and redeploy.
4. **Vercel Schedules (`vercel.json`):**
   - `monthly-reports` (`30 * 1 * *` UTC → `/api/reports/cron`): runs hourly at `:30` UTC on day 1 (`03:30 UTC` = `09:00 AM Asia/Kolkata`) so each workspace receives its report once at ~9:00 AM in its configured timezone, guarded by `monthly_report_history` unique indexing.
   - `automations-drain` (`*/15 * * * *` → `/api/automations/cron`): processes delayed automation steps and stalled/expired wait states.
   - `flows-timeout-sweep` (`*/15 * * * *` → `/api/flows/cron`): sweeps timed-out interactive flow runs.
   - All three endpoints authenticate `Authorization: Bearer <CRON_SECRET>` or route-specific `x-cron-secret` headers via `verifyCronRequest` (`src/lib/cron/verify-secret.ts`).

### 6. Connecting a Custom Domain

1. In Vercel Dashboard (**watbot → Settings → Domains**) or via CLI (`vercel domains add <domain>`), attach your custom domain and update DNS `CNAME` / `A` records as instructed.
2. Update `NEXT_PUBLIC_SITE_URL` in Vercel `production` to `https://<your-custom-domain>`, update Supabase Auth **Site URL** / **Redirect URLs**, and redeploy (`vercel deploy --prod`) so `sitemap.xml`, `robots.txt`, Open Graph tags, and Resend email links use the custom domain.

### 7. Troubleshooting

- **Cron returns `401`:** Verify `CRON_SECRET` is configured in Vercel `production` and redeploy after adding/updating env vars (`vercel schedules list` shows active schedules).
- **WhatsApp webhook rejects POSTs (`401`):** Set `META_APP_SECRET` in Vercel `production` and redeploy; unsigned payloads fail closed intentionally.
- **`ENCRYPTION_KEY` decrypt error:** Ensure the exact 64-character hex `ENCRYPTION_KEY` matches across deployments wherever tokens/AI keys were saved.
- **Resend webhook returns `503`:** Set `RESEND_WEBHOOK_SECRET` in Vercel `production` and redeploy.

---

## Provisioning the Initial Super Admin

Platform Super Admins are stored in `platform_admins` and are strictly separate from workspace `owner`/`admin` roles.

To provision your first Super Admin safely:
1. Sign up and confirm your email address in Supabase Auth.
2. Add your Supabase User UUID to `PLATFORM_SUPER_ADMIN_USER_IDS` (or your verified email to `PLATFORM_SUPER_ADMIN_EMAILS`) in Vercel `production` environment variables and redeploy.
3. Visit `/admin` while signed in. The server verifies your authenticated Supabase session and verified email/UUID, creates your `platform_admins` (`super_admin`) record automatically, and logs the bootstrap in `platform_activity_logs`.
4. Additional admins can then be managed from `/admin/users` by an existing `super_admin`.

---

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## License

[MIT](./LICENSE) — Developed by **Sell Tech IND. Productions**.
