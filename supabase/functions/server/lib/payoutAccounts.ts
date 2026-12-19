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
    // Stops a double click making two accounts. Stripe can replay an answer,
    // errors included, for 24 hours on the same key, so the key changes every
    // ten minutes: a try after Connect is switched on gets a fresh answer.
  }, { idempotencyKey: `connect-account-${userId}-${isLivemode() ? "live" : "test"}-${Math.floor(Date.now() / CONNECT_BLOCK_MS)}` });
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

// ── Is Stripe Connect switched on? (client list 12-19, items 23–24) ─────
// On 12-19 not one payout account had ever been created: every "Connect bank
// account" click failed at Stripe, most likely because Connect isn't switched
// on for the platform. Stripe only tells us when an account is created, so
// the last failure of a connect attempt is kept in admin_settings with
// Stripe's own words, for Admin → Payouts and System Health. When Stripe
// said Connect isn't switched on, the card says payouts are being set up for
// ten minutes instead of offering a button that can't work. "Check again" on
// Admin → Payouts, or the first account Stripe creates, clears it at once.

const CONNECT_ERROR_KEY = "stripe_connect_last_error";
const CONNECT_BLOCK_MS = 10 * 60 * 1000;

export interface ConnectFailure { message: string; at: string; notEnabled: boolean }

export async function recordConnectFailure(message: string, notEnabled: boolean): Promise<void> {
  const value = JSON.stringify({ message: message.slice(0, 500), at: new Date().toISOString(), notEnabled } satisfies ConnectFailure);
  const { error } = await adminClient().from("admin_settings").upsert({ key: CONNECT_ERROR_KEY, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) console.error("payout accounts: could not record the Connect failure:", error.message);
}

export async function clearConnectFailure(): Promise<void> {
  await adminClient().from("admin_settings").delete().eq("key", CONNECT_ERROR_KEY);
}

export async function lastConnectFailure(): Promise<ConnectFailure | null> {
  const { data } = await adminClient().from("admin_settings").select("value").eq("key", CONNECT_ERROR_KEY).maybeSingle();
  if (!data?.value) return null;
  try { return JSON.parse(String(data.value)) as ConnectFailure; } catch { return null; }
}

/** A recent "Connect isn't switched on" answer, while it still counts. */
export async function connectBlocked(): Promise<ConnectFailure | null> {
  const f = await lastConnectFailure();
  return f && f.notEnabled && Date.now() - Date.parse(f.at) < CONNECT_BLOCK_MS ? f : null;
}

export interface ConnectStatus {
  /** "on": Stripe created an account or lists connected accounts; "off": Stripe said Connect isn't switched on; "unknown": not tried yet. */
  state: "on" | "off" | "unknown" | "no_key";
  mode: "test" | "live" | null;
  detail: string;
  lastFailure: ConnectFailure | null;
  accounts: { total: number; payoutsOn: number };
}

/** For Admin → Payouts and System Health. */
export async function connectStatus(): Promise<ConnectStatus> {
  const { stripeMode } = await import("./stripe.ts");
  const mode = stripeMode();
  const { data: rows } = await adminClient().from("payout_accounts").select("payouts_enabled, livemode");
  const mine = (rows ?? []).filter((r) => Boolean(r.livemode) === isLivemode());
  const accounts = { total: mine.length, payoutsOn: mine.filter((r) => r.payouts_enabled).length };
  const lastFailure = await lastConnectFailure();
  if (!mode) return { state: "no_key", mode, detail: "STRIPE_SECRET_KEY is not set", lastFailure, accounts };
  if (accounts.total > 0 && !lastFailure) return { state: "on", mode, detail: `${accounts.total} payout account${accounts.total === 1 ? "" : "s"} created`, lastFailure, accounts };
  try {
    const list = await stripe<{ data: unknown[] }>("GET", "/accounts", { limit: 1 });
    if (list.data.length > 0 && !lastFailure) return { state: "on", mode, detail: "Stripe lists connected accounts", lastFailure, accounts };
  } catch (err) {
    if (connectNotEnabled(err)) return { state: "off", mode, detail: (err as Error).message, lastFailure, accounts };
  }
  if (lastFailure?.notEnabled) return { state: "off", mode, detail: lastFailure.message, lastFailure, accounts };
  if (lastFailure) return { state: "unknown", mode, detail: `Last connect attempt failed: ${lastFailure.message}`, lastFailure, accounts };
  return { state: "unknown", mode, detail: "No affiliate or partner has tried to connect a bank yet", lastFailure, accounts };
}
