/* The signed-in partner's own API — the browser half of
   supabase/functions/server/routes/partnerAccount.ts. */
import { supabase } from "./supabase";
import { SERVER_BASE } from "./serverBase";

const BASE = SERVER_BASE ? `${SERVER_BASE}/account/partner` : null;

export class PartnerApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!BASE) throw new PartnerApiError(0, "No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new PartnerApiError(401, "Not signed in");
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new PartnerApiError(res.status, body && typeof body === "object" && "error" in body ? String(body.error) : `Request failed (${res.status})`);
  }
  return body as T;
}

export interface PartnerProfile {
  id: string;
  organization_name: string; organization_type: string; legal_name: string | null;
  general_email: string | null; main_phone: string | null; website: string | null;
  street_address: string | null; city: string | null; state: string | null; zip: string | null;
  contact_name: string | null; contact_title: string | null; contact_email: string; contact_phone: string | null;
  partner_code: string; tier: number; commission_rate: number;
  total_accounts: number; monthly_recurring: number; total_earned: number;
  status: string; joined_at: string;
  setup_fee_waived: boolean; setup_fee_waived_at: string | null; setup_fee_paid: boolean;
}

export interface PartnerData {
  partner: PartnerProfile | null;
  referrals: { name: string; plan: string; status: string; referredAt: string; commission: number }[];
  payouts: { amount: number; status: string; billing_period: string | null; processed_at: string | null; created_at: string }[];
  monthly: { month: string; amount: number }[];
  stats: {
    totalAccounts: number; activePaid: number; totalEarned: number; monthlyEarned: number;
    unpaid: number; pendingPayout: number; paidOut: number;
  };
  mailbox?: string;
}

export interface PartnerInvite { organization_name: string; organization_type: string; waived: boolean }

export type OrgForm = { name: string; type: string; email: string; phone: string; contact: string; website: string; why: string };

export const partnerApi = {
  load: () => request<PartnerData>(""),
  invite: (code: string) => request<{ invite: PartnerInvite }>(`/invite/${encodeURIComponent(code)}`),
  claim: (inviteCode: string, org: OrgForm) =>
    request<{ partner: { id: string; partner_code: string; status: string }; welcomeSent: boolean }>("/claim", { method: "POST", body: JSON.stringify({ inviteCode, org }) }),
  update: (patch: Partial<Record<keyof PartnerProfile, string>>) =>
    request<{ partner: PartnerProfile }>("", { method: "PATCH", body: JSON.stringify(patch) }),
};
