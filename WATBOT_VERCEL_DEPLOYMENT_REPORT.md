# WatBot Vercel Deployment Report

**Product:** WatBot – By Sell Tech IND. Productions  
**Updated:** 2026-12-11  
**Status:** Live on Vercel Production at **`https://watbot.selltechindproductions.in/`**

---

## 1. Vercel Project Name

- **Project Name:** `watbot` (`prj_Dgmsjck0EVux9e5SvrPEcqUycI0T`)
- **Team / Scope:** `prathamsonidevs-projects` (`team_JeoyaupnGUDAX4LlK8CFKIHR`)
- **Connected Git Repository:** `https://github.com/PrathamSoniDev/wacrm` (Production branch: `main`)

## 2. Deployment URLs

- **Latest Production Deployment:** `https://watbot-isg6c4e7x-prathamsonidevs-projects.vercel.app` (`dpl_3wtQNQHTukNpaaSot2Jydz4NG6EQ`, state: `READY`)
- **Latest Preview Deployment:** `https://watbot-k6c1p8z91-prathamsonidevs-projects.vercel.app` (`dpl_GSqzDbbxxxMRBbzZ1VjA294xtgfn`, state: `READY`)

## 3. Production URL & Custom Domain Verification

- **Primary Production Custom Domain:** `https://watbot.selltechindproductions.in/` (`status: ok`, `domainStatus: configured-correctly`, `attached: true`, `verified: true`)
- **Secondary Project Alias:** `https://watbot-prathamsonidevs-projects.vercel.app`
- **DNS Verification:** Authoritative CNAME `watbot.selltechindproductions.in` → `1e45cece0bd00db1.vercel-dns-017.com.` (`64.29.17.65`, `216.198.79.65`)
- **SSL / HTTPS Status:** TLS certificate issued (`cert_HNVoaqk1h9EstQbsizi87VV3`, valid until `2027-03-10T16:48:34.000Z`); `http://watbot.selltechindproductions.in/` redirects `308` to `https://watbot.selltechindproductions.in/`

## 4. Framework and Build Settings

- **Framework Preset:** Next.js (`16.3.8`, Turbopack; React `19.2.4`; TypeScript `6`)
- **Root Directory:** `.`
- **Build Command:** `next build` (via `package.json` `"build": "next build"`)
- **Output Directory:** Next.js default
- **Package Manager / Node Runtime:** `npm` (`npm@10.9.9`), Vercel Runtime `nodejs26.x`
- **Function Region:** `hnd1` (Tokyo) via `vercel.json` — co-located with the linked Supabase Tokyo project
- **Application & Settings Updates Applied:**
  - Temporarily hid **Login & Security** from both desktop and mobile Settings rails (`SHOW_LOGIN_SECURITY_SETTINGS = false` in `src/components/settings/settings-sections.ts`, redirecting `?tab=security` cleanly to Overview while leaving `SecurityPanel`, `PasswordForm`, `SessionsCard`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, and `/auth/callback` intact).
  - Centralized `https://watbot.selltechindproductions.in` (`BRAND.appUrl` / `BRAND.appHost`) and `getSiteUrl()` / `getCanonicalUrl()` in `src/lib/brand.ts` across metadata, Open Graph, JSON-LD, sitemap, robots, and webhook URL fallback, while keeping `BRAND.website` (`https://selltechindproductions.in/`) as the developer company site.

## 5. Production Environment Variable Names Configured

*(Verified via `vercel env ls production`; secret values intentionally omitted.)*

| Variable Name | Vercel Type | Configured Environments | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Config | Production, Preview, Development | Linked to Supabase Tokyo project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Config | Production, Preview, Development | Public anon key with RLS enabled |
| `NEXT_PUBLIC_APP_LOCALE` | Config | Production, Preview, Development | `en` |
| `NEXT_PUBLIC_SITE_URL` | Config | Production, Development | `https://watbot.selltechindproductions.in` (Prod), `http://localhost:3000` (Dev) |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret (Prod/Prev), Config (Dev) | Production, Preview, Development | Server-only privileged operations |
| `ENCRYPTION_KEY` | Secret (Prod/Prev), Config (Dev) | Production, Preview, Development | 64-char hex AES-256-GCM key |
| `CRON_SECRET` | Secret (Prod/Prev), Config (Dev) | Production, Preview, Development | Used by Vercel Schedules Bearer auth |
| `AUTOMATION_CRON_SECRET` | Secret (Prod/Prev), Config (Dev) | Production, Preview, Development | Shared secret for automation/flow crons |
| `META_APP_SECRET` | Secret | Production | Present in Vercel Production for `X-Hub-Signature-256` verification |
| `RESEND_API_KEY` | Secret | Production only | Omitted from Preview to prevent accidental customer emails |
| `RESEND_FROM_EMAIL` | Config | Production only | Verified sender on `selltechindproductions.in` |
| `RESEND_WEBHOOK_SECRET` | Secret | Production | Present in Vercel Production for Svix webhook verification |
| `MONTHLY_REPORT_CRON_SECRET` | Secret | Production only | Dedicated monthly cron secret |

## 6. Optional / Unconfigured Environment Variables

1. **`META_APP_ID`** *(Optional)* — Needed only for resumable image-header WhatsApp template uploads.
2. **`PLATFORM_SUPER_ADMIN_EMAILS`** or **`PLATFORM_SUPER_ADMIN_USER_IDS`** *(Optional bootstrap for `/admin`)* — Not set in `vercel env ls production`; add when bootstrapping the first `super_admin` user.

## 7. Supabase Connection Status

