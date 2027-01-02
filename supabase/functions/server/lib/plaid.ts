// Plaid client for the optional "Connect your bank" feature (routes/plaid.ts,
// routes/plaidWebhook.ts). Plain fetch against the REST API rather than the
// SDK, like lib/stripe.ts: only a handful of endpoints are used, and the
// official SDK is not documented to run on Deno.
//
// Secrets (function secrets only; never stored, logged or returned):
//   PLAID_ENV                      sandbox | production (default sandbox)
//   PLAID_CLIENT_ID, PLAID_SECRET  from the Plaid dashboard, Build → Keys
//   PLAID_TOKEN_ENCRYPTION_SECRET  AES key material for stored access tokens
//   PLAID_REDIRECT_URI             optional, e.g. https://finalpassdown.com/plaid-oauth
//                                  (must be on the dashboard's allowed list)
//   PLAID_WEBHOOK_URL              optional override of the derived webhook URL
//   PLAID_TEST_EMAILS              optional, comma-separated: accounts that see the
//                                  feature while the plaidConnect flag is still off
//
// Owner decision 2026-12-08: snapshot model. Link uses Identity only (a
// one-time fee per bank); balances are re-read only when the member presses
// Refresh (/accounts/balance/get, billed per call). No monthly products.

import { encryptSecret, decryptSecret } from "./keyCrypto.ts";

export type PlaidEnv = "sandbox" | "production";

export const PLAID_TOKEN_SECRET_ENV = "PLAID_TOKEN_ENCRYPTION_SECRET";

export function plaidEnv(): PlaidEnv {
  return Deno.env.get("PLAID_ENV")?.trim() === "production" ? "production" : "sandbox";
}

function credentials(): { clientId: string; secret: string } | null {
  const clientId = Deno.env.get("PLAID_CLIENT_ID")?.trim();
  const secret = Deno.env.get("PLAID_SECRET")?.trim();
  return clientId && secret ? { clientId, secret } : null;
}

/** True when keys and the token encryption secret are all set. */
export function isPlaidConfigured(): boolean {
  return credentials() !== null && Boolean(Deno.env.get(PLAID_TOKEN_SECRET_ENV)?.trim());
}

export function plaidRedirectUri(): string | null {
  return Deno.env.get("PLAID_REDIRECT_URI")?.trim() || null;
}

/** True for an account on PLAID_TEST_EMAILS, so a real bank can be tried on
 *  production before the flag opens the feature to every member. */
export function isPlaidTester(email: string | null | undefined, list = Deno.env.get("PLAID_TEST_EMAILS")): boolean {
  const wanted = email?.trim().toLowerCase();
  if (!wanted) return false;
  return (list ?? "").split(",").some((e) => e.trim().toLowerCase() === wanted);
}

/** The webhook URL for the function this request came in on (server or
 *  server-billing), so each deployment receives its own Items' webhooks. */
export function plaidWebhookUrl(functionName: string): string | null {
  const override = Deno.env.get("PLAID_WEBHOOK_URL")?.trim();
  if (override) return override;
  const base = Deno.env.get("SUPABASE_URL")?.trim().replace(/\/+$/, "");
  if (!base) return null;
  return `${base}/functions/v1/${functionName}/make-server-b5ad85e0/public/plaid/webhook`;
}

/** A Plaid API error. Plaid reports errors in the body (error_type,
 *  error_code), not just the HTTP status. */
export class PlaidError extends Error {
  status: number;
  type: string | null;
  code: string | null;
  requestId: string | null;
  displayMessage: string | null;
  constructor(status: number, body: Record<string, any> | null) {
    super(body?.error_message ?? `Plaid request failed with status ${status}`);
    this.name = "PlaidError";
    this.status = status;
    this.type = body?.error_type ?? null;
    this.code = body?.error_code ?? null;
    this.requestId = body?.request_id ?? null;
    this.displayMessage = body?.display_message ?? null;
  }
}

