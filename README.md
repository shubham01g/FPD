# Final Pass Down

### *"My Life · My Wishes · My Way"*

**[finalpassdown.com](https://finalpassdown.com)**: a secure digital legacy platform.

> **Current version:** live at finalpassdown.com since 1 December 2026. This README describes the code on `main` as of that date. Prices and feature flags are stored in the database and can be changed from the admin portal, so the live site is the final word on numbers.

---

## What is Final Pass Down?

Everything a person builds over a lifetime ends up scattered: wills in a drawer, accounts in email, passwords in their head, wishes never written down. When they die, the people they love have to piece it together while grieving.

Final Pass Down (FPD) gives a person one place to organise all of it (documents, records, wishes, messages, contacts) and decide who receives what, and when. After their passing, verified Legacy Contacts can unlock and download the account in an orderly, protected way.

**Who it's for**

- **Individuals and families** who want to spare their loved ones confusion, conflict and lost money.
- **People who need help with technology.** The White Glove service sets up the account for them over the phone.
- **Professionals** (estate attorneys, advisors, insurance agents, funeral homes) who refer clients through the Affiliate and Partner programs.
- **Organisations** that want to offer FPD under their own brand through White Label packages.

---

## Contents

1. [What's live](#1-whats-live)
2. [Portals and pages](#2-portals-and-pages)
3. [Member features](#3-member-features)
4. [Plans and pricing](#4-plans-and-pricing)
5. [Legacy access: contacts, claims and the Continuation Fee](#5-legacy-access-contacts-claims-and-the-continuation-fee)
6. [Security and encryption](#6-security-and-encryption)
7. [Admin portal](#7-admin-portal)
8. [Programs: White Glove, Affiliate, Partner, White Label, Vital Clone](#8-programs)
9. [Tech stack and project layout](#9-tech-stack-and-project-layout)
10. [Running locally](#10-running-locally)
11. [Environment variables and secrets](#11-environment-variables-and-secrets)
12. [Backend API (`server` edge function)](#12-backend-api-server-edge-function)
13. [Database and migrations](#13-database-and-migrations)
14. [Billing (Stripe)](#14-billing-stripe)
15. [Deploying](#15-deploying)
16. [Email](#16-email)
17. [Known gaps](#17-known-gaps)
18. [Other documents in this repo](#18-other-documents-in-this-repo)
19. [Contact](#19-contact)

---

## 1. What's live

The most recent releases, newest first:

| Date (2026) | Change | PR |
|---|---|---|
| 1 Dec | Mobile fixes for the public site and member portal (cut-off, squeezed and misaligned elements at phone widths) | #37, #38, #39 |
| 1 Dec | White Glove moved from the landing-page header to the footer; equal spacing between header buttons | #35, #36 |
| 1 Dec | Browser **Back** works on the public site; a Back button inside the member portal | #35 |
| 1 Dec | New members go straight from the confirmation email into their account; branded Supabase Auth emails | #34 |
| 1 Dec | Moved to **finalpassdown.com**. The old `fpd-alpha.vercel.app` and `fpd-theta.vercel.app` addresses redirect with the path kept | #33 |
| Nov | Vital Clone opens in a new tab at vitalclone.ai | #31, #32 |
| 28 Nov | Public legal pages and a one-time terms acceptance before the dashboard | #30 |
| 26 Nov | **Starter** restored as a paid plan ($1.99/mo or $19.10/yr) | #29 |
| Nov | Vital Clone partnership: launcher page, one-click sign-in, partner link and clickwrap | #25, #27 |
| Oct–Nov | Stripe billing went live; four pre-production audits fixed money paths, security gaps and copy that described features that didn't exist | — |

**FPD has no free plan.** A new account has no plan and sees **Choose your plan** until Stripe confirms a purchase or an admin grants a plan. Invited Legacy and Guardian contacts, and Partner or White Label buyers, don't need a plan of their own.

---

## 2. Portals and pages

FPD is a single-page React app. Each portal has its own sign-in and access rules.

| Portal | Path | Who | Sign-in |
|---|---|---|---|
| Public site | `/` | Everyone | — |
| Member portal | `/dashboard` (`/login`, `/signup`) | Account holders | Supabase Auth with optional 2FA |
| Admin portal | `/admin` (`/admin/login`, `/admin/accept`) | FPD staff | Supabase Auth, an admin account and a second factor |
| Partner portal | `/partner`, `/partner/onboard` | Referral partners and White Label buyers | Supabase Auth |
| Concierge portal | `/concierge` (`/concierge/login`) | White Glove specialists | Supabase Auth; sees assigned clients only |
| Contact access | `/access`, `/contact-accept/:token` | Invited Legacy and Guardian contacts | Invite link, security word, then sign-in |

**Pages opened from a link** (no portal sign-in needed):

| Path | Purpose |
|---|---|
| `/legacy-claim/:token` | A Legacy Contact reports a passing and uploads the death certificate |
| `/message/:token` | A loved one opens a delivered Message to Loved Ones |
| `/waiver/:token` | A White Glove client signs the authorisation waiver |
| `/vault-reset/:token` | Reset the encrypted-vault passphrase (this erases the data it protected) |
| `/reset-password` | Account password reset |
| `/terms`, `/privacy`, `/refund-policy`, `/security` | Legal pages (text in `src/app/legal/`) |

The app installs as a PWA on phones and computers and supports web push notifications.

---

## 3. Member features

The member sidebar (`src/app/components/Layout.tsx`):

| Group | Sections |
|---|---|
| **Overview** | Dashboard · Ask Carlos (written help guide) · Legacy Contacts · Guardian Contacts |
| **Digital File Cabinet** | File Cabinet (categorised folders, custom folders and sub-folders, scanner) · Legacy Vault Export · Folders & Reminders · Calendar |
| **Wishes & Trusts** | Final Wishes (funeral planning, bequests, end-of-life documents) · Wills and Living Trusts |
| **Life Records** | Medical Info · Financial Records · Insurance Policies · Receipts & Expenses (receipt OCR, tax year, send to CPA) · Assets & Property · Utilities · Family & Memories (photos, videos, audio recordings) · Pet Records · Messages to Loved Ones · Digital Diary · Job History · ID Keeper · Warranties · Travel Planner · Favorite Places |
| **Family Life** | Daycare Information · Kids' Activities |
| **People & Contacts** | Family & Friends (groups, email blast) · Emergency Contacts · Pet Emergency Contacts |
| **Security & Account** | Password Manager · Auto Pay & Subs · Activate Legacy Access · Disaster Protection |
| **Billing & Earn** | Account & Profile · Usage & Billing · Affiliate Program · White Glove Service · Vital Clone |

Notes on how some of these behave:

- **Uploads ask the server first.** Each upload is checked against the plan's storage allowance. Deleting a document also deletes the stored file.
- **Document scanner** (camera capture with a choice of scan styles) is available in the File Cabinet and the other upload points. Receipt scans go through in-browser OCR (`tesseract.js`); the result is a starting point the member reviews.
- **Messages to Loved Ones** are delivered by email after a passing is confirmed, through a private `/message/:token` link.
- **Legacy Vault Export** is a read-only preview of everything a Legacy Contact would receive, plus a full export once legacy access is unlocked.
- **Ask Carlos** is a written help guide that explains features and links to the right section. It doesn't call an AI model.
- **Terms gate.** Before the dashboard, every member accepts the current Terms, Privacy Policy, Refund Policy and Security statement once (five checkboxes, unlocked by scrolling). Acceptance is stored server-side in `legal_consents`. Changing the wording requires a new `LEGAL_CONSENT_VERSION` in `supabase/functions/server/lib/legalConsent.ts`, and then every member accepts again.

---

## 4. Plans and pricing

Live catalog (`GET /public/plans`, 1 Dec 2026):

| Plan (`id`) | Monthly | Yearly | Storage | Legacy + Guardian contacts | Overage |
|---|---|---|---|---|---|
| **Starter** (`starter`) | $1.99 | $19.10 | 1 GB | 1 | $0.50/GB |
| **Foundation** (`foundation`) | $9.99 | $95.90 | 50 GB | 3 | $0.40/GB |
| **Legacy Archive** (`family_archive`) | $24.99 | $239.90 | 250 GB | Unlimited | $0.40/GB |
| **Legacy Pro** (`legacy_pro`) | $49.99 | $479.90 | 500 GB | Unlimited | $0.40/GB |
| **Legacy Vault** (`legacy_vault`) | $129.99 | $1,247.90 | 1 TB | Unlimited | $0.40/GB |

- Every plan includes every core feature. The plans differ in storage, contact limits and support level.
- Storage over the allowance is metered per billing period and billed at the plan's overage rate, capped by default at one month's plan price.
- Subscriptions renew automatically. Checkout asks for explicit auto-renewal consent, which is recorded.
- Members can upgrade, downgrade, cancel and resume from **Usage & Billing**. Card management runs through the Stripe customer portal.
- The admin screen and the server refuse plan prices below $0.50.

**Add-ons and one-time purchases** (`billing_products`; prices from `GET /public/platform`):

| Product | Price |
|---|---|
| Disaster Protection add-on | $4.99/mo or $47.88/yr |
| Legacy Continuation Fee | $199 one-time (covers 24 months of legacy access) |
| White Glove setup | $99 one-time (also saves the card on file) |
| White Glove session | $25 per 30-minute block, charged after each session |
| Partner Program setup | $599 one-time |
| White Label packages | See [§8](#white-label) |

---

## 5. Legacy access: contacts, claims and the Continuation Fee

**Contact types**

| Type | What they get | Downloads |
|---|---|---|
| **Legacy Contact** | The full account after the passing is verified and the Continuation Fee is paid | Yes, once both conditions are met |
| **Guardian Contact** | View-only access to chosen sections while the member is alive, through the Access Portal (`/access`) | Never |
| **Emergency Contact** | Information only | — |
| **Pet Emergency Contact** | Information only | — |

Legacy and Guardian invites require a **preset security word** that the member shares with the contact separately. The contact accepts at `/contact-accept/:token`.

**How legacy access unlocks**

1. A Legacy Contact submits a **Legacy Claim** with the death certificate (`/legacy-claim/:token`).
2. An FPD admin reviews it in **Admin → Master Admin → Legacy Claims** and marks the account holder deceased. The account is then frozen: the portal shows a notice instead of the app, and the database refuses any further changes from that account.
3. The **$199 Legacy Continuation Fee** is paid, either by the member in advance or by the Legacy Contact afterwards.
4. With both the verified passing and the paid fee, the Legacy Contact can download the account.

Paying the fee alone doesn't unlock anything.

---

## 6. Security and encryption

This section states only what the code does today.

| Area | Implementation |
|---|---|
| **Browser-side encryption** | The **Password Manager**, **Auto Pay & Subs** credentials, **2FA details** and the **Secret Vault** are encrypted in the browser with AES-256-GCM. The key comes from a vault passphrase (PBKDF2-HMAC-SHA256, 600,000 iterations), which is never sent or stored. The server stores only ciphertext. A forgotten passphrase means that data is gone: `/vault-reset` starts over with empty data (`src/app/services/vaultCrypto.ts`). |
| **Other files and records** | Documents, photos, video, audio and record fields are stored in **private Supabase Storage buckets and Postgres tables**. They are protected by Row Level Security and Supabase's encryption at rest, **not** by browser-side encryption. |
| **Database** | Row Level Security on member data. Money and entitlement columns (plan, admin flag, fee paid, payments) can only be changed by the server, so members can't grant themselves a plan, admin rights or a paid fee (migrations 038 and 048). |
| **Member 2FA** | Authenticator app or SMS (Supabase MFA factors), or an email code. |
| **Admin access** | Real Supabase sign-in, plus an `admin_accounts` row with per-module View / Edit / Delete permissions. These are checked server-side on **every** `/admin/*` request, along with a second-factor requirement. An optional IP allowlist is available. |
| **Audit** | Every successful admin write is logged to `audit_logs` automatically. A per-user Audit Log tab is in the admin portal. |
| **Payments** | Stripe Checkout and the customer portal; FPD never handles card numbers. The Stripe webhook verifies the signature and is idempotent. |
| **Secrets at rest** | Enterprise API keys and payment-processor credentials entered in the admin portal are encrypted with `ENTERPRISE_KEY_ENCRYPTION_SECRET` (`server/lib/keyCrypto.ts`). |

> The client-supplied legal text (Terms, Security statement) is published word for word and describes some things the code doesn't do yet, including browser-side encryption of all files and media. That wording is under review with the client.

---

## 7. Admin portal

`/admin`, sidebar from `src/app/components/admin/AdminLayout.tsx`:

| Group | Screens |
|---|---|
| **Command Center** | **Master Admin** (tabs: Overview · Analytics · Users · Revenue · Storage · Legacy Claims · Payouts · Continuation Vault · Audit Log · System Health · Disaster Recovery · Push Notifications · Admin Team · Reports & Downloads) · **Admin Team & Roles** |
| **Programs** | Affiliate Admin · Partnership Admin · White Glove |
| **Operations** | ID Verification · Payouts · Subscription Config |
| **Developer** | Enterprise API · Email Templates · White Label · Legacy Vaults · WL Onboarding Control · Crypto Payments · Payment Processors |
| **System** | Settings (maintenance mode, feature flags, platform prices, Vital Clone partner link) |

Highlights:

- **Per-account billing:** view a member's Stripe subscription, change plan, grant a free plan, refund, or block overage (`AdminUserBillingPanel.tsx`).
- **Stripe panel:** **Sync catalog** creates or updates Stripe products and prices from the database (create products only this way, never by hand in Stripe). It also has health checks and test-mode helpers.
- **Admin Team:** invite admins by email (72-hour link), apply role presets (Super Admin, Operations, Finance, White Glove, Support, Content, Custom) and set per-module permissions. Only a Super Admin can grant admin access.
- **Users:** onboard a member manually, delete an account, mark an account deceased from a reviewed claim, and see the per-user audit trail.
- **Email Templates:** live, editable templates that the server actually sends. **Push Notifications** sends web push or email announcements.

---

## 8. Programs

### White Glove

A specialist sets the account up for the client over the phone.

- The client pays the **$99 setup** through Stripe Checkout, which also saves the card.
- The specialist runs a session timer in the **Concierge portal**. Each started 30-minute block is charged ($25) to the saved card when the session ends.
- Before acting for a client, the specialist sends an authorisation waiver by email; the client signs it at `/waiver/:token`.
- Clients can scan documents for their specialist.
- Admins manage clients, staff, waivers and billing in **Admin → White Glove**. Specialists see only their assigned clients.

### Affiliate

Members join from **Affiliate Program**, and an admin approves them. A `?ref=` link records the referrer at signup. Commissions are recorded on each paid invoice at the affiliate's current rate, for a limited period per referral, and are reversed on refunds. Payouts are handled in **Admin → Payouts**.

### Partner

Businesses pay the **$599 setup** through Stripe Checkout and earn a recurring commission on the accounts they bring in. The **Partner portal** shows referrals, commissions and payouts.

### White Label

White Label packages are editable in **Admin → White Label** and shown live on the public site (`GET /public/wl-packages`). As of 1 Dec 2026:

| Package | Users | Monthly | Setup |
|---|---|---|---|
| Agency Partner | Up to 500 | $2,999 | $15,000 |
| Enterprise Partner | 501–5,000 | $7,499 | $20,000 |
| Institutional Partner | 5,000+ | $15,000 | $25,000 |

Buyers onboard at `/partner/onboard?tier=…`, and the setup fee goes through Stripe Checkout.

### Vital Clone

**Vital Clone** ([vitalclone.ai](https://vitalclone.ai)) is a partner app linked from the **Vital Clone** sidebar item. The member accepts a clickwrap (stored in `vital_clone_consents`), and FPD signs them in to Vital Clone with one click. Vital Clone opens in a new tab and credits the visit to FPD's partner link.

- The handoff is `POST /account/vital-clone/handoff`. It requires a second factor and a confirmed email.
- The shared secret is `VITAL_CLONE_SSO_SECRET`.
- Vital Clone accounts that have their own 2FA turned on are refused and must sign in directly.

---

## 9. Tech stack and project layout

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite 6, React Router 7 |
| UI | Tailwind CSS v4, Radix UI, MUI icons, lucide-react, Recharts, Framer Motion |
| Auth, database, storage | Supabase (Postgres with RLS, Auth with MFA, private Storage buckets) |
| Backend | One Supabase Edge Function, `server` (Deno + Hono) |
| Payments | Stripe (Checkout, Billing, customer portal, webhooks) |
| Email | SendGrid (app emails); Supabase Auth emails with branded templates |
| Push | Web Push (VAPID) |
| OCR | tesseract.js, in the browser |
| Hosting | Vercel (frontend, auto-deploys from `main`) |

```
src/
├── main.tsx
├── styles/
└── app/
    ├── App.tsx              # routes, route guards, dev-only view switcher
    ├── components/          # member portal screens, public site, sign-in pages
    │   ├── admin/           # admin portal
    │   ├── billing/         # checkout, plan wall, Usage & Billing pieces
    │   ├── legal/           # legal pages + onboarding consent
    │   ├── twofa/           # 2FA enrolment and challenge
    │   └── ui/              # shared UI primitives
    ├── context/             # AuthContext, DemoContext (member data store), white-label contexts
    ├── services/            # API clients: supabase, serverBase, billing, adminApi, vaultCrypto, …
    ├── hooks/
    ├── legal/               # Terms, Privacy, Refund, Security text
    └── pwa.ts

supabase/
├── config.toml
├── functions/
│   ├── server/              # the backend: index.tsx, routes/, lib/, middleware/
│   └── server-billing/      # same code under a second name, for Stripe test mode
└── migrations/              # complete, timestamped migration history (authoritative)

database/
├── migrations/              # numbered copies (001–060) + APPLY_PENDING_*.sql helpers
├── cron/                    # pg_cron job template (hourly billing rollover)
├── cutover/                 # Stripe test-data cleanup used at go-live
└── cleanup/
```

> `DemoContext` is the member-data store for the signed-in account; the name is historical. The floating **view switcher** in `App.tsx` exists only in `npm run dev`. It's compiled out of production builds.

---

## 10. Running locally

Requirements: Node 18+ and access to a Supabase project.

```bash
npm install
# create .env.local in the project root (see §11), then:
npm run dev                  # Vite dev server
npm run build                # production build into dist/
```

`.env.local` needs at least `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. If a browser extension or security suite blocks `*.supabase.co` (every call fails with "Failed to fetch"), set `VITE_USE_SUPABASE_PROXY=true` and the dev server will proxy requests to Supabase.

Backend checks (Deno):

```bash
# type-check the edge function without letting Deno rewrite package.json
DENO_NO_PACKAGE_JSON=1 npx deno check --no-config supabase/functions/server/index.tsx

# unit tests (legal consent, Vital Clone)
DENO_NO_PACKAGE_JSON=1 npx deno test --no-config supabase/functions/server/lib/
```

---

## 11. Environment variables and secrets

**Frontend** (Vercel project settings, or `.env.local`):

| Name | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable (anon) key |
| `VITE_VAPID_PUBLIC_KEY` | Web push public key |
| `VITE_SERVER_FUNCTION` | Leave **unset** in production (defaults to `server`). Set to `server-billing` only to test Stripe in test mode. |
| `VITE_USE_SUPABASE_PROXY` | Dev only; see §10 |

The Vercel dashboard refuses names that start with `VITE_`, so production stores them as `VITEE_*`. `vite.config.ts` accepts either spelling.

**Edge function secrets** (`supabase secrets set NAME=value`, never committed):

| Name | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Provided by Supabase |
| `APP_URL` | `https://finalpassdown.com`, used in email links and Stripe return URLs |
| `BILLING_RETURN_ORIGINS` | Extra allowed origins for Stripe return URLs (optional) |
| `STRIPE_SECRET_KEY` | `sk_live_…` (or `sk_test_…` on `server-billing`) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the Stripe webhook endpoint |
| `RENEWAL_CONSENT_REQUIRED` | Require the auto-renewal checkbox at checkout |
| `CRON_SECRET` | Protects `/internal/*` endpoints called by pg_cron |
| `SENDGRID_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | App email sending |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push |
| `ENTERPRISE_KEY_ENCRYPTION_SECRET` (`_NEXT` for rotation) | Encrypts Enterprise API keys and processor credentials. **Back it up**: losing it makes those values unreadable. |
| `VITAL_CLONE_SSO_SECRET` | Shared with Vital Clone (`FPD_SSO_SECRET` on their side) |
| `PLAID_ENV` | `sandbox` or `production` (optional "Connect your bank", `routes/plaid.ts`) |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | Plaid dashboard → Build → Keys (the secret of the environment in `PLAID_ENV`) |
| `PLAID_TOKEN_ENCRYPTION_SECRET` (`_NEXT` for rotation) | Encrypts stored Plaid access tokens. Any long random value; **back it up**. |
| `PLAID_REDIRECT_URI` | Optional, e.g. `https://finalpassdown.com/plaid-oauth`; must be on Plaid's allowed redirect list |
| `PLAID_WEBHOOK_URL` | Optional override; by default `<SUPABASE_URL>/functions/v1/<function>/make-server-b5ad85e0/public/plaid/webhook` |

Plaid bank connections also need **System → Settings → Feature Flags → Plaid Bank Connections** switched on; until then the card is hidden and the API refuses.

---

## 12. Backend API (`server` edge function)

All backend logic is in `supabase/functions/server/`, a single Hono app.

**Base URL:** `https://<project-ref>.supabase.co/functions/v1/server/make-server-b5ad85e0`

The gateway's JWT check is off (`verify_jwt = false`) because `/public/*` is called without a session. Every other group checks the bearer token itself.

| Group | Auth | Covers |
|---|---|---|
| `/public/*` | None | Plans, platform flags and prices, White Label packages, waiver / message / legacy-claim / admin-invite token lookups, billing status |
| `/public/stripe/webhook` | Stripe signature | Checkout, subscriptions, invoices, refunds, disputes |
| `/account/*` | Member session | 2FA, password, secret vault, receipts, partner, Vital Clone handoff, legal consent, billing (checkout, portal, plan changes, uploads), contacts, affiliate join, vault reset, contact access |
| `/admin/*` | Admin session, second factor, module permission | analytics, users, verification, audit, affiliates, partnerships, payouts, subscriptions, pricing, billing (+ test helpers), user-billing, email-templates, white-label, enterprise-api, crypto, admin-accounts, settings (incl. danger-zone tools), notifications, concierge, white-glove, wl-entitlements, disaster-recovery |
| `/concierge/*` | Specialist session | Assigned clients, sessions, waivers |
| `/internal/*` | `CRON_SECRET` | `billing/rollover` (hourly: storage periods, overage, reminders), `messages/deliver` |

Frontend clients: `src/app/services/serverBase.ts` (base URL), `adminApi.ts`, `publicApi.ts`, `billing.ts`, `conciergeApi.ts`, `legalConsentApi.ts`, `vitalCloneApi.ts`.

`legacy` (`/admin/legacy`) is still a stub; its scope hasn't been defined.

---

## 13. Database and migrations

- **`supabase/migrations/`** is the complete, authoritative history (62 files, latest `20261126130001_legal_consents.sql`).
- **`database/migrations/`** holds numbered copies (001–060) and `APPLY_PENDING_*.sql` helpers, kept for pasting into the SQL editor. Two recent migrations exist only in `supabase/migrations/`: `vital_clone_consent` and `legal_consents`.

Apply a migration to the linked project:

```bash
supabase link --project-ref <ref>
supabase db query --linked -f supabase/migrations/<file>.sql
```

The hourly billing job is scheduled with `database/cron/billing_rollover.template.sql`. Fill in the function name and `CRON_SECRET` before running it.

Key tables: `users`, `subscription_plans`, `billing_products`, `billing_customers`, `subscriptions`, `stripe_events`, `billing_consents`, `billing_refunds`, `payments`, `usage_periods`, `affiliate_commissions`, `partner_commissions`, `vault_documents`, `contacts`, `legacy_claims`, `legacy_continuation_fees`, `password_vault`, `admin_accounts`, `audit_logs`, `email_templates`, `affiliates`, `partners`, `wg_clients`, `wg_session_billing`, `wl_packages`, `legal_consents`, `vital_clone_consents`.

---

## 14. Billing (Stripe)

- **Account:** Stripe account "Final Pass Down, LLC", in live mode.
- **Catalog:** the database is the source of truth. **Admin → Stripe panel → Sync catalog** creates the products and prices in Stripe. Stripe prices can't be edited, so a changed price creates a new Stripe price and archives the old one. Existing subscribers keep the price they bought.
- **Webhook:** one idempotent endpoint (`/public/stripe/webhook`) mirrors subscriptions, invoices, refunds and disputes into the database. It also records and reverses affiliate and partner commissions.
- **Overage:** the hourly rollover closes each storage period and bills overage up to the cap.
- **Test mode:** `server-billing` is the same code deployed under a second name with test keys. Point a local build at it with `VITE_SERVER_FUNCTION=server-billing`.

The full decision record and go-live steps are in [`GO_LIVE_CHECKLIST.md`](GO_LIVE_CHECKLIST.md), and the design is in [`STRIPE_BILLING_FRAMEWORK.md`](STRIPE_BILLING_FRAMEWORK.md).

---

## 15. Deploying

| Piece | Where | How |
|---|---|---|
| Frontend | Vercel project `fpd`, domain finalpassdown.com (`www` redirects to the bare domain) | Automatic on every merge to `main` |
| Backend | Supabase Edge Function `server` | `supabase functions deploy server` |
| Database | Supabase Postgres | `supabase db query --linked -f <migration>` |

**Deploy in this order:** migration → `server` function → frontend (merge). New frontend code often calls endpoints or columns that must already exist. The terms gate fails closed, so shipping the frontend first would lock members out.

After a domain change, also update Supabase Auth's Site URL and redirect URLs, and the `APP_URL` secret.

---

## 16. Email

- **App emails** (contact invites, reminders, storage alerts, receipts, Messages to Loved Ones, waivers, admin invites, announcements) are sent by `server/lib/email.ts` through SendGrid. Their content comes from the editable `email_templates` table.
- **Auth emails** (confirm signup, invite, magic link, email change, password reset, reauthentication) are sent by Supabase Auth. Branded templates are applied in **Supabase → Authentication → Emails → Templates**. Their source is commit `d0b503f` on branch `fix/signup-straight-to-dashboard`, which isn't on `main` yet. For these to reach real members, **Supabase custom SMTP must be set to SendGrid** (`smtp.sendgrid.net:587`, user `apikey`, sender `noreply@finalpassdown.com`). Supabase's built-in mailer only delivers to the project team.

---

## 17. Known gaps

These are known and not yet fixed:

- **Crypto payments are a simulation.** The `cryptoPayments` flag is on, and the "Pay with Crypto" buttons (Continuation Fee, Partner and White Label onboarding) show a checkout that "confirms" after a few seconds. No processor is connected, and nothing is recorded server-side, so nothing is unlocked. The screen still says the payment was confirmed. Turn the flag off in **Admin → Settings** until a processor is wired.
- **Encryption wording.** Only the Password Manager, Auto Pay & Subs credentials, 2FA details and the Secret Vault are encrypted in the browser (see [§6](#6-security-and-encryption)). The published legal text claims more.
- **Reports & Downloads** builds every file (CSV, XLSX, JSON) in the browser from the admin API; the server keeps only the Download History (`report_downloads`), never the files. Email opens and bounces live in SendGrid, so the Transactional Email Report lists what FPD sent, not delivery stats.
- **Legacy Management** (`/admin/legacy`) is a stub.
- **Enterprise API** keys can be issued and revoked, but no gateway enforces them or logs their usage yet.
- **Vercel previews** have no Supabase environment variables, so PR preview deployments can't sign in.
- **Mobile:** checked at 360 and 390 px on the public site and member portal (1 Dec). Not yet checked: modals and forms with real data, iOS Safari, 320 px, and the admin and concierge portals.

---

## 18. Other documents in this repo

| File | What it is |
|---|---|
| [`GO_LIVE_CHECKLIST.md`](GO_LIVE_CHECKLIST.md) | Stripe billing decisions and the A–E go-live phases (current) |
| [`STRIPE_BILLING_FRAMEWORK.md`](STRIPE_BILLING_FRAMEWORK.md) | The billing design the build follows |
| [`PLATFORM_GUIDE.md`](PLATFORM_GUIDE.md) | Long-form feature guide from June 2026. **It predates billing, the audits and the legal pages**, so where it disagrees with this README, this README is right. |
| [`SETUP_GUIDE.md`](SETUP_GUIDE.md) | Original production setup guide; also predates billing |
| [`ATTRIBUTIONS.md`](ATTRIBUTIONS.md) | Third-party assets |

---

## 19. Contact

| Purpose | Contact |
|---|---|
| General support | support@finalpassdown.com |
| General enquiries | contact@finalpassdown.com |
| Company & product information | info@finalpassdown.com |
| Technical support | techsupport@finalpassdown.com |
| Sales, White Glove, white label & enterprise | sales@finalpassdown.com |
| Partner program | partnerships@finalpassdown.com |
| Affiliate program | affiliates@finalpassdown.com |
| Legacy access claims | claims@finalpassdown.com |
| ID verification | verify@finalpassdown.com |

---

*© 2026 Final Pass Down, LLC. All rights reserved.*

*Final Pass Down is built on the belief that every person deserves to have their life organized, their wishes respected, and their family protected, whatever their technical ability, age or circumstances.*

*My Life. My Wishes. My Way.*
