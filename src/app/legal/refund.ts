import type { LegalDoc } from "./types";

/* "Final Pass Down - Refund and Cancellation Policy (Alpha Platform)", word for word. */
export const REFUND: LegalDoc = {
  slug: "refund",
  path: "/refund-policy",
  title: "Refund and Cancellation Policy",
  shortTitle: "Refund & Cancellation Policy",
  meta: ["Final Pass Down, LLC • Legal and Billing Operations", "Effective Date: October 28, 2026", "Last Updated: October 28, 2026"],
  sections: [
    {
      id: "preamble",
      title: "1. Preamble & Scope",
      blocks: [
        { t: "p", text: 'This Refund and Cancellation Policy ("Policy") governs all financial transactions, subscription arrangements, billing agreements, setup fees, and cohort commitments entered into with Final Pass Down, LLC ("Final Pass Down", "Company", "we", "us", or "our").' },
        { t: "p", text: "This Policy applies across all current and future deployments, production endpoints, alpha releases, and staging installations hosted under or associated with:" },
        { t: "bullets", items: [
          { text: "The web application hosted at https://fpd-alpha.vercel.app/;" },
          { text: "All affiliated domains, subdomains, APIs, and associated web services;" },
          { text: "All tier structures, including but not limited to self-hosted, cloud-hosted, and hybrid legacy vaults;" },
          { text: "Multimedia storage extensions, disaster recovery infrastructure packages, passkey backup services, and private digital legacy cohorts (including the Eternal 50 cohort and equivalent founder cohorts)." },
        ] },
        { t: "p", text: 'By creating an account, authenticating via OAuth or cryptographic credentials, committing payment information, or purchasing any service on the platform, you ("User", "Subscriber", or "Account Owner") unconditionally consent to the terms, thresholds, and enforcement procedures outlined below.' },
      ],
    },
    {
      id: "core-rule",
      title: '2. Core Refund Rule: Strict "Zero-Usage / 7-Day Window"',
      blocks: [
        { t: "p", text: "Final Pass Down provides secure, zero-knowledge, encrypted digital legacy preservation systems. The computational provisioning, end-to-end cryptographic secret allocation, dedicated secure hardware, and key-management resources required by our systems are allocated immediately upon platform interaction. Consequently, Final Pass Down enforces an absolute zero-usage refund threshold." },
        { t: "h3", text: "2.1. Absolute No-Refund Rule Upon Usage" },
        { t: "p", text: "**THERE ARE NO REFUNDS WHATSOEVER ONCE A USER COMMENCES PLATFORM USAGE OR INCURS ANY TELEMETRIC OR CRYPTOGRAPHIC PLATFORM FOOTPRINT.**" },
        { t: "p", text: "Any refund eligibility is strictly conditioned upon total, provable zero-usage. The moment any interaction or account utilization takes place as defined in Section 2.3, all statutory cancellation periods (to the fullest extent waivable by law) and company-provided courtesy refund windows are immediately and irrevocably voided." },
        { t: "h3", text: "2.2. The 7-Day Zero-Usage Refund Window" },
        { t: "p", text: "A user may qualify for a complete (100%) refund of their initial transaction fee if, and only if, both of the following cumulative conditions are met:" },
        { t: "bullets", items: [
          { text: "The refund request is formally filed within exactly seven (7) calendar days (one hundred sixty-eight (168) hours) of the initial transaction timestamp; and" },
          { text: "The account has logged verifiable **ZERO (0) platform usage** across our immutable logs, database records, and server events since account establishment." },
        ] },
        { t: "h3", text: '2.3. Definitive Legal Specification of "Platform Usage"' },
        { t: "p", text: 'For the purposes of this Policy, the occurrence of any single action listed below constitutes "Usage" and permanently nullifies all refund eligibility:' },
        { t: "table", head: ["Category", "Action / Trigger Constituting Immediate Platform Usage"], rows: [
          ["Cryptographic Setup", "Initializing, generating, deriving, or mounting the client-side encrypted vault."],
          ["Key Extraction", "Generating, deriving, displaying, viewing, or downloading the Master Recovery Passkey, Shamir shares, or Emergency Recovery Sheet."],
          ["Journaling & Text", "Composing, authoring, staging, uploading, or saving any digital diary, text file, note, or personal memo."],
          ["Audio Records", "Recording, encoding, streaming, uploading, or archiving any voice note, farewell audio recording, or spoken message."],
          ["Video & Media", "Capturing, transmitting, processing, or storing any personal memorial video, photographic file, document scan, or media package."],
          ["Sensitive Assets", "Cataloging, depositing, encrypting, or staging any credential, password, deed, tax record, estate directive, or financial instrument."],
          ["Beneficiaries", "Designating, assigning, setting permissions for, or transmitting an invitation/verification token to any delegate, loved one, or beneficiary."],
          ["Delivery Automation", "Arming, testing, configuring, or toggling heartbeat check-in cadences, inactivity intervals, or automated legacy delivery triggers."],
        ] },
      ],
    },
    {
      id: "ineligibility",
      title: "3. Post-Usage & Post-7-Day Ineligibility",
      blocks: [
        { t: "p", text: 'Once the initial seven (7) calendar-day window (168 continuous hours from payment confirmation) has lapsed, **OR** immediately upon the occurrence of any singular event defined as "Usage" under Section 2.3—whichever occurs first in time:' },
        { t: "bullets", items: [
          { text: "All sales, charges, monthly recurring assessments, annual renewals, setup retainers, and private cohort contributions are **100% final, fully earned, and non-refundable**." },
          { text: "No exceptions will be granted on the grounds of user inactivity, forgotten access tokens, lost passkeys, user-side software incompatibility, voluntary abandonment of the vault, or failure to designate delegates." },
          { text: "Memberships in specialized cohorts, including the Eternal 50 cohort, require upfront server cluster isolation and long-term storage reservations; therefore, cohort contributions are non-refundable once the vault is initialized or the 7-day period expires." },
        ] },
      ],
    },
    {
      id: "recurring",
      title: "4. Recurring Billing & Subscription Renewals",
      blocks: [
        { t: "h3", text: "4.1. Automatic Renewal Terms" },
        { t: "p", text: "All recurring subscription products (e.g., standard billing at $3/month, $30/year, or enterprise/custom legacy vault tiers) are billed on an automated, recurring basis in accordance with the federal Restore Online Shoppers' Confidence Act (ROSCA) and applicable state automatic renewal laws (including California Business and Professions Code § 17602 et seq.)." },
        { t: "p", text: "By activating a recurring subscription, you acknowledge that your chosen payment instrument will be charged automatically at the start of each billing cycle (monthly or annually) until affirmatively cancelled by you." },
        { t: "h3", text: "4.2. Cancellation Procedure" },
        { t: "p", text: "Users may terminate their recurring subscription billing at any time through the self-service web interface:" },
        { t: "bullets", items: [
          { text: "Log into the platform at https://fpd-alpha.vercel.app/ (or the designated production equivalent);" },
          { text: "Navigate to **Account Settings**;" },
          { text: "Select **Billing Management** (powered by Stripe Customer Portal);" },
          { text: "Click **Cancel Subscription** and complete the confirmation prompts." },
        ] },
        { t: "p", text: 'Alternatively, users may submit an email cancellation notice to billing@finalpassdown.com with the subject line "Request for Cancellation of Recurring Subscription" sent from the authenticated account address.' },
        { t: "h3", text: "4.3. Effect of Cancellation" },
        { t: "p", text: "Cancellation of a subscription halts future automated recurring charges. Cancellation does **not** generate retroactive, prorated, or mid-cycle reimbursements for prepaid or unused intervals." },
        { t: "p", text: "Following a successful cancellation, your vault will remain fully accessible through the conclusion of the active, paid billing term. Upon termination of that term, the platform reserves the right to downgrade the account to a restricted state, place the vault into cold archiving, or flag it for zero-knowledge key expungement according to our Data Retention Schedule." },
      ],
    },
    {
      id: "request-protocol",
      title: "5. Refund Request Protocol & Technical Verification",
      blocks: [
        { t: "p", text: "To initiate a refund request strictly under the terms of the 7-Day Zero-Usage Window, the Account Owner must adhere to the following protocol:" },
        { t: "bullets", items: [
          { label: "Transmission Method:", text: "The Account Owner must submit an email from the registered email address tied to the account directly to support@finalpassdown.com and billing@finalpassdown.com." },
          { label: "Timing:", text: "The transmission timestamp of the email must be within one hundred sixty-eight (168) hours of the initial transaction timestamp recorded in our processing ledger." },
          { label: "Required Data:", text: "The request must explicitly declare:", sub: [
            '"Formal Request for Zero-Usage Refund Within 7 Days";',
            "The registered email address and user UUID (if accessible);",
            "The Stripe transaction reference, invoice number, or order receipt date.",
          ] },
        ] },
        { t: "h3", text: "Telemetric Verification and Remittance" },
        { t: "p", text: "Upon receipt of the request, our engineering and security teams cross-examine system audit logs, database mutation ledgers, API activity headers, and cryptographic zero-knowledge telemetry." },
        { t: "bullets", items: [
          { text: "If **zero usage** is corroborated, our billing desk will issue an electronic refund command to Stripe within three (3) business days. Funds will be credited back to the original funding source within five (5) to ten (10) standard business days, subject to the issuing bank's settlement schedules." },
          { text: "If any transaction, key generation event, or data upload under Section 2.3 is discovered within the logs, the request will be formally rejected with an extract of the disqualifying audit timestamp." },
        ] },
      ],
    },
    {
      id: "chargebacks",
      title: "6. Chargebacks, Disputes, and Governing Law",
      blocks: [
        { t: "h3", text: "6.1. Chargeback Prohibition & Fraud Prevention" },
        { t: "p", text: "Users agree to resolve all billing discrepancies through our primary support channels prior to initiating an external dispute or bank chargeback. If a User initiates an unjustified chargeback, payment dispute, or fraudulent inquiry with their financial institution for charges that comply with this Policy:" },
        { t: "bullets", items: [
          { text: "Final Pass Down will submit detailed audit records, access telemetry, signed IP logs, and copy of this agreed Policy directly to the acquiring processor and network card schemes;" },
          { text: "The platform reserves the right to immediately freeze, revoke access keys, and permanently delete or quarantine the contested account to prevent unauthorized data liability;" },
          { text: "The Account Owner shall be liable for all bank chargeback fees, legal expenses, and collection costs incurred by Final Pass Down, LLC in successfully defending against or recovering the contested funds." },
        ] },
        { t: "h3", text: "6.2. Governing Law & Jurisdiction" },
        { t: "p", text: "This Policy, its construction, and any dispute or claim arising out of or in connection with its subject matter (including non-contractual disputes or claims) shall be governed by, and construed in accordance with, the internal substantive laws of the **State of Delaware**, without regard to its choice or conflict of law principles." },
        { t: "p", text: "All formal inquiries, notices of dispute, or legal claims regarding billing operations must be submitted in writing to:" },
        { t: "address", lines: [
          "Final Pass Down, LLC",
          "Attention: Legal & Billing Department",
          "Email: billing@finalpassdown.com",
          "Platform URL: https://fpd-alpha.vercel.app/",
        ] },
      ],
    },
  ],
};