/** One Plaid API call (POST, JSON). Retries once on rate limit, 5xx or a
 *  network failure; callers only use it for calls that are safe to repeat. */
export async function plaid<T = Record<string, any>>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const creds = credentials();
  if (!creds) throw new Error("Plaid is not configured (PLAID_CLIENT_ID / PLAID_SECRET are not set)");
  const url = `https://${plaidEnv()}.plaid.com${path}`;
  const init: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "PLAID-CLIENT-ID": creds.clientId,
      "PLAID-SECRET": creds.secret,
    },
    body: JSON.stringify(body),
  };
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (err) {
      if (attempt === 0) { await new Promise((r) => setTimeout(r, 500)); continue; }
      throw err;
    }
    const json = await res.json().catch(() => null);
    if (res.ok) return json as T;
    const retry = res.status >= 500 || json?.error_type === "RATE_LIMIT_EXCEEDED";
    if (retry && attempt === 0) { await new Promise((r) => setTimeout(r, 800)); continue; }
    throw new PlaidError(res.status, json);
  }
}

// ── Typed calls ─────────────────────────────────────────────────────────

export interface PlaidAccount {
  account_id: string;
  name: string;
  official_name?: string | null;
  mask?: string | null;
  type: string;
  subtype?: string | null;
  balances: {
    available?: number | null;
    current?: number | null;
    limit?: number | null;
    iso_currency_code?: string | null;
    unofficial_currency_code?: string | null;
    /** Only sent by institutions that return stored balances (e.g. Apple Card). */
    last_updated_datetime?: string | null;
  };
  owners?: { names?: string[] }[];
}

export interface PlaidItemInfo {
  item_id: string;
  institution_id?: string | null;
}

export async function createLinkToken(opts: {
  userId: string;
  webhook: string | null;
  redirectUri: string | null;
  /** Update mode: re-authenticate an existing Item (no products allowed). */
  accessToken?: string;
  accountSelection?: boolean;
}): Promise<{ link_token: string; expiration: string }> {
  const body: Record<string, unknown> = {
    client_name: "Final Pass Down",
    language: "en",
    country_codes: ["US"],
    user: { client_user_id: opts.userId },
  };
  if (opts.webhook) body.webhook = opts.webhook;
  if (opts.redirectUri) body.redirect_uri = opts.redirectUri;
  if (opts.accessToken) {
    body.access_token = opts.accessToken;
    if (opts.accountSelection) body.update = { account_selection_enabled: true };
  } else {
    body.products = ["identity"];
  }
  return await plaid("/link/token/create", body);
}

export async function exchangePublicToken(publicToken: string): Promise<{ access_token: string; item_id: string }> {
  return await plaid("/item/public_token/exchange", { public_token: publicToken });
}

/** Accounts with owner names (Identity). Identity also returns addresses,
 *  phones and emails; those are dropped by toFinancialRecordRow. */
export async function getIdentity(accessToken: string): Promise<{ accounts: PlaidAccount[]; item: PlaidItemInfo }> {
  return await plaid("/identity/get", { access_token: accessToken });
}

/** Free; balances as cached by Plaid. */
export async function getAccounts(accessToken: string): Promise<{ accounts: PlaidAccount[]; item: PlaidItemInfo }> {
  return await plaid("/accounts/get", { access_token: accessToken });
}

// Capital One (credit cards on older connections) and Apple Card return stored
// balances, and Plaid rejects the call (INVALID_FIELD) unless it is told the
// oldest balance to accept.
const STORED_BALANCE_INSTITUTIONS = new Set(["ins_128026", "ins_136439"]);
const OLDEST_BALANCE_MS = 30 * 24 * 60 * 60 * 1000;

