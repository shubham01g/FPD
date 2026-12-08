// The clickwrap a member accepts before connecting a bank through Plaid.
// Server-owned so the stored text is exactly what was shown; a wording
// change needs a new version, and members are asked again.
//
// The wording follows the owner decisions of 2026-12-08 (snapshot model, the
// connection is cut on death, executors see the saved snapshot). It names
// Plaid's End User Privacy Policy, as Plaid asks apps to do.

export const PLAID_CONSENT_VERSION = "2026-12-08";

export interface PlaidConsent {
  version: string;
  title: string;
  paragraphs: string[];
  checkbox: string;
  plaidPrivacyUrl: string;
}

export function plaidConsent(): PlaidConsent {
  return {
    version: PLAID_CONSENT_VERSION,
    title: "Connect your bank with Plaid (optional)",
    paragraphs: [
      "Connecting is optional. You can keep adding your accounts by hand instead, and nothing else in " +
        "Final Pass Down changes either way.",
      "Final Pass Down uses Plaid Inc. to connect to your bank. You sign in to your bank inside Plaid's own " +
        "window; Final Pass Down never sees or stores your bank username or password.",
      "When you connect, Final Pass Down saves, for each account you choose: the bank name, account name and " +
        "type, the last four digits of the account number, the balance, and the account owner names on file " +
        "at the bank. It does not save your transactions, full account numbers, addresses or phone numbers.",
      "Balances are saved as of the moment you connect. They are only updated when you press Refresh balances.",
      "These saved records are part of your Financial Records. Like the rest of your records, they are shown " +
        "to your legacy contacts after your passing, under the access rules you set in Contacts.",
      "You can disconnect a bank at any time. When you do, or when your account is marked deceased or deleted, " +
        "Final Pass Down ends the connection with Plaid. The records already saved stay in your Financial " +
        "Records unless you choose to delete them.",
    ],
    checkbox:
      "I want to connect my own accounts through Plaid. I agree that Final Pass Down may save the account " +
      "details described above and show them to my legacy contacts, and I have read Plaid's End User Privacy Policy.",
    plaidPrivacyUrl: "https://plaid.com/legal/#end-user-privacy-policy",
  };
}

/** The exact text stored with an acceptance. */
export function plaidConsentText(c: PlaidConsent): string {
  return [
    c.title,
    ...c.paragraphs,
    `Plaid End User Privacy Policy: ${c.plaidPrivacyUrl}`,
    `[x] ${c.checkbox}`,
  ].join("\n\n");
}
