/**
 * Optional "Connect your bank" (Plaid) — supabase/functions/server/routes/plaid.ts.
 *
 * The browser never sees a Plaid access token. It asks the server for a short
 * Link token, opens Plaid Link, and hands the one-time public token back; the
 * server keeps the connection and writes the accounts into financial_records.
 */
import { supabase } from "./supabase";
import { SERVER_BASE } from "./serverBase";

export interface PlaidConsent {
  version: string;
  title: string;
  paragraphs: string[];
  checkbox: string;
  plaidPrivacyUrl: string;
}

export type PlaidItemStatus = "active" | "login_required" | "expiring" | "revoked";

export interface PlaidItem {
  id: string;
  institutionName: string | null;
  status: PlaidItemStatus;
  newAccountsAvailable: boolean;
  lastRefreshedAt: string | null;
  nextRefreshAt: string | null;
  connectedAt: string;
  linkedAccounts: number;
}

export type PlaidStatus =
  | { enabled: false }
  | { enabled: true; env: "sandbox" | "production"; consented: boolean; consent: PlaidConsent; items: PlaidItem[] };

export class PlaidApiError extends Error {
  constructor(message: string, public code?: string, public status?: number) { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!SERVER_BASE) throw new PlaidApiError("No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new PlaidApiError("Your session has expired. Sign in again.", "signed_out");
  const res = await fetch(`${SERVER_BASE}/account/plaid${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
  });
  const json = await res.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (!res.ok || !json) {
    const msg = json?.code === "2fa_required"
      ? "Please complete two-step verification first (sign out and back in)."
      : json?.error ?? `Bank connections aren't available right now (status ${res.status}).`;
    throw new PlaidApiError(msg, json?.code, res.status);
  }
  return json;
}

export const plaidApi = {
  status: () => call<PlaidStatus>("/status"),
  consent: (version: string) => call<{ consented: true }>("/consent", { method: "POST", body: JSON.stringify({ version }) }),
  linkToken: (itemId?: string) =>
    call<{ linkToken: string; expiration: string }>("/link-token", { method: "POST", body: JSON.stringify(itemId ? { itemId } : {}) }),
  exchange: (publicToken: string, institution: { institution_id?: string | null; name?: string | null } | null, opts: { allowDuplicate?: boolean; business?: boolean } = {}) =>
    call<{ item: PlaidItem; added: number; updated: number }>("/exchange", {
      method: "POST",
      body: JSON.stringify({ public_token: publicToken, institution, ...opts }),
    }),
  refresh: (itemId: string) => call<{ updated: number; refreshedAt: string }>(`/items/${encodeURIComponent(itemId)}/refresh`, { method: "POST" }),
  repaired: (itemId: string) => call<{ added: number; updated: number }>(`/items/${encodeURIComponent(itemId)}/repaired`, { method: "POST" }),
  disconnect: (itemId: string, deleteRecords: boolean) =>
    call<{ removed: true }>(`/items/${encodeURIComponent(itemId)}${deleteRecords ? "?deleteRecords=1" : ""}`, { method: "DELETE" }),
};

/* OAuth banks on some browsers leave the page and come back to /plaid-oauth.
   Link must then be re-opened with the same link token, so it is kept here
   for the round trip (it expires on its own after 4 hours, and grants
   nothing without the member's session). */
const OAUTH_KEY = "fpd.plaid.oauth";

export interface PendingOAuth { linkToken: string; itemId: string | null; business?: boolean; returnTo: string; savedAt: number }

export function savePendingOAuth(p: Omit<PendingOAuth, "savedAt">) {
  try { localStorage.setItem(OAUTH_KEY, JSON.stringify({ ...p, savedAt: Date.now() })); } catch { /* storage blocked */ }
}

export function takePendingOAuth(): PendingOAuth | null {
  try {
    const raw = localStorage.getItem(OAUTH_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingOAuth;
    if (Date.now() - p.savedAt > 4 * 60 * 60 * 1000) { localStorage.removeItem(OAUTH_KEY); return null; }
    return p;
  } catch { return null; }
}

export function clearPendingOAuth() {
  try { localStorage.removeItem(OAUTH_KEY); } catch { /* storage blocked */ }
}
