// /account/payouts — the signed-in affiliate's or partner's own payout
// account (Stripe Connect Express; lib/payoutAccounts.ts). Client fix list
// 2026-12-16, item 16.
//
// GET  /           status: not connected / setup unfinished / payouts on
// POST /connect    { returnPath } creates the Express account on first use
//                  and returns Stripe's onboarding link (bank details are
//                  typed on Stripe's page, never here)
// POST /refresh    reads the status back from Stripe (after onboarding)
// POST /dashboard  a one-time link to the Stripe Express dashboard, to change
//                  the bank account or see payouts
//
// Writes need the account's two-step verification (index.tsx).
import { Hono } from "npm:hono";
import type { AuthedUser } from "../middleware/userAuth.ts";
import { returnOrigin } from "../lib/billingConfig.ts";
import { stripeMode } from "../lib/stripe.ts";
import { StripeError } from "../lib/stripe.ts";
import {
  clearConnectFailure, connectBlocked, connectNotEnabled, ensureConnectAccount, expressDashboardLink, getPayoutAccount,
  onboardingLink, payoutKindFor, publicStatus, recordConnectFailure, refreshPayoutAccount,
} from "../lib/payoutAccounts.ts";

const payoutAccount = new Hono();

const NOT_ELIGIBLE = "Payout accounts are for affiliates and partners.";
const CONNECT_OFF = "Bank payouts aren't switched on yet. Final Pass Down is finishing the setup with Stripe; please try again later.";

// Only these pages may be returned to after Stripe's onboarding.
const RETURN_PATHS = /^\/(partner|dashboard\?page=affiliate)$/;

async function failure(c: { json: (b: unknown, s: number) => Response }, err: unknown, connecting = false) {
  // Stripe's own words go to the log and, for a connect attempt, to Admin →
  // Payouts (lib/payoutAccounts.ts), so the team can see why it failed.
  console.error("payout account:", err);
  const off = connectNotEnabled(err);
  if (connecting && err instanceof StripeError) await recordConnectFailure(err.message, off);
  if (off) return c.json({ error: CONNECT_OFF, code: "connect_not_enabled" }, 503);
  return c.json({ error: err instanceof Error ? err.message : "Stripe request failed" }, 502);
}

payoutAccount.get("/", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const kind = await payoutKindFor(user.id);
  if (!kind) return c.json({ error: NOT_ELIGIBLE }, 403);
  try {
    // Not "ready" while Stripe has just said Connect isn't switched on: the
    // card then says payouts are being set up instead of a failing button.
    const ready = Boolean(stripeMode()) && !(await connectBlocked());
    return c.json({ kind, stripeReady: ready, account: publicStatus(await getPayoutAccount(user.id)) });
  } catch (err) {
    return failure(c, err);
  }
});

payoutAccount.post("/connect", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const kind = await payoutKindFor(user.id);
  if (!kind) return c.json({ error: NOT_ELIGIBLE }, 403);
  if (!stripeMode()) return c.json({ error: CONNECT_OFF, code: "connect_not_enabled" }, 503);
  const origin = returnOrigin(c);
  if (!origin) return c.json({ error: "Return address is not configured (APP_URL)" }, 500);
  const body = await c.req.json().catch(() => ({})) as { returnPath?: string };
  const back = RETURN_PATHS.test(String(body.returnPath ?? "")) ? String(body.returnPath) : kind === "partner" ? "/partner" : "/dashboard?page=affiliate";
  const sep = back.includes("?") ? "&" : "?";
  try {
    const row = await ensureConnectAccount(user.id, kind);
    const url = await onboardingLink(row.stripe_account_id, `${origin}${back}${sep}payouts=return`, `${origin}${back}${sep}payouts=retry`);
    await clearConnectFailure();
    return c.json({ url });
  } catch (err) {
    return failure(c, err, true);
  }
});

payoutAccount.post("/refresh", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  try {
    return c.json({ account: publicStatus(await refreshPayoutAccount(user.id)) });
  } catch (err) {
    return failure(c, err);
  }
});

payoutAccount.post("/dashboard", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  try {
    const row = await getPayoutAccount(user.id);
    if (!row) return c.json({ error: "Connect a bank account first." }, 404);
    if (!row.details_submitted) return c.json({ error: "Finish the bank setup first." }, 409);
    return c.json({ url: await expressDashboardLink(row.stripe_account_id) });
  } catch (err) {
    return failure(c, err);
  }
});

export default payoutAccount;
