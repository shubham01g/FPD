/**
 * The onboarding clickwrap — supabase/functions/server/routes/legalConsent.ts.
 *
 * The server owns the wording (lib/legalConsent.ts) and records each
 * acceptance with the exact text shown, so the page only renders what the
 * server sends and echoes back the version it showed.
 *
 *   getLegalConsentStatus()          the disclosure, and whether it's accepted
 *   acceptLegalConsent(version, ids) records acceptance of every box
 */
import { supabase } from "./supabase";
import { SERVER_BASE } from "./serverBase";

export interface LegalPillar { n: number; title: string; text: string }
export interface LegalCheckbox { id: string; title: string; text: string }

export interface LegalDisclosure {
  version: string;
  title: string;
  intro: string;
  pillars: LegalPillar[];
  checkboxes: LegalCheckbox[];
  button: string;
  links: { label: string; path: string }[];
}

export interface LegalConsentStatus {
  consented: boolean;
  acceptedAt: string | null;
  disclosure: LegalDisclosure;
}

export class LegalConsentError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!SERVER_BASE) throw new LegalConsentError("No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new LegalConsentError("Your session has expired. Sign in again.", "signed_out");
  let res: Response;
  try {
    res = await fetch(`${SERVER_BASE}/account/legal${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    });
  } catch {
    throw new LegalConsentError("We couldn't reach Final Pass Down. Check your connection and try again.", "network");
  }
  const json = await res.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (!res.ok || !json) {
    throw new LegalConsentError(json?.error ?? `The agreement couldn't be loaded right now (status ${res.status}).`, json?.code);
  }
  return json;
}

export function getLegalConsentStatus(): Promise<LegalConsentStatus> {
  return call<LegalConsentStatus>("/status");
}

export function acceptLegalConsent(version: string, accepted: string[]): Promise<{ consented: true; version: string }> {
  return call("/consent", { method: "POST", body: JSON.stringify({ version, accepted }) });
}
