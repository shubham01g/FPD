import type { LegalDoc } from "./types";

/* "Final Pass Down - Terms and Conditions (Alpha Platform)", word for word. */
export const TERMS: LegalDoc = {
  slug: "terms",
  path: "/terms",
  title: "Terms and Conditions of Service",
  shortTitle: "Terms of Service",
  meta: [
    "Final Pass Down, LLC",
    "Effective Date: October 27, 2026",
    "Last Updated: October 27, 2026",
    "Platform URL: https://fpd-alpha.vercel.app/",
  ],
  sections: [
    {
      id: "preamble",
      title: "1. Preamble & Acceptance of Terms",
      blocks: [
        { t: "p", text: 'These Terms and Conditions of Service ("Terms", "Agreement") constitute a legally binding contract between Final Pass Down, LLC ("Final Pass Down", "Company", "we", "us", or "our") and the natural person or legal entity ("User", "you", or "your") accessing, registering with, or utilizing the web applications, software, infrastructure, and associated services hosted at https://fpd-alpha.vercel.app/ as well as any associated staging, alpha, beta, production, or successor domains (collectively, the "Platform").' },
        { t: "p", text: "BY ACCESSING THE PLATFORM, COMPLETING THE ACCOUNT REGISTRATION FLOW, AND AFFIRMATIVELY ENGAGING THE ONBOARDING CLICKWRAP SELECTIONS PRIOR TO VAULT INITIALIZATION, YOU ACKNOWLEDGE THAT YOU HAVE READ, UNDERSTOOD, AND AGREED TO BE BOUND BY THIS AGREEMENT, WARRANT THAT YOU POSSESS THE FULL LEGAL AUTHORITY AND CAPACITY TO ENTER INTO THIS CONTRACT, AND AGREE THAT MANDATORY BINDING INDIVIDUAL ARBITRATION AND A CLASS ACTION WAIVER (SECTION 14) SHALL GOVERN ANY LEGAL DISPUTES BETWEEN YOU AND THE COMPANY." },
        { t: "p", text: "If you do not unconditionally consent to each term herein, you are strictly prohibited from initializing an account, creating or uploading multimedia files or encrypted vault entries, accessing storage vaults, or deploying automated legacy triggers on the Platform." },
      ],
    },
    {
      id: "clickwrap",
      title: "2. Mandatory Onboarding Clickwrap Checkbox Architecture",
      blocks: [
        { t: "p", text: "Prior to account provisioning, cryptographic key generation, or vault initialization, every User must affirmatively confirm individual clickwrap checkboxes. Each checkbox constitutes an independent legal warranty and contractual condition:" },
        { t: "bullets", items: [
          { label: "Checkbox 1 (Terms & Privacy Consent):", text: "Affirmative confirmation that you have read, accepted, and agreed to be bound by these Terms of Service and our Privacy Policy." },
          { label: "Checkbox 2 (Zero-Knowledge Architecture & Key Responsibility):", text: "Acknowledgment that the Platform utilizes end-to-end client-side encryption (AES-256); that Final Pass Down possesses zero-knowledge of and no access to your Master Password, Secret Key, or recovery credentials; and that losing these keys results in the permanent, irreversible forfeiture of all vault content without possibility of recovery by Company support." },
          { label: "Checkbox 3 (Non-Legal & Non-Fiduciary Disclaimer):", text: "Affirmative acknowledgment that Final Pass Down is not a law firm, financial institution, fiduciary, or trust depository, and that Platform inventories, notes, and instructions do not substitute for a legally executed Last Will and Testament, Living Trust, or formal probate document." },
          { label: "Checkbox 4 (Digital Diary, Voice Recordings, Video Messages & Media Consent):", text: "Affirmative representation and warranty that you hold full lawful ownership, copyright, or express legal consent over all personal journals, digital diary entries, audio voice notes, video farewell messages, and uploaded family photos, specifically warranting that third-party likenesses and voices comply with all applicable wiretapping and two-party/all-party recording consent statutes." },
          { label: "Checkbox 5 (Beneficiary & Loved Ones Legacy Transmission Authorization):", text: "Explicit authorization granting Final Pass Down the technical authority and limited automated delivery license to transmit your digital diaries, voice notes, video recordings, memorial media, credentials, and directives to designated loved ones or beneficiaries upon the satisfaction of configured trigger protocols." },
        ] },
      ],
    },
    {
      id: "scope",
      title: "3. Expanded Platform Scope & Multimedia Services",
      blocks: [
        { t: "p", text: 'Final Pass Down provides secure technological infrastructure designed to facilitate client-side encrypted credential escrow, structured personal asset inventory mapping, life-event heartbeat monitoring, multimedia digital journaling, and automated data transmission to designated third parties (collectively, the "Services").' },
        { t: "bullets", items: [
          { label: "Digital Diary & Encrypted Journaling:", text: "Secure client-side encrypted timeline repositories enabling users to document intimate narratives, personal reflections, chronological logs, and private histories destined for posthumous or contingency delivery." },
          { label: "Voice & Audio Messages:", text: "Upload and client-side encryption of spoken voice notes, farewell audio files, biographical memoirs, and spoken directives designed for designated loved ones." },
          { label: "Video Messages & Memorial Keepsakes:", text: "Encrypted storage and automated transmission of visual farewell recordings, personal video messages, family photo archives, and memorial digital keepsakes." },
          { label: "Zero-Custodial Role & Software-Only Escrow:", text: 'Final Pass Down is not a trust company, bank, fiduciary depository, escrow agent holding fiat funds or securities, or probate executor. The term "escrow" refers strictly to cryptographic data storage and automated conditional software release protocols, and does not designate a statutory or financial escrow account under banking, corporate, or trust laws.' },
        ] },
      ],
    },
    {
      id: "warranties",
      title: "4. User Warranties, Wiretapping & Media Consent Disclaimers",
      blocks: [
        { t: "p", text: "By uploading, encrypting, or configuring any content on the Platform, you warrant and represent the following:" },
        { t: "bullets", items: [
          { label: "Age & Capacity:", text: "You are a natural person at least eighteen (18) years of age or have attained the legal age of majority in your jurisdiction of domicile." },
          { label: "Wiretapping & Multi-Party Recording Consent Compliance:", text: "You expressly warrant that any audio voice note or video message containing the voice, spoken words, or likeness of any individual other than yourself was captured with the full, explicit, and legally valid consent required under federal, state, and local wiretapping, surveillance, and recording laws—including compliance with two-party and all-party consent statutory frameworks (such as California Penal Code § 632, Florida Stat. § 934.03, and comparable statutes). You agree that Final Pass Down bears zero responsibility for screening or validating consent within encrypted audio and video payloads." },
          { label: "Ownership of Multimedia & Journals:", text: "You hold all necessary intellectual property rights, licenses, and authorizations to store, encrypt, and orchestrate the posthumous transmission of all uploaded diary entries, voice recordings, video files, and photographic media." },
          { label: "Prohibited Uploads and Conduct:", text: "You shall not upload malicious code, rootkits, child sexual abuse material (CSAM), non-consensual sexual imagery, exfiltrated trade secrets, stolen financial records, or directives facilitating terrorism, physical violence, or criminal acts." },
        ] },
      ],
    },
    {
      id: "non-legal",
      title: "5. Non-Legal & Non-Financial Advice Disclaimer",
      blocks: [
        { t: "p", text: "FINAL PASS DOWN, LLC IS NOT A LAW FIRM, DOES NOT ENGAGE IN THE PRACTICE OF LAW, DOES NOT PROVIDE LEGAL, PROBATE, TAX, OR FINANCIAL PLANNING SERVICES, AND DOES NOT CREATE AN ATTORNEY-CLIENT OR FIDUCIARY RELATIONSHIP." },
        { t: "bullets", items: [
          { label: "No Substitute for Formal Estate Instruments:", text: "The Platform, its personal diaries, voice/video directives, and automated vault releases do not constitute, supersede, or substitute for a validly executed Last Will and Testament, Revocable Living Trust, Statutory Health Care Directive, or Durable Financial Power of Attorney." },
          { label: "RUFADAA and Custodian Policies:", text: "Digital asset access by designated fiduciaries or beneficiaries is subject to federal statutes (including the Stored Communications Act, 18 U.S.C. § 2701 et seq.), state enactments of the Revised Uniform Fiduciary Access to Digital Assets Act (RUFADAA), and individual third-party custodian terms (e.g., Apple, Google, financial institutions). Final Pass Down makes no representation that third-party institutions will recognize informal digital instructions or transmitted credentials without formal letters of administration, court orders, or certified death certificates." },
        ] },
      ],
    },
    {
      id: "zero-knowledge",
      title: "6. Zero-Knowledge Cryptography & Master Passkey Responsibilities",
      blocks: [
        { t: "p", text: "The Platform implements an uncompromising client-side zero-knowledge security architecture:" },
        { t: "bullets", items: [
          { label: "Client-Side Primitives:", text: "All data—including textual diaries, passwords, credentials, audio recordings, video files, and images—is encrypted locally on your device using Advanced Encryption Standard with 256-bit keys (AES-256) combined with rigorous key derivation (Argon2id / PBKDF2) prior to transmission over the network." },
          { label: "Zero-Knowledge Paradigm:", text: "Final Pass Down does not possess, store, log, or have the technical capability to view your Master Password, Master Secret Key, or unencrypted vault payloads across our infrastructure." },
          { label: "PERMANENT LOSS OF ACCESS (NO RESET CAPABILITY):", text: "YOU EXPRESSLY ACKNOWLEDGE THAT IF YOU LOSE, FORGET, OR MISPLACE YOUR MASTER PASSWORD OR EMERGENCY RECOVERY SHEET, FINAL PASS DOWN CANNOT DECRYPT, RESET, RECONSTRUCT, OR RECOVER YOUR VAULT CONTENTS. COMPANY SUPPORT PERSONNEL CANNOT ASSIST IN RECOVERY. IN THE EVENT OF KEY FORFEITURE, YOUR ENTIRE VAULT—INCLUDING INTIMATE DIARIES AND RECORDED MEMORIAL MESSAGES—BECOMES PERMANENTLY IRRETRIEVABLE CIPHERTEXT." },
        ] },
      ],
    },
    {
      id: "transmission",
      title: "7. Beneficiary Transmission, Automated Triggers & Dispute Releases",
      blocks: [
        { t: "p", text: 'The Platform allows users to configure automated workflows ("Pass-Down Protocols") to transmit encrypted payloads, digital diaries, voice notes, video messages, and credentials to designated beneficiaries or loved ones under user-defined trigger conditions (such as periodic heartbeat inactivity timeouts or trusted contact verifications).' },
        { t: "bullets", items: [
          { label: "Automated Technical Delivery License:", text: "You grant Final Pass Down a limited, worldwide, automated, non-exclusive license to process, store, and transmit your vault data, multimedia files, and ciphertext to your designated loved ones strictly in accordance with your configured triggers." },
          { label: "Beneficiary Contact Validation & Delivery Disclaimer:", text: "Final Pass Down disclaims all liability for failed, intercepted, or misdirected transmissions arising from incorrect contact details provided by you, recipient mail spam filters, or account compromise of recipient communication conduits." },
          { label: "Release of Liability for Intrafamily and Estate Disputes:", text: "YOU EXPLICITLY RELEASE AND FOREVER DISCHARGE FINAL PASS DOWN, LLC, ITS OFFICERS, DIRECTORS, AND EMPLOYEES FROM ANY AND ALL CLAIMS, DISPUTES, OR CAUSES OF ACTION ARISING OUT OF: (I) THE POST-TRIGGER RELEASE OF PERSONAL DIARIES, CONFIDENTIAL CONFESSIONS, SENSITIVE AUDIO, OR VIDEO FAREWELLS TO BENEFICIARIES APPOINTED BY YOU; (II) WILL CONTESTS, PROBATE LITIGATION, OR CLAIMS OF UNDUE INFLUENCE BROUGHT BY HEIRS OR OMITTED FAMILY MEMBERS; AND (III) THE RE-SHARING, SOCIAL MEDIA DISSEMINATION, OR PUBLIC POSTING OF YOUR TRANSMITTED MEDIA BY RECIPIENTS." },
        ] },
      ],
    },
    {
      id: "delay-protocol",
      title: "8. Disaster Recovery & Master Admin 48-Hour Protocol",
      blocks: [
        { t: "p", text: "To protect against account takeovers, social engineering attacks, and unauthorized administrative interventions, the Platform implements strict security delay barriers:" },
        { t: "bullets", items: [
          { label: "Mandatory 48-Hour Delay Lock:", text: 'Any emergency administrative recovery, bulk vault export, or critical security override requested through platform escalation channels is subject to a non-negotiable, mandatory forty-eight (48) hour holding delay ("Delay Lock").' },
          { label: "Multi-Channel Intercept Notifications:", text: "During the 48-hour delay window, automated cryptographically signed security alerts are distributed across all registered communication conduits (primary email, secondary security emails, SMS)." },
          { label: "Unilateral Revocation Right:", text: "The authenticated primary account holder retains the absolute right to cancel and abort any pending escalation or release directly via the Platform dashboard within the 48-hour window." },
        ] },
      ],
    },
    {
      id: "subscriptions",
      title: "9. Subscriptions, Automatic Renewals, Storage Quotas & Deprovisioning",
      blocks: [
        { t: "p", text: "Access to Platform features requires an active subscription or participation in an authorized lifetime cohort tier." },
        { t: "bullets", items: [
          { label: "Automatic Renewal Consent (ROSCA & California Compliance):", text: "BY ENROLLING IN A MONTHLY OR ANNUAL SUBSCRIPTION, YOU EXPRESSLY CONSENT TO CONTINUOUS CHARGES BEING APPLIED TO YOUR PAYMENT METHOD ON A RECURRING BASIS UNTIL CANCELED. THIS PROVISION COMPLIES WITH THE RESTORE ONLINE SHOPPERS' CONFIDENCE ACT (ROSCA, 15 U.S.C. § 8401 ET SEQ.) AND STATE AUTOMATIC RENEWAL LAWS (INCLUDING CAL. BUS. & PROF. CODE § 17602). You may cancel recurring billing at any time via your Account Settings / Billing Management dashboard or by notifying support@finalpassdown.com at least forty-eight (48) hours prior to the next billing cycle." },
          { label: "Payment Processing via Stripe & 7-Day Zero-Usage Refund Policy:", text: 'All payments are processed securely through Stripe, Inc. We do not store raw payment credentials. We maintain an Absolute No-Refund Rule Upon Usage: there are strictly no refunds whatsoever once a user begins using the Platform or incurs any usage. A full refund is available strictly within seven (7) calendar days of the initial transaction timestamp ONLY IF the user has incurred zero (0) Platform usage. For the purposes of this Agreement, "usage" that immediately and permanently voids refund eligibility includes, but is not limited to: initializing or provisioning the encrypted vault, generating or downloading the Master Recovery Sheet or cryptographic keys, writing or saving any digital diary or journal entry, recording or uploading any voice note or video message, uploading photos, files, or documents, cataloging credentials or asset records, assigning or adding beneficiaries, or configuring heartbeat check-ins or automated triggers. All sales, subscription fees, setup fees, recurring renewal charges, and Lifetime / Eternal 50 cohort contributions are strictly non-refundable once seven (7) calendar days have elapsed or immediately upon any Platform usage, whichever occurs first. For complete terms, procedures, and dispute conditions, refer to the full Final Pass Down Refund and Cancellation Policy.' },
          { label: "Storage Quotas:", text: "Each subscription tier is subject to fixed storage boundaries governing encrypted diary records, voice recordings, video files, and credential payloads. Exceeding assigned limits prevents the upload of additional encrypted records until the account is upgraded or existing records are purged." },
          { label: "Payment Default, 60-Day Grace Period & Deprovisioning:", text: 'If a payment lapses, the account enters a restricted administrative state. Final Pass Down will maintain the encrypted vault intact for a sixty (60) day administrative grace period ("Grace Period"). Following the expiration of the Grace Period (or upon formal account deletion), Final Pass Down reserves the absolute right to purge, overwrite, and permanently delete all stored ciphertext, multimedia files, metadata, and vault records, rendering them mathematically irretrievable.' },
        ] },
      ],
    },
    {
      id: "ip",
      title: "10. Intellectual Property Rights & Limited License",
      blocks: [
        { t: "bullets", items: [
          { label: "Platform Ownership:", text: "The Platform, its proprietary source code, algorithms, interface designs, databases, graphics, logos, trademarks, and documentation are the exclusive intellectual property of Final Pass Down, LLC and its licensors, protected by United States and international copyright, trademark, and trade secret laws." },
          { label: "User Content Ownership:", text: 'You retain 100% full, unencumbered ownership of all diary entries, voice notes, video messages, photographs, credentials, and files uploaded to your vault ("User Content"). Final Pass Down asserts zero ownership claim over your User Content.' },
          { label: "Limited Hosting License:", text: "You grant Final Pass Down only the limited, technical license necessary to store, replicate across secure servers for redundancy, and deliver your User Content strictly as directed by your configured trigger protocols." },
        ] },
      ],
    },
    {
      id: "disclaimer",
      title: '11. Disclaimer of Warranties ("AS IS" and "AS AVAILABLE")',
      blocks: [
        { t: "p", text: 'TO THE MAXIMUM EXTENT PERMITTED UNDER APPLICABLE LAW, THE PLATFORM, SERVICES, MULTIMEDIA STORAGE, AND ENCRYPTED VAULTS ARE PROVIDED STRICTLY ON AN "AS IS" AND "AS AVAILABLE" BASIS, WITHOUT WARRANTIES OF ANY KIND, WHETHER STATUTORY, EXPRESS, OR IMPLIED. FINAL PASS DOWN DISCLAIMS ALL WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE SERVICES WILL BE UNINTERRUPTED OR ERROR-FREE, THAT AUTOMATED NOTIFICATIONS WILL NEVER BE THWARTED BY RECIPIENT SPAM FILTERS, OR THAT ENCRYPTION ALGORITHMS WILL REMAIN IMPERVIOUS TO ADVANCES IN QUANTUM COMPUTING OR FUTURE CRYPTANALYTIC BREAKTHROUGHS.' },
      ],
    },
    {
      id: "liability",
      title: "12. Limitation of Liability",
      blocks: [
        { t: "p", text: "UNDER NO CIRCUMSTANCES SHALL FINAL PASS DOWN, LLC, ITS MEMBERS, DIRECTORS, EMPLOYEES, OR AGENTS BE LIABLE FOR ANY INDIRECT, SPECIAL, INCIDENTAL, PUNITIVE, EXEMPLARY, OR CONSEQUENTIAL DAMAGES WHATSOEVER, INCLUDING LOSS OF PROFITS, DATA LOSS, EMOTIONAL DISTRESS, FAMILY DISPUTES, OR INADVERTENT DISCLOSURE ARISING OUT OF THE USE OR INABILITY TO USE THE PLATFORM. IN NO EVENT SHALL THE TOTAL AGGREGATE LIABILITY OF FINAL PASS DOWN, LLC EXCEED THE GREATER OF: (I) ONE HUNDRED UNITED STATES DOLLARS ($100.00 USD); OR (II) THE TOTAL AMOUNT ACTUALLY PAID BY YOU TO FINAL PASS DOWN, LLC IN THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE ACT OR OMISSION GIVING RISE TO THE CLAIM." },
      ],
    },
    {
      id: "indemnification",
      title: "13. Indemnification",
      blocks: [
        { t: "p", text: "You agree to defend, indemnify, and hold harmless Final Pass Down, LLC, its officers, directors, employees, and agents from and against any third-party claims, liabilities, lawsuits, judgments, regulatory fines, and legal expenses (including reasonable attorneys' fees) arising out of or related to: (I) your breach of these Terms; (II) any User Content, digital diaries, voice recordings, video messages, or files uploaded to your vault; (III) violations of wiretapping, eavesdropping, or recording consent laws resulting from your uploaded audio/video files; (IV) intrafamily or probate disputes arising from your configured triggers or delivered media; or (V) unauthorized disclosure of your master credentials." },
      ],
    },
    {
      id: "arbitration",
      title: "14. Dispute Resolution, Mandatory Binding Arbitration & Class Action Waiver",
      blocks: [
        { t: "p", text: "PLEASE READ THIS SECTION CAREFULLY. IT MATERIALLY AFFECTS YOUR LEGAL RIGHTS BY REQUIRING BINDING INDIVIDUAL ARBITRATION RATHER THAN JURY TRIALS OR CLASS ACTIONS." },
        { t: "bullets", items: [
          { label: "Mandatory Informal Dispute Resolution:", text: "Prior to initiating formal arbitration, you and Final Pass Down agree to attempt informal resolution in good faith for a minimum period of thirty (30) calendar days from receipt of a written notice transmitted to legal@finalpassdown.com." },
          { label: "Binding Individual Arbitration:", text: 'If unresolved informally, any dispute shall be resolved exclusively through final and binding individual arbitration administered by the American Arbitration Association ("AAA") under its Consumer Arbitration Rules. The arbitration shall be conducted before a single neutral arbitrator in New Castle County, Delaware, or at a mutually agreed location.' },
          { label: "CLASS ACTION & JURY TRIAL WAIVER:", text: "ALL CLAIMS MUST BE BROUGHT EXCLUSIVELY IN EACH PARTY'S INDIVIDUAL CAPACITY AND NOT AS A PLAINTIFF OR CLASS MEMBER IN ANY PURPORTED CLASS, COLLECTIVE, OR REPRESENTATIVE PROCEEDING. BOTH PARTIES KNOWINGLY AND VOLUNTARILY WAIVE ANY CONSTITUTIONAL OR STATUTORY RIGHT TO A TRIAL BY JURY." },
        ] },
      ],
    },
    {
      id: "governing-law",
      title: "15. Governing Law, Severability & Contact Information",
      blocks: [
        { t: "bullets", items: [
          { label: "Governing Law:", text: "These Terms shall be governed by, construed, and enforced in accordance with the substantive laws of the State of Delaware, United States, without regard to conflicts of law principles." },
          { label: "Severability & Entire Agreement:", text: "If any provision is deemed unlawful or unenforceable, that provision shall be enforced to the maximum extent permissible, and the remaining provisions shall remain in full force. These Terms constitute the complete understanding between the parties." },
          { label: "Official Contact Information:", text: "For questions, billing assistance, or legal notices, contact:" },
        ] },
        { t: "address", lines: [
          "Final Pass Down, LLC",
          "Attn: Legal Department",
          "Email (Legal): legal@finalpassdown.com",
          "Email (Support): support@finalpassdown.com",
          "Platform URL: https://fpd-alpha.vercel.app/",
        ] },
      ],
    },
  ],
};