/** The /accounts/balance/get options an institution needs, if any. */
export function balanceOptions(institutionId: string | null | undefined, now = new Date()): { min_last_updated_datetime: string } | undefined {
  if (!institutionId || !STORED_BALANCE_INSTITUTIONS.has(institutionId)) return undefined;
  // Plaid documents YYYY-MM-DDTHH:mm:ssZ, without milliseconds.
  return { min_last_updated_datetime: new Date(now.getTime() - OLDEST_BALANCE_MS).toISOString().replace(/\.\d{3}Z$/, "Z") };
}

/** Live balances. Billed per successful call, so only on the member's Refresh. */
export async function getBalance(accessToken: string, institutionId?: string | null): Promise<{ accounts: PlaidAccount[]; item: PlaidItemInfo }> {
  const options = balanceOptions(institutionId);
  return await plaid("/accounts/balance/get", { access_token: accessToken, ...(options ? { options } : {}) });
}

export async function getInstitutionName(institutionId: string): Promise<string | null> {
  try {
    const res = await plaid<{ institution: { name: string } }>("/institutions/get_by_id", {
      institution_id: institutionId,
      country_codes: ["US"],
    });
    return res.institution?.name ?? null;
  } catch {
    return null;
  }
}

/** Ends the Item at Plaid (stops any billing and Plaid deletes its copy). An
 *  Item that is already gone counts as removed. */
export async function removeItem(accessToken: string): Promise<void> {
  try {
    await plaid("/item/remove", { access_token: accessToken });
  } catch (err) {
    if (err instanceof PlaidError && (err.code === "ITEM_NOT_FOUND" || err.code === "INVALID_ACCESS_TOKEN")) return;
    throw err;
  }
}

export async function encryptAccessToken(token: string): Promise<string> {
  return await encryptSecret(token, PLAID_TOKEN_SECRET_ENV);
}

export async function decryptAccessToken(stored: string): Promise<string> {
  return await decryptSecret(stored, PLAID_TOKEN_SECRET_ENV);
}

// ── Mapping Plaid accounts to Financial Records rows (pure) ─────────────

export type RecordSection = "personal" | "portfolios" | "retirement" | "debts" | "business";

const RETIREMENT_SUBTYPES = new Set([
  "401a", "401k", "403b", "457b", "ira", "roth", "roth 401k", "pension", "retirement",
  "sep ira", "simple ira", "keogh", "profit sharing plan", "thrift savings plan",
  "sarsep", "lif", "lira", "lrif", "lrsp", "prif", "rdsp", "rlif", "rrif", "rrsp",
]);
// Education (529, ESA), stock plans and HSAs are not retirement accounts;
// they stay with Investments.

export function mapAccountToSection(type: string, subtype?: string | null): RecordSection {
  const t = (type ?? "").toLowerCase();
  const s = (subtype ?? "").toLowerCase();
  if (t === "credit" || t === "loan") return "debts";
  if (t === "investment" || t === "brokerage") return RETIREMENT_SUBTYPES.has(s) ? "retirement" : "portfolios";
  return "personal";
}

const SUBTYPE_LABELS: Record<string, string> = {
  "401a": "401(a)", "401k": "401(k)", "403b": "403(b)", "457b": "457(b)", ira: "IRA", roth: "Roth IRA",
  "roth 401k": "Roth 401(k)", "sep ira": "SEP IRA", "simple ira": "SIMPLE IRA", hsa: "HSA",
  "cd": "CD", "money market": "Money market", "cash management": "Cash management",
  "credit card": "Credit card", paypal: "PayPal", mortgage: "Mortgage", student: "Student loan",
  auto: "Auto loan", "home equity": "Home equity", "line of credit": "Line of credit",
  "529": "529 plan", brokerage: "Brokerage",
};

