import type { LegalDoc } from "./types";

/* "Final Pass Down - Security Architecture / Trust Page", word for word.
   The two ASCII diagrams are kept as structured blocks (flow / stack) so they
   render as real diagrams; their wording is unchanged. The access-category
   table had a 4th column cut off at the PDF's page edge (heading "P…"); only
   the three readable columns are shown until FPD supplies it. */
export const SECURITY: LegalDoc = {
  slug: "security",
  path: "/security",
  title: "Security Architecture & Trust Whitepaper",
  shortTitle: "Security & Trust",
  meta: ["Final Pass Down Digital Continuity and Cryptographic Custody Standard"],
  intro: [
    { t: "p", text: "Final Pass Down operates on a simple, foundational premise: your legacy, digital credentials, financial maps, personal directives, private digital diaries, voice farewell notes, video messages to loved ones, and cherished family memorial photos must remain inviolable throughout your life, yet become effortlessly accessible to those you trust when you no longer can access them." },
    { t: "p", text: "Preserving this standard demands security guarantees that surpass conventional cloud storage. Our platform implements zero-knowledge cryptographic safeguards, deterministic key management, multi-channel verification sequences, and strict administrative delays. We operate under the mathematical assumption that zero trust must be placed in intermediaries, including ourselves." },
    { t: "p", text: "For real-time operational status and web access, visit the platform application at Final Pass Down." },
  ],
  sections: [
    {
      id: "overview",
      title: "1. Executive Security Overview & Core Trust Principles",
      blocks: [
        { t: "p", text: "Final Pass Down's security program is architected around four non-negotiable principles that dictate every database schema, client runtime, multimedia streaming pipeline, and network egress rule:" },
        { t: "bullets", items: [
          { label: "Zero-Knowledge by Construction:", text: "Your data—including confidential documents, digital diaries, voice memos, farewell videos, and photo archives—is encrypted and decrypted exclusively on your client device using keys derived from your secret credentials. Plaintext records, multimedia files, and notes are never transmitted over the wire or stored unencrypted on our servers." },
          { label: "Client-Side Cryptography First:", text: "Cryptographic operations are handled within the client runtime before payload distribution. Should our storage infrastructure be completely compromised, attackers would capture only mathematically unfeasible ciphertext." },
          { label: "Granular Least-Privilege Delegation:", text: "Access is never all-or-nothing. Permissions are scoped strictly by asset category and tied to distinct, individually verified beneficiary identities—enabling loved ones to receive intimate farewell recordings and memoirs without exposing master financial accounts or credentials." },
          { label: "Immutable Auditability:", text: "Every authentication attempt, trigger status change, heartbeat challenge, and access request generates an append-only, tamper-evident audit record, providing transparent visibility into the lifecycle of your vault." },
        ] },
        { t: "table", head: ["Architectural Pillar", "Implementation Vector", "Security Guarantee"], rows: [
          ["Data Confidentiality", "Client-side AES-256-GCM", "Complete protection against server-side observation or breach exposure"],
          ["Key Strengthening", "Memory-hard Argon2id & PBKDF2", "Unmatched resilience against offline brute-force and GPU/ASIC attacks"],
          ["In-Transit Security", "Enforced TLS 1.3 with HSTS", "Elimination of downgrade vectors and interception during transit"],
          ["Vault Delegation", "Split-key escrow & tokenized scopes", "Beneficiaries only see designated assets after certified triggers"],
          ["Operational Safeguards", "48-Hour Delay Protocol", "Deterministic defense against session hijacking or forced duress"],
        ] },
      ],
    },
    {
      id: "zero-knowledge",
      title: "2. Deep Dive: Zero-Knowledge Architecture & Cryptographic Specifications",
      blocks: [
        { t: "p", text: "Final Pass Down guarantees complete zero-knowledge isolation. No engineer, automated daemon, executive, or state subpoena can extract your vault contents from our infrastructure, because we do not hold the mathematical keys required to read them." },
        { t: "h3", text: "Client-Side Symmetric Encryption & Multimedia Chunking (AES-256-GCM)" },
        { t: "p", text: "All user assets—including secret notes, financial records, deed attachments, login credentials, personal digital diaries, voice farewell notes, high-definition farewell videos, and family memorial photos—are packaged and encrypted locally within your browser sandbox prior to dispatch." },
        { t: "bullets", items: [
          { label: "Cipher Specification:", text: "Advanced Encryption Standard operating in Galois/Counter Mode (AES-256-GCM)." },
          { label: "Integrity & Authenticity:", text: "AES-GCM provides authenticated encryption with associated data (AEAD). Every payload generates a unique 128-bit authentication tag, preventing silent data corruption or bit-flipping attacks." },
          { label: "Initialization Vectors:", text: "A distinct, cryptographically secure, randomized 96-bit Initialization Vector (IV) is generated via the Web Crypto API (crypto.getRandomValues) for every single encryption operation, completely preventing replay or pattern-inference attacks across stored ciphertext objects." },
          { label: "Chunked Multimedia Encryption:", text: "Large binary objects (such as multi-gigabyte video messages, high-fidelity audio farewells, and high-resolution photo archives) are processed client-side via streaming chunked AES-256-GCM. Each chunk is individually encrypted with an independent IV and authentication tag before transmission directly to protected AWS S3 ciphertext buckets, preventing browser memory exhaustion during large media uploads." },
          { label: "Zero AI Training & Zero Introspection:", text: "Audio and video recordings are end-to-end encrypted and are never decrypted by platform infrastructure, transcoded in plaintext on the cloud, or analyzed for machine learning/AI model training under any circumstance." },
        ] },
        { t: "h3", text: "Cryptographic Key Derivation (Argon2id & PBKDF2)" },
        { t: "p", text: "User master passwords are never stored or transmitted directly. Instead, they serve as the entropy root for deriving independent encryption keys and authentication hashes:" },
        { t: "bullets", items: [
          { label: "Primary Key Derivation:", text: "We utilize Argon2id (configured with industry-standard memory hardness, parallelism, and iteration parameters) or high-iteration PBKDF2 (HMAC-SHA-256, minimum 600,000 iterations) to transform user entropy into high-strength 256-bit symmetric keys." },
          { label: "Separation of Functions:", text: "The derived encryption key (which unlocks the vault payload) remains purely in client memory. A separate, secondary cryptographic hash is derived uniquely for identity verification against the authentication service. Possession of the authentication token confers zero ability to decrypt the vault." },
        ] },
        { t: "h3", text: "Enforced Transport Security (TLS 1.3)" },
        { t: "p", text: "All communications between your browser and edge ingress endpoints require TLS 1.3:" },
        { t: "bullets", items: [
          { text: "Legacy protocols and weak ciphers (TLS 1.0, 1.1, and non-PFS cipher suites) are systematically blocked at edge gateways." },
          { text: "HTTP Strict Transport Security (HSTS) is enabled with maximum header durations and preloading, precluding opportunistic SSL-stripping or man-in-the-middle vectors." },
        ] },
        { t: "h3", text: "Why Administrators Cannot Inspect Your Data" },
        { t: "p", text: 'Cloud vendors often state data is "encrypted at rest," which typically means the service provider holds the decryption keys on the server. Final Pass Down rejects this approach. Because data transformation occurs on the client runtime, our databases, caches, and storage objects persist purely as random-distribution ciphertext. Even with direct root access to our physical hardware or relational databases, an engineer sees only high-entropy alphanumeric strings.' },
      ],
    },
    {
      id: "recovery-kit",
      title: "3. The Emergency Recovery Kit & Master Passkey Protocol",
      blocks: [
        { t: "p", text: 'Because your account operates on a zero-knowledge basis, there is no traditional "Reset My Password" link. If you lose your credentials without an established safeguard, your data remains mathematically unrecoverable. To protect your estate against accidental lockouts, the system utilizes a deterministic Emergency Recovery Kit.' },
        { t: "h3", text: "The Deterministic Emergency Recovery Sheet" },
        { t: "p", text: "During onboarding, Final Pass Down prompts the generation of a specialized, printable Emergency Recovery Sheet. This document holds the master cryptographic key material required to unlock and play back private video and voice recordings, as well as decrypt confidential files and credentials. It contains:" },
        { t: "bullets", items: [
          { text: "An algorithmically generated 24-word cryptographic seed phrase conforming to the BIP-39 standard or an encrypted master passkey QR representation." },
          { text: "Deterministic account identifiers allowing client software to locate encrypted storage fragments without manual URL lookups." },
          { text: "Clear instructions for executors or legal representatives outlining access escalation procedures." },
        ] },
        { t: "h3", text: "Physical Safekeeping Protocols" },
        { t: "p", text: "Software can be safeguarded mathematically; physical artifacts require operational security. We advise our users to follow strict custodial best practices:" },
        { t: "bullets", items: [
          { label: "Avoid Digital Capture:", text: "Never screenshot, photograph, save to cloud photo drives, or email your Master Passkey or Recovery Sheet." },
          { label: "Fireproof Safekeeping:", text: "Store physical copies inside a certified fire-resistant, water-tight home safe." },
          { label: "Institutional Safe Deposit:", text: "Store a secondary copy within an institutional safe deposit box accessible only by you or your legally designated executor upon production of estate authority." },
          { label: "Split Custody (Optional Multi-Party Setup):", text: "Divide access materials between two distinct legal fiduciaries (such as an estate attorney and an independent trustee) such that both pieces must be presented concurrently to reconstitute access." },
        ] },
        { t: "h3", text: "Irrevocability of Lost Master Keys" },
        { t: "p", text: "If your master password and physical Emergency Recovery Kit are lost simultaneously, no cryptographic backdoor exists. Final Pass Down support personnel cannot bypass the mathematical barriers of AES-256. This zero-compromise design guarantees that no adversary can social-engineer our customer support staff to gain access to your estate." },
      ],
    },
    {
      id: "checkboxes",
      title: "4. Mandatory Onboarding Protocol: The 5 Pre-Vault Checkboxes",
      blocks: [
        { t: "p", text: "Before a user can initialize cryptographic keys or construct their vault, Final Pass Down enforces a strict clickwrap consent protocol. Users must explicitly acknowledge five mandatory pre-vault checkboxes to complete registration and vault genesis:" },
        { t: "bullets", items: [
          { label: "1. Terms of Service & Privacy Policy Agreement:", text: "Acknowledgment of and binding agreement to platform terms of service, acceptable use policies, and privacy disclosures governing zero-knowledge hosting." },
          { label: "2. Zero-Knowledge Master Key Responsibility:", text: "Explicit acknowledgment that Final Pass Down holds no master keys or backdoors, that passwords cannot be reset by staff, and that loss of the Emergency Recovery Sheet results in permanent mathematical data loss." },
          { label: "3. Non-Legal & Non-Fiduciary Disclaimer:", text: "Understanding that Final Pass Down is a technological custodial coordination layer and not a licensed law firm, estate planning attorney, financial fiduciary, or formal replacement for a statutory Last Will and Testament." },
          { label: "4. Digital Diary, Voice & Video Consent & Wiretapping Compliance:", text: "Certification that all recorded voice notes, farewell videos, diary entries, and likenesses uploaded to the platform comply with applicable all-party/two-party wiretapping, surveillance, privacy, and media recording laws." },
          { label: "5. Beneficiary Transmission & Post-Mortem Release Authorization:", text: "Irrevocable affirmative authorization instructing the automated trigger engine to release designated encrypted media, diary records, and assets to specified beneficiaries upon trigger certification and grace period expiration." },
        ] },
      ],
    },
    {
      id: "triggers",
      title: "5. Automated Legacy Triggers & Proof-of-Life Mechanics",
      blocks: [
        { t: "p", text: "The central transition mechanism of Final Pass Down is our automated Proof-of-Life engine. This system monitors user activity and deterministically triggers succession procedures only when inactivity thresholds are conclusively reached." },
        { t: "flow", title: "Proof-of-Life State Machine", steps: [
          { label: "Active State", text: "Periodic Heartbeat Request (Email / SMS)" },
          { label: "Unanswered", text: "Grace Period Activated (Multi-Channel Alerts)" },
          { label: "Expired Grace", text: "48-Hour Emergency Cancellation Lockout Window" },
          { label: "Trigger Fired", text: "Cryptographic Scope Tokenization & Beneficiary Access" },
        ] },
        { t: "h3", text: 'Inactivity Countdowns ("Dead-Man Triggers")' },
        { t: "p", text: "Users configure a tailored inactivity baseline ranging from 30 days to 24 months. Normal interactions—such as logging in, acknowledging a check-in ping, or confirming platform alerts—instantly reset the countdown timer to its maximum duration." },
        { t: "h3", text: "Heartbeat Check-in & Escalation Sequences" },
        { t: "p", text: "When the inactivity countdown reaches zero, the system initiates an escalating verification schedule:" },
        { t: "bullets", items: [
          { label: "Initial Contact:", text: "A secure, one-click confirmation link is dispatched via primary email and authenticated SMS text message." },
          { label: "Escalation Windows:", text: "If no acknowledgment occurs within 7 days, backup notifications are sent to secondary personal addresses and alternative communication vectors." },
          { label: "Final Grace Period:", text: "A final, high-priority grace period activates (configurable between 7 to 30 days), alerting user-designated emergency contacts that an inactivity trigger is imminent." },
          { label: "Absolute Right of Cancellation:", text: "At any point prior to final trigger certification, logging into your primary account instantly cancels the trigger sequence and returns the vault to regular active status." },
        ] },
        { t: "h3", text: "Accidental Trigger Prevention & Verification Simulator" },
        { t: "p", text: "To eliminate anxiety surrounding misfires:" },
        { t: "bullets", items: [
          { label: "The Dry-Run Simulator:", text: "Users can execute a simulated verification sequence at any time, allowing them to preview what beneficiaries will receive and test their own response workflow without altering real access permissions." },
          { label: "Vacation and Pause Modes:", text: "Users can temporarily pause triggers or establish planned blackout dates when traveling off-grid, preventing false alarms during expeditions or medical leaves." },
        ] },
      ],
    },
    {
      id: "permissions",
      title: "6. Granular Beneficiary Permissions & Access Scoping",
      blocks: [
        { t: "p", text: "Digital assets, confidential accounts, and personal reflections rarely belong to the same audience. Final Pass Down features an access-scoping architecture that guarantees beneficiaries receive only the data meant for them—allowing users to selectively grant loved ones access to specific farewell videos, voice recordings, or diary entries without exposing sensitive financial accounts, legal deeds, or master credentials." },
        { t: "h3", text: "Access Categories & Separation" },
        { t: "p", text: "Vault information is organized into strict contextual buckets:" },
        { t: "bullets", items: [
          { label: "Financial & Tax:", text: "Investment account inventories, insurance policy numbers, safe deposit coordinates, and tax documentation." },
          { label: "Legal & Deeds:", text: "Real property deeds, corporate ownership agreements, vehicle titles, and living wills." },
          { label: "Personal Memoranda & Multimedia Legacy:", text: "Private digital diary reflections, high-definition farewell videos, voice messages, photo albums, and personal memorial notes." },
          { label: "Credentials & Systems:", text: "Access tokens, server credentials, account passphrases, and two-factor device instructions." },
        ] },
        { t: "table", head: ["Category", "Typical Data Payload", "Target Beneficiary"], rows: [
          ["Financial & Tax", "Brokerages, Bank Portals, Insurers", "Primary Executor / CPA"],
          ["Legal Documents", "Deeds, Articles of Inc., Directives", "Legal Counsel / Executor"],
          ["Personal Notes", "Farewell Videos, Voice Notes, Digital Diaries, Photos", "Immediate Family / Heirs"],
          ["Digital Accounts", "Domain Keys, Cloud Servers, Logins", "Digital Executor / Partner"],
        ] },
        { t: "h3", text: "Authenticated Beneficiary Onboarding" },
        { t: "p", text: "Beneficiaries never receive raw unencrypted files via email. Instead:" },
        { t: "bullets", ordered: true, items: [
          { text: "Upon trigger finalization, the beneficiary receives a cryptographically signed, tokenized single-use release link." },
          { text: "The beneficiary must clear multi-factor identity verification (including SMS/TOTP challenge or identity confirmation matches defined by the vault creator)." },
          { text: "The client browser performs asymmetric key unwrapping to decrypt and stream only the authorized assets—such as individual farewell videos or diary entries—strictly isolating them from unassigned financial or credential records." },
        ] },
        { t: "h3", text: "Prevention of Intrafamily Visibility" },
        { t: "p", text: "Prior to trigger finalization, beneficiaries have zero visibility into the system. They cannot view whether an account exists, what categories are established, or what other beneficiaries have been named. This preserves complete familial privacy and prevents social pressure or conflict." },
      ],
    },
    {
      id: "delay-protocol",
      title: "7. The 48-Hour Administrative Delay Protocol & Operational Safeguards",
      blocks: [
        { t: "p", text: "To prevent account takeover, device-theft exploits, or forced duress, high-risk administrative transitions do not execute instantaneously." },
        { t: "h3", text: "The 48-Hour Security Delay Lock" },
        { t: "p", text: "Any request to execute irreversible actions—including triggering immediate manual vault distribution, requesting bulk decrypted data exports, changing master security passkeys, or modifying beneficiary assignments—triggers an automated 48-Hour Security Delay Lock." },
        { t: "h3", text: "Multi-Vector Notifications & Abort Challenge" },
        { t: "p", text: "During this 48-hour quiet period:" },
        { t: "bullets", items: [
          { text: "Direct alert dispatches are distributed via SMS, push notifications, and verified email channels every 12 hours." },
          { text: "The message contains a secure, instantaneous **Abort Challenge Button**." },
          { text: 'Selecting "Abort" invalidates the active administrative token, terminates all remote active sessions across all devices, and locks the account down for administrative review.' },
          { text: "This delay guarantees that if your device is compromised or an adversary obtains your unlocked laptop, you retain sufficient time to block access." },
        ] },
        { t: "h3", text: "Tamper-Evident Audit Logging" },
        { t: "p", text: "Every platform interaction—IP addresses, user agent signatures, token requests, heartbeat acknowledgments, and payload deliveries—is recorded to an immutable, append-only security log. These records are cryptographically chained to prevent retroactive modification." },
      ],
    },
    {
      id: "infrastructure",
      title: "8. Infrastructure, Redundancy & Hosting Security",
      blocks: [
        { t: "p", text: "Final Pass Down leverages hardened, enterprise-grade cloud primitives to maintain high availability and disaster resilience." },
        { t: "stack", title: "High-Assurance Infrastructure Boundary",
          top: [
            { title: "Vercel Edge Global", items: ["Static Assets", "WAF / DDoS Guard", "TLS 1.3 Ingress"] },
            { title: "Supabase High-Avail", items: ["User Auth Metadata", "Access Logic & Logs", "Multi-Zone Failover"] },
          ],
          base: { title: "AWS S3 Protected Storage Boundary", items: ["Ciphertext Objects Only (Zero Plaintext Ever Stored)", "Object Lock Immutability & Cross-Region Replication"] },
        },
        { t: "h3", text: "Enterprise Cloud Boundaries" },
        { t: "bullets", items: [
          { label: "Vercel Edge Deployment:", text: "High-speed edge routing provides globally distributed static application packaging protected by enterprise Web Application Firewalls (WAF) and automated distributed denial-of-service (DDoS) mitigation." },
          { label: "Supabase Core Systems:", text: "Authentication metadata, access control records, and relational logs are held within isolated, enterprise-hardened instances with multi-zone automated failover and read-replica redundancy." },
          { label: "AWS S3 Object Store:", text: "Encrypted file attachments, deeds, and bulk payloads reside within Amazon Web Services S3 buckets configured with Object Lock immutability policies, strict identity-based access boundaries, and geographic cross-region replication." },
        ] },
        { t: "h3", text: "Backup Strategy & Resilience" },
        { t: "bullets", items: [
          { text: "Real-time differential database backups and daily encrypted point-in-time recovery archives ensure that platform state can be reconstituted within minutes in the event of an infrastructure provider incident." },
          { text: "Backup snapshots are themselves encrypted at the storage level with secondary platform master keys, stored across isolated infrastructure accounts." },
        ] },
        { t: "h3", text: "PCI-DSS Level 1 Payment Security" },
        { t: "p", text: "Final Pass Down never processes, transmits, or stores credit card numbers on its systems. All financial transactions are managed via Stripe, a certified PCI-DSS Level 1 Service Provider. Your payment tokens remain isolated from our application databases." },
      ],
    },
    {
      id: "faq",
      title: "9. Frequently Asked Security Questions",
      blocks: [
        { t: "h3", text: "Can Final Pass Down employees read my documents?" },
        { t: "p", text: "**No.** We adhere strictly to a zero-knowledge architecture. All encryption occurs locally within your web browser using AES-256-GCM before the data is transmitted. Because we do not hold your master password or derivation keys, our engineers and database administrators have access only to unreadable ciphertext." },
        { t: "h3", text: "Can Final Pass Down or hackers listen to my voice notes or watch my farewell videos?" },
        { t: "p", text: "**No.** All audio notes, video recordings, and memorial photos are encrypted directly on your local device using chunked AES-256-GCM before ever being transmitted to our servers or stored on AWS S3. Neither Final Pass Down engineers, infrastructure providers, nor outside attackers possess the decryption keys. Furthermore, your recordings are never analyzed, transcribed, or fed into machine learning/AI models." },
        { t: "h3", text: "What happens to my personal diary if my account is inactive?" },
        { t: "p", text: "Your digital diary remains protected by zero-knowledge encryption throughout your life. If your account reaches the configured inactivity threshold and passes all escalating heartbeat challenges and the 48-Hour grace period without cancellation, your diary entries will be deterministically tokenized and released strictly to the specific beneficiaries you designated for your personal memoirs." },
        { t: "h3", text: "Can someone challenge my video or voice instructions in court?" },
        { t: "p", text: "While personal farewell videos and voice recordings provide undeniable authentic emotional clarity and testamentary context regarding your personal wishes, they do not automatically replace or invalidate formal, statutory estate instruments (such as a notarized Last Will and Testament or Trust). Depending on local jurisdiction, video and audio recordings may be introduced as supporting evidence of testamentary intent or state of mind, but could be challenged if they conflict with legally binding estate filings. We advise pairing multimedia directives with formal legal documentation." },
        { t: "h3", text: "What happens if I lose my master password?" },
        { t: "p", text: "Because we maintain zero knowledge of your encryption keys, we cannot reset your master password. If you lose your password, your sole recourse is the physical **Emergency Recovery Sheet** generated during setup. If that physical recovery sheet is also lost, the vault contents are mathematically lost. We deliberately maintain no cryptographic backdoors." },
        { t: "h3", text: "What happens if I go on an extended vacation without internet access?" },
        { t: "p", text: "We provide a **Vacation / Pause Mode** within your security settings. You can pause the inactivity timer for a specified duration or establish explicit resume dates. Furthermore, the inactivity timer will never trigger unexpectedly: our multi-tiered heartbeat check-in sequence includes an extensive grace period and escalates across backup channels before initiating release protocols." },
        { t: "h3", text: "Can an attacker breach your database and steal my passwords?" },
        { t: "p", text: "If an attacker bypassed our cloud firewalls and obtained a raw database dump, they would acquire only encrypted blobs of data. Without your master password—which is never transmitted to or held on our servers—reversing AES-256-GCM reinforced with Argon2id/PBKDF2 is computationally infeasible." },
        { t: "h3", text: "Is Final Pass Down legally binding like a traditional will?" },
        { t: "p", text: "**No.** Final Pass Down is a secure technical coordination layer designed to safeguard credentials, instructions, and asset records. It does not replace a legally executed Last Will and Testament, formal Trust, or court-recognized power of attorney. We recommend utilizing Final Pass Down as a companion tool alongside formal estate documents prepared by a licensed legal professional." },
      ],
    },
    {
      id: "disclosure",
      title: "10. Technical Contact & Responsible Disclosure Policy",
      blocks: [
        { t: "p", text: "Final Pass Down welcomes responsible security researchers, white-hat professionals, and users to inspect and audit our security posture. We are committed to addressing potential vulnerabilities promptly and transparently." },
        { t: "h3", text: "Responsible Disclosure Guidelines" },
        { t: "p", text: "If you believe you have discovered a security defect, vulnerability, or exposure within our application, please adhere to the following guidelines:" },
        { t: "bullets", items: [
          { text: "Do not access, modify, or corrupt user data that does not belong to you." },
          { text: "Provide sufficient technical detail and reproduction steps to help us verify the issue promptly." },
          { text: "Grant us a reasonable coordination window to mitigate the vulnerability prior to public disclosure." },
          { text: "Do not conduct denial-of-service attacks, spamming, or social engineering against Final Pass Down personnel." },
        ] },
        { t: "h3", text: "Security Contact Channels" },
        { t: "bullets", items: [
          { label: "Dedicated Security Inquiries:", text: "security@finalpassdown.com" },
          { label: "Official Web Application:", text: "https://fpd-alpha.vercel.app/" },
        ] },
        { t: "p", text: "We review all security vulnerability reports with the highest priority and will confirm receipt of your report within 24 hours." },
      ],
    },
  ],
};
