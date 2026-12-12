import type { LegalDoc } from "./types";

/* "Final Pass Down - Privacy Policy (Alpha Platform)", word for word. */
export const PRIVACY: LegalDoc = {
  slug: "privacy",
  path: "/privacy",
  title: "Final Pass Down, LLC — Platform Privacy Policy",
  shortTitle: "Privacy Policy",
  meta: ["Effective Date: October 27, 2026", "Last Updated: October 27, 2026"],
  sections: [
    {
      id: "preamble",
      title: "1. Preamble & Platform Scope",
      blocks: [
        { t: "p", text: 'Final Pass Down, LLC ("Final Pass Down," "Company," "we," "us," or "our") operates the digital platform hosted at https://finalpassdown.com/, including its related web applications, subdomains, APIs, and client-side administrative portals (collectively, the "Platform").' },
        { t: "p", text: "The Platform serves as an end-to-end digital legacy preservation architecture, client-side encrypted document and credential vault, and personal multimedia memorial repository. Final Pass Down enables users to securely archive sensitive digital assets, author personal diaries, record audio and voice notes, store video messages and memorial visual media, and schedule automated legacy transmissions to designated beneficiaries and loved ones upon verified life triggers or predetermined inactivity intervals." },
        { t: "p", text: "This Privacy Policy governs the collection, client-side encryption, processing, transmission, retention, and cryptographic destruction of all data managed through the Platform. By creating an account, executing cryptographic actions, or storing multimedia records, you acknowledge and agree to the policies, consent frameworks, and zero-knowledge paradigms detailed herein." },
      ],
    },
    {
      id: "clickwrap",
      title: "2. Mandatory Onboarding & Clickwrap Consent Architecture",
      blocks: [
        { t: "p", text: "Prior to provisioning an account, accessing vault functions, or uploading personal multimedia entries, each user must affirmatively confirm each individual consent requirement through an unbundled, affirmative clickwrap interface. These five mandatory onboarding checkpoints include:" },
        { t: "bullets", items: [
          { label: "Checkbox 1 — Terms of Service & Privacy Policy Acceptance:", text: "Affirmative acceptance of our Terms of Service and this comprehensive Privacy Policy, establishing contractual authorization for data processing." },
          { label: "Checkbox 2 — Zero-Knowledge & Client-Side Encryption Acknowledgment:", text: "Explicit understanding that all vault payloads, diaries, audio notes, and video records are encrypted locally via AES-256-GCM prior to transmission, that Final Pass Down possesses no master keys or recovery backdoors, and that loss of credentials and the Master Recovery Passkey results in permanent data loss." },
          { label: "Checkbox 3 — Non-Legal & Non-Fiduciary Disclaimer:", text: "Acknowledgment that Final Pass Down, LLC is a technological escrow provider, not a law firm, licensed fiduciary, or certified trust company, and that Platform uploads do not substitute for formal wills, codicils, statutory estate plans, or formal probate instruments." },
          { label: "Checkbox 4 — Digital Diary, Voice Recordings, Video Messages & Media Consent:", text: "Affirmation and warranty that the user owns or possesses all necessary rights, legal consents, and privacy clearances to record, upload, and archive personal journals, audio recordings, family photographs, and video messages containing their own likeness or that of third parties." },
          { label: "Checkbox 5 — Beneficiary & Loved Ones Transmission Authorization:", text: "Express authorization instructing Final Pass Down to transmit decryption pathways, private letters, multimedia memorials, and vault credentials to designated beneficiaries and loved ones upon certified lifecycle triggers or verified inactivity thresholds." },
        ] },
      ],
    },
    {
      id: "information",
      title: "3. Expanded Information We Collect",
      blocks: [
        { t: "p", text: "To operate a secure digital legacy and memorial vault, Final Pass Down processes several distinct categories of personal, cryptographic, and multimedia data:" },
        { t: "bullets", items: [
          { label: "Digital Diary & Personal Journals:", text: "Encrypted private reflections, timeline entries, personal narratives, and confidential letters authored directly within or uploaded to the memorial portal." },
          { label: "Audio & Voice Recordings:", text: "Spoken farewell notes, voice messages, oral histories, musical clips, and audio instructions recorded or stored for family members and future generations." },
          { label: "Video Messages & Multimedia:", text: "Personal video farewells, memory reels, family photographs, and visual keepsakes intended for specific loved ones." },
          { label: "Biometric & Likeness Data Protection:", text: "All vocal characteristics, facial imagery, and audiovisual likenesses are treated with stringent security safeguards. They are encrypted client-side and processed strictly to facilitate user-directed archiving and playback by designated recipients. We strictly covenant that voice recordings, video clips, and biometric likenesses will NEVER be used to train third-party artificial intelligence (AI) models, large language models (LLMs), deepfake generators, or biometric surveillance databases without explicit, informed consent." },
          { label: "Identity Verification (Didit):", text: "To confirm your identity, including before Emergency Recovery is opened, we use Didit, a third-party identity verification provider. With your consent, Didit processes images of your government-issued photo ID and a live selfie, including facial biometric data, on our behalf. These images are not part of your encrypted vault. Final Pass Down does not store them. We keep the result of the check, your name, date of birth, document type and country, match scores and any warnings, and a one-way fingerprint of your document number. Didit keeps verification data for up to one year, or less where the law requires. We ask Didit to erase it when your account is deleted. We do not sell this data, and we have turned off its use for improving Didit's models." },
          { label: "Secure Vault Content:", text: "Uploaded legal documents, deeds, tax schedules, passwords, device recovery PINs, and financial directives, protected under zero-knowledge encryption." },
          { label: "Beneficiary & Delegate Records:", text: "Full names, verified email addresses, mobile telephone numbers, delivery preferences, and authorization parameters for designated recipients." },
          { label: "Technical Telemetry & Device Logs:", text: "IP addresses, browser user-agent strings, session security tokens, hardware profiles, and cryptographic operation audit timestamps." },
          { label: "Billing & Transaction Details:", text: "Payment transactions are handled directly through Stripe (PCI-DSS Level 1 compliant gateway). Final Pass Down never ingests, stores, or processes unencrypted credit card numbers." },
        ] },
      ],
    },
    {
      id: "security",
      title: "4. Security Architecture & Zero-Knowledge Cryptographic Safeguards",
      blocks: [
        { t: "p", text: "Final Pass Down operates under a strict Zero-Knowledge security architecture designed to isolate user data from administrative intrusion:" },
        { t: "bullets", items: [
          { label: "Client-Side AES-256-GCM Encryption:", text: "All multimedia files (video messages, voice recordings, memorial photos) and digital diaries are encrypted in the user's browser using AES-256-GCM prior to network transit." },
          { label: "Master Recovery Passkey & Zero Backdoors:", text: "Decryption keys are generated locally and held solely by the account holder. Final Pass Down maintains no administrative backdoors, master passwords, or escrow copies of private keys." },
          { label: "48-Hour Delay Protocol & Emergency Bulk Exports:", text: "To protect vaults from unauthorized takeovers or accidental recovery dispatches, critical administrative recovery requests and bulk data exports initiate an irrevocable 48-Hour Delay Protocol with automated multi-channel security alerts." },
        ] },
      ],
    },
    {
      id: "disclosure",
      title: "5. Disclosure Restrictions & Third-Party Service Providers",
      blocks: [
        { t: "p", text: "We enforce uncompromising limits regarding third-party disclosures and data commercialization:" },
        { t: "bullets", items: [
          { label: "Zero Sale & Zero Monetization:", text: "In compliance with CCPA/CPRA, GDPR, and US state privacy regulations, Final Pass Down never sells, rents, leases, or trades user data, personal diaries, audio recordings, or video assets to commercial third parties or data brokers." },
          { label: "Beneficiary Delivery Protocols:", text: "Vault assets, diary entries, voice recordings, and video messages are transmitted strictly to designated recipients whom the user has explicitly authorized, solely upon verified execution of preset inactivity or trigger events." },
          { label: "Vetted Infrastructure Partners:", text: "Platform infrastructure relies on SOC 2-compliant cloud providers—including Amazon Web Services (AWS S3 ciphertext buckets), Supabase, and Vercel—operating under strict Data Processing Agreements (DPAs) with zero access to plaintext records." },
        ] },
      ],
    },
    {
      id: "rights",
      title: "6. User Rights, Inactivity, Retention & Governance",
      blocks: [
        { t: "p", text: 'Users retain full statutory rights over their data, including the rights to access, inspect, export, rectify, and permanently erase their information ("right to be forgotten") by contacting privacy@finalpassdown.com.' },
        { t: "bullets", items: [
          { label: "Inactivity & Subscription Grace Period:", text: "Accounts subject to failed renewals or non-payment enter a 60-day Administrative Grace Period during which vault files remain safely encrypted. After 60 days of non-renewal, data is permanently shredded using cryptographic erasure standards." },
          { label: "Children's Privacy (18+):", text: "The Platform is strictly engineered for individuals aged eighteen (18) and older. Final Pass Down does not knowingly collect or maintain personal data from minors." },
          { label: "Governing Law & Jurisdiction:", text: "This Policy is governed by the laws of the State of Delaware, United States, without regard to conflicts of law principles. Any legal proceedings shall be submitted to the exclusive jurisdiction of the state or federal courts located in Delaware." },
        ] },
      ],
    },
  ],
};
