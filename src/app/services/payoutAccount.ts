/* The affiliate's / partner's own Stripe Connect payout account — the browser
   half of supabase/functions/server/routes/payoutAccount.ts (client fix list
   2026-12-16, item 16). Bank details are typed on Stripe's pages only. */
import { supabase } from "./supabase";
import { SERVER_BASE } from "./serverBase";

const BASE = SERVER_BASE ? `${SERVER_BASE}/account/payouts` : null;

export class PayoutAccountError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code; }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!BASE) throw new PayoutAccountError(0, "No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new PayoutAccountError(401, "Not signed in");
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
  });
  const body = await res.json().catch(() => null) as { error?: string; code?: string } | null;
  if (!res.ok) throw new PayoutAccountError(res.status, body?.error ?? `Request failed (${res.status})`, body?.code);
  return body as T;
}

export interface PayoutAccountStatus {
  connected: boolean;
  detailsSubmitted: boolean;
  payoutsEnabled: boolean;
  requirementsDue: number;
  bankName: string | null;
  bankLast4: string | null;
  updatedAt: string;
}

export const payoutAccountApi = {
  status: () => request<{ kind: "affiliate" | "partner"; stripeReady: boolean; account: PayoutAccountStatus | null }>(""),
  connect: (returnPath: "/partner" | "/dashboard?page=affiliate") =>
    request<{ url: string }>("/connect", { method: "POST", body: JSON.stringify({ returnPath }) }),
  refresh: () => request<{ account: PayoutAccountStatus | null }>("/refresh", { method: "POST" }),
  dashboard: () => request<{ url: string }>("/dashboard", { method: "POST" }),
};
