// deno test --no-config supabase/functions/server/lib/plaid.test.ts
import { exportJWK, generateKeyPair, SignJWT } from "npm:jose@5.9.6";
import {
  balanceOptions,
  balanceUpdate,
  formatMoney,
  isPlaidTester,
  mapAccountToSection,
  maskLabel,
  type PlaidAccount,
  subtypeLabel,
  toFinancialRecordRow,
} from "./plaid.ts";
import { isBusinessConnection } from "./plaidItems.ts";
import { PLAID_CONSENT_VERSION, plaidConsent, plaidConsentText } from "./plaidConsent.ts";
import { verifyPlaidWebhook } from "./plaidWebhookVerify.ts";
import { memberBlockReason } from "../routes/plaid.ts";
import { statusForWebhook } from "../routes/plaidWebhook.ts";

function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: expected ${e}, got ${a}`);
}
function ok(cond: unknown, label: string) {
  if (!cond) throw new Error(label);
}

const acct = (over: Partial<PlaidAccount> = {}): PlaidAccount => ({
  account_id: "acc-1",
  name: "Plaid Checking",
  official_name: "Plaid Gold Standard 0% Interest Checking",
  mask: "0000",
  type: "depository",
  subtype: "checking",
  balances: { available: 100, current: 110, limit: null, iso_currency_code: "USD" },
  owners: [{ names: ["Alberta Bobbeth Charleson"] }, { names: ["Alberta Bobbeth Charleson", "Jo Charleson"] }],
  ...over,
});

Deno.test("Plaid account types land on the right Financial Records tab", () => {
  eq(mapAccountToSection("depository", "checking"), "personal", "checking");
  eq(mapAccountToSection("depository", "savings"), "personal", "savings");
  eq(mapAccountToSection("investment", "401k"), "retirement", "401k");
  eq(mapAccountToSection("investment", "roth"), "retirement", "roth");
  eq(mapAccountToSection("investment", "ira"), "retirement", "ira");
  eq(mapAccountToSection("investment", "pension"), "retirement", "pension");
  eq(mapAccountToSection("investment", "brokerage"), "portfolios", "brokerage");
  eq(mapAccountToSection("investment", "529"), "portfolios", "529 stays with investments");
  eq(mapAccountToSection("investment", "hsa"), "portfolios", "hsa");
  eq(mapAccountToSection("investment", null), "portfolios", "no subtype");
  eq(mapAccountToSection("credit", "credit card"), "debts", "credit card");
  eq(mapAccountToSection("loan", "mortgage"), "debts", "mortgage");
  eq(mapAccountToSection("loan", "student"), "debts", "student loan");
  eq(mapAccountToSection("other", null), "personal", "other");
});

Deno.test("labels, masks and money", () => {
  eq(subtypeLabel("investment", "401k"), "401(k)", "401k");
  eq(subtypeLabel("loan", "student"), "Student loan", "student");
  eq(subtypeLabel("depository", "checking"), "Checking", "checking");
  eq(subtypeLabel("other", null), "Other", "no subtype");
  eq(maskLabel("1234"), "••1234", "mask");
  eq(maskLabel(null), "", "no mask");
  eq(formatMoney(8000, "USD"), "$8,000.00", "usd");
  eq(formatMoney(null, "USD"), "", "null");
  eq(formatMoney(-12.5, "USD"), "-$12.50", "negative");
});

Deno.test("a checking account becomes a Bank Accounts row with owner names only", () => {
  const row = toFinancialRecordRow(acct(), "First Platypus Bank", new Date("2026-12-08T10:00:00Z"));
  eq(row.section, "personal", "section");
  eq(row.title, "Plaid Gold Standard 0% Interest Checking", "title uses the official name");
  eq(row.institution, "First Platypus Bank", "institution");
  eq(row.account_number_masked, "••0000", "mask");
  eq(row.amount, "$110.00", "current balance");
  eq(row.balance_as_of, "2026-12-08T10:00:00.000Z", "as of");
  const d = row.details as Record<string, any>;
  eq([d.accountName, d.bank, d.accountType, d.accountNum, d.balance],
    ["Plaid Gold Standard 0% Interest Checking", "First Platypus Bank", "Checking", "••0000", "$110.00"], "form keys");
  eq(d.plaid.owner_names, ["Alberta Bobbeth Charleson", "Jo Charleson"], "owners de-duplicated");
  const json = JSON.stringify(row);
  ok(!/address|phone|email/i.test(json), "no addresses, phones or emails kept");
});

Deno.test("each tab gets its own form keys", () => {
  const asOf = new Date();
  const inv = toFinancialRecordRow(acct({ type: "investment", subtype: "brokerage" }), "Vanguard", asOf).details as Record<string, any>;
  eq([inv.institution, inv.value, inv.accountType], ["Vanguard", "$110.00", "Brokerage"], "portfolios keys");
  const ret = toFinancialRecordRow(acct({ type: "investment", subtype: "401k" }), "Fidelity", asOf).details as Record<string, any>;
  eq([ret.type, ret.institution, ret.balance], ["401(k)", "Fidelity", "$110.00"], "retirement keys");
  const debt = toFinancialRecordRow(acct({ type: "credit", subtype: "credit card", balances: { current: 410, limit: 2000, iso_currency_code: "USD" } }), "Chase", asOf).details as Record<string, any>;
  eq([debt.type, debt.lender, debt.balance, debt.plaid.limit], ["Credit card", "Chase", "$410.00", 2000], "debts keys");
});

Deno.test("a bank connected from the Business tab files every account there", () => {
  const asOf = new Date();
  for (const over of [{}, { type: "credit", subtype: "credit card" }, { type: "investment", subtype: "401k" }]) {
    const row = toFinancialRecordRow(acct(over), "Chase", asOf, true);
    const d = row.details as Record<string, any>;
    eq(row.section, "business", "section");
    eq([d.bank, d.accountNum, d.balance], ["Chase", "••0000", "$110.00"], "business keys");
    ok(!("type" in d) && !("businessName" in d), "entity type and business name stay the member's own");
  }
  const d = balanceUpdate(acct({ balances: { current: 9 } }), "business", { businessName: "Acme LLC", type: "LLC" }, asOf).details as Record<string, any>;
  eq([d.balance, d.businessName, d.type], ["$9.00", "Acme LLC", "LLC"], "refresh keeps the business details");
});

Deno.test("new accounts on a reconnect follow the connection", () => {
  eq(isBusinessConnection([{ section: "business" }, { section: "business" }]), true, "all business");
  eq(isBusinessConnection([{ section: "business" }, { section: "personal" }]), false, "mixed");
  eq(isBusinessConnection([]), false, "nothing saved");
});

Deno.test("refresh changes only balance figures", () => {
  const before = { accountName: "Renamed by me", balance: "$1.00", beneficiary: "Kid", plaid: { owner_names: ["A"], type: "depository" } };
  const patch = balanceUpdate(acct({ balances: { current: 250, available: 240, iso_currency_code: "USD" } }), "personal", before, new Date("2026-12-09T00:00:00Z"));
  eq(patch.amount, "$250.00", "amount");
  const d = patch.details as Record<string, any>;
  eq([d.accountName, d.beneficiary, d.balance], ["Renamed by me", "Kid", "$250.00"], "member fields kept");
  eq(d.plaid.owner_names, ["A"], "owner names kept");
  eq(d.plaid.current, 250, "plaid current");
  const inv = balanceUpdate(acct({ balances: { current: 9 } }), "portfolios", {}, new Date()).details as Record<string, any>;
  eq(inv.value, "$9.00", "portfolios use value");
});

Deno.test("consent text is versioned and stored in full", () => {
  const c = plaidConsent();
  eq(c.version, PLAID_CONSENT_VERSION, "version");
  const text = plaidConsentText(c);
  for (const p of c.paragraphs) ok(text.includes(p), "every paragraph stored");
  ok(text.includes(c.checkbox) && text.includes(c.plaidPrivacyUrl), "checkbox and Plaid policy stored");
  ok(/optional/i.test(text) && /legacy contacts/i.test(text), "says optional and who sees it");
});

Deno.test("plan gate matches the app's plan wall", () => {
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 1000).toISOString();
  eq(memberBlockReason(null, null), "no_account", "no profile");
  eq(memberBlockReason({ plan: "foundation", plan_status: "active" }, null), null, "paid plan");
  eq(memberBlockReason({ plan: "none" }, null), "no_plan", "no plan");
  eq(memberBlockReason({ plan: "foundation", plan_status: "cancelled" }, null), "no_plan", "cancelled");
  eq(memberBlockReason({ plan: "starter", plan_status: "active" }, { ends_at: future, refunded_at: null }), null, "starter in pass");
  eq(memberBlockReason({ plan: "starter", plan_status: "active" }, { ends_at: past, refunded_at: null }), "no_plan", "starter ended");
  eq(memberBlockReason({ plan: "starter", plan_status: "active" }, { ends_at: future, refunded_at: past }), "no_plan", "starter refunded");
  eq(memberBlockReason({ plan: "starter", plan_status: "active" }, null), null, "starter without a pass (comped)");
  eq(memberBlockReason({ plan: "legacy_pro", deceased_at: past }, null), "deceased", "deceased");
});

Deno.test("webhooks map to connection statuses", () => {
  eq(statusForWebhook("ITEM", "ERROR", "ITEM_LOGIN_REQUIRED"), { status: "login_required", error_code: "ITEM_LOGIN_REQUIRED" }, "error");
  eq(statusForWebhook("ITEM", "PENDING_DISCONNECT"), { status: "expiring" }, "pending disconnect");
  eq(statusForWebhook("ITEM", "PENDING_EXPIRATION"), { status: "expiring" }, "pending expiration");
  eq(statusForWebhook("ITEM", "LOGIN_REPAIRED"), { status: "active", error_code: null }, "repaired");
  eq(statusForWebhook("ITEM", "USER_PERMISSION_REVOKED"), { status: "revoked", error_code: "USER_PERMISSION_REVOKED" }, "revoked");
  eq(statusForWebhook("ITEM", "NEW_ACCOUNTS_AVAILABLE"), { new_accounts_available: true }, "new accounts");
  eq(statusForWebhook("ITEM", "WEBHOOK_UPDATE_ACKNOWLEDGED"), null, "ignored code");
  eq(statusForWebhook("TRANSACTIONS", "SYNC_UPDATES_AVAILABLE"), null, "ignored type");
});

// ── Webhook verification with a locally generated ES256 key ─────────────
async function sha256Hex(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.test("webhook verification accepts Plaid-signed bodies and refuses everything else", async () => {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1" };
  const fetcher = async (kid: string) => (kid === "k1" ? jwk : null);
  const body = JSON.stringify({ webhook_type: "ITEM", webhook_code: "ERROR", item_id: "item-1" });
  const sign = async (claims: Record<string, unknown>, opts: { kid?: string; iat?: number } = {}) =>
    await new SignJWT(claims)
      .setProtectedHeader({ alg: "ES256", kid: opts.kid ?? "k1", typ: "JWT" })
      .setIssuedAt(opts.iat ?? Math.floor(Date.now() / 1000))
      .sign(privateKey);

  const good = await sign({ request_body_sha256: await sha256Hex(body) });
  ok(await verifyPlaidWebhook(body, good, fetcher), "good token passes");
  ok(!(await verifyPlaidWebhook(body + " ", good, fetcher)), "tampered body fails");
  ok(!(await verifyPlaidWebhook(body, await sign({ request_body_sha256: await sha256Hex(body) }, { iat: Math.floor(Date.now() / 1000) - 600 }), fetcher)), "old token fails");
  ok(!(await verifyPlaidWebhook(body, await sign({ request_body_sha256: await sha256Hex(body) }, { kid: "unknown" }), fetcher)), "unknown kid fails");
  ok(!(await verifyPlaidWebhook(body, await sign({}), fetcher)), "missing hash claim fails");
  ok(!(await verifyPlaidWebhook(body, null, fetcher)), "missing header fails");
  ok(!(await verifyPlaidWebhook(body, "not.a.jwt", fetcher)), "garbage fails");

  // A token signed with a different key under the same kid.
  const other = await generateKeyPair("ES256");
  const forged = await new SignJWT({ request_body_sha256: await sha256Hex(body) })
    .setProtectedHeader({ alg: "ES256", kid: "k1" }).setIssuedAt().sign(other.privateKey);
  ok(!(await verifyPlaidWebhook(body, forged, fetcher)), "wrong key fails");

  // HS256 with the same kid is refused before any key lookup.
  const hs = await new SignJWT({ request_body_sha256: await sha256Hex(body) })
    .setProtectedHeader({ alg: "HS256", kid: "k1" }).setIssuedAt().sign(new TextEncoder().encode("x".repeat(32)));
  ok(!(await verifyPlaidWebhook(body, hs, fetcher)), "wrong alg fails");
});

Deno.test("only listed accounts are testers", () => {
  ok(isPlaidTester("Owner@Example.com", "a@example.com, owner@example.com"), "case and spaces ignored");
  ok(!isPlaidTester("other@example.com", "owner@example.com"), "not listed");
  ok(!isPlaidTester("owner@example.co", "owner@example.com"), "no partial match");
  ok(!isPlaidTester("", ""), "an empty email never matches an empty list");
  ok(!isPlaidTester(null, "a@example.com,"), "no email");
  ok(!isPlaidTester("a@example.com", undefined), "no list");
});

Deno.test("stored-balance banks get the oldest acceptable date", () => {
  const now = new Date("2026-12-22T10:00:00.123Z");
  eq(balanceOptions("ins_136439", now), { min_last_updated_datetime: "2026-11-22T10:00:00Z" }, "Apple Card");
  eq(balanceOptions("ins_128026", now), { min_last_updated_datetime: "2026-11-22T10:00:00Z" }, "Capital One");
  eq(balanceOptions("ins_3", now), undefined, "other banks");
  eq(balanceOptions(null, now), undefined, "unknown bank");
});

Deno.test("a stored balance keeps the bank's own date", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  const stored = acct({ balances: { current: 5, iso_currency_code: "USD", last_updated_datetime: "2026-12-20T00:00:00Z" } });
  eq(balanceUpdate(stored, "debts", {}, now).balance_as_of, "2026-12-20T00:00:00Z", "stored");
  eq(balanceUpdate(acct(), "personal", {}, now).balance_as_of, now.toISOString(), "live");
});
