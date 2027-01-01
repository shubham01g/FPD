/* Josh — the admin portal's help guide.

   Like Carlos (carlosGuide.ts): a fixed set of written answers, picked by
   keyword, written from the code of each admin screen. Not an AI model, and
   it never reads live data.

   Rules for editing:
   - Every admin sidebar page (AdminLayout.tsx) and every Command Center tab
     (MasterAdmin.tsx allTabs) needs a topic in ADMIN_PAGE_TOPICS, reachable
     by a plain question. guides.test.ts fails otherwise.
   - Prices are {TOKENS} filled from the live catalog (fillTokens in
     carlosGuide.ts), never typed in.

   Pure TypeScript so node --test can load it. */

import { ENGLISH_ONLY, fillTokens, findTopic, type GuideContext, type GuidePack } from "./carlosGuide.ts";

export const JOSH_TOPICS: Record<string, string> = {

  // ── Command Center tabs ────────────────────────────────────────────
  "overview": `The **Overview** tab is the platform at a glance:\n\n• **KPI cards:** total users, monthly recurring revenue (paying Stripe subscriptions only) and storage used\n• **Revenue chart:** 6 months of MRR and overage, from succeeded payments\n• **Plan mix:** how many accounts are on each plan\n• **Identity Checks:** the Didit checks waiting for a decision\n\nPanels your role can't read say so instead of showing empty numbers.\n\nWhere: **Command Center → Master Admin → Overview**.`,

  "analytics": `The **Analytics** tab shows who members are and how they use the app, from live data:\n\n• **Demographics:** gender, age, country, device and how people heard about FPD, from the optional signup questions (each panel shows how many answered)\n• **Engagement (last 30 days):** daily and monthly active users, average session length and the screens people use\n• **Vault Completion Score:** how many of 10 core vault areas members have filled\n• **Subscription Retention** and **Platform Health:** churn, ARPU, LTV, legacy fee adoption, White Glove clients, storage overage and 2FA, from live paid plans and member accounts\n\nMembers can add **state, city and relationship status** in Account Settings › About You.\n\n**Not collected:** NPS (no survey is sent), support tickets and resolution time.\n\nWhere: **Master Admin → Analytics**.`,

  "users": `The **Users** tab lists every account: search by name, email or ID, filter by plan, and see plan, storage, join date, status, contacts and referrals.\n\n**Open a user** for 5 tabs: **Overview · Edit Account · Billing · Security · Audit Log**. From there you can send a password reset email, suspend or reactivate, change or comp their plan (Billing), and see every admin action taken on the account.\n\n**New card for a member:** Billing → **Add new card** or **Update card**, write the reason, and type the card on Stripe's page while they're on the phone, or copy the link and send it to them. Nothing is charged, and the member gets a notice in the app.\n\n**Onboard User** (top right) is a 3-step wizard: contact details and White Glove toggle → plan and optional **subscription waiver** → review and create.\n\n**Waiver reasons:** White Glove Service client · Strategic partner / referral · Nonprofit / charitable org · Press / media / influencer · Beta tester / early adopter · Internal / employee account · Financial hardship · Other (see notes). Waived accounts get full plan access at $0 and are listed under **Manually Onboarded Accounts**.\n\n**Mark Deceased** (on a user) starts a legacy claim; see "legacy claims".\n\nWhere: **Master Admin → Users**.`,

  "revenue": `The **Revenue** tab breaks MRR down by plan: Starter · Foundation · Legacy Archive · Legacy Pro · Legacy Vault, each with subscriber count and MRR.\n\n• **Overage** revenue is shown apart from subscriptions (billed at each plan's overage rate from Subscription Config)\n• **Affiliate and partner commissions** are tracked separately\n\nExport the Revenue Trend report from **Reports & Downloads**.\n\nWhere: **Master Admin → Revenue**.`,

  "storage": `The **Storage** tab shows platform-wide storage:\n\n• Used against allocated, per plan\n• Top users by GB\n• How many members are at the 80% / 90% / 95% / 100% thresholds\n\nOverage is billed automatically at the plan's overage rate, never above the monthly limit each member sets; at that limit their uploads pause. Only total usage per member is metered (not per file type).\n\nReports: **Storage Usage by User** in Reports & Downloads.\n\nWhere: **Master Admin → Storage**.`,

  "legacy claims": `**Legacy Claims** is where a passing is verified before legacy contacts get access.\n\n**How a claim starts:** open the member in **Users** → **Mark as Deceased & Send Claim Links**, and pick the legacy contacts. Each gets an emailed private claim link (if the email fails, the link is copied for you to send).\n\n**Statuses:** Link sent (nothing submitted yet) → Pending review → Awaiting docs → Approved or Rejected.\n\n**Each claim has 4 tabs:** Documents · Claim Details · Access Grant · Timeline. **ID check:** the claimant verifies with Didit (photo ID and a live selfie, or only the selfie if they verified as a contact, as a member or in an earlier claim) on the claim page before they can submit. **Claimant ID check** on the Documents tab shows the result; "Needs your review" means Didit wasn't sure, or the name on the ID differs from the legacy contact's, so look at it before approving.\n\nThe documents: end-of-life or incapacitation documents (always required), will, power of attorney, obituary, hospital records and other. The checklist also shows the owner's security word or question if they set one.\n\n**Death certificate override:** when the claimant says the certificate hasn't arrived, the claim can go ahead, but the certificate must arrive within 30 days of access being granted.\n\n**Approve** → the claim is ready for activation in **Continuation Vault**. **Reject** needs a reason; let the claimant know.\n\nWhere: **Master Admin → Legacy Claims**.`,

  "continuation": `**Activating a vault after a passing:**\n1. **Users** → open the member → **Mark as Deceased & Send Claim Links**\n2. The legacy contact submits documents; review them in **Legacy Claims** and **Approve**\n3. The fee ({FEE}, one-time) must be paid, by the owner earlier or the legacy contact now\n4. **Continuation Vault** → **Activate**\n\nThe Activate Legacy Access fee has two screens:\n\n**Master Admin → Continuation Vault** — the payments: who paid (the owner or a legacy contact), when, and the status: **Awaiting claim**, **Ready to activate** or **Activated**. Activation is manual: when a claim is approved and the fee is paid, click **Activate**. Verified legacy contacts can then open and download the vault for {FEE_MONTHS}.\n\n**Developer → Legacy Vaults** — the settings: the one-time fee amount and the activation window in months, plus the Stripe webhook events for these payments.\n\nPaying the fee alone never unlocks a vault: an approved claim is also required. Stripe payments are non-refundable.`,

  "id verification": `**ID verification is done by Didit.** The old manual screen, where staff looked at photo IDs that Legacy Contacts uploaded, was removed (December 2026). Didit checks a photo ID and a live selfie instead. That full check is done once; after it, every check is only a selfie matched to the verified ID:\n\n• **Legacy and Guardian Contacts** verify right after accepting an invitation (when the Contacts switch is on)\n• **New members** verify after choosing a plan (when the New members switch is on)\n• **Claimants** verify on the claim page before they can submit a legacy claim (always on; see "legacy claims")\n• before an **Emergency Recovery** window opens, and when a member verifies from Account & Profile\n\nMost checks are decided automatically. The ones Didit can't decide wait **In review** for a person (see "verify id").\n\nWhere: **Operations → Identity Checks (Didit)**. The Command Center Overview's **Identity Checks** card shows the checks waiting for a decision.`,

  "identity checks": `**Member identity checks (Didit)** confirm a member is who they say, with a photo ID and a live selfie (later checks are a selfie only, matched to their verified ID). They're used:\n• for **new members**, after they choose a plan and pay ("we put security first")\n• for **Legacy and Guardian Contacts**, right after they accept an invitation: they have **7 days**, or the invitation is cancelled and the member is told\n• before an **Emergency Recovery** window opens\n• when a member verifies voluntarily from Account & Profile\n\n**Where:** **Operations → Identity Checks (Didit)**: the two switches (contacts, new members), whether Didit is set up, the analytics (checks started, approval rate, time to result, purposes, documents, countries, checks per day, contact invitations) and every check. Emergency Recovery checks also show on the member's row in **Disaster Recovery**.\n\n**Switching "New members" on** applies only to members who join from then on, so nobody already using the app is locked out.\n\n**Why a check goes to review:** a document without a photo (refused automatically), face results that didn't all pass, details that differ from the ID already on file, or a document already used by another account.\n\n**Actions** (each needs a written reason, and is logged):\n• **Approve** / **Decline** — the member is emailed and Didit's console is updated. Approving an Emergency Recovery check opens the window\n• **Ask to verify again** — keeps the record but the member must verify again\n• **Delete** (the bin icon on every row) — erases the check at Didit too. Deleting a member's only approved ID warns first: they'd need a full ID check again\n• **Clear all** (top of the page and of the list; super admins only) — erases **every** member's check, here and at Didit. Needs a reason and typing **DELETE ALL**; every member must verify again\n\nThe **Audit Log** has the same tools: **Delete check** on a Didit check's line, and **Clear all Didit checks** at the top.\n\nNo ID images are stored in Final Pass Down; they stay at Didit.`,

  "compliance": `**Compliance & Consents** lists every consent members have given, with the time, IP address, browser and the **exact words they were shown**:\n\n• **Onboarding clickwrap** — the five legal acknowledgements every member accepts once\n• **Vital Clone** — the consent to share name and email with Vital Clone\n• **Bank connections (Plaid)** — the agreement a member accepts before connecting a bank\n• **Billing terms** — the terms ticked before checkout\n• **White Glove waivers** — signed authorization waivers (the waiver and signature themselves are under White Glove › Waivers)\n\nSearch by member, expand a record to read the wording, and **download a CSV** of any log. Nobody can edit a record. Only a **super admin** can delete one or use **Clear…**, and every delete is written to the audit log. Deleting an onboarding record makes that member accept the five boxes again.\n\nWhere: **Master Admin → Compliance & Consents**.`,

  "verify id": `**Deciding an identity check that's in review, step by step:**\n\n1. Open **Operations → Identity Checks (Didit)** and choose the **In review** filter\n2. Click a check to open it and read **Why it needs a person** (document not accepted, a face result that didn't pass, details that differ from the ID on file, or a document used by another account)\n3. Look at the name on the ID, the document, the liveness and face-match scores and any Didit warnings (the images themselves stay in the Didit console)\n4. Write a short reason, then **Approve** or **Decline**. The person is emailed and Didit is updated\n\nEvery decision is recorded in the Audit Log.`,

  "advertising": `**Advertising** runs the sponsor banners on the website, in the member app and in the Partner Portal:\n\n• **New campaign** — pick the advertiser, write the headline, add images and an https link, choose where it shows and the dates. The preview shows how it will look on a computer and a phone. No advertisers yet? You're asked to add one first\n• A campaign shows between its two dates while its status is **Active** or **Scheduled** and its switch is on\n• **All advertising** switch — off hides every banner everywhere at once\n• **Where banners show** — each place has its own switch\n• When several banners share a place they take turns; **Share of turns** (1–20) makes one show more often\n• **Views** count after a banner has been on screen for one second; **clicks** when someone opens the link. Counts are anonymous: no member's name, account or vault data is used or shared\n• **History** lists the last 50 changes\n\nBanners never show on sign-in, checkout, legal, Secret Vault, medical, money or legacy pages. Contract values are for your records; nobody is charged. Roles need the **Advertising** permission.\n\nWhere: **Programs → Advertising**.`,

  "payouts": `**Payouts** is the record of affiliate and partner commission payouts:\n\n• **Generate payouts** creates one pending payout per affiliate or partner with an unpaid balance, from the commission ledgers\n• **Send via Stripe** pays a payout straight to the recipient's bank (ACH), when they have connected one: affiliates under **Affiliate Program**, partners under **Payouts** in the Partner Portal. The **Method** column shows who has. It comes out of the Stripe balance and marks the payout paid\n• No bank connected? Send the money **outside the app** (bank transfer, PayPal, check), then **Mark paid**\n• Filter by type: Affiliate or Partnership. **Export CSV** on the page, or use Reports & Downloads\n\n**Affiliate rates:** 10% (up to 24 active referrals) · 15% (25–74) · 20% (75+), for 12 months per referral.\n**Partner rates:** 10% (up to 50 accounts) · 15% (51–100) · 20% (101+), for the life of each account. Refunds and disputes reverse commission.\n\nWhere: **Operations → Payouts** (or Master Admin → Payouts).`,

  "audit log": `The **Audit Log** records every change an admin makes: time, admin, the action and what it touched.\n\n• **Per user:** open a user → Audit Log tab\n• **Export:** Reports & Downloads → Audit Log Export, or Settings → Backup & Data\n• **Deleting:** only a **super admin** can delete an entry or use **Clear…** (all, or older than 30 / 90 days). It can't be undone, so export first; the delete itself is logged\n\nWhere: **Master Admin → Audit Log** (also System → Settings → Audit Log).`,

  "system health": `**System Health & Infrastructure** has six tabs, all on real checks the server runs **every 5 minutes** (and whenever you press **Run checks now**):\n\n• **Infrastructure Status**: each service (database, sign-in, file storage, server, email, Stripe, Didit, Plaid, plus your monitored endpoints) with its status, response time, 24-hour / 30-day / 90-day uptime and 90 daily uptime bars\n• **Incidents**: a service that fails two checks in a row opens an incident by itself and emails the alert recipients; it resolves itself when the service recovers. You can also open one by hand, post updates (Investigating → Identified → Monitoring → Resolved) and email recipients\n• **Performance**: p50 / p95 / p99 response times and the error rate over 24 hours, 7 or 30 days, per service\n• **API Monitor**: add any public https address; it is checked with the rest. Check now, pause, history\n• **Maintenance Team**: the people who look after the platform, who is on call, and an email composer (it can fill in the open incident)\n• **Alert Recipients**: who is emailed, and for which severities (critical, major, minor)\n\n90 days of checks are kept. "Not set up" means that service's key isn't configured.\n\nWhere: **Master Admin → System Health**.`,

  "disaster recovery": `**Disaster Recovery** grants members who bought the **Disaster Recovery Protection** add-on ({DR_PRICE}) a **48-hour window** to bulk-download their whole vault.\n\n**To grant a window:**\n1. Find the member and click Grant\n2. Pick a **reason code**: natural disaster / evacuation, account compromise, urgent estate or probate need, medical emergency (acting on behalf), device loss, legal or court order, or other (documented)\n3. Write notes and tick the acknowledgement\n4. Enter **your own two-step code**. You must have two-step verification on (Account Settings → Security) before you can grant one\n\n**Identity check:** when Didit checks are switched on, the grant shows **Awaiting ID check** until the member passes a Didit check (photo ID + selfie the first time, a selfie after that). The 48 hours start when it's approved. If it goes to review, open the member's row to **Approve & open** or **Decline** with a reason (see "identity checks").\n\nThe member's page then unlocks on its own. **Revoke** ends a window early and emails the member. Click a member's row for **Remove DR record** (not while they pay for the add-on) and **Delete account**. At the top: active bypasses, granted today, expired sessions and total events.\n\nWhere: **Master Admin → Disaster Recovery**.`,

  "push notifications": `**Push Notifications** sends announcements to members:\n\n• **Compose:** type (Marketing / Feature / Update / Alert / Reminder), audience (everyone, a plan, or White Glove clients), channel (in-app + device push, email, or both), title and message\n• **Send now or schedule:** a scheduled one goes out within the hour after the time you pick and can be cancelled until then\n• **Delivery:** everyone gets it in their notifications bell; device push reaches people who turned it on; email skips anyone who opted out\n• **History:** status (scheduled / sent / cancelled / failed) and recipient count. Opens aren't tracked\n\nWhere: **Master Admin → Push Notifications**.`,

  "admin team": `**Admin Team & Roles** controls who can use the admin portal.\n\n**6 role presets (or Custom):**\n• **Super Admin** — everything; can't be restricted\n• **Operations Manager** — sees everything; edits users, White Glove, verification, notifications, audit\n• **Finance Manager** — full revenue, payouts, the legacy fee and crypto; view-only elsewhere\n• **White Glove Manager** — full White Glove (clients, waivers, billing, staff); view-only users\n• **Support Agent** — edits users and White Glove clients, views ID verification; can't refund, comp, change plans or grant emergency access\n• **Content Admin** — edits email templates and push notifications; view-only elsewhere\n\n**Permissions:** View / Edit / Delete per module, for **21 modules**.\n\n**Inviting:** name, email and role → a one-time accept link is emailed (valid 72 hours; if the email fails, copy the link). They choose a password on the accept page. Only a super admin can invite, change roles or resend invites. You can also suspend and reactivate admins. **Delete** removes a team member for good: unless they have a paid membership, their sign-in and their own vault are deleted too.\n\nWhere: **Command Center → Admin Team & Roles** (also a Master Admin tab).`,

  "reports": `**Reports & Downloads** exports live data as **CSV, Excel (XLSX) or JSON**, with date ranges (last 7 / 30 / 90 days, year to date, all time) where a report has dates.\n\n**With live data:** Revenue Trend · Payout History · $199 Continuation Fee Log · Overage Billing · White Glove Billing · Full User Roster · New Signups · Manually Onboarded Accounts · Storage Usage by User · Identity Checks (Didit) · Affiliate Performance · Partner Activity · White Glove Client Status · Audit Log Export · Push Notification Performance · Churn & Cancellation · Storage Alert History · Transactional Email Report · the four consent logs\n\n**GDPR / Data Request Export** (super admins only): pick a member and download their data as JSON. Each export is written to the audit log.\n\n**Download History** lists who downloaded what and when, with **Download again** and **Clear History**. The files themselves are never stored on the server.\n\nWhere: **Master Admin → Reports & Downloads**.`,

  // ── Programs ───────────────────────────────────────────────────────
  "affiliate admin": `**Affiliate Admin** manages the affiliate program:\n\n• Every affiliate with their tier, referrals, earnings and status\n• **Approve** new applications, **suspend** or **reactivate** affiliates\n• Override an affiliate's **commission rate** (a percentage, e.g. 15 for 15%)\n• Tier distribution and the pending payout total\n• **Delete** an affiliate: their link stops working; commission and payout history is kept\n\nStandard rates: 10% (up to 24 active referrals), 15% (25–74), 20% (75+), for 12 months per referral. Pay them from **Payouts**.\n\nWhere: **Programs → Affiliate Admin**.`,

  "partner": `**Partnership Admin** manages business partners (law firms, financial advisors, insurance agencies, funeral homes, healthcare, senior care, banks and credit unions):\n\n• **Invite a partner** by email, with an optional personal note (if the email fails, copy the link)\n• Each partner's referred accounts, MRR, total paid and status; **suspend** or **reactivate**\n• Set a partner's **commission rate** (10% by default; tiers 10% / 15% / 20% at up to 50 / 51–100 / 101+ accounts)\n• Partnership MRR growth chart\n• **Delete** a partner: their link and API keys stop working; commission and payout history is kept\n\nPartners earn on every paid plan invoice of each referred account, for the life of the account; refunds and disputes reverse it. Joining has {PARTNER_FEE}. Pay them from **Payouts → Generate payouts**.\n\n**Partner logins:** a business never signs up for a member account. When it pays the setup fee (or you waive it and they confirm their details), it gets a **partner-only login** by email: a link to **/partner/login** and a temporary password. They choose their own password at first sign-in, and manage their company profile, password and two-step verification in the dashboard. **Resend welcome email** (Edit Organization) sends a new temporary password if they never changed theirs.\n\nWhere: **Programs → Partnership Admin**.`,

  "white glove admin": `**White Glove** (admin) runs the concierge program in 4 tabs:\n\n• **Clients** — every White Glove client with status (Intake / Active / Completed / Paused), specialist, progress and sessions. Enrol an existing account, assign a specialist, and optionally waive their plan (needs Subscription edit). Open a client for **Remove from White Glove** (keeps their account) or **Delete account**\n• **Waivers** — the authorization waivers clients e-sign before a specialist can work in their account: send, track and preview\n• **Staff** — concierge specialists: invite them, assign or remove clients, reset passwords. Each specialist signs in to the **Concierge Portal** and sees only their own clients\n• **Billing** — each client's card on file and session charges\n\n**Pricing:** {WG_SETUP} setup, then {WG_SESSION} (any time used counts as a full block; one session is at most 8 hours). Prices are set in **Subscription Config**.\n\nWhere: **Programs → White Glove**.`,

  // ── Operations ─────────────────────────────────────────────────────
  "subscription config": `**Subscription Config** sets plan prices and limits:\n\n• **Per plan:** monthly price, annual price, storage allowance (GB), overage rate ($/GB) and max legacy contacts, for Starter · Foundation · Legacy Archive · Legacy Pro · Legacy Vault\n• **Starter** is different: one price, paid once for 14 days (no annual price, no overage, uploads stop at its storage limit). Its price changes apply at once, without Sync catalog. Each account can buy it once.\n• **Add-on and one-time prices:** White Glove setup and session, partner setup, Disaster Recovery and others\n• **Storage alert thresholds:** 80% / 90% / 95% / 100%\n\n**Important:** a changed price reaches checkout only after **Sync catalog** (in the Stripe panel on the same page) creates it in Stripe. Never create products by hand in the Stripe dashboard. Current subscribers keep the price they bought. Nothing can be sold at $0 (Stripe's minimum is $0.50).\n\nWhere: **Operations → Subscription Config**.`,

  // ── Developer ──────────────────────────────────────────────────────
  "enterprise api": `**Enterprise API** is the reference for the **planned** partner REST API (API-key auth, JSON). The endpoints are documentation only and **not live yet**: "test" shows an example response, not a real call.\n\nAPI keys can be issued to a specific partner, scoped and revoked individually. Revealing a key is recorded in the Audit Log.\n\nWhere: **Developer → Enterprise API**.`,

  "email templates": `**Email Templates** changes the wording of the emails the platform sends.\n\n• **Categories:** Billing · Concierge · Contacts · Legacy · Messages · Security (the chips at the top list what exists)\n• **Each template:** subject and HTML body. In the subject, {{subject}} stands for the standard subject; in the body, {{content}} stands for the standard message. Keep {{content}} or the standard body is used\n• **Turn a template off** to go back to the standard email\n\nSign-in and signup emails (confirm email, reset password, magic link) are Supabase Auth templates and aren't edited here.\n\nWhere: **Developer → Email Templates**.`,

  "white label": `**White Label** (the brand editor) customises the platform for a white-label customer in 5 tabs: **Brand Identity · Feature Toggles · Plan Names · Domain & Email · Live Preview**. Changes preview live before publishing.\n\nPlan names only change the labels; prices and features stay in Subscription Config. Custom domains are connected by the Final Pass Down team during provisioning, who send the customer the DNS record to add.\n\nPackages and sales are on **Developer → WL Onboarding Control**.\n\nWhere: **Developer → White Label**.`,

  "wl onboarding": `**WL Onboarding Control** runs white-label sales in 4 tabs:\n\n• **Packages** — names, user limits, monthly price, setup fee and billing model (flat monthly, per user, or % of revenue). Edits update the public White Label page live; switching a package off hides it from the site and onboarding\n• **WL Sales** — each customer: organisation, contact, package, active users, MRR, setup paid, status, last payout. Paying the setup fee (Stripe Checkout) unlocks White Label automatically; you can also activate or revoke it here\n• **Onboarding Links** — one link per package that opens the onboarding wizard set to that package (anyone with it can use it), or **Email Invite** to send it\n• **Payment Processors** — which processors WL billing can use; the default is used for new WL accounts. Card setup fees always go through Stripe\n\nWhere: **Developer → WL Onboarding Control**.`,

  "crypto": `**Crypto Payments** is **off by default**, and no crypto processor is connected yet: there is no real crypto checkout, so the option stays hidden from members while the **Crypto Payments** feature flag is off.\n\nThe screen stores settings for Coinbase Commerce, BitPay, NOWPayments, Stripe Crypto, Crypto.com Pay and Strike (credentials are encrypted on the server and masked), plus minimum and maximum payment, payment window and settlement options. There are no crypto transactions to list.\n\nWhere: **Developer → Crypto Payments**.`,

  "payment processors": `**Payment Processors** stores credentials for card processors (encrypted on the server, masked when shown), with tabs for Processors, Transactions, Webhooks and Settings (currency, retrying failed payments, receipt emails, statement descriptor).\n\n**Checkout runs on Stripe.** Saving another processor's credentials records them, but no checkout is wired to it, so nothing is charged through it.\n\nWhere: **Developer → Payment Processors**.`,

  // ── System ─────────────────────────────────────────────────────────
  "language": `**The site and this portal can be read in {LANGUAGES}.** Use the language menu (the globe) at the top of the page. Each person chooses for their own account; there is no setting that changes it for everyone.\n\nCarlos and I answer in the chosen language. What members type and upload is never changed. Members' emails follow their choice; emails to the team stay in English, like legal documents, consent wording and exports.`,

  "settings": `**Settings** has 8 tabs:\n\n• **General** — support email and phone (shown to members and used by Carlos), default timezone, **maintenance mode** and its message (members see the message; the admin portal keeps working), and the **Vital Clone partner link**\n• **Feature Flags** — switch on or off: Public Signup, AI Assistant (Carlos), White Glove Concierge, Affiliate Program, Partner Portal, Crypto Payments, Receipts & OCR, Disaster Protection, Vital Clone, Plaid Bank Connections (off until Plaid approves the account and its secrets are set), Email Referrals, Beta Features\n• **Admin Users** · **Security** (which admins have two-step on) · **Audit Log**\n• **Notifications** — which admin alerts you want (alert emails aren't sent yet; choices are saved)\n• **Email** — sending provider and delivery numbers\n• **Backup & Data** — exports (users, transactions, affiliate and partner data, payouts, audit log, flag history, or everything as one JSON). Super admins also get the **Danger Zone**: remove test accounts, purge inactive users (paid accounts and admins are never removed), rotate the encryption key\n\nWhere: **System → Settings**.`,

  "vital clone": `**Vital Clone** is a partner app members open from **Billing & Earn → Vital Clone** (feature flag **Vital Clone**).\n\nThe first time, a member agrees to share their name and email with Vital Clone. Each time they click Open, a single-use, 60-second sign-in token signs them in to Vital Clone in a new tab, creating their Vital Clone account on the first visit. Accounts with two-step verification on in Vital Clone are refused and must sign in there directly.\n\nVisits go through FPD's **partner link**, so Vital Clone credits each member to Final Pass Down in its own admin (Partners, and Programs → Final Pass Down). Set the link in **System → Settings → General → Vital Clone partner link**.`,

  // ── Onboarding ─────────────────────────────────────────────────────
  "new hire": `**Welcome to the Final Pass Down admin portal.** Where to start, by role:\n\n**Operations Manager:** Overview → Users → Legacy Claims → Identity Checks. You keep the claim and identity-check queues moving and watch White Glove clients.\n\n**Finance Manager:** Revenue → Payouts → Continuation Vault. Run Revenue Trend and Payout History in Reports & Downloads. Price changes go through Subscription Config + Sync catalog.\n\n**White Glove Manager:** Programs → White Glove, all 4 tabs (Clients, Waivers, Staff, Billing). Learn the {WG_SETUP} setup + {WG_SESSION} model.\n\n**Content Admin:** Push Notifications and Email Templates. Read the existing templates before changing one.\n\n**Support Agent:** Users (search and help members) and White Glove clients. You can't see financial data; send revenue questions to the Finance Manager.\n\nTurn on **two-step verification** on your own account first: some actions (like Disaster Recovery grants) need it. Ask me about any screen.`,

  "default": `I'm **Josh**, the admin portal's built-in guide. I answer from a written guide to every admin screen (I'm not a person and can't see live data).\n\nI can help with:\n\n• **Command Center** — Overview, Analytics, Users, Revenue, Storage, System Health\n• **After a passing** — Mark Deceased, Legacy Claims, Continuation Vault activation\n• **Verification** — ID review, Disaster Recovery grants\n• **Money** — payouts, affiliate and partner commissions, Subscription Config and Sync catalog\n• **Programs** — White Glove, affiliates, partners, white label, advertising\n• **Admin** — roles and permissions, feature flags, maintenance mode, reports\n• **New hire** — where to start in your role\n\nWhat do you need?`,
};