- **Status:** Connected and verified live from `https://watbot.selltechindproductions.in`.
- **Project:** `xypxkwduhdonlgeflocx` (`whatsapp-automation-crm`, region `Northeast Asia (Tokyo)`).
- **Schema & Migrations:** Migrations `001` through `061_platform_admin_and_reports.sql` applied and synced.
- **Production Connectivity Proof:** Calling `/api/automations/cron` and `/api/flows/cron` on `https://watbot.selltechindproductions.in` returned HTTP `200` querying live PostgreSQL tables/RPCs.
- **Dashboard Action Required:** Ensure **Authentication → URL Configuration** sets **Site URL** to `https://watbot.selltechindproductions.in` and includes `https://watbot.selltechindproductions.in/auth/callback` (plus `http://localhost:3000/auth/callback` for local dev).

## 8. WhatsApp Webhook Status

- **Callback URL:** `https://watbot.selltechindproductions.in/api/whatsapp/webhook`
- **Status:** `META_APP_SECRET` is configured in Production; endpoint responds `400` without verify params and rejects unsigned `POST` requests with `401`. Confirm the Meta Developer Dashboard callback URL points to `https://watbot.selltechindproductions.in/api/whatsapp/webhook`.

## 9. Resend Integration Status

- **Status:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `RESEND_WEBHOOK_SECRET` are configured in Vercel Production (`selltechindproductions.in` verified in Resend).
- **Webhook Endpoint:** `https://watbot.selltechindproductions.in/api/webhooks/resend` actively checks Svix signatures (`POST` without headers returns `400`).
- **Email URL Generation:** Monthly report email templates resolve dashboard links from `NEXT_PUBLIC_SITE_URL` (`https://watbot.selltechindproductions.in`). Live report sends were not triggered during smoke testing to avoid emailing customers.

## 10. Monthly Scheduler Status

Registered and active via Vercel Schedules (`vercel.json`):

| Schedule Name | Schedule Expression | Target Endpoint | Method | State |
|---|---|---|---|---|
| `monthly-reports` | `30 * 1 * *` | `/api/reports/cron` | `GET` | `active` |
| `automations-drain` | `*/15 * * * *` | `/api/automations/cron` | `GET` | `active` |
| `flows-timeout-sweep` | `*/15 * * * *` | `/api/flows/cron` | `GET` | `active` |

## 11. Build & Regression Test Results

- `npm run typecheck`: Passed (`0` errors)
- `npm run lint`: Passed (`0` errors; pre-existing warnings only)
- `npm run test`: Passed (`167` test files, `1,756` tests passed, `0` failed — includes `src/components/settings/settings-sections.test.ts` and `src/lib/brand.test.ts`)
- `npm run build`: Passed cleanly (`Next.js 16.3.8 Turbopack`, `84` static pages + dynamic/API routes)

## 12. Live Production Smoke Tests (`https://watbot.selltechindproductions.in`)

- `http://watbot.selltechindproductions.in/` → `308` redirect to `https://watbot.selltechindproductions.in/`
- `GET /`, `/login`, `/signup`, `/forgot-password`, `/support`, `/about`, `/privacy`, `/terms`, `/manifest.webmanifest`, `/opengraph-image` → `200` (`watbot-zeta.vercel.app` and `localhost` absent)
- `GET /robots.txt`, `/sitemap.xml` → `200` (configured with `https://watbot.selltechindproductions.in`)
- `GET /dashboard`, `/settings`, `/settings?tab=security`, `/admin` (unauthenticated) → `307` redirect to `/login`
- `GET /api/admin/overview` (unauthenticated) → `401`
- `GET /api/automations/cron` (Bearer `CRON_SECRET`) → `200 {"processed":0,"expired":0,"requeued":0}`
- `GET /api/flows/cron` (Bearer `CRON_SECRET`) → `200 {"swept":0}`
- `GET /api/whatsapp/webhook` (no params) → `400`; `POST /api/whatsapp/webhook` (unsigned) → `401`; `POST /api/webhooks/resend` (missing Svix headers) → `400`
- **Headless Chromium Playwright (`1440×900` desktop & `390×844` mobile):** `/`, `/login`, `/signup`, and `/forgot-password` all rendered HTTP `200` with `0` horizontal overflow and `0` uncaught `pageerror` exceptions.
- **Note on Metadata Canonical Format:** Next.js normalizes `<link rel="canonical">` and `og:url` from `metadataBase` (`https://watbot.selltechindproductions.in`) without a trailing slash, while `sitemap.xml` and JSON-LD `SoftwareApplication.url` include `https://watbot.selltechindproductions.in/`.

## 13. Remaining Manual Verification Outside Codebase

1. **Supabase Dashboard (`xypxkwduhdonlgeflocx` → Authentication → URL Configuration):** Confirm **Site URL** is `https://watbot.selltechindproductions.in` and **Redirect URLs** includes `https://watbot.selltechindproductions.in/auth/callback`, `https://watbot.selltechindproductions.in/login`, `https://watbot.selltechindproductions.in/dashboard`, and `http://localhost:3000/auth/callback`.
2. **Meta Developer Dashboard & Resend Webhooks:** Confirm Meta WhatsApp Callback URL is `https://watbot.selltechindproductions.in/api/whatsapp/webhook` and Resend webhook URL is `https://watbot.selltechindproductions.in/api/webhooks/resend` (updating away from temporary `vercel.app` URLs if previously registered).
3. **Interactive Signed-In Manual Check:** Sign in via `/login` on `https://watbot.selltechindproductions.in/login`, navigate to `/settings` to visually confirm **Login & Security** is hidden while other tabs work cleanly, and optionally send a single test report via **Settings → Monthly reports**.
