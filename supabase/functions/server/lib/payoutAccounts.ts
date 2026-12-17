// Stripe Connect payout accounts for affiliates and partners (client fix list
// 2026-12-16, item 16: "these users and partners can add their ACH info to
// get paid for referrals").
//
// Each affiliate or partner gets a Stripe Connect Express account. They type
// their bank details on Stripe's own onboarding pages, never into Final Pass
// Down; we keep only the account id, whether payouts are on, what Stripe
// still needs, and the bank's name and last 4 digits (payout_accounts,
// migration 20261216120001). An admin's "Send via Stripe" on a payout makes a
// Stripe transfer from the platform balance to that account, and Stripe pays
// it out to the bank by ACH on the account's payout schedule.
//
// Needs Connect switched on in the Stripe dashboard (Settings → Connect).
// Until then account creation fails with Stripe's own message, which is
// passed on as connectNotEnabled so the page can say so plainly.
import { adminClient } from "./supabaseAdmin.ts";
import { isLivemode, stripe, StripeError } from "./stripe.ts";

export type PayoutKind = "affiliate" | "partner";

export interface PayoutAccountRow {
  user_id: string;
  stripe_account_id: string;
  kind: PayoutKind;
  details_submitted: boolean;
  payouts_enabled: boolean;
  requirements_due: string[];
  bank_last4: string | null;
  bank_name: string | null;
  livemode: boolean;
  created_at: string;
  updated_at: string;
}

/** What the person is paid as: an active partner record wins over an affiliate one. */
export async function payoutKindFor(userId: string): Promise<PayoutKind | null> {
  const db = adminClient();
  const [{ data: partner }, { data: affiliate }] = await Promise.all([
    db.from("partners").select("id").eq("user_id", userId).in("status", ["active", "inactive"]).limit(1),
    db.from("affiliates").select("id").eq("user_id", userId).limit(1),
  ]);
  if (partner?.length) return "partner";
  if (affiliate?.length) return "affiliate";
  return null;
}

export async function getPayoutAccount(userId: string): Promise<PayoutAccountRow | null> {
  const { data, error } = await adminClient().from("payout_accounts").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`payout account lookup failed: ${error.message}`);
  // An account made in test mode is no use once live keys are in (and back).
  if (data && Boolean(data.livemode) !== isLivemode()) return null;
  return (data as PayoutAccountRow | null) ?? null;
}

/** Stripe's message when Connect isn't switched on for the platform yet. */
export function connectNotEnabled(err: unknown): boolean {
  return err instanceof StripeError && /signed up for connect|connect.*(not|isn't) enabled|platform.*profile/i.test(err.message);
}

/** The person's Express account, created on first use. */
export async function ensureConnectAccount(userId: string, kind: PayoutKind): Promise<PayoutAccountRow> {
  const existing = await getPayoutAccount(userId);
  if (existing) return existing;
  const db = adminClient();
  const { data: user } = await db.from("users").select("email").eq("id", userId).maybeSingle();
  const account = await stripe<{ id: string }>("POST", "/accounts", {
    type: "express",
    country: "US",
    email: user?.email ?? undefined,
    // A partner is a business; an affiliate is usually a person. Stripe's own
    // onboarding still lets them pick the other.
    business_type: kind === "partner" ? "company" : "individual",
    capabilities: { transfers: { requested: true } },
    metadata: { userId, kind, app: "finalpassdown" },
  }, { idempotencyKey: `connect-account-${userId}-${isLivemode() ? "live" : "test"}` });
  const row = {
    user_id: userId, stripe_account_id: account.id, kind, livemode: isLivemode(),
    details_submitted: false, payouts_enabled: false, requirements_due: [], updated_at: new Date().toISOString(),
  };
  const { data, error } = await db.from("payout_accounts").upsert(row, { onConflict: "user_id" }).select("*").maybeSingle();
  if (error) throw new Error(`payout account save failed: ${error.message}`);
  return data as PayoutAccountRow;
}

/** Stripe's hosted onboarding page (bank details, identity) for the account. */
export async function onboardingLink(accountId: string, returnUrl: string, refreshUrl: string): Promise<string> {
  const link = await stripe<{ url: string }>("POST", "/account_links", {
    account: accountId, type: "account_onboarding", return_url: returnUrl, refresh_url: refreshUrl,
  });
  return link.url;
}

/** A one-time link to the person's Stripe Express dashboard (change bank, see payouts). */
export async function expressDashboardLink(accountId: string): Promise<string> {
  const link = await stripe<{ url: string }>("POST", `/accounts/${encodeURIComponent(accountId)}/login_links`, {});
  return link.url;
}

export type StripeAccount = {
  id: string; details_submitted?: boolean; payouts_enabled?: boolean;
  requirements?: { currently_due?: string[]; past_due?: string[] };
  external_accounts?: { data?: { object?: string; last4?: string; bank_name?: string | null; brand?: string | null; default_for_currency?: boolean }[] };
};

/** Brings the stored status up to date from Stripe. */
export async function refreshPayoutAccount(userId: string): Promise<PayoutAccountRow | null> {
  const row = await getPayoutAccount(userId);
  if (!row) return null;
  const acct = await stripe<StripeAccount>("GET", `/accounts/${encodeURIComponent(row.stripe_account_id)}`);
  return await saveAccountStatus(acct);
}

/** Stores an account object's status (also used by the account.updated webhook). */
export async function saveAccountStatus(acct: StripeAccount): Promise<PayoutAccountRow | null> {
  const banks = acct.external_accounts?.data ?? [];
  const bank = banks.find((b) => b.default_for_currency) ?? banks[0];
  const due = [...new Set([...(acct.requirements?.past_due ?? []), ...(acct.requirements?.currently_due ?? [])])];
  const { data, error } = await adminClient().from("payout_accounts").update({
    details_submitted: Boolean(acct.details_submitted),
    payouts_enabled: Boolean(acct.payouts_enabled),
    requirements_due: due.slice(0, 40),
    bank_last4: bank?.last4 ?? null,
    bank_name: bank ? (bank.object === "card" ? `${bank.brand ?? "Debit"} card` : bank.bank_name ?? "Bank account") : null,
    updated_at: new Date().toISOString(),
  }).eq("stripe_account_id", acct.id).select("*").maybeSingle();
  if (error) throw new Error(`payout account update failed: ${error.message}`);
  return (data as PayoutAccountRow | null) ?? null;
}

/** The fields a page shows. Never includes anything Stripe considers sensitive. */
export function publicStatus(row: PayoutAccountRow | null) {
  if (!row) return null;
  return {
    connected: true,
    detailsSubmitted: row.details_submitted,
    payoutsEnabled: row.payouts_enabled,
    requirementsDue: row.requirements_due.length,
    bankName: row.bank_name,
    bankLast4: row.bank_last4,
    updatedAt: row.updated_at,
  };
}
