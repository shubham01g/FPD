// Admin → Compliance & Consents: the consent records the Master Admin lists
// (routes/adminCompliance.ts). Each log is one append-only table that the
// server writes when a member agrees to something; this file says which table,
// which columns and which version is current, so the route and its test share
// one definition.

import { LEGAL_CONSENT_VERSION, onboardingDisclosure } from "./legalConsent.ts";
import { VITAL_CLONE_CONSENT_VERSION } from "./vitalClone.ts";
import { PLAID_CONSENT_VERSION } from "./plaidConsent.ts";
import { CONSENT_VERSION as BILLING_CONSENT_VERSION } from "./billing/consent.ts";

export type ComplianceLogId = "onboarding" | "vital_clone" | "plaid" | "billing" | "waivers";

export interface ComplianceLog {
  id: ComplianceLogId;
  table: string;
  /** Columns returned to the page (never a drawn signature image). */
  columns: string;
  /** Whose record it is. */
  userColumn: string;
  /** When they agreed; the list is newest first on this column. */
  timeColumn: string;
  ipColumn: string;
  /** Current wording version, so the page can mark older acceptances. */
  currentVersion: string | null;
  /** Extra filter: only rows that are an actual agreement. */
  onlyEq?: [string, string];
}

export const COMPLIANCE_LOGS: Record<ComplianceLogId, ComplianceLog> = {
  // The five-box onboarding clickwrap (routes/legalConsent.ts).
  onboarding: {
    id: "onboarding",
    table: "legal_consents",
    columns: "id, user_id, version, accepted_at, ip_address, user_agent, accepted_items, agreement_text",
    userColumn: "user_id",
    timeColumn: "accepted_at",
    ipColumn: "ip_address",
    currentVersion: LEGAL_CONSENT_VERSION,
  },
  // Agreeing to share name and email with Vital Clone (routes/vitalCloneHandoff.ts).
  vital_clone: {
    id: "vital_clone",
    table: "vital_clone_consents",
    columns: "id, user_id, version, accepted_at, ip_address, user_agent, agreement_text",
    userColumn: "user_id",
    timeColumn: "accepted_at",
    ipColumn: "ip_address",
    currentVersion: VITAL_CLONE_CONSENT_VERSION,
  },
  // Agreeing to connect a bank through Plaid (routes/plaid.ts).
  plaid: {
    id: "plaid",
    table: "plaid_consents",
    columns: "id, user_id, version, accepted_at, ip_address, user_agent, agreement_text",
    userColumn: "user_id",
    timeColumn: "accepted_at",
    ipColumn: "ip_address",
    currentVersion: PLAID_CONSENT_VERSION,
  },
  // Auto-renewal / card-on-file terms ticked before a Stripe Checkout (routes/billing.ts).
  billing: {
    id: "billing",
    table: "billing_consents",
    columns:
      "id, user_id, purpose, plan_id, product_slug, interval, amount_cents, currency, consent_version, consent_text, " +
      "checkout_session_id, livemode, ip, user_agent, created_at, completed_at",
    userColumn: "user_id",
    timeColumn: "created_at",
    ipColumn: "ip",
    currentVersion: BILLING_CONSENT_VERSION,
  },
  // White Glove authorization waivers the client signed (routes/public.ts).
  waivers: {
    id: "waivers",
    table: "wg_waivers",
    columns: "id, client_user_id, specialist_name, authorized_scope, signed_name, signed_at, signer_ip, sent_at, expires_at",
    userColumn: "client_user_id",
    timeColumn: "signed_at",
    ipColumn: "signer_ip",
    currentVersion: null,
    onlyEq: ["status", "signed"],
  },
};

export const COMPLIANCE_LOG_IDS = Object.keys(COMPLIANCE_LOGS) as ComplianceLogId[];

export function complianceLog(id: string): ComplianceLog | null {
  return Object.hasOwn(COMPLIANCE_LOGS, id) ? COMPLIANCE_LOGS[id as ComplianceLogId] : null;
}

/** The onboarding checkbox ids with their titles, for showing what was ticked. */
export function onboardingCheckboxTitles(): Record<string, string> {
  return Object.fromEntries(onboardingDisclosure().checkboxes.map((b) => [b.id, b.title]));
}

export function pageParams(pageRaw: string | undefined, sizeRaw: string | undefined) {
  const page = Math.max(1, Math.floor(Number(pageRaw) || 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(Number(sizeRaw) || 50)));
  const from = (page - 1) * pageSize;
  return { page, pageSize, from, to: from + pageSize - 1 };
}

/**
 * The search text goes inside PostgREST or=() filters, where , ( ) and " are
 * syntax and % _ \ * are LIKE wildcards. Keep only what a name, an email or
 * an IP address uses (":" for IPv6), so the text can't add filters of its own.
 */
export function searchTerm(raw: string | undefined): string {
  return (raw ?? "").replace(/[^\p{L}\p{N}@.+\-': ]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}