/* First rule that matches wins: specific topics first. Whole words only. */
export const JOSH_RULES: [RegExp, string][] = [
  [/\b(new hire|i'?m new|i am new|just (started|joined)|first day|getting started|where (do|should) i start|onboard(ing)? me|my role)\b/, "new hire"],
  [/\b(activate (a |the )?vault|vault activation)\b/, "continuation"],
  [/\b(languages?|translat\w+|(in|to) (spanish|english)|spanish)\b/, "language"],
  [/\b(legacy claims?|claims?|claimants?|mark (as )?deceased|deceased|death cert\w*|claim links?|passing|passed away|died)\b/, "legacy claims"],
  [/\b(didit|identity checks?|member identity|kyc|face (check|match)|selfie)\b/, "identity checks"],
  [/\b(disaster|bypass|emergency (access|export|recovery)|48.?hours?)\b/, "disaster recovery"],
  [/\b(system health|uptime|health|status page|services? (down|failing|slow)|(system|site|app|platform) (is )?(down|slow)|latency|monitor\w*|outage)\b/, "system health"],
  [/\b(how (do i|to) (verify|review|approve|reject) (an? )?ids?|verify.*step|step.*verif\w*|id review steps?|review an id)\b/, "verify id"],
  [/\b(id verification|verify ids?|government ids?|photo ids?|id queue|pending verif\w*)\b/, "id verification"],
  [/\b(continuation|legacy (access )?fee|\$?199|activate (a |the )?vault|vault activation|legacy vaults?|activation window)\b/, "continuation"],
  [/\b(compliance|consents?|clickwrap|consent records?|proof (of|they) (agreed|accepted))\b/, "compliance"],
  [/\b(advertis\w*|ads?|banners?|sponsors?|campaigns?)\b/, "advertising"],
  [/\b(vital ?clone)\b/, "vital clone"],
  [/\b(crypto\w*|bitcoin|coinbase|bitpay|nowpayments|usdc|eth)\b/, "crypto"],
  [/\b(payment processors?|card processors?|paypal|square|braintree)\b/, "payment processors"],
  [/\b(enterprise api|api keys?|rest api|endpoints?)\b/, "enterprise api"],
  [/\b(wl onboarding|onboarding links?|wl sales|white.?label (packages?|sales))\b/, "wl onboarding"],
  [/\b(white.?label|brand editor|custom domain|branding)\b/, "white label"],
  [/\b(white glove|wg|concierge|specialists?|waivers? (for|from) clients?|authorization waivers?|sessions?)\b/, "white glove admin"],
  [/\b(payouts?|pay (out|affiliates|partners)|mark paid|generate payouts?|commissions? (paid|owed|calculated)|how are (affiliate |partner )?commissions)\b/, "payouts"],
  [/\b(affiliate admin|affiliates?|referral program)\b/, "affiliate admin"],
  [/\b(partnership admin|partners?|partnerships?|law firms?)\b/, "partner"],
  [/\b(audit\w*|admin actions?|who changed)\b/, "audit log"],
  [/\b(push|notifications?|announce\w*|broadcast\w*)\b/, "push notifications"],
  [/\b(email templates?|templates?|email wording)\b/, "email templates"],
  [/\b(admin team|invite (an? )?(new )?admins?|roles?|support agents?|finance managers?|operations managers?|content admins?|white glove managers?|permissions?|super admin|modules?)\b/, "admin team"],
  [/\b(reports?|exports?|downloads?|csv|json)\b/, "reports"],
  [/\b(subscription config|plan prices?|change (a |the )?price|pricing|sync catalog|catalog|stripe products?|overage rates?)\b/, "subscription config"],
  [/\b(settings|feature flags?|flags?|maintenance|support email|timezone|danger zone|purge|test accounts)\b/, "settings"],
  [/\b(analytics|demographics?|engagement|dau|mau|active users|retention|churn|nps)\b/, "analytics"],
  [/\b(revenue|mrr|income)\b/, "revenue"],
  [/\b(storage|gb|tb|overage)\b/, "storage"],
  [/\b(users?|members?|accounts?|onboard\w*|suspend\w*|comp\w*|waive\w*|waiver reasons?|password reset)\b/, "users"],
  [/\b(overview|dashboard|kpis?|command center)\b/, "overview"],
  [/^(hi|hello|hey|start)\b|\b(help|what can you|what do you|who are you|josh)\b/, "default"],
];

/* Every admin sidebar page and Command Center tab → its topic. */
export const ADMIN_PAGE_TOPICS: Record<string, string> = {
  // AdminLayout.tsx sidebar
  "master-admin": "overview",
  "admin-roles": "admin team",
  "admin-affiliate": "affiliate admin",
  "admin-partnership": "partner",
  "white-glove-admin": "white glove admin",
  "advertising": "advertising",
  "id-verification": "id verification",
  "identity-checks": "identity checks",
  "payout-management": "payouts",
  "subscription-config": "subscription config",
  "enterprise-api": "enterprise api",
  "email-templates": "email templates",
  "white-label": "white label",
  "continuation-fee-admin": "continuation",
  "partner-onboarding-admin": "wl onboarding",
  "crypto-merchant": "crypto",
  "payment-processors": "payment processors",
  "admin-settings": "settings",
  // MasterAdmin.tsx Command Center tabs
  "overview": "overview",
  "analytics": "analytics",
  "users": "users",
  "revenue": "revenue",
  "storage": "storage",
  "legacy_claims": "legacy claims",
  "payouts": "payouts",
  "continuation": "continuation",
  "audit": "audit log",
  "compliance": "compliance",
  "system_health": "system health",
  "disaster_recovery": "disaster recovery",
  "notifications": "push notifications",
  "admin_roles": "admin team",
  "reports": "reports",
};

export const joshTopic = (query: string, pack?: GuidePack | null) => findTopic(query, JOSH_RULES, pack);

export function joshAnswer(query: string, ctx: GuideContext = {}, pack?: GuidePack | null, known?: string | null): string {
  const topic = joshTopic(query, pack) ?? known;
  if (topic === "language" && !ctx.languages?.length) return ENGLISH_ONLY;
  if (topic) return fillTokens(pack?.topics[topic] ?? JOSH_TOPICS[topic], ctx, pack?.words);
  if (pack) return fillTokens(pack.words.notFound(query), ctx, pack.words);
  return `I don't have an answer for "${query}" in my guide.\n\nTry asking about:\n• A screen (e.g. "How does Legacy Claims work?")\n• A task (e.g. "How do I activate a vault after someone passes?")\n• Your role (e.g. "I'm a new Finance Manager — where do I start?")\n\nFor anything about a specific account, ask a Super Admin.`;
}

export const JOSH_SUGGESTIONS = [
  "How do I activate a vault after passing?",
  "How do Legacy Claims work?",
  "I'm a new hire — where do I start?",
  "How does ID verification work?",
  "How do I grant Disaster Recovery?",
  "How do I invite a new admin?",
  "How does White Glove billing work?",
  "How do I change a plan price?",
  "What reports can I run?",
  "How are affiliate commissions calculated?",
];