export function subtypeLabel(type: string, subtype?: string | null): string {
  const s = (subtype ?? "").toLowerCase();
  if (SUBTYPE_LABELS[s]) return SUBTYPE_LABELS[s];
  const raw = s || (type ?? "").toLowerCase();
  if (!raw) return "Account";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatMoney(amount: number | null | undefined, currency?: string | null): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency ?? ""}`.trim();
  }
}

export function maskLabel(mask?: string | null): string {
  return mask ? `••${mask}` : "";
}

/** Owner names only, de-duplicated. Addresses, phones and emails are never kept. */
export function ownerNames(account: PlaidAccount): string[] {
  const names = new Set<string>();
  for (const o of account.owners ?? []) for (const n of o.names ?? []) if (n?.trim()) names.add(n.trim());
  return [...names];
}

export interface FinancialRecordRow {
  section: RecordSection;
  title: string;
  institution: string | null;
  account_type: string;
  account_number_masked: string | null;
  amount: string | null;
  plaid_account_id: string;
  balance_as_of: string;
  details: Record<string, unknown>;
}

/** The managed fields of a financial_records row for one Plaid account. The
 *  details keys match the hand-entry form of the row's tab, so linked and
 *  typed-in records look the same everywhere they are shown.
 *
 *  `business`: the bank was connected from the Business tab, so every account
 *  goes there whatever its type. (Plaid's own personal/business label,
 *  holder_category, is a beta we don't have and is often empty.) */
export function toFinancialRecordRow(account: PlaidAccount, institutionName: string | null, asOf: Date, business = false): FinancialRecordRow {
  const section = business ? "business" : mapAccountToSection(account.type, account.subtype);
  const label = subtypeLabel(account.type, account.subtype);
  const currency = account.balances.iso_currency_code ?? account.balances.unofficial_currency_code ?? "USD";
  const balance = formatMoney(account.balances.current ?? account.balances.available ?? null, currency);
  const mask = maskLabel(account.mask);
  const name = (account.official_name || account.name || label).trim();
  const bank = institutionName ?? "";

  const plaidBlock = {
    type: account.type,
    subtype: account.subtype ?? null,
    available: account.balances.available ?? null,
    current: account.balances.current ?? null,
    limit: account.balances.limit ?? null,
    currency,
    owner_names: ownerNames(account),
  };

  let details: Record<string, unknown>;
  switch (section) {
    case "personal":
      details = { accountName: name, bank, accountType: label, accountNum: mask, balance };
      break;
    case "portfolios":
      details = { accountName: name, institution: bank, accountType: label, accountNum: mask, value: balance };
      break;
    case "retirement":
      details = { accountName: name, type: label, institution: bank, accountNum: mask, balance };
      break;
    case "debts":
      details = { accountName: name, type: label, lender: bank, accountNum: mask, balance };
      break;
    case "business": // "type" is the entity type (LLC…) on this tab, the member's own
      details = { accountName: name, accountType: label, bank, accountNum: mask, balance };
      break;
  }
  details.plaid = plaidBlock;

  return {
    section,
    title: name,
    institution: institutionName,
    account_type: label,
    account_number_masked: mask || null,
    amount: balance || null,
    plaid_account_id: account.account_id,
    balance_as_of: asOf.toISOString(),
    details,
  };
}

/** Refresh: only the balance figures change. */
export function balanceUpdate(account: PlaidAccount, section: RecordSection, existingDetails: Record<string, unknown>, asOf: Date) {
  const currency = account.balances.iso_currency_code ?? account.balances.unofficial_currency_code ?? "USD";
  const balance = formatMoney(account.balances.current ?? account.balances.available ?? null, currency);
  const key = section === "portfolios" ? "value" : "balance";
  const prevPlaid = (existingDetails.plaid ?? {}) as Record<string, unknown>;
  return {
    amount: balance || null,
    // A stored balance carries its own date; a live one is as of now.
    balance_as_of: account.balances.last_updated_datetime ?? asOf.toISOString(),
    details: {
      ...existingDetails,
      [key]: balance,
      plaid: {
        ...prevPlaid,
        available: account.balances.available ?? null,
        current: account.balances.current ?? null,
        limit: account.balances.limit ?? null,
        currency,
      },
    },
  };
}
