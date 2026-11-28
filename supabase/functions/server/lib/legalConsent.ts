// The onboarding clickwrap every member accepts before their vault opens.
//
// Final Pass Down's legal spec ("Onboarding Scroll Disclosures & Mandatory
// Checkboxes", effective October 28, 2026): five disclosure pillars in a
// scroll box, then five separate checkboxes, each ticked on its own. The text
// below is the client's wording, word for word. Don't edit it to read better;
// legal wording changes come from Final Pass Down.
//
// The text lives here, on the server, which both sends it to the page and
// stores it word for word when accepted (routes/legalConsent.ts), so what a
// member saw is always what was recorded. Any change to the wording needs a
// new LEGAL_CONSENT_VERSION, which asks every member to accept again.

export const LEGAL_CONSENT_VERSION = "2026-11-26";

export interface LegalPillar {
  n: number;
  title: string;
  text: string;
}

export interface LegalCheckbox {
  id: string;
  title: string;
  text: string;
}

export interface LegalDisclosure {
  version: string;
  title: string;
  intro: string;
  pillars: LegalPillar[];
  checkboxes: LegalCheckbox[];
  button: string;
  /** Paths on this site; the page links them so they open in a new tab. */
  links: { label: string; path: string }[];
}

const PILLARS: LegalPillar[] = [
  {
    n: 1,
    title: "Terms of Service, Privacy & Binding Dispute Resolution",
    text:
      'By initializing an account with Final Pass Down, LLC ("Final Pass Down"), you enter into a legally binding ' +
      "contract governed by the laws of the State of Delaware, without regard to conflict of law principles. You " +
      "expressly agree that any dispute, claim, or controversy arising out of or relating to this platform, your " +
      "digital vault, or posthumous delivery protocols shall be settled exclusively through confidential, binding " +
      "arbitration administered by the American Arbitration Association (AAA) under its Commercial Arbitration " +
      "Rules. You knowingly waive your right to a jury trial and waive any right to participate in a class-action " +
      "lawsuit, class arbitration, or consolidated proceeding. Final Pass Down maintains a strict zero-monetization " +
      "policy regarding personal data: we never sell, broker, license, or monetize your account details, usage " +
      "logs, metadata, or stored files to third parties, advertising networks, or data aggregators.",
  },
  {
    n: 2,
    title: "End-to-End Zero-Knowledge Cryptography & Master Passkey Custody",
    text:
      "Final Pass Down is engineered under a zero-knowledge cryptographic paradigm utilizing client-side " +
      "AES-256-GCM encryption. All text notes, diaries, uploaded audio messages, video farewells, and stored " +
      "credentials are encrypted in your local browser runtime environment before transmission over secure " +
      "networks to cold storage. Final Pass Down, LLC, its developers, engineers, and infrastructure providers do " +
      "not possess, store, or have access to your private Master Passkey, derived salt values, or plaintext " +
      "contents. You acknowledge that you bear exclusive, unalterable responsibility for the custody of your " +
      "Master Passkey. IF YOU LOSE, MISPLACE, OR FORGET YOUR MASTER PASSKEY, FINAL PASS DOWN CANNOT RECOVER, " +
      "DECRYPT, RESET, OR RESTORE YOUR VAULT. LOST PASSKEYS RESULT IN PERMANENT, MATHEMATICALLY IRREVERSIBLE DATA " +
      "ERASURE.",
  },
  {
    n: 3,
    title: "Non-Legal, Non-Fiduciary & Estate Law Notice",
    text:
      "Final Pass Down, LLC provides automated software transmission services and secure digital storage " +
      "infrastructure. Final Pass Down is NOT a law firm, does not provide legal advice, does not act as a legal " +
      "trustee, and does not maintain a fiduciary duty toward your estate, your heirs, or your designated " +
      "recipients. The materials, notes, and records stored within this vault do not constitute a formal last " +
      "will and testament, codicil, living trust, or legally recognized statutory estate instrument under the " +
      "Uniform Probate Code or the Revised Uniform Fiduciary Access to Digital Assets Act (RUFADAA). You are " +
      "solely advised to consult a qualified estate planning attorney licensed in your jurisdiction to draft " +
      "formal testamentary instruments. You release Final Pass Down from any claims arising from estate probate " +
      "disputes, omitted heir contests, or asset distribution challenges.",
  },
  {
    n: 4,
    title:
      "Digital Diaries, Voice Notes, Video Messages & Media Consent (Two-Party Wiretapping Compliance & " +
      "Intrafamily Releases)",
    text:
      "You expressly represent and warrant that you own or possess all lawful licenses, rights, and permissions " +
      "to store, transmit, and release every video recording, audio message, diary entry, photographic asset, and " +
      "document uploaded to your vault. In compliance with state and federal electronic surveillance and " +
      "wiretapping laws (including all two-party and all-party consent jurisdictions such as California, Florida, " +
      "Massachusetts, and Pennsylvania), you warrant that any third party whose voice, likeness, image, or private " +
      "correspondence appears in your vault gave informed, explicit consent to be recorded. You agree to " +
      "indemnify, defend, and hold harmless Final Pass Down, LLC against any tort, invasion of privacy, " +
      "defamation, unauthorized disclosure, or intentional infliction of emotional distress claims brought by " +
      "your estate, heirs, surviving relatives, or referenced third parties following the release of your vault.",
  },
  {
    n: 5,
    title: "Automated Legacy Delivery Protocols, Heartbeat Check-Ins & 7-Day Zero-Usage Refund Policy",
    text:
      "You explicitly instruct and authorize Final Pass Down, LLC to execute automated delivery of your decrypted " +
      "or access-linked vault assets to your designated recipients upon the fulfillment of your configured " +
      "verification conditions. These conditions may include non-responsive verification \"heartbeat\" intervals, " +
      "automated ping sequences, or verified manual submission of a certified Certificate of Death by your " +
      "designated verifiers. You understand that automated digital transmissions operate deterministically. Once " +
      "a delivery trigger has elapsed without user cancellation, and the required verification tokens are " +
      "confirmed, the system will execute delivery without human editorial oversight. You discharge Final Pass " +
      "Down, LLC from any liability resulting from premature, delayed, or disputed delivery executions caused by " +
      "invalid third-party email routing, expired verifier endpoints, spam filtering, or incorrect beneficiary " +
      "contact data entered by you. Additionally, subscriptions qualify for a 7-day zero-usage refund window " +
      "starting from initial account setup, provided no encrypted assets have been ingested or dispatched.",
  },
];

const CHECKBOXES: LegalCheckbox[] = [
  {
    id: "terms_privacy_arbitration",
    title: "Master Terms of Service, Privacy Policy & Binding Arbitration Acceptance",
    text:
      "I accept the Master Terms of Service, Privacy Policy, and Binding Arbitration Agreement. I acknowledge and " +
      "agree to Delaware governing law, class-action waiver, and mandatory binding AAA commercial arbitration. I " +
      "understand Final Pass Down does not sell user data.",
  },
  {
    id: "zero_knowledge_passkey",
    title: "Zero-Knowledge Architecture & Master Passkey Responsibility Acknowledgment",
    text:
      "I acknowledge the Zero-Knowledge Architecture and sole responsibility for my Master Passkey. All vault " +
      "files, recordings, and media are encrypted locally with AES-256-GCM. Final Pass Down cannot recover, view, " +
      "or reset lost master passkeys. Lost keys result in permanent, irreversible data loss.",
  },
  {
    id: "non_legal_non_fiduciary",
    title: "Non-Legal & Non-Fiduciary Estate Disclaimer Acknowledgment",
    text:
      "I understand Final Pass Down is NOT a law firm, fiduciary, statutory trust, or statutory will. This " +
      "platform provides technical delivery services only. Contents deposited do not replace formal legal " +
      "instruments, probate filings, or professional estate planning under state law.",
  },
  {
    id: "media_consent_warranty",
    title: "Digital Diary, Voice Recordings, Video Messages & Media Consent Warranty",
    text:
      "I warrant ownership and statutory wiretap compliance for all diaries, audio notes, and media. I certify I " +
      "hold all legal rights to uploaded files and that all recorded parties consented in two-party wiretap " +
      "jurisdictions. I hold Final Pass Down harmless for any posthumously released content.",
  },
  {
    id: "legacy_transmission",
    title: "Beneficiary & Loved Ones Legacy Transmission Authorization",
    text:
      "I authorize automated legacy transmissions based on my designated heartbeat triggers. I grant Final Pass " +
      "Down explicit legal authorization to transmit designated media and credentials to my named beneficiaries " +
      "upon verification of my death or missed heartbeat timeline.",
  },
];

export const LEGAL_CHECKBOX_IDS: readonly string[] = CHECKBOXES.map((c) => c.id);

export function onboardingDisclosure(): LegalDisclosure {
  return {
    version: LEGAL_CONSENT_VERSION,
    title: "Complete Your Secure Setup",
    intro:
      "Before your vault opens, please read the five disclosures below. The agreement boxes unlock once you " +
      "reach the end.",
    pillars: PILLARS,
    checkboxes: CHECKBOXES,
    button: "Initialize Secure Vault & Continue",
    links: [
      { label: "Terms of Service", path: "/terms" },
      { label: "Privacy Policy", path: "/privacy" },
      { label: "Refund & Cancellation Policy", path: "/refund-policy" },
      { label: "Security & Trust", path: "/security" },
    ],
  };
}

/** True when `accepted` names every checkbox (any order, duplicates ignored) and nothing else. */
export function acceptsEveryBox(accepted: unknown): accepted is string[] {
  if (!Array.isArray(accepted) || !accepted.every((x) => typeof x === "string")) return false;
  const given = new Set(accepted as string[]);
  return given.size === LEGAL_CHECKBOX_IDS.length && LEGAL_CHECKBOX_IDS.every((id) => given.has(id));
}

/** The exact text stored with an acceptance. */
export function legalAgreementText(d: LegalDisclosure): string {
  return [
    `${d.title} (version ${d.version})`,
    ...d.pillars.map((p) => `Pillar ${p.n}: ${p.title}\n${p.text}`),
    ...d.checkboxes.map((c) => `[x] ${c.title}\n${c.text}`),
    ...d.links.map((l) => `${l.label}: ${l.path}`),
  ].join("\n\n");
}
